import { describe, expect, it } from 'vitest';
import {
  checkAuthoredDesign,
  composeDesignSystem,
  createTasteComposition,
  DEFAULT_REGISTRY,
  materializeDraftSelectionToProject,
  synthesizeConceptDrafts,
} from '@gdt/core';
import type { AuthoredDesign } from '@gdt/schema';
import { buildAuthoredPartsDocument, findUnknownPartVariables, listPartTokenPaths } from '../authored-parts.js';
import { buildDesignSystemCssVarsMap } from '../stage-renderer.js';

const dim = (value: number) => ({ $type: 'dimension', $value: { value, unit: 'px' } });
const project = (tokens: AuthoredDesign['tokens'], tokenOverrides: Record<string, unknown> = {}) => ({
  ...createTasteComposition('Test'),
  tokenOverrides,
  authoredDesign: { tokens, parts: { html: '<b class="tab">탭</b>', css: '.tab{}' } },
});
const compose = (...args: Parameters<typeof project>) => composeDesignSystem(DEFAULT_REGISTRY, project(...args));

describe('authored design layer', () => {
  it('lies over the estimate and under the edits of the user', () => {
    const red = { l: 0.6, c: 0.2, h: 25 };
    const blue = { l: 0.6, c: 0.2, h: 250 };
    expect(compose({ 'color.accent.primary': red }).tokens['color.accent.primary'].resolvedValue).toEqual(red);
    expect(
      compose({ 'color.accent.primary': red }, { 'color.accent.primary': blue }).tokens['color.accent.primary'].resolvedValue
    ).toEqual(blue);
  });

  it('makes a new token usable in CSS under its own path', () => {
    const vars = buildDesignSystemCssVarsMap(compose({ 'tab.rimWidth': dim(7) }));
    expect(vars['--gdt-tab-rim-width']).toBe('7px');
  });

  it('is dropped when another draft is confirmed without a design', () => {
    const drafts = synthesizeConceptDrafts({ prompt: '다크 판타지', references: [], pinnedDrafts: [], round: 1 });
    const next = materializeDraftSelectionToProject(project({ 'tab.rimWidth': dim(7) }), drafts, { shape: drafts[0]!.id });
    expect(next.authoredDesign).toBeUndefined();
  });

  it('reports what would not take effect instead of changing it', () => {
    const check = checkAuthoredDesign(DEFAULT_REGISTRY, project({ 'tab.rim': 7, 'spacing.md': 14, 'color.accent.primary': 'red' }));
    expect(check.problems).toHaveLength(3);
    const broken = checkAuthoredDesign(DEFAULT_REGISTRY, project({ 'color.accent.primary': '{color.nowhere}' }));
    expect(broken.ds).toBeUndefined();
    expect(broken.problems[0]).toContain('color.nowhere');
  });
});

describe('authored parts page', () => {
  const ds = compose({ 'tab.rimWidth': dim(7) });
  const parts = {
    html: '<style>.sheet{display:grid}</style><b class="tab">탭</b>',
    css: `.tab{--gdt-local:1px;border:var(--gdt-tab-rim-width) solid var(--gdt-color-accent-primary);
      box-shadow:inset 0 2px 0 #fff8,0 0 0 9px #123456;border-radius:var(--gdt-radius-panel);
      margin:var(--gdt-local);transform:scale(var(--gdt-interaction-hover-scale));top:var(--gdt-nope)}`,
  };

  it('keeps the markup and CSS as written, inside a policy that closes the network', () => {
    const page = buildAuthoredPartsDocument(ds, parts);
    expect(page).toContain('box-shadow:inset 0 2px 0 #fff8,0 0 0 9px #123456');
    expect(page).toContain(parts.html);
    expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<style>'));
    expect(page).toContain("default-src 'none'");
  });

  it('tells scripts about edited tokens after the variables have changed, and only then', () => {
    const bridge = /<script>(\(function[\s\S]*?)<\/script>/.exec(buildAuthoredPartsDocument(ds, parts))![1]!;
    const log: string[] = [];
    let receive: (event: unknown) => void = () => {};
    const parent = {};
    const page = {
      parent,
      addEventListener: (_name: string, listener: typeof receive) => (receive = listener),
      dispatchEvent: (event: Event) => log.push(event.type),
    };
    const root = { style: { setProperty: (name: string, value: string) => log.push(`${name}=${value}`) } };
    new Function('window', 'document', bridge)(page, { documentElement: root });
    receive({ source: parent, data: { __gdtParent: true, type: 'gdt:set-act' } });
    receive({ source: {}, data: { __gdtParent: true, type: 'gdt:set-tokens', vars: { '--gdt-a': '1' } } });
    receive({ source: parent, data: { __gdtParent: true, type: 'gdt:set-tokens', vars: { '--gdt-a': '1', '--gdt-b': '2' } } });
    expect(log).toEqual(['--gdt-a=1', '--gdt-b=2', 'gdt:tokens-changed']);
  });

  it('finds the tokens behind the variables, and the variables behind nothing', () => {
    expect(listPartTokenPaths(ds, parts).sort()).toEqual(
      ['color.accent.primary', 'interaction.hover', 'shape.panel', 'tab.rimWidth'].sort()
    );
    expect(findUnknownPartVariables(ds, parts)).toEqual(['--gdt-nope']);
    const own = { html: '<i style="--gdt-fill:40%"></i>', css: 'i{width:var(--gdt-fill)}' };
    expect(findUnknownPartVariables(ds, own)).toEqual([]);
  });
});
