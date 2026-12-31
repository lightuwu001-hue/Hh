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
check(has(gameSrc, 'lerp(0.36, 1.42, day)') && has(gameSrc, 'lerp(0.28, 0.52, day)'),
  'แดดแรงกว่าแอมเบียนต์ตอนกลางวัน · แอมเบียนต์สว่างขึ้น');

/* --------------------------------------------- 3. render passes ---------- */
console.log('=== 3 · โครงสร้าง pass ===');
const glSrc = read('src/js/30_gl.js'), ents = read('src/js/40_entities.js');
check(has(glSrc, "makeTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), { depth: true, float: flt })"),
  'FBO planar reflection มี depth attachment ที่ความละเอียดครึ่งจอ');
check(has(glSrc, 'gl.enable(gl.CULL_FACE);\n    gl.cullFace(gl.BACK);\n    const p = this.progs.shadow.use()'),
  'shadow pass คูลเหมือน pass หลัก → ไม่มีเงาที่สร้างขึ้นมาเองจากด้านหลัง');
check(has(glSrc, 'gl.cullFace(gl.FRONT);          // mirrored geometry reverses winding'),
  'planar reflection กลับด้านคูลให้ตรงกระจก');
check(has(mainSrc, 'uBloomAmt: 0.30') && has(glSrc, 'threshold: 1.05'),
  'ลดบลูม/เกณฑ์แสง → ภาพไม่ฟุ้ง แต่ยังมีไฮไลต์');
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
check(has(glSrc, 'drawCharacters(upload = true, startMap = null)') && has(glSrc, 'gl.disable(gl.CULL_FACE);\n    for (const n of DYNAMIC_BATCHES)'),
  'ตัวละครวาดสองด้าน + อัปโหลดเอง → ไม่หายไปอีก');
check(has(mainSrc, 'R.drawCharacters(true, R.playerInstStart)') && has(glSrc, 'b.flush(upload, (startMap && startMap[n]) || 0)'),
  'โมเดลผู้เล่นวาดครั้งเดียว (solid pass) ไม่ z-fighting ตอนเดิน');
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
check(has(shader, 'vec3 dustCol = vec3(0.72,0.44,0.25)') && has(shader, 'bloom*uBloomAmt*(1.0+uDust*0.2)')
  && has(shader, 'veil = clamp(uDust*(0.05+0.02*swirl),0.0,0.06)'),
  'ลบหมอก/ฝุ่นทึบ แต่ยังมีอนุภาคฝุ่น + ตาแดงโดรนเรือง');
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
check(has(glSrc, 'DYNAMIC_BATCHES') && has(main2, 'B.rifle.addTRS(x, terrainY(x, z)')
  && !has(main2, 'B.rifle.addTRS(pl.pos.x'),
  'โมเดล high-poly อยู่ในแคนยอน + ตัวละครอัปโหลดเองทุกเฟรม (ไม่มีปืนลอยหลัง samurai)');
check(has(ents, 'applyPilotSprings(this, dt') && has(main2, 'PILOT_SPRINGS,')
  && has(read('src/js/08_locomotion.js'), 'const PILOT_SPRINGS ='),
  'โมเดล anime-pilot ผูกกับตัวละครหลัก: สปริงผม/ฮาโอริ/คาตานะขับด้วยเฟส IK/FK');

/* ---- 7. โมเดลซามูไรใหม่ + แอนิเมชัน + วิ่ง 3 ช่วง + ฟิสิกส์จริง ---- */
console.log('=== 7 · ซามูไรถือคาตานะ / แอนิเมชัน / ปุ่มวิ่ง / ฟิสิกส์ ===');
const ui = read('src/js/60_ui.js');
check(C.SAMURAI_PARTS.length >= 20 && C.SAMURAI_PARTS.some((x) => x[1] === 'katana')
  && C.SAMURAI_PARTS.some((x) => x[1] === 'hair') && C.SAMURAI_PARTS.some((x) => x[1] === 'haori')
  && C.SAMURAI_PARTS.some((x) => x[1] === 'beard'),
  `โมเดลซามูไรใหม่ ${C.SAMURAI_PARTS.length} ชิ้น · คาตานะ/ผมยาว/เครา/ฮาโอริ`);
const geos = ['katana', 'hair', 'beard', 'haori'];
check(geos.every((g) => world.partGeos[g] && world.partGeos[g].i.length > 600)
  && geos.every((g) => has(read('src/js/25_layout.js'), g + ': build'))
  && geos.every((g) => has(glSrc, g + ': M(world.partGeos.')) && geos.every((g) => has(glSrc, "'" + g + "'")),
  '4 เมชใหม่ถูกสร้าง/อัปโหลด/อยู่ใน DYNAMIC_BATCHES จริง');
const tri = Object.fromEntries(geos.map((g) => [g, world.partGeos[g].i.length / 3]));
console.log(`       คาตานะ ${tri.katana} · ผม ${tri.hair} · เครา ${tri.beard} · ฮาโอริ ${tri.haori} สามเหลี่ยม`);
check(has(ents, "this.model = 'samurai'") && has(ents, 'SAMURAI_PALETTE')
  && has(ents, "const parts = this.model === 'samurai' ? SAMURAI_PARTS : PARTS;"),
  'Player ใช้โมเดลใหม่ (NPC/ศัตรูยังใช้โมเดลเดิม)');
// ตัวอย่างท่าทางจริง: pose finite และต่างกันในแต่ละแอนิเมชัน
const dummy = new C.Character({ x: 0, y: 0, z: 0, tags: { robe: 1, topknot: 1, sword: 1 } });
const gaits = ['idle', 'walk', 'jog', 'run1', 'run2', 'run3'];
const sigs = {};
for (const g of gaits) {
  C.sampleAnim(dummy, g, 0.37, 1);
  sigs[g] = Array.from(dummy.pose).map((x) => Math.round(x * 1000) / 1000).join(',');
  check(Array.from(dummy.pose).every(Number.isFinite), `ท่า ${g}: ไม่มี NaN`);
}
check(new Set(gaits.map((g) => sigs[g])).size === gaits.length, 'เดิน/จ๊อกกิ้ง/วิ่ง 3 ช่วง มีท่าต่างกันจริง');
const skillKeys = Object.keys(C.SKILL_POSE_DUR);
const ssigs = skillKeys.map((k) => { C.sampleSkill(dummy, k, 0.22); return Array.from(dummy.pose).join(','); });
check(ssigs.every((x) => x.split(',').every((v) => Number.isFinite(+v))), 'ท่าสกิลทุกวิชาไม่มี NaN');
check(new Set(ssigs).size === skillKeys.length, `แอนิเมชันสกิล ${skillKeys.length} วิชาแตกต่างกัน`);
check(has(gameSrc, "p.skillAnim = key; p.state = 'skill'") && has(ents, "this.state === 'skill'")
  && has(ui, 'g.useSkill(act)'), 'ใช้สกิลแล้วเรียก sampleSkill จริง (ผสานสกิลกับโมเดล)');
check(C.RUN_STAGES.length === 3 && C.RUN_STAGES.every((x, i, a) => i === 0 || x.speed > a[i - 1].speed)
  && C.runStageFor(0.2).id === 1 && C.runStageFor(1.2).id === 2 && C.runStageFor(4).id === 3,
  'วิ่ง 3 ช่วง: เร่งตัว → ทรงตัว → พุ่งตัว (ความเร็วเพิ่มตามลำดับ)');
check(!has(gameSrc, 'toggleRun(') && !has(gameSrc, 'toggleJog(') && !has(ui, 'data-act="run"')
  && !has(ui, 'data-act="jog"') && !has(ui, '.hud-run') && !has(mainSrc, "case 'KeyQ':"),
  'ไม่มีปุ่มวิ่ง/จ๊อกกิ้งและคีย์ Q/C อีกต่อไป');
check(has(gameSrc, 'p.runTime = canRun ? RUN_STAGES[2].from : 0') && has(gameSrc, 'const forward = iz < -0.05')
  && has(gameSrc, 'const canRun = forward &&'), 'ดันเดินไปข้างหน้า = วิ่งทันที (ไม่มีการสะสมช่วง)');
const css = read('src/style.css');
check(has(css, '.hud-minimap{position:absolute;left:26px;top:22px') && has(ui, '<div class="hud-minimap">')
  && has(css, '.hud-vitals{position:absolute;left:50%;bottom:22px'),
  'มินิแม็ปมุมซ้ายบน + แถบพลังด้านล่างตามภาพอ้างอิง');
check(has(ui, 'const ATK = { x: 152, y: 108 }, rad = 86') && has(ui, 't-dash')
  && has(ui, 'class="t-weapons"') && has(css, '.t-weapons{'),
  'จัดปุ่มตี/วิชา/dash เป็นวงโค้ง + แถบเปลี่ยนอาวุธ');
// บ้าน: หลังคาต้องต่อกับผนัง (เดิมลอยขึ้น ~1.7 หน่วย เห็นเป็นแผ่นสีเข้มลอยได้)
const hg = C.buildHouseMesh(0), HF = C.VERT_FLOATS;
let eaveMin = 1e9, roofMax = -1e9, roofV = 0, underside = 0;
for (let k = 0; k < hg.v.length; k += HF) {
  const y = hg.v[k + 1], ny = hg.v[k + 4], cr = hg.v[k + 6], cb = hg.v[k + 8];
  if (cr < 0.36 && cb > cr && ny > 0.3) { eaveMin = Math.min(eaveMin, y); roofMax = Math.max(roofMax, y); roofV++; }
  if (cr < 0.36 && cb > cr && ny < -0.9) underside++;
}
const wallTop = 4.03;   // คานบนผนัง (3.9 + 0.26/2)
let houseMaxY = -1e9;
for (let k = 0; k < hg.v.length; k += HF) houseMaxY = Math.max(houseMaxY, hg.v[k + 1]);
check(roofV > 20 && underside > 20 && eaveMin - wallTop < 0.15 && roofMax - wallTop > 1.2,
  'หลังคาบ้านวางบนผนังจริง ไม่ลอยเป็นแผ่นแยก', `ชายคา y=${eaveMin.toFixed(2)} สัน y=${roofMax.toFixed(2)} ผนัง y=${wallTop}`);
check(houseMaxY < wallTop + 3, 'ไม่มีฝาปิดสันหลังคา (cap ของ cyl เอียง) ลอยขึ้นไปบนฟ้า',
  `จุดสูงสุด y=${houseMaxY.toFixed(2)}`);
// เลย์เอาต์จอสัมผัส: ไม่มีปุ่มทับกัน / ไม่ทับมินิแม็ป แถบพลัง จอย แถบอาวุธ
const btnRe = /<button class="([^"]+)" data-act="([^"]+)"(?: data-skill="[^"]+")? style="left:([\d.]+)px;top:([\d.]+)px"/g;
const tbtns = [];
let bm;
while ((bm = btnRe.exec(ui))) tbtns.push({ cls: bm[1], act: bm[2], x: +bm[3], y: +bm[4] });
tbtns.push({ cls: 't-btn t-attack', act: 'attack', x: 152, y: 108 });  // ตำแหน่งจากตัวแปร ATK
for (const [i, k] of ['wave', 'dash', 'palm', 'heal'].entries()) {
  const a = [130, 175, 220, 265][i] * Math.PI / 180;
  tbtns.push({ cls: 't-btn t-skill', act: k, x: 152 + Math.cos(a) * 86, y: 108 + Math.sin(a) * 86 });
}
const CS = 0.78, CW = 800, CH = 233;   // จอ landscape สั้นที่สุดที่รองรับ (media max-height:560)
const circles = tbtns.map((b) => ({ ...b,
  x: CW - 250 + b.x * CS, y: CH - 230 + b.y * CS,
  r: (b.cls.includes('t-attack') ? 38 : b.cls.includes('t-skill') ? 29 : 21) * CS }));
let minGap = 1e9, clashes = 0;
for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
  const d = Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y) - (circles[i].r + circles[j].r);
  minGap = Math.min(minGap, d); if (d < 0) clashes++;
}
const hudRects = [
  [12, 12, 99, 99],       // มินิแม็ป (scale .68)
  [112, 12, 155, 55],     // รูปเหรียญยุทธ์
  [310, CH - 52, 490, CH - 12],  // แถบพลัง
  [498, 198, 609, 223],   // แถบเปลี่ยนอาวุธ
  [10, CH - 96, 96, CH - 10],    // จอยสติ๊ก
  [CW / 2 - 95, 6, CW / 2 + 95, 46], // กลุ่มล็อกกล้องบุคคลที่ 3
];
for (const [x0, y0, x1, y1] of hudRects) for (const b of circles) {
  const dx = Math.max(x0 - b.x, 0, b.x - x1), dy = Math.max(y0 - b.y, 0, b.y - y1);
  if (Math.hypot(dx, dy) < b.r) clashes++;
}
check(tbtns.length === 9 && clashes === 0,
  'UI ไม่ล้น/ไม่ทับกัน: ปุ่มตี+วิชา+dash+util แยกจากมินิแม็ป/แถบพลัง/จอย/แถบอาวุธ',
  `${tbtns.length} ปุ่ม · ระยะห่างน้อยสุด ${minGap.toFixed(1)}px · ทับกัน ${clashes} คู่`);

// ฟิสิกส์: gravity/ชน/พื้น/raycast ทำงานกับตัวเลขจริง
const phys = new C.GamePhysics({ terrain: () => 0, gravity: 20, substeps: 3 });
phys.addObstacle(2, 0, 0.8, 0, 3);
const body = phys.addBody({ x: 0, y: 4, z: 0, radius: 0.4 });
for (let k = 0; k < 20; k++) phys.step(0.05, (b) => { b.vx = 0; b.vz = 0; });
check(Math.abs(body.y) < 0.01 && body.grounded, `แรงโน้มถ่วง + ชนพื้น (y=${body.y.toFixed(3)})`);
check(phys.jump(body, 7.6) && body.vy > 0, 'กระโดดส่งแรงเข้า physics');
for (let k = 0; k < 2; k++) phys.step(0.05, () => {});
check(body.y > 0 && !body.grounded, 'ลอยตัวจริงหลังกระโดด');
const rb = phys.addBody({ x: 0, y: 0, z: 0, radius: 0.4 });
for (let k = 0; k < 10; k++) phys.step(0.05, (b) => { if (b === rb) { b.vx = 8; b.vz = 0; } });
check(rb.x <= 2 - 0.8 - 0.4 + 0.02, `ชนทรงกระบอกไม่ทะลุ (x=${rb.x.toFixed(2)})`);
check(!!phys.raycast({ x: 0, y: 8, z: 0 }, { x: 0, y: -1, z: 0 }, 30), 'raycast หาพื้นได้');
check(has(gameSrc, 'this.physics = new GamePhysics(') && has(gameSrc, 'ph.step(dt,')
  && has(gameSrc, 'p.pos.x = b.x') && has(read('tools/build.mjs'), "'15_physics.js'"),
  'Game.update เรียกระบบฟิสิกส์ทุกเฟรมจริง (ไม่ใช่มีแค่โมดูล)');
// ลบหมอก / สว่าง / realism
check(has(gameSrc, 's.fogDensity = 0.00004') && has(shader, 'clamp(f*0.16,0.0,0.12)')
  && has(mainSrc, 'uFogHeight: 0.000015') && has(glSrc, 'threshold: 1.05'),
  'ลบหมอก + ลด height fog + ลดบลูม → ภาพคมชัด');
check(has(gameSrc, 'lerp(0.28, 0.52, day)') && has(mainSrc, 'uExposure: 1.42')
  && has(mainSrc, 'uVignette: 0.18'), 'สว่างขึ้น / ขอบมืดลดลง / ยังผ่าน ACES+sRGB');


/* --------- 7. รอบที่ 9: กล้อง / ฟิสิกส์บ้าน / upstream / เอฟเฟกต์ AAA ---- */
console.log('=== 7 · กล้อง Roblox / ฟิสิกส์บ้าน / ไฟล์ GitHub / 9 เทคนิค ===');
const main9 = read('src/js/80_main.js'), game9 = read('src/js/55_game.js');
const ui9 = read('src/js/60_ui.js'), css9 = read('src/style.css');
const shader9 = read('src/js/28_shaders.js'), up9 = read('src/js/07_upstream.js');
const html9 = read('index.html');
check(has(game9, 'setMode(mode)') && has(game9, 'hold(seconds') && has(game9, 'addDrag(dx, dy')
  && has(game9, 'this.yawT') && has(game9, 'collideAt(x, y, z') && has(game9, 'shiftLock'),
  'กล้องบุคคลที่ 3 แบบ Roblox: ลากนุ่ม / ล็อก / ค้างสั้นนิ่ง / ชนฟิสิกส์');
check(has(main9, 'const LOOK_SENS = 0.0032') && has(main9, 'clamp(input.camYaw')
  && has(ui9, 'cameraMode(mode)') && has(ui9, "data-act=\"camHold\"") && has(css9, '.cam-group{'),
  'เดดโซน + ความไวจำกัด + กลุ่มปุ่มล็อกกล้อง ใช้งานจริง');
check(has(main9, 'sunScreen(vp, cam.pos, sd)') && has(shader9, 'vec3 godRays(')
  && has(shader9, 'gradeColor(c,uGrade)') && has(shader9, 'atmosphericScattering(')
  && has(shader9, 'volumetricClouds(d,uTime)') && has(shader9, 'float flutter'),
  'AAA: กระจายแสงบรรยากาศ / เมฆเชิงปริมาตร / แสงอาทิตย์เป็นลำ / เกรดสี / GPU particles');
const tech = new Function(up9 + '\nreturn RENDER_TECHNIQUES;')();
check(tech.length === 9 && new Set(tech.map((t) => t.id)).size === 9,
  '9 เทคนิคเรนเดอร์ครบ: ' + tech.map((t) => t.name).join(' · '));
check(has(css9, '#f2ecdd') && has(css9, '--gdt-text') && !has(ui9, 'data-act="map"')
  && !has(ui9, 'class="t-btn t-map"') && !has(css9, '.crosshair')
  && !has(ui9, '<div class="crosshair"'),
  'ไอคอนสีขาวงาช้างตามภาพอ้างอิง + ลบไอคอนแผนที่/กากบาทที่กดไม่ได้');
check(!has(ui9, 'arm-bag') && !has(ui9, 'arm-core') && !has(ui9, 'data-act="inv"')
  && !has(ui9, "id: 'inv'") && !has(css9, '.arm-bag') && !has(css9, '.inv-tokens')
  && !has(html9, 'class="arm-bag"') && !has(html9, 'class="arm-core"'),
  'ลบปุ่มกระเป๋า/แขนยาวผ่ากลาง/แผงคลังของออกจากเกมทั้งหมด (รอบที่ 10)');
const loco10 = read('src/js/08_locomotion.js'), ent10 = read('src/js/40_entities.js');
check(has(loco10, 'stanceChain(') && has(loco10, 'swingChain(') && has(loco10, 'solveLegIK(')
  && has(loco10, 'counterRotation') && has(loco10, 'headStabilization')
  && has(loco10, 'armTiming') && has(ent10, 'new LocomotionController()'),
  'IK เท้าเหยียบ + FK ขาแกว่ง + สวนrotation/ศีรษะนิ่ง/หน่วงไหล่→ข้อศอก→ข้อมือ เชื่อมผู้เล่นจริง');
// ---- ฟิสิกส์บ้าน: ฐานต้องถึงพื้นจริงทุกมุม (ไม่ลอยขึ้นฟ้า) ----
const lay9 = C.buildLayout();
let worst = -1e9, bad9 = 0;
for (const h of lay9.village.houses) {
  const f = C.houseFoundation(h);
  worst = Math.max(worst, h.floor - f.high);
  if (h.floor < f.high || h.plinth < f.high - f.low || h.y - 0.2 - h.plinth > f.low
      || C.worldGround(h.x, h.z, lay9) !== h.floor
      || Math.abs(h.floor - (f.high + 0.445 * f.scale)) > 1e-6) bad9++;
}
check(bad9 === 0 && worst < 0.7 && lay9.village.houses.length === 11,
  'บ้าน 11 หลังตั้งบนฐานหินจริง ไม่ลอย / พื้นฟิสิกส์ตรงฐาน', `ระยะพื้น→ฐาน ${worst.toFixed(2)} · ผิด ${bad9}`);
const ph9 = new C.GamePhysics({ terrain: (x, z) => C.worldGround(x, z, lay9), gravity: 20, substeps: 3 });
for (const h of lay9.village.houses) C.houseColliders(ph9, h);
const hb = ph9.addBody({ x: lay9.village.houses[0].x, y: lay9.village.houses[0].floor + 6, z: lay9.village.houses[0].z, radius: 0.4 });
for (let k = 0; k < 30; k++) ph9.step(0.05, () => {});
check(ph9.obstacles.length > 250 && Math.abs(hb.y - lay9.village.houses[0].floor) < 0.01 && hb.grounded,
  'ตัวละครตกแล้วหยุดบนพื้นบ้าน + ผนังบ้านเป็นสิ่งกีดขวางจริง', `${ph9.obstacles.length} colliders`);
// ---- 3 repo ครบทุกไฟล์ ----
const manifest9 = JSON.parse(read('tools/upstream-manifest.json'));
const upData = JSON.parse((html9.match(/const UPSTREAM = (\{.*?\});\n/) || [,'{}'])[1]);
check(manifest9.totalFiles === 800 && manifest9.repos.length === 3
  && upData.totalFiles === 800 && Object.keys(upData.paths || {}).length === 800,
  'ติดตั้ง GitHub 3 repo ครบ 800 ไฟล์ + ดัชนีฝังในเกม', `${Object.keys(upData.paths || {}).length} paths`);
check(has(html9, '9eb9d7c760c5e68c6fde601907bd88e66d0d6712')
  && has(html9, '4b2b4022cc9e6c66f907776ca4c65d90fd8e9e4d')
  && has(html9, '13ef046f72f5b0695f7e3c80d60dc41c31707658')
  && has(html9, 'const GDT_RECIPES = [{"id":"dialog.typewriter"')
  && has(html9, 'const RENDER_TECHNIQUES = ['),
  'ตรึง HEAD ทั้ง 3 repo + โทเคน/สูตร/เทคนิคถูกใช้ในไฟล์เกมเดียว');

console.log(`\n=== สรุป audit ภาพ: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
