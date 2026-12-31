/**
 * @gdt/studio — Moments of a page
 * Sequences of real pointer and keyboard input that the author of a page asks for, and the pictures taken on the way.
 *
 * Owns: the format of moments.json, playing its steps, the time all moments may take, what is said about the ones not taken.
 * Must not know: how a page is opened, a picture is stored or input is delivered, and what the pictures are for.
 */
const { setTimeout: wait } = require('node:timers/promises');
const { KEY_NAMES, findKey } = require('./protocol-input.cjs');

/** The author sets the waits, so something has to end a page that hangs; what was not taken by then is named */
const TIME_LIMIT_MS = 120000;
/** The host tells about a cancellation only when asked */
const CANCEL_POLL_MS = 200;

const isSelector = (value) => typeof value === 'string' && value.trim() !== '';
const SELECTOR = { accepts: isSelector, wants: 'a CSS selector' };
const JUST_TRUE = { accepts: (value) => value === true, wants: 'true' };

const STEPS = {
  hover: SELECTOR,
  press: SELECTOR,
  release: JUST_TRUE,
  leave: JUST_TRUE,
  focus: SELECTOR,
  key: {
    accepts: (value) => typeof value === 'string' && findKey(value) !== null,
    wants: `a letter, a digit or one of ${KEY_NAMES.map((name) => JSON.stringify(name)).join(', ')}`,
  },
  wait: {
    accepts: (value) => Number.isFinite(value) && value >= 0 && value <= TIME_LIMIT_MS,
    wants: `a number of milliseconds up to ${TIME_LIMIT_MS}`,
  },
  picture: { accepts: (value) => value === true || isSelector(value), wants: 'a CSS selector or true' },
};

function findStepProblem(steps) {
  if (!Array.isArray(steps)) return 'must be a list of steps';
  let down = false;
  for (const [index, step] of steps.entries()) {
    const at = `step ${index + 1} ${JSON.stringify(step)}`;
    const verbs = typeof step === 'object' && step !== null ? Object.keys(step) : [];
    if (verbs.length !== 1 || !Object.hasOwn(STEPS, verbs[0])) {
      return `${at} must hold exactly one of ${Object.keys(STEPS).join(', ')}`;
    }
    const [verb] = verbs;
    if (!STEPS[verb].accepts(step[verb])) return `${at}: ${verb} takes ${STEPS[verb].wants}`;
    if (verb === 'press' && down) return `${at}: the button is already down`;
    if (verb === 'release' && !down) return `${at}: the button is not down`;
    if (verb === 'press' || verb === 'release') down = verb === 'press';
  }
  return steps.some((step) => 'picture' in step) ? null : 'has no picture step';
}

/**
 * @param written what moments.json holds: { name: [step, ...] }
 * @returns {{ moments: { name: string, steps: object[] }[], problems: string[] }}
 */
function parseMoments(written) {
  const moments = [];
  const problems = [];
  for (const [name, steps] of Object.entries(written)) {
    const problem = findStepProblem(steps);
    if (problem) problems.push(`"${name}" was not taken: ${problem}.`);
    else moments.push({ name, steps });
  }
  return { moments, problems };
}

/** Runs inside the page */
function locate(selector, mayScroll) {
  let element;
  try {
    element = document.querySelector(selector);
  } catch {
    return { problem: 'is not a valid selector' };
  }
  if (!element) return { problem: 'matches nothing' };
  const cut = () => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight;
  };
  if (mayScroll && cut()) element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return { problem: 'has no area on the page' };
  const left = Math.max(0, Math.floor(rect.left));
  const top = Math.max(0, Math.floor(rect.top));
  const right = Math.min(innerWidth, Math.ceil(rect.right));
  const bottom = Math.min(innerHeight, Math.ceil(rect.bottom));
  if (right <= left || bottom <= top) return { problem: 'is out of view, and the page does not scroll under a pointer' };
  return { x: left, y: top, width: right - left, height: bottom - top, cut: cut() };
}

/** Runs inside the page. Input is aimed at what was last drawn, so a new page or a scroll has to be drawn first */
const NEXT_DRAWN = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))';

/**
 * Run inside the page: keeps the first dragstart after a press, and tells whether the browser went on with it. A page that drags by
 * pointer events prevents it
 */
const DRAG = `window[Symbol.for('gdt-dragstart')]`;
const WATCH_DRAG = `${DRAG} = undefined; addEventListener('dragstart', (event) => { ${DRAG} ??= event; }, true)`;
const IS_DRAGGING = `Boolean(${DRAG} && !${DRAG}.defaultPrevented)`;

const OUTSIDE = { x: -1, y: -1 };

/** Something the author has to change in the moment */
class MomentProblem extends Error {}
/** The browser hands a native drag to the system, which is not there: no dragover or drop would follow */
class NativeDragError extends Error {}
/** Something the host has to give: the author cannot change it */
class NoInputError extends Error {}

/**
 * @param page { contents, frame, size: { width, height }, input, loadedAt } with Electron's webContents, the frame that shows the
 * page at the window's top left corner, and `input.send(event)` for the events of protocol-input.cjs, which ends when
 * the page has handled the event. `input` is null when this host cannot give any
 */
async function playMoment(steps, page, { signal, savePicture, report }) {
  const { contents, frame, size, input, loadedAt } = page;
  let pointer = OUTSIDE;
  let down = false;
  let last = { what: 'the page loaded', at: loadedAt };

  const find = async (selector, mayScroll = true) => {
    const found = await frame.executeJavaScript(`(${locate})(${JSON.stringify(selector)}, ${mayScroll})`);
    if (found.problem) throw new MomentProblem(`${selector} ${found.problem}`);
    await frame.executeJavaScript(NEXT_DRAWN);
    return found;
  };
  const send = async (event) => {
    if (!input) throw new NoInputError();
    await input.send(event);
  };
  const mouse = async (type) => {
    await send({ type, ...pointer, held: down });
    if (type === 'move' && down && (await frame.executeJavaScript(IS_DRAGGING))) throw new NativeDragError();
  };
  /** Pictures of input that never arrived would show the author a part that does not answer */
  const expectInput = async (sign) => {
    if (!(await frame.executeJavaScript(sign))) throw new NoInputError();
  };
  const expectPointer = () => expectInput(`document.querySelector(':hover') !== null`);
  const moveTo = async (selector) => {
    const { x, y, width, height } = await find(selector);
    pointer = { x: Math.floor(x + width / 2), y: Math.floor(y + height / 2) };
  };
  const play = {
    async hover(selector) {
      await moveTo(selector);
      last = { what: `hover ${selector}`, at: performance.now() };
      await mouse('move');
      await expectPointer();
    },
    async press(selector) {
      await moveTo(selector);
      await mouse('move');
      await expectPointer();
      await frame.executeJavaScript(WATCH_DRAG);
      down = true;
      last = { what: `press ${selector}`, at: performance.now() };
      await mouse('down');
    },
    async release() {
      down = false;
      last = { what: 'release', at: performance.now() };
      await mouse('up');
    },
    async leave() {
      pointer = OUTSIDE;
      last = { what: 'leave', at: performance.now() };
      await mouse('move');
    },
    async focus(selector) {
      await find(selector);
      await expectInput('document.hasFocus()');
      last = { what: `focus ${selector}`, at: performance.now() };
      const focused = await frame.executeJavaScript(
        `(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); return el.matches(':focus'); })()`
      );
      if (!focused) throw new MomentProblem(`${selector} cannot take the focus`);
    },
    async key(name) {
      await expectInput('document.hasFocus()');
      last = { what: `key ${JSON.stringify(name)}`, at: performance.now() };
      await send({ type: 'key', key: name });
    },
    wait: (ms) => wait(ms, undefined, { signal }),
    async picture(target) {
      // Scrolling would move the page away from under the pointer
      const area = target === true ? { x: 0, y: 0, ...size } : await find(target, pointer === OUTSIDE);
      // find waits for this itself. A canvas shows nothing until its first frame is drawn
      if (target === true) await frame.executeJavaScript(NEXT_DRAWN);
      if (area.cut) report(`the picture of ${target} shows only the part of it inside the ${size.width}x${size.height} view`);
      const from = Math.round(performance.now() - last.at);
      const { x, y, width, height } = area;
      const image = await contents.capturePage({ x, y, width, height });
      const to = Math.round(performance.now() - last.at);
      signal.throwIfAborted();
      if (image.isEmpty()) throw new Error('Captured image is empty');
      savePicture(image.resize({ width, height }).toPNG(), `${from}-${to} ms after ${last.what}`);
    },
  };

  for (const [index, step] of steps.entries()) {
    signal.throwIfAborted();
    const [[verb, value]] = Object.entries(step);
    try {
      await play[verb](value);
    } catch (err) {
      if (err instanceof MomentProblem) err.message = `step ${index + 1}: ${err.message}`;
      if (err instanceof NativeDragError) {
        err.message = `step ${index + 1} began a native drag (dragstart), whose dragover and drop cannot be played here. This does not mean that the drag is broken`;
      }
      throw err;
    }
  }
}

/**
 * Plays each moment on a page of its own.
 * @param openPage () => { ready: Promise<page for playMoment>, close() }
 * @param savePicture (png, { name, moment, picture, time }) => void, numbers counted from 1
 * @returns {{ problems: string[], notes: string[], withoutInput: string[] }} problems: moments that were not, or not
 * fully, taken; notes: what the author should know but need not change; withoutInput: the names of moments that stopped
 * because the host's input does not reach the page
 */
async function takeMoments(moments, { openPage, savePicture, isCanceled = () => false, limitMs = TIME_LIMIT_MS }) {
  const problems = [];
  const notes = [];
  const withoutInput = [];
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), limitMs);
  let canceled = false;
  const cancelPoll = setInterval(() => {
    if (!isCanceled()) return;
    canceled = true;
    limit.abort();
  }, CANCEL_POLL_MS);
  // A page that hangs answers nothing, so its answers are not waited for past the limit
  const late = new Promise((_resolve, reject) => limit.signal.addEventListener('abort', () => reject(limit.signal.reason)));
  late.catch(() => {});
  try {
    for (const [index, { name, steps }] of moments.entries()) {
      if (canceled || isCanceled()) break;
      if (limit.signal.aborted) {
        problems.push(`"${name}" was not taken: all moments together may take ${limitMs / 1000} seconds.`);
        continue;
      }
      let taken = 0;
      let page = null;
      const play = async () =>
        playMoment(steps, await page.ready, {
          signal: limit.signal,
          report: (text) => notes.push(`"${name}": ${text}.`),
          savePicture: (png, time) => savePicture(png, { name, moment: index + 1, picture: (taken += 1), time }),
        });
      try {
        page = openPage();
        await Promise.race([play(), late]);
      } catch (err) {
        if (canceled) break;
        if (err instanceof NoInputError) {
          withoutInput.push(name);
          continue;
        }
        const why = limit.signal.aborted
          ? `all moments together may take ${limitMs / 1000} seconds, and that ran out here`
          : err instanceof Error ? err.message : String(err);
        const wanted = steps.filter((step) => 'picture' in step).length;
        (err instanceof NativeDragError ? notes : problems).push(`"${name}" stopped after ${taken} of ${wanted} pictures: ${why}.`);
      } finally {
        page?.close();
      }
    }
  } finally {
    clearTimeout(timer);
    clearInterval(cancelPoll);
  }
  return { problems, notes, withoutInput };
}

module.exports = { parseMoments, takeMoments };
