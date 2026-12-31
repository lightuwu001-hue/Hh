const { createServer } = require('node:http');
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, session, shell } = require('electron');
const { resolveMcpSetup, setVisualHelpers, syncActiveWorkspacePointer } = require('./ai-bridge.cjs');
const { createScreenCapture } = require('./screen-capture.cjs');
const { cropReferenceRegions } = require('./reference-crop.cjs');
const { createFeedbackCapture } = require('./feedback-capture.cjs');
const { createStudioServer } = require('./studio-server.cjs');

const electronDir = __dirname;
const studioDir = resolve(electronDir, '..');
const distDir = resolve(studioDir, 'dist');
const defaultRepoRoot = resolve(studioDir, '..');

function resolveInitialWorkspaceDir() {
  if (process.env.GDT_WORKSPACE_DIR) {
    return resolve(process.env.GDT_WORKSPACE_DIR);
  }
  if (!app.isPackaged) {
    return defaultRepoRoot;
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return resolve(process.env.PORTABLE_EXECUTABLE_DIR);
  }
  const docsDefault = join(app.getPath('documents'), 'GameDesignTokens');
  try {
    mkdirSync(docsDefault, { recursive: true });
  } catch {
    // Ignore mkdir error
  }
  return docsDefault;
}

let activeWorkspaceDir = defaultRepoRoot;

const studio = createStudioServer({
  host: 'desktop',
  getWorkspaceDir: () => activeWorkspaceDir,
  distDir,
  getMcpSetup: () =>
    resolveMcpSetup(activeWorkspaceDir, app.isPackaged ? studioDir : defaultRepoRoot, app.getPath('userData')),
});

function startEmbeddedServer() {
  studio.openWorkspace(activeWorkspaceDir);
  return new Promise((resolvePort) => {
    const server = createServer(studio.handle);
    server.requestTimeout = 0;
    server.headersTimeout = 0;
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePort(typeof addr === 'object' && addr ? addr.port : 5177);
    });
  });
}

const DEFAULT_CAPTURE_NOTO_FONT =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap';

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function openReferenceImage(path) {
  const img = nativeImage.createFromPath(path);
  if (img.isEmpty()) return null;
  const { width, height } = img.getSize();
  return {
    width,
    height,
    crop(box, size) {
      const cropped = img.crop(box);
      if (cropped.isEmpty()) return null;
      const isSameSize = size.width === box.width && size.height === box.height;
      return (isSameSize ? cropped : cropped.resize({ ...size, quality: 'good' })).toPNG();
    },
  };
}

let captureQueue = Promise.resolve();

function captureSpecimenPng({ html, css, fontImports = [], outPath, backdropColor = '#1c1c1e' }) {
  const run = async () => {
    if (!app.isReady()) return { ok: false, error: 'Electron app not ready' };
    mkdirSync(dirname(outPath), { recursive: true });

    const urls = new Set([DEFAULT_CAPTURE_NOTO_FONT]);
    for (const rawUrl of Array.isArray(fontImports) ? fontImports : []) {
      const u = String(rawUrl || '').trim();
      if (/^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)\//i.test(u)) {
        urls.add(u);
      }
    }
    const fontLinks = [...urls]
      .map((u) => `<link rel="stylesheet" href="${escapeHtmlAttr(u)}" />`)
      .join('\n');

    const safeHtml = String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    const safeCss = String(css || '').replace(/<\/style>/gi, '');

    const doc = `<!DOCTYPE html>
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
  width: 640px;
  height: 400px;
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

    const htmlPath = `${outPath}.render.html`;
    writeFileSync(htmlPath, doc, 'utf8');

    const win = new BrowserWindow({
      width: 640,
      height: 400,
      show: false,
      frame: false,
      useContentSize: true,
      enableLargerThanScreen: true,
      backgroundColor: backdropColor,
      webPreferences: {
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    let latestPaint = null;
    try {
      win.webContents.setFrameRate(30);
      win.webContents.on('paint', (_evt, _dirty, image) => {
        if (image && !image.isEmpty()) latestPaint = image;
      });

      await Promise.race([
        win.loadFile(htmlPath),
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new Error('Offscreen specimen load timed out')), 6000)
        ),
      ]);

      // Wait briefly for webfont paint stabilization
      await new Promise((r) => setTimeout(r, 450));

      let captured = null;
      try {
        captured = await win.webContents.capturePage({ x: 0, y: 0, width: 640, height: 400 });
      } catch {
        captured = null;
      }
      const finalImg = captured && !captured.isEmpty() ? captured : latestPaint;
      if (!finalImg || finalImg.isEmpty()) {
        return { ok: false, error: 'Captured image is empty' };
      }
      writeFileSync(outPath, finalImg.toPNG());
      return { ok: true, path: outPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      try {
        if (!win.isDestroyed()) win.destroy();
      } catch {
        // Ignore window destroy error
      }
      try {
        if (existsSync(htmlPath)) require('node:fs').rmSync(htmlPath, { force: true });
      } catch {
        // Ignore temp html cleanup error
      }
    }
  };

  const next = captureQueue.then(run, run);
  captureQueue = next.catch(() => {});
  return next;
}

let mainWindow = null;

const captureScreen = createScreenCapture({ app, BrowserWindow, session });
const feedbackCapture = createFeedbackCapture({
  getWorkspaceDir: () => activeWorkspaceDir,
  captureScreen,
  nativeImage,
});

async function createDesktopWindow() {
  activeWorkspaceDir = resolveInitialWorkspaceDir();
  syncActiveWorkspacePointer(activeWorkspaceDir, app.getPath('userData'));
  setVisualHelpers({
    cropReferenceRegions: (images, regions, outDir) => cropReferenceRegions(images, regions, outDir, openReferenceImage),
    captureSpecimenPng,
    captureScreen,
  });
  Menu.setApplicationMenu(null);

  const port = await startEmbeddedServer();
  const appUrl = process.env.GDT_DEV_SERVER_URL || `http://127.0.0.1:${port}`;

  mainWindow = new BrowserWindow({
    width: 1520,
    height: 940,
    minWidth: 1080,
    minHeight: 700,
    title: 'Game Design Tokens Studio',
    backgroundColor: '#f1f5f9',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#ffffff',
      symbolColor: '#0f172a',
      height: 40,
    },
    webPreferences: {
      preload: resolve(electronDir, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(appUrl);
  console.log(`[gdt-desktop] Native window opened (${appUrl})`);
}

ipcMain.handle('gdt:get-workspace-info', () => ({
  dir: activeWorkspaceDir,
}));

ipcMain.handle('gdt:capture-feedback', feedbackCapture.captureLive);
ipcMain.handle('gdt:capture-feedback-after', feedbackCapture.captureAfter);

ipcMain.handle('gdt:pick-workspace-folder', async () => {
  if (!mainWindow) return { canceled: true, dir: activeWorkspaceDir };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '게임 프로젝트 워크스페이스 폴더 선택',
    defaultPath: activeWorkspaceDir,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) {
    return { canceled: true, dir: activeWorkspaceDir };
  }
  activeWorkspaceDir = resolve(result.filePaths[0]);
  syncActiveWorkspacePointer(activeWorkspaceDir, app.getPath('userData'));
  studio.openWorkspace(activeWorkspaceDir);
  studio.notifyChange('workspace-switched');
  return { canceled: false, dir: activeWorkspaceDir };
});

ipcMain.handle('gdt:save-export-file', async (_evt, payload) => {
  if (!mainWindow) return { saved: false };
  const defaultName = String((payload && payload.defaultName) || 'GDTStyleTokens.h');
  const content = String((payload && payload.content) || '');
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '디자인 토큰 코드 파일 저장',
    defaultPath: resolve(activeWorkspaceDir, defaultName),
  });
  if (result.canceled || !result.filePath) return { saved: false };
  writeFileSync(result.filePath, content, 'utf8');
  return { saved: true, filePath: result.filePath };
});

ipcMain.handle('gdt:open-handoff-folder', async () => {
  const handoffDir = resolve(activeWorkspaceDir, 'design-handoff');
  mkdirSync(handoffDir, { recursive: true });
  await shell.openPath(handoffDir);
  return { ok: true, dir: handoffDir };
});

app.whenReady().then(createDesktopWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
