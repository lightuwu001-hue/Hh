import { composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY } from '@gdt/core';
import { describe, expect, it } from 'vitest';
import { buildPartView, collectPartTokenPaths, definedStates, listPartPaths } from '../component-parts.js';
import { renderButtonStateMatrix } from '../state-matrix.js';
import { LAB_GROUPS, labTokenPaths, renderTokenDockContent } from '../token-panel-view.js';

const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition());

describe('buildPartView', () => {
  it('marks what a state changes and what it keeps', () => {
    const view = buildPartView(ds, 'component.tab', 'selected')!;
    const slots = view.rows.flatMap((r) => r.slots);
    expect(slots.find((s) => s.slot === 'background')).toEqual({
      slot: 'background',
      origin: 'changed',
      replacedPath: 'color.surface.card',
    });
    expect(slots.find((s) => s.slot === 'shape')?.origin).toBe('kept');
  });

  it('separates own values from extended ones and merges slots sharing a token', () => {
    const view = buildPartView(ds, 'component.buttonPrimary', 'normal')!;
    expect(view.parentPath).toBe('component.button');
    expect(view.rows.find((r) => r.slots.some((s) => s.slot === 'shape'))?.slots[0]?.origin).toBe('extended');
    const accent = view.rows.filter((r) => r.path === 'color.accent.primary');
    expect(accent).toHaveLength(1);
    expect(accent[0]!.slots.map((s) => s.slot)).toEqual(expect.arrayContaining(['background', 'borderColor']));
  });

  it('falls back to normal for a state the style does not define', () => {
    expect(definedStates(ds, 'component.button')).not.toContain('selected');
    expect(buildPartView(ds, 'component.button', 'selected')?.state).toBe('normal');
  });

  it('lists transition tokens apart from slots', () => {
    expect(buildPartView(ds, 'component.slot', 'normal')?.transitionPaths).toEqual([
      'motion.duration.fast',
      'motion.easing.smooth',
    ]);
  });
});

describe('token panel', () => {
  it('never lists a token twice in any section, part or state', () => {
    for (const group of LAB_GROUPS) {
      const parts = listPartPaths(ds, group.tokens);
      for (const part of parts.length > 0 ? parts : ['']) {
        for (const state of part ? definedStates(ds, part) : (['normal'] as const)) {
          const html = renderTokenDockContent(ds, { selectedId: group.id, stylePart: part, styleState: state }, null);
          const paths = [...html.matchAll(/data-edit-token="([^"]+)"/g)].map((m) => m[1]);
          expect(new Set(paths).size, `${group.id} ${part} ${state}`).toBe(paths.length);
        }
      }
    }
  });

  it('gives every listed component style an existing token', () => {
    const listed = LAB_GROUPS.flatMap((g) => g.tokens).filter((p) => p.startsWith('component.'));
    expect(listed.filter((p) => !ds.tokens[p])).toEqual([]);
  });

  it('includes part tokens in the paths recorded with a memo', () => {
    const paths = labTokenPaths(ds, 'slots');
    for (const p of collectPartTokenPaths(ds, ['component.slot'])) expect(paths).toContain(p);
    expect(paths).toContain('component.slot');
    expect(paths).toContain('motion.in.item');
  });
});

describe('renderButtonStateMatrix', () => {
  it('holds the live button class in each state and flags undefined states', () => {
    const html = renderButtonStateMatrix(ds);
    expect(html.match(/gdt-c-button /g)).toHaveLength(6);
    expect(html).toContain('is-disabled');
    expect(html.match(/정의 없음/g)).toHaveLength(1);
  });

  it('follows the button picked in the panel and ignores other parts', () => {
    expect(renderButtonStateMatrix(ds, 'component.buttonGhost')).toContain('gdt-c-button-ghost');
    expect(renderButtonStateMatrix(ds, 'component.card')).not.toContain('gdt-c-card');
  });
});
