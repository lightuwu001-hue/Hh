/* ============================================================================
 * engine-smoke.mjs — ทดสอบเอนจินที่เขียนเองแบบไม่ต้องมีเบราว์เซอร์
 *   ECS · fixed-step · event bus · resource table · render graph ·
 *   worldgen ที่ทำซ้ำได้ · atlas UV · ความสอดคล้องกับโค้ดเกมจริง
 * ==========================================================================*/
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import * as E from '../engine/index.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let failed = 0;
const check = (ok, label, detail = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!ok) failed++;
};

console.log('=== เอนจินเขียนเอง · ' + E.ENGINE_NAME + ' v' + E.ENGINE_VERSION + ' ===');
// 1. ECS + systems + events
const eng = new E.Engine({ hz: 60, seed: 7 });
let created = 0, ticks = 0, sum = 0;
eng.events.on('entity:create', () => created++);
eng.addSystem(new E.System('move', {
  priority: 1, components: ['pos', 'vel'],
  update(dt, e, self) { for (const o of self.query(e)) { o.pos.x += o.vel.x * dt; sum += dt; } },
}));
eng.addSystem(new E.System('clamp', { priority: 2, components: ['pos'],
  update(dt, e, self) { for (const o of self.query(e)) o.pos.x = E.clamp(o.pos.x, 0, 10); } }));
const a = eng.create({ pos: { x: 1 }, vel: { x: 4 } });
eng.create({ pos: { x: 5 } });                       // ไม่เข้าระบบ move
eng.events.on('tick:after', () => ticks++);
eng.start();
const r = eng.advance(1 / 60);
check(r.ticks === 1 && ticks === 1, 'fixed-step 60 Hz ทำงาน', `ticks=${r.ticks}`);
eng.advance(0.5);
check(ticks <= 6, 'maxSubSteps กัน spiral of death', `ticks ทั้งหมด=${ticks}`);
check(created === 2 && eng.stats.created === 2, 'event bus + สถิติเอนทิตี้');
check(a.pos.x > 1 && a.pos.x <= 10 && sum > 0, 'ระบบประมวลผลเฉพาะเอนทิตี้ที่มีคอมโพเนนต์ตรง');
check(eng.destroy(a.id) && eng.entities.size === 1, 'ลบเอนทิตี้');
check(eng.systems[0].priority <= eng.systems[1].priority, 'เรียงระบบตาม priority');
// 2. resource table with disposal
let disposed = 0;
eng.resources.set('tex', { id: 1 }, () => disposed++);
eng.resources.get('tex');
check(eng.resources.release('tex') === false && eng.resources.has('tex'),
  'นับอ้างอิงทรัพยากร: ยังไม่ถูกลบเมื่อมีคนใช้อยู่');
check(eng.resources.release('tex') === true && disposed === 1,
  'dispose ทรัพยากรเมื่อไม่มีใครอ้างอิง');
eng.dispose();

// 3. render graph
const g = E.validatePassGraph();
check(g.ok, 'กราฟ pass ถูกต้อง (ลำดับ/เป้าหมาย/การพึ่งพา)', `${g.passes} passes` + (g.ok ? '' : ' ' + g.errors.join(', ')));
const m = E.assertMatchesGame({
  glSrc: read('src/js/30_gl.js'), mainSrc: read('src/js/80_main.js'),
  shaderSrc: read('src/js/28_shaders.js'),
});
for (const [name, ok] of m.checks) check(ok, 'ตรงกับเกมจริง: ' + name);
check(m.ok, 'เอนจินไม่หลุดจากโค้ดเกมที่รันอยู่');

// 4. worldgen determinism / atlas
const plan = E.buildWorldPlan({ seed: 99, step: 4 });
check(plan.triangles === 245000, 'แผนผังโลกให้ความละเอียดตรงเกม', `${plan.triangles} สามเหลี่ยม`);
check(E.deterministic({ seed: 99, step: 4 }), 'seed เดียวกัน → โลกเดียวกันเสมอ');
check(plan.lods.length === 3 && plan.biomes.length >= 2, 'LOD 3 ชั้น + ไบโอม');
const uv = E.atlasUV(0.25, 0.75, 3);
check(uv[0] === 0.625 && uv[1] === 0.875, 'atlasUV ตรงเชเดอร์ GLSL');
check(E.ATLAS_QUADRANTS.length === 4 && E.ATLAS_QUADRANTS[1].preset === 'rock_face',
  '4 quadrant จากพรีเซต Mapsynth จริง');
const reg = E.gameAssets();
check(reg.items.size === 6 && reg.totalBytes() > 5000000, 'ทะเบียนทรัพยากรฝังในตัว',
  `${reg.items.size} รายการ · ${(reg.totalBytes() / 1048576).toFixed(2)} MB`);

console.log(`\n=== สรุปเอนจิน: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
