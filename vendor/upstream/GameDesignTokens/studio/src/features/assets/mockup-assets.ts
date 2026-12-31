import { findScreenAssetRefs, formatAssetsForPrompt } from '@gdt/core';
import type { AssetListItem } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { getScreenIframe } from '../screen-viewer/viewport.js';
import { AssetApiError, fetchAssetList } from './api.js';
import { getKnownAssetIds, getUsableAssets, setKnownAssets } from './known-assets.js';

/** Takes over a fresh asset list and reloads the open mockup only when one of its references is affected */
export function applyAssetList({ state, render }: StudioContext, items: readonly AssetListItem[]): void {
  const isAffected = setKnownAssets(items);
  const iframe = getScreenIframe();
  const screen = iframe?.dataset.screenId ? state.registry.screens[iframe.dataset.screenId] : undefined;
  if (!iframe || !screen || !findScreenAssetRefs(screen).some(isAffected)) return;
  // render() keeps an iframe whose source signature still matches
  iframe.dataset.screenSig = '';
  render();
}

/** Workspace folder the last list was asked for */
let listedFolder: string | null | undefined;
let latestRequest = 0;

/** Reads the list again, which also finds files the user copied into the folder by hand */
export async function refreshMockupAssets(context: StudioContext): Promise<void> {
  listedFolder = context.state.workspaceDir;
  const request = ++latestRequest;
  if (!context.state.localMode) return applyAssetList(context, []);
  try {
    const { items } = await fetchAssetList();
    // An older answer may belong to the previous workspace folder
    if (request === latestRequest) applyAssetList(context, items);
  } catch (err) {
    if (!(err instanceof AssetApiError)) throw err;
    context.showToast(`리소스 목록을 읽지 못했습니다: ${err.message}`);
  }
}

/** Call after a render: reads the list again once the studio has moved to another workspace folder */
export function followWorkspaceFolder(context: StudioContext): void {
  if (context.state.workspaceDir !== listedFolder) void refreshMockupAssets(context);
}

/** What the AI bridge needs to offer the user's assets and to render them. Undefined when there are none. */
export function buildAssetPayload(): { prompt: string; ids: string[]; baseUrl: string } | undefined {
  const prompt = formatAssetsForPrompt(getUsableAssets());
  return prompt ? { prompt, ids: [...(getKnownAssetIds() ?? [])], baseUrl: window.location.origin } : undefined;
}
