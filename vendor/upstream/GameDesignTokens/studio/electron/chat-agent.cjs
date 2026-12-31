/**
 * @gdt/studio — The AI of the user's own conversation as one more AI the studio can use.
 * It cannot be started like a CLI, so work waits in line here until that AI asks for it (`gdt next`).
 *
 * Owns: the line of work, what has finished since the AI last asked.
 * Must not know: HTTP, what the work is about, how a page looks.
 */
const { randomBytes } = require('node:crypto');
const { mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { readText, writeText } = require('./agent-folder.cjs');

const CHAT_CLI = { id: 'chat', label: '대화 중인 AI' };
const WAITING_LABEL =
  '대화 중인 AI가 받기를 기다리는 중입니다. 반응이 없으면 대화창에 "계속"이라고 입력해 주세요.';
/** The page starts the next screen of a list a moment after the previous one; only then is a list finished */
const NEWS_SETTLE_MS = 4000;
const HEARTBEAT_MS = 5000;

function createChatAgent({ newsSettleMs = NEWS_SETTLE_MS } = {}) {
  /** Oldest first. An item stays in line until it is finished, so an agent that was killed gets it again. */
  const line = [];
  const waiters = new Set();
  const runningJobs = new Set();
  /** job key -> its outcome, not yet told to the agent */
  const news = new Map();
  let newsReady = false;
  let newsTimer = null;
  let attached = false;
  let onAttach = () => {};

  const wake = () => {
    for (const check of [...waiters]) check();
  };

  const settle = (item, result) => {
    line.splice(line.indexOf(item), 1);
    item.resolve(result);
  };

  function handOut(item) {
    const again = item.taken;
    item.taken = true;
    if (!again) item.onTaken?.();
    const { id, jobId, stage, prompt, cwd, imagePaths } = item;
    return { id, jobId, stage, prompt, dir: cwd, images: imagePaths, again };
  }

  /** Everything the oldest job has in line: a job puts pieces in line together only when they do not need each other */
  function take() {
    if (line.length > 0) {
      const { jobId } = line[0];
      return { work: line.filter((item) => item.jobId === jobId).map(handOut), news: null };
    }
    if (!newsReady) return null;
    const finished = [...news.values()];
    news.clear();
    newsReady = false;
    return { work: null, news: finished };
  }

  return {
    /** Puts one piece of work in line. There is no time limit: the user decides when to go on or cancel. */
    run({ prompt, cwd, imagePaths = [], jobId = null, stage = 'create', onTaken }) {
      return new Promise((resolveRun) => {
        const id = `w-${randomBytes(3).toString('hex')}`;
        line.push({ id, prompt, cwd, imagePaths, jobId, stage, onTaken, taken: false, resolve: resolveRun });
        // After the caller's turn, so that pieces put in line together are handed out together
        queueMicrotask(wake);
      });
    },
    /**
     * @param signal aborted when the caller is gone, so that nothing is handed to nobody
     * @returns {Promise<{ work: object[] | null, news: object[] | null }>}
     */
    next(waitMs = 0, { signal } = {}) {
      this.attach();
      return new Promise((done) => {
        const finish = (found) => {
          clearTimeout(timer);
          waiters.delete(check);
          signal?.removeEventListener('abort', giveUp);
          done(found);
        };
        const check = () => {
          const found = take();
          if (found) finish(found);
        };
        const giveUp = () => finish({ work: null, news: null });
        const timer = setTimeout(giveUp, waitMs);
        if (signal?.aborted) return giveUp();
        signal?.addEventListener('abort', giveUp);
        waiters.add(check);
        check();
      });
    },
    /** @returns {string[]} the ids of the work that was handed out and is not finished */
    inHand: () => line.filter((item) => item.taken).map((item) => item.id),
    /** @returns {boolean} false when there is no such work in hand */
    finish({ id, ok, error }) {
      const item = line.find((entry) => entry.taken && entry.id === id);
      if (!item) return false;
      settle(item, ok ? { ok: true } : { ok: false, error: error || '대화 중인 AI가 작업을 마치지 못했습니다.' });
      return true;
    },
    /** @returns {number} how many pieces of work were dropped */
    cancel(jobId = null) {
      const dropped = line.filter((item) => !jobId || item.jobId === jobId);
      for (const item of dropped) settle(item, { ok: false, canceled: true, error: '사용자가 AI 작업을 취소했습니다.' });
      return dropped.length;
    },
    /** True while work of this job is in line and nobody has taken it */
    isWaiting: (jobId) => line.some((item) => item.jobId === jobId && !item.taken),
    jobStarted(jobId) {
      runningJobs.add(jobId);
      newsReady = false;
      clearTimeout(newsTimer);
    },
    /** @param outcome { key, ... } told to the agent once no other job follows */
    jobFinished(jobId, outcome) {
      runningJobs.delete(jobId);
      news.delete(outcome.key);
      news.set(outcome.key, outcome);
      if (runningJobs.size > 0) return;
      clearTimeout(newsTimer);
      newsTimer = setTimeout(() => {
        newsReady = true;
        wake();
      }, newsSettleMs);
      newsTimer.unref();
    },
    attach() {
      if (attached) return;
      attached = true;
      onAttach();
    },
    onAttach(listener) {
      onAttach = listener;
    },
    isAttached: () => attached,
    isListening: () => waiters.size > 0,
  };
}

/** Work folders of the chat agent. A chat app may be allowed to reach the project folder only. */
function chatWorkRoot(workspaceDir) {
  const dir = resolve(workspaceDir, 'gdt-workspace', '.work');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * The chat agent's side of ai-bridge's spawnCliCommand, with the same result shape.
 * @param agentDir prepared folder. Without it the task expects the answer as text, which then comes back in a file.
 */
async function runWithChatAgent(agent, { prompt, workspaceDir, imagePaths = [], agentDir, jobId, stage, onProgress }) {
  const cwd = agentDir || mkdtempSync(join(chatWorkRoot(workspaceDir), 'gdt-answer-'));
  const fullPrompt = agentDir ? prompt : `${prompt}\n\nSave the whole answer in answer.txt in this folder.`;
  // The terminal of a chat app can cut long output short, so the brief is in the folder as well
  writeText(join(cwd, 'BRIEF.md'), fullPrompt);
  const startedAt = Date.now();
  const report = () => onProgress?.({ elapsedMs: Date.now() - startedAt });
  const running = agent.run({ prompt: fullPrompt, cwd, imagePaths, jobId, stage, onTaken: report });
  report();
  const heartbeat = setInterval(report, HEARTBEAT_MS);
  const result = await running;
  clearInterval(heartbeat);
  const durationMs = Date.now() - startedAt;
  if (agentDir) return { ...result, durationMs };
  const rawText = readText(join(cwd, 'answer.txt'));
  try {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (err) {
    // Windows keeps a folder that a shell of the agent still stands in. The answer is read, and the next start clears it
    console.warn(`[gdt] 작업 폴더를 지우지 못했습니다: ${cwd} (${err.message})`);
  }
  return { ...result, rawText, durationMs };
}

module.exports = { CHAT_CLI, WAITING_LABEL, chatWorkRoot, createChatAgent, runWithChatAgent };
