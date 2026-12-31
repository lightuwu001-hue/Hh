/* Installs (vendors) the four upstream skill/tool repos the user asked for.
 * Only code + text docs are fetched; NO art assets are downloaded.
 * Sources: api.github.com (raw file contents as base64).
 * Usage: node tools/install-skills.mjs [--verify]
 */
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync } from 'fs';
import { join, dirname, posix } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.github.com/repos';
const verifyOnly = process.argv.includes('--verify');

const REPOS = {
  mapsynth: { repo: 'xirtus/Mapsynth', ref: 'main' },
  'level-atmosphere': { repo: 'LordRasier/level-atmosphere', ref: 'main' },
  'game-design-tokens': { repo: 'Imeamangryang/GameDesignTokens', ref: 'main' },
  gamedev: { repo: 'Serion89/gamedev', ref: 'main' },
};

function curlJSON(url) {
  const out = execFileSync('curl', ['-sS', '-m', '45', '-H', 'Accept: application/vnd.github+json',
    '-H', 'User-Agent: wuxia-installer', url], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
  const d = JSON.parse(out);
  if (d.message) throw new Error(`${d.message}: ${url}`);
  return d;
}
async function getJSON(url) { return curlJSON(url); }
async function getBlob(repo, ref, path) {
  const d = await getJSON(`${API}/${repo}/contents/${path}?ref=${ref}`);
  if (!d.content) throw new Error(`no content for ${path}`);
  return Buffer.from(d.content, 'base64');
}
async function tree(repo, ref) {
  const d = await getJSON(`${API}/${repo}/git/trees/${ref}?recursive=1`);
  if (d.truncated) throw new Error('tree truncated');
  return d.tree.filter((x) => x.type === 'blob');
}
function sha(buf) { return createHash('sha256').update(buf).digest('hex').slice(0, 16); }
function save(rel, buf) {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
  return { path: rel, bytes: buf.length, sha: sha(buf) };
}

// Mapsynth: install the actual crate (Rust source + preset library + licence).
// docs/ (24 MB of report images) is deliberately skipped: code only, no images.
const MAPSYNTH_INCLUDE = (p) =>
  p.startsWith('src/') || p.startsWith('presets/') || p.startsWith('fits/') ||
  ['Cargo.toml', 'Cargo.lock', 'LICENSE', 'README.md', 'build.rs', 'docs/METHOD.md', 'docs/DATASETS.md'].includes(p);
const SKILL_INCLUDE = (p) => p.startsWith('skills/') || p === 'README.md' || p === 'LICENSE' || p === 'CHANGELOG.md';

const manifest = { installed: [], repos: {}, generated: new Date().toISOString() };

for (const [name, meta] of Object.entries(REPOS)) {
  const files = await tree(meta.repo, meta.ref);
  const pick = name === 'mapsynth' ? MAPSYNTH_INCLUDE : SKILL_INCLUDE;
  const chosen = files.filter((f) => pick(f.path));
  let total = 0;
  const entries = [];
  for (const f of chosen) {
    const rel = name === 'mapsynth' ? `vendor/mapsynth/${f.path}` : `skills/${name}/${f.path.replace(/^skills\/[^/]+\//, '')}`;
    const buf = await getBlob(meta.repo, meta.ref, f.path);
    if (!verifyOnly) entries.push(save(rel, buf));
    total += buf.length;
  }
  manifest.repos[name] = { ...meta, files: chosen.length, bytes: total };
  manifest.installed.push(...entries);
  console.log(`${name}: ${chosen.length} files, ${(total / 1024).toFixed(1)} KB ${verifyOnly ? '(verified upstream)' : 'installed'}`);
}

// Our own skill wrapper documenting how MapSynth is used in this project.
const ownSkill = `# mapsynth (WUXIA build)

Generates code-grown PBR textures for the game; installs the upstream Rust crate
into \`vendor/mapsynth/\` (MPL-2.0) and provides a Python port that needs no Rust
toolchain so \`tools/make-textures.py\` can grow a deterministic 2048² pine_bark.

## Commands
\`\`\`sh
node tools/install-skills.mjs        # install / refresh vendored sources
python3 tools/make-textures.py       # grow assets/pine_bark.png (+ PBR maps)
python3 tools/mapsynth_trace.py      # trace a 1 m² sett scan -> assets/setts.trace
node tools/build.mjs                 # embeds the PNG into the single-file game
\`\`\`

## Rules
- Only the \`presets/pine_bark.preset\` numbers, tone curves and the physical
  process (girth-growth splits, interlacing furrows, fibre strips) are used.
- No photo/scan image is downloaded: the reference sett "scan" is grown by
  code, read once, and reduced to outlines, colours and roughness.
- Everything baked into \`index.html\` is generated inside this repository.
`;
if (!verifyOnly) {
  manifest.installed.push(save('skills/mapsynth/SKILL.md', Buffer.from(ownSkill, 'utf8')));
  writeFileSync(join(ROOT, 'skills', 'manifest.json'), JSON.stringify(manifest, null, 2));
}

// Verification: every manifest entry exists with the recorded size + hash.
const mp = join(ROOT, 'skills', 'manifest.json');
if (existsSync(mp)) {
  const m = JSON.parse(readFileSync(mp, 'utf8'));
  let bad = 0;
  for (const e of m.installed) {
    const p = join(ROOT, e.path);
    if (!existsSync(p)) { console.error('MISSING', e.path); bad++; continue; }
    const buf = readFileSync(p);
    if (buf.length !== e.bytes || sha(buf) !== e.sha) { console.error('CORRUPT', e.path); bad++; }
  }
  console.log(`verification: ${m.installed.length} files, ${bad} failures`);
  if (bad) process.exit(1);
}
