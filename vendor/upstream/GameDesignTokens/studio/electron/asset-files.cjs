/**
 * @gdt/studio — Storage of the user asset library: files in `gdt-workspace/assets/`, manifest in
 * `gdt-workspace/assets.json`. Knows nothing about HTTP; asset-store.cjs answers the requests.
 */
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { basename, extname, isAbsolute, join, relative, resolve, sep } = require('node:path');

const MAX_TEXT_LENGTH = 500;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
/** Same pattern as in packages/core/src/assets.ts (Electron cannot import the ESM build). */
const ASSET_REF = /\basset:\/\/([a-z0-9][a-z0-9-]*)/g;
const MEASURES = ['width', 'height', 'durationMs'];

/** extension -> [kind, MIME type] */
const FILE_TYPES = {
  '.png': ['image', 'image/png'], '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'],
  '.webp': ['image', 'image/webp'], '.gif': ['image', 'image/gif'], '.avif': ['image', 'image/avif'],
  '.svg': ['icon', 'image/svg+xml'], '.ico': ['icon', 'image/x-icon'],
  '.mp4': ['video', 'video/mp4'], '.webm': ['video', 'video/webm'],
  '.mp3': ['audio', 'audio/mpeg'], '.wav': ['audio', 'audio/wav'], '.ogg': ['audio', 'audio/ogg'],
  '.m4a': ['audio', 'audio/mp4'], '.flac': ['audio', 'audio/flac'],
  '.ttf': ['font', 'font/ttf'], '.otf': ['font', 'font/otf'], '.woff': ['font', 'font/woff'], '.woff2': ['font', 'font/woff2'],
};
const PICTURE_KINDS = ['image', 'icon'];

const WINDOWS_DEVICE_NAME = /^(con|nul|prn|aux|com[1-9]|lpt[1-9])(\..*)?$/i;
let stageCounter = 0;

class AssetStoreError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

function isSafeSegment(name) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    !/^\.|[\x00-\x1f<>:"/\\|?*]|[. ]$/.test(name) &&
    !WINDOWS_DEVICE_NAME.test(name)
  );
}

function isBelow(baseDir, target) {
  const rel = relative(baseDir, target);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function fileType(name) {
  return FILE_TYPES[extname(name).toLowerCase()];
}

function assetPaths(workspaceDir) {
  const custom = resolve(workspaceDir, 'gdt-workspace');
  return { custom, files: join(custom, 'assets'), manifest: join(custom, 'assets.json') };
}

/** Creates the asset folder and refuses one that is a link to somewhere outside the workspace. */
function ensureAssetDir(workspaceDir) {
  const { files } = assetPaths(workspaceDir);
  fs.mkdirSync(files, { recursive: true });
  if (!isBelow(fs.realpathSync(workspaceDir), fs.realpathSync(files))) {
    throw new AssetStoreError(403, 'asset-folder-outside', '리소스 폴더가 작업 폴더 밖을 가리키고 있습니다.');
  }
  return files;
}

/** Absolute path and stat of an asset file, or null when it is missing, a folder or reached through a link. */
function locateFile(filesDir, file) {
  const path = resolve(filesDir, file);
  try {
    if (!isBelow(fs.realpathSync(filesDir), fs.realpathSync(path))) return null;
    const stat = fs.statSync(path);
    return stat.isFile() ? { path, stat } : null;
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
    throw err;
  }
}

/** Keeps the user's name (Korean included) and replaces only what a file system cannot store. */
function toSafeFileName(rawName) {
  const name = String(rawName ?? '').split(/[/\\]/).pop().normalize('NFC');
  const ext = extname(name).toLowerCase();
  if (!FILE_TYPES[ext]) {
    throw new AssetStoreError(415, 'unsupported-file-type', `지원하지 않는 파일 형식입니다. 사용할 수 있는 형식: ${Object.keys(FILE_TYPES).join(', ')}`);
  }
  const stem = name.slice(0, -ext.length).replace(/[\x00-\x1f<>:"|?*]/g, '_').replace(/^[. ]+/, '');
  const safeStem = [...stem].slice(0, 80).join('').replace(/[. ]+$/, '') || 'asset';
  return `${WINDOWS_DEVICE_NAME.test(safeStem) ? '_' : ''}${safeStem}${ext}`;
}

function createId(file, kind, takenIds) {
  const stem = basename(file, extname(file));
  const slug = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  const hash = createHash('sha1').update(file).digest('hex').slice(0, 6);
  // An id built from a partly dropped name (e.g. Korean) says too little on its own, so it carries a hash.
  const base = /[^\x00-\x7f]/.test(stem) || !slug ? `${slug || kind}-${hash}` : slug;
  let id = base;
  for (let n = 2; takenIds.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

function isUsableItem(item) {
  return (
    typeof item?.id === 'string' &&
    ID_PATTERN.test(item.id) &&
    typeof item.file === 'string' &&
    item.file.split('/').every(isSafeSegment) &&
    Boolean(fileType(item.file))
  );
}

const isMeasure = (value) => Number.isFinite(value) && value > 0;

/** A usable item with every field the API promises. A manifest edited by hand may lack some or hold other types. */
function normalizeItem(item) {
  const text = (value) => (typeof value === 'string' ? value : '');
  const [fileKind] = fileType(item.file);
  const isPicture = PICTURE_KINDS.includes(fileKind) && PICTURE_KINDS.includes(item.kind);
  return {
    id: item.id,
    kind: isPicture ? item.kind : fileKind,
    file: item.file,
    displayName: text(item.displayName).trim() || basename(item.file, extname(item.file)),
    purpose: text(item.purpose),
    bytes: isMeasure(item.bytes) ? item.bytes : 0,
    ...Object.fromEntries(MEASURES.filter((name) => isMeasure(item[name])).map((name) => [name, item[name]])),
    source: text(item.source),
    license: text(item.license),
    tags: Array.isArray(item.tags) ? item.tags.filter((tag) => typeof tag === 'string') : [],
  };
}

function readManifest(workspaceDir) {
  const { manifest: path } = assetPaths(workspaceDir);
  if (!fs.existsSync(path)) return { version: '1.0', items: [] };
  const text = fs.readFileSync(path, 'utf8');
  try {
    const manifest = JSON.parse(text);
    if (Array.isArray(manifest?.items)) return manifest;
  } catch {
    // Reported below: a damaged manifest must never be replaced by an empty one.
  }
  throw new AssetStoreError(409, 'manifest-corrupt', 'gdt-workspace/assets.json 형식이 올바르지 않습니다. 파일을 고치거나 지운 뒤 다시 시도하세요.');
}

function writeManifest(workspaceDir, manifest) {
  const { manifest: path } = assetPaths(workspaceDir);
  const tempPath = `${path}.${process.pid}-${(stageCounter += 1)}.tmp`;
  try {
    fs.writeFileSync(tempPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    fs.renameSync(tempPath, path);
  } catch (err) {
    fs.rmSync(tempPath, { force: true });
    throw err;
  }
}

function scanFiles(filesDir, prefix = '') {
  return fs.readdirSync(join(filesDir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const file = `${prefix}${entry.name}`;
    if (!isSafeSegment(entry.name)) return [];
    if (entry.isDirectory()) return scanFiles(filesDir, `${file}/`);
    return entry.isFile() && fileType(entry.name) ? [file] : [];
  });
}

function createItem(file, bytes, takenIds) {
  const [kind] = fileType(file);
  return {
    id: createId(file, kind, takenIds),
    kind,
    file,
    displayName: basename(file, extname(file)),
    purpose: '',
    bytes,
    source: '',
    license: '',
    tags: [],
  };
}

/** Manifest after registering new files and noticing replaced ones. Written back only when it changed. */
function syncManifest(workspaceDir) {
  const filesDir = ensureAssetDir(workspaceDir);
  const manifest = readManifest(workspaceDir);
  const takenIds = new Set(manifest.items.map((item) => item?.id));
  const byFile = new Map(manifest.items.filter(isUsableItem).map((item) => [item.file, item]));
  let changed = false;
  for (const file of scanFiles(filesDir)) {
    const bytes = fs.statSync(join(filesDir, file)).size;
    const known = byFile.get(file);
    if (!known) {
      const item = createItem(file, bytes, takenIds);
      takenIds.add(item.id);
      manifest.items.push(item);
      changed = true;
    } else if (known.bytes !== bytes) {
      known.bytes = bytes;
      for (const measure of MEASURES) delete known[measure];
      changed = true;
    }
  }
  if (changed) writeManifest(workspaceDir, manifest);
  return manifest;
}

function findItem(manifest, id) {
  const item = manifest.items.find((entry) => isUsableItem(entry) && entry.id === id);
  if (!item) throw new AssetStoreError(404, 'asset-not-found', '리소스를 찾을 수 없습니다.');
  return item;
}

/** Specs saved as `gdt-workspace/<folder>/*.json`, and the files that could not be read */
function readJsonSpecs(workspaceDir, folder) {
  const dir = join(assetPaths(workspaceDir).custom, folder);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')) : [];
  const specs = [];
  const unreadable = [];
  for (const name of names) {
    try {
      const spec = JSON.parse(fs.readFileSync(join(dir, name), 'utf8'));
      specs.push({ ...spec, id: String(spec?.id ?? name) });
    } catch {
      unreadable.push(`gdt-workspace/${folder}/${name}`);
    }
  }
  return { specs, unreadable };
}

let screenReader = null;

/** The studio hosts pass readScreens of @gdt/workspace; this file is also bundled into the CLI and cannot load it itself. */
function setScreenReader(readScreens) {
  screenReader = readScreens;
}

/** A screen that cannot be read counts as unreadable, never as one that uses no assets. */
function readScreenSpecs(workspaceDir) {
  if (screenReader) {
    try {
      const { screens, problems } = screenReader(workspaceDir);
      const failed = problems.filter((problem) => problem.severity !== 'warning');
      return { specs: Object.values(screens), unreadable: failed.map((problem) => problem.file) };
    } catch (err) {
      console.warn(`[gdt-assets] 화면 파일을 읽지 못했습니다: ${err.message}`);
    }
  }
  const legacy = readJsonSpecs(workspaceDir, 'screens');
  const dir = resolve(workspaceDir, 'screens');
  const htmlFiles = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.html')) : [];
  return { specs: legacy.specs, unreadable: [...legacy.unreadable, ...htmlFiles.map((name) => `screens/${name}`)] };
}

/** The parts of the project play their sounds by asset id */
function readPartSounds(workspaceDir) {
  const path = resolve(workspaceDir, 'gdt.project.json');
  if (!fs.existsSync(path)) return { ids: [], unreadable: [] };
  try {
    const items = JSON.parse(fs.readFileSync(path, 'utf8')).authoredDesign?.sounds?.items ?? [];
    return { ids: items.map((item) => item.assetId), unreadable: [] };
  } catch {
    return { ids: [], unreadable: ['gdt.project.json'] };
  }
}

/** Which screens and compounds mention each asset, and which ones the parts play */
function readUsage(workspaceDir) {
  const usage = {};
  const screens = readScreenSpecs(workspaceDir);
  const compounds = readJsonSpecs(workspaceDir, 'compounds');
  for (const [type, { specs }] of [['screen', screens], ['compound', compounds]]) {
    for (const spec of specs) {
      const ids = new Set([...JSON.stringify(spec).matchAll(ASSET_REF)].map((match) => match[1]));
      const user = { type, id: spec.id, name: String(spec.name ?? spec.id) };
      for (const id of ids) (usage[id] ??= []).push(user);
    }
  }
  const parts = readPartSounds(workspaceDir);
  for (const id of new Set(parts.ids)) (usage[id] ??= []).push({ type: 'parts', id: 'parts', name: '시안 부품의 소리' });
  return { usage, unreadable: [...screens.unreadable, ...compounds.unreadable, ...parts.unreadable] };
}

/**
 * Gives a finished upload its final name. An existing file is never replaced: `이름 (2).png`.
 * A numbered name that a missing asset holds is skipped, because the upload is not that asset.
 */
function placeWithoutOverwrite(tempPath, filesDir, name, heldNames) {
  const ext = extname(name);
  const stem = name.slice(0, -ext.length);
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? name : `${stem} (${n})${ext}`;
    if (n > 1 && heldNames.has(candidate)) continue;
    const target = join(filesDir, candidate);
    try {
      try {
        fs.linkSync(tempPath, target);
      } catch (err) {
        if (err.code === 'EEXIST') throw err;
        fs.copyFileSync(tempPath, target, fs.constants.COPYFILE_EXCL); // File systems without hard links
      }
      return candidate;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

function uploadTempPath(filesDir) {
  return join(filesDir, `.upload-${process.pid}-${(stageCounter += 1)}.tmp`);
}

/** Registers a received file. One that returns under the name of a missing asset is that asset again. */
function storeUpload(workspaceDir, tempPath, name, bytes) {
  const filesDir = ensureAssetDir(workspaceDir);
  const manifest = syncManifest(workspaceDir);
  const file = placeWithoutOverwrite(tempPath, filesDir, name, new Set(manifest.items.map((item) => item?.file)));
  try {
    let item = manifest.items.find((entry) => isUsableItem(entry) && entry.file === file);
    if (item) {
      item.bytes = bytes;
      for (const measure of MEASURES) delete item[measure];
    } else {
      item = createItem(file, bytes, new Set(manifest.items.map((entry) => entry?.id)));
      manifest.items.push(item);
    }
    writeManifest(workspaceDir, manifest);
    return item;
  } catch (err) {
    fs.rmSync(join(filesDir, file), { force: true });
    throw err;
  }
}

function toMetadataPatch(input, item) {
  const isPicture = PICTURE_KINDS.includes(fileType(item.file)[0]);
  const isText = (value) => typeof value === 'string' && value.length <= MAX_TEXT_LENGTH;
  const rules = {
    displayName: (value) => isText(value) && value.trim() !== '',
    purpose: isText,
    source: isText,
    license: isText,
    width: isMeasure,
    height: isMeasure,
    durationMs: isMeasure,
    tags: (value) => Array.isArray(value) && value.length <= 20 && value.every((tag) => isText(tag) && tag.length <= 40),
    kind: (value) => value === item.kind || (isPicture && PICTURE_KINDS.includes(value)),
  };
  const patch = {};
  for (const [field, value] of Object.entries(input)) {
    if (!Object.hasOwn(rules, field) || !rules[field](value)) {
      throw new AssetStoreError(400, 'invalid-metadata', `사용할 수 없는 값입니다: ${field}`);
    }
    if (Array.isArray(value)) patch[field] = [...new Set(value.map((tag) => tag.trim()).filter(Boolean))];
    else if (typeof value === 'number') patch[field] = Math.round(value);
    else patch[field] = value.trim();
  }
  return patch;
}

/** The headless exporter uses the same file checks and MIME mapping as the Studio. */
function readAssetDataUrl(workspaceDir, id) {
  const item = findItem(readManifest(workspaceDir), id);
  const found = locateFile(ensureAssetDir(workspaceDir), item.file);
  if (!found) throw new Error(`리소스 파일을 찾을 수 없습니다. ${id}`);
  return `data:${fileType(item.file)[1]};base64,${fs.readFileSync(found.path).toString('base64')}`;
}

module.exports = {
  AssetStoreError,
  MAX_TEXT_LENGTH,
  assetPaths,
  ensureAssetDir,
  fileType,
  findItem,
  isUsableItem,
  locateFile,
  normalizeItem,
  readAssetDataUrl,
  readManifest,
  readUsage,
  setScreenReader,
  storeUpload,
  syncManifest,
  toMetadataPatch,
  toSafeFileName,
  uploadTempPath,
  writeManifest,
};
