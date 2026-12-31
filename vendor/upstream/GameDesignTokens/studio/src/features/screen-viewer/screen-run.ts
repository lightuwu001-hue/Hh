/**
 * @gdt/studio — One AI run that makes or revises a screen mockup.
 *
 * Owns: the material of the run, saving the result and showing it.
 * Must not know: which screens come next, or who asked for the run.
 */

import {
  DEFAULT_REGISTRY,
  addNewTokens,
  composeDesignSystem,
  findCatalogScreen,
  getProjectPlannedScreens,
  mergeRegistryOverlay,
} from '@gdt/core';
import { buildAuthoredPartsDocument } from '@gdt/renderer-web';
import type { ScreenSpec } from '@gdt/schema';
import {
  getActiveCliInfo,
  getCancelCount,
  getCliShortLabel,
  runAiTask,
  setProgressPrefix,
  type AiRunResponse,
} from '../../app/ai-client.js';
import type { StudioContext } from '../../app/context.js';
import { getScreenBaseVersion, loadWorkspaceState, saveCustomScreenArtifact } from '../../workspace-sync.js';
import { buildAssetPayload, refreshMockupAssets } from '../assets/mockup-assets.js';
import { finishAgentRun } from '../feedback/handlers.js';
import { buildAgentFeedback } from '../feedback/model.js';
import { buildScreenPreviewShell } from './preview-shell.js';
import { clearIframeNodeCache } from './viewport.js';

export type ScreenTask = 'screen-mockup' | 'apply-feedback';

/** What a run read when it started and a reloaded page cannot read back from the workspace */
export interface ScreenRunInputs {
  screenId: string;
  baseVersion: string | null;
  sent: ReturnType<typeof buildAgentFeedback>['sent'];
}

export interface ScreenRunOptions {
  /** Set when the run is one of a line of screens, which owns the busy state */
  line?: { label: string; shouldShow(screenId: string): boolean };
  resume?: ScreenRunInputs;
  /** What to change, from a request that did not come through the note field on the page */
  note?: string;
}

export type ScreenRunOutcome = { status: 'done' } | { status: 'canceled' } | { status: 'failed'; error: string };

function isSameMockup(a: ScreenSpec | undefined, b: ScreenSpec): boolean {
  return a?.customHtml === b.customHtml && a?.customCss === b.customCss && a?.customJs === b.customJs;
}

/** The file changed under a save: shows the outside version and says where the studio's own one was kept */
export async function keepOutsideScreen(context: StudioContext, screenName: string, savedTo?: string): Promise<void> {
  const { state, clock, render, showToast } = context;
  const outside = await loadWorkspaceState();
  if (outside.localMode) {
    state.overlay = outside.overlay;
    state.screenVersions = outside.screenVersions;
    state.registry = mergeRegistryOverlay(DEFAULT_REGISTRY, state.overlay);
    state.ds = composeDesignSystem(state.registry, state.project);
    clock.setDesignSystem(state.ds);
    clearIframeNodeCache();
  }
  render();
  showToast(
    `'${screenName}' 화면 파일이 다른 곳에서 변경되어 덮어쓰지 않았습니다. 새 버전은 ${savedTo ?? 'gdt-workspace/screen-conflicts/'}에 보관했습니다.`
  );
}

export async function runScreenTask(
  context: StudioContext,
  screenId: string,
  task: ScreenTask,
  options: ScreenRunOptions = {}
): Promise<ScreenRunOutcome> {
  const { state, clock, playSfx, showToast, render } = context;
  const { line, resume, note } = options;
  if (state.aiBusyLabel && !line) return { status: 'canceled' };

  const activeCli = getActiveCliInfo(state.aiStatus, state.selectedCli);
  if (!activeCli) {
    state.aiModalOpen = true;
    render();
    showToast('설치된 AI 도우미가 없습니다. AI 연결 설정에서 1분 설치 가이드를 확인해 주세요.');
    return { status: 'canceled' };
  }

  const planned = getProjectPlannedScreens(state.project, state.registry);
  const plan = planned.find((p) => p.id === screenId);
  if (!plan) return { status: 'failed', error: '화면 목록에 없는 화면입니다.' };

  const existingScreen = state.registry.screens[screenId];
  // A run takes minutes; the file may change meanwhile, so the version belongs to the screen the AI starts from
  const baseVersion = resume ? Promise.resolve(resume.baseVersion) : getScreenBaseVersion(state, screenId);
  const feedbackRun = buildAgentFeedback(state.feedback, screenId);
  const sent = resume?.sent ?? feedbackRun.sent;
  const overallNote = [state.feedbackOverallNote.trim(), note].filter(Boolean).join('\n');
  const cancelsBefore = getCancelCount();
  const workspace = state.workspaceDir;

  const cliLabel = getCliShortLabel(activeCli.id);
  state.aiBusyLabel =
    task === 'apply-feedback'
      ? `${cliLabel}가 '${plan.name}' 피드백 ${sent.length}건을 반영 중...`
      : `${cliLabel}가 '${plan.name}' 화면 목업을 생성 중...`;
  if (line) state.aiBusyLabel = `${line.label}${state.aiBusyLabel}`;
  setProgressPrefix(line?.label ?? '');
  playSfx('ui.press');
  render();

  const catEntry = findCatalogScreen(plan.catalogId || plan.id);
  // The typed memo belongs to the one screen on show
  const typedNote = line && state.activeScreenId !== plan.id ? '' : state.screenGenNote.trim();
  const userGenNote = typedNote || plan.notes || undefined;
  const enrichedScreenPlan = {
    ...plan,
    ...(catEntry?.nameEn ? { nameEn: catEntry.nameEn } : {}),
    ...(catEntry?.summary ? { summary: catEntry.summary } : {}),
    ...(userGenNote ? { notes: userGenNote } : {}),
  };

  const parts = state.project.authoredDesign?.parts;

  let res: AiRunResponse;
  try {
    await refreshMockupAssets(context);
    const inputs: ScreenRunInputs = { screenId, baseVersion: await baseVersion, sent };
    if (getCancelCount() !== cancelsBefore) return { status: 'canceled' };
    res = await runAiTask({
      cliId: activeCli.id,
      task,
      inputs,
      payload: {
        project: state.project,
        assets: buildAssetPayload(),
        screenPlan: enrichedScreenPlan,
        plannedScreens: planned.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          layer: p.layer,
        })),
        conceptStyleReference: state.project.conceptStyleReference ?? null,
        sharedParts: parts?.css.trim() ? { ...parts, documentHtml: buildAuthoredPartsDocument(state.ds, parts) } : null,
        existingScreen: existingScreen ?? null,
        overallNote: overallNote || undefined,
        openFeedback: feedbackRun.payload,
        conceptPrompt: state.project.conceptStyleReference?.prompt || state.draftSession.prompt || '',
        previewShell: buildScreenPreviewShell(state.ds, plan),
      },
    });
  } catch (err) {
    // Without this the studio would stay busy and refuse every later AI run
    console.error('[GDT] AI request could not be prepared', err);
    res = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  // A line of screens stays busy until its last one
  const finish = () => {
    if (!line) state.aiBusyLabel = null;
  };
  if (res.ok && state.workspaceDir !== workspace) {
    finish();
    render();
    const error = '작업 폴더가 바뀌어 이전 폴더의 AI 결과를 적용하지 않았습니다.';
    showToast(error);
    return { status: 'failed', error };
  }
  if (res.ok && res.screen) {
    const { newTokens } = res;
    const putTokens = () => {
      const { project, problem } = addNewTokens(state.registry, state.project, newTokens);
      state.project = project;
      return problem;
    };
    putTokens();
    const generated = { ...res.screen, id: plan.id };
    // The page may have been reloaded after the save but before the job was forgotten
    const alreadySaved = Boolean(resume) && isSameMockup(state.registry.screens[plan.id], generated);
    const saved = alreadySaved ? { ok: true } : await saveCustomScreenArtifact(state, generated, baseVersion, newTokens && state.project);
    // A reload that was reading the workspace during the save can have put the earlier project back
    const tokenProblem = putTokens();
    // Whatever became of the screen, its tokens stay and the other project files follow them
    if (newTokens) context.recomputeAndPersist();
    finish();
    if (saved.conflict) {
      await keepOutsideScreen(context, plan.name, saved.savedTo);
      return { status: 'failed', error: '화면 파일이 다른 곳에서 변경되어 덮어쓰지 않았습니다.' };
    }
    if (saved.error) {
      // The screen on disk is unchanged, so the memos stay open and the old screen stays on show
      render();
      showToast(`'${plan.name}' 화면을 저장하지 못했습니다: ${saved.error}`);
      return { status: 'failed', error: saved.error };
    }
    state.overlay.screens = state.overlay.screens ?? {};
    state.overlay.screens[plan.id] = generated;
    state.registry = mergeRegistryOverlay(DEFAULT_REGISTRY, state.overlay);
    state.ds = composeDesignSystem(state.registry, state.project);
    clock.setDesignSystem(state.ds);
    clearIframeNodeCache();
    if (!line || line.shouldShow(plan.id)) {
      state.activeScreenId = plan.id;
      state.activeActId = generated.acts[0]?.id ?? 'default';
      state.screenGenNote = '';
    }

    if (task === 'apply-feedback') {
      state.feedbackOverallNote = '';
      state.selectedFeedbackNodeId = null;
      state.selectedFeedbackNodeChain = [];
      state.selectedFeedbackRegion = null;
      state.feedbackPopoverOpen = false;
      state.feedbackTimelineOpen = false;
      state.editingFeedbackItemId = null;
      state.editingFeedbackDraft = '';
      state.attachChoreoSnapshot = false;
      finishAgentRun(context, {
        screenId,
        sent,
        summary: res.summary ?? 'AI가 화면을 수정했습니다.',
      });
    }

    playSfx('ui.press');
    render();
    const secs = res.durationMs ? ` (${(res.durationMs / 1000).toFixed(1)}초)` : '';
    const warnings = [
      ...(res.warnings ?? []),
      ...(tokenProblem ? [`새 토큰을 넣지 못했습니다: ${tokenProblem}`] : []),
    ];
    const warning = warnings.length ? ` 확인 필요: ${warnings.join(' / ')}` : '';
    showToast(
      task === 'apply-feedback'
        ? `${cliLabel}가 피드백을 반영해 '${plan.name}' 화면을 업데이트했습니다${secs}.${warning}`
        : `${cliLabel}가 '${plan.name}' 화면 목업을 생성했습니다${secs}.${warning}`
    );
    return { status: 'done' };
  }
  finish();
  if (res.canceled) return { status: 'canceled' };
  render();
  const error = res.error || '화면 목업 생성 실패';
  showToast(`${cliLabel} 오류: ${error}`);
  return { status: 'failed', error };
}
