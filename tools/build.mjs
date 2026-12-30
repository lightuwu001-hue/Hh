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
const PURE = ['00_core.js', '10_world.js', '20_mesh.js', '25_layout.js', '28_shaders.js', '40_entities.js'];

// Auto-discover top-level declarations so the export list never drifts.
function discoverExports(src) {
  const names = new Set();
  const re = /^(?:function|class)\s+([A-Za-z_$][\w$]*)|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm;
  let m;
  while ((m = re.exec(src))) names.add(m[1] || m[2]);
  return [...names];
}

const files = readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
const chunks = files.map((f) => `\n/* ===== ${f} ===== */\n` + readFileSync(join(jsDir, f), 'utf8'));
const js = chunks.join('\n');

const css = readFileSync(cssPath, 'utf8');
const shell = readFileSync(shellPath, 'utf8');

const html = shell.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'index.html'), html);

const pureFiles = PURE.filter((f) => existsSync(join(jsDir, f)));
const pureSrc = pureFiles.map((f) => `\n/* ===== ${f} ===== */\n` + readFileSync(join(jsDir, f), 'utf8')).join('\n');
const CORE_EXPORTS = discoverExports(pureSrc);
const core = pureSrc + `\n\nexport { ${CORE_EXPORTS.join(', ')} };\n`;
writeFileSync(join(root, 'dist', 'core.mjs'), core);

const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`bundled ${files.length} js files -> index.html (${kb(html.length)})`);
console.log(`pure core -> dist/core.mjs (${kb(core.length)}) [${PURE.join(', ')}]`);
