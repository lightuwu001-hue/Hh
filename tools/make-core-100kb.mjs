/* ============================================================================
 * make-core-100kb.mjs — สร้าง compact/index.html: core data แบบไม่ใส่ UI
 *
 * เป้าหมายไม่ใช่บีบไฟล์เกม 7.44 MB ให้เหลือ 100 KB แบบไม่สูญเสีย (ทำไม่ได้)
 * แต่ดึงเฉพาะ pure game core ที่ AI ใช้เป็น reference ในการสร้างเกมใหม่ได้:
 * math/RNG → locomotion → terrain/world → physics → procedural meshes/layout
 * → character rig/animations/AI. ตัด UI, renderer/WebGL, audio, textures และ
 * upstream indexes ออก. ไฟล์ผลลัพธ์ต้องไม่เกิน 100,000 ไบต์ (100 KB แบบ decimal)
 * ==========================================================================*/
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'fs';
import { join, dirname, relative, sep } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = [
  '00_core.js', '08_locomotion.js', '10_world.js', '15_physics.js',
  '20_mesh.js', '25_layout.js', '40_entities.js',
];
const LIMIT = 100000;

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push(...(e.isDirectory() ? walk(p) : e.isFile() ? [p] : []));
  }
  return out;
}

// เอาตาราง gait และบัญชีไฟล์ของ anime-pilot จริง ไม่ใช้ placeholder ว่าง
const pilotDir = join(root, 'vendor', 'anime-pilot');
const pilotFiles = walk(pilotDir)
  .map((f) => [relative(pilotDir, f).split(sep).join('/'), statSync(f).size])
  .sort((a, b) => a[0].localeCompare(b[0]));
const gaitSource = readFileSync(join(pilotDir, 'models', 'gaits.ts'), 'utf8');
const gaits = [...gaitSource.matchAll(
  /name:\s*"([^"]+)",\s*speed:\s*([\d.]+),\s*cycle:\s*([\d.]+),\s*stay:\s*([\d.]+),\s*ahead:\s*([\d.]+)/g,
)].map((m) => ({ name: m[1], speed: +m[2], cycle: +m[3], stay: +m[4], ahead: +m[5] }));
const pilot = {
  url: 'github.com/andrewtdiz/anime-pilot', version: 'Clay 0.5.8',
  files: pilotFiles, gaits,
};

let source = MODULES.map((name) =>
  `\n/* ===== ${name} ===== */\n` + readFileSync(join(root, 'src', 'js', name), 'utf8'),
).join('\n');
const marker = "/*__ANIME_PILOT__*/{ url: 'github.com/andrewtdiz/anime-pilot', version: 'Clay 0.5.8', files: [], gaits: [] }";
if (!source.includes(marker)) throw new Error('anime-pilot placeholder not found');
source = source.replace(marker, JSON.stringify(pilot));

// Minify ให้ AI อ่านเป็น core reference ได้ในไฟล์เดียว โดยยังเป็น JavaScript ปกติ
const minified = execFileSync('npx', ['--yes', 'terser@5.39.0', '-c', '-m'], {
  input: source, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
}).trim();
const minifiedBytes = Buffer.byteLength(minified, 'utf8');
if (minifiedBytes > 96000) throw new Error(`core too large after minify: ${minifiedBytes} bytes`);

const banner = `<!--
  WUXIA GAME CORE · DATA ONLY / NO UI · compact/index.html
  Source: lightuwu001-hue/Hh commit 0001ed14a6bc737d78b212a146ef06c082ebd30b
  Included: math/RNG, anime-pilot gait data, IK/FK locomotion, terrain/world,
  physics, procedural meshes/layout, samurai rig, animations, NPC/enemy AI.
  Excluded: UI/HUD/CSS, WebGL renderer, audio, particles, textures, upstream indexes.
  This is a compact reference for another AI to recreate the game, NOT the full
  7.44 MB playable game. The original index.html is left unchanged.
-->`;
const html = `<!doctype html>
<html lang="th">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wuxia core · data only · 100KB</title></head>
<body>
${banner}
<script type="text/plain" id="wuxia-core">
${minified}
</script>
</body>
</html>
`;
const out = join(root, 'compact', 'index.html');
mkdirSync(join(root, 'compact'), { recursive: true });
writeFileSync(out, html);
const bytes = Buffer.byteLength(html, 'utf8');
if (bytes > LIMIT) throw new Error(`output exceeds ${LIMIT} bytes: ${bytes}`);
const sha = createHash('sha256').update(html).digest('hex');
console.log(`compact/index.html: ${bytes} bytes (${(bytes / 1000).toFixed(2)} KB) · core ${minifiedBytes} bytes · sha256 ${sha}`);
console.log(`modules: ${MODULES.join(', ')} · anime-pilot files=${pilotFiles.length} gaits=${gaits.length}`);
