/* ============================================================================
 * loader-smoke.mjs — ทดสอบโหลดเดอร์ Vercel กันจอดำโดยไม่ต้องมีเบราว์เซอร์
 *   node tools/loader-smoke.mjs
 * จำลอง document/fetch/timer/location แล้วรันสคริปต์จริงจาก vercel-loader.html
 * ครบ 4 เส้นทาง: โหลดสำเร็จ / fetch พัง / fetch ค้าง / document.write ถูกข้าม
 * ==========================================================================*/
import { readFileSync } from 'fs';

const root = new URL('..', import.meta.url).pathname;
const loader = readFileSync(root + 'tools/vercel-loader.html', 'utf8');
const script = (loader.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
const SHA = (loader.match(/var SHA = '([0-9a-f]{40})'/) || [])[1] || '';
let failed = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};

console.log('=== โหลดเดอร์ Vercel: กัน «เข้าเกมแล้วจอดำ» ===');
check(/<div id="boot">/.test(loader) && /กำลังเปิดยุทธภพ/.test(loader)
  && /id="direct"/.test(loader) && /<noscript>/.test(loader),
  'มีหน้าโหลด + ลิงก์สำรองแสดงผลทันที (ไม่มีจอเปล่า #0b1113 อีกต่อไป)');

class AC { constructor() { this.signal = {}; this.aborted = false; } abort() { this.aborted = true; if (this.onabort) this.onabort(); } }

function harness(fetchImpl) {
  const timers = new Map();
  let tid = 0;
  const els = {};
  const document = {
    getElementById(id) { return els[id] || (els[id] = { href: '', textContent: '' }); },
    open() { this.opened = (this.opened || 0) + 1; },
    write(s) { this.written = s; },
    close() { this.closed = (this.closed || 0) + 1; },
  };
  const window = { __wuxia: undefined, AbortController: AC };
  const location = { calls: [], replace(u) { this.calls.push(u); } };
  const setTimeout = (fn, ms) => { const id = ++tid; timers.set(id, { fn, ms, cleared: false }); return id; };
  const clearTimeout = (id) => { if (timers.has(id)) timers.get(id).cleared = true; };
  const fire = (ms) => { for (const t of timers.values()) if (!t.cleared && t.ms === ms) t.fn(); };
  const fetch = (url, opts) => {
    const ctl = opts && opts.signal ? opts : null;
    const p = fetchImpl(url, opts);
    if (ctl) { /* ให้ abort ไปปฏิเสธ promise ผ่าน onabort ถ้าจำเป็น */ }
    return p;
  };
  const run = new Function('window', 'document', 'fetch', 'setTimeout', 'clearTimeout', 'location', 'AbortController', 'Promise', script);
  run(window, document, fetch, setTimeout, clearTimeout, location, AC, Promise);
  return { window, document, location, timers, fire, fetchOpts: [] };
}

async function scenario(name, fetchImpl, drive) {
  const h = harness(fetchImpl);
  await new Promise((r) => setImmediate(r));
  if (drive) await drive(h);
  return h;
}

const GAME = '<!DOCTYPE html><html><body>GAME' + 'x'.repeat(100100) + '</body></html>';

// 1) ปกติ: ได้ไฟล์ครบ → document.open/write/close ไม่ต้องเดินทางออกจาก Vercel
{
  const h = await scenario('ok', () => Promise.resolve({ ok: true, text: () => Promise.resolve(GAME) }));
  check(h.document.opened === 1 && h.document.closed === 1 && h.document.written === GAME
    && h.location.calls.length === 0, 'ได้ไฟล์ครบ → document.write เกมลงหน้าโดยไม่เปลี่ยน URL');
  check(h.document.getElementById('msg').textContent.includes('ได้รับไฟล์เกม'),
    'หน้าโหลดอัปเดตสถานะก่อนเขียนเกม');
}
// 2) fetch พัง → ต้องเดินทางไปลิงก์ตรงเสมอ (ไม่ปล่อยจอดำ)
{
  const h = await scenario('fail', () => Promise.reject(new Error('network')));
  check(h.location.calls.length === 1 && /@arena\/e13e410a-hh\/game\.html$/.test(h.location.calls[0]),
    'fetch ล้มเหลว → location.replace ไปลิงก์สาขาสำรอง', h.location.calls[0] || '-');
}
// 3) ได้ไฟล์สั้นผิดปกติ (error page ของ CDN) → fallback
{
  const h = await scenario('short', () => Promise.resolve({ ok: true, text: () => Promise.resolve('<html>404</html>') }));
  check(h.location.calls.length === 1 && !h.document.written,
    'CDN ส่งหน้า error สั้น ๆ → ไม่เขียนลงจอ ใช้ลิงก์ตรงแทน');
}
// 4) fetch ค้าง → abort ที่ 9s แล้ว fallback
{
  let rejectPending = null;
  const h = harness(() => new Promise((res, rej) => { rejectPending = rej; }));
  // ผูก abort ของ controller กับ promise ที่ค้างอยู่
  const ctl = AC.prototype.abort;
  AC.prototype.abort = function () { ctl.call(this); if (rejectPending) rejectPending(new Error('aborted')); };
  h.fire(9000);
  await new Promise((r) => setImmediate(r));
  AC.prototype.abort = ctl;
  check(h.location.calls.length === 1, 'fetch ค้าง → timeout 9s abort แล้วเปิดลิงก์ตรง ไม่ค้างเป็นจอดำ');
}
// 5) document.write ถูก Chrome ข้าม (watchdog) → ไป CDN ตรง ๆ
{
  const h = await scenario('watchdog', () => Promise.resolve({ ok: true, text: () => Promise.resolve(GAME) }));
  h.fire(18000);
  // จำลองกรณีเขียนแล้วแต่เกมไม่บูต: __wuxia ยังไม่มี
  check(h.location.calls.length === 1 && new RegExp('@' + SHA + '\\/game\\.html$').test(h.location.calls[0]),
    'document.write ถูกข้าม/เกมไม่บูต → watchdog 18s เปิด CDN ตรง', h.location.calls[0] || '-');
  // และต้องไม่เดินทางซ้ำเมื่อบูตสำเร็จแล้ว
  h.window.__wuxia = {};
  const h2 = await scenario('booted', () => Promise.resolve({ ok: true, text: () => Promise.resolve(GAME) }));
  h2.window.__wuxia = {};
  h2.fire(18000);
  check(h2.location.calls.length === 0, 'บูตสำเร็จแล้ว watchdog ไม่เด้งออกจากเกม');
}

console.log(`\n=== สรุปโหลดเดอร์: ${failed === 0 ? 'ผ่านทุกข้อ' : failed + ' ข้อล้มเหลว'} ===`);
process.exit(failed ? 1 : 0);
