import type { ComponentStateId } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';

/** 부품·상태를 고르는 클릭이면 처리하고 true를 돌려준다. 패널을 새로 열지는 않는다. */
export function handlePartClick(
  target: HTMLElement,
  shell: HTMLElement,
  state: StudioContext['state'],
  sync: () => void
): boolean {
  const { pg } = state;
  const partBtn = target.closest<HTMLElement>('[data-lab-part]');
  const stateBtn = target.closest<HTMLElement>('[data-lab-part-state]');
  if (partBtn?.dataset.labPart) {
    pg.stylePart = partBtn.dataset.labPart;
    updateKeepingPlace(shell, `[data-lab-part="${CSS.escape(pg.stylePart)}"]`, sync);
    return true;
  }
  if (stateBtn?.dataset.labPartState) {
    pg.styleState = stateBtn.dataset.labPartState as ComponentStateId;
    updateKeepingPlace(shell, `[data-lab-part-state="${pg.styleState}"]`, sync);
    return true;
  }

  const cell = target.closest<HTMLElement>('[data-lab-state-cell]');
  const section = cell?.closest<HTMLElement>('[data-lab-section]')?.dataset.labSection;
  if (!cell || state.editingTokenPath || !section || section !== pg.selectedId) return false;
  pg.stylePart = cell.dataset.labStatePart ?? '';
  pg.styleState = cell.dataset.labStateCell as ComponentStateId;
  sync();
  return true;
}

/** 목록을 다시 그려도 스크롤 위치와 누른 버튼의 포커스를 지킨다. */
function updateKeepingPlace(shell: HTMLElement, selector: string, sync: () => void): void {
  const top = shell.querySelector('.lab-tok-body')?.scrollTop ?? 0;
  sync();
  const body = shell.querySelector('.lab-tok-body');
  if (body) body.scrollTop = top;
  shell.querySelector<HTMLElement>(`#lab-token-dock ${selector}`)?.focus({ preventScroll: true });
}
