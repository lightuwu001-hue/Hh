/** Turns `asset://<id>` into the relative path a browser can open from `screens/`, and back. */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const FOLDER = 'gdt-workspace/assets/';
const RELATIVE_PATH = /(?:\.\.\/)+gdt-workspace\/assets\/([^"'`()\s<>?#\\]+)/g;
const ASSET_REF = /\basset:\/\/([a-z0-9][a-z0-9-]*)/g;

export interface AssetPaths {
  fileById: Map<string, string>;
  idByFile: Map<string, string>;
}

/** An unreadable manifest leaves references as written; the asset library reports the damaged file itself. */
export function readAssetPaths(root: string): AssetPaths {
  const paths: AssetPaths = { fileById: new Map(), idByFile: new Map() };
  const file = join(root, 'gdt-workspace', 'assets.json');
  if (!existsSync(file)) return paths;
  let items: unknown;
  try {
    items = (JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as { items?: unknown }).items;
  } catch {
    return paths;
  }
  for (const item of Array.isArray(items) ? items : []) {
    if (typeof item?.id !== 'string' || typeof item?.file !== 'string') continue;
    paths.fileById.set(item.id, item.file);
    paths.idByFile.set(item.file.normalize('NFC'), item.id);
  }
  return paths;
}

const encode = (file: string) =>
  file
    .split('/')
    .map((part) => encodeURIComponent(part).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`))
    .join('/');

function decode(path: string): string {
  try {
    return decodeURIComponent(path).normalize('NFC');
  } catch {
    return path;
  }
}

export function toFilePaths(text: string, { fileById }: AssetPaths): string {
  return text.replace(ASSET_REF, (ref, id: string) => {
    const file = fileById.get(id);
    return file ? `../${FOLDER}${encode(file)}` : ref;
  });
}

/** The same for a whole page. The screen data block is left alone: only markup, styles and scripts load files. */
export function toFilePathsInPage(page: string, paths: AssetPaths): string {
  const data = page.match(/<script\b[^>]*\bid="gdt-screen"[^>]*>[\s\S]*?<\/script\s*>/i);
  if (!data) return toFilePaths(page, paths);
  const end = data.index! + data[0].length;
  return toFilePaths(page.slice(0, data.index), paths) + data[0] + toFilePaths(page.slice(end), paths);
}

export function toAssetRefs(text: string, { idByFile }: AssetPaths, onUnknown: (file: string) => void): string {
  return text.replace(RELATIVE_PATH, (path, encoded: string) => {
    const file = decode(encoded);
    const id = idByFile.get(file);
    if (!id) onUnknown(file);
    return id ? `asset://${id}` : path;
  });
}

/** Replaces both ways of naming an asset, e.g. with a data URL */
export function replaceAssetFiles(text: string, paths: AssetPaths, replace: (file: string) => string): string {
  return toFilePaths(text, paths).replace(RELATIVE_PATH, (_path, encoded: string) => replace(decode(encoded)));
}
