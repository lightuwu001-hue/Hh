/**
 * @gdt/studio — Pictures for feedback memos.
 * The mockup runs in an opaque-origin iframe, so the page cannot read its pixels; the main process can.
 * Files go next to ui-feedback.json rather than into gdt-workspace/, whose watcher reloads the studio
 * on every change and could drop a memo that is still being saved.
 */

const { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { isAbsolute, join, relative, resolve, sep } = require('node:path');

const PICTURE_DIR = 'ui-feedback-pictures';
const PICTURE_ROUTE = '/api/feedback-pictures/';
const PICTURE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}-(before|after)\.png$/;
const ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const MAX_WIDTH = 1600;
/** The screen renderer needs about 2 seconds per state and stops after 30 */
const ACTS_PER_RUN = 8;

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;

const messageOf = (err) => (err instanceof Error ? err.message : String(err));

function pictureName(itemId, phase) {
  if (typeof itemId !== 'string' || !ITEM_ID.test(itemId)) throw new Error('잘못된 메모 ID입니다');
  return `${itemId}-${phase}.png`;
}

/** Whole-pixel rectangle inside width x height, or an error when it is not a usable area */
function cleanRect(rect, width, height) {
  const values = [rect?.x, rect?.y, rect?.width, rect?.height];
  if (!values.every((v) => typeof v === 'number' && Number.isFinite(v))) throw new Error('잘못된 그림 영역입니다');
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(width, Math.ceil(rect.x + rect.width)) - x;
  const h = Math.min(height, Math.ceil(rect.y + rect.height)) - y;
  if (w < 1 || h < 1) throw new Error('그림 영역이 화면 밖에 있습니다');
  return { x, y, width: w, height: h };
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A half-written file has no closing IEND chunk */
function isWholePng(data) {
  return data.subarray(0, 8).equals(PNG_START) && data.subarray(-8, -4).toString('latin1') === 'IEND';
}

/** Absolute path of an existing picture, or null. Links that lead out of the folder are refused. */
function findPicture(workspaceDir, name) {
  if (typeof name !== 'string' || !PICTURE_NAME.test(name)) return null;
  const dir = resolve(workspaceDir, PICTURE_DIR);
  const file = join(dir, name);
  if (!existsSync(file)) return null;
  const rel = relative(realpathSync(dir), realpathSync(file));
  return rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? null : file;
}

/**
 * Answers GET /api/feedback-pictures/<name> and DELETE /api/feedback-pictures/<itemId>, which removes
 * both pictures of a memo. Returns false for any other path.
 * Only the studio page may use them, not other sites or the sandboxed mockup (Origin: null).
 */
function serveFeedbackPicture(req, res, workspaceDir) {
  const { pathname } = new URL(req.url || '/', 'http://127.0.0.1');
  if (!pathname.startsWith(PICTURE_ROUTE)) return false;
  const fail = (status, text) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(text);
    return true;
  };
  const host = String(req.headers.host ?? '').toLowerCase();
  const { origin } = req.headers;
  const site = req.headers['sec-fetch-site'];
  if (
    !LOOPBACK_HOST.test(host) ||
    (origin !== undefined && origin.toLowerCase() !== `http://${host}`) ||
    (site !== undefined && site !== 'same-origin' && site !== 'none')
  ) {
    return fail(403, 'Forbidden');
  }
  if (req.method === 'DELETE') {
    const itemId = pathname.slice(PICTURE_ROUTE.length);
    if (!ITEM_ID.test(itemId)) return fail(400, 'Bad memo id');
    try {
      for (const phase of ['before', 'after']) {
        const picture = findPicture(workspaceDir, pictureName(itemId, phase));
        if (picture) rmSync(picture);
      }
    } catch (err) {
      return fail(500, messageOf(err));
    }
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
    return true;
  }
  if (req.method !== 'GET') return fail(405, 'Method not allowed');
  let data;
  try {
    // Valid names have no characters that need decoding
    const file = findPicture(workspaceDir, pathname.slice(PICTURE_ROUTE.length));
    if (!file) return fail(404, 'Not found');
    data = readFileSync(file);
  } catch (err) {
    return fail(500, messageOf(err));
  }
  res.writeHead(200, {
    'Content-Type': 'image/png',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
  return true;
}

/**
 * Copies the pictures named in the AI payload into the agent's own folder and points the payload at the copies.
 * A missing, unreadable or damaged picture is left out; its memo still goes to the agent.
 */
function copyFeedbackPictures({ workspaceDir, outDir, openFeedback }) {
  const copyOne = (path) => {
    const name = typeof path === 'string' && path.startsWith(`${PICTURE_DIR}/`) ? path.slice(PICTURE_DIR.length + 1) : '';
    try {
      const source = findPicture(workspaceDir, name);
      if (!source) return undefined;
      const data = readFileSync(source);
      if (!isWholePng(data)) throw new Error('손상된 PNG입니다');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, name), data);
      return `feedback/${name}`;
    } catch (err) {
      console.warn(`[gdt] 메모 그림을 AI에게 보내지 못했습니다: ${path} (${messageOf(err)})`);
      return undefined;
    }
  };
  return openFeedback.map((item) => ({
    ...item,
    picturePath: copyOne(item.picturePath),
    previousAttemptPicturePath: copyOne(item.previousAttemptPicturePath),
  }));
}

/**
 * @param getWorkspaceDir () => string
 * @param captureScreen the function made by createScreenCapture in screen-capture.cjs
 * @param nativeImage Electron's nativeImage
 */
function createFeedbackCapture({ getWorkspaceDir, captureScreen, nativeImage }) {
  const save = (workspaceDir, itemId, phase, image) => {
    if (image.isEmpty()) throw new Error('찍은 그림이 비어 있습니다');
    const name = pictureName(itemId, phase);
    const dir = resolve(workspaceDir, PICTURE_DIR);
    mkdirSync(dir, { recursive: true });
    const output = image.getSize().width > MAX_WIDTH ? image.resize({ width: MAX_WIDTH }) : image;
    writeFileSync(join(dir, name), output.toPNG());
    return `${PICTURE_DIR}/${name}`;
  };

  /** Only the studio page itself, never a frame inside it */
  const assertStudioPage = (event) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('스튜디오 화면에서만 그림을 찍을 수 있습니다');
    }
  };

  /** Pictures what the user sees now. `rect` is in page (CSS) pixels. */
  async function captureLive(event, request) {
    try {
      assertStudioPage(event);
      pictureName(request?.itemId, 'before');
      const workspaceDir = getWorkspaceDir();
      const zoom = event.sender.getZoomFactor();
      const r = request.rect ?? {};
      const rect = cleanRect(
        { x: r.x * zoom, y: r.y * zoom, width: r.width * zoom, height: r.height * zoom },
        Infinity,
        Infinity
      );
      const image = await event.sender.capturePage(rect);
      return { ok: true, path: save(workspaceDir, request.itemId, 'before', image) };
    } catch (err) {
      return { ok: false, error: messageOf(err) };
    }
  }

  /** Renders the revised screen off screen, once per state, and cuts one picture per memo */
  async function captureAfter(event, request) {
    const pictures = [];
    const errors = [];
    let tempDir;
    try {
      assertStudioPage(event);
      const shots = Array.isArray(request?.shots) ? request.shots : [];
      const workspaceDir = getWorkspaceDir();
      // The renderer never switches back to 'default', so that state has to come first
      const actIds = [...new Set(shots.map((s) => String(s.actId)))].sort(
        (a, b) => Number(b === 'default') - Number(a === 'default')
      );
      tempDir = mkdtempSync(join(tmpdir(), 'gdt-feedback-'));
      for (let i = 0; i < actIds.length; i += ACTS_PER_RUN) {
        const result = await captureScreen({
          documentHtml: String(request.documentHtml ?? ''),
          outDir: join(tempDir, String(i)),
          actIds: actIds.slice(i, i + ACTS_PER_RUN),
          assetOrigin: event.senderFrame.origin,
        });
        if (!result.ok) {
          errors.push(result.error);
          continue;
        }
        for (const { actId, path } of result.shots) {
          const full = nativeImage.createFromPath(path);
          const size = full.getSize();
          for (const shot of shots.filter((s) => String(s.actId) === actId)) {
            try {
              const image = full.crop(cleanRect(shot.crop, size.width, size.height));
              pictures.push({ itemId: shot.itemId, path: save(workspaceDir, shot.itemId, 'after', image) });
            } catch (err) {
              errors.push(messageOf(err));
            }
          }
        }
      }
      return pictures.length === 0 && errors.length > 0
        ? { ok: false, error: errors[0] }
        : { ok: true, pictures, errors };
    } catch (err) {
      return { ok: false, error: messageOf(err) };
    } finally {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    }
  }

  return { captureLive, captureAfter };
}

module.exports = {
  PICTURE_DIR,
  copyFeedbackPictures,
  createFeedbackCapture,
  serveFeedbackPicture,
};
