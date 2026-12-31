/**
 * @gdt/studio — Offscreen 1600x900 capture of a Stage 04 screen, with basic runtime checks.
 * The document runs in the same kind of sandboxed iframe the Studio uses, in a session that can only
 * reach font hosts and, when the caller names the studio's local server, that server's asset files.
 */

const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { openElectronInput } = require('./electron-input.cjs');
const { takeMoments } = require('./moments.cjs');
const { findHoveredDisabled } = require('./state-check.cjs');

const WIDTH = 1600;
const HEIGHT = 900;
/** A page captured at its own height comes as pictures of this height, so its text stays readable, up to a limit */
const PAGE_HEIGHT = 1200;
const MAX_HEIGHT = 8 * PAGE_HEIGHT;
const BACKDROP = '#5b5f66';
/** A script can log something new in every frame */
const MAX_CONSOLE_ISSUES = 50;
/** The software renderer says this when a picture is taken of a page with WebGL: nothing the page did */
const PICTURE_NOISE = /GL Driver Message \(OpenGL, Performance, .*GPU stall due to ReadPixels/;
const FONT_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'fastly.jsdelivr.net',
]);

const LOOPBACK_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/;
const ASSET_FILE_PATH = /^\/api\/assets\/file\/[a-z0-9][a-z0-9-]*$/;

const isLocalData = (url) => ['data:', 'blob:', 'about:', 'devtools:'].includes(new URL(url).protocol);

/** @param assetOrigin origin of the studio's local server, or undefined when the screen may use no assets */
function isAllowedRequest(details, assetOrigin) {
  const url = new URL(details.url);
  if (isLocalData(details.url)) return true;
  if (url.protocol === 'https:') return FONT_HOSTS.has(url.hostname);
  return (
    details.method === 'GET' &&
    LOOPBACK_ORIGIN.test(String(assetOrigin)) &&
    url.origin === assetOrigin &&
    ASSET_FILE_PATH.test(url.pathname)
  );
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs inside the screen iframe: text cut off by its box, or controls outside the stage */
function findLayoutIssues(width, height) {
  const out = [];
  const label = (el) =>
    el.closest('[data-node-id]')?.getAttribute('data-node-id') || el.className?.toString().slice(0, 40) || el.tagName;
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p.id !== 'gdt-stage-root'; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflow)) return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll('#gdt-stage-root *')) {
    if (out.length >= 10) break;
    if (!(el instanceof HTMLElement) || el.closest('[data-gdt-backdrop]')) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!text) continue;
    const style = getComputedStyle(el);
    const clips = (overflow) => overflow === 'hidden' || overflow === 'clip';
    const cutSideways =
      clips(style.overflowX) && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2;
    const clamped = style.webkitLineClamp !== 'none';
    const cutBelow = clips(style.overflowY) && !clamped && el.scrollHeight > el.clientHeight + 4;
    if (cutSideways || cutBelow) {
      out.push(`글자가 잘립니다: "${text.slice(0, 24)}" (${label(el)})`);
      continue;
    }
    const r = el.getBoundingClientRect();
    if ((r.right > width + 2 || r.bottom > height + 2 || r.left < -2 || r.top < -2) && !inScroller(el)) {
      out.push(`화면 밖으로 나갑니다: "${text.slice(0, 24)}" (${label(el)})`);
    }
  }
  return out;
}

/**
 * @param openInput (webContents) => { send(event), close() }, how this host gives a page real input
 * @returns the capture. A host sets `isSealed` on it when nothing a page does without a network can carry data out.
 * Electron cannot: it looks up the names of WebRTC candidates and dns-prefetch links for any page, and has no setting
 * against that for one session
 */
function createScreenCapture({ app, BrowserWindow, session, openInput = openElectronInput }) {
  let queue = Promise.resolve();
  const sessions = new Map();
  /** Captures run one at a time, so these belong to the one in progress */
  let currentSession = null;
  let currentAssetOrigin;

  const openSession = async (isOffline) => {
    const name = isOffline ? 'gdt-offline-page' : 'gdt-screen-capture';
    if (sessions.has(name)) return sessions.get(name);
    const opened = session.fromPartition(name);
    opened.webRequest.onBeforeRequest((details, done) => {
      done({ cancel: isOffline ? !isLocalData(details.url) : !isAllowedRequest(details, currentAssetOrigin) });
    });
    opened.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    // WebRTC over TCP goes past webRequest but not past a proxy, and nothing answers at this one. The headless browser
    // has a proxy of its own
    if (isOffline) {
      await opened.setProxy?.({ mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:1', proxyBypassRules: '<-loopback>' });
    }
    sessions.set(name, opened);
    return opened;
  };

  const openWindow = (width, height, onConsole) => {
    const win = new BrowserWindow({
      width,
      height,
      show: false,
      frame: false,
      useContentSize: true,
      enableLargerThanScreen: true,
      backgroundColor: BACKDROP,
      webPreferences: {
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        session: currentSession,
      },
    });
    const contents = win.webContents;
    contents.setAudioMuted(true);
    // The headless browser has a switch for this
    contents.setWebRTCIPHandlingPolicy?.('disable_non_proxied_udp');
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('console-message', onConsole);
    return win;
  };

  const loadDocument = async (win, documentHtml, width, height, scrollbars = true) => {
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        `<!DOCTYPE html><style>html,body{margin:0;overflow:hidden;background:${BACKDROP}}iframe{border:0;display:block}</style>`
      )}`
    );
    await win.webContents.executeJavaScript(
      `new Promise((done) => {
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts');
        f.width = ${width}; f.height = ${height}; f.scrolling = '${scrollbars ? 'auto' : 'no'}';
        f.onload = () => done(true);
        f.srcdoc = ${JSON.stringify(documentHtml)};
        document.body.appendChild(f);
      })`
    );
  };

  /** A freshly loaded page to play a moment on */
  const openMomentPage = (documentHtml, width, onConsole) => {
    const win = openWindow(width, PAGE_HEIGHT, onConsole);
    // A new window is no taller than the user's display; one that exists may be
    win.setContentSize(width, PAGE_HEIGHT);
    const contents = win.webContents;
    let input = null;
    const load = async () => {
      // A scrollbar would make the page narrower than in the full pictures
      await loadDocument(win, documentHtml, width, PAGE_HEIGHT, false);
      const loadedAt = performance.now();
      try {
        input = await openInput(contents);
      } catch (err) {
        console.warn(`[gdt] 캡처 페이지에 입력을 보낼 수 없습니다: ${err.message}`);
      }
      // Keys go to the page from the start. Not before openInput: in a frame focused earlier, :focus never matches
      await contents.executeJavaScript(`document.querySelector('iframe').focus()`);
      return { contents, frame: contents.mainFrame.frames[0], size: { width, height: PAGE_HEIGHT }, input, loadedAt };
    };
    return {
      ready: load(),
      close: () => {
        if (win.isDestroyed()) return;
        input?.close();
        win.destroy();
      },
    };
  };

  /**
   * `fitHeight` captures the page at its own height, for pages that are not a fixed stage.
   * `uncapturedHeight` in the result is what was left out below the limit.
   * `checkStates` also reports disabled controls that react to the pointer, as issues of kind 'state'.
   * `reportConsole` also reports warnings and errors in the browser's console, as issues of kind 'console'.
   * `moments` (from parseMoments) also takes those, into `moments` of the result. One that was
   * not fully taken is an issue of kind 'moment', what the author only should know one of kind 'moment-note', and input
   * that this host cannot give the page one of kind 'input'.
   * `moreConsole` in the result is how many different console messages were left out.
   * `use` replaces the pictures: (evaluate) => value, where evaluate(code) answers what the code gives in the page. The
   * page then has no network at all, `value` in the result is what `use` gave, and `timedOut` tells a run that was ended.
   */
  const run = async ({
    documentHtml,
    outDir,
    actIds = ['default'],
    assetOrigin,
    width = WIDTH,
    fitHeight = false,
    checkStates = false,
    reportConsole = false,
    moments = [],
    isCanceled,
    use = null,
    timeLimitMs = 30000 + actIds.length * 3000,
  }) => {
    let height = HEIGHT;
    let contentHeight = HEIGHT;
    if (!app.isReady()) return { ok: false, error: 'Electron app not ready' };
    if (outDir) mkdirSync(outDir, { recursive: true });
    currentAssetOrigin = assetOrigin;
    currentSession = await openSession(Boolean(use));

    const issues = [];
    const seen = new Set();
    let consoleIssues = 0;
    const addIssue = (kind, message) => {
      if (seen.has(message)) return;
      seen.add(message);
      if (kind === 'console' && (consoleIssues += 1) > MAX_CONSOLE_ISSUES) return;
      issues.push({ kind, message });
    };
    const onConsole = (event) => {
      const text = String(event.message || '');
      if (PICTURE_NOISE.test(text)) return;
      if (/^Uncaught|^\[GDT Screen JS\]/.test(text)) addIssue('error', `스크립트 오류: ${text.slice(0, 300)}`);
      // Electron itself warns about the page around the frame
      else if (reportConsole && event.frame?.parent !== null && (event.level === 'warning' || event.level === 'error')) addIssue('console', text);
    };

    const win = openWindow(width, height, onConsole);
    const contents = win.webContents;

    const capture = async () => {
      await loadDocument(win, documentHtml, width, height);
      const shots = [];
      for (const actId of actIds) {
        if (actId !== 'default') {
          await contents.executeJavaScript(
            `document.querySelector('iframe').contentWindow.postMessage(${JSON.stringify({
              __gdtParent: true,
              type: 'gdt:set-act',
              actId,
            })}, '*')`
          );
        }
        // Let web fonts and entry animations settle
        await delay(1800);
        const frame = contents.mainFrame.frames[0];
        if (frame && fitHeight) {
          contentHeight = Math.max(HEIGHT, await frame.executeJavaScript('document.documentElement.scrollHeight'));
          height = Math.min(contentHeight, MAX_HEIGHT);
          win.setContentSize(width, height);
          await contents.executeJavaScript(`document.querySelector('iframe').height = ${height}`);
          await frame.executeJavaScript('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
        }
        if (frame) {
          const found = await frame.executeJavaScript(`(${findLayoutIssues})(${width}, ${contentHeight})`);
          for (const message of found) addIssue('layout', message);
        }
        const pageHeight = fitHeight ? PAGE_HEIGHT : height;
        for (let y = 0; y < height; y += pageHeight) {
          const size = { width, height: Math.min(pageHeight, height - y) };
          const image = await contents.capturePage({ x: 0, y, ...size });
          if (image.isEmpty()) throw new Error('Captured image is empty');
          const path = join(outDir, `render-${shots.length + 1}.png`);
          writeFileSync(path, image.resize(size).toPNG());
          shots.push({ actId, path });
        }
      }
      // After the pictures: the check restarts the animations of the page
      const frame = checkStates && contents.mainFrame.frames[0];
      if (frame) {
        for (const message of await frame.executeJavaScript(`(${findHoveredDisabled})()`)) addIssue('state', message);
      }
      return { ok: true, shots, issues, uncapturedHeight: contentHeight - height };
    };

    const useOnly = async () => {
      await loadDocument(win, documentHtml, width, height);
      return { ok: true, value: await use((code) => contents.mainFrame.frames[0].executeJavaScript(code)), shots: [], issues, uncapturedHeight: 0 };
    };

    let timer;
    let timedOut = false;
    let result;
    try {
      result = await Promise.race([
        use ? useOnly() : capture(),
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            reject(new Error('화면 렌더링 시간이 초과되었습니다'));
          }, timeLimitMs);
        }),
      ]);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err), timedOut };
    } finally {
      clearTimeout(timer);
      if (!win.isDestroyed()) win.destroy();
    }

    const pictures = [];
    const { problems, notes, withoutInput } = await takeMoments(moments, {
      openPage: () => openMomentPage(documentHtml, width, onConsole),
      savePicture: (png, { name, moment, picture, time }) => {
        const path = join(outDir, `moment-${moment}-${picture}.png`);
        writeFileSync(path, png);
        pictures.push({ name, time, path });
      },
      isCanceled,
    });
    for (const problem of problems) addIssue('moment', problem);
    for (const note of notes) addIssue('moment-note', note);
    if (withoutInput.length > 0) {
      addIssue('input', `이 환경에서는 마우스와 키보드 입력이 페이지에 닿지 않아 다음 장면을 끝까지 찍지 못했습니다: ${withoutInput.join(', ')}`);
    }
    return { ...result, moments: pictures, moreConsole: Math.max(0, consoleIssues - MAX_CONSOLE_ISSUES) };
  };

  return (options) => {
    const next = queue.then(() => run(options));
    queue = next.catch(() => {});
    return next;
  };
}

module.exports = { createScreenCapture, isAllowedRequest };
