/**
 * @gdt/core — Token tiers (ref -> sys -> comp), reference direction, and value-name detection.
 *
 * Lessons from porting a 44-screen mockup: tokens that carry no meaning (`size-46q`),
 * screens binding raw palette values, and per-screen token sprawl made the token set
 * impossible to judge as "mature". These helpers make those properties measurable.
 */

import { isTokenRef, type TokenTier } from '@gdt/schema';

/** First path segments whose tokens describe one component family (shape.button, frame.panel, ...) */
export const COMPONENT_TIER_PREFIXES: readonly string[] = ['shape', 'frame', 'surface', 'component'];

/** Resolves a token's tier: explicit `$tier` wins, otherwise it is inferred from the path. */
export function resolveTokenTier(path: string, explicit?: TokenTier): TokenTier {
  if (explicit === 'ref' || explicit === 'sys' || explicit === 'comp') return explicit;
  const head = path.split('.')[0] ?? '';
  if (head === 'ref') return 'ref';
  if (COMPONENT_TIER_PREFIXES.includes(head)) return 'comp';
  return 'sys';
}

const TIER_ALLOWED_TARGETS: Record<TokenTier, readonly TokenTier[]> = {
  ref: ['ref'],
  sys: ['ref', 'sys'],
  comp: ['ref', 'sys', 'comp'],
};

/** True when a token of tier `from` may reference a token of tier `to`. */
export function isTierReferenceAllowed(from: TokenTier, to: TokenTier): boolean {
  return TIER_ALLOWED_TARGETS[from].includes(to);
}

/** Collects every `{token.path}` reference inside an arbitrary (possibly nested) token value. */
export function collectTokenRefs(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (isTokenRef(value)) {
    out.add(value.slice(1, -1));
  } else if (Array.isArray(value)) {
    for (const item of value) collectTokenRefs(item, out);
  } else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) collectTokenRefs(v, out);
  }
  return out;
}

/** A segment ending in a number with a unit: `16px`, `250ms`, `size-46q`. */
const UNIT_NAMED_SEGMENT = /\d+(?:\.\d+)?(?:px|rem|em|pt|dp|ms|q)$/i;
/** A segment ending in a bare number of two or more digits: `size-46`, `gap16`, `500`. */
const NUMBER_NAMED_SEGMENT = /\d{2,}$/;

/**
 * Returns the offending segment when a token path names a value instead of a meaning.
 * - Every tier: a number with a unit (`16px`, `250ms`, `46q`).
 * - sys/comp tiers: a bare number of two or more digits (`size-46`). Palette steps such as
 *   `ref.color.amber.500` are a normal convention in the ref tier and are allowed there.
 * Single-digit scale ordinals (`elevation.0`, `spacing.2xl`) are always allowed.
 */
export function findValueNamedSegment(path: string, tier: TokenTier = resolveTokenTier(path)): string | undefined {
  for (const segment of path.split('.')) {
    if (UNIT_NAMED_SEGMENT.test(segment)) return segment;
    if (tier !== 'ref' && NUMBER_NAMED_SEGMENT.test(segment)) return segment;
  }
  return undefined;
}

/** CSS custom property name the web renderer/exporter uses for a token path (`--gdt-color-text-primary`). */
export function tokenPathToCssVar(path: string): string {
  return `--gdt-${path
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()}`;
}
