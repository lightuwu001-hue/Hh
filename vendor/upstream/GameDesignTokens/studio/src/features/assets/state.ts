import type { AssetKind, AssetListItem, AssetUsage } from '@gdt/schema';

export interface AssetDeletePrompt {
  id: string;
  /** Shown to the user before the asset may be removed although it is in use */
  usedBy: AssetUsage[];
  unreadable: string[];
}

export interface AssetLibraryState {
  loading: boolean;
  items: AssetListItem[];
  usage: Record<string, AssetUsage[]>;
  unreadable: string[];
  maxBytes: number;
  query: string;
  kind: AssetKind | 'all';
  selectedId: string | null;
  deletePrompt: AssetDeletePrompt | null;
  /** Typed values the server did not accept, by `<asset id>/<field>`, so a redraw does not lose them */
  unsaved: Record<string, string>;
  /** Last result or error, shown at the bottom of the panel */
  notice: { text: string; isError: boolean } | null;
}

export function createAssetLibraryState(): AssetLibraryState {
  return {
    loading: true,
    items: [],
    usage: {},
    unreadable: [],
    maxBytes: 0,
    query: '',
    kind: 'all',
    selectedId: null,
    deletePrompt: null,
    unsaved: {},
    notice: null,
  };
}

export function filterAssets(state: AssetLibraryState): AssetListItem[] {
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  return state.items.filter((item) => {
    if (state.kind !== 'all' && item.kind !== state.kind) return false;
    const haystack = [item.id, item.displayName, item.file, item.purpose, item.source, ...item.tags]
      .join(' ')
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
