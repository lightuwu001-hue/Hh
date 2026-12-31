/**
 * @gdt/studio — Picks up AI work that was running, or had just finished, when the page was reloaded.
 *
 * A job is picked up by pressing the same button again with the inputs of the first press, while the run
 * waits for the job already on the server. So there is one piece of code that applies a result.
 *
 * Owns: what has to be put back before that second press.
 * Must not know: how a result is applied, or how jobs are stored.
 */

import type { ConceptDraftSession, ProjectCompositionSpec } from '@gdt/schema';
import { runSoundTask, type SoundRunInputs } from '../features/playground/part-sounds-run.js';
import { resumeMakeQueue } from '../features/screen-viewer/make-queue.js';
import { runScreenTask, type ScreenRunInputs, type ScreenTask } from '../features/screen-viewer/screen-run.js';
import { handleConceptClick } from '../features/taste/handlers.js';
import {
  dropReattach,
  fetchAiJob,
  getActiveCliInfo,
  reattachNextRun,
  setJobMemory,
} from './ai-client.js';
import type { StudioContext } from './context.js';
import {
  claimAiWork,
  deleteJob,
  loadJobs,
  loadQueue,
  releaseAiWork,
  saveQueue,
  waitForAiWork,
  type JobRecord,
  type MakeQueueRecord,
} from './job-memory.js';

interface DraftsInputs {
  round: number;
  prompt: string;
  feedback?: string;
}

const SESSION_INPUTS = ['drafts', 'pillarSelection', 'activeDraftId', 'prompt', 'styleContract'] as const;
type SessionInputs = Pick<ConceptDraftSession, (typeof SESSION_INPUTS)[number]>;

interface MaterializeInputs {
  project: ProjectCompositionSpec;
  session: SessionInputs;
}

const pickSession = (session: ConceptDraftSession) =>
  Object.fromEntries(SESSION_INPUTS.map((key) => [key, session[key]])) as unknown as SessionInputs;

/** Call once at start, before any AI work */
export function rememberJobInputs({ state }: StudioContext): void {
  setJobMemory({
    workspaceDir: () => state.workspaceDir,
    captureInputs: (task, payload) => {
      if (task === 'drafts') {
        const { round, prompt, feedback } = payload as unknown as DraftsInputs;
        return { round, prompt, feedback } satisfies DraftsInputs;
      }
      if (task === 'materialize') {
        return structuredClone({
          project: state.project,
          session: pickSession(state.draftSession),
        } satisfies MaterializeInputs);
      }
      return undefined;
    },
  });
}

const press = (context: StudioContext, dataset: Record<string, string>) =>
  handleConceptClick(context, { dataset } as unknown as HTMLElement);

function pressDraftsAgain(context: StudioContext, inputs: DraftsInputs): boolean {
  const { state } = context;
  const session = state.draftSession;
  // Saved before the reload, only not forgotten yet
  if (session.round >= inputs.round) return false;
  state.stage = 1;
  session.prompt ||= inputs.prompt;
  if (!inputs.feedback) return press(context, { generateDrafts: '1' });
  // The first press already wrote its note down
  const last = session.feedbackHistory.at(-1);
  if (last?.round === inputs.round && last.note === inputs.feedback) session.feedbackHistory.pop();
  state.draftFeedbackInput = inputs.feedback;
  return press(context, { refineDrafts: '1' });
}

function pressMaterializeAgain(context: StudioContext, inputs: MaterializeInputs): boolean {
  const { state } = context;
  const liveProject = state.project;
  const liveSession = pickSession(state.draftSession);
  // The run reads its inputs before it first waits, so edits made since then come back right after the press
  state.project = inputs.project;
  Object.assign(state.draftSession, inputs.session);
  const pressed = press(context, { confirmDraft: '1' });
  state.project = liveProject;
  Object.assign(state.draftSession, liveSession);
  return pressed;
}

/** Resolves when the result is applied and saved */
async function pickUpConceptJob(context: StudioContext, record: JobRecord): Promise<void> {
  const { state } = context;
  const chosen = { aiMode: state.aiMode, selectedCli: state.selectedCli };
  state.aiMode = 'cli';
  state.selectedCli = record.cliId;
  const settled = new Promise<void>((done) => reattachNextRun(record, done));
  if (record.task === 'drafts') pressDraftsAgain(context, record.inputs as DraftsInputs);
  else pressMaterializeAgain(context, record.inputs as MaterializeInputs);
  Object.assign(state, chosen);
  if (!state.aiBusyLabel) {
    // Nothing was started, so nothing will wait for the job either
    dropReattach();
    await deleteJob(record.jobId);
    return;
  }
  context.render();
  await settled;
}

/** The jobs of this folder the server still knows; records of others are dropped */
async function findJobs({ state, showToast }: StudioContext): Promise<JobRecord[]> {
  const found: JobRecord[] = [];
  for (const record of (await loadJobs()).sort((a, b) => a.startedAt - b.startedAt)) {
    const job = record.workspaceDir === state.workspaceDir ? await fetchAiJob(record.jobId) : null;
    if (job && job.status !== 'canceled') {
      found.push(record);
      continue;
    }
    await deleteJob(record.jobId);
    if (!job && record.workspaceDir === state.workspaceDir) {
      showToast('진행 중이던 AI 작업을 이어받지 못했습니다. 프로그램이 다시 시작된 것 같으니 다시 요청해 주세요.');
    }
  }
  return found;
}

const screenIdOf = (record: JobRecord) => (record.inputs as Partial<ScreenRunInputs> | undefined)?.screenId;

async function pickUpScreenJob(context: StudioContext, record: JobRecord): Promise<void> {
  const inputs = record.inputs as ScreenRunInputs;
  context.state.stage = 4;
  context.state.screenPickerOpen = false;
  context.state.activeScreenId = inputs.screenId;
  const settled = new Promise<void>((done) => reattachNextRun(record, done));
  await runScreenTask(context, inputs.screenId, record.task as ScreenTask, { resume: inputs });
  if (dropReattach()) await deleteJob(record.jobId);
  else await settled;
}

async function pickUpSoundJob(context: StudioContext, record: JobRecord): Promise<void> {
  context.state.stage = 3;
  const settled = new Promise<void>((done) => reattachNextRun(record, done));
  await runSoundTask(context, record.inputs as SoundRunInputs);
  if (dropReattach()) await deleteJob(record.jobId);
  else await settled;
}

/** Making screens again long after the page was closed would surprise the user; they stay on the list as pending */
const QUEUE_FRESH_MS = 15 * 60 * 1000;

async function goOnWithQueue(context: StudioContext, queue: MakeQueueRecord, job?: JobRecord): Promise<void> {
  const { state } = context;
  const isFresh = Boolean(job) || Date.now() - queue.updatedAt < QUEUE_FRESH_MS;
  if (queue.workspaceDir !== state.workspaceDir || !isFresh) return saveQueue(null);
  // The AI that was making them may still come back, e.g. a conversation after a restart
  if (!state.aiStatus?.clis.some((c) => c.id === queue.cliId && c.available)) return;
  if (job) reattachNextRun(job, () => {});
  await resumeMakeQueue(context, queue, job?.inputs as ScreenRunInputs | undefined);
  dropReattach();
}

async function pickUp(context: StudioContext): Promise<void> {
  const { state } = context;
  const jobs = await findJobs(context);
  const queue = await loadQueue();
  state.aiBusyLabel = null;
  if (getActiveCliInfo(state.aiStatus, state.selectedCli)) {
    for (const record of jobs) {
      if (record.task === 'drafts' || record.task === 'materialize') await pickUpConceptJob(context, record);
      else if (record.task === 'sounds') await pickUpSoundJob(context, record);
      else if (queue?.done.includes(screenIdOf(record)!)) await deleteJob(record.jobId);
      else if (!queue || queue.current !== screenIdOf(record)) await pickUpScreenJob(context, record);
    }
  }
  if (queue) await goOnWithQueue(context, queue, jobs.find((record) => screenIdOf(record) === queue.current));
}

const CHECKING = '진행 중이던 AI 작업을 확인하는 중...';

/**
 * Call with the AI status known. Resolves when the page is busy with that work, or when there is none;
 * `finished` resolves when it is done.
 * @param reload reads the workspace again, after another window changed it
 */
export async function resumeAiWork(context: StudioContext, reload: () => Promise<void>): Promise<{ finished: Promise<void> }> {
  const { state, showToast } = context;
  const nothing = { finished: Promise.resolve() };
  if (state.aiBusyLabel) return nothing;
  const [jobs, queue] = await Promise.all([loadJobs(), loadQueue()]);
  if (jobs.length === 0 && !queue) return nothing;
  const resume = async () => {
    // Keeps the buttons from starting something else until it is known what there is
    state.aiBusyLabel = CHECKING;
    context.render();
    try {
      await pickUp(context);
    } catch (err) {
      console.error('[GDT] AI work could not be picked up', err);
      showToast('진행 중이던 AI 작업을 이어받지 못했습니다. 페이지를 새로고침해 주세요.');
    } finally {
      if (state.aiBusyLabel === CHECKING) state.aiBusyLabel = null;
      context.render();
      releaseAiWork();
    }
  };
  if (await claimAiWork()) return { finished: resume() };
  // The other window applies its own result; this one steps in only if that window closes first
  return {
    finished: waitForAiWork().then(async (claimed) => {
      if (!claimed) return;
      await reload();
      await resume();
    }),
  };
}
