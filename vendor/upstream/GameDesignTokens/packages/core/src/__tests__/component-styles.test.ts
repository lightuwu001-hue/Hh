import { describe, expect, it } from 'vitest';
import type { ScreenSpec } from '@gdt/schema';
import {
  isTokenValueWellFormed,
  auditTokenMaturity,
  cloneDefaultRegistry,
  collectScreenComponentStyles,
  componentStylePathForNode,
  composeDesignSystem,
  createTasteComposition,
  DEFAULT_REGISTRY,
  mergeComponentStyle,
  resolveComponentStyle,
  validateProject,
} from '../index.js';

const PATH = 'component.probe';
const TRANSITION = { durationRef: '{motion.duration.fast}', easingRef: '{motion.easing.smooth}' };
const FOCUSED = { interaction: '{interaction.focused}' };
const OK = {
  focusable: true,
  states: { normal: { background: '{color.surface.card}', textColor: '{color.text.primary}' }, focused: FOCUSED },
  transition: TRANSITION,
};

const token = (value: unknown) => ({ $type: 'component.style', $value: value });
const specWith = (overrides: Record<string, unknown>) => ({ ...createTasteComposition(), tokenOverrides: overrides });
const composeWith = (overrides: Record<string, unknown>) => composeDesignSystem(DEFAULT_REGISTRY, specWith(overrides));

describe('resolveComponentStyle', () => {
  const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());

  it('inherits through extends and reports the tokens used', () => {
    const style = resolveComponentStyle(ds, 'component.buttonPrimary')!;
    expect(style.slots.background?.path).toBe('color.accent.primary');
    expect(style.slots.shape?.path).toBe('shape.button');
    expect(style.slots.shape?.value).toEqual(ds.tokens['shape.button'].resolvedValue);
    expect(style.focusable).toBe(true);
    expect(style.transition.durationMs).toBe((ds.tokens['motion.duration.fast'].resolvedValue as { value: number }).value);
    expect(style.tokenPaths).toEqual(
      expect.arrayContaining(['component.buttonPrimary', 'component.button', 'color.accent.primary', 'motion.duration.fast', 'motion.easing.smooth'])
    );
  });

  it('layers combined states in the documented order, whatever order they are passed in', () => {
    const custom = composeWith({
      [PATH]: token({
        ...OK,
        states: {
          normal: { background: '{color.surface.card}', textColor: '{color.text.primary}', borderColor: '{color.border.subtle}' },
          selected: { background: '{color.accent.primary}', textColor: '{color.text.onAccent}' },
          focused: { background: '{color.surface.elevated}' },
        },
      }),
    });
    const style = resolveComponentStyle(custom, PATH, ['focused', 'selected'])!;
    expect(style.states).toEqual(['normal', 'selected', 'focused']);
    expect(style.slots.background?.path).toBe('color.surface.elevated');
    expect(style.slots.textColor?.path).toBe('color.text.onAccent');
    expect(style.slots.borderColor?.path).toBe('color.border.subtle');
    expect(resolveComponentStyle(custom, `{${PATH}}`, ['selected', 'focused'])).toEqual(style);
  });

  it('puts final, scaled values into the composed token and follows aliases', () => {
    const custom = composeWith({ 'component.alias': token('{component.button}') });
    const value = custom.tokens['component.alias'].resolvedValue as { states: { normal: Record<string, unknown> } };
    expect(value.states.normal.minHeight).toEqual(custom.tokens['sizing.control.md'].resolvedValue);
    expect(value).toEqual(custom.tokens['component.button'].resolvedValue);
  });

  it('returns undefined for unknown or other-type tokens', () => {
    expect(resolveComponentStyle(ds, 'component.nope')).toBeUndefined();
    expect(resolveComponentStyle(ds, 'shape.button')).toBeUndefined();
    expect(resolveComponentStyle(ds, 'toString')).toBeUndefined();
  });
});

describe('component style rules', () => {
  const issuesFor = (value: unknown, extra: Record<string, unknown> = {}) =>
    validateProject(DEFAULT_REGISTRY, specWith({ [PATH]: token(value), ...extra })).issues.map(
      (i) => `${i.severity}:${i.rule}:${i.path.replace(PATH, '')}`
    );
  const withNormal = (normal: unknown) => ({ ...OK, states: { normal, focused: FOCUSED } });

  it('accepts a complete style and a bare variant', () => {
    expect(issuesFor(OK)).toEqual([]);
    expect(issuesFor({ extends: '{component.button}' })).toEqual([]);
  });

  it.each([
    ['focusable without focused', { ...OK, states: { normal: OK.states.normal } }, ['error:schema-integrity:.states.focused']],
    ['empty focused', { ...OK, states: { ...OK.states, focused: {} } }, ['error:schema-integrity:.states.focused']],
    ['missing normal', { ...OK, states: { focused: FOCUSED } }, ['error:schema-integrity:.states.normal']],
    ['missing focusable', { states: OK.states, transition: TRANSITION }, ['error:schema-integrity:.focusable']],
    ['non-boolean focusable', { ...OK, focusable: 'yes' }, ['error:schema-integrity:.focusable']],
    ['missing transition', { focusable: true, states: OK.states }, ['error:schema-integrity:.transition']],
    ['raw color', withNormal({ background: '#fff' }), ['error:zero-hardcoded-literal:.states.normal.background']],
    ['raw object', withNormal({ background: { l: 1, c: 0, h: 0 } }), ['error:zero-hardcoded-literal:.states.normal.background']],
    ['raw time', { ...OK, transition: { ...TRANSITION, durationRef: '120ms' } }, ['error:zero-hardcoded-literal:.transition.durationRef']],
    ['unknown ref', withNormal({ background: '{color.nope}' }), ['error:reference-resolution:.states.normal.background']],
    ['wrong-type ref', withNormal({ background: '{shape.card}' }), ['error:reference-resolution:.states.normal.background']],
    ['unknown slot', withNormal({ toString: '{color.text.primary}' }), ['error:schema-integrity:.states.normal.toString']],
    ['unknown state', { ...OK, states: { ...OK.states, constructor: {} } }, ['error:schema-integrity:.states.constructor']],
    ['unknown extends', { extends: '{component.nope}' }, ['error:reference-resolution:.extends']],
    ['wrong-type extends', { extends: '{shape.card}' }, ['error:reference-resolution:.extends']],
    ['self extends', { extends: `{${PATH}}` }, ['error:reference-resolution:.extends']],
  ])('reports %s', (_name, value, expected) => {
    expect(issuesFor(value)).toEqual(expected);
  });

  it('reports a cycle on every style in it', () => {
    expect(issuesFor({ extends: '{component.other}' }, { 'component.other': token({ extends: `{${PATH}}` }) })).toEqual([
      'error:reference-resolution:.extends',
      'error:reference-resolution:component.other.extends',
    ]);
  });

  it.each([null, 3, [], 'text', { states: null }, { states: [] }, { states: { normal: null } }, { extends: 4, states: 'x', transition: [] }])(
    'reports malformed value %j without throwing',
    (value) => {
      const result = validateProject(DEFAULT_REGISTRY, specWith({ [PATH]: token(value) }));
      expect(result.errorCount).toBeGreaterThan(0);
      expect(result.stats.tokenCount).toBeGreaterThan(0);
    }
  );

  const reports = (overrides: Record<string, unknown>) =>
    validateProject(DEFAULT_REGISTRY, specWith(overrides)).issues.map((i) => `${i.severity}:${i.rule}:${i.path}`);

  it.each([
    ['frame.button', null],
    ['shape.button', {}],
    ['surface.card', 'x'],
    ['typography.family.ui', 'Arial'],
    ['typography.family.ui', ['a}</style>']],
    ['typography.size.md', '14px'],
    ['typography.size.md', { value: 14, unit: 'px;}</style>' }],
    ['motion.easing.smooth', 'ease-in'],
    ['motion.duration.fast', { value: '1ms}</style>', unit: 'ms' }],
    ['interaction.hover', { scale: 1 }],
  ])('reports the malformed value %s = %j once, and drops the slot', (path, value) => {
    // Clips that time their tracks with a broken duration are named by the motion rules as well
    const found = reports({ [path]: value }).filter((i) => !i.includes(':motion.clip.'));
    expect(found).toEqual([`error:schema-integrity:${path}`]);
    const style = resolveComponentStyle(composeWith({ [path]: value }), 'component.button', 'hovered')!;
    expect(style.tokenPaths).not.toContain(path);
  });

  it('accepts names in any script and rejects empty or shared class names', () => {
    expect(reports({ 'component.보상카드': token(OK), 'component.보스버튼': token(OK) })).toEqual([]);
    expect(reports({ 'component.★': token(OK) })).toEqual(['error:token-naming:component.★']);
    expect(reports({ 'component.buttonLabel': token(OK) })).toEqual(['error:token-naming:component.buttonLabel']);
    expect(reports({ 'component.button.primary': token(OK) })).toContain('error:token-naming:component.button.primary');
  });

  it('warns about slots the node mockup does not draw, also through extends', () => {
    const probe = (part: string, state: string, slot: string, ref: string) =>
      issuesFor({ extends: `{component.${part}}`, states: { [state]: { [slot]: ref } } });
    expect(probe('buttonPrimary', 'normal', 'labelColor', '{color.text.primary}')).toEqual(['warning:schema-integrity:.states.normal.labelColor']);
    expect(probe('slot', 'normal', 'frame', '{frame.card}')).toEqual(['warning:schema-integrity:.states.normal.frame']);
    expect(probe('toggle', 'selected', 'shape', '{shape.card}')).toEqual(['warning:schema-integrity:.states.selected.shape']);
    expect(probe('tab', 'hovered', 'labelColor', '{color.text.primary}')).toEqual(['warning:schema-integrity:.states.hovered.labelColor']);
    expect(probe('tab', 'normal', 'minHeight', '{sizing.control.md}')).toEqual([]);
    expect(probe('button', 'hovered', 'interaction', '{interaction.selected}')).toEqual([]);
    expect(issuesFor({ ...OK, states: { ...OK.states, normal: { labelColor: '{color.text.primary}' } } })).toEqual([]);
  });

  it('warns when a style is named after a screen, but never about core parts', () => {
    const registry = cloneDefaultRegistry();
    registry.screens['shop'] = screenWith([]);
    registry.screens['button'] = screenWith([]);
    const report = validateProject(registry, specWith({ 'component.shopRow': token(OK) }));
    expect(report.issues.map((i) => `${i.severity}:${i.rule}:${i.path}`)).toEqual(['warning:token-naming:component.shopRow']);
  });

  it('has no errors or warnings in a new project', () => {
    const report = validateProject(DEFAULT_REGISTRY, createTasteComposition());
    expect([report.errorCount, report.warningCount]).toEqual([0, 0]);
    const { tokens } = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());
    expect(Object.keys(tokens).filter((p) => !isTokenValueWellFormed(tokens[p].type, tokens[p].resolvedValue))).toEqual([]);
  });
});

function screenWith(children: ScreenSpec['root'][], extra: Partial<ScreenSpec> = {}): ScreenSpec {
  return {
    id: 'probe', name: 'probe', description: '', category: 'custom', layer: 'menu', defaultBackdrop: 'dark-dungeon',
    fixtures: { standard: {} }, acts: [], root: { id: 'root', kind: 'SafeZone', children }, ...extra,
  } as unknown as ScreenSpec;
}

describe('component style usage', () => {
  it('maps nodes to styles', () => {
    const ds = composeWith({});
    expect(componentStylePathForNode(ds.tokens, { id: 'a', kind: 'Button' })).toBe('component.button');
    expect(componentStylePathForNode(ds.tokens, { id: 'a', kind: 'HoldButton', props: { variant: 'danger' } })).toBe('component.buttonDanger');
    expect(componentStylePathForNode(ds.tokens, { id: 'a', kind: 'Button', styleTokens: { background: '{color.accent.primary}' } })).toBe('component.buttonPrimary');
    expect(componentStylePathForNode(ds.tokens, { id: 'a', kind: 'Button', props: { variant: 'toString' } })).toBe('component.button');
    expect(componentStylePathForNode(ds.tokens, { id: 'a', kind: 'Text' })).toBeUndefined();
  });

  it('routes props.variant to a custom button style without a core edit', () => {
    const ds = composeWith({ 'component.buttonHighRisk': token({ extends: '{component.button}' }) });
    const pathFor = (variant: string) => componentStylePathForNode(ds.tokens, { id: 'a', kind: 'Button', props: { variant } });
    expect(pathFor('highRisk')).toBe('component.buttonHighRisk');
    expect(pathFor('high-risk')).toBe('component.buttonHighRisk');
    expect(pathFor('nope')).toBe('component.button');
  });

  it('finds classes in any script, and their companions, in custom markup', () => {
    const registry = cloneDefaultRegistry();
    registry.screens.probe = screenWith([], { customHtml: '<i class="gdt-c-보상카드"></i><i class="gdt-c-보스버튼-label x-gdt-c-card"></i>' });
    const ds = composeWith({ 'component.보상카드': token(OK), 'component.보스버튼': token(OK) });
    expect(collectScreenComponentStyles(registry, ds, 'probe')).toEqual(['component.보상카드', 'component.보스버튼']);
  });

  it('counts a custom token used only through a component style as used', () => {
    const registry = cloneDefaultRegistry();
    registry.screens.probe = screenWith([{ id: 'go', kind: 'Button', label: 'go' }], {
      customHtml: '<i class="gdt-c-slider-fill"></i>',
    });
    const spec = {
      ...specWith({
        'color.accent.brand': { $type: 'color', $value: { l: 0.6, c: 0.1, h: 20 } },
        'component.button': { extends: '{component.buttonGhost}' },
        'component.buttonGhost': { ...OK, states: { ...OK.states, normal: { background: '{color.accent.brand}' } } },
      }),
      selectedScreens: ['probe'],
    };
    const ds = composeDesignSystem(registry, spec);
    expect(collectScreenComponentStyles(registry, ds, 'probe')).toEqual(['component.button', 'component.slider']);
    expect(mergeComponentStyle(ds.tokens, 'component.button')?.chain).toEqual(['component.button', 'component.buttonGhost']);
    expect(auditTokenMaturity(registry, spec).unusedCustomTokens).toEqual([]);
  });
});
