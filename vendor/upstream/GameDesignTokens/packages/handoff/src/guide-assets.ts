/**
 * @gdt/handoff — Resource section of the implementation guide.
 * Lists which user assets each screen needs. The original files are not part of the guide:
 * `listAssetCopies` names them for a caller whose user chose to copy them.
 */

import { assetKindLabel, assetRef, describeAssetSize, findScreenAssetRefs, isSafeAssetFile } from '@gdt/core';
import type { AssetItem, AssetManifest, ScreenSpec } from '@gdt/schema';
import { escapeCell } from './guide-text.js';

export interface AssetGuideOptions {
  /** Ids whose file no longer exists, when the caller could check the disk */
  missingFileIds?: ReadonlySet<string>;
}

export interface AssetCopy {
  /** Path below the workspace folder */
  from: string;
  /** Path below the handoff folder */
  to: string;
}

function itemsById(manifest: AssetManifest): Map<string, AssetItem> {
  return new Map(manifest.items.map((item) => [item.id, item]));
}

function problemsOf(item: AssetItem, options: AssetGuideOptions): string[] {
  return [
    ...(options.missingFileIds?.has(item.id) ? ['⚠ 파일 없음'] : []),
    ...(item.license.trim() ? [] : ['⚠ 라이선스 미확인']),
  ];
}

/** Markdown table of the resources one screen uses. Empty when it uses none. */
export function renderScreenAssetSection(
  screen: ScreenSpec,
  manifest: AssetManifest,
  options: AssetGuideOptions = {}
): string[] {
  const ids = findScreenAssetRefs(screen);
  if (ids.length === 0) return [];
  const byId = itemsById(manifest);
  const cell = (text: string) => escapeCell(text.trim()) || '-';
  return [
    '| 리소스 | 종류 | 파일 | 크기 | 용도 | 출처 | 라이선스 | 확인 |',
    '|---|---|---|---|---|---|---|---|',
    ...ids.map((id) => {
      const item = byId.get(id);
      if (!item) return `| \`${assetRef(id)}\` | - | - | - | - | - | - | ⚠ 목록에 없는 ID |`;
      return `| ${[
        `${cell(item.displayName)} \`${assetRef(id)}\``,
        assetKindLabel(item.kind),
        `\`${cell(item.file)}\``,
        describeAssetSize(item) || '-',
        cell(item.purpose),
        cell(item.source),
        cell(item.license),
        problemsOf(item, options).join(', ') || '-',
      ].join(' | ')} |`;
    }),
    '',
  ];
}

/** `guide/assets.md`: resources per screen. Null when no screen uses any. */
export function generateAssetGuide(
  screens: readonly ScreenSpec[],
  manifest: AssetManifest,
  options: AssetGuideOptions = {}
): string | null {
  const sections = screens
    .map((screen) => ({ screen, table: renderScreenAssetSection(screen, manifest, options) }))
    .filter(({ table }) => table.length > 0);
  if (sections.length === 0) return null;

  const byId = itemsById(manifest);
  const usedIds = [...new Set(sections.flatMap(({ screen }) => findScreenAssetRefs(screen)))];
  const flagged = usedIds.filter((id) => {
    const item = byId.get(id);
    return !item || problemsOf(item, options).length > 0;
  });
  return [
    '# 사용 리소스',
    '',
    '원본 파일은 작업 폴더의 `gdt-workspace/assets/`에 있습니다. 목업의 `asset://<ID>`는 아래 파일을 가리킵니다.',
    '',
    flagged.length > 0
      ? `⚠ 확인이 필요한 리소스 ${flagged.length}개: ${flagged.map((id) => `\`${id}\``).join(', ')}`
      : `사용 중인 리소스 ${usedIds.length}개에 모두 파일 정보와 라이선스가 있습니다.`,
    '',
    ...sections.flatMap(({ screen, table }) => [`## ${screen.name} (\`${screen.id}\`)`, '', ...table]),
  ].join('\n');
}

/** Files to copy next to the guide when the user opted in to exporting originals. Paths out of the folder are left out. */
export function listAssetCopies(screens: readonly ScreenSpec[], manifest: AssetManifest): AssetCopy[] {
  const used = new Set(screens.flatMap(findScreenAssetRefs));
  return manifest.items
    .filter((item) => used.has(item.id) && isSafeAssetFile(item.file))
    .map((item) => ({ from: `gdt-workspace/assets/${item.file}`, to: `guide/assets/${item.file}` }));
}
