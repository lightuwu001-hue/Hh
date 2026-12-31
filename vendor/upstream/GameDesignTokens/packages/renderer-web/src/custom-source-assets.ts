import { findAssetRefs, resolveAssetRefs } from '@gdt/core';

export interface CustomSources {
  html: string;
  css: string;
  js: string;
}

/**
 * Turns `asset://<id>` in a free-form screen into URLs. Without a list of known ids nothing changes.
 * `noticeHtml` names references no file belongs to: a missing CSS image or sound would otherwise leave no trace.
 */
export function resolveCustomSourceAssets(
  sources: CustomSources,
  knownIds?: ReadonlySet<string>,
  baseUrl?: string
): CustomSources & { noticeHtml: string } {
  if (!knownIds) return { ...sources, noticeHtml: '' };
  const missing = findAssetRefs(`${sources.html}\n${sources.css}\n${sources.js}`).filter((id) => !knownIds.has(id));
  return {
    html: resolveAssetRefs(sources.html, knownIds, baseUrl),
    css: resolveAssetRefs(sources.css, knownIds, baseUrl),
    js: resolveAssetRefs(sources.js, knownIds, baseUrl),
    // Asset ids contain only [a-z0-9-], so they need no escaping
    noticeHtml: missing.length
      ? `<div data-gdt-missing-assets style="position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:720px;padding:8px 12px;border-radius:6px;background:#7f1d1d;color:#fff;font:600 14px/1.5 'Noto Sans KR',sans-serif;pointer-events:none">⚠ 리소스를 찾을 수 없음: ${missing.join(', ')}</div>`
      : '',
  };
}
