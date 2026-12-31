/**
 * @gdt/studio — Reading and saving the project over HTTP: /api/workspace and /api/references/<name>.
 *
 * Owns: which file each part of the project is saved to.
 * Must not know: who may call it, how screens are stored, who is told about a change.
 */
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, extname, resolve } = require('node:path');
const { readBody, sendJson } = require('./http-reply.cjs');
const {
  assertArtifact,
  readWorkspaceContent,
  refreshWorkspaceScreens,
  saveArtifact,
  toSaveErrorReply,
} = require('./workspace-files.cjs');

const REFERENCE_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

function projectPaths(workspaceDir) {
  const customDir = resolve(workspaceDir, 'gdt-workspace');
  return {
    project: resolve(workspaceDir, 'gdt.project.json'),
    feedback: resolve(workspaceDir, 'ui-feedback.json'),
    draftSession: resolve(customDir, 'draft-session.json'),
    referencesDir: resolve(customDir, 'references'),
    handoffDir: resolve(workspaceDir, 'design-handoff'),
  };
}

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function serveReference(res, workspaceDir, rawName) {
  const name = decodeURIComponent(rawName).replace(/[^a-zA-Z0-9._-]/g, '');
  const file = resolve(projectPaths(workspaceDir).referencesDir, name);
  if (!name || !existsSync(file)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const mime = REFERENCE_MIME[extname(file).toLowerCase()] ?? 'image/png';
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
  res.end(readFileSync(file));
}

function readWorkspace(workspaceDir) {
  const paths = projectPaths(workspaceDir);
  let draftSession = null;
  try {
    draftSession = readJson(paths.draftSession);
  } catch {
    // Ignore partial write
  }
  return {
    localMode: true,
    hasExistingProject: existsSync(paths.project),
    workspaceDir,
    project: readJson(paths.project),
    feedback: readJson(paths.feedback),
    draftSession,
    ...readWorkspaceContent(workspaceDir),
  };
}

/** @param runOwnWrite runs a write that must not count as an outside change */
function saveWorkspace(workspaceDir, body, runOwnWrite) {
  const paths = projectPaths(workspaceDir);
  if (body.customArtifact) assertArtifact(body.customArtifact);
  let referencePath;
  let previewUrl;
  if (body.project) writeJson(paths.project, body.project);
  if (body.feedback) writeJson(paths.feedback, body.feedback);
  if (body.draftSession) writeJson(paths.draftSession, body.draftSession);
  if (body.referenceUpload?.fileName && body.referenceUpload.dataBase64) {
    const safeName = String(body.referenceUpload.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    mkdirSync(paths.referencesDir, { recursive: true });
    writeFileSync(resolve(paths.referencesDir, safeName), Buffer.from(String(body.referenceUpload.dataBase64), 'base64'));
    referencePath = `gdt-workspace/references/${safeName}`;
    previewUrl = `/api/references/${encodeURIComponent(safeName)}`;
  }
  const screenRefresh = body.project ? runOwnWrite(() => refreshWorkspaceScreens(workspaceDir)) : undefined;
  const saved = body.customArtifact ? runOwnWrite(() => saveArtifact(workspaceDir, body.customArtifact)) : {};
  if (body.handoffFiles) {
    mkdirSync(paths.handoffDir, { recursive: true });
    for (const [name, content] of Object.entries(body.handoffFiles)) {
      const dest = resolve(paths.handoffDir, name);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, String(content), 'utf8');
    }
  }
  return { ok: true, handoffDir: paths.handoffDir, referencePath, previewUrl, screenRefresh, ...saved };
}

async function handleWorkspace(req, res, workspaceDir, runOwnWrite) {
  if (req.method === 'GET') {
    sendJson(res, 200, readWorkspace(workspaceDir));
    return;
  }
  try {
    sendJson(res, 200, saveWorkspace(workspaceDir, JSON.parse(await readBody(req)), runOwnWrite));
  } catch (err) {
    const { status, body } = toSaveErrorReply(err);
    sendJson(res, status, body);
  }
}

module.exports = { handleWorkspace, serveReference };
