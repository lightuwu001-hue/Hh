/* ============================================================================
 * 15_physics.js — ระบบฟิสิกส์ในเกม (pure, ไม่พึ่ง DOM/WebGL)
 * แรงโน้มถ่วง · กระโดด · แรงเสียดทาน · ชนทรงกระบอก/ต้นไม้/หิน/เสา ·
 * ฉากพื้นสูงต่ำ · raycast · วิ่ง 3 ช่วง (เร่ง / ทรงตัว / พุ่ง)
 * ใช้คู่กับ engine/physics.mjs (PhysicsWorld) แต่เป็นตัวที่เกมเรียกจริงทุกเฟรม
 * ==========================================================================*/
'use strict';

const RUN_STAGES = [
  { id: 1, name: 'เร่งตัว', from: 0.00, to: 0.85, speed: 6.4,  lean: 0.10, stride: 8.4, stamina: 7 },
  { id: 2, name: 'ทรงตัว', from: 0.85, to: 2.60, speed: 8.2,  lean: 0.18, stride: 11.0, stamina: 13 },
  { id: 3, name: 'พุ่งตัว', from: 2.60, to: 99.0, speed: 10.4, lean: 0.30, stride: 13.6, stamina: 18 },
];
function runStageFor(t) {
  for (const s of RUN_STAGES) if (t < s.to) return s;
  return RUN_STAGES[RUN_STAGES.length - 1];
}

class GamePhysics {
  constructor(opts = {}) {
    this.gravity = opts.gravity === undefined ? 20 : opts.gravity;
    this.terrain = opts.terrain || (() => 0);
    this.substeps = opts.substeps || 3;
    this.obstacles = [];       // {x,z,r,y,h} — ทรงกระบอก
    this.bodies = [];
    this.time = 0;
    this.steps = 0;
    this.contacts = 0;
    this.lastImpact = 0;
    this.cell = 12;
    this.grid = new Map();
  }
  key(x, z) { return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; }
  addObstacle(x, z, r = 0.6, y = null, h = 3) {
    const o = { x, z, r, y: y === null ? this.terrain(x, z) : y, h };
    this.obstacles.push(o);
    const k = this.key(x, z);
    if (!this.grid.has(k)) this.grid.set(k, []);
    this.grid.get(k).push(o);
    return o;
  }
  nearby(x, z) {
    const out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = this.grid.get(this.key(x + i * this.cell, z + j * this.cell));
      if (arr) out.push(...arr);
    }
    return out;
  }
  addBody(opts = {}) {
    const b = {
      x: opts.x || 0, y: opts.y === undefined ? this.terrain(opts.x || 0, opts.z || 0) : opts.y, z: opts.z || 0,
      vx: 0, vy: 0, vz: 0, radius: opts.radius || 0.42, height: opts.height || 1.8,
      mass: opts.mass || 1, grounded: true, impact: 0, restitution: 0,
      friction: opts.friction === undefined ? 9 : opts.friction,
      player: !!opts.player, name: opts.name || '',
    };
    this.bodies.push(b);
    return b;
  }
  removeBody(b) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  ground(x, z) { const y = this.terrain(x, z); return Number.isFinite(y) ? y : 0; }
  // ดันออกจากสิ่งกีดขวางแบบทรงกระบอก + กันจมพื้น/ทะลุน้ำ
  collide(b, dt) {
    let n = 0;
    for (const o of this.nearby(b.x, b.z)) {
      if (b.y > o.y + o.h || b.y + b.height < o.y) continue;
      const dx = b.x - o.x, dz = b.z - o.z;
      const rr = b.radius + o.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), push = (rr - d) / d;
      b.x += dx * push; b.z += dz * push;
      const vn = b.vx * dx / d + b.vz * dz / d;
      if (vn < 0) { b.vx -= vn * dx / d; b.vz -= vn * dz / d; }
      n++;
    }
    const gy = this.ground(b.x, b.z);
    // ground snap: ภูมิประเทศลาดลงไม่ทำให้ตัวละครเด้งเป็น 'air' ทุก 2-3 เฟรม
    const snap = b.vy <= 0.01 && (b.y - gy) < 0.35;
    if (b.y <= gy || snap) {
      b.impact = Math.max(0, -b.vy);
      if (b.impact > 2) this.lastImpact = b.impact;
      b.y = gy; b.vy = 0; b.grounded = true;
      n++;
    } else b.grounded = false;
    this.contacts += n;
    return n;
  }
  // รวมแรงโน้มถ่วง + ความเฉื่อย + แรงเสียดทาน + ชน ด้วย fixed substeps
  step(dt, drive = null) {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 0.05) / this.substeps;
    for (let s = 0; s < this.substeps; s++) {
      for (const b of this.bodies) {
        if (drive) drive(b, h);
        b.vy -= this.gravity * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        if (b.grounded) {
          const k = Math.max(0, 1 - b.friction * h);
          b.vx *= k; b.vz *= k;
        }
        this.collide(b, h);
      }
    }
    this.time += dt; this.steps++;
  }
  jump(b, v = 7.6) {
    if (!b.grounded || b.vy > 0.1) return false;
    b.vy = v; b.grounded = false;
    return true;
  }
  // ยิงรังสีหาพื้น/สิ่งกีดขวาง (ใช้กับคาเมรา/เล็งเป้า/เอดิเตอร์)
  raycast(o, d, max = 60) {
    const step = 0.35;
    let hit = null;
    for (let t = 0; t < max; t += step) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const gy = this.ground(x, z);
      if (y <= gy) { hit = { t, x, y: gy, z, kind: 'terrain' }; break; }
      for (const c of this.nearby(x, z)) {
        const dx = x - c.x, dz = z - c.z;
        if (y >= c.y && y <= c.y + c.h && dx * dx + dz * dz <= c.r * c.r) {
          hit = { t, x, y, z, kind: 'obstacle', obstacle: c }; break;
        }
      }
      if (hit) break;
    }
    return hit;
  }
}
