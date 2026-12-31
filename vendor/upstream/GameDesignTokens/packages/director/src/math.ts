/**
 * @gdt/director — Seeded PRNG, Analytical Damped Spring Solver, and Cubic-Bezier Evaluator
 * 100% pure mathematical functions of time `t` and `seed` (zero mutable state).
 */

import type {
  MotionClipKeyframe,
  MotionClipValue,
  MotionFeedbackValue,
  MotionLoopValue,
  MotionPhaseValue,
  SpringPhysicsValue,
} from '@gdt/schema';

/** Lives in @gdt/core (the clip baker needs it too); re-exported to keep this package's API. */
export { evaluateCubicBezier } from '@gdt/core';

/** Deterministic 32-bit integer hash combining seed, particle/sample index, and channel salt */
export function hashSeed(seed: number, index = 0, salt = 0): number {
  let h = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Seeded PRNG returning deterministic floats in [0, 1) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic continuous 1D value noise in [-1, +1] for camera trauma shake */
export function deterministicNoise1D(x: number, seed: number): number {
  const xi = Math.floor(x);
  const xf = x - xi;
  const u = xf * xf * (3 - 2 * xf);
  const a = (hashSeed(seed, xi, 17) / 4294967295) * 2 - 1;
  const b = (hashSeed(seed, xi + 1, 17) / 4294967295) * 2 - 1;
  return a + (b - a) * u;
}

/**
 * Converts perceptual bounce [-0.35 .. +0.60] to physical dampingRatio (zeta).
 * bounce = 0.0 -> zeta = 1.0 (critically damped, zero overshoot)
 * bounce > 0.0 -> zeta = 1 - bounce (underdamped elastic)
 * bounce < 0.0 -> zeta = 1 / (1 + bounce) (overdamped heavy)
 */
export function bounceToDampingRatio(bounce: number): number {
  const b = Math.max(-0.35, Math.min(0.65, bounce));
  if (b >= 0) return Number(Math.max(0.28, 1 - b).toFixed(3));
  return Number(Math.min(1.55, 1 / (1 + b)).toFixed(3));
}

/** Converts physical dampingRatio (zeta) back to perceptual bounce [-0.35 .. +0.65]. */
export function dampingRatioToBounce(dampingRatio: number): number {
  const z = Math.max(0.28, Math.min(1.55, dampingRatio));
  if (z <= 1) return Number(Math.max(0, 1 - z).toFixed(2));
  return Number(Math.max(-0.35, 1 / z - 1).toFixed(2));
}

/**
 * Closed-form analytical step response of a damped harmonic oscillator from 0 -> 1.
 * Evaluates identically whether scrubbing forward or backward in time!
 */
export function evaluateSpringProgress(spring: SpringPhysicsValue, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  const tSec = elapsedMs / 1000;
  const responseSec = Math.max(0.03, spring.responseMs / 1000);
  const omega = (2 * Math.PI) / responseSec;
  const effectiveZeta =
    spring.domain === 'effects'
      ? Math.max(1.0, spring.dampingRatio)
      : Math.max(0.12, spring.dampingRatio);

  if (effectiveZeta < 0.999) {
    // Underdamped (bouncy / lively game feel)
    const omegaD = omega * Math.sqrt(1 - effectiveZeta * effectiveZeta);
    const envelope = Math.exp(-effectiveZeta * omega * tSec);
    const cosPart = Math.cos(omegaD * tSec);
    const sinPart = ((effectiveZeta * omega) / omegaD) * Math.sin(omegaD * tSec);
    return 1 - envelope * (cosPart + sinPart);
  }
  if (effectiveZeta <= 1.001) {
    // Critically damped (zero-slop tactical snap / Effects domain)
    const envelope = Math.exp(-omega * tSec);
    return 1 - envelope * (1 + omega * tSec);
  }
  // Overdamped (weighty settle)
  const rad = Math.sqrt(effectiveZeta * effectiveZeta - 1);
  const r1 = -omega * (effectiveZeta - rad);
  const r2 = -omega * (effectiveZeta + rad);
  const c2 = -r1 / (r2 - r1);
  const c1 = 1 - c2;
  return 1 - (c1 * Math.exp(r1 * tSec) + c2 * Math.exp(r2 * tSec));
}

/**
 * Estimates when a spring settles within `epsilon` of 1.0 (in ms), clamped cleanly for runtime schedules.
 */
export function estimateSpringSettlingMs(spring: SpringPhysicsValue, epsilon = 0.004): number {
  const responseMs = Math.max(40, spring.responseMs);
  const zeta =
    spring.domain === 'effects'
      ? Math.max(1.0, spring.dampingRatio)
      : Math.max(0.25, spring.dampingRatio);
  const maxSearchMs = Math.min(2400, Math.max(240, Math.round(responseMs * (6 / Math.min(1, zeta)))));
  const stepMs = 8;
  let lastUnsettledMs = stepMs;
  for (let t = stepMs; t <= maxSearchMs; t += stepMs) {
    const val = evaluateSpringProgress(spring, t);
    if (Math.abs(1 - val) > epsilon) {
      lastUnsettledMs = t;
    }
  }
  return Math.max(60, Math.min(2400, lastUnsettledMs + stepMs));
}

export interface SampledSpringCurve {
  durationMs: number;
  points: Array<{ t: number; value: number }>;
  /** Compiled Web target string: CSS linear(...) easing function */
  cssLinear: string;
}

/**
 * Samples an analytical spring into engine-agnostic normalized waypoints (for LUTs, UCurveFloat,
 * Unity AnimationCurve, Godot Curve) plus a pre-compiled CSS linear(...) string for Web targets.
 */
export function sampleSpringCurve(spring: SpringPhysicsValue, steps = 24): SampledSpringCurve {
  const clampedSteps = Math.max(8, Math.min(64, Math.round(steps)));
  const durationMs = estimateSpringSettlingMs(spring);
  const points: Array<{ t: number; value: number }> = [];

  for (let i = 0; i <= clampedSteps; i++) {
    const t = i / clampedSteps;
    const raw = i === 0 ? 0 : i === clampedSteps ? 1 : evaluateSpringProgress(spring, t * durationMs);
    points.push({ t: Number(t.toFixed(4)), value: Number(raw.toFixed(4)) });
  }

  const stops = points.map((p, idx) => {
    if (idx === 0) return '0';
    if (idx === points.length - 1) return '1';
    return `${p.value.toFixed(3)} ${(p.t * 100).toFixed(1)}%`;
  });

  return {
    durationMs,
    points,
    cssLinear: `linear(${stops.join(', ')})`,
  };
}

/**
 * Computes budget-governed per-item stagger delay in ms (universal across all engines).
 * Enforces `maxTotalStaggerMs` so long lists/grids never lag behind user reading speed.
 */
export function computeStaggerDelayMs(
  index: number,
  totalCount: number,
  phase: Pick<MotionPhaseValue, 'staggerMs' | 'maxTotalStaggerMs' | 'staggerCurve'>
): number {
  if (index <= 0 || totalCount <= 1 || phase.staggerMs <= 0) return 0;
  const maxIdx = totalCount - 1;
  const clampedIdx = Math.min(index, maxIdx);
  const rawTotal = maxIdx * phase.staggerMs;
  const budgetCap =
    phase.maxTotalStaggerMs && phase.maxTotalStaggerMs > 0
      ? Math.min(rawTotal, phase.maxTotalStaggerMs)
      : rawTotal;
  const u = clampedIdx / maxIdx;
  const curve = phase.staggerCurve ?? 'linear';
  const shaped =
    curve === 'easeOut'
      ? 1 - (1 - u) * (1 - u)
      : curve === 'easeIn'
        ? u * u
        : u;
  return Math.round(shaped * budgetCap);
}

/**
 * Computes progressive intensity/pitch damping multiplier for rapid repeated inputs.
 */
export function computeRepeatDampingScale(
  repeatIndex: number,
  feedback: Pick<MotionFeedbackValue, 'factor' | 'minScale'>
): number {
  if (repeatIndex <= 0) return 1;
  const decay = Math.max(0, Math.min(0.85, feedback.factor));
  const floor = Math.max(0.1, Math.min(1, feedback.minScale));
  return Number(Math.max(floor, Math.pow(1 - decay, repeatIndex)).toFixed(3));
}

/**
 * Asymptotic soft-boundary (rubber-band) offset formula usable in any engine scroll/drag container.
 */
export function computeRubberBandOffset(
  overscrollPx: number,
  dimensionPx: number,
  factor = 0.55
): number {
  if (overscrollPx === 0 || dimensionPx <= 0) return 0;
  const sign = overscrollPx < 0 ? -1 : 1;
  const absX = Math.abs(overscrollPx);
  const c = Math.max(0.05, Math.min(0.95, factor));
  const damped = (c * absX * dimensionPx) / (dimensionPx + c * absX);
  return Number((sign * damped).toFixed(2));
}

/**
 * Evaluates an autonomous Loop animation waveform into a normalized value in [0, amplitude].
 */
export function evaluateLoopWaveform(elapsedMs: number, loop: MotionLoopValue): number {
  const period = Math.max(100, loop.periodMs);
  const rest = Math.max(0, loop.restIntervalMs);
  const cycle = period + rest;
  const shifted = ((elapsedMs + loop.phaseOffsetMs) % cycle + cycle) % cycle;
  if (shifted > period) return 0;
  const u = shifted / period;
  const amp = Math.max(0, Math.min(1, loop.amplitude));
  switch (loop.waveform) {
    case 'sine':
      return amp * (0.5 - 0.5 * Math.cos(u * 2 * Math.PI));
    case 'pulse':
      return amp * Math.pow(Math.sin(u * Math.PI), 2);
    case 'sweep':
      return amp * u;
    case 'stepped':
      return amp * (Math.floor(u * 4) / 3);
  }
}

export interface EvaluatedMotionClipPose {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
  rotateDeg: number;
  opacity: number;
  brightness: number;
  glow: number;
  sheenProgress: number;
}

const NEUTRAL_CLIP_POSE: EvaluatedMotionClipPose = {
  translateX: 0,
  translateY: 0,
  scaleX: 1,
  scaleY: 1,
  rotateDeg: 0,
  opacity: 1,
  brightness: 1,
  glow: 0,
  sheenProgress: -0.4,
};

/** Computes full cycle duration in ms (including optional restIntervalMs for autonomous loops) */
export function resolveClipCycleMs(clip: MotionClipValue): number {
  const active = Math.max(40, Number(clip.durationMs) || 200);
  const rest = clip.iterations === 0 ? Math.max(0, Number(clip.restIntervalMs) || 0) : 0;
  return active + rest;
}

function resolveClipChannel(kf: MotionClipKeyframe, key: keyof EvaluatedMotionClipPose): number {
  const v = kf[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : NEUTRAL_CLIP_POSE[key];
}

/**
 * Pure deterministic time-function evaluator for engine-agnostic `motion.clip` tokens.
 * Identical logic maps cleanly to Unreal, Unity, Godot, and Web runtimes.
 */
export function evaluateMotionClip(
  elapsedMs: number,
  clip: MotionClipValue,
  motionScale = 1
): EvaluatedMotionClipPose {
  const kfs = [...(clip.keyframes ?? [])].sort((a, b) => a.at - b.at);
  if (kfs.length === 0) return { ...NEUTRAL_CLIP_POSE };

  const activeMs = Math.max(40, Number(clip.durationMs) || 200);
  const restMs = clip.iterations === 0 ? Math.max(0, Number(clip.restIntervalMs) || 0) : 0;
  const cycleMs = activeMs + restMs;

  let localMs = Math.max(0, elapsedMs);
  if (clip.iterations === 0) {
    localMs = ((localMs % cycleMs) + cycleMs) % cycleMs;
    if (localMs > activeMs) {
      return {
        ...NEUTRAL_CLIP_POSE,
        ...kfs[kfs.length - 1],
      };
    }
  } else {
    const totalMs = activeMs * Math.max(1, clip.iterations);
    if (localMs >= totalMs) {
      localMs = activeMs;
    } else {
      localMs = localMs % activeMs;
    }
  }

  const u = Math.max(0, Math.min(1, localMs / activeMs));
  let prev = kfs[0]!;
  let next = kfs[kfs.length - 1]!;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i]!;
    const b = kfs[i + 1]!;
    if (u >= a.at && u <= b.at) {
      prev = a;
      next = b;
      break;
    }
  }
  if (u <= kfs[0]!.at) {
    prev = kfs[0]!;
    next = kfs[0]!;
  } else if (u >= kfs[kfs.length - 1]!.at) {
    prev = kfs[kfs.length - 1]!;
    next = kfs[kfs.length - 1]!;
  }

  const span = Math.max(1e-6, next.at - prev.at);
  const segT = next.at === prev.at ? 0 : Math.max(0, Math.min(1, (u - prev.at) / span));
  const lerpCh = (key: keyof EvaluatedMotionClipPose) => {
    const a = resolveClipChannel(prev, key);
    const b = resolveClipChannel(next, key);
    return a + (b - a) * segT;
  };

  const sScale = Math.max(0, Math.min(1.5, motionScale));
  const rawScaleX = lerpCh('scaleX');
  const rawScaleY = lerpCh('scaleY');
  return {
    translateX: Number((lerpCh('translateX') * sScale).toFixed(2)),
    translateY: Number((lerpCh('translateY') * sScale).toFixed(2)),
    scaleX: Number((1 + (rawScaleX - 1) * sScale).toFixed(4)),
    scaleY: Number((1 + (rawScaleY - 1) * sScale).toFixed(4)),
    rotateDeg: Number((lerpCh('rotateDeg') * sScale).toFixed(2)),
    opacity: Number(Math.max(0, Math.min(1, lerpCh('opacity'))).toFixed(3)),
    brightness: Number(Math.max(0.2, Math.min(2.5, lerpCh('brightness'))).toFixed(3)),
    glow: Number(Math.max(0, Math.min(1, lerpCh('glow'))).toFixed(3)),
    sheenProgress: Number(lerpCh('sheenProgress').toFixed(3)),
  };
}

function toClipKebab(id: string): string {
  return id
    .replace(/^motion\.clip\./, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function formatClipEasingCss(clip: MotionClipValue): string {
  const ref = clip.easingRef;
  if (Array.isArray(ref) && ref.length === 4) {
    return `cubic-bezier(${ref[0]}, ${ref[1]}, ${ref[2]}, ${ref[3]})`;
  }
  if (ref && typeof ref === 'object' && 'responseMs' in ref && 'dampingRatio' in ref) {
    return sampleSpringCurve(ref as SpringPhysicsValue, 16).cssLinear;
  }
  return clip.trigger === 'loop' ? 'ease-in-out' : 'cubic-bezier(0.2, 0.85, 0.3, 1)';
}

export interface CompiledMotionClipCss {
  slug: string;
  keyframeName: string;
  className: string;
  cycleMs: number;
  css: string;
}

/**
 * Compiles an engine-agnostic `motion.clip` token into Web CSS `@keyframes` + `.gdt-clip-*` utility class.
 * Called ONLY by Web targets (`@gdt/renderer-web` & `@gdt/handoff` web-css).
 */
export function compileMotionClipToCss(
  tokenPathOrName: string,
  clip: MotionClipValue
): CompiledMotionClipCss {
  const slug = toClipKebab(tokenPathOrName) || 'custom';
  const keyframeName = `gdt-clip-${slug}`;
  const className = `gdt-clip-${slug}`;
  const activeMs = Math.max(40, Number(clip.durationMs) || 200);
  const restMs = clip.iterations === 0 ? Math.max(0, Number(clip.restIntervalMs) || 0) : 0;
  const cycleMs = activeMs + restMs;
  const activeRatio = cycleMs > 0 ? activeMs / cycleMs : 1;

  const sorted = [...(clip.keyframes ?? [])].sort((a, b) => a.at - b.at);
  const hasTransform = sorted.some(
    (k) =>
      k.translateX !== undefined ||
      k.translateY !== undefined ||
      k.scaleX !== undefined ||
      k.scaleY !== undefined ||
      k.rotateDeg !== undefined
  );
  const hasOpacity = sorted.some((k) => k.opacity !== undefined);
  const hasBrightness = sorted.some((k) => k.brightness !== undefined);
  const hasGlow = sorted.some((k) => k.glow !== undefined);
  const hasSheen = sorted.some((k) => k.sheenProgress !== undefined);

  const renderStop = (kf: MotionClipKeyframe, pct: number): string => {
    const props: string[] = [];
    if (hasTransform) {
      const tx = kf.translateX ?? 0;
      const ty = kf.translateY ?? 0;
      const sx = kf.scaleX ?? 1;
      const sy = kf.scaleY ?? 1;
      const rot = kf.rotateDeg ?? 0;
      const parts: string[] = [];
      if (tx !== 0 || ty !== 0 || sorted.some((x) => x.translateX !== undefined || x.translateY !== undefined)) {
        parts.push(`translate3d(${tx}px, ${ty}px, 0)`);
      }
      if (sx !== 1 || sy !== 1 || sorted.some((x) => x.scaleX !== undefined || x.scaleY !== undefined)) {
        parts.push(sx === sy ? `scale(${sx})` : `scale(${sx}, ${sy})`);
      }
      if (rot !== 0 || sorted.some((x) => x.rotateDeg !== undefined)) {
        parts.push(`rotate(${rot}deg)`);
      }
      if (parts.length > 0) props.push(`transform: ${parts.join(' ')}`);
    }
    if (hasOpacity) {
      props.push(`opacity: ${kf.opacity ?? 1}`);
    }
    if (hasBrightness) {
      props.push(`filter: brightness(${kf.brightness ?? 1})`);
    }
    if (hasGlow) {
      const g = Math.max(0, Math.min(1, kf.glow ?? 0));
      const blur = Math.round(4 + g * 18);
      const alpha = Math.round(g * 68);
      props.push(
        `box-shadow: 0 0 ${blur}px color-mix(in srgb, var(--gdt-color-accent-primary, #60a5fa) ${alpha}%, transparent)`
      );
    }
    if (hasSheen) {
      const sp = kf.sheenProgress ?? -0.4;
      props.push(`--gdt-sheen-progress: ${sp}`);
      props.push(`background-position: ${Math.round(sp * 100)}% 50%`);
    }
    return `  ${pct.toFixed(1)}% { ${props.join('; ')}; }`;
  };

  const stopLines = sorted.map((kf) => renderStop(kf, Math.max(0, Math.min(100, kf.at * activeRatio * 100))));
  if (restMs > 0 && sorted.length > 0) {
    stopLines.push(renderStop(sorted[sorted.length - 1]!, 100));
  }

  const iterStr = clip.iterations === 0 ? 'infinite' : String(Math.max(1, Math.round(clip.iterations)));
  const fillMode = clip.iterations === 0 ? 'none' : 'both';
  const easeStr = formatClipEasingCss(clip);
  const durVar = `var(--gdt-motion-clip-${slug}-duration, ${cycleMs}ms)`;

  const css = [
    `@keyframes ${keyframeName} {`,
    ...stopLines,
    `}`,
    `.${className} { animation: ${keyframeName} ${durVar} ${easeStr} ${iterStr} ${fillMode}; }`,
  ].join('\n');

  return { slug, keyframeName, className, cycleMs, css };
}
