/* ============================================================================
 * build-editor.mjs — รวมโมดูล engine/ เป็น editor.html ไฟล์เดียว (ไม่มีลิงก์ภายนอก)
 * ลบ import/export แล้วต่อเป็นสคริปต์ธรรมดาใน IIFE + ฝัง UI/CSS
 * ==========================================================================*/
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { PASS_GRAPH } from '../engine/graph.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engineDir = join(root, 'engine');
const ORDER = ['core.mjs', 'graph.mjs', 'assets.mjs', 'worldgen.mjs', 'backend.mjs',
  'mockgl.mjs', 'physics.mjs', 'audio.mjs', 'editor.mjs', 'editor-ui.js'];

let body = '';
for (const f of ORDER) {
  const src = readFileSync(join(engineDir, f), 'utf8');
  const lines = src.split('\n').filter((l) => !/^\s*import\s+.*;\s*$/.test(l) && !/^export \*/.test(l));
  body += '\n/* ===== ' + f + ' ===== */\n' + lines.map((l) => l.replace(/^export\s+/, '')).join('\n');
}
body += '\nconst ENGINE_VERSION = "1.1.0";\n';

const passList = PASS_GRAPH.map((p, i) =>
  `<li>${String(i + 1).padStart(2, '0')} · ${p.id} → ${p.target}${p.program ? ' · ' + p.program : ''}</li>`).join('\n');

const css = `
*{box-sizing:border-box}body{margin:0;background:#111514;color:#f0e6cd;font:15px/1.5 serif}
header{padding:14px 20px;border-bottom:1px solid #4a4030;background:#1b211f}
h1{margin:0;font-size:20px;color:#e4c07a;letter-spacing:.5px}
.sub{font-size:13px;color:#a9a08a}
.wrap{display:flex;gap:18px;padding:18px;align-items:flex-start;flex-wrap:wrap}
.panel{background:#1c2321;border:1px solid #4a4030;border-radius:10px;padding:14px;width:330px}
.panel h2{margin:0 0 10px;font-size:16px;color:#e4c07a}
button{background:#26302c;color:#f0e6cd;border:1px solid #6a5c40;border-radius:7px;padding:8px 10px;font:inherit;cursor:pointer;margin:3px 2px}
button:hover{background:#37453e}button:disabled{opacity:.45;cursor:default}
.item{display:block;width:100%;text-align:left;margin:4px 0}
.item.on{border-color:#e4c07a;background:#3b3a2c;color:#ffe4a6}
.row{display:flex;align-items:center;gap:6px;margin:5px 0;font-size:13px}
.row label{width:34px;color:#c9ba97}
input[type=number]{width:82px;background:#141a18;color:#f0e6cd;border:1px solid #5b503a;border-radius:5px;padding:5px;font:inherit}
textarea{width:100%;height:130px;background:#141a18;color:#d8cba7;border:1px solid #5b503a;border-radius:6px;font:12px monospace}
#view{background:#171b1a;border:1px solid #4a4030;border-radius:10px;max-width:100%;touch-action:none}
#status{margin:10px 0;color:#c9ba97;font-size:13px}
.passes{columns:2;font-size:12px;color:#b9ac8c;padding-left:18px}
footer{padding:10px 20px;color:#8f8772;font-size:12px;border-top:1px solid #3a3428}
`;
const html = `<!doctype html>
<html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>เอดิเตอร์ฉาก · ยุทธภพ Engine</title>
<style>${css}</style></head>
<body>
<header><h1>เอดิเตอร์ฉาก · ยุทธภพ WebGL2 Engine v1.1.0</h1>
<div class="sub">เอนจินเขียนเอง · แก้ไขฉากได้จริง · ย้อนกลับ/ทำซ้ำ · ฟิสิกส์ · เสียง · ไม่มีลิงก์ภายนอก</div></header>
<div class="wrap">
  <div class="panel">
    <h2>คำสั่ง</h2>
    <button id="add">สร้างวัตถุ</button><button id="dup">ทำสำเนา</button><button id="del">ลบ</button>
    <button id="undo">ย้อนกลับ</button><button id="redo">ทำซ้ำ</button>
    <button id="sfx">เล่นเสียง</button><button id="phys">จำลองฟิสิกส์</button>
    <h2 style="margin-top:14px">วัตถุในฉาก</h2><div id="list"></div>
    <h2 style="margin-top:14px">ตำแหน่งและขนาด</h2>
    <div class="row"><label>x</label><input type="number" id="fx" step="0.5"><label>z</label><input type="number" id="fz" step="0.5"></div>
    <div class="row"><label>y</label><input type="number" id="fy" step="0.5"></div>
    <div class="row"><label>sx</label><input type="number" id="fsx" step="0.2"><label>sz</label><input type="number" id="fsz" step="0.2"></div>
    <div class="row"><label>sy</label><input type="number" id="fsy" step="0.2"></div>
    <h2 style="margin-top:14px">ข้อมูลฉาก</h2>
    <textarea id="json" spellcheck="false"></textarea>
    <button id="export">ส่งออก</button><button id="import">นำเข้า</button>
  </div>
  <div>
    <canvas id="view" width="900" height="640"></canvas>
    <div id="status"></div>
  </div>
  <div class="panel">
    <h2>กราฟเรนเดอร์ 15 pass</h2>
    <ul class="passes">${passList}</ul>
    <h2 style="margin-top:12px">ชั้นเอนจิน</h2>
    <div class="sub">core: ECS + fixed-step 60 Hz · graph: 15 pass · backend: WebGL2 แยกไฟล์ ·
    physics: spatial hash + raycast · audio: มิกเซอร์ PCM · editor: document/undo/redo ·
    assets: atlas 4 พรีเซต · worldgen: ทำซ้ำได้ตาม seed</div>
  </div>
</div>
<footer>ไฟล์เดียว สร้างโดย tools/build-editor.mjs จาก engine/* · ทดสอบด้วย node tools/engine-smoke.mjs</footer>
<script>
(function(){
${body}
})();
</script>
</body></html>
`;
writeFileSync(join(root, 'editor.html'), html);
console.log(`editor.html ← ${ORDER.length} โมดูล · ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB · ${PASS_GRAPH.length} pass`);
