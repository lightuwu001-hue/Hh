import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
type Reply = { ok: boolean; path?: string; error?: string; errors?: string[]; pictures?: Array<{ itemId: string; path: string }> };
const { copyFeedbackPictures, createFeedbackCapture, serveFeedbackPicture } = require('../feedback-capture.cjs') as {
  copyFeedbackPictures: (o: Record<string, unknown>) => Array<Record<string, unknown>>;
  createFeedbackCapture: (o: Record<string, unknown>) => Record<'captureLive' | 'captureAfter', (e: unknown, r: unknown) => Promise<Reply>>;
  serveFeedbackPicture: (req: unknown, res: unknown, dir: string) => boolean;
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gdt-capture-test-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const image = (tag: string, width = 1600, height = 900) => ({
  isEmpty: () => false,
  getSize: () => ({ width, height }),
  resize: ({ width: w }: { width: number }) => image(`${tag}@${w}`, w),
  crop: (r: { x: number; y: number; width: number; height: number }) =>
    image(`${tag}[${r.x},${r.y},${r.width},${r.height}]`, r.width, r.height),
  toPNG: () => Buffer.from(tag),
});

function studioEvent(zoom = 1) {
  const mainFrame = {};
  const rects: unknown[] = [];
  const sender = {
    mainFrame,
    getZoomFactor: () => zoom,
    capturePage: async (rect: unknown) => {
      rects.push(rect);
      return image('live');
    },
  };
  return { event: { sender, senderFrame: mainFrame }, rects };
}

function createCapture(captureScreen: unknown = null) {
  return createFeedbackCapture({
    getWorkspaceDir: () => dir,
    captureScreen,
    nativeImage: { createFromPath: (p: string) => image(readFileSync(p, 'utf8')) },
  });
}

describe('live picture', () => {
  it('saves the area next to ui-feedback.json and returns a relative path', async () => {
    const { event, rects } = studioEvent(1.5);
    const reply = await createCapture().captureLive(event, {
      itemId: 'fb_001_ab12',
      rect: { x: 10, y: 20, width: 100, height: 50 },
    });
    expect(reply).toEqual({ ok: true, path: 'ui-feedback-pictures/fb_001_ab12-before.png' });
    expect(rects).toEqual([{ x: 15, y: 30, width: 150, height: 75 }]);
    expect(readFileSync(join(dir, reply.path!), 'utf8')).toBe('live');
  });

  it('refuses frames inside the page, unsafe IDs and bad areas', async () => {
    const { event, rects } = studioEvent();
    const rect = { x: 0, y: 0, width: 10, height: 10 };
    const { captureLive } = createCapture();
    expect((await captureLive({ ...event, senderFrame: {} }, { itemId: 'a', rect })).ok).toBe(false);
    expect((await captureLive(event, { itemId: '../a', rect })).ok).toBe(false);
    expect((await captureLive(event, { itemId: 'a', rect: { ...rect, width: Number.NaN } })).ok).toBe(false);
    expect((await captureLive(event, { itemId: 'a' })).ok).toBe(false);
    expect(rects).toEqual([]);
    expect(existsSync(join(dir, 'ui-feedback-pictures'))).toBe(false);
  });
});

describe('pictures after a fix', () => {
  const crop = { x: 100, y: 50, width: 320, height: 200 };
  const shots = [
    { itemId: 'a', actId: 'confirm', crop },
    { itemId: 'b', actId: 'default', crop },
    { itemId: 'c', actId: 'confirm', crop: { ...crop, x: 5000 } },
  ];

  it('renders each state once, default first, and cuts one picture per memo', async () => {
    const runs: string[][] = [];
    const captureScreen = async ({ outDir, actIds }: { outDir: string; actIds: string[] }) => {
      runs.push(actIds);
      mkdirSync(outDir, { recursive: true });
      return {
        ok: true,
        shots: actIds.map((actId) => {
          const path = join(outDir, `${actId}.png`);
          writeFileSync(path, actId);
          return { actId, path };
        }),
      };
    };
    const reply = await createCapture(captureScreen).captureAfter(studioEvent().event, { documentHtml: '<p>', shots });
    expect(runs).toEqual([['default', 'confirm']]);
    expect(reply.pictures!.map((p) => p.itemId).sort()).toEqual(['a', 'b']);
    expect(reply.errors).toHaveLength(1);
    expect(readFileSync(join(dir, 'ui-feedback-pictures/a-after.png'), 'utf8')).toBe('confirm[100,50,320,200]');
  });

  it('reports a failed render', async () => {
    const capture = createCapture(async () => ({ ok: false, error: '시간 초과' }));
    expect(await capture.captureAfter(studioEvent().event, { documentHtml: '', shots })).toEqual({
      ok: false,
      error: '시간 초과',
    });
  });
});

describe('reading pictures', () => {
  beforeEach(() => {
    mkdirSync(join(dir, 'ui-feedback-pictures'));
    writeFileSync(join(dir, 'ui-feedback-pictures', 'a-before.png'), 'png');
    writeFileSync(join(dir, 'ui-feedback.json'), 'secret');
  });

  function get(url: string, headers: Record<string, string> = {}, method = 'GET') {
    let status = 0;
    const handled = serveFeedbackPicture(
      { url, method, headers: { host: '127.0.0.1:5177', ...headers } },
      { writeHead: (s: number) => (status = s), end: () => undefined },
      dir
    );
    return handled ? status : null;
  }

  it('serves only pictures, only to the studio page', () => {
    const url = '/api/feedback-pictures/a-before.png';
    expect(get(`${url}?t=1`)).toBe(200);
    expect(get(url, { origin: 'http://127.0.0.1:5177', 'sec-fetch-site': 'same-origin' })).toBe(200);
    expect(get('/api/workspace')).toBeNull();
    expect(get('/api/feedback-pictures/b-before.png')).toBe(404);
    expect(get('/api/feedback-pictures/..%2Fui-feedback.json')).toBe(404);
    expect(get(url, { host: 'evil.example' })).toBe(403);
    expect(get(url, { origin: 'null' })).toBe(403);
    expect(get(url, { 'sec-fetch-site': 'cross-site' })).toBe(403);
    expect(get(url, {}, 'POST')).toBe(405);
  });

  it('deletes both pictures of one memo, only for the studio page', () => {
    const pictures = join(dir, 'ui-feedback-pictures');
    writeFileSync(join(pictures, 'a-after.png'), 'png');
    writeFileSync(join(pictures, 'b-before.png'), 'png');
    const url = '/api/feedback-pictures/a';
    expect(get(url, { origin: 'https://evil.example' }, 'DELETE')).toBe(403);
    expect(existsSync(join(pictures, 'a-before.png'))).toBe(true);
    expect(get(url, {}, 'DELETE')).toBe(204);
    expect(readdirSync(pictures)).toEqual(['b-before.png']);
    expect(get(url, {}, 'DELETE')).toBe(204);
    expect(get('/api/feedback-pictures/..%2Fx', {}, 'DELETE')).toBe(400);
  });

  it('copies payload pictures into the agent folder and drops the rest', () => {
    const outDir = join(dir, 'agent', 'feedback');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    writeFileSync(join(dir, 'ui-feedback-pictures', 'a-before.png'), Buffer.from(png, 'base64'));
    const [item] = copyFeedbackPictures({
      workspaceDir: dir,
      outDir,
      openFeedback: [
        {
          id: 'a',
          picturePath: 'ui-feedback-pictures/a-before.png',
          previousAttemptPicturePath: 'ui-feedback-pictures/../ui-feedback.json',
        },
      ],
    });
    expect(item).toEqual({ id: 'a', picturePath: 'feedback/a-before.png', previousAttemptPicturePath: undefined });
    expect(existsSync(join(outDir, 'a-before.png'))).toBe(true);
  });
});
