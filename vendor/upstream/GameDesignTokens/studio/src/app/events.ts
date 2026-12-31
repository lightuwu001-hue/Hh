import {
  DEFAULT_REGISTRY,
  composeDesignSystem,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
} from '@gdt/core';
import type { StudioExportTab } from './export-view.js';
import type { StudioStage } from './state.js';
import type { StudioContext } from './context.js';
import { goToStage } from './go-to-stage.js';
import { syncCoachmarkOverlay } from './coachmark.js';
import {
  cancelAiTask,
  fetchAiStatus,
  getCliShortLabel,
  type AiConnectionMode,
  type LocalCliId,
} from './ai-client.js';
import { applyAiStatus, pickAi } from './ai-choice.js';
import { describeNewScreenProblems, loadWorkspaceState } from '../workspace-sync.js';
import { handleTokenClick } from '../features/tokens/handlers.js';
import { handleTokenDrawerInput } from '../features/tokens/drawer-handlers.js';
import {
  placeFeedbackPin,
  handleScreenClick,
  handleScreenControls,
} from '../features/screen-viewer/handlers.js';
import {
  handleConceptClick,
  handleConceptInput,
} from '../features/taste/handlers.js';

export function bindStudioEvents(context: StudioContext): void {
  const { root, state, clock, synth, render, playSfx, showToast, recomputeAndPersist } = context;

  async function refreshAiStatusAndRender(notify = false): Promise<void> {
    const status = await fetchAiStatus();
    if (status) {
      applyAiStatus(state, status);
      const available = status.clis.filter((c) => c.available);
      render();
      if (notify) {
        showToast(
          available.length > 0
            ? `AI 도우미 ${available.length}개(${available.map((c) => getCliShortLabel(c.id)).join(', ')}) 연결됨`
            : '설치된 로컬 AI가 없어 바로 체험 모드(내장 엔진)로 사용할 수 있습니다.'
        );
      }
    } else if (notify) {
      showToast('AI 상태 확인 실패 (로컬 서버 실행 여부를 확인하세요).');
    }
  }

  root.addEventListener('click', async (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const btn = target.closest<HTMLElement>(
      'button, [data-node-id], [data-tab-node], [data-jump-fb-item], [data-draft-select-all], [data-close-ai-modal]'
    );
    if (placeFeedbackPin(context, target, ev) || !btn) return;

    // Cancel active Local AI CLI task
    if (btn.dataset.cancelAiTask) {
      state.aiBusyLabel = null;
      if (state.draftSession.aiStatus) {
        state.draftSession.aiStatus.pendingRequest = false;
        state.draftSession.aiStatus.lastMessage = '사용자가 AI 작업을 취소했습니다.';
      }
      playSfx('ui.press');
      render();
      void cancelAiTask();
      showToast('AI 작업을 취소했습니다.');
      return;
    }

    // Topbar Stage Navigation
    if (btn.dataset.gotoStage) {
      const nextStage = Number(btn.dataset.gotoStage) as StudioStage;
      goToStage(context, nextStage);
      return;
    }

    if (btn.dataset.openScreenPicker) {
      state.screenPickerOpen = true;
      goToStage(context, 4);
      return;
    }

    // Replay current stage spotlight coachmark tour
    if (btn.dataset.openCoachmark) {
      state.aiModalOpen = false;
      state.exportModalOpen = false;
      state.coachmarkStep = 0;
      state.coachmarkForcedOpen = true;
      playSfx('ui.press');
      syncCoachmarkOverlay(root, state);
      return;
    }

    // Workspace Folder Picker (Electron Desktop) or AI/MCP Modal
    if (btn.dataset.pickWorkspaceFolder) {
      if (window.gdtDesktop?.pickWorkspaceFolder) {
        const picked = await window.gdtDesktop.pickWorkspaceFolder();
        if (!picked.canceled && picked.dir) {
          const reloaded = await loadWorkspaceState();
          state.workspaceDir = picked.dir;
          state.overlay = reloaded.overlay;
          state.screenVersions = reloaded.screenVersions;
          state.registry = mergeRegistryOverlay(DEFAULT_REGISTRY, state.overlay);
          state.project = reloaded.project;
          state.feedback = reloaded.feedback;
          state.draftSession = reloaded.draftSession;
          state.hasCompletedTasteOnce = reloaded.hasExistingProject;
          if (!reloaded.hasExistingProject) state.stage = 1;
          const planned = getProjectPlannedScreens(state.project, state.registry);
          state.activeScreenId = planned[0]?.id ?? null;
          state.activeActId = state.activeScreenId
            ? state.registry.screens[state.activeScreenId]?.acts[0]?.id
            : undefined;
          state.screenPickerOpen = planned.length === 0;
          state.ds = composeDesignSystem(state.registry, state.project);
          clock.setDesignSystem(state.ds);
          await refreshAiStatusAndRender(false);
          render();
          showToast(describeNewScreenProblems(reloaded.screenProblems) ?? `작업 폴더를 변경했습니다: ${picked.dir}`);
        }
      } else {
        state.aiModalOpen = true;
        render();
        void refreshAiStatusAndRender(false);
      }
      return;
    }

    // AI Connection Hub Modal Controls
    if (btn.dataset.openAiModal) {
      state.aiModalOpen = true;
      state.exportModalOpen = false;
      playSfx('ui.press');
      render();
      void refreshAiStatusAndRender(false);
      return;
    }
    if (
      btn.dataset.closeAiModal &&
      (btn.tagName === 'BUTTON' || target === btn)
    ) {
      state.aiModalOpen = false;
      render();
      return;
    }
    if (btn.dataset.refreshAiStatus) {
      playSfx('ui.press');
      await refreshAiStatusAndRender(true);
      return;
    }
    if (btn.dataset.setAiMode) {
      const nextMode = btn.dataset.setAiMode as AiConnectionMode;
      pickAi(state, { mode: nextMode });
      playSfx('ui.tabSwitch');
      render();
      return;
    }
    if (btn.dataset.selectAiCli) {
      const cliId = btn.dataset.selectAiCli as LocalCliId;
      pickAi(state, { mode: 'cli', cliId });
      playSfx('ui.press');
      render();
      showToast(`이제 ${getCliShortLabel(cliId)}가 작업합니다.`);
      return;
    }
    if (btn.dataset.copyText) {
      await navigator.clipboard.writeText(btn.dataset.copyText);
      playSfx('ui.press');
      showToast('클립보드에 복사되었습니다.');
      return;
    }

    // Audio Mute Toggle
    if (btn.dataset.toggleMute) {
      state.muted = !state.muted;
      synth.setMuted(state.muted);
      render();
      return;
    }

    // Export Modal Open / Close / Tab / Copy / Download
    if (btn.dataset.openExport) {
      state.exportModalOpen = true;
      state.aiModalOpen = false;
      playSfx('ui.press');
      render();
      return;
    }
    if (btn.dataset.closeExport || (target.classList.contains('gdt-modal-backdrop') && state.exportModalOpen)) {
      state.exportModalOpen = false;
      render();
      return;
    }
    if (btn.dataset.exportTab) {
      state.exportTab = btn.dataset.exportTab as StudioExportTab;
      playSfx('ui.tabSwitch');
      render();
      return;
    }
    if (btn.dataset.copyExport) {
      const code = document.getElementById('gdt-export-code-pre')?.textContent ?? '';
      await navigator.clipboard.writeText(code);
      playSfx('ui.press');
      showToast('클립보드에 복사되었습니다.');
      return;
    }
    if (btn.dataset.downloadExport) {
      const fileName = btn.dataset.downloadExport;
      const code = document.getElementById('gdt-export-code-pre')?.textContent ?? '';
      if (window.gdtDesktop?.saveExportFile) {
        const saved = await window.gdtDesktop.saveExportFile(fileName, code);
        if (saved.saved) showToast(`파일 저장 완료: ${saved.filePath ?? fileName}`);
      } else {
        const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`${fileName} 다운로드 완료`);
      }
      return;
    }

    if (handleTokenClick(context, btn)) return;
    if (btn.closest('.gdt-pg-shell')) return;
    if (handleConceptClick(context, btn)) return;
    handleScreenClick(context, btn, target, ev);
  });

  function handleControlChange(
    el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    isLiveInput: boolean
  ): void {
    if (el.id === 'gdt-proj-name-input') {
      if (!isLiveInput) {
        state.project.projectName = el.value.trim() || 'GameUI';
        recomputeAndPersist();
      }
      return;
    }

    if (handleConceptInput(context, el, isLiveInput)) return;

    if (el.closest('.gdt-token-drawer')) {
      if (!(el instanceof HTMLTextAreaElement)) handleTokenDrawerInput(context, el, isLiveInput);
      return;
    }
    if (el.closest('.gdt-pg-shell')) return;
    if (handleScreenControls(context, el, isLiveInput)) return;
    if (!(el instanceof HTMLTextAreaElement)) handleTokenDrawerInput(context, el, isLiveInput);
  }

  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (
      t instanceof HTMLInputElement ||
      t instanceof HTMLSelectElement ||
      t instanceof HTMLTextAreaElement
    ) {
      handleControlChange(t, true);
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;
    if (
      t instanceof HTMLInputElement ||
      t instanceof HTMLSelectElement ||
      t instanceof HTMLTextAreaElement
    ) {
      handleControlChange(t, false);
    }
  });

  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement | null;
    if (ev.key === 'Escape' && state.editingTokenPath) {
      state.editingTokenPath = null;
      render();
      return;
    }
    if (t?.closest('.gdt-pg-shell')) return;
    if (ev.key === 'Enter' && t?.id === 'gdt-draft-feedback') {
      ev.preventDefault();
      root.querySelector<HTMLButtonElement>('[data-refine-drafts]')?.click();
    } else if (ev.key === 'Enter' && t?.id === 'gdt-pin-comment-input') {
      ev.preventDefault();
      root.querySelector<HTMLButtonElement>('[data-save-pin]')?.click();
    } else if (ev.key === 'Enter' && t?.id === 'gdt-custom-screen-name') {
      ev.preventDefault();
      root.querySelector<HTMLButtonElement>('[data-add-custom-screen]')?.click();
    } else if (ev.key === 'Escape') {
      if (state.aiModalOpen) {
        state.aiModalOpen = false;
        render();
      } else if (state.exportModalOpen) {
        state.exportModalOpen = false;
        render();
      } else if (state.pendingPinCoords) {
        state.pendingPinCoords = null;
        render();
      }
    } else if (
      ev.key === ' ' &&
      !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) &&
      state.stage === 4
    ) {
      if (clock.getState().recipe) {
        ev.preventDefault();
        clock.togglePlay();
        render();
      }
    }
  });
}
