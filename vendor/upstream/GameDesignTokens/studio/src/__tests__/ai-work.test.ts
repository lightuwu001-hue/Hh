import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPendingScreens, synthesizeConceptDrafts } from '@gdt/core';
import type { ConceptDraft } from '@gdt/schema';
import { runAgentCommand, type AgentCommand } from '../app/agent-commands.js';
import { resolveAiChoice } from '../app/ai-choice.js';
import { cancelAiTask, type AiStatusResponse } from '../app/ai-client.js';
import type { StudioContext } from '../app/context.js';
import {
  claimAiWork,
  isAiWorkElsewhere,
  releaseAiWork,
  saveQueue,
  setJobStore,
  waitForAiWork,
  type JobRecord,
  type JobStore,
  type MakeQueueRecord,
} from '../app/job-memory.js';
import { rememberJobInputs, resumeAiWork } from '../app/job-resume.js';
import { createAppState } from '../app/state.js';
import { runSoundTask } from '../features/playground/part-sounds-run.js';
import { getMakeProgress, getScreenMakeStatus } from '../features/screen-viewer/make-queue.js';
import { loadWorkspaceState } from '../workspace-sync.js';

const { analyzeReferenceImageFile } = vi.hoisted(() => ({ analyzeReferenceImageFile: vi.fn() }));
vi.mock('../features/taste/image-palette.js', () => ({ analyzeReferenceImageFile }));

type Command = AgentCommand extends infer C ? (C extends unknown ? Omit<C, 'id'> : never) : never;

const status = (over: Partial<AiStatusResponse> = {}): AiStatusResponse => ({
  ok: true,
  host: 'browser',
  agentAttached: true,
  clis: [
    { id: 'claude', label: 'Claude Code CLI', available: false },
    { id: 'chat', label: '대화 중인 AI', available: true },
  ],
  mcp: { workspaceDir: 'C:/game', workspaceName: 'game', mcpServerPath: '', mcpAvailable: false, claudeAddCommand: '', mcpJsonConfig: '' },
  ...over,
});

const draft = (id: string): ConceptDraft =>
  ({ id, title: `시안 ${id}`, branchTag: '', rationale: '', borrowedTraits: [], previewHtml: `<b>${id}</b>`, previewCss: 'b{}', pillars: undefined }) as unknown as ConceptDraft;

/** The local server: jobs stay as they are until a test finishes them */
function fakeServer() {
  const jobs = new Map<string, { task: string; payload: any; status: string; result: unknown }>();
  const files = { project: null as any, feedback: null, draftSession: null as any, screens: {} as Record<string, any> };
  const server = {
    jobs,
    files,
    started: () => [...jobs.values()].map((j) => j.payload.screenPlan?.id ?? j.task),
    finish(index: number, result: Record<string, unknown>) {
      const job = [...jobs.values()][index]!;
      Object.assign(job, { status: result.ok ? 'completed' : 'failed', result });
    },
  };
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    if (url === '/api/ai/start') {
      const jobId = `job-${jobs.size}`;
      jobs.set(jobId, { task: body.task, payload: body.payload, status: 'running', result: null });
      return Response.json({ ok: true, jobId });
    }
    if (url.startsWith('/api/ai/job')) {
      const job = jobs.get(url.split('id=')[1]!);
      return job ? Response.json({ ok: true, ...job }) : Response.json({ ok: false }, { status: 404 });
    }
    if (url === '/api/assets') return Response.json({ ok: true, items: [] });
    if (url === '/api/workspace' && body) {
      if (body.project) files.project = body.project;
      if (body.draftSession) files.draftSession = body.draftSession;
      if (body.customArtifact) {
        const { id, spec, baseVersion } = body.customArtifact;
        if ((files.screens[id]?.version ?? null) !== baseVersion) {
          return Response.json({ ok: false, code: 'screen-conflict', error: 'changed' }, { status: 409 });
        }
        files.screens[id] = { spec, version: `v${(baseVersion ?? 'v0').length}` };
        return Response.json({ ok: true, version: files.screens[id].version });
      }
      return Response.json({ ok: true });
    }
    if (url === '/api/workspace') {
      return Response.json({
        localMode: true,
        workspaceDir: 'C:/game',
        hasExistingProject: Boolean(files.project),
        project: files.project,
        draftSession: files.draftSession,
        overlay: { screens: Object.fromEntries(Object.entries(files.screens).map(([id, s]) => [id, s.spec])) },
        screenVersions: Object.fromEntries(Object.entries(files.screens).map(([id, s]) => [id, s.version])),
      });
    }
    return Response.json({ ok: true });
  });
  return server;
}

function memoryStore() {
  const jobs = new Map<string, JobRecord>();
  let queue: MakeQueueRecord | null = null;
  const store: JobStore = {
    loadJobs: async () => structuredClone([...jobs.values()]),
    saveJob: async (record) => void jobs.set(record.jobId, structuredClone(record)),
    deleteJob: async (jobId) => void jobs.delete(jobId),
    loadQueue: async () => structuredClone(queue),
    saveQueue: async (next) => void (queue = structuredClone(next)),
  };
  setJobStore(store);
  return { jobs, getQueue: () => queue };
}

/** A page as main.ts boots it, without anything drawn */
async function openPage() {
  const state = createAppState(await loadWorkspaceState());
  state.aiStatus = status();
  state.aiMode = 'cli';
  state.selectedCli = 'chat';
  const toasts: string[] = [];
  const context = {
    state,
    root: {},
    clock: { setDesignSystem() {}, triggerRecipe() {}, getState: () => ({}) },
    synth: {},
    render() {},
    syncClockFrameToDom() {},
    playSfx() {},
    showToast: (message: string) => void toasts.push((state.toastText = message)),
    recomputeAndPersist: () =>
      void fetch('/api/workspace', { method: 'POST', body: JSON.stringify({ project: state.project }) }),
  } as unknown as StudioContext;
  rememberJobInputs(context);
  return { context, state, toasts, ask: (command: Command) => runAgentCommand(context, { id: 'c', ...command } as AgentCommand) };
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 6000, interval: 10 });
const screen = (id: string) => ({ ok: true, screen: { id, name: id, category: 'custom', layer: 'menu', acts: [{ id: 'default', label: '기본' }], customHtml: `<p>${id}</p>`, customCss: '', customJs: '' } });

let server: ReturnType<typeof fakeServer>;
let store: ReturnType<typeof memoryStore>;

beforeEach(() => {
  vi.stubGlobal('window', {
    setTimeout: (run: () => void) => setTimeout(run, 5),
    clearTimeout: (timer: number) => clearTimeout(timer),
    location: { origin: 'http://127.0.0.1' },
  });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null });
  server = fakeServer();
  store = memoryStore();
});

afterEach(async () => {
  await cancelAiTask();
  await new Promise((next) => setTimeout(next, 30));
  vi.unstubAllGlobals();
});

describe('AI of the conversation', () => {
  const saved = { mode: 'local-engine', cliId: 'claude' } as const;
  const current = { mode: 'local-engine', cliId: 'claude' } as const;

  it('is taken over an older preference, but not over a choice made in this window', () => {
    expect(resolveAiChoice(status(), saved, current, false)).toEqual({ mode: 'cli', cliId: 'chat' });
    expect(resolveAiChoice(status(), saved, current, true)).toEqual({ mode: 'local-engine', cliId: 'chat' });
  });

  it('changes nothing for a page opened without one', () => {
    const alone = status({ agentAttached: false, clis: [{ id: 'codex', label: 'Codex', available: true }, { id: 'chat', label: '', available: false }] });
    expect(resolveAiChoice(alone, { mode: null, cliId: null }, current, false)).toEqual({ mode: 'cli', cliId: 'codex' });
    expect(resolveAiChoice(alone, saved, current, false).mode).toBe('local-engine');
    expect(resolveAiChoice(alone, { mode: 'mcp', cliId: 'chat' }, current, false).mode).toBe('cli');
    const none = status({ agentAttached: false, clis: [] });
    expect(resolveAiChoice(none, { mode: 'cli', cliId: 'chat' }, current, false).mode).toBe('local-engine');
  });
});

describe('commands of the conversation', () => {
  it('goes from drafts to tokens, answering as soon as the work starts', async () => {
    const page = await openPage();
    expect(await page.ask({ action: 'pick', draft: 1 })).toMatchObject({ ok: false });
    expect(await page.ask({ action: 'drafts', prompt: '우주 정거장 경영' })).toMatchObject({ ok: true });
    await until(() => expect(server.started()).toEqual(['drafts']));
    expect(await page.ask({ action: 'refine', note: '더 밝게' })).toMatchObject({ ok: false, message: expect.stringContaining('다른 작업이 진행 중입니다') });
    server.finish(0, { ok: true, drafts: ['a', 'b', 'c'].map(draft) });
    await until(() => expect(page.state.draftSession.drafts).toHaveLength(3));
    await until(() => expect(store.jobs.size).toBe(0));

    expect(await page.ask({ action: 'refine', note: '더 밝게', base: 2 })).toMatchObject({ ok: true });
    await until(() => expect(server.jobs.size).toBe(2));
    expect([...server.jobs.values()][1]!.payload).toMatchObject({ feedback: '더 밝게', round: 2, pinnedDrafts: [{ id: 'b' }] });
  });

  it('adds pictures to another round, once each and only when they can be read', async () => {
    const page = await openPage();
    const session = page.state.draftSession;
    session.prompt = '우주 정거장 경영';
    session.round = 1;
    session.drafts = ['a', 'b'].map(draft);
    const path = 'gdt-workspace/references/mine.png';
    session.references = [{ id: 'r1', name: 'mine.png', workspacePath: path, intent: 'color' }];

    expect(await page.ask({ action: 'refine', note: '이 느낌으로', references: ['other/x.png'] })).toMatchObject({ ok: false });
    expect(session.references).toHaveLength(1);
    expect(server.jobs.size).toBe(0);

    analyzeReferenceImageFile.mockResolvedValue({ dataUrl: '', extractedHexes: [], extractedOklch: [], luminance: 0.5 });
    const names = (count: number) => Array.from({ length: count }, (_, i) => `gdt-workspace/references/${i}.png`);
    expect(await page.ask({ action: 'refine', note: '이 느낌으로', references: names(4) })).toMatchObject({ ok: false });
    expect(session.references).toHaveLength(1);

    const references = [path, 'gdt-workspace/references/new.png', 'gdt-workspace/references/new.png'];
    expect(await page.ask({ action: 'refine', note: '이 느낌으로', references })).toMatchObject({ ok: true });
    await until(() => expect(server.jobs.size).toBe(1));
    const { payload } = [...server.jobs.values()][0]!;
    expect(payload.feedback).toBe('이 느낌으로');
    expect(payload.references.map((r: any) => [r.name, r.intent])).toEqual([['mine.png', 'color'], ['new.png', 'all']]);
  });

  it('names what exists when a screen or draft does not', async () => {
    const page = await openPage();
    await page.ask({ action: 'screens', add: [{ id: 'shop', name: '상점', summary: '아이템 구매' }] });
    expect(page.state.project.plannedScreens).toMatchObject([{ id: 'shop', name: '상점', notes: '아이템 구매' }]);
    expect((await page.ask({ action: 'make', screens: ['bag'] })).message).toContain('shop(상점)');
    expect(await page.ask({ action: 'revise', screen: 'shop', note: '크게' })).toMatchObject({ ok: false });
    expect(await page.ask({ action: 'screens', add: [{ id: '../x' }] })).toMatchObject({ ok: false });
    expect(page.state.screenPickerOpen).toBe(true);
  });
});

describe('several screens', () => {
  const add = ['one', 'two', 'three'].map((id) => ({ id }));

  it('makes them in turn; one that fails does not stop the rest', async () => {
    const page = await openPage();
    expect(await page.ask({ action: 'screens', add, make: true })).toMatchObject({ ok: true });
    await until(() => expect(server.started()).toEqual(['one']));
    expect(getMakeProgress()).toEqual({ position: 1, total: 3, remaining: 2 });
    server.finish(0, screen('one'));
    await until(() => expect(server.started()).toEqual(['one', 'two']));
    expect(page.state.registry.screens.one).toBeDefined();
    expect(page.state.activeScreenId).toBe('one');
    server.finish(1, { ok: false, error: '응답 없음' });
    await until(() => expect(server.started()).toEqual(['one', 'two', 'three']));
    server.finish(2, screen('three'));
    await until(() => expect(page.state.aiBusyLabel).toBeNull());
    expect(getScreenMakeStatus('two')).toEqual({ status: 'failed', error: '응답 없음' });
    expect(Object.keys(server.files.screens)).toEqual(['one', 'three']);
    expect(page.toasts.at(-1)).toContain('응답 없음');
    await until(() => expect(store.getQueue()).toBeNull());
  });

  it('stops the whole line on cancel and leaves the rest pending', async () => {
    const page = await openPage();
    await page.ask({ action: 'screens', add, make: true });
    await until(() => expect(server.started()).toEqual(['one']));
    await cancelAiTask();
    await until(() => expect(store.getQueue()).toBeNull());
    expect(server.started()).toEqual(['one']);
    expect(getPendingScreens(page.state.project, page.state.registry)).toHaveLength(3);
    expect(page.state.aiBusyLabel).toBeNull();
  });
});

describe('after a reload', () => {
  /** The stored records are what a fresh page finds; the old page is cancelled only to end it */
  async function reopen() {
    const jobs = structuredClone([...store.jobs.values()]);
    const queue = structuredClone(store.getQueue());
    await cancelAiTask();
    await until(() => expect([store.jobs.size, store.getQueue()]).toEqual([0, null]));
    for (const job of jobs) store.jobs.set(job.jobId, job);
    const page = await openPage();
    if (queue) await saveQueue(queue);
    return page;
  }

  it('applies drafts that finished meanwhile, once', async () => {
    const first = await openPage();
    await first.ask({ action: 'drafts', prompt: '낚시' });
    await until(() => expect(store.jobs.size).toBe(1));
    const page = await reopen();
    server.finish(0, { ok: true, drafts: ['a', 'b'].map(draft) });
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(server.jobs.size).toBe(1);
    expect(page.state.draftSession).toMatchObject({ round: 1, activeDraftId: 'a' });
    expect(store.jobs.size).toBe(0);
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(page.state.draftSession.round).toBe(1);
  });

  it('does not write the note of a round twice', async () => {
    const first = await openPage();
    await first.ask({ action: 'drafts', prompt: '낚시' });
    await until(() => expect(server.jobs.size).toBe(1));
    server.finish(0, { ok: true, drafts: ['a', 'b'].map(draft) });
    await until(() => expect(store.jobs.size + Number(Boolean(first.state.aiBusyLabel))).toBe(0));
    await first.ask({ action: 'refine', note: '더 어둡게' });
    await until(() => expect(store.jobs.size).toBe(1));
    const page = await reopen();
    server.finish(1, { ok: true, drafts: [draft('c')] });
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(page.state.draftSession.round).toBe(2);
    expect(page.state.draftSession.feedbackHistory.map((f) => f.note)).toEqual(['더 어둡게']);
  });

  it('goes on with the screens that were left', async () => {
    const first = await openPage();
    await first.ask({ action: 'screens', add: [{ id: 'one' }, { id: 'two' }], make: true });
    await until(() => expect([store.jobs.size, store.getQueue()?.current]).toEqual([1, 'one']));
    const page = await reopen();
    server.finish(0, screen('one'));
    const { finished } = await resumeAiWork(page.context, async () => {});
    await until(() => expect(server.started()).toEqual(['one', 'two']));
    server.finish(1, screen('two'));
    await finished;
    expect(Object.keys(server.files.screens)).toEqual(['one', 'two']);
    expect([store.jobs.size, store.getQueue()]).toEqual([0, null]);
  });

  it('says so when the server no longer knows the job', async () => {
    await openPage();
    store.jobs.set('gone', { jobId: 'gone', cliId: 'chat', task: 'drafts', workspaceDir: 'C:/game', startedAt: 1, inputs: { round: 1, prompt: '낚시' } });
    const page = await openPage();
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(page.toasts.at(-1)).toContain('이어받지 못했습니다');
    expect([store.jobs.size, page.state.aiBusyLabel]).toEqual([0, null]);
  });

  it('builds on the draft confirmed before the reload and keeps edits made since', async () => {
    const first = await openPage();
    const drafts = synthesizeConceptDrafts({ prompt: '낚시', references: [], pinnedDrafts: [], round: 1 })
      .map((d) => ({ ...d, previewHtml: `<b>${d.id}</b>`, previewCss: 'b{}' }));
    Object.assign(first.state.draftSession, { drafts, round: 1, prompt: '낚시' });
    server.files.draftSession = structuredClone(first.state.draftSession);
    expect(await first.ask({ action: 'pick', draft: 2 })).toMatchObject({ ok: true });
    await until(() => expect(store.jobs.size).toBe(1));

    const page = await reopen();
    const mine = { $type: 'number', $value: 0.5 } as never;
    page.state.project.tokenOverrides = { 'opacity.disabled': mine };
    page.state.draftSession.activeDraftId = drafts[0]!.id;
    server.finish(0, { ok: true, authoredDesign: { tokens: {}, parts: { html: '<i></i>', css: '' } } });
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(page.state.project.conceptStyleReference?.draftId).toBe(drafts[1]!.id);
    expect(page.state.project.authoredDesign?.parts.html).toBe('<i></i>');
    expect(page.state.project.tokenOverrides).toEqual({ 'opacity.disabled': mine });
    expect(page.state.draftSession.activeDraftId).toBe(drafts[0]!.id);
    // The page goes on to choosing screens by itself
    expect(page.state.stage).toBe(4);
    expect(page.state.screenPickerOpen).toBe(true);
  });
});

describe('sounds of the parts', { timeout: 20000 }, () => {
  const parts = { html: '<b></b>', css: 'b{}', js: 'old();' };
  const sounds = { script: 'sound()', items: [{ name: 'press', description: '누를 때', assetId: 'press' }] };
  const made = { ok: true, sounds, partsJs: "gdtPlaySound('press')", warnings: [] };

  async function start() {
    const page = await openPage();
    page.state.project.authoredDesign = { tokens: {}, parts: { ...parts } };
    page.state.pg.soundNote = '낮게';
    page.context.recomputeAndPersist();
    const running = runSoundTask(page.context);
    await until(() => expect(store.jobs.size).toBe(1));
    return { ...page, running };
  }

  it('are put on the project next to edits made during the run', async () => {
    const { state, running, toasts } = await start();
    expect(server.started()).toEqual(['sounds']);
    expect([...server.jobs.values()][0]!.payload).toMatchObject({ note: '낮게', project: { authoredDesign: { parts } } });
    const mine = { $type: 'number', $value: 0.5 } as never;
    state.project.tokenOverrides = { 'opacity.disabled': mine };
    server.finish(0, made);
    await running;
    expect(server.files.project.authoredDesign).toEqual({ tokens: {}, parts: { ...parts, js: made.partsJs }, sounds });
    expect(server.files.project.tokenOverrides).toEqual({ 'opacity.disabled': mine });
    expect([state.pg.soundNote, state.aiBusyLabel]).toEqual(['', null]);
    expect(toasts.at(-1)).toContain('소리 1개를 만들었습니다');
  });

  it('do not put their script over parts that were replaced meanwhile', async () => {
    const { state, running, toasts } = await start();
    const other = { html: '<i></i>', css: 'i{}', js: 'other();' };
    state.project.authoredDesign = { tokens: {}, parts: other };
    server.finish(0, made);
    await running;
    expect(state.project.authoredDesign).toEqual({ tokens: {}, parts: other, sounds });
    expect(toasts.at(-1)).toContain('부품에는 연결하지 않았습니다');
  });

  it('do not reach another project, and a failed run keeps the note', async () => {
    const { state, running } = await start();
    state.workspaceDir = 'C:/other';
    server.finish(0, made);
    await running;
    expect(state.project.authoredDesign).toEqual({ tokens: {}, parts });
    const again = runSoundTask({ ...(await openPage()).context, state } as StudioContext);
    await until(() => expect(server.jobs.size).toBe(2));
    server.finish(1, { ok: false, error: '응답 없음' });
    await again;
    expect([state.pg.soundNote, state.aiBusyLabel]).toEqual(['낮게', null]);
  });

  it('are applied after a reload', async () => {
    await start();
    const [record] = structuredClone([...store.jobs.values()]);
    await cancelAiTask();
    await until(() => expect(store.jobs.size).toBe(0));
    store.jobs.set(record!.jobId, record!);
    const page = await openPage();
    server.finish(0, made);
    await (await resumeAiWork(page.context, async () => {})).finished;
    expect(page.state.project.authoredDesign).toMatchObject({ parts: { js: made.partsJs }, sounds });
    expect([server.jobs.size, store.jobs.size, page.state.stage]).toEqual([1, 0, 3]);
  });
});

describe('tokens a screen brings along', () => {
  const ember = { $type: 'color', $value: { l: 0.6, c: 0.1, h: 30 } };
  const withTokens = { ...screen('one'), newTokens: { 'fx.ember': ember } };

  async function startOne() {
    const page = await openPage();
    await page.ask({ action: 'screens', add: [{ id: 'one' }], make: true });
    await until(() => expect(store.jobs.size).toBe(1));
    return page;
  }

  it('are saved with the screen, next to edits made during the run', async () => {
    const page = await startOne();
    expect([...server.jobs.values()][0]!.payload.project.projectName).toBe(page.state.project.projectName);
    const mine = { $type: 'number', $value: 0.5 } as never;
    page.state.project.tokenOverrides['opacity.disabled'] = mine;
    server.finish(0, withTokens);
    await until(() => expect(page.state.aiBusyLabel).toBeNull());
    expect(server.files.project.tokenOverrides).toMatchObject({ 'opacity.disabled': mine, 'fx.ember': ember });
    expect(page.state.ds.tokens['fx.ember']).toBeDefined();
    expect(server.files.screens.one).toBeDefined();
  });

  it('stay when the screen itself is refused', async () => {
    const page = await startOne();
    server.files.screens.one = { spec: { ...screen('one').screen, customHtml: '<p>밖</p>' }, version: 'outside' };
    server.finish(0, withTokens);
    await until(() => expect(page.state.aiBusyLabel).toBeNull());
    expect(server.files.screens.one.version).toBe('outside');
    expect(page.state.registry.screens.one?.customHtml).toBe('<p>밖</p>');
    expect(server.files.project.tokenOverrides['fx.ember']).toEqual(ember);
    expect(page.state.project.tokenOverrides['fx.ember']).toEqual(ember);
  });

  it('are not laid over a later edit when a reload finds the same job again', async () => {
    const page = await startOne();
    const [record] = structuredClone([...store.jobs.values()]);
    server.finish(0, withTokens);
    await until(() => expect([store.jobs.size, page.state.aiBusyLabel]).toEqual([0, null]));
    const edited = { ...ember, $value: { l: 0.2, c: 0.1, h: 30 } };
    server.files.project.tokenOverrides['fx.ember'] = edited;
    const { version } = server.files.screens.one;
    store.jobs.set(record!.jobId, record!);
    const again = await openPage();
    await (await resumeAiWork(again.context, async () => {})).finished;
    expect(server.files.project.tokenOverrides['fx.ember']).toEqual(edited);
    expect(server.files.screens.one.version).toBe(version);
    expect(store.jobs.size).toBe(0);
  });

  it('do not reach another project opened during the run', async () => {
    const page = await startOne();
    page.state.workspaceDir = 'C:/other';
    server.finish(0, withTokens);
    await until(() => expect(page.state.aiBusyLabel).toBeNull());
    expect(server.files.screens.one).toBeUndefined();
    expect(page.state.project.tokenOverrides).not.toHaveProperty(['fx.ember']);
  });
});

describe('two windows', () => {
  it('leaves the work to the window that started it until that one closes', async () => {
    let otherCloses!: () => void;
    let held: Promise<unknown> = new Promise<void>((done) => (otherCloses = done));
    let isHeld = true;
    void held.then(() => (isHeld = false));
    vi.stubGlobal('navigator', {
      locks: {
        request: async (_name: string, options: LockOptions, run: (lock: unknown) => unknown) => {
          if (options.ifAvailable && isHeld) return run(null);
          await held;
          isHeld = true;
          held = Promise.resolve(run({})).then(() => (isHeld = false));
          await held;
        },
      },
    });
    expect(await claimAiWork()).toBe(false);
    const page = await openPage();
    expect(await page.ask({ action: 'drafts', prompt: '낚시' })).toMatchObject({ ok: false, message: expect.stringContaining('다른 창') });
    expect(server.jobs.size).toBe(0);
    const turn = waitForAiWork();
    expect(await isAiWorkElsewhere()).toBe(true);
    otherCloses();
    expect(await turn).toBe(true);
    expect(await isAiWorkElsewhere()).toBe(false);
    releaseAiWork();
  });
});
