import type { ResolvedDesignSystem } from '@gdt/core';
import type { ComponentSlotId, ComponentStateId } from '@gdt/schema';
import { escapeHtml } from '../../shared/html.js';
import { buildPartView, type PartSlot, type PartTokenRow, type PartView } from './component-parts.js';
import { renderTokenRow } from './token-row-view.js';

export const STATE_LABELS: Record<ComponentStateId, string> = {
  normal: '기본',
  selected: '선택',
  hovered: '올림',
  focused: '포커스',
  pressed: '누름',
  disabled: '비활성',
};

const SLOT_LABELS: Record<ComponentSlotId, string> = {
  surface: '표면',
  background: '바탕색',
  shape: '모양',
  frame: '테두리 틀',
  borderColor: '테두리색',
  borderWidth: '테두리 굵기',
  textColor: '글자색',
  labelColor: '설명 글자색',
  accentColor: '채움색',
  ringColor: '고리색',
  fontFamily: '글꼴',
  fontSize: '글자 크기',
  fontWeight: '글자 굵기',
  minHeight: '최소 높이',
  size: '크기',
  interaction: '반응',
};

/** 토큰 설명의 "이름 — 뜻"에서 이름만 쓴다. 설명이 없으면 경로 끝 이름을 쓴다. */
function partLabel(ds: ResolvedDesignSystem, path: string): string {
  return ds.tokens[path]?.description?.split(' — ')[0] || path.slice('component.'.length);
}

function renderSlot({ slot, origin, replacedPath }: PartSlot): string {
  const isNew = origin === 'changed' && !replacedPath;
  const note = replacedPath ? ` <s>${escapeHtml(replacedPath)}</s>` : isNew ? ' 추가' : '';
  return `<span class="lab-part-slot is-${origin}">${SLOT_LABELS[slot]}${note}</span>`;
}

function renderRows(ds: ResolvedDesignSystem, title: string, rows: PartTokenRow[]): string {
  if (rows.length === 0) return '';
  return `
    <section class="lab-tok-role">
      <h4>${escapeHtml(title)} <span>${rows.length}</span></h4>
      ${rows.map((r) => renderTokenRow(ds, r.path, r.slots.map(renderSlot).join(''))).join('')}
    </section>
  `;
}

function renderRowGroups(ds: ResolvedDesignSystem, view: PartView): string {
  const isNormal = view.state === 'normal';
  const isMain = (r: PartTokenRow) => r.slots.some((s) => s.origin === 'own' || s.origin === 'changed');
  const main = view.rows.filter(isMain);
  const rest = view.rows.filter((r) => !isMain(r));
  const mainTitle = isNormal ? '이 부품이 정한 값' : `${STATE_LABELS[view.state]} 상태에서 바뀜`;
  const restTitle = isNormal ? `${view.parentPath ?? ''}에서 이어받음` : '기본 상태 그대로';
  return `
    ${renderRows(ds, mainTitle, main)}
    ${renderRows(ds, restTitle, rest)}
    ${renderRows(ds, '상태 전환 시간', view.transitionPaths.map((path) => ({ path, slots: [] })))}
  `;
}

function renderSwitch(attr: string, items: Array<{ id: string; label: string }>, activeId: string, label: string): string {
  return `
    <div class="lab-part-switch" role="group" aria-label="${label}">
      ${items
        .map(
          ({ id, label: text }) =>
            `<button type="button" ${attr}="${escapeHtml(id)}" aria-pressed="${id === activeId}">${escapeHtml(text)}</button>`
        )
        .join('')}
    </div>
  `;
}

/** 부품 → 상태 → 역할 → 토큰 → 원본 값 */
export function renderComponentParts(
  ds: ResolvedDesignSystem,
  partPaths: readonly string[],
  selectedPart: string,
  selectedState: ComponentStateId
): string {
  const path = partPaths.includes(selectedPart) ? selectedPart : partPaths[0];
  const view = path ? buildPartView(ds, path, selectedState) : undefined;
  if (!view) return '';
  const parts = partPaths.map((id) => ({ id, label: partLabel(ds, id) }));
  const states = view.states.map((id) => ({ id, label: STATE_LABELS[id] }));
  return `
    <div class="lab-part">
      ${renderSwitch('data-lab-part', parts, view.path, '부품')}
      <code class="lab-part-path">${escapeHtml(view.path)}</code>
      ${renderSwitch('data-lab-part-state', states, view.state, '상태')}
      ${renderRowGroups(ds, view)}
    </div>
  `;
}
