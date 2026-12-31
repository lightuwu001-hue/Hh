import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition } from '@gdt/core';
import type { ScreenSpec } from '@gdt/schema';
import { renderAuthoredDockContent } from '../../playground/authored-parts-view.js';
import { renderScreenRawValues } from '../../screen-viewer/screen-raw-values.js';

const compose = (css: string, html = '<b></b>') =>
  composeDesignSystem(DEFAULT_REGISTRY, { ...createTasteComposition('게임'), authoredDesign: { tokens: {}, parts: { html, css } } });
const screen = (customCss: string) => ({ id: 'shop', customHtml: '<p></p>', customCss, customJs: '' }) as unknown as ScreenSpec;
const able = { canFix: true, isBusy: false };

describe('values that are not tokens', () => {
  it('are counted on a screen, which also knows the variables of the shared parts', () => {
    const ds = compose('.p{--gdt-local-rim:var(--gdt-spacing-md)}');
    expect(renderScreenRawValues(ds, screen('.a{color:var(--gdt-color-text-primary);gap:var(--gdt-local-rim)}'), able)).toBe('');
    const line = renderScreenRawValues(ds, screen('.a{color:#123456}.b{color:var(--gdt-nowhere)}'), able);
    expect(line).toContain('토큰 밖 값 2곳');
    expect(line.match(/<button/g)).toHaveLength(1);
    expect(renderScreenRawValues(ds, screen('.a{color:#123456}'), { ...able, canFix: false })).not.toContain('<button');
  });

  it('are counted on the parts without the page that shows them, and only shown', () => {
    const line = renderAuthoredDockContent(compose('.p{color:#123456}', '<style>body{color:#fff}</style><b></b>'), null);
    expect(line).toContain('토큰 밖 값 1곳');
    expect(line).not.toContain('data-fix-raw-values');
    expect(renderAuthoredDockContent(compose('.p{color:var(--gdt-color-text-primary)}'), null)).not.toContain('토큰 밖 값');
  });
});
