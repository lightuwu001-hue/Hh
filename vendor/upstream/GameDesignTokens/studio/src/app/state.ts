import {
  DEFAULT_REGISTRY,
  composeDesignSystem,
  createEmptyRegistryOverlay,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
  type ResolvedDesignSystem,
} from '@gdt/core';
import type {
  ConceptDraftSession,
  FeedbackDocument,
  FixtureVariantKind,
  GdtRegistry,
  ProjectCompositionSpec,
  RegistryOverlay,
  ScreenCatalogCategoryId,
  ScreenLayer,
} from '@gdt/schema';
import {
  createInitialPlaygroundState,
  type PlaygroundState,
} from '../features/playground/state.js';
import { createInitialFeedbackUiState, type FeedbackUiState } from '../features/feedback/state.js';
import type { PreviewBackground } from '../features/screen-viewer/metadata.js';
import type { StudioExportTab } from './export-view.js';
import type { CoreTokenSectionId } from '../features/tokens/sheet-view.js';
import { loadWorkspaceState } from '../workspace-sync.js';
import {
  loadSavedAiPreferences,
  type AiConnectionMode,
  type AiStatusResponse,
  type LocalCliId,
} from './ai-client.js';

export type StudioStage = 1 | 2 | 3 | 4;
export type FeedbackCategory = 'style' | 'layout' | 'motion' | 'audio';
export type StageCaptureMode = 'live' | 'recipe';

export interface LiveAnimEntry {
  index: number;
  name: string;
  kind: 'keyframe' | 'transition' | 'waapi';
  targetNodeId: string | null;
  targetLabel: string;
  currentTimeMs: number;
  durationMs: number;
  isInfinite: boolean;
  playState: string;
}

export interface LiveAnimSnapshot {
  count: number;
  paused: boolean;
  playbackRate: number;
  currentTimeMs: number;
  maxDurationMs: number;
  activeName: string | null;
  activeTargetNodeId: string | null;
  activeTargetLabel: string | null;
  animations: LiveAnimEntry[];
}

export interface FeedbackRegionSelection {
  left: number;
  top: number;
  width: number;
  height: number;
  hitNodeIds: string[];
}

export interface AppState {
  localMode: boolean;
  isDesktopApp: boolean;
  workspaceDir?: string;
  registry: GdtRegistry;
  overlay: RegistryOverlay;
  screenVersions: Record<string, string>;
  project: ProjectCompositionSpec;
  ds: ResolvedDesignSystem;
  feedback: FeedbackDocument;

  // AI Connection & Execution State
  aiMode: AiConnectionMode;
  selectedCli: LocalCliId;
  aiStatus: AiStatusResponse | null;
  aiModalOpen: boolean;
  aiBusyLabel: string | null;

  // Navigation & Spotlight Coachmark Tour
  stage: StudioStage;
  hasCompletedTasteOnce: boolean;
  seenTours: SeenTours;
  /** The tour on screen, so that its step does not carry over to another one */
  coachmarkTour: TourId | null;
  coachmarkStep: number;
  coachmarkForcedOpen: boolean;

  // Stage 01: AI-Native Concept & Abbreviated Draft Exploration
  draftSession: ConceptDraftSession;
  draftFeedbackInput: string;
  showMixedDraftPreview: boolean;
  chatHistoryOpen: boolean;

  // Stage 02: 1-Depth Core Design Token Sheet
  activeTokenSection: CoreTokenSectionId;
  editingTokenPath: string | null;

  // Stage 03: Live Interactive Component Lab
  pg: PlaygroundState;

  // Stage 04: Screen Mockup Workspace & Game UI Database Picker
  activeScreenId: string | null;
  activeActId?: string;
  screenPickerOpen: boolean;
  screenPickerCategory: ScreenCatalogCategoryId | 'all';
  screenPickerQuery: string;
  customScreenName: string;
  customScreenCategory: ScreenCatalogCategoryId;
  customScreenLayer: ScreenLayer;
  previewBackground: PreviewBackground;
  fixtureVariant: FixtureVariantKind;
  stageRecipeId: string;
  stageTargetNodeId?: string;
  stageInteractiveState: Record<string, number | boolean | string>;
  stagePlaybackRate: number;
  stageCaptureMode: StageCaptureMode;
  stageMotionTier: 'full' | 'reduced' | 'off';
  stageLoopsPaused: boolean;
  liveAnimSnapshot: LiveAnimSnapshot | null;
  pinMode: boolean;
  pinDrawerOpen: boolean;
  feedbackSidebarOpen: boolean;
  feedbackTimelineOpen: boolean;
  feedbackPassthrough: boolean;
  feedbackPopoverOpen: boolean;
  selectedFeedbackNodeId: string | null;
  selectedFeedbackNodeChain: string[];
  selectedFeedbackRegion: FeedbackRegionSelection | null;
  editingFeedbackItemId: string | null;
  editingFeedbackDraft: string;
  feedbackCategory: FeedbackCategory;
  feedbackCommentDraft: string;
  feedbackOverallNote: string;
  feedbackUi: FeedbackUiState;
  screenGenNote: string;
  attachChoreoSnapshot: boolean;
  pendingPinCoords: { xPct: number; yPct: number; hitNodeIds: string[] } | null;

  // Export, Audio & Toast
  exportModalOpen: boolean;
  exportTab: StudioExportTab;
  muted: boolean;
  toastText: string | null;
}

/** One for each situation the user meets, not for each stage: a stage looks different before and after its work */
const TOUR_IDS = ['concept', 'drafts', 'tokens', 'parts', 'screen-picker', 'screen-pending', 'screen-made'] as const;
export type TourId = (typeof TOUR_IDS)[number];
export type SeenTours = Partial<Record<TourId, boolean>>;

const SEEN_TOURS_KEY = 'gdt.studio.seenTours.v3';

export function loadSeenTours(): SeenTours {
  try {
    const raw = window.localStorage.getItem(SEEN_TOURS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: SeenTours = {};
    for (const id of TOUR_IDS) {
      if (parsed[id] === true) out[id] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSeenTours(seen: SeenTours): void {
  try {
    window.localStorage.setItem(SEEN_TOURS_KEY, JSON.stringify(seen));
  } catch {
    // Ignore storage error
  }
}

export function createAppState(loaded: Awaited<ReturnType<typeof loadWorkspaceState>>): AppState {
  const overlay = loaded.overlay ?? createEmptyRegistryOverlay();
  const registry = mergeRegistryOverlay(DEFAULT_REGISTRY, overlay);
  const project = loaded.project;
  const ds = composeDesignSystem(registry, project);

  const plannedScreens = getProjectPlannedScreens(project, registry);
  const initialPlan = plannedScreens[0] ?? null;
  const initialAuthored = initialPlan ? registry.screens[initialPlan.id] : undefined;
  const savedAi = loadSavedAiPreferences();

  return {
    localMode: loaded.localMode,
    isDesktopApp: loaded.isDesktopApp,
    workspaceDir: loaded.workspaceDir,
    registry,
    overlay,
    screenVersions: loaded.screenVersions,
    project,
    ds,
    feedback: loaded.feedback,

    aiMode: savedAi.mode ?? (loaded.localMode ? 'cli' : 'local-engine'),
    selectedCli: savedAi.cliId ?? 'claude',
    aiStatus: null,
    aiModalOpen: false,
    aiBusyLabel: null,

    stage: loaded.shouldShowOnboarding ? 1 : 2,
    hasCompletedTasteOnce: !loaded.shouldShowOnboarding || loaded.hasExistingProject,
    seenTours: loadSeenTours(),
    coachmarkTour: null,
    coachmarkStep: 0,
    coachmarkForcedOpen: false,

    draftSession: loaded.draftSession,
    draftFeedbackInput: '',
    showMixedDraftPreview: false,
    chatHistoryOpen: false,

    activeTokenSection: 'core-color',
    editingTokenPath: null,

    pg: createInitialPlaygroundState(),

    activeScreenId: initialPlan?.id ?? null,
    activeActId: initialAuthored?.acts[0]?.id,
    screenPickerOpen: plannedScreens.length === 0,
    screenPickerCategory: 'all',
    screenPickerQuery: '',
    customScreenName: '',
    customScreenCategory: 'custom',
    customScreenLayer: 'menu',
    previewBackground: 'dark-gray',
    fixtureVariant: 'standard',
    stageRecipeId: 'ui.pressConfirm',
    stageTargetNodeId: undefined,
    stageInteractiveState: {},
    stagePlaybackRate: 1,
    stageCaptureMode: 'live',
    stageMotionTier: 'full',
    stageLoopsPaused: false,
    liveAnimSnapshot: null,
    pinMode: false,
    pinDrawerOpen: false,
    feedbackSidebarOpen: false,
    feedbackTimelineOpen: false,
    feedbackPassthrough: false,
    feedbackPopoverOpen: false,
    selectedFeedbackNodeId: null,
    selectedFeedbackNodeChain: [],
    selectedFeedbackRegion: null,
    editingFeedbackItemId: null,
    editingFeedbackDraft: '',
    feedbackCategory: 'style',
    feedbackCommentDraft: '',
    feedbackOverallNote: '',
    feedbackUi: createInitialFeedbackUiState(),
    screenGenNote: '',
    attachChoreoSnapshot: false,
    pendingPinCoords: null,

    exportModalOpen: false,
    exportTab: 'ai-prompt',
    muted: false,
    toastText: null,
  };
}
