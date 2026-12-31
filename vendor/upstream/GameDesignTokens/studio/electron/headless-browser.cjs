/**
 * @gdt/studio — An installed Chrome or Edge, driven over the DevTools protocol
 * Gives the few Electron objects a capture needs (app, session, BrowserWindow), so hosts without Electron can run the
 * same capture code.
 *
 * Owns: finding the browser, its process and temporary profile, the protocol, the Electron-shaped adapter.
 * Must not know: what is captured, or which requests are allowed (the session's handler decides).
 */
const { execFileSync, spawn } = require('node:child_process');
const { existsSync, mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { rm } = require('node:fs/promises');
const { homedir, tmpdir } = require('node:os');
const { delimiter, join } = require('node:path');
const { describeInput } = require('./protocol-input.cjs');
const { openRequestGate } = require('./request-gate.cjs');

const START_TIMEOUT_MS = 20000;
/** The browser stays open between the captures of one task, then goes away by itself */
const IDLE_CLOSE_MS = 60000;
/** How long the browser may take to end when asked, before it is ended by force */
const CLOSE_GRACE_MS = 5000;
/** The longest the force-ending command may run, and the longest close waits for the process after it */
const KILL_TIMEOUT_MS = 10000;
const EXIT_POLL_MS = 100;

const FLAGS = [
  '--headless=new',
  '--remote-debugging-pipe',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-extensions',
  // Chrome keeps a page like the sandboxed frame from every loopback address; the session's handler decides instead
  '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets',
  '--disable-sync',
  '--force-device-scale-factor=1',
  '--mute-audio',
  // Without a GPU, Chrome on Linux gives a page no WebGL unless its software renderer is allowed, and shaders stay blank.
  // 'Unsafe' is for pages of strangers; these come from the project and pass the request gate
  '--enable-unsafe-swiftshader',
  // Every request goes through the gate, loopback addresses and WebRTC included. Chrome reads the policy only from this
  // switch; the one named --force-webrtc-ip-handling-policy does nothing here
  '--proxy-bypass-list=<-loopback>',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  // The gate looks names up. WebRTC would do so past it, and a name can carry data to whoever answers for it
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
];

function findInstalledBrowser() {
  const env = process.env;
  let candidates;
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    candidates = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap((path) =>
      roots.map((root) => join(root, path))
    );
  } else if (process.platform === 'darwin') {
    candidates = [
      'Google Chrome.app/Contents/MacOS/Google Chrome',
      'Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      'Chromium.app/Contents/MacOS/Chromium',
    ].flatMap((path) => [join('/Applications', path), join(homedir(), 'Applications', path)]);
  } else {
    const dirs = [...(env.PATH || '').split(delimiter).filter(Boolean), '/opt/google/chrome', '/opt/microsoft/msedge'];
    const names = ['google-chrome', 'google-chrome-stable', 'chrome', 'microsoft-edge', 'microsoft-edge-stable', 'msedge', 'chromium', 'chromium-browser'];
    candidates = names.flatMap((name) => dirs.map((dir) => join(dir, name)));
  }
  return candidates.find((path) => existsSync(path)) ?? null;
}

/** Profiles of hosts that were killed before they could clean up; the folder name carries the host's process id */
async function removeAbandonedProfiles() {
  for (const name of readdirSync(tmpdir())) {
    const hostPid = Number(/^gdt-capture-(\d+)-/.exec(name)?.[1]);
    if (!hostPid) continue;
    try {
      process.kill(hostPid, 0);
    } catch (err) {
      if (err.code === 'ESRCH') await rm(join(tmpdir(), name), { recursive: true, force: true }).catch(() => {});
    }
  }
}

/** One browser process with a profile of its own. `send` and `listen` address a page by its protocol session id */
function launchBrowser(executable, proxyAddress) {
  const profile = mkdtempSync(join(tmpdir(), `gdt-capture-${process.pid}-`));
  const child = spawn(executable, [...FLAGS, `--proxy-server=http://${proxyAddress}`, `--user-data-dir=${profile}`, 'about:blank'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const [, , , input, output] = child.stdio;
  const pending = new Map();
  const listeners = new Map();
  let nextId = 0;
  let gone = null;

  const fail = (message) => {
    if (gone) return;
    gone = new Error(message);
    for (const { reject } of pending.values()) reject(gone);
    pending.clear();
  };
  const exited = new Promise((done) => {
    child.once('exit', done);
    child.once('error', done);
  });
  child.once('exit', () => fail('캡처용 브라우저가 종료되었습니다'));
  child.once('error', (err) => fail(`캡처용 브라우저를 실행하지 못했습니다: ${err.message}`));
  input.on('error', () => fail('캡처용 브라우저와 연결이 끊어졌습니다'));
  output.on('error', () => fail('캡처용 브라우저와 연결이 끊어졌습니다'));

  // Messages are JSON, each ended by a NUL byte
  let chunks = [];
  output.on('data', (chunk) => {
    let start = 0;
    for (let end = chunk.indexOf(0); end !== -1; end = chunk.indexOf(0, start)) {
      const text = Buffer.concat([...chunks, chunk.subarray(start, end)]).toString('utf8');
      chunks = [];
      start = end + 1;
      const message = JSON.parse(text);
      if (message.id === undefined) {
        listeners.get(message.sessionId)?.(message.method, message.params);
        continue;
      }
      const waiting = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiting?.reject(new Error(message.error.message));
      else waiting?.resolve(message.result);
    }
    chunks.push(chunk.subarray(start));
  });

  const send = (method, params = {}, sessionId = undefined) =>
    new Promise((resolve, reject) => {
      if (gone) return reject(gone);
      const id = (nextId += 1);
      pending.set(id, { resolve, reject });
      input.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });

  /** Asks the system, as the exit event may not have been handled yet */
  const isRunning = () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return false;
    try {
      process.kill(child.pid, 0);
      return true;
    } catch (err) {
      return err.code !== 'ESRCH';
    }
  };
  /** Ends the browser with its helper processes; false, with a warning, when the command failed and it is still running */
  const killTree = () => {
    if (!isRunning()) return true;
    let failure = null;
    try {
      if (process.platform === 'win32') {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: KILL_TIMEOUT_MS });
      } else if (!child.kill('SIGKILL')) {
        failure = 'SIGKILL was not delivered';
      }
    } catch (err) {
      failure = err.message;
    }
    if (failure === null || !isRunning()) return true;
    console.warn(`[gdt] 캡처용 브라우저를 강제로 끝내지 못했습니다 (pid ${child.pid}): ${failure}`);
    return false;
  };
  /**
   * true when the process ended within `ms`. The system is asked too: on a busy Windows machine the exit event came
   * more than 10 s after the process had ended
   */
  const waitForExit = (ms) =>
    new Promise((done) => {
      const finish = (ended) => {
        clearTimeout(timer);
        clearInterval(poll);
        done(ended);
      };
      const timer = setTimeout(() => finish(!isRunning()), ms);
      const poll = setInterval(() => {
        if (!isRunning()) finish(true);
      }, EXIT_POLL_MS);
      exited.then(() => finish(true));
    });
  // The browser's helper processes hold the profile for a moment after it ends, so removing it takes a few tries
  const onHostExit = () => {
    killTree();
    for (let tries = 0; tries < 15; tries += 1) {
      try {
        rmSync(profile, { recursive: true, force: true });
        return;
      } catch {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
      }
    }
  };
  process.once('exit', onHostExit);

  let closing = null;
  const close = () => {
    closing ??= (async () => {
      child.ref();
      send('Browser.close').catch(() => {});
      let ended = await waitForExit(CLOSE_GRACE_MS);
      if (!ended && killTree()) ended = await waitForExit(KILL_TIMEOUT_MS);
      if (!ended) {
        // The host's exit tries again to end it and remove its profile
        child.unref();
        console.warn(`[gdt] 캡처용 브라우저가 끝나지 않아 기다리지 않고 넘어갑니다 (pid ${child.pid}). 임시 폴더는 앱을 끝낼 때 다시 지웁니다.`);
        return;
      }
      process.removeListener('exit', onHostExit);
      await rm(profile, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 }).catch((err) =>
        console.warn(`[gdt] 캡처용 임시 폴더를 지우지 못했습니다: ${profile} (${err.message})`)
      );
    })();
    return closing;
  };
  // A waiting browser must not keep the host process alive; work in progress holds a timer of its own
  for (const handle of [child, input, output]) handle.unref();

  return {
    close,
    send,
    isGone: () => Boolean(gone),
    listen: (sessionId, listener) => listeners.set(sessionId, listener),
    unlisten: (sessionId) => listeners.delete(sessionId),
  };
}

/** The message Electron reports for the same console call */
function consoleText(args) {
  return args
    .map((arg) => ('value' in arg ? String(arg.value) : String(arg.description ?? arg.type).replace(/\n\s+at [\s\S]*$/, '')))
    .join(' ');
}

/** Level names of the protocol's console calls, as Electron reports them */
const CONSOLE_LEVELS = { error: 'error', assert: 'error', warning: 'warning', debug: 'debug' };

/** A page, and every frame the browser moved into a process of its own */
class CapturePage {
  constructor(browser, { width, height }) {
    this.browser = browser;
    this.sessions = new Set();
    this.contexts = new Map();
    this.contextWaiters = new Set();
    this.childFrames = [];
    this.handlers = new Map();
    this.destroyed = false;
    this.opened = this.open(width, height);
    this.opened.catch(() => {});
  }

  async open(width, height) {
    const { targetId } = await this.browser.send('Target.createTarget', { url: 'about:blank' });
    this.targetId = targetId;
    if (this.destroyed) return this.closeTarget();
    const { sessionId } = await this.browser.send('Target.attachToTarget', { targetId, flatten: true });
    this.sessionId = sessionId;
    await this.attach(sessionId);
    await this.send('Page.enable');
    await this.resize(width, height);
  }

  send(method, params, sessionId = this.sessionId) {
    return this.browser.send(method, params, sessionId);
  }

  /** Set up before the frame may run its scripts, so no error slips past */
  async attach(sessionId) {
    this.sessions.add(sessionId);
    this.browser.listen(sessionId, (method, params) => this.onEvent(sessionId, method, params));
    await Promise.all([
      this.send('Runtime.enable', {}, sessionId),
      // What the browser itself reports, such as a request the page's policy refused
      this.send('Log.enable', {}, sessionId),
      this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId),
    ]);
  }

  onEvent(sessionId, method, params) {
    const quietly = (promise) => promise.catch(() => {});
    if (method === 'Target.attachedToTarget') {
      quietly(this.attach(params.sessionId)).then(() =>
        quietly(this.send('Runtime.runIfWaitingForDebugger', {}, params.sessionId))
      );
    } else if (method === 'Target.detachedFromTarget') {
      this.sessions.delete(params.sessionId);
      this.browser.unlisten(params.sessionId);
    } else if (method === 'Page.frameAttached' && params.parentFrameId === this.targetId) {
      this.childFrames.push(params.frameId);
    } else if (method === 'Page.frameDetached' && params.reason !== 'swap') {
      // 'swap' is a frame that moved to a process of its own
      this.childFrames = this.childFrames.filter((id) => id !== params.frameId);
      this.contexts.delete(params.frameId);
      for (const waiter of this.contextWaiters) waiter();
    } else if (method === 'Page.loadEventFired') {
      this.emit('load');
    } else if (method === 'Runtime.executionContextCreated') {
      const { id, auxData } = params.context;
      if (!auxData?.isDefault) return;
      this.contexts.set(auxData.frameId, { sessionId, contextId: id });
      for (const waiter of this.contextWaiters) waiter();
    } else if (method === 'Runtime.exceptionThrown') {
      const { text, exception } = params.exceptionDetails;
      this.emit('console-message', {
        level: 'error',
        message: [text, exception && consoleText([exception])].filter(Boolean).join(' '),
      });
    } else if (method === 'Runtime.consoleAPICalled') {
      this.emit('console-message', { level: CONSOLE_LEVELS[params.type] ?? 'info', message: consoleText(params.args) });
    } else if (method === 'Log.entryAdded') {
      this.emit('console-message', { level: params.entry.level, message: params.entry.text });
    }
  }

  emit(name, event) {
    this.handlers.get(name)?.(event);
  }

  resize(width, height) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  async load(url) {
    await this.opened;
    const loaded = new Promise((done) => this.handlers.set('load', done));
    const { errorText } = await this.send('Page.navigate', { url });
    if (errorText) throw new Error(errorText);
    await loaded;
  }

  /** A frame in a process of its own can finish loading before its context is announced */
  waitForContext(frameId) {
    return new Promise((done, fail) => {
      const check = () => {
        const context = this.contexts.get(frameId);
        const exists = !this.destroyed && (frameId === this.targetId || this.childFrames.includes(frameId));
        if (!context && exists) return;
        this.contextWaiters.delete(check);
        if (context) done(context);
        else fail(new Error('화면 프레임을 찾지 못했습니다'));
      };
      this.contextWaiters.add(check);
      check();
    });
  }

  async evaluate(expression, frameId = this.targetId) {
    const context = await this.waitForContext(frameId);
    const { result, exceptionDetails } = await this.send(
      'Runtime.evaluate',
      { expression, contextId: context.contextId, awaitPromise: true, returnByValue: true },
      context.sessionId
    );
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async picture({ x, y, width, height }) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height, scale: 1 } });
    return Buffer.from(data, 'base64');
  }

  /** Ends when the frame, which is at the window's top left corner, has handled the event */
  async input(event, frameId) {
    const { sessionId } = await this.waitForContext(frameId);
    for (const [method, params] of describeInput(event)) await this.send(method, params, sessionId);
  }

  closeTarget() {
    return this.browser.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
  }

  destroy() {
    this.destroyed = true;
    for (const waiter of this.contextWaiters) waiter();
    for (const sessionId of this.sessions) this.browser.unlisten(sessionId);
    if (this.targetId) void this.closeTarget();
  }
}

/** The parts of Electron's BrowserWindow that the captures use. Pictures are already in CSS pixels, so resize is a no-op */
function createWindowClass(openPage) {
  return class HeadlessWindow {
    constructor(options) {
      const page = openPage(options);
      const frame = (frameId) => ({ executeJavaScript: (code) => page.evaluate(code, frameId) });
      this.page = page;
      this.webContents = {
        mainFrame: {
          get frames() {
            return page.childFrames.map(frame);
          },
        },
        // Muted by a flag; popups and permissions are refused by the sandboxed frame and the headless browser
        setAudioMuted() {},
        setWindowOpenHandler() {},
        on: (name, handler) => page.handlers.set(name, handler),
        executeJavaScript: (code) => page.evaluate(code),
        /** Not Electron's: input for the one frame in the page, as openElectronInput gives it. The page has the focus already */
        openInput: () => ({ send: (event) => page.input(event, page.childFrames[0]), close() {} }),
        capturePage: async (rect) => {
          const png = await page.picture(rect);
          const image = { isEmpty: () => png.length === 0, resize: () => image, toPNG: () => png };
          return image;
        },
      };
    }

    loadURL(url) {
      return this.page.load(url);
    }

    setContentSize(width, height) {
      this.page.resize(width, height).catch(() => {});
    }

    isDestroyed() {
      return this.page.destroyed;
    }

    destroy() {
      this.page.destroy();
    }
  };
}

/** The part of Electron's session that the captures use: one handler, which answers at once */
function createSession() {
  let handler = (_details, done) => done({ cancel: true });
  return {
    webRequest: {
      onBeforeRequest(next) {
        handler = next;
      },
    },
    setPermissionRequestHandler() {},
    allows(details) {
      let canceled = true;
      handler(details, ({ cancel }) => {
        canceled = cancel;
      });
      return !canceled;
    },
  };
}

function createHeadlessBrowser(executable) {
  let browser = null;
  let gate = null;
  /** Captures run one at a time, so the newest page's session decides about every request */
  let session = createSession();
  let queue = Promise.resolve();
  let idleTimer = null;

  const start = async () => {
    if (browser && !browser.isGone()) return;
    await close();
    void removeAbandonedProfiles();
    gate = await openRequestGate((details) => session.allows(details));
    browser = launchBrowser(executable, gate.address);
    let timer;
    try {
      await Promise.race([
        browser.send('Browser.getVersion'),
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('캡처용 브라우저가 응답하지 않습니다')), START_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      await close();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  const close = async () => {
    clearTimeout(idleTimer);
    const closing = browser;
    browser = null;
    gate?.close();
    gate = null;
    await closing?.close();
  };

  return {
    electron: {
      app: { isReady: () => Boolean(browser) && !browser.isGone() },
      session: { fromPartition: createSession },
      BrowserWindow: createWindowClass((options) => {
        session = options.webPreferences.session;
        return new CapturePage(browser, options);
      }),
    },
    /** Runs `work` with the browser open, one at a time */
    use(work) {
      const run = async () => {
        clearTimeout(idleTimer);
        try {
          await start();
          return await work();
        } finally {
          idleTimer = setTimeout(() => void close(), IDLE_CLOSE_MS);
          idleTimer.unref();
        }
      };
      const next = queue.then(run);
      queue = next.catch(() => {});
      return next;
    },
    close,
  };
}

module.exports = { createHeadlessBrowser, findInstalledBrowser };
