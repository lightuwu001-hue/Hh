import { readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { readAssetPaths, replaceAssetFiles } from './asset-paths.js';
import { screenPath } from './screen-store.js';

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

/** The screen as one file that works on its own: assets embedded, links to other screens switched off. */
export function buildShareHtml(root: string, id: string): string {
  const folder = resolve(root, 'gdt-workspace', 'assets');
  const cache = new Map<string, string>();
  const text = readFileSync(screenPath(root, id), 'utf8').replace(/(<script id="gdt-runtime" data-screens=")[^"]*/, '$1');
  return replaceAssetFiles(text, readAssetPaths(root), (file) => {
    const path = resolve(join(folder, file));
    if (!path.startsWith(folder + sep)) throw new Error(`리소스 폴더 밖의 파일입니다: ${file}`);
    if (!cache.has(path)) {
      const mime = MIME[extname(path).toLowerCase()] ?? 'application/octet-stream';
      cache.set(path, `data:${mime};base64,${readFileSync(path).toString('base64')}`);
    }
    return cache.get(path)!;
  });
}
