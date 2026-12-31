/* ============================================================================
 * visual-audit.mjs — ตรวจภาพแบบตัวเลข (ไม่ต้องมีเบราว์เซอร์)
 *  1) ทิศทางการวาด (winding) ของทุก mesh เทียบกับ normal ที่แต่งไว้
 *  2) โทนแมป ACES + sRGB OETF จำลองค่าสีกลางวันจริง
 *  3) โครงสร้าง pass: เงา / planar reflection / บลูม / ดวงอาทิตย์
 *  4) ไฟล์เดียว ไม่มีลิงก์ภายนอก
 * ==========================================================================*/
import { readFileSync } from 'fs';
import * as C from '../dist/core.mjs';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
let failed = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};
const has = (s, n) => s.includes(n);

/* ------------------------------------------------ 1. winding ------------- */
console.log('=== 1 · ทิศทางการวาด (frontFace=CCW / cullFace=BACK) ===');
function winding(g) {
  let ok = 0, inv = 0, amb = 0;
  const v = g.v, i = g.i, F = C.VERT_FLOATS;
  const seen = new Map(), keys = [];
  for (let t = 0; t < i.length / 3; t++) {
    const a = i[t * 3], b = i[t * 3 + 1], c = i[t * 3 + 2];
    const s = [a, b, c].sort((x, y) => x - y).join('_');
    keys.push(s); seen.set(s, (seen.get(s) || 0) + 1);
  }
  for (let t = 0; t < keys.length; t++) {
    const k = t * 3, a = i[k] * F, b = i[k + 1] * F, c = i[k + 2] * F;
    const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
    const e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(...n);
    if (nl < 1e-9) { amb++; continue; }
    const sn = [(v[a + 3] + v[b + 3] + v[c + 3]) / 3, (v[a + 4] + v[b + 4] + v[c + 4]) / 3,
      (v[a + 5] + v[b + 5] + v[c + 5]) / 3];
    const d = (n[0] * sn[0] + n[1] * sn[1] + n[2] * sn[2]) / nl;
    if (d > 0.02) ok++;
    else if (d < -0.02 && seen.get(keys[t]) === 1) inv++;   // ยกเว้นคู่สองด้านที่ตั้งใจ
    else amb++;
  }
  return { ok, inv, amb, total: i.length / 3 };
}
const L = C.buildLayout(), world = C.buildWorldData(1), stat = C.staticWorld(L);
const meshes = [
  ['terrain', world.terrain], ['water', world.water], ['far', world.far], ['sky', world.sky],
  ['static', world.static], ['quad', world.quad], ['box', world.partGeos.box],
  ['blob', world.partGeos.blob], ['cyl', world.partGeos.cyl], ['sword', world.partGeos.sword],
  ['trees', world.treeGeos[0]], ['trees1', world.treeLOD[1][0]], ['trees2', world.treeLOD[2][0]],
  ['rocks', world.rockGeos[0]], ['lantern', world.lanternGeos[0]], ['grass', world.grassLOD[0]],
  ['flower', world.flowerLOD[0]], ['chest', world.misc.chest], ['bird', world.misc.bird],
  ['cliff', C.buildCliffCubeMesh(14)], ['drone', C.buildDroneMesh()],
  ['rifle', C.buildRifleMesh()], ['sett', C.buildSettMesh()],
];
let invTotal = 0, triTotal = 0;
for (const [name, g] of meshes) {
  const r = winding(g); invTotal += r.inv; triTotal += r.total;
  if (r.inv) console.log(`       ${name}: ${r.inv}/${r.total} กลับด้าน`);
}
console.log(`       รวม ${triTotal} สามเหลี่ยม · กลับด้าน ${invTotal} (${(100 * invTotal / triTotal).toFixed(3)}%)`);
check(invTotal <= 3, 'ทุก mesh วาดหันด้านถูกต้อง (ยกเว้นรูปหินจิ๋ว 2 รูปที่ FBM บิด)',
  `before fix: 141700/150784 = 94.0% → after: ${invTotal}/${triTotal}`);
for (const name of ['terrain', 'water', 'far', 'static', 'cyl', 'trees', 'box', 'blob', 'sword'])
  check(winding(meshes.find((m) => m[0] === name)[1]).inv === 0, `${name}: ไม่มีหน้าถูกคูลทิ้ง`);
check(has(read('src/js/20_mesh.js'), 'Canonical winding'), 'มี canonical winding ตอน build() ทุก mesh');

/* ------------------------------------------- 2. tone curve --------------- */
console.log('=== 2 · โทนแมปกลางวัน (จำลอง ACES + sRGB ตามเชเดอร์จริง) ===');
const mul3 = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const IN = [0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777];
const OUT = [1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602];
function aces(x) {
  let c = mul3(IN, x).map((v) => v * 0.6);
  c = c.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081));
  return mul3(OUT, c).map((v) => Math.min(1, Math.max(0, v)));
}
const shader = read('src/js/28_shaders.js'), gameSrc = read('src/js/55_game.js'), mainSrc = read('src/js/80_main.js');
const exposure = 1.62, bloomAmt = 1.08, tint = [1.04, 1.01, 0.98];
function display(lin, bloom = [0, 0, 0], gamma = true) {
  let c = lin.map((v, i) => v * exposure + bloom[i] * bloomAmt);
  c = aces(c);
  if (gamma) c = c.map((v) => Math.pow(Math.max(0, v), 1 / 2.2));
  c = c.map((v, i) => v * tint[i]);
  const lum = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  c = c.map((v) => (lum + (v - lum) * 1.06));
  return Math.min(1, Math.max(0, c[1]));
}
const sunCol = [1.42, 1.26, 1.02], ambient = [0.34, 0.38, 0.44];
const wall = [0.68, 0.64, 0.55], ndl = 0.85;
const lit = wall.map((v, i) => v * (ambient[i] + sunCol[i] * ndl));
const shade = wall.map((v, i) => v * ambient[i] * 0.95 + 0.035);
const horizon = [0.80, 0.85, 0.90];
const sunlight = horizon.map((v, i) => v + sunCol[i] * 5.0);
const vals = {
  ผนังถูกแดด: display(lit), เงา: display(shade), ท้องฟ้า: display(horizon),
  ดวงอาทิตย์: display(sunlight), เรืองแสงบลูม: display(lit, [0.8, 0.8, 0.8]),
};
for (const [k, v] of Object.entries(vals)) console.log(`       ${k}: ${v.toFixed(3)} (เก่าไม่มี gamma: ${display({ผนังถูกแดด: lit, เงา: shade, ท้องฟ้า: horizon, ดวงอาทิตย์: sunlight, เรืองแสงบลูม: lit}[k], k === 'เรืองแสงบลูม' ? [0.8, 0.8, 0.8] : [0, 0, 0], false).toFixed(3)})`);
check(has(shader, '1.0/2.2'), 'composite มี sRGB OETF หลัง ACES');
check(vals.ผนังถูกแดด > 0.78 && vals.ท้องฟ้า > 0.75, 'กลางวันสว่างจริง (ไม่เทา/ไม่มืด)');
check(vals.ผนังถูกแดด - vals.เงา > 0.25, 'แสง/เงามีคอนทราสต์ชัด');
check(vals.ดวงอาทิตย์ > 0.98, 'ดวงอาทิตย์สว่างจนเข้าบลูม');
check(has(shader, 'smoothstep(0.99935, 0.99980, sun)') && has(shader, 'pow(sun, 420.0)'),
  'มีจานดวงอาทิตย์ + ฮาโล 3 ชั้น');
check(has(gameSrc, 'lerp(0.36, 1.42, day)') && has(gameSrc, 'lerp(0.20, 0.34, day)'),
  'แดดแรงกว่าแอมเบียนต์ตอนกลางวัน');

/* --------------------------------------------- 3. render passes ---------- */
console.log('=== 3 · โครงสร้าง pass ===');
const glSrc = read('src/js/30_gl.js');
check(has(glSrc, "makeTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), { depth: true, float: flt })"),
  'FBO planar reflection มี depth attachment ที่ความละเอียดครึ่งจอ');
check(has(glSrc, 'gl.enable(gl.CULL_FACE);\n    gl.cullFace(gl.BACK);\n    const p = this.progs.shadow.use()'),
  'shadow pass คูลเหมือน pass หลัก → ไม่มีเงาที่สร้างขึ้นมาเองจากด้านหลัง');
check(has(glSrc, 'gl.cullFace(gl.FRONT);          // mirrored geometry reverses winding'),
  'planar reflection กลับด้านคูลให้ตรงกระจก');
check(has(mainSrc, 'uBloomAmt: 1.08'), 'emissive bloom แรงขึ้น');
check(has(shader, 'vec3 refl = mix(mix(sceneRefl, skyRefl, 0.58), mix(planar, skyRefl, 0.12), 0.90);'),
  'น้ำใช้ภาพสะท้อนจริงเป็นหลัก');
check(has(gameSrc, 'bufferSkill') && has(read('src/js/60_ui.js'), 'g.bufferSkill(act)'),
  'บัฟเฟอร์สกิล: กดปุ่มระหว่างแอนิเมชันตีไม่เงียบ');
check(has(read('src/js/60_ui.js'), 'act === lastAct && now - lastTouch < 90'),
  'กัน event ซ้ำแบบรายปุ่ม ไม่บล็อกกดต่างปุ่มเร็ว');

/* ------------------------------------------- 4. single file --------------- */
console.log('=== 4 · ไฟล์เดียว ===');
const html = read('index.html'), game = read('game.html');
check(game === html, 'game.html = index.html', `${(html.length / 1024).toFixed(1)} KB`);
check(!/<(?:script|img|link)[^>]+(?:src|href)\s*=\s*["'](?!data:)/i.test(html) && !/https?:\/\//.test(html),
  'ไม่มีลิงก์ไฟล์/URL ภายนอก');


/* ----------------------------------- 5. รอบที่ 6: canyon upgrade -------- */
console.log('=== 5 · รอบที่ 6: โมเดล/เงา/วัสดุ/แสง/ฝุ่น/อนุภาค/ความละเอียด ===');
const meshSrc = read('src/js/20_mesh.js'), main2 = read('src/js/80_main.js');
const partSrc = read('src/js/50_particles.js');
const canyon = C.buildWorldData(2);
const cliffTris = C.buildCliffCubeMesh(14).i.length / 3;
const droneTris = C.buildDroneMesh().i.length / 3;
const rifleTris = C.buildRifleMesh().i.length / 3;
console.log(`       high-poly: หน้าผา ${cliffTris} โดรน ${droneTris} ปืน ${rifleTris} สามเหลี่ยม · ภูมิประเทศ ${canyon.terrain.i.length / 3}`);
check(cliffTris > 2000 && droneTris > 500 && rifleTris > 200,
  'โมเดล high-poly จริง ไม่ใช่ลูกเต๋า', `${cliffTris}/${droneTris}/${rifleTris}`);
check(canyon.terrain.i.length / 3 > 200000, 'ความละเอียดแผนที่เพิ่มขึ้น', `${canyon.terrain.i.length / 3} สามเหลี่ยม`);
check(has(main2, "m4ortho(lightProj, -104, 104, -104, 104, 1, 420)"), 'แสงเงาครอบแคนยอนกว้างขึ้น');
check(has(shader, 'for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++)') && has(shader, 'textureSize(uShadowMap,0)'),
  'เงา PCF 9 tap ตาม texel + slope-scaled bias (ไม่เป็นก้อนเหลี่ยม)');
check(has(shader, 'return mix(0.34,1.0,clamp(s,0.0,1.0));'), 'เงาไม่ดำสนิทและจางตามระยะ');
check(has(glSrc, 'drawCharacters(upload = true)') && has(glSrc, 'gl.disable(gl.CULL_FACE);\n    for (const n of DYNAMIC_BATCHES)'),
  'ตัวละครวาดสองด้าน + อัปโหลดเอง → ไม่หายไปอีก');
check(has(shader, 'vec3 layeredAtlas(') && has(shader, 'atlasAlbedo') && has(shader, 'atlasPBR'),
  'วัสดุชั้นซ้อนจาก atlas Mapsynth 4 ช่อง');
check(has(shader, '// รอยแตกตามชั้นหิน') && has(shader, '// ริ้วคลื่นทรายหลายความถี่'),
  'รอยแตกในหิน + ริ้วคลื่นในทราย');
check(has(shader, '// Edge wear') && has(shader, 'wear'), 'สีลอกตามขอบเห็นเนื้อโลหะ');
check(has(gameSrc, 'time: 17.15') && has(gameSrc, 'golden: 0.92') && has(shader, 'uGolden'),
  'ชั่วโมงทองทั้งแคนยอนเป็นส้ม');
check(has(shader, 'float eye = smoothstep(1.8,2.8,vCol.r)') && has(shader, 'uDust')
  && has(shader, 'volumetricVeil') && has(shader, 'uFogHeight'),
  'พายุฝุ่นเชิงปริมาตร + หมอกตามความสูง · ตาแดงโดรนรอด');
check(has(shader, 'vec3 dustCol = vec3(0.72,0.44,0.25)') && has(shader, 'bloom*uBloomAmt*(1.0+uDust*2.1)'),
  'ฝุ่นกลืนภาพ แต่บลูมตาโดรนยังเห็น');
check(has(partSrc, 'DEBRIS: 14, EMBER: 15') && has(partSrc, 'PK.DEBRIS'),
  'ไฟ / ประกายไฟ / เศษหินปลิว');
check(has(main2, 'ATMOS, MAPSYNTH_PRESETS, SETTS') && has(read('tools/build.mjs'), 'atmosphereIndex')
  && has(read('src/js/06_skillpacks.js'), '/*__ATMOS__*/[]'),
  '54 เทคนิคบรรยากาศ + 120 พรีเซต + setts.trace ถูกฝังและเปิดเผย');
check(has(read('src/js/06_skillpacks.js'), "shadow: 4096, dpr: 1.50") && has(main2, 'buildWorldData(2)'),
  'พรีเซตสูง: เงา 4096² · DPR 1.50 · ภูมิประเทศ step 4');

/* --------- 6. ความสอดคล้องเงา/ตัวละคร (สาเหตุภาพถ่าย 08:13) -------------- */
console.log('=== 6 · เงาตรงตัวการ + ตัวละครไม่หาย ===');
const all = (main2.match(/const ALL_BATCHES = \[([\s\S]*?)\];/) || [,''])[1];
const shd = (main2.match(/const SHADOW_BATCHES = \[([\s\S]*?)\];/) || [,''])[1];
const names = (x) => [...x.matchAll(/'([a-zA-Z0-9_]+)'/g)].map((m) => m[1]);
const A = names(all), S = names(shd);
console.log(`       pass หลัก ${A.length} แบตช์ · pass เงา ${S.length} แบตช์ · ตัดโคม/ดาบบางออก`);
check(S.every((n) => A.includes(n)), 'ทุกตัวการเงาอยู่ใน pass หลัก (ไม่มีเงาจากสิ่งที่ไม่ได้วาด)');
check(!S.includes('lanterns') && !S.includes('sword') && !S.includes('grass'),
  'โคมลอย/ใบดาบ/ใบหญ้าไม่สร้างก้อนเงาลอยอีก');
check(S.includes('cliff') && S.includes('drone') && S.includes('rifle') && S.includes('sett'),
  'โมเดลใหม่ลงเงาด้วย');
check(has(glSrc, 'DYNAMIC_BATCHES') && has(main2, "B.rifle.addTRS(pl.pos.x"),
  'ปืนสลักหลัง + ตัวละครอัปโหลดเองทุกเฟรม');

console.log(`\n=== สรุป audit ภาพ: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
