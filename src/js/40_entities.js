/* ============================================================================
 * 40_entities.js — skeletal character rig, procedural animations, player,
 * NPCs and enemy AI. Pure module (runs in Node too).
 * ==========================================================================*/
'use strict';

/* ------------------------------------------------------------ skeleton -- */
// Bone: [parent, offsetX, offsetY, offsetZ]. Root sits at the feet.
const BONES = [
  [-1, 0, 0, 0],        // 0 root
  [0, 0, 0.93, 0],      // 1 hips
  [1, 0, 0.22, 0],      // 2 torso
  [2, 0, 0.53, 0],      // 3 head/neck
  [2, -0.28, 0.42, 0],  // 4 upper arm L
  [4, -0.02, -0.36, 0], // 5 forearm L
  [5, 0, -0.34, 0],     // 6 hand L
  [2, 0.28, 0.42, 0],   // 7 upper arm R
  [7, 0.02, -0.36, 0],  // 8 forearm R
  [8, 0, -0.34, 0],     // 9 hand R
  [1, -0.14, -0.06, 0], // 10 thigh L
  [10, 0, -0.44, 0],    // 11 shin L
  [11, 0, -0.42, 0],    // 12 foot L
  [1, 0.14, -0.06, 0],  // 13 thigh R
  [13, 0, -0.44, 0],    // 14 shin R
  [14, 0, -0.42, 0],    // 15 foot R
  [9, 0.02, -0.16, 0],  // 16 sword grip
  [3, 0, 0.14, 0],      // 17 hair/topknot
  [1, 0, -0.18, 0],     // 18 robe hem
];
const B = { ROOT: 0, HIPS: 1, TORSO: 2, HEAD: 3, ARML: 4, FOREL: 5, HANDL: 6,
  ARMR: 7, FORER: 8, HANDR: 9, LEGL: 10, SHINL: 11, FOOTL: 12, LEGR: 13,
  SHINR: 14, FOOTR: 15, SWORD: 16, HAIR: 17, ROBE: 18 };
const NB = BONES.length;

// Part: [bone, geometry key, offset, rotation, scale, colour index, tag]
const PARTS = [
  [B.HIPS, 'box', [0, 0, 0], [0, 0, 0], [0.38, 0.24, 0.24], 1, ''],
  [B.TORSO, 'box', [0, 0.20, 0], [0, 0, 0], [0.50, 0.54, 0.29], 1, ''],
  [B.TORSO, 'box', [0, 0.44, 0], [0, 0, 0], [0.56, 0.10, 0.32], 5, ''],   // collar
  [B.HEAD, 'blob', [0, 0.12, 0], [0, 0, 0], [0.36, 0.40, 0.34], 2, ''],   // head
  [B.HEAD, 'box', [0, 0.10, 0.145], [0, 0, 0], [0.24, 0.045, 0.06], 6, ''],// brow/eyes
  [B.HAIR, 'blob', [0, 0.05, -0.02], [0, 0, 0], [0.37, 0.26, 0.35], 3, '', 4],
  [B.HAIR, 'cyl', [0, 0.20, 0], [0, 0, 0], [0.16, 0.30, 0.16], 3, 'topknot', 4],
  [B.ARML, 'cyl', [0, -0.17, 0], [0, 0, 0], [0.20, 0.40, 0.20], 1, ''],
  [B.FOREL, 'cyl', [0, -0.16, 0], [0, 0, 0], [0.16, 0.36, 0.16], 4, ''],
  [B.HANDL, 'blob', [0, -0.03, 0], [0, 0, 0], [0.13, 0.14, 0.13], 2, ''],
  [B.ARMR, 'cyl', [0, -0.17, 0], [0, 0, 0], [0.20, 0.40, 0.20], 1, ''],
  [B.FORER, 'cyl', [0, -0.16, 0], [0, 0, 0], [0.16, 0.36, 0.16], 4, ''],
  [B.HANDR, 'blob', [0, -0.03, 0], [0, 0, 0], [0.13, 0.14, 0.13], 2, ''],
  [B.LEGL, 'cyl', [0, -0.21, 0], [0, 0, 0], [0.23, 0.46, 0.23], 1, ''],
  [B.SHINL, 'cyl', [0, -0.20, 0], [0, 0, 0], [0.19, 0.44, 0.19], 4, ''],
  [B.FOOTL, 'box', [0, -0.02, 0.07], [0, 0, 0], [0.22, 0.12, 0.36], 6, ''],
  [B.LEGR, 'cyl', [0, -0.21, 0], [0, 0, 0], [0.23, 0.46, 0.23], 1, ''],
  [B.SHINR, 'cyl', [0, -0.20, 0], [0, 0, 0], [0.19, 0.44, 0.19], 4, ''],
  [B.FOOTR, 'box', [0, -0.02, 0.07], [0, 0, 0], [0.22, 0.12, 0.36], 6, ''],
  [B.ROBE, 'cyl', [0, -0.18, 0], [0, 0, 0], [0.62, 0.52, 0.62], 1, 'robe'],
  [B.SWORD, 'sword', [0, 0, 0], [0, 0, 0], [1, 1, 1], 7, 'sword'],
  [B.TORSO, 'box', [0, 0.18, -0.17], [0, 0, 0], [0.36, 0.44, 0.07], 5, 'cape'],
  [B.HEAD, 'cyl', [0, 0.38, 0], [0, 0, 0], [0.90, 0.05, 0.90], 5, 'hat'],
  [B.HEAD, 'cyl', [0, 0.27, 0], [0, 0, 0], [0.34, 0.24, 0.34], 5, 'hat'],
  [B.HEAD, 'blob', [0, 0.34, -0.10], [0, 0, 0], [0.18, 0.28, 0.16], 3, 'ears', 4],
];

/* ------------------------------------------------------------
 * โมเดลใหม่: ซามูไรชาย ผมยาว เครา ชุดฮาโอริสีดำ ถือดาบคาตานะ
 * (อ้างอิงภาพตัวอย่าง) แยกจาก PARTS เดิมของ NPC/ศัตรู
 * ชิ้นส่วน: [bone, geometry, offset, rotation, scale, colour, tag, material]
 * ---------------------------------------------------------- */
const SAMURAI_PALETTE = [
  [0.80, 0.68, 0.56], // 0 ผิวสว่าง
  [0.105, 0.105, 0.118], // 1 ผ้าฮาโอริ/กิโมโนดำ
  [0.72, 0.60, 0.50], // 2 ผิว
  [0.085, 0.075, 0.070], // 3 ผม/เครา
  [0.15, 0.15, 0.17], // 4 แขนเสื้อ/ฮากามะ
  [0.70, 0.56, 0.30], // 5 สายโอบิ/ทอง
  [0.13, 0.12, 0.12], // 6 รองเท้า/ตา
  [0.86, 0.90, 0.94], // 7 ใบดาบ
];
const SAMURAI_PARTS = [
  [B.HIPS, 'box', [0, 0, 0], [0, 0, 0], [0.42, 0.26, 0.28], 1, '', 0],
  [B.TORSO, 'box', [0, 0.20, 0], [0, 0, 0], [0.54, 0.58, 0.32], 1, '', 0],
  [B.TORSO, 'haori', [0, 0.16, 0], [0, 0, 0], [1, 1, 1], 1, 'robe', 0],
  [B.TORSO, 'box', [0, 0.02, 0], [0, 0, 0], [0.64, 0.12, 0.38], 5, '', 0],
  [B.TORSO, 'box', [0, 0.44, 0], [0, 0, 0], [0.60, 0.10, 0.34], 5, '', 0],
  [B.HEAD, 'blob', [0, 0.12, 0], [0, 0, 0], [0.36, 0.40, 0.34], 2, '', 0],
  [B.HEAD, 'box', [0, 0.10, 0.155], [0, 0, 0], [0.24, 0.045, 0.06], 6, '', 0],
  [B.HAIR, 'hair', [0, 0.02, -0.02], [0, 0, 0], [1, 1, 1], 3, 'topknot', 4],
  [B.HEAD, 'beard', [0, 0.02, 0.10], [0, 0, 0], [1, 1, 1], 3, 'topknot', 4],
  [B.ARML, 'cyl', [0, -0.18, 0], [0, 0, 0], [0.23, 0.42, 0.23], 4, '', 0],
  [B.FOREL, 'cyl', [0, -0.17, 0], [0, 0, 0], [0.18, 0.38, 0.18], 1, '', 0],
  [B.HANDL, 'blob', [0, -0.03, 0], [0, 0, 0], [0.13, 0.14, 0.13], 2, '', 0],
  [B.ARMR, 'cyl', [0, -0.18, 0], [0, 0, 0], [0.23, 0.42, 0.23], 4, '', 0],
  [B.FORER, 'cyl', [0, -0.17, 0], [0, 0, 0], [0.18, 0.38, 0.18], 1, '', 0],
  [B.HANDR, 'blob', [0, -0.03, 0], [0, 0, 0], [0.13, 0.14, 0.13], 2, '', 0],
  [B.LEGL, 'cyl', [0, -0.22, 0], [0, 0, 0], [0.26, 0.48, 0.26], 4, '', 0],
  [B.SHINL, 'cyl', [0, -0.21, 0], [0, 0, 0], [0.21, 0.46, 0.21], 1, '', 0],
  [B.FOOTL, 'box', [0, -0.02, 0.08], [0, 0, 0], [0.24, 0.13, 0.38], 6, '', 0],
  [B.LEGR, 'cyl', [0, -0.22, 0], [0, 0, 0], [0.26, 0.48, 0.26], 4, '', 0],
  [B.SHINR, 'cyl', [0, -0.21, 0], [0, 0, 0], [0.21, 0.46, 0.21], 1, '', 0],
  [B.FOOTR, 'box', [0, -0.02, 0.08], [0, 0, 0], [0.24, 0.13, 0.38], 6, '', 0],
  [B.ROBE, 'cyl', [0, -0.20, 0], [0, 0, 0], [0.66, 0.56, 0.66], 4, 'robe', 0],
  [B.SWORD, 'katana', [0, 0, 0], [0, 0, 0], [1, 1, 1], 7, 'sword', 7],
];

const DEFAULT_PALETTE = [
  [0.82, 0.78, 0.68], // 0 skin/light
  [0.30, 0.42, 0.52], // 1 robe main
  [0.86, 0.72, 0.58], // 2 skin
  [0.16, 0.15, 0.16], // 3 hair
  [0.24, 0.32, 0.42], // 4 sleeves
  [0.70, 0.56, 0.30], // 5 trim/gold
  [0.18, 0.18, 0.20], // 6 boots/dark
  [0.76, 0.80, 0.84], // 7 blade
];

class Character {
  constructor(opts = {}) {
    this.pos = v3(opts.x || 0, opts.y || 0, opts.z || 0);
    this.vel = v3();
    this.yaw = opts.yaw || 0;
    this.scale = opts.scale || 1;
    this.pose = new Float32Array(NB * 3);
    this.mats = [];
    for (let i = 0; i < NB; i++) this.mats.push(m4());
    this.tmpA = m4(); this.tmpB = m4(); this.tmpC = m4();
    this.palette = (opts.palette || DEFAULT_PALETTE).map((c) => c.slice());
    this.tags = opts.tags || { robe: true, topknot: true, sword: false };
    this.state = 'idle';
    this.animT = Math.random() * 10;
    this.stateT = 0;
    this.groundY = this.pos.y;
    // COM bounce ของระบบ IK/FK (visual-only, physics ยังอยู่ที่ pos)
    this.rootOffset = v3();
    this.hp = opts.hp || 100; this.maxHp = this.hp;
    this.dead = false;
    this.hitFlash = 0;
    this.alpha = 1;
    this.emissive = 0;
    this.name = opts.name || '';
    this.id = opts.id || '';
    this.speed = 0;
    this.moving = false;
  }
  poseSet(i, rx = 0, ry = 0, rz = 0) {
    const k = i * 3; this.pose[k] = rx; this.pose[k + 1] = ry; this.pose[k + 2] = rz;
  }
  poseAdd(i, rx = 0, ry = 0, rz = 0) {
    const k = i * 3; this.pose[k] += rx; this.pose[k + 1] += ry; this.pose[k + 2] += rz;
  }
  clearPose() { this.pose.fill(0); }
  computeBones() {
    const root = m4compose(this.tmpA, this.pos.x + this.rootOffset.x, this.pos.y + this.rootOffset.y, this.pos.z + this.rootOffset.z, 0, this.yaw, 0, this.scale, this.scale, this.scale);
    for (let i = 0; i < NB; i++) {
      const b = BONES[i], p = this.pose;
      const rx = p[i * 3], ry = p[i * 3 + 1], rz = p[i * 3 + 2];
      const local = m4compose(this.tmpB, b[1], b[2], b[3], rx, ry, rz, 1, 1, 1);
      const par = b[0] < 0 ? root : this.mats[b[0]];
      m4mul(this.mats[i], par, local);
    }
    return this.mats;
  }
  // `batches` maps 'box'|'blob'|'cyl'|'sword' to a Batch-like accumulator.
  emit(batches, opts = {}) {
    const tint = opts.tint === undefined ? 1 : opts.tint;
    const alpha = opts.alpha === undefined ? this.alpha : opts.alpha;
    const em = opts.emissive === undefined ? this.emissive : opts.emissive;
    this.computeBones();
    const flash = this.hitFlash > 0 ? Math.min(1, this.hitFlash * 4) : 0;
    const parts = this.model === 'samurai' ? SAMURAI_PARTS : PARTS;
    for (const part of parts) {
      if (part[6] && !this.tags[part[6]]) continue;
      const [bone, g, off, rot, sc, ci] = part;
      const batch = batches[g];
      if (!batch) continue;
      const local = m4compose(this.tmpC, off[0], off[1], off[2], rot[0], rot[1], rot[2], sc[0], sc[1], sc[2]);
      m4mul(this.tmpB, this.mats[bone], local);
      const c = this.palette[ci];
      const col = flash > 0 ? [Math.min(1, c[0] + flash), Math.min(1, c[1] + flash * 0.4), Math.min(1, c[2] + flash * 0.3)]
        : (tint === 1 ? c : [c[0] * tint, c[1] * tint, c[2] * tint]);
      const mat = part[7] !== undefined ? part[7] : (opts.mat || 0);
      batch.add(this.tmpB, col, em, alpha, mat);
    }
  }
  setPalette(i, c) { this.palette[i] = c.slice(); }
  faceTo(x, z, dt = 1, rate = 8) {
    const a = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = mod(a - this.yaw + PI, TAU) - PI;
    this.yaw += clamp(d, -rate * dt, rate * dt);
  }
  tickCommon(dt) {
    this.animT += dt;
    this.stateT += dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
  }
}

/* ------------------------------------------------------- animations ---- */
// All poses are procedural: no keyframe data, no imported animation files.
function sampleAnim(ch, state, t, speed = 1) {
  ch.clearPose();
  const w = t * speed;
  const bob = Math.sin(w * 2);
  switch (state) {
    case 'idle': {
      ch.poseSet(B.HIPS, 0, 0, 0.012 * Math.sin(w * 0.7));
      ch.poseSet(B.TORSO, 0.03 + 0.02 * Math.sin(w * 0.8), 0.02 * Math.sin(w * 0.5), 0);
      ch.poseSet(B.HEAD, 0, 0.10 * Math.sin(w * 0.35), 0.02 * Math.sin(w * 0.6));
      ch.poseSet(B.ARML, 0.10, 0, 0.10 + 0.03 * bob);
      ch.poseSet(B.ARMR, 0.10, 0, -0.10 - 0.03 * bob);
      ch.poseSet(B.FOREL, -0.18, 0, 0.04); ch.poseSet(B.FORER, -0.18, 0, -0.04);
      break;
    }
    case 'walk': case 'run': {
      const run = state === 'run';
      const f = w * (run ? 11 : 7.2);
      const amp = run ? 0.85 : 0.55;
      ch.poseSet(B.HIPS, run ? 0.14 : 0.04, 0, 0.04 * Math.sin(f));
      ch.poseAdd(B.HIPS, 0, 0, 0);
      ch.poseSet(B.TORSO, run ? 0.20 : 0.07, -0.05 * Math.sin(f), 0);
      ch.poseSet(B.HEAD, -0.05, 0.02 * Math.sin(f * 0.5), 0);
      ch.poseSet(B.LEGL, Math.sin(f) * amp, 0, 0);
      ch.poseSet(B.LEGR, -Math.sin(f) * amp, 0, 0);
      ch.poseSet(B.SHINL, Math.max(0, -Math.sin(f)) * amp * 0.85, 0, 0);
      ch.poseSet(B.SHINR, Math.max(0, Math.sin(f)) * amp * 0.85, 0, 0);
      ch.poseSet(B.ARML, -Math.sin(f) * amp * 0.85, 0, 0.09);
      ch.poseSet(B.ARMR, Math.sin(f) * amp * 0.85, 0, -0.09);
      ch.poseSet(B.FOREL, -0.25, 0, 0); ch.poseSet(B.FORER, -0.25, 0, 0);
      break;
    }
    // ---- เดิน / จ๊อกกิ้ง / วิ่ง 3 ช่วง (เร่งตัว · ทรงตัว · พุ่งตัว) ----
    case 'jog': case 'run1': case 'run2': case 'run3': {
      const cfg = { jog: { f: 8.0, amp: 0.62, lean: 0.07, arm: 0.70, bob: 0.030 },
        run1: { f: 8.4, amp: 0.72, lean: 0.10, arm: 0.80, bob: 0.038 },
        run2: { f: 11.0, amp: 0.85, lean: 0.18, arm: 0.95, bob: 0.048 },
        run3: { f: 13.6, amp: 1.02, lean: 0.30, arm: 1.12, bob: 0.058 } }[state];
      const f = w * cfg.f;
      const step = Math.sin(f), lift = Math.max(0, -step);
      ch.poseSet(B.HIPS, cfg.lean, 0.045 * Math.sin(f), 0.055 * Math.sin(f));
      ch.poseSet(B.TORSO, cfg.lean * 1.15, -0.09 * step, 0);
      ch.poseSet(B.HEAD, -cfg.lean * 0.75, 0.03 * Math.sin(f * 0.5), 0);
      ch.poseSet(B.LEGL, step * cfg.amp, 0, 0.04);
      ch.poseSet(B.LEGR, -step * cfg.amp, 0, -0.04);
      ch.poseSet(B.SHINL, Math.max(0, -step) * cfg.amp * 0.95, 0, 0);
      ch.poseSet(B.SHINR, Math.max(0, step) * cfg.amp * 0.95, 0, 0);
      ch.poseSet(B.FOOTL, -lift * 0.25, 0, 0); ch.poseSet(B.FOOTR, -Math.max(0, step) * 0.25, 0, 0);
      ch.poseSet(B.ARML, -step * cfg.arm, 0, 0.14);
      ch.poseSet(B.ARMR, step * cfg.arm, 0, -0.14);
      ch.poseSet(B.FOREL, -0.55 - 0.12 * lift, 0, 0);
      ch.poseSet(B.FORER, -0.55 - 0.12 * Math.max(0, step), 0, 0);
      ch.poseSet(B.HAIR, -cfg.lean * 0.55, 0.10 * Math.sin(f * 0.5), 0);
      ch.poseSet(B.ROBE, cfg.lean * 0.4, 0, 0.05 * step);
      // มือขวากำดาบคาตานะไว้ตลอดช่วงวิ่ง
      ch.poseSet(B.SWORD, -0.35 - cfg.lean * 0.3, 0.10, 0.12);
      break;
    }
    case 'air': {
      ch.poseSet(B.HIPS, 0.05, 0, 0);
      ch.poseSet(B.LEGL, -0.55, 0, 0.12); ch.poseSet(B.LEGR, 0.35, 0, -0.12);
      ch.poseSet(B.SHINL, 0.85, 0, 0); ch.poseSet(B.SHINR, 0.40, 0, 0);
      ch.poseSet(B.ARML, -1.0, 0, 0.5); ch.poseSet(B.ARMR, -1.0, 0, -0.5);
      ch.poseSet(B.TORSO, -0.12, 0, 0);
      break;
    }
    case 'dodge': {
      const k = Math.sin(Math.min(1, t / 0.42) * PI);
      ch.poseSet(B.HIPS, 0.75 * k, 0, 0.3 * k);
      ch.poseSet(B.TORSO, 0.6 * k, 0, 0);
      ch.poseSet(B.LEGL, -0.9 * k, 0, 0); ch.poseSet(B.LEGR, 0.7 * k, 0, 0);
      ch.poseSet(B.ARML, -1.2 * k, 0, 0.6); ch.poseSet(B.ARMR, -0.8 * k, 0, -0.6);
      break;
    }
    case 'meditate': {
      ch.poseSet(B.HIPS, 0, 0, 0);
      ch.poseSet(B.LEGL, -1.35, 0, 0.72); ch.poseSet(B.LEGR, -1.35, 0, -0.72);
      ch.poseSet(B.SHINL, 2.1, 0, 0); ch.poseSet(B.SHINR, 2.1, 0, 0);
      ch.poseSet(B.ARML, -0.5, 0, 0.9); ch.poseSet(B.ARMR, -0.5, 0, -0.9);
      ch.poseSet(B.FOREL, -0.9, 0, 0); ch.poseSet(B.FORER, -0.9, 0, 0);
      ch.poseSet(B.TORSO, 0.03 * bob, 0, 0);
      break;
    }
    case 'sit': {
      ch.poseSet(B.HIPS, 0, 0, 0);
      ch.poseSet(B.LEGL, -1.45, 0, 0.12); ch.poseSet(B.LEGR, -1.45, 0, -0.12);
      ch.poseSet(B.SHINL, 1.45, 0, 0); ch.poseSet(B.SHINR, 1.45, 0, 0);
      ch.poseSet(B.ARML, -0.15, 0, 0.16); ch.poseSet(B.ARMR, -0.15, 0, -0.16);
      break;
    }
    case 'hit': {
      const k = Math.max(0, 1 - t / 0.32);
      ch.poseSet(B.TORSO, -0.42 * k, 0, 0.1 * k);
      ch.poseSet(B.HEAD, -0.3 * k, 0, 0);
      ch.poseSet(B.ARML, -0.8 * k, 0, 0.5); ch.poseSet(B.ARMR, -0.7 * k, 0, -0.5);
      break;
    }
    case 'dead': {
      const k = Math.min(1, t / 0.6);
      ch.poseSet(B.HIPS, 0, 0, 1.45 * k);
      ch.poseSet(B.TORSO, 0.2 * k, 0, 0);
      ch.poseSet(B.LEGL, 0.3 * k, 0, 0.2); ch.poseSet(B.LEGR, -0.2 * k, 0, -0.2);
      ch.poseSet(B.ARML, -0.7 * k, 0, 1.1); ch.poseSet(B.ARMR, -0.5 * k, 0, -1.0);
      break;
    }
    case 'talk': {
      ch.poseSet(B.HEAD, 0, 0.10 * Math.sin(w * 1.6), 0);
      ch.poseSet(B.ARMR, -0.35 + 0.18 * Math.sin(w * 2.4), 0, -0.2);
      ch.poseSet(B.FORER, -0.85, 0, 0);
      ch.poseSet(B.ARML, 0.08, 0, 0.12);
      break;
    }
    default: sampleAnim(ch, 'idle', t, speed);
  }
}

const ATK_KEYS = ['slash1', 'slash2', 'slash3', 'heavy', 'cast'];
const ATK_DUR = { slash1: 0.52, slash2: 0.50, slash3: 0.62, heavy: 0.82, cast: 0.72 };
const ATK_DMG = { slash1: 1.0, slash2: 1.15, slash3: 1.45, heavy: 1.95, cast: 1.25 };

function sampleAttack(ch, key, t) {
  const d = ATK_DUR[key] || 0.5;
  const u = clamp01(t / d);
  ch.clearPose();
  const wind = easeOutCubic(clamp01(u / 0.30));
  const strike = clamp01((u - 0.24) / 0.30);
  const recover = easeOutCubic(clamp01((u - 0.54) / 0.46));
  const sw = Math.sin(strike * PI);
  switch (key) {
    case 'slash1': {
      ch.poseSet(B.TORSO, 0.12 - 0.25 * sw, -0.55 * wind + 1.05 * strike - 0.5 * recover, 0);
      ch.poseSet(B.ARMR, -1.9 * wind + 1.1 * strike, 0, -0.9 + 1.5 * sw);
      ch.poseSet(B.FORER, -0.5 - 0.5 * sw, 0, 0);
      ch.poseSet(B.ARML, -0.5, 0, 0.5);
      ch.poseSet(B.HIPS, 0, 0.30 * wind - 0.45 * strike, 0);
      break;
    }
    case 'slash2': {
      ch.poseSet(B.TORSO, 0.10 - 0.2 * sw, 0.55 * wind - 1.0 * strike + 0.45 * recover, 0);
      ch.poseSet(B.ARMR, -2.1 * wind + 1.4 * strike, 0, 0.9 - 1.7 * sw);
      ch.poseSet(B.FORER, -0.6 - 0.4 * sw, 0, 0);
      ch.poseSet(B.ARML, -0.4, 0, 0.4);
      break;
    }
    case 'slash3': {
      ch.poseSet(B.TORSO, -0.3 * sw, 0.4 * Math.sin(u * PI * 2), 0.18 * sw);
      ch.poseSet(B.ARMR, -2.7 * wind + 0.6 * recover, 0, -0.4);
      ch.poseSet(B.FORER, -0.5, 0, 0);
      ch.poseSet(B.HIPS, 0, 0.8 * u, 0);
      ch.poseSet(B.LEGL, 0.45 * sw, 0, 0); ch.poseSet(B.LEGR, -0.3 * sw, 0, 0);
      break;
    }
    case 'heavy': {
      ch.poseSet(B.TORSO, -0.35 * wind + 0.65 * strike, 0.2 * wind, 0);
      ch.poseSet(B.ARMR, -2.8 * wind + 2.9 * strike - 0.8 * recover, 0, 0.2);
      ch.poseSet(B.ARML, -1.6 * wind, 0, 0.3);
      ch.poseSet(B.FORER, -0.9 + 0.8 * strike, 0, 0);
      ch.poseSet(B.HIPS, 0.12, 0, 0);
      ch.poseSet(B.LEGL, -0.35 * sw, 0, 0); ch.poseSet(B.LEGR, 0.3 * sw, 0, 0);
      break;
    }
    case 'cast': {
      ch.poseSet(B.TORSO, -0.12, 0.1 * Math.sin(u * PI), 0);
      ch.poseSet(B.ARMR, -1.55, 0, -0.25);
      ch.poseSet(B.FORER, -1.15, 0, 0);
      ch.poseSet(B.ARML, -1.35, 0, 0.3);
      ch.poseSet(B.FOREL, -1.0, 0, 0);
      ch.poseSet(B.HIPS, 0, 0, 0.05 * Math.sin(u * PI * 3));
      break;
    }
  }
  // Lower body stance blends with locomotion.
  ch.poseAdd(B.LEGL, 0.16, 0, 0.05); ch.poseAdd(B.LEGR, -0.16, 0, -0.05);
}

/* ------------------------------------------------------- skill poses ---- */
// แอนิเมชันเฉพาะวิชาแต่ละวิชา (แยกจาก sampleAttack เพื่อให้สกิลมีท่าของตัวเอง)
const SKILL_POSE_DUR = { wave: 0.62, dash: 0.44, palm: 0.68, heal: 1.10 };
function sampleSkill(ch, key, t) {
  const d = SKILL_POSE_DUR[key] || 0.6;
  const u = clamp01(t / d);
  const wind = easeOutCubic(clamp01(u / 0.28));
  const strike = clamp01((u - 0.22) / 0.34);
  const fade = easeOutCubic(clamp01((u - 0.60) / 0.40));
  const sw = Math.sin(strike * PI);
  ch.clearPose();
  switch (key) {
    case 'wave': { // ฟันคลื่นดาบ: จับดาบสองมือแล้วปัดออกด้านหน้า
      ch.poseSet(B.HIPS, 0.10, -0.35 * wind + 0.55 * strike, 0);
      ch.poseSet(B.TORSO, 0.12 - 0.25 * sw, -0.40 * wind + 0.80 * strike, 0);
      ch.poseSet(B.ARMR, -1.75 * wind + 1.45 * strike, 0, -0.30);
      ch.poseSet(B.FORER, -0.85 + 0.55 * strike, 0, 0);
      ch.poseSet(B.ARML, -1.30 * wind + 0.90 * strike, 0, 0.42);
      ch.poseSet(B.FOREL, -0.70, 0, 0);
      ch.poseSet(B.SWORD, -0.20 + 1.15 * strike, 0, -0.15 * sw);
      ch.poseSet(B.LEGL, -0.30 * sw, 0, 0); ch.poseSet(B.LEGR, 0.28 * sw, 0, 0);
      break;
    }
    case 'dash': { // พุ่งตัวต่ำ ดาบชี้ไปข้างหลัง
      const k = Math.sin(u * PI);
      ch.poseSet(B.HIPS, 0.70 * k, 0, 0);
      ch.poseSet(B.TORSO, 0.75 * k, 0.18 * k, 0);
      ch.poseSet(B.ARMR, -0.30 - 1.20 * k, 0, -0.55);
      ch.poseSet(B.FORER, -1.10, 0, 0);
      ch.poseSet(B.ARML, 0.90 * k, 0, 0.60);
      ch.poseSet(B.SWORD, 1.20 * k, 0, 0);
      ch.poseSet(B.LEGL, -0.85 * k, 0, 0); ch.poseSet(B.LEGR, 0.80 * k, 0, 0);
      ch.poseSet(B.SHINL, 0.65 * k, 0, 0); ch.poseSet(B.SHINR, 0.50 * k, 0, 0);
      ch.poseSet(B.HAIR, -0.55 * k, 0, 0);
      break;
    }
    case 'palm': { // ฝ่ามือสะบัดชี่: มือซ้ายยื่น ขวากุมดาบต่ำ
      ch.poseSet(B.HIPS, 0.06, 0, 0.04 * Math.sin(u * PI * 3));
      ch.poseSet(B.TORSO, -0.15 + 0.12 * sw, -0.18 * wind + 0.25 * strike, 0);
      ch.poseSet(B.ARML, -1.85 * wind + 0.95 * strike, 0, 0.28);
      ch.poseSet(B.FOREL, -1.35 * wind + 1.15 * strike, 0, 0);
      ch.poseSet(B.HANDL, -0.25, 0.30 * Math.sin(u * PI), 0);
      ch.poseSet(B.ARMR, -0.45, 0, -0.35);
      ch.poseSet(B.FORER, -0.80, 0, 0);
      ch.poseSet(B.SWORD, 0.55, 0, 0.25);
      ch.poseSet(B.LEGL, -0.22, 0, 0.10); ch.poseSet(B.LEGR, 0.18, 0, -0.10);
      break;
    }
    case 'heal': { // นั่งสมาธิ ชักดาบปักพื้น ดึงชี่เข้าลำตัว
      const k = Math.min(1, u * 4);
      ch.poseSet(B.HIPS, 0, 0, 0);
      ch.poseSet(B.LEGL, -1.30 * k, 0, 0.68 * k); ch.poseSet(B.LEGR, -1.30 * k, 0, -0.68 * k);
      ch.poseSet(B.SHINL, 2.0 * k, 0, 0); ch.poseSet(B.SHINR, 2.0 * k, 0, 0);
      ch.poseSet(B.ARMR, -1.25, 0, -0.30);
      ch.poseSet(B.FORER, -1.0, 0, 0);
      ch.poseSet(B.ARML, -1.10, 0, 0.45);
      ch.poseSet(B.FOREL, -1.35 + 0.25 * Math.sin(u * PI * 4), 0, 0);
      ch.poseSet(B.TORSO, -0.06 + 0.03 * Math.sin(u * PI * 3), 0, 0);
      ch.poseSet(B.SWORD, 0.85, 0, -0.10);
      break;
    }
    default: sampleAttack(ch, 'cast', t);
  }
  ch.poseAdd(B.ROBE, 0, 0, 0.04 * Math.sin(u * PI * 2));
}

/* ------------------------------------------------------------ Player ---- */
class Player extends Character {
  constructor(opts = {}) {
    super({ ...opts, tags: { robe: true, topknot: true, sword: true, cape: false }, hp: 120 });
    this.model = 'samurai';
    this.palette = SAMURAI_PALETTE.map((c) => c.slice());
    this.gait = 'idle'; this.runStage = 0; this.runTime = 0;
    // รอบที่ 10: ตัวควบคุมจังหวะแบบ distance-matched (เท้าเหยียบล็อกพื้นด้วย IK)
    this.locomotion = new LocomotionController();
    this.speedActual = 0;
    this.skillAnim = null;
    this.stamina = 100; this.maxStamina = 100;
    this.qi = 60; this.maxQi = 60;
    this.coin = 80; this.level = 1; this.xp = 0;
    this.combo = 0; this.comboT = 0;
    this.attackKey = 'slash1'; this.attackT = 0; this.hitDone = false;
    this.dodgeT = 0; this.dodgeCD = 0;
    this.jumpV = 0; this.airborne = false;
    this.skillCD = { wave: 0, dash: 0, palm: 0, heal: 0 };
    this.gcd = 0;
    this.invuln = 0;
    this.speed = 4.7;
    this.weapon = 'iron_sword';
    this.inventory = {};
    this.kills = 0;
    this.tags.sword = true;
  }
  setState(s, t = 0) { if (this.state !== s) { this.state = s; this.stateT = 0; } }
  update(dt, game) {
    this.tickCommon(dt);
    this.dodgeCD = Math.max(0, this.dodgeCD - dt);
    this.gcd = Math.max(0, this.gcd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.comboT = Math.max(0, this.comboT - dt);
    if (this.comboT === 0) this.combo = 0;
    for (const k in this.skillCD) this.skillCD[k] = Math.max(0, this.skillCD[k] - dt);
    // Regen
    const idleRegen = (this.state === 'idle' || this.state === 'walk') && !this.sprinting;
    this.stamina = clamp(this.stamina + dt * (idleRegen ? 19 : 8), 0, this.maxStamina);
    this.qi = clamp(this.qi + dt * (this.state === 'meditate' ? 9 : 1.7), 0, this.maxQi);

    if (this.dead) { sampleAnim(this, 'dead', this.stateT, 1); return; }
    let usingLocomotion = false;
    if (this.state === 'attack') {
      this.attackT += dt;
      sampleAttack(this, this.attackKey, this.attackT);
      if (!this.hitDone && this.attackT > ATK_DUR[this.attackKey] * 0.34) {
        this.hitDone = true;
        if (game) game.playerHit(this.attackKey);
      }
      if (this.attackT >= ATK_DUR[this.attackKey]) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'dodge') {
      this.dodgeT += dt;
      sampleAnim(this, 'dodge', this.dodgeT, 1);
      if (this.dodgeT >= 0.42) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'hit') {
      sampleAnim(this, 'hit', this.stateT, 1);
      if (this.stateT > 0.32) this.state = 'idle';
    } else if (this.state === 'cast' || this.state === 'skill') {
      sampleSkill(this, this.skillAnim || 'wave', this.stateT);
      if (this.stateT > (SKILL_POSE_DUR[this.skillAnim] || 0.72)) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'meditate') {
      sampleAnim(this, 'meditate', this.animT, 1);
    } else if (this.state === 'dead') {
      sampleAnim(this, 'dead', this.stateT, 1);
    } else if (this.airborne) {
      sampleAnim(this, 'air', this.animT, 1);
    } else {
      const l = this.locomotion;
      // ใช้ระยะทางจริงของเฟรมนี้เท่านั้น: ถ้าชนกำแพงแล้วหยุด ต้องไม่เดินอยู่กับที่
      const spd = this.moving ? (this.speedActual || 0) : 0;
      const dist = this.moving ? (this.walkDistance || 0) : 0;
      usingLocomotion = true;
      l.apply(this, dt, spd, dist);
    }
    // ท่าอื่น (โจมตี/หลบ/โดน/วิชา/ลอยตัว) ต้องไม่ทิ้ง rootOffset คอมจากท่าเดินค้างไว้
    // → ตัวโมเดลกระโดด/สั่นตอนเปลี่ยนท่า และ locomotion กลับมาแบบสแนป
    if (!usingLocomotion) {
      this.locomotion.advance(dt, 0, 0);
      if (this.locomotion.blend <= 0.001) {
        this.rootOffset.x = this.rootOffset.y = this.rootOffset.z = 0;
        this.locoPose = null;
      }
    }
    // โมเดล anime-pilot (ผม/ฮาโอริ/คาตานะ) ขยับตามสปริงของจังหวะเดียวกับ IK/FK
    if (typeof applyPilotSprings === 'function')
      applyPilotSprings(this, dt, this.moving ? (this.speedActual || 0) : 0);
  }
  canAct() { return !this.dead && this.state !== 'attack' && this.state !== 'dodge' && this.state !== 'hit' && this.gcd <= 0; }
  attack(key = null) {
    if (!this.canAct()) return false;
    if (this.stamina < (key === 'heavy' ? 22 : 12)) return false;
    if (!key) {
      const chain = ['slash1', 'slash2', 'slash3'];
      key = chain[this.combo % 3];
    }
    this.attackKey = key; this.attackT = 0; this.hitDone = false;
    this.state = 'attack'; this.stateT = 0;
    this.combo++; this.comboT = 1.05;
    this.stamina -= (key === 'heavy' ? 22 : 12);
    this.gcd = 0.12;
    return true;
  }
  dodge() {
    if (!this.canAct() || this.dodgeCD > 0 || this.stamina < 25) return false;
    this.state = 'dodge'; this.dodgeT = 0; this.stateT = 0;
    this.stamina -= 25; this.dodgeCD = 0.62; this.invuln = 0.4;
    return true;
  }
  jump() {
    if (this.airborne || this.state === 'dodge' || this.stamina < 12) return false;
    this.airborne = true; this.jumpV = 7.6;
    this.stamina -= 12;
    return true;
  }
  hurt(dmg, from) {
    if (this.invuln > 0 || this.dead) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlash = 0.25;
    this.invuln = 0.45;
    this.state = 'hit'; this.stateT = 0;
    if (this.hp <= 0) { this.dead = true; this.state = 'dead'; this.stateT = 0; }
    return true;
  }
}

/* --------------------------------------------------------------- NPC ---- */
class NPC extends Character {
  constructor(def) {
    const y = terrainY(def.x, def.z);
    super({ ...def, y, hp: 100, tags: { robe: true, topknot: def.role !== 'monk', sword: false, hat: def.role === 'fisher' || def.role === 'elder', cape: def.role === 'monk' } });
    this.def = def; this.home = v3(def.x, y, def.z);
    this.role = def.role;
    this.wanderT = Math.random() * 3;
    this.target = null;
    this.talking = false;
    this.speed = 1.2;
    const robe = def.robe || [0.4, 0.4, 0.4];
    this.setPalette(1, robe);
    this.setPalette(4, shadeColor(robe, 0.8));
    this.setPalette(5, shadeColor(def.color || robe, 1.3));
    this.setPalette(3, [0.13, 0.12, 0.12]);
  }
  update(dt, game) {
    this.tickCommon(dt);
    if (this.talking) { sampleAnim(this, 'talk', this.animT, 1); return; }
    this.wanderT -= dt;
    if (this.wanderT <= 0) {
      this.wanderT = 2 + Math.random() * 5;
      const a = Math.random() * TAU, r = Math.random() * 6;
      const tx = this.home.x + Math.cos(a) * r, tz = this.home.z + Math.sin(a) * r;
      this.target = canWalk(tx, tz) ? { x: tx, z: tz } : null;
      if (!this.target && Math.random() < 0.3) this.state = 'sit'; else this.state = 'idle';
    }
    if (this.target) {
      const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) { this.target = null; this.state = 'idle'; }
      else {
        const s = this.speed * dt;
        const nx = this.pos.x + dx / d * s, nz = this.pos.z + dz / d * s;
        if (canWalk(nx, nz)) { this.pos.x = nx; this.pos.z = nz; this.pos.y = terrainY(nx, nz); }
        else this.target = null;
        this.faceTo(this.target.x, this.target.z, dt, 5);
        this.state = 'walk';
      }
    }
    sampleAnim(this, this.state === 'walk' ? 'walk' : (this.state === 'sit' ? 'sit' : 'idle'), this.animT, 1);
  }
}

/* ------------------------------------------------------------- Enemy ---- */
const ENEMY_STATS = {
  bandit:  { hp: 46, dmg: 9,  speed: 3.4, range: 2.1, aggro: 24, xp: 14, coin: 12, scale: 1.0, sight: 26 },
  archer:  { hp: 38, dmg: 7,  speed: 3.0, range: 16,  aggro: 30, xp: 16, coin: 14, scale: 0.98, sight: 34, ranged: true },
  wolf:    { hp: 42, dmg: 11, speed: 5.4, range: 1.9, aggro: 26, xp: 15, coin: 4,  scale: 0.85, sight: 28 },
  shade:   { hp: 62, dmg: 13, speed: 3.8, range: 2.3, aggro: 28, xp: 22, coin: 18, scale: 1.05, sight: 30 },
  captain: { hp: 110, dmg: 17, speed: 3.6, range: 2.5, aggro: 34, xp: 40, coin: 45, scale: 1.12, sight: 36 },
  boss:    { hp: 340, dmg: 24, speed: 3.3, range: 3.0, aggro: 40, xp: 120, coin: 140, scale: 1.36, sight: 44 },
};
const ENEMY_PALETTE = {
  bandit:  [[0.82,0.72,0.60], [0.34,0.24,0.22], [0.84,0.70,0.56], [0.14,0.12,0.12], [0.28,0.20,0.19], [0.60,0.46,0.26], [0.16,0.15,0.15], [0.74,0.78,0.80]],
  archer:  [[0.82,0.72,0.60], [0.28,0.32,0.24], [0.84,0.70,0.56], [0.14,0.12,0.12], [0.24,0.28,0.20], [0.56,0.48,0.28], [0.16,0.15,0.15], [0.74,0.78,0.80]],
  wolf:    [[0.52,0.48,0.42], [0.38,0.36,0.34], [0.50,0.46,0.40], [0.24,0.22,0.20], [0.32,0.30,0.28], [0.48,0.44,0.38], [0.22,0.20,0.19], [0.74,0.78,0.80]],
  shade:   [[0.62,0.68,0.72], [0.20,0.24,0.34], [0.66,0.70,0.74], [0.10,0.12,0.18], [0.18,0.22,0.30], [0.36,0.52,0.58], [0.12,0.14,0.20], [0.74,0.78,0.80]],
  captain: [[0.84,0.72,0.58], [0.36,0.18,0.17], [0.84,0.70,0.56], [0.14,0.12,0.12], [0.30,0.15,0.14], [0.70,0.54,0.24], [0.16,0.15,0.15], [0.82,0.84,0.86]],
  boss:    [[0.86,0.70,0.56], [0.24,0.12,0.14], [0.86,0.70,0.56], [0.10,0.08,0.09], [0.20,0.10,0.12], [0.76,0.56,0.20], [0.12,0.10,0.11], [0.88,0.90,0.92]],
};

class Enemy extends Character {
  constructor(def) {
    const st = ENEMY_STATS[def.type] || ENEMY_STATS.bandit;
    const y = terrainY(def.x, def.z);
    super({ ...def, y, hp: st.hp + (def.level || 1) * 6,
      palette: ENEMY_PALETTE[def.type] || ENEMY_PALETTE.bandit,
      tags: { robe: def.type !== 'wolf', topknot: true, sword: def.type !== 'wolf',
        cape: def.type === 'boss' || def.type === 'captain', hat: false, ears: def.type === 'wolf' } });
    this.type = def.type; this.st = st; this.level = def.level || 1;
    this.home = v3(def.x, y, def.z);
    this.patrol = def.patrol || 10;
    this.aggro = st.aggro;
    this.ai = 'idle'; this.aiT = 0;
    this.cooldown = 0; this.attackT = 0; this.hitDone = false;
    this.knock = v3();
    this.lootGiven = false;
    this.visible = true;
    this.speed = st.speed;
    this.scale = st.scale * (this.scale || 1);
    this.hp = st.hp + (this.level - 1) * 7; this.maxHp = this.hp;
    this.elite = def.type === 'boss' || def.type === 'captain';
  }
  update(dt, game) {
    this.tickCommon(dt);
    if (this.dead) {
      this.state = 'dead';
      sampleAnim(this, 'dead', this.stateT, 1);
      return;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.aiT += dt;
    const p = game ? game.player : null;
    const dp = p ? Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) : 1e9;
    // Knockback slide
    if (Math.abs(this.knock.x) + Math.abs(this.knock.z) > 0.01) {
      const nx = this.pos.x + this.knock.x * dt, nz = this.pos.z + this.knock.z * dt;
      if (canWalk(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
      vscale(this.knock, this.knock, Math.exp(-6 * dt));
    }
    if (this.state === 'attack') {
      this.attackT += dt;
      sampleAttack(this, this.st.ranged ? 'cast' : (this.elite ? 'heavy' : 'slash1'), this.attackT);
      if (!this.hitDone && this.attackT > 0.26) {
        this.hitDone = true;
        if (game) game.enemyStrike(this, dp);
      }
      if (this.attackT > (this.st.ranged ? 0.72 : 0.62)) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'hit') {
      sampleAnim(this, 'hit', this.stateT, 1);
      if (this.stateT > 0.32) this.state = 'idle';
    } else {
      let target = null, spd = this.st.speed;
      if (p && !p.dead && dp < this.st.sight && (this.ai === 'chase' || dp < this.aggro)) {
        this.ai = 'chase';
        target = { x: p.pos.x, z: p.pos.z };
        spd = this.st.speed * (this.elite ? 1.0 : 0.95);
        if (dp > this.st.range * (this.st.ranged ? 0.8 : 0.85)) this.state = 'run';
        else {
          this.state = 'idle';
          if (this.cooldown <= 0) {
            this.state = 'attack'; this.attackT = 0; this.hitDone = false;
            this.cooldown = this.st.ranged ? 2.2 : (this.elite ? 1.5 : 1.25);
            this.faceTo(p.pos.x, p.pos.z, 1, 20);
          }
        }
      } else {
        if (this.ai === 'chase') { this.ai = 'idle'; this.aiT = 0; }
        // Patrol around home.
        if (this.aiT > 3.2) {
          this.aiT = 0;
          const a = Math.random() * TAU, r = Math.random() * this.patrol;
          const tx = this.home.x + Math.cos(a) * r, tz = this.home.z + Math.sin(a) * r;
          if (canWalk(tx, tz)) this.patrolTarget = { x: tx, z: tz };
        }
        target = this.patrolTarget || null;
        spd = this.st.speed * 0.36;
        this.state = target ? 'walk' : 'idle';
      }
      if (target && this.state !== 'idle') {
        const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.4) {
          const nx = this.pos.x + dx / d * spd * dt, nz = this.pos.z + dz / d * spd * dt;
          if (canWalk(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
          this.pos.y = terrainY(this.pos.x, this.pos.z);
          this.faceTo(target.x, target.z, dt, 6);
        } else if (this.ai !== 'chase') this.patrolTarget = null;
      }
      if (this.state !== 'attack') sampleAnim(this, this.state === 'run' ? 'run' : (this.state === 'walk' ? 'walk' : 'idle'), this.animT, 1);
    }
  }
  hurt(dmg, from, knock) {
    if (this.dead) return false;
    this.hp -= dmg;
    this.hitFlash = 0.28;
    this.ai = 'chase';
    this.state = 'hit'; this.stateT = 0;
    if (knock) {
      const s = this.elite ? 2.0 : 5.0;
      this.knock.x = knock.x * s; this.knock.z = knock.z * s;
    }
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.state = 'dead'; this.stateT = 0; return true; }
    return false;
  }
}
