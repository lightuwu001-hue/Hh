/**
 * @gdt/studio — Dual-Mode Workspace Persistence (Electron Native / Local Vite File API + LocalStorage Fallback)
 * Synchronizes gdt.project.json, ui-feedback.json, gdt-workspace/draft-session.json,
 * gdt-workspace/references/*, handoff artifacts, and workspace overlays.
 */

import {
  createEmptyDraftSession,
  createTasteComposition,
  createEmptyFeedbackDoc,
  createEmptyRegistryOverlay,
} from '@gdt/core';
import type {
  ConceptDraftSession,
  FeedbackDocument,
  ProjectCompositionSpec,
  RegistryOverlay,
} from '@gdt/schema';

export interface GdtDesktopBridge {
  isDesktop: boolean;
  platform: string;
  getWorkspaceInfo: () => Promise<{ dir: string }>;
  pickWorkspaceFolder: () => Promise<{ canceled: boolean; dir: string }>;
  saveExportFile: (
    defaultName: string,
    content: string
  ) => Promise<{ saved: boolean; filePath?: string }>;
  openHandoffFolder: () => Promise<{ ok: boolean; dir: string }>;
}

declare global {
  interface Window {
    gdtDesktop?: GdtDesktopBridge;
  }
}

const savesOnTheWay = new Set<Promise<unknown>>();

function trackSave<T>(save: Promise<T>): Promise<T> {
  savesOnTheWay.add(save);
  void save.catch(() => {}).finally(() => savesOnTheWay.delete(save));
  return save;
}

/** Resolves when everything the current step set out to save has reached the workspace */
export async function whenSavesSettle(): Promise<void> {
  do {
    // A step may start its next save only after the previous one returned
    await new Promise((next) => setTimeout(next, 0));
    await Promise.allSettled([...savesOnTheWay]);
  } while (savesOnTheWay.size > 0);
}

function postWorkspace(body: Record<string, unknown>): Promise<Response> {
  return trackSave(
    fetch('/api/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
}

const LS_PROJECT_KEY = 'gdt_studio_project_v2';
const LS_FEEDBACK_KEY = 'gdt_studio_feedback_v2';
const LS_OVERLAY_KEY = 'gdt_studio_overlay_v2';
const LS_DRAFTS_KEY = 'gdt_studio_drafts_v1';
const LS_ONBOARDED_KEY = 'gdt_studio_onboarded_v7';

export interface WorkspaceLoadResult {
  localMode: boolean;
  isDesktopApp: boolean;
  workspaceDir?: string;
  hasExistingProject: boolean;
  shouldShowOnboarding: boolean;
  project: ProjectCompositionSpec;
  feedback: FeedbackDocument;
  draftSession: ConceptDraftSession;
  overlay: RegistryOverlay;
  /** Version of each screen file as loaded; a save names the one it started from */
  screenVersions: Record<string, string>;
  screenProblems: ScreenProblem[];
}

export interface ScreenProblem {
  file: string;
  message: string;
  severity?: 'error' | 'warning';
}

export interface ScreenSaveResult {
  ok: boolean;
  version?: string;
  /** The file was changed elsewhere; the studio's version is kept in `savedTo` instead */
  conflict?: boolean;
  savedTo?: string;
  error?: string;
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(LS_ONBOARDED_KEY, '1');
  } catch {
    // Ignore storage error
  }
}

export async function loadWorkspaceState(): Promise<WorkspaceLoadResult> {
  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.gdtDesktop?.isDesktop);
  const fallbackProject = createTasteComposition();
  const fallbackFeedback = createEmptyFeedbackDoc('GameUI');
  const fallbackOverlay = createEmptyRegistryOverlay();
  const fallbackDrafts = createEmptyDraftSession();

  let onboardedFlag = false;
  try {
    onboardedFlag = localStorage.getItem(LS_ONBOARDED_KEY) === '1';
  } catch {
    onboardedFlag = false;
  }

  try {
    const res = await fetch('/api/workspace', { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as {
        localMode?: boolean;
        hasExistingProject?: boolean;
        workspaceDir?: string;
        project?: ProjectCompositionSpec | null;
        feedback?: FeedbackDocument | null;
        draftSession?: ConceptDraftSession | null;
        overlay?: RegistryOverlay | null;
        screenVersions?: Record<string, string>;
        screenProblems?: ScreenProblem[];
      };
      if (json.localMode) {
        const hasExistingProject = Boolean(json.hasExistingProject ?? json.project);
        const proj = json.project ?? fallbackProject;
        return {
          localMode: true,
          isDesktopApp,
          workspaceDir: json.workspaceDir,
          hasExistingProject,
          // Pages of different folders can share one browser storage, so the folder itself decides
          shouldShowOnboarding: !hasExistingProject,
          project: proj,
          feedback: json.feedback ?? fallbackFeedback,
          draftSession: json.draftSession ?? fallbackDrafts,
          overlay: json.overlay ?? fallbackOverlay,
          screenVersions: json.screenVersions ?? {},
          screenProblems: json.screenProblems ?? [],
        };
      }
    }
  } catch {
    // Static fallback -> localStorage
  }

  let lsProj = fallbackProject;
  let lsFb = fallbackFeedback;
  let lsOv = fallbackOverlay;
  let lsDrafts = fallbackDrafts;
  let hasLsProj = false;
  try {
    const rawP = localStorage.getItem(LS_PROJECT_KEY);
    if (rawP) {
      lsProj = JSON.parse(rawP) as ProjectCompositionSpec;
      hasLsProj = true;
    }
    const rawF = localStorage.getItem(LS_FEEDBACK_KEY);
    if (rawF) lsFb = JSON.parse(rawF) as FeedbackDocument;
    const rawO = localStorage.getItem(LS_OVERLAY_KEY);
    if (rawO) lsOv = JSON.parse(rawO) as RegistryOverlay;
    const rawD = localStorage.getItem(LS_DRAFTS_KEY);
    if (rawD) lsDrafts = JSON.parse(rawD) as ConceptDraftSession;
  } catch {
    // Ignore storage quota / parse errors
  }

  return {
    localMode: false,
    isDesktopApp,
    hasExistingProject: hasLsProj,
    shouldShowOnboarding: !onboardedFlag,
    project: lsProj,
    feedback: lsFb,
    draftSession: lsDrafts,
    overlay: lsOv,
    screenVersions: {},
    screenProblems: [],
  };
}

export async function saveWorkspaceState(
  localMode: boolean,
  project: ProjectCompositionSpec,
  feedback: FeedbackDocument,
  handoffFiles?: Record<string, string>,
  overlay?: RegistryOverlay
): Promise<boolean> {
  try {
    localStorage.setItem(LS_PROJECT_KEY, JSON.stringify(project));
    localStorage.setItem(LS_FEEDBACK_KEY, JSON.stringify(feedback));
    if (overlay) localStorage.setItem(LS_OVERLAY_KEY, JSON.stringify(overlay));
  } catch {
    // Ignore localStorage error
  }

  if (!localMode) return false;
  try {
    const res = await postWorkspace({ project, feedback, handoffFiles });
    return res.ok;
  } catch {
    return false;
  }
}

export async function saveDraftSession(
  localMode: boolean,
  draftSession: ConceptDraftSession
): Promise<boolean> {
  // Avoid storing giant inline dataUrls in localStorage when a workspace previewUrl exists
  const compact: ConceptDraftSession = {
    ...draftSession,
    updatedAt: new Date().toISOString(),
    references: draftSession.references.map((r) =>
      r.workspacePath && r.previewUrl?.startsWith('/api/references/')
        ? r
        : r
    ),
  };

  try {
    localStorage.setItem(LS_DRAFTS_KEY, JSON.stringify(compact));
  } catch {
    // Ignore localStorage quota
  }

  if (!localMode) return false;
  try {
    const res = await postWorkspace({ draftSession: compact });
    return res.ok;
  } catch {
    return false;
  }
}

export async function uploadReferenceImage(
  localMode: boolean,
  fileName: string,
  dataUrl: string
): Promise<{ workspacePath?: string; previewUrl: string }> {
  if (!localMode) return { previewUrl: dataUrl };
  const commaIdx = dataUrl.indexOf(',');
  const dataBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  try {
    const res = await postWorkspace({ referenceUpload: { fileName, dataBase64 } });
    if (res.ok) {
      const json = (await res.json()) as { referencePath?: string; previewUrl?: string };
      if (json.referencePath && json.previewUrl) {
        return { workspacePath: json.referencePath, previewUrl: json.previewUrl };
      }
    }
  } catch {
    // Fall back to inline data URL
  }
  return { previewUrl: dataUrl };
}

let shownProblems = new Set<string>();

/** Message about screen files that have a problem not reported yet, or null. A problem that returns is reported again. */
export function describeNewScreenProblems(problems: readonly ScreenProblem[]): string | null {
  const keyOf = (p: ScreenProblem) => `${p.file}\n${p.message}`;
  const fresh = problems
    .filter((p) => !shownProblems.has(keyOf(p)))
    .sort((a, b) => Number(a.severity === 'warning') - Number(b.severity === 'warning'));
  shownProblems = new Set(problems.map(keyOf));
  if (!fresh[0]) return null;
  const more = fresh.length > 1 ? ` (외 ${fresh.length - 1}건)` : '';
  return `화면 파일을 확인해 주세요. ${fresh[0].file}: ${fresh[0].message}${more}`;
}

type ScreenVersionHolder = Pick<WorkspaceLoadResult, 'localMode' | 'screenVersions'>;

/** Versions that saves still on their way will leave behind */
const pendingVersions = new Map<string, Promise<string | null>>();

/**
 * Version of the screen the studio holds right now; null when it has no file.
 * Take it together with the screen that an edit starts from, not when the edit is saved.
 */
export function getScreenBaseVersion(holder: ScreenVersionHolder, id: string): Promise<string | null> {
  return pendingVersions.get(id) ?? Promise.resolve(holder.screenVersions[id] ?? null);
}

async function postScreen(
  screen: { id: string; [key: string]: unknown },
  baseVersion: string | null,
  project?: ProjectCompositionSpec
): Promise<ScreenSaveResult> {
  try {
    const res = await postWorkspace({ project, customArtifact: { kind: 'screens', id: screen.id, spec: screen, baseVersion } });
    const json = (await res.json()) as { version?: string; code?: string; savedTo?: string; error?: string };
    if (res.ok) return { ok: true, version: json.version };
    return { ok: false, conflict: json.code === 'screen-conflict', savedTo: json.savedTo, error: json.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * @param base what getScreenBaseVersion returned when the edit started
 * @param project saved just before the screen, for tokens the screen needs; it is kept even if the screen is refused
 */
export async function saveCustomScreenArtifact(
  holder: ScreenVersionHolder,
  screen: { id: string; [key: string]: unknown },
  base: Promise<string | null>,
  project?: ProjectCompositionSpec
): Promise<ScreenSaveResult> {
  if (!holder.localMode) return { ok: false };
  const saving = base.then(async (baseVersion) => {
    const result = await postScreen(screen, baseVersion, project);
    if (result.ok && result.version) holder.screenVersions[screen.id] = result.version;
    return { result, version: (result.ok && result.version) || baseVersion };
  });
  const pending = saving.then(({ version }) => version);
  pendingVersions.set(screen.id, pending);
  const { result } = await saving;
  if (pendingVersions.get(screen.id) === pending) pendingVersions.delete(screen.id);
  return result;
}

export function subscribeWorkspaceHotReload(
  onExternalChange: () => void,
  onAiProgress?: (info: { jobId?: string; label?: string; phase?: number; totalPhases?: number }) => void,
  onAiJobDone?: (done: { jobId?: string; status?: string; result?: unknown }) => void,
  agent?: { onAttached: () => void; onCommand: (command: { id: string; action: string }) => void }
): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  try {
    const es = new EventSource('/api/events');
    es.addEventListener('workspace-updated', () => {
      onExternalChange();
    });
    if (onAiProgress) {
      es.addEventListener('ai-progress', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent<string>).data) as {
            jobId?: string;
            label?: string;
            phase?: number;
            totalPhases?: number;
          };
          onAiProgress(parsed);
        } catch {
          // Ignore malformed progress event
        }
      });
    }
    if (onAiJobDone) {
      es.addEventListener('ai-job-done', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent<string>).data) as {
            jobId?: string;
            status?: string;
            result?: unknown;
          };
          onAiJobDone(parsed);
        } catch {
          // Ignore malformed completion event
        }
      });
    }
    if (agent) {
      es.addEventListener('agent-attached', () => agent.onAttached());
      es.addEventListener('agent-command', (ev) => {
        try {
          agent.onCommand(JSON.parse((ev as MessageEvent<string>).data) as { id: string; action: string });
        } catch {
          // Ignore malformed command event
        }
      });
    }
    return () => es.close();
  } catch {
    return () => {};
  }
}
