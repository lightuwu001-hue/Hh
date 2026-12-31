/**
 * Zero-Rust Instant Native Desktop App Launcher
 * Starts the local hot-reload Studio server and opens a chromeless native OS application window
 * via Edge/Chrome `--app` mode (WebView2/Chromium) with live `fs.watch` workspace synchronization.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.GDT_PORT ?? 5177);
const targetUrl = `http://127.0.0.1:${port}`;

function launchNativeChromelessWindow(url) {
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ];
    const exe = candidates.find((p) => existsSync(p));
    if (exe) {
      spawn(exe, [`--app=${url}`, '--window-size=1600,960'], {
        detached: true,
        stdio: 'ignore',
      }).unref();
      return true;
    }
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    return true;
  }
  if (process.platform === 'darwin') {
    spawn('open', ['-na', 'Google Chrome', '--args', `--app=${url}`], {
      detached: true,
      stdio: 'ignore',
    }).unref();
    return true;
  }
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  return true;
}

console.log(`[gdt-desktop] Starting local Hot-Reload Studio server on ${targetUrl} ...`);
const viteProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', '--config', 'studio/vite.config.ts', '--host', '127.0.0.1', '--port', String(port)],
  {
    cwd: rootDir,
    stdio: ['inherit', 'pipe', 'inherit'],
  }
);

let launched = false;
viteProc.stdout.on('data', (chunk) => {
  const text = String(chunk);
  process.stdout.write(text);
  if (!launched && (text.includes('Local:') || text.includes(String(port)))) {
    launched = true;
    launchNativeChromelessWindow(targetUrl);
    console.log(`[gdt-desktop] Opened native chromeless desktop window -> ${targetUrl}`);
  }
});
