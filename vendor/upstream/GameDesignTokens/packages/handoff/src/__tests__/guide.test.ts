import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REGISTRY,
  addFeedbackItem,
  auditTokenMaturity,
  composeDesignSystem,
  createTasteComposition,
  createEmptyFeedbackDoc,
  findValueNamedSegment,
  formatFeedbackForAgent,
  mergeRegistryOverlay,
  resolveTokenTier,
  validateProject,
} from '@gdt/core';
import type { GdtRegistry, ProjectCompositionSpec, ScreenSpec } from '@gdt/schema';
import { buildHandoffBundle, generateImplementationGuide } from '../index.js';

function settingsScreen(withBehavior: boolean): ScreenSpec {
  return {
    id: 'settings-screen',
    name: '설정',
    category: 'title-system',
    description: '음량과 진동을 바꾸는 설정 화면',
    defaultBackdrop: 'dark-dungeon',
    layer: 'menu',
    root: {
      id: 'settings-root',
      kind: 'Stack',
      layout: { direction: 'vertical', gapToken: '{spacing.md}' },
      children: [
        {
          id: 'title',
          kind: 'Text',
          label: '설정',
          overflowPolicy: 'ellipsis',
          styleTokens: { color: '{color.text.primary}' },
        },
        {
          id: 'volume-slider',
          kind: 'Slider',
          bindDataKey: 'settings.volume',
          styleTokens: { track: '{color.surface.inset}' },
          interaction: { focusable: true, focusOrder: 1 },
        },
        {
          id: 'apply-btn',
          kind: 'Button',
          label: '적용',
          overflowPolicy: 'ellipsis',
          styleTokens: { surface: '{surface.panel}' },
          interaction: { focusable: true, focusOrder: 2 },
        },
      ],
    },
    acts: [{ id: 'default', label: '기본', description: '처음 연 상태' }],
    fixtures: {
      standard: { settings: { volume: 70 } },
      empty: {},
      maxOverflow: {},
      longText: {},
      cjk: {},
    },
    ...(withBehavior
      ? {
          behavior: {
            initialFocus: 'volume-slider',
            cancelAction: '변경을 버리고 이전 화면으로',
            checks: {
              hoverFocusSplit: true,
              valueCommit: 'perStep' as const,
              disabledFocusable: 'notApplicable' as const,
              focusRestore: 'invoker' as const,
            },
            controls: [{ target: 'volume-slider', control: 'slider' as const, valueCommit: 'perStep' as const, step: 5 }],
            rules: [
              { id: 'vol-step', target: 'volume-slider', input: 'left/right', result: '음량 ±5 즉시 적용', focus: 'stay' },
              {
                id: 'apply',
                target: 'apply-btn',
                input: 'confirm',
                condition: '변경 사항 있음',
                result: '저장 후 알림',
                feedback: { notice: '저장했습니다' },
                focus: 'stay',
              },
            ],
          },
        }
      : {}),
  };
}

function setup(withBehavior: boolean): { registry: GdtRegistry; spec: ProjectCompositionSpec } {
  const registry = mergeRegistryOverlay(DEFAULT_REGISTRY, { screens: { 'settings-screen': settingsScreen(withBehavior) } });
  const spec = createTasteComposition('GuideTest');
  spec.selectedScreens = ['settings-screen'];
  return { registry, spec };
}

describe('Token tiers & names', () => {
  it('infers tiers from paths and lets $tier override', () => {
    expect(resolveTokenTier('ref.color.amber.500')).toBe('ref');
    expect(resolveTokenTier('color.text.primary')).toBe('sys');
    expect(resolveTokenTier('shape.button')).toBe('comp');
    expect(resolveTokenTier('color.brand.raw', 'ref')).toBe('ref');
  });

  it('flags value-named segments but allows scale ordinals and ref palette steps', () => {
    expect(findValueNamedSegment('sizing.size-46q')).toBe('size-46q');
    expect(findValueNamedSegment('spacing.gap16')).toBe('gap16');
    expect(findValueNamedSegment('motion.duration.250ms')).toBe('250ms');
    expect(findValueNamedSegment('elevation.0')).toBeUndefined();
    expect(findValueNamedSegment('spacing.2xl')).toBeUndefined();
    expect(findValueNamedSegment('ref.color.amber.500')).toBeUndefined();
  });

  it('warns on value names, upward references, and screens binding ref tokens', () => {
    const { registry, spec } = setup(true);
    spec.tokenOverrides = {
      'ref.color.amber.500': { $type: 'color', $value: { l: 0.8, c: 0.15, h: 70 } },
      'sizing.size-46q': { $type: 'dimension', $value: { value: 46, unit: 'px' } },
      'ref.color.bad': { $type: 'color', $value: '{color.text.primary}' },
    };
    const screen = registry.screens['settings-screen']!;
    screen.root.children![0]!.styleTokens = { color: '{ref.color.amber.500}' };
    const report = validateProject(registry, spec);
    expect(report.issues.some((i) => i.rule === 'token-naming' && i.path === 'sizing.size-46q')).toBe(true);
    expect(report.issues.some((i) => i.rule === 'token-tier-direction' && i.path === 'ref.color.bad')).toBe(true);
    expect(report.issues.some((i) => i.rule === 'token-tier-direction' && i.path.includes('title.styleTokens.color'))).toBe(true);
  });
});

describe('Overflow & behavior contract rules', () => {
  it('treats a missing overflowPolicy on a text node as an error', () => {
    const { registry, spec } = setup(true);
    delete registry.screens['settings-screen']!.root.children![0]!.overflowPolicy;
    const report = validateProject(registry, spec);
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.rule === 'localization-overflow' && i.severity === 'error')).toBe(true);
  });

  it('warns when a screen has no behavior contract and passes when it does', () => {
    const without = setup(false);
    const missing = validateProject(without.registry, without.spec);
    expect(missing.issues.some((i) => i.rule === 'behavior-contract' && i.path.endsWith('.behavior'))).toBe(true);

    const withContract = setup(true);
    const ok = validateProject(withContract.registry, withContract.spec);
    expect(ok.issues.filter((i) => i.rule === 'behavior-contract')).toHaveLength(0);
    expect(ok.valid).toBe(true);
  });

  it('reports unknown sound events and uncovered focusable nodes', () => {
    const { registry, spec } = setup(true);
    const behavior = registry.screens['settings-screen']!.behavior!;
    behavior.rules = [{ id: 'x', target: 'apply-btn', input: 'confirm', result: '저장', feedback: { soundEventId: 'no.such.sound' } }];
    behavior.controls = [];
    behavior.initialFocus = undefined;
    const report = validateProject(registry, spec);
    expect(report.issues.some((i) => i.rule === 'reference-resolution' && i.path.includes('soundEventId'))).toBe(true);
    expect(report.issues.some((i) => i.rule === 'behavior-contract' && i.message.includes('volume-slider'))).toBe(true);
  });
});

describe('Token maturity audit', () => {
  it('grades a clean project with behavior contracts as mature', () => {
    const { registry, spec } = setup(true);
    const report = auditTokenMaturity(registry, spec);
    expect(report.criteria.every((c) => c.status === 'pass')).toBe(true);
    expect(report.grade).toBe('mature');
    expect(report.screens[0]?.boundTokenCount).toBeGreaterThan(0);
  });

  it('lowers the grade for missing behavior, unused custom tokens, and mockup color literals', () => {
    const { registry, spec } = setup(false);
    spec.tokenOverrides = { 'color.brand.unused': { $type: 'color', $value: { l: 0.6, c: 0.1, h: 30 } } };
    registry.screens['settings-screen']!.customCss = '.x { color: #ff0000; background: var(--gdt-color-surface-panel); }';
    const report = auditTokenMaturity(registry, spec);
    expect(report.grade).toBe('immature');
    expect(report.unusedCustomTokens).toContain('color.brand.unused');
    expect(report.criteria.find((c) => c.id === 'behavior-coverage')?.status).toBe('fail');
    expect(report.criteria.find((c) => c.id === 'mockup-color-literals')?.status).toBe('warn');
    expect(report.screens[0]?.colorLiteralCount).toBe(1);
  });
});

describe('Implementation guide', () => {
  it('writes README, per-screen guides, and behavior.json into the handoff bundle', () => {
    const { registry, spec } = setup(true);
    const files = generateImplementationGuide(registry, spec);
    expect(Object.keys(files).sort()).toEqual(['guide/README.md', 'guide/behavior.json', 'guide/screens/settings-screen.md']);

    const screenMd = files['guide/screens/settings-screen.md']!;
    expect(screenMd).toContain('## 5. 행동');
    expect(screenMd).toContain('음량 ±5 즉시 적용');
    expect(screenMd).toContain('브라우저 range가 대신 처리하던 부분');
    expect(screenMd).toContain('`color.text.primary`');
    expect(screenMd).toContain('longText');

    const readme = files['guide/README.md']!;
    expect(readme).toContain('검수 판정표');
    expect(readme).toContain('참고 파일');

    const behavior = JSON.parse(files['guide/behavior.json']!);
    expect(behavior.screens['settings-screen'].controls[0].valueCommit).toBe('perStep');

    const bundle = buildHandoffBundle(registry, spec);
    expect(bundle.files['guide/README.md']).toBeDefined();
    expect(bundle.manifest.maturityGrade).toBe('mature');
    expect(bundle.files['AGENT_HANDOFF.md']).toContain('guide/README.md');
  });

  it('adds assets.md only when the caller passes a manifest and a screen uses an asset', () => {
    const { registry, spec } = setup(true);
    const manifest = { version: '1.0' as const, items: [] };
    expect(generateImplementationGuide(registry, spec, { manifest })['guide/assets.md']).toBeUndefined();

    const screen = registry.screens['settings-screen']!;
    const withAsset = { ...registry, screens: { ...registry.screens, [screen.id]: { ...screen, customHtml: '<img src="asset://ghost">' } } };
    expect(generateImplementationGuide(withAsset, spec)['guide/assets.md']).toBeUndefined();
    const { files } = buildHandoffBundle(withAsset, spec, undefined, { manifest });
    expect(files['guide/assets.md']).toMatch(/asset:\/\/ghost.*목록에 없는 ID/);
    expect(files['guide/README.md']).toContain('`assets.md`');
  });

  it('marks screens without a behavior contract in the guide', () => {
    const { registry, spec } = setup(false);
    const files = generateImplementationGuide(registry, spec);
    expect(files['guide/screens/settings-screen.md']).toContain('행동 정보 없음');
    expect(files['guide/README.md']).toContain('⚠ 없음');
  });

  it('still writes the guide and the audit when a contract has no rules', () => {
    const { registry, spec } = setup(true);
    // Written by an AI into the screen file, so the type does not guarantee it
    delete (registry.screens['settings-screen']!.behavior as { rules?: unknown }).rules;
    const files = generateImplementationGuide(registry, spec);
    expect(files['guide/screens/settings-screen.md']).toContain('행동표가 비어 있습니다.');
    expect(files['guide/README.md']).toContain('0줄');
    expect(auditTokenMaturity(registry, spec).screens[0]?.behaviorRuleCount).toBe(0);
  });
});

describe('Feedback defect class', () => {
  it('stores the acceptance-criteria class and tells agents not to fix allowed differences', () => {
    const { registry, spec } = setup(true);
    const ds = composeDesignSystem(registry, spec);
    const doc = createEmptyFeedbackDoc(spec.projectName);
    addFeedbackItem(doc, registry, ds, {
      screenId: 'settings-screen',
      actId: 'default',
      spatial: { kind: 'point', x: 10, y: 10, hitNodeIds: ['title'] },
      comment: '여백이 2px 다름',
      defectClass: 'tolerance',
    });
    addFeedbackItem(doc, registry, ds, {
      screenId: 'settings-screen',
      actId: 'default',
      spatial: { kind: 'point', x: 10, y: 40, hitNodeIds: ['apply-btn'] },
      comment: '글자가 버튼을 뚫음',
      defectClass: 'text-break',
    });
    expect(doc.items[0]?.defectClass).toBe('tolerance');
    const prompt = formatFeedbackForAgent(doc, 'open');
    expect(prompt).toContain('허용 차이');
    expect(prompt).toContain('글자 파손');
  });
});
