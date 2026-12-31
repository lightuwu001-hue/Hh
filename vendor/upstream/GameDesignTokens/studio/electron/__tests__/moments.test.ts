import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { composeDesignSystem, createTasteComposition, DEFAULT_REGISTRY } from '@gdt/core';
import { buildAuthoredPartsDocument } from '../../../packages/renderer-web/src/authored-parts';

type Step = Record<string, unknown>;
type Moment = { name: string; steps: Step[] };
type Taken = { name: string; time: string; path: string };
const require = createRequire(import.meta.url);
const { parseMoments, takeMoments } = require('../moments.cjs') as {
  parseMoments: (written: Record<string, unknown>) => { moments: Moment[]; problems: string[] };
  takeMoments: (moments: Moment[], host: Record<string, unknown>) => Promise<{ problems: string[]; notes: string[]; withoutInput: string[] }>;
};
const { createHeadlessCapture } = require('../headless-capture.cjs') as {
  createHeadlessCapture: () => {
    captureScreen: (options: Record<string, unknown>) => Promise<{
      ok: boolean;
      issues: { kind: string; message: string }[];
      moments: Taken[];
    }>;
    captureSpecimenPng: (options: Record<string, unknown>) => Promise<{ ok: boolean }>;
    close: () => Promise<void>;
  } | null;
};

describe('moments.json', () => {
  it('keeps the moments that can be played and names what is wrong with the others', () => {
    const good = [{ press: '.a' }, { wait: 0 }, { picture: true }, { release: true }, { key: ' ' }, { picture: '.a' }];
    const { moments, problems } = parseMoments({
      good,
      'not a list': 7,
      'two verbs': [{ hover: '.a', wait: 1 }],
      'unknown verb': [{ constructor: '.a' }],
      'bad wait': [{ wait: '5' }, { picture: true }],
      'bad key': [{ key: 'Hyper' }, { picture: true }],
      'not down': [{ release: true }, { picture: true }],
      'no picture': [{ hover: '.a' }],
    });
    expect(moments).toEqual([{ name: 'good', steps: good }]);
    expect(problems.map((problem) => problem.split('"')[1])).toEqual([
      'not a list', 'two verbs', 'unknown verb', 'bad wait', 'bad key', 'not down', 'no picture',
    ]);
    expect(problems[3]).toBe('"bad wait" was not taken: step 1 {"wait":"5"}: wait takes a number of milliseconds up to 120000.');
  });

  it('names every moment the time limit left out, also when a page never answers', async () => {
    let closed = 0;
    const steps = [{ picture: true }];
    const { problems } = await takeMoments([{ name: 'stuck', steps }, { name: 'next', steps }], {
      openPage: () => ({ ready: new Promise(() => {}), close: () => (closed += 1) }),
      savePicture: () => {},
      limitMs: 50,
    });
    expect(problems).toEqual([
      '"stuck" stopped after 0 of 1 pictures: all moments together may take 0.05 seconds, and that ran out here.',
      '"next" was not taken: all moments together may take 0.05 seconds.',
    ]);
    expect(closed).toBe(1);
  });

  it('ends the moment that is playing when the task is canceled, and starts no other', async () => {
    let canceled = false;
    let opened = 0;
    let closed = 0;
    setTimeout(() => (canceled = true), 50);
    const started = performance.now();
    const steps = [{ wait: 60000 }, { picture: true }];
    const res = await takeMoments([{ name: 'long', steps }, { name: 'next', steps }], {
      openPage: () => ({ ready: Promise.resolve({ contents: {}, frame: {}, loadedAt: (opened += 1) }), close: () => (closed += 1) }),
      savePicture: () => {},
      isCanceled: () => canceled,
    });
    expect(res).toEqual({ problems: [], notes: [], withoutInput: [] });
    expect([opened, closed]).toEqual([1, 1]);
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('names a moment whose window does not open, and goes on with the next', async () => {
    let opened = 0;
    const steps = [{ picture: true }];
    const image = { isEmpty: () => false, resize: () => ({ toPNG: () => 'png' }) };
    const saved: unknown[] = [];
    const { problems } = await takeMoments([{ name: 'first', steps }, { name: 'second', steps }], {
      openPage: () => {
        if ((opened += 1) === 1) throw new Error('no window');
        const page = { contents: { capturePage: async () => image }, frame: { executeJavaScript: async () => true }, size: { width: 9, height: 9 }, loadedAt: 0 };
        return { ready: Promise.resolve(page), close: () => {} };
      },
      savePicture: (png: unknown) => saved.push(png),
    });
    expect(problems).toEqual(['"first" stopped after 0 of 1 pictures: no window.']);
    expect(saved).toEqual(['png']);
  });

  it.each([
    ['does not reach the page', { send() {} }],
    ['the host cannot give', null],
  ])('takes no picture of input that %s', async (_why, input) => {
    const saved: unknown[] = [];
    // Answers each question of the player: where the element is, whether a frame was drawn, whether the pointer is there
    const executeJavaScript = async (code: string) =>
      code.includes('getBoundingClientRect') ? { x: 0, y: 0, width: 9, height: 9 } : !code.includes(':hover');
    const { problems, withoutInput } = await takeMoments([{ name: 'hover', steps: [{ hover: '.a' }, { picture: true }] }], {
      openPage: () => ({
        ready: Promise.resolve({ contents: {}, input, frame: { executeJavaScript }, size: { width: 9, height: 9 } }),
        close: () => {},
      }),
      savePicture: (png: unknown) => saved.push(png),
    });
    expect({ problems, withoutInput, saved }).toEqual({ problems: [], withoutInput: ['hover'], saved: [] });
  });

  it.each([['the whole view', true], ['one element', '.a']])('waits for a drawn frame before a picture of %s', async (_what, target) => {
    const calls: string[] = [];
    const executeJavaScript = async (code: string) => {
      if (code.includes('requestAnimationFrame')) calls.push('drawn');
      return { x: 0, y: 0, width: 9, height: 9 };
    };
    const image = { isEmpty: () => false, resize: () => image, toPNG: () => 'png' };
    const capturePage = async () => {
      calls.push('picture');
      return image;
    };
    const { problems } = await takeMoments([{ name: 'still', steps: [{ picture: target }] }], {
      openPage: () => ({
        ready: Promise.resolve({ contents: { capturePage }, input: null, frame: { executeJavaScript }, size: { width: 9, height: 9 }, loadedAt: 0 }),
        close: () => {},
      }),
      savePicture: () => {},
    });
    expect({ problems, calls }).toEqual({ problems: [], calls: ['drawn', 'picture'] });
  });
});

const capture = createHeadlessCapture();

/**
 * The bar is as many pixels wide as milliseconds have passed since the last event of the button, so a picture shows
 * when it was really taken. The shader paints blue, or red while the pointer is on the button.
 */
const parts = {
  html: `<canvas id="clock" width="1000" height="40"></canvas><button id="b"></button><canvas id="gl" width="60" height="60"></canvas>
    <div style="height:3000px"></div><button id="far"></button>`,
  css: `body{margin:0} canvas,button{display:block;border:0} button{width:300px;height:60px;background:#888}
    button:hover{background:#0f0} button:active{background:#f00} button:focus-visible{background:#00f}`,
  js: `
    const button = document.getElementById('b');
    let since = null, over = 0;
    for (const name of ['pointerenter', 'pointerdown', 'pointerup', 'pointerleave']) {
      button.addEventListener(name, () => { since = performance.now(); if (name === 'pointerenter') over = 1; if (name === 'pointerleave') over = 0; });
    }
    button.addEventListener('pointerdown', () => { throw new Error('눌렀을 때 난 오류'); });
    const clock = document.getElementById('clock').getContext('2d');
    const gl = document.getElementById('gl').getContext('webgl');
    const build = (fragment) => {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0, 1); }'], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.useProgram(program);
      return program;
    };
    build('void main() { broken }');
    const program = build('precision mediump float; uniform float over; void main() { gl_FragColor = vec4(over, 0, 1.0 - over, 1); }');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const draw = () => {
      clock.fillStyle = '#fff'; clock.fillRect(0, 0, 1000, 40);
      clock.fillStyle = '#000'; if (since !== null) clock.fillRect(0, 0, performance.now() - since, 40);
      gl.uniform1f(gl.getUniformLocation(program, 'over'), over);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      requestAnimationFrame(draw);
    };
    draw();`,
};

describe.skipIf(!capture)('moments in an installed browser', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'gdt-moments-test-'));
  });
  afterAll(async () => {
    await capture?.close();
    rmSync(dir, { recursive: true, force: true });
  }, 60000);

  it('tells a native drag apart from a broken one, and leaves drags by pointer events alone', async () => {
    const drag = (id: string) => [{ press: id }, { hover: '#to' }, { picture: '#to' }, { release: true }, { picture: '#to' }];
    const { moments } = parseMoments({
      native: drag('#native'),
      pointer: drag('#pointer'),
      prevented: drag('#prevented'),
      'prevented first': [{ press: '#prevented' }, { hover: '#to' }, { release: true }, ...drag('#native')],
      tall: [{ picture: '#tall' }],
    });
    const res = await capture!.captureScreen({
      documentHtml: `<style>div{height:60px}</style><div id="native" draggable="true"></div><div id="pointer"></div>
        <div id="prevented" draggable="true" ondragstart="event.preventDefault()"></div><div id="to"></div><div id="tall" style="height:2000px"></div>`,
      outDir: join(dir, 'drag'),
      actIds: ['default'],
      moments,
    });
    expect(res.moments.map(({ name }) => name)).toEqual(['pointer', 'pointer', 'prevented', 'prevented', 'tall']);
    expect(res.issues).toEqual([
      { kind: 'moment-note', message: expect.stringMatching(/^"native" stopped after 0 of 2 pictures: step 2 began a native drag/) },
      { kind: 'moment-note', message: expect.stringMatching(/^"prevented first" stopped after 0 of 2 pictures: step 5 began/) },
      { kind: 'moment-note', message: '"tall": the picture of #tall shows only the part of it inside the 1600x1200 view.' },
    ]);
  }, 60000);

  /** Lets a page tell the colour of a point of each picture, and how wide the dark bar in it is */
  const look = async (paths: string[]) => {
    const pictures = paths.map((path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`);
    const seen = await capture!.captureScreen({
      documentHtml: `<div id="gdt-stage-root"></div><script>(async () => {
        const out = [];
        for (const src of ${JSON.stringify(pictures)}) {
          const image = Object.assign(new Image(), { src });
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
          const context = canvas.getContext('2d', { willReadFrequently: true });
          context.drawImage(image, 0, 0);
          const point = (x, y) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3).map((v) => (v > 127 ? 1 : 0)).join('');
          const row = context.getImageData(0, 5, Math.min(1000, image.width), 1).data;
          let bar = 0;
          for (let i = 0; i < row.length; i += 4) if (row[i] < 128) bar += 1;
          out.push({ size: [image.width, image.height], bar, button: point(10, 70), shader: point(30, 130) });
        }
        console.warn(JSON.stringify(out));
      })()</script>`,
      outDir: join(dir, 'look'),
      actIds: ['default'],
      reportConsole: true,
    });
    return JSON.parse(seen.issues.find((issue) => issue.kind === 'console')!.message) as {
      size: number[];
      bar: number;
      button: string;
      shader: string;
    }[];
  };

  it('plays real input on the parts page, tells the real time, and passes on what went wrong', async () => {
    const ds = composeDesignSystem(DEFAULT_REGISTRY, createTasteComposition('Test'));
    const { moments } = parseMoments({
      still: [{ picture: true }],
      hover: [{ hover: '#b' }, { wait: 120 }, { picture: true }, { picture: '#clock' }, { leave: true }, { wait: 40 }, { picture: true }],
      press: [{ press: '#b' }, { wait: 60 }, { picture: true }, { release: true }, { wait: 40 }, { picture: true }],
      cancel: [{ press: '#b' }, { leave: true }, { release: true }, { wait: 40 }, { picture: true }, { hover: '#b' }, { wait: 40 }, { picture: true }],
      key: [{ key: 'Tab' }, { wait: 40 }, { picture: true }],
      focus: [{ focus: '#b' }, { wait: 40 }, { picture: true }],
      lost: [{ hover: '.nowhere' }, { picture: true }],
      invalid: [{ hover: '##' }, { picture: true }],
      far: [{ hover: '#far' }, { picture: '#far' }],
    });
    const res = await capture!.captureScreen({
      documentHtml: buildAuthoredPartsDocument(ds, parts),
      outDir: join(dir, 'moments'),
      actIds: ['default'],
      width: 1200,
      fitHeight: true,
      reportConsole: true,
      moments,
    });
    expect(res.ok).toBe(true);
    expect(res.moments.map(({ name }) => name)).toEqual(['still', 'hover', 'hover', 'hover', 'press', 'press', 'cancel', 'cancel', 'key', 'focus', 'far']);
    const seen = await look(res.moments.map(({ path }) => path));
    const [still, hovered, clock, left, pressed, released, canceled, hoveredAgain, tabbed, focused, far] = seen;
    const [GREY, GREEN, RED, BLUE] = ['111', '010', '100', '001'];
    expect(still).toMatchObject({ size: [1200, 1200], button: GREY, shader: BLUE });
    expect(hovered).toMatchObject({ button: GREEN, shader: RED });
    expect(clock!.size).toEqual([1000, 40]);
    expect(left).toMatchObject({ button: GREY, shader: BLUE });
    expect(pressed).toMatchObject({ button: RED, shader: RED });
    expect(released).toMatchObject({ button: GREEN });
    expect(canceled).toMatchObject({ button: GREY, shader: BLUE });
    // Not red: the button of the pointer came up outside
    expect(hoveredAgain).toMatchObject({ button: GREEN, shader: RED });
    expect(tabbed).toMatchObject({ button: BLUE, shader: BLUE });
    expect(focused).toMatchObject({ button: BLUE });
    expect(far!.size).toEqual([300, 60]);
    for (const [index, what] of [[1, 'hover #b'], [2, 'hover #b'], [3, 'leave'], [4, 'press #b'], [5, 'release']] as const) {
      const [, from, to, since] = /^(\d+)-(\d+) ms after (.*)$/.exec(res.moments[index]!.time)!;
      expect(since).toBe(what);
      // The page paints its clock a frame or two before the picture shows it
      expect(seen[index]!.bar).toBeGreaterThan(Number(from) - 100);
      expect(seen[index]!.bar).toBeLessThanOrEqual(Number(to) + 1);
    }
    const messages = (kind: string) => res.issues.filter((issue) => issue.kind === kind).map((issue) => issue.message);
    expect(messages('error')).toEqual(['스크립트 오류: Uncaught Error: 눌렀을 때 난 오류']);
    expect(messages('moment')).toEqual([
      '"lost" stopped after 0 of 1 pictures: step 1: .nowhere matches nothing.',
      '"invalid" stopped after 0 of 1 pictures: step 1: ## is not a valid selector.',
    ]);
    // The compile log is the script's own console.error; the other one comes from the browser
    expect(messages('console')).toEqual([
      expect.stringContaining('ERROR: 0:1:'),
      'WebGL: INVALID_OPERATION: useProgram: program not valid',
    ]);
  }, 90000);
});
