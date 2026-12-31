import {
  DEFAULT_REGISTRY,
  composeDesignSystem,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
} from '@gdt/core';
import { MasterClock } from '@gdt/director';
import { ProceduralSynthEngine } from '@gdt/renderer-web';
import { describeNewScreenProblems, loadWorkspaceState, subscribeWorkspaceHotReload } from './workspace-sync.js';
import { createAppState } from './app/state.js';
import type { StudioContext } from './app/context.js';
import { bindPlaygroundEvents } from './features/playground/handlers.js';
import { bindConceptInteractions } from './features/taste/handlers.js';
import { bindScreenViewerInteractions } from './features/screen-viewer/handlers.js';
import { mountFeedbackLayer, type FeedbackLayer } from './features/feedback/handlers.js';
import { bindAssetLibrary } from './features/assets/handlers.js';
import { followWorkspaceFolder, refreshMockupAssets } from './features/assets/mockup-assets.js';
import { bindAuthoredParts } from './features/playground/authored-parts-frame.js';
import { bindPartSounds } from './features/playground/part-sounds-handlers.js';
import { labTokenPaths } from './features/playground/token-panel-view.js';
import { createStudioRenderer } from './app/render.js';
import { bindStudioEvents } from './app/events.js';
import { bindCoachmarkController } from './app/coachmark.js';
import { createWorkspaceActions } from './app/actions.js';
import { startStudioAnimation, syncActiveClockFrame } from './app/animation.js';
import {
  fetchAiStatus,
  notifyAiJobDone,
  withProgressPrefix,
  type AiRunResponse,
} from './app/ai-client.js';
import { onJobAppliedElsewhere } from './app/job-memory.js';
import { createCommandReceiver } from './app/agent-commands.js';
import { applyAiStatus } from './app/ai-choice.js';
import { rememberJobInputs, resumeAiWork } from './app/job-resume.js';

async function bootStudio(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  const loaded = await loadWorkspaceState();
  const state = createAppState(loaded);
  const synth = new ProceduralSynthEngine();
  // MasterClock drives deterministic choreography in Stage 04
  const clock = new MasterClock(state.ds);

  clock.subscribe((_clockState, crossedSynths) => {
    for (const st of crossedSynths) {
      const ev = state.registry.soundEvents[st.soundEventId];
      if (ev) {
        synth.playEvent(ev, state.ds.synthPatch, state.registry.audioRules, {
          bypassThrottle: true,
        });
      }
    }
  });

  let feedbackLayer: FeedbackLayer | null = null;
  const actions = createWorkspaceActions({ root, state, clock, synth });
  const context: StudioContext = {
    root,
    state,
    clock,
    synth,
    ...actions,
    // Every memo change is persisted through here, so open memo panels stay up to date
    recomputeAndPersist: () => {
      actions.recomputeAndPersist();
      feedbackLayer?.refresh();
    },
    syncClockFrameToDom: () => syncActiveClockFrame(state, clock),
    render: () => {
      render();
      followWorkspaceFolder(context);
    },
  };
  const render = createStudioRenderer(context);
  bindPlaygroundEvents(context);
  bindAuthoredParts(context);
  bindPartSounds(context);
  bindConceptInteractions(context);
  bindScreenViewerInteractions(context);
  startStudioAnimation(context);
  bindStudioEvents(context);
  bindCoachmarkController(context);
  bindAssetLibrary(context);
  feedbackLayer = mountFeedbackLayer(context, state.feedbackUi, {
    labTokenPaths: (groupId) => labTokenPaths(state.ds, groupId),
  });

  rememberJobInputs(context);

  const reloadWorkspace = async (): Promise<void> => {
    const refreshed = await loadWorkspaceState();
    state.overlay = refreshed.overlay;
    state.screenVersions = refreshed.screenVersions;
    state.registry = mergeRegistryOverlay(DEFAULT_REGISTRY, state.overlay);
    state.project = refreshed.project;
    state.feedback = refreshed.feedback;
    if (refreshed.draftSession && refreshed.draftSession.updatedAt !== state.draftSession.updatedAt) {
      // Kept as one object: a running round writes its result into the session it started with
      for (const key of Object.keys(state.draftSession)) delete (state.draftSession as unknown as Record<string, unknown>)[key];
      Object.assign(state.draftSession, refreshed.draftSession);
    }
    const planned = getProjectPlannedScreens(state.project, state.registry);
    if (planned.length === 0) {
      state.activeScreenId = null;
      state.activeActId = undefined;
      state.screenPickerOpen = true;
    } else {
      const stillExists = state.activeScreenId && planned.some((p) => p.id === state.activeScreenId);
      if (!stillExists) {
        state.activeScreenId = planned[0]!.id;
      }
      const authored = state.activeScreenId ? state.registry.screens[state.activeScreenId] : undefined;
      if (authored && (!state.activeActId || !authored.acts.some((a) => a.id === state.activeActId))) {
        state.activeActId = authored.acts[0]?.id;
      }
    }
    state.ds = composeDesignSystem(state.registry, state.project);
    clock.setDesignSystem(state.ds);
    render();
    feedbackLayer?.refresh();
    void refreshMockupAssets(context);
    // Saving a memo also lands here; its own message must stay readable
    const problem = describeNewScreenProblems(refreshed.screenProblems);
    if (problem) context.showToast(problem);
    else if (!state.toastText) context.showToast('외부 AI 워크스페이스 변경사항이 동기화되었습니다.');
  };

  const syncAiStatus = async (): Promise<void> => {
    const status = await fetchAiStatus();
    if (!status) return;
    applyAiStatus(state, status);
    render();
  };
  /** Set once the page knows its AIs and is busy with whatever a reload interrupted */
  let booted!: () => void;
  const boot = new Promise<void>((done) => {
    booted = done;
  });

  // External file hot-reload (when AI Agent / MCP updates gdt.project.json, ui-feedback.json, or draft-session.json)
  subscribeWorkspaceHotReload(() => void reloadWorkspace(), (info) => {
    if (!state.aiBusyLabel || !info?.label) return;
    state.aiBusyLabel = withProgressPrefix(info.label);
    const textEl = document.getElementById('gdt-ai-busy-text');
    if (textEl) textEl.textContent = state.aiBusyLabel;
  }, (done) => {
    if (!done?.jobId || !done.result || typeof done.result !== 'object') return;
    notifyAiJobDone(done.jobId, done.result as AiRunResponse);
  }, {
    onAttached: () => {
      void boot
        .then(syncAiStatus)
        .then(() => resumeAiWork(context, reloadWorkspace));
    },
    onCommand: createCommandReceiver(context, async () => {
      await boot;
      await syncAiStatus();
    }),
  });

  onJobAppliedElsewhere(() => {
    if (!state.aiBusyLabel) void reloadWorkspace();
  });

  render();
  const loadProblem = describeNewScreenProblems(loaded.screenProblems);
  if (loadProblem) context.showToast(loadProblem);

  // Detect installed local AI CLIs & MCP server setup asynchronously
  if (state.localMode) {
    await syncAiStatus();
    await resumeAiWork(context, reloadWorkspace);
  }
  booted();
}

void bootStudio();
