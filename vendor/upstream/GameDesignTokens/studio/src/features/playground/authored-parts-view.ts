import type { ResolvedDesignSystem } from '@gdt/core';
import {
  buildAuthoredPartsDocument,
  buildCompiledMotionClipsCss,
  computeCustomScreenSourceSig,
  listPartTokenPaths,
} from '@gdt/renderer-web';
import type { AuthoredParts } from '@gdt/schema';
import { escapeHtml } from '../../shared/html.js';
import { renderSlideOverTokenDrawer } from '../tokens/drawer-view.js';
import { countRawValues, renderRawValuesLine } from '../tokens/raw-values-line.js';
import type { PlaygroundState } from './state.js';
import { groupTokensByRole } from './token-panel-view.js';
import { renderTokenRow } from './token-row-view.js';

function authoredParts(ds: ResolvedDesignSystem): AuthoredParts | null {
  const parts = ds.spec.authoredDesign?.parts;
  return parts?.html.trim() ? parts : null;
}

/** 시안에서 만든 부품이 있고, 사용자가 기본 부품을 고르지 않았을 때 */
export function showsAuthoredParts(ds: ResolvedDesignSystem, pg: PlaygroundState): boolean {
  return pg.partSource === 'authored' && authoredParts(ds) !== null;
}

/** 시안에서 만든 부품이 있을 때만 나오는 보기 전환 */
export function renderPartSourceSwitch(ds: ResolvedDesignSystem, pg: PlaygroundState): string {
  if (!authoredParts(ds)) return '';
  const option = (source: PlaygroundState['partSource'], label: string) => `
    <button type="button" class="lab-seg-btn ${pg.partSource === source ? 'active' : ''}"
      data-part-source="${source}" aria-pressed="${pg.partSource === source}">${label}</button>`;
  return `<div class="lab-seg" role="group" aria-label="볼 부품">${option('authored', '시안 부품')}${option('builtin', '기본 부품')}</div>`;
}

/** 이 값이 같으면 iframe을 다시 열지 않고 토큰 변수만 보내면 된다. 소리는 페이지가 열릴 때 받는다 */
export function authoredPartsSignature(ds: ResolvedDesignSystem): string {
  const parts = authoredParts(ds);
  return computeCustomScreenSourceSig({
    id: JSON.stringify([parts?.fontImports, ds.spec.authoredDesign?.sounds?.items.map(({ name, assetId }) => [name, assetId])]),
    customHtml: parts?.html,
    customCss: `${parts?.css}${buildCompiledMotionClipsCss(ds)}`,
    customJs: parts?.js,
  });
}

/** parts.html의 <style>은 부품을 보여 주는 이 페이지만 꾸미고 화면에는 쓰이지 않는다 */
const countPartRawValues = (ds: ResolvedDesignSystem, { html, css, js }: AuthoredParts) =>
  countRawValues(ds, 'parts', { html: html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ''), css, js });

/** 편집 중이면 편집 서랍, 아니면 소리와 부품이 읽는 토큰 목록 */
export function renderAuthoredDockContent(ds: ResolvedDesignSystem, editingPath: string | null, soundsHtml = ''): string {
  if (editingPath) return renderSlideOverTokenDrawer(ds, editingPath);
  const parts = authoredParts(ds);
  const paths = parts ? listPartTokenPaths(ds, parts) : [];
  return `
    <header class="lab-tok-head">
      <div>
        <strong>시안 부품의 토큰</strong>
        <small>${paths.length}개 · 고치면 부품에 바로 반영됩니다</small>
      </div>
    </header>
    ${parts ? renderRawValuesLine(countPartRawValues(ds, parts)) : ''}
    <div class="lab-tok-body">
      ${soundsHtml}
      ${groupTokensByRole(paths)
        .map(
          ([role, own]) => `
            <section class="lab-tok-role">
              <h4>${role} <span>${own.length}</span></h4>
              ${own.map((path) => renderTokenRow(ds, path)).join('')}
            </section>`
        )
        .join('')}
    </div>
  `;
}

export function renderAuthoredPartsHtml(
  ds: ResolvedDesignSystem,
  editingPath: string | null,
  barToolsHtml: string,
  soundsHtml: string
): string {
  const parts = authoredParts(ds);
  if (!parts) return '';
  const title = ds.spec.conceptStyleReference?.title;
  return `
    <main class="gdt-pg-shell">
      <div class="lab-bar">
        <strong class="authored-parts-title">${escapeHtml(title ? `${title} · 부품` : '시안 부품')}</strong>
        ${barToolsHtml}
      </div>
      <div class="lab-workspace">
        <div class="lab-canvas authored-parts-canvas" id="gdt-pg-scroll">
          <iframe
            id="gdt-parts-iframe"
            class="authored-parts-frame"
            title="시안 부품"
            sandbox="allow-scripts"
            allow="autoplay *"
            data-parts-sig="${escapeHtml(authoredPartsSignature(ds))}"
            srcdoc="${escapeHtml(buildAuthoredPartsDocument(ds, parts))}"
          ></iframe>
        </div>
        <div class="lab-token-dock" id="lab-token-dock" role="region" aria-label="적용 토큰">
          ${renderAuthoredDockContent(ds, editingPath, soundsHtml)}
        </div>
      </div>
    </main>
  `;
}
