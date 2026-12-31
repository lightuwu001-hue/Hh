import type { ResolvedDesignSystem } from '@gdt/core';
import { escapeHtml } from '../../shared/html.js';
import { formatTokenValueSummary } from '../../shared/token-style.js';

/** 토큰 한 줄: 역할 표시(있으면) → 토큰 이름 → 연결된 원본과 값. 누르면 편집이 열린다. */
export function renderTokenRow(ds: ResolvedDesignSystem, path: string, rolesHtml = ''): string {
  const info = formatTokenValueSummary(ds, path);
  return `
    <button type="button" class="lab-tok-row" data-edit-token="${escapeHtml(path)}">
      ${rolesHtml ? `<span class="lab-part-slots">${rolesHtml}</span>` : ''}
      <span class="lab-tok-name">${info.previewHtml}<code>${escapeHtml(path)}</code></span>
      <span class="lab-tok-value">
        ${info.aliasLabel ? `<span class="lab-tok-alias">→ ${escapeHtml(info.aliasLabel)}</span>` : ''}
        <strong>${escapeHtml(info.valueLabel)}</strong>
      </span>
    </button>
  `;
}
