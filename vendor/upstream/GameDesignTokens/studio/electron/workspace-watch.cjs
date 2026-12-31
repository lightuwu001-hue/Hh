/**
 * @gdt/studio — Watches a workspace folder and reports outside changes that need a studio reload.
 * Screen files are compared by signature, so rewritten token blocks and the studio's own saves stay silent.
 *
 * Owns: the file watchers and the last known screen signature.
 * Must not know: who is told about a change, how the signature is made (both are injected).
 */
const { existsSync, mkdirSync, watch } = require('node:fs');
const { resolve } = require('node:path');
const { isCustomReloadChange, isCustomScreenChange, isRootReloadChange } = require('./watch-filter.cjs');

const SETTLE_MS = 65;

/**
 * @param options.readSignature (dir) => string
 * @param options.onChange (file) => void
 * @returns {{ close(): void, runOwnWrite<T>(write: () => T): T }}
 */
function watchWorkspace(dir, { readSignature, onChange }) {
  const customDir = resolve(dir, 'gdt-workspace');
  const screensDir = resolve(dir, 'screens');
  const watchers = new Map();
  let timer = null;

  const signature = () => {
    try {
      return readSignature(dir);
    } catch (err) {
      console.warn(`[gdt] 화면 파일 변경을 확인하지 못했습니다: ${err.message}`);
      return null;
    }
  };
  let known = signature();

  const checkScreens = () => {
    const now = signature();
    if (now === known) return;
    known = now;
    onChange('screens');
  };
  const scheduleCheck = () => {
    clearTimeout(timer);
    timer = setTimeout(checkScreens, SETTLE_MS);
  };

  const stopWatching = (path) => {
    watchers.get(path)?.close();
    watchers.delete(path);
  };
  const startWatching = (path, options, listener) => {
    stopWatching(path);
    try {
      if (path === customDir) mkdirSync(path, { recursive: true });
      const watcher = watch(path, { persistent: false, ...options }, listener);
      watchers.set(path, watcher);
      // Windows reports a deleted folder as an error, which would otherwise end the process
      watcher.on('error', () => {
        if (watchers.get(path) === watcher) stopWatching(path);
      });
    } catch (err) {
      console.warn(`[gdt] 폴더를 감시할 수 없습니다: ${path} (${err.message})`);
    }
  };
  const watchScreens = () => {
    if (existsSync(screensDir)) startWatching(screensDir, {}, scheduleCheck);
    else stopWatching(screensDir);
  };

  startWatching(dir, {}, (event, filename) => {
    if (filename === 'screens') {
      // "rename" means the folder was created, removed or replaced, so an earlier watcher is of no use
      if (event === 'rename') watchScreens();
      scheduleCheck();
    } else if (isRootReloadChange(filename)) {
      onChange(filename);
    }
  });
  startWatching(customDir, { recursive: true }, (_event, filename) => {
    if (isCustomScreenChange(filename)) scheduleCheck();
    else if (isCustomReloadChange(filename)) onChange(filename ? `gdt-workspace/${filename}` : 'gdt-workspace');
  });
  watchScreens();

  return {
    close() {
      clearTimeout(timer);
      for (const path of [...watchers.keys()]) stopWatching(path);
    },
    /** Runs a write of the studio itself. An outside edit that came just before it is still reported. */
    runOwnWrite(write) {
      checkScreens();
      try {
        return write();
      } finally {
        known = signature();
      }
    },
  };
}

module.exports = { watchWorkspace };
