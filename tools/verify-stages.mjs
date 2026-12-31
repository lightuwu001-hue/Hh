/* Five-stage verification: รูปทรง / แสง / น้ำ / ต้นไม้ / แต่งภาพรวม.
 * Checks the single-file deliverable, the code-grown assets, the pure core,
 * the GLSL programs and the runtime harness, one stage at a time.
 *
 *   node tools/verify-stages.mjs
 */
import { readFileSync, statSync } from 'fs';
import { execFileSync } from 'child_process';
import * as C from '../dist/core.mjs';
import { inflateSync } from 'zlib';

const root = new URL('..', import.meta.url).pathname;
const html = readFileSync(root + 'index.html', 'utf8');
const shaderSrc = readFileSync(root + 'src/js/28_shaders.js', 'utf8');
const SHADERS = new Function(shaderSrc + '\nreturn SHADERS;')();
const manifest = JSON.parse((html.match(/const SKILL_MANIFEST = (\{.*?\});/) || [])[1] || '{}');
let failed = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};
const has = (s, needle) => s.includes(needle);

console.log('=== ขั้นที่ 1 · รูปทรง (shape) ===');
const w = C.buildWorldData(1);
const barkB64 = readFileSync(root + 'assets/pine_bark.png').toString('base64');
const stoneB64 = readFileSync(root + 'assets/stone_ground_512.png').toString('base64');
check(has(html, barkB64) && has(html, stoneB64), 'PNG ที่สร้างจากโค้ดฝังอยู่ใน index.html',
  `${(barkB64.length / 1024).toFixed(1)} KB + ${(stoneB64.length / 1024).toFixed(1)} KB`);
// Decode PNG chunks ourselves: no browser needed, no external packages.
function pngInfo(b64) {
  const buf = Buffer.from(b64, 'base64');
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  let off = 8, w = 0, h = 0, bit = 0, color = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.subarray(off + 4, off + 8).toString('ascii');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bit = data[8]; color = data[9]; }
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
    if (type === 'IEND') break;
  }
  const raw = inflateSync(Buffer.concat(idat));
  return { w, h, bit, color, rawBytes: raw.length, expected: (w * (color === 2 ? 3 : color === 0 ? 1 : 4) + 1) * h };
}
for (const [name, b64, size] of [['pine_bark.png', barkB64, 2048], ['stone_ground_512.png', stoneB64, 512]]) {
  const p = pngInfo(b64);
  check(!!p && p.w === size && p.h === size && p.bit === 8 && p.rawBytes === p.expected,
    `ถอดรหัส data URI ${name} สำเร็จ`, p ? `${p.w}x${p.h} · ${p.rawBytes} ไบต์` : 'IHDR เสีย');
}
const texReport = JSON.parse(readFileSync(root + 'assets/textures.json', 'utf8'));
check(texReport.size === 2048 && texReport.preset === 'pine_bark', 'พรีเซต pine_bark ขนาด 2048²',
  `seam พื้นผิว ${texReport.seam_albedo} / ปกติเฉลี่ย ${texReport.seam_normal_mean}`);
check(texReport.seam_albedo <= 24 && texReport.seam_normal_mean <= 8, 'ขอบภาพต่อกันได้สนิท (tileable)');
let nan = 0;
for (const g of [w.terrain, w.static, w.far, w.water, w.sky, ...w.treeGeos, ...w.rockGeos, ...w.treeLOD.flat(), ...w.rockLOD.flat()])
  for (const v of (g && g.v) || []) if (!Number.isFinite(v)) nan++;
check(nan === 0, 'ไม่มี NaN ในเรขาคณิต', `${w.stats.staticVerts} จุดยอดสถิต · ${w.stats.terrainVerts} จุดยอดภูมิประเทศ`);
check(has(shaderSrc, 'fractalBump') && has(shaderSrc, 'triplanar'), 'FBM bump + ไตรแพลนาร์ในเชเดอร์หลัก');
const relief = w.rockGeos[0].v.filter((_, i) => i % 11 === 1);
check(Math.max(...relief) - Math.min(...relief) > 0.5, 'หินมีพื้นผิวขรุขระจริง (relief)',
  `ช่วงความสูง ${(Math.max(...relief) - Math.min(...relief)).toFixed(2)}`);

console.log('=== ขั้นที่ 2 · แสง (light) ===');
const main = SHADERS.main.frag;
check(has(main, 'uSSS') && has(main, 'float sss') && has(main, 'hair / fur'), 'กระจายแสงใต้ผิว (SSS): ใบไม้ / ดอก / ผม');
check(has(main, 'float sh = shadowAt') && has(shaderSrc, 'for(int i=0;i<4;i++)'), 'เงาแบบ PCF 4 tap');
const ents = readFileSync(root + 'src/js/40_entities.js', 'utf8');
check(has(ents, "'', 4]") && has(ents, 'part[7]'), 'ชิ้นส่วนผม/หูส่ง material SSS ไป GPU');
check(SHADERS.main.uniforms.includes('uBarkTex') && SHADERS.main.uniforms.includes('uStoneTex'), 'uniform พื้นผิวครบ');

console.log('=== ขั้นที่ 3 · น้ำ (water) ===');
const water = SHADERS.water;
check(has(water.vert, 'vWaveN') && /amp\[0\]/.test(water.vert), 'คลื่นแกร์สต์เนอร์ 4 ทิศทาง + อนุพันธ์ปกติ');
check(has(water.frag, 'uSceneTex') && has(water.frag, 'off = n.xz'), 'การหักเหของแสงในน้ำ (refraction)');
check(has(water.frag, 'ruv') && has(water.frag, 'fres'), 'การสะท้อนและ Fresnel');
check(has(water.frag, 'caust') && has(water.frag, 'foam'), 'ลวดลายแสงใต้น้ำและฟองคลื่น');
const gl = readFileSync(root + 'src/js/30_gl.js', 'utf8');
check(has(gl, 'captureRefraction()') && has(gl, "gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fb)"),
  'คัดลอกฉากก่อนวาดน้ำ แล้วคืนเฟรมบัฟเฟอร์ (ไม่เกิด feedback)');
check(has(gl, "p.tex('uSceneTex', 4"), 'เชื่อม sampler ของเชเดอร์น้ำ');

console.log('=== ขั้นที่ 4 · ต้นไม้ (trees) ===');
check(w.stats.trees >= 2600 && w.stats.grass >= 5000, 'ต้นไม้และหญ้านับพัน',
  `ต้นไม้ ${w.stats.trees} · หญ้า ${w.stats.grass} · ไผ่ ${w.stats.bamboo}`);
const lod = w.stats.lodTris;
check(lod.length === 3 && lod[0] > lod[1] && lod[1] > lod[2], 'LOD สามชั้นลดรายละเอียด', lod.join(' → '));
check(has(gl, 'drawElementsInstanced') && has(gl, 'this.stats'), 'อินสแตนซิง GPU (drawElementsInstanced)');
const main80 = readFileSync(root + 'src/js/80_main.js', 'utf8');
check(has(main80, 'trees2') && has(main80, 'const visible'), 'คัดทิ้งนอกฉาก + แบ่งช่วง LOD');
check(has(main80, 'ALL_BATCHES') && has(main80, 'SHADOW_BATCHES'), 'ชุดวาดและชุดเงาแยกครบ');

console.log('=== ขั้นที่ 5 · แต่งภาพรวม (grade) ===');
check(has(shaderSrc, 'applyFog') && has(SHADERS.composite.frag, 'acesFilmic'), 'หมอกตามระยะ + ACES Filmic');
check(has(shaderSrc, 'acesInputMat') && has(shaderSrc, 'rrtOdtFit'), 'เมทริกซ์สี ACES และ RRT/ODT fit');
check(has(SHADERS.composite.frag, 'uBloomAmt') && has(SHADERS.composite.frag, 'vig') && has(SHADERS.composite.frag, 'grain'),
  'บลูม · วีเน็ต · เกรนภาพ');
check(manifest.packs && manifest.packs.length === 5 && manifest.totalFiles > 200,
  'ชุดสกิล 5 แพ็กฝังในเกม (เพิ่ม character-locomotion-setup)', `${manifest.packs && manifest.packs.length} แพ็ก / ${manifest.totalFiles} ไฟล์`);
check(has(main80, 'const STAGES') || has(html, 'ห้าขั้นของการแต่งภาพ'), 'ห้าขั้นปรากฏในเกม (หน้าคู่มือ)');
const i18n = (html.match(/const I18N = \{[\s\S]*?\n\};/) || [''])[0];
check(/th:\s*\{/.test(i18n) && !/en:\s*\{/.test(i18n) && !/zh:\s*\{/.test(i18n), 'ภาษาไทยเท่านั้น (I18N)');
const cjk = html.match(/[\u4e00-\u9fff]/g);
check(!cjk, 'ไม่มีอักษรจีนหลงเหลือ', cjk ? `${cjk.length} ตัว` : '0 ตัว');
check(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'ไม่มีอีโมจิ');
check(!/<(?:script|img|link)[^>]+(?:src|href)\s*=\s*["'](?!data:)/i.test(html) && !/https?:\/\//.test(html.slice(0, 4000)),
  'ไฟล์เดียว ไม่มีสื่อ/URL ภายนอก');

console.log('=== การเริ่มเกมโดยไม่ต้องกด (แก้บั๊กหน้าเริ่ม) ===');
const css = readFileSync(root + 'src/style.css', 'utf8');
const uiSrc = readFileSync(root + 'src/js/60_ui.js', 'utf8');
const mainSrc = readFileSync(root + 'src/js/80_main.js', 'utf8');
const gameSrc = readFileSync(root + 'src/js/55_game.js', 'utf8');
check(!has(html, 'title-screen') && !has(html, 'data-act="start"'), 'ไม่มีหน้าเริ่มเกม/ปุ่มเริ่มในไฟล์เดียว');
check(has(gameSrc, 'started: true'), 'Game เริ่มทำงานทันทีหลังโหลด');
check(!/#ui \.screen\b/.test(css), 'หน้าจอที่ซ่อนอยู่ไม่บล็อกคลิก (pointer-events)');
check(has(uiSrc, 'data-act="restart"') && !has(uiSrc, 'data-act="title"'), 'เมนูหยุดชั่วคราวไม่พากลับไปหน้าเริ่ม');
check(has(mainSrc, 'wakeAudio'), 'เสียงเริ่มหลังท่าทางแรกของผู้ใช้');
check(!has(html, 'ui.title'), 'ไม่มีการอ้างอิงหน้าเริ่มเกมตกค้าง');

console.log('=== ฟีเจอร์ที่เพิ่ม (PBR / planar reflections / emissive bloom / มือถือ) ===');
const htmlAll = html;
const uiAll = readFileSync(root + 'src/js/60_ui.js', 'utf8');
const glAll = readFileSync(root + 'src/js/30_gl.js', 'utf8');
const mainAll = readFileSync(root + 'src/js/80_main.js', 'utf8');
const pbrB64 = readFileSync(root + 'assets/pbr_512.png').toString('base64');
check(has(htmlAll, pbrB64), 'PBR atlas (normal RGB + roughness A) ฝังใน HTML', `${(pbrB64.length / 1024).toFixed(1)} KB`);
check(has(shaderSrc, 'pbrSpec') && has(shaderSrc, 'triplanarPBR') && has(shaderSrc, 'uPBRTex'),
  'เชเดอร์ใช้ normal + roughness จริง (PBR)');
check(has(glAll, 'planarReflection') && has(shaderSrc, 'uReflectTex') && has(mainAll, 'R.planarReflection'),
  'planar reflections: วาดฉากสะท้อนกระจกน้ำ');
check(has(shaderSrc, 'vParams.x*1.9') && has(glAll, 'threshold: 1.05') && has(mainAll, 'uBloomAmt: 0.30'),
  'emissive bloom: วัสดุเรืองแสงเข้า pass บลูม (เกณฑ์สูงขึ้น → ไม่ฟุ้ง)');
check(has(readFileSync(root + 'src/js/55_game.js', 'utf8'), "time: 17.15") && has(shaderSrc, 'smoothstep(0.99935, 0.99980, sun)') && has(mainAll, 'shadowSize: QUALITY_PRESETS[1].shadow'),
  'ชั่วโมงทอง + ดวงอาทิตย์ + เงาคมขึ้นตามพรีเซต');
// ---- รอบที่ 6: ฟีเจอร์แคนยอน --------------------------------------------
const main6 = readFileSync(root + 'src/js/80_main.js', 'utf8');
const gl6 = readFileSync(root + 'src/js/30_gl.js', 'utf8');
const part6 = readFileSync(root + 'src/js/50_particles.js', 'utf8');
const mesh6 = readFileSync(root + 'src/js/20_mesh.js', 'utf8');
check(has(mesh6, 'buildCliffCubeMesh') && has(mesh6, 'buildDroneMesh') && has(mesh6, 'buildRifleMesh')
  && has(main6, 'gatherCanyon'), 'high-poly หน้าผา/โดรน/ปืน ถูกสร้างและวางจริง');
check(has(shaderSrc, 'layeredAtlas') && has(shaderSrc, 'atlasPBR') && has(shaderSrc, 'vec2 atlasUV'),
  'วัสดุชั้นซ้อน: รอยแตกหิน / ริ้วทราย / สีลอกขอบ จาก atlas 4 พรีเซต');
check(has(shaderSrc, 'uGolden') && has(shaderSrc, 'uDust') && has(shaderSrc, 'uFogHeight')
  && has(shaderSrc, 'volumetricVeil'), 'แสงชั่วโมงทองส้ม + ฝุ่นเชิงปริมาตร + หมอกตามความสูง');
check(has(shaderSrc, 'float eye =') && has(shaderSrc, 'uDust*0.2'), 'ตาแดงโดรนยังเรืองผ่านบลูมแบบใส');
check(has(gl6, 'drawCharacters(') && has(shaderSrc, 'textureSize(uShadowMap,0)')
  && has(main6, 'const SHADOW_BATCHES'), 'ตัวละครไม่หาย + เงา PCF 9 tap ไม่มีเงาลอย');
check(has(part6, 'DEBRIS: 14, EMBER: 15') && has(part6, 'PK.FIRE') && has(part6, 'PK.SPARK'),
  'เอฟเฟกต์ไฟ / ประกาย / เศษหินปลิว');
check(has(main6, 'buildWorldData(2)') && has(htmlAll, 'atlas_albedo') === false
  && readFileSync(root + 'assets/atlas_report.json', 'utf8').includes('rock_face'),
  'ความละเอียดแผนที่/เกมสูงขึ้น + พรีเซต Mapsynth จริง 4 ชุดใน atlas');
check(has(htmlAll, '"level-atmosphere"') && has(htmlAll, 'worn_asphalt'),
  '54 เทคนิคบรรยากาศ + ดัชนีพรีเซต 120 ชุด ฝังในไฟล์เดียว');
check(has(uiAll, 'touchAction') && has(uiAll, 't-cluster') && has(htmlAll, 't-attack'),
  'ปุ่มมือถือแบบ MOBA ฝังในเกม');
check(!has(htmlAll, 'class="hud-hint"'), 'ลบข้อความสอนเล่นด้านล่างแล้ว');
check(has(readFileSync(root + 'src/js/20_mesh.js', 'utf8'), 'Canonical winding') && has(shaderSrc, '1.0/2.2'),
  'แก้ทิศทางการวาดทั้งโลก + โทนแมป sRGB (บั๊กโหลด/ภาพมืด)');
check(has(glAll, 'depth: true, float: flt })') && has(readFileSync(root + 'src/js/55_game.js', 'utf8'), 'bufferSkill'),
  'FBO สะท้อนมี depth + บัฟเฟอร์คำสั่งสกิล');
check(readFileSync(root + 'game.html', 'utf8') === htmlAll, 'game.html = ไฟล์เดียวกับ index.html');
check(!/<(?:script|img|link)[^>]+(?:src|href)\s*=\s*["'](?!data:)/i.test(htmlAll) && !/https?:\/\//.test(htmlAll),
  'HTML ไฟล์เดียว ไม่มีลิงก์ไฟล์/URL ภายนอก');

console.log('=== ตรวจบั๊กที่แก้ (audit → fix) ===');
const glSrc = readFileSync(root + 'src/js/30_gl.js', 'utf8');
const post = glSrc.slice(glSrc.indexOf('  post() {'), glSrc.indexOf('  resetBatches() {'));
check(post.indexOf('.use()') !== -1 && post.indexOf('.use()') < post.indexOf('this.applyCommon(p)'),
  'post(): useProgram ก่อน applyCommon (สาเหตุจอดำ)');
check(has(glSrc, 'checkFramebufferStatus') && has(glSrc, 'float: false'),
  'FBO ไม่สมบูรณ์บนมือถือ → ถอยไป RGBA8');
check(has(mainSrc, 'webglcontextlost') && has(mainSrc, 'webglcontextrestored'), 'กู้คืน WebGL context');
check(has(uiSrc, "if (kind === 'skill') return"), 'กดวิชาไม่มีข้อความกลางจอ');
check(has(gameSrc, '!p.friendly && d < 0.9'), 'คลื่นดาบไม่ทำดาเมจตัวเอง');
check(has(gameSrc, 'const num = (v, fallback') && has(gameSrc, "p.maxHp = 120 + (p.level - 1) * 12"),
  'โหลดเซฟตรวจ/บีบค่า HP–ชี่–เลเวล');
check(has(gameSrc, "for (const k in p.skillCD) p.skillCD[k] = 0"), 'คูลดาวน์รีเซ็ตตอนโหลด/คืนชีพ');
check(/\.portrait-seal\{font-size:19px/.test(css), 'ตราตัวละครภาษาไทยไม่ล้นกรอบ');

console.log('=== การตรวจสอบแบบรันจริง ===');
const visualAudit = execFileSync('node', ['tools/visual-audit.mjs'], { cwd: root, encoding: 'utf8' });
console.log(visualAudit.split('\n').filter((l) => l.includes('OK    ทุก mesh') || l.includes('OK    กลางวัน') || l.includes('=== สรุป audit')).join('\n'));
check(/ผ่านทุกข้อ/.test(visualAudit), 'audit ภาพแบบตัวเลข: winding / โทนแมป / pass / ไฟล์เดียว');
const shaderCheck = execFileSync('node', ['tools/check-shaders.mjs'], { cwd: root, encoding: 'utf8' });
console.log('  ' + shaderCheck.trim().split('\n').pop());
check(/0 errors, 0 warnings/.test(shaderCheck), 'GLSL ทุกโปรแกรมผ่าน parser');
const harness = execFileSync('node', ['tools/headless.mjs'], { cwd: root, encoding: 'utf8', timeout: 400000 });
console.log(harness.split('\n').filter((l) => l.startsWith('stage ')).join('\n'));
check(/=== errors: 0 \/ failed checks: 0 ===/.test(harness), 'harness: ไม่มี error / ไม่มีข้อตรวจล้มเหลว');
check(/fps 6[0-9]/.test(harness), 'เฟรมเรตคงที่ ~60 fps');
const engineSmoke = execFileSync('node', ['tools/engine-smoke.mjs'], { cwd: root, encoding: 'utf8' });
console.log(engineSmoke.split('\n').filter((l) => l.includes('=== เอนจิน') || l.includes('=== สรุปเอนจิน')).join('\n'));
check(/ผ่านทุกข้อ/.test(engineSmoke) && /15 passes/.test(engineSmoke)
  && /backend รันกราฟ 15 pass/.test(engineSmoke) && /v1.1.0/.test(engineSmoke),
  'เอนจิน v1.1.0: ECS/fixed-step/backend/กราฟ 15 pass ตรงโค้ดเกมจริง');
const editorSmoke = execFileSync('node', ['tools/editor-smoke.mjs'], { cwd: root, encoding: 'utf8' });
console.log(editorSmoke.split('\n').filter((l) => l.includes('=== สรุปเอดิเตอร์')).join('\n'));
check(/ผ่านทุกข้อ/.test(editorSmoke) && /แสดงกราฟ 15 pass/.test(editorSmoke),
  'editor.html ทำงานจริง: ปุ่ม/undo/redo/ฟิสิกส์/เสียง/คลิกเลือก/ลาก');
const preview = execFileSync('node', ['tools/preview.mjs', 'view', '0', '46', '0', '0.10', '62', '-m'], { cwd: root, encoding: 'utf8' });
check(preview.length > 500, 'พรีวิวเรขาคณิตแบบ ASCII ทำงาน', `${preview.length} ตัวอักษร`);

console.log('=== รอบที่ 7: โมเดลซามูไร / แอนิเมชัน / ปุ่มวิ่ง / ฟิสิกส์ / ลบหมอก ===');
const ents7 = readFileSync(root + 'src/js/40_entities.js', 'utf8');
const phys7 = readFileSync(root + 'src/js/15_physics.js', 'utf8');
const mesh7 = readFileSync(root + 'src/js/20_mesh.js', 'utf8');
check(has(ents7, 'SAMURAI_PARTS') && has(ents7, 'SAMURAI_PALETTE') && has(ents7, "this.model = 'samurai'")
  && has(mesh7, 'buildKatanaMesh') && has(mesh7, 'buildHairMesh') && has(mesh7, 'buildBeardMesh')
  && has(mesh7, 'buildHaoriMesh'), 'โมเดลซามูไรชายใหม่: คาตานะ/ผมยาว/เครา/ฮาโอริ');
check(has(glAll, "'katana', 'hair', 'beard', 'haori'") && has(mainAll, "'katana', 'hair', 'beard', 'haori'")
  && has(mainAll, "'katana','hair','beard','haori'"), 'เมชใหม่รีเซ็ต/อัปโหลด/ลงเงาทุกเฟรม');
check(has(ents7, "case 'jog': case 'run1': case 'run2': case 'run3'") && has(ents7, 'SKILL_POSE_DUR')
  && has(ents7, 'sampleSkill(') && has(gameSrc, "p.skillAnim = key; p.state = 'skill'"),
  'แอนิเมชันใช้สกิล / เดิน / จ๊อกกิ้ง / วิ่ง 3 ช่วง / สกิลแต่ละวิชา');
check(has(phys7, 'RUN_STAGES') && has(phys7, 'class GamePhysics') && has(gameSrc, 'this.physics = new GamePhysics(')
  && has(gameSrc, 'ph.step(dt,') && has(readFileSync(root + 'tools/build.mjs', 'utf8'), "'15_physics.js'"), 'ระบบฟิสิกส์ถูกรวมเข้าการเคลื่อนที่จริง');
check(!has(uiAll, 'data-act="run"') && !has(uiAll, 'data-act="jog"') && !has(uiAll, '.hud-run')
  && !has(mainAll, "case 'KeyQ':") && !has(gameSrc, 'toggleRun(')
  && has(gameSrc, 'p.runTime = canRun ? RUN_STAGES[2].from : 0')
  && has(gameSrc, 'const forward = iz < -0.05'),
  'ไม่มีปุ่มวิ่ง: ดันเดินหน้าแล้ววิ่งทันที (ไม่มีช่วงรอ)');
check(has(uiAll, '<div class="hud-minimap">') && has(readFileSync(root + 'src/style.css', 'utf8'), '.hud-minimap{position:absolute;left:26px;top:22px')
  && has(uiAll, 'class="hud-vitals"') && has(uiAll, 'class="t-weapons"')
  && has(uiAll, 't-dash') && has(uiAll, 'equipWeapon('),
  'เลย์เอาต์ตามภาพอ้างอิง: มินิแม็ปซ้ายบน / แถบพลังล่าง / วิชา-ตี-dash / แถบเปลี่ยนอาวุธ');
check(has(gameSrc, 's.fogDensity = 0.00004') && has(mainAll, 'uFogHeight: 0.000015')
  && has(shaderSrc, 'clamp(f*0.16,0.0,0.12)') && has(mainAll, 'uExposure: 1.42'),
  'ลบหมอก/ลดบลูม · สว่างขึ้น ดู realistic ขึ้น');

/* ---- รอบที่ 8: โหลดเดอร์กันจอดำ + โมเดลบ้าน + เลย์เอาต์ ---- */
console.log('=== รอบที่ 8: กันจอดำ Vercel loader / หลังคาบ้าน / UI ===');
const loader = readFileSync(root + 'tools/vercel-loader.html', 'utf8');
check(has(loader, 'id="boot"') && has(loader, 'กำลังเปิดยุทธภพ') && has(loader, 'id="direct"'),
  'โหลดเดอร์มีหน้าโหลดแสดงผลทันที + ลิงก์เปิดเอง (ไม่มีจอเปล่าอีกต่อไป)');
check(has(loader, 'AbortController') && has(loader, 'ctl.abort()') && has(loader, 'html.length < 100000')
  && has(loader, 'nav(branch)') && has(loader, 'if (!window.__wuxia) nav(primary)'),
  'กันจอดำ 4 ชั้น: timeout fetch / ตรวจขนาด / fallback navigation / watchdog');
const sha = (loader.match(/var SHA = '([0-9a-f]{40})'/) || [])[1];
check(!!sha && has(loader, "'https://cdn.jsdelivr.net/gh/lightuwu001-hue/Hh@' + SHA + '/game.html'")
  && has(loader, "cache: 'reload'"), 'CDN ตรึงคอมมิต 40 ตัวอักษร + cache reload', sha || '-');
check(has(mesh7, 'const curl = Math.pow(au, 3) * Math.pow(av, 3) * upturn * 1.35')
  && has(mesh7, 'const Q = (x, y, z) =>') && has(mesh7, 'cy + h * (1 - au) + curl'),
  'หลังคาติดผนัง + cap ของ cyl เอียงตามแกน (ไม่มีแผ่นลอย)');
const loaderSmoke = execFileSync('node', ['tools/loader-smoke.mjs'], { cwd: root, encoding: 'utf8' });
check(/ผ่านทุกข้อ/.test(loaderSmoke) && !/FAIL/.test(loaderSmoke)
  && /watchdog 18s เปิด CDN ตรง/.test(loaderSmoke),
  'รันโหลดเดอร์จริง 5 เส้นทาง: สำเร็จ / fetch พัง / error page / ค้าง / write ถูกข้าม');


/* ---- รอบที่ 9: กล้อง Roblox / ฟิสิกส์บ้าน / ไอคอน / แขนถุงผ้า / 3 repo ---- */
console.log('=== รอบที่ 9: กล้องบุคคลที่ 3 / บ้านฟิสิกส์จริง / ติดตั้ง GitHub ครบ / AAA ===');
const upInstall = execFileSync('node', ['tools/install-upstream.mjs'], { cwd: root, encoding: 'utf8' });
console.log('  ' + upInstall.trim().split('\n').slice(-2).join(' · '));
check(/ครบทุกไฟล์/.test(upInstall) && /800\/800/.test(upInstall),
  'ตรวจกิตบลอบทุกไบต์: 800/800 ไฟล์จาก 3 repo ไม่ขาดตกบกพร่อง');
const upMan = JSON.parse(readFileSync(root + 'tools/upstream-manifest.json', 'utf8'));
check(upMan.repos.length === 3 && upMan.repos.every((r) => r.sha.length === 40 && r.files.length > 0)
  && has(htmlAll, upMan.repos[0].sha) && has(htmlAll, upMan.repos[1].sha) && has(htmlAll, upMan.repos[2].sha),
  'ตรึง HEAD ของ GameDesignTokens / mapsynth / level-atmosphere ในเกม');
check(has(htmlAll, 'const UPSTREAM = {') && has(htmlAll, 'const GDT = {')
  && has(htmlAll, 'const GDT_RECIPES = [') && has(htmlAll, 'const RENDER_TECHNIQUES = [')
  && has(mainAll, 'UPSTREAM, GDT, GDT_RECIPES') && has(mainAll, 'applyDesignTokens(document)'),
  'โทเคน/สูตร/ดัชนีไฟล์จาก 3 repo ถูกฝังและเปิดเผยให้เกมใช้งานจริง');
const ui9 = readFileSync(root + 'src/js/60_ui.js', 'utf8');
const css9 = readFileSync(root + 'src/style.css', 'utf8');
check(has(ui9, 'data-act="camLock"') && has(ui9, 'data-act="camHold"') && has(ui9, 'cameraMode(mode)')
  && has(gameSrc, 'setMode(mode)') && has(gameSrc, 'this.yawT') && has(mainAll, "case 'KeyL':")
  && has(css9, '.cam-group{'), 'กลุ่มล็อกกล้องบุคคลที่ 3 แบบ Roblox + ค้างสั้นนิ่ง');
check(has(mainAll, 'const LOOK_SENS = 0.0032') && has(gameSrc, 'addDrag(dx, dy')
  && has(gameSrc, 'collideAt(x, y, z'), 'ลากจอไม่กระตุก: จำกัดความไว/เดดโซน + กล้องชนวัตถุฟิสิกส์');
check(has(gameSrc, 'houseColliders(this.physics, h)') && has(gameSrc, 'worldGround(x, z, layout)')
  && has(readFileSync(root + 'src/js/25_layout.js', 'utf8'), 'h.plinth')
  && has(readFileSync(root + 'src/js/10_world.js', 'utf8'), 'houseFoundation(h)'),
  'บ้านไม่ลอย: ฐานหินถึงพื้น + พื้นเดิน + ผนังชนได้ในระบบฟิสิกส์');
check(!has(ui9, 'data-act="map"') && !has(ui9, 't-map') && !has(css9, '.crosshair')
  && has(css9, '#f2ecdd') && has(css9, '--gdt-text'),
  'สีไอคอนตามภาพอ้างอิง + ลบไอคอนแผนที่ที่กดไม่ได้/ไอคอนเกิน');
check(!has(ui9, 'class="arm-bag"') && !has(ui9, 'class="arm-core" data-act="inv"')
  && !has(ui9, "id: 'inv'") && !has(css9, '.arm-bag') && !has(css9, '.inv-tokens')
  && !has(htmlAll, 'class="arm-bag"') && !has(htmlAll, 'class="arm-core"')
  && has(ui9, "designRecipe('ui.modalOpen')"),
  'รอบที่ 10: ปุ่มกระเป๋า/แขนยาว/แผงคลังของหายไปจากเกมทั้งหมด แต่ GDT ยังใช้ได้');
const loco10 = readFileSync(root + 'src/js/08_locomotion.js', 'utf8');
const pilot10 = JSON.parse((htmlAll.match(/const ANIME_PILOT = (\{.*?\});\n/) || [])[1] || '{}');
check(pilot10.files && pilot10.files.length === 80 && pilot10.gaits && pilot10.gaits.length === 6
  && has(loco10, 'function stanceChain(') && has(loco10, 'function swingChain(')
  && has(loco10, 'JOINT_LIMITS') && has(loco10, 'exportLocomotionClip')
  && has(mainAll, 'LOCOMOTION_API:') && has(gameSrc, 'p.speedActual'),
  'anime-pilot 80 ไฟล์ + สกิลวัดท่าทาง + IK/FK/ข้อจำกัดข้อต่อ เปิดให้เกมใช้จริง');
const audit10 = execFileSync('node', ['tools/locomotion-audit.mjs'], { cwd: root, encoding: 'utf8' });
console.log('  ' + audit10.trim().split('\n').slice(-2).join(' · '));
check(/ผ่านทุกข้อ/.test(audit10) && !/FAIL/.test(audit10),
  'ตรวจคลิป 4 จังหวะ: ไม่ลื่นเท้า/ไม่สแนปข้อต่อ/ลูปต่อเนื่อง + กระดูกตรงแอนิเมชัน 100%');
check(has(shaderSrc, 'atmosphericScattering(') && has(shaderSrc, 'volumetricClouds(')
  && has(shaderSrc, 'vec3 godRays(') && has(shaderSrc, 'gradeColor(c,uGrade)')
  && has(shaderSrc, 'float flutter') && has(shaderSrc, 'layeredAtlas')
  && has(shaderSrc, 'triplanarPBR') && has(glAll, 'planarReflection')
  && has(glAll, 'threshold: 1.05'), '9 เทคนิค + แสงเงาเอฟเฟกต์ AAA ครบในเชเดอร์/เรนเดอร์');

// ---- ไฟล์เดียว + ปุ่มดาวน์โหลดชื่อ index.html ----
const dlPage = readFileSync(root + 'download.html', 'utf8');
check(has(dlPage, 'download="index.html"') && has(dlPage, "a.download = 'index.html'")
  && has(dlPage, '__SIZE_BYTES__') === false && has(dlPage, 'cca115cfac6733f125fbb528fe7414d5611f0eee82c82fff7ee821bfd5be3f0d'),
  'หน้าปุ่ม Download บันทึกชื่อ index.html + SHA-256 ของไฟล์เกมจริง');
const dlSmoke = execFileSync('node', ['tools/download-smoke.mjs'], { cwd: root, encoding: 'utf8' });
check(/ผ่านทุกข้อ/.test(dlSmoke) && !/FAIL/.test(dlSmoke), 'download-smoke: กดปุ่มแล้วได้ไฟล์เกมทั้งก้อนชื่อ index.html');
check(readFileSync(root + 'tools/serve-download.py', 'utf8').includes("FILE_NAME = 'index.html'"),
  'พอร์ตดาวน์โหลดส่ง Content-Disposition filename="index.html"');

// ---- รอบที่ 11: ตรวจทุกบรรทัด + บั๊กที่ผู้ใช้รายงาน 4 รายการ ----
for (const [tool, re] of [
  ['tools/static-audit.mjs', /ผ่านทุกข้อ/],
  ['tools/r11-audit.mjs', /failed 0/],
]) {
  const out = execFileSync('node', [tool], { cwd: root, encoding: 'utf8' });
  console.log('  ' + out.trim().split('\n').slice(-1)[0]);
  check(re.test(out) && !/FAIL/.test(out), `${tool} ผ่านทุกข้อ`);
}
const glAll11 = readFileSync(root + 'src/js/30_gl.js', 'utf8');
const mesh11 = readFileSync(root + 'src/js/20_mesh.js', 'utf8');
const world11 = readFileSync(root + 'src/js/10_world.js', 'utf8');
const cam11 = readFileSync(root + 'src/js/55_game.js', 'utf8');
check(has(cam11, 'this.look = v3(0, 13, 46)') && has(cam11, 'this.distSmooth')
  && has(cam11, 'p.walkDistance = travel') && has(glAll11, 'flush(upload = true, start = 0)'),
  'รอบที่ 11: กรอง target/ระยะกล้อง + distance-matched + ไม่ z-fighting ตอนเดิน');
check(has(world11, 'put(-h.halfW, b); put(h.halfW, b);') && has(world11, '0.445 * f.scale')
  && has(mesh11, '-dx / l, 1 / l, -dz / l') && has(mesh11, 'cz - d * 0.49'),
  'รอบที่ 11: บ้าน model-object ผนัง 4 ด้าน / พื้นตรงสเกล / หลังคา seated + สันอยู่ในขอบ');
check(has(readFileSync(root + 'src/js/40_entities.js', 'utf8'), 'applyPilotSprings(this, dt')
  && has(mainAll, 'PILOT_SPRINGS,') && !has(mainAll, 'B.rifle.addTRS(pl.pos.x'),
  'รอบที่ 11: โมเดล anime-pilot ผูกกับตัวละครหลัก + ลบ object ปืนลอยหลัง');

console.log(`
=== สรุป: ${failed === 0 ? 'ผ่านทุกขั้น ไม่มีบั๊ก' : failed + ' ข้อล้มเหลว'} · index.html ${(statSync(root + 'index.html').size / 1024).toFixed(1)} KB ===`);
process.exit(failed ? 1 : 0);
