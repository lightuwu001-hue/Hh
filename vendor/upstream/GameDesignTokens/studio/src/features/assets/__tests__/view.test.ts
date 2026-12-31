import type { AssetListItem } from '@gdt/schema';
import { describe, expect, it } from 'vitest';
import { createAssetLibraryState, filterAssets } from '../state.js';
import { renderAssetDetail, renderAssetGrid, renderKindFilter } from '../view.js';

const HOSTILE = `"><img src=x onerror=alert(1)>`;
const item = (over: Partial<AssetListItem>): AssetListItem => ({
  id: 'sword',
  kind: 'icon',
  file: '검.svg',
  displayName: '검',
  purpose: '공격 버튼',
  bytes: 2048,
  source: '',
  license: '',
  tags: ['무기'],
  url: '/api/assets/file/sword',
  missing: false,
  ...over,
});

describe('asset library view', () => {
  it('escapes everything that comes from files and the user', () => {
    const state = createAssetLibraryState();
    const hostile = { file: HOSTILE, displayName: HOSTILE, purpose: HOSTILE, source: HOSTILE, license: HOSTILE, tags: [HOSTILE] };
    state.loading = false;
    state.items = [item(hostile)];
    state.selectedId = 'sword';
    state.usage = { sword: [{ type: 'screen', id: 'x', name: HOSTILE }] };
    state.deletePrompt = { id: 'sword', usedBy: state.usage.sword!, unreadable: [HOSTILE] };
    expect(renderAssetGrid(state) + renderAssetDetail(state)).not.toContain('<img src=x');
  });

  it('filters by kind and by every search word', () => {
    const state = createAssetLibraryState();
    state.items = [item({}), item({ id: 'bgm', kind: 'audio', displayName: '전투 음악', purpose: '', tags: [] })];
    state.query = '공격 무기';
    expect(filterAssets(state).map((entry) => entry.id)).toEqual(['sword']);
    state.query = '';
    state.kind = 'audio';
    expect(filterAssets(state).map((entry) => entry.id)).toEqual(['bgm']);
    expect(renderKindFilter(state)).toMatch(/active" data-asset-kind="audio"/);
  });

  it('shows where an asset is used before deleting it', () => {
    const state = createAssetLibraryState();
    state.items = [item({})];
    state.selectedId = 'sword';
    state.deletePrompt = { id: 'sword', usedBy: [{ type: 'screen', id: 'battle', name: '전투' }], unreadable: [] };
    expect(renderAssetDetail(state)).toMatch(/사용 중:<\/strong> 전투\. 지우면 이 화면에서 보이지 않게 됩니다\.</);
    state.deletePrompt = { id: 'sword', usedBy: [{ type: 'parts', id: 'parts', name: '시안 부품의 소리' }], unreadable: [] };
    expect(renderAssetDetail(state)).toMatch(/시안 부품의 소리\. 지우면 부품에서 이 소리가 나지 않습니다\.</);
  });

  it('keeps text that could not be saved, escaped', () => {
    const state = createAssetLibraryState();
    state.items = [item({})];
    state.selectedId = 'sword';
    state.unsaved = { 'sword/purpose': '저장 못 한 글<b>' };
    expect(renderAssetDetail(state)).toContain('저장 못 한 글&lt;b&gt;');
  });
});
