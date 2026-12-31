// Build script: concatenates src/js/*.js (sorted) + src/style.css into a single
// self-contained index.html. Also emits dist/core.mjs (pure, DOM-free modules)
// so the world/geometry code can be unit-tested and previewed inside Node.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = join(root, 'src', 'js');
const cssPath = join(root, 'src', 'style.css');
const shellPath = join(root, 'src', 'shell.html');

// Files that must stay free of DOM/WebGL so they can run in Node.
const PURE = ['00_core.js', '10_world.js', '15_physics.js', '20_mesh.js', '25_layout.js', '28_shaders.js', '40_entities.js', '07_trace.js'];

// Auto-discover top-level declarations so the export list never drifts.
function discoverExports(src) {
  const names = new Set();
  const re = /^(?:function|class)\s+([A-Za-z_$][\w$]*)|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm;
  let m;
  while ((m = re.exec(src))) names.add(m[1] || m[2]);
  return [...names];
}

// ---- Embed the installed skill packages as an in-game manifest ------------
// Thai labels only; the rules are applied by the five-stage pipeline above.
function walk(dir) {
  let out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out = out.concat(e.isDirectory() ? walk(p) : [p]);
  }
  return out;
}
const SKILL_LABELS = {
  'level-atmosphere': 'บรรยากาศฉาก',
  'game-design-tokens': 'โทเคนออกแบบเกม',
  'gamedev': 'พัฒนาเกม',
  mapsynth: 'สังเคราะห์พื้นผิว',
};
function skillManifest() {
  const packs = [];
  let totalFiles = 0;
  const skillRoot = join(root, 'skills');
  for (const e of existsSync(skillRoot) ? readdirSync(skillRoot, { withFileTypes: true }) : []) {
    if (!e.isDirectory() || e.name === 'mapsynth') continue;
    const dir = join(skillRoot, e.name);
    const all = walk(dir);
    totalFiles += all.length;
    const skillMd = all.find((f) => f.endsWith('/SKILL.md'));
    const text = skillMd ? readFileSync(skillMd, 'utf8') : '';
    const version = (text.match(/version[:=\s]+v?([\d.]+)/i) || [])[1] || '1';
    const rules = [...text.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1].trim())
      .filter((t) => t.length > 3 && t.length < 90).slice(0, 12);
    const techniques = all.flatMap((f) => f.endsWith('.md')
      ? [...readFileSync(f, 'utf8').matchAll(/^###\s*(?:\d+)\s*[·:]\s*(.+)$/gm)].map((m) => m[1].trim())
      : []);
    packs.push({ id: e.name, name: SKILL_LABELS[e.name] || e.name, version,
      files: all.length, rules, techniques: techniques.length });
  }
  // MapSynth itself is a code package, not a skills/ folder: expose its preset.
  const preset = join(root, 'vendor', 'mapsynth', 'presets', 'pine_bark.preset');
  const mapsynthFiles = (existsSync(join(root, 'vendor', 'mapsynth')) ? walk(join(root, 'vendor', 'mapsynth')).length : 0)
    + (existsSync(join(skillRoot, 'mapsynth')) ? walk(join(skillRoot, 'mapsynth')).length : 0);
  totalFiles += mapsynthFiles;
  packs.push({ id: 'mapsynth', name: 'สังเคราะห์พื้นผิว (Mapsynth)', version: '1',
    files: mapsynthFiles, rules: existsSync(preset)
      ? ['พรีเซตเปลือกสน 2048', 'อ่านสแกนครั้งเดียวแล้วทิ้ง', 'เก็บขอบ สี และความขรุขระของหิน', 'MSY1 · 85 กิโลไบต์ต่อตารางเมตร']
      : [], techniques: 0 });
  return { packs, totalFiles, stages: ['รูปทรง','แสง','น้ำ','ต้นไม้','แต่งภาพรวม'] };
}
const manifestJSON = JSON.stringify(skillManifest());

// ---- Real resource indexes embedded into the game (no dead links) ---------
// 1. 54 level-atmosphere techniques from skills/level-atmosphere/references.
function atmosphereIndex() {
  const dir = join(root, 'skills', 'level-atmosphere', 'references');
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir).filter((x) => x.startsWith('techniques-')).sort()) {
    const text = readFileSync(join(dir, f), 'utf8');
    for (const m of text.matchAll(/^###\s*(\d+)\s*[·:]\s*(.+)$/gm)) {
      out.push([Number(m[1]), m[2].trim(), f.replace('techniques-', '').replace('.md', '')]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}
// 2. All 120 MapSynth presets (name, engine, seed, size_m) — cliff/dust/metal
//    material variation reads this index at runtime.
function presetIndex() {
  const dir = join(root, 'vendor', 'mapsynth', 'presets');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.preset')).sort().map((f) => {
    const t = readFileSync(join(dir, f), 'utf8');
    const get = (k, d = '') => (t.match(new RegExp('^' + k + '\\s+(.+)$', 'm')) || [, d])[1];
    return [f.replace('.preset', ''), get('engine'), Number(get('seed', '7')), Number(get('size_m', '2'))];
  });
}
const atmosJSON = JSON.stringify(atmosphereIndex());
const presetsJSON = JSON.stringify(presetIndex());


const files = readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
let chunks = files.map((f) => `\n/* ===== ${f} ===== */\n` + readFileSync(join(jsDir, f), 'utf8'));
// Inject code-grown texture PNGs as base64 data URIs (keeps index.html self-contained).
const texBark = readFileSync(join(root, 'assets', 'pine_bark.png')).toString('base64');
const texStone = readFileSync(join(root, 'assets', 'stone_ground_512.png')).toString('base64');
const texPBR = readFileSync(join(root, 'assets', 'pbr_512.png')).toString('base64');
const texAtlas = readFileSync(join(root, 'assets', 'atlas_albedo_2048.png')).toString('base64');
const texAtlasPBR = readFileSync(join(root, 'assets', 'atlas_pbr_2048.png')).toString('base64');
chunks = chunks.map((c) => c.replace('/*__TEX_BARK__*/', 'data:image/png;base64,' + texBark)
  .replace('/*__TEX_STONE__*/', 'data:image/png;base64,' + texStone)
  .replace('/*__TEX_PBR__*/', 'data:image/png;base64,' + texPBR)
  .replace('/*__TEX_ATLAS__*/', 'data:image/png;base64,' + texAtlas)
  .replace('/*__TEX_ATLAS_PBR__*/', 'data:image/png;base64,' + texAtlasPBR)
  .replace('/*__SKILLS__*/{ packs: [], totalFiles: 0, stages: [] }', manifestJSON)
  .replace('/*__ATMOS__*/[]', atmosJSON)
  .replace('/*__PRESETS__*/[]', presetsJSON));
const js = chunks.join('\n');

const css = readFileSync(cssPath, 'utf8');
const shell = readFileSync(shellPath, 'utf8');

const html = shell.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'index.html'), html);
// ชื่อไฟล์ที่ผู้ใช้ดาวน์โหลด: ต้องเป็นไบต์เดียวกับ index.html เสมอ
writeFileSync(join(root, 'game.html'), html);

const pureFiles = PURE.filter((f) => existsSync(join(jsDir, f)));
const pureSrc = pureFiles.map((f) => `\n/* ===== ${f} ===== */\n` + readFileSync(join(jsDir, f), 'utf8')).join('\n');
const CORE_EXPORTS = discoverExports(pureSrc);
const core = pureSrc + `\n\nexport { ${CORE_EXPORTS.join(', ')} };\n`;
writeFileSync(join(root, 'dist', 'core.mjs'), core);

const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`bundled ${files.length} js files -> index.html (${kb(html.length)}) [bark ${kb(texBark.length)}, stone ${kb(texStone.length)}, pbr ${kb(texPBR.length)}, atlas ${kb(texAtlas.length + texAtlasPBR.length)}, skills ${kb(manifestJSON.length)}, atmos ${kb(atmosJSON.length)}, presets ${kb(presetsJSON.length)}]`);
console.log(`pure core -> dist/core.mjs (${kb(core.length)}) [${PURE.join(', ')}]`);
