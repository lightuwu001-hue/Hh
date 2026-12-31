import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTasteComposition } from '@gdt/core';
import {
  buildShareHtml, createStarterScreen, readScreens, refreshScreens, saveScreen, screenPath, screensSignature,
} from '../index.js';

let root: string;
const put = (path: string, data: unknown) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof data === 'string' ? data : JSON.stringify(data));
};
const text = (path: string) => readFileSync(join(root, path), 'utf8');
const screen = (id = 'inventory', extra = {}) => ({
  ...createStarterScreen({ id, name: '가방 & "장비"', category: 'custom' as never, layer: 'menu' }),
  customHtml: '<section class="a"><b>검</b></section>\n<aside data-act-only="open">창</aside>',
  customCss: '.a > b { color: var(--gdt-color-accent-primary); }',
  customJs: 'const name = "</script><!-- <script>";\nif (!name) return;\nwindow.ready = name;',
  behavior: { checks: { hoverFocusSplit: true, valueCommit: 'notApplicable', disabledFocusable: true, focusRestore: 'none' }, rules: [] },
  fontImports: ['https://fonts.googleapis.com/css2?family=A&display=swap'],
  ...extra,
}) as ReturnType<typeof createStarterScreen>;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gdt-ws-'));
  put('gdt.project.json', createTasteComposition('테스트'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('screen files', () => {
  it('round-trips a screen and keeps its version stable', () => {
    const { version } = saveScreen(root, screen());
    const first = readScreens(root);
    expect(first.problems).toEqual([]);
    expect(first.versions.inventory).toBe(version);
    const loaded = first.screens.inventory!;
    const original = screen();
    expect({ ...loaded, customJs: '' }).toEqual({ ...original, customJs: '' });
    expect(new Function(`${loaded.customJs.replace('window.ready = name', 'return name')}`)()).toBe('</script><!-- <script>');
    const before = text('screens/inventory.html');
    expect(saveScreen(root, loaded).version).toBe(version);
    expect(text('screens/inventory.html')).toBe(before);
  });

  it('lets a screen call the sound function of the parts, which does nothing there', () => {
    saveScreen(root, screen('inventory', { customJs: "gdtPlaySound('press');" }));
    const page = text('screens/inventory.html');
    const runtime = /<script id="gdt-runtime"[^>]*>([\s\S]*?)<\/script>/.exec(page)!;
    const window: { gdtPlaySound?: (name: string) => void; addEventListener: () => void } = { addEventListener() {} };
    new Function('window', 'document', runtime[1]!)(window, { currentScript: { getAttribute: () => '' }, addEventListener() {} });
    expect(window.gdtPlaySound!('press')).toBeUndefined();
    expect(page.indexOf('id="gdt-screen-js"')).toBeGreaterThan(runtime.index);
  });

  it('carries the shared parts in the generated block, so a later edit to a part reaches the screen', () => {
    const withParts = (css: string) =>
      put('gdt.project.json', {
        ...createTasteComposition('테스트'),
        authoredDesign: {
          tokens: {},
          parts: { html: '<b class="ink-btn">확인</b>', css, fontImports: ['https://fonts.googleapis.com/css2?family=P'] },
        },
      });
    withParts('@import url("https://fonts.googleapis.com/css2?family=N:wght@400;700&display=swap");\nhtml, body { background: red }\n.ink-btn { border: 1px solid }');
    saveScreen(root, screen());
    const signature = screensSignature(root);
    const page = text('screens/inventory.html');
    expect(page).toContain('.ink-btn { border: 1px solid }');
    expect(page).not.toContain('700&display');
    // The page rules of the parts lose to those of the screen, and imports are only valid before any rule
    expect(page.indexOf('background: red')).toBeLessThan(page.indexOf('background: transparent'));
    expect(page.indexOf('@import')).toBeLessThan(page.indexOf(':root{'));

    withParts('.ink-btn { border: 9px solid }');
    refreshScreens(root);
    expect(text('screens/inventory.html')).toContain('border: 9px solid');
    expect(screensSignature(root)).toBe(signature);
    const { inventory } = readScreens(root).screens;
    expect(inventory!.customCss).not.toContain('ink-btn');
    expect(inventory!.fontImports).toEqual(screen().fontImports);
  });

  it('refreshes tokens without touching the source or its signature', () => {
    saveScreen(root, screen());
    const page = text('screens/inventory.html').replace('<b>검</b>', '<b>활</b>\t ');
    put('screens/inventory.html', page);
    const signature = screensSignature(root);
    const project = JSON.parse(text('gdt.project.json'));
    project.tokenOverrides = { 'color.accent.primary': { l: 0.7, c: 0.2, h: 20 } };
    put('gdt.project.json', project);
    expect(refreshScreens(root).updated).toEqual(['inventory']);
    const next = text('screens/inventory.html');
    const source = (t: string) => t.replace(/<style id="gdt-tokens">[\s\S]*?<\/style>/, '');
    expect(next).not.toBe(page);
    expect(source(next)).toBe(source(page));
    expect(screensSignature(root)).toBe(signature);
    expect(refreshScreens(root).updated).toEqual([]);
  });

  it('accepts a plain page, using the plan for what it does not say', () => {
    const project = JSON.parse(text('gdt.project.json'));
    project.plannedScreens = [{ id: 'shop', name: '상점', catalogId: 'custom', category: 'custom', layer: 'modal' }];
    put('gdt.project.json', project);
    const page = '<html><head><style>p{margin:0}</style></head><body><p>안녕</p><script>const x=1;</script><script>window.y=x+1;</script></body></html>';
    put('screens/shop.html', page);
    expect(refreshScreens(root).updated).toEqual(['shop']);
    const { screens, problems } = readScreens(root);
    expect(problems).toEqual([]);
    expect(screens.shop).toMatchObject({ name: '상점', layer: 'modal', customHtml: '<p>안녕</p>', customCss: 'p{margin:0}' });
    expect(() => new Function(screens.shop!.customJs!)).not.toThrow();
    expect(text('gdt-workspace/screen-history/imported/shop.html')).toBe(page);
  });

  it('keeps elements an author put after the stage', () => {
    saveScreen(root, screen());
    put('screens/inventory.html', text('screens/inventory.html').replace(/<\/div>\n<script id="gdt-runtime"/, '</div>\n<dialog>확인</dialog><div>끝</div>\n<script id="gdt-runtime"'));
    saveScreen(root, readScreens(root).screens.inventory!);
    expect(text('screens/inventory.html')).toMatch(/<\/div>\n<dialog>확인<\/dialog><div>끝\s*<\/div>/);
  });

  it('refuses a stale save and keeps both versions', () => {
    const { version } = saveScreen(root, screen());
    put('screens/inventory.html', text('screens/inventory.html').replace('검', '창'));
    let error: { code?: string; savedTo?: string } = {};
    try { saveScreen(root, screen('inventory', { customHtml: '<i>새</i>' }), { baseVersion: version }); } catch (e) { error = e as never; }
    expect(error.code).toBe('screen-conflict');
    expect(text(error.savedTo!)).toContain('<i>새</i>');
    expect(text('screens/inventory.html')).toContain('창');
    expect(() => saveScreen(root, screen(), { baseVersion: null })).toThrow();
    expect(() => saveScreen(root, screen('new-one'), { baseVersion: null })).not.toThrow();
  });

  it('converts JSON screens and preserves the original file', () => {
    put('gdt-workspace/screens/inventory.json', screen());
    const original = text('gdt-workspace/screens/inventory.json');
    expect(readScreens(root).screens.inventory!.customCss).toBe(screen().customCss);
    expect(refreshScreens(root).converted).toEqual(['inventory']);
    expect(existsSync(join(root, 'gdt-workspace/screens/inventory.json'))).toBe(false);
    expect(text('gdt-workspace/screen-history/legacy/inventory.json')).toBe(original);
    expect(readScreens(root).screens.inventory!.customHtml).toBe(screen().customHtml);
  });

  it('reports broken screen data instead of dropping it, and never overwrites it silently', () => {
    saveScreen(root, screen());
    const broken = text('screens/inventory.html').replace('"id": "inventory"', '"id": ');
    put('screens/inventory.html', broken);
    expect(readScreens(root).problems[0]).toMatchObject({ file: 'screens/inventory.html', severity: 'error' });
    refreshScreens(root);
    expect(text('screens/inventory.html')).toBe(broken);
    expect(() => saveScreen(root, screen(), { baseVersion: null })).toThrow();
    saveScreen(root, screen());
    expect(text('gdt-workspace/screen-history/inventory.html')).toBe(broken);
  });

  it('writes asset paths a browser can open and reads them back as references', () => {
    put('gdt-workspace/assets.json', { version: '1.0', items: [{ id: 'sword', file: "무기/검 (1)'.svg" }] });
    put("gdt-workspace/assets/무기/검 (1)'.svg", '<svg/>');
    saveScreen(root, screen('inventory', { customCss: ".a{background:url('asset://sword')}" }));
    expect(text('screens/inventory.html')).toMatch(/url\('\.\.\/gdt-workspace\/assets\/[^'() ]+\.svg'\)/);
    expect(readScreens(root).screens.inventory!.customCss).toBe(".a{background:url('asset://sword')}");
    const shared = buildShareHtml(root, 'inventory');
    expect(shared).toContain("url('data:image/svg+xml;base64,PHN2Zy8+')");
    expect(shared).not.toContain('gdt-workspace/assets');
  });

  it('makes hand-typed asset references and fonts work on refresh, without a source change', () => {
    put('gdt-workspace/assets.json', { version: '1.0', items: [{ id: 'sword', file: 'sword.svg' }] });
    saveScreen(root, screen());
    put('screens/inventory.html', text('screens/inventory.html')
      .replace('<b>검</b>', '<img src="asset://sword">').replace('family=A', 'family=B').replace('family=A', 'family=B'));
    const before = screensSignature(root);
    refreshScreens(root);
    const page = text('screens/inventory.html');
    expect(page).toContain('src="../gdt-workspace/assets/sword.svg"');
    expect(page.match(/<link [^>]*family=B/g)).toHaveLength(1);
    expect(screensSignature(root)).toBe(before);
    expect(refreshScreens(root).updated).toEqual([]);
  });

  it('returns the version a later read reports, even when the plan fills in a missing description', () => {
    const project = JSON.parse(text('gdt.project.json'));
    project.plannedScreens = [{ id: 'inventory', name: '가방', catalogId: 'custom', category: 'custom', layer: 'menu', notes: '메모' }];
    put('gdt.project.json', project);
    const { version } = saveScreen(root, screen('inventory', { description: undefined }));
    expect(readScreens(root).versions.inventory).toBe(version);
  });

  it('reports an empty page', () => {
    put('screens/empty.html', '');
    expect(readScreens(root).problems[0]).toMatchObject({ file: 'screens/empty.html', severity: 'error' });
  });

  it('leaves a page alone when a generated block has lost its closing tag', () => {
    saveScreen(root, screen());
    const good = text('screens/inventory.html');
    for (const broken of [
      good.replace('</style>\n<style id="gdt-screen-css">', '\n<style id="gdt-screen-css">'),
      good.replace('</script>\n<script id="gdt-screen-js">', '\n<script id="gdt-screen-js">'),
      good.replace(/<\/script>\n<\/body>/, '</body>'),
    ]) {
      expect(broken).not.toBe(good);
      put('screens/inventory.html', broken);
      expect(refreshScreens(root).problems[0]).toMatchObject({ severity: 'error' });
      expect(text('screens/inventory.html')).toBe(broken);
    }
  });

  it('keeps every replaced source', () => {
    saveScreen(root, screen());
    put('screens/inventory.html', text('screens/inventory.html').replace('검', '사람이 고침'));
    saveScreen(root, screen('inventory', { customHtml: '<i>1</i>' }));
    saveScreen(root, screen('inventory', { customHtml: '<i>2</i>' }));
    expect(text('gdt-workspace/screen-history/inventory.html')).toContain('사람이 고침');
    expect(text('gdt-workspace/screen-history/inventory-2.html')).toContain('<i>1</i>');
  });

  it('keeps the version when a page or JSON screen is only converted, or its asset registered', () => {
    put('screens/plain.html', '<body><p>글</p><img src="../gdt-workspace/assets/a.svg"><script>const n=1;</script><script>n;</script></body>');
    const { customJs: _js, description: _d, ...legacy } = screen('old');
    put('gdt-workspace/screens/other-name.json', legacy);
    const before = readScreens(root).versions;
    put('gdt-workspace/assets.json', { version: '1.0', items: [{ id: 'a', file: 'a.svg' }] });
    refreshScreens(root);
    expect(readScreens(root).versions).toEqual(before);
    expect(existsSync(join(root, 'gdt-workspace/screens/other-name.json'))).toBe(false);
  });

  it('keeps a JSON screen that a node screen replaces', () => {
    put('gdt-workspace/screens/inventory.json', screen());
    const node = screen('inventory', { customHtml: '', customCss: '', customJs: '' });
    const { version } = saveScreen(root, node);
    expect(readScreens(root).versions.inventory).toBe(version);
    expect(text('gdt-workspace/screen-history/legacy/inventory.json')).toContain('gdt-color-accent-primary');
  });

  it('rejects ids that leave the folder', () => {
    for (const id of ['../x', 'a/b', '..', '']) expect(() => screenPath(root, id)).toThrow();
  });
});
