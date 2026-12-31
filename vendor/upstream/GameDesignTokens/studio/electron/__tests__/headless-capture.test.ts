import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Shot = { actId: string; path: string };
type Captured = {
  ok: boolean;
  error?: string;
  shots: Shot[];
  issues: { kind: string; message: string }[];
  uncapturedHeight: number;
};
type Capture = {
  captureScreen: (options: Record<string, unknown>) => Promise<Captured>;
  captureSpecimenPng: (options: Record<string, unknown>) => Promise<{ ok: boolean; path?: string; error?: string }>;
  cropReferenceRegions: (
    images: string[],
    regions: Record<string, unknown>[],
    outDir: string
  ) => Promise<{ path: string; label: string; refIndex: number }[]>;
  close: () => Promise<void>;
};
const { createHeadlessCapture } = createRequire(import.meta.url)('../headless-capture.cjs') as {
  createHeadlessCapture: (options?: { findBrowser?: () => string | null }) => Capture | null;
};

type Runner = { executeJavaScript: (code: string) => Promise<unknown> };
type HeadlessWindow = {
  loadURL: (url: string) => Promise<void>;
  destroy: () => void;
  webContents: Runner & { mainFrame: { frames: Runner[] } };
};
const { createHeadlessBrowser, findInstalledBrowser } = createRequire(import.meta.url)('../headless-browser.cjs') as {
  findInstalledBrowser: () => string | null;
  createHeadlessBrowser: (executable: string) => {
    electron: { session: { fromPartition: () => unknown }; BrowserWindow: new (options: Record<string, unknown>) => HeadlessWindow };
    use: (work: () => Promise<void>) => Promise<void>;
    close: () => Promise<void>;
  };
};

const capture = createHeadlessCapture();
const pngSize = (path: string) => {
  const png = readFileSync(path);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

it('is not offered without a browser', () => {
  expect(createHeadlessCapture({ findBrowser: () => null })).toBeNull();
});

describe.skipIf(!capture)('capture in an installed browser', () => {
  let dir: string;
  let server: Server;
  let origin: string;
  const reached: string[] = [];

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'gdt-headless-test-'));
    server = createServer((req, res) => {
      reached.push(String(req.url));
      res.setHeader('access-control-allow-origin', '*');
      res.end();
    });
    server.on('upgrade', (req, socket) => {
      reached.push(`WS ${req.url}`);
      socket.destroy();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await capture?.close();
    server.close();
    rmSync(dir, { recursive: true, force: true });
    expect(readdirSync(tmpdir()).filter((name) => name.startsWith(`gdt-capture-${process.pid}-`))).toEqual([]);
    // close() is bounded: 5 s to end when asked, up to 10 s for the force-ending command and 10 s more for the
    // process, then about 12 s of tries to remove the profile
  }, 60000);

  it('shows each act, reports what is wrong, and reaches only the named assets', async () => {
    const socket = `${origin.replace('http', 'ws')}`;
    const res = await capture!.captureScreen({
      documentHtml: `<style>body{margin:0}#gdt-stage-root{position:relative;height:900px}</style>
        <div id="gdt-stage-root"><h1 id="t">기본</h1><img src="${origin}/api/assets/file/sword"><img src="${origin}/api/secret">
        <p style="width:40px;overflow:hidden;white-space:nowrap">잘리는 긴 글자입니다</p></div>
        <script>
        addEventListener('message', (e) => { t.textContent = e.data.actId; t.style.fontSize = '90px'; });
        fetch('${origin}/fetched').catch(() => {});
        new WebSocket('${socket}/page');
        new Worker(URL.createObjectURL(new Blob(["new WebSocket('${socket}/worker')"])));
        console.error('[GDT Screen JS]', new TypeError('기록한 오류'));
        throw new Error('일부러 낸 오류');
        </script>`,
      outDir: join(dir, 'screen'),
      actIds: ['default', 'dialog'],
      assetOrigin: origin,
    });
    expect(res.error).toBeUndefined();
    expect(res.shots.map((shot) => shot.actId)).toEqual(['default', 'dialog']);
    expect(pngSize(res.shots[0]!.path)).toEqual([1600, 900]);
    expect(readFileSync(res.shots[0]!.path).equals(readFileSync(res.shots[1]!.path))).toBe(false);
    expect(res.issues.map((issue) => issue.message)).toEqual([
      '스크립트 오류: [GDT Screen JS] TypeError: 기록한 오류',
      '스크립트 오류: Uncaught Error: 일부러 낸 오류',
      '글자가 잘립니다: "잘리는 긴 글자입니다" (P)',
    ]);
    expect(reached).toEqual(['/api/assets/file/sword']);
  }, 60000);

  it('splits a tall page into pictures and tells what was left out', async () => {
    const res = await capture!.captureScreen({
      documentHtml: '<body style="margin:0"><div id="gdt-stage-root" style="height:10000px">긴 화면</div>',
      outDir: join(dir, 'tall'),
      actIds: ['default'],
      width: 1200,
      fitHeight: true,
    });
    expect(res.shots.map((shot) => pngSize(shot.path))).toEqual(Array(8).fill([1200, 1200]));
    expect(res.uncapturedHeight).toBe(400);
  }, 60000);

  it('names disabled controls that still react to the pointer, by the cascade of the page', async () => {
    const documentHtml = `<style>
      button{transition:color 1s}
      .bad:hover{color:red} .bad:disabled{opacity:.4}
      .chip:hover > i{background:red}
      .good:hover{color:red} .good:disabled{color:gray}
      .guarded:not(:disabled):hover{color:red}
      .through:hover{color:red} .through:disabled{pointer-events:none}
      </style><div id="gdt-stage-root"><button class="bad" disabled>가</button><button class="chip" disabled><i>나</i></button>
      <button class="good" disabled>다</button><button class="guarded" disabled>라</button><button class="bad on">마</button><button class="through" disabled>바</button></div>`;
    const options = { documentHtml, outDir: join(dir, 'states'), actIds: ['default'] };
    const res = await capture!.captureScreen({ ...options, checkStates: true });
    expect(res.issues).toEqual([
      { kind: 'state', message: '비활성인데 마우스를 올리면 모습이 바뀝니다: bad (color)' },
      { kind: 'state', message: '비활성인데 마우스를 올리면 모습이 바뀝니다: chip (background-color)' },
    ]);
    expect((await capture!.captureScreen(options)).issues).toEqual([]);
  }, 60000);

  it('names a frame that is gone instead of waiting for it', async () => {
    const browser = createHeadlessBrowser(findInstalledBrowser()!);
    try {
      await browser.use(async () => {
        const win = new browser.electron.BrowserWindow({ width: 100, height: 100, webPreferences: { session: browser.electron.session.fromPartition() } });
        await win.loadURL('data:text/html,<iframe sandbox="allow-scripts" srcdoc="<p>x</p>"></iframe>');
        const [frame] = win.webContents.mainFrame.frames;
        expect(await frame!.executeJavaScript('1 + 1')).toBe(2);
        await win.webContents.executeJavaScript(`document.querySelector('iframe').remove()`);
        await expect(frame!.executeJavaScript('1 + 1')).rejects.toThrow('화면 프레임을 찾지 못했습니다');
        win.destroy();
      });
    } finally {
      await browser.close();
    }
  }, 60000);

  it('takes a specimen, also while a screen is being captured', async () => {
    const outPath = join(dir, 'specimen', 'a.png');
    const [screen, specimen] = await Promise.all([
      capture!.captureScreen({ documentHtml: '<p>화면</p>', outDir: join(dir, 'both'), actIds: ['default'] }),
      capture!.captureSpecimenPng({ html: '<b>시안</b>', css: 'b{color:gold}', outPath }),
    ]);
    expect(screen.ok).toBe(true);
    expect(specimen).toEqual({ ok: true, path: outPath });
    expect(pngSize(outPath)).toEqual([640, 400]);
    expect(readdirSync(join(dir, 'specimen'))).toEqual(['a.png']);
  }, 60000);

  it('cuts the UI regions out of a reference, and leaves out what cannot be cut', async () => {
    const image = join(dir, 'reference.png');
    // 640x400: left half red, right half blue
    await capture!.captureSpecimenPng({
      html: '<i></i>',
      css: 'body{background:linear-gradient(90deg,#f00 50%,#00f 50%)}',
      outPath: image,
    });
    const broken = join(dir, 'broken.png');
    writeFileSync(broken, 'not a picture');
    const outDir = join(dir, 'crops');
    const crops = await capture!.cropReferenceRegions(
      [image, broken],
      [
        { refIndex: 0, x: 0.55, y: 0.1, w: 0.2, h: 0.2, label: '버튼' },
        { refIndex: 1, x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
        { refIndex: 0, x: 0, y: 0.1, w: 0.7, h: 0.5 },
        { refIndex: 0, x: 0.1, y: 0.1, w: 0.5, h: 0.5, label: '네 번째' },
      ],
      outDir
    );
    expect(crops).toEqual([
      { path: join(outDir, 'ui-crop-1.png'), label: '버튼', refIndex: 0 },
      { path: join(outDir, 'ui-crop-2.png'), label: 'UI 크롬 영역 2', refIndex: 0 },
    ]);
    // 24% x 24% with the padding, twice as large because it is small; 72% x 54% as it is
    expect(crops.map((crop) => pngSize(crop.path))).toEqual([[308, 192], [461, 216]]);
    // The first crop lies fully in the blue half
    const seen = join(dir, 'seen.png');
    const blue = join(dir, 'blue.png');
    const picture = `data:image/png;base64,${readFileSync(crops[0]!.path).toString('base64')}`;
    await capture!.captureSpecimenPng({ html: `<img src="${picture}">`, css: 'img{display:block}', outPath: seen });
    await capture!.captureSpecimenPng({ html: '<p></p>', css: 'p{margin:0;width:308px;height:192px;background:#00f}', outPath: blue });
    expect(readFileSync(seen).equals(readFileSync(blue))).toBe(true);
    expect(await capture!.cropReferenceRegions([broken], [{ x: 0, y: 0, w: 0.5, h: 0.5 }], outDir)).toEqual([]);
  }, 60000);
});
