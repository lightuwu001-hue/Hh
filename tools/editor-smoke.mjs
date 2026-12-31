/* ============================================================================
 * editor-smoke.mjs — เปิด editor.html จริงใน JSDOM (สคริปต์รันจริง) +
 * จำลอง canvas 2D / AudioContext / pointer แล้วกดปุ่มทุกปุ่ม
 * ==========================================================================*/
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';

const html = readFileSync('editor.html', 'utf8');
const script = (html.match(/<script>([\s\S]*?)<\/script>/) || [,''])[1];
const stripped = html.replace(/<script>[\s\S]*?<\/script>/, '<script></script>');
let failed = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};
const dom = new JSDOM(stripped, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://local.test/' });
const w = dom.window;
const errors = [];
w.addEventListener('error', (e) => errors.push('window error: ' + (e.error?.stack || e.message)));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ')); origErr(...a); };
w.console.error = (...a) => errors.push('console.error: ' + a.map(String).join(' '));
// mock canvas 2D
const ctx2d = new Proxy({}, { get(t, k) {
  if (k in t) return t[k];
  const fn = () => undefined; t[k] = fn; return fn;
}, set(t, k, v) { t[k] = v; return true; } });
w.HTMLCanvasElement.prototype.getContext = () => ctx2d;
let played = 0;
w.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; }
  createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() { played++; }, stop() {} }; }
  createGain() { return { gain: { value: 0 }, connect() {} }; } };

console.log('=== เอดิเตอร์ฉาก (editor.html · รันสคริปต์จริงใน JSDOM) ===');
try { w.eval(script); } catch (e) { errors.push('eval: ' + (e.stack || e)); }
const $ = (id) => w.document.getElementById(id);
check(errors.length === 0, 'โหลดสคริปต์เอนจิน + UI ไม่มี error', errors[0] || '');
check($('list').children.length === 4, 'ฉากตั้งต้นมี 4 วัตถุ', `${$('list').children.length}`);
check($('status').textContent.includes('เอนจิน v1.1.0'), 'แสดงสถานะเวอร์ชันเอนจิน');
check(w.document.querySelectorAll('.passes li').length === 15, 'แสดงกราฟ 15 pass');
const click = (id) => $(id).click();
click('add'); check($('list').children.length === 5, 'ปุ่มสร้างวัตถุ');
click('dup'); check($('list').children.length === 6, 'ปุ่มทำสำเนา');
click('undo'); check($('list').children.length === 5, 'ปุ่มย้อนกลับ');
click('redo'); check($('list').children.length === 6, 'ปุ่มทำซ้ำ');
click('del'); check($('list').children.length === 5, 'ปุ่มลบ');
// แก้ตำแหน่งผ่าน input
$('list').children[0].click();
$('fx').value = '17'; $('fx').dispatchEvent(new w.Event('change'));
check(JSON.parse($('json').value).entities[0].x === 17, 'แก้ตำแหน่งแล้วเขียนลงฉากจริง');
click('export'); check($('json').value.includes('แคนยอนชั่วโมงทอง'), 'ส่งออก JSON');
const before = $('list').children.length;
click('import'); check($('list').children.length === before && $('status').textContent.includes('นำเข้าฉากสำเร็จ'), 'นำเข้า JSON');
click('sfx'); check($('status').textContent.includes('เล่นเสียง') && played > 0, 'เล่นเสียงผ่าน WebAudioOutput', `osc=${played}`);
click('phys'); check($('status').textContent.includes('จำลองฟิสิกส์ 120 เฟรม'), 'จำลองฟิสิกส์');
// pointer: คลิกเลือก + ลากบน viewport
const view = $('view');
view.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 640 });
const ptr = (type, x, y) => { const e = new w.Event(type, { bubbles: true }); e.clientX = x; e.clientY = y; view.dispatchEvent(e); };
ptr('pointerdown', 450 + 17 * 6, 320 - 8 * 6);
check($('list').querySelectorAll('.item.on').length === 1, 'คลิก viewport เลือกวัตถุด้วย ray-AABB');
ptr('pointermove', 450 + 17 * 6 + 30, 320 - 8 * 6 + 30);
ptr('pointerup', 450 + 17 * 6 + 30, 320 - 8 * 6 + 30);
check($('status').textContent.includes('ย้ายวัตถุ'), 'ลากย้ายวัตถุแบบมีคำสั่ง undo เดียว');
check(errors.length === 0, 'ไม่มี runtime error หลังกดทุกปุ่ม', errors[0] || '');
console.log(`\n=== สรุปเอดิเตอร์: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
