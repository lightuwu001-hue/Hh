import { assetRef } from '@gdt/core';
import type { AssetKind, AssetListItem, AssetMetadataPatch } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { AssetApiError, deleteAsset, fetchAssetList, updateAsset, uploadAsset } from './api.js';
import { measureAsset, needsMeasuring } from './measure.js';
import { applyAssetList, refreshMockupAssets } from './mockup-assets.js';
import { createAssetLibraryState, type AssetLibraryState } from './state.js';
import {
  assetFontFamily,
  describeAssetFacts,
  formatBytes,
  renderAssetDetail,
  renderAssetGrid,
  renderAssetLibraryShell,
  renderAssetNotice,
  renderKindFilter,
} from './view.js';

type Region = 'kinds' | 'grid' | 'detail' | 'notice';

const REGION_VIEWS: Record<Region, (state: AssetLibraryState) => string> = {
  kinds: renderKindFilter,
  grid: renderAssetGrid,
  detail: renderAssetDetail,
  notice: renderAssetNotice,
};

/**
 * Opens the asset library from any `[data-open-assets]` button. The panel lives beside the studio root,
 * so a studio re-render neither closes it nor interrupts typing.
 */
export function bindAssetLibrary(context: StudioContext): void {
  const { root, playSfx } = context;
  const loadedFonts = new Set<string>();
  /** Assets the browser could not measure are not tried again until the page reloads. */
  const measuredIds = new Set<string>();
  let host: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  let state = createAssetLibraryState();

  function paint(...regions: Region[]): void {
    for (const region of regions) {
      const el = host?.querySelector<HTMLElement>(`[data-asset-region="${region}"]`);
      if (el) el.innerHTML = REGION_VIEWS[region](state);
    }
  }

  function notify(text: string, isError = false): void {
    state.notice = { text, isError };
    paint('notice');
  }

  function reportFailure(err: unknown): void {
    if (!(err instanceof AssetApiError)) throw err;
    notify(err.message, true);
  }

  /** Redrawing the details now would throw away what the user is typing */
  const isEditingDetail = () =>
    Boolean(document.activeElement?.closest('[data-asset-region="detail"]')) &&
    document.activeElement!.hasAttribute('data-asset-field');

  const selectedItem = () => state.items.find((item) => item.id === state.selectedId);

  function replaceItem(next: AssetListItem): void {
    state.items = state.items.map((item) => (item.id === next.id ? next : item));
    applyAssetList(context, state.items);
    paint('kinds', 'grid');
    const facts = host?.querySelector<HTMLElement>('[data-asset-facts]');
    if (facts && next.id === state.selectedId) facts.textContent = describeAssetFacts(next);
  }

  function loadFonts(): void {
    for (const item of state.items) {
      if (item.kind !== 'font' || item.missing || loadedFonts.has(item.id)) continue;
      loadedFonts.add(item.id);
      const face = new FontFace(assetFontFamily(item.id), `url("${item.url}")`);
      document.fonts.add(face);
      face.load().catch(() => notify(`폰트를 읽을 수 없습니다: ${item.displayName}`, true));
    }
  }

  async function measureNewItems(): Promise<void> {
    for (const item of state.items) {
      if (!host) return;
      if (!needsMeasuring(item) || measuredIds.has(item.id)) continue;
      measuredIds.add(item.id);
      const patch = await measureAsset(item);
      if (patch) replaceItem(await updateAsset(item.id, patch));
    }
  }

  async function refresh(): Promise<void> {
    try {
      const list = await fetchAssetList();
      Object.assign(state, {
        loading: false,
        items: list.items,
        usage: list.usage,
        unreadable: list.unreadable,
        maxBytes: list.maxBytes,
      });
      applyAssetList(context, list.items);
      if (!selectedItem()) state.selectedId = null;
      loadFonts();
      paint('kinds', 'grid');
      if (!selectedItem() || !isEditingDetail()) paint('detail');
      await measureNewItems();
    } catch (err) {
      state.loading = false;
      paint('grid');
      reportFailure(err);
    }
  }

  async function addFiles(files: File[]): Promise<void> {
    if (files.length === 0) return;
    const failures: string[] = [];
    let lastId: string | null = null;
    for (const [index, file] of files.entries()) {
      notify(`추가하는 중 (${index + 1}/${files.length}): ${file.name}`);
      if (state.maxBytes && file.size > state.maxBytes) {
        failures.push(`${file.name}: ${formatBytes(state.maxBytes)}까지 넣을 수 있습니다.`);
        continue;
      }
      try {
        lastId = (await uploadAsset(file)).id;
        measuredIds.delete(lastId);
      } catch (err) {
        if (!(err instanceof AssetApiError)) throw err;
        failures.push(`${file.name}: ${err.message}`);
      }
    }
    if (lastId && !isEditingDetail()) state.selectedId = lastId;
    const addedCount = files.length - failures.length;
    notify([addedCount ? `${addedCount}개를 추가했습니다.` : '', ...failures].filter(Boolean).join(' '), failures.length > 0);
    await refresh();
  }

  async function saveField(field: string, value: string): Promise<void> {
    const item = selectedItem();
    if (!item) return;
    const patch = { [field]: field === 'tags' ? value.split(',') : value } as AssetMetadataPatch;
    const unsavedKey = `${item.id}/${field}`;
    try {
      const saved = await updateAsset(item.id, patch);
      delete state.unsaved[unsavedKey];
      replaceItem(saved);
      notify('저장했습니다.');
    } catch (err) {
      state.unsaved[unsavedKey] = value;
      reportFailure(err);
    }
  }

  async function confirmDelete(): Promise<void> {
    const prompt = state.deletePrompt;
    if (!prompt) return;
    try {
      await deleteAsset(prompt.id, prompt.usedBy.length > 0 || prompt.unreadable.length > 0);
      state.deletePrompt = null;
      state.selectedId = null;
      measuredIds.delete(prompt.id);
      notify('삭제했습니다.');
      await refresh();
    } catch (err) {
      if (err instanceof AssetApiError && err.code === 'asset-in-use') {
        // It came into use after the list was read: show where, and ask once more.
        state.deletePrompt = { id: prompt.id, usedBy: err.usedBy, unreadable: err.unreadable };
        paint('detail');
      }
      reportFailure(err);
    }
  }

  async function copyReference(): Promise<void> {
    const item = selectedItem();
    if (!item) return;
    try {
      await navigator.clipboard.writeText(assetRef(item.id));
      notify('참조를 복사했습니다. 목업의 이미지 주소나 AI 요청에 붙여 넣으세요.');
    } catch {
      notify('클립보드에 복사하지 못했습니다. 참조를 직접 선택해 복사하세요.', true);
    }
  }

  function close(): void {
    host?.remove();
    host = null;
    opener?.focus();
    opener = null;
  }

  function onClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement;
    if (target === host || target.closest('[data-asset-close]')) return close();
    const btn = target.closest<HTMLElement>('button');
    if (!btn) return;
    const data = btn.dataset;
    if (data.assetSelect !== undefined) {
      state.selectedId = data.assetSelect;
      state.deletePrompt = null;
      paint('grid', 'detail');
      host?.querySelector<HTMLElement>('.gdt-as-card.active')?.focus();
      playSfx('ui.hover', false);
    } else if (data.assetKind !== undefined) {
      state.kind = data.assetKind as AssetKind | 'all';
      paint('kinds', 'grid');
    } else if (data.assetPick !== undefined) {
      host?.querySelector<HTMLInputElement>('[data-asset-file]')?.click();
    } else if (data.assetRefresh !== undefined) {
      state.notice = null;
      paint('notice');
      void refresh();
    } else if (data.assetCopy !== undefined) {
      void copyReference();
    } else if (data.assetDelete !== undefined && state.selectedId) {
      const id = state.selectedId;
      state.deletePrompt = { id, usedBy: state.usage[id] ?? [], unreadable: state.unreadable };
      paint('detail');
      host?.querySelector<HTMLElement>('[data-asset-delete-cancel]')?.focus();
    } else if (data.assetDeleteCancel !== undefined) {
      state.deletePrompt = null;
      paint('detail');
    } else if (data.assetDeleteConfirm !== undefined) {
      void confirmDelete();
    }
  }

  function onChange(ev: Event): void {
    const el = ev.target as HTMLInputElement | HTMLSelectElement;
    if (el.dataset.assetFile !== undefined && el instanceof HTMLInputElement) {
      const files = [...(el.files ?? [])];
      el.value = '';
      void addFiles(files);
    } else if (el.dataset.assetField) {
      void saveField(el.dataset.assetField, el.value);
    }
  }

  function bindDrop(el: HTMLElement): void {
    const setActive = (active: boolean) => el.classList.toggle('is-dropping', active);
    el.addEventListener('dragover', (ev) => {
      if (!ev.dataTransfer?.types.includes('Files')) return;
      ev.preventDefault();
      setActive(true);
    });
    el.addEventListener('dragleave', (ev) => {
      if (!el.contains(ev.relatedTarget as Node | null)) setActive(false);
    });
    el.addEventListener('drop', (ev) => {
      ev.preventDefault();
      setActive(false);
      if (context.state.localMode) void addFiles([...(ev.dataTransfer?.files ?? [])]);
    });
  }

  function open(from: HTMLElement): void {
    if (host) return;
    opener = from;
    state = createAssetLibraryState();
    host = document.createElement('div');
    host.className = 'gdt-modal-backdrop gdt-as-backdrop';
    host.innerHTML = renderAssetLibraryShell(context.state.localMode);
    host.addEventListener('click', onClick);
    host.addEventListener('change', onChange);
    host.addEventListener('input', (ev) => {
      const el = ev.target as HTMLInputElement;
      if (el.dataset.assetSearch === undefined) return;
      state.query = el.value;
      paint('grid');
    });
    host.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      close();
    });
    bindDrop(host);
    document.body.append(host);
    host.querySelector<HTMLElement>('.gdt-as-dialog')?.focus();
    playSfx('ui.press');
    if (!context.state.localMode) return;
    paint('kinds', 'grid', 'detail');
    void refresh();
  }

  root.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-open-assets]');
    if (btn) open(btn);
  });

  // Files copied into the folder show up when the user returns from the file manager.
  // Focus moving into the mockup iframe also blurs the window, but leaves the page focused.
  let leftWindow = false;
  window.addEventListener('blur', () => {
    leftWindow = !document.hasFocus();
  });
  window.addEventListener('focus', () => {
    if (leftWindow) void refreshMockupAssets(context);
    leftWindow = false;
  });

  void refreshMockupAssets(context);
}
