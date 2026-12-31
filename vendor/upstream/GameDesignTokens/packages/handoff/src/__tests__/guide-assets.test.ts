import type { AssetItem, AssetManifest, ScreenSpec } from '@gdt/schema';
import { describe, expect, it } from 'vitest';
import { generateAssetGuide, listAssetCopies } from '../guide-assets.js';

const item = (id: string, license: string): AssetItem => ({
  id,
  kind: 'icon',
  file: `${id}.svg`,
  displayName: `${id} | 이름`,
  purpose: '버튼',
  bytes: 1,
  width: 64,
  height: 64,
  source: '직접 제작',
  license,
  tags: [],
});
const manifest: AssetManifest = { version: '1.0', items: [item('sword', 'CC0'), item('shield', ' '), item('unused', 'CC0')] };
const screen = (id: string, customHtml: string) => ({ id, name: `화면 ${id}`, acts: [], customHtml }) as unknown as ScreenSpec;

describe('resource section of the guide', () => {
  it('lists used resources per screen and flags unknown ids, licenses and files', () => {
    const screens = [screen('battle', 'asset://sword asset://shield asset://ghost'), screen('menu', '')];
    const guide = generateAssetGuide(screens, manifest, { missingFileIds: new Set(['shield']) })!;
    expect(guide).toContain('## 화면 battle (`battle`)');
    expect(guide).not.toContain('화면 menu');
    expect(guide).toContain('| sword \\| 이름 `asset://sword` | 아이콘 | `sword.svg` | 64×64 | 버튼 | 직접 제작 | CC0 | - |');
    expect(guide).toMatch(/asset:\/\/shield.*⚠ 파일 없음, ⚠ 라이선스 미확인/);
    expect(guide).toMatch(/asset:\/\/ghost.*⚠ 목록에 없는 ID/);
    expect(guide).toContain('확인이 필요한 리소스 2개: `shield`, `ghost`');
  });

  it('writes nothing when no screen uses a resource', () => {
    expect(generateAssetGuide([screen('menu', '')], manifest)).toBeNull();
  });

  it('names only used originals for an opted-in copy', () => {
    expect(listAssetCopies([screen('battle', 'asset://sword asset://ghost')], manifest)).toEqual([
      { from: 'gdt-workspace/assets/sword.svg', to: 'guide/assets/sword.svg' },
    ]);
  });

  it('never copies a file from outside the asset folder', () => {
    const outside = { ...item('sword', 'CC0'), file: '../../secret.txt' };
    expect(listAssetCopies([screen('battle', 'asset://sword')], { version: '1.0', items: [outside] })).toEqual([]);
  });
});
