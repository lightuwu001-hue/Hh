/**
 * Writes the handoff bundle. Asset files are copied only on request: their licences are the user's to check.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseAssetManifest } from '@gdt/core';
import { buildHandoffBundle, listAssetCopies, type GuideAssets, type HandoffBundle } from '@gdt/handoff';
import type { FeedbackDocument, GdtRegistry, ProjectCompositionSpec } from '@gdt/schema';

function readGuideAssets(cwd: string): GuideAssets | undefined {
  const file = resolve(cwd, 'gdt-workspace/assets.json');
  if (!existsSync(file)) return undefined;
  const manifest = parseAssetManifest(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')));
  const missing = manifest.items.filter((item) => !existsSync(resolve(cwd, 'gdt-workspace/assets', item.file)));
  return { manifest, missingFileIds: new Set(missing.map((item) => item.id)) };
}

export function writeHandoffFiles(
  cwd: string,
  outDir: string,
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  feedback: FeedbackDocument,
  { copyAssets = false }: { copyAssets?: boolean } = {}
): { bundle: HandoffBundle; files: string[] } {
  const assets = readGuideAssets(cwd);
  const bundle = buildHandoffBundle(registry, spec, feedback, assets);
  const files = Object.keys(bundle.files);
  for (const [name, content] of Object.entries(bundle.files)) {
    const dest = resolve(outDir, name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content, 'utf8');
  }
  if (assets && copyAssets) {
    const screens = spec.selectedScreens.flatMap((id) => registry.screens[id] ?? []);
    for (const { from, to } of listAssetCopies(screens, assets.manifest)) {
      const source = resolve(cwd, from);
      if (!existsSync(source)) continue; // guide/assets.md marks it as missing
      const dest = resolve(outDir, to);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(source, dest);
      files.push(to);
    }
  }
  return { bundle, files };
}
