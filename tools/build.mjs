// Build script: concatenates src/js/*.js (sorted) + src/style.css into a single
// self-contained index.html. Also emits dist/core.mjs (pure, DOM-free modules)
// so the world/geometry code can be unit-tested and previewed inside Node.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = join(root, 'src', 'js');
const cssPath = join(root, 'src', 'style.css');
const shellPath = join(root, 'src', 'shell.html');

// Files that must stay free of DOM/WebGL so they can run in Node.
const PURE = ['00_core.js', '06_skillpacks.js', '07_upstream.js', '08_locomotion.js', '10_world.js', '15_physics.js', '20_mesh.js', '25_layout.js', '28_shaders.js', '40_entities.js', '07_trace.js'];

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
  'anime-character-in-code': 'ตัวละครอนิเมะจากโค้ด',
  'character-locomotion-setup': 'ชีวกลศาสตร์ท่าเดิน/วิ่ง',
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

// ---- Complete anime-pilot / anime-character-in-code install ---------------
// Every tracked file of https://github.com/andrewtdiz/anime-pilot is copied into
// vendor/anime-pilot; its measured gait table is exposed to the game runtime.
function animePilotIndex() {
  const dir = join(root, 'vendor', 'anime-pilot');
  if (!existsSync(dir)) return { url: 'github.com/andrewtdiz/anime-pilot', version: 'Clay 0.5.8', files: [], gaits: [] };
  const files = walk(dir).map((f) => [f.slice(dir.length + 1), statSync(f).size]);
  const src = readFileSync(join(dir, 'models', 'gaits.ts'), 'utf8');
  const gaits = [...src.matchAll(/name:\s*"([^"]+)",\s*speed:\s*([\d.]+),\s*cycle:\s*([\d.]+),\s*stay:\s*([\d.]+),\s*ahead:\s*([\d.]+)/g)]
    .map((m) => ({ name: m[1], speed: +m[2], cycle: +m[3], stay: +m[4], ahead: +m[5] }));
  return { url: 'github.com/andrewtdiz/anime-pilot', version: 'Clay 0.5.8', files, gaits };
}
const animePilotJSON = JSON.stringify(animePilotIndex());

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

// ---- Complete upstream install: every tracked file of the 3 repositories ----
// The manifest is written by tools/install-upstream.mjs (git blob hashes).
const UPSTREAM_ROOT = join(root, 'vendor', 'upstream');
const upstreamManifest = JSON.parse(readFileSync(join(root, 'tools', 'upstream-manifest.json'), 'utf8'));
function upstreamIndex() {
  const paths = {}, stats = {};
  for (const r of upstreamManifest.repos) {
    for (const f of r.files) {
      const key = `${r.id}/${f.path}`;
      paths[key] = [f.size, f.sha256.slice(0, 12)];
      const ext = (f.path.match(/\.([a-z0-9]+)$/i) || [, '(none)'])[1].toLowerCase();
      stats[ext] = (stats[ext] || 0) + 1;
    }
  }
  const repos = upstreamManifest.repos.map((r) => ({
    id: r.id, slug: r.slug, label: r.label, sha: r.sha, files: r.files.length,
    bytes: r.bytes, url: r.url, eolNormalized: r.eolNormalized,
    dirs: [...new Set(r.files.map((f) => f.path.split('/').slice(0, -1).join('/') || '.'))].sort(),
  }));
  return { repos, totalFiles: upstreamManifest.totalFiles, totalBytes: upstreamManifest.totalBytes, paths, stats };
}
// OKLCH → sRGB (OKLab matrices), so real color tokens drive real CSS variables.
function oklchToHex(l, c, h) {
  const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const lin = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S];
  const cl = (v) => Math.max(0, Math.min(1, v));
  const srgb = lin.map((v) => { const x = cl(v); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); });
  return '#' + srgb.map((v) => v.toString(16).padStart(2, '0')).join('');
}
function gdtTokens() {
  const reg = JSON.parse(readFileSync(join(UPSTREAM_ROOT, 'GameDesignTokens/registry/core/foundations.json'), 'utf8'));
  const out = { colors: {}, css: {}, dimensions: {}, durations: {}, type: {}, meta: {} };
  const flatten = (obj, path = []) => {
    if (!obj || typeof obj !== 'object') return;
    if (obj.$type) {
      const key = path.join('.'), v = obj.$value;
      if (obj.$type === 'color' && v && typeof v === 'object' && 'l' in v) {
        const hex = oklchToHex(v.l, v.c, v.h);
        out.colors[key] = hex;
        out.css['--gdt-' + key.replace(/\./g, '-')] = hex;
      } else if (obj.$type === 'dimension' && v && v.unit === 'px') {
        out.dimensions[key] = v.value;
        out.css['--gdt-' + key.replace(/\./g, '-')] = `${v.value}px`;
      } else if (obj.$type === 'duration' && v && v.unit === 'ms') {
        out.durations[key] = v.value;
        out.css['--gdt-' + key.replace(/\./g, '-')] = `${v.value}ms`;
      } else if (obj.$type === 'fontFamily' && v) {
        out.type[key] = String(v.value || v);
      }
      return;
    }
    for (const [k, v] of Object.entries(obj)) flatten(v, path.concat(k));
  };
  flatten(reg);
  // Semantically named aliases actually referenced by src/style.css.
  const alias = (name, key, fallback) => {
    if (out.css[key]) out.css[name] = out.css[key];
    else out.css[name] = fallback;
  };
  alias('--gdt-surface', '--gdt-color-surface-panel', 'rgba(18,22,22,.92)');
  alias('--gdt-panel', '--gdt-color-surface-elevated', 'rgba(22,28,28,.96)');
  alias('--gdt-accent', '--gdt-color-accent-primary', '#e6c98c');
  alias('--gdt-focus', '--gdt-color-border-focus', '#f4e7c4');
  alias('--gdt-text', '--gdt-color-text-primary', '#f2ecdd');
  alias('--gdt-danger', '--gdt-color-accent-danger', '#d4553e');
  alias('--gdt-dur-fast', '--gdt-motion-duration-fast', '140ms');
  alias('--gdt-dur-normal', '--gdt-motion-duration-normal', '240ms');
  out.meta = { source: 'registry/core/foundations.json', colorTokens: Object.keys(out.colors).length,
    dimensions: Object.keys(out.dimensions).length, durations: Object.keys(out.durations).length,
    cssVars: Object.keys(out.css).length };
  return out;
}
function gdtRecipes() {
  const dir = join(UPSTREAM_ROOT, 'GameDesignTokens/registry/recipes');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    return { id: d.id, name: d.name, domain: d.domain, intensity: d.intensity, seed: d.defaultSeed,
      durationMs: Math.max(0, ...(d.tracks || []).map((t) => (t.startMs || 0) + (t.durationMs || 0))),
      tracks: (d.tracks || []).length, tags: d.tags || [], concurrency: d.concurrency || null };
  });
}
function gdtCompounds() {
  const dir = join(UPSTREAM_ROOT, 'GameDesignTokens/registry/compounds');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    return { id: d.id, name: d.name, exposedProps: d.exposedProps || [], root: d.root ? d.root.kind : '',
      tokens: d.root && d.root.styleTokens ? Object.values(d.root.styleTokens) : [],
      children: d.root && d.root.children ? d.root.children.length : 0 };
  });
}
function gdtErgonomics() {
  const d = JSON.parse(readFileSync(join(UPSTREAM_ROOT, 'GameDesignTokens/registry/core/ergonomics.json'), 'utf8'));
  return Object.values(d).map((v) => ({ id: v.id, device: v.targetDevice, width: v.refResolution.width,
    height: v.refResolution.height, hit: v.minHitTargetPx, font: v.minFontPx, scale: v.uiScaleMultiplier }));
}
const upstreamJSON = JSON.stringify(upstreamIndex());
const gdtJSON = JSON.stringify(gdtTokens());
const recipesJSON = JSON.stringify(gdtRecipes());
const compoundsJSON = JSON.stringify(gdtCompounds());
const ergonomicsJSON = JSON.stringify(gdtErgonomics());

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
  .replace('/*__ANIME_PILOT__*/{ url: \'github.com/andrewtdiz/anime-pilot\', version: \'Clay 0.5.8\', files: [], gaits: [] }', animePilotJSON)
  .replace('/*__ATMOS__*/[]', atmosJSON)
  .replace('/*__PRESETS__*/[]', presetsJSON)
  .replace('/*__UPSTREAM__*/{ repos: [], totalFiles: 0, totalBytes: 0, paths: {}, stats: {} }', upstreamJSON)
  .replace('/*__GDT__*/{ colors: {}, css: {}, dimensions: {}, durations: {}, type: {}, meta: {} }', gdtJSON)
  .replace('/*__RECIPES__*/[]', recipesJSON)
  .replace('/*__COMPOUNDS__*/[]', compoundsJSON)
  .replace('/*__ERGONOMICS__*/[]', ergonomicsJSON));
const js = chunks.join('\n');

const css = readFileSync(cssPath, 'utf8');
const shell = readFileSync(shellPath, 'utf8');

const html = shell.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'index.html'), html);
// ชื่อไฟล์ที่ผู้ใช้ดาวน์โหลด: ต้องเป็นไบต์เดียวกับ index.html เสมอ
writeFileSync(join(root, 'game.html'), html);

const pureFiles = PURE.filter((f) => existsSync(join(jsDir, f)));
const pureSrc = pureFiles.map((f) => `\n/* ===== ${f} ===== */\n` + readFileSync(join(jsDir, f), 'utf8')).join('\n')
  .replace('/*__ANIME_PILOT__*/{ url: \'github.com/andrewtdiz/anime-pilot\', version: \'Clay 0.5.8\', files: [], gaits: [] }', animePilotJSON);
const CORE_EXPORTS = discoverExports(pureSrc);
const core = pureSrc + `\n\nexport { ${CORE_EXPORTS.join(', ')} };\n`;
writeFileSync(join(root, 'dist', 'core.mjs'), core);

const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`bundled ${files.length} js files -> index.html (${kb(html.length)}) [bark ${kb(texBark.length)}, stone ${kb(texStone.length)}, pbr ${kb(texPBR.length)}, atlas ${kb(texAtlas.length + texAtlasPBR.length)}, skills ${kb(manifestJSON.length)}, atmos ${kb(atmosJSON.length)}, presets ${kb(presetsJSON.length)}]`);
console.log(`pure core -> dist/core.mjs (${kb(core.length)}) [${PURE.join(', ')}]`);
