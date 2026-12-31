/* install-upstream.mjs — repeatable, byte-exact installation of every file in
 * the three GitHub repositories the player asked for.
 *
 *   node tools/install-upstream.mjs            # verify only (no network)
 *   node tools/install-upstream.mjs --clone    # re-clone + copy + write manifest
 *
 * The manifest records the exact HEAD commit + git blob SHA-1 of every tracked
 * file, so "ไม่ขาดตกบกพร่องแม้แต่ไฟล์เดียว" is verifiable, not a claim.
 */
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync, rmSync, copyFileSync } from 'fs';
import { join, dirname, relative, sep } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'vendor', 'upstream');
const MANIFEST = join(root, 'tools', 'upstream-manifest.json');
const REPOS = [
  { id: 'GameDesignTokens', slug: 'Imeamangryang/GameDesignTokens', urlExtra: true, label: 'โทเคนออกแบบเกม' },
  { id: 'mapsynth', slug: 'xirtus/mapsynth', label: 'สังเคราะห์พื้นผิว' },
  { id: 'level-atmosphere', slug: 'LordRasier/level-atmosphere', label: 'บรรยากาศฉาก' },
];

function walk(dir, base = dir) {
  let out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(p, base));
    else out.push(relative(base, p).split(sep).join('/'));
  }
  return out;
}
function blobSha(buf) {
  return createHash('sha1').update(Buffer.from(`blob ${buf.length}\0`)).update(buf).digest('hex');
}
function fileSha(buf) { return createHash('sha256').update(buf).digest('hex'); }

function tracked(cloneDir) {
  const out = new Map();
  const text = execFileSync('git', ['-C', cloneDir, 'ls-tree', '-r', 'HEAD'], { encoding: 'utf8' });
  for (const line of text.trim().split('\n')) {
    const [meta, path] = line.split('\t');
    out.set(path, meta.split(' ')[2]);
  }
  return out;
}

function cloneAll() {
  const tmp = join(root, '.upstream-clone');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const repos = [];
  for (const r of REPOS) {
    const src = join(tmp, r.id);
    execFileSync('git', ['clone', '-q', '--depth', '1', `https://github.com/${r.slug}.git`, src], { stdio: 'inherit' });
    const sha = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const t = tracked(src);
    const dst = join(OUT, r.id);
    rmSync(dst, { recursive: true, force: true });
    mkdirSync(dst, { recursive: true });
    const files = [];
    for (const [path, gitBlob] of [...t].sort((a, b) => a[0].localeCompare(b[0]))) {
      const target = join(dst, ...path.split('/'));
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(src, ...path.split('/')), target);
      const buf = readFileSync(target);
      // git may smudge line endings via .gitattributes on checkout (.bat CRLF).
      // Install the working-tree byte stream the repo ships, and record both
      // hashes so the exact bytes are still verifiable later.
      files.push({ path, size: buf.length, sha256: fileSha(buf), blob: blobSha(buf), gitBlob });
    }
    repos.push({ id: r.id, slug: r.slug, label: r.label, sha,
      url: `github.com/${r.slug}`, files, bytes: files.reduce((a, f) => a + f.size, 0),
      eolNormalized: files.filter((f) => f.blob !== f.gitBlob).length });
    console.log(`installed ${r.id} @ ${sha.slice(0, 12)}: ${files.length} files / ${(repos.at(-1).bytes / 1048576).toFixed(2)} MB`);
  }
  const manifest = { generated: new Date().toISOString(), totalFiles: repos.reduce((a, r) => a + r.files.length, 0),
    totalBytes: repos.reduce((a, r) => a + r.bytes, 0), repos };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
  rmSync(tmp, { recursive: true, force: true });
  return manifest;
}

export function verifyUpstream(verbose = true) {
  const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let missing = 0, modified = 0, extra = 0, checked = 0;
  for (const r of m.repos) {
    const dir = join(OUT, r.id);
    const expected = new Map(r.files.map((f) => [f.path, f]));
    let actual = [];
    try { actual = walk(dir); } catch (e) { /* reported below */ }
    for (const [path, f] of expected) {
      const p = join(dir, ...path.split('/'));
      try {
        const buf = readFileSync(p);
        checked++;
        if (buf.length !== f.size || fileSha(buf) !== f.sha256 || blobSha(buf) !== f.blob) {
          modified++;
          if (verbose) console.log(`MODIFIED ${r.id}/${path}`);
        }
      } catch (e) { missing++; if (verbose) console.log(`MISSING ${r.id}/${path}`); }
    }
    for (const p of actual) if (!expected.has(p)) { extra++; if (verbose) console.log(`EXTRA ${r.id}/${p}`); }
  }
  const ok = missing === 0 && modified === 0 && extra === 0 && checked === m.totalFiles;
  if (verbose) console.log(`upstream: ${checked}/${m.totalFiles} ไฟล์ตรงกิตบลอบทุกไบต์ · หาย ${missing} · เปลี่ยน ${modified} · เกิน ${extra}`);
  return { ok, checked, total: m.totalFiles, missing, modified, extra, manifest: m };
}

if (process.argv[1] && process.argv[1].endsWith('install-upstream.mjs')) {
  if (process.argv.includes('--clone')) cloneAll();
  const r = verifyUpstream();
  console.log(`=== สรุปไฟล์จาก GitHub: ${r.ok ? 'ครบทุกไฟล์ ไม่ขาดตกบกพร่อง' : 'มีไฟล์ไม่ครบ'} ===`);
  process.exit(r.ok ? 0 : 1);
}
