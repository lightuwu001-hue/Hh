/**
 * @gdt/studio — What a page needs to pick up its AI work after a reload.
 *
 * Owns: the stored records (IndexedDB, because a screen or project does not fit localStorage) and the claim
 *       that lets only one window of this origin run and apply AI work.
 * Must not know: what a record's inputs mean or how a result is applied.
 */

import type { AiTaskKind, LocalCliId } from './ai-client.js';

export interface JobRecord {
  jobId: string;
  cliId: LocalCliId;
  task: AiTaskKind;
  workspaceDir?: string;
  startedAt: number;
  /** What the run read when it started and cannot read back from the workspace */
  inputs?: unknown;
}

export interface MakeQueueRecord {
  workspaceDir?: string;
  cliId: LocalCliId;
  updatedAt: number;
  waiting: string[];
  current: string | null;
  done: string[];
  failed: Array<{ id: string; error: string }>;
}

export interface JobStore {
  loadJobs(): Promise<JobRecord[]>;
  saveJob(record: JobRecord): Promise<void>;
  deleteJob(jobId: string): Promise<void>;
  loadQueue(): Promise<MakeQueueRecord | null>;
  saveQueue(queue: MakeQueueRecord | null): Promise<void>;
}

const DB_NAME = 'gdt-studio-ai';
const QUEUE_KEY = 'screens';

let openedDb: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  openedDb ??= new Promise((done, fail) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('jobs', { keyPath: 'jobId' });
      request.result.createObjectStore('queue');
    };
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
  return openedDb;
}

async function withStore<T>(
  name: 'jobs' | 'queue',
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest
): Promise<T> {
  const db = await openDb();
  return new Promise((done, fail) => {
    const tx = db.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => done(request.result as T);
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error);
  });
}

const browserStore: JobStore = {
  loadJobs: () => withStore('jobs', 'readonly', (s) => s.getAll()),
  saveJob: async (record) => void (await withStore('jobs', 'readwrite', (s) => s.put(record))),
  deleteJob: async (jobId) => void (await withStore('jobs', 'readwrite', (s) => s.delete(jobId))),
  loadQueue: async () =>
    ((await withStore('queue', 'readonly', (s) => s.get(QUEUE_KEY))) as MakeQueueRecord | undefined) ?? null,
  saveQueue: async (queue) =>
    void (await withStore('queue', 'readwrite', (s) =>
      queue ? s.put(queue, QUEUE_KEY) : s.delete(QUEUE_KEY)
    )),
};

let store: JobStore = browserStore;

export function setJobStore(next: JobStore): void {
  store = next;
}

/** Losing a record only costs the pick-up after a reload, so a storage failure never stops the work itself */
async function attempt<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    console.warn('[GDT] AI 작업 기록을 저장하거나 읽지 못했습니다', err);
    return fallback;
  }
}

export const loadJobs = () => attempt(() => store.loadJobs(), []);
export const saveJob = (record: JobRecord) => attempt(() => store.saveJob(record), undefined);

/** Tells the other windows that a result is saved, so they can read it from the workspace */
const applied = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('gdt-studio-ai-applied') : null;
export function onJobAppliedElsewhere(listener: () => void): void {
  applied?.addEventListener('message', listener);
}

/** Called once a job's result has been saved, or when there is nothing to save */
export async function deleteJob(jobId: string): Promise<void> {
  await attempt(() => store.deleteJob(jobId), undefined);
  applied?.postMessage(jobId);
}

export const loadQueue = () => attempt(() => store.loadQueue(), null);
export const saveQueue = (queue: MakeQueueRecord | null) => attempt(() => store.saveQueue(queue), undefined);

const CLAIM = 'gdt-studio-ai-work';
let holders = 0;
let letGo: (() => void) | null = null;
let claiming: Promise<boolean> | null = null;

function requestClaim(options: LockOptions): Promise<boolean> {
  return new Promise((done) => {
    void navigator.locks
      .request(CLAIM, options, (lock) => {
        if (!lock) return done(false);
        // The browser gives the lock back by itself when this window closes or reloads
        return new Promise<void>((release) => {
          letGo = release;
          done(true);
        });
      })
      .catch(() => done(false));
  });
}

async function claimNow(): Promise<boolean> {
  // A window that was only waiting holds the claim for a moment, so one refusal is not final
  for (let tries = 0; tries < 5; tries++) {
    if (letGo || (await requestClaim({ ifAvailable: true }))) return true;
    await new Promise((next) => setTimeout(next, 80));
  }
  return false;
}

async function claim(wait: boolean): Promise<boolean> {
  if (!letGo && globalThis.navigator?.locks) {
    if (!wait) {
      claiming ??= claimNow().finally(() => {
        claiming = null;
      });
    }
    if (!(await (wait ? requestClaim({}) : claiming))) return false;
  }
  holders++;
  return true;
}

/** False when another window is running AI work. Every true answer needs one `releaseAiWork`. */
export const claimAiWork = () => claim(false);
/** Answers once the other window has finished or closed */
export const waitForAiWork = () => claim(true);

export function releaseAiWork(): void {
  holders = Math.max(0, holders - 1);
  if (holders > 0) return;
  letGo?.();
  letGo = null;
}

export async function isAiWorkElsewhere(): Promise<boolean> {
  if (!(await claimAiWork())) return true;
  releaseAiWork();
  return false;
}
