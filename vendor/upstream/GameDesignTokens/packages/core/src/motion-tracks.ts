/**
 * @gdt/core — Motion Clip Track Baker
 *
 * `motion.clip` tokens may be authored as per-property tracks (own timing and easing per property).
 * This module schedules those tracks against the resolved theme durations and bakes them into a plain
 * keyframe clip once, at composition time. Everything downstream (evaluator, CSS compiler, exporters,
 * Studio) keeps reading ordinary keyframes; the authored tracks stay in `FlatTokenEntry.rawValue`.
 */

import {
  DEFAULT_VIBE_MACROS,
  isTokenRef,
  type CubicBezierValue,
  type MotionClipKeyframe,
  type MotionClipTracksValue,
  type MotionClipValue,
  type MotionTrackProp,
  type ProjectCompositionSpec,
  type VibeMacros,
} from '@gdt/schema';
import type { FlatTokenEntry } from './composer.js';
import { evaluateCubicBezier } from './cubic-bezier.js';

type TokenTable = Record<string, FlatTokenEntry>;
export type ClipChannel = Exclude<keyof MotionClipKeyframe, 'at'>;

/** Keyframe channels each track property drives. */
export const TRACK_CHANNELS: Readonly<Record<MotionTrackProp, readonly ClipChannel[]>> = {
  opacity: ['opacity'],
  translateX: ['translateX'],
  translateY: ['translateY'],
  scale: ['scaleX', 'scaleY'],
  scaleX: ['scaleX'],
  scaleY: ['scaleY'],
  rotateDeg: ['rotateDeg'],
  brightness: ['brightness'],
  glow: ['glow'],
  sheenProgress: ['sheenProgress'],
};

/** Upper bound on baked stops; track boundaries are always kept, only easing detail is dropped. */
export const MAX_BAKED_STOPS = 24;
const SAMPLE_STEPS = 120;
/** Subdivide until linear interpolation is within this share of the channel's travel. */
const BAKE_TOLERANCE = 0.006;
/** The CSS compiler prints percentages with one decimal, so stops need more than 0.1% of the cycle between them. */
const MIN_STOP_GAP = 0.0011;
const MIN_LOOP_MS = 360;
/** Shortest active time the runtime evaluator honors. */
const MIN_CLIP_MS = 40;
const LINEAR: CubicBezierValue = [0, 0, 1, 1];

const CHANNEL_DECIMALS: Readonly<Record<ClipChannel, number>> = {
  translateX: 2,
  translateY: 2,
  scaleX: 4,
  scaleY: 4,
  rotateDeg: 2,
  opacity: 4,
  brightness: 4,
  glow: 4,
  sheenProgress: 4,
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lastMatching<T>(items: readonly T[], test: (item: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i])) return items[i];
  return undefined;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** True when a raw `motion.clip` value is authored as tracks (even malformed ones). */
export function hasClipTracks(value: unknown): value is MotionClipTracksValue {
  return isRecord(value) && value.tracks !== undefined;
}

/**
 * Drops `tracks` before generic alias resolution: track refs are resolved by the baker, after macro
 * scaling, and a broken one must surface as a validation issue instead of aborting composition.
 */
export function withoutClipTracks(value: unknown): unknown {
  if (!hasClipTracks(value)) return value;
  const { tracks: _tracks, ...rest } = value;
  return rest;
}

/** Vibe-macro multipliers for `motion.clip` tokens (literal times, spatial travel). */
export function resolveClipMacroScales(macros: VibeMacros): { durationScale: number; juiceScale: number } {
  const m = { ...DEFAULT_VIBE_MACROS, ...macros };
  const weightDelta = (m.motionWeight - 0.5) * 2;
  const juiceDelta = (m.juiceIntensity - 0.5) * 2;
  return {
    durationScale: weightDelta >= 0 ? lerp(1, 1.3, weightDelta) : lerp(1, 0.76, -weightDelta),
    juiceScale: juiceDelta >= 0 ? lerp(1, 1.25, juiceDelta) : lerp(1, 0.65, -juiceDelta),
  };
}

/** Multiplier for literal track times of the clip at `path`; explicitly overridden clips are not scaled. */
export function resolveClipLiteralScale(
  spec: Pick<ProjectCompositionSpec, 'vibeMacros' | 'tokenOverrides'>,
  path: string
): number {
  return spec.tokenOverrides?.[path] !== undefined ? 1 : resolveClipMacroScales(spec.vibeMacros).durationScale;
}

/** Duration literal or `duration` token -> ms. Token values already carry theme and macro scaling. */
export function resolveTrackMs(value: unknown, tokens: TokenTable, literalScale: number): number | undefined {
  let resolved: unknown = value;
  let scale = literalScale;
  if (isTokenRef(value)) {
    const entry = tokens[value.slice(1, -1)];
    if (entry?.type !== 'duration') return undefined;
    resolved = entry.resolvedValue;
    scale = 1;
  }
  if (!isRecord(resolved) || typeof resolved.value !== 'number' || !Number.isFinite(resolved.value)) return undefined;
  return resolved.value * scale;
}

/** Cubic-bezier literal or `cubicBezier` token -> control points. Omitted easing is linear. */
export function resolveTrackEase(value: unknown, tokens: TokenTable): CubicBezierValue | undefined {
  if (value === undefined) return LINEAR;
  let resolved: unknown = value;
  if (isTokenRef(value)) {
    const entry = tokens[value.slice(1, -1)];
    if (entry?.type !== 'cubicBezier') return undefined;
    resolved = entry.resolvedValue;
  }
  const valid =
    Array.isArray(resolved) && resolved.length === 4 && resolved.every((n) => typeof n === 'number' && Number.isFinite(n));
  return valid ? (resolved as CubicBezierValue) : undefined;
}

export interface ScheduledClipTrack {
  /** Index in the authored `tracks` list */
  index: number;
  prop: MotionTrackProp;
  channels: readonly ClipChannel[];
  from: number;
  to: number;
  startMs: number;
  endMs: number;
  ease: CubicBezierValue;
}

/** Places usable tracks on the clip timeline, ordered by start. Malformed tracks are skipped (the validator reports them). */
export function scheduleClipTracks(tracks: unknown, tokens: TokenTable, literalScale: number): ScheduledClipTrack[] {
  if (!Array.isArray(tracks)) return [];
  const out: ScheduledClipTrack[] = [];
  tracks.forEach((track: unknown, index) => {
    if (!isRecord(track) || typeof track.prop !== 'string' || !Object.hasOwn(TRACK_CHANNELS, track.prop)) return;
    const { from, to } = track;
    if (typeof from !== 'number' || typeof to !== 'number' || !Number.isFinite(from) || !Number.isFinite(to)) return;
    const durationMs = resolveTrackMs(track.duration, tokens, literalScale);
    if (durationMs === undefined || durationMs <= 0) return;

    const prop = track.prop as MotionTrackProp;
    const channels = TRACK_CHANNELS[prop];
    const anchor =
      track.after === 'previous' ? lastMatching(out, (t) => t.channels.some((c) => channels.includes(c))) : undefined;
    const delayMs = track.delay === undefined ? 0 : resolveTrackMs(track.delay, tokens, literalScale) ?? 0;
    const startMs = Math.max(0, (anchor?.endMs ?? 0) + delayMs);
    out.push({
      index,
      prop,
      channels,
      from,
      to,
      startMs,
      endMs: startMs + durationMs,
      ease: resolveTrackEase(track.ease, tokens) ?? LINEAR,
    });
  });
  return out.sort((a, b) => a.startMs - b.startMs || a.index - b.index);
}

/** Exact value of one channel at `ms`; `tracks` must be that channel's tracks ordered by start. */
export function evaluateTrackChannel(tracks: readonly ScheduledClipTrack[], ms: number): number {
  const active = lastMatching(tracks, (t) => t.startMs <= ms);
  if (!active) return tracks[0].from;
  if (ms >= active.endMs) return active.to;
  const t = (ms - active.startMs) / (active.endMs - active.startMs);
  return lerp(active.from, active.to, evaluateCubicBezier(active.ease, t));
}

/** Keeps the clip's start, end and every track boundary, skipping points closer than `minGap`. */
function collectStops(scheduled: readonly ScheduledClipTrack[], totalMs: number, minGap: number): number[] {
  const inner = [...new Set(scheduled.flatMap((t) => [t.startMs / totalMs, t.endMs / totalMs]))].sort((a, b) => a - b);
  const stops = [0];
  for (const at of inner) {
    if (at - stops[stops.length - 1] >= minGap && 1 - at >= minGap) stops.push(at);
  }
  return [...stops, 1];
}

/** Adds the point linear interpolation misses most until every channel is within tolerance. */
function refineStops(boundaries: number[], minGap: number, channels: Array<(at: number) => number>): number[] {
  const samples = [...boundaries];
  for (let i = 1; i < SAMPLE_STEPS; i++) samples.push(i / SAMPLE_STEPS);
  samples.sort((a, b) => a - b);
  const curves = channels.map((evaluate) => {
    const values = samples.map(evaluate);
    return { values, range: Math.max(...values) - Math.min(...values) || 1 };
  });

  const kept = boundaries.map((at) => samples.indexOf(at));
  while (kept.length < MAX_BAKED_STOPS) {
    let worst = { error: BAKE_TOLERANCE, slot: -1, sample: -1 };
    for (let slot = 1; slot < kept.length; slot++) {
      const a = kept[slot - 1];
      const b = kept[slot];
      for (let s = a + 1; s < b; s++) {
        if (samples[s] - samples[a] < minGap || samples[b] - samples[s] < minGap) continue;
        const t = (samples[s] - samples[a]) / (samples[b] - samples[a]);
        for (const { values, range } of curves) {
          const error = Math.abs(values[s] - lerp(values[a], values[b], t)) / range;
          if (error > worst.error) worst = { error, slot, sample: s };
        }
      }
    }
    if (worst.slot < 0) break;
    kept.splice(worst.slot, 0, worst.sample);
  }
  return kept.map((s) => samples[s]);
}

/** An endless spin must land on a whole turn, so its angle is structural rather than expressive travel. */
function isWholeTurnLoop(tracks: readonly ScheduledClipTrack[], iterations: number): boolean {
  if (iterations !== 0 || tracks.length === 0) return false;
  const turn = tracks[tracks.length - 1].to - tracks[0].from;
  return turn !== 0 && turn % 360 === 0;
}

/** Bakes one track-authored clip into a plain keyframe clip. Never throws on malformed input. */
export function compileClipTracks(
  clip: MotionClipTracksValue,
  tokens: TokenTable,
  scales: { literalScale?: number; juiceScale?: number; enforceMinimum?: boolean } = {}
): MotionClipValue {
  const { literalScale = 1, juiceScale = 1, enforceMinimum = false } = scales;
  const iterations = Math.max(0, finiteOr(clip.iterations, 1));
  const restIntervalMs = Math.max(0, finiteOr(clip.restIntervalMs, 0));
  const scheduled = scheduleClipTracks(clip.tracks, tokens, literalScale);
  const spanMs = scheduled.reduce((max, t) => Math.max(max, t.endMs), 0);
  const floorMs = enforceMinimum && iterations === 0 ? MIN_LOOP_MS : MIN_CLIP_MS;
  const durationMs = Math.max(floorMs, Math.round(spanMs));

  const base: MotionClipValue = {
    trigger: clip.trigger ?? 'event',
    domain: clip.domain ?? 'spatial',
    durationMs,
    easingRef: [...LINEAR],
    iterations,
    restIntervalMs,
    reducedFallback: clip.reducedFallback ?? 'opacityOnly',
    keyframes: [],
    ...(clip.usage ? { usage: structuredClone(clip.usage) } : {}),
  };
  if (scheduled.length === 0) return base;

  const names = [...new Set(scheduled.flatMap((t) => t.channels))];
  const channels = names.map((name) => {
    const own = scheduled.filter((t) => t.channels.includes(name));
    const isTravel = name === 'translateX' || name === 'translateY' || name === 'rotateDeg';
    const structural = name === 'rotateDeg' && isWholeTurnLoop(own, iterations);
    const scale = clip.domain === 'spatial' && isTravel && !structural ? juiceScale : 1;
    return { name, evaluate: (at: number) => evaluateTrackChannel(own, at * spanMs) * scale };
  });

  const activeRatio = iterations === 0 ? durationMs / (durationMs + restIntervalMs) : 1;
  const minGap = Math.min(0.5, MIN_STOP_GAP / activeRatio);
  const stops = refineStops(
    collectStops(scheduled, spanMs, minGap),
    minGap,
    channels.map((c) => c.evaluate)
  );
  base.keyframes = stops.map((at) => {
    const frame: MotionClipKeyframe = { at: Number(at.toFixed(6)) };
    // `+ 0` turns -0 into 0 so exported values stay clean
    for (const c of channels) frame[c.name] = Number(c.evaluate(at).toFixed(CHANNEL_DECIMALS[c.name])) + 0;
    return frame;
  });
  return base;
}

/** Replaces the resolved value of every track-authored clip (and of aliases to one) with its baked form. */
export function bakeMotionClipTracks(
  tokens: TokenTable,
  spec: Pick<ProjectCompositionSpec, 'vibeMacros' | 'tokenOverrides'>
): void {
  const { juiceScale } = resolveClipMacroScales(spec.vibeMacros);
  for (const [path, entry] of Object.entries(tokens)) {
    if (entry.type !== 'motion.clip' || !hasClipTracks(entry.rawValue)) continue;
    const overridden = spec.tokenOverrides?.[path] !== undefined;
    entry.resolvedValue = compileClipTracks(entry.rawValue, tokens, {
      literalScale: resolveClipLiteralScale(spec, path),
      juiceScale: overridden ? 1 : juiceScale,
      enforceMinimum: !overridden,
    });
  }
  for (const entry of Object.values(tokens)) {
    if (entry.type !== 'motion.clip' || !isTokenRef(entry.rawValue)) continue;
    // Alias cycles were already rejected by the composer
    let target: FlatTokenEntry | undefined = entry;
    while (target && isTokenRef(target.rawValue)) target = tokens[target.rawValue.slice(1, -1)];
    if (target && hasClipTracks(target.rawValue)) entry.resolvedValue = structuredClone(target.resolvedValue);
  }
}
