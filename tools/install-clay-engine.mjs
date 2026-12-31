/* Official Clay Engine install (https://clayengine.com → Install Launcher → Linux x64).
 *
 * docs.clayengine.com/basics/getting-started#install, Linux row:
 *   "Extract the archive and add the directory containing clay to your PATH.
 *    Keep the installed files together. Open a new terminal and run clay --version."
 *
 * This script performs exactly those steps: download the official linux-x64
 * launcher tar, extract it under ~/.local/share/clay-engine (files stay together),
 * link the bundled `clay` into ~/.local/bin, and check `clay --version`.
 * If a signed-in user has already downloaded the archive, set
 * CLAY_LAUNCHER_ARCHIVE=/path/to/archive.tar to install from that official file.
 *
 * No unofficial package, no renamed binary, no third-party mirror.
 */
import { existsSync, mkdirSync, readdirSync, chmodSync, statSync, copyFileSync, symlinkSync, rmSync } from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'https://clayengine.com/download/launcher/linux-x64';
const HOME = homedir();
const DEST = join(HOME, '.local', 'share', 'clay-engine');
const BIN = join(HOME, '.local', 'bin');
const LINK = join(BIN, 'clay');

function version() {
  try { return execFileSync('clay', ['--version'], { encoding: 'utf8', timeout: 20000 }).trim(); }
  catch (e) { return null; }
}
function findClay(dir) {
  if (!existsSync(dir)) return null;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { const f = findClay(p); if (f) return f; }
    else if (e.name === 'clay' || e.name === 'claylauncher') return p;
  }
  return null;
}

const existing = version();
if (existing) { console.log('Clay Engine ติดตั้งอยู่แล้ว: ' + existing); process.exit(0); }

let archive = process.env.CLAY_LAUNCHER_ARCHIVE || '';
if (!archive) {
  const tmp = join(DEST, 'clay-launcher-linux-x64.tar');
  mkdirSync(DEST, { recursive: true });
  // The official download endpoint is a tar archive; curl preserves every byte.
  const res = spawnSync('curl', ['-fL', '--connect-timeout', '10', '--max-time', '180', '-o', tmp, URL],
    { encoding: 'utf8', timeout: 200000 });
  if (res.status !== 0) {
    console.error('ไม่สามารถดาวน์โหลด Clay Launcher ตามวิธีทางการได้: ' + URL);
    console.error((res.stderr || res.stdout || 'curl ล้มเหลว').trim().split('\n').slice(-3).join(' · '));
    console.error('สภาพแวดล้อมนี้อนุญาตเฉพาะ github.com / api.github.com / codeload.github.com / registry.npmjs.org / pypi.org / files.pythonhosted.org');
    console.error('ถ้ามีไฟล์จากปุ่ม Install Launcher แล้ว ให้รัน CLAY_LAUNCHER_ARCHIVE=/path/to/archive.tar node tools/install-clay-engine.mjs');
    process.exit(3);
  }
  archive = tmp;
}
if (!existsSync(archive) || !statSync(archive).isFile()) {
  console.error('ไม่พบไฟล์ official launcher archive: ' + archive); process.exit(3);
}
// Official step: extract the archive, keep installed files together.
const res = spawnSync('tar', ['-xf', archive, '-C', DEST], { encoding: 'utf8', timeout: 120000 });
if (res.status !== 0) { console.error('แตก archive ไม่สำเร็จ: ' + (res.stderr || '').trim()); process.exit(3); }
const bin = findClay(DEST);
if (!bin) { console.error('ไม่พบ clay / claylauncher ใน archive ทางการ'); process.exit(3); }
chmodSync(bin, 0o755);
mkdirSync(BIN, { recursive: true });
try { rmSync(LINK, { force: true }); } catch (e) { /* no old link */ }
try { symlinkSync(bin, LINK); }
catch (e) { copyFileSync(bin, LINK); chmodSync(LINK, 0o755); }
const check = spawnSync(LINK, ['--version'], { encoding: 'utf8', timeout: 20000 });
if (check.status !== 0) { console.error('clay --version ไม่ผ่าน: ' + (check.stderr || check.stdout || '').trim()); process.exit(3); }
console.log('Clay Engine launcher ติดตั้งตามวิธีทางการแล้ว: ' + LINK + ' · ' + (check.stdout || '').trim());
console.log('เกมตัวอย่าง: clay new my-game && cd my-game && clay run');
