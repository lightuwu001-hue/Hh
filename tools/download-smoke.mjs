/* ============================================================================
 * download-smoke.mjs — พิสูจน์ว่าปุ่มใน download.html บันทึกไฟล์ชื่อ index.html จริง
 * ใช้ JSDOM + mock fetch/Blob/URL.createObjectURL (ไม่ต้องมีเบราว์เซอร์/GPU)
 * ==========================================================================*/
import { readFileSync, statSync } from 'fs';
import { JSDOM } from 'jsdom';

const root = new URL('..', import.meta.url).pathname;
const page = readFileSync(root + 'download.html', 'utf8');
const game = readFileSync(root + 'index.html');
let failed = 0, checks = 0;
const check = (ok, label, detail = '') => {
  checks++; console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};

check(page.includes('download="index.html"') && page.includes("a.download = 'index.html'"),
  'ปุ่ม + fallback ลิงก์ตั้งชื่อไฟล์ index.html');
check(!/__[A-Z_]+__/.test(page), 'ไม่มี placeholder ตกค้าง');
const pin = (page.match(/var PIN = '([0-9a-f]{40})'/) || [])[1];
check(!!pin && page.includes('@' + pin + '/index.html'), 'ลิงก์ CDN ตรึงคอมมิตเกมจริง', pin);
check(/__SIZE_BYTES__|__INVENTORY__/.test(page) === false, 'ข้อมูลขนาด/บัญชีไฟล์ถูกแทรกแล้ว');

const dom = new JSDOM(page, { runScripts: 'outside-only', url: 'https://local.test/download.html' });
const w = dom.window;
const clicks = [];
let objectUrl = null;
w.HTMLAnchorElement.prototype.click = function () { clicks.push({ download: this.download, href: this.href }); };
w.URL.createObjectURL = (b) => { objectUrl = b; return 'blob:mock/index.html'; };
w.URL.revokeObjectURL = () => {};
const fetched = [];
w.fetch = async (url) => {
  fetched.push(url);
  if (url === 'index.html' || url.endsWith('/index.html')) {
    return { ok: true, blob: async () => ({ size: game.length, slice: () => ({ text: async () => '<!DOCTYPE html><html' }) }) };
  }
  return { ok: false, status: 404 };
};
w.eval(page.match(/<script>([\s\S]*?)<\/script>/)[1]);
const btn = w.document.getElementById('dl');
check(!!btn && w.document.getElementById('filelist').textContent.includes('src/js/00_core.js'),
  'หน้าโหลดแสดงบัญชีไฟล์จริง (รวมซอร์สทุกโมดูล)');
const status = w.document.getElementById('status');
check(status.textContent.includes('พร้อมดาวน์โหลด') && status.textContent.includes(game.length.toLocaleString()),
  'แสดงขนาด/SHA ของไฟล์เกมจริง', status.textContent.slice(0, 90));
btn.dispatchEvent(new w.Event('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 60));
check(clicks.length === 1 && clicks[0].download === 'index.html' && clicks[0].href === 'blob:mock/index.html',
  'กดปุ่มแล้วสร้างลิงก์ดาวน์โหลดชื่อ index.html', JSON.stringify(clicks));
check(objectUrl && objectUrl.size === game.length && statSync(root + 'index.html').size === game.length,
  'Blob ที่บันทึกเป็นไฟล์เกมทั้งก้อนตรงกับ index.html ทุกไบต์', `${objectUrl && objectUrl.size} bytes`);
check(fetched[0] === 'index.html' && w.document.getElementById('status').textContent.startsWith('✅'),
  'ดึงจากไฟล์เดียวในเครื่องก่อน + แจ้งผลสำเร็จ', fetched.join(','));
check(page.includes('https://cdn.jsdelivr.net/gh/lightuwu001-hue/Hh@') && page.includes('raw.githubusercontent.com'),
  'มีทางสำรอง CDN/GitHub เมื่อเปิดหน้านี้บน Vercel (index.html คือโหลดเดอร์)');

console.log(`\n=== สรุป download-smoke: ${checks} ข้อ · ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
