import { describe, expect, it } from 'vitest';
import type { ScreenSpec } from '@gdt/schema';
import { cloneDefaultRegistry, composeDesignSystem, createTasteComposition } from '@gdt/core';
import { exportTargetTokens } from '../exporters.js';
import { renderComponentStateGuide } from '../guide-components.js';

function guideFor(children: unknown[]) {
  const registry = cloneDefaultRegistry();
  registry.screens.probe = {
    id: 'probe', name: 'probe', acts: [], fixtures: { standard: {} }, root: { id: 'root', kind: 'SafeZone', children },
  } as unknown as ScreenSpec;
  const ds = composeDesignSystem(registry, createTasteComposition());
  return { ds, text: renderComponentStateGuide(registry, ds, 'probe').join('\n') };
}

describe('renderComponentStateGuide', () => {
  it('lists only the parts the screen uses, with tokens and resolved values', () => {
    const { ds, text } = guideFor([{ id: 'go', kind: 'Button', props: { variant: 'primary' } }, { id: 't', kind: 'Text' }]);
    expect(text.match(/^#### .*/gm)).toEqual(['#### `component.buttonPrimary`']);
    expect(text).toContain('`component.button`');
    expect(text).toContain(`| 평소 (\`normal\`) | 바탕색 (\`background\`) | \`color.accent.primary\` | ${ds.compiledColors['color.accent.primary'].hex} |`);
    expect(text).toMatch(/\| 포커스 \(`focused`\) \| 상태 반응 \(`interaction`\) ※ \| `interaction\.focused` \| 크기 ×1\.01.*링 2px/);
    expect(text).toMatch(/\*\*상태 전환\*\*: \d+ms \(`\{motion\.duration\.fast\}`\)/);
    expect(text).toContain('**상태가 겹칠 때**');
    expect(text).toContain('**※ 표시**');
    expect(text).toMatch(/비활성 \(`disabled`\) \| 상태 반응 \(`interaction`\) \|/);
    expect(text).not.toMatch(/undefined|\[object|NaN/);
  });

  it('is empty when no common part is used', () => {
    expect(guideFor([{ id: 't', kind: 'Text' }]).text).toBe('');
  });

  it('keeps markup out of the CSS export and gives every script its own variable names', () => {
    const style = { extends: '{component.button}' };
    const css = exportTargetTokens(cloneDefaultRegistry(), {
      ...createTasteComposition(),
      tokenOverrides: {
        'motion.duration.fast': { value: '1ms}</style><img src=x>', unit: 'ms' },
        'typography.family.ui': ['x}</style>'],
        'frame.button': null,
        'component.보상카드': { $type: 'component.style', $value: style },
      },
    } as never, 'web-css')[0].content;
    expect(css).not.toMatch(/<|undefined|NaN/);
    expect(css).toContain('--gdt-component-보상카드-normal-background: var(--gdt-color-surface-card);');
  });

  it('keeps the value exports valid: CSS links slots to tokens, engine files skip the type', () => {
    const registry = cloneDefaultRegistry();
    const files = Object.fromEntries(exportTargetTokens(registry, createTasteComposition(), 'all').map((f) => [f.target, f.content]));
    expect(files['web-css']).toContain('--gdt-component-button-normal-background: var(--gdt-color-surface-card);');
    for (const [, name] of files['web-css'].matchAll(/--gdt-component-[\w-]+: var\((--[\w-]+)\)/g)) {
      expect(files['web-css']).toContain(`  ${name}: `);
    }
    for (const target of ['unreal-cpp', 'godot-tres', 'unity-uss']) expect(files[target]).not.toMatch(/component/i);
    for (const content of Object.values(files)) expect(content).not.toMatch(/undefined|\[object|NaN/);
  });
});
