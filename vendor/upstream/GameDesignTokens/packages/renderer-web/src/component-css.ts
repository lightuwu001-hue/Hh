/**
 * @gdt/renderer-web — Component Style CSS
 * Compiles `component.style` tokens for both mockup kinds: per-node bindings and state rules for the
 * node renderer, and `.gdt-c-*` classes for custom HTML screens.
 */

import {
  COMPONENT_CLASS_COMPANIONS,
  componentSlotDisplay,
  componentStyleClassName,
  componentStylePathForNode,
  fontStackCss,
  mergeComponentStyle,
  resolveComponentStyle,
  STAGE_PLAYED_STATES,
  tokenPathToCssVar,
  withoutMalformedTokens,
  type MergedComponentStyle,
  type ResolvedDesignSystem,
} from '@gdt/core';
import {
  COMPONENT_STATES,
  isTokenRef,
  type ComponentSlotId,
  type ComponentStateId,
  type ComponentStateStyle,
  type DimensionValue,
  type GameFrameValue,
  type GameInteractionStateValue,
  type GameShapeValue,
  type GameSurfaceValue,
  type ScreenNode,
  type TokenRef,
} from '@gdt/schema';
import { compileShapeCss, compileSurfacePatternCss } from './ornaments.js';

type Declarations = Array<[property: string, value: string]>;

const NO_SHADOW = '0 0 transparent';
/** At this boost and above the outline itself takes the ring color, so clipped shapes still show focus */
const RING_BORDER_BOOST = 0.75;
const TRANSITION_PROPERTIES =
  'background-color, border-color, color, box-shadow, filter, opacity, scale, translate, outline-color';

/** Background layers of a surface material: sheen gradient plus procedural pattern. */
export function surfaceBackgroundCss(surface: GameSurfaceValue | undefined, fillCss: string): Declarations {
  const pattern = compileSurfacePatternCss(surface);
  const sheen = ((surface?.sheenIntensity ?? 0.15) * 0.35).toFixed(3);
  const gradient = `linear-gradient(180deg, rgba(255,255,255,${sheen}) 0%, rgba(255,255,255,0) 42%)`;
  const out: Declarations = [
    ['background-color', fillCss],
    ['background-image', pattern !== 'none' ? `${gradient}, ${pattern}` : gradient],
  ];
  if (surface?.pattern.kind === 'halftone') {
    const cell = Math.max(4, surface.pattern.spacingPx);
    out.push(['background-size', `auto, ${cell}px ${cell}px`]);
  }
  return out;
}

/** Custom property families whose names are shorter than their token path. */
const LIVE_VAR_PREFIXES: ReadonlyArray<[string, string]> = [
  ['typography.family.', '--gdt-font-'],
  ['typography.size.', '--gdt-font-size-'],
  ['sizing.control.', '--gdt-control-'],
  ['motion.duration.', '--gdt-duration-'],
];

/**
 * Turns slot references into CSS. Values the document defines as `--gdt-*` variables are emitted as
 * `var()` so they follow live edits; everything else is written out.
 */
class SlotCompiler {
  constructor(
    private readonly ds: ResolvedDesignSystem,
    private readonly documentVars: Readonly<Record<string, string>>
  ) {}

  /** Comparing values, not only names, keeps two paths that share a variable name apart. */
  private asVar(name: string, value: string): string {
    return Object.hasOwn(this.documentVars, name) && this.documentVars[name] === value ? `var(${name}, ${value})` : value;
  }

  private withVar(path: string, value: string): string {
    const family = LIVE_VAR_PREFIXES.find(([prefix]) => path.startsWith(prefix));
    return this.asVar(family ? `${family[1]}${path.slice(family[0].length)}` : tokenPathToCssVar(path), value);
  }

  private color(path: string): string {
    return this.withVar(path, this.ds.compiledColors[path]?.rgbaCss ?? 'currentColor');
  }

  private surfaceFillPath(path: string): string {
    let raw: unknown = `{${path}}`;
    // Alias cycles were already rejected by the composer
    while (isTokenRef(raw)) raw = this.ds.tokens[raw.slice(1, -1)]?.rawValue;
    const fill = (raw as GameSurfaceValue | undefined)?.fill;
    return isTokenRef(fill) ? fill.slice(1, -1) : 'color.surface.card';
  }

  interaction(path: string): Declarations {
    const st = this.ds.tokens[path].resolvedValue as GameInteractionStateValue;
    const v = (name: string, value: string) => this.asVar(`${tokenPathToCssVar(path)}-${name}`, value);
    const brightness = Math.max(0.55, Math.min(1.4, 1 + st.lightnessDelta * 2)).toFixed(2);
    const glow =
      st.glowIntensity > 0.02
        ? `0 0 ${Math.round(st.glowIntensity * 18)}px color-mix(in srgb, ${this.color('color.accent.primary')} ${Math.round(st.glowIntensity * 70)}%, transparent), `
        : '';
    const out: Declarations = [
      ['scale', v('scale', String(st.scale))],
      ['translate', `0 ${v('offset-y', `${st.offsetYPx}px`)}`],
      ['opacity', v('opacity', String(st.opacity))],
      ['filter', `brightness(${v('brightness', brightness)}) saturate(${v('saturation', st.saturationScale.toFixed(2))})`],
      ['box-shadow', `${glow}var(--gdt-c-lip, ${NO_SHADOW})`],
    ];
    // A reaction without a ring leaves the one of an earlier state, such as focus, in place
    if (st.ringWidthPx > 0) {
      out.push(
        ['outline-style', 'solid'],
        ['outline-width', v('ring-width', `${st.ringWidthPx}px`)],
        ['outline-offset', v('ring-offset', `${st.ringOffsetPx}px`)]
      );
    }
    if (st.borderBoost >= RING_BORDER_BOOST) out.push(['border-color', 'var(--gdt-c-ring, currentColor)']);
    return out;
  }

  slot(slot: ComponentSlotId, ref: TokenRef): Declarations {
    const path = ref.slice(1, -1);
    const value = this.ds.tokens[path].resolvedValue;
    const px = () => this.withVar(path, `${(value as DimensionValue).value}${(value as DimensionValue).unit}`);
    switch (slot) {
      case 'surface':
        return surfaceBackgroundCss(value as GameSurfaceValue, this.color(this.surfaceFillPath(path)));
      case 'background':
      case 'accentColor':
        return [['background-color', this.color(path)]];
      case 'shape': {
        const css = compileShapeCss(value as GameShapeValue);
        return [
          ['border-radius', css.borderRadius ?? '0px'],
          ['clip-path', css.clipPath ?? 'none'],
          ...(css.transformSkew ? ([['transform', css.transformSkew]] as Declarations) : []),
        ];
      }
      case 'frame':
        return [
          ['border-style', 'solid'],
          ['border-width', `${(value as GameFrameValue).strokeWidth}px`],
        ];
      case 'borderWidth':
        return [
          ['border-style', 'solid'],
          ['border-width', px()],
        ];
      case 'borderColor':
        return [['border-color', this.color(path)]];
      case 'textColor':
      case 'labelColor':
        return [['color', this.color(path)]];
      case 'ringColor':
        return [
          ['--gdt-c-ring', this.color(path)],
          ['outline-color', this.color(path)],
        ];
      case 'fontFamily':
        return [['font-family', this.withVar(path, fontStackCss(value as string[]))]];
      case 'fontSize':
        return [['font-size', px()]];
      case 'fontWeight':
        return [['font-weight', String(value)]];
      case 'minHeight':
        return [['min-height', px()]];
      case 'size':
        return [
          ['width', px()],
          ['height', px()],
        ];
      case 'interaction':
        return this.interaction(path);
    }
  }
}

function slotEntries(slots: ComponentStateStyle | undefined): Array<[ComponentSlotId, TokenRef]> {
  return Object.entries(slots ?? {}) as Array<[ComponentSlotId, TokenRef]>;
}

function toRule(selector: string, declarations: Declarations, important = false): string {
  const body = declarations.map(([k, v]) => `${k}: ${v}${important ? ' !important' : ''};`).join(' ');
  return `${selector} { ${body} }`;
}

// =============================================================================
// Custom HTML screens: `.gdt-c-*` classes
// =============================================================================

const CLASS_STATE_SELECTORS: Record<Exclude<ComponentStateId, 'normal'>, string> = {
  selected: ':is(.is-selected, :checked, [aria-selected="true"], [aria-checked="true"], [aria-pressed="true"])',
  hovered: ':is(:hover, .is-hovered)',
  focused: ':is(:focus-visible, .is-focused)',
  pressed: ':is(:active, .is-pressed)',
  disabled: ':is(:disabled, .is-disabled, [aria-disabled="true"])',
};

function lipShadow(ds: ResolvedDesignSystem, normal: ComponentStateStyle): string {
  if (!normal.frame) return NO_SHADOW;
  const lip = (ds.tokens[normal.frame.slice(1, -1)].resolvedValue as GameFrameValue).bottomLipDepth;
  return normal.surface
    ? `0 ${lip}px 0 rgba(0,0,0,0.52), 0 ${lip + 10}px 26px rgba(0,0,0,0.38)`
    : `0 ${lip}px 0 rgba(0,0,0,0.45)`;
}

/**
 * Compiles every `component.style` token into a `.gdt-c-*` class with state rules.
 * `-label` and `-fill` companions color the caption and the value fill of a part.
 * States react to the pointer, focus, ARIA attributes, or `.is-hovered`-style classes for static mockups.
 * `documentVars` are the custom properties the target document defines (`buildDesignSystemCssVarsMap`).
 */
export function buildCompiledComponentsCss(
  source: ResolvedDesignSystem,
  documentVars: Readonly<Record<string, string>>
): string {
  const ds = withoutMalformedTokens(source);
  const compiler = new SlotCompiler(ds, documentVars);
  const blocks: string[] = [];
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'component.style') continue;
    const merged = mergeComponentStyle(ds.tokens, path);
    const style = resolveComponentStyle(ds, path);
    if (!merged || !style) continue;
    const root = `.${componentStyleClassName(path)}`;

    for (const state of COMPONENT_STATES) {
      const slots = merged.states[state];
      if (!slots) continue;
      const scope = state === 'normal' ? root : `${root}${CLASS_STATE_SELECTORS[state]}`;
      // Shared reaction first, so a slot the state names explicitly wins over it
      const own = slotEntries(slots)
        .filter(([slot]) => slot !== 'accentColor' && slot !== 'labelColor')
        .sort(([a], [b]) => Number(b === 'interaction') - Number(a === 'interaction'))
        .flatMap(([slot, ref]) => compiler.slot(slot, ref));
      if (state === 'normal') {
        // Unset slots must not let the browser's native control look show through
        if (!slots.background && !slots.surface) own.push(['background-color', 'transparent']);
        if (!slots.frame && !slots.borderWidth) own.push(['border-width', '0']);
        own.push(
          ['--gdt-c-lip', lipShadow(ds, slots)],
          ['box-shadow', 'var(--gdt-c-lip)'],
          ['transition-property', TRANSITION_PROPERTIES],
          ['transition-duration', `${style.transition.durationMs}ms`],
          ['transition-timing-function', `cubic-bezier(${style.transition.easing.join(',')})`]
        );
      }
      if (own.length > 0) blocks.push(toRule(scope, own));
      for (const suffix of COMPONENT_CLASS_COMPANIONS) {
        const slot = suffix === '-label' ? 'labelColor' : 'accentColor';
        const ref = slots[slot];
        const target = state === 'normal' ? `${root}${suffix}` : `${scope} ${root}${suffix}`;
        if (ref) blocks.push(toRule(target, compiler.slot(slot, ref)));
      }
    }
  }
  return blocks.join('\n');
}

// =============================================================================
// Node screens: bindings and state rules
// =============================================================================

const NODE_STATE_SELECTORS: Record<Exclude<ComponentStateId, 'normal'>, string> = {
  selected: '[data-gdt-state~="selected"]',
  hovered: ':hover',
  focused: ':is(:focus-visible, [data-gdt-state~="focused"])',
  pressed: ':active',
  disabled: '[data-gdt-state~="disabled"]',
};

/** Slots the part itself wears as a reaction, as opposed to slots drawn on one of its elements. */
const isReactionSlot = (slot: ComponentSlotId): boolean => slot === 'interaction' || slot === 'ringColor';

/** Slots that need a state rule. The focus ring is drawn inline by the stage, so `focused` leaves it out. */
function ruleSlots(merged: MergedComponentStyle, state: ComponentStateId): Array<[ComponentSlotId, TokenRef]> {
  return slotEntries(merged.states[state]).filter(
    ([slot]) =>
      componentSlotDisplay(merged.chain, state, slot) === 'drawn' && !(state === 'focused' && isReactionSlot(slot))
  );
}

export interface NodeStyleBinding {
  /** Component style tokens the node draws from, most derived first */
  chain: readonly string[];
  /** Reference to draw a slot with: the node's own override if given, else the component style */
  ref(slot: ComponentSlotId, override?: string): string | undefined;
  /** The component style's reference, ignoring overrides */
  base(slot: ComponentSlotId): string | undefined;
  /** Attributes for the part's root element, listing the slots drawn on it. Empty when no state rule needs them */
  rootAttrs(...slots: ComponentSlotId[]): string;
  /** Attribute for an inner element that draws the given slots */
  innerAttrs(...slots: Array<ComponentSlotId | 'accentText'>): string;
}

/** Binds a node to its component style. Call `ref` for every slot before asking for attributes. */
export function bindNodeStyle(
  ds: ResolvedDesignSystem,
  node: ScreenNode,
  options: { selected?: boolean; focused?: boolean } = {}
): NodeStyleBinding {
  const path = componentStylePathForNode(ds.tokens, node) ?? '';
  const style = resolveComponentStyle(ds, path, options.selected ? 'selected' : 'normal');
  const merged = mergeComponentStyle(ds.tokens, path);
  const overridden = new Set<string>();

  const flags: ComponentStateId[] = [];
  if (options.selected === undefined) {
    if (node.props?.selected === true) flags.push('selected');
  } else if (options.selected && merged && ruleSlots(merged, 'selected').some(([slot]) => isReactionSlot(slot))) {
    // The resolved slots already show selection; only its reaction still needs a rule
    flags.push('selected');
  }
  if (node.props?.disabled === true) flags.push('disabled');
  const hasTransientRules = merged !== undefined && STAGE_PLAYED_STATES.some((s) => ruleSlots(merged, s).length > 0);
  const active = merged !== undefined && (flags.length > 0 || hasTransientRules);
  if (options.focused) flags.push('focused');

  const ownAttr = (slots: string[]) => {
    const own = slots.filter((s) => !overridden.has(s === 'accentText' ? 'accentColor' : s));
    return own.length > 0 ? ` data-gdt-own="${own.join(' ')}"` : '';
  };
  return {
    chain: merged?.chain ?? [],
    base: (slot) => style?.slots[slot]?.ref,
    ref(slot, override) {
      if (!override) return style?.slots[slot]?.ref;
      overridden.add(slot);
      // Both paint the same fill, so overriding one shields it from the other
      if (slot === 'background') overridden.add('surface');
      if (slot === 'surface') overridden.add('background');
      return override;
    },
    rootAttrs(...slots) {
      if (!active) return '';
      const state = flags.length > 0 ? ` data-gdt-state="${flags.join(' ')}"` : '';
      return ` data-gdt-c="${componentStyleClassName(path)}"${state}${ownAttr(slots)}`;
    },
    innerAttrs: (...slots) => (active ? ownAttr(slots) : ''),
  };
}

/** Focus ring color of a node, from its component style's `focused` state. */
export function nodeRingColorRef(ds: ResolvedDesignSystem, node: ScreenNode): string {
  const path = componentStylePathForNode(ds.tokens, node);
  const ring = path ? resolveComponentStyle(ds, path, 'focused')?.slots.ringColor?.ref : undefined;
  return ring ?? '{color.border.focus}';
}

/** Neutral reactions are left out so they cannot undo a pose the stage is playing. */
const NEUTRAL_VALUES: Record<string, string> = { scale: '1', translate: '0 0px', opacity: '1' };

/** State rules for the parts present in rendered node markup, or '' when none is needed. */
export function buildNodeStateCss(ds: ResolvedDesignSystem, html: string): string {
  // The stage lives in a host page whose variables are not ours to rely on
  const compiler = new SlotCompiler(ds, {});
  const rules: string[] = [];
  for (const [path, entry] of Object.entries(ds.tokens)) {
    if (entry.type !== 'component.style') continue;
    const root = `[data-gdt-c="${componentStyleClassName(path)}"]`;
    if (!html.includes(root.slice(1, -1))) continue;
    const merged = mergeComponentStyle(ds.tokens, path);
    const style = resolveComponentStyle(ds, path);
    if (!merged || !style) continue;
    // The slider draws its fill one level deeper than the other parts draw theirs
    const depths = merged.chain.includes('component.slider') ? ['', ' > ', ' > * > '] : ['', ' > '];
    const ruleFor = (scope: string, owned: string, declarations: Declarations) =>
      toRule(
        depths.map((d) => `${scope}${d}[data-gdt-own~="${owned}"]${d ? ':not([data-gdt-c])' : ''}`).join(', '),
        declarations,
        true
      );

    const before = rules.length;
    for (const state of COMPONENT_STATES) {
      if (state === 'normal') continue;
      const scope = `${root}${NODE_STATE_SELECTORS[state]}`;
      const slots = ruleSlots(merged, state);
      for (const [slot, ref] of slots.filter(([s]) => isReactionSlot(s))) {
        const declarations = compiler
          .slot(slot, ref)
          .filter(([k, v]) => NEUTRAL_VALUES[k] !== v && k !== 'box-shadow');
        rules.push(toRule(scope, declarations, true));
      }
      for (const [slot, ref] of slots.filter(([s]) => !isReactionSlot(s))) {
        // Nodes are positioned and posed through `transform`, so a skew stays a resting-state feature
        const declarations = compiler.slot(slot, ref).filter(([k]) => k !== 'transform');
        rules.push(ruleFor(scope, slot, declarations));
        if (slot === 'accentColor') rules.push(ruleFor(scope, 'accentText', [['color', declarations[0][1]]]));
      }
    }
    if (rules.length > before) {
      const timing = `${style.transition.durationMs}ms cubic-bezier(${style.transition.easing.join(',')})`;
      const properties = [...TRANSITION_PROPERTIES.split(', '), 'transform'];
      rules.push(
        toRule(`${root}, ${root} [data-gdt-own]`, [['transition', properties.map((p) => `${p} ${timing}`).join(', ')]], true)
      );
    }
  }
  return rules.length > 0 ? `<style data-gdt-component-states>\n${rules.join('\n')}\n</style>` : '';
}
