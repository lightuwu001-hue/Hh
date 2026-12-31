import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition } from '@gdt/core';
import type { StudioContext } from '../../../app/context.js';
import { handleTokenDrawerInput } from '../drawer-handlers.js';
import { renderSlideOverTokenDrawer } from '../drawer-view.js';
import { handleTokenClick } from '../handlers.js';

const ember = { $type: 'color', $value: { l: 0.5, c: 0.1, h: 30 } };

function open() {
  const project = createTasteComposition('게임');
  project.tokenOverrides = { 'fx.ember': ember, 'opacity.disabled': 0.3 };
  const state = { registry: DEFAULT_REGISTRY, project, ds: composeDesignSystem(DEFAULT_REGISTRY, project) };
  const nothing = () => {};
  const context = { state, recomputeAndPersist: nothing, render: nothing, playSfx: nothing, showToast: nothing } as unknown as StudioContext;
  return { state, context, click: (dataset: object) => handleTokenClick(context, { dataset } as unknown as HTMLElement) };
}

describe('a token only this project defines', () => {
  it('stays a token when the user edits it', () => {
    const { state, context } = open();
    handleTokenDrawerInput(context, { dataset: { tokOklch: 'fx.ember', ch: 'l' }, value: '0.7' } as unknown as HTMLInputElement, true);
    expect(state.project.tokenOverrides['fx.ember']).toMatchObject({ $type: 'color', $value: { l: 0.7 } });
  });

  it('stays on both resets and has no button for one', () => {
    const { state, click } = open();
    expect(renderSlideOverTokenDrawer(state.ds, 'fx.ember')).not.toContain('data-reset-token');
    expect(renderSlideOverTokenDrawer(state.ds, 'opacity.disabled')).toContain('data-reset-token');
    click({ resetToken: 'fx.ember' });
    click({ resetAllOverrides: '1' });
    expect(state.project.tokenOverrides).toEqual({ 'fx.ember': ember });
  });
});
