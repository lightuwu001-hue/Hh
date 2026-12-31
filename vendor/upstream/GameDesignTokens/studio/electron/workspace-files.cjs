/**
 * @gdt/studio — Workspace content shared by both hosts (Electron main and the Vite dev server).
 * Screens go through the bundled @gdt/workspace functions, because `screens/<id>.html` is their only source;
 * compounds and recipes are plain JSON in `gdt-workspace/`.
 *
 * Owns: finding that bundle, reading the overlay, saving one artifact, refreshing screen files.
 * Must not know: HTTP, watching, how a screen file is laid out.
 */
const { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

const JSON_KINDS = ['compounds', 'recipes'];
const ARTIFACT_KINDS = [...JSON_KINDS, 'screens'];
/** The packaged app carries the bundle next to this file; a source checkout builds it into packages/cli/dist */
const BUNDLE_PATHS = [join(__dirname, 'mockups.cjs'), resolve(__dirname, '../../packages/cli/dist/mockups.cjs')];

let loadBundle = () => {
  const path = BUNDLE_PATHS.find((candidate) => existsSync(candidate));
  if (!path) throw new Error('화면 파일 모듈(packages/cli/dist/mockups.cjs)이 없습니다. npm run build를 먼저 실행하세요.');
  return require(path);
};
/** workspace folder -> why its last screen refresh failed as a whole */
const refreshErrors = new Map();

/** Loaded on first use, so the studio still opens when the bundle has not been built */
function mockups() {
  return loadBundle();
}

/** Test seam: replaces the bundle */
function setMockupsLoader(loader) {
  loadBundle = loader;
  refreshErrors.clear();
}

function readScreens(workspaceDir) {
  return mockups().readScreens(workspaceDir);
}

function screensSignature(workspaceDir) {
  return mockups().screensSignature(workspaceDir);
}

const messageOf = (err) => (err instanceof Error ? err.message : String(err));

function readJsonKind(workspaceDir, kind) {
  const dir = resolve(workspaceDir, 'gdt-workspace', kind);
  const found = {};
  if (!existsSync(dir)) return found;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const spec = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (typeof spec?.id === 'string') found[spec.id] = spec;
    } catch {
      // Ignore partial write
    }
  }
  return found;
}

/** @returns {{ overlay, screenVersions, screenProblems }} the content part of GET /api/workspace */
function readWorkspaceContent(workspaceDir) {
  let read;
  try {
    read = readScreens(workspaceDir);
  } catch (err) {
    // A failed reply would send the client to its browser storage; the rest of the project is still fine
    read = { screens: {}, versions: {}, problems: [{ file: 'screens', message: messageOf(err), severity: 'error' }] };
  }
  const refreshError = refreshErrors.get(workspaceDir);
  return {
    overlay: {
      compounds: readJsonKind(workspaceDir, 'compounds'),
      screens: read.screens,
      recipes: readJsonKind(workspaceDir, 'recipes'),
    },
    screenVersions: read.versions,
    screenProblems: [...read.problems, ...(refreshError ? [{ file: 'screens', message: refreshError, severity: 'error' }] : [])],
  };
}

/** Throws before anything is written when the request could reach a file it should not */
function assertArtifact(artifact) {
  if (!ARTIFACT_KINDS.includes(artifact?.kind)) throw new Error(`저장할 수 없는 종류입니다: ${artifact?.kind}`);
  const { id, spec } = artifact;
  if (typeof id !== 'string' || !/^[\w.-]+$/.test(id) || id.includes('..')) throw new Error(`사용할 수 없는 id입니다: ${id}`);
  if (typeof spec !== 'object' || spec === null || Array.isArray(spec)) throw new Error(`저장할 내용이 없습니다: ${id}`);
}

/** @returns {{ version?: string }} the new version of a saved screen */
function saveArtifact(workspaceDir, artifact) {
  assertArtifact(artifact);
  const { kind, id, spec, baseVersion } = artifact;
  if (kind === 'screens') {
    const options = baseVersion === undefined ? {} : { baseVersion };
    return { version: mockups().saveScreen(workspaceDir, { ...spec, id }, options).version };
  }
  const path = resolve(workspaceDir, 'gdt-workspace', kind, `${id}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  return {};
}

/**
 * Brings the generated part of every screen file up to date with gdt.project.json.
 * Never throws, because the project is already saved by then; a failure also shows up in readWorkspaceContent.
 */
function refreshWorkspaceScreens(workspaceDir) {
  refreshErrors.delete(workspaceDir);
  if (!existsSync(resolve(workspaceDir, 'gdt.project.json'))) return { problems: [] };
  try {
    return { problems: mockups().refreshScreens(workspaceDir).problems };
  } catch (err) {
    const error = `화면 파일에 토큰을 반영하지 못했습니다: ${messageOf(err)}`;
    refreshErrors.set(workspaceDir, error);
    console.warn(`[gdt] ${error}`);
    return { problems: [], error };
  }
}

/** HTTP status and body for a failed POST /api/workspace */
function toSaveErrorReply(err) {
  if (err?.code === 'screen-conflict') {
    return { status: 409, body: { ok: false, code: err.code, savedTo: err.savedTo, error: err.message } };
  }
  return { status: 400, body: { ok: false, error: messageOf(err) } };
}

module.exports = {
  assertArtifact,
  mockups,
  readScreens,
  readWorkspaceContent,
  refreshWorkspaceScreens,
  saveArtifact,
  screensSignature,
  setMockupsLoader,
  toSaveErrorReply,
};
