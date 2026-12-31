import { resolveScreenState } from '@gdt/core';
import type { EvaluatedRecipeFrame, MasterClock } from '@gdt/director';
import {
  buildDesignSystemCssVarsMap,
  renderCanvasFxOverlay,
  renderScreenStageHtml,
} from '@gdt/renderer-web';
import type { ScreenNode } from '@gdt/schema';
import type { AppState, LiveAnimSnapshot } from '../../app/state.js';
import { getKnownAssetIds } from '../assets/known-assets.js';

export function updateLiveAnimBarDom(snap: LiveAnimSnapshot): void {
  const scrubber = document.getElementById('gdt-live-anim-scrubber') as HTMLInputElement | null;
  if (scrubber && document.activeElement !== scrubber) {
    scrubber.max = String(snap.maxDurationMs);
    scrubber.value = String(Math.round(Math.min(snap.currentTimeMs, snap.maxDurationMs)));
  }
  const readout = document.getElementById('gdt-live-anim-readout');
  if (readout) {
    readout.textContent = `${Math.round(snap.currentTimeMs)}ms`;
  }
  const attachedText = document.getElementById('gdt-fb-attached-live-text');
  if (attachedText) {
    attachedText.textContent = `${Math.round(snap.currentTimeMs)}ms`;
  }
}

export interface IframeNodeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface IframeNodeInfo {
  nodeId: string;
  parentNodeId?: string | null;
  selector?: string;
  tag?: string;
  kind?: string;
  label?: string;
  tokenRefs?: string[];
  computedStyleHint?: string;
  rect?: IframeNodeRect;
}

const NODE_KIND_KO: Record<string, string> = {
  Button: '버튼',
  HoldButton: '버튼',
  Slider: '슬라이더',
  Toggle: '토글',
  Tabs: '탭',
  Text: '텍스트',
  Meter: '게이지',
  StatGauge: '게이지',
  Slot: '슬롯',
  Card: '카드',
  Frame: '영역',
  Panel: '영역',
  Header: '헤더',
  Footer: '푸터',
  Sidebar: '사이드바',
  Stack: '영역',
  Grid: '영역',
  Overlay: '오버레이',
  Modal: '모달',
  ScrollView: '스크롤',
  List: '목록',
  Icon: '아이콘',
  Image: '이미지',
  Badge: '배지',
  Input: '입력창',
  Divider: '구분선',
};

let iframeNodeCache: Record<string, IframeNodeInfo> = {};

export function updateIframeNodeCache(nodes: Record<string, IframeNodeInfo> | undefined): void {
  if (!nodes || typeof nodes !== 'object') return;
  iframeNodeCache = { ...iframeNodeCache, ...nodes };
}

export function upsertIframeNodeCache(info: IframeNodeInfo | null | undefined): void {
  if (!info?.nodeId) return;
  iframeNodeCache[info.nodeId] = { ...iframeNodeCache[info.nodeId], ...info };
}

export function clearIframeNodeCache(): void {
  iframeNodeCache = {};
}

export function getIframeNodeInfo(nodeId: string): IframeNodeInfo | null {
  if (!nodeId || nodeId === '__screen__' || nodeId === '__region__') return null;
  return iframeNodeCache[nodeId] ?? null;
}

export function getScreenIframe(): HTMLIFrameElement | null {
  return document.getElementById('gdt-screen-iframe') as HTMLIFrameElement | null;
}

export function postToScreenIframe(msg: Record<string, unknown>): boolean {
  const iframe = getScreenIframe();
  if (!iframe?.contentWindow) return false;
  try {
    iframe.contentWindow.postMessage({ __gdtParent: true, ...msg }, '*');
    return true;
  } catch {
    return false;
  }
}

export function syncIframeState(state: AppState): void {
  const iframe = getScreenIframe();
  if (!iframe?.contentWindow) return;
  const activeActId =
    state.activeActId ??
    (state.activeScreenId ? state.registry.screens[state.activeScreenId]?.acts[0]?.id : undefined) ??
    'default';

  postToScreenIframe({
    type: 'gdt:set-tokens',
    vars: buildDesignSystemCssVarsMap(state.ds),
  });
  postToScreenIframe({
    type: 'gdt:set-mode',
    pinMode: state.pinMode,
    passthrough: state.feedbackPassthrough,
  });
  postToScreenIframe({
    type: 'gdt:set-act',
    actId: activeActId,
  });
  postToScreenIframe({
    type: 'gdt:motion-env',
    tier: state.stageMotionTier,
    loopsPaused: state.stageLoopsPaused,
  });

  // Resolve any saved feedback pick-ids alongside standard nodes
  const openIds = state.feedback.items
    .filter((it) => it.screenId === state.activeScreenId && it.status === 'open')
    .flatMap((it) => it.spatial.hitNodeIds)
    .filter(Boolean);
  if (openIds.length > 0) {
    postToScreenIframe({ type: 'gdt:resolve-ids', ids: [...new Set(openIds)] });
  } else {
    postToScreenIframe({ type: 'gdt:query-rects' });
  }
  if (state.pinMode && state.feedbackTimelineOpen) {
    postToScreenIframe({ type: 'gdt:anim-query' });
  }
}

export function getScreenNodeLabel(node: ScreenNode | null): string {
  if (!node) return '';
  const text =
    node.props?.text ||
    node.props?.label ||
    node.props?.title ||
    node.label ||
    node.props?.subtitle ||
    '';
  return typeof text === 'string' ? text.trim().slice(0, 18) : '';
}

function formatMinimalNodeLabel(kind?: string, label?: string): string {
  const kindLabel = kind ? (NODE_KIND_KO[kind] ?? '요소') : '요소';
  const cleanLabel = (label ?? '').replace(/\s+/g, ' ').trim().slice(0, 18);
  if (!cleanLabel) return kindLabel;
  if (cleanLabel === kindLabel) return kindLabel;
  if (kind === 'Text' || kind === 'Button' || kind === 'Tabs' || kind === 'Badge') {
    return cleanLabel;
  }
  return cleanLabel;
}

export function describeScreenNode(node: ScreenNode | null, fallbackId?: string): string {
  if (fallbackId === '__region__') return '지정 영역';
  if (node) {
    const text = getScreenNodeLabel(node);
    return formatMinimalNodeLabel(node.kind, text);
  }
  if (fallbackId && fallbackId !== '__screen__') {
    const cached = iframeNodeCache[fallbackId];
    if (cached) {
      return formatMinimalNodeLabel(cached.kind, cached.label);
    }
    const mount = document.getElementById('gdt-screen-dom-mount');
    const domEl = mount?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(fallbackId)}"]`);
    if (domEl) {
      const rawLabel =
        domEl.dataset.nodeLabel ||
        domEl.getAttribute('aria-label') ||
        (domEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18);
      return formatMinimalNodeLabel(domEl.dataset.nodeKind, rawLabel);
    }
    return '요소';
  }
  return '화면 전체';
}

export function getDomNodeBoundTokenRefs(
  nodeId: string,
  validTokenPaths: Record<string, unknown>
): string[] {
  if (!nodeId || nodeId === '__screen__' || nodeId === '__region__') return [];
  const cached = iframeNodeCache[nodeId];
  if (cached?.tokenRefs && cached.tokenRefs.length > 0) {
    return [
      ...new Set(
        cached.tokenRefs
          .map((s) => s.trim().replace(/^\{|\}$/g, ''))
          .filter((p) => Boolean(p) && Boolean(validTokenPaths[p]))
      ),
    ];
  }
  const mount = document.getElementById('gdt-screen-dom-mount');
  const domEl = mount?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(nodeId)}"]`);
  const raw = domEl?.dataset.tokenRefs || '';
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(/[\s,]+/)
        .map((s) => s.trim().replace(/^\{|\}$/g, ''))
        .filter((p) => Boolean(p) && Boolean(validTokenPaths[p]))
    ),
  ];
}

export function findScreenNodeInTree(root: ScreenNode, nodeId: string): ScreenNode | null {
  if (root.id === nodeId) return root;
  if (root.children) {
    for (const child of root.children) {
      const found = findScreenNodeInTree(child, nodeId);
      if (found) return found;
    }
  }
  return null;
}

export function renderIframeHoverBox(state: AppState, info: IframeNodeInfo | null): void {
  const outer = document.getElementById('gdt-screen-stage-outer');
  const hoverBox = document.getElementById('gdt-fb-hover-box');
  const hoverLbl = document.getElementById('gdt-fb-hover-label');
  if (!outer || !hoverBox || !hoverLbl) return;

  if (
    !state.pinMode ||
    state.feedbackPassthrough ||
    !info?.nodeId ||
    !info.rect ||
    info.nodeId === state.selectedFeedbackNodeId
  ) {
    hoverBox.style.display = 'none';
    return;
  }

  upsertIframeNodeCache(info);
  const oRect = outer.getBoundingClientRect();
  if (oRect.width < 20 || oRect.height < 20) return;

  const scaleX = oRect.width / 1600;
  const scaleY = oRect.height / 900;
  const left = Math.max(0, info.rect.left * scaleX);
  const top = Math.max(0, info.rect.top * scaleY);
  const width = Math.min(oRect.width - left, Math.max(4, info.rect.width * scaleX));
  const height = Math.min(oRect.height - top, Math.max(4, info.rect.height * scaleY));

  hoverBox.style.display = 'block';
  hoverBox.style.left = `${left.toFixed(1)}px`;
  hoverBox.style.top = `${top.toFixed(1)}px`;
  hoverBox.style.width = `${width.toFixed(1)}px`;
  hoverBox.style.height = `${height.toFixed(1)}px`;
  hoverLbl.textContent = formatMinimalNodeLabel(info.kind, info.label);
  hoverLbl.classList.toggle('is-below', top < 24);
}

function syncStageScale(): void {
  const outer = document.getElementById('gdt-screen-stage-outer');
  if (!outer) return;
  const w = outer.clientWidth;
  if (w > 40) {
    outer.style.setProperty('--stage-scale', (w / 1600).toFixed(4));
  }
}

export function syncFeedbackOverlays(state: AppState): void {
  const outer = document.getElementById('gdt-screen-stage-outer');
  if (!outer) return;
  const outerRect = outer.getBoundingClientRect();
  if (outerRect.width < 20 || outerRect.height < 20) return;

  const hasIframe = Boolean(getScreenIframe());
  const scaleX = outerRect.width / 1600;
  const scaleY = outerRect.height / 900;

  const resolveBox = (
    nodeId: string
  ): { left: number; top: number; width: number; height: number; right: number; bottom: number } | null => {
    if (hasIframe) {
      const r = iframeNodeCache[nodeId]?.rect;
      if (!r) return null;
      const left = Math.max(0, r.left * scaleX);
      const top = Math.max(0, r.top * scaleY);
      const width = Math.min(outerRect.width - left, Math.max(4, r.width * scaleX));
      const height = Math.min(outerRect.height - top, Math.max(4, r.height * scaleY));
      return { left, top, width, height, right: left + width, bottom: top + height };
    }
    const targetEl = outer.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(nodeId)}"]`);
    if (!targetEl) return null;
    const r = targetEl.getBoundingClientRect();
    const left = Math.max(0, r.left - outerRect.left);
    const top = Math.max(0, r.top - outerRect.top);
    const width = Math.min(outerRect.width - left, Math.max(4, r.width));
    const height = Math.min(outerRect.height - top, Math.max(4, r.height));
    return { left, top, width, height, right: left + width, bottom: top + height };
  };

  // 1. Selected element or dragged region highlight box
  let activeBox: { left: number; top: number; width: number; height: number; right: number; bottom: number } | null = null;
  const selBox = document.getElementById('gdt-fb-selected-box');
  if (selBox) {
    if (state.pinMode && state.selectedFeedbackRegion) {
      const reg = state.selectedFeedbackRegion;
      const left = Math.max(0, reg.left * scaleX);
      const top = Math.max(0, reg.top * scaleY);
      const width = Math.min(outerRect.width - left, Math.max(12, reg.width * scaleX));
      const height = Math.min(outerRect.height - top, Math.max(12, reg.height * scaleY));
      activeBox = { left, top, width, height, right: left + width, bottom: top + height };
    } else if (
      state.pinMode &&
      state.selectedFeedbackNodeId &&
      state.selectedFeedbackNodeId !== '__screen__' &&
      state.selectedFeedbackNodeId !== '__region__'
    ) {
      activeBox = resolveBox(state.selectedFeedbackNodeId);
    }

    if (activeBox) {
      selBox.style.display = 'block';
      selBox.style.left = `${activeBox.left.toFixed(1)}px`;
      selBox.style.top = `${activeBox.top.toFixed(1)}px`;
      selBox.style.width = `${activeBox.width.toFixed(1)}px`;
      selBox.style.height = `${activeBox.height.toFixed(1)}px`;
      const selTag = selBox.querySelector<HTMLElement>('.fb-box-tag');
      if (selTag) selTag.classList.toggle('is-below', activeBox.top < 24);
    } else {
      selBox.style.display = 'none';
    }
  }

  // 2. Smart-positioned floating inline comment popover right next to the selected element/region
  const popover = document.getElementById('gdt-fb-floating-popover');
  if (popover) {
    if (state.pinMode && state.feedbackPopoverOpen && !state.feedbackPassthrough) {
      popover.style.display = 'flex';
      const popW = Math.min(286, outerRect.width - 16);
      const popH = popover.offsetHeight || 104;
      const gap = 10;
      let left = (outerRect.width - popW) / 2;
      let top = 24;

      if (activeBox) {
        if (activeBox.right + gap + popW <= outerRect.width - 8) {
          left = activeBox.right + gap;
          top = activeBox.top;
        } else if (activeBox.left - gap - popW >= 8) {
          left = activeBox.left - gap - popW;
          top = activeBox.top;
        } else if (activeBox.bottom + gap + popH <= outerRect.height - 8) {
          left = activeBox.left;
          top = activeBox.bottom + gap;
        } else {
          left = activeBox.left;
          top = activeBox.top - gap - popH;
        }
      }

      left = Math.max(8, Math.min(outerRect.width - popW - 8, left));
      top = Math.max(8, Math.min(outerRect.height - popH - 8, top));
      popover.style.left = `${left.toFixed(1)}px`;
      popover.style.top = `${top.toFixed(1)}px`;
    } else {
      popover.style.display = 'none';
    }
  }

  // 3. Component-anchored feedback badges (#1, #2...)
  const badges = outer.querySelectorAll<HTMLElement>('.gdt-fb-comp-badge[data-fb-badge-node]');
  const perNodeCount = new Map<string, number>();
  badges.forEach((badge) => {
    const nodeId = badge.dataset.fbBadgeNode;
    if (!nodeId || nodeId === '__screen__' || nodeId === '__region__') return;
    const box = resolveBox(nodeId);
    if (!box) return;
    const stackIdx = perNodeCount.get(nodeId) ?? 0;
    perNodeCount.set(nodeId, stackIdx + 1);
    const left = Math.min(outerRect.width - 14, Math.max(14, box.right - stackIdx * 20));
    const top = Math.min(outerRect.height - 14, Math.max(14, box.top));
    badge.style.left = `${left.toFixed(1)}px`;
    badge.style.top = `${top.toFixed(1)}px`;
  });
}

export function bindStageScale(state?: AppState): ResizeObserver | null {
  const outer = document.getElementById('gdt-screen-stage-outer');
  if (!outer) return null;
  syncStageScale();
  if (state) {
    if (getScreenIframe()) {
      syncIframeState(state);
    }
    syncFeedbackOverlays(state);
  }
  const observer = new ResizeObserver(() => {
    syncStageScale();
    if (state) syncFeedbackOverlays(state);
  });
  observer.observe(outer);
  return observer;
}

export function syncScreenFrame(state: AppState, cs: ReturnType<MasterClock['getState']>): void {
  const { frame } = cs;
  const mount = document.getElementById('gdt-screen-dom-mount');
  const fxCanvas = document.getElementById('gdt-screen-fx-canvas') as HTMLCanvasElement | null;
  const scrubber = document.getElementById('gdt-stage-scrubber') as HTMLInputElement | null;
  const readout = document.getElementById('gdt-stage-time-readout');

  if (mount) {
    if (!state.activeScreenId || !state.registry.screens[state.activeScreenId]) {
      return;
    }
    const authored = state.registry.screens[state.activeScreenId]!;
    const existingIframe = getScreenIframe();

    if (authored.customHtml && existingIframe && existingIframe.dataset.screenId === authored.id) {
      // Zero-flicker 60fps choreography sync via postMessage (never reload the sandboxed iframe!)
      postToScreenIframe({
        type: 'gdt:choreo-frame',
        shake: frame?.shake ?? null,
        pose: frame?.pose ?? null,
        targetNodeId: state.stageTargetNodeId ?? null,
      });
    } else {
      const resolvedScreen = resolveScreenState(
        state.registry,
        state.activeScreenId,
        state.activeActId,
        'standard'
      );
      const highlighted = new Set<string>();
      for (const pin of state.feedback.items) {
        if (pin.screenId === state.activeScreenId && pin.status === 'open') {
          for (const nid of pin.spatial.hitNodeIds) highlighted.add(nid);
        }
      }
      mount.innerHTML = renderScreenStageHtml({
        ds: state.ds,
        screen: resolvedScreen,
        frame,
        activeTargetNodeId: state.stageTargetNodeId,
        highlightedFeedbackNodeIds: highlighted,
        interactiveState: state.stageInteractiveState,
        pinMode: state.pinMode,
        assetIds: getKnownAssetIds(),
      });
    }
  }
  if (fxCanvas) {
    const ctx2d = fxCanvas.getContext('2d');
    if (ctx2d) {
      renderCanvasFxOverlay(ctx2d, 1600, 900, frame, null);
    }
  }
  if (scrubber && document.activeElement !== scrubber) {
    scrubber.max = String(cs.totalDurationMs);
    scrubber.value = String(Math.round(cs.currentTimeMs));
  }
  if (readout) {
    readout.textContent = `${Math.round(cs.currentTimeMs)} / ${cs.totalDurationMs}ms`;
  }
  syncFeedbackOverlays(state);
}
