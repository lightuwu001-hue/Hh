/**
 * @gdt/studio — Local API of the user asset library. Files and manifest are handled in asset-files.cjs.
 * One request handler shared by every host of the local API. It checks its own requests, because the
 * sandboxed mockup iframe (`Origin: null`) must be able to load files while nothing else is open to it.
 *
 *   GET    /api/assets               list, including files copied into the folder by hand
 *   POST   /api/assets?name=<file>   upload, the body is the raw file
 *   PATCH  /api/assets/<id>          change metadata (JSON)
 *   DELETE /api/assets/<id>          409 with `usedBy` while in use, unless `?force=1`
 *   GET    /api/assets/file/<id>     the file, with Range support
 */
const fs = require('node:fs');
const { pipeline } = require('node:stream');
const {
  AssetStoreError,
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
  storeUpload,
  syncManifest,
  toMetadataPatch,
  toSafeFileName,
  uploadTempPath,
  writeManifest,
} = require('./asset-files.cjs');

const DEFAULT_MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024;
const API_PATH = '/api/assets';
const FILE_PREFIX = `${API_PATH}/file/`;
const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const LOOPBACK_ADDRESS = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/i;
const LOCKED_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

function toListItem(workspaceDir, item) {
  return {
    ...normalizeItem(item),
    url: `${FILE_PREFIX}${item.id}`,
    missing: !locateFile(assetPaths(workspaceDir).files, item.file),
  };
}

/** Files may be loaded by the sandboxed mockup iframe; everything else only by the studio page itself. */
function assertTrusted(req, isFileRequest) {
  const host = String(req.headers.host ?? '').toLowerCase();
  if (!LOOPBACK_ADDRESS.test(req.socket.remoteAddress ?? '') || !LOOPBACK_HOST.test(host)) {
    throw new AssetStoreError(403, 'foreign-host', '로컬 API는 이 컴퓨터의 localhost 주소로만 사용할 수 있습니다.');
  }
  if (isFileRequest) return;
  const ownOrigin = `${req.socket.encrypted ? 'https' : 'http'}://${host}`;
  const { origin, 'sec-fetch-site': fetchSite } = req.headers;
  const isForeignSite = fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none';
  if ((origin !== undefined && origin.toLowerCase() !== ownOrigin) || isForeignSite) {
    throw new AssetStoreError(403, 'foreign-origin', '스튜디오 화면이 아닌 곳에서 보낸 요청은 처리하지 않습니다.');
  }
}

function sendJson(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function sendError(res, err) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  let known = err;
  if (LOCKED_CODES.has(err.code)) {
    known = new AssetStoreError(423, 'file-locked', `다른 프로그램이 사용 중이거나 권한이 없습니다 (${err.code}).`);
  } else if (!(err instanceof AssetStoreError)) {
    console.error('[gdt-assets] Request failed:', err);
    known = new AssetStoreError(500, 'internal-error', `요청을 처리하지 못했습니다: ${err.message}`);
  }
  sendJson(res, known.status, { ok: false, error: known.message, code: known.code, ...known.details });
}

/** Streams the body to a file. The connection stays usable, so a refusal still reaches the client. */
function receiveBody(req, path, maxBytes) {
  const tooLarge = () =>
    new AssetStoreError(413, 'file-too-large', `파일이 너무 큽니다. ${Math.floor(maxBytes / 1024 / 1024)}MB까지 넣을 수 있습니다.`);
  if (Number(req.headers['content-length']) > maxBytes) return Promise.reject(tooLarge());
  return new Promise((done, fail) => {
    const out = fs.createWriteStream(path, { flags: 'wx' });
    let size = 0;
    let failure = null;
    const abort = (err) => {
      failure ??= err;
      req.off('data', onData);
      req.resume();
      out.destroy();
    };
    function onData(chunk) {
      size += chunk.length;
      if (size > maxBytes) {
        abort(tooLarge());
      } else if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    }
    req.on('data', onData);
    req.on('end', () => failure ?? out.end());
    req.on('error', () => abort(new AssetStoreError(400, 'upload-aborted', '업로드가 중단되었습니다.')));
    out.on('error', abort);
    out.on('close', () => (failure ? fail(failure) : done(size)));
  });
}

async function readJsonObject(req) {
  if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new AssetStoreError(415, 'unsupported-content-type', '요청 형식(Content-Type)은 application/json이어야 합니다.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_JSON_BYTES) chunks.push(chunk);
  }
  if (size > MAX_JSON_BYTES) throw new AssetStoreError(413, 'body-too-large', '요청이 너무 큽니다.');
  const invalid = () => new AssetStoreError(400, 'invalid-json', '요청 본문은 JSON 객체여야 합니다.');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid();
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid();
  return body;
}

function listAssets(res, dir, maxBytes) {
  const items = syncManifest(dir).items.filter(isUsableItem).map((item) => toListItem(dir, item));
  sendJson(res, 200, { ok: true, maxBytes, items, ...readUsage(dir) });
}

async function uploadAsset(req, res, dir, url, maxBytes) {
  const name = toSafeFileName(url.searchParams.get('name'));
  const filesDir = ensureAssetDir(dir);
  const tempPath = uploadTempPath(filesDir);
  try {
    const bytes = await receiveBody(req, tempPath, maxBytes);
    if (bytes === 0) throw new AssetStoreError(400, 'empty-file', '빈 파일은 넣을 수 없습니다.');
    const item = storeUpload(dir, tempPath, name, bytes);
    sendJson(res, 201, { ok: true, item: toListItem(dir, item) });
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
}

async function updateAsset(req, res, dir, id) {
  const input = await readJsonObject(req);
  const manifest = syncManifest(dir);
  const item = findItem(manifest, id);
  Object.assign(item, toMetadataPatch(input, item));
  writeManifest(dir, manifest);
  sendJson(res, 200, { ok: true, item: toListItem(dir, item) });
}

function deleteAsset(res, dir, id, force) {
  const manifest = syncManifest(dir);
  const item = findItem(manifest, id);
  const { usage, unreadable } = readUsage(dir);
  const usedBy = usage[id] ?? [];
  if (!force && (usedBy.length > 0 || unreadable.length > 0)) {
    throw new AssetStoreError(409, 'asset-in-use', '화면에서 사용 중이거나 사용 여부를 확인할 수 없는 리소스입니다.', { usedBy, unreadable });
  }
  const found = locateFile(assetPaths(dir).files, item.file);
  if (found) fs.rmSync(found.path);
  manifest.items = manifest.items.filter((entry) => entry !== item);
  writeManifest(dir, manifest);
  sendJson(res, 200, { ok: true, usedBy });
}

/** @returns {{ start: number; end: number } | null | 'unsatisfiable'} null means: send the whole file */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (match[1] && match[2] && Number(match[2]) < start) return null;
  return start >= size ? 'unsatisfiable' : { start, end };
}

function serveFile(req, res, dir, id) {
  const item = findItem(readManifest(dir), id);
  const found = locateFile(ensureAssetDir(dir), item.file);
  if (!found) throw new AssetStoreError(404, 'asset-file-missing', '리소스 파일이 없습니다.');
  const { size } = found.stat;
  const headers = {
    'Content-Type': fileType(item.file)[1],
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    // An SVG opened as a page must not run its scripts with the studio's origin.
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    Vary: 'Origin',
    ...(req.headers.origin === 'null' ? { 'Access-Control-Allow-Origin': 'null' } : {}),
  };
  const range = parseRange(req.headers.range, size);
  if (range === 'unsatisfiable') return void res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }).end();
  const length = range ? range.end - range.start + 1 : size;
  res.writeHead(range ? 206 : 200, {
    ...headers,
    'Content-Length': length,
    ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {}),
  });
  pipeline(fs.createReadStream(found.path, range ?? {}), res, (err) => {
    // Players drop the connection whenever they seek.
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.warn(`[gdt-assets] ${item.file}: ${err.message}`);
  });
}

async function dispatch(req, res, workspaceDir, url, maxBytes) {
  const { pathname, searchParams } = url;
  const isFileRequest = pathname.startsWith(FILE_PREFIX) && req.method === 'GET';
  assertTrusted(req, isFileRequest);
  if (isFileRequest) return serveFile(req, res, workspaceDir, pathname.slice(FILE_PREFIX.length));
  if (pathname === API_PATH) {
    if (req.method === 'GET') return listAssets(res, workspaceDir, maxBytes);
    if (req.method === 'POST') return uploadAsset(req, res, workspaceDir, url, maxBytes);
  } else {
    const id = pathname.slice(API_PATH.length + 1);
    if (req.method === 'PATCH') return updateAsset(req, res, workspaceDir, id);
    if (req.method === 'DELETE') return deleteAsset(res, workspaceDir, id, searchParams.get('force') === '1');
  }
  throw new AssetStoreError(405, 'method-not-allowed', '지원하지 않는 요청 방식입니다.');
}

/** Answers `/api/assets` requests. Returns false, without touching the response, for anything else. */
function handleAssetRequest(req, res, workspaceDir, { maxBytes = DEFAULT_MAX_UPLOAD_BYTES } = {}) {
  if (!URL.canParse(req.url ?? '/', 'http://127.0.0.1')) return false;
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname !== API_PATH && !url.pathname.startsWith(`${API_PATH}/`)) return false;
  // Without a listener, writing to a page that has just disconnected would end the process.
  res.on('error', (err) => console.warn(`[gdt-assets] Response not delivered: ${err.message}`));
  dispatch(req, res, workspaceDir, url, maxBytes).catch((err) => sendError(res, err));
  return true;
}

module.exports = { handleAssetRequest, syncManifest, readAssetDataUrl };
