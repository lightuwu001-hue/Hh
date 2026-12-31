import {
  GAME_UI_SCREEN_CATALOG,
  SCREEN_CATALOG_CATEGORIES,
  SCREEN_LAYER_LABELS,
  auditCustomCssMotion,
  getProjectPlannedScreens,
  getScreenCategoryMeta,
  resolveScreenState,
  type ResolvedDesignSystem,
} from '@gdt/core';
import { getRecipeTotalDurationMs, type EvaluatedRecipeFrame } from '@gdt/director';
import { renderScreenStageHtml } from '@gdt/renderer-web';
import type {
  FeedbackDocument,
  FeedbackItem,
  GdtRegistry,
  PlannedScreenSpec,
  ProjectCompositionSpec,
  ScreenCatalogCategoryId,
  ScreenCatalogEntry,
  ScreenLayer,
  ScreenNode,
} from '@gdt/schema';
import { icon } from '../../icons.js';
import { escapeHtml } from '../../shared/html.js';
import {
  getActiveCliInfo,
  getCliShortLabel,
  type AiConnectionMode,
  type AiStatusResponse,
  type LocalCliId,
} from '../../app/ai-client.js';
import type {
  FeedbackRegionSelection,
  LiveAnimSnapshot,
  StageCaptureMode,
} from '../../app/state.js';
import {
  PREVIEW_BACKGROUND_LABELS,
  type PreviewBackground,
} from './metadata.js';
import {
  describeScreenNode,
  findScreenNodeInTree,
} from './viewport.js';
import { renderListButtonHtml } from '../feedback/view.js';
import { getKnownAssetIds } from '../assets/known-assets.js';
import { getMakeProgress, getScreenMakeStatus } from './make-queue.js';
import { renderScreenRawValues } from './screen-raw-values.js';

export const findScreenNodeById = findScreenNodeInTree;

const PLAYBACK_RATES: ReadonlyArray<number> = [0.5, 1];

export interface ScreenViewerRenderOptions {
  registry: GdtRegistry;
  project: ProjectCompositionSpec;
  ds: ResolvedDesignSystem;
  feedback: FeedbackDocument;
  activeScreenId: string | null;
  activeActId?: string;
  screenPickerOpen: boolean;
  screenPickerCategory: ScreenCatalogCategoryId | 'all';
  screenPickerQuery: string;
  customScreenName: string;
  customScreenCategory: ScreenCatalogCategoryId;
  customScreenLayer: ScreenLayer;
  previewBackground: PreviewBackground;
  frame: EvaluatedRecipeFrame | null;
  activeTargetNodeId?: string;
  activeRecipeId: string;
  clockTimeMs: number;
  clockPlaying: boolean;
  playbackRate: number;
  stageCaptureMode: StageCaptureMode;
  stageMotionTier: 'full' | 'reduced' | 'off';
  stageLoopsPaused: boolean;
  liveAnimSnapshot: LiveAnimSnapshot | null;
  interactiveState: Record<string, number | boolean | string>;
  pinMode: boolean;
  feedbackSidebarOpen: boolean;
  feedbackTimelineOpen: boolean;
  feedbackPassthrough: boolean;
  feedbackPopoverOpen: boolean;
  selectedFeedbackNodeId: string | null;
  selectedFeedbackNodeChain: string[];
  selectedFeedbackRegion: FeedbackRegionSelection | null;
  editingFeedbackItemId: string | null;
  editingFeedbackDraft: string;
  feedbackCommentDraft: string;
  feedbackOverallNote: string;
  screenGenNote: string;
  attachChoreoSnapshot: boolean;
  aiMode: AiConnectionMode;
  selectedCli: LocalCliId;
  aiStatus: AiStatusResponse | null;
  aiBusyLabel: string | null;
}

function renderCatalogCard(
  entry: ScreenCatalogEntry,
  plannedList: PlannedScreenSpec[],
  registry: GdtRegistry
): string {
  const matchedPlans = plannedList.filter(
    (p) => p.catalogId === entry.id || p.id === entry.id
  );
  const isChecked = matchedPlans.length > 0;
  const hasSavedMockup =
    Boolean(registry.screens[entry.id]) || matchedPlans.some((p) => Boolean(registry.screens[p.id]));

  return `
    <div class="gdt-sp-card ${isChecked ? 'is-checked' : ''}">
      <label class="gdt-sp-card-check">
        <input
          type="checkbox"
          data-toggle-catalog-screen="${escapeHtml(entry.id)}"
          ${isChecked ? 'checked' : ''}
        />
        <span class="gdt-sp-card-body">
          <span class="gdt-sp-card-title-row">
            <strong>${escapeHtml(entry.name)}</strong>
            ${hasSavedMockup ? `<span class="gdt-sp-saved-pill" title="작성된 목업 파일 보유">목업</span>` : ''}
            ${matchedPlans.length > 1 ? `<span class="gdt-sp-count-pill">×${matchedPlans.length}</span>` : ''}
          </span>
          <span class="gdt-sp-card-desc" title="${escapeHtml(entry.summary)}">${escapeHtml(entry.summary)}</span>
        </span>
      </label>
      ${
        isChecked
          ? `<button
              type="button"
              class="gdt-sp-dup-btn"
              data-duplicate-catalog-screen="${escapeHtml(entry.id)}"
              title="같은 유형의 화면을 하나 더 추가"
            >${icon('plus', 11)} 추가</button>`
          : ''
      }
    </div>
  `;
}

export function renderCatalogGridHtml(opts: {
  plannedScreens: PlannedScreenSpec[];
  registry: GdtRegistry;
  category: ScreenCatalogCategoryId | 'all';
  query: string;
}): string {
  const { plannedScreens, registry, category, query } = opts;
  const q = query.trim().toLowerCase();

  const matchesQuery = (entry: ScreenCatalogEntry): boolean => {
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.nameEn.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q)
    );
  };

  const catalogCategories = SCREEN_CATALOG_CATEGORIES.filter((c) => c.id !== 'custom');
  const visibleCategories =
    category === 'all'
      ? catalogCategories
      : catalogCategories.filter((c) => c.id === category);

  const sectionsHtml = visibleCategories
    .map((cat) => {
      const items = GAME_UI_SCREEN_CATALOG.filter(
        (entry) => entry.category === cat.id && matchesQuery(entry)
      );
      if (items.length === 0) return '';
      const selectedInCat = items.filter((e) =>
        plannedScreens.some((p) => p.catalogId === e.id || p.id === e.id)
      ).length;
      return `
        <section class="gdt-sp-group">
          <div class="gdt-sp-group-head">
            <h3>${escapeHtml(cat.name)}</h3>
            <span class="gdt-sp-group-count">${selectedInCat} / ${items.length}</span>
          </div>
          <div class="gdt-sp-grid">
            ${items.map((entry) => renderCatalogCard(entry, plannedScreens, registry)).join('')}
          </div>
        </section>
      `;
    })
    .filter(Boolean)
    .join('');

  if (!sectionsHtml) {
    return `
      <div class="gdt-sp-empty">
        <p><strong>"${escapeHtml(query)}"</strong> 검색 결과가 없습니다.</p>
      </div>
    `;
  }

  return sectionsHtml;
}

function renderMakeAllButton(pendingCount: number, isBusy: boolean): string {
  if (pendingCount === 0) return '';
  return `<button
      type="button"
      class="gdt-btn primary sm"
      data-make-pending-screens="1"
      title="아직 만들지 않은 화면을 하나씩 차례로 만듭니다"
      ${isBusy ? 'disabled' : ''}
    >${icon('spark', 13)} 화면 ${pendingCount}개 ${pendingCount > 1 ? '모두 ' : ''}만들기</button>`;
}

function renderMakeProgressHtml(): string {
  const progress = getMakeProgress();
  if (!progress) return '';
  return `
    <div class="gdt-sv-make-progress" role="status">
      <span>${progress.position}/${progress.total} 만드는 중 · 남은 화면 ${progress.remaining}개</span>
      <button type="button" class="gdt-btn xs" data-cancel-ai-task="1">멈추기</button>
    </div>
  `;
}

function renderScreenStatusHtml(screenId: string, isReady: boolean): string {
  const make = getScreenMakeStatus(screenId);
  if (make?.status === 'making') return '<span class="scr-status making">만드는 중</span>';
  if (make?.status === 'waiting') return '<span class="scr-status pending">차례 대기</span>';
  if (make?.status === 'failed') {
    return `<span class="scr-status failed" title="${escapeHtml(make.error)}">실패</span>`;
  }
  return `<span class="scr-status ${isReady ? 'ready' : 'pending'}">${isReady ? '구성됨' : '대기'}</span>`;
}

function renderScreenPickerHtml(opts: {
  /** Made from the confirmed draft */
  hasParts: boolean;
  pendingCount: number;
  isBusy: boolean;
  plannedScreens: PlannedScreenSpec[];
  registry: GdtRegistry;
  category: ScreenCatalogCategoryId | 'all';
  query: string;
  customScreenName: string;
  customScreenCategory: ScreenCatalogCategoryId;
  customScreenLayer: ScreenLayer;
}): string {
  const {
    plannedScreens,
    registry,
    category,
    query,
    customScreenName,
    customScreenCategory,
    customScreenLayer,
  } = opts;

  const catalogCategories = SCREEN_CATALOG_CATEGORIES.filter((c) => c.id !== 'custom');

  return `
    <main class="gdt-sv-center gdt-sp-main">
      <div class="gdt-sp-header">
        <div class="gdt-sp-header-top">
          <div>
            <h2>만들 화면을 골라 주세요</h2>
            ${
              opts.hasParts
                ? `<p>토큰과 부품이 준비됐습니다. <button type="button" class="gdt-btn sm" data-goto-stage="3">부품 먼저 보기</button></p>`
                : ''
            }
          </div>
          ${
            plannedScreens.length > 0
              ? `<div class="gdt-sp-header-actions">
                  <button type="button" class="gdt-btn sm ${opts.pendingCount > 0 ? '' : 'primary'}" data-close-screen-picker="1">
                    ${icon('check', 13)} 선택 완료 (${plannedScreens.length})
                  </button>
                  ${renderMakeAllButton(opts.pendingCount, opts.isBusy)}
                </div>`
              : ''
          }
        </div>

        <div class="gdt-sp-custom-bar">
          <input
            type="text"
            id="gdt-custom-screen-name"
            class="gdt-sp-input"
            data-custom-screen-name="1"
            value="${escapeHtml(customScreenName)}"
            placeholder="커스텀 화면 이름..."
          />
          <select class="gdt-sp-select" data-custom-screen-category="1" aria-label="커스텀 화면 분류">
            ${SCREEN_CATALOG_CATEGORIES.map(
              (c) =>
                `<option value="${c.id}" ${c.id === customScreenCategory ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
            ).join('')}
          </select>
          <select class="gdt-sp-select" data-custom-screen-layer="1" aria-label="커스텀 화면 레이어">
            ${(Object.entries(SCREEN_LAYER_LABELS) as Array<[ScreenLayer, string]>)
              .map(
                ([layerId, label]) =>
                  `<option value="${layerId}" ${layerId === customScreenLayer ? 'selected' : ''}>${escapeHtml(label)}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="gdt-btn primary sm" data-add-custom-screen="1">
            ${icon('plus', 12)} 추가
          </button>
        </div>

        <div class="gdt-sp-filter-row">
          <div class="gdt-sp-search-wrap">
            ${icon('search', 13)}
            <input
              type="search"
              id="gdt-sp-search-input"
              data-screen-picker-search="1"
              value="${escapeHtml(query)}"
              placeholder="화면 이름 · 영문명 · 용도 검색..."
              aria-label="카탈로그 화면 검색"
            />
          </div>
          <div class="gdt-sp-cat-tabs" role="tablist" aria-label="화면 카테고리">
            <button
              type="button"
              class="gdt-sp-cat-tab ${category === 'all' ? 'active' : ''}"
              data-picker-category="all"
            >전체 (${GAME_UI_SCREEN_CATALOG.length})</button>
            ${catalogCategories
              .map((cat) => {
                const count = GAME_UI_SCREEN_CATALOG.filter((e) => e.category === cat.id).length;
                return `
                  <button
                    type="button"
                    class="gdt-sp-cat-tab ${category === cat.id ? 'active' : ''}"
                    data-picker-category="${cat.id}"
                  >${escapeHtml(cat.name)} (${count})</button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="gdt-sp-scroll" id="gdt-sp-scroll">
        <div id="gdt-sp-catalog-grid">
          ${renderCatalogGridHtml({ plannedScreens, registry, category, query })}
        </div>
      </div>
    </main>
  `;
}

function getShortHumanTargetLabel(
  nodeId: string | null,
  region: FeedbackRegionSelection | null,
  resolvedRoot: ScreenNode | null
): string {
  if (region || nodeId === '__region__') return '지정 영역';
  if (!nodeId || nodeId === '__screen__') return '화면 전체';
  const node = resolvedRoot ? findScreenNodeInTree(resolvedRoot, nodeId) : null;
  return describeScreenNode(node, nodeId);
}

function getCardTargetLabel(item: FeedbackItem, resolvedRoot: ScreenNode | null): string {
  const path = (item.spatial.primaryNodePath || '').trim();
  if (path && !path.startsWith('#') && !path.startsWith('pick:')) {
    return path;
  }
  const primaryId = item.spatial.hitNodeIds[0] ?? null;
  if (!primaryId) return item.spatial.kind === 'box' ? '지정 영역' : '화면 전체';
  const node = resolvedRoot ? findScreenNodeInTree(resolvedRoot, primaryId) : null;
  return describeScreenNode(node, primaryId);
}

function renderFeedbackOverlayInnerHtml(opts: {
  openItems: FeedbackItem[];
  pinMode: boolean;
  feedbackPassthrough: boolean;
  feedbackPopoverOpen: boolean;
  feedbackTimelineOpen: boolean;
  attachChoreoSnapshot: boolean;
  isCustomHtml: boolean;
  stageCaptureMode: StageCaptureMode;
  liveAnimSnapshot: LiveAnimSnapshot | null;
  clockTimeMs: number;
  selectedFeedbackNodeId: string | null;
  selectedFeedbackRegion: FeedbackRegionSelection | null;
  feedbackCommentDraft: string;
  resolvedRoot: ScreenNode | null;
}): string {
  const {
    openItems,
    pinMode,
    feedbackPassthrough,
    feedbackPopoverOpen,
    feedbackTimelineOpen,
    attachChoreoSnapshot,
    isCustomHtml,
    stageCaptureMode,
    liveAnimSnapshot,
    clockTimeMs,
    selectedFeedbackNodeId,
    selectedFeedbackRegion,
    feedbackCommentDraft,
    resolvedRoot,
  } = opts;

  const isScreenWide =
    !selectedFeedbackRegion &&
    (!selectedFeedbackNodeId || selectedFeedbackNodeId === '__screen__');
  const targetLabel = getShortHumanTargetLabel(
    selectedFeedbackNodeId,
    selectedFeedbackRegion,
    resolvedRoot
  );
  const canStepParent = !isScreenWide && !selectedFeedbackRegion;
  const activeMs =
    isCustomHtml && stageCaptureMode === 'live'
      ? Math.round(liveAnimSnapshot?.currentTimeMs ?? 0)
      : Math.round(clockTimeMs);

  return `
    ${
      pinMode && !feedbackPassthrough
        ? `
          <div class="gdt-fb-hover-box" id="gdt-fb-hover-box" style="display:none;">
            <span class="fb-box-tag" id="gdt-fb-hover-label"></span>
          </div>
          <div class="gdt-fb-selected-box" id="gdt-fb-selected-box" style="display:none;">
            <span class="fb-box-tag is-selected">${escapeHtml(targetLabel)}</span>
          </div>
          <div
            class="gdt-fb-floating-popover"
            id="gdt-fb-floating-popover"
            style="display:${feedbackPopoverOpen ? 'flex' : 'none'};"
          >
            <div class="fb-pop-head">
              <strong class="fb-pop-target">${escapeHtml(targetLabel)}</strong>
              <div class="fb-pop-tools">
                ${
                  canStepParent
                    ? `<button
                        type="button"
                        class="fb-pop-icon-btn"
                        data-fb-step-parent="1"
                        title="상위 영역 선택 (Alt+↑)"
                      >${icon('arrowUp', 12)}</button>`
                    : ''
                }
                <button
                  type="button"
                  class="fb-pop-icon-btn ${feedbackTimelineOpen || attachChoreoSnapshot ? 'active' : ''}"
                  data-fb-toggle-timeline="1"
                  title="모션 시점 포착"
                >${icon('clock', 12)}${
                  attachChoreoSnapshot
                    ? `<span class="fb-pop-ms" id="gdt-fb-attached-live-text">${activeMs}ms</span>`
                    : ''
                }</button>
                <button
                  type="button"
                  class="fb-pop-icon-btn"
                  data-fb-close-popover="1"
                  title="닫기 (Esc)"
                >${icon('close', 12)}</button>
              </div>
            </div>
            <textarea
              id="gdt-fb-comment-input"
              class="gdt-fb-pop-input"
              rows="2"
              placeholder="수정할 내용을 입력하세요 · Enter"
            >${escapeHtml(feedbackCommentDraft)}</textarea>
            <div class="fb-pop-foot">
              <button
                type="button"
                class="gdt-btn primary xs"
                data-save-component-feedback="1"
              >추가</button>
            </div>
          </div>
        `
        : ''
    }
    ${openItems
      .map((item, idx) => {
        const primaryNodeId = item.spatial.hitNodeIds[0] ?? '';
        const fallbackLeft = Math.max(4, Math.min(96, item.spatial.x / 19.2));
        const fallbackTop = Math.max(6, Math.min(94, item.spatial.y / 10.8));
        const isSelected = Boolean(primaryNodeId && primaryNodeId === selectedFeedbackNodeId);
        const hasTemporal = Boolean(item.temporal?.recipeId);
        const previewText = item.comment.replace(/\s+/g, ' ').trim().slice(0, 72);
        return `
          <button
            type="button"
            class="gdt-fb-comp-badge ${isSelected ? 'is-active' : ''} ${hasTemporal ? 'has-motion' : ''}"
            ${primaryNodeId ? `data-fb-badge-node="${escapeHtml(primaryNodeId)}"` : ''}
            data-jump-fb-item="${escapeHtml(item.id)}"
            data-preview-comment="${escapeHtml(previewText)}"
            style="left:${fallbackLeft.toFixed(1)}%;top:${fallbackTop.toFixed(1)}%;"
          >${idx + 1}</button>
        `;
      })
      .join('')}
  `;
}

function renderModeSwitchHtml(pinMode: boolean, openCount: number): string {
  return `
    <div class="gdt-sv-mode-switch" role="group" aria-label="화면 보기 모드">
      <button
        type="button"
        class="mode-btn ${!pinMode ? 'active' : ''}"
        data-set-stage-mode="interact"
        title="화면을 직접 조작하며 확인"
      >${icon('cursor', 12)} 뷰어</button>
      <button
        type="button"
        class="mode-btn ${pinMode ? 'active is-fb' : ''}"
        data-set-stage-mode="feedback"
        title="요소 클릭 또는 영역 드래그로 메모 작성"
      >${icon('pin', 12)} 피드백${openCount > 0 ? `<span class="mode-cnt">${openCount}</span>` : ''}</button>
    </div>
  `;
}

function renderSlimTimelineBarHtml(opts: {
  pinMode: boolean;
  feedbackTimelineOpen: boolean;
  isCustomHtml: boolean;
  stageCaptureMode: StageCaptureMode;
  liveAnimSnapshot: LiveAnimSnapshot | null;
  clockPlaying: boolean;
  clockTimeMs: number;
  totalDurMs: number;
  playbackRate: number;
}): string {
  const {
    pinMode,
    feedbackTimelineOpen,
    isCustomHtml,
    stageCaptureMode,
    liveAnimSnapshot,
    clockPlaying,
    clockTimeMs,
    totalDurMs,
    playbackRate,
  } = opts;

  if (!pinMode || !feedbackTimelineOpen) return '';

  const useLive = isCustomHtml && stageCaptureMode === 'live';
  if (useLive) {
    const snap = liveAnimSnapshot;
    const livePaused = snap?.paused ?? false;
    const liveRate = snap?.playbackRate ?? playbackRate;
    const liveCurMs = Math.round(snap?.currentTimeMs ?? 0);
    const liveMaxMs = Math.max(100, snap?.maxDurationMs ?? 1000);
    return `
      <div class="gdt-sv-slim-timeline">
        <button type="button" class="gdt-icon-btn xs" data-live-anim-toggle="1" title="${livePaused ? '재생' : '정지'}">
          ${icon(livePaused ? 'play' : 'pause', 12)}
        </button>
        <button type="button" class="gdt-icon-btn xs" data-live-anim-replay="1" title="처음부터 재생">
          ${icon('rotateCcw', 12)}
        </button>
        <button type="button" class="gdt-icon-btn xs" data-live-anim-step="-1" title="-1 프레임">
          ${icon('stepBack', 12)}
        </button>
        <button type="button" class="gdt-icon-btn xs" data-live-anim-step="1" title="+1 프레임">
          ${icon('stepForward', 12)}
        </button>
        <input
          type="range"
          id="gdt-live-anim-scrubber"
          class="slim-scrubber"
          min="0"
          max="${liveMaxMs}"
          step="4"
          value="${Math.min(liveCurMs, liveMaxMs)}"
          data-live-anim-scrub="1"
        />
        <code id="gdt-live-anim-readout" class="slim-readout">${liveCurMs}ms</code>
        <div class="choreo-speed-pills" role="group" aria-label="배속">
          ${PLAYBACK_RATES.map(
            (rate) => `
              <button
                type="button"
                class="speed-pill ${Math.abs(liveRate - rate) < 0.01 ? 'active' : ''}"
                data-live-anim-rate="${rate}"
              >${rate}x</button>
            `
          ).join('')}
        </div>
        <button type="button" class="gdt-icon-btn xs" data-fb-toggle-timeline="1" title="닫기">
          ${icon('close', 12)}
        </button>
      </div>
    `;
  }

  return `
    <div class="gdt-sv-slim-timeline">
      <button type="button" class="gdt-icon-btn xs" data-stage-clock-toggle="1" title="${clockPlaying ? '정지' : '재생'}">
        ${icon(clockPlaying ? 'pause' : 'play', 12)}
      </button>
      <button type="button" class="gdt-icon-btn xs" data-stage-step="-1" title="-1 프레임">
        ${icon('stepBack', 12)}
      </button>
      <button type="button" class="gdt-icon-btn xs" data-stage-step="1" title="+1 프레임">
        ${icon('stepForward', 12)}
      </button>
      <input
        type="range"
        id="gdt-stage-scrubber"
        class="slim-scrubber"
        min="0"
        max="${totalDurMs}"
        step="4"
        value="${Math.round(Math.min(clockTimeMs, totalDurMs))}"
        data-stage-scrub="1"
      />
      <code id="gdt-stage-time-readout" class="slim-readout">${Math.round(clockTimeMs)}ms</code>
      <div class="choreo-speed-pills" role="group" aria-label="배속">
        ${PLAYBACK_RATES.map(
          (rate) => `
            <button
              type="button"
              class="speed-pill ${Math.abs(playbackRate - rate) < 0.01 ? 'active' : ''}"
              data-stage-rate="${rate}"
            >${rate}x</button>
          `
        ).join('')}
      </div>
      <button type="button" class="gdt-icon-btn xs" data-fb-toggle-timeline="1" title="닫기">
        ${icon('close', 12)}
      </button>
    </div>
  `;
}

function renderSceneBackdropToggle(plan: PlannedScreenSpec): string {
  return `
    <label class="gdt-scene-backdrop" title="다음 생성·반영 때 적용됩니다">
      <input
        type="checkbox"
        id="gdt-scene-backdrop"
        data-screen-id="${escapeHtml(plan.id)}"
        ${plan.sceneBackdrop ? 'checked' : ''}
      />
      배경 장면 포함
    </label>
  `;
}

function renderMinimalFeedbackDrawerHtml(opts: {
  plan: PlannedScreenSpec;
  isPendingScreen: boolean;
  openItems: FeedbackItem[];
  resolvedRoot: ScreenNode | null;
  selectedFeedbackNodeId: string | null;
  editingFeedbackItemId: string | null;
  editingFeedbackDraft: string;
  feedbackCommentDraft: string;
  feedbackOverallNote: string;
  cliLabel: string | null;
  isBusy: boolean;
}): string {
  const {
    plan,
    isPendingScreen,
    openItems,
    resolvedRoot,
    selectedFeedbackNodeId,
    editingFeedbackItemId,
    editingFeedbackDraft,
    feedbackCommentDraft,
    feedbackOverallNote,
    cliLabel,
    isBusy,
  } = opts;

  const screenId = plan.id;
  const canApply = openItems.length > 0 || feedbackOverallNote.trim().length > 0;

  return `
    <aside class="gdt-sv-pin-drawer">
      <div class="gdt-sv-pin-head">
        <strong>메모 (${openItems.length})</strong>
        <button
          type="button"
          class="gdt-icon-btn xs"
          data-set-stage-mode="interact"
          title="피드백 닫기"
        >${icon('close', 13)}</button>
      </div>

      ${
        isPendingScreen
          ? `
            <div class="gdt-fb-pending-composer">
              <textarea
                id="gdt-fb-comment-input"
                class="gdt-fb-pop-input"
                rows="2"
                placeholder="화면 구성 메모를 입력하세요 · Enter"
              >${escapeHtml(feedbackCommentDraft)}</textarea>
              <div class="fb-pop-foot">
                <button
                  type="button"
                  class="gdt-btn primary xs"
                  data-save-component-feedback="1"
                >추가</button>
              </div>
            </div>
          `
          : ''
      }

      <div class="gdt-sv-pin-body">
        ${
          openItems.length === 0
            ? `<p class="pin-empty-hint">${
                isPendingScreen
                  ? '구성 메모를 남겨보세요'
                  : '요소를 클릭하거나 드래그해 메모를 남기세요'
              }</p>`
            : openItems
                .map((item, idx) => {
                  const targetNodeId = item.spatial.hitNodeIds[0];
                  const targetLabel = getCardTargetLabel(item, resolvedRoot);
                  const isSelected = Boolean(
                    targetNodeId && targetNodeId === selectedFeedbackNodeId
                  );
                  const isEditing = editingFeedbackItemId === item.id;
                  return `
                    <div class="gdt-pin-card ${isSelected ? 'is-selected' : ''}" data-jump-fb-item="${escapeHtml(item.id)}">
                      <div class="pin-card-top">
                        <div class="pin-card-target">
                          <span class="pin-badge">#${idx + 1}</span>
                          <span class="pin-comp-chip">${escapeHtml(targetLabel)}</span>
                        </div>
                        <div class="pin-card-actions">
                          <button
                            type="button"
                            class="pin-mini-btn"
                            data-edit-fb-item="${escapeHtml(item.id)}"
                            title="수정"
                          >${icon('edit', 11)}</button>
                          <button
                            type="button"
                            class="pin-mini-btn is-danger"
                            data-delete-fb-item="${escapeHtml(item.id)}"
                            title="삭제"
                          >${icon('trash', 11)}</button>
                        </div>
                      </div>
                      ${
                        item.temporal?.recipeId
                          ? `<span class="pin-temporal-chip">${icon('clock', 10)} ${Math.round(item.temporal.frozenAtMs)}ms</span>`
                          : ''
                      }
                      ${
                        isEditing
                          ? `
                            <div class="pin-edit-row">
                              <input
                                type="text"
                                id="gdt-fb-edit-input"
                                class="pin-edit-input"
                                value="${escapeHtml(editingFeedbackDraft)}"
                              />
                              <button
                                type="button"
                                class="gdt-btn primary xs"
                                data-save-edit-fb-item="${escapeHtml(item.id)}"
                              >저장</button>
                              <button
                                type="button"
                                class="gdt-icon-btn xs"
                                data-cancel-edit-fb-item="1"
                                title="취소"
                              >${icon('close', 11)}</button>
                            </div>
                          `
                          : `<p class="pin-comment">${escapeHtml(item.comment)}</p>`
                      }
                    </div>
                  `;
                })
                .join('')
        }
      </div>

      <div class="gdt-sv-pin-foot">
        <input
          type="text"
          id="gdt-fb-overall-note"
          class="gdt-fb-overall-input"
          value="${escapeHtml(feedbackOverallNote)}"
          placeholder="전체 메모 (선택)"
        />
        ${isPendingScreen ? '' : renderSceneBackdropToggle(plan)}
        <div class="gdt-sv-pin-foot-actions">
          ${
            cliLabel
              ? `<button
                  type="button"
                  class="gdt-btn primary xs gdt-fb-apply-btn"
                  data-cli-apply-feedback="${escapeHtml(screenId)}"
                  ${isBusy || !canApply ? 'disabled' : ''}
                >${icon('spark', 12)} 반영 (${openItems.length})</button>`
              : ''
          }
          <button
            type="button"
            class="gdt-btn xs ${cliLabel ? '' : 'primary gdt-fb-apply-btn'}"
            data-copy-pin-feedback="${escapeHtml(screenId)}"
            ${!canApply ? 'disabled' : ''}
            title="AI 요청 복사"
          >${icon('copy', 12)} ${cliLabel ? '복사' : 'AI 요청 복사'}</button>
        </div>
      </div>
    </aside>
  `;
}

function renderPendingScreenView(opts: {
  plan: PlannedScreenSpec;
  pendingCount: number;
  previewBackground: PreviewBackground;
  pinMode: boolean;
  feedbackSidebarOpen: boolean;
  openPinsForScreen: FeedbackItem[];
  listButtonHtml: string;
  screenGenNote: string;
  cliLabel: string | null;
  isBusy: boolean;
}): string {
  const {
    plan,
    pendingCount,
    previewBackground,
    pinMode,
    feedbackSidebarOpen,
    openPinsForScreen,
    screenGenNote,
    cliLabel,
    isBusy,
  } = opts;
  const failure = getScreenMakeStatus(plan.id);
  const noteTrim = screenGenNote.trim();
  const singlePrompt = noteTrim
    ? `현재 gdt.project.json의 디자인 토큰을 적용해서 '${plan.name}'(${plan.id}) 화면 목업을 screens/${plan.id}.html에 만들거나 수정하고, 끝나면 gdt html을 실행해줘. 추가 요청: ${noteTrim}`
    : `현재 gdt.project.json의 디자인 토큰을 적용해서 '${plan.name}'(${plan.id}) 화면 목업을 screens/${plan.id}.html에 만들거나 수정하고, 끝나면 gdt html을 실행해줘.`;
  const batchPrompt = `현재 gdt.project.json의 디자인 토큰과 미완성 화면 목록(gdt list screens --pending)을 확인해서 대기 중인 ${pendingCount}개 화면 목업을 각각 screens/<id>.html로 만들고, 끝나면 gdt html을 실행해줘.`;

  return `
    <main class="gdt-sv-center">
      <div class="gdt-sv-stage-toolbar" id="gdt-sv-stage-toolbar">
        <div class="gdt-sv-acts">
          ${
            pinMode
              ? `<button
                  type="button"
                  class="gdt-icon-btn sm ${feedbackSidebarOpen ? 'active' : ''}"
                  data-toggle-fb-sidebar="1"
                  title="화면 목록"
                >${icon('panelLeft', 14)}</button>`
              : ''
          }
          <strong class="cur-scr-name">${escapeHtml(plan.name)}</strong>
          <span class="gdt-sv-status-badge pending">빈 화면</span>
        </div>
        <div class="gdt-sv-env-controls">
          ${
            !pinMode
              ? `<select data-preview-background="1" aria-label="미리보기 배경">
                  ${Object.entries(PREVIEW_BACKGROUND_LABELS)
                    .map(
                      ([id, label]) =>
                        `<option value="${id}" ${id === previewBackground ? 'selected' : ''}>${label}</option>`
                    )
                    .join('')}
                </select>`
              : ''
          }
          ${renderModeSwitchHtml(pinMode, openPinsForScreen.length)}
          ${opts.listButtonHtml}
          ${
            !pinMode
              ? `<button type="button" class="gdt-btn xs ghost" data-remove-planned-screen="${escapeHtml(plan.id)}">
                  ${icon('trash', 12)} 제거
                </button>`
              : ''
          }
        </div>
      </div>

      <div class="gdt-sv-viewport-wrap" id="gdt-sv-viewport-wrap">
        <div
          class="gdt-screen-stage-outer gdt-stage-blank"
          id="gdt-screen-stage-outer"
          data-background="${previewBackground}"
        >
          <div class="gdt-blank-guide">
            <h3>${escapeHtml(plan.name)}</h3>
            ${failure?.status === 'failed' ? `<p class="gdt-blank-error">만들지 못했습니다: ${escapeHtml(failure.error)}</p>` : ''}
            <div class="gdt-blank-note-wrap">
              <label for="gdt-blank-screen-note">구성 메모 (선택)</label>
              <input
                type="text"
                id="gdt-blank-screen-note"
                class="gdt-blank-note-input"
                value="${escapeHtml(screenGenNote)}"
                placeholder="포함할 기능이나 배치"
              />
              ${renderSceneBackdropToggle(plan)}
            </div>
            <div class="gdt-blank-actions">
              ${
                cliLabel
                  ? `<button
                      type="button"
                      class="gdt-btn primary sm"
                      data-cli-generate-screen="${escapeHtml(plan.id)}"
                      ${isBusy ? 'disabled' : ''}
                    >${icon('spark', 13)} ${escapeHtml(cliLabel)}로 생성</button>`
                  : `<button type="button" class="gdt-btn primary sm" data-open-ai-modal="1">
                      ${icon('spark', 13)} AI 연결
                    </button>`
              }
              <button
                type="button"
                class="gdt-btn sm ${cliLabel ? 'ghost' : ''}"
                data-copy-ai-prompt="${escapeHtml(singlePrompt)}"
              >${icon('copy', 13)} 요청 복사</button>
              ${
                pendingCount > 1
                  ? `<button
                      type="button"
                      class="gdt-btn sm ${cliLabel ? 'ghost' : ''}"
                      data-copy-ai-prompt="${escapeHtml(batchPrompt)}"
                    >${icon('copy', 13)} ${pendingCount}개 일괄 복사</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderSidebarInnerHtml(opts: {
  plannedScreens: PlannedScreenSpec[];
  readyCount: number;
  pendingCount: number;
  showPicker: boolean;
  isBusy: boolean;
  activePlanId: string | null;
  registry: GdtRegistry;
  feedback: FeedbackDocument;
}): string {
  const {
    plannedScreens,
    readyCount,
    pendingCount,
    showPicker,
    activePlanId,
    registry,
    feedback,
  } = opts;

  return `
    <div class="gdt-sv-sidebar-head">
      <div class="gdt-sv-sidebar-title">
        <span>내 게임 화면 (${plannedScreens.length})</span>
        ${plannedScreens.length > 0 ? `<small>구성됨 ${readyCount} · 대기 ${pendingCount}</small>` : ''}
      </div>
      <button
        type="button"
        class="gdt-btn xs ${showPicker ? 'primary' : ''}"
        data-toggle-screen-picker="1"
        title="화면 선택 및 추가"
      >
        ${icon('plus', 11)} ${showPicker ? '선택 중' : '화면 선택'}
      </button>
    </div>
    ${renderMakeProgressHtml()}
    ${showPicker || opts.isBusy ? '' : `<div class="gdt-sv-make-all">${renderMakeAllButton(pendingCount, false)}</div>`}
    <div class="gdt-sv-screen-list">
      ${
        plannedScreens.length === 0
          ? `<div class="gdt-sv-sidebar-empty">선택된 화면 없음</div>`
          : plannedScreens
              .map((plan) => {
                const isReady = Boolean(registry.screens[plan.id]);
                const active = !showPicker && activePlanId === plan.id;
                const catMeta = getScreenCategoryMeta(plan.category);
                const pinCnt = feedback.items.filter(
                  (f) => f.screenId === plan.id && f.status === 'open'
                ).length;
                return `
                  <div class="gdt-sv-screen-row ${active ? 'active' : ''}">
                    <button
                      type="button"
                      class="gdt-sv-screen-btn ${active ? 'active' : ''}"
                      data-select-screen="${escapeHtml(plan.id)}"
                    >
                      <div class="scr-main">
                        <span class="scr-title">${escapeHtml(plan.name)}</span>
                        <span class="scr-topo">${escapeHtml(catMeta.name)}</span>
                      </div>
                      <span class="scr-right">
                        ${pinCnt > 0 ? `<span class="scr-pin-cnt">${pinCnt}</span>` : ''}
                        ${renderScreenStatusHtml(plan.id, isReady)}
                      </span>
                    </button>
                    <button
                      type="button"
                      class="gdt-sv-remove-btn"
                      data-remove-planned-screen="${escapeHtml(plan.id)}"
                      title="목록에서 제거 (작성된 목업 파일은 보존됩니다)"
                      aria-label="${escapeHtml(plan.name)} 목록에서 제거"
                    >${icon('close', 11)}</button>
                  </div>
                `;
              })
              .join('')
      }
    </div>
  `;
}

function getScreenFilePath(workspaceDir: string | undefined, screenId: string): string {
  if (!workspaceDir) return `screens/${screenId}.html`;
  const slash = workspaceDir.includes('\\') ? '\\' : '/';
  return [workspaceDir, 'screens', `${screenId}.html`].join(slash);
}

function renderStageToolbarInnerHtml(opts: {
  activePlan: PlannedScreenSpec;
  screenFilePath: string;
  authoredScreen: NonNullable<GdtRegistry['screens'][string]>;
  resolvedActiveActId: string;
  ds: ResolvedDesignSystem;
  stageMotionTier: 'full' | 'reduced' | 'off';
  stageLoopsPaused: boolean;
  previewBackground: PreviewBackground;
  pinMode: boolean;
  feedbackSidebarOpen: boolean;
  feedbackPassthrough: boolean;
  feedbackTimelineOpen: boolean;
  openCount: number;
  listButtonHtml: string;
  cliLabel: string | null;
  isBusy: boolean;
}): string {
  const {
    activePlan,
    authoredScreen,
    resolvedActiveActId,
    ds,
    stageMotionTier,
    stageLoopsPaused,
    previewBackground,
    pinMode,
    feedbackSidebarOpen,
    feedbackPassthrough,
    feedbackTimelineOpen,
    openCount,
    cliLabel,
    isBusy,
  } = opts;

  const cssPromoteBtn = (() => {
    if (pinMode || !authoredScreen.customCss) return '';
    const cssAudit = auditCustomCssMotion(authoredScreen.customCss, ds);
    const promotableCount =
      cssAudit.unregisteredKeyframes.length +
      cssAudit.hardcodedTransitions.length +
      cssAudit.hardcodedAnimations.length;
    if (promotableCount === 0) return '';
    const details: string[] = [];
    if (cssAudit.unregisteredKeyframes.length > 0) {
      details.push(
        `미등록 @keyframes ${cssAudit.unregisteredKeyframes.length}개 (${cssAudit.unregisteredKeyframes.map((k) => k.name).join(', ')})`
      );
    }
    if (cssAudit.hardcodedTransitions.length > 0) {
      details.push(`하드코딩 transition ${cssAudit.hardcodedTransitions.length}건`);
    }
    if (cssAudit.hardcodedAnimations.length > 0) {
      details.push(`하드코딩 animation ${cssAudit.hardcodedAnimations.length}건`);
    }
    return `<button
      type="button"
      class="gdt-btn xs gdt-btn-css-promote"
      data-promote-css-motion="${escapeHtml(activePlan.id)}"
      title="토큰 미연동 CSS 모션 감지: ${escapeHtml(details.join(' · '))} — 클릭하여 motion.clip 및 var(--gdt-*) 토큰으로 일괄 편입합니다"
    >CSS 모션 ${promotableCount}건 → 토큰 편입</button>`;
  })();

  return `
    <div class="gdt-sv-acts">
      ${
        pinMode
          ? `<button
              type="button"
              class="gdt-icon-btn sm ${feedbackSidebarOpen ? 'active' : ''}"
              data-toggle-fb-sidebar="1"
              title="화면 목록"
            >${icon('panelLeft', 14)}</button>`
          : ''
      }
      <strong class="cur-scr-name">${escapeHtml(activePlan.name)}</strong>
      <button
        type="button"
        class="gdt-sv-file-path"
        data-copy-text="${escapeHtml(opts.screenFilePath)}"
        title="브라우저로 바로 열 수 있는 HTML 파일입니다. 누르면 경로를 복사합니다: ${escapeHtml(opts.screenFilePath)}"
      >screens/${escapeHtml(activePlan.id)}.html</button>
      ${
        authoredScreen.acts.length > 1
          ? `<div class="act-pills">
              ${authoredScreen.acts
                .map((act) => {
                  const isAct = act.id === resolvedActiveActId;
                  return `
                    <button
                      type="button"
                      class="gdt-act-pill ${isAct ? 'active' : ''}"
                      data-select-act="${escapeHtml(act.id)}"
                    >${escapeHtml(act.label)}</button>
                  `;
                })
                .join('')}
            </div>`
          : ''
      }
    </div>

    <div class="gdt-sv-env-controls">
      ${
        pinMode
          ? `
            <button
              type="button"
              class="gdt-btn xs ${feedbackPassthrough ? 'primary' : 'ghost'}"
              data-toggle-fb-passthrough="1"
              title="피드백 모드에서 팝업·탭·버튼을 잠시 직접 조작"
            >${icon('cursor', 11)} ${feedbackPassthrough ? '조작 중' : '화면 조작'}</button>
            <button
              type="button"
              class="gdt-icon-btn sm ${feedbackTimelineOpen ? 'active' : ''}"
              data-fb-toggle-timeline="1"
              title="모션 시점 포착 바"
            >${icon('clock', 14)}</button>
          `
          : `
            <div class="gdt-sv-motion-pills" role="group" aria-label="모션 접근성 등급">
              <button type="button" class="tier-btn ${stageMotionTier === 'full' ? 'active' : ''}" data-stage-motion-tier="full" title="전체 모션">전체</button>
              <button type="button" class="tier-btn ${stageMotionTier === 'reduced' ? 'active' : ''}" data-stage-motion-tier="reduced" title="축소 모션">축소</button>
              <button type="button" class="tier-btn ${stageMotionTier === 'off' ? 'active' : ''}" data-stage-motion-tier="off" title="모션 끔">끔</button>
            </div>
            <button
              type="button"
              class="gdt-btn xs ${stageLoopsPaused ? 'primary' : 'ghost'}"
              data-stage-toggle-loops="1"
              title="자율 반복 루프 일시정지"
            >${stageLoopsPaused ? '루프 정지됨' : '루프 정지'}</button>
            ${cssPromoteBtn}
            ${
              cliLabel
                ? `<button
                    type="button"
                    class="gdt-btn xs ghost"
                    data-cli-generate-screen="${escapeHtml(activePlan.id)}"
                    title="${escapeHtml(cliLabel)}로 이 화면 목업을 다시 생성합니다"
                    ${isBusy ? 'disabled' : ''}
                  >${icon('spark', 11)} 다시 생성</button>`
                : ''
            }
            <select data-preview-background="1" aria-label="미리보기 배경">
              ${Object.entries(PREVIEW_BACKGROUND_LABELS)
                .map(
                  ([id, label]) =>
                    `<option value="${id}" ${id === previewBackground ? 'selected' : ''}>${label}</option>`
                )
                .join('')}
            </select>
          `
      }
      ${renderModeSwitchHtml(pinMode, openCount)}
      ${opts.listButtonHtml}
    </div>
  `;
}

export interface ScreenViewerPatchParts {
  bodyClass: string;
  outerClass: string;
  outerBackground: PreviewBackground;
  outerMotionTier: 'full' | 'reduced' | 'off';
  sidebarInnerHtml: string;
  toolbarInnerHtml: string;
  rawValuesHtml: string;
  overlayInnerHtml: string;
  motionBarHtml: string;
  drawerHtml: string;
}

/** Computes surgical patch HTML for Stage 04 authored screens so the sandboxed iframe is never reloaded. */
export function renderScreenViewerPatchParts(
  opts: ScreenViewerRenderOptions
): ScreenViewerPatchParts | null {
  const {
    registry,
    project,
    ds,
    feedback,
    activeScreenId,
    activeActId,
    screenPickerOpen,
    previewBackground,
    activeRecipeId,
    clockTimeMs,
    clockPlaying,
    playbackRate,
    stageCaptureMode,
    stageMotionTier,
    stageLoopsPaused,
    liveAnimSnapshot,
    pinMode,
    feedbackSidebarOpen,
    feedbackTimelineOpen,
    feedbackPassthrough,
    feedbackPopoverOpen,
    selectedFeedbackNodeId,
    selectedFeedbackRegion,
    editingFeedbackItemId,
    editingFeedbackDraft,
    feedbackCommentDraft,
    feedbackOverallNote,
    attachChoreoSnapshot,
    aiMode,
    selectedCli,
    aiStatus,
    aiBusyLabel,
  } = opts;

  const plannedScreens = getProjectPlannedScreens(project, registry);
  const showPicker = screenPickerOpen || plannedScreens.length === 0;
  const activePlan =
    plannedScreens.find((p) => p.id === activeScreenId) ?? plannedScreens[0] ?? null;
  const authoredScreen = activePlan ? registry.screens[activePlan.id] : undefined;
  if (showPicker || !activePlan || !authoredScreen) return null;

  const activeCli = aiMode === 'cli' ? getActiveCliInfo(aiStatus, selectedCli) : null;
  const cliLabel = activeCli ? getCliShortLabel(activeCli.id) : null;
  const isBusy = Boolean(aiBusyLabel);

  const readyCount = plannedScreens.filter((p) => Boolean(registry.screens[p.id])).length;
  const pendingCount = plannedScreens.length - readyCount;
  const openPinsForScreen = feedback.items.filter(
    (f) => f.screenId === activePlan.id && f.status === 'open'
  );
  const resolvedScreen = resolveScreenState(registry, authoredScreen.id, activeActId, 'standard');
  const isCustomHtml = Boolean(
    authoredScreen.customHtml && authoredScreen.customHtml.trim().length > 0
  );
  const activeRecipe =
    registry.recipes[activeRecipeId] ??
    registry.recipes['flow.transition.shutter'] ??
    Object.values(registry.recipes)[0]!;
  const totalDurMs = activeRecipe ? getRecipeTotalDurationMs(activeRecipe, ds) : 800;

  const showRightDrawer = pinMode;
  const collapseSidebar = pinMode && !feedbackSidebarOpen;

  return {
    bodyClass: `gdt-sv-body ${showRightDrawer ? 'with-pin-drawer' : ''} ${collapseSidebar ? 'is-sidebar-collapsed' : ''}`.trim(),
    outerClass: `gdt-screen-stage-outer ${pinMode && !feedbackPassthrough ? 'is-feedback-mode' : 'is-interact-mode'} stage-motion-${stageMotionTier} ${stageLoopsPaused || stageMotionTier === 'off' ? 'stage-loops-paused' : ''}`.trim(),
    outerBackground: previewBackground,
    outerMotionTier: stageMotionTier,
    sidebarInnerHtml: renderSidebarInnerHtml({
      plannedScreens,
      readyCount,
      pendingCount,
      showPicker: false,
      isBusy,
      activePlanId: activePlan.id,
      registry,
      feedback,
    }),
    toolbarInnerHtml: renderStageToolbarInnerHtml({
      activePlan,
      screenFilePath: getScreenFilePath(aiStatus?.mcp.workspaceDir, activePlan.id),
      authoredScreen,
      resolvedActiveActId: resolvedScreen.activeActId,
      ds,
      stageMotionTier,
      stageLoopsPaused,
      previewBackground,
      pinMode,
      feedbackSidebarOpen,
      feedbackPassthrough,
      feedbackTimelineOpen,
      openCount: openPinsForScreen.length,
      listButtonHtml: renderListButtonHtml(feedback),
      cliLabel,
      isBusy,
    }),
    rawValuesHtml: renderScreenRawValues(ds, authoredScreen, { canFix: activeCli !== null, isBusy }),
    overlayInnerHtml: renderFeedbackOverlayInnerHtml({
      openItems: openPinsForScreen,
      pinMode,
      feedbackPassthrough,
      feedbackPopoverOpen,
      feedbackTimelineOpen,
      attachChoreoSnapshot,
      isCustomHtml,
      stageCaptureMode,
      liveAnimSnapshot,
      clockTimeMs,
      selectedFeedbackNodeId,
      selectedFeedbackRegion,
      feedbackCommentDraft,
      resolvedRoot: resolvedScreen.root,
    }),
    motionBarHtml: renderSlimTimelineBarHtml({
      pinMode,
      feedbackTimelineOpen,
      isCustomHtml,
      stageCaptureMode,
      liveAnimSnapshot,
      clockPlaying,
      clockTimeMs,
      totalDurMs,
      playbackRate,
    }),
    drawerHtml: showRightDrawer
      ? renderMinimalFeedbackDrawerHtml({
          plan: activePlan,
          isPendingScreen: false,
          openItems: openPinsForScreen,
          resolvedRoot: resolvedScreen.root,
          selectedFeedbackNodeId,
          editingFeedbackItemId,
          editingFeedbackDraft,
          feedbackCommentDraft,
          feedbackOverallNote,
          cliLabel,
          isBusy,
        })
      : '',
  };
}

export function renderScreenViewerHtml(opts: ScreenViewerRenderOptions): string {
  const {
    registry,
    project,
    ds,
    feedback,
    activeScreenId,
    activeActId,
    screenPickerOpen,
    screenPickerCategory,
    screenPickerQuery,
    customScreenName,
    customScreenCategory,
    customScreenLayer,
    previewBackground,
    frame,
    activeTargetNodeId,
    interactiveState,
    pinMode,
    feedbackSidebarOpen,
    editingFeedbackItemId,
    editingFeedbackDraft,
    feedbackCommentDraft,
    feedbackOverallNote,
    screenGenNote,
    aiMode,
    selectedCli,
    aiStatus,
    aiBusyLabel,
  } = opts;

  const activeCli = aiMode === 'cli' ? getActiveCliInfo(aiStatus, selectedCli) : null;
  const cliLabel = activeCli ? getCliShortLabel(activeCli.id) : null;
  const isBusy = Boolean(aiBusyLabel);

  const plannedScreens = getProjectPlannedScreens(project, registry);
  const readyCount = plannedScreens.filter((p) => Boolean(registry.screens[p.id])).length;
  const pendingCount = plannedScreens.length - readyCount;

  const showPicker = screenPickerOpen || plannedScreens.length === 0;
  const activePlan =
    plannedScreens.find((p) => p.id === activeScreenId) ?? plannedScreens[0] ?? null;
  const authoredScreen = activePlan ? registry.screens[activePlan.id] : undefined;

  const openPinsForScreen = activePlan
    ? feedback.items.filter((f) => f.screenId === activePlan.id && f.status === 'open')
    : [];

  const showRightDrawer = !showPicker && Boolean(activePlan) && pinMode;
  const collapseSidebar = !showPicker && pinMode && !feedbackSidebarOpen;

  const sidebarHtml = `
    <aside class="gdt-sv-sidebar" id="gdt-sv-sidebar">
      ${renderSidebarInnerHtml({
        plannedScreens,
        readyCount,
        pendingCount,
        showPicker,
        isBusy,
        activePlanId: activePlan?.id ?? null,
        registry,
        feedback,
      })}
    </aside>
  `;

  if (showPicker) {
    return `
      <div class="gdt-sv-shell">
        <div class="gdt-sv-body" id="gdt-sv-body">
          ${sidebarHtml}
          ${renderScreenPickerHtml({
            hasParts: Boolean(project.authoredDesign),
            pendingCount,
            isBusy,
            plannedScreens,
            registry,
            category: screenPickerCategory,
            query: screenPickerQuery,
            customScreenName,
            customScreenCategory,
            customScreenLayer,
          })}
        </div>
      </div>
    `;
  }

  if (!activePlan || !authoredScreen) {
    return `
      <div class="gdt-sv-shell">
        <div class="gdt-sv-body ${showRightDrawer ? 'with-pin-drawer' : ''} ${collapseSidebar ? 'is-sidebar-collapsed' : ''}" id="gdt-sv-body">
          ${sidebarHtml}
          ${
            activePlan
              ? renderPendingScreenView({
                  plan: activePlan,
                  pendingCount,
                  previewBackground,
                  pinMode,
                  feedbackSidebarOpen,
                  openPinsForScreen,
                  listButtonHtml: renderListButtonHtml(feedback),
                  screenGenNote,
                  cliLabel,
                  isBusy,
                })
              : ''
          }
          <div class="gdt-sv-drawer-slot" id="gdt-sv-drawer-slot">
            ${
              showRightDrawer && activePlan
                ? renderMinimalFeedbackDrawerHtml({
                    plan: activePlan,
                    isPendingScreen: true,
                    openItems: openPinsForScreen,
                    resolvedRoot: null,
                    selectedFeedbackNodeId: '__screen__',
                    editingFeedbackItemId,
                    editingFeedbackDraft,
                    feedbackCommentDraft,
                    feedbackOverallNote,
                    cliLabel,
                    isBusy,
                  })
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  const resolvedScreen = resolveScreenState(registry, authoredScreen.id, activeActId, 'standard');
  const highlightedIds = new Set<string>();
  for (const pin of openPinsForScreen) {
    for (const nid of pin.spatial.hitNodeIds) highlightedIds.add(nid);
  }

  const stageDomHtml = renderScreenStageHtml({
    ds,
    screen: resolvedScreen,
    frame,
    activeTargetNodeId,
    highlightedFeedbackNodeIds: highlightedIds,
    interactiveState,
    pinMode,
    assetIds: getKnownAssetIds(),
  });

  const parts = renderScreenViewerPatchParts(opts)!;

  return `
    <div class="gdt-sv-shell">
      <div class="${parts.bodyClass}" id="gdt-sv-body">
        ${sidebarHtml}

        <main class="gdt-sv-center">
          <div class="gdt-sv-stage-toolbar" id="gdt-sv-stage-toolbar">
            ${parts.toolbarInnerHtml}
          </div>
          <div id="gdt-sv-raw-values">${parts.rawValuesHtml}</div>

          <div class="gdt-sv-viewport-wrap" id="gdt-sv-viewport-wrap">
            <div
              class="${parts.outerClass}"
              id="gdt-screen-stage-outer"
              data-background="${parts.outerBackground}"
              data-motion-tier="${parts.outerMotionTier}"
            >
              <div class="gdt-screen-stage-inner" id="gdt-screen-stage-inner">
                <div class="gdt-screen-dom-mount" id="gdt-screen-dom-mount">
                  ${stageDomHtml}
                </div>
                <canvas
                  id="gdt-screen-fx-canvas"
                  class="gdt-screen-fx-canvas"
                  width="1600"
                  height="900"
                ></canvas>
              </div>

              <div class="gdt-sv-pin-layer" id="gdt-sv-fb-overlay">
                ${parts.overlayInnerHtml}
              </div>
            </div>
          </div>

          <div class="gdt-sv-motion-bar-slot" id="gdt-sv-motion-bar-slot">
            ${parts.motionBarHtml}
          </div>
        </main>

        <div class="gdt-sv-drawer-slot" id="gdt-sv-drawer-slot">
          ${parts.drawerHtml}
        </div>
      </div>
    </div>
  `;
}
