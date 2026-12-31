/**
 * @gdt/studio — HTTP side of the chat agent: /api/agent/*. Called by the `gdt` command, and by the page for answers.
 *
 * Owns: the request and reply shapes.
 * Must not know: how work gets in line, what a command does on the page.
 */
const { readBody, sendJson } = require('./http-reply.cjs');

const MAX_WAIT_MS = 10 * 60 * 1000;
const NOTHING_IN_HAND =
  '지금 맡고 있는 작업이 아닙니다. 이미 끝났거나, 사용자가 취소했거나, 스튜디오가 다시 켜졌을 수 있습니다.';

/** @param taskOf (jobId) => the task name of a job */
function createAgentRoutes({ agent, channel, getWorkspaceDir, taskOf, onStopRequest }) {
  const routes = {
    'GET info': (_req, res) =>
      sendJson(res, 200, {
        ok: true,
        workspaceDir: getWorkspaceDir(),
        pid: process.pid,
        pages: channel.pageCount(),
        agentAttached: agent.isAttached(),
      }),
    'GET next': async (_req, res, url) => {
      const gone = new AbortController();
      // Nothing is handed out to a caller that was killed while it waited
      res.on('close', () => gone.abort());
      const wait = Math.min(MAX_WAIT_MS, Math.max(0, Number(url.searchParams.get('wait')) || 0));
      const { work, news } = await agent.next(wait, { signal: gone.signal });
      sendJson(res, 200, {
        ok: true,
        work: work && work.map((piece) => ({ ...piece, task: taskOf(piece.jobId) })),
        news,
        pages: channel.pageCount(),
      });
    },
    'POST done': async (req, res) => {
      const { ids = [], ok, error } = JSON.parse(await readBody(req));
      agent.attach();
      const inHand = agent.inHand();
      if (ids.length === 0 && inHand.length > 1) {
        const message = `맡고 있는 일이 여러 개입니다. 끝난 일의 id를 적어 주세요: ${inHand.join(' ')}`;
        return sendJson(res, 409, { ok: false, message, finished: [] });
      }
      const named = ids.length > 0 ? [...new Set(ids)] : inHand;
      const finished = named.filter((id) => agent.finish({ id, ok, error }));
      const unknown = named.filter((id) => !finished.includes(id));
      const isDone = finished.length > 0 && unknown.length === 0;
      const message = isDone ? '' : [unknown.join(' '), NOTHING_IN_HAND].filter(Boolean).join(': ');
      sendJson(res, isDone ? 200 : 409, { ok: isDone, message, finished });
    },
    'POST command': async (req, res) => {
      const command = JSON.parse(await readBody(req));
      agent.attach();
      sendJson(res, 200, await channel.sendCommand(command));
    },
    'POST command-result': async (req, res) => {
      sendJson(res, 200, { ok: channel.answerCommand(JSON.parse(await readBody(req))) });
    },
    'POST stop': (_req, res) => {
      sendJson(res, 200, { ok: true });
      onStopRequest?.();
    },
  };
  /** @returns the handler for this request, or undefined */
  return (method, name) => routes[`${method} ${name}`];
}

module.exports = { createAgentRoutes };
