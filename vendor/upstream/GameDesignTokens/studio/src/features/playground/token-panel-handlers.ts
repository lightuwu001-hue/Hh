import type { StudioContext } from '../../app/context.js';
import { handlePartClick } from './component-parts-handlers.js';
import { renderButtonStateMatrix } from './state-matrix.js';
import { renderTokenDockContent } from './token-panel-view.js';

export interface TokenPanelController {
  /** 패널을 여닫거나 바꾸는 클릭이면 처리하고 true를 돌려준다. */
  handleClick(target: HTMLElement, shell: HTMLElement): boolean;
  /** 목록이 열려 있으면 닫는다. 편집 중 Escape는 스튜디오 공통 처리가 목록으로 되돌린다. */
  handleEscape(shell: HTMLElement): void;
}

export function createTokenPanelController({
  root,
  state,
  render,
}: Pick<StudioContext, 'root' | 'state' | 'render'>): TokenPanelController {
  function sync(shell: HTMLElement): void {
    const { selectedId } = state.pg;
    shell.querySelectorAll<HTMLElement>('[data-lab-section]').forEach((el) => {
      el.classList.toggle('is-inspected', el.dataset.labSection === selectedId);
    });
    shell.querySelectorAll<HTMLElement>('[data-lab-category]').forEach((el) => {
      const isActive = el.dataset.labCategory === selectedId;
      el.classList.toggle('active', isActive);
      el.setAttribute('aria-pressed', String(isActive));
    });
    shell.querySelectorAll<HTMLElement>('[data-lab-show-tokens]').forEach((el) => {
      el.setAttribute('aria-pressed', String(el.dataset.labShowTokens === selectedId));
    });

    const matrix = shell.querySelector('[data-lab-state-matrix]');
    if (matrix) matrix.outerHTML = renderButtonStateMatrix(state.ds, state.pg.stylePart);

    const dock = shell.querySelector<HTMLElement>('#lab-token-dock');
    if (!dock) return;
    dock.innerHTML = renderTokenDockContent(state.ds, state.pg, state.editingTokenPath);
    dock.hidden = dock.innerHTML === '';
  }

  function select(shell: HTMLElement, id: string): void {
    const wasEditing = state.editingTokenPath !== null;
    if (state.pg.selectedId === id && !wasEditing) return;
    if (state.pg.selectedId !== id) {
      state.pg.stylePart = '';
      state.pg.styleState = 'normal';
    }
    state.pg.selectedId = id;
    if (wasEditing) {
      state.editingTokenPath = null;
      render();
    } else {
      sync(shell);
    }
  }

  function close(shell: HTMLElement): void {
    const closedId = state.pg.selectedId;
    state.pg.selectedId = '';
    sync(shell);
    // 닫기 버튼이 사라지므로 포커스를 그 부품의 "토큰 보기"로 돌려준다
    shell
      .querySelector<HTMLElement>(`[data-lab-show-tokens="${closedId}"]`)
      ?.focus({ preventScroll: true });
  }

  return {
    handleClick(target, shell) {
      if (target.closest('[data-lab-close-inspector]')) {
        close(shell);
        return true;
      }

      if (handlePartClick(target, shell, state, () => sync(shell))) return true;

      const pillId = target.closest<HTMLElement>('[data-lab-category]')?.dataset.labCategory;
      if (pillId) {
        select(shell, pillId);
        // 편집 중이었다면 화면이 새로 그려졌으므로 root에서 다시 찾는다
        root.querySelector<HTMLElement>(`#lab-sec-${pillId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return true;
      }

      const header = target.closest<HTMLElement>('[data-lab-section-head]');
      if (header?.dataset.labSectionHead && !target.closest('.lab-group-tools')) {
        select(shell, header.dataset.labSectionHead);
        return true;
      }
      return false;
    },

    handleEscape(shell) {
      if (state.editingTokenPath || !state.pg.selectedId) return;
      close(shell);
    },
  };
}
