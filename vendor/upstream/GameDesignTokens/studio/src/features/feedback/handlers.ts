import { getProjectPlannedScreens, removeFeedbackItem, updateFeedbackComment } from '@gdt/core';
import type { FeedbackItem, FeedbackStatus } from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import {
  clearIframeNodeCache,
  getScreenIframe,
  updateIframeNodeCache,
  upsertIframeNodeCache,
  type IframeNodeInfo,
} from '../screen-viewer/viewport.js';
import { attachAfterPictures, attachBeforePicture, canCapturePictures, deletePictures } from './capture-client.js';
import {
  addLabFeedback,
  approveReview,
  closeOwnItem,
  formatListAsText,
  markSentForReview,
  reopenItem,
  resolveJumpTarget,
  type LabMemoTarget,
  type SentItemRef,
} from './model.js';
import type { FeedbackUiState } from './state.js';
import { PICTURE_LOAD_ERROR_TEXT, renderFeedbackLayerHtml } from './view.js';

const LAB_SECTION_PREFIX = 'lab-sec-';
const LAB_COMPOSER_WIDTH = 300;
const LAB_COMPOSER_HEIGHT = 220;

export interface FeedbackLayerOptions {
  /** Tokens a lab section uses, recorded on its memos */
  labTokenPaths?: (groupId: string) => readonly string[];
}

export interface FeedbackLayer {
  /** Redraws the open panels after the memos changed elsewhere */
  refresh(): void;
}

/**
 * Call after an AI run changed a screen. Only the memos that were sent move to 'needs_review';
 * pictures of the result follow when the desktop app can take them.
 */
export function finishAgentRun(
  context: StudioContext,
  run: { screenId: string; sent: readonly SentItemRef[]; summary: string }
): FeedbackItem[] {
  const { state, recomputeAndPersist } = context;
  const moved = markSentForReview(state.feedback, run.sent, state.ds, run.summary);
  recomputeAndPersist();
  void attachAfterPictures(context, run.screenId, moved);
  return moved;
}

/** Removes a memo together with its picture files */
export function deleteMemo(context: StudioContext, itemId: string): boolean {
  const { state, playSfx, recomputeAndPersist, render } = context;
  if (!removeFeedbackItem(state.feedback, itemId)) return false;
  if (state.editingFeedbackItemId === itemId) {
    state.editingFeedbackItemId = null;
    state.editingFeedbackDraft = '';
  }
  recomputeAndPersist();
  playSfx('ui.tabSwitch');
  render();
  void deletePictures(context, itemId);
  return true;
}

/** Text boxes in the layer whose focus and caret survive a redraw */
const TYPING_ATTRS = ['data-fb-lab-comment', 'data-fb-reopen-note', 'data-fb-edit-comment'];

function describeLabElement(section: HTMLElement, hit: HTMLElement): LabMemoTarget {
  const groupId = section.id.slice(LAB_SECTION_PREFIX.length);
  const part = hit.closest<HTMLElement>('[class^="g-"]');
  const el = part && section.contains(part) ? part : null;
  const classes = el ? [...el.classList].filter((c) => !c.startsWith('is-')).slice(0, 3) : [];
  return {
    groupId,
    groupLabel: section.querySelector('h3')?.textContent?.trim() || groupId,
    elementLabel: (el?.getAttribute('aria-label') || el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    cssSelector: [`#${section.id}`, classes.map((c) => `.${CSS.escape(c)}`).join('')].filter(Boolean).join(' '),
    elementTag: (el ?? section).tagName.toLowerCase(),
  };
}

export function mountFeedbackLayer(
  context: StudioContext,
  ui: FeedbackUiState,
  options: FeedbackLayerOptions = {}
): FeedbackLayer {
  const { root, state, clock, playSfx, showToast, recomputeAndPersist, render } = context;
  const host = document.createElement('div');
  host.id = 'gdt-feedback-layer';
  document.body.appendChild(host);

  function draw(focusSelector?: string): void {
    const active = document.activeElement;
    const typing = active instanceof HTMLTextAreaElement && host.contains(active) ? active : null;
    const typingAttr = TYPING_ATTRS.find((attr) => typing?.hasAttribute(attr));
    const selection = typing ? ([typing.selectionStart, typing.selectionEnd] as const) : null;
    const listScroll = host.querySelector('.fb-list-body')?.scrollTop ?? 0;

    host.innerHTML = renderFeedbackLayerHtml(state.feedback, ui, canCapturePictures());

    const list = host.querySelector('.fb-list-body');
    if (list) list.scrollTop = listScroll;
    const target = host.querySelector<HTMLElement>(focusSelector ?? (typingAttr ? `[${typingAttr}]` : ':not(*)'));
    target?.focus();
    if (selection && target instanceof HTMLTextAreaElement) target.setSelectionRange(...selection);
  }

  function refresh(): void {
    if (ui.listOpen || ui.reviewItemId || ui.labDraft) draw();
  }

  /** Persists a memo change and redraws both the studio and the open panels */
  function commit(message: string): void {
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    draw();
    showToast(message);
  }

  function closeReview(): void {
    ui.reviewItemId = null;
    ui.reopenNote = '';
  }

  function closeRowAction(): void {
    ui.edit = null;
    ui.deleteItemId = null;
  }

  function saveEdit(): void {
    if (!ui.edit) return;
    if (!ui.edit.comment.trim()) {
      showToast('수정할 내용을 입력해 주세요.');
      return;
    }
    const saved = updateFeedbackComment(state.feedback, ui.edit.itemId, ui.edit.comment);
    closeRowAction();
    if (saved) commit('메모를 수정했습니다.');
    else draw();
  }

  // ── Mockup memos ──

  function openStageMemo(info: IframeNodeInfo | null, chain: string[]): void {
    if (info) upsertIframeNodeCache(info);
    state.pinMode = true;
    state.pinDrawerOpen = true;
    state.feedbackPassthrough = false;
    state.selectedFeedbackNodeId = info?.nodeId ?? '__screen__';
    state.selectedFeedbackNodeChain = chain;
    state.selectedFeedbackRegion = null;
    state.stageTargetNodeId = info?.nodeId;
    state.editingFeedbackItemId = null;
    state.feedbackPopoverOpen = true;
    playSfx('ui.press');
    render();
    document.getElementById('gdt-fb-comment-input')?.focus();
  }

  window.addEventListener('message', (ev) => {
    const msg = ev.data as Record<string, unknown> | null;
    if (!msg?.__gdtStage || msg.type !== 'gdt:quick-memo') return;
    if (state.stage !== 4 || state.screenPickerOpen || getScreenIframe()?.contentWindow !== ev.source) return;
    if (msg.chainInfos && typeof msg.chainInfos === 'object') {
      updateIframeNodeCache(msg.chainInfos as Record<string, IframeNodeInfo>);
    }
    const hasNode = typeof msg.nodeId === 'string' && msg.nodeId !== '';
    openStageMemo(
      hasNode ? (msg as unknown as IframeNodeInfo) : null,
      Array.isArray(msg.chain) ? msg.chain.map(String) : []
    );
  });

  // ── Component lab memos ──

  function openLabComposer(section: HTMLElement, hit: HTMLElement, ev: MouseEvent): void {
    ui.labDraft = {
      target: describeLabElement(section, hit),
      comment: '',
      left: Math.max(8, Math.min(ev.clientX + 12, window.innerWidth - LAB_COMPOSER_WIDTH - 8)),
      top: Math.max(8, Math.min(ev.clientY + 12, window.innerHeight - LAB_COMPOSER_HEIGHT - 8)),
    };
    playSfx('ui.press');
    draw('[data-fb-lab-comment]');
  }

  function saveLabMemo(): void {
    const draft = ui.labDraft;
    if (!draft) return;
    if (!draft.comment.trim()) {
      showToast('수정할 내용을 입력해 주세요.');
      host.querySelector<HTMLElement>('[data-fb-lab-comment]')?.focus();
      return;
    }
    const item = addLabFeedback(
      state.feedback,
      state.registry,
      state.ds,
      draft.target,
      draft.comment,
      options.labTokenPaths?.(draft.target.groupId)
    );
    ui.labDraft = null;
    commit('메모가 추가되었습니다.');
    void attachBeforePicture(context, item);
  }

  // Alt+click must not also press the lab control under the pointer
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
    document.addEventListener(
      type,
      (ev) => {
        if (!(ev instanceof MouseEvent) || !ev.altKey || ev.button !== 0 || state.stage !== 3) return;
        const hit = ev.target instanceof HTMLElement || ev.target instanceof SVGElement ? ev.target : null;
        const section = hit?.closest<HTMLElement>(`[id^="${LAB_SECTION_PREFIX}"]`);
        if (!hit || !section || !root.contains(section)) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (type === 'click') openLabComposer(section, hit as HTMLElement, ev);
      },
      true
    );
  }

  // ── List and review ──

  function jumpTo(itemId: string): void {
    const item = state.feedback.items.find((x) => x.id === itemId);
    if (!item) return;
    const planned = getProjectPlannedScreens(state.project, state.registry).map((p) => p.id);
    const target = resolveJumpTarget(item, state.registry, planned);
    if (target.kind === 'missing') {
      showToast(`'${item.screenName}' 화면이 프로젝트에 없습니다.`);
      return;
    }
    closeReview();
    state.editingTokenPath = null;
    if (target.kind === 'lab') {
      state.stage = 3;
      render();
      document.getElementById(`${LAB_SECTION_PREFIX}${target.groupId}`)?.scrollIntoView({ block: 'start' });
    } else {
      if (state.activeScreenId !== target.screenId) {
        clearIframeNodeCache();
        state.liveAnimSnapshot = null;
      }
      if (state.stage !== 4) {
        const recipe = state.registry.recipes[state.stageRecipeId];
        if (recipe) clock.triggerRecipe(recipe, { autoPlay: false });
      }
      state.stage = 4;
      state.screenPickerOpen = false;
      state.activeScreenId = target.screenId;
      state.activeActId = target.actId;
      state.pinMode = true;
      state.pinDrawerOpen = true;
      state.feedbackPassthrough = false;
      state.feedbackPopoverOpen = false;
      state.selectedFeedbackRegion = null;
      state.selectedFeedbackNodeChain = [];
      state.selectedFeedbackNodeId = item.spatial.hitNodeIds[0] ?? '__screen__';
      render();
      if (target.actMissing) showToast(`메모했던 상태 '${item.actLabel}'이(가) 없어 첫 상태를 열었습니다.`);
    }
    playSfx('ui.tabSwitch');
    draw();
  }

  async function copyList(): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatListAsText(state.feedback, ui.filter));
      showToast('메모 목록을 복사했습니다.');
    } catch {
      showToast('클립보드에 복사하지 못했습니다.');
    }
  }

  function handleLayerClick(btn: HTMLElement): void {
    const d = btn.dataset;
    if (d.fbCloseList) {
      ui.listOpen = false;
      closeRowAction();
      draw();
    } else if (d.fbFilter) {
      closeRowAction();
      ui.filter = d.fbFilter as FeedbackStatus;
      draw();
    } else if (d.fbCopyList) {
      void copyList();
    } else if (d.fbJump) {
      jumpTo(d.fbJump);
    } else if (d.fbEdit) {
      const item = state.feedback.items.find((x) => x.id === d.fbEdit);
      if (!item) return;
      closeRowAction();
      ui.edit = { itemId: item.id, comment: item.comment };
      draw('[data-fb-edit-comment]');
    } else if (d.fbSaveEdit) {
      saveEdit();
    } else if (d.fbDelete) {
      closeRowAction();
      ui.deleteItemId = d.fbDelete;
      draw('[data-fb-cancel-row]');
    } else if (d.fbConfirmDelete) {
      closeRowAction();
      if (deleteMemo(context, d.fbConfirmDelete)) showToast('메모를 지웠습니다.');
      draw();
    } else if (d.fbCancelRow) {
      closeRowAction();
      draw();
    } else if (d.fbCloseOwn) {
      if (closeOwnItem(state.feedback, d.fbCloseOwn)) commit('해결된 메모로 옮겼습니다.');
    } else if (d.fbReview) {
      ui.reviewItemId = d.fbReview;
      ui.reopenNote = '';
      draw('[data-fb-close-review]');
    } else if (d.fbCloseReview) {
      closeReview();
      draw();
    } else if (d.fbApprove) {
      if (!approveReview(state.feedback, d.fbApprove)) return;
      closeReview();
      commit('승인했습니다. 해결된 메모로 옮겼습니다.');
    } else if (d.fbReopen) {
      if (!reopenItem(state.feedback, d.fbReopen, ui.reopenNote)) return;
      closeReview();
      commit('메모를 다시 열었습니다.');
    } else if (d.fbCloseLab) {
      ui.labDraft = null;
      draw();
    } else if (d.fbSaveLab) {
      saveLabMemo();
    }
  }

  host.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    if (target.classList.contains('fb-review-backdrop')) {
      closeReview();
      draw();
      return;
    }
    const btn = target.closest<HTMLElement>('button');
    if (btn) handleLayerClick(btn);
  });

  host.addEventListener('input', (ev) => {
    const el = ev.target;
    if (!(el instanceof HTMLTextAreaElement)) return;
    if (el.dataset.fbLabComment && ui.labDraft) ui.labDraft.comment = el.value;
    if (el.dataset.fbReopenNote) ui.reopenNote = el.value;
    if (el.dataset.fbEditComment && ui.edit) ui.edit.comment = el.value;
  });

  host.addEventListener('keydown', (ev) => {
    const el = ev.target;
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    if (el instanceof HTMLTextAreaElement && el.dataset.fbLabComment) {
      ev.preventDefault();
      saveLabMemo();
    } else if (el instanceof HTMLTextAreaElement && el.dataset.fbEditComment) {
      ev.preventDefault();
      saveEdit();
    }
  });

  // Esc closes the topmost panel first, before the studio reacts to it
  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== 'Escape' || ev.isComposing) return;
      const inLayer = ev.target instanceof Node && host.contains(ev.target);
      if (ui.labDraft) ui.labDraft = null;
      else if (ui.reviewItemId) closeReview();
      else if ((ui.edit || ui.deleteItemId) && inLayer) closeRowAction();
      else if (ui.listOpen && (inLayer || ev.target === document.body)) ui.listOpen = false;
      else return;
      ev.preventDefault();
      ev.stopPropagation();
      draw();
    },
    true
  );

  host.addEventListener(
    'error',
    (ev) => {
      const img = ev.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset.fbPicture) return;
      const note = document.createElement('p');
      note.className = 'fb-no-picture';
      note.textContent = PICTURE_LOAD_ERROR_TEXT;
      img.replaceWith(note);
    },
    true
  );

  // ── The list button that other views place in the studio ──

  document.addEventListener(
    'click',
    (ev) => {
      const target = ev.target instanceof Element ? ev.target : null;
      const listButton = target?.closest<HTMLElement>('[data-fb-open-list]');
      if (!listButton) return;
      ev.stopPropagation();
      ui.listOpen = !ui.listOpen;
      closeRowAction();
      playSfx('ui.tabSwitch');
      draw();
    },
    true
  );

  return { refresh };
}
