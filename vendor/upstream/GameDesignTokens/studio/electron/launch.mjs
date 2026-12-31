import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronBin = require('electron');
const electronDir = dirname(fileURLToPath(import.meta.url));
const mainScript = resolve(electronDir, 'main.cjs');

// Strip ELECTRON_RUN_AS_NODE injected by VS Code / Cursor / Antigravity terminals
const cleanEnv = { ...process.env };
delete cleanEnv.ELECTRON_RUN_AS_NODE;

const child = spawn(electronBin, [mainScript], {
  stdio: 'inherit',
  windowsHide: false,
  env: cleanEnv,
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
