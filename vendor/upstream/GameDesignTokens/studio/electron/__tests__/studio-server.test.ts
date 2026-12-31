import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Json = Record<string, unknown>;
interface Studio {
  handle: (req: IncomingMessage, res: ServerResponse) => boolean;
  openWorkspace: (dir: string) => void;
  close: () => void;
}
const require = createRequire(import.meta.url);
const { createStudioServer } = require('../studio-server.cjs') as { createStudioServer: (options: Json) => Studio };
const { createChatAgent } = require('../chat-agent.cjs') as { createChatAgent: (options: Json) => Json };
const { createPageChannel } = require('../page-channel.cjs') as {
  createPageChannel: (options: Json) => { sendCommand: (command: Json) => Promise<{ ok: boolean; message: string }> };
};
const { setMockupsLoader } = require('../workspace-files.cjs') as { setMockupsLoader: (load: () => unknown) => void };

let root: string;
let studio: Studio;
let server: Server;
let base: string;
const onStopRequest = vi.fn();

async function start(options: Json = {}) {
  studio = createStudioServer({
    host: 'browser',
    getWorkspaceDir: () => join(root, 'project'),
    distDir: join(root, 'dist'),
    getMcpSetup: () => ({ workspaceName: 'x' }),
    chatAgent: createChatAgent({ newsSettleMs: 20 }),
    onStopRequest,
    ...options,
  });
  studio.openWorkspace(join(root, 'project'));
  server = createServer((req, res) => {
    if (!studio.handle(req, res)) res.writeHead(418).end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Not fetch, which does not let a test choose Host and Origin */
function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; text: string; json: Json }>((done, fail) => {
    const req = request(base + path, { method, headers, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        done({ status: res.statusCode ?? 0, text, json: text.startsWith('{') ? (JSON.parse(text) as Json) : {} });
      });
    });
    req.on('error', fail);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** An open studio page */
async function openPage() {
  const events: { event: string; data: Json }[] = [];
  const abort = new AbortController();
  const res = await fetch(`${base}/api/events`, { signal: abort.signal });
  void (async () => {
    let text = '';
    for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
      const parts = (text + chunk).split('\n\n');
      text = parts.pop()!;
      for (const part of parts) {
        const match = /^event: (.*)\ndata: (.*)$/.exec(part);
        if (match) events.push({ event: match[1]!, data: JSON.parse(match[2]!) as Json });
      }
    }
  })().catch(() => {});
  const find = (event: string) => events.find((entry) => entry.event === event)?.data;
  return { find, close: () => abort.abort(), waitFor: (event: string) => vi.waitFor(() => find(event) ?? expect.fail(event), 3000) };
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'gdt-server-test-'));
  mkdirSync(join(root, 'project'));
  mkdirSync(join(root, 'dist'));
  writeFileSync(join(root, 'dist/index.html'), '<title>studio</title>');
  setMockupsLoader(() => ({
    readScreens: () => ({ screens: {}, versions: {}, problems: [] }),
    screensSignature: () => '',
    refreshScreens: () => ({ problems: [] }),
  }));
  onStopRequest.mockClear();
  await start();
});
afterEach(() => {
  studio.close();
  server.closeAllConnections();
  server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('studio server', () => {
  it('refuses other hosts and origins on every API route', async () => {
    const { host } = new URL(base);
    for (const path of ['/api/workspace', '/api/events', '/api/ai/status', '/api/references/a.png', '/api/agent/next', '/api/none']) {
      expect((await call('GET', path, undefined, { Host: 'evil.example' })).status, path).toBe(403);
      for (const Origin of ['http://evil.example', 'null', `https://${host}`]) {
        expect((await call('GET', path, undefined, { Origin })).status, `${path} ${Origin}`).toBe(403);
      }
    }
    expect((await call('POST', '/api/workspace', { project: {} }, { Origin: 'null' })).status).toBe(403);
    expect(existsSync(join(root, 'project/gdt.project.json'))).toBe(false);
    expect((await call('GET', '/api/workspace', undefined, { Origin: base })).status).toBe(200);
  });

  it('saves and reads a project in an empty folder', async () => {
    expect((await call('GET', '/api/workspace')).json).toMatchObject({ hasExistingProject: false, project: null });
    // Longer than one network chunk, so letters get split between chunks
    const project = { projectName: '새벽 항로 '.repeat(30000) };
    const upload = { fileName: 'a b.png', dataBase64: Buffer.from('png').toString('base64') };
    const saved = await call('POST', '/api/workspace', { project, draftSession: { version: 1 }, referenceUpload: upload });
    expect(saved.json).toMatchObject({ ok: true, previewUrl: '/api/references/a_b.png', screenRefresh: { problems: [] } });
    expect(JSON.parse(readFileSync(join(root, 'project/gdt.project.json'), 'utf8'))).toEqual(project);
    expect((await call('GET', '/api/workspace')).json).toMatchObject({ hasExistingProject: true, project, draftSession: { version: 1 } });
    expect((await call('GET', '/api/references/a_b.png')).text).toBe('png');
    expect((await call('GET', '/api/references/..%2f..%2fgdt.project.json')).status).toBe(404);
  });

  it('serves the built page, and leaves it to the dev server without one', async () => {
    expect((await call('GET', '/')).text).toContain('studio');
    expect((await call('GET', '/%2e%2e/%2e%2e/secret')).text).toContain('studio');
    studio.close();
    server.close();
    await start({ host: 'dev', distDir: null, chatAgent: null });
    expect((await call('GET', '/')).status).toBe(418);
    expect((await call('GET', '/api/agent/next')).status).toBe(404);
    expect((await call('GET', '/api/ai/status')).json).toMatchObject({ host: 'dev', agentAttached: false });
  });

  it('attaches the agent, reports a finished job to it, and has nothing in hand', async () => {
    const page = await openPage();
    expect((await call('GET', '/api/agent/next?wait=0')).json).toMatchObject({ work: null, news: null, pages: 1 });
    await page.waitFor('agent-attached');
    expect((await call('GET', '/api/ai/status')).json).toMatchObject({ host: 'browser', agentAttached: true });
    expect(await call('POST', '/api/agent/done', { ok: true })).toMatchObject({ status: 409, json: { ok: false } });

    const task = { cliId: 'none', task: 'screen-mockup', payload: { screenPlan: { id: 'shop', name: '상점' } } };
    expect((await call('POST', '/api/ai/start', task)).status).toBe(202);
    await page.waitFor('ai-job-done');
    const { news } = (await call('GET', '/api/agent/next?wait=3000')).json;
    expect(news).toMatchObject([{ task: 'screen-mockup', ok: false, screen: { id: 'shop', name: '상점' } }]);
    page.close();
  });

  it('takes several finished ids at once, and asks for ids when it is not clear which is meant', async () => {
    studio.close();
    server.close();
    const agent = createChatAgent({}) as { run: (work: Json) => Promise<Json>; cancel: () => number };
    await start({ chatAgent: agent });
    const runs = [1, 2, 3].map((n) => agent.run({ prompt: `brief ${n}`, cwd: '/w', jobId: 'a' }));
    const work = (await call('GET', '/api/agent/next?wait=0')).json.work as { id: string; prompt: string }[];
    expect(work.map((piece) => piece.prompt)).toEqual(['brief 1', 'brief 2', 'brief 3']);
    const [first, second, third] = work.map((piece) => piece.id);

    const unclear = await call('POST', '/api/agent/done', { ids: [], ok: true });
    expect(unclear).toMatchObject({ status: 409, json: { finished: [], message: expect.stringContaining(third!) } });
    expect(await call('POST', '/api/agent/done', { ids: [first, second], ok: true })).toMatchObject({ status: 200, json: { finished: [first, second] } });
    expect(await Promise.all([runs[0], runs[1]])).toEqual([{ ok: true }, { ok: true }]);
    const partly = await call('POST', '/api/agent/done', { ids: [first, third], ok: false, error: '못 함' });
    expect(partly).toMatchObject({ status: 409, json: { finished: [third], message: expect.stringContaining(first!) } });
    expect(await runs[2]).toEqual({ ok: false, error: '못 함' });
  });

  it('sends a command to the newest page only and returns its answer', async () => {
    const older = await openPage();
    const newest = await openPage();
    const answer = call('POST', '/api/agent/command', { action: 'pick', draft: 2 });
    const command = await newest.waitFor('agent-command');
    expect(command).toMatchObject({ action: 'pick', draft: 2 });
    await call('POST', '/api/agent/command-result', { id: command.id, ok: true, message: '확정' }, { Origin: base });
    expect((await answer).json).toEqual({ ok: true, message: '확정' });
    expect(older.find('agent-command')).toBeUndefined();

    const unanswered = call('POST', '/api/agent/command', { action: 'show', stage: 1 });
    await vi.waitFor(() => expect(newest.find('agent-command')).toBeDefined());
    await new Promise((done) => setTimeout(done, 100));
    newest.close();
    expect((await unanswered).json).toMatchObject({ ok: false });
    older.close();
  });

  it('holds a command until a page opens', async () => {
    const answer = call('POST', '/api/agent/command', { action: 'show', stage: 1 });
    await new Promise((done) => setTimeout(done, 50));
    const page = await openPage();
    const { id } = await page.waitFor('agent-command');
    await call('POST', '/api/agent/command-result', { id, ok: true, message: '' });
    expect((await answer).json).toMatchObject({ ok: true });
    page.close();
    expect(await createPageChannel({ pageWaitMs: 10 }).sendCommand({ action: 'show' })).toMatchObject({
      ok: false,
      message: expect.stringContaining('열려 있는 스튜디오 페이지가 없습니다'),
    });
  });

  it('passes on a request to stop', async () => {
    expect((await call('POST', '/api/agent/stop', {})).json).toEqual({ ok: true });
    expect(onStopRequest).toHaveBeenCalledOnce();
  });
});
