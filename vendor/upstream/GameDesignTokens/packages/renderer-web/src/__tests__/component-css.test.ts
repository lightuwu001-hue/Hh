import { describe, expect, it } from 'vitest';
import type { ScreenNode, ScreenSpec } from '@gdt/schema';
import { CORE_TOKENS, composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY, type ResolvedDesignSystem } from '@gdt/core';
import { buildCompiledComponentsCss, buildCustomScreenSrcdoc, buildDesignSystemCssVarsMap, renderScreenStageHtml } from '../index.js';

const BRAND = '{color.accent.secondary}';
const compose = (tokenOverrides: Record<string, unknown> = {}) =>
  composeDesignSystem(DEFAULT_REGISTRY, { ...createTasteComposition(), tokenOverrides });

/** Overrides one state of a core part, keeping the rest of its definition. */
function withState(part: string, state: string, slots: Record<string, string>) {
  const core = structuredClone((CORE_TOKENS.component as Record<string, { $value: { states: Record<string, object> } }>)[part].$value);
  core.states[state] = { ...core.states[state], ...slots };
  return { [`component.${part}`]: core };
}

function render(ds: ResolvedDesignSystem, root: ScreenNode, extra = {}): string {
  const spec = { id: 's', acts: [], fixtures: { standard: {} }, root } as unknown as ScreenSpec;
  return renderScreenStageHtml({
    ds, frame: null, ...extra,
    screen: { spec, activeActId: 'default', fixtureVariant: 'standard', root, boundData: {} },
  });
}

const classCss = (ds: ResolvedDesignSystem) => buildCompiledComponentsCss(ds, buildDesignSystemCssVarsMap(ds));

function customDoc(ds: ResolvedDesignSystem): string {
  const spec = { id: 's', customHtml: '<b class="gdt-c-button"></b>', customCss: '.mine{}', root: { id: 'r', kind: 'SafeZone' } } as unknown as ScreenSpec;
  return buildCustomScreenSrcdoc({
    ds, frame: null,
    screen: { spec, activeActId: 'default', fixtureVariant: 'standard', root: spec.root, boundData: {} },
  });
}

const cssOf = (ds: ResolvedDesignSystem, ref: string) => ds.compiledColors[ref.slice(1, -1)].rgbaCss;

describe('node renderer', () => {
  it.each([
    ['Button', 'button', 'normal', 'background', {}],
    ['HoldButton', 'button', 'normal', 'borderColor', {}],
    ['Card', 'card', 'normal', 'borderColor', {}],
    ['Slot', 'slot', 'normal', 'background', {}],
    ['Tabs', 'tab', 'selected', 'background', {}],
    ['SegmentedControl', 'tab', 'normal', 'textColor', {}],
    ['Toggle', 'toggle', 'selected', 'background', { checked: true }],
    ['Slider', 'slider', 'normal', 'accentColor', {}],
  ] as const)('%s draws %s from its component style', (kind, part, state, slot, props) => {
    const node: ScreenNode = { id: 'n', kind, label: 'x', props };
    const base = compose();
    const custom = compose(withState(part, state, { [slot]: BRAND }));
    expect(render(base, node)).not.toContain(cssOf(base, BRAND));
    expect(render(custom, node)).toContain(cssOf(custom, BRAND));
  });

  it('lets node styleTokens win at rest and in every state', () => {
    const ds = compose(withState('button', 'hovered', { background: '{color.accent.warning}', textColor: '{color.accent.warning}' }));
    const plain = render(ds, { id: 'n', kind: 'Button', label: 'x' });
    const bound = render(ds, { id: 'n', kind: 'Button', label: 'x', styleTokens: { background: '{color.surface.elevated}' } });
    expect(plain).toMatch(/data-gdt-own="background [^"]*textColor/);
    expect(bound).toContain(`background:${cssOf(ds, '{color.surface.elevated}')}`);
    expect(bound).toMatch(/data-gdt-own="shape [^"]*textColor/);
    expect(bound).toContain('[data-gdt-c="gdt-c-button"]:hover[data-gdt-own~="textColor"]');
  });

  it('adds no state rules for the default parts, whose reactions the stage already plays', () => {
    const html = render(compose(), { id: 'n', kind: 'Button', label: 'x' }, { focusedNodeId: 'n' });
    expect(html).not.toContain('data-gdt-');
    expect(html).not.toContain('<style');
  });

  it('draws disabled and selected nodes', () => {
    const ds = compose();
    const html = render(ds, { id: 'n', kind: 'Card', label: 'x', props: { disabled: true, selected: true } });
    expect(html).toContain('data-gdt-state="selected disabled"');
    expect(html).toMatch(/\[data-gdt-state~="disabled"\] \{[^}]*opacity: 0\.42 !important/);
    expect(html.indexOf('[data-gdt-state~="selected"]')).toBeLessThan(html.indexOf('[data-gdt-state~="disabled"]'));
  });

  it('takes the focus ring color from the focused state', () => {
    const ds = compose(withState('button', 'focused', { ringColor: BRAND }));
    expect(render(ds, { id: 'n', kind: 'Button', label: 'x' }, { focusedNodeId: 'n' })).toContain(`outline:2.5px solid ${cssOf(ds, BRAND)}`);
  });

  it('draws a custom button variant named by props.variant', () => {
    const ds = compose({ 'component.buttonGold': { $type: 'component.style', $value: { extends: '{component.button}', states: { normal: { background: BRAND } } } } });
    const button = (variant: string): ScreenNode => ({ id: 'n', kind: 'Button', label: 'x', props: { variant } });
    expect(render(ds, button('gold'))).toContain(`background:${cssOf(ds, BRAND)}`);
    expect(render(ds, button('other'))).toBe(render(ds, button('')));
  });

  it('draws the sizes and the selected reaction of tabs, cards and slots', () => {
    const size = { fontSize: '{typography.size.2xl}' };
    const ds = compose({
      ...withState('tab', 'normal', { ...size, minHeight: '{sizing.control.lg}' }),
      ...withState('card', 'normal', size),
      ...withState('slot', 'normal', size),
    });
    const px = (path: string) => `${(ds.tokens[path].resolvedValue as { value: number }).value}px`;
    for (const kind of ['Tabs', 'Card', 'Slot'] as const) {
      expect(render(ds, { id: 'n', kind, label: 'x' })).toContain(`font-size:${px('typography.size.2xl')}`);
    }
    expect(render(ds, { id: 'n', kind: 'Tabs', label: 'x' })).toContain(`min-height:${px('sizing.control.lg')}`);
    const selected = render(compose(withState('tab', 'selected', { interaction: '{interaction.selected}' })), { id: 'n', kind: 'Tabs', label: 'x' });
    expect(selected.match(/data-gdt-state="selected"/g)).toHaveLength(1);
    expect(selected).toContain('[data-gdt-c="gdt-c-tab"][data-gdt-state~="selected"] {');
  });

  it('survives a broken style', () => {
    const ds = compose({ 'component.button': { extends: '{component.button}', states: { normal: { shape: 4 } } }, 'component.card': null });
    expect(() => render(ds, { id: 'c', kind: 'Card', children: [{ id: 'n', kind: 'Button', label: 'x' }] })).not.toThrow();
    expect(() => classCss(ds)).not.toThrow();
  });
});

describe('custom HTML classes', () => {
  it('emits one class per style with state rules in precedence order', () => {
    const ds = compose(withState('button', 'hovered', { background: BRAND }));
    const css = classCss(ds);
    const order = ['.gdt-c-tab {', '.gdt-c-tab:is(.is-selected', '.gdt-c-tab:is(:hover', '.gdt-c-tab:is(:focus-visible', '.gdt-c-tab:is(:active', '.gdt-c-tab:is(:disabled'];
    const positions = order.map((s) => css.indexOf(s));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(css).toContain('.gdt-c-button-primary {');
    expect(css).toContain('.gdt-c-slider-fill {');
    expect(css).toMatch(/\.gdt-c-button:is\(:hover, \.is-hovered\) \{[^}]*background-color: var\(--gdt-color-accent-secondary/);
  });

  it('places the classes before the screen own CSS', () => {
    const doc = customDoc(compose());
    expect(doc.indexOf('.gdt-c-button {')).toBeGreaterThan(0);
    expect(doc.indexOf('.gdt-c-button {')).toBeLessThan(doc.indexOf('.mine{}'));
  });

  const EVIL = '1}</style><img src=x onerror=alert(1)>';
  const NODES: ScreenNode = {
    id: 'r', kind: 'SafeZone',
    children: (['Button', 'Card', 'Slot', 'Tabs', 'Toggle', 'Slider'] as const).map((kind) => ({ id: kind, kind, label: 'x', props: { disabled: true } })),
  };

  it.each([
    ['frame.button', null],
    ['shape.button', {}],
    ['surface.card', 'x'],
    ['typography.family.ui', 'Arial'],
    ['motion.easing.smooth', 'ease-in'],
    ['typography.size.md', '14px'],
    ['elevation.2', {}],
    ['motion.duration.fast', { value: EVIL, unit: 'ms' }],
    ['motion.duration.fast', { value: 100, unit: EVIL }],
    ['typography.size.md', { value: 14, unit: EVIL }],
    ['typography.family.ui', [EVIL]],
    ['typography.weight.bold', EVIL],
    ['interaction.disabled', { ...(compose().tokens['interaction.disabled'].resolvedValue as object), scale: EVIL }],
    ['elevation.2', { offsetY: EVIL, blurPx: 4, spreadPx: 0, opacity: 0.4 }],
    ['motion.in.panel', { durationMs: 1, easing: [0, 0, 1, EVIL], offsetYPx: 1, scaleFrom: 1, staggerMs: 1 }],
  ])('renders both mockup kinds safely with %s = %j', (path, value) => {
    const weight = withState('button', 'normal', { fontWeight: '{typography.weight.bold}' });
    const ds = compose({ ...weight, [path]: value });
    const styles = [...customDoc(ds).matchAll(/<style>([\s\S]*?)<\/body>/g)].map((m) => m[1].split('</style>\n</head>')[0]);
    expect(styles).toHaveLength(1);
    for (const css of [styles[0], classCss(ds)]) {
      expect(css).not.toMatch(/<|onerror|undefined|NaN|\[object/);
    }
    expect(render(ds, NODES)).not.toMatch(/<img|undefined|NaN/);
  });

  it('refers only to variables the document defines, with the same value', () => {
    const ds = compose({
      'typography.size.boss.title': { $type: 'dimension', $value: { value: 40, unit: 'px' } },
      ...withState('button', 'normal', { fontSize: '{typography.size.boss.title}' }),
      ...withState('tab', 'normal', { fontSize: '{typography.size.md}' }),
    });
    const vars = buildDesignSystemCssVarsMap(ds);
    const css = classCss(ds);
    const boss = (ds.tokens['typography.size.boss.title'].resolvedValue as { value: number }).value;
    expect(css).toMatch(new RegExp(`\\.gdt-c-button \\{[^}]*font-size: ${boss}px;`));
    expect(css).toMatch(/\.gdt-c-tab \{[^}]*font-size: var\(--gdt-font-size-md, /);
    for (const [, name] of css.matchAll(/var\((--gdt-(?!c-)[^,)]+)/g)) expect(vars).toHaveProperty([name]);
  });

  it('leaves the ring alone in states whose reaction has none', () => {
    const css = classCss(compose());
    expect(css).toMatch(/\.gdt-c-button:is\(:focus-visible[^{]*\{[^}]*outline-width/);
    for (const state of [':active', ':disabled']) {
      const rule = css.slice(css.indexOf(`.gdt-c-button:is(${state}`)).split('}')[0];
      expect(rule).toContain('opacity');
      expect(rule).not.toContain('outline');
    }
    const node = render(compose(), { id: 'n', kind: 'Button', label: 'x', props: { disabled: true } }, { focusedNodeId: 'n' });
    expect(node).toContain('outline:2.5px solid');
    expect(node).not.toMatch(/outline-(width|style)/);
  });
});
