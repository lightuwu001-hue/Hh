import type { PlaygroundState } from './state.js';

const LIST_SELECTOR = '#lab-token-dock .lab-tok-body';

/** 토큰을 편집하고 돌아왔을 때 같은 부품의 목록을 보던 위치에서 다시 보여 준다. */
export function createTokenListScroll(pg: PlaygroundState) {
  let saved = { groupId: '', top: 0 };
  return {
    /** 화면을 새로 그리기 직전에 부른다. 편집 중에는 목록이 없으므로 마지막 위치가 남는다. */
    remember(): void {
      const list = document.querySelector(LIST_SELECTOR);
      if (list) saved = { groupId: pg.selectedId, top: list.scrollTop };
    },
    restore(): void {
      const list = document.querySelector(LIST_SELECTOR);
      if (list && saved.groupId === pg.selectedId) list.scrollTop = saved.top;
    },
  };
}
