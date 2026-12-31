/**
 * @gdt/studio — The live connection to open studio pages (server-sent events), and commands for one of them.
 *
 * Owns: the open connections, which page is the latest, commands waiting for their answer.
 * Must not know: what an event or a command means.
 */
const { randomUUID } = require('node:crypto');

const KEEP_ALIVE_MS = 15000;
const PAGE_WAIT_MS = 60000;
const ANSWER_WAIT_MS = 30000;

const NO_PAGE = '열려 있는 스튜디오 페이지가 없습니다. 브라우저에서 스튜디오 주소를 연 뒤 다시 실행해 주세요.';
const NO_ANSWER = '스튜디오 페이지가 답하지 않습니다. 페이지를 새로고침한 뒤 다시 실행해 주세요.';
const PAGE_CLOSED = '스튜디오 페이지가 답하기 전에 닫히거나 새로고침되었습니다. 요청이 시작되었는지 페이지에서 확인해 주세요.';

function createPageChannel({ pageWaitMs = PAGE_WAIT_MS, answerWaitMs = ANSWER_WAIT_MS } = {}) {
  /** In order of connection; the last one is the page the user opened most recently */
  const pages = new Set();
  /** Called with each new page */
  const pageWaiters = new Set();
  /** command id -> { page, settle } */
  const pending = new Map();

  const send = (page, event, data) => page.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  function connect(req, res) {
    req.setTimeout(0);
    res.setTimeout(0);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    send(res, 'connected', { ok: true });
    pages.add(res);
    const keepAlive = setInterval(() => res.write(': keepalive\n\n'), KEEP_ALIVE_MS);
    res.on('close', () => {
      clearInterval(keepAlive);
      pages.delete(res);
      for (const { page, settle } of [...pending.values()]) {
        if (page === res) settle({ ok: false, message: PAGE_CLOSED });
      }
    });
    for (const notify of [...pageWaiters]) notify(res);
  }

  function latestPage() {
    if (pages.size > 0) return Promise.resolve([...pages].at(-1));
    return new Promise((done) => {
      const settle = (page) => {
        clearTimeout(timer);
        pageWaiters.delete(settle);
        done(page);
      };
      const timer = setTimeout(() => settle(null), pageWaitMs);
      pageWaiters.add(settle);
    });
  }

  /** @returns {Promise<{ ok: boolean, message: string }>} the page's answer, or why there is none */
  async function sendCommand(command) {
    const page = await latestPage();
    if (!page) return { ok: false, message: NO_PAGE };
    const id = randomUUID();
    return new Promise((done) => {
      const settle = (answer) => {
        clearTimeout(timer);
        pending.delete(id);
        done(answer);
      };
      const timer = setTimeout(() => settle({ ok: false, message: NO_ANSWER }), answerWaitMs);
      pending.set(id, { page, settle });
      send(page, 'agent-command', { ...command, id });
    });
  }

  return {
    connect,
    sendCommand,
    broadcast(event, data) {
      for (const page of pages) send(page, event, data);
    },
    /** @returns {boolean} false when nobody waits for this command any more */
    answerCommand({ id, ok, message }) {
      const waiting = pending.get(id);
      waiting?.settle({ ok: Boolean(ok), message: String(message ?? '') });
      return Boolean(waiting);
    },
    pageCount: () => pages.size,
    close() {
      for (const settle of [...pageWaiters]) settle(null);
      for (const page of [...pages]) page.end();
    },
  };
}

module.exports = { createPageChannel };
