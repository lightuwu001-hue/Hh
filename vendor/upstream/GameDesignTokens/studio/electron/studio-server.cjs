/**
 * @gdt/studio — The local API of the studio, shared by every host: the desktop app, the Vite dev server
 * and the browser host that `gdt studio` starts.
 *
 * Owns: who may call the API, the AI job routes, the built page, watching the open workspace.
 * Must not know: Electron, Vite, ports, how an AI is run.
 */
const { existsSync, readFileSync, statSync } = require('node:fs');
const { extname, join, normalize } = require('node:path');
const aiBridge = require('./ai-bridge.cjs');
const { setScreenReader } = require('./asset-files.cjs');
const { handleAssetRequest } = require('./asset-store.cjs');
const { createAgentRoutes } = require('./agent-routes.cjs');
const { serveFeedbackPicture } = require('./feedback-capture.cjs');
const { readBody, sendJson } = require('./http-reply.cjs');
const { createPageChannel } = require('./page-channel.cjs');
const { readScreens, refreshWorkspaceScreens, screensSignature } = require('./workspace-files.cjs');
const { handleWorkspace, serveReference } = require('./workspace-routes.cjs');
const { watchWorkspace } = require('./workspace-watch.cjs');

setScreenReader(readScreens);

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const UPDATE_SETTLE_MS = 65;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** Other sites, and the sandboxed mockup (`Origin: null`), must not reach the project */
function isOwnPage(req) {
  const host = String(req.headers.host ?? '').toLowerCase();
  const { origin, 'sec-fetch-site': site } = req.headers;
  // An image or a link on another site sends no Origin, but the browser still names where it came from
  const isForeignSite = site !== undefined && site !== 'same-origin' && site !== 'none';
  return LOOPBACK_HOST.test(host) && !isForeignSite && (origin === undefined || origin.toLowerCase() === `http://${host}`);
}

function serveBuiltPage(res, distDir, pathname) {
  const cleanPath = normalize(decodeURIComponent(pathname)).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = join(distDir, cleanPath === '/' || cleanPath === '\\' ? 'index.html' : cleanPath);
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) filePath = join(distDir, 'index.html');
  try {
    const data = readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      // Another site must not show the studio in a frame and lure clicks onto its buttons
      'X-Frame-Options': 'SAMEORIGIN',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

/** What the chat agent is told about a finished job */
function toOutcome({ task, payload }, result) {
  const { id, name } = payload?.screenPlan ?? {};
  return {
    key: id ? `screen:${id}` : task,
    task,
    screen: id && { id, name: name ?? id },
    ok: Boolean(result.ok),
    canceled: Boolean(result.canceled),
    error: result.error,
    warnings: result.warnings ?? [],
    drafts: result.drafts?.length,
  };
}

/**
 * @param options.host 'desktop' | 'browser' | 'dev', told to the page
 * @param options.distDir folder of the built page, or null when something else serves the page
 * @param options.getMcpSetup () => the MCP connection info of this host
 * @param options.chatAgent only for a host the chat agent can call (createChatAgent)
 * @param options.onStopRequest called when `gdt studio --stop` asks this host to end
 */
function createStudioServer({ host, getWorkspaceDir, distDir, getMcpSetup, chatAgent = null, onStopRequest }) {
  const channel = createPageChannel();
  let watching = null;
  let updateTimer = null;

  const notifyChange = (file = 'workspace') => {
    clearTimeout(updateTimer);
    updateTimer = setTimeout(
      () => channel.broadcast('workspace-updated', { file, dir: getWorkspaceDir(), at: Date.now() }),
      UPDATE_SETTLE_MS
    );
  };
  const reportProgress = (info) => channel.broadcast('ai-progress', { ...info, at: Date.now() });
  const runOwnWrite = (write) => (watching ? watching.runOwnWrite(write) : write());

  chatAgent?.onAttach(() => channel.broadcast('agent-attached', { attached: true, at: Date.now() }));
  const findAgentRoute = chatAgent
    ? createAgentRoutes({
        agent: chatAgent,
        channel,
        getWorkspaceDir,
        taskOf: (jobId) => aiBridge.getAiCliJob(jobId)?.task,
        onStopRequest,
      })
    : () => undefined;

  async function startJob(req, res) {
    try {
      const request = JSON.parse(await readBody(req));
      const started = aiBridge.startAiCliJob({
        cliId: request.cliId,
        task: request.task,
        workspaceDir: getWorkspaceDir(),
        payload: request.payload,
        onProgress: reportProgress,
        onComplete: (done) => {
          channel.broadcast('ai-job-done', { ...done, at: Date.now() });
          chatAgent?.jobFinished(done.jobId, toOutcome(request, done.result));
        },
      });
      chatAgent?.jobStarted(started.jobId);
      sendJson(res, 202, started);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: String(err) });
    }
  }

  async function runJob(req, res) {
    req.setTimeout(0);
    res.setTimeout(0);
    try {
      const { cliId, task, payload } = JSON.parse(await readBody(req));
      const workspaceDir = getWorkspaceDir();
      const result = await aiBridge.runAiCliTask({ cliId, task, workspaceDir, payload, onProgress: reportProgress });
      sendJson(res, result.ok ? 200 : 500, result);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: String(err) });
    }
  }

  async function cancelJob(req, res) {
    let jobId = null;
    try {
      const request = JSON.parse(await readBody(req));
      if (typeof request?.jobId === 'string') jobId = request.jobId;
    } catch {
      // Ignore malformed cancel body
    }
    sendJson(res, 200, { ok: true, canceledCount: aiBridge.cancelActiveAiTasks(jobId) });
  }

  const routes = {
    'GET /api/events': (req, res) => channel.connect(req, res),
    'GET /api/ai/status': (_req, res) =>
      sendJson(res, 200, {
        ok: true,
        clis: aiBridge.detectLocalClis(),
        mcp: getMcpSetup(),
        host,
        agentAttached: Boolean(chatAgent?.isAttached()),
      }),
    'POST /api/ai/start': startJob,
    'GET /api/ai/job': (_req, res, url) => {
      const job = aiBridge.getAiCliJob(url.searchParams.get('id') || '');
      sendJson(res, job ? 200 : 404, job ?? { ok: false, error: '작업을 찾을 수 없습니다.' });
    },
    'POST /api/ai/run': runJob,
    'POST /api/ai/cancel': cancelJob,
    'GET /api/workspace': (req, res) => handleWorkspace(req, res, getWorkspaceDir(), runOwnWrite),
    'POST /api/workspace': (req, res) => handleWorkspace(req, res, getWorkspaceDir(), runOwnWrite),
  };

  async function answerApi(req, res, url) {
    if (!isOwnPage(req)) {
      sendJson(res, 403, { ok: false, error: '스튜디오 화면이 아닌 곳에서 보낸 요청은 처리하지 않습니다.' });
      return;
    }
    const { pathname } = url;
    if (req.method === 'GET' && pathname.startsWith('/api/references/')) {
      serveReference(res, getWorkspaceDir(), pathname.slice('/api/references/'.length));
      return;
    }
    const route = pathname.startsWith('/api/agent/')
      ? findAgentRoute(req.method, pathname.slice('/api/agent/'.length))
      : routes[`${req.method} ${pathname}`];
    if (route) await route(req, res, url);
    else sendJson(res, 404, { ok: false, error: '지원하지 않는 요청입니다.' });
  }

  return {
    /** @returns {boolean} false when the request is not for this server (only without distDir) */
    handle(req, res) {
      // Checked before anything else reads the address: a throw here would end the whole host
      if (!URL.canParse(req.url, 'http://127.0.0.1')) {
        sendJson(res, 400, { ok: false, error: '잘못된 주소입니다.' });
        return true;
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      // These two check their callers themselves: the sandboxed mockup may load asset files
      if (handleAssetRequest(req, res, getWorkspaceDir()) || serveFeedbackPicture(req, res, getWorkspaceDir())) return true;
      const isApi = url.pathname.startsWith('/api/');
      if (!isApi && !distDir) return false;
      res.on('error', (err) => console.warn(`[gdt] 응답을 보내지 못했습니다: ${err.message}`));
      const answer = isApi ? answerApi(req, res, url) : (async () => serveBuiltPage(res, distDir, url.pathname))();
      answer.catch((err) => sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) }));
      return true;
    },
    /** Screen files are refreshed first, so that work does not count as an outside change */
    openWorkspace(dir) {
      watching?.close();
      refreshWorkspaceScreens(dir);
      watching = watchWorkspace(dir, { readSignature: screensSignature, onChange: notifyChange });
    },
    notifyChange,
    broadcast: channel.broadcast,
    sendCommand: channel.sendCommand,
    pageCount: channel.pageCount,
    close() {
      clearTimeout(updateTimer);
      watching?.close();
      channel.close();
    },
  };
}

module.exports = { createStudioServer };
