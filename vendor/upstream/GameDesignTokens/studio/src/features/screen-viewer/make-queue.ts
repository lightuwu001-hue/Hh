/**
 * @gdt/studio — Makes several planned screens one after another.
 *
 * Owns: the line of screens, its progress and its record for a reload.
 * Must not know: how one screen is made.
 */

import { getPendingScreens, getProjectPlannedScreens } from '@gdt/core';
import { getActiveCliInfo, getCancelCount, setProgressPrefix } from '../../app/ai-client.js';
import type { StudioContext } from '../../app/context.js';
import { claimAiWork, releaseAiWork, saveQueue, type MakeQueueRecord } from '../../app/job-memory.js';
import { whenSavesSettle } from '../../workspace-sync.js';
import { runScreenTask, type ScreenRunInputs } from './screen-run.js';

/** Kept after the last screen, so what failed stays readable until the next line starts */
let queue: MakeQueueRecord | null = null;
let running = false;

export type ScreenMakeStatus = { status: 'waiting' } | { status: 'making' } | { status: 'failed'; error: string };

export function getMakeProgress(): { position: number; total: number; remaining: number } | null {
  if (!queue || !running) return null;
  const finished = queue.done.length + queue.failed.length;
  const remaining = queue.waiting.length;
  return { position: finished + 1, total: finished + 1 + remaining, remaining };
}

export function getScreenMakeStatus(screenId: string): ScreenMakeStatus | null {
  if (!queue) return null;
  if (running && queue.current === screenId) return { status: 'making' };
  if (running && queue.waiting.includes(screenId)) return { status: 'waiting' };
  const failure = queue.failed.find((f) => f.id === screenId);
  return failure ? { status: 'failed', error: failure.error } : null;
}

function nameOf({ state }: StudioContext, screenId: string): string {
  return getProjectPlannedScreens(state.project, state.registry).find((p) => p.id === screenId)?.name ?? screenId;
}

function report(context: StudioContext, canceled: boolean): void {
  const { done, failed, waiting } = queue!;
  const failures = failed.map(({ id, error }) => `'${nameOf(context, id)}'(${error})`).join(', ');
  context.showToast(
    [
      canceled ? `화면 만들기를 멈췄습니다. 만들지 않은 화면 ${waiting.length}개는 대기로 남아 있습니다.` : '',
      done.length > 0 ? `화면 ${done.length}개를 만들었습니다.` : '',
      failed.length > 0 ? `${failed.length}개는 만들지 못했습니다: ${failures}` : '',
    ]
      .filter(Boolean)
      .join(' ')
  );
}

/** @param resume the job of the current screen, when a reload interrupted it */
async function run(context: StudioContext, next: MakeQueueRecord, resume?: ScreenRunInputs): Promise<void> {
  const { state, render } = context;
  if (!(await claimAiWork())) {
    state.aiBusyLabel = null;
    render();
    context.showToast('다른 창에서 AI 작업이 진행 중입니다. 그 작업이 끝난 뒤 다시 시도해 주세요.');
    return;
  }
  queue = next;
  running = true;
  const cancelsBefore = getCancelCount();
  const isCanceled = () => getCancelCount() !== cancelsBefore;
  let shown: string | null = null;
  // The newest screen comes on show unless the user is looking at, or writing a memo on, another finished one
  const shouldShow = (id: string) => {
    const active = state.activeScreenId;
    const follow = !state.pinMode && (!active || active === id || active === shown || !state.registry.screens[active]);
    if (follow) shown = id;
    return follow;
  };

  try {
    while (!isCanceled()) {
      queue.current ??= queue.waiting.shift() ?? null;
      const id = queue.current;
      if (!id) break;
      queue.updatedAt = Date.now();
      void saveQueue(queue);
      const { position, total } = getMakeProgress()!;
      const label = total > 1 ? `[${position}/${total}] ` : '';
      const outcome = await runScreenTask(context, id, 'screen-mockup', { line: { label, shouldShow }, resume });
      resume = undefined;
      queue.current = null;
      if (outcome.status === 'canceled') {
        queue.waiting.unshift(id);
        break;
      }
      if (outcome.status === 'done') queue.done.push(id);
      else queue.failed.push({ id, error: outcome.error });
    }
  } finally {
    const canceled = queue.waiting.length > 0;
    running = false;
    state.aiBusyLabel = null;
    setProgressPrefix('');
    render();
    report(context, canceled);
    await whenSavesSettle();
    await saveQueue(null);
    releaseAiWork();
  }
}

/** The one way to make planned screens: the picker button, the list button and the conversation all use it */
export function makeScreens(context: StudioContext, ids: readonly string[]): boolean {
  const { state, render, showToast } = context;
  if (state.aiBusyLabel || running || ids.length === 0) return false;
  const activeCli = state.aiMode === 'cli' ? getActiveCliInfo(state.aiStatus, state.selectedCli) : null;
  if (!activeCli) {
    state.aiModalOpen = true;
    render();
    showToast('화면을 만들려면 AI 연결이 필요합니다.');
    return false;
  }
  state.stage = 4;
  state.screenPickerOpen = false;
  if (!state.pinMode) state.activeScreenId = ids[0]!;
  state.activeActId = state.registry.screens[state.activeScreenId ?? '']?.acts[0]?.id;
  state.aiBusyLabel = `화면 ${ids.length}개를 만들 준비를 하는 중...`;
  render();
  void run(context, {
    workspaceDir: state.workspaceDir,
    cliId: activeCli.id,
    updatedAt: Date.now(),
    waiting: [...new Set(ids)],
    current: null,
    done: [],
    failed: [],
  });
  return true;
}

/** One screen on its own; the memo typed for it goes along */
export async function makeOneScreen(context: StudioContext, screenId: string): Promise<void> {
  const outcome = await runScreenTask(context, screenId, 'screen-mockup');
  if (outcome.status !== 'done' || !queue?.failed.some((f) => f.id === screenId)) return;
  queue.failed = queue.failed.filter((f) => f.id !== screenId);
  context.render();
}

export function makePendingScreens(context: StudioContext): boolean {
  const { project, registry } = context.state;
  return makeScreens(context, getPendingScreens(project, registry).map((p) => p.id));
}

/** Goes on with a line of screens that a reload interrupted; resolves when it is finished */
export async function resumeMakeQueue(
  context: StudioContext,
  record: MakeQueueRecord,
  resume?: ScreenRunInputs
): Promise<void> {
  const { state, render } = context;
  state.aiMode = 'cli';
  state.selectedCli = record.cliId;
  state.stage = 4;
  state.screenPickerOpen = false;
  state.aiBusyLabel = '만들던 화면을 이어서 만드는 중...';
  render();
  await run(context, record, resume);
}
