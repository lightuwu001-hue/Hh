/* Headless smoke test: JSDOM + mocked WebGL2 / 2D / Audio contexts.
 * Evaluates the actual inline bundle from index.html, drives input, and
 * reports any runtime errors. Run: node tools/headless.mjs
 */
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';

const html = readFileSync('index.html', 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
if (!match) { console.error('no inline script found'); process.exit(1); }
const bundle = match[1];

const errors = [];
const failed = [];
function check(cond, label) { if (!cond) failed.push(label); }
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
check(X.world.stats.trees > 2000 && X.game.npcs.length === 9 && X.game.enemies.length === 12, 'boot world');
check(X.game.state.started === true && !X.game.state.paused, 'auto-start without clicking');
check(!w.document.querySelector('.title-screen') && !X.ui.title, 'title screen removed');
check(!w.document.querySelector('[data-act="start"]') && !w.document.querySelector('[data-act="continue"]'), 'no start/continue button on screen');
await frames(3);
// ---- ปุ่มมือถือ / ไม่มีข้อความสอนเล่นด้านล่าง ----
check(!w.document.querySelector('.hud-hint'), 'bottom tutorial hint removed');
check(!!w.document.querySelector('.t-attack') && w.document.querySelectorAll('.t-skill').length === 4,
  'mobile MOBA cluster: attack + 4 skills');
// ---- รอบที่ 10: ลบปุ่มกระเป๋าออกจากเกมทั้งหมด (เลื่อนพัฒนาคลังของไปอนาคต) ----
check(!w.document.querySelector('[data-act="map"]') && !w.document.querySelector('.t-map')
  && !w.document.querySelector('.crosshair'), 'removed unclickable map icon and unneeded crosshair');
check(!w.document.querySelector('.arm-bag') && !w.document.querySelector('.arm-half')
  && !w.document.querySelector('.arm-core') && !w.document.querySelector('[data-act="inv"]')
  && !w.document.querySelector('.inv-tokens') && !w.document.querySelector('.ptab[data-panel="inv"]')
  && !/ถุงผ้า|arm-bag|arm-core|inv-tokens/.test(html.slice(html.indexOf('.t-weapon.on i'))),
  'bag button/arm/inventory panel fully removed from the game DOM and bundle');
check(!!w.document.querySelector('.cam-group [data-act="camLock"]') && !!w.document.querySelector('.cam-group [data-act="camHold"]')
  && !!w.document.querySelector('.cam-group [data-act="camFree"]'), 'Roblox third-person camera lock/short-hold group');
const pd = (sel) => w.document.querySelector(sel).dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
pd('[data-act="camLock"]');
check(X.game.camera.mode === 'lock' && X.game.camera.shiftLock, 'camera shift-lock engages');
pd('[data-act="camHold"]');
check(X.game.camera.mode === 'hold' && X.game.camera.holdT > 0, 'camera short steady hold engages');
pd('[data-act="camFree"]');
check(X.game.camera.mode === 'follow' && !X.game.camera.shiftLock, 'camera returns to follow mode');
check(typeof X.game.camera.addDrag === 'function' && X.game.camera.physics === X.game.physics,
  'bounded drag smoothing + camera uses the real physics world');
// ลากจอขนาดมหึมาต้องไม่ทำให้กล้องหมุนกระตุก: delta ถูก clamp ต่อเฟรม
const cam = X.game.camera, yT0 = cam.yawT, pT0 = cam.pitchT;
cam.addDrag(10000, -10000);
cam.update(1 / 60, X.game.player, { camYaw: 0, camPitch: 0 });
check(Math.abs(cam.yawT - yT0) <= 0.221 && Math.abs(cam.pitchT - pT0) <= 0.161
  && Number.isFinite(cam.yaw) && Number.isFinite(cam.pitch), 'huge screen drag is clamped, camera angles stay finite');
pd('[data-act="camHold"]');
const holdPos = [cam.pos.x, cam.pos.y, cam.pos.z];
X.game.player.pos.x += 2;
cam.update(0.2, X.game.player, { camYaw: 0, camPitch: 0 });
check(cam.pos.x === holdPos[0] && cam.pos.y === holdPos[1] && cam.pos.z === holdPos[2],
  'short hold keeps the third-person view perfectly steady while the player moves');
X.game.player.pos.x -= 2;
pd('[data-act="camFree"]');
check(X.ui.curPanel === null && !!X.UPSTREAM_API.recipe('ui.modalOpen'),
  'no bag panel opens; GameDesignTokens recipes still available in-game');
check(!!w.document.getElementById('gdt-tokens') && Object.keys(X.GDT.css).length > 50,
  'GameDesignTokens CSS variables applied at boot');
check(X.UPSTREAM.totalFiles === 800 && X.UPSTREAM.repos.length === 3
  && X.UPSTREAM_API.has('GameDesignTokens/registry/core/foundations.json')
  && X.UPSTREAM_API.has('mapsynth/Cargo.toml')
  && X.UPSTREAM_API.has('level-atmosphere/demo/mill-lights.html'),
  'all 800 upstream files installed and addressable at runtime');
check(X.GDT_RECIPES.length === 20 && X.GDT_COMPOUNDS.length === 3 && X.GDT_ERGONOMICS.length >= 4
  && X.RENDER_TECHNIQUES.length === 9, '20 recipes / 3 compounds / 9 rendering techniques exposed');
check(X.UPSTREAM_API.summary().techniques === 9 && X.UPSTREAM_API.summary().atmos >= 50
  && X.UPSTREAM_API.summary().presets >= 100, 'upstream summary links skills, presets and techniques');
const houses = X.APP.world.layout.village.houses;
check(houses.every((h) => h.plinth > 0 && h.floor >= h.groundLow && X.game.physics.ground(h.x, h.z) === h.floor)
  && X.game.physics.obstacles.length > 300, 'houses obey physics: stone plinth + solid floor + wall colliders');
check(typeof compositeUniform('uGodRay') === 'number' && Array.isArray(compositeUniform('uSunScreen'))
  && Array.isArray(compositeUniform('uGrade')), 'volumetric light + color grading uniforms uploaded');
w.document.querySelector('.panel-close').dispatchEvent(new w.Event('click', { bubbles: true }));
const atkBtn = w.document.querySelector('.t-attack');
atkBtn.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
await frames(2);
check(X.game.player.state === 'attack', 'mobile attack button triggers attack');
const exposure = compositeUniform('uExposure');
check(typeof exposure === 'number' && exposure > 0, 'composite uExposure is actually uploaded (not black screen)',
  `uExposure=${exposure}`);
check(JSON.stringify(compositeUniform('uTint')) === '[1.02,1.01,1]', 'composite uTint uploaded (clear daylight)');
// ---- ตรวจโครงสร้างจริงของแต่ละ pass ----
const R = X.R;
// ---- โมเดลผู้เล่นต้องถูกวาดจริงด้วย pass ที่ไม่พึ่ง instancing ----
check(R.playerParts.length >= 20, 'player model parts recorded for the non-instanced solid pass',
  `${R.playerParts.length} parts`);
check(!!R.progs.solid && R.playerParts.every((q) => R.solidMeshes[q.g] && q.m.length === 16
  && Number.isFinite(q.m[13])), 'solid program + per-part uniform matrices exist');
// ---- รอบที่ 10: โมเดล↔แอนิเมชัน ชีวกลศาสตร์ ทำงานจริงในเกม ----
const LOC = X.LOCOMOTION_API, p10 = X.game.player;
check(!!LOC && LOC.summary().gaits.length === 4 && LOC.summary().gaits.every((g) =>
  Math.abs(g.cadence * g.stride / 120 - g.speed) < 1e-9 && g.lean > 0 && g.stance > 0),
  '4 biomechanical gaits with cadence × stride / 120 = speed, lean and stance duty exposed');
check(X.ANIME_PILOT.files.length === 80 && X.ANIME_PILOT.gaits.length === 6
  && X.ANIME_PILOT.files.some((f) => f[0] === '.claude/skills/anime-character-in-code/SKILL.md')
  && X.ANIME_PILOT.files.some((f) => f[0] === 'models/gait.ts'),
  'every anime-pilot file installed and addressable at runtime (80 files, 6 gaits, skill)');
check(LOC.limits.elbow_flexion[1] === 150 && LOC.limits.wrist_deviation[0] === -20
  && LOC.limits.wrist_deviation[1] === 30, 'anatomical joint limits incl. wrist deviation/elbow flexion');
const clip10 = LOC.clip('walk');
check(clip10.frames.length >= 30 && clip10.loop === true && clip10.in_place === true
  && clip10.frames.every((f) => (f.feet.left.planted || f.feet.right.planted)
    && Number.isFinite(f.feet.left.position[2])), 'exportable locomotion clip has planted feet');
const c10 = p10.locomotion, ph0 = c10.phase;
c10.apply(p10, 0.5, 10.4);
check(c10.gait === 'jog' && Math.abs(c10.phase - ph0) > 0.01 && !!p10.locoPose
  && p10.locoPose.gait === 'jog', 'player locomotion advances by travelled distance, not by wall-clock time');
check(p10.locoPose.method.stance.indexOf('IK') === 0 && p10.locoPose.method.swing.indexOf('FK') === 0
  && p10.locoPose.counterRotation.pelvis * p10.locoPose.counterRotation.torso <= 0,
  'stance IK + hip-led FK swing + pelvis/torso counter-rotation active on the player');
const solidDraws = drawLog.filter((d) => d.program === R.progs.solid.p && d.fb === R.hdr.fb).length;
check(solidDraws >= 20, 'solid pass actually issues drawElements for the samurai parts',
  `${solidDraws} draws`);
check(instRebinds >= instReallocs && instReallocs > 0,
  'VAO instance attribs re-specified after every instance-buffer reallocation (mobile ANGLE fix)',
  `reallocs=${instReallocs} rebinds=${instRebinds}`);
check(fbInfo.get(R.reflect.fb) && !!fbInfo.get(R.reflect.fb).depth,
  'planar reflection FBO has a depth attachment');
check(!!fbInfo.get(R.hdr.fb) && !!fbInfo.get(R.hdr.fb).depth, 'HDR scene FBO has depth');
const reflectionDraws = drawLog.filter((d) => d.fb === R.reflect.fb).length;
const shadowDraws = drawLog.filter((d) => d.fb === R.shadow.fb).length;
const sceneDraws = drawLog.filter((d) => d.fb === R.hdr.fb).length;
check(reflectionDraws > 5, 'planar reflection actually renders mirrored geometry', `${reflectionDraws} draws`);
check(shadowDraws > 5, 'shadow pass renders every batch', `${shadowDraws} draws`);
check(sceneDraws > 20, 'main scene renders into HDR', `${sceneDraws} draws`);
check(drawLog.filter((d) => d.fb === R.shadow.fb).every((d) => d.cull && d.mode === 0x0405),
  'shadow pass culls exactly like the main pass (no self-generated shadow blobs)');

// ---- โมเดลตัวละครถูกเติมลง batch จริง (ไม่ใช่แค่มีฟังก์ชัน) ----
const B = R.batches;
check(R.meshes.cliff && R.meshes.drone && R.meshes.rifle && R.meshes.sett,
  'high-poly cliff / drone / rifle / traced sett meshes exist');
check(B.cliff.n >= 50 && B.drone.n >= 10 && B.rifle.n >= 5 && B.sett.n >= 100,
  'canyon instances actually emitted', `cliff=${B.cliff.n} drone=${B.drone.n} rifle=${B.rifle.n} sett=${B.sett.n}`);
check(Number.isFinite(X.game.state.golden) && Number.isFinite(X.game.state.dust)
  && Number.isFinite(R.common.uGolden) && Number.isFinite(R.common.uDust)
  && Number.isFinite(R.common.uFogHeight) && R.common.uFogHeight > 0,
  'golden-hour / volumetric dust / height-fog uniforms uploaded');
check(X.ATMOS.length >= 50 && X.MAPSYNTH_PRESETS.length >= 100 && X.SETTS.length >= 100,
  '54 atmosphere techniques, MapSynth presets and stone trace are embedded and exposed');
check(B.box.n > 0 && B.blob.n > 0 && B.cyl.n > 0 && B.katana.n > 0 && B.hair.n > 0
  && B.beard.n > 0 && B.haori.n > 0,
  'new samurai model emits box/blob/cyl/katana/hair/beard/haori parts',
  `box=${B.box.n} blob=${B.blob.n} cyl=${B.cyl.n} katana=${B.katana.n} hair=${B.hair.n} beard=${B.beard.n} haori=${B.haori.n}`);
// ---- เอฟเฟกต์สกิล: กดปุ่ม MOBA แล้วต้องมีอนุภาคจริง ----
const p0 = X.game.particles.n;
w.document.querySelector('.t-skill').dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
check(X.game.particles.n >= p0 + 8 || !!X.game.pendingSkill, 'mobile skill button spawns skill particles',
  `${p0} -> ${X.game.particles.n} pending=${X.game.pendingSkill}`);
await frames(45);
check(Object.values(X.game.player.skillCD).some((v) => v > 0), 'buffered skill fires when the attack animation ends');
await frames(2);
check(R.pAdd && R.pAdd.n > 0, 'skill particles are uploaded to the additive draw batch',
  `pAdd=${R.pAdd ? R.pAdd.n : -1}`);
const uniformLeaks = errors.filter((e) => e.startsWith('gl.INVALID_OPERATION')).length;
check(uniformLeaks === 0, 'no uniforms set on the wrong program', `${uniformLeaks} violations`);
for (const sel of ['.panel-wrap', '.pause-screen', '.death-screen', '.dialogue']) {
  const el = w.document.querySelector(sel);
  check(!!el && w.getComputedStyle(el).pointerEvents === 'none', `hidden overlay ${sel} does not block clicks`);
}
console.log(`booted. trees: ${X.world.stats.trees} npcs: ${X.game.npcs.length} enemies: ${X.game.enemies.length} drawCalls: ${drawCalls}`);

function key(code, down = true) {
  const E = new w.KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true });
  w.dispatchEvent(E);
}
async function tap(code) { key(code, true); await frames(2); key(code, false); await frames(2); }
function click(btn = 0) {
  const E = new w.MouseEvent('mousedown', { button: btn, bubbles: true });
  w.document.getElementById('gl').dispatchEvent(E);
  w.dispatchEvent(new w.MouseEvent('mouseup', { button: btn, bubbles: true }));
}
const g = X.game, ui = X.ui, p = g.player;
X.ui.startGame(false);
await frames(6);
console.log(`idle hp=${p.hp.toFixed(0)} state=${p.state} fps=${X.fps}`);

// movement
key('KeyW'); await frames(40); key('KeyW', false);
console.log(`walk W pos=(${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}) state=${p.state}`);
// combat
click(0); await frames(4);
console.log(`attack state=${p.state} attackKey=${p.attackKey}`); await frames(40);
// jump + dodge
await tap('Space'); await frames(3); await tap('ControlLeft'); await frames(30);
console.log(`jump+dodge pos=(${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}) state=${p.state}`);
// skills
await tap('Digit1'); await frames(4); console.log(`skill wave projectiles=${g.projectiles.length} qi=${p.qi.toFixed(0)}`);
// panel toggles must fully close (no stuck pause)
check(!w.document.querySelector('.ptab[data-panel="inv"]'), 'bag panel tab removed from the game');
await tap('Tab');
check(ui.curPanel === null && g.state.paused === false, 'Tab no longer opens a bag/inventory panel (deferred)');
for (const c of ['KeyM','KeyJ','KeyK','KeyO']) {
  await tap(c); const opened = ui.curPanel;
  await tap(c);
  check(!!opened && ui.curPanel === null && g.state.paused === false, `panel ${c} toggle`);
  console.log(`panel ${c}: opened=${opened} closed=${ui.curPanel} paused=${g.state.paused}`);
}
await tap('Escape'); console.log(`esc pause=${g.state.paused} screen=${ui.pause.className}`);
await tap('Escape');
// save / load
console.log(`save: ${g.save()} hasSave: ${g.hasSave()}`);
p.hp = 50; console.log(`load: ${g.load()} hp after load: ${p.hp}`);

// teleport to elder and talk
p.pos.x = 3; p.pos.z = 8; p.pos.y = 0;
await frames(2);
console.log(`nearby: ${g.nearby ? g.nearby.type + ':' + (g.nearby.obj.name || g.nearby.obj.id) : 'none'}`);
await tap('KeyE'); await frames(3);
console.log(`dialogue: ${g.dialogue ? g.dialogue.npc.name + ' line ' + g.dialogue.idx : 'none'}`);
if (g.dialogue) { for (let i = 0; i < 6; i++) await tap('Space'); }
check(!g.dialogue && g.quests.bandits.active && !g.state.paused, 'dialogue quest chain');
console.log(`after dialogue: dialogue=${!!g.dialogue} quests started=${g.activeQuests().map(q=>q.id).join(',')} paused=${g.state.paused}`);

// kill a bandit at the camp to progress the quest
p.pos.x = 268; p.pos.z = 210; p.yaw = 0;
await frames(3);
const target = g.enemies.find((e) => !e.dead && e.type === 'bandit');
if (target) g.hitEnemy(target, 9999, false, { x: 0, z: 1 }, 'heavy');
check(g.kills > 0 && g.quests.bandits.progress > 0, 'kill quest progress');
console.log(`kills=${g.kills} banditProgress=${g.quests.bandits.progress} ready=${g.quests.bandits.ready}`);
await frames(20);

// ---- extended checks -------------------------------------------------------
// quest chain
console.log('quest chain:', ['bandits','herbs','shrine','boss'].map((id) => {
  const q = g.quests[id];
  if (!q.active) g.acceptQuest(id);
  q.progress = q.target = { bandits: 3, herbs: 2, shrine: 1, boss: 1 }[id] || 1;
  q.ready = true;
  return id + ':' + g.completeQuest(id);
}).join(' '));
// shop + items + equipment
p.coin = 5000;
console.log('buy herb:', g.buy('herb'), 'buy jade_sword:', g.buy('jade_sword'), 'weapon:', p.weapon);
g.addItem('elixir', 1); console.log('useItem elixir:', g.useItem('elixir'), 'hp:', p.hp);
// chest interaction
p.pos.x = -30; p.pos.z = -14; await frames(2);
key('KeyE'); await frames(2); key('KeyE', false); await frames(2);
console.log('chest opened:', g.chests[0].opened, 'coin:', p.coin);
// enemy AI: place a live bandit right next to the player and let it attack
const foe = g.enemies.find((e) => e.type === 'bandit' && !e.dead) || g.enemies[0];
foe.dead = false; foe.hp = foe.maxHp; foe.state = 'idle';
foe.pos.x = p.pos.x + 1.5; foe.pos.z = p.pos.z; foe.ai = 'chase';
const hpBefore = p.hp;
await frames(180);
console.log('enemy AI:', foe.state, 'hp', p.hp.toFixed(0), '(before', hpBefore.toFixed(0) + ')', 'distance', Math.hypot(foe.pos.x-p.pos.x, foe.pos.z-p.pos.z).toFixed(1));
// player attack actually damages an enemy
foe.pos.x = p.pos.x; foe.pos.z = p.pos.z + 1.5; foe.hp = foe.maxHp; foe.dead = false;
p.yaw = 0; p.state = 'idle'; p.stamina = 100;
const foeHp = foe.hp;
click(0); await frames(20);
check(foe.hp < foeHp, 'player attack damages enemy');
console.log('player attack damaged:', foe.hp < foeHp, 'foe hp', foe.hp.toFixed(0));
// skills + death/respawn
g.useSkill('palm'); await frames(10);
p.hp = 1; p.invuln = 0; g.enemyStrike(foe, 1);
console.log('death:', p.dead, 'deathScreen:', ui.death.className.includes('on'));
g.respawn(); await frames(3);
console.log('respawn:', !p.dead, 'hp', p.hp, 'pos', p.pos.x.toFixed(0), p.pos.z.toFixed(0));
// day/night + weather
g.state.time = 22; g.updateSky(0);
console.log('night:', g.state.night.toFixed(2), 'sunCol', g.state.sunCol.map(v=>v.toFixed(2)).join(','));
g.particles.weather = 'rain'; g.state.weather = 'rain'; await frames(30);
console.log('rain particles:', g.particles.n);
g.particles.weather = 'clear'; g.state.weather = 'clear';
// panels render content
for (const pn of ['skills','quests','map','shop','opts','help']) {
  ui.openPanel(pn); await frames(2);
  console.log('panel', pn, 'body chars', ui.panelBody.innerHTML.length);
}
ui.closePanels();
// language switch
g.state.lang = 'th'; ui.lang = 'th'; ui.rebuildLabels();
console.log('lang th start label:', ui.T('start'));
g.state.lang = 'zh'; ui.lang = 'zh'; ui.rebuildLabels();
// long soak with camera movement and varying time
g.state.time = 8;
X.input.camYaw = 0.02; key('KeyW'); key('ShiftLeft');
for (let i = 0; i < 12; i++) { g.state.time += 1.7; await frames(20); }
key('KeyW', false); key('ShiftLeft', false);
check(g.state.fps > 0, 'fps reported');
console.log('soak done. pos', p.pos.x.toFixed(1), p.pos.z.toFixed(1), 'particles', g.particles.n, 'fps', X.fps);
// ---- stage-by-stage runtime verification (real numbers from the renderer) ----
const st = X.R.stats, sm = X.SKILLS;
console.log(`stage 1 รูปทรง: terrainVerts=${X.world.stats.terrainVerts} staticVerts=${X.world.stats.staticVerts} lodTris=${X.world.stats.lodTris.join('/')} textures=${X.R.textureReady}/5`);
console.log(`stage 2 แสง: detail=${X.R.common.uDetail.toFixed(2)} sss=${X.R.common.uSSS} shadow=${X.R.shadow.size}`);
console.log(`stage 3 น้ำ: sceneCopy=${!!X.R.refract} wave=${X.R.common.uWaveAmp} res=${X.R.common.uResolution.join('x')}`);
console.log(`stage 4 ต้นไม้: trees=${X.world.stats.trees} grass=${X.world.stats.grass} instances=${st.instances} near=${st.lodNear} far=${st.lodFar} draws=${st.drawCalls}`);
console.log(`stage 5 แต่งภาพรวม: fog=${g.state.fogDensity} exposure=${X.R.common.uExposure.toFixed(2)} bloom=${X.R.common.uBloomAmt.toFixed(2)} packs=${sm.packs.length} files=${sm.totalFiles}`);
check(st.instances > 100, 'GPU instancing active');
check(sm.packs.length === 5 && sm.totalFiles > 200, '5 skill packs embedded (incl. character-locomotion-setup)');
check(X.world.stats.lodTris[0] > X.world.stats.lodTris[2], 'LOD reduces geometry');

// ---- regression: ข้อความกลางจอเมื่อกดวิชา / ดาเมจตัวเอง / เซฟเสีย / คูลดาวน์ ----
const beforeToasts = w.document.querySelectorAll('.toast-stack .toast').length;
ui.toast('ไม่ควรเห็น', 'skill');
check(w.document.querySelectorAll('.toast-stack .toast').length === beforeToasts, 'skill toast suppressed');
p.invuln = 0;
const hpSelfTest = p.hp;
g.projectiles.push({ x: p.pos.x + 0.2, y: p.pos.y + 1.1, z: p.pos.z, vx: 0, vy: 0, vz: 0,
  life: 1, dmg: 999, from: p, friendly: true, wave: true });
await frames(2);
check(p.hp === hpSelfTest, 'friendly wave cannot damage player');
w.localStorage.setItem('wuxia_save_v1', JSON.stringify({ v: 1, hp: -999, qi: 'x', stamina: null,
  level: 5, coin: -10, x: 'oops', skillCD: { wave: 99 } }));
p.skillCD.wave = 8; p.gcd = 4;
check(g.load() === true, 'malformed save loads');
check(p.hp >= 1 && p.hp <= p.maxHp && p.qi >= 0 && p.coin === 0 && p.maxHp === 120 + 4 * 12,
  'load clamps HP/qi/coin and rebuilds level caps', `hp=${p.hp} maxHp=${p.maxHp} qi=${p.qi}`);
check(Object.values(p.skillCD).every((v) => v === 0) && p.gcd === 0, 'load resets cooldowns');
p.skillCD.wave = 7; g.respawn();
check(p.skillCD.wave === 0 && p.gcd === 0, 'respawn resets cooldowns');

// ---- ตรวจการใช้งานจริงหลัง build: วิ่งอัตโนมัติ / ไม่มีปุ่มวิ่ง / สกิล / ฟิสิกส์ / หมอก ----
g.state.paused = false; g.state.dead = false;
p.dead = false; p.hp = p.maxHp; p.stamina = 100; p.qi = 60;
p.state = 'idle'; p.stateT = 0; p.gcd = 0; p.invuln = 0; p.runTime = 0;
for (const k in p.skillCD) p.skillCD[k] = 0;
check(!w.document.querySelector('.hud-run .run-btn') && !w.document.querySelector('.t-run')
  && !w.document.querySelector('.t-jog') && !w.document.querySelector('[data-act="run"]')
  && !w.document.querySelector('[data-act="jog"]'), 'no run/jog button anywhere in the built HTML');
const wbar = w.document.querySelector('.t-weapons');
check(!!wbar && wbar.querySelectorAll('.t-weapon').length === 4, 'touch weapon-switch bar has 4 weapons');
key('KeyW');
await frames(2);
check(p.sprinting && p.runStage === 3 && p.gait === 'run3', 'forward movement auto-runs immediately (no button, no staged wait)',
  `stage=${p.runStage} gait=${p.gait}`);
const runPose = Array.from(p.pose).join(',');
check(runPose.split(',').every((v) => Number.isFinite(+v)), 'auto-run pose is finite');
await frames(12);
check(p.stamina < 100, 'auto-running consumes stamina', `stamina=${p.stamina.toFixed(1)}`);
key('KeyW', false); await frames(2);
g.input.joyY = -1;
await frames(2);
check(p.sprinting && p.runStage === 3 && p.gait === 'run3', 'joystick pushed forward auto-runs immediately',
  `gait=${p.gait}`);
g.input.joyY = 1;
await frames(3);
const walkPose = Array.from(p.pose).join(',');
check(!p.sprinting && p.gait === 'walk' && walkPose !== runPose, 'backward stays a walk; no run toggle remains',
  `gait=${p.gait}`);
g.input.joyY = 0; await frames(2);
const wbtn = wbar.querySelector('[data-weapon="jade_sword"]');
wbtn.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
await frames(2);
check(p.weapon === 'jade_sword' && wbtn.classList.contains('on'), 'weapon-switch bar actually equips a weapon');
// สกิลแต่ละวิชาต้องมีแอนิเมชันของตัวเองจริง ๆ ขณะเล่น
const skillPose = {};
for (const k of ['wave', 'dash', 'palm', 'heal']) {
  p.state = 'idle'; p.stateT = 0; p.gcd = 0; p.qi = 60; p.skillCD[k] = 0;
  check(g.useSkill(k) === true, `skill ${k} fires from the built game`);
  await frames(4);
  skillPose[k] = Array.from(p.pose).join(',');
  check(p.state === 'skill' && p.skillAnim === k && p.skillCD[k] > 0,
    `skill ${k} drives its own animation state`, `state=${p.state} anim=${p.skillAnim}`);
}
await frames(60);
check(new Set(Object.values(skillPose)).size === 4
  && Object.values(skillPose).every((x) => x.split(',').every((v) => Number.isFinite(+v))),
  '4 different skill animations, all finite');
check(g.physics.steps > 0 && g.body && Number.isFinite(g.body.y) && g.body.grounded,
  'physics world steps and grounds the player every frame', `steps=${g.physics.steps} y=${g.body.y.toFixed(2)}`);
check(!!g.physics.raycast({ x: p.pos.x, y: p.pos.y + 10, z: p.pos.z }, { x: 0, y: -1, z: 0 }, 30),
  'physics raycast usable in the running game');
check(g.state.fogDensity < 0.0002 && X.R.common.uBloomAmt < 0.5 && X.R.common.uVignette < 0.3
  && X.R.common.uExposure > 1.3, 'fog/haze removed, bright realistic composite in the built game',
  `fog=${g.state.fogDensity.toFixed(6)} bloom=${X.R.common.uBloomAmt} exposure=${X.R.common.uExposure}`);

console.log(`=== errors: ${errors.length} / failed checks: ${failed.length} ===`);
if (failed.length) console.log('FAILED: ' + failed.join(', '));
if (errors.length || failed.length) { console.log(errors.slice(0, 12).join('\n---\n')); process.exit(1); }
