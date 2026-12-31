import { resolveComponentStyle, type ResolvedDesignSystem } from '@gdt/core';
import { icon } from '../../icons.js';

/** 카드와 잠긴 카드. 장식 SVG는 frame 토큰에서 온다. */
export function renderCardDemos(ornamentsSvg: string): string {
  return `
    <div class="lab-form-stack">
      <div class="g-card gdt-c-card" role="button" tabindex="0" aria-pressed="false" data-lab-card="1">
        ${ornamentsSvg}
        <div class="g-panel-content">
          <div class="g-card-top">
            <h4 class="g-card-title">항목 카드</h4>
            <span class="g-badge accent">강조</span>
          </div>
          <p class="g-body-copy">누르면 선택됩니다. 카드는 패널보다 한 단계 가벼운 컨테이너 역할을 합니다.</p>
          <div class="g-mono-line">+250 · 120 / 500</div>
        </div>
      </div>
      <div class="g-card gdt-c-card" role="button" aria-disabled="true">
        ${ornamentsSvg}
        <div class="g-panel-content"><h4 class="g-card-title">잠긴 카드</h4></div>
      </div>
    </div>
  `;
}

function slotContent(index: number, count: number): string {
  const num = String(index + 1).padStart(2, '0');
  const badge = index % 3 === 2 ? `<span class="g-slot-count g-mono">×${(index + 1) * 2}</span>` : '';
  if (index === count - 1) return `<span class="g-slot-glyph">${icon('lock', 15)}</span>`;
  if (index === count - 2) return `<span class="g-slot-glyph">${icon('plus', 16)}</span>`;
  const extra = index === 0 ? '<span class="g-slot-tag">선택</span>' : badge;
  return `<span class="g-slot-glyph g-mono">${num}</span>${extra}`;
}

/** 첫 칸은 선택, 끝에서 둘째는 빈 칸, 마지막은 잠긴 칸 */
export function renderSlotDemos(count: number): string {
  return Array.from({ length: count }, (_, i) => {
    const content = slotContent(i, count);
    if (i === count - 1) {
      return `<button type="button" class="g-slot gdt-c-slot locked" disabled aria-label="잠긴 슬롯">${content}</button>`;
    }
    const isEmpty = i === count - 2;
    const kind = i === 0 ? 'selected' : isEmpty ? 'empty' : '';
    return `<button type="button" class="g-slot gdt-c-slot ${kind}" data-lab-slot="${i}" aria-pressed="${i === 0}"${isEmpty ? ' aria-label="빈 슬롯"' : ''}>${content}</button>`;
  }).join('');
}

function renderSlider(value: number, isDisabled: boolean): string {
  return `
    <label class="g-field">
      <span class="gdt-c-slider-label">${isDisabled ? '비율 조절 (잠김)' : '비율 조절'} <strong class="g-mono" data-lab-range-out="1">${value}%</strong></span>
      <span class="g-slider gdt-c-slider ${isDisabled ? 'is-disabled' : ''}">
        <span class="g-slider-fill gdt-c-slider-fill" data-lab-range-fill="1" style="width:${value}%"></span>
        <input type="range" class="g-range" min="0" max="100" value="${value}" data-lab-range="1" ${isDisabled ? 'disabled' : ''} />
      </span>
    </label>
  `;
}

export function renderSliderDemos(): string {
  return renderSlider(65, false) + renderSlider(40, true);
}

/** 토글 스타일이 끈 상태의 바탕·테두리를 정하지 않으면, 스위치가 보이도록 랩이 홈을 그린다. */
export function renderToggleDemos(ds: ResolvedDesignSystem): string {
  const slots = resolveComponentStyle(ds, 'component.toggle')?.slots ?? {};
  const hasTrack = Boolean(slots.background || slots.surface || slots.borderWidth || slots.frame);
  const row = (title: string, note: string, attrs: string) => `
    <label class="g-option-row">
      <span class="g-option-label">
        <strong class="gdt-c-toggle-label">${title}</strong>
        <small>${note}</small>
      </span>
      <input type="checkbox" class="g-switch gdt-c-toggle ${hasTrack ? '' : 'needs-track'}" ${attrs} />
    </label>
  `;
  return row('토글 스위치', 'ON/OFF 상태 전환', 'checked') + row('잠긴 토글', '바꿀 수 없는 상태', 'disabled');
}

export function renderTabDemos(): string {
  const tabs = [
    { id: 'catA', label: '카테고리 A' },
    { id: 'catB', label: '카테고리 B' },
    { id: 'catC', label: '카테고리 C' },
  ];
  return `
    <span class="lab-sublabel gdt-c-tab-label">카테고리</span>
    <div class="g-tabs" role="group" aria-label="카테고리">
      ${tabs
        .map(
          ({ id, label }, i) =>
            `<button type="button" class="g-tab gdt-c-tab" data-lab-tab="${id}" data-tab-idx="${i}" aria-pressed="${i === 0}">${label}</button>`
        )
        .join('')}
      <button type="button" class="g-tab gdt-c-tab" disabled>잠김</button>
    </div>
  `;
}
