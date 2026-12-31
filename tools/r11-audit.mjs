/* ============================================================================
 * r11-audit.mjs — ตรวจรอบที่ 11 แบบตัวเลข/headless ทุกบั๊กที่ผู้ใช้รายงาน
 *  1) โมเดล anime-pilot อยู่บนตัวละครหลัก (23 ชิ้น + สปริง + ไม่มีปืนลอยหลัง)
 *  2) เดินแล้วหน้าจอไม่สั่น (target/กล้องกรอง, distance rate-limit, ไม่ z-fighting)
 *  3) บ้าน model-object: ผนัง 4 ด้านต่อเนื่อง, พื้นตรงฐานหิน, ความสูงถึงสันหลังคา
 *  4) หลังคาไม่ลอย: eave seated, สันหลังคาอยู่ในขอบ, normal ถูกทิศ
 * ใช้ JSDOM + mock WebGL2 รัน bundle จริงจาก index.html (ไม่ต้องมี GPU)
 * ==========================================================================*/
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';
import * as C from '../dist/core.mjs';

const html = readFileSync('index.html', 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
if (!match) { console.error('no inline script found'); process.exit(1); }
const bundle = match[1];

const errors = [];
const failed = [];
let checks = 0;
function check(cond, label, detail = '') {
  checks++;
  console.log(`  ${cond ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!cond) failed.push(label);
}
const dom = new JSDOM(html.replace(/<script>[\s\S]*?<\/script>/, '<script></script>'), {
  runScripts: 'outside-only', pretendToBeVisual: false, url: 'https://local.test/',
});
const w = dom.window;
// ทำให้การทดสอบทำซ้ำได้เสมอ (เดิม Math.random ทำให้บางครั้งผ่านบางครั้งไม่ผ่าน)
let __seed = 20240229;
w.Math.random = () => { __seed = (__seed + 0x6D2B79F5) | 0; let t = __seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
w.addEventListener('error', (e) => errors.push('window error: ' + (e.error?.stack || e.message)));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ')); origErr(...a); };
w.console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ')); };

// ---- mock WebGL2 -----------------------------------------------------------
const glConstants = {
  VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30, COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
  ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, STATIC_DRAW: 0x88E4, DYNAMIC_DRAW: 0x88E8,
  FLOAT: 0x1406, UNSIGNED_INT: 0x1405, UNSIGNED_BYTE: 0x1401, TRIANGLES: 4, TEXTURE_2D: 0x0DE1,
  TEXTURE0: 0x84C0, RGBA: 0x1908, RGBA8: 0x8058, RGBA16F: 0x881A, HALF_FLOAT: 0x140B,
  DEPTH_COMPONENT: 0x1902, DEPTH_COMPONENT24: 0x81A6, DEPTH_ATTACHMENT: 0x8D00,
  COLOR_ATTACHMENT0: 0x8CE0, FRAMEBUFFER: 0x8D40, FRAMEBUFFER_COMPLETE: 0x8CD5, RENDERBUFFER: 0x8D41, NONE: 0,
  TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, LINEAR: 0x2601, NEAREST: 0x2600,
  TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, CLAMP_TO_EDGE: 0x812F,
  DEPTH_TEST: 0x0B71, CULL_FACE: 0x0B44, BLEND: 0x0BE2, LEQUAL: 0x0203, BACK: 0x0405,
  FRONT: 0x0404, CCW: 0x0901, COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x100,
  SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303, ONE: 1,
};
let drawCalls = 0;
// ติดตามสถานะ GL จริง เพื่อตรวจว่า pass แต่ละอันวาดลง FBO ที่ถูกต้องและมี depth
const fbInfo = new Map();
let boundFb = null, cullEnabled = true, cullMode = 0x0405;
const drawLog = [];
// จำลองกฎของ WebGL จริง: gl.uniform* ใช้ได้เฉพาะโปรแกรมที่ผูกอยู่ (useProgram)
// ถ้าส่ง location ของโปรแกรมอื่นเข้าไป GL จะตอบ INVALID_OPERATION แล้วค่าไม่เปลี่ยน
let currentProgram = null;
const programs = [];
// ---- ตรวจสถานะ VAO/บัฟเฟอร์แบบ WebGL2 (จับบั๊กมือถือที่ attrib หลุด) ----
let boundVAO = null, boundAB = null, instReallocs = 0, instRebinds = 0;
const instanceBufs = new Set(), attribBufs = new Map();
const t = {};
t.bindVertexArray = (v) => { boundVAO = v; };
t.bindBuffer = (target, b) => { if (target === glConstants.ARRAY_BUFFER) boundAB = b; };
t.vertexAttribPointer = (loc, size, type, norm, stride, off) => {
  if (boundVAO && boundAB) {
    attribBufs.set(boundVAO + ':' + loc, boundAB);
    if (loc >= 4) { instanceBufs.add(boundAB); instRebinds++; }
  }
};
t.bufferData = (target, dataOrSize) => {
  if (target === glConstants.ARRAY_BUFFER && instanceBufs.has(boundAB)) instReallocs++;
};
t.bindFramebuffer = (_target, fb) => { boundFb = fb; };
t.framebufferTexture2D = (_t, att, _tt, tex) => {
  if (!boundFb) return; const f = fbInfo.get(boundFb) || {}; f.color = tex; fbInfo.set(boundFb, f);
};
t.framebufferRenderbuffer = (_t, att, _tt, rb) => {
  if (!boundFb) return; const f = fbInfo.get(boundFb) || {}; f.depth = rb; fbInfo.set(boundFb, f);
};
t.enable = (cap) => { if (cap === glConstants.CULL_FACE) cullEnabled = true; };
t.disable = (cap) => { if (cap === glConstants.CULL_FACE) cullEnabled = false; };
t.cullFace = (m) => { cullMode = m; };
t.frontFace = () => {};
t.createProgram = () => { const p = { id: 'program', uniforms: {} }; programs.push(p); return p; };
t.useProgram = (p) => { currentProgram = p; };
t.getUniformLocation = (p, name) => {
  const loc = { id: 'uniform', program: p, name, value: null };
  if (p && p.uniforms) p.uniforms[name] = loc;
  return loc;
};
for (const fn of ['uniform1f', 'uniform1i', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix4fv']) {
  t[fn] = (loc, ...args) => {
    if (loc && loc.program !== currentProgram) {
      errors.push(`gl.INVALID_OPERATION: ${fn} ${loc.name} while another program is bound`);
      return;
    }
    if (loc) loc.value = args.length === 1 ? args[0] : args;
  };
}
const gl = new Proxy(t, {
  get(tt, k) {
    if (k in glConstants) return glConstants[k];
    if (k in tt) return tt[k];
    const fn = (...args) => {
      switch (k) {
        case 'createShader': case 'createBuffer': case 'createVertexArray':
        case 'createFramebuffer': case 'createTexture': case 'createRenderbuffer': return { id: k };
        case 'getShaderParameter': case 'getProgramParameter': return true;
        case 'getShaderInfoLog': case 'getProgramInfoLog': return '';
        case 'getExtension': return {};
        case 'checkFramebufferStatus': return glConstants.FRAMEBUFFER_COMPLETE;
        case 'getParameter': return 4096;
        case 'drawElements': case 'drawElementsInstanced': case 'drawArrays':
          drawCalls++;
          drawLog.push({ fb: boundFb, program: currentProgram, cull: cullEnabled, mode: cullMode });
          return undefined;
        default: return undefined;
      }
    };
    tt[k] = fn;
    return fn;
  },
  set(tt, k, v) { tt[k] = v; return true; },
});
const compositeUniform = (name) => {
  const p = programs.find((x) => x.uniforms && x.uniforms.uExposure);
  return p && p.uniforms[name] ? p.uniforms[name].value : null;
};

// ---- mock 2D ---------------------------------------------------------------
function mock2d() {
  return new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      const fn = (...a) => {
        if (k === 'createImageData') return { data: new Uint8ClampedArray((a[0] || 1) * (a[1] || 1) * 4), width: a[0], height: a[1] };
        if (k === 'measureText') return { width: 10 };
        return undefined;
      };
      t[k] = fn; return fn;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
w.HTMLCanvasElement.prototype.getContext = function (kind) { return kind === 'webgl2' ? gl : mock2d(); };
w.HTMLCanvasElement.prototype.requestPointerLock = function () { return Promise.resolve(); };

// ---- mock Web Audio --------------------------------------------------------
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
const node = () => ({ gain: param(), frequency: param(), Q: param(), detune: param(),
  connect() {}, start() {}, stop() {}, loop: false, buffer: null, type: '' });
class MockAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 44100; this.destination = node(); }
  createGain() { return node(); }
  createOscillator() { return node(); }
  createBufferSource() { return node(); }
  createBiquadFilter() { return node(); }
  createBuffer(ch, n) { const d = new Float32Array(n); return { getChannelData: () => d }; }
  resume() { return Promise.resolve(); }
}
w.AudioContext = MockAudioContext;

// ---- controlled frame pump -------------------------------------------------
let rafCb = null, clock = 0;
w.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
w.cancelAnimationFrame = () => {};
let pendingTimers = [];
const realSetTimeout = w.setTimeout.bind(w);
w.setTimeout = (cb, ms) => { pendingTimers.push({ cb, t: clock + (ms || 0) }); return pendingTimers.length; };
w.clearTimeout = () => {};
function advance(ms) {
  const target = clock + ms;
  while (pendingTimers.length && pendingTimers[0].t <= target) {
    const p = pendingTimers.shift(); clock = p.t;
    try { p.cb(); } catch (e) { errors.push('timer: ' + (e.stack || e)); }
  }
  clock = target;
}
async function frame(ms = 16) {
  clock += ms;
  const cb = rafCb; rafCb = null;
  if (cb) { try { cb(clock); } catch (e) { errors.push('frame: ' + (e.stack || e)); } }
  advance(0);
  await Promise.resolve();   // flush promise microtasks from boot waits
}
async function frames(n, ms = 16) { for (let i = 0; i < n; i++) await frame(ms); }

// ---- eval the real bundle --------------------------------------------------
try { w.eval(bundle); } catch (e) { errors.push('boot eval: ' + (e.stack || e)); }
// Boot uses setTimeout(...,60) then awaits nextFrame() via rAF; pump until hook exists.
for (let i = 0; i < 40 && !w.__wuxia; i++) { advance(20); await frames(3); await Promise.resolve(); }
const X = w.__wuxia;
if (!X) { console.log('FAILED TO BOOT'); console.log(errors.join('\n')); process.exit(1); }

// ---- 1. โมเดลบนตัวละครหลัก -----------------------------------------------
console.log('=== 1 · โมเดล anime-pilot บนตัวละครหลัก ===');
const g = X.game, cam = g.camera, pl = g.player, R = X.R;
check(pl.model === 'samurai' && pl.tags.sword && pl.tags.robe && pl.tags.topknot,
  'ตัวละครหลักใช้โมเดลซามูไร (คาตานะ / ผมยาว / เครา / ฮาโอริ)');
check(R.playerParts.length === 23, 'โมเดล 23 ชิ้นทึบถูกส่งเข้า solid pass', `${R.playerParts.length} parts`);
const geos = new Set(R.playerParts.map((q) => q.g));
check(['katana', 'hair', 'beard', 'haori', 'box', 'blob', 'cyl'].every((k) => geos.has(k)),
  'ชิ้นส่วนโมเดลอ้างอิงครบทุกชนิดในเฟรมจริง', [...geos].join(','));
check(X.PILOT_SPRINGS.hair.stiff === 17 && X.PILOT_SPRINGS.coat.stiff === 9
  && X.PILOT_SPRINGS.hair.damping === 0.60 && typeof X.LOCOMOTION_API.springs === 'function',
  'สปริง anime-pilot (17/9, damping .60) เปิดใช้ในเกม + มี API');
check(!readFileSync('index.html', 'utf8').includes('B.rifle.addTRS(pl.pos.x'),
  'ไม่มี object ปืนลอยสลักหลังซามูไร');
// วาดโมเดลผู้เล่นเพียงครั้งเดียว: instance ของผู้เล่นถูกข้ามใน main pass
check(!!R.playerInstStart && Object.values(R.playerInstStart).reduce((a, b) => a + b, 0) === 23,
  'instance ผู้เล่น 23 ชิ้นถูกข้ามใน drawCharacters → ไม่ z-fighting',
  `${R.playerInstStart && Object.values(R.playerInstStart).reduce((a, b) => a + b, 0)}`);
const solidProgram = R.progs.solid.p;
const solidInHdr = drawLog.filter((d) => d.program === solidProgram && d.fb === R.hdr.fb).length;
check(solidInHdr >= 23, 'solid pass วาดโมเดลผู้เล่น 23 ชิ้นลง HDR จริง', `${solidInHdr} draws/frame`);

// ---- 2. เดินแล้วหน้าจอไม่สั่น ----------------------------------------------
console.log('=== 2 · เดินแล้วหน้าจอไม่สั่น ===');
X.keys.KeyW = true;
await frames(5);
let prev = null, maxMove = 0, maxLook = 0, maxCamY = 0, shakeSeen = 0,
  maxDistRate = 0, stoppedLoco = 0, finite = true, springMax = 0, pilotSeen = 0, n = 0;
for (let i = 0; i < 180; i++) {
  await frame(16);
  const c = [cam.pos.x, cam.pos.y, cam.pos.z], t = [cam.target.x, cam.target.y, cam.target.z];
  if (![...c, ...t].every(Number.isFinite)) finite = false;
  const before = cam.distSmooth;
  if (prev) {
    const d = Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]);
    const dl = Math.hypot(t[0] - prev[3], t[1] - prev[4], t[2] - prev[5]);
    maxMove = Math.max(maxMove, d); maxLook = Math.max(maxLook, dl);
    maxCamY = Math.max(maxCamY, Math.abs(c[1] - prev[1]));
    maxDistRate = Math.max(maxDistRate, Math.abs(cam.distSmooth - before));
    n++;
  }
  if (cam.shake > 0.01) shakeSeen++;
  if (pl.speedActual < 0.05 && pl.locomotion.gait !== 'idle') stoppedLoco++;
  if (pl.pilotPose) {
    pilotSeen++;
    for (const k of ['hair', 'coat', 'sword'])
      springMax = Math.max(springMax, Math.abs(pl.pilotPose[k]) / X.PILOT_SPRINGS[k].limit);
  }
  prev = [...c, ...t];
}
X.keys.KeyW = false;
check(finite, 'ตำแหน่งกล้อง/target เป็นจำนวนจบทุกเฟรม (ไม่ NaN)');
check(maxLook < 0.22 && maxMove < 0.20 && maxCamY < 0.06,
  'target/กล้องกรองแล้ว ไม่กระโดดตอนเดิน', `move ${maxMove.toFixed(4)} · look ${maxLook.toFixed(4)} · dY ${maxCamY.toFixed(4)}`);
check(shakeSeen === 0 && cam.shake === 0, 'ไม่มี camera.kick/shake ขณะเดิน', `${shakeSeen} เฟรม`);
check(maxDistRate < 0.12, 'ระยะกล้องถูกจำกัดอัตรา (ไม่ดึง/ดันกระตุกเฉียดบ้าน)',
  `${maxDistRate.toFixed(4)} /frame`);
check(stoppedLoco === 0, 'หยุด/ชนกำแพงแล้ว IK/FK หยุดทันที (ไม่เดินอยู่กับที่)', `${stoppedLoco} เฟรม`);
check(pilotSeen > 100 && springMax <= 1.001,
  'สปริงผม/ชุด/ดาบขับด้วยเฟสเดียวกับ IK/FK อยู่ในขอบทุกเฟรม',
  `${pilotSeen} เฟรม · สูงสุด ${(springMax * 100).toFixed(1)}% ของขีด`);

// ---- 2b. เปลี่ยนท่าขณะเดินต้องไม่ทิ้ง rootOffset ค้าง ----------------------
pl.state = 'idle'; pl.stateT = 0; pl.gcd = 0;
g.useSkill && (pl.skillCD.wave = 0);
await frames(20);
check(pl.rootOffset.y === 0 && pl.locoPose === null,
  'หยุดเดินแล้ว COM/rootOffset คืน 0 และ locoPose เคลียร์', `ride=${pl.rootOffset.y}`);
check(pl.attack('slash1') === true, 'โจมตีได้หลังหยุดเดิน');
await frames(24);
check(pl.rootOffset.y === 0 && pl.locoPose === null
  && [...pl.pose].every(Number.isFinite) && pl.pilotPose,
  'เปลี่ยนท่าโจมตีไม่ทิ้งออฟเซ็ตโมเดล/ท่าเดินค้าง (ไม่กระตุก)');

// ---- 3. บ้าน model-object --------------------------------------------------
console.log('=== 3 · บ้าน: model ↔ physics object ===');
const lay = C.buildLayout(), houses = lay.village.houses;
const ph = new C.GamePhysics({ terrain: (x, z) => C.worldGround(x, z, lay), gravity: 20, substeps: 3 });
for (const h of houses) C.houseColliders(ph, h);
const obs = ph.obstacles;
check(obs.length > 400 && houses.length === 11, 'ผนังบ้านเป็น collider จริงทุกหลัง', `${obs.length} colliders`);
let wallBad = 0, floorBad = 0, heightBad = 0, plinthBad = 0;
for (const h of houses) {
  const f = C.houseFoundation(h);
  if (Math.abs(h.floor - (f.high + 0.445 * f.scale)) > 1e-6) floorBad++;
  if (h.y - 0.2 - h.plinth > f.low + 1e-6) plinthBad++;
  const c = Math.cos(h.rot), sn = Math.sin(h.rot);
  // สุ่ม 24 จุดรอบผนัง (ยกเว้นประตู +Z) → ต้องมี collider ใกล้≤0.62+0.1
  for (const side of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      const a = i * h.halfW / 5, b = side * h.halfD;
      const x = h.x + (a * c - b * sn), z = h.z + (a * sn + b * c);
      if (side === 1 && Math.abs(a) < 1.0) continue;  // ประตู
      if (!obs.some((o) => Math.hypot(o.x - x, o.z - z) <= o.r + 0.1)) wallBad++;
    }
    for (let i = -4; i <= 4; i++) {
      const a = side * h.halfW, b = i * h.halfD / 4;
      const x = h.x + (a * c - b * sn), z = h.z + (a * sn + b * c);
      if (!obs.some((o) => Math.hypot(o.x - x, o.z - z) <= o.r + 0.1)) wallBad++;
    }
  }
  const mine = obs.filter((o) => Math.hypot(o.x - h.x, o.z - h.z) < (h.halfW + h.halfD));
  if (mine.length && mine.some((o) => Math.abs(o.y - h.floor) > 1e-6
    || o.y + o.h < h.floor + (6.05 - 0.445) * h.scale - 1e-3)) heightBad++;
}
check(wallBad === 0, 'ผนัง 4 ด้านต่อเนื่อง ไม่มีรูให้เดินทะลุ (ประตูเฉพาะ +Z)', `จุดทะลุ ${wallBad}`);
check(floorBad === 0 && C.worldGround(houses[0].x, houses[0].z, lay) === houses[0].floor,
  'พื้นฟิสิกส์ตรงบนฐานหินของโมเดลทุกสเกล', `ผิด ${floorBad}`);
check(heightBad === 0, 'collider สูงถึงสันหลังคา (ไม่เดินทะลุหลังคา)', `ผิด ${heightBad}`);
check(plinthBad === 0, 'ฐานหินยืดถึงจุดต่ำสุดของพื้น (บ้านไม่ลอย)', `ผิด ${plinthBad}`);
const door = houses[0], dc = Math.cos(door.rot), ds = Math.sin(door.rot);
const doorX = door.x + (0 * dc - door.halfD * ds), doorZ = door.z + (0 * ds + door.halfD * dc);
check(!obs.some((o) => Math.hypot(o.x - doorX, o.z - doorZ) < 0.62), 'ประตู +Z เปิดจริง');
// ตัวละครตกบนพื้นบ้านจริง
const hb = ph.addBody({ x: door.x, y: door.floor + 6, z: door.z, radius: 0.4 });
for (let k = 0; k < 30; k++) ph.step(0.05, () => {});
check(hb.grounded && Math.abs(hb.y - door.floor) < 0.01, 'ตัวละครตกแล้วหยุดบนพื้นบ้าน', `y=${hb.y.toFixed(3)}`);

// ---- 4. หลังคาไม่ลอย -------------------------------------------------------
console.log('=== 4 · หลังคา seated บนผนัง / สันไม่โผล่ขอบ ===');
const HG = C.buildHouseMesh(0), F = C.VERT_FLOATS;
const roofV = [];
for (let k = 0; k < HG.v.length; k += F) {
  const y = HG.v[k + 1];
  if (y > 3.9) roofV.push([HG.v[k], y, HG.v[k + 2], HG.v[k + 3], HG.v[k + 4], HG.v[k + 5]]);
}
const eave = roofV.filter((v) => Math.abs(Math.abs(v[0]) - 4.7) < 0.01 && Math.abs(v[2]) < 0.7);
check(eave.length > 0 && eave.every((v) => Math.abs(v[1] - 4.05) < 0.02),
  'ชายคาอยู่ระดับเดียวกับยอดผนัง/คาน (ไม่ลอย)', `${eave.length} จุด · y=${eave.length ? eave[0][1].toFixed(2) : '-'}`);
const ridge = roofV.filter((v) => Math.abs(v[0]) < 0.2 && v[1] > 5.9);
const zs = ridge.map((v) => v[2]);
check(ridge.length > 0 && Math.min(...zs) > -4.3 && Math.max(...zs) < 4.3,
  'สันหลังคาอยู่ในขอบความลึกหลังคา (ไม่โผล่ครึ่งเดียว)',
  `z ${Math.min(...zs).toFixed(2)}..${Math.max(...zs).toFixed(2)}`);
check(Math.max(...roofV.map((v) => v[1])) < 6.35,
  'ไม่มีชิ้นส่วนหลังคาลอยเหนือสัน', `max y=${Math.max(...roofV.map((v) => v[1])).toFixed(2)}`);
const top = (a, b) => roofV.filter((v) => v[0] > a && v[0] < b && Math.abs(v[2]) < 0.7 && v[1] > 4.4 && v[4] > 0.5);
const west = top(-4, -3), east = top(3, 4);
check(west.length > 0 && west.every((v) => v[3] < -0.1) && east.every((v) => v[3] > 0.1),
  'normal หลังคาเป็น (-dy/dx,1,-dy/dz) ทั้งสองลาด (แสงไม่สลับทิศ)', `ตก ${west.length} · ขึ้น ${east.length} จุด`);
// ทุก mesh ที่สร้างต้องไม่มี NaN ใน vertex
let nanVerts = 0;
for (const gm of [C.buildHouseMesh(0), C.buildHouseMesh(1), C.buildHouseMesh(2), C.buildToriiMesh(),
  C.buildWorldData(1).misc.tent, C.buildWorldData(1).misc.bridge]) {
  for (let k = 0; k < gm.v.length; k++) if (!Number.isFinite(gm.v[k])) nanVerts++;
}
check(nanVerts === 0, 'ไม่มี vertex NaN ในโมเดลบ้าน/ประตู/เต็นท์/สะพาน', `${nanVerts}`);

// ---- สรุป ---------------------------------------------------------------
console.log(`=== สรุป R11 audit: ${checks} ข้อ · errors ${errors.length} / failed ${failed.length} ===`);
if (failed.length) console.log('FAILED: ' + failed.join(', '));
if (errors.length) console.log(errors.slice(0, 8).join('\n---\n'));
if (errors.length || failed.length) process.exit(1);
