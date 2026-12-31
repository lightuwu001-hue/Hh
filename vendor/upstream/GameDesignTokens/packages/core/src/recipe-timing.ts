/**
 * @gdt/core — Recipe Timing Resolver
 * Turns token-bound recipe timing (durationToken, clipToken, startAfterTrack) into the plain numbers
 * and keyframes the evaluator understands. Pure and idempotent.
 */

import type {
  DurationValue,
  MotionClipKeyframe,
  MotionClipValue,
  PoseKeyframe,
  SituationRecipe,
  TimelineTrack,
  TokenRef,
  TokenType,
} from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';

function needsTimingResolution(track: TimelineTrack): boolean {
  return (
    track.durationToken !== undefined ||
    track.startAfterTrack !== undefined ||
    (track.kind === 'pose' && track.clipToken !== undefined)
  );
}

function readToken<T>(ds: ResolvedDesignSystem, ref: TokenRef | undefined, type: TokenType): T | undefined {
  const entry = ref ? ds.tokens[ref.slice(1, -1)] : undefined;
  return entry?.type === type ? (entry.resolvedValue as T) : undefined;
}

/** Recipe poses have no brightness/glow/sheen channel, so those are dropped. */
function toPoseKeyframe(frame: MotionClipKeyframe): PoseKeyframe {
  const pose: PoseKeyframe = { at: frame.at };
  if (frame.translateX !== undefined) pose.x = frame.translateX;
  if (frame.translateY !== undefined) pose.y = frame.translateY;
  if (frame.scaleX !== undefined) pose.scaleX = frame.scaleX;
  if (frame.scaleY !== undefined) pose.scaleY = frame.scaleY;
  if (frame.rotateDeg !== undefined) pose.rotateDeg = frame.rotateDeg;
  if (frame.opacity !== undefined) pose.opacity = frame.opacity;
  return pose;
}

/** Applies clipToken then durationToken; an unresolvable token leaves the authored values in place. */
function resolveTrackTiming(track: TimelineTrack, ds: ResolvedDesignSystem): TimelineTrack {
  if (!needsTimingResolution(track)) return track;
  const { durationToken, startAfterTrack: _follow, ...rest } = track;
  let plain = rest as TimelineTrack;

  if (plain.kind === 'pose' && plain.clipToken !== undefined) {
    const { clipToken, ...pose } = plain;
    const clip = readToken<MotionClipValue>(ds, clipToken, 'motion.clip');
    if (clip) {
      const { easingToken: _easing, springOverride: _spring, ...authored } = pose;
      plain = {
        ...authored,
        durationMs: clip.durationMs,
        interp: 'linear',
        keyframes: (clip.keyframes ?? []).map(toPoseKeyframe),
      };
    } else {
      plain = pose;
    }
  }

  const duration = readToken<DurationValue>(ds, durationToken, 'duration');
  return duration ? { ...plain, durationMs: duration.value } : plain;
}

/**
 * Returns `recipe` with concrete timing for the given design system. A recipe that uses none of the
 * token-bound timing fields is returned as is (same reference), so calling this per frame is cheap.
 */
export function resolveRecipeTiming(recipe: SituationRecipe, ds: ResolvedDesignSystem): SituationRecipe {
  if (!recipe.tracks.some(needsTimingResolution)) return recipe;

  const tracks = recipe.tracks.map((track) => resolveTrackTiming(track, ds));
  const indexById = new Map(recipe.tracks.map((track, i) => [track.id, i]));
  const startOf = (index: number, visiting: ReadonlySet<number>): number => {
    const { startMs, startAfterTrack } = recipe.tracks[index];
    const followed = startAfterTrack === undefined ? undefined : indexById.get(startAfterTrack);
    // Unknown or circular links are validation errors; here the track just keeps its own startMs
    if (followed === undefined || visiting.has(followed)) return startMs;
    return startMs + startOf(followed, new Set([...visiting, followed])) + tracks[followed].durationMs;
  };
  return {
    ...recipe,
    tracks: tracks.map((track, i) => {
      const startMs = startOf(i, new Set([i]));
      return startMs === track.startMs ? track : { ...track, startMs };
    }),
  };
}
