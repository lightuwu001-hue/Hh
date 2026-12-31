import { execSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'electron-builder';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptsDir, '..');
const studioDir = resolve(repoRoot, 'studio');
const isolated = process.argv.includes('--isolated');
const outDir = resolve(repoRoot, isolated ? 'exports/Studio' : 'release');
const keepState = isolated || process.argv.includes('--keep-state');
if (isolated && existsSync(outDir)) throw new Error('exports/Studio already exists. Preserve the existing copy before building a new one.');

function safeRemove(targetPath, label) {
  if (!existsSync(targetPath)) return false;
  try {
    rmSync(targetPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    console.log(`[gdt-exe] Cleaned ${label}: ${targetPath}`);
    return true;
  } catch (err) {
    console.warn(`[gdt-exe] Warning: could not remove ${label} (${targetPath}): ${err.message}`);
    return false;
  }
}

function getElectronUserDataDirs() {
  const appNames = ['GameDesignTokensStudio', 'game-design-tokens-studio'];
  if (process.platform === 'win32' && process.env.APPDATA) {
    return appNames.map((name) => join(process.env.APPDATA, name));
  }
  if (process.platform === 'darwin' && process.env.HOME) {
    return appNames.map((name) => join(process.env.HOME, 'Library', 'Application Support', name));
  }
  if (process.env.XDG_CONFIG_HOME) {
    return appNames.map((name) => join(process.env.XDG_CONFIG_HOME, name));
  }
  if (process.env.HOME) {
    return appNames.map((name) => join(process.env.HOME, '.config', name));
  }
  return [];
}

if (!isolated && process.platform === 'win32') {
  for (const exeName of ['GameDesignTokensStudio.exe', 'GameDesignTokensStudio-Portable.exe']) {
    try {
      execSync(`taskkill /F /IM "${exeName}"`, { stdio: 'ignore' });
    } catch {
      // Not running
    }
  }
}

if (!keepState) {
  console.log('[gdt-exe] Clearing previous release saved state and Electron cache...');
  for (const relName of [
    'gdt.project.json',
    'ui-feedback.json',
    'gdt-workspace',
    'design-handoff',
    'builder-debug.yml',
  ]) {
    safeRemove(resolve(outDir, relName), `release/${relName}`);
  }
  for (const userDataDir of getElectronUserDataDirs()) {
    safeRemove(userDataDir, 'Electron userData cache');
  }
}

const electronPkg = JSON.parse(
  readFileSync(resolve(repoRoot, 'node_modules/electron/package.json'), 'utf8')
);

if (!existsSync(resolve(studioDir, 'dist/index.html'))) {
  throw new Error('studio/dist/index.html not found. Run npm run build:web first.');
}

const mcpEntry = resolve(repoRoot, 'packages/mcp/dist/portable.cjs');
if (!existsSync(mcpEntry)) {
  throw new Error('packages/mcp/dist/portable.cjs not found. Run npm run build first.');
}

const tempRoot = mkdtempSync(join(tmpdir(), 'gdt-exe-stage-'));
const stageDir = join(tempRoot, 'app');
const tempOutDir = join(tempRoot, 'out');

console.log('[gdt-exe] Preparing isolated desktop stage directory...');
mkdirSync(resolve(stageDir, 'electron'), { recursive: true });
mkdirSync(resolve(stageDir, 'mcp'), { recursive: true });
mkdirSync(tempOutDir, { recursive: true });

cpSync(resolve(studioDir, 'dist'), resolve(stageDir, 'dist'), { recursive: true });
// Every module, so a new one cannot be left out and keep the program from starting
for (const file of readdirSync(resolve(studioDir, 'electron'))) {
  if (file.endsWith('.cjs')) copyFileSync(resolve(studioDir, 'electron', file), resolve(stageDir, 'electron', file));
}
cpSync(resolve(repoRoot, 'packages/cli/dist/mockups.cjs'), resolve(stageDir, 'electron/mockups.cjs'));

copyFileSync(mcpEntry, resolve(stageDir, 'mcp/gdt-mcp.cjs'));

writeFileSync(
  resolve(stageDir, 'package.json'),
  JSON.stringify(
    {
      name: 'game-design-tokens-studio',
      productName: 'GameDesignTokensStudio',
      version: '0.2.0',
      description: 'Game Design Tokens Studio — Standalone Light-Mode Desktop Application',
      author: 'Game Design Tokens Contributors',
      main: 'electron/main.cjs',
      dependencies: {},
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(`[gdt-exe] Building Windows .exe using local Electron v${electronPkg.version}...`);
await build({
  projectDir: stageDir,
  win: ['portable'],
  config: {
    appId: 'dev.gamedesigntokens.studio',
    productName: 'GameDesignTokensStudio',
    electronVersion: electronPkg.version,
    electronDist: resolve(repoRoot, 'node_modules/electron/dist'),
    npmRebuild: false,
    asar: false,
    directories: {
      output: tempOutDir,
    },
    files: ['dist/**/*', 'electron/**/*', 'mcp/**/*', 'package.json'],
    win: {
      signAndEditExecutable: false,
      target: ['portable'],
    },
    portable: {
      artifactName: 'GameDesignTokensStudio-Portable.exe',
    },
  },
});

mkdirSync(outDir, { recursive: true });

// 1. Replace single-file Portable .exe cleanly
const builtPortable = join(tempOutDir, 'GameDesignTokensStudio-Portable.exe');
const destPortable = resolve(outDir, 'GameDesignTokensStudio-Portable.exe');
if (!isolated) safeRemove(destPortable, 'previous Portable EXE');
copyFileSync(builtPortable, destPortable);

// 2. Replace unpacked app bundle cleanly (remove stale app/dist assets before syncing)
const builtUnpacked = join(tempOutDir, 'win-unpacked');
const destUnpacked = resolve(outDir, 'win-unpacked');
if (!isolated) safeRemove(resolve(destUnpacked, 'resources', 'app'), 'stale unpacked app bundle');
mkdirSync(destUnpacked, { recursive: true });

cpSync(builtUnpacked, destUnpacked, {
  recursive: true,
  force: true,
  filter: (src) => !src.endsWith('default_app.asar'),
});

try {
  rmSync(tempRoot, { recursive: true, force: true });
} catch {
  // Ignore temp cleanup warning
}

console.log(`[gdt-exe] Build complete! Updated:`);
console.log(`  - ${destPortable}`);
console.log(`  - ${resolve(destUnpacked, 'GameDesignTokensStudio.exe')}`);
