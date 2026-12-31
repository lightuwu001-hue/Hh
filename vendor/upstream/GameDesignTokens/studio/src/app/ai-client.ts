/**
 * @gdt/studio — Client for Local AI CLI Runner & External MCP Connection Hub
 * Communicates with /api/ai/status and /api/ai/run exposed by both Electron main.cjs and Vite dev server.
 */

import { claimAiWork, deleteJob, releaseAiWork, saveJob, type JobRecord } from './job-memory.js';
import { whenSavesSettle } from '../workspace-sync.js';
import type { AuthoredDesign, AuthoredSounds, ConceptDraft, DraftPillars, ScreenSpec, TokenValue, UiStyleContract } from '@gdt/schema';

export type AiConnectionMode = 'cli' | 'mcp' | 'local-engine';
/** `chat` is the AI of the conversation this page was opened from; it answers through the local server */
export type LocalCliId = 'claude' | 'codex' | 'gemini' | 'chat';
export type AiTaskKind = 'drafts' | 'materialize' | 'sounds' | 'screen-mockup' | 'apply-feedback';

export interface AiCliInfo {
  id: LocalCliId;
  label: string;
  available: boolean;
  commandPath?: string;
}

export interface McpSetupInfo {
  workspaceDir: string;
  workspaceName: string;
  mcpServerPath: string;
  mcpAvailable: boolean;
  claudeAddCommand: string;
  mcpJsonConfig: string;
}

export interface AiStatusResponse {
  ok: boolean;
  clis: AiCliInfo[];
  mcp: McpSetupInfo;
  host?: 'desktop' | 'browser' | 'dev';
  /** An AI of a conversation has called in and is taking work */
  agentAttached?: boolean;
}

export interface AiRunResponse {
  ok: boolean;
  canceled?: boolean;
  task?: AiTaskKind;
  cliId?: LocalCliId;
  durationMs?: number;
  error?: string;
  rawPreview?: string;
  summary?: string;
  drafts?: ConceptDraft[];
  styleContract?: UiStyleContract;
  authoredDesign?: AuthoredDesign;
  /** Sounds of the parts, already in the asset library, and the script of the parts that plays them */
  sounds?: AuthoredSounds;
  partsJs?: string;
  /** Only from a CLI that cannot work in a folder; it refines the pillar values instead of authoring a design */
  pillars?: DraftPillars;
  tokenOverrides?: Record<string, TokenValue>;
  screen?: ScreenSpec;
  /** Tokens added while the screen was made: new path -> token node */
  newTokens?: Record<string, unknown>;
  /** Values the screen still has that are not tokens */
  rawValueCount?: number;
  /** Problems that remain in a generated design or screen */
  warnings?: string[];
}

const LS_AI_MODE_KEY = 'gdt_studio_ai_mode_v1';
const LS_AI_CLI_KEY = 'gdt_studio_ai_cli_v1';

let activeAiAbortController: AbortController | null = null;
let activeAiJobId: string | null = null;
const pendingJobWaiters = new Map<string, (result: AiRunResponse) => void>();

/** False when this window is not waiting for that job */
export function notifyAiJobDone(jobId: string, result: AiRunResponse): boolean {
  const waiter = pendingJobWaiters.get(jobId);
  if (!waiter) return false;
  pendingJobWaiters.delete(jobId);
  waiter(result);
  return true;
}

interface JobMemory {
  workspaceDir(): string | undefined;
  /** Called while the task is being started, before anything it read can change */
  captureInputs(task: AiTaskKind, payload: Record<string, unknown>): unknown;
}
let jobMemory: JobMemory | null = null;

export function setJobMemory(memory: JobMemory): void {
  jobMemory = memory;
}

let reattachTo: { record: JobRecord; onSettled: () => void } | null = null;

/**
 * The next run of this task waits for a job that is already on the server instead of starting one.
 * So a result is applied after a reload by the same code that would have applied it without one.
 * @param onSettled called once the result is applied and saved
 */
export function reattachNextRun(record: JobRecord, onSettled: () => void): void {
  reattachTo = { record, onSettled };
}

/** @returns whether a run was still expected */
export function dropReattach(): boolean {
  const expected = reattachTo !== null;
  reattachTo = null;
  return expected;
}

let cancelCount = 0;
/** Grows with every cancel, so work between two jobs can tell that it should stop */
export const getCancelCount = () => cancelCount;

let progressPrefix = '';
/** Put before every progress message of the server, e.g. how far a line of screens is */
export function setProgressPrefix(prefix: string): void {
  progressPrefix = prefix;
}
export const withProgressPrefix = (label: string) => `${progressPrefix}${label}`;

const CLI_IDS: readonly string[] = ['claude', 'codex', 'gemini', 'chat'] satisfies LocalCliId[];

export function loadSavedAiPreferences(): {
  mode: AiConnectionMode | null;
  cliId: LocalCliId | null;
} {
  try {
    const rawMode = localStorage.getItem(LS_AI_MODE_KEY);
    const rawCli = localStorage.getItem(LS_AI_CLI_KEY);
    const mode: AiConnectionMode | null =
      rawMode === 'cli' || rawMode === 'mcp' || rawMode === 'local-engine' ? rawMode : null;
    const cliId: LocalCliId | null =
      rawCli && CLI_IDS.includes(rawCli) ? (rawCli as LocalCliId) : null;
    return { mode, cliId };
  } catch {
    return { mode: null, cliId: null };
  }
}

export function saveAiPreferences(mode: AiConnectionMode, cliId: LocalCliId): void {
  try {
    localStorage.setItem(LS_AI_MODE_KEY, mode);
    localStorage.setItem(LS_AI_CLI_KEY, cliId);
  } catch {
    // Ignore localStorage error
  }
}

export async function fetchAiStatus(): Promise<AiStatusResponse | null> {
  try {
    const res = await fetch('/api/ai/status', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as AiStatusResponse;
    if (!data?.ok) return null;
    // Work given to a conversation nobody attached from would wait forever
    const clis = data.clis.map((c) => (c.id === 'chat' ? { ...c, available: c.available && data.agentAttached === true } : c));
    return { ...data, clis };
  } catch {
    return null;
  }
}

export async function cancelAiTask(): Promise<void> {
  cancelCount++;
  const jobIdToCancel = activeAiJobId;
  activeAiJobId = null;
  if (activeAiAbortController) {
    activeAiAbortController.abort();
    activeAiAbortController = null;
  }
  if (jobIdToCancel) {
    notifyAiJobDone(jobIdToCancel, {
      ok: false,
      canceled: true,
      error: '사용자가 AI 작업을 취소했습니다.',
    });
  }
  try {
    await fetch('/api/ai/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(jobIdToCancel ? { jobId: jobIdToCancel } : {}),
    });
  } catch {
    // Ignore cancel transport error
  }
}

export interface AiJobStatusResponse {
  ok: boolean;
  jobId?: string;
  status?: 'running' | 'completed' | 'failed' | 'canceled';
  progress?: { label?: string };
  result?: AiRunResponse | null;
  error?: string;
}

function waitForJob(jobId: string, controller: AbortController): Promise<AiRunResponse> {
  activeAiJobId = jobId;
  return new Promise<AiRunResponse>((resolve) => {
    let settled = false;
    let pollTimer: number | null = null;
    let consecutiveErrors = 0;

    const finish = (result: AiRunResponse) => {
      if (settled) return;
      settled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      pendingJobWaiters.delete(jobId);
      controller.signal.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const onAbort = () => {
      finish({
        ok: false,
        canceled: true,
        error: '사용자가 AI 작업을 취소했습니다.',
      });
    };

    controller.signal.addEventListener('abort', onAbort, { once: true });
    pendingJobWaiters.set(jobId, finish);

    const pollOnce = async () => {
      if (settled) return;
      try {
        const res = await fetch(`/api/ai/job?id=${encodeURIComponent(jobId)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (res.status === 404) {
          finish({
            ok: false,
            error: 'AI 작업 상태를 찾을 수 없습니다. 서버가 재시작되었을 수 있습니다.',
          });
          return;
        }
        const snap = (await res.json()) as AiJobStatusResponse;
        consecutiveErrors = 0;

        if (snap.progress?.label) {
          const textEl = document.getElementById('gdt-ai-busy-text');
          if (textEl) textEl.textContent = withProgressPrefix(snap.progress.label);
        }

        if (snap.status && snap.status !== 'running' && snap.result) {
          finish(snap.result);
          return;
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          onAbort();
          return;
        }
        consecutiveErrors += 1;
        if (consecutiveErrors >= 20) {
          finish({
            ok: false,
            error: '로컬 AI 서버와 연결이 끊어졌습니다. 앱을 다시 확인해 주세요.',
          });
          return;
        }
      }

      if (!settled) {
        pollTimer = window.setTimeout(() => {
          void pollOnce();
        }, 1500);
      }
    };

    pollTimer = window.setTimeout(() => {
      void pollOnce();
    }, 1200);
  });
}

/** Null when the server no longer has the job; throws when it cannot be asked */
export async function fetchAiJob(jobId: string): Promise<AiJobStatusResponse | null> {
  const res = await fetch(`/api/ai/job?id=${encodeURIComponent(jobId)}`, { cache: 'no-store' });
  return res.status === 404 ? null : ((await res.json()) as AiJobStatusResponse);
}

/** Forgets a job only after its result is saved: a reload before that must find it again */
async function forgetOnceApplied(jobId: string | null, onSettled?: () => void): Promise<void> {
  await whenSavesSettle();
  if (jobId) await deleteJob(jobId);
  releaseAiWork();
  onSettled?.();
}

export async function runAiTask(opts: {
  cliId: LocalCliId;
  task: AiTaskKind;
  payload: Record<string, unknown>;
  /** Kept with the job for a reload; without it the job memory is asked */
  inputs?: unknown;
}): Promise<AiRunResponse> {
  const reattach = reattachTo?.record.task === opts.task ? reattachTo : null;
  if (reattach) reattachTo = null;
  const controller = new AbortController();
  activeAiAbortController = controller;
  const inputs = reattach ? undefined : opts.inputs ?? jobMemory?.captureInputs(opts.task, opts.payload);
  if (!(await claimAiWork())) {
    return { ok: false, error: '다른 창에서 AI 작업이 진행 중입니다. 그 작업이 끝난 뒤 다시 시도해 주세요.' };
  }
  let jobId: string | null = reattach?.record.jobId ?? null;
  try {
    if (jobId) return await waitForJob(jobId, controller);
    const startRes = await fetch('/api/ai/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cliId: opts.cliId, task: opts.task, payload: opts.payload }),
      signal: controller.signal,
    });
    const started = (await startRes.json()) as { ok?: boolean; jobId?: string; error?: string };
    if (!startRes.ok || !started.ok || !started.jobId) {
      return {
        ok: false,
        error: started.error || 'AI 작업을 시작하지 못했습니다.',
      };
    }

    jobId = started.jobId;
    void saveJob({
      jobId,
      cliId: opts.cliId,
      task: opts.task,
      workspaceDir: jobMemory?.workspaceDir(),
      startedAt: Date.now(),
      inputs,
    });
    return await waitForJob(jobId, controller);
  } catch (err) {
    if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return {
        ok: false,
        canceled: true,
        error: '사용자가 AI 작업을 취소했습니다.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : '로컬 AI CLI 서버와 통신할 수 없습니다.',
    };
  } finally {
    if (jobId) pendingJobWaiters.delete(jobId);
    if (activeAiJobId === jobId) activeAiJobId = null;
    if (activeAiAbortController === controller) {
      activeAiAbortController = null;
    }
    void forgetOnceApplied(jobId, reattach?.onSettled);
  }
}

export function getActiveCliInfo(
  status: AiStatusResponse | null,
  selectedCli: LocalCliId
): AiCliInfo | null {
  if (!status) return null;
  const exact = status.clis.find((c) => c.id === selectedCli && c.available);
  if (exact) return exact;
  return status.clis.find((c) => c.available) ?? null;
}

export function getCliShortLabel(cliId: LocalCliId): string {
  if (cliId === 'chat') return '대화 중인 AI';
  if (cliId === 'claude') return 'Claude CLI';
  if (cliId === 'codex') return 'Codex CLI';
  return 'Gemini';
}

export function getAiConnectionChipMeta(
  mode: AiConnectionMode,
  selectedCli: LocalCliId,
  status: AiStatusResponse | null
): { label: string; isLive: boolean; detail: string } {
  if (mode === 'cli') {
    const active = getActiveCliInfo(status, selectedCli);
    if (active) {
      return {
        label: active.id === 'chat' ? getCliShortLabel('chat') : `AI · ${getCliShortLabel(active.id).replace(' CLI', '')}`,
        isLive: true,
        detail: `${active.label} 연결됨`,
      };
    }
    return {
      label: 'AI 미연결 · 가이드',
      isLive: false,
      detail: '설치된 AI 도우미가 없습니다 (클릭하여 설치 가이드 또는 바로 체험 모드 선택)',
    };
  }
  if (mode === 'mcp') {
    return {
      label: '외부 AI 연동',
      isLive: Boolean(status?.mcp.mcpAvailable),
      detail: status?.mcp.workspaceName
        ? `외부 AI 에이전트 연동 (${status.mcp.workspaceName})`
        : '외부 AI 에이전트(MCP) 연동 모드',
    };
  }
  return {
    label: '바로 체험 모드',
    isLive: false,
    detail: '설치 없이 내장 디자인 엔진으로 즉시 시안과 토큰을 생성합니다',
  };
}
