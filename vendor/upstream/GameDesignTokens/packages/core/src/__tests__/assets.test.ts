import type { AssetItem, ScreenSpec } from '@gdt/schema';
import { describe, expect, it } from 'vitest';
import {
  findAssetRefs,
  findMissingAssetRefs,
  formatAssetsForPrompt,
  parseAssetManifest,
  resolveAssetRefs,
  resolveScreenAssets,
} from '../assets.js';

const item = (over: Partial<AssetItem> = {}): AssetItem => ({
  id: 'sword',
  kind: 'icon',
  file: '검.svg',
  displayName: '검',
  purpose: '공격 버튼',
  bytes: 10,
  source: '',
  license: '',
  tags: [],
  ...over,
});
const screen = (over: Partial<ScreenSpec>) => ({ id: 'battle', name: '전투', acts: [], ...over }) as ScreenSpec;

describe('asset references', () => {
  it('finds each id once in HTML, CSS and JS', () => {
    expect(findAssetRefs(`<img src="asset://sword"> url(asset://bg-2) new Audio('asset://sword')`)).toEqual(['sword', 'bg-2']);
    expect(findAssetRefs('myasset://sword asset:// asset://${name}')).toEqual([]);
  });

  it('resolves known ids and leaves unknown ones visible', () => {
    const known = new Set(['sword']);
    expect(resolveAssetRefs('asset://sword asset://sword-2', known)).toBe('/api/assets/file/sword asset://sword-2');
    expect(resolveAssetRefs('asset://sword', known, 'http://127.0.0.1:80')).toBe('http://127.0.0.1:80/api/assets/file/sword');
  });

  it('resolves the source of a screen without changing the original', () => {
    const original = screen({ customHtml: '<img src="asset://sword">', customCss: 'a{background:url("asset://sword")}' });
    const resolved = resolveScreenAssets(original, new Set(['sword']));
    expect(resolved.customHtml).toBe('<img src="/api/assets/file/sword">');
    expect(resolved.customCss).toContain('/api/assets/file/sword');
    expect(resolved.customJs).toBeUndefined();
    expect(original.customHtml).toContain('asset://sword');
  });

  it('reports ids that are not in the library, node props included', () => {
    const root = { id: 'root', kind: 'Icon', props: { iconId: 'asset://shield' } } as ScreenSpec['root'];
    expect(findMissingAssetRefs([screen({ root, customJs: '"asset://sword"' })], new Set(['sword']))).toEqual([
      { screenId: 'battle', assetId: 'shield' },
    ]);
  });
});

describe('asset manifest and prompt', () => {
  it('fills optional fields and drops unusable items', () => {
    const parsed = parseAssetManifest({
      items: [{ id: 'a', kind: 'image', file: 'a.png' }, { id: 'B!', kind: 'image', file: 'b.png' }, { id: 'c', kind: 'model', file: 'c.fbx' }, null],
    });
    expect(parsed.items).toEqual([
      { id: 'a', kind: 'image', file: 'a.png', displayName: 'a.png', purpose: '', source: '', license: '', bytes: 0, tags: [] },
    ]);
    expect(parseAssetManifest(null).items).toEqual([]);
  });

  it('drops paths outside the asset folder and unusable measures', () => {
    const files = ['../secret.png', '/etc/a.png', 'C:/a.png', 'a\\..\\b.png', 'sub/ok.png'];
    const parsed = parseAssetManifest({
      items: files.map((file, i) => ({ id: `a${i}`, kind: 'image', file, width: '<b>', height: -1, durationMs: 5 })),
    });
    expect(parsed.items.map((entry) => entry.file)).toEqual(['sub/ok.png']);
    expect(parsed.items[0]).toMatchObject({ durationMs: 5 });
    expect(parsed.items[0]!.width).toBeUndefined();
    expect(parsed.items[0]!.height).toBeUndefined();
    expect(formatAssetsForPrompt(parsed.items)).toContain('asset://a4');
  });

  it('lists one asset per line and says how many were left out', () => {
    const text = formatAssetsForPrompt([item({ width: 64, height: 64, purpose: '첫 줄\n둘째 | 줄' }), item({ id: 'bow' })], 1);
    expect(text).toContain('asset://sword | icon | 검 | 64×64 | 첫 줄 둘째 / 줄 | -');
    expect(text).not.toContain('asset://bow');
    expect(text).toContain('(1 more assets not listed)');
    expect(formatAssetsForPrompt([])).toBe('');
  });
});
