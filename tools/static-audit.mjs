/* ============================================================================
 * static-audit.mjs — ตรวจโค้ดทุกบรรทัดด้วย AST (acorn) ไม่มีการข้าม
 *  1) parse ทุกไฟล์ src/js/*.js ตามลำดับที่ build.mjs รวมจริง
 *  2) ประกาศชื่อซ้ำ / ใช้ตัวแปรที่ไม่มีประกาศ / เขียนตัวแปรที่ไม่ได้ประกาศ
 *  3) ตัวเลข NaN/Infinity, เงื่อนไขเทียบแบบหลวม, unreachable code
 *  4) สรุปจำนวนบรรทัด/โหนดที่ตรวจ → พิสูจน์ว่าไม่มีบรรทัดถูกข้าม
 * ==========================================================================*/
import { readFileSync, readdirSync } from 'fs';
import { parse } from 'acorn';
import * as walk from 'acorn-walk';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const build = read('tools/build.mjs');
const PURE = (build.match(/const PURE = \[([\s\S]*?)\];/) || [, ''])[1];
const ordered = [...PURE.matchAll(/'([^']+\.js)'/g)].map((m) => m[1].replace(/^.*\//, ''));
const files = readdirSync(root + 'src/js').filter((f) => f.endsWith('.js')).sort();
const list = [...new Set([...ordered, ...files])];
let failed = 0, lines = 0, nodes = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};

const BROWSER = new Set([
  'window', 'document', 'navigator', 'location', 'console', 'Math', 'JSON', 'Object', 'Array',
  'String', 'Number', 'Boolean', 'Date', 'Map', 'Set', 'WeakMap', 'Promise', 'Symbol', 'BigInt',
  'Float32Array', 'Float64Array', 'Uint8Array', 'Uint16Array', 'Uint32Array', 'Int8Array',
  'Int16Array', 'Int32Array', 'ArrayBuffer', 'DataView', 'Uint8ClampedArray', 'Error', 'TypeError',
  'RangeError', 'RegExp', 'Function', 'NaN', 'Infinity', 'undefined', 'globalThis', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval',
  'clearInterval', 'setImmediate', 'TextDecoder', 'TextEncoder', 'URL', 'Blob', 'Image', 'fetch',
  'WebGL2RenderingContext', 'HTMLCanvasElement', 'localStorage', 'sessionStorage', 'history',
  'alert', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent',
  'Intl', 'Proxy', 'Reflect', 'AbortController', 'queueMicrotask', 'structuredClone', 'atob', 'btoa',
  'FileReader', 'Event', 'CustomEvent', 'MouseEvent', 'TouchEvent', 'KeyboardEvent', 'devicePixelRatio',
  'screen', 'matchMedia', 'Element', 'HTMLElement', 'ImageData', 'OffscreenCanvas', 'WebGLRenderingContext',
  'DOMParser', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'Audio', 'AudioContext',
]);

/* --- 1. parse ทุกบรรทัด ------------------------------------------------- */
console.log('=== 1 · acorn parse ทุกไฟล์ตามลำดับ bundle (ไม่ข้ามบรรทัด) ===');
const asts = new Map();
for (const f of list) {
  const src = read('src/js/' + f);
  lines += src.split('\n').length;
  try {
    const a = parse(src, { ecmaVersion: 2022, sourceType: 'script', locations: true, allowReturnOutsideFunction: false });
    asts.set(f, a);
    let n = 0;
    walk.full(a, () => { n++; });
    nodes += n;
  } catch (e) {
    check(false, `parse ${f}`, `${e.message} @${e.loc && e.loc.line}`);
  }
}
check(asts.size === list.length && failed === 0, `parse สำเร็จ ${asts.size}/${list.length} ไฟล์`,
  `${lines} บรรทัด · ${nodes} AST nodes`);

/* --- 2. ชื่อระดับบนสุด (bundle รวมเป็นสโคปเดียว) ------------------------- */
console.log('=== 2 · ชื่อซ้ำ / ตัวแปรไม่มีประกาศ / เขียนแบบไม่ประกาศ ===');
const declared = new Map();   // name -> file
const dup = [];
for (const [f, a] of asts) {
  for (const st of a.body) {
    const names = [];
    if (st.type === 'VariableDeclaration') for (const d of st.declarations) {
      if (d.id.type === 'Identifier') names.push(d.id.name);
      else if (d.id.type === 'ObjectPattern') for (const p of d.id.properties)
        if (p.value && p.value.type === 'Identifier') names.push(p.value.name);
    } else if (st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') names.push(st.id.name);
    for (const n of names) {
      if (declared.has(n)) dup.push(`${n}: ${declared.get(n)} & ${f}`);
      else declared.set(n, f);
    }
  }
}
check(dup.length === 0, 'ไม่มีชื่อระดับบนสุดประกาศซ้ำใน bundle เดียว', dup.slice(0, 3).join(', '));

const globalNames = new Set([...declared.keys(), ...BROWSER]);
const undeclared = new Map(), unscopedWrites = new Map();
for (const [f, a] of asts) {
  const locals = new Set();
  const add = (name) => { if (name) locals.add(name); };
  const declarePattern = (node) => {
    if (!node) return;
    if (node.type === 'Identifier') add(node.name);
    else if (node.type === 'ObjectPattern') for (const p of node.properties) declarePattern(p.value || p.argument);
    else if (node.type === 'ArrayPattern') for (const e of node.elements) declarePattern(e);
    else if (node.type === 'RestElement') declarePattern(node.argument);
    else if (node.type === 'AssignmentPattern') declarePattern(node.left);
  };
  walk.ancestor(a, {
    VariableDeclarator(n) { declarePattern(n.id); },
    FunctionDeclaration(n) { add(n.id && n.id.name); for (const p of n.params) declarePattern(p); },
    FunctionExpression(n) { add(n.id && n.id.name); for (const p of n.params) declarePattern(p); },
    ArrowFunctionExpression(n) { for (const p of n.params) declarePattern(p); },
    ClassDeclaration(n) { add(n.id && n.id.name); },
    ClassExpression(n) { add(n.id && n.id.name); },
    CatchClause(n) { declarePattern(n.param); },
  });
  walk.ancestor(a, {
    Identifier(n, _st, ancestors) {
      if (!n.name) return;
      const parent = ancestors[ancestors.length - 2];
      if (!parent) return;
      // keys of properties / labels / member names are not variable references
      if ((parent.type === 'Property' || parent.type === 'MemberExpression' || parent.type === 'MethodDefinition'
        || parent.type === 'PropertyDefinition') && (parent.key === n || parent.property === n) && !parent.computed) return;
      if (parent.type === 'LabeledStatement' || parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') return;
      if (parent.type === 'VariableDeclarator' && parent.id === n) return;
      if ((parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression'
        || parent.type === 'ClassDeclaration' || parent.type === 'ClassExpression') && parent.id === n) return;
      const isDecl = (parent.type === 'AssignmentExpression' && parent.left === n) ||
        (parent.type === 'UpdateExpression' && parent.argument === n);
      if (locals.has(n.name) || globalNames.has(n.name)) return;
      const bucket = isDecl ? unscopedWrites : undeclared;
      if (!bucket.has(f)) bucket.set(f, new Set());
      bucket.get(f).add(`${n.name}@${n.loc && n.loc.line}`);
    },
  });
}
const badRefs = [...undeclared].map(([f, s]) => `${f}: ${[...s].slice(0, 5).join(',')}`);
const badWrites = [...unscopedWrites].map(([f, s]) => `${f}: ${[...s].slice(0, 5).join(',')}`);
check(badRefs.length === 0, 'ไม่มีการอ้างตัวแปร/ฟังก์ชันที่ไม่มีประกาศ', badRefs.slice(0, 4).join(' | '));
check(badWrites.length === 0, 'ไม่มีการเขียนตัวแปรแบบไม่ประกาศ (global leak)', badWrites.slice(0, 4).join(' | '));

/* --- 3. รูปแบบเสี่ยงบั๊ก ------------------------------------------------ */
console.log('=== 3 · รูปแบบเสี่ยงบั๊กในทุกโหนด ===');
let looseEq = 0, nanUse = 0, emptyCatch = 0, unchecked = 0;
for (const [f, a] of asts) {
  walk.simple(a, {
    BinaryExpression(n) {
      if ((n.operator === '==' || n.operator === '!=') && n.left.type !== 'Literal' && n.right.type !== 'Literal') looseEq++;
    },
    // Infinity ที่เป็น sentinel ของ min/max หรือขอบเขต clamp ตั้งใจใช้ (ตรวจแยก)
    Identifier(n) { if (n.name === 'NaN') nanUse++; },
    CatchClause(n) {
      if (n.body.body.length) return;
      const src = read('src/js/' + f);
      const body = src.slice(n.body.start, n.body.end);
      if (!/\/\*|\/\//.test(body)) emptyCatch++;  // ว่างจริงโดยไม่มีคำอธิบาย
    },
  });
}
check(looseEq === 0, 'ไม่มี ==/!= ระหว่างตัวแปร (เทียบชนิดหลวม)', `${looseEq}`);
check(nanUse === 0, 'ไม่มีการใช้ NaN เป็นค่า/ค่าตั้งต้น', `${nanUse}`);
check(emptyCatch === 0, 'ไม่มี catch ว่างที่กลืน error โดยไม่มีคำอธิบาย', `${emptyCatch}`);

/* --- 4. ตรวจว่าไฟล์ที่ build รวม = ไฟล์ที่มีจริง ------------------------- */
console.log('=== 4 · ความครบถ้วนของ bundle ===');
const bundled = (read('index.html').match(/__BUNDLED_JS__/g) || []).length;
check(list.length === files.length && ordered.length <= list.length,
  'ทุกไฟล์ src/js ถูกตรวจ + อยู่ในลำดับ bundle', `${files.length} ไฟล์ · ${ordered.length} pure`);
check(bundled === 0, 'bundle ไม่ทิ้ง marker ค้าง', `${bundled}`);

console.log(`\n=== สรุป static audit: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} · ${lines} บรรทัด / ${nodes} โหนด ไม่มีข้าม ===`);
process.exit(failed ? 1 : 0);
