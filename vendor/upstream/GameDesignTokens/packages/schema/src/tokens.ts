/**
 * @gdt/schema — Core Token, Color Science, Ergonomics, and Localization Schemas
 * Strictly zero raw CSS strings or engine-coupled asset paths.
 */

import type { ComponentStyleValue } from './component-styles.js';

export type TokenRef = `{${string}}`;

export function isTokenRef(value: unknown): value is TokenRef {
  return typeof value === 'string' && value.startsWith('{') && value.endsWith('}') && value.length > 2;
}

/** Perceptually uniform OKLCH color specification */
export interface OklchColorValue {
  /** Perceptual lightness: 0.0 (black) to 1.0 (white) */
  l: number;
  /** Perceptual chroma: 0.0 (achromatic) to ~0.37 (vivid) */
  c: number;
  /** Hue angle in degrees: 0 to 360 */
  h: number;
  /** Opacity: 0.0 to 1.0 (default 1.0) */
  alpha?: number;
  /** Optional HDR emissive boost multiplier (1.0 = SDR paper-white, >1.0 = bloom/glow highlight) */
  hdrMultiplier?: number;
}

export interface CompiledColor {
  oklch: OklchColorValue;
  hex: string;
  rgbaCss: string;
  srgb: [number, number, number, number];
  linear: [number, number, number, number];
}

export interface DimensionValue {
  value: number;
  unit: 'px' | 'rem' | '%';
}

export interface DurationValue {
  value: number;
  unit: 'ms';
}

export type CubicBezierValue = [number, number, number, number];

export type ShapeSilhouette =
  | 'rect'
  | 'rounded'
  | 'chamfer'
  | 'notch'
  | 'octagon'
  | 'skew';

export interface GameShapeValue {
  silhouette: ShapeSilhouette;
  /** Corner sizes [topStart, topEnd, bottomEnd, bottomStart] in logical px */
  corners: [number, number, number, number];
  /** Optional skew angle in degrees for dynamic action/JRPG style panels */
  skewDeg?: number;
}

export type InnerStrokeStyle = 'none' | 'solid' | 'stitch' | 'dashed' | 'double';
export type OrnamentKind =
  | 'none'
  | 'bracket'
  | 'diamond'
  | 'tack'
  | 'filigree'
  | 'rune'
  | 'stepped'
  | 'crosshair';

export interface GameFrameValue {
  strokeWidth: number;
  insetOffset: number;
  innerStrokeStyle: InnerStrokeStyle;
  innerStrokeOpacity: number;
  ornamentKind: OrnamentKind;
  ornamentSize: number;
  /** Tactile 3D bottom lip/bevel depth in logical px */
  bottomLipDepth: number;
  /** Divider motif style inside panels */
  dividerStyle: 'line' | 'perforated' | 'diamondRule' | 'techTick' | 'ornateCrest';
}

export type SurfacePatternKind =
  | 'none'
  | 'diagonalHatch'
  | 'linen'
  | 'noise'
  | 'scanline'
  | 'halftone'
  | 'arcaneGrid';

export interface GameSurfaceValue {
  fill: TokenRef;
  pattern: {
    kind: SurfacePatternKind;
    angleDeg: number;
    spacingPx: number;
    opacity: number;
  };
  /** Maximum 1 root pass per screen enforced by validator; child surfaces use fallbackFill */
  glassBlurPx: number;
  fallbackFill: TokenRef;
  /** Top specular highlight / sheen intensity (0..1) */
  sheenIntensity: number;
}

/** Guarantees readability of HUD elements over bright snowfields, dark caves, or noisy 3D combat */
export interface GameHudContrastValue {
  minContrastRatio: number;
  backplateFill: TokenRef;
  backplateOpacity: number;
  textHaloWidthPx: number;
  textHaloColor: TokenRef;
  keylineOpacity: number;
}

export type SpringDomainKind = 'spatial' | 'effects';
export type MotionSchemeKind = 'productive' | 'expressive';

/** Analytical damped harmonic oscillator (preserves velocity across rapid input interrupts) */
export interface SpringPhysicsValue {
  /** Undamped response time in ms (smaller = snappier) */
  responseMs: number;
  /** Damping ratio: <1 bouncy/elastic, 1.0 critically damped, >1 overdamped heavy */
  dampingRatio: number;
  mass?: number;
  /**
   * Orthogonal motion domain (engine-agnostic):
   * - 'spatial': position, size, scale, rotation, shape (may allow controlled overshoot)
   * - 'effects': opacity, color, elevation, surface glow (strictly critically damped >= 1.0, zero overshoot)
   */
  domain?: SpringDomainKind;
  /**
   * Perceptual bounce shorthand (-0.35 overdamped .. 0.0 smooth/critical .. +0.55 elastic).
   * Synchronized with dampingRatio so designers can author intuitively while engines consume physics constants.
   */
  bounce?: number;
  /** Interaction frequency / intent scheme */
  scheme?: MotionSchemeKind;
}

export interface SteppedMotionValue {
  /** Quantize translation to multiples of N logical px (0 = smooth) */
  pixelSnap: number;
  /** Quantize scale/reveal into N discrete sprite-like steps (0 = smooth) */
  scaleSteps: number;
}

/** Non-linear trauma^2 shake model preventing AoE multi-hit shake explosion */
export interface TraumaBudgetValue {
  addTrauma: number;
  maxTrauma: number;
  decayPerSec: number;
  maxOffsetPx: number;
  maxAngleDeg: number;
  frequencyHz: number;
}

/** Dual-encoding contract: game meaning is NEVER carried by color alone */
export interface DualEncodedSemanticValue {
  label: string;
  color: OklchColorValue | TokenRef;
  iconId: string;
  pattern: 'solid' | 'diagonalStripe' | 'dots' | 'doubleRing' | 'chevronUp' | 'chevronDown' | 'pulseOutline';
  badgeShape: 'circle' | 'diamond' | 'hexagon' | 'shield' | 'triangle' | 'star' | 'pill';
}

/** Elevation shadow specification (supports both soft depth shadows and hard-edge offset shadows) */
export interface GameElevationValue {
  offsetY: number;
  blurPx: number;
  spreadPx: number;
  opacity: number;
  hardEdge?: boolean;
}

/** Backdrop separation scrim specification (dimming + optional backdrop blur) */
export interface GameScrimValue {
  dimOpacity: number;
  blurPx: number;
}

/** Universal genre-neutral control state reaction delta */
export interface GameInteractionStateValue {
  /** Perceptual OKLCH lightness shift (-0.25 .. +0.25) */
  lightnessDelta: number;
  /** Transform scale multiplier (e.g. 1.02 hover, 0.97 pressed) */
  scale: number;
  /** Vertical travel in logical px (negative = lift, positive = press down) */
  offsetYPx: number;
  /** Border contrast / accent mix boost (0..1) */
  borderBoost: number;
  /** Focus / selection ring width in px */
  ringWidthPx: number;
  /** Focus / selection ring offset in px */
  ringOffsetPx: number;
  /** Ambient halo / glow intensity (0..1) */
  glowIntensity: number;
  /** Overall opacity (e.g. 0.45 for disabled) */
  opacity: number;
  /** Chroma / saturation multiplier (e.g. 0.35 for disabled) */
  saturationScale: number;
}

export type StaggerCurveKind = 'linear' | 'easeOut' | 'easeIn';

/** In / Out transition choreography specification */
export interface MotionPhaseValue {
  durationMs: number;
  easing: CubicBezierValue;
  offsetYPx: number;
  scaleFrom: number;
  staggerMs: number;
  /** Maximum total stagger spread in ms regardless of item count (e.g. <= 500ms budget) */
  maxTotalStaggerMs?: number;
  /** Index-to-delay distribution curve ('easeOut' compresses tail items smoothly) */
  staggerCurve?: StaggerCurveKind;
  /** Whether stagger applies on exit phases (default false — exits clear swiftly together) */
  applyStaggerOnExit?: boolean;
}

export type LoopWaveformKind = 'sine' | 'pulse' | 'sweep' | 'stepped';
export type ReducedMotionFallbackKind = 'static' | 'opacityOnly' | 'borderOnly';

/** Autonomous non-interactive Loop animation specification (Ambient / Focus / Attention) */
export interface MotionLoopValue {
  periodMs: number;
  restIntervalMs: number;
  amplitude: number;
  waveform: LoopWaveformKind;
  phaseOffsetMs: number;
  reducedMotionFallback: ReducedMotionFallbackKind;
}

export type TransitionTopologyKind =
  | 'lateralPeer'
  | 'hierarchicalPush'
  | 'sharedContainer'
  | 'overlayModal';

export type InterruptPolicyKind = 'retarget' | 'reverse' | 'snap' | 'queue';
export type LayerRelationKind = 'sameLayerPush' | 'higherLayerOverlay';

/**
 * Engine-agnostic screen/view transition topology, cross-overlap, and interruption contract.
 * Maps uniformly to Unreal CommonUI stacks, Unity UI navigation, Godot SceneTree, and Web.
 */
export interface MotionTransitionValue {
  topology: TransitionTopologyKind;
  layerRelation: LayerRelationKind;
  /** Fraction [0..1] of outgoing duration overlapped by incoming view (0 = sequential, 0.5 = half-overlapped) */
  overlapRatio: number;
  /** Primary axis travel distance in logical px */
  travelPx: number;
  /** Scale delta applied during depth/container transitions (1.0 = no scale) */
  scaleDelta: number;
  /** Behavior when a new navigation/state trigger arrives mid-flight */
  interruptPolicy: InterruptPolicyKind;
  /** Whether player/user input remains unblocked during transition playback */
  allowMidFlightInput: boolean;
  /** Minimum normalized progress [0..1] required before exit unless overridden (0 = instant interrupt) */
  exitTimeRatio: number;
  /** Spatial spring reference (transform/layout) */
  spatialSpring: SpringPhysicsValue | TokenRef;
  /** Effects spring reference (opacity/color/scrim — strictly zero overshoot) */
  effectsSpring: SpringPhysicsValue | TokenRef;
}

export type MotionFeedbackKind =
  | 'holdConfirm'
  | 'valueDelta'
  | 'loadingCrossfade'
  | 'boundaryResistance'
  | 'repeatDamping';

/**
 * Engine-agnostic interaction guardrail and data-delta micro-choreography contract.
 */
export interface MotionFeedbackValue {
  kind: MotionFeedbackKind;
  /** Primary duration in ms (hold time, roll time, crossfade, snap-back, or repeat window) */
  durationMs: number;
  /** Secondary duration in ms (cancel rollback, gauge catch-up lag, or shimmer period) */
  secondaryDurationMs: number;
  /** Primary intensity / resistance / decay factor (0..1) */
  factor: number;
  /** Minimum scale floor (compression floor, rubber-band limit, or repeat damping floor) */
  minScale: number;
  /** Maximum discrete update rate in Hz (0 = continuous per-frame) */
  maxUpdateHz: number;
}

export type InputModalityKind = 'pointer' | 'gamepad' | 'touch';

/**
 * Input-modality-aware motion scaling & traveling focus contract across PC, Console, and Mobile.
 */
export interface MotionInputProfileValue {
  modality: InputModalityKind;
  /** Global spatial motion amplitude multiplier for this input device */
  motionScale: number;
  /** Hover reaction weight (1.0 pointer, 0.0 touch) */
  hoverWeight: number;
  /** Traveling focus indicator transition duration in ms (0 = instant snap) */
  focusTravelMs: number;
  /** Spring curve driving the traveling focus indicator */
  focusTravelSpring: SpringPhysicsValue | TokenRef;
  /** Press compression feedback multiplier */
  pressScaleWeight: number;
}

export type MotionAccessibilityTier = 'full' | 'reduced' | 'minimal';

/**
 * Universal vestibular & photosensitivity motion safety policy (Xbox XAG 117/118, WCAG 2.3).
 */
export interface MotionAccessibilityValue {
  defaultTier: MotionAccessibilityTier;
  /** Spatial displacement/scale multiplier when Reduced Motion is active (0..1) */
  reducedMotionScale: number;
  /** Cross-fade duration (ms) replacing spatial travel in Reduced Motion mode */
  reducedCrossfadeMs: number;
  /** Pause all autonomous non-interactive loops when Reduced/Minimal is active (XAG 117) */
  pauseAutonomousLoops: boolean;
  /** Hard photosensitivity flash rate ceiling in Hz (XAG 118 / WCAG <= 3.0 Hz) */
  maxFlashHz: number;
  /** Maximum total stagger budget in ms across a list/grid entrance */
  maxTotalStaggerMs: number;
  /** Recommended latency ceiling (ms) for high-frequency productive interactions */
  maxProductiveDurationMs: number;
}

export type MotionClipTrigger = 'state' | 'event' | 'loop' | 'enter' | 'exit';

/**
 * Engine-agnostic normalized keyframe stop (at: 0..1) for reusable micro-animations.
 * Contains ONLY properties universally compilable across Unreal, Unity, Godot, and Web.
 */
export interface MotionClipKeyframe {
  /** Normalized progress across clip duration: 0.0 to 1.0 */
  at: number;
  /** Horizontal displacement in logical px */
  translateX?: number;
  /** Vertical displacement in logical px */
  translateY?: number;
  /** Horizontal scale multiplier (1.0 = neutral) */
  scaleX?: number;
  /** Vertical scale multiplier (1.0 = neutral) */
  scaleY?: number;
  /** Rotation in degrees */
  rotateDeg?: number;
  /** Opacity in [0..1] */
  opacity?: number;
  /** Relative brightness / emissive multiplier (1.0 = neutral) */
  brightness?: number;
  /** Normalized glow halo intensity (0..1) */
  glow?: number;
  /** Normalized specular sheen sweep progress (-0.4..1.4) */
  sheenProgress?: number;
}

/**
 * Engine-agnostic micro-animation clip token.
 * Replaces ad-hoc raw CSS @keyframes with structured, auditable, multi-engine keyframe data.
 */
export interface MotionClipValue {
  trigger: MotionClipTrigger;
  domain: SpringDomainKind;
  /** Primary cycle duration in ms */
  durationMs: number;
  /** Optional timing token reference so global timing changes propagate automatically */
  durationRef?: DurationValue | SpringPhysicsValue | MotionLoopValue | TokenRef;
  /** Optional easing or spring curve reference */
  easingRef?: CubicBezierValue | SpringPhysicsValue | TokenRef;
  /** Iteration count (0 = infinite autonomous loop) */
  iterations: number;
  /** Optional rest interval in ms between infinite loop cycles (XAG 118 <= 3Hz compliance) */
  restIntervalMs?: number;
  /** Accessibility reduced-motion fallback behavior */
  reducedFallback: ReducedMotionFallbackKind | 'none';
  /** Ordered normalized keyframes (at: 0..1) */
  keyframes: MotionClipKeyframe[];
  /** When to use this clip, when not to, and what happens if it is interrupted */
  usage?: MotionUsageNote;
}

/** Purpose note carried by reusable motion so people and agents pick clips by intent, not by look. */
export interface MotionUsageNote {
  when: string;
  avoid: string;
  interrupt: InterruptPolicyKind;
}

/** Property driven by one clip track. `scale` drives scaleX and scaleY together. */
export type MotionTrackProp =
  | 'opacity'
  | 'translateX'
  | 'translateY'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'rotateDeg'
  | 'brightness'
  | 'glow'
  | 'sheenProgress';

/**
 * One property moving from A to B with its own timing and easing.
 * Before its first track a property holds `from`; after a track it holds that track's `to`.
 */
export interface MotionClipTrack {
  prop: MotionTrackProp;
  from: number;
  to: number;
  duration: DurationValue | TokenRef;
  /** Wait before starting, measured from the clip start (or from the `after` anchor) */
  delay?: DurationValue | TokenRef;
  /**
   * 'previous' = start when the closest earlier-listed track of the same property ends.
   * Keeps consecutive tracks contiguous however theme and macro scaling change durations.
   */
  after?: 'previous';
  /** Defaults to linear */
  ease?: CubicBezierValue | TokenRef;
}

/**
 * Authoring form of a clip: independent per-property tracks. @gdt/core bakes it into a plain
 * `MotionClipValue` during composition, so consumers of resolved tokens only ever see keyframes.
 */
export interface MotionClipTracksValue
  extends Pick<MotionClipValue, 'trigger' | 'domain' | 'iterations' | 'restIntervalMs' | 'reducedFallback' | 'usage'> {
  tracks: MotionClipTrack[];
  /** `tracks` and `keyframes` are mutually exclusive */
  keyframes?: never;
}

export type TokenType =
  | 'color'
  | 'dimension'
  | 'duration'
  | 'number'
  | 'fontFamily'
  | 'fontWeight'
  | 'cubicBezier'
  | 'game.shape'
  | 'game.frame'
  | 'game.surface'
  | 'game.hudContrast'
  | 'game.elevation'
  | 'game.scrim'
  | 'game.interactionState'
  | 'motion.spring'
  | 'motion.stepped'
  | 'motion.phase'
  | 'motion.loop'
  | 'motion.transition'
  | 'motion.feedback'
  | 'motion.inputProfile'
  | 'motion.accessibility'
  | 'motion.clip'
  | 'juice.trauma'
  | 'semantic.dual'
  | 'component.style';

export interface TokenValueMap {
  color: OklchColorValue | TokenRef;
  dimension: DimensionValue | TokenRef;
  duration: DurationValue | TokenRef;
  number: number | TokenRef;
  fontFamily: string[] | TokenRef;
  fontWeight: number | TokenRef;
  cubicBezier: CubicBezierValue | TokenRef;
  'game.shape': GameShapeValue | TokenRef;
  'game.frame': GameFrameValue | TokenRef;
  'game.surface': GameSurfaceValue | TokenRef;
  'game.hudContrast': GameHudContrastValue | TokenRef;
  'game.elevation': GameElevationValue | TokenRef;
  'game.scrim': GameScrimValue | TokenRef;
  'game.interactionState': GameInteractionStateValue | TokenRef;
  'motion.spring': SpringPhysicsValue | TokenRef;
  'motion.stepped': SteppedMotionValue | TokenRef;
  'motion.phase': MotionPhaseValue | TokenRef;
  'motion.loop': MotionLoopValue | TokenRef;
  'motion.transition': MotionTransitionValue | TokenRef;
  'motion.feedback': MotionFeedbackValue | TokenRef;
  'motion.inputProfile': MotionInputProfileValue | TokenRef;
  'motion.accessibility': MotionAccessibilityValue | TokenRef;
  'motion.clip': MotionClipValue | MotionClipTracksValue | TokenRef;
  'juice.trauma': TraumaBudgetValue | TokenRef;
  'semantic.dual': DualEncodedSemanticValue | TokenRef;
  'component.style': ComponentStyleValue | TokenRef;
}

export type TokenValue = TokenValueMap[TokenType];

/**
 * Token tier (3-layer reference direction):
 * - 'ref'  : raw value palette (e.g. ref.color.amber.500). Never bound directly by screens.
 * - 'sys'  : semantic role (e.g. color.text.primary). The default layer screens bind to.
 * - 'comp' : component-scoped value (e.g. shape.button, frame.panel, surface.card).
 * References may only point downward or sideways: comp -> sys|ref|comp, sys -> sys|ref, ref -> ref.
 * When omitted, the tier is inferred from the path (see @gdt/core `resolveTokenTier`).
 */
export type TokenTier = 'ref' | 'sys' | 'comp';

export interface TokenNode<T extends TokenType = TokenType> {
  $type: T;
  $value: TokenValueMap[T];
  $description?: string;
  /** Explicit tier. Omit to infer from the path. */
  $tier?: TokenTier;
}

export interface TokenTree {
  [key: string]: TokenNode | TokenTree;
}

export function isTokenNode(obj: unknown): obj is TokenNode {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    '$type' in obj &&
    '$value' in obj
  );
}

/**
 * Canonical 1st-stage 5-Pillar Core Game Design Token contract.
 * Platform-agnostic design data grounded in W3C DTCG 2025.10 and Game UI Art Bible standards.
 */
export type CoreTokenPillarId =
  | 'color'
  | 'typography'
  | 'shape'
  | 'surface'
  | 'spacing';

export interface CoreTokenPillarSpec {
  id: CoreTokenPillarId;
  num: string;
  labelKo: string;
  shortKo: string;
  subtitle: string;
  tokenPaths: readonly string[];
}

export const CORE_TOKEN_PILLARS: readonly CoreTokenPillarSpec[] = [
  {
    id: 'color',
    num: '01',
    labelKo: '색상 · 배경 분리',
    shortKo: '색상',
    subtitle: 'Color & Surface Stack · OKLCH',
    tokenPaths: [
      'color.surface.canvas',
      'color.surface.inset',
      'color.surface.panel',
      'color.surface.card',
      'color.surface.elevated',
      'color.surface.hudBackplate',
      'color.accent.primary',
      'color.accent.secondary',
      'color.accent.positive',
      'color.accent.warning',
      'color.accent.danger',
      'color.text.primary',
      'color.text.secondary',
      'color.text.muted',
      'color.text.onAccent',
      'color.border.subtle',
      'color.border.default',
      'color.border.focus',
    ],
  },
  {
    id: 'typography',
    num: '02',
    labelKo: '타이포그래피',
    shortKo: '타이포',
    subtitle: 'Two-Typeface Roles · Display / Interface / Numeric',
    tokenPaths: [
      'typography.family.display',
      'typography.family.ui',
      'typography.family.mono',
      'typography.size.2xl',
      'typography.size.xl',
      'typography.size.lg',
      'typography.size.md',
      'typography.size.sm',
      'typography.size.xs',
      'typography.weight.regular',
      'typography.weight.medium',
      'typography.weight.bold',
      'typography.weight.black',
    ],
  },
  {
    id: 'shape',
    num: '03',
    labelKo: '형태 언어 · 테두리',
    shortKo: '형태',
    subtitle: 'Shape Language, Border & Frame Ornaments',
    tokenPaths: [
      'shape.panel',
      'shape.card',
      'shape.button',
      'shape.input',
      'shape.badge',
      'frame.panel',
      'frame.card',
      'frame.button',
      'frame.input',
    ],
  },
  {
    id: 'surface',
    num: '04',
    labelKo: '표면 · 깊이',
    shortKo: '표면',
    subtitle: 'Material, Texture, Sheen & Elevation',
    tokenPaths: [
      'surface.panel',
      'surface.card',
      'surface.elevated',
      'surface.inset',
      'surface.panelGlass',
      'material.bevel.flat',
      'material.bevel.subtle',
      'material.bevel.raised',
      'material.bevel.deep',
      'material.stroke.hairline',
      'material.stroke.thin',
      'material.stroke.medium',
      'material.stroke.bold',
      'material.blur.none',
      'material.blur.subtle',
      'material.blur.frosted',
      'material.blur.deep',
      'material.sheen.matte',
      'material.sheen.satin',
      'material.sheen.gloss',
      'material.sheen.specular',
    ],
  },
  {
    id: 'spacing',
    num: '05',
    labelKo: '간격 · 밀도',
    shortKo: '간격',
    subtitle: 'Spacing Scale & Control Metrics',
    tokenPaths: [
      'spacing.xs',
      'spacing.sm',
      'spacing.md',
      'spacing.lg',
      'spacing.xl',
      'sizing.control.sm',
      'sizing.control.md',
      'sizing.control.lg',
      'sizing.icon.md',
      'sizing.slot.md',
    ],
  },
] as const;

export const CORE_TOKEN_PATHS: readonly string[] = CORE_TOKEN_PILLARS.flatMap(
  (pillar) => pillar.tokenPaths
);

export type FormFactorId =
  | 'desktop-hd'
  | 'console-10ft'
  | 'handheld-deck'
  | 'mobile-touch'
  | 'ultrawide-21x9';

export interface ErgonomicsProfile {
  id: FormFactorId;
  name: string;
  description: string;
  targetDevice: 'desktop' | 'tv-console' | 'handheld' | 'mobile' | 'ultrawide';
  refResolution: { width: number; height: number };
  /** Maximum HUD aspect ratio clamp (e.g., 1.7778 clamps HUD to 16:9 center on 21:9/32:9 monitors) */
  hudMaxAspectRatio: number;
  safeMarginPx: { top: number; end: number; bottom: number; start: number };
  minFontPx: number;
  minHitTargetPx: number;
  uiScaleMultiplier: number;
  textScaleMultiplier: number;
  navRepeatInitialMs: number;
  navRepeatIntervalMs: number;
  deviceSwitchHysteresisMs: number;
}

export type LocaleScriptId = 'latin' | 'cjk' | 'tallScript' | 'rtl';

export interface ScriptTypographyProfile {
  id: LocaleScriptId;
  name: string;
  direction: 'ltr' | 'rtl';
  minFontPxOffset: number;
  lineHeightMultiplier: number;
  letterSpacingScale: number;
  disableUppercase: boolean;
  /** Simulated text length expansion factor for layout stress testing (e.g., German = 1.85) */
  expansionFactor: number;
}

export type ColorVisionMode =
  | 'normal'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'achromatopsia';

export type InputGlyphMode = 'keyboard-mouse' | 'gamepad-xbox' | 'gamepad-playstation' | 'gamepad-switch' | 'touch';
