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

// 5. GPU backend แยกไฟล์: รันกราฟ 15 pass จริงกับ WebGL2 จำลอง
const mock = E.createMockGL();
const backend = new E.GLBackend(mock.gl, { width: 1280, height: 720, dpr: 1 });
check(backend.targets.size === 7, 'backend สร้าง FBO ครบตามกราฟ', `${backend.targets.size} targets`);
const VS = '#version 300 es\nvoid main(){ gl_Position=vec4(0.0); }';
const FS = '#version 300 es\nprecision highp float;\nout vec4 o; void main(){ o=vec4(1.0); }';
for (const n of ['shadow','sky','far','terrain','main','water','part','blur','composite'])
  backend.program(n, { vert: VS, frag: FS, uniforms: ['uVP','uExposure','uTime'] });
backend.setCommon({ uVP: new Float32Array(16), uExposure: 1.62, uTime: 1.0 });
const geom = { v: new Float32Array(44), i: new Uint32Array([0, 1, 2, 1, 3, 2]) };
backend.mesh('quad', geom, { instanced: false });
backend.mesh('inst', geom, { instanced: true, stride: 22,
  attrs: [[4, 4, 0], [5, 4, 4], [6, 4, 8], [7, 4, 12], [8, 3, 16], [9, 3, 19]] });
backend.upload('inst', new Float32Array(22 * 3), 3);
let handled = 0;
for (const pass of E.PASS_GRAPH) backend.onPass(pass.id, (b) => { handled++; if (b.programs.size) b.draw('quad'); });
const log = backend.execute();
check(log.length === 15 && handled === 15, 'backend รันกราฟ 15 pass และเรียก handler ครบ');
check(log.map((p) => p.id).join(',') === E.PASS_GRAPH.map((p) => p.id).join(','), 'ลำดับ pass ตรงกราฟ');
check(log[0].cull === 'BACK' && log[6].cull === false && log[7].cull === 'FRONT',
  'สถานะคูล: เงา BACK · ตัวละครสองด้าน · กระจก FRONT');
check(mock.log.draws.length >= 15 && mock.log.clears.length === 3,
  'มี draw จริงในทุก pass + clear shadow/scene/planar', `${mock.log.draws.length} draws`);
check(mock.log.errors.length === 0 && backend.errors.length === 0,
  'ไม่มี uniform ผิดโปรแกรม / ไม่มี error จาก backend');
check(mock.log.targets.get(backend.targets.get('reflect').fb)?.depth,
  'FBO กระจกมี depth attachment');

// 6. ฟิสิกส์
const phys = new E.PhysicsWorld({ terrain: () => 0, gravity: -20 });
const b1 = phys.add({ x: 0, y: 4, z: 0, r: 0.5 });
const b2 = phys.add({ x: 0.4, y: 4.3, z: 0, r: 0.5 });
phys.add({ x: 20, y: 0.5, z: 20, r: 0.5, static: true });
for (let i = 0; i < 90; i++) phys.step(1 / 60);
check(b1.y >= 0.49 && b1.y < 1.0 && b1.grounded, 'แรงโน้มถ่วง + ชนพื้น');
check(Math.hypot(b1.x - b2.x, b1.y - b2.y, b1.z - b2.z) > 0.9,
  'ชนกันแล้วไม่ทะลุ (spatial hash broadphase)');
const hit = phys.raycast(20, 0.5, 15, 0, 0, 1, 20);
check(!!hit && hit.body.static === true, 'raycast หยิบวัตถุได้');
const eng2 = new E.Engine({ hz: 60 });
eng2.addSystem(phys.asSystem(0));
eng2.create({ body: phys.add({ x: 50, y: 3, z: 50 }) });
eng2.start(); eng2.advance(1 / 60);
check(eng2.stats.ticks === 1 && phys.bodies.size === 4, 'ฟิสิกส์ต่อเข้ากับ ECS ผ่าน System');

// 7. เสียง
const bus = new E.AudioBus({ seed: 7 });
bus.play('sword'); bus.play('skill'); bus.play('hit');
const pcm = bus.render(0.20);
check(pcm.length === 4410 && pcm.every(Number.isFinite), 'มิกเซอร์ให้ PCM ไม่มี NaN');
check(bus.rms(pcm) > 0.001, 'มีเสียงจริง (RMS > 0)');
const bus2 = new E.AudioBus({ seed: 7 });
bus2.play('sword'); bus2.play('skill'); bus2.play('hit');
const pcm2 = bus2.render(0.20);
check(pcm.every((v, i) => v === pcm2[i]), 'เสียงกำหนดได้ซ้ำตาม seed');
bus2.render(1);
check(bus2.voices.length === 0, 'ปลด voice หมดอายุ');

// 8. เอดิเตอร์
const doc = new E.SceneDocument({ name: 'แคนยอน' });
const e1 = doc.create('หน้าผา', { x: 10, z: 5 });
const e2 = doc.create('โดรน', { x: -4, z: 2, kind: 'drone' });
doc.setTransform(e1.id, { x: 12, sy: 2 });
check(doc.entities.get(e1.id).x === 12 && doc.undo() && doc.entities.get(e1.id).x === 10
  && doc.redo() && doc.entities.get(e1.id).x === 12, 'command + undo/redo');
const copy = doc.duplicate(e2.id);
check(copy && copy.x === -2 && doc.entities.size === 3, 'ทำสำเนาวัตถุ');
const picked = doc.pick(12, 1, 12, 0, 0, -1, 100);
check(!!picked && picked.id === e1.id, 'คลิกเลือกวัตถุด้วย ray-AABB');
const json = JSON.stringify(doc.toJSON());
const restored = E.SceneDocument.fromJSON(JSON.parse(json));
check(restored.entities.size === 3 && restored.nextId === doc.nextId, 'serialize / load ฉาก');
const eng3 = new E.Engine();
check(doc.applyTo(eng3).length === 3 && eng3.entities.size === 3, 'ซิงก์ฉากเข้า ECS');
check(doc.remove(copy.id) && doc.entities.size === 2, 'ลบวัตถุ');

console.log(`\n=== สรุปเอนจิน: ${failed ? failed + ' ข้อล้มเหลว' : 'ผ่านทุกข้อ'} ===`);
process.exit(failed ? 1 : 0);
