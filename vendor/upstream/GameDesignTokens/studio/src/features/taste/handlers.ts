/**
 * @gdt/studio — Stage 01: AI-Native Concept & Draft Exploration Handlers
 */

import {
  keepScreenTokens,
  materializeDraftSelectionToProject,
  pillarsToDesignTaste,
  resolveMixedDraftPillars,
  synthesizeConceptDrafts,
} from '@gdt/core';
import {
  CORE_TOKEN_PILLARS,
  DEFAULT_VIBE_MACROS,
  type ConceptReferenceImage,
  type CoreTokenPillarId,
  type ProjectCompositionSpec,
  type ReferenceImageIntent,
} from '@gdt/schema';
import type { StudioContext } from '../../app/context.js';
import { goToStage } from '../../app/go-to-stage.js';
import {
  getActiveCliInfo,
  getCliShortLabel,
  runAiTask,
} from '../../app/ai-client.js';
import {
  markOnboardingCompleted,
  saveDraftSession,
  uploadReferenceImage,
} from '../../workspace-sync.js';
import { analyzeReferenceImageFile } from './image-palette.js';
import { applyAuthoredDesign, buildDesignBase, listDesignSources } from './authored-design.js';

function selectWholeDraft(context: StudioContext, draftId: string): void {
  const { state } = context;
  state.draftSession.activeDraftId = draftId;
  for (const pillar of CORE_TOKEN_PILLARS) {
    state.draftSession.pillarSelection[pillar.id] = draftId;
  }
}

async function generateRound(context: StudioContext, feedbackNote?: string): Promise<void> {
  const { state, playSfx, render, showToast } = context;
  if (state.aiBusyLabel) return;

  const session = state.draftSession;
  const nextRound = session.round + 1;
  const pinnedDrafts = session.drafts.filter((d) => session.pinnedDraftIds.includes(d.id));

  const trimmedFb = feedbackNote?.trim() ?? '';
  if (trimmedFb) {
    session.feedbackHistory.push({
      id: `fb-${Date.now()}`,
      round: nextRound,
      note: trimmedFb,
      pinnedDraftIds: [...session.pinnedDraftIds],
      createdAt: new Date().toISOString(),
    });
  }

  const promptToUse =
    session.prompt.trim() ||
    (session.references.length > 0 ? '첨부한 참고 이미지를 분석해 게임 UI 시안을 구성해 주세요.' : '');
  if (!promptToUse) {
    showToast('원하는 게임 UI 방향을 입력하거나 참고 이미지를 첨부해 주세요.');
    document.getElementById('gdt-concept-chat-input')?.focus();
    return;
  }
  if (!session.prompt.trim()) {
    session.prompt = promptToUse;
  }

  // Path B: External Agent via MCP
  if (state.aiMode === 'mcp') {
    session.aiStatus = {
      mode: 'mcp-agent',
      pendingRequest: true,
      lastMessage: trimmedFb
        ? `외부 MCP 에이전트의 Round ${nextRound} 피드백 반영을 대기 중입니다.`
        : `외부 MCP 에이전트의 Round ${nextRound} 시안 제출을 대기 중입니다.`,
    };
    state.draftFeedbackInput = '';
    await saveDraftSession(state.localMode, session);
    const mcpPrompt = trimmedFb
      ? `Game Design Tokens MCP의 get_draft_session으로 최신 컨셉 브리프·레퍼런스·피드백("${trimmedFb}")과 핀 고정 시안을 확인한 뒤, 게임 UI 시안을 만들어 submit_concept_drafts로 제출해줘.`
      : `Game Design Tokens MCP의 get_draft_session으로 컨셉 브리프("${promptToUse}")와 레퍼런스 이미지를 확인한 뒤, 게임 UI 시안을 만들어 submit_concept_drafts로 제출해줘.`;
    try {
      await navigator.clipboard.writeText(mcpPrompt);
    } catch {
      // Ignore clipboard failure
    }
    playSfx('ui.press');
    render();
    showToast('브리프를 저장하고 외부 에이전트 요청 문구를 복사했습니다. 채팅에 붙여넣으세요.');
    return;
  }

  // Path A: Built-in Local AI CLI
  if (state.aiMode === 'cli') {
    const activeCli = getActiveCliInfo(state.aiStatus, state.selectedCli);
    if (!activeCli) {
      state.aiModalOpen = true;
      render();
      showToast('설치된 로컬 AI CLI가 감지되지 않았습니다. MCP 또는 오프라인 엔진을 선택해 주세요.');
      return;
    }

    const cliLabel = getCliShortLabel(activeCli.id);
    session.aiStatus = {
      mode: 'mcp-agent',
      pendingRequest: true,
      lastMessage: `${cliLabel}가 Round ${nextRound} 축약 시안을 생성 중입니다...`,
    };
    state.aiBusyLabel = trimmedFb
      ? `${cliLabel}가 피드백을 반영해 새 시안을 생성 중...`
      : `${cliLabel}가 시안을 생성 중...`;
    await saveDraftSession(state.localMode, session);
    playSfx('ui.press');
    render();

    const res = await runAiTask({
      cliId: activeCli.id,
      task: 'drafts',
      payload: {
        prompt: promptToUse,
        references: session.references,
        feedback: trimmedFb || undefined,
        pinnedDrafts,
        styleContract: session.styleContract,
        round: nextRound,
      },
    });

    state.aiBusyLabel = null;
    if (res.ok && res.drafts && res.drafts.length > 0) {
      session.round = nextRound;
      session.drafts = res.drafts;
      if (res.styleContract) {
        session.styleContract = res.styleContract;
      }
      session.pinnedDraftIds = [];
      session.aiStatus = {
        mode: 'mcp-agent',
        pendingRequest: false,
        lastMessage: trimmedFb
          ? `${cliLabel}가 피드백을 반영한 Round ${nextRound} 시안 ${res.drafts.length}종을 생성했습니다.`
          : `${cliLabel}가 Round ${nextRound} 시안 ${res.drafts.length}종을 생성했습니다.`,
      };
      selectWholeDraft(context, res.drafts[0]!.id);
      state.draftFeedbackInput = '';
      state.showMixedDraftPreview = false;
      await saveDraftSession(state.localMode, session);
      playSfx('ui.press');
      render();
      const secs = res.durationMs ? ` (${(res.durationMs / 1000).toFixed(1)}초)` : '';
      const warning = res.warnings?.length ? ` 확인 필요: ${res.warnings.join(' / ')}` : '';
      showToast(`${cliLabel}가 Round ${nextRound} 시안 ${res.drafts.length}종을 생성했습니다${secs}.${warning}`);
    } else if (!res.canceled) {
      session.aiStatus = {
        mode: 'mcp-agent',
        pendingRequest: false,
        lastMessage: res.error || `${cliLabel} 실행에 실패했습니다.`,
      };
      render();
      showToast(`${cliLabel} 오류: ${res.error || '시안 생성 실패'}`);
    }
    return;
  }

  // Offline built-in synthesizer
  const drafts = synthesizeConceptDrafts({
    prompt: promptToUse,
    references: session.references,
    feedback: trimmedFb || undefined,
    pinnedDrafts,
    round: nextRound,
  });

  session.round = nextRound;
  session.drafts = drafts;
  session.pinnedDraftIds = [];
  session.aiStatus = {
    mode: 'local-engine',
    pendingRequest: false,
    lastMessage: trimmedFb
      ? `Round ${nextRound}: 피드백을 반영해 시안 ${drafts.length}개를 갱신했습니다.`
      : `Round ${nextRound}: 컨셉 기반 시안 ${drafts.length}개를 생성했습니다.`,
  };
  if (drafts[0]) {
    selectWholeDraft(context, drafts[0].id);
  }
  state.draftFeedbackInput = '';
  state.showMixedDraftPreview = false;

  void saveDraftSession(state.localMode, session);
  playSfx('ui.press');
  render();
  showToast(trimmedFb ? `피드백을 반영한 Round ${nextRound} 시안을 생성했습니다.` : `Round ${nextRound} 축약 시안 ${drafts.length}종을 생성했습니다.`);
}

/** The tokens and parts are there, so the next thing to do is to choose screens */
function finishMaterialize(context: StudioContext): void {
  context.state.hasCompletedTasteOnce = true;
  context.state.screenPickerOpen = true;
  markOnboardingCompleted();
  context.recomputeAndPersist();
  goToStage(context, 4);
}

async function materializeSelection(context: StudioContext): Promise<void> {
  const { state, playSfx, render, showToast } = context;
  if (state.aiBusyLabel) return;
  const session = state.draftSession;
  if (session.drafts.length === 0) return;

  const mixedPillars = resolveMixedDraftPillars(session.drafts, session.pillarSelection);
  const activeDraftId = session.activeDraftId ?? session.pillarSelection.shape ?? session.drafts[0]?.id;
  const activeDraft = session.drafts.find((d) => d.id === activeDraftId) ?? session.drafts[0];
  const conceptStyleReference =
    activeDraft?.previewHtml && activeDraft?.previewCss
      ? {
          draftId: activeDraft.id,
          title: activeDraft.title,
          branchTag: activeDraft.branchTag,
          rationale: activeDraft.rationale,
          ...(session.prompt ? { prompt: session.prompt } : {}),
          previewHtml: activeDraft.previewHtml,
          previewCss: activeDraft.previewCss,
          ...(activeDraft.fontImports ? { fontImports: activeDraft.fontImports } : {}),
          ...(session.styleContract ? { styleContract: session.styleContract } : {}),
        }
      : state.project.conceptStyleReference;

  if (state.aiMode === 'cli' && mixedPillars) {
    const activeCli = getActiveCliInfo(state.aiStatus, state.selectedCli);
    if (activeCli) {
      const before = structuredClone(state.project);
      const workspace = state.workspaceDir;
      const baseProject = keepScreenTokens(state.registry, before, buildDesignBase(before, session, conceptStyleReference));
      const cliLabel = getCliShortLabel(activeCli.id);
      state.aiBusyLabel = `${cliLabel}가 확정한 시안으로 토큰과 부품을 만드는 중...`;
      playSfx('ui.press');
      render();

      const res = await runAiTask({
        cliId: activeCli.id,
        task: 'materialize',
        payload: {
          prompt: session.prompt,
          mixedPillars,
          conceptStyleReference,
          baseProject,
          currentParts: before.authoredDesign?.parts,
          sources: listDesignSources(session, activeDraft),
        },
      });

      state.aiBusyLabel = null;
      if (state.workspaceDir !== workspace) {
        render();
        showToast('작업 폴더가 바뀌어 이전 폴더의 AI 결과를 적용하지 않았습니다.');
        return;
      }
      if (res.ok && res.authoredDesign) {
        const redesigned = applyAuthoredDesign(state.project, before, baseProject, res.authoredDesign);
        state.project = keepScreenTokens(state.registry, state.project, redesigned);
        state.pg.partSource = 'authored';
        finishMaterialize(context);
        session.aiStatus = { mode: 'ai-cli', pendingRequest: false, lastMessage: res.summary };
        await saveDraftSession(state.localMode, session);
        const keptCount = Object.keys(state.project.tokenOverrides ?? {}).length;
        const replacedCount = before.authoredDesign ? 0 : Object.keys(before.tokenOverrides ?? {}).length;
        showToast(
          [
            `${cliLabel}가 시안으로 토큰과 부품을 만들었습니다.`,
            keptCount > 0 ? `직접 고친 토큰 ${keptCount}개는 유지했습니다.` : '',
            replacedCount > 0 ? `이전에 저장된 토큰 값 ${replacedCount}개는 새 디자인으로 바뀌었습니다.` : '',
            res.warnings?.length ? `확인 필요: ${res.warnings.join(' / ')}` : '',
          ]
            .filter(Boolean)
            .join(' ')
        );
        return;
      }
      if (res.ok && res.pillars) {
        const { authoredDesign, ...rest } = state.project;
        state.project = keepScreenTokens(state.registry, state.project, {
          ...rest,
          taste: pillarsToDesignTaste(res.pillars, state.project.taste),
          vibeMacros: { ...DEFAULT_VIBE_MACROS },
          ...(conceptStyleReference ? { conceptStyleReference } : {}),
          tokenOverrides: res.tokenOverrides ?? {},
        });
        finishMaterialize(context);
        session.aiStatus = {
          mode: 'mcp-agent',
          pendingRequest: false,
          lastMessage: res.summary || `${cliLabel}가 5대 핵심 필라 디자인 토큰 구체화를 완료했습니다.`,
        };
        await saveDraftSession(state.localMode, session);
        playSfx('ui.press');
        render();
        const secs = res.durationMs ? ` (${(res.durationMs / 1000).toFixed(1)}초)` : '';
        showToast(`${cliLabel}가 토큰을 만들었습니다${secs}.`);
        return;
      }

      if (!res.canceled) {
        render();
        showToast(`${cliLabel} 구체화 오류: ${res.error || '토큰 생성 실패'}`);
      }
      return;
    }
  }

  // Deterministic immediate materialization (offline engine or quick baseline in MCP mode)
  const redesigned = materializeDraftSelectionToProject(
    state.project,
    session.drafts,
    session.pillarSelection,
    session.prompt,
    session.styleContract
  );
  state.project = keepScreenTokens(state.registry, state.project, redesigned);
  finishMaterialize(context);
  void saveDraftSession(state.localMode, session);
  showToast('선택한 시안으로 토큰과 부품을 만들었습니다.');
}

export const MAX_REFERENCES = 4;

async function addReferenceFiles(context: StudioContext, files: FileList | File[]): Promise<void> {
  const { state, render, showToast } = context;
  const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
  if (!list.length) return;

  const remaining = Math.max(0, MAX_REFERENCES - state.draftSession.references.length);
  if (remaining === 0) {
    showToast(`레퍼런스 이미지는 최대 ${MAX_REFERENCES}장까지 추가할 수 있습니다.`);
    return;
  }

  for (const file of list.slice(0, remaining)) {
    try {
      const analyzed = await analyzeReferenceImageFile(file);
      const id = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const safeExt = file.name.toLowerCase().endsWith('.jpg') || file.name.toLowerCase().endsWith('.jpeg')
        ? '.png'
        : '.png';
      const uploadName = `${id}${safeExt}`;
      const uploaded = await uploadReferenceImage(state.localMode, uploadName, analyzed.dataUrl);

      const ref: ConceptReferenceImage = {
        id,
        name: file.name || `reference-${state.draftSession.references.length + 1}.png`,
        workspacePath: uploaded.workspacePath,
        previewUrl: uploaded.previewUrl,
        intent: 'all',
        extractedHexes: analyzed.extractedHexes,
        extractedOklch: analyzed.extractedOklch,
        luminance: analyzed.luminance,
      };
      state.draftSession.references.push(ref);
    } catch {
      showToast(`이미지를 읽을 수 없습니다: ${file.name}`);
    }
  }

  void saveDraftSession(state.localMode, state.draftSession);
  render();
  showToast('레퍼런스 이미지에서 색감·명도를 추출했습니다.');
}

export function handleConceptClick(context: StudioContext, btn: HTMLElement): boolean {
  const { state, playSfx, render, showToast } = context;
  const session = state.draftSession;

  // Toggle expandable conversation history drawer above bottom composer
  if (btn.dataset.toggleChatHistory) {
    state.chatHistoryOpen = !state.chatHistoryOpen;
    playSfx('ui.tabSwitch');
    render();
    return true;
  }

  // Reset conversation and start a fresh topic
  if (btn.dataset.resetConceptChat) {
    session.round = 0;
    session.drafts = [];
    session.pinnedDraftIds = [];
    session.pillarSelection = {};
    session.styleContract = undefined;
    session.feedbackHistory = [];
    session.prompt = '';
    state.draftFeedbackInput = '';
    state.showMixedDraftPreview = false;
    state.chatHistoryOpen = false;
    void saveDraftSession(state.localMode, session);
    playSfx('ui.tabSwitch');
    render();
    document.getElementById('gdt-concept-chat-input')?.focus();
    return true;
  }

  // Cycle attached image reference intent pill
  if (btn.dataset.cycleRefIntent) {
    const ref = session.references.find((r) => r.id === btn.dataset.cycleRefIntent);
    if (ref) {
      const order: ReferenceImageIntent[] = ['all', 'color', 'structure', 'typography', 'mood'];
      const idx = order.indexOf(ref.intent);
      ref.intent = order[(idx + 1) % order.length]!;
      void saveDraftSession(state.localMode, session);
      playSfx('ui.hover', false);
      render();
    }
    return true;
  }

  if (btn.dataset.refRemove) {
    const id = btn.dataset.refRemove;
    session.references = session.references.filter((r) => r.id !== id);
    void saveDraftSession(state.localMode, session);
    render();
    return true;
  }

  // Unified Chat Send button (first message generates Round 1; subsequent messages refine)
  if (btn.dataset.chatSend || btn.dataset.generateDrafts) {
    if (state.aiMode === 'cli' && !getActiveCliInfo(state.aiStatus, state.selectedCli)) {
      state.aiMode = 'local-engine';
      showToast('설치된 AI가 없어 [바로 체험 모드]로 시안을 생성합니다. 상단 AI 버튼에서 1분 설치 가이드를 볼 수 있어요.');
    }
    if (session.drafts.length > 0) {
      const note = state.draftFeedbackInput.trim();
      if (!note && session.pinnedDraftIds.length === 0) {
        showToast('수정하고 싶은 방향을 채팅으로 입력하거나 기준 시안을 고정해 주세요.');
        document.getElementById('gdt-concept-chat-input')?.focus();
        return true;
      }
      void generateRound(context, note || '고정한 기준 시안을 중심으로 변형');
    } else {
      void generateRound(context);
    }
    return true;
  }

  if (btn.dataset.refineDrafts) {
    const note = state.draftFeedbackInput.trim();
    if (!note && session.pinnedDraftIds.length === 0) {
      showToast('피드백을 입력하거나 기준 시안을 고정해 주세요.');
      return true;
    }
    void generateRound(context, note || '고정한 기준 시안을 중심으로 변형');
    return true;
  }

  if (btn.dataset.draftPin) {
    const id = btn.dataset.draftPin;
    const exists = session.pinnedDraftIds.includes(id);
    session.pinnedDraftIds = exists
      ? session.pinnedDraftIds.filter((x) => x !== id)
      : [...session.pinnedDraftIds, id];
    void saveDraftSession(state.localMode, session);
    playSfx('ui.hover', false);
    render();
    return true;
  }

  if (btn.dataset.draftSelectAll) {
    selectWholeDraft(context, btn.dataset.draftSelectAll);
    void saveDraftSession(state.localMode, session);
    playSfx('ui.hover', false);
    render();
    return true;
  }

  if (btn.dataset.draftZoom) {
    selectWholeDraft(context, btn.dataset.draftZoom);
    state.showMixedDraftPreview = true;
    void saveDraftSession(state.localMode, session);
    playSfx('ui.tabSwitch');
    render();
    return true;
  }

  if (btn.dataset.pickPillar && btn.dataset.pickDraft) {
    const pillar = btn.dataset.pickPillar as CoreTokenPillarId;
    const draftId = btn.dataset.pickDraft;
    session.pillarSelection[pillar] = draftId;
    void saveDraftSession(state.localMode, session);
    playSfx('ui.hover', false);
    render();
    return true;
  }

  if (btn.dataset.toggleMixedPreview) {
    state.showMixedDraftPreview = !state.showMixedDraftPreview;
    playSfx('ui.tabSwitch');
    render();
    return true;
  }

  if (btn.dataset.copyMcpMaterialize) {
    void saveDraftSession(state.localMode, session).then(async () => {
      const prompt = `Game Design Tokens MCP의 get_draft_session으로 확정된 5대 필라 조합(pillarSelection)을 읽고, 02 디자인 토큰과 03 컴포넌트 랩에 완성도 높게 쓰일 수 있도록 세밀한 토큰을 정리해 materialize_draft_tokens로 gdt.project.json에 반영해줘.`;
      try {
        await navigator.clipboard.writeText(prompt);
      } catch {
        // Ignore clipboard failure
      }
      playSfx('ui.press');
      showToast('외부 AI 토큰 구체화 요청 문구를 복사했습니다.');
    });
    return true;
  }

  if (btn.dataset.confirmDraft) {
    void materializeSelection(context);
    return true;
  }

  return false;
}

export function handleConceptInput(
  context: StudioContext,
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  isLiveInput: boolean
): boolean {
  const { state, render } = context;

  if (el.id === 'gdt-concept-chat-input') {
    if (state.draftSession.drafts.length > 0) {
      state.draftFeedbackInput = el.value;
    } else {
      state.draftSession.prompt = el.value;
      if (!isLiveInput) {
        void saveDraftSession(state.localMode, state.draftSession);
      }
    }
    return true;
  }

  if (el.id === 'gdt-concept-prompt') {
    state.draftSession.prompt = el.value;
    if (!isLiveInput) {
      void saveDraftSession(state.localMode, state.draftSession);
    }
    return true;
  }

  if (el.id === 'gdt-draft-feedback') {
    state.draftFeedbackInput = el.value;
    return true;
  }

  if (el.id === 'gdt-ref-file-input' && el instanceof HTMLInputElement && el.files?.length) {
    void addReferenceFiles(context, el.files);
    el.value = '';
    return true;
  }

  if (el.dataset.refIntent && !isLiveInput) {
    const ref = state.draftSession.references.find((r) => r.id === el.dataset.refIntent);
    if (ref) {
      ref.intent = el.value as ReferenceImageIntent;
      void saveDraftSession(state.localMode, state.draftSession);
      render();
    }
    return true;
  }

  return false;
}

export function bindConceptInteractions(context: StudioContext): void {
  const { root, state, showToast } = context;

  // Enter-to-send inside chat composer (Shift+Enter inserts newline)
  root.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target || target.id !== 'gdt-concept-chat-input') return;
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      if (state.aiBusyLabel) return;
      if (state.aiMode === 'cli' && !getActiveCliInfo(state.aiStatus, state.selectedCli)) {
        state.aiMode = 'local-engine';
        showToast('설치된 AI가 없어 [바로 체험 모드]로 시안을 생성합니다.');
      }
      if (state.draftSession.drafts.length > 0) {
        const note = state.draftFeedbackInput.trim();
        if (!note && state.draftSession.pinnedDraftIds.length === 0) return;
        void generateRound(context, note || '고정한 기준 시안을 중심으로 변형');
      } else {
        void generateRound(context);
      }
    }
  });

  root.addEventListener('dragover', (ev) => {
    const dz = (ev.target as HTMLElement | null)?.closest('#gdt-ref-dropzone');
    if (!dz) return;
    ev.preventDefault();
    dz.classList.add('is-dragover');
  });

  root.addEventListener('dragleave', (ev) => {
    const dz = (ev.target as HTMLElement | null)?.closest('#gdt-ref-dropzone');
    if (!dz) return;
    dz.classList.remove('is-dragover');
  });

  root.addEventListener('drop', (ev) => {
    const dz = (ev.target as HTMLElement | null)?.closest('#gdt-ref-dropzone');
    if (!dz) return;
    ev.preventDefault();
    dz.classList.remove('is-dragover');
    const files = ev.dataTransfer?.files;
    if (files?.length) {
      void addReferenceFiles(context, files);
    }
  });

  window.addEventListener('paste', (ev) => {
    if (state.stage !== 1) return;
    const items = ev.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      ev.preventDefault();
      void addReferenceFiles(context, imageFiles);
    }
  });

  // Keep every 640x400 sandboxed concept specimen iframe crisply fitted to its 16:10 stage container
  let rafId = 0;
  const syncSpecimenScales = (): void => {
    rafId = 0;
    const stages = root.querySelectorAll<HTMLElement>('[data-specimen-stage]');
    for (const stage of stages) {
      const iframe = stage.querySelector<HTMLIFrameElement>('.gdt-specimen-iframe');
      if (!iframe) continue;
      const w = stage.clientWidth;
      if (w > 0) {
        const scale = w / 640;
        iframe.style.transform = `scale(${scale.toFixed(4)})`;
      }
    }
  };
  const scheduleScaleSync = (): void => {
    if (!rafId) rafId = window.requestAnimationFrame(syncSpecimenScales);
  };

  window.addEventListener('resize', scheduleScaleSync);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(scheduleScaleSync);
    ro.observe(root);
  }
  if (typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(scheduleScaleSync);
    mo.observe(root, { childList: true, subtree: true });
  }
  scheduleScaleSync();
}
