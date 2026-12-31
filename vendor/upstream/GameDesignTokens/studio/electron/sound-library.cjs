/**
 * @gdt/studio — Sounds in the user's asset library
 *
 * Owns: which files are the user's own recordings, adding made sounds without touching what is there.
 * Must not know: how a sound is made, or which part plays it.
 */
const { readFileSync, rmSync, writeFileSync } = require('node:fs');
const {
  assetPaths,
  ensureAssetDir,
  findItem,
  isUsableItem,
  locateFile,
  normalizeItem,
  readManifest,
  storeUpload,
  syncManifest,
  toMetadataPatch,
  toSafeFileName,
  uploadTempPath,
  writeManifest,
} = require('./asset-files.cjs');

const MADE_HERE = '이 프로젝트에서 AI가 만든 소리';
/** Putting a file here is how the user says that it is a recording of their own. Made sounds are never stored here */
const RECORDINGS_FOLDER = 'recordings/';

/** @returns {Buffer | null} null when the library no longer has it */
function readSound(workspaceDir, id) {
  const item = syncManifest(workspaceDir).items.find((entry) => isUsableItem(entry) && entry.id === id);
  const found = item && locateFile(assetPaths(workspaceDir).files, item.file);
  return found ? readFileSync(found.path) : null;
}

function listRecordings(workspaceDir) {
  const { files } = assetPaths(workspaceDir);
  return syncManifest(workspaceDir)
    .items.filter(isUsableItem)
    .map(normalizeItem)
    .filter((item) => item.kind === 'audio' && item.file.toLowerCase().startsWith(RECORDINGS_FOLDER))
    .map((item) => ({ ...item, path: locateFile(files, item.file)?.path }))
    .filter((item) => item.path);
}

/** A file that is gone still has its place in the library, and a new file under its name would take that over */
function findFreeName(workspaceDir, name) {
  const held = new Set(syncManifest(workspaceDir).items.map((item) => item?.file));
  const stem = name.slice(0, -'.wav'.length);
  let free = name;
  for (let n = 2; held.has(free); n += 1) free = `${stem} (${n}).wav`;
  return free;
}

/** A name is any text, and toSafeFileName takes what stands before a slash for a folder */
const toFileName = (name) => toSafeFileName(`${name.replace(/[/\\]/g, '_')}.wav`);

/** @param added gets the name of the file as soon as it is in the library */
function addSound(workspaceDir, { name, description, wav, durationMs }, added) {
  const tempPath = uploadTempPath(ensureAssetDir(workspaceDir));
  try {
    writeFileSync(tempPath, wav);
    const { id, file } = storeUpload(workspaceDir, tempPath, findFreeName(workspaceDir, toFileName(name)), wav.length);
    added.push(file);
    const manifest = readManifest(workspaceDir);
    const item = findItem(manifest, id);
    Object.assign(item, toMetadataPatch({ displayName: name, purpose: description, source: MADE_HERE, durationMs }, item));
    writeManifest(workspaceDir, manifest);
    return id;
  } finally {
    rmSync(tempPath, { force: true });
  }
}

/**
 * Adds each sound as a new asset. One that is still byte for byte what the design has under that name stays that asset.
 * @param sounds { name, description, wav, durationMs }[]
 * @param current { name, assetId }[] of the design so far
 * @returns {{ items: { name, description, assetId }[], added: string[], error?: string }} added: the files that are new in
 * the library, which stay there after an error
 */
function storeSounds(workspaceDir, sounds, current) {
  const added = [];
  try {
    const items = sounds.map((sound) => {
      const before = current.find((other) => other.name === sound.name);
      const isSame = before && readSound(workspaceDir, before.assetId)?.equals(sound.wav);
      return { name: sound.name, description: sound.description, assetId: isSame ? before.assetId : addSound(workspaceDir, sound, added) };
    });
    return { items, added };
  } catch (err) {
    return { items: [], added, error: err instanceof Error ? err.message : String(err) };
  }
}

module.exports = { MADE_HERE, RECORDINGS_FOLDER, listRecordings, readSound, storeSounds };
