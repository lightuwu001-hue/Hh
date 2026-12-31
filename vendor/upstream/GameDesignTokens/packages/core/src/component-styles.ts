/**
 * @gdt/core — Component Style Resolution
 * Merges `component.style` tokens (extends -> normal -> active states) into resolved slot values.
 * Broken references and malformed values are skipped here and reported by component-rules.ts, so rendering never throws.
 */

import {
  COMPONENT_SLOT_TYPES,
  COMPONENT_STATES,
  isTokenRef,
  type ComponentSlotId,
  type ComponentStateId,
  type ComponentStateStyle,
  type ComponentTransition,
  type CubicBezierValue,
  type DurationValue,
  type ScreenNode,
  type TokenRef,
  type TokenType,
} from '@gdt/schema';
import type { FlatTokenEntry, ResolvedDesignSystem } from './composer.js';
import { isPlainObject, isTokenValueWellFormed } from './token-value-shape.js';

export { fontStackCss, isTokenValueWellFormed, withoutMalformedTokens } from './token-value-shape.js';

type TokenTable = Record<string, FlatTokenEntry>;

export interface MergedComponentStyle {
  /** Style tokens that contribute, from the requested one to the outermost `extends` */
  chain: string[];
  /** True when aliases or `extends` lead back to an already visited token */
  cyclic: boolean;
  focusable: boolean;
  /** Each state's own slots after `extends`, not yet layered over `normal` */
  states: Partial<Record<ComponentStateId, ComponentStateStyle>>;
  transition: Partial<ComponentTransition>;
}

export interface ResolvedComponentSlot {
  ref: TokenRef;
  path: string;
  value: unknown;
}

export interface ResolvedComponentStyle {
  path: string;
  /** Applied states in precedence order, always starting with `normal` */
  states: ComponentStateId[];
  focusable: boolean;
  slots: Partial<Record<ComponentSlotId, ResolvedComponentSlot>>;
  transition: { durationMs: number; easing: CubicBezierValue };
  /** Every token used: the style tokens themselves, then slots, then transition */
  tokenPaths: string[];
}

function toPath(pathOrRef: string): string {
  return isTokenRef(pathOrRef) ? pathOrRef.slice(1, -1) : pathOrRef;
}

/** Entry behind `ref`, provided it exists, has the expected type and holds a well-formed value. */
function lookup(tokens: TokenTable, ref: unknown, type: TokenType): FlatTokenEntry | undefined {
  if (!isTokenRef(ref) || !Object.hasOwn(tokens, toPath(ref))) return undefined;
  const entry = tokens[toPath(ref)];
  return entry.type === type && isTokenValueWellFormed(type, entry.resolvedValue) ? entry : undefined;
}

function collectChain(tokens: TokenTable, path: string): { chain: string[]; cyclic: boolean } {
  const visited = new Set<string>();
  const chain: string[] = [];
  let next: unknown = `{${path}}`;
  for (;;) {
    const entry = lookup(tokens, next, 'component.style');
    if (!entry) return { chain, cyclic: false };
    if (visited.has(entry.path)) return { chain, cyclic: true };
    visited.add(entry.path);
    chain.push(entry.path);
    next = isPlainObject(entry.rawValue) ? entry.rawValue.extends : entry.rawValue;
  }
}

/** Follows `extends` and merges every state slot by slot; the most derived style wins. */
export function mergeComponentStyle(tokens: TokenTable, pathOrRef: string): MergedComponentStyle | undefined {
  const { chain, cyclic } = collectChain(tokens, toPath(pathOrRef));
  if (chain.length === 0) return undefined;
  const merged: MergedComponentStyle = { chain, cyclic, focusable: false, states: {}, transition: {} };

  for (const path of [...chain].reverse()) {
    const raw = tokens[path].rawValue;
    if (!isPlainObject(raw)) continue;
    if (typeof raw.focusable === 'boolean') merged.focusable = raw.focusable;
    if (isPlainObject(raw.transition)) {
      const { durationRef, easingRef } = raw.transition;
      if (lookup(tokens, durationRef, 'duration')) merged.transition.durationRef = durationRef as TokenRef;
      if (lookup(tokens, easingRef, 'cubicBezier')) merged.transition.easingRef = easingRef as TokenRef;
    }
    if (!isPlainObject(raw.states)) continue;
    for (const state of COMPONENT_STATES) {
      const slots = raw.states[state];
      if (!isPlainObject(slots)) continue;
      const target = (merged.states[state] ??= {});
      for (const [slot, ref] of Object.entries(slots)) {
        if (!Object.hasOwn(COMPONENT_SLOT_TYPES, slot)) continue;
        const slotId = slot as ComponentSlotId;
        if (lookup(tokens, ref, COMPONENT_SLOT_TYPES[slotId])) target[slotId] = ref as TokenRef;
      }
    }
  }
  return merged;
}

/**
 * Resolves how a part looks in a state, or in several states at once.
 * States are layered in `COMPONENT_STATES` order whatever order the caller passes them in.
 * Returns undefined when `path` is not a `component.style` token.
 */
export function resolveComponentStyle(
  ds: ResolvedDesignSystem,
  path: string,
  active: ComponentStateId | readonly ComponentStateId[] = 'normal'
): ResolvedComponentStyle | undefined {
  const merged = mergeComponentStyle(ds.tokens, path);
  if (!merged) return undefined;
  const requested = new Set<ComponentStateId>(['normal', ...(typeof active === 'string' ? [active] : active)]);
  const states = COMPONENT_STATES.filter((s) => requested.has(s));

  const slots: ResolvedComponentStyle['slots'] = {};
  for (const state of states) {
    for (const [slot, ref] of Object.entries(merged.states[state] ?? {}) as Array<[ComponentSlotId, TokenRef]>) {
      slots[slot] = { ref, path: toPath(ref), value: ds.tokens[toPath(ref)].resolvedValue };
    }
  }

  const { durationRef, easingRef } = merged.transition;
  const duration = durationRef && (ds.tokens[toPath(durationRef)].resolvedValue as DurationValue);
  const easing = easingRef && (ds.tokens[toPath(easingRef)].resolvedValue as CubicBezierValue);
  return {
    path: toPath(path),
    states,
    focusable: merged.focusable,
    slots,
    transition: { durationMs: duration ? duration.value : 0, easing: easing ? easing : [0, 0, 1, 1] },
    tokenPaths: [
      ...new Set([
        ...merged.chain,
        ...Object.values(slots).map((s) => s.path),
        ...[durationRef, easingRef].filter((r) => r !== undefined).map(toPath),
      ]),
    ],
  };
}

/** Hides a style's references from the composer's eager resolver: broken links must not abort composition. */
export function withoutComponentStyle(type: TokenType, value: unknown): unknown {
  return type === 'component.style' && !isTokenRef(value) ? {} : value;
}

/** Fills in the resolved value of every component style once all other tokens are final. */
export function bakeComponentStyles(tokens: TokenTable): void {
  const valueOf = (ref: TokenRef) => structuredClone(tokens[toPath(ref)].resolvedValue);
  for (const [path, entry] of Object.entries(tokens)) {
    if (entry.type !== 'component.style') continue;
    const merged = mergeComponentStyle(tokens, path);
    if (!merged) continue;
    const { durationRef, easingRef } = merged.transition;
    entry.resolvedValue = {
      focusable: merged.focusable,
      states: Object.fromEntries(
        Object.entries(merged.states).map(([state, slots]) => [
          state,
          Object.fromEntries(Object.entries(slots).map(([slot, ref]) => [slot, valueOf(ref)])),
        ])
      ),
      transition: {
        ...(durationRef ? { duration: valueOf(durationRef) } : {}),
        ...(easingRef ? { easing: valueOf(easingRef) } : {}),
      },
    };
  }
}

const NODE_KIND_PATHS: Partial<Record<ScreenNode['kind'], string>> = {
  Button: 'component.button',
  HoldButton: 'component.button',
  Card: 'component.card',
  Slot: 'component.slot',
  Tabs: 'component.tab',
  SegmentedControl: 'component.tab',
  Toggle: 'component.toggle',
  Slider: 'component.slider',
};

/** `danger` -> `component.buttonDanger`, `high-risk` -> `component.buttonHighRisk` */
function buttonVariantPath(variant: string): string {
  const words = variant.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  return `component.button${words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')}`;
}

/** Component style a screen node takes its defaults from, or undefined for kinds without one. */
export function componentStylePathForNode(tokens: TokenTable, node: ScreenNode): string | undefined {
  const base = Object.hasOwn(NODE_KIND_PATHS, node.kind) ? NODE_KIND_PATHS[node.kind] : undefined;
  if (base !== 'component.button') return base;
  // Binding an accent fill has always implied the primary look
  const variant = node.styleTokens?.background?.includes('accent') ? 'primary' : String(node.props?.variant ?? '');
  const path = buttonVariantPath(variant);
  return lookup(tokens, `{${path}}`, 'component.style') ? path : base;
}

interface PartSlots {
  /** Slots the node mockup draws in every state */
  slots: readonly ComponentSlotId[];
  /** Slots it draws only at rest */
  restOnly?: readonly ComponentSlotId[];
}

/**
 * What the node mockup draws of each built-in part. Variants inherit the entry of the part they extend.
 * `ringColor` and `interaction` belong to states rather than parts and are handled by `componentSlotDisplay`.
 */
const NODE_PART_SLOTS: Record<string, PartSlots> = {
  'component.button': {
    slots: ['background', 'shape', 'frame', 'borderColor', 'textColor', 'accentColor', 'fontFamily', 'fontSize', 'fontWeight', 'minHeight'],
  },
  'component.card': {
    slots: ['surface', 'background', 'shape', 'frame', 'borderColor', 'textColor', 'fontSize', 'fontWeight'],
  },
  'component.slot': {
    slots: ['background', 'shape', 'borderColor', 'borderWidth', 'textColor', 'fontSize', 'fontWeight', 'size'],
  },
  'component.tab': {
    slots: ['background', 'shape', 'borderColor', 'borderWidth', 'textColor', 'fontSize', 'fontWeight', 'minHeight'],
    restOnly: ['labelColor'],
  },
  'component.toggle': { slots: ['background', 'textColor', 'labelColor'] },
  'component.slider': { slots: ['background', 'accentColor', 'borderColor', 'borderWidth', 'labelColor'] },
};

/** States whose reaction the mockup stage plays by itself on node screens. */
export const STAGE_PLAYED_STATES: readonly ComponentStateId[] = ['hovered', 'focused', 'pressed'];

/**
 * How a node mockup shows a slot of a state:
 * - `drawn`: from the component style
 * - `stage`: the stage plays its own reaction instead; the token still is the value to implement
 * - `hidden`: not shown at all
 * Styles that extend no built-in part exist only as `.gdt-c-*` classes, which draw every slot.
 */
export function componentSlotDisplay(
  chain: readonly string[],
  state: ComponentStateId,
  slot: ComponentSlotId
): 'drawn' | 'stage' | 'hidden' {
  const partPath =
    chain.find((p) => Object.hasOwn(NODE_PART_SLOTS, p)) ??
    // Buttons reach a variant by name, whether or not it extends the base button
    (chain.some((p) => /^component\.button\p{Lu}/u.test(p)) ? 'component.button' : undefined);
  if (!partPath) return 'drawn';
  if (slot === 'interaction') {
    if (state === 'normal') return 'hidden';
    return STAGE_PLAYED_STATES.includes(state) ? 'stage' : 'drawn';
  }
  // The stage draws the focus ring in the part's ring color; its hover and press have no ring
  if (slot === 'ringColor') return state === 'hovered' || state === 'pressed' ? 'stage' : 'drawn';
  const part = NODE_PART_SLOTS[partPath];
  return part.slots.includes(slot) || (state === 'normal' && part.restOnly?.includes(slot)) ? 'drawn' : 'hidden';
}

const CLASS_PREFIX = 'gdt-c-';
/** Companion classes every style also defines: its caption and its value fill. */
export const COMPONENT_CLASS_COMPANIONS = ['-label', '-fill'] as const;

/**
 * Class name custom HTML screens use for a component style (`component.buttonPrimary` -> `gdt-c-button-primary`).
 * Letters of any script are kept. The bare prefix comes back when a path has no letter or digit at all.
 */
export function componentStyleClassName(path: string): string {
  const name = path
    .replace(/^component\./, '')
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1-$2')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${CLASS_PREFIX}${name}`;
}

/** Component styles whose class, or a `-label` / `-fill` companion of it, appears in custom markup. */
export function findComponentStylesInMarkup(stylePaths: readonly string[], markup: string): Set<string> {
  const byClass = new Map(
    stylePaths.flatMap((p) => ['', ...COMPONENT_CLASS_COMPANIONS].map((c) => [`${componentStyleClassName(p)}${c}`, p] as const))
  );
  const found = new Set<string>();
  for (const [className] of markup.matchAll(/(?<![\p{L}\p{M}\p{N}_-])gdt-c-[\p{L}\p{M}\p{N}-]+/gu)) {
    const path = byClass.get(className);
    if (path) found.add(path);
  }
  return found;
}

/** Why a style's class name cannot be used, given every other style: another path, or itself when empty. */
export function findClassNameConflict(path: string, stylePaths: readonly string[]): string | undefined {
  const own = componentStyleClassName(path);
  if (own === CLASS_PREFIX) return path;
  return stylePaths.find((other) => {
    if (other === path) return false;
    const theirs = componentStyleClassName(other);
    return own === theirs || COMPONENT_CLASS_COMPANIONS.some((c) => own === `${theirs}${c}`);
  });
}
