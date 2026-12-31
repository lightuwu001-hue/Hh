import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { handleAssetRequest } = require('../asset-store.cjs') as {
  handleAssetRequest: (req: unknown, res: unknown, dir: string, opts?: { maxBytes?: number }) => boolean;
};

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
  json: any;
}
interface SendOptions {
  method?: string;
  headers?: Record<string, string>;
  chunks?: Array<string | Buffer>;
}
const { setScreenReader } = require('../asset-files.cjs') as {
  setScreenReader: (reader: ((dir: string) => { screens: object; problems: object[] }) | null) => void;
};

const MAX_BYTES = 1000;
let root: string;
let dir: string;
let server: Server;

function send(path: string, { method = 'GET', headers = {}, chunks = [] }: SendOptions = {}): Promise<Reply> {
  const { port } = server.address() as AddressInfo;
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => {
        const text = Buffer.concat(parts).toString('utf8');
        const isJson = res.headers['content-type']?.startsWith('application/json');
        done({ status: res.statusCode ?? 0, headers: res.headers, text, json: isJson ? JSON.parse(text) : undefined });
      });
    });
    req.on('error', fail);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}

const upload = (name: string, body: string, headers: Record<string, string> = {}) =>
  send(`/api/assets?name=${encodeURIComponent(name)}`, { method: 'POST', headers, chunks: [body] });
const patch = (id: string, body: unknown) =>
  send(`/api/assets/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    chunks: [JSON.stringify(body)],
  });
const assetFile = (name: string) => join(dir, 'gdt-workspace/assets', name);
const manifestPath = () => join(dir, 'gdt-workspace/assets.json');

function writeScreen(id: string, customHtml: string) {
  mkdirSync(join(dir, 'gdt-workspace/screens'), { recursive: true });
  writeFileSync(join(dir, 'gdt-workspace/screens', `${id}.json`), JSON.stringify({ id, name: '설정', customHtml }));
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'gdt-assets-test-'));
  dir = join(root, 'workspace');
  mkdirSync(join(dir, 'gdt-workspace/assets'), { recursive: true });
  server = createServer((req, res) => {
    if (!handleAssetRequest(req, res, dir, { maxBytes: MAX_BYTES })) res.end('not handled');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
});

afterEach(async () => {
  setScreenReader(null);
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('asset library: adding files', () => {
  it('leaves other addresses to the host', async () => {
    expect((await send('/api/workspace')).text).toBe('not handled');
    expect((await send('/api/assetsfoo')).text).toBe('not handled');
  });

  it('keeps Korean file names and gives them an ASCII id', async () => {
    const { status, json } = await upload('공격 아이콘.svg', '<svg/>');
    expect(status).toBe(201);
    expect(json.item).toMatchObject({ file: '공격 아이콘.svg', displayName: '공격 아이콘', kind: 'icon', license: '' });
    expect(json.item.id).toMatch(/^icon-[0-9a-f]{6}$/);
    expect(readFileSync(assetFile('공격 아이콘.svg'), 'utf8')).toBe('<svg/>');
    expect((await send(json.item.url)).text).toBe('<svg/>');
  });

  it('never overwrites a file with the same name', async () => {
    const first = await upload('sword.png', 'one');
    const second = await upload('sword.png', 'two');
    expect(second.json.item.file).toBe('sword (2).png');
    expect(second.json.item.id).not.toBe(first.json.item.id);
    expect(readFileSync(assetFile('sword.png'), 'utf8')).toBe('one');
    expect(readFileSync(assetFile('sword (2).png'), 'utf8')).toBe('two');
  });

  it('keeps every item when uploads finish at the same time', async () => {
    await Promise.all(Array.from({ length: 6 }, (_, i) => upload('same.png', `file ${i}`)));
    const { json } = await send('/api/assets');
    expect(json.items).toHaveLength(6);
    expect(new Set(json.items.map((item: { id: string }) => item.id)).size).toBe(6);
  });

  it('stores an upload inside the asset folder whatever its name says', async () => {
    const { json } = await upload('..\\../../outside.png', 'x');
    expect(json.item.file).toBe('outside.png');
    expect((await upload('CON.png', 'x')).json.item.file).toBe('_CON.png');
    expect(readdirSync(root)).toEqual(['workspace']);
  });

  it('refuses unsupported, empty and too large files and leaves nothing behind', async () => {
    expect((await upload('run.exe', 'x')).status).toBe(415);
    expect((await upload('empty.png', '')).status).toBe(400);
    expect((await upload('big.png', 'x'.repeat(MAX_BYTES + 1))).status).toBe(413);
    const declared = await upload('big.png', 'x'.repeat(MAX_BYTES + 1), { 'Content-Length': String(MAX_BYTES + 1) });
    expect(declared.status).toBe(413);
    expect(readdirSync(join(dir, 'gdt-workspace/assets'))).toEqual([]);
  });

  it('registers files copied in by hand once, with a stable id', async () => {
    mkdirSync(assetFile('ui'));
    writeFileSync(assetFile('ui/coin.png'), 'coin');
    writeFileSync(assetFile('notes.txt'), 'ignored');
    const first = (await send('/api/assets')).json;
    expect(first.items).toMatchObject([{ id: 'coin', file: 'ui/coin.png', bytes: 4, missing: false }]);
    const saved = readFileSync(manifestPath(), 'utf8');
    expect((await send('/api/assets')).json).toEqual(first);
    expect(readFileSync(manifestPath(), 'utf8')).toBe(saved);
  });

  it('reports a file that was removed by hand', async () => {
    await upload('gone.png', 'x');
    rmSync(assetFile('gone.png'));
    expect((await send('/api/assets')).json.items).toMatchObject([{ id: 'gone', missing: true }]);
    expect((await send('/api/assets/file/gone')).status).toBe(404);
  });

  it('reconnects a missing asset when its file is added again', async () => {
    const { id } = (await upload('sword.png', 'one')).json.item;
    await patch(id, { purpose: '무기', source: '직접 제작', license: 'CC0', tags: ['검'], width: 64, height: 64 });
    rmSync(assetFile('sword.png'));
    const { item } = (await upload('sword.png', 'three')).json;
    expect(item).toMatchObject({ id, purpose: '무기', source: '직접 제작', license: 'CC0', tags: ['검'], bytes: 5, missing: false });
    expect(item.width).toBeUndefined();
    expect((await send('/api/assets')).json.items).toHaveLength(1);
  });

  it('does not give a missing asset the file of another upload', async () => {
    await upload('sword.png', 'one');
    const second = (await upload('sword.png', 'two')).json.item;
    await patch(second.id, { license: 'CC0' });
    rmSync(assetFile('sword (2).png'));
    expect((await upload('sword.png', 'new')).json.item).toMatchObject({ file: 'sword (3).png', license: '' });
    const { items } = (await send('/api/assets')).json;
    expect(items.find((entry: { id: string }) => entry.id === second.id)).toMatchObject({ license: 'CC0', missing: true });
  });

  it('fills in fields that a hand-edited manifest lacks', async () => {
    writeFileSync(assetFile('a.png'), 'x');
    writeFileSync(manifestPath(), JSON.stringify({ items: [{ id: 'a', file: 'a.png', width: '<b>', tags: 'x' }] }));
    const { items } = (await send('/api/assets')).json;
    expect(items).toEqual([
      { id: 'a', kind: 'image', file: 'a.png', displayName: 'a', purpose: '', bytes: 1, source: '', license: '', tags: [], url: '/api/assets/file/a', missing: false },
    ]);
  });

  it('does not replace a damaged manifest', async () => {
    writeFileSync(manifestPath(), '{ broken');
    expect((await send('/api/assets')).json.code).toBe('manifest-corrupt');
    expect((await upload('new.png', 'x')).status).toBe(409);
    expect(readFileSync(manifestPath(), 'utf8')).toBe('{ broken');
  });
});

describe('asset library: serving files', () => {
  it('answers Range requests', async () => {
    await upload('clip.mp4', '0123456789');
    const get = (range: string) => send('/api/assets/file/clip', { headers: { Range: range } });
    const middle = await get('bytes=2-5');
    expect(middle).toMatchObject({ status: 206, text: '2345' });
    expect(middle.headers).toMatchObject({ 'content-range': 'bytes 2-5/10', 'content-length': '4', 'content-type': 'video/mp4' });
    expect((await get('bytes=7-')).text).toBe('789');
    expect((await get('bytes=-3')).text).toBe('789');
    expect((await get('bytes=8-99')).headers['content-range']).toBe('bytes 8-9/10');
    const outside = await get('bytes=10-');
    expect(outside.status).toBe(416);
    expect(outside.headers['content-range']).toBe('bytes */10');
    expect(await get('bytes=0-1,4-5')).toMatchObject({ status: 200, text: '0123456789' });
  });

  it('blocks scripts and type guessing in served files', async () => {
    await upload('logo.svg', '<svg><script>1</script></svg>');
    const { headers } = await send('/api/assets/file/logo');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toMatch(/default-src 'none'.*sandbox/);
  });

  it('does not follow manifest paths or links out of the asset folder', async () => {
    mkdirSync(join(root, 'secret'));
    writeFileSync(join(root, 'secret/key.png'), 'secret');
    symlinkSync(join(root, 'secret'), assetFile('linked'), 'junction');
    const item = (id: string, file: string) => ({ id, kind: 'image', file, displayName: id, tags: [] });
    writeFileSync(
      manifestPath(),
      JSON.stringify({ version: '1.0', items: [item('up', '../../../secret/key.png'), item('link', 'linked/key.png')] })
    );
    expect((await send('/api/assets/file/up')).status).toBe(404);
    expect((await send('/api/assets/file/link')).status).toBe(404);
    expect((await send('/api/assets/file/..%2F..%2Fassets.json')).status).toBe(404);
    expect((await send('/api/assets')).json.items).toMatchObject([{ id: 'link', missing: true }]);
  });

  it('refuses an asset folder that is itself a link to the outside', async () => {
    mkdirSync(join(root, 'elsewhere'));
    rmSync(join(dir, 'gdt-workspace/assets'), { recursive: true });
    symlinkSync(join(root, 'elsewhere'), join(dir, 'gdt-workspace/assets'), 'junction');
    expect((await upload('a.png', 'x')).status).toBe(403);
    expect(readdirSync(join(root, 'elsewhere'))).toEqual([]);
  });
});

describe('asset library: who may ask', () => {
  it('lets the sandboxed iframe load files and nothing else', async () => {
    await upload('ui.woff2', 'font');
    const headers = { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' };
    const file = await send('/api/assets/file/ui', { headers });
    expect(file.status).toBe(200);
    expect(file.headers['access-control-allow-origin']).toBe('null');
    expect((await send('/api/assets', { headers })).status).toBe(403);
    expect((await upload('x.png', 'x', headers)).status).toBe(403);
    expect((await send('/api/assets/ui', { method: 'DELETE', headers })).status).toBe(403);
    expect(existsSync(assetFile('ui.woff2'))).toBe(true);
  });

  it('gives other sites neither CORS access nor a rebound host name', async () => {
    await upload('ui.woff2', 'font');
    const foreign = await send('/api/assets/file/ui', { headers: { Origin: 'https://example.com' } });
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
    expect((await send('/api/assets/file/ui', { headers: { Host: 'example.com' } })).status).toBe(403);
  });
});

describe('asset library: editing and deleting', () => {
  it('saves metadata and rejects unknown or invalid fields', async () => {
    await upload('sword.png', 'x');
    const saved = await patch('sword', { displayName: ' 검 ', license: 'CC0', tags: ['무기', '무기', ''], kind: 'icon', width: 64.4 });
    expect(saved.json.item).toMatchObject({ displayName: '검', license: 'CC0', tags: ['무기'], kind: 'icon', width: 64 });
    expect(JSON.parse(readFileSync(manifestPath(), 'utf8')).items[0]).not.toHaveProperty('url');
    for (const bad of [{ file: '../x.png' }, { id: 'other' }, { kind: 'font' }, { displayName: '' }, { width: -1 }]) {
      expect((await patch('sword', bad)).status).toBe(400);
    }
    expect((await patch('nothing', { license: 'x' })).status).toBe(404);
  });

  it('names the screens that use an asset before deleting it', async () => {
    await upload('sword.png', 'x');
    writeScreen('settings', '<img src="asset://sword">');
    expect((await send('/api/assets')).json.usage).toEqual({ sword: [{ type: 'screen', id: 'settings', name: '설정' }] });
    const refused = await send('/api/assets/sword', { method: 'DELETE' });
    expect(refused).toMatchObject({ status: 409, json: { code: 'asset-in-use', usedBy: [{ id: 'settings' }] } });
    expect(existsSync(assetFile('sword.png'))).toBe(true);
    expect((await send('/api/assets/sword?force=1', { method: 'DELETE' })).status).toBe(200);
    expect(existsSync(assetFile('sword.png'))).toBe(false);
    expect((await send('/api/assets')).json.items).toEqual([]);
  });

  it('asks the host for screens and blocks deletion for each one that failed to load', async () => {
    await upload('sword.png', 'x');
    await upload('shield.png', 'x');
    setScreenReader(() => ({
      screens: { shop: { id: 'shop', name: '상점', customCss: 'url(asset://sword)' } },
      problems: [{ file: 'screens/shop.html', message: '경고', severity: 'warning' }],
    }));
    expect((await send('/api/assets')).json).toMatchObject({
      usage: { sword: [{ type: 'screen', id: 'shop', name: '상점' }] },
      unreadable: [],
    });
    setScreenReader(() => ({ screens: {}, problems: [{ file: 'screens/shop.html', message: '깨짐', severity: 'error' }] }));
    expect((await send('/api/assets/shield', { method: 'DELETE' })).json).toMatchObject({
      code: 'asset-in-use',
      unreadable: ['screens/shop.html'],
    });
  });

  it('counts HTML screens as unreadable when nothing can read them', async () => {
    await upload('sword.png', 'x');
    mkdirSync(join(dir, 'screens'));
    writeFileSync(join(dir, 'screens/shop.html'), '<main></main>');
    for (const reader of [null, () => { throw new Error('no bundle'); }]) {
      setScreenReader(reader);
      expect((await send('/api/assets')).json.unreadable).toEqual(['screens/shop.html']);
    }
  });

  it('does not call an asset unused while a screen file is unreadable', async () => {
    await upload('sword.png', 'x');
    writeScreen('settings', '');
    writeFileSync(join(dir, 'gdt-workspace/screens/settings.json'), '{ broken');
    const refused = await send('/api/assets/sword', { method: 'DELETE' });
    expect(refused.json).toMatchObject({ code: 'asset-in-use', usedBy: [], unreadable: ['gdt-workspace/screens/settings.json'] });
  });
});
