/**
 * @gdt/studio — The Studio's captures for hosts without Electron
 * The same functions as createScreenCapture (screen-capture.cjs), captureSpecimenPng and cropReferenceRegions (main.cjs),
 * in an installed Chrome or Edge.
 *
 * Owns: the specimen page, and which requests it may make. The screen capture itself is screen-capture.cjs, unchanged.
 * Must not know: the DevTools protocol (headless-browser.cjs), or what the pictures are for.
 */
const { mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHeadlessBrowser, findInstalledBrowser } = require('./headless-browser.cjs');
const { cropReferenceRegions } = require('./reference-crop.cjs');
const { createScreenCapture, isAllowedRequest } = require('./screen-capture.cjs');

const SPECIMEN = { width: 640, height: 400 };
const SPECIMEN_TIMEOUT_MS = 12000;
const CROP_TIMEOUT_MS = 30000;
const DEFAULT_NOTO_FONT =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap';
const FONT_STYLESHEET = /^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)\//i;

const escapeAttr = (text) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Same page as captureSpecimenPng in main.cjs, which cannot be loaded outside Electron */
function buildSpecimenDocument({ html, css, fontImports, backdropColor }) {
  const fonts = (Array.isArray(fontImports) ? fontImports : [])
    .map((url) => String(url || '').trim())
    .filter((url) => FONT_STYLESHEET.test(url));
  const fontLinks = [...new Set([DEFAULT_NOTO_FONT, ...fonts])]
    .map((url) => `<link rel="stylesheet" href="${escapeAttr(url)}" />`)
    .join('\n');
  const safeHtml = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  const safeCss = String(css || '').replace(/<\/style>/gi, '');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://fastly.jsdelivr.net https://unpkg.com; font-src https://fonts.gstatic.com https://cdn.jsdelivr.net https://fastly.jsdelivr.net https://unpkg.com data:; img-src data:;" />
${fontLinks}
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: ${SPECIMEN.width}px;
  height: ${SPECIMEN.height}px;
  overflow: hidden;
  background: ${backdropColor};
  font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif;
  -webkit-font-smoothing: antialiased;
}
${safeCss}
</style>
</head>
<body>${safeHtml}</body>
</html>`;
}

function withTimeLimit(work, ms, message) {
  let timer;
  const late = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Decodes and cuts a picture in the page. It is handed over as data, so the page loads nothing */
async function openImageInPage(page, path) {
  const source = JSON.stringify(`data:image/png;base64,${readFileSync(path).toString('base64')}`);
  const [width, height] = await page.executeJavaScript(
    `(async () => {
      window.picture = new Image();
      picture.src = ${source};
      await picture.decode();
      return [picture.naturalWidth, picture.naturalHeight];
    })()`
  );
  return {
    width,
    height,
    async crop(box, size) {
      const url = await page.executeJavaScript(
        `(() => {
          const canvas = Object.assign(document.createElement('canvas'), ${JSON.stringify(size)});
          const context = canvas.getContext('2d');
          context.imageSmoothingQuality = 'high';
          context.drawImage(picture, ${[box.x, box.y, box.width, box.height, 0, 0, size.width, size.height].join(', ')});
          return canvas.toDataURL('image/png');
        })()`
      );
      return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    },
  };
}

/** @param findBrowser () => path of a Chromium browser, or null */
function createHeadlessCapture({ findBrowser = findInstalledBrowser } = {}) {
  const executable = findBrowser();
  if (!executable) return null;
  const browser = createHeadlessBrowser(executable);
  const { app, session, BrowserWindow } = browser.electron;
  const runScreenCapture = createScreenCapture({ app, session, BrowserWindow, openInput: (contents) => contents.openInput() });
  const failed = (err) => ({ ok: false, error: err instanceof Error ? err.message : String(err) });

  const captureScreen = (options) => browser.use(() => runScreenCapture(options)).catch(failed);
  // See createScreenCapture: this browser looks up no names and has only the gate as a way out
  captureScreen.isSealed = true;

  const captureSpecimen = async ({ html, css, fontImports = [], outPath, backdropColor = '#1c1c1e' }) => {
    mkdirSync(dirname(outPath), { recursive: true });
    const pagePath = `${outPath}.render.html`;
    const pageUrl = pathToFileURL(pagePath).href;
    writeFileSync(pagePath, buildSpecimenDocument({ html, css, fontImports, backdropColor }), 'utf8');
    const specimenSession = session.fromPartition('gdt-specimen-capture');
    specimenSession.webRequest.onBeforeRequest((details, done) => {
      done({ cancel: !(FONT_STYLESHEET.test(details.url) || isAllowedRequest(details)) });
    });
    const win = new BrowserWindow({ ...SPECIMEN, webPreferences: { session: specimenSession } });
    try {
      const picture = async () => {
        await win.loadURL(pageUrl);
        await win.webContents.executeJavaScript(
          'Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 3000))]).then(() => true)'
        );
        await new Promise((done) => setTimeout(done, 450));
        return win.webContents.capturePage({ x: 0, y: 0, ...SPECIMEN });
      };
      const image = await withTimeLimit(picture(), SPECIMEN_TIMEOUT_MS, '시안 렌더링 시간이 초과되었습니다');
      if (image.isEmpty()) throw new Error('Captured image is empty');
      writeFileSync(outPath, image.toPNG());
      return { ok: true, path: outPath };
    } finally {
      win.destroy();
      rmSync(pagePath, { force: true });
    }
  };

  const cropRegions = async (imagePaths, uiRegions, outDir) => {
    // A session without a handler of its own lets nothing load
    const win = new BrowserWindow({ ...SPECIMEN, webPreferences: { session: session.fromPartition('gdt-reference-crop') } });
    const crop = async () => {
      await win.loadURL('data:text/html,');
      return cropReferenceRegions(imagePaths, uiRegions, outDir, (path) => openImageInPage(win.webContents, path));
    };
    try {
      return await withTimeLimit(crop(), CROP_TIMEOUT_MS, '참고 이미지를 자르는 시간이 초과되었습니다');
    } finally {
      win.destroy();
    }
  };

  return {
    captureScreen,
    captureSpecimenPng: (options) => browser.use(() => captureSpecimen(options)).catch(failed),
    /** Without any crop the whole reference images are used */
    cropReferenceRegions: (...args) => browser.use(() => cropRegions(...args)).catch(() => []),
    /** Ends the browser and removes its profile. A later capture starts a new one */
    close: browser.close,
  };
}

module.exports = { createHeadlessCapture };
