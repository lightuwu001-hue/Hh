import { componentStyleClassName, type ResolvedDesignSystem } from '@gdt/core';
import { COMPONENT_STATES, type ComponentStateId } from '@gdt/schema';
import { escapeHtml } from '../../shared/html.js';
import { definedStates } from './component-parts.js';
import { STATE_LABELS } from './component-parts-view.js';

const BASE_BUTTON = 'component.button';

/** 견본을 한 상태로 붙잡아 두는 클래스. 살아 있는 부품과 같은 `.gdt-c-*` 규칙이 읽는다. */
const STATE_CLASSES: Record<ComponentStateId, string> = {
  normal: '',
  selected: 'is-selected',
  hovered: 'is-hovered',
  focused: 'is-focused',
  pressed: 'is-pressed',
  disabled: 'is-disabled',
};

function renderCell(part: string, state: ComponentStateId, isDefined: boolean): string {
  return `
    <div class="lab-state-cell ${isDefined ? '' : 'is-undefined'}" data-lab-state-cell="${state}" data-lab-state-part="${escapeHtml(part)}">
      <div class="g-btn ${componentStyleClassName(part)} g-state-specimen ${STATE_CLASSES[state]}">${STATE_LABELS[state]}</div>
      <code class="g-mono">${isDefined ? state : '정의 없음'}</code>
    </div>
  `;
}

/** 패널에서 고른 버튼의 상태별 모습. 버튼을 고르지 않았으면 기본 버튼을 보여 준다. */
export function renderButtonStateMatrix(ds: ResolvedDesignSystem, selectedPart = ''): string {
  const isButton = selectedPart.startsWith(BASE_BUTTON) && ds.tokens[selectedPart]?.type === 'component.style';
  const part = isButton ? selectedPart : BASE_BUTTON;
  const defined = definedStates(ds, part);
  return `
    <div class="lab-state-matrix" data-lab-state-matrix="1">
      ${COMPONENT_STATES.map((s) => renderCell(part, s, defined.includes(s))).join('')}
    </div>
  `;
}
