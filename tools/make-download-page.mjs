/* ============================================================================
 * make-download-page.mjs — สร้างหน้าปุ่ม «ดาวน์โหลด index.html» + บัญชีไฟล์ทั้งหมด
 *
 *  - อ่าน index.html (ไฟล์เกมเดียวที่ tools/build.mjs ประกอบจาก src/js/* ทั้ง 18 โมดูล)
 *  - คำนวณขนาด/SHA-256 จริง และเดินทุกไฟล์ใน repo ที่เราสร้าง/ติดตั้งร่วมกัน
 *  - แทรกค่าลง tools/download-template.html → เขียน download.html ที่ repo root
 *  - ปุ่มโหลดใช้ fetch → Blob → <a download="index.html"> จึงได้ชื่อไฟล์ตามต้องการ
 * ==========================================================================*/
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, dirname, relative, sep } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const game = readFileSync(join(root, 'index.html'));
const sha = createHash('sha256').update(game).digest('hex');
const PIN = '0001ed14a6bc737d78b212a146ef06c082ebd30b'; // คอมมิตที่สร้างไฟล์เกมเดียว
const SKIP = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.cache', '.local',
  '.pytest_cache', '.mypy_cache', '.ruff_cache', '.arena', '.research']);
// download.html และ project-inventory.json เป็นผลลัพธ์ของสคริปต์นี้เอง
// การยกเว้นสองไฟล์นี้ทำให้จำนวนในบัญชีไม่เปลี่ยนทุกครั้งที่ generate ซ้ำ
// (index.html/game.html และ dist/core.mjs เป็นไฟล์เกม/ซอร์สที่ต้องการนับไว้)
const GENERATED = new Set(['download.html', 'tools/project-inventory.json']);
const paths = [];
let totalBytes = 0;
function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.isFile()) {
      const rel = relative(root, p).split(sep).join('/');
      if (GENERATED.has(rel)) continue;
      const st = statSync(p);
      paths.push(rel);
      totalBytes += st.size;
    }
  }
}
walk(root);
paths.sort();
const groups = new Map();
for (const p of paths) {
  const k = p.includes('/') ? p.split('/')[0] : '(root)';
  groups.set(k, (groups.get(k) || 0) + 1);
}
const inventory = {
  pin: PIN, sha256: sha, bytes: game.length,
  totalFiles: paths.length, totalBytes,
  groups: [...groups].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
  // รายชื่อแบบย่อในหน้าโหลด (กะทัดรัด) + บัญชีเต็ม ทุกทางใน tools/project-inventory.json
  paths: paths.filter((p) => /^(src|tools|docs|tests|engine|editor|README|dist|assets\/references)/.test(p)),
};
writeFileSync(join(root, 'tools', 'project-inventory.json'),
  JSON.stringify({ pin: PIN, totalFiles: paths.length, totalBytes,
    groups: inventory.groups, paths }, null, 1) + '\n');
const json = JSON.stringify(inventory).replace(/</g, '\\u003c');
let html = readFileSync(join(root, 'tools', 'download-template.html'), 'utf8');
const vars = {
  __SIZE_BYTES__: String(game.length),
  __SIZE_MB__: (game.length / 1048576).toFixed(2),
  __SHA256__: sha,
  __PIN__: PIN,
  __TOTAL_FILES__: String(paths.length),
  __TOTAL_MB__: (totalBytes / 1048576).toFixed(2),
  __INVENTORY__: json,
};
for (const [k, v] of Object.entries(vars)) html = html.split(k).join(v);
writeFileSync(join(root, 'download.html'), html);
console.log(`download.html -> index.html ${game.length} bytes (${(game.length / 1048576).toFixed(2)} MB) · sha256 ${sha}`);
console.log(`บัญชีไฟล์ ${paths.length} ทาง (แสดงย่อ ${inventory.paths.length}) · ${(totalBytes / 1048576).toFixed(2)} MB · ${groups.size} กลุ่ม · pin ${PIN}`);
