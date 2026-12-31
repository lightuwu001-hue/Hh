import {
  DEFAULT_REGISTRY,
  addFeedbackItem,
  createCustomPlannedScreen,
  createPlannedScreenFromCatalog,
  findCatalogScreen,
  formatFeedbackForAgent,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
  promoteCssAnimationsToTokens,
  resolveScreenState,
  syncProjectPlannedScreens,
  updateFeedbackComment,
} from '@gdt/core';
import type {
  FeedbackTemporalTarget,
  GdtRegistry,
  ProjectCompositionSpec,
  ScreenCatalogCategoryId,
  ScreenLayer,
} from '@gdt/schema';
import { PREVIEW_BACKGROUND_LABELS, type PreviewBackground } from './metadata.js';
import { findScreenNodeById, renderCatalogGridHtml } from './view.js';
import {
  clearIframeNodeCache,
  describeScreenNode,
  getDomNodeBoundTokenRefs,
  getIframeNodeInfo,
  getScreenIframe,
  getScreenNodeLabel,
  postToScreenIframe,
  renderIframeHoverBox,
  syncFeedbackOverlays,
  syncIframeState,
  updateIframeNodeCache,
  updateLiveAnimBarDom,
  upsertIframeNodeCache,
  type IframeNodeInfo,
} from './viewport.js';
import type { StudioContext } from '../../app/context.js';
import type { LiveAnimSnapshot, StageCaptureMode } from '../../app/state.js';
import { makeOneScreen, makePendingScreens } from './make-queue.js';
import { keepOutsideScreen, runScreenTask } from './screen-run.js';
import { fixScreenRawValues } from './screen-raw-values.js';
import { getScreenBaseVersion, saveCustomScreenArtifact } from '../../workspace-sync.js';
import { attachBeforePicture } from '../feedback/capture-client.js';
import { deleteMemo } from '../feedback/handlers.js';

const SMART_NAV_KEYWORDS: ReadonlyArray<{ keywords: string[]; screenIds: string[] }> = [
  { keywords: ['설정', '환경설정', '옵션', 'option', 'setting'], screenIds: ['settings-options', 'settings', 'options'] },
  { keywords: ['메인', '타이틀', '돌아가기', '뒤로', '나가기', '메뉴', 'main', 'title', 'back'], screenIds: ['main-menu', 'title-screen'] },
  { keywords: ['인벤토리', '가방', '장비', '아이템', 'inventory', 'bag'], screenIds: ['inventory-bag', 'inventory', 'character-equipment'] },
  { keywords: ['상점', '샵', '구매', 'shop', 'store'], screenIds: ['shop-store', 'shop'] },
  { keywords: ['퀘스트', '미션', '임무', 'quest', 'mission'], screenIds: ['quest-log', 'quests'] },
  { keywords: ['지도', '월드맵', '맵', 'map'], screenIds: ['world-map', 'map'] },
  { keywords: ['스킬', '특성', 'skill'], screenIds: ['skill-tree', 'skills'] },
  { keywords: ['시작', '계속', '여정', '플레이', 'play', 'start', 'continue'], screenIds: ['in-game-hud', 'main-menu'] },
];

function findSmartTargetScreenId(
  label: string,
  currentScreenId: string,
  registry: GdtRegistry,
  project: ProjectCompositionSpec
): string | null {
  const norm = label.trim().toLowerCase();
  if (!norm) return null;
  const planned = getProjectPlannedScreens(project, registry);

  // 1. Direct name match against authored planned screens
  for (const plan of planned) {
    if (plan.id === currentScreenId || !registry.screens[plan.id]) continue;
    const pname = plan.name.trim().toLowerCase();
    if (pname && (norm.includes(pname) || pname.includes(norm))) {
      return plan.id;
    }
  }

  // 2. Common UI navigation keyword match
  for (const rule of SMART_NAV_KEYWORDS) {
    if (rule.keywords.some((kw) => norm.includes(kw))) {
      for (const candidateId of rule.screenIds) {
        if (candidateId !== currentScreenId && registry.screens[candidateId]) {
          return candidateId;
        }
      }
    }
  }
  return null;
}

function collectNodeAncestorChain(hitNodeEl: HTMLElement): string[] {
  const chain: string[] = [];
  let cur: HTMLElement | null = hitNodeEl;
  while (cur) {
    const nid = cur.dataset.nodeId;
    if (nid && !chain.includes(nid)) {
      chain.push(nid);
    }
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent || parent.id === 'gdt-screen-dom-mount') break;
    cur = parent.closest<HTMLElement>('[data-node-id]');
  }
  return chain;
}

function stepFeedbackToParent(context: StudioContext): void {
  const { state, playSfx, render } = context;
  if (!state.pinMode || state.feedbackPassthrough) return;
  const curId = state.selectedFeedbackNodeId;
  if (!curId || curId === '__screen__' || curId === '__region__') return;

  const chain = state.selectedFeedbackNodeChain;
  const idx = chain.indexOf(curId);
  let nextId = '__screen__';
  if (idx >= 0 && idx + 1 < chain.length) {
    nextId = chain[idx + 1]!;
  } else {
    const cachedParent = getIframeNodeInfo(curId)?.parentNodeId;
    if (cachedParent && cachedParent !== curId) {
      nextId = cachedParent;
    }
  }

  state.selectedFeedbackNodeId = nextId;
  state.selectedFeedbackRegion = null;
  state.stageTargetNodeId = nextId === '__screen__' ? undefined : nextId;
  state.feedbackPopoverOpen = true;
  playSfx('ui.tabSwitch');
  render();
  const textarea = document.getElementById('gdt-fb-comment-input') as HTMLTextAreaElement | null;
  textarea?.focus();
}

function saveEditFeedbackItem(context: StudioContext, itemId: string): void {
  const { state, playSfx, recomputeAndPersist, render } = context;
  const input = document.getElementById('gdt-fb-edit-input') as HTMLInputElement | null;
  const nextComment = (input?.value ?? state.editingFeedbackDraft).trim();
  if (!nextComment) {
    state.editingFeedbackItemId = null;
    state.editingFeedbackDraft = '';
    render();
    return;
  }
  updateFeedbackComment(state.feedback, itemId, nextComment);
  state.editingFeedbackItemId = null;
  state.editingFeedbackDraft = '';
  recomputeAndPersist();
  playSfx('ui.press');
  render();
}

export function placeFeedbackPin(
  context: StudioContext,
  target: HTMLElement,
  _ev: MouseEvent
): boolean {
  const { state, playSfx, render } = context;
  const stageOuter = target.closest<HTMLElement>('#gdt-screen-stage-outer');
  const planned = getProjectPlannedScreens(state.project, state.registry);
  const activeId = state.activeScreenId ?? planned[0]?.id ?? null;

  if (
    state.stage === 4 &&
    state.pinMode &&
    !state.feedbackPassthrough &&
    !state.screenPickerOpen &&
    activeId &&
    stageOuter &&
    !target.closest('#gdt-fb-floating-popover') &&
    !target.closest('[data-jump-fb-item]')
  ) {
    if (getScreenIframe()) return false;
    state.activeScreenId = activeId;
    const hitNodeEl = target.closest<HTMLElement>('[data-node-id]');
    if (hitNodeEl?.dataset.nodeId) {
      const nodeId = hitNodeEl.dataset.nodeId;
      state.selectedFeedbackNodeId = nodeId;
      state.selectedFeedbackNodeChain = collectNodeAncestorChain(hitNodeEl);
      state.stageTargetNodeId = nodeId;
    } else {
      state.selectedFeedbackNodeId = '__screen__';
      state.selectedFeedbackNodeChain = [];
      state.stageTargetNodeId = undefined;
    }
    state.selectedFeedbackRegion = null;
    state.feedbackPopoverOpen = true;
    state.editingFeedbackItemId = null;
    playSfx('ui.press');
    render();
    const textarea = document.getElementById('gdt-fb-comment-input') as HTMLTextAreaElement | null;
    textarea?.focus();
    return true;
  }
  return false;
}

function saveComponentFeedback(context: StudioContext): void {
  const { state, clock, playSfx, showToast, recomputeAndPersist, render } = context;
  const textarea = document.getElementById('gdt-fb-comment-input') as HTMLTextAreaElement | null;
  const rawComment = (textarea?.value ?? state.feedbackCommentDraft).trim();
  const screenId =
    state.activeScreenId ?? getProjectPlannedScreens(state.project, state.registry)[0]?.id ?? null;

  if (!rawComment || !screenId) {
    showToast('수정할 내용을 입력해 주세요.');
    textarea?.focus();
    return;
  }

  state.activeScreenId = screenId;
  const isAuthored = Boolean(state.registry.screens[screenId]);
  const region = state.selectedFeedbackRegion;
  const selectedId =
    !region &&
    state.selectedFeedbackNodeId &&
    state.selectedFeedbackNodeId !== '__screen__' &&
    state.selectedFeedbackNodeId !== '__region__'
      ? state.selectedFeedbackNodeId
      : null;

  // Compute target bounds and background metadata for AI precision (never shown as code IDs in UI)
  let x = 960;
  let y = 540;
  let width: number | undefined;
  let height: number | undefined;
  let primaryNodeKind: string | undefined;
  let primaryNodePath: string | undefined = region ? '지정 영역' : '화면 전체';
  let cssSelector: string | undefined;
  let elementTag: string | undefined;
  let computedStyleHint: string | undefined;
  let hitNodeIds: string[] = [];

  if (region) {
    x = Math.round(((region.left + region.width / 2) / 1600) * 1920);
    y = Math.round(((region.top + region.height / 2) / 900) * 1080);
    width = Math.round((region.width / 1600) * 1920);
    height = Math.round((region.height / 900) * 1080);
    primaryNodeKind = 'Region';
    primaryNodePath = '지정 영역';
    hitNodeIds = region.hitNodeIds.slice(0, 8);
  } else if (isAuthored && selectedId) {
    hitNodeIds = [selectedId];
    const resolved = resolveScreenState(state.registry, screenId, state.activeActId, 'standard');
    const specNode = findScreenNodeById(resolved.root, selectedId);
    const cachedInfo = getIframeNodeInfo(selectedId);
    const outer = document.getElementById('gdt-screen-stage-outer');
    const targetEl = outer?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(selectedId)}"]`);

    if (specNode) {
      primaryNodeKind = specNode.kind;
      primaryNodePath = describeScreenNode(specNode, selectedId);
    } else if (cachedInfo) {
      primaryNodeKind = cachedInfo.kind || undefined;
      primaryNodePath = describeScreenNode(null, selectedId);
    } else if (targetEl) {
      primaryNodeKind = targetEl.dataset.nodeKind || undefined;
      primaryNodePath = describeScreenNode(null, selectedId);
    }

    if (cachedInfo) {
      cssSelector = cachedInfo.selector || undefined;
      elementTag = cachedInfo.tag || undefined;
      computedStyleHint = cachedInfo.computedStyleHint || undefined;
    }

    if (cachedInfo?.rect) {
      x = Math.round(((cachedInfo.rect.left + cachedInfo.rect.width / 2) / 1600) * 1920);
      y = Math.round(((cachedInfo.rect.top + cachedInfo.rect.height / 2) / 900) * 1080);
      width = Math.round((cachedInfo.rect.width / 1600) * 1920);
      height = Math.round((cachedInfo.rect.height / 900) * 1080);
    } else if (outer && targetEl) {
      const oRect = outer.getBoundingClientRect();
      const tRect = targetEl.getBoundingClientRect();
      if (oRect.width > 20 && oRect.height > 20) {
        x = Math.round(((tRect.left + tRect.width / 2 - oRect.left) / oRect.width) * 1920);
        y = Math.round(((tRect.top + tRect.height / 2 - oRect.top) / oRect.height) * 1080);
        width = Math.round((tRect.width / oRect.width) * 1920);
        height = Math.round((tRect.height / oRect.height) * 1080);
      }
    }
  }

  // Optional motion timestamp capture (only when user enabled timeline / timestamp capture)
  let temporal: FeedbackTemporalTarget | undefined;
  const authoredForScreen = state.registry.screens[screenId];
  const isCustomHtmlScreen = Boolean(
    authoredForScreen?.customHtml && authoredForScreen.customHtml.trim().length > 0
  );
  if (isAuthored && state.attachChoreoSnapshot) {
    if (isCustomHtmlScreen && state.stageCaptureMode === 'live' && state.liveAnimSnapshot) {
      const snap = state.liveAnimSnapshot;
      const totalMs = Math.max(100, snap.maxDurationMs || 1000);
      const frozenMs = Math.round(snap.currentTimeMs || 0);
      const progress = totalMs > 0 ? frozenMs / totalMs : 0;
      const inferredPhase =
        progress < 0.25 ? 'anticipation' : progress < 0.55 ? 'impact' : 'followThrough';
      temporal = {
        frozenAtMs: frozenMs,
        totalDurationMs: totalMs,
        seed: 1,
        recipeId: `in-screen:${snap.activeName || 'animation'}`,
        phase: inferredPhase,
        activeTracksAtMoment: snap.animations.slice(0, 4).map((a) => ({
          trackId: a.name,
          label: `${a.name}${a.targetLabel ? ` (${a.targetLabel})` : ''}`,
          kind: 'pose',
          phase: inferredPhase,
        })),
      };
    } else {
      const cs = clock.getState();
      const rec = cs.recipe ?? state.registry.recipes[state.stageRecipeId];
      const totalMs = cs.totalDurationMs || 800;
      const progress = totalMs > 0 ? cs.currentTimeMs / totalMs : 0;
      const inferredPhase =
        progress < 0.2
          ? 'anticipation'
          : progress < 0.4
            ? 'impact'
            : progress < 0.55
              ? 'hitstop'
              : 'followThrough';
      temporal = {
        frozenAtMs: Math.round(cs.currentTimeMs),
        totalDurationMs: totalMs,
        seed: 1,
        recipeId: rec?.id ?? state.stageRecipeId,
        phase: inferredPhase,
        activeTracksAtMoment: (rec?.tracks ?? []).slice(0, 4).map((trk) => ({
          trackId: trk.id,
          label: trk.label ?? trk.id,
          kind: trk.kind,
          phase: inferredPhase,
        })),
      };
    }
  }

  const created = addFeedbackItem(state.feedback, state.registry, state.ds, {
    screenId,
    actId: state.activeActId ?? 'default',
    fixtureVariant: 'standard',
    scope: temporal ? 'timeline_span' : region ? 'region' : selectedId ? 'node' : 'screen',
    spatial: {
      kind: width && height ? 'box' : 'point',
      x,
      y,
      width,
      height,
      hitNodeIds,
      primaryNodeKind,
      primaryNodePath,
      cssSelector,
      elementTag,
      computedStyleHint,
    },
    temporal,
    comment: rawComment,
  });

  if (selectedId) {
    const domTokenRefs = getDomNodeBoundTokenRefs(selectedId, state.ds.tokens);
    if (domTokenRefs.length > 0) {
      created.boundTokenPaths = [...new Set([...created.boundTokenPaths, ...domTokenRefs])];
    }
  }

  state.feedbackCommentDraft = '';
  state.feedbackPopoverOpen = false;
  state.selectedFeedbackRegion = null;
  recomputeAndPersist();
  playSfx('ui.press');
  render();
  showToast('메모가 추가되었습니다.');
  // A screen without a mockup has nothing to picture yet
  if (isAuthored) void attachBeforePicture(context, created);
}

export function bindScreenViewerInteractions(context: StudioContext): void {
  const { root, state, clock, playSfx, showToast, render, syncClockFrameToDom } = context;

  // 0. Sandboxed Stage 04 iframe <-> Studio postMessage bridge
  window.addEventListener('message', (ev) => {
    const msg = ev.data as Record<string, unknown> | null;
    if (!msg || !msg.__gdtStage) return;
    if (state.stage !== 4 || state.screenPickerOpen) return;
    const iframe = getScreenIframe();
    if (!iframe || iframe.contentWindow !== ev.source) return;

    const type = String(msg.type || '');
    if (type === 'gdt:ready') {
      updateIframeNodeCache(msg.nodes as Record<string, IframeNodeInfo> | undefined);
      syncIframeState(state);
      syncFeedbackOverlays(state);
      return;
    }

    if (type === 'gdt:rects') {
      updateIframeNodeCache(msg.nodes as Record<string, IframeNodeInfo> | undefined);
      syncFeedbackOverlays(state);
      return;
    }

    if (type === 'gdt:anim-state') {
      const snap: LiveAnimSnapshot = {
        count: Number(msg.count ?? 0),
        paused: Boolean(msg.paused),
        playbackRate: Number(msg.playbackRate ?? 1) || 1,
        currentTimeMs: Number(msg.currentTimeMs ?? 0) || 0,
        maxDurationMs: Math.max(100, Number(msg.maxDurationMs ?? 1000) || 1000),
        activeName: typeof msg.activeName === 'string' ? msg.activeName : null,
        activeTargetNodeId: typeof msg.activeTargetNodeId === 'string' ? msg.activeTargetNodeId : null,
        activeTargetLabel: typeof msg.activeTargetLabel === 'string' ? msg.activeTargetLabel : null,
        animations: Array.isArray(msg.animations) ? (msg.animations as LiveAnimSnapshot['animations']) : [],
      };
      const prevPaused = state.liveAnimSnapshot?.paused;
      const prevRate = state.liveAnimSnapshot?.playbackRate;
      state.liveAnimSnapshot = snap;
      updateLiveAnimBarDom(snap);
      if (
        state.pinMode &&
        state.feedbackTimelineOpen &&
        (prevPaused !== snap.paused || prevRate !== snap.playbackRate)
      ) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'TEXTAREA' && activeTag !== 'INPUT') {
          render();
        }
      }
      return;
    }

    if (type === 'gdt:hover') {
      const nodeId = typeof msg.nodeId === 'string' && msg.nodeId ? msg.nodeId : null;
      renderIframeHoverBox(state, nodeId ? (msg as unknown as IframeNodeInfo) : null);
      return;
    }

    if (type === 'gdt:select') {
      if (!state.pinMode || state.feedbackPassthrough) return;
      const nodeId = typeof msg.nodeId === 'string' && msg.nodeId ? msg.nodeId : '__screen__';
      if (msg.chainInfos && typeof msg.chainInfos === 'object') {
        updateIframeNodeCache(msg.chainInfos as Record<string, IframeNodeInfo>);
      }
      if (nodeId !== '__screen__') {
        upsertIframeNodeCache(msg as unknown as IframeNodeInfo);
      }
      state.selectedFeedbackNodeId = nodeId;
      state.selectedFeedbackNodeChain = Array.isArray(msg.chain) ? msg.chain.map(String) : [];
      state.selectedFeedbackRegion = null;
      state.feedbackPopoverOpen = true;
      state.editingFeedbackItemId = null;
      state.stageTargetNodeId = nodeId === '__screen__' ? undefined : nodeId;
      playSfx('ui.press');
      render();
      const textarea = document.getElementById('gdt-fb-comment-input') as HTMLTextAreaElement | null;
      textarea?.focus();
      return;
    }

    if (type === 'gdt:select-region') {
      if (!state.pinMode || state.feedbackPassthrough) return;
      const r = msg.rect as Record<string, unknown> | undefined;
      if (!r) return;
      const left = Number(r.left ?? 0);
      const top = Number(r.top ?? 0);
      const width = Math.max(12, Number(r.width ?? 0));
      const height = Math.max(12, Number(r.height ?? 0));
      const hitNodeIds = Array.isArray(msg.hitNodeIds) ? msg.hitNodeIds.map(String) : [];
      state.selectedFeedbackNodeId = '__region__';
      state.selectedFeedbackNodeChain = [];
      state.selectedFeedbackRegion = { left, top, width, height, hitNodeIds };
      state.feedbackPopoverOpen = true;
      state.editingFeedbackItemId = null;
      state.stageTargetNodeId = undefined;
      playSfx('ui.press');
      render();
      const textarea = document.getElementById('gdt-fb-comment-input') as HTMLTextAreaElement | null;
      textarea?.focus();
      return;
    }

    if (type === 'gdt:act-changed') {
      const nextActId = typeof msg.actId === 'string' ? msg.actId : '';
      if (nextActId && state.activeScreenId) {
        const scr = state.registry.screens[state.activeScreenId];
        if (scr?.acts.some((a) => a.id === nextActId)) {
          state.activeActId = nextActId;
          document.querySelectorAll<HTMLElement>('.gdt-act-pill[data-select-act]').forEach((pill) => {
            pill.classList.toggle('active', pill.dataset.selectAct === nextActId);
          });
        }
      }
      return;
    }

    if (type === 'gdt:interact') {
      if ((state.pinMode && !state.feedbackPassthrough) || !state.activeScreenId) return;
      const sfx = msg.sfx === 'ui.tabSwitch' ? 'ui.tabSwitch' : 'ui.press';
      const navId = typeof msg.navTarget === 'string' ? msg.navTarget : '';
      if (navId && navId !== state.activeScreenId && state.registry.screens[navId]) {
        const nextScr = state.registry.screens[navId]!;
        clearIframeNodeCache();
        state.liveAnimSnapshot = null;
        state.activeScreenId = nextScr.id;
        state.activeActId = nextScr.acts[0]?.id;
        const transRec = state.registry.recipes['flow.transition.shutter'];
        if (transRec) {
          state.stageRecipeId = transRec.id;
          state.stageTargetNodeId = undefined;
          clock.triggerRecipe(transRec, { autoPlay: true });
        } else {
          playSfx('flow.shutter');
        }
        render();
        showToast(`${nextScr.name} 화면으로 이동했습니다.`);
        return;
      }
      playSfx(sfx);
      return;
    }
  });

  // 1. Hover component highlight box in Feedback Mode (60fps, zero re-render for non-iframe legacy screens)
  let lastHoverNodeId: string | null = null;
  root.addEventListener('pointermove', (ev) => {
    if (state.stage !== 4 || !state.pinMode || state.feedbackPassthrough || state.screenPickerOpen) return;
    if (getScreenIframe()) return;
    const target = ev.target as HTMLElement | null;
    const outer = document.getElementById('gdt-screen-stage-outer');
    const hoverBox = document.getElementById('gdt-fb-hover-box');
    const hoverLbl = document.getElementById('gdt-fb-hover-label');
    if (!outer || !hoverBox || !hoverLbl) return;

    if (!target || !outer.contains(target) || target.closest('#gdt-fb-floating-popover')) {
      if (lastHoverNodeId !== null) {
        hoverBox.style.display = 'none';
        lastHoverNodeId = null;
      }
      return;
    }

    const hitEl = target.closest<HTMLElement>('[data-node-id]');
    const nodeId = hitEl?.dataset.nodeId ?? null;
    if (!hitEl || !nodeId || nodeId === state.selectedFeedbackNodeId) {
      hoverBox.style.display = 'none';
      lastHoverNodeId = null;
      return;
    }

    const oRect = outer.getBoundingClientRect();
    const r = hitEl.getBoundingClientRect();
    const left = Math.max(0, r.left - oRect.left);
    const top = Math.max(0, r.top - oRect.top);
    const width = Math.min(oRect.width - left, Math.max(6, r.width));
    const height = Math.min(oRect.height - top, Math.max(6, r.height));

    hoverBox.style.display = 'block';
    hoverBox.style.left = `${left.toFixed(1)}px`;
    hoverBox.style.top = `${top.toFixed(1)}px`;
    hoverBox.style.width = `${width.toFixed(1)}px`;
    hoverBox.style.height = `${height.toFixed(1)}px`;
    hoverLbl.classList.toggle('is-below', top < 24);

    if (nodeId !== lastHoverNodeId) {
      lastHoverNodeId = nodeId;
      let labelText = '요소';
      if (state.activeScreenId && state.registry.screens[state.activeScreenId]) {
        const resolved = resolveScreenState(
          state.registry,
          state.activeScreenId,
          state.activeActId,
          'standard'
        );
        const specNode = findScreenNodeById(resolved.root, nodeId);
        labelText = describeScreenNode(specNode, nodeId);
      }
      hoverLbl.textContent = labelText;
    }
  });

  // 2. Smooth slider drag scrubbing in Experience Mode
  let draggingSlider: { nodeId: string; max: number; rect: DOMRect } | null = null;
  root.addEventListener('pointerdown', (ev) => {
    if (state.stage !== 4 || (state.pinMode && !state.feedbackPassthrough) || state.screenPickerOpen) return;
    const target = ev.target as HTMLElement | null;
    const sliderEl = target?.closest<HTMLElement>('[data-slider-node]');
    if (!sliderEl?.dataset.sliderNode) return;
    const rect = sliderEl.getBoundingClientRect();
    const max = Number(sliderEl.dataset.sliderMax ?? 100);
    draggingSlider = { nodeId: sliderEl.dataset.sliderNode, max, rect };
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    state.stageInteractiveState[draggingSlider.nodeId] = Math.round(ratio * max);
    syncClockFrameToDom();
  });

  window.addEventListener('pointermove', (ev) => {
    if (!draggingSlider) return;
    const { nodeId, max, rect } = draggingSlider;
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    state.stageInteractiveState[nodeId] = Math.round(ratio * max);
    syncClockFrameToDom();
  });

  window.addEventListener('pointerup', () => {
    draggingSlider = null;
  });

  // 3. Keyboard shortcuts in Feedback Mode (Enter to add/save, Esc to close/cancel, Alt+ArrowUp to step parent)
  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement | null;
    if (
      t?.id === 'gdt-fb-comment-input' &&
      ev.key === 'Enter' &&
      !ev.shiftKey &&
      !ev.isComposing
    ) {
      ev.preventDefault();
      saveComponentFeedback(context);
      return;
    }
    if (t?.id === 'gdt-fb-edit-input' && !ev.isComposing) {
      if (ev.key === 'Enter' && state.editingFeedbackItemId) {
        ev.preventDefault();
        saveEditFeedbackItem(context, state.editingFeedbackItemId);
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        state.editingFeedbackItemId = null;
        state.editingFeedbackDraft = '';
        render();
        return;
      }
    }
    if (state.stage === 4 && state.pinMode && !state.screenPickerOpen) {
      if (ev.key === 'Escape') {
        if (state.editingFeedbackItemId) {
          ev.preventDefault();
          state.editingFeedbackItemId = null;
          state.editingFeedbackDraft = '';
          render();
          return;
        }
        if (state.feedbackPopoverOpen) {
          ev.preventDefault();
          state.feedbackPopoverOpen = false;
          state.selectedFeedbackRegion = null;
          render();
          return;
        }
      }
      if (ev.altKey && ev.key === 'ArrowUp' && !state.feedbackPassthrough) {
        ev.preventDefault();
        stepFeedbackToParent(context);
      }
    }
  });
}

export function handleScreenClick(
  context: StudioContext,
  btn: HTMLElement,
  target: HTMLElement,
  ev: MouseEvent
): void {
  const { state, clock, playSfx, showToast, recomputeAndPersist, render, syncClockFrameToDom } = context;

  // Local AI CLI: generate pending screen mockup directly
  if (btn.dataset.cliGenerateScreen) {
    void makeOneScreen(context, btn.dataset.cliGenerateScreen);
    return;
  }

  // Make every planned screen that has no mockup yet, one after another
  if (btn.dataset.makePendingScreens) {
    void makePendingScreens(context);
    return;
  }

  // Local AI CLI: apply open component/choreography feedback directly to screen mockup
  if (btn.dataset.cliApplyFeedback) {
    void runScreenTask(context, btn.dataset.cliApplyFeedback, 'apply-feedback');
    return;
  }

  if (btn.dataset.fixRawValues) {
    fixScreenRawValues(context, btn.dataset.fixRawValues);
    return;
  }

  // Copy open feedback prompt for external MCP agent
  if (btn.dataset.copyPinFeedback) {
    const scrId = btn.dataset.copyPinFeedback;
    const prompt = formatFeedbackForAgent(state.feedback, 'open');
    const overall = state.feedbackOverallNote.trim();
    const overallLine = overall ? `\n\n[화면 전체 공통 요청]\n${overall}` : '';
    const full = `Game Design Tokens MCP로 '${scrId}' 화면의 열린 컴포넌트·연출 피드백을 반영해 screens/${scrId}.html을 직접 수정하고 gdt html을 실행한 뒤 manage_feedback의 submit_review로 '확인 필요' 상태로 올려줘. 해결 처리는 내가 확인한 뒤 직접 할게.${overallLine}\n\n${prompt}`;
    void navigator.clipboard.writeText(full).then(() => {
      playSfx('ui.press');
      showToast('피드백 요청 문구가 클립보드에 복사되었습니다.');
    });
    return;
  }

  // Switch between Viewer Mode ('interact') and Feedback Mode ('feedback')
  if (btn.dataset.setStageMode) {
    const nextFeedback = btn.dataset.setStageMode === 'feedback';
    if (!state.activeScreenId) {
      state.activeScreenId = getProjectPlannedScreens(state.project, state.registry)[0]?.id ?? null;
    }
    state.pinMode = nextFeedback;
    state.pinDrawerOpen = nextFeedback;
    state.feedbackPassthrough = false;
    state.feedbackPopoverOpen = false;
    state.selectedFeedbackRegion = null;
    state.editingFeedbackItemId = null;
    state.editingFeedbackDraft = '';
    if (!nextFeedback) {
      state.feedbackTimelineOpen = false;
      state.attachChoreoSnapshot = false;
      state.stagePlaybackRate = 1;
      clock.setPlaybackRate(1);
    } else {
      state.feedbackSidebarOpen = false;
      state.feedbackTimelineOpen = false;
      state.attachChoreoSnapshot = false;
      state.selectedFeedbackNodeId = null;
      state.selectedFeedbackNodeChain = [];
    }
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Toggle left screen list sidebar while in Feedback Mode
  if (btn.dataset.toggleFbSidebar) {
    state.feedbackSidebarOpen = !state.feedbackSidebarOpen;
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Temporarily pass clicks through to the live screen inside Feedback Mode (to open modals/tabs)
  if (btn.dataset.toggleFbPassthrough) {
    state.feedbackPassthrough = !state.feedbackPassthrough;
    if (state.feedbackPassthrough) {
      state.feedbackPopoverOpen = false;
    }
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Step selection up to parent element (single ↑ button in floating popover)
  if (btn.dataset.fbStepParent) {
    stepFeedbackToParent(context);
    return;
  }

  // Close floating inline comment popover
  if (btn.dataset.fbClosePopover) {
    state.feedbackPopoverOpen = false;
    state.selectedFeedbackRegion = null;
    render();
    return;
  }

  // Toggle on-demand slim 1-row motion timeline bar & motion timestamp capture
  if (btn.dataset.fbToggleTimeline) {
    const next = !state.feedbackTimelineOpen;
    state.feedbackTimelineOpen = next;
    state.attachChoreoSnapshot = next;
    if (next) {
      postToScreenIframe({ type: 'gdt:anim-query' });
    }
    playSfx('ui.press');
    render();
    return;
  }

  // Select component from ancestor chain (fallback)
  if (btn.dataset.selectFbNode) {
    const nid = btn.dataset.selectFbNode;
    state.selectedFeedbackNodeId = nid;
    state.selectedFeedbackRegion = null;
    state.stageTargetNodeId = nid === '__screen__' ? undefined : nid;
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Toggle choreography snapshot attachment
  if (btn.dataset.toggleAttachChoreo) {
    state.attachChoreoSnapshot = !state.attachChoreoSnapshot;
    playSfx('ui.press');
    render();
    return;
  }

  // Save component / region / screen feedback
  if (btn.dataset.saveComponentFeedback) {
    saveComponentFeedback(context);
    return;
  }

  // Start inline edit on a saved memo card
  if (btn.dataset.editFbItem) {
    const itemId = btn.dataset.editFbItem;
    const item = state.feedback.items.find((f) => f.id === itemId);
    if (item) {
      state.editingFeedbackItemId = item.id;
      state.editingFeedbackDraft = item.comment;
      state.feedbackPopoverOpen = false;
      playSfx('ui.press');
      render();
      const input = document.getElementById('gdt-fb-edit-input') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    }
    return;
  }

  // Save inline edit on a saved memo card
  if (btn.dataset.saveEditFbItem) {
    saveEditFeedbackItem(context, btn.dataset.saveEditFbItem);
    return;
  }

  // Cancel inline edit
  if (btn.dataset.cancelEditFbItem) {
    state.editingFeedbackItemId = null;
    state.editingFeedbackDraft = '';
    render();
    return;
  }

  // Delete a saved memo item cleanly
  if (btn.dataset.deleteFbItem) {
    deleteMemo(context, btn.dataset.deleteFbItem);
    return;
  }

  // Jump to a saved feedback item (highlight target on canvas and scrub motion if recorded)
  if (
    btn.dataset.jumpFbItem &&
    !target.closest('[data-resolve-pin]') &&
    !target.closest('[data-edit-fb-item]') &&
    !target.closest('[data-delete-fb-item]') &&
    !target.closest('[data-save-edit-fb-item]') &&
    !target.closest('[data-cancel-edit-fb-item]') &&
    !target.closest('#gdt-fb-edit-input')
  ) {
    const itemId = btn.dataset.jumpFbItem;
    const item = state.feedback.items.find((f) => f.id === itemId);
    if (item) {
      state.pinMode = true;
      state.pinDrawerOpen = true;
      state.feedbackPopoverOpen = false;
      const nid = item.spatial.hitNodeIds[0] ?? null;
      if (item.spatial.primaryNodeKind === 'Region' && item.spatial.width && item.spatial.height) {
        const w = (item.spatial.width / 1920) * 1600;
        const h = (item.spatial.height / 1080) * 900;
        const cx = (item.spatial.x / 1920) * 1600;
        const cy = (item.spatial.y / 1080) * 900;
        state.selectedFeedbackNodeId = '__region__';
        state.selectedFeedbackNodeChain = [];
        state.selectedFeedbackRegion = {
          left: Math.max(0, cx - w / 2),
          top: Math.max(0, cy - h / 2),
          width: w,
          height: h,
          hitNodeIds: item.spatial.hitNodeIds,
        };
        state.stageTargetNodeId = undefined;
      } else {
        const resolvedId = nid ?? '__screen__';
        state.selectedFeedbackNodeId = resolvedId;
        state.selectedFeedbackNodeChain = resolvedId === '__screen__' ? [] : [resolvedId];
        state.selectedFeedbackRegion = null;
        state.stageTargetNodeId = resolvedId === '__screen__' ? undefined : resolvedId;
      }

      if (item.temporal?.recipeId?.startsWith('in-screen:')) {
        state.stageCaptureMode = 'live';
        state.feedbackTimelineOpen = true;
        postToScreenIframe({ type: 'gdt:anim-seek', timeMs: item.temporal.frozenAtMs });
      } else if (item.temporal?.recipeId && state.registry.recipes[item.temporal.recipeId]) {
        state.stageCaptureMode = 'recipe';
        state.feedbackTimelineOpen = true;
        state.stageRecipeId = item.temporal.recipeId;
        clock.triggerRecipe(state.registry.recipes[item.temporal.recipeId]!, {
          targetNodeId: state.stageTargetNodeId,
          autoPlay: false,
        });
        clock.scrubTo(item.temporal.frozenAtMs, true);
      }
      playSfx('ui.tabSwitch');
      render();
      syncFeedbackOverlays(state);
    }
    return;
  }

  // Toggle / Close Screen Picker
  if (btn.dataset.toggleScreenPicker) {
    const planned = getProjectPlannedScreens(state.project, state.registry);
    state.screenPickerOpen = planned.length === 0 ? true : !state.screenPickerOpen;
    playSfx('ui.tabSwitch');
    render();
    return;
  }
  if (btn.dataset.closeScreenPicker) {
    const planned = getProjectPlannedScreens(state.project, state.registry);
    if (planned.length > 0) {
      state.screenPickerOpen = false;
      if (!state.activeScreenId || !planned.some((p) => p.id === state.activeScreenId)) {
        state.activeScreenId = planned[0]!.id;
        state.activeActId = state.registry.screens[state.activeScreenId]?.acts[0]?.id;
      }
      playSfx('ui.press');
      render();
    }
    return;
  }

  // Copy AI agent prompt from blank pending stage
  if (btn.dataset.copyAiPrompt) {
    const text = btn.dataset.copyAiPrompt;
    void navigator.clipboard.writeText(text).then(() => {
      playSfx('ui.press');
      showToast('AI 요청 문구가 클립보드에 복사되었습니다.');
    });
    return;
  }

  // Category filter tab in Screen Picker
  if (btn.dataset.pickerCategory) {
    state.screenPickerCategory = btn.dataset.pickerCategory as ScreenCatalogCategoryId | 'all';
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Duplicate catalog screen
  if (btn.dataset.duplicateCatalogScreen) {
    const catalogId = btn.dataset.duplicateCatalogScreen;
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const existingIds = new Set(planned.map((p) => p.id));
    const entry = findCatalogScreen(catalogId);
    const count = planned.filter((p) => p.catalogId === catalogId || p.id === catalogId).length;
    const nextName = entry ? `${entry.name} ${count + 1}` : `${catalogId} ${count + 1}`;
    const created = createPlannedScreenFromCatalog(catalogId, existingIds, nextName);
    syncProjectPlannedScreens(state.project, [...planned, created]);
    state.activeScreenId = created.id;
    state.activeActId = state.registry.screens[created.id]?.acts[0]?.id;
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    showToast(`'${created.name}' 화면이 추가되었습니다.`);
    return;
  }

  // Add custom screen
  if (btn.dataset.addCustomScreen) {
    const inputEl = document.getElementById('gdt-custom-screen-name') as HTMLInputElement | null;
    const rawName = (inputEl?.value ?? state.customScreenName).trim();
    if (!rawName) {
      showToast('커스텀 화면 이름을 먼저 입력해 주세요.');
      inputEl?.focus();
      return;
    }
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const existingIds = new Set(planned.map((p) => p.id));
    const created = createCustomPlannedScreen(
      {
        name: rawName,
        category: state.customScreenCategory,
        layer: state.customScreenLayer,
      },
      existingIds
    );
    syncProjectPlannedScreens(state.project, [...planned, created]);
    state.activeScreenId = created.id;
    state.activeActId = state.registry.screens[created.id]?.acts[0]?.id;
    state.customScreenName = '';
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    showToast(`커스텀 화면 '${created.name}'이(가) 추가되었습니다.`);
    return;
  }

  // Remove screen from project plan
  if (btn.dataset.removePlannedScreen) {
    const removeId = btn.dataset.removePlannedScreen;
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const removed = planned.find((p) => p.id === removeId);
    const next = planned.filter((p) => p.id !== removeId);
    syncProjectPlannedScreens(state.project, next);

    if (state.activeScreenId === removeId) {
      state.activeScreenId = next[0]?.id ?? null;
      state.activeActId = state.activeScreenId
        ? state.registry.screens[state.activeScreenId]?.acts[0]?.id
        : undefined;
      state.selectedFeedbackNodeId = null;
      state.selectedFeedbackNodeChain = [];
      state.pinMode = false;
    }
    if (next.length === 0) {
      state.screenPickerOpen = true;
    }
    recomputeAndPersist();
    playSfx('ui.tabSwitch');
    render();
    if (removed) {
      const hasFile = Boolean(state.registry.screens[removeId]);
      showToast(
        hasFile
          ? `'${removed.name}'을(를) 목록에서 제외했습니다. 작성된 목업 파일은 보존됩니다.`
          : `'${removed.name}' 화면을 목록에서 제거했습니다.`
      );
    }
    return;
  }

  // Select a planned screen from left sidebar
  if (btn.dataset.selectScreen) {
    const scrId = btn.dataset.selectScreen;
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const plan = planned.find((p) => p.id === scrId);
    if (plan) {
      clearIframeNodeCache();
      state.liveAnimSnapshot = null;
      state.activeScreenId = plan.id;
      state.screenPickerOpen = false;
      state.screenGenNote = '';
      state.stageTargetNodeId = undefined;
      state.selectedFeedbackNodeId = null;
      state.selectedFeedbackNodeChain = [];
      state.selectedFeedbackRegion = null;
      state.feedbackPopoverOpen = false;
      state.editingFeedbackItemId = null;
      state.editingFeedbackDraft = '';
      state.feedbackTimelineOpen = false;
      state.attachChoreoSnapshot = false;
      const authored = state.registry.screens[plan.id];
      if (authored) {
        state.activeActId = authored.acts[0]?.id;
        const firstActRecipe = authored.acts[0]?.recipes?.[0];
        if (firstActRecipe && state.registry.recipes[firstActRecipe.recipeId]) {
          state.stageRecipeId = firstActRecipe.recipeId;
          state.stageTargetNodeId = firstActRecipe.targetNodeId;
          clock.triggerRecipe(state.registry.recipes[firstActRecipe.recipeId]!, {
            targetNodeId: firstActRecipe.targetNodeId,
            autoPlay: true,
          });
        } else {
          playSfx('ui.tabSwitch');
        }
      } else {
        state.activeActId = undefined;
        playSfx('ui.tabSwitch');
      }
      render();
    }
    return;
  }

  if (btn.dataset.selectAct && state.activeScreenId) {
    const nextActId = btn.dataset.selectAct;
    state.activeActId = nextActId;
    const scr = state.registry.screens[state.activeScreenId];
    const act = scr?.acts.find((a) => a.id === state.activeActId);
    const actRec = act?.recipes?.[0];
    if (actRec && state.registry.recipes[actRec.recipeId]) {
      state.stageRecipeId = actRec.recipeId;
      state.stageTargetNodeId = actRec.targetNodeId;
      clock.triggerRecipe(state.registry.recipes[actRec.recipeId]!, {
        targetNodeId: actRec.targetNodeId,
        autoPlay: true,
      });
    } else {
      playSfx('ui.tabSwitch');
    }
    const iframe = getScreenIframe();
    if (iframe && iframe.dataset.screenId === state.activeScreenId) {
      postToScreenIframe({ type: 'gdt:set-act', actId: nextActId });
      postToScreenIframe({ type: 'gdt:query-rects' });
      document.querySelectorAll<HTMLElement>('.gdt-act-pill[data-select-act]').forEach((pill) => {
        pill.classList.toggle('active', pill.dataset.selectAct === nextActId);
      });
      return;
    }
    render();
    return;
  }

  // Stage 04 Motion Accessibility Tier & XAG 117 Loop Pause Controls
  if (btn.dataset.stageMotionTier) {
    const nextTier = btn.dataset.stageMotionTier as 'full' | 'reduced' | 'off';
    state.stageMotionTier = nextTier;
    postToScreenIframe({
      type: 'gdt:motion-env',
      tier: state.stageMotionTier,
      loopsPaused: state.stageLoopsPaused,
    });
    playSfx('ui.press');
    render();
    return;
  }

  if (btn.dataset.stageToggleLoops) {
    state.stageLoopsPaused = !state.stageLoopsPaused;
    postToScreenIframe({
      type: 'gdt:motion-env',
      tier: state.stageMotionTier,
      loopsPaused: state.stageLoopsPaused,
    });
    playSfx(state.stageLoopsPaused ? 'ui.toggleOff' : 'ui.toggle');
    render();
    return;
  }

  // One-click promote raw CSS @keyframes / hardcoded timings into engine-agnostic motion.clip & var(--gdt-*) tokens
  if (btn.dataset.promoteCssMotion) {
    const screenId = btn.dataset.promoteCssMotion;
    const scr = state.registry.screens[screenId];
    if (!scr || !scr.customCss) return;
    const result = promoteCssAnimationsToTokens(scr.customCss, state.ds);
    const promotedPaths = Object.keys(result.promotedTokens);
    const replacedCount = result.replacedTransitionCount + result.replacedAnimationCount;
    const totalChanges = promotedPaths.length + replacedCount;
    if (totalChanges === 0) {
      showToast('편입할 미등록 CSS 모션이 없습니다.');
      return;
    }
    state.project.tokenOverrides = state.project.tokenOverrides ?? {};
    for (const [tokPath, tokNode] of Object.entries(result.promotedTokens)) {
      state.project.tokenOverrides[tokPath] = tokNode;
    }
    const updatedScreen = { ...scr, customCss: result.rewrittenCss };
    state.overlay.screens = state.overlay.screens ?? {};
    state.overlay.screens[screenId] = updatedScreen;
    state.registry = mergeRegistryOverlay(DEFAULT_REGISTRY, state.overlay);
    void saveCustomScreenArtifact(state, updatedScreen, getScreenBaseVersion(state, screenId)).then((saved) => {
      if (saved.conflict) return keepOutsideScreen(context, updatedScreen.name, saved.savedTo);
      if (saved.error) showToast(`화면 파일 저장 실패: ${saved.error}`);
    });
    clearIframeNodeCache();
    recomputeAndPersist();
    playSfx('ui.press');
    render();
    const parts: string[] = [];
    if (promotedPaths.length > 0) parts.push(`motion.clip ${promotedPaths.length}종 등록`);
    if (replacedCount > 0) parts.push(`CSS 타이밍 ${replacedCount}건 토큰 치환`);
    showToast(`토큰 편입 완료: ${parts.join(' · ')}`);
    return;
  }

  // Switch between Live In-Screen Animation Capture ('live') and Preset Recipe Test ('recipe')
  if (btn.dataset.setCaptureMode) {
    const nextMode = btn.dataset.setCaptureMode === 'recipe' ? 'recipe' : 'live';
    state.stageCaptureMode = nextMode as StageCaptureMode;
    if (nextMode === 'live') {
      postToScreenIframe({ type: 'gdt:anim-query' });
    }
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // Live In-Screen Web Animations Capture Controls (Track 3)
  if (btn.dataset.liveAnimReplay) {
    postToScreenIframe({ type: 'gdt:anim-replay' });
    playSfx('ui.press');
    return;
  }
  if (btn.dataset.liveAnimToggle) {
    const isPaused = Boolean(state.liveAnimSnapshot?.paused);
    if (isPaused) {
      postToScreenIframe({ type: 'gdt:anim-play' });
    } else {
      postToScreenIframe({ type: 'gdt:anim-freeze' });
      if (state.pinMode) state.attachChoreoSnapshot = true;
    }
    playSfx('ui.press');
    render();
    return;
  }
  if (btn.dataset.liveAnimStep) {
    const step = Number(btn.dataset.liveAnimStep);
    postToScreenIframe({ type: 'gdt:anim-step', deltaMs: step * 16.667 });
    if (state.pinMode) state.attachChoreoSnapshot = true;
    playSfx('ui.sliderTick', false);
    return;
  }
  if (btn.dataset.liveAnimRate) {
    const rate = Number(btn.dataset.liveAnimRate);
    if (rate > 0) {
      state.stagePlaybackRate = rate;
      postToScreenIframe({ type: 'gdt:anim-rate', rate });
      playSfx('ui.tabSwitch');
      render();
    }
    return;
  }

  // Choreography capture bar controls (inside Feedback Mode — Preset Recipe Mode)
  if (btn.dataset.stageTriggerRecipe) {
    const recId = btn.dataset.stageTriggerRecipe;
    const rec = state.registry.recipes[recId];
    if (rec) {
      state.stageRecipeId = rec.id;
      if (state.pinMode) {
        state.attachChoreoSnapshot = true;
      }
      clock.triggerRecipe(rec, {
        targetNodeId: state.stageTargetNodeId,
        autoPlay: true,
      });
      render();
    }
    return;
  }
  if (btn.dataset.stageClockToggle) {
    clock.togglePlay();
    render();
    return;
  }
  if (btn.dataset.stageStep) {
    clock.stepFrames(Number(btn.dataset.stageStep));
    if (state.pinMode) state.attachChoreoSnapshot = true;
    syncClockFrameToDom();
    render();
    return;
  }
  if (btn.dataset.stageRate) {
    const rate = Number(btn.dataset.stageRate);
    if (rate > 0) {
      state.stagePlaybackRate = rate;
      clock.setPlaybackRate(rate);
      playSfx('ui.tabSwitch');
      render();
    }
    return;
  }

  if (btn.dataset.jumpEditToken) {
    state.editingTokenPath = btn.dataset.jumpEditToken;
    state.stage = 2;
    playSfx('ui.tabSwitch');
    render();
    return;
  }

  // EXPERIENCE MODE: Interactive clicks on rendered Game Stage Widgets
  if (
    state.stage === 4 &&
    (!state.pinMode || state.feedbackPassthrough) &&
    !state.screenPickerOpen &&
    state.activeScreenId &&
    state.registry.screens[state.activeScreenId]
  ) {
    // 0. Act trigger (e.g., open popup / switch screen state)
    const actTrigEl = target.closest<HTMLElement>('[data-act-trigger]');
    if (actTrigEl?.dataset.actTrigger) {
      const nextActId = actTrigEl.dataset.actTrigger;
      const scr = state.registry.screens[state.activeScreenId];
      if (scr?.acts.some((a) => a.id === nextActId)) {
        state.activeActId = nextActId;
        playSfx('ui.press');
        syncClockFrameToDom();
        render();
        return;
      }
    }

    // 1. Tabs switching
    const tabEl = target.closest<HTMLElement>('[data-tab-node]');
    if (tabEl?.dataset.tabNode) {
      const nid = tabEl.dataset.tabNode;
      const idx = Number(tabEl.dataset.tabIndex ?? 0);
      state.stageInteractiveState[nid] = idx;
      playSfx('ui.tabSwitch');
      syncClockFrameToDom();
      return;
    }

    // 1b. Selectable cards / inventory slots / list rows
    const selEl = target.closest<HTMLElement>('[data-select-group]');
    if (selEl?.dataset.selectGroup) {
      const grp = selEl.dataset.selectGroup;
      const idx = Number(selEl.dataset.selectIndex ?? 0);
      state.stageInteractiveState[`sel:${grp}`] = idx;
      playSfx('ui.tabSwitch');
      syncClockFrameToDom();
      return;
    }

    // 2. Toggle ON/OFF
    const toggleNodeEl = target.closest<HTMLElement>('[data-toggle-node]');
    if (toggleNodeEl?.dataset.toggleNode) {
      const nid = toggleNodeEl.dataset.toggleNode;
      const cur = state.stageInteractiveState[nid];
      const defaultOn = toggleNodeEl.dataset.defaultChecked !== 'false';
      state.stageInteractiveState[nid] = cur === undefined ? !defaultOn : !cur;
      playSfx('ui.tabSwitch');
      syncClockFrameToDom();
      return;
    }

    // 3. Slider click (drag is handled in bindScreenViewerInteractions)
    const sliderNodeEl = target.closest<HTMLElement>('[data-slider-node]');
    if (sliderNodeEl?.dataset.sliderNode) {
      const nid = sliderNodeEl.dataset.sliderNode;
      const max = Number(sliderNodeEl.dataset.sliderMax ?? 100);
      const rect = sliderNodeEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      state.stageInteractiveState[nid] = Math.round(ratio * max);
      playSfx('ui.hover', false);
      syncClockFrameToDom();
      return;
    }

    // 4. Buttons / Interactive Nodes
    const nodeEl = target.closest<HTMLElement>('[data-node-id]');
    if (nodeEl?.dataset.nodeId) {
      const nodeId = nodeEl.dataset.nodeId;
      const resolved = resolveScreenState(
        state.registry,
        state.activeScreenId,
        state.activeActId,
        'standard'
      );
      const specNode = findScreenNodeById(resolved.root, nodeId);

      // 4a. Explicit DOM navigation target (custom HTML screens)
      const explicitNavId = nodeEl.dataset.navTarget;
      if (explicitNavId && state.registry.screens[explicitNavId]) {
        const nextScr = state.registry.screens[explicitNavId]!;
        state.activeScreenId = nextScr.id;
        state.activeActId = nextScr.acts[0]?.id;
        const transRec = state.registry.recipes['flow.transition.shutter'];
        if (transRec) {
          state.stageRecipeId = transRec.id;
          state.stageTargetNodeId = undefined;
          clock.triggerRecipe(transRec, { autoPlay: true });
        } else {
          playSfx('flow.shutter');
        }
        render();
        showToast(`${nextScr.name} 화면으로 이동했습니다.`);
        return;
      }

      // 4b. Explicit interaction defined in legacy screen spec
      if (specNode?.interaction) {
        const trig = specNode.interaction.triggerAction;
        if (trig?.type === 'navigateScreen' && state.registry.screens[trig.targetScreenId]) {
          const nextScr = state.registry.screens[trig.targetScreenId]!;
          state.activeScreenId = nextScr.id;
          state.activeActId = nextScr.acts[0]?.id;
          const transRec =
            state.registry.recipes[trig.transitionRecipeId ?? 'flow.transition.shutter'];
          if (transRec) {
            state.stageRecipeId = transRec.id;
            state.stageTargetNodeId = undefined;
            clock.triggerRecipe(transRec, { autoPlay: true });
          } else {
            playSfx('flow.shutter');
          }
          render();
          return;
        }
        const recipeToPlay =
          trig?.type === 'playRecipe'
            ? trig.recipeId
            : specNode.interaction.pressRecipeId ?? specNode.interaction.confirmRecipeId;
        if (recipeToPlay && state.registry.recipes[recipeToPlay]) {
          state.stageRecipeId = recipeToPlay;
          state.stageTargetNodeId = nodeId;
          clock.triggerRecipe(state.registry.recipes[recipeToPlay]!, {
            targetNodeId: nodeId,
            autoPlay: true,
          });
          render();
          return;
        }
      }

      // 4c. Smart default button interaction (works for both ScreenSpec Buttons and custom HTML buttons)
      const isCustomButton =
        !specNode &&
        (nodeEl.dataset.nodeKind === 'Button' ||
          nodeEl.dataset.nodeKind === 'HoldButton' ||
          nodeEl.tagName === 'BUTTON');
      if ((specNode && (specNode.kind === 'Button' || specNode.kind === 'HoldButton')) || isCustomButton) {
        const label = specNode
          ? getScreenNodeLabel(specNode)
          : (nodeEl.dataset.nodeLabel || nodeEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 26);
        const navTarget = findSmartTargetScreenId(
          label,
          state.activeScreenId,
          state.registry,
          state.project
        );
        if (navTarget && state.registry.screens[navTarget]) {
          const nextScr = state.registry.screens[navTarget]!;
          state.activeScreenId = nextScr.id;
          state.activeActId = nextScr.acts[0]?.id;
          const transRec = state.registry.recipes['flow.transition.shutter'];
          if (transRec) {
            state.stageRecipeId = transRec.id;
            state.stageTargetNodeId = undefined;
            clock.triggerRecipe(transRec, { autoPlay: true });
          } else {
            playSfx('ui.press');
          }
          render();
          showToast(`'${label}' → ${nextScr.name} 화면으로 이동했습니다.`);
          return;
        }

        const isPrimary =
          specNode?.props?.variant === 'primary' ||
          specNode?.props?.emphasis === 'primary' ||
          nodeEl.dataset.variant === 'primary';
        playSfx(isPrimary ? 'ui.confirmMajor' : 'ui.press');
        const pressRec = state.registry.recipes['ui.press.standard'];
        if (pressRec) {
          state.stageTargetNodeId = nodeId;
          clock.triggerRecipe(pressRec, { targetNodeId: nodeId, autoPlay: true });
        }
        if (label) {
          showToast(`'${label}' 버튼 동작 확인`);
        }
      }
    }
  }
}

export function handleScreenControls(
  context: StudioContext,
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  isLiveInput: boolean
): boolean {
  const { state, clock, playSfx, showToast, recomputeAndPersist, render, syncClockFrameToDom } = context;

  if (el.id === 'gdt-scene-backdrop' && el instanceof HTMLInputElement) {
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const activeId = el.dataset.screenId;
    syncProjectPlannedScreens(
      state.project,
      planned.map((p) => (p.id === activeId ? { ...p, sceneBackdrop: el.checked } : p))
    );
    if (!isLiveInput) recomputeAndPersist();
    return true;
  }

  if (el.id === 'gdt-blank-screen-note') {
    state.screenGenNote = el.value;
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const plan = planned.find((p) => p.id === state.activeScreenId) ?? planned[0];
    if (plan) {
      const noteTrim = el.value.trim();
      const singlePrompt = noteTrim
        ? `현재 gdt.project.json의 디자인 토큰을 적용해서 '${plan.name}'(${plan.id}) 화면 목업을 screens/${plan.id}.html에 만들거나 수정하고, 끝나면 gdt html을 실행해줘. 추가 요청: ${noteTrim}`
        : `현재 gdt.project.json의 디자인 토큰을 적용해서 '${plan.name}'(${plan.id}) 화면 목업을 screens/${plan.id}.html에 만들거나 수정하고, 끝나면 gdt html을 실행해줘.`;
      const copyBtn = document.querySelector<HTMLElement>('.gdt-blank-actions [data-copy-ai-prompt]');
      if (copyBtn) copyBtn.dataset.copyAiPrompt = singlePrompt;
    }
    return true;
  }

  // Live Feedback comment, inline edit & overall note inputs (no full re-render so typing stays smooth)
  if (el.id === 'gdt-fb-comment-input') {
    state.feedbackCommentDraft = el.value;
    return true;
  }
  if (el.id === 'gdt-fb-edit-input') {
    state.editingFeedbackDraft = el.value;
    return true;
  }
  if (el.id === 'gdt-fb-overall-note') {
    state.feedbackOverallNote = el.value;
    // Enable/disable Apply buttons dynamically when overall note toggles empty <-> non-empty
    const openCnt = state.activeScreenId
      ? state.feedback.items.filter((f) => f.screenId === state.activeScreenId && f.status === 'open').length
      : 0;
    const canApply = openCnt > 0 || el.value.trim().length > 0;
    document.querySelectorAll<HTMLButtonElement>('[data-cli-apply-feedback], [data-copy-pin-feedback]').forEach((b) => {
      b.disabled = !canApply || Boolean(state.aiBusyLabel);
    });
    return true;
  }

  // Catalog checkbox toggle
  if (el instanceof HTMLInputElement && el.dataset.toggleCatalogScreen && !isLiveInput) {
    const catalogId = el.dataset.toggleCatalogScreen;
    const planned = getProjectPlannedScreens(state.project, state.registry);
    const entry = findCatalogScreen(catalogId);

    if (el.checked) {
      const existingIds = new Set(planned.map((p) => p.id));
      const added = createPlannedScreenFromCatalog(catalogId, existingIds);
      const next = [...planned, added];
      syncProjectPlannedScreens(state.project, next);
      if (!state.activeScreenId) {
        state.activeScreenId = added.id;
        state.activeActId = state.registry.screens[added.id]?.acts[0]?.id;
      }
      recomputeAndPersist();
      playSfx('ui.press');
      render();
      if (state.registry.screens[added.id]) {
        showToast(`기존에 구성해 둔 '${added.name}' 목업이 복구되었습니다.`);
      }
    } else {
      const removedItems = planned.filter((p) => p.catalogId === catalogId || p.id === catalogId);
      const next = planned.filter((p) => p.catalogId !== catalogId && p.id !== catalogId);
      syncProjectPlannedScreens(state.project, next);
      if (state.activeScreenId && !next.some((p) => p.id === state.activeScreenId)) {
        state.activeScreenId = next[0]?.id ?? null;
        state.activeActId = state.activeScreenId
          ? state.registry.screens[state.activeScreenId]?.acts[0]?.id
          : undefined;
      }
      recomputeAndPersist();
      playSfx('ui.tabSwitch');
      render();
      const hadAuthored = removedItems.some((p) => Boolean(state.registry.screens[p.id]));
      if (hadAuthored && entry) {
        showToast(`'${entry.name}'을(를) 목록에서 해제했습니다. 기존 목업 파일은 보존됩니다.`);
      }
    }
    return true;
  }

  // Live catalog search
  if (el instanceof HTMLInputElement && el.dataset.screenPickerSearch) {
    state.screenPickerQuery = el.value;
    const gridEl = document.getElementById('gdt-sp-catalog-grid');
    if (gridEl) {
      gridEl.innerHTML = renderCatalogGridHtml({
        plannedScreens: getProjectPlannedScreens(state.project, state.registry),
        registry: state.registry,
        category: state.screenPickerCategory,
        query: state.screenPickerQuery,
      });
    }
    return true;
  }

  // Custom screen draft inputs
  if (el instanceof HTMLInputElement && el.dataset.customScreenName) {
    state.customScreenName = el.value;
    return true;
  }
  if (el instanceof HTMLSelectElement && el.dataset.customScreenCategory && !isLiveInput) {
    state.customScreenCategory = el.value as ScreenCatalogCategoryId;
    return true;
  }
  if (el instanceof HTMLSelectElement && el.dataset.customScreenLayer && !isLiveInput) {
    state.customScreenLayer = el.value as ScreenLayer;
    return true;
  }

  // Stage environment controls
  if (el.dataset.previewBackground && !isLiveInput) {
    if (!Object.hasOwn(PREVIEW_BACKGROUND_LABELS, el.value)) return true;
    state.previewBackground = el.value as PreviewBackground;
    render();
    return true;
  }

  // Live In-Screen Animation Scrubber (Track 3)
  if (el.dataset.liveAnimScrub) {
    const timeMs = Number(el.value);
    postToScreenIframe({ type: 'gdt:anim-seek', timeMs });
    if (state.pinMode && !state.attachChoreoSnapshot) {
      state.attachChoreoSnapshot = true;
    }
    const readout = document.getElementById('gdt-live-anim-readout');
    if (readout) {
      readout.textContent = `${Math.round(timeMs)}ms`;
    }
    return true;
  }

  // Working Choreography Scrubber (uses clock.scrubTo!)
  if (el.dataset.stageScrub) {
    if (!clock.getState().recipe) {
      const rec = state.registry.recipes[state.stageRecipeId];
      if (rec) {
        clock.triggerRecipe(rec, { targetNodeId: state.stageTargetNodeId, autoPlay: false });
      }
    }
    clock.scrubTo(Number(el.value), true);
    if (state.pinMode) state.attachChoreoSnapshot = true;
    syncClockFrameToDom();
    return true;
  }
  return false;
}
