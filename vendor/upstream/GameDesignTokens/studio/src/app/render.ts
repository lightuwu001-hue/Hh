import { getProjectPlannedScreens } from '@gdt/core';
import { buildSharedPartsCss, computeCustomScreenSourceSig } from '@gdt/renderer-web';
import { icon } from '../icons.js';
import { renderListButtonHtml } from '../features/feedback/view.js';
import { createTokenListScroll } from '../features/playground/token-list-scroll.js';
import { patchAuthoredParts } from '../features/playground/authored-parts-frame.js';
import {
  renderAuthoredPartsHtml,
  renderPartSourceSwitch,
  showsAuthoredParts,
} from '../features/playground/authored-parts-view.js';
import { renderPartSounds } from '../features/playground/part-sounds-view.js';
import { renderInteractivePlaygroundHtml } from '../features/playground/view.js';
import { renderExportModalDialogHtml } from './export-view.js';
import {
  renderScreenViewerHtml,
  renderScreenViewerPatchParts,
  type ScreenViewerRenderOptions,
} from '../features/screen-viewer/view.js';
import { renderConceptStudioHtml } from '../features/taste/view.js';
import { escapeHtml } from '../shared/html.js';
import { renderTokenSystemSheetHtml } from '../features/tokens/sheet-view.js';
import type { StudioContext } from './context.js';
import {
  bindStageScale,
  syncFeedbackOverlays,
  syncIframeState,
} from '../features/screen-viewer/viewport.js';
import { getAiConnectionChipMeta } from './ai-client.js';
import { renderAiConnectionModalHtml } from './ai-modal-view.js';
import { syncCoachmarkOverlay } from './coachmark.js';

export function createStudioRenderer({
  root,
  state,
  clock,
  syncClockFrameToDom,
}: Pick<StudioContext, 'root' | 'state' | 'clock' | 'syncClockFrameToDom'>): () => void {
  let stageResizeObserver: ResizeObserver | null = null;
  let busyStartedAt: number | null = null;
  let topbarHtml = '';
  let busyTimer: number | null = null;
  const labListScroll = createTokenListScroll(state.pg);

  function syncBusyElapsedTimer(): void {
    if (state.aiBusyLabel) {
      if (busyStartedAt === null) {
        busyStartedAt = Date.now();
      }
      const updateText = () => {
        const el = document.getElementById('gdt-ai-busy-elapsed');
        if (el && busyStartedAt !== null) {
          const sec = Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000));
          el.textContent = `${sec}초`;
        }
      };
      updateText();
      if (busyTimer === null) {
        busyTimer = window.setInterval(updateText, 1000);
      }
    } else {
      busyStartedAt = null;
      if (busyTimer !== null) {
        window.clearInterval(busyTimer);
        busyTimer = null;
      }
    }
  }

  function buildScreenViewerOptions(
    cs: ReturnType<typeof clock.getState>
  ): ScreenViewerRenderOptions {
    return {
      registry: state.registry,
      project: state.project,
      ds: state.ds,
      feedback: state.feedback,
      activeScreenId: state.activeScreenId,
      activeActId: state.activeActId,
      screenPickerOpen: state.screenPickerOpen,
      screenPickerCategory: state.screenPickerCategory,
      screenPickerQuery: state.screenPickerQuery,
      customScreenName: state.customScreenName,
      customScreenCategory: state.customScreenCategory,
      customScreenLayer: state.customScreenLayer,
      previewBackground: state.previewBackground,
      frame: cs.frame,
      activeTargetNodeId: state.stageTargetNodeId,
      activeRecipeId: state.stageRecipeId,
      clockTimeMs: cs.currentTimeMs,
      clockPlaying: cs.playing,
      playbackRate: state.stagePlaybackRate,
      stageCaptureMode: state.stageCaptureMode,
      stageMotionTier: state.stageMotionTier,
      stageLoopsPaused: state.stageLoopsPaused,
      liveAnimSnapshot: state.liveAnimSnapshot,
      interactiveState: state.stageInteractiveState,
      pinMode: state.pinMode,
      feedbackSidebarOpen: state.feedbackSidebarOpen,
      feedbackTimelineOpen: state.feedbackTimelineOpen,
      feedbackPassthrough: state.feedbackPassthrough,
      feedbackPopoverOpen: state.feedbackPopoverOpen,
      selectedFeedbackNodeId: state.selectedFeedbackNodeId,
      selectedFeedbackNodeChain: state.selectedFeedbackNodeChain,
      selectedFeedbackRegion: state.selectedFeedbackRegion,
      editingFeedbackItemId: state.editingFeedbackItemId,
      editingFeedbackDraft: state.editingFeedbackDraft,
      feedbackCommentDraft: state.feedbackCommentDraft,
      feedbackOverallNote: state.feedbackOverallNote,
      screenGenNote: state.screenGenNote,
      attachChoreoSnapshot: state.attachChoreoSnapshot,
      aiMode: state.aiMode,
      selectedCli: state.selectedCli,
      aiStatus: state.aiStatus,
      aiBusyLabel: state.aiBusyLabel,
    };
  }

  function renderBusyBarInnerHtml(elapsedNow: number): string {
    return state.aiBusyLabel
      ? `<div class="gdt-ai-busy-bar" role="status" aria-live="polite">
          <span class="gdt-ai-spinner"></span>
          <span id="gdt-ai-busy-text">${escapeHtml(state.aiBusyLabel)}</span>
          <span class="gdt-ai-elapsed" id="gdt-ai-busy-elapsed">${elapsedNow}초</span>
          <button type="button" class="gdt-ai-cancel-btn" data-cancel-ai-task="1">취소</button>
        </div>`
      : '';
  }

  function renderToastInnerHtml(): string {
    return state.toastText
      ? `<div id="gdt-toast-banner" class="gdt-toast">${escapeHtml(state.toastText)}</div>`
      : '';
  }

  function tryPatchStage04ZeroReload(
    cs: ReturnType<typeof clock.getState>,
    elapsedNow: number
  ): boolean {
    if (
      state.stage !== 4 ||
      state.screenPickerOpen ||
      state.aiModalOpen ||
      state.exportModalOpen ||
      document.querySelector('.gdt-modal-backdrop')
    ) {
      return false;
    }

    const existingIframe = document.getElementById('gdt-screen-iframe') as HTMLIFrameElement | null;
    if (!existingIframe) return false;

    const plannedScreens = getProjectPlannedScreens(state.project, state.registry);
    const activePlan =
      plannedScreens.find((p) => p.id === state.activeScreenId) ?? plannedScreens[0] ?? null;
    const authoredScreen = activePlan ? state.registry.screens[activePlan.id] : undefined;
    if (!authoredScreen || !authoredScreen.customHtml?.trim()) return false;

    if (
      existingIframe.dataset.screenId !== authoredScreen.id ||
      existingIframe.dataset.screenSig !== computeCustomScreenSourceSig(authoredScreen, buildSharedPartsCss(state.ds))
    ) {
      return false;
    }

    const bodyEl = document.getElementById('gdt-sv-body');
    const sidebarEl = document.getElementById('gdt-sv-sidebar');
    const toolbarEl = document.getElementById('gdt-sv-stage-toolbar');
    const outerEl = document.getElementById('gdt-screen-stage-outer');
    const overlayEl = document.getElementById('gdt-sv-fb-overlay');
    const rawValuesEl = document.getElementById('gdt-sv-raw-values');
    const motionBarEl = document.getElementById('gdt-sv-motion-bar-slot');
    const drawerEl = document.getElementById('gdt-sv-drawer-slot');
    if (
      !bodyEl ||
      !sidebarEl ||
      !toolbarEl ||
      !rawValuesEl ||
      !outerEl ||
      !overlayEl ||
      !motionBarEl ||
      !drawerEl
    ) {
      return false;
    }

    const parts = renderScreenViewerPatchParts(buildScreenViewerOptions(cs));
    if (!parts) return false;

    const prevSvListScroll = sidebarEl.querySelector('.gdt-sv-screen-list')?.scrollTop ?? 0;
    const prevDrawerScroll = drawerEl.querySelector('.gdt-sv-pin-body')?.scrollTop ?? 0;

    bodyEl.className = parts.bodyClass;
    outerEl.className = parts.outerClass;
    outerEl.dataset.background = parts.outerBackground;
    outerEl.dataset.motionTier = parts.outerMotionTier;
    sidebarEl.innerHTML = parts.sidebarInnerHtml;
    toolbarEl.innerHTML = parts.toolbarInnerHtml;
    rawValuesEl.innerHTML = parts.rawValuesHtml;
    overlayEl.innerHTML = parts.overlayInnerHtml;
    motionBarEl.innerHTML = parts.motionBarHtml;
    drawerEl.innerHTML = parts.drawerHtml;

    const busySlot = document.getElementById('gdt-ai-busy-slot');
    if (busySlot) busySlot.innerHTML = renderBusyBarInnerHtml(elapsedNow);
    const toastSlot = document.getElementById('gdt-toast-slot');
    if (toastSlot) toastSlot.innerHTML = renderToastInnerHtml();

    const nextSvList = sidebarEl.querySelector('.gdt-sv-screen-list');
    if (nextSvList && prevSvListScroll > 0) nextSvList.scrollTop = prevSvListScroll;
    const nextDrawerBody = drawerEl.querySelector('.gdt-sv-pin-body');
    if (nextDrawerBody && prevDrawerScroll > 0) nextDrawerBody.scrollTop = prevDrawerScroll;

    syncIframeState(state);
    syncFeedbackOverlays(state);
    window.requestAnimationFrame(() => {
      syncFeedbackOverlays(state);
      syncCoachmarkOverlay(root, state);
    });
    syncBusyElapsedTimer();
    return true;
  }

  function renderTopbarHtml(): string {
    const aiChip = getAiConnectionChipMeta(state.aiMode, state.selectedCli, state.aiStatus);
    const wsPath = state.aiStatus?.mcp.workspaceDir ?? state.workspaceDir ?? '';
    const wsName =
      state.aiStatus?.mcp.workspaceName ||
      (wsPath ? wsPath.split(/[\\/]/).filter(Boolean).pop() ?? wsPath : '');

    return `
      <header class="gdt-topbar">
        <div class="gdt-topbar-left">
          <div class="gdt-brand-mark">GDT</div>
          <input
            type="text"
            class="gdt-proj-input"
            id="gdt-proj-name-input"
            value="${escapeHtml(state.project.projectName)}"
            aria-label="프로젝트 이름"
          />
          ${
            wsName
              ? `<button
                  type="button"
                  class="gdt-ws-chip"
                  data-pick-workspace-folder="1"
                  title="${escapeHtml(wsPath)}${state.isDesktopApp ? ' (클릭하여 작업 폴더 변경)' : ' (클릭하여 AI·MCP 연결 보기)'}"
                >${icon('folder', 12)} <span>${escapeHtml(wsName)}</span></button>`
              : ''
          }
        </div>

        <nav class="gdt-stage-nav" aria-label="스튜디오 단계">
          <button type="button" class="gdt-stage-tab ${state.stage === 1 ? 'active' : ''}" data-goto-stage="1">
            <span class="s-num">01</span> 컨셉 · 시안
          </button>
          <button type="button" class="gdt-stage-tab ${state.stage === 2 ? 'active' : ''}" data-goto-stage="2">
            <span class="s-num">02</span> 디자인 토큰
          </button>
          <button type="button" class="gdt-stage-tab ${state.stage === 3 ? 'active' : ''}" data-goto-stage="3">
            <span class="s-num">03</span> 컴포넌트 랩
          </button>
          <button type="button" class="gdt-stage-tab ${state.stage === 4 ? 'active' : ''}" data-goto-stage="4">
            <span class="s-num">04</span> UI 목업
          </button>
        </nav>

        <div class="gdt-topbar-right">
          <button
            type="button"
            class="gdt-icon-btn"
            data-open-coachmark="1"
            title="현재 화면 가이드 다시 보기"
            aria-label="현재 화면 가이드 다시 보기"
          >
            ${icon('help', 15)}
          </button>
          <button
            type="button"
            class="gdt-ai-chip ${aiChip.isLive ? 'is-live' : ''}"
            data-open-ai-modal="1"
            title="${escapeHtml(aiChip.detail)}"
          >
            <span class="ai-dot ${aiChip.isLive ? 'is-live' : ''}"></span>
            <span>${escapeHtml(aiChip.label)}</span>
          </button>
          <button
            type="button"
            class="gdt-icon-btn"
            data-toggle-mute="1"
            title="${state.muted ? '사운드 켜기' : '사운드 음소거'}"
          >
            ${icon(state.muted ? 'volumeOff' : 'volume', 15)}
          </button>
          <button type="button" class="gdt-btn sm" data-open-assets="1">
            ${icon('folder', 13)} 리소스
          </button>
          <button type="button" class="gdt-btn primary sm" data-open-export="1">
            ${icon('download', 13)} 내보내기
          </button>
        </div>
      </header>
      ${
        state.stage === 2 || state.stage === 3
          ? `<div class="gdt-next-step">
              <span>다음은 이 토큰과 부품으로 만들 화면을 고르는 단계입니다.</span>
              <button type="button" class="gdt-btn primary lg" data-open-screen-picker="1">화면 고르기 ${icon('chevronRight', 14)}</button>
            </div>`
          : ''
      }
    `;
  }

  /** Neither a token edit nor the mute button may reload the parts page */
  function tryPatchAuthoredParts(elapsedNow: number): boolean {
    const modalOpen = state.aiModalOpen || state.exportModalOpen || document.querySelector('.gdt-modal-backdrop');
    if (state.stage !== 3 || modalOpen) return false;
    labListScroll.remember();
    if (!patchAuthoredParts(state)) return false;
    labListScroll.restore();
    const nextTopbar = renderTopbarHtml();
    const topbar = root.querySelector<HTMLElement>(':scope > .gdt-topbar');
    if (topbar && topbarHtml !== nextTopbar) {
      root.querySelector(':scope > .gdt-next-step')?.remove();
      topbar.outerHTML = topbarHtml = nextTopbar;
    }
    const busySlot = document.getElementById('gdt-ai-busy-slot');
    if (busySlot) busySlot.innerHTML = renderBusyBarInnerHtml(elapsedNow);
    const toastSlot = document.getElementById('gdt-toast-slot');
    if (toastSlot) toastSlot.innerHTML = renderToastInnerHtml();
    syncBusyElapsedTimer();
    return true;
  }

  function render(): void {
    const cs = clock.getState();

    if (state.aiBusyLabel && busyStartedAt === null) {
      busyStartedAt = Date.now();
    }
    const elapsedNow =
      state.aiBusyLabel && busyStartedAt !== null
        ? Math.max(0, Math.floor((Date.now() - busyStartedAt) / 1000))
        : 0;

    // Fast-path: Surgically patch Stage 04 without ever touching/reloading the sandboxed iframe
    if (tryPatchStage04ZeroReload(cs, elapsedNow) || tryPatchAuthoredParts(elapsedNow)) {
      return;
    }

    const prevConceptScroll = document.getElementById('gdt-concept-scroll')?.scrollTop ?? 0;
    const prevSheetScroll = document.getElementById('gdt-sheet-scroll')?.scrollTop ?? 0;
    labListScroll.remember();
    const prevPgScroll = document.getElementById('gdt-pg-scroll')?.scrollTop ?? 0;
    const prevSvListScroll = document.querySelector('.gdt-sv-screen-list')?.scrollTop ?? 0;
    const prevPickerScroll = document.getElementById('gdt-sp-scroll')?.scrollTop ?? 0;

    let stageBodyHtml = '';
    if (state.stage === 1) {
      stageBodyHtml = renderConceptStudioHtml({
        registry: state.registry,
        project: state.project,
        session: state.draftSession,
        feedbackInput: state.draftFeedbackInput,
        showMixedPreview: state.showMixedDraftPreview,
        chatHistoryOpen: state.chatHistoryOpen,
        localMode: state.localMode,
        canSkipToTokens: state.hasCompletedTasteOnce,
        aiMode: state.aiMode,
        selectedCli: state.selectedCli,
        aiStatus: state.aiStatus,
        aiBusyLabel: state.aiBusyLabel,
      });
    } else if (state.stage === 2) {
      stageBodyHtml = renderTokenSystemSheetHtml({
        ds: state.ds,
        recipes: state.registry.recipes,
        activeSection: state.activeTokenSection,
        editingTokenPath: state.editingTokenPath,
      });
    } else if (state.stage === 3) {
      const barTools = `${renderPartSourceSwitch(state.ds, state.pg)}${renderListButtonHtml(state.feedback)}`;
      stageBodyHtml = showsAuthoredParts(state.ds, state.pg)
        ? renderAuthoredPartsHtml(state.ds, state.editingTokenPath, barTools, renderPartSounds(state))
        : renderInteractivePlaygroundHtml(state.ds, state.pg, state.editingTokenPath, barTools);
    } else {
      stageBodyHtml = renderScreenViewerHtml(buildScreenViewerOptions(cs));
    }

    topbarHtml = renderTopbarHtml();
    root.innerHTML = `
      ${topbarHtml}

      ${stageBodyHtml}

      <div id="gdt-ai-busy-slot">${renderBusyBarInnerHtml(elapsedNow)}</div>

      ${
        state.aiModalOpen
          ? renderAiConnectionModalHtml({
              aiMode: state.aiMode,
              selectedCli: state.selectedCli,
              aiStatus: state.aiStatus,
              isDesktopApp: state.isDesktopApp,
              workspaceDir: state.workspaceDir,
            })
          : ''
      }

      ${
        state.exportModalOpen
          ? renderExportModalDialogHtml({
              registry: state.registry,
              ds: state.ds,
              feedback: state.feedback,
              activeTab: state.exportTab,
            })
          : ''
      }
      <div id="gdt-toast-slot">${renderToastInnerHtml()}</div>
    `;

    // Restore scroll offsets
    const nextConcept = document.getElementById('gdt-concept-scroll');
    if (nextConcept && prevConceptScroll > 0) nextConcept.scrollTop = prevConceptScroll;
    const chatThread = document.getElementById('gdt-chat-thread');
    if (chatThread) chatThread.scrollTop = chatThread.scrollHeight;
    const nextSheet = document.getElementById('gdt-sheet-scroll');
    if (nextSheet && prevSheetScroll > 0) nextSheet.scrollTop = prevSheetScroll;
    const nextPg = document.getElementById('gdt-pg-scroll');
    if (nextPg && prevPgScroll > 0) nextPg.scrollTop = prevPgScroll;
    labListScroll.restore();
    const nextSvList = document.querySelector('.gdt-sv-screen-list');
    if (nextSvList && prevSvListScroll > 0) nextSvList.scrollTop = prevSvListScroll;
    const nextPicker = document.getElementById('gdt-sp-scroll');
    if (nextPicker && prevPickerScroll > 0) nextPicker.scrollTop = prevPickerScroll;

    stageResizeObserver?.disconnect();
    stageResizeObserver = state.stage === 4 ? bindStageScale(state) : null;
    syncClockFrameToDom();
    syncBusyElapsedTimer();
    window.requestAnimationFrame(() => {
      syncCoachmarkOverlay(root, state);
    });
  }

  return render;
}
