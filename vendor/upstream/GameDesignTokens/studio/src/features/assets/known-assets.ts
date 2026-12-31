import type { AssetListItem } from '@gdt/schema';

/** Assets mockups may use. Null until the first list has arrived. */
let usable: AssetListItem[] | null = null;
let ids: ReadonlySet<string> | undefined;

/** Undefined while unknown, so a mockup is not reported as broken before the list is read */
export function getKnownAssetIds(): ReadonlySet<string> | undefined {
  return ids;
}

export function getUsableAssets(): readonly AssetListItem[] {
  return usable ?? [];
}

/** Stores a fresh list. Returns whether a reference to `id` now resolves differently than before. */
export function setKnownAssets(items: readonly AssetListItem[]): (id: string) => boolean {
  const before = ids;
  usable = items.filter((item) => !item.missing);
  const after: ReadonlySet<string> = new Set(usable.map((item) => item.id));
  ids = after;
  return (id) => !before || before.has(id) !== after.has(id);
}
