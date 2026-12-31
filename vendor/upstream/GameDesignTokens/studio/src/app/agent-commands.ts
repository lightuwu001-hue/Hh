/**
 * @gdt/studio — Requests typed in the conversation, done by pressing the page's own buttons.
 *
 * Owns: turning a command into the presses a user would make, and the answer for the conversation.
 * Must not know: how drafts, tokens or screens are made. An answer says that the work started, not that it ended.
 */

import {
  createCustomPlannedScreen,
  createPlannedScreenFromCatalog,
  findCatalogScreen,
  getPendingScreens,
  getProjectPlannedScreens,
  portableScreenId,
  syncProjectPlannedScreens,
} from '@gdt/core';
import type { ConceptReferenceImage } from '@gdt/schema';
import { runScreenTask } from '../features/screen-viewer/screen-run.js';
import { makeScreens } from '../features/screen-viewer/make-queue.js';
import { handleScreenClick } from '../features/screen-viewer/handlers.js';
import { handleConceptClick, MAX_REFERENCES } from '../features/taste/handlers.js';
import { analyzeReferenceImageFile } from '../features/taste/image-palette.js';
import { ensureAiForConversation } from './ai-choice.js';
import { getActiveCliInfo, getCliShortLabel } from './ai-client.js';
import type { StudioContext } from './context.js';
import { goToStage } from './go-to-stage.js';
import { isAiWorkElsewhere } from './job-memory.js';
import type { StudioStage } from './state.js';

export type AgentCommand = { id: string } & (
  | { action: 'drafts'; prompt?: string; references?: string[] }
  | { action: 'refine'; note?: string; base?: string | number; references?: string[] }
  | { action: 'pick'; draft: string | number }
  | { action: 'screens'; add?: Array<{ id: string; name?: string; summary?: string }>; make?: boolean }
  | { action: 'make'; screens?: string[] }
  | { action: 'revise'; screen: string; note?: string }
  | { action: 'show'; stage?: number; screen?: string }
);

/** The request cannot be done; the message goes to the conversation */
class Refusal extends Error {}

const press = (context: StudioContext, dataset: Record<string, string>) =>
  handleConceptClick(context, { dataset } as unknown as HTMLElement);

const workerName = ({ state }: StudioContext) => {
  const cli = state.aiMode === 'cli' ? getActiveCliInfo(state.aiStatus, state.selectedCli) : null;
  return cli ? getCliShortLabel(cli.id) : '내장 엔진';
};

/** A press that needed something first says so in a toast and leaves the page idle */
function assertStarted({ state }: StudioContext): void {
  if (!state.aiBusyLabel && state.aiMode !== 'local-engine') {
    throw new Refusal(state.toastText ?? '작업을 시작하지 못했습니다. 스튜디오 페이지를 확인해 주세요.');
  }
}

function findDraftId({ state }: StudioContext, draft: string | number): string {
  const { drafts } = state.draftSession;
  if (drafts.length === 0) throw new Refusal('아직 시안이 없습니다. 먼저 시안을 만들어 주세요.');
  const found = drafts.find((d) => d.id === draft) ?? drafts[Number(draft) - 1];
  if (!found) {
    const list = drafts.map((d, i) => `${i + 1}. ${d.title}`).join(', ');
    throw new Refusal(`그런 시안이 없습니다: ${draft}. 지금 있는 시안: ${list}`);
  }
  return found.id;
}

function findPlan({ state }: StudioContext, id: string) {
  const planned = getProjectPlannedScreens(state.project, state.registry);
  const plan = planned.find((p) => p.id === id);
  if (plan) return plan;
  const list = planned.map((p) => `${p.id}(${p.name})`).join(', ');
  throw new Refusal(`화면 목록에 없는 화면입니다: ${id}. ${list ? `지금 있는 화면: ${list}` : '먼저 화면을 추가해 주세요.'}`);
}

const REFERENCE_FOLDER = 'gdt-workspace/references/';

async function readReference(rawPath: string): Promise<ConceptReferenceImage> {
  const workspacePath = rawPath.replace(/\\/g, '/').replace(/^\.\//, '');
  const name = workspacePath.slice(REFERENCE_FOLDER.length);
  if (!workspacePath.startsWith(REFERENCE_FOLDER) || !name || name.includes('/')) {
    throw new Refusal(`참고 이미지는 ${REFERENCE_FOLDER} 폴더에 있어야 합니다: ${rawPath}`);
  }
  const previewUrl = `/api/references/${encodeURIComponent(name)}`;
  const res = await fetch(previewUrl, { cache: 'no-store' });
  if (!res.ok) throw new Refusal(`참고 이미지를 찾을 수 없습니다: ${rawPath}`);
  const reference: ConceptReferenceImage = {
    id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    workspacePath,
    previewUrl,
    intent: 'all',
  };
  try {
    const blob = await res.blob();
    const { extractedHexes, extractedOklch, luminance } = await analyzeReferenceImageFile(
      new File([blob], name, { type: blob.type })
    );
    return { ...reference, extractedHexes, extractedOklch, luminance };
  } catch {
    throw new Refusal(`이미지로 읽을 수 없는 파일입니다: ${rawPath}`);
  }
}

async function startDrafts(context: StudioContext, prompt: string, paths: string[]): Promise<string> {
  const { state } = context;
  const references = await Promise.all(paths.map(readReference));
  if (!prompt && references.length === 0 && state.draftSession.references.length === 0) {
    throw new Refusal('어떤 게임 UI를 원하는지 적거나 참고 이미지를 넣어 주세요.');
  }
  // The user may have started something while the images were read
  if (state.aiBusyLabel) throw new Refusal(`다른 작업이 진행 중입니다: ${state.aiBusyLabel}`);
  const isNewTopic = state.draftSession.drafts.length > 0 || state.draftSession.round > 0;
  if (isNewTopic) press(context, { resetConceptChat: '1' });
  const session = state.draftSession;
  session.prompt = prompt;
  if (references.length > 0) session.references = isNewTopic ? references : [...session.references, ...references];
  goToStage(context, 1);
  press(context, { generateDrafts: '1' });
  assertStarted(context);
  // Pictures of an earlier request stay attached, which nobody notices from the chat
  const kept = isNewTopic && references.length === 0 ? session.references.length : 0;
  const note = kept > 0 ? ` 앞서 넣은 참고 이미지 ${kept}장도 함께 씁니다. 빼려면 페이지에서 지워 주세요.` : '';
  return `시안 만들기를 시작했습니다 (${workerName(context)}).${note}`;
}

async function startRefine(
  context: StudioContext,
  note: string,
  base: string | number | undefined,
  paths: string[]
): Promise<string> {
  const { state } = context;
  const references = await Promise.all(paths.map(readReference));
  // The user may have started something while the images were read
  if (state.aiBusyLabel) throw new Refusal(`다른 작업이 진행 중입니다: ${state.aiBusyLabel}`);
  const baseId = base === undefined ? null : findDraftId(context, base);
  if (state.draftSession.drafts.length === 0) throw new Refusal('아직 시안이 없습니다. 먼저 시안을 만들어 주세요.');
  const session = state.draftSession;
  const all = [...session.references];
  for (const added of references) {
    if (!all.some((r) => r.workspacePath === added.workspacePath)) all.push(added);
  }
  if (all.length > session.references.length && all.length > MAX_REFERENCES) {
    throw new Refusal(
      `참고 이미지는 최대 ${MAX_REFERENCES}장입니다. 이미 ${session.references.length}장이 있으니 페이지에서 뺄 것을 지워 주세요.`
    );
  }
  if (baseId) session.pinnedDraftIds = [baseId];
  session.references = all;
  state.draftFeedbackInput = note;
  goToStage(context, 1);
  press(context, { refineDrafts: '1' });
  assertStarted(context);
  return `요청을 반영한 다음 시안을 만들기 시작했습니다 (${workerName(context)}).`;
}

function startPick(context: StudioContext, draft: string | number): string {
  const id = findDraftId(context, draft);
  const title = context.state.draftSession.drafts.find((d) => d.id === id)!.title;
  press(context, { draftSelectAll: id });
  press(context, { confirmDraft: '1' });
  assertStarted(context);
  return `'${title}' 시안으로 토큰과 부품을 만들기 시작했습니다 (${workerName(context)}).`;
}

function startMaking(context: StudioContext, ids: string[]): string {
  const names = ids.map((id) => findPlan(context, id).name);
  if (!makeScreens(context, ids)) {
    throw new Refusal(context.state.toastText ?? '화면 만들기를 시작하지 못했습니다. 스튜디오 페이지를 확인해 주세요.');
  }
  return `화면 ${names.length}개를 차례로 만들기 시작했습니다 (${workerName(context)}): ${names.join(', ')}`;
}

function addScreens(context: StudioContext, add: Array<{ id: string; name?: string; summary?: string }>): string[] {
  const { state, recomputeAndPersist } = context;
  const planned = getProjectPlannedScreens(state.project, state.registry);
  for (const { id, name, summary } of add) {
    try {
      portableScreenId(id);
    } catch (err) {
      throw new Refusal(`${id}: ${(err as Error).message}`);
    }
    const at = planned.findIndex((p) => p.id === id);
    if (at >= 0) {
      planned[at] = { ...planned[at]!, ...(name ? { name } : {}), ...(summary ? { notes: summary } : {}) };
      continue;
    }
    const created = findCatalogScreen(id)
      ? createPlannedScreenFromCatalog(id, new Set(), name, summary)
      : createCustomPlannedScreen({ name: name || id, notes: summary }, new Set());
    planned.push({ ...created, id });
  }
  syncProjectPlannedScreens(state.project, planned);
  recomputeAndPersist();
  return add.map(({ id }) => id);
}

function planScreens(context: StudioContext, command: Extract<AgentCommand, { action: 'screens' }>): string {
  const { state } = context;
  const add = command.add ?? [];
  const added = add.length > 0 ? addScreens(context, add) : [];
  if (command.make) {
    const pending = getPendingScreens(state.project, state.registry).map((p) => p.id);
    const ids = added.length > 0 ? added.filter((id) => pending.includes(id)) : pending;
    if (added.length > 0 && ids.length === 0) {
      throw new Refusal('이미 만든 화면입니다. 고치려면 revise, 처음부터 다시 만들려면 make를 사용해 주세요.');
    }
    if (ids.length === 0) throw new Refusal('만들 화면이 없습니다. 먼저 화면을 골라 주세요.');
    return startMaking(context, ids);
  }
  state.screenPickerOpen = true;
  goToStage(context, 4);
  return added.length > 0
    ? `화면 ${added.length}개를 목록에 넣었습니다. 페이지에서 더 고르거나 [모두 만들기]를 누를 수 있습니다.`
    : '화면을 고르는 곳을 열었습니다.';
}

function startRevise(context: StudioContext, screen: string, note: string): string {
  const { state } = context;
  const plan = findPlan(context, screen);
  if (!state.registry.screens[plan.id]) throw new Refusal(`'${plan.name}' 화면은 아직 만들지 않았습니다. 먼저 만들어 주세요.`);
  const hasMemo = state.feedback.items.some((f) => f.screenId === plan.id && f.status === 'open');
  if (!note && !hasMemo) throw new Refusal('무엇을 고칠지 적어 주세요.');
  showScreen(context, plan.id);
  void runScreenTask(context, plan.id, 'apply-feedback', { note });
  assertStarted(context);
  return `'${plan.name}' 화면을 고치기 시작했습니다 (${workerName(context)}).`;
}

function showScreen(context: StudioContext, id: string): void {
  goToStage(context, 4);
  const button = { dataset: { selectScreen: id } } as unknown as HTMLElement;
  handleScreenClick(context, button, button, {} as MouseEvent);
}

function show(context: StudioContext, stage?: number, screen?: string): string {
  if (screen) {
    const plan = findPlan(context, screen);
    showScreen(context, plan.id);
    return `'${plan.name}' 화면을 열었습니다.`;
  }
  if (stage !== 1 && stage !== 2 && stage !== 3 && stage !== 4) throw new Refusal('단계는 1부터 4까지입니다.');
  goToStage(context, stage satisfies StudioStage);
  return `${stage}단계를 열었습니다.`;
}

async function perform(context: StudioContext, command: AgentCommand): Promise<string> {
  const { state } = context;
  if (command.action === 'show') return show(context, command.stage, command.screen);
  if (state.aiBusyLabel) throw new Refusal(`다른 작업이 진행 중입니다: ${state.aiBusyLabel}`);
  if (await isAiWorkElsewhere()) throw new Refusal('다른 작업이 진행 중입니다: 스튜디오를 연 다른 창에서 AI가 작업하고 있습니다.');
  ensureAiForConversation(state);
  switch (command.action) {
    case 'drafts':
      return startDrafts(context, command.prompt?.trim() ?? '', command.references ?? []);
    case 'refine':
      return startRefine(context, command.note?.trim() ?? '', command.base, command.references ?? []);
    case 'pick':
      return startPick(context, command.draft);
    case 'screens':
      return planScreens(context, command);
    case 'make':
      if (!command.screens?.length) throw new Refusal('만들 화면을 적어 주세요.');
      return startMaking(context, command.screens);
    case 'revise':
      return startRevise(context, command.screen, command.note?.trim() ?? '');
    default:
      throw new Refusal(`이 페이지가 모르는 명령입니다: ${(command as { action: string }).action}`);
  }
}

export async function runAgentCommand(
  context: StudioContext,
  command: AgentCommand
): Promise<{ ok: boolean; message: string }> {
  try {
    return { ok: true, message: await perform(context, command) };
  } catch (err) {
    if (!(err instanceof Refusal)) console.error('[GDT] agent command failed', err);
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** @param ready resolves when the page can take work: the AI status is known and earlier work is picked up */
export function createCommandReceiver(
  context: StudioContext,
  ready: () => Promise<void>
): (command: { id: string; action: string }) => void {
  let line = Promise.resolve();
  return (command) => {
    line = line.then(async () => {
      await ready();
      const answer = await runAgentCommand(context, command as AgentCommand);
      await fetch('/api/agent/command-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: command.id, ...answer }),
      });
    }).catch((err) => console.error('[GDT] agent command answer was not delivered', err));
  };
}
