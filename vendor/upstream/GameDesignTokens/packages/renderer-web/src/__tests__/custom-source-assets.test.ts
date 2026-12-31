import type { ScreenSpec } from '@gdt/schema';
import { DEFAULT_REGISTRY, composeDesignSystem, createTasteComposition } from '@gdt/core';
import { describe, expect, it } from 'vitest';
import { buildCustomScreenSrcdoc, computeCustomScreenSourceSig, renderScreenStageHtml } from '../index.js';

const spec = {
  id: 's',
  customHtml: '<img src="asset://sword">',
  customCss: '.a{background:url("asset://ghost")} .b{background:url(https://evil.example/x.png)}',
  customJs: 'new Audio("asset://click")',
  root: { id: 'r', kind: 'SafeZone' },
} as unknown as ScreenSpec;
const ctx = {
  ds: composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition()),
  frame: null,
  screen: { spec, activeActId: 'default', fixtureVariant: 'standard' as const, root: spec.root, boundData: {} },
};

describe('assets in a custom screen', () => {
  it('leaves the document as it was without a list of ids', () => {
    const doc = buildCustomScreenSrcdoc(ctx);
    expect(doc).toContain('asset://sword');
    expect(doc).not.toContain('data-gdt-missing-assets');
  });

  it('resolves known ids in every source and names the missing ones', () => {
    const doc = buildCustomScreenSrcdoc({ ...ctx, assetIds: new Set(['sword', 'click']), assetBaseUrl: 'http://127.0.0.1:1' });
    expect(doc).toContain('<img src="http://127.0.0.1:1/api/assets/file/sword">');
    expect(doc).toContain('new Audio("http://127.0.0.1:1/api/assets/file/click")');
    expect(doc).toMatch(/data-gdt-missing-assets[^>]*>[^<]*: ghost</);
    expect(doc).not.toContain('evil.example');
  });

  it('lets a screen call the sound function of the parts, which does nothing there', () => {
    const doc = buildCustomScreenSrcdoc({ ...ctx, screen: { ...ctx.screen, spec: { ...spec, customJs: "gdtPlaySound('press')" } } });
    const scripts = [...doc.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
    const defines = scripts.findIndex((script) => script.includes('window.gdtPlaySound = function () {};'));
    expect(defines).toBeGreaterThanOrEqual(0);
    expect(defines).toBeLessThan(scripts.findIndex((script) => script.includes("gdtPlaySound('press')")));
  });

  it('drops a style block with its content, and keeps the rest and every font', () => {
    const fontImports = Array.from({ length: 9 }, (_, i) => `https://fonts.googleapis.com/css2?family=F${i}`);
    const doc = buildCustomScreenSrcdoc({
      ...ctx,
      screen: {
        ...ctx.screen,
        spec: {
          ...spec,
          customHtml: '<!-- no <style> here --><p>앞</p><style media="all">.leak{}</style><p>뒤</p>',
          customCss: '/* no @import here */ .kept{top:0;left:0}',
          fontImports,
        },
      },
    });
    expect(doc).toContain('<p>앞</p><p>뒤</p>');
    expect(doc).not.toContain('.leak');
    expect(doc).toContain('.kept{top:0;left:0}');
    for (const url of fontImports) expect(doc).toContain(`href="${url}"`);
  });

  it('keeps the source signature, which the studio compares to decide on a reload', () => {
    const html = renderScreenStageHtml({ ...ctx, assetIds: new Set(['sword']) });
    expect(html).toContain(`data-screen-sig="${computeCustomScreenSourceSig(spec)}"`);
  });
});
