/**
 * @gdt/schema — Deterministic Genre-Spanning Situation & Game Juice Recipes
 * Designed for 100% pure time-function evaluation: State = evaluate(recipe, timeMs, seed).
 * Zero setTimeout, zero unseeded Math.random(), enabling instant freeze & backward scrubbing.
 */

import type { IntensityTier } from './audio.js';
import type {
  MotionUsageNote,
  ReducedMotionFallbackKind,
  SpringPhysicsValue,
  TokenRef,
} from './tokens.js';

export type ChoreographyPhase = 'anticipation' | 'impact' | 'hitstop' | 'followThrough';
export type ClockDomain = 'unscaledUI' | 'hitstopAware' | 'worldScaled';
export type AntiOverlapPolicy = 'none' | 'verticalStack' | 'fountainSpread' | 'mergeSum';

export type SituationDomain =
  | 'core-ui'
  | 'combat'
  | 'loot-progression'
  | 'card-strategy'
  | 'rhythm-arcade'
  | 'narrative-world';

export interface ConcurrencyPolicy {
  maxSimultaneous: number;
  throttleWindowMs: number;
  overflowMode: 'attenuate' | 'coalesce' | 'stealOldest';
}

export interface BaseTrackMeta {
  id: string;
  label: string;
  phase: ChoreographyPhase;
  startMs: number;
  durationMs: number;
  /** Duration token that overrides `durationMs` so the track follows theme timing */
  durationToken?: TokenRef;
  /** Id of the track this one follows: `startMs` then counts from the end of that track */
  startAfterTrack?: string;
  /** Optional target element role within the screen/component */
  targetRole?: string;
}

export interface PoseKeyframe {
  /** Normalized progress within the track: 0.0 to 1.0 */
  at: number;
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
  rotateDeg?: number;
  opacity?: number;
}

export interface PoseTrack extends BaseTrackMeta {
  kind: 'pose';
  interp: 'bezier' | 'spring' | 'linear' | 'stepped';
  easingToken?: TokenRef;
  springOverride?: SpringPhysicsValue;
  /** motion.clip token supplying keyframes and duration; authored `keyframes` may then be [] */
  clipToken?: TokenRef;
  keyframes: PoseKeyframe[];
  /**
   * Keep the final pose after the track ends, until the recipe ends. Exits need it: without it the
   * target returns to its neutral (visible) pose while longer tracks are still playing.
   */
  holdEnd?: boolean;
}

export type SurfaceFxKind =
  | 'flash'
  | 'sheenSweep'
  | 'shockwaveRing'
  | 'dissolve'
  | 'vignettePulse'
  | 'letterbox'
  | 'scanlineSweep';

export interface SurfaceFxTrack extends BaseTrackMeta {
  kind: 'surfaceFx';
  fxKind: SurfaceFxKind;
  colorToken: TokenRef;
  peakIntensity: number;
  /** Optional secondary size/thickness parameter in logical px */
  radiusOrThicknessPx?: number;
}

export type ParticleShapeKind = 'shard' | 'spark' | 'orb' | 'ring' | 'plus' | 'rune' | 'confetti';

export interface ParticleTrack extends BaseTrackMeta {
  kind: 'particle';
  shape: ParticleShapeKind;
  count: number;
  colorToken: TokenRef;
  secondaryColorToken?: TokenRef;
  speedPxPerSec: [number, number];
  angleDegRange: [number, number];
  sizePxRange: [number, number];
  gravityPxPerSec2: number;
  drag: number;
}

export interface FlightTrack extends BaseTrackMeta {
  kind: 'flight';
  fromAnchor: string;
  toAnchor: string;
  orbCount: number;
  staggerMs: number;
  arcHeightPx: number;
  trailLength: number;
  colorToken: TokenRef;
  arrivalBumpScale: number;
}

export interface ValueTrack extends BaseTrackMeta {
  kind: 'value';
  valueMode: 'lagGauge' | 'rollingCounter' | 'holdRing';
  fromValue: number;
  toValue: number;
  /** Hold time before lag bar begins catching up */
  lagHoldMs?: number;
  accentColorToken: TokenRef;
}

export interface TraumaTrack extends BaseTrackMeta {
  kind: 'trauma';
  traumaToken: TokenRef;
  /** Optional deterministic hitstop freeze window in ms */
  hitstopDurationMs?: number;
  /** Directional impulse bias angle in degrees (undefined = omnidirectional) */
  impulseAngleDeg?: number;
}

export interface SynthTrack extends BaseTrackMeta {
  kind: 'synth';
  soundEventId: string;
  comboStep?: number;
}

export type TimelineTrack =
  | PoseTrack
  | SurfaceFxTrack
  | ParticleTrack
  | FlightTrack
  | ValueTrack
  | TraumaTrack
  | SynthTrack;

export interface SituationRecipe {
  id: string;
  name: string;
  domain: SituationDomain;
  description: string;
  intensity: IntensityTier;
  clockDomain: ClockDomain;
  antiOverlapPolicy: AntiOverlapPolicy;
  concurrency: ConcurrencyPolicy;
  defaultSeed: number;
  /** Bound token paths referenced by this recipe (for fast Inspector & Feedback lookup) */
  tags: string[];
  tracks: TimelineTrack[];
  /** When to use this recipe, when not to, and what happens if it is interrupted */
  usage?: MotionUsageNote;
  /** Accessibility reduced-motion fallback behavior */
  reducedFallback?: ReducedMotionFallbackKind | 'none';
  /** motion.phase token whose stagger settings apply when the recipe plays per list item */
  staggerToken?: TokenRef;
}
