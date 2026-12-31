/**
 * @gdt/core — Token Value Shape
 * The single definition of a well-formed value for every token type that reaches generated CSS.
 * Renderers and exporters use only values that pass, and the validator reports the ones that do not, so
 * malformed project JSON can neither crash a mockup nor smuggle text into a stylesheet.
 */

import type { ShapeSilhouette, SurfacePatternKind, TokenType } from '@gdt/schema';
import type { ResolvedDesignSystem } from './composer.js';

interface ValueShape {
  matches: (value: unknown) => boolean;
  /** Example shown to the author when the value does not match */
  example: string;
}

const SILHOUETTES: readonly ShapeSilhouette[] = ['rect', 'rounded', 'chamfer', 'notch', 'octagon', 'skew'];
const PATTERNS: readonly SurfacePatternKind[] = ['none', 'diagonalHatch', 'linen', 'noise', 'scanline', 'halftone', 'arcaneGrid'];
const DIMENSION_UNITS: readonly string[] = ['px', 'rem', '%'];
/** Letters, digits and the punctuation real font names use. No quotes, brackets or separators. */
const FONT_NAME = /^[\p{L}\p{M}\p{N} _.&+-]+$/u;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isOptionalNumber = (value: unknown): boolean => value === undefined || isNumber(value);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasNumbers(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isPlainObject(value) && keys.every((key) => isNumber(value[key]));
}

/** Shape of an object whose only CSS-bound fields are plain numbers. */
function numbersShape(keys: readonly string[], optionalKeys: readonly string[] = []): ValueShape {
  return {
    matches: (value) => hasNumbers(value, keys) && optionalKeys.every((key) => isOptionalNumber(value[key])),
    example: `{ ${keys.map((key) => `"${key}": 숫자`).join(', ')}, ... }`,
  };
}

const isColor = (value: unknown): boolean => hasNumbers(value, ['l', 'c', 'h']) && isOptionalNumber(value.alpha);

// CSS and engine curve editors both reject control points whose time leaves 0..1
const isCubicBezier = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 4 && value.every(isNumber) && [value[0], value[2]].every((x) => x >= 0 && x <= 1);

const PHASE_NUMBERS = numbersShape(['durationMs', 'offsetYPx', 'scaleFrom', 'staggerMs'], ['maxTotalStaggerMs']);
const CLIP_NUMBERS = numbersShape(['durationMs', 'iterations'], ['restIntervalMs']);
const KEYFRAME_NUMBERS = numbersShape(
  ['at'],
  ['translateX', 'translateY', 'scaleX', 'scaleY', 'rotateDeg', 'opacity', 'brightness', 'glow', 'sheenProgress']
);

const VALUE_SHAPES = {
  color: { matches: isColor, example: '{ "l": 0.7, "c": 0.15, "h": 250, "alpha": 1 }' },
  dimension: {
    matches: (v) => hasNumbers(v, ['value']) && DIMENSION_UNITS.includes(v.unit as string),
    example: '{ "value": 16, "unit": "px" } (단위는 px, rem, %)',
  },
  duration: {
    matches: (v) => hasNumbers(v, ['value']) && (v.value as number) >= 0 && v.unit === 'ms',
    example: '{ "value": 140, "unit": "ms" }',
  },
  cubicBezier: {
    matches: isCubicBezier,
    example: '[0.25, 0.1, 0.25, 1] (첫째와 셋째 수는 0~1)',
  },
  fontFamily: {
    matches: (v) => Array.isArray(v) && v.length > 0 && v.every((name) => typeof name === 'string' && FONT_NAME.test(name)),
    example: '["Pretendard", "sans-serif"] (따옴표·괄호 없는 글꼴 이름 배열)',
  },
  fontWeight: { matches: (v) => isNumber(v) && v >= 1 && v <= 1000, example: '700 (1~1000 사이의 숫자)' },
  number: { matches: isNumber, example: '1.5 (숫자)' },
  'game.shape': {
    matches: (v) =>
      isPlainObject(v) &&
      (SILHOUETTES as readonly unknown[]).includes(v.silhouette) &&
      Array.isArray(v.corners) &&
      v.corners.length === 4 &&
      v.corners.every(isNumber) &&
      isOptionalNumber(v.skewDeg),
    example: '{ "silhouette": "rounded", "corners": [8, 8, 8, 8] }',
  },
  'game.frame': {
    matches: (v) => hasNumbers(v, ['strokeWidth', 'insetOffset', 'innerStrokeOpacity', 'ornamentSize', 'bottomLipDepth']),
    example:
      '{ "strokeWidth": 1.5, "insetOffset": 2, "innerStrokeStyle": "none", "innerStrokeOpacity": 0, "ornamentKind": "none", "ornamentSize": 0, "bottomLipDepth": 3, "dividerStyle": "line" }',
  },
  'game.surface': {
    matches: (v) =>
      hasNumbers(v, ['glassBlurPx', 'sheenIntensity']) &&
      isColor(v.fill) &&
      hasNumbers(v.pattern, ['angleDeg', 'spacingPx', 'opacity']) &&
      (PATTERNS as readonly unknown[]).includes(v.pattern.kind),
    example:
      '{ "fill": "{color.surface.card}", "pattern": { "kind": "none", "angleDeg": 0, "spacingPx": 8, "opacity": 0 }, "glassBlurPx": 0, "fallbackFill": "{color.surface.card}", "sheenIntensity": 0.2 }',
  },
  'game.interactionState': {
    matches: (v) =>
      hasNumbers(v, [
        'lightnessDelta',
        'scale',
        'offsetYPx',
        'borderBoost',
        'ringWidthPx',
        'ringOffsetPx',
        'glowIntensity',
        'opacity',
        'saturationScale',
      ]),
    example:
      '{ "lightnessDelta": 0, "scale": 1, "offsetYPx": 0, "borderBoost": 0, "ringWidthPx": 0, "ringOffsetPx": 0, "glowIntensity": 0, "opacity": 1, "saturationScale": 1 }',
  },
  'game.hudContrast': numbersShape(['minContrastRatio', 'backplateOpacity', 'textHaloWidthPx', 'keylineOpacity']),
  'game.elevation': numbersShape(['offsetY', 'blurPx', 'spreadPx', 'opacity']),
  'game.scrim': numbersShape(['dimOpacity', 'blurPx']),
  'motion.spring': numbersShape(['responseMs', 'dampingRatio'], ['mass', 'bounce']),
  'motion.phase': {
    matches: (v) => PHASE_NUMBERS.matches(v) && isCubicBezier((v as Record<string, unknown>).easing),
    example: '{ "durationMs": 220, "easing": [0.2, 0, 0, 1], "offsetYPx": 12, "scaleFrom": 0.96, "staggerMs": 30 }',
  },
  'motion.loop': numbersShape(['periodMs', 'restIntervalMs', 'amplitude', 'phaseOffsetMs']),
  'motion.transition': numbersShape(['overlapRatio', 'travelPx', 'scaleDelta']),
  'motion.feedback': numbersShape(['durationMs', 'secondaryDurationMs', 'factor', 'minScale']),
  'motion.inputProfile': numbersShape(['motionScale', 'hoverWeight', 'focusTravelMs', 'pressScaleWeight']),
  'motion.accessibility': numbersShape(['reducedMotionScale', 'reducedCrossfadeMs', 'maxFlashHz']),
  'motion.clip': {
    matches: (v) =>
      CLIP_NUMBERS.matches(v) &&
      Array.isArray((v as Record<string, unknown>).keyframes) &&
      ((v as Record<string, unknown>).keyframes as unknown[]).every((k) => KEYFRAME_NUMBERS.matches(k)),
    example: '{ "durationMs": 200, "iterations": 1, "keyframes": [{ "at": 0, "opacity": 0 }, { "at": 1, "opacity": 1 }], ... }',
  },
} satisfies Partial<Record<TokenType, ValueShape>>;

function shapeOf(type: TokenType): ValueShape | undefined {
  return (VALUE_SHAPES as Partial<Record<TokenType, ValueShape>>)[type];
}

/** True when a fully resolved value has the shape its token type promises. Types without a check pass. */
export function isTokenValueWellFormed(type: TokenType, value: unknown): boolean {
  return shapeOf(type)?.matches(value) ?? true;
}

/** Example of a well-formed value for fix hints. */
export function describeTokenValueShape(type: TokenType): string {
  return shapeOf(type)?.example ?? type;
}

/** The design system with malformed tokens left out, or `ds` itself when every value is well-formed. */
export function withoutMalformedTokens(ds: ResolvedDesignSystem): ResolvedDesignSystem {
  const isUsable = (path: string) => isTokenValueWellFormed(ds.tokens[path].type, ds.tokens[path].resolvedValue);
  const paths = Object.keys(ds.tokens);
  const malformed = new Set(paths.filter((path) => !isUsable(path)));
  if (malformed.size === 0) return ds;
  const keep = <T>(table: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(table).filter(([path]) => !malformed.has(path)));
  return { ...ds, tokens: keep(ds.tokens), compiledColors: keep(ds.compiledColors) };
}

/** CSS font stack of a well-formed `fontFamily` value. Names that are not plain identifiers are quoted. */
export function fontStackCss(names: readonly string[]): string {
  return names.map((n) => (/^[\p{L}_-][\p{L}\p{M}\p{N}_-]*$/u.test(n) ? n : `'${n}'`)).join(', ');
}
