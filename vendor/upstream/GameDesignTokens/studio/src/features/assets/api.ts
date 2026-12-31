import { parseAssetManifest } from '@gdt/core';
import type { AssetListItem, AssetListResponse, AssetMetadataPatch, AssetUsage } from '@gdt/schema';

/** A request the local server refused, with its Korean message */
export class AssetApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly usedBy: AssetUsage[],
    readonly unreadable: string[]
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { cache: 'no-store', ...init });
  } catch {
    throw new AssetApiError('로컬 서버에 연결하지 못했습니다.', 'offline', [], []);
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { ok?: boolean; error?: string; code?: string; usedBy?: AssetUsage[]; unreadable?: string[] })
    | null;
  if (!res.ok || !body?.ok) {
    throw new AssetApiError(
      body?.error ?? `리소스 요청이 실패했습니다 (${res.status}).`,
      body?.code ?? 'unknown',
      body?.usedBy ?? [],
      body?.unreadable ?? []
    );
  }
  return body;
}

export async function fetchAssetList(): Promise<AssetListResponse> {
  const list = await call<AssetListResponse>('/api/assets');
  // Fills in fields a hand-edited manifest lacks; `url` and `missing` pass through
  return { ...list, items: parseAssetManifest(list).items as AssetListItem[] };
}

export async function uploadAsset(file: File): Promise<AssetListItem> {
  const { item } = await call<{ item: AssetListItem }>(`/api/assets?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  return item;
}

export async function updateAsset(id: string, patch: AssetMetadataPatch): Promise<AssetListItem> {
  const { item } = await call<{ item: AssetListItem }>(`/api/assets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return item;
}

export async function deleteAsset(id: string, force: boolean): Promise<void> {
  await call(`/api/assets/${id}${force ? '?force=1' : ''}`, { method: 'DELETE' });
}
