/**
 * @gdt/director — Deterministic Multi-Track Situation Recipe Evaluator
 * Evaluates exact Pose, SurfaceFX, Particles, Bezier Flights, Value Gauges, and Trauma^2 Shake
 * at any arbitrary `timeMs` with zero timers and zero side effects.
 */

import { resolveRecipeTiming, type ResolvedDesignSystem } from '@gdt/core';
import type {
  ChoreographyPhase,
  CubicBezierValue,
  FlightTrack,
  ParticleShapeKind,
  ParticleTrack,
  PoseKeyframe,
  PoseTrack,
  SituationRecipe,
  SpringPhysicsValue,
  SteppedMotionValue,
  SurfaceFxKind,
  SurfaceFxTrack,
  SynthTrack,
  TraumaBudgetValue,
  TraumaTrack,
  ValueTrack,
} from '@gdt/schema';
import {
  deterministicNoise1D,
  evaluateCubicBezier,
  evaluateSpringProgress,
  hashSeed,
  mulberry32,
} from './math.js';

export interface EvaluatedPose {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotateDeg: number;
  opacity: number;
}

export interface EvaluatedSurfaceFx {
  trackId: string;
  label: string;
  fxKind: SurfaceFxKind;
  colorCss: string;
  intensity: number;
  progress: number;
  radiusOrThicknessPx: number;
}

export interface EvaluatedParticle {
  index: number;
  trackId: string;
  shape: ParticleShapeKind;
  x: number;
  y: number;
  size: number;
  rotationDeg: number;
  alpha: number;
  colorCss: string;
}

export interface EvaluatedFlightOrb {
  trackId: string;
  orbIndex: number;
  fromAnchor: string;
  toAnchor: string;
  progress: number;
  arcHeightPx: number;
  colorCss: string;
  alpha: number;
  trailProgresses: number[];
}

export interface EvaluatedValueState {
  trackId: string;
  label: string;
  valueMode: ValueTrack['valueMode'];
  primaryValue: number;
  lagValue: number;
  progress01: number;
  accentColorCss: string;
}

export interface EvaluatedTraumaState {
  offsetX: number;
  offsetY: number;
  angleDeg: number;
  traumaLevel: number;
  inHitstop: boolean;
}

export interface ActiveTrackSummary {
  trackId: string;
  label: string;
  kind: string;
  phase: ChoreographyPhase;
  progress: number;
  startMs: number;
  endMs: number;
}

export interface EvaluatedRecipeFrame {
  recipeId: string;
  timeMs: number;
  totalDurationMs: number;
  seed: number;
  activePhase: ChoreographyPhase;
  pose: EvaluatedPose;
  surfaceFx: EvaluatedSurfaceFx[];
  particles: EvaluatedParticle[];
  flights: EvaluatedFlightOrb[];
  arrivalBumpScale: number;
  values: EvaluatedValueState[];
  shake: EvaluatedTraumaState;
  activeTracks: ActiveTrackSummary[];
}

/** Pass `ds` so token-bound timing counts; without it only the authored ms values are used. */
export function getRecipeTotalDurationMs(recipe: SituationRecipe, ds?: ResolvedDesignSystem): number {
  let maxEnd = 200;
  for (const trk of (ds ? resolveRecipeTiming(recipe, ds) : recipe).tracks) {
    maxEnd = Math.max(maxEnd, trk.startMs + trk.durationMs);
  }
  return maxEnd;
}

function resolveColorCss(ds: ResolvedDesignSystem, tokenRef?: string): string {
  if (!tokenRef) return '#ffffff';
  const path = tokenRef.startsWith('{') && tokenRef.endsWith('}') ? tokenRef.slice(1, -1) : tokenRef;
  return ds.compiledColors[path]?.rgbaCss ?? '#ffffff';
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fillKeyframeDefaults(kf: PoseKeyframe): Required<Omit<PoseKeyframe, 'at'>> & { at: number } {
  return {
    at: kf.at,
    x: kf.x ?? 0,
    y: kf.y ?? 0,
    scaleX: kf.scaleX ?? 1,
    scaleY: kf.scaleY ?? 1,
    rotateDeg: kf.rotateDeg ?? 0,
    opacity: kf.opacity ?? 1,
  };
}

function evaluatePoseTrack(
  trk: PoseTrack,
  localMs: number,
  ds: ResolvedDesignSystem
): EvaluatedPose {
  const kfs = trk.keyframes.map(fillKeyframeDefaults);
  if (kfs.length === 0) {
    return { x: 0, y: 0, scaleX: 1, scaleY: 1, rotateDeg: 0, opacity: 1 };
  }
  if (kfs.length === 1 || trk.durationMs <= 0) {
    return kfs[kfs.length - 1]!;
  }

  const norm = Math.max(0, Math.min(1, localMs / trk.durationMs));
  let segIdx = 0;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (norm >= kfs[i]!.at && norm <= kfs[i + 1]!.at) {
      segIdx = i;
      break;
    }
    if (norm > kfs[i + 1]!.at) segIdx = i;
  }

  const a = kfs[segIdx]!;
  const b = kfs[Math.min(kfs.length - 1, segIdx + 1)]!;
  const span = Math.max(1e-5, b.at - a.at);
  const segRawT = Math.max(0, Math.min(1, (norm - a.at) / span));

  let easedT = segRawT;
  const easingPath = trk.easingToken?.slice(1, -1);
  const tokenEntry = easingPath ? ds.tokens[easingPath] : undefined;

  if (trk.interp === 'spring') {
    const springSpec =
      trk.springOverride ??
      (tokenEntry?.type === 'motion.spring'
        ? (tokenEntry.resolvedValue as SpringPhysicsValue)
        : ({ responseMs: 180, dampingRatio: 0.72 } satisfies SpringPhysicsValue));
    const segElapsedMs = segRawT * span * trk.durationMs;
    easedT = evaluateSpringProgress(springSpec, segElapsedMs);
  } else if (trk.interp === 'bezier') {
    const bez: CubicBezierValue =
      tokenEntry?.type === 'cubicBezier'
        ? (tokenEntry.resolvedValue as CubicBezierValue)
        : [0.22, 1, 0.36, 1];
    easedT = evaluateCubicBezier(bez, segRawT);
  } else if (trk.interp === 'stepped') {
    easedT = Math.floor(segRawT * 6) / 6;
  }

  return {
    x: lerp(a.x, b.x, easedT),
    y: lerp(a.y, b.y, easedT),
    scaleX: lerp(a.scaleX, b.scaleX, easedT),
    scaleY: lerp(a.scaleY, b.scaleY, easedT),
    rotateDeg: lerp(a.rotateDeg, b.rotateDeg, easedT),
    opacity: Math.max(0, Math.min(1, lerp(a.opacity, b.opacity, segRawT))),
  };
}

/** Layers one track's pose onto the accumulated pose. */
function applyPose(target: EvaluatedPose, added: EvaluatedPose): void {
  target.x += added.x;
  target.y += added.y;
  target.scaleX *= added.scaleX;
  target.scaleY *= added.scaleY;
  target.rotateDeg += added.rotateDeg;
  target.opacity *= added.opacity;
}

function evaluateSurfaceFxTrack(
  trk: SurfaceFxTrack,
  localMs: number,
  ds: ResolvedDesignSystem
): EvaluatedSurfaceFx {
  const p = Math.max(0, Math.min(1, localMs / Math.max(1, trk.durationMs)));
  // Envelope shapes tailored per surface FX kind
  let env = 1 - p;
  if (trk.fxKind === 'flash') {
    env = Math.pow(1 - p, 2.2);
  } else if (trk.fxKind === 'sheenSweep' || trk.fxKind === 'scanlineSweep') {
    env = Math.sin(p * Math.PI);
  } else if (trk.fxKind === 'vignettePulse') {
    env = Math.sin(p * Math.PI) * (0.75 + 0.25 * Math.sin(p * Math.PI * 5));
  } else if (trk.fxKind === 'letterbox') {
    env = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
  } else if (trk.fxKind === 'shockwaveRing') {
    env = Math.pow(1 - p, 1.35);
  }

  return {
    trackId: trk.id,
    label: trk.label,
    fxKind: trk.fxKind,
    colorCss: resolveColorCss(ds, trk.colorToken),
    intensity: Math.max(0, Math.min(1, trk.peakIntensity * env)),
    progress: p,
    radiusOrThicknessPx: trk.radiusOrThicknessPx ?? 110,
  };
}

/** Closed-form ballistic + drag particle state at `localMs` using deterministic seeded PRNG */
function evaluateParticlesTrack(
  trk: ParticleTrack,
  localMs: number,
  seed: number,
  ds: ResolvedDesignSystem
): EvaluatedParticle[] {
  const out: EvaluatedParticle[] = [];
  const tSec = localMs / 1000;
  const p = Math.max(0, Math.min(1, localMs / Math.max(1, trk.durationMs)));
  const primaryCss = resolveColorCss(ds, trk.colorToken);
  const secondaryCss = trk.secondaryColorToken
    ? resolveColorCss(ds, trk.secondaryColorToken)
    : primaryCss;

  // Analytical exponential drag integral: k = -ln(clamp(drag)) * 4
  const clampedDrag = Math.max(0.25, Math.min(0.995, trk.drag));
  const k = -Math.log(clampedDrag) * 4.5;
  const dragDispFactor = k > 1e-4 ? (1 - Math.exp(-k * tSec)) / k : tSec;

  for (let i = 0; i < trk.count; i++) {
    const rng = mulberry32(hashSeed(seed, i, trk.startMs + trk.count));
    const angleRad = (lerp(trk.angleDegRange[0], trk.angleDegRange[1], rng()) * Math.PI) / 180;
    const speed = lerp(trk.speedPxPerSec[0], trk.speedPxPerSec[1], rng());
    const size = lerp(trk.sizePxRange[0], trk.sizePxRange[1], rng());
    const spinSpeed = (rng() - 0.5) * 420;
    const baseRot = rng() * 360;
    const useSecondary = rng() > 0.58;

    const vx0 = Math.cos(angleRad) * speed;
    const vy0 = Math.sin(angleRad) * speed;
    const x = vx0 * dragDispFactor;
    const y = vy0 * dragDispFactor + 0.5 * trk.gravityPxPerSec2 * tSec * tSec;
    const alpha = Math.pow(1 - p, 1.35);

    out.push({
      index: i,
      trackId: trk.id,
      shape: trk.shape,
      x,
      y,
      size: size * (0.6 + 0.4 * (1 - p * 0.5)),
      rotationDeg: baseRot + spinSpeed * tSec,
      alpha,
      colorCss: useSecondary ? secondaryCss : primaryCss,
    });
  }

  return out;
}

function evaluateFlightTrack(
  trk: FlightTrack,
  localMs: number,
  ds: ResolvedDesignSystem
): { orbs: EvaluatedFlightOrb[]; arrivalBump: number } {
  const orbs: EvaluatedFlightOrb[] = [];
  const colorCss = resolveColorCss(ds, trk.colorToken);
  let arrivalBump = 1;

  for (let i = 0; i < trk.orbCount; i++) {
    const orbStart = i * trk.staggerMs;
    const orbDur = Math.max(80, trk.durationMs - (trk.orbCount - 1) * trk.staggerMs);
    const orbElapsed = localMs - orbStart;
    if (orbElapsed < 0) continue;

    const rawP = orbElapsed / orbDur;
    if (rawP <= 1) {
      const easedP = evaluateCubicBezier([0.32, 0, 0.24, 1], Math.max(0, Math.min(1, rawP)));
      const trailProgresses: number[] = [];
      for (let s = 1; s <= trk.trailLength; s++) {
        const tp = Math.max(0, easedP - s * 0.045);
        trailProgresses.push(tp);
      }
      orbs.push({
        trackId: trk.id,
        orbIndex: i,
        fromAnchor: trk.fromAnchor,
        toAnchor: trk.toAnchor,
        progress: easedP,
        arcHeightPx: trk.arcHeightPx * (1 + (i % 3 - 1) * 0.18),
        colorCss,
        alpha: rawP > 0.9 ? (1 - rawP) / 0.1 : 1,
        trailProgresses,
      });
    } else if (rawP > 1 && rawP < 1.28) {
      const bumpT = (rawP - 1) / 0.28;
      const bump = 1 + (trk.arrivalBumpScale - 1) * Math.sin(bumpT * Math.PI);
      arrivalBump = Math.max(arrivalBump, bump);
    }
  }

  return { orbs, arrivalBump };
}

function evaluateValueTrack(
  trk: ValueTrack,
  localMs: number,
  ds: ResolvedDesignSystem
): EvaluatedValueState {
  const dur = Math.max(1, trk.durationMs);
  const p = Math.max(0, Math.min(1, localMs / dur));
  const colorCss = resolveColorCss(ds, trk.accentColorToken);

  if (trk.valueMode === 'lagGauge') {
    const holdMs = Math.min(dur * 0.75, trk.lagHoldMs ?? 240);
    const primaryValue = trk.toValue;
    let lagValue = trk.fromValue;
    if (localMs > holdMs) {
      const catchupP = Math.min(1, (localMs - holdMs) / Math.max(1, dur - holdMs));
      const eased = evaluateCubicBezier([0.22, 1, 0.36, 1], catchupP);
      lagValue = lerp(trk.fromValue, trk.toValue, eased);
    }
    return {
      trackId: trk.id,
      label: trk.label,
      valueMode: 'lagGauge',
      primaryValue,
      lagValue,
      progress01: p,
      accentColorCss: colorCss,
    };
  }

  if (trk.valueMode === 'rollingCounter') {
    const eased = evaluateCubicBezier([0.16, 1, 0.3, 1], p);
    const cur = Math.round(lerp(trk.fromValue, trk.toValue, eased));
    return {
      trackId: trk.id,
      label: trk.label,
      valueMode: 'rollingCounter',
      primaryValue: cur,
      lagValue: cur,
      progress01: p,
      accentColorCss: colorCss,
    };
  }

  // holdRing
  return {
    trackId: trk.id,
    label: trk.label,
    valueMode: 'holdRing',
    primaryValue: lerp(trk.fromValue, trk.toValue, p),
    lagValue: trk.toValue,
    progress01: p,
    accentColorCss: colorCss,
  };
}

function evaluateTraumaTracks(
  tracks: TraumaTrack[],
  timeMs: number,
  seed: number,
  ds: ResolvedDesignSystem
): EvaluatedTraumaState {
  let trauma = 0;
  let maxCap = 1;
  let maxOffsetPx = 0;
  let maxAngleDeg = 0;
  let freqHz = 28;
  let inHitstop = false;
  let biasX = 0;
  let biasY = 0;

  for (const trk of tracks) {
    if (timeMs < trk.startMs || timeMs > trk.startMs + trk.durationMs) continue;
    const localMs = timeMs - trk.startMs;
    const hitstopMs = trk.hitstopDurationMs ?? 0;
    if (hitstopMs > 0 && localMs <= hitstopMs) {
      inHitstop = true;
    }

    const tokenPath = trk.traumaToken.slice(1, -1);
    const spec = ds.tokens[tokenPath]?.resolvedValue as TraumaBudgetValue | undefined;
    if (!spec) continue;

    const decayElapsedSec = Math.max(0, (localMs - hitstopMs) / 1000);
    const remaining = Math.max(0, spec.addTrauma - spec.decayPerSec * decayElapsedSec);
    trauma = Math.min(spec.maxTrauma, trauma + remaining);
    maxCap = Math.max(maxCap, spec.maxTrauma);
    maxOffsetPx = Math.max(maxOffsetPx, spec.maxOffsetPx);
    maxAngleDeg = Math.max(maxAngleDeg, spec.maxAngleDeg);
    freqHz = Math.max(freqHz, spec.frequencyHz);

    if (trk.impulseAngleDeg !== undefined && decayElapsedSec < 0.09) {
      const impulseEnv = 1 - decayElapsedSec / 0.09;
      const rad = (trk.impulseAngleDeg * Math.PI) / 180;
      biasX += Math.cos(rad) * spec.maxOffsetPx * 0.55 * impulseEnv;
      biasY += Math.sin(rad) * spec.maxOffsetPx * 0.55 * impulseEnv;
    }
  }

  trauma = Math.min(maxCap, trauma);
  // Non-linear trauma^2 perceptual shake response!
  const shakeMag = trauma * trauma;
  const samplePos = (timeMs / 1000) * freqHz;

  // During hitstop, freeze into a crisp micro-vibration rather than loose drift
  const hitstopDamp = inHitstop ? 0.35 : 1.0;
  const nx = deterministicNoise1D(samplePos, seed + 11);
  const ny = deterministicNoise1D(samplePos + 37.3, seed + 29);
  const nr = deterministicNoise1D(samplePos + 91.7, seed + 53);

  return {
    offsetX: (nx * maxOffsetPx * shakeMag + biasX) * hitstopDamp,
    offsetY: (ny * maxOffsetPx * shakeMag + biasY) * hitstopDamp,
    angleDeg: nr * maxAngleDeg * shakeMag * hitstopDamp,
    traumaLevel: trauma,
    inHitstop,
  };
}

/** Pure, side-effect-free evaluation of an entire SituationRecipe at `timeMs` */
export function evaluateRecipeAtTime(
  sourceRecipe: SituationRecipe,
  ds: ResolvedDesignSystem,
  timeMs: number,
  seed = sourceRecipe.defaultSeed
): EvaluatedRecipeFrame {
  const recipe = resolveRecipeTiming(sourceRecipe, ds);
  const totalDurationMs = getRecipeTotalDurationMs(recipe);
  const clampedMs = Math.max(0, Math.min(totalDurationMs, timeMs));

  const pose: EvaluatedPose = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotateDeg: 0, opacity: 1 };
  const surfaceFx: EvaluatedSurfaceFx[] = [];
  const particles: EvaluatedParticle[] = [];
  const flights: EvaluatedFlightOrb[] = [];
  const values: EvaluatedValueState[] = [];
  const traumaTracks: TraumaTrack[] = [];
  const activeTracks: ActiveTrackSummary[] = [];
  let arrivalBumpScale = 1;
  let activePhase: ChoreographyPhase = 'followThrough';

  for (const trk of recipe.tracks) {
    if (trk.kind === 'trauma') traumaTracks.push(trk);

    const endMs = trk.startMs + trk.durationMs;
    const isActive = clampedMs >= trk.startMs && clampedMs <= endMs;
    if (isActive) {
      const localMs = clampedMs - trk.startMs;
      const progress = Math.max(0, Math.min(1, localMs / Math.max(1, trk.durationMs)));
      activeTracks.push({
        trackId: trk.id,
        label: trk.label,
        kind: trk.kind,
        phase: trk.phase,
        progress,
        startMs: trk.startMs,
        endMs,
      });
      activePhase = trk.phase;

      if (trk.kind === 'pose') {
        applyPose(pose, evaluatePoseTrack(trk, localMs, ds));
      } else if (trk.kind === 'surfaceFx') {
        surfaceFx.push(evaluateSurfaceFxTrack(trk, localMs, ds));
      } else if (trk.kind === 'particle') {
        particles.push(...evaluateParticlesTrack(trk, localMs, seed, ds));
      } else if (trk.kind === 'flight') {
        const fl = evaluateFlightTrack(trk, localMs, ds);
        flights.push(...fl.orbs);
        arrivalBumpScale = Math.max(arrivalBumpScale, fl.arrivalBump);
      } else if (trk.kind === 'value') {
        values.push(evaluateValueTrack(trk, localMs, ds));
      }
    } else if (trk.kind === 'pose' && trk.holdEnd && clampedMs > endMs) {
      // Holding is a state, not playback, so the track is left out of activeTracks
      applyPose(pose, evaluatePoseTrack(trk, trk.durationMs, ds));
    }
  }

  const shake = evaluateTraumaTracks(traumaTracks, clampedMs, seed, ds);
  if (shake.inHitstop) activePhase = 'hitstop';

  const steppedSpec = ds.tokens['motion.stepped.default']?.resolvedValue as
    | SteppedMotionValue
    | undefined;
  if (steppedSpec) {
    if (steppedSpec.pixelSnap > 0) {
      const snap = steppedSpec.pixelSnap;
      pose.x = Math.round(pose.x / snap) * snap;
      pose.y = Math.round(pose.y / snap) * snap;
      shake.offsetX = Math.round(shake.offsetX / snap) * snap;
      shake.offsetY = Math.round(shake.offsetY / snap) * snap;
      for (const pt of particles) {
        pt.x = Math.round(pt.x / snap) * snap;
        pt.y = Math.round(pt.y / snap) * snap;
      }
    }
    if (steppedSpec.scaleSteps > 0) {
      const step = 1 / steppedSpec.scaleSteps;
      pose.scaleX = Math.round(pose.scaleX / step) * step;
      pose.scaleY = Math.round(pose.scaleY / step) * step;
    }
  }

  return {
    recipeId: recipe.id,
    timeMs: clampedMs,
    totalDurationMs,
    seed,
    activePhase,
    pose,
    surfaceFx,
    particles,
    flights,
    arrivalBumpScale,
    values,
    shake,
    activeTracks,
  };
}

/** Returns SynthTracks whose `startMs` was crossed during forward advance `(prevMs, currMs]` */
export function collectCrossedSynthTracks(
  recipe: SituationRecipe,
  prevMs: number,
  currMs: number
): SynthTrack[] {
  if (currMs < prevMs) return [];
  const out: SynthTrack[] = [];
  for (const trk of recipe.tracks) {
    if (trk.kind !== 'synth') continue;
    const hitInitial = prevMs <= 0 && currMs >= 0 && trk.startMs === 0;
    const hitWindow = trk.startMs > prevMs && trk.startMs <= currMs;
    if (hitInitial || hitWindow) {
      out.push(trk);
    }
  }
  return out;
}
