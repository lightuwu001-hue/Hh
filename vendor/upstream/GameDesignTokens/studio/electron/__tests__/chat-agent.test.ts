import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

interface Work {
  id: string;
  prompt: string;
  dir: string;
  stage: string;
  images: string[];
  again: boolean;
}
interface Result {
  ok: boolean;
  error?: string;
  canceled?: boolean;
  rawText?: string;
}
interface Agent {
  run: (work: Record<string, unknown>) => Promise<Result>;
  next: (waitMs?: number, options?: { signal?: AbortSignal }) => Promise<{ work: Work[] | null; news: { key: string }[] | null }>;
  inHand: () => string[];
  finish: (answer: { id: string; ok: boolean; error?: string }) => boolean;
  cancel: (jobId?: string | null) => number;
  isWaiting: (jobId: string) => boolean;
  isAttached: () => boolean;
  isListening: () => boolean;
  jobStarted: (jobId: string) => void;
  jobFinished: (jobId: string, outcome: { key: string }) => void;
}
const require = createRequire(import.meta.url);
const { createChatAgent, runWithChatAgent } = require('../chat-agent.cjs') as {
  createChatAgent: (options?: { newsSettleMs?: number }) => Agent;
  runWithChatAgent: (agent: Agent, work: Record<string, unknown>) => Promise<Result>;
};

const piece = (jobId: string) => ({ prompt: `brief ${jobId}`, cwd: '/w', jobId, stage: 'create' });
let agent: Agent;
/** The only piece handed out */
const nextOne = async () => {
  const { work } = await agent.next();
  expect(work).toHaveLength(1);
  return work![0]!;
};
beforeEach(() => {
  agent = createChatAgent({ newsSettleMs: 40 });
});

describe('chat agent line', () => {
  it('hands work out in order and again until it is finished', async () => {
    const first = agent.run(piece('a'));
    const second = agent.run(piece('b'));
    expect(agent.isWaiting('a')).toBe(true);
    const work = await nextOne();
    expect(work).toMatchObject({ prompt: 'brief a', again: false });
    expect(agent.isWaiting('a')).toBe(false);
    expect(await nextOne()).toMatchObject({ id: work.id, again: true });

    expect(agent.finish({ id: work.id, ok: true })).toBe(true);
    expect(await first).toEqual({ ok: true });
    // A repeated `done` must not finish the next piece
    const next = await nextOne();
    expect(next.prompt).toBe('brief b');
    expect(agent.finish({ id: work.id, ok: true })).toBe(false);
    expect(agent.finish({ id: next.id, ok: false, error: '못 함' })).toBe(true);
    expect(await second).toEqual({ ok: false, error: '못 함' });
  });

  it('hands out together what one job has in line, also to a caller that already waits', async () => {
    const waiting = agent.next(5000);
    const runs = [agent.run(piece('a')), agent.run(piece('a')), agent.run(piece('b')), agent.run(piece('a'))];
    const { work } = await waiting;
    expect(work!.map((w) => [w.prompt, w.again])).toEqual(Array(3).fill(['brief a', false]));
    expect(agent.inHand()).toEqual(work!.map((w) => w.id));

    expect(agent.finish({ id: work![1]!.id, ok: true })).toBe(true);
    expect(await runs[1]).toEqual({ ok: true });
    const left = (await agent.next()).work!;
    expect(left.map((w) => [w.id, w.again])).toEqual([[work![0]!.id, true], [work![2]!.id, true]]);
    expect(agent.cancel('a')).toBe(2);
    expect(await Promise.all([runs[0], runs[3]])).toMatchObject([{ canceled: true }, { canceled: true }]);
    expect((await nextOne()).prompt).toBe('brief b');
  });

  it('keeps work for the next caller when the waiting one is gone', async () => {
    const gone = new AbortController();
    const waiting = agent.next(5000, { signal: gone.signal });
    expect(agent.isListening()).toBe(true);
    gone.abort();
    expect(await waiting).toEqual({ work: null, news: null });
    void agent.run(piece('a'));
    expect(agent.isWaiting('a')).toBe(true);
    expect(await nextOne()).toMatchObject({ again: false });
  });

  it('wakes a waiting caller, and times out with nothing', async () => {
    expect(agent.isAttached()).toBe(false);
    expect(await agent.next(10)).toEqual({ work: null, news: null });
    expect(agent.isAttached()).toBe(true);
    const waiting = agent.next(5000);
    void agent.run(piece('a'));
    expect((await waiting).work?.[0]?.prompt).toBe('brief a');
  });

  it('cancels one job, in hand or not, and leaves the others', async () => {
    const a = agent.run(piece('a'));
    void agent.run(piece('b'));
    const work = await nextOne();
    expect(agent.cancel('a')).toBe(1);
    expect(await a).toMatchObject({ ok: false, canceled: true });
    expect(agent.finish({ id: work.id, ok: true })).toBe(false);
    // Nothing is in hand now: the other piece has not been handed out yet
    expect(agent.inHand()).toEqual([]);
    expect((await nextOne()).prompt).toBe('brief b');
    expect(agent.cancel()).toBe(1);
  });

  it('tells what finished only when no other job follows', async () => {
    agent.jobStarted('1');
    agent.jobFinished('1', { key: 'screen:shop' });
    expect((await agent.next(10)).news).toBeNull();
    agent.jobStarted('2');
    expect((await agent.next(80)).news).toBeNull();
    agent.jobFinished('2', { key: 'screen:map' });
    expect((await agent.next(1000)).news).toEqual([{ key: 'screen:shop' }, { key: 'screen:map' }]);
    expect((await agent.next(80)).news).toBeNull();
  });
});

describe('work of ai-bridge for the chat agent', () => {
  it('takes the answer although a shell still stands in the folder', async () => {
    const workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-agent-'));
    const running = runWithChatAgent(agent, { prompt: 'p', workspaceDir, jobId: 'a' });
    const { id, dir } = (await agent.next()).work![0]!;
    writeFileSync(join(dir, 'answer.txt'), '답');
    const shell = spawn(process.execPath, ['-e', 'console.log(1);setInterval(()=>{},1000)'], { cwd: dir });
    try {
      await new Promise((ready) => shell.stdout.once('data', ready));
      agent.finish({ id, ok: true });
      expect(await running).toMatchObject({ ok: true, rawText: '답' });
    } finally {
      const gone = new Promise((done) => shell.once('exit', done));
      shell.kill();
      await gone;
      rmSync(workspaceDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('uses the prepared folder, or a folder in the project whose answer file comes back as text', async () => {
    const workspaceDir = mkdtempSync(join(tmpdir(), 'gdt-chat-test-'));
    try {
      const inFolder = runWithChatAgent(agent, { prompt: 'p', workspaceDir, agentDir: workspaceDir, jobId: 'a', stage: 'review' });
      const prepared = await nextOne();
      expect(prepared).toMatchObject({ dir: workspaceDir, stage: 'review', prompt: 'p' });
      expect(readFileSync(join(workspaceDir, 'BRIEF.md'), 'utf8')).toBe('p');
      agent.finish({ id: prepared.id, ok: true });
      expect(await inFolder).toMatchObject({ ok: true });
      expect(existsSync(workspaceDir)).toBe(true);

      const asText = runWithChatAgent(agent, { prompt: 'p', workspaceDir, jobId: 'b' });
      const { id, dir } = await nextOne();
      expect(dir.startsWith(join(workspaceDir, 'gdt-workspace', '.work') + sep)).toBe(true);
      writeFileSync(join(dir, 'answer.txt'), '답');
      agent.finish({ id, ok: true });
      expect(await asText).toMatchObject({ ok: true, rawText: '답' });
      expect(existsSync(dir)).toBe(false);
    } finally {
      rmSync(workspaceDir, { recursive: true, force: true });
    }
  });
});
