/**
 * @gdt/schema — User Asset Library
 * Resources the user already owns (images, icons, video, sound, fonts) and lets mockups use.
 * Files live in `gdt-workspace/assets/`; this manifest is `gdt-workspace/assets.json`.
 */

export const ASSET_KINDS = ['image', 'icon', 'video', 'audio', 'font'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export interface AssetItem {
  /** Stable lowercase id. Mockups refer to the asset as `asset://<id>`, never by file name */
  id: string;
  kind: AssetKind;
  /** Forward-slash path below `gdt-workspace/assets/` */
  file: string;
  displayName: string;
  /** What the asset is for, e.g. '공격 스킬 아이콘' */
  purpose: string;
  bytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  /** Where the file came from: author, store page or project */
  source: string;
  /** License name or terms. Empty means nobody has checked it yet */
  license: string;
  tags: string[];
}

export interface AssetManifest {
  version: '1.0';
  items: AssetItem[];
}

/** Fields the user can change after an asset was added */
export type AssetMetadataPatch = Partial<
  Pick<
    AssetItem,
    'kind' | 'displayName' | 'purpose' | 'source' | 'license' | 'tags' | 'width' | 'height' | 'durationMs'
  >
>;

/** A manifest item as the local API reports it */
export interface AssetListItem extends AssetItem {
  /** Same-origin URL of the file */
  url: string;
  /** The manifest knows the asset, but its file is gone */
  missing: boolean;
}

export interface AssetUsage {
  type: 'screen' | 'compound' | 'parts';
  id: string;
  name: string;
}

export interface AssetListResponse {
  ok: true;
  maxBytes: number;
  items: AssetListItem[];
  /** Asset id -> where it is used. Assets nobody uses are left out */
  usage: Record<string, AssetUsage[]>;
  /** Screen, compound or project files that could not be read, so their usage is unknown */
  unreadable: string[];
}
