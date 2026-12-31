/* ============================================================================
 * physics.mjs — ฟิสิกส์กำหนดได้ซ้ำ (deterministic) สำหรับเอนจิน
 * แรงโน้มถ่วง · broadphase spatial hash · ชนทรงกลม/AABB · พื้นสูงต่ำ · raycast
 * เป็นบริสุทธิ์: ไม่มี DOM/WebGL และต่อเข้ากับ ECS ผ่าน asSystem()
 * ==========================================================================*/
'use strict';
import { System, clamp } from './core.mjs';

const key = (x, z, c) => `${Math.floor(x / c)},${Math.floor(z / c)}`;

export class PhysicsWorld {
  constructor(opts = {}) {
    this.gravity = opts.gravity === undefined ? -24 : opts.gravity;
    this.terrain = opts.terrain || null;       // (x,z) => ความสูงพื้น
    this.cell = opts.cell || 4;
    this.substeps = opts.substeps || 2;
    this.restitution = opts.restitution || 0.22;
    this.friction = opts.friction || 0.86;
    this.bodies = new Map(); this.nextId = 1;
    this.contacts = 0; this.time = 0;
  }
  add(b = {}) {
    const id = this.nextId++;
    const body = { id, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      r: 0.5, mass: 1, static: false, grounded: false, ...b };
    body.invMass = body.static ? 0 : 1 / Math.max(0.001, body.mass);
    this.bodies.set(id, body); return body;
  }
  remove(id) { return this.bodies.delete(id); }
  ground(id) { const b = this.bodies.get(id); return b; }
  step(dt) {
    dt = clamp(dt, 0, 0.1);
    const h = dt / this.substeps;
    for (let s = 0; s < this.substeps; s++) {
      this.time += h;
      for (const b of this.bodies.values()) {
        if (b.static) continue;
        b.vy += this.gravity * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        if (this.terrain) {
          const gy = this.terrain(b.x, b.z) + b.r;
          if (b.y < gy) {
            b.y = gy;
            if (b.vy < 0) b.vy = -b.vy * this.restitution;
            b.vx *= this.friction; b.vz *= this.friction;
            b.grounded = true;
          } else b.grounded = false;
        }
      }
      this.collide();
    }
    return this.bodies;
  }
  collide() {
    this.contacts = 0;
    const grid = new Map();
    for (const b of this.bodies.values()) {
      const k = key(b.x, b.z, this.cell);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(b);
    }
    const seen = new Set();
    for (const [k, list] of grid) {
      const [cx, cz] = k.split(',').map(Number);
      const near = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const a = grid.get(`${cx + dx},${cz + dz}`); if (a) near.push(...a);
      }
      for (const a of list) for (const b of near) {
        if (a.id >= b.id) continue;
        const pk = a.id * 1000000 + b.id;
        if (seen.has(pk)) continue; seen.add(pk);
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const rr = a.r + b.r, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const inv = a.invMass + b.invMass; if (inv <= 0) continue;
        const pen = rr - d, corr = pen / inv * 0.65;
        a.x -= nx * corr * a.invMass; a.y -= ny * corr * a.invMass; a.z -= nz * corr * a.invMass;
        b.x += nx * corr * b.invMass; b.y += ny * corr * b.invMass; b.z += nz * corr * b.invMass;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (rv < 0) {
          const j = -(1 + this.restitution) * rv / inv;
          a.vx -= j * nx * a.invMass; a.vy -= j * ny * a.invMass; a.vz -= j * nz * a.invMass;
          b.vx += j * nx * b.invMass; b.vy += j * ny * b.invMass; b.vz += j * nz * b.invMass;
        }
        this.contacts++;
      }
    }
    return this.contacts;
  }
  /** ยิงรังสีหาทรงกลมตัวแรกที่โดน (ใช้กับ editor picking / การโจมตี) */
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 200) {
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let best = null, bt = maxDist;
    for (const b of this.bodies.values()) {
      const px = b.x - ox, py = b.y - oy, pz = b.z - oz;
      const t = px * dx + py * dy + pz * dz;
      if (t < 0 || t > bt) continue;
      const d2 = px * px + py * py + pz * pz - t * t;
      if (d2 > b.r * b.r) continue;
      const hit = t - Math.sqrt(Math.max(0, b.r * b.r - d2));
      if (hit >= 0 && hit < bt) { bt = hit; best = b; }
    }
    return best ? { body: best, t: bt, point: [ox + dx * bt, oy + dy * bt, oz + dz * bt] } : null;
  }
  /** ระบบ ECS: body ที่เก็บในเอนทิตี้ถูกผูกกับ world อัตโนมัติ */
  asSystem(priority = 0) {
    const world = this;
    return new System('physics', { priority, components: ['body'],
      init(_e, self) { self.linked = new Set(); },
      update(dt, e, self) {
        for (const ent of self.query(e)) {
          if (!self.linked.has(ent.id)) { world.bodies.set(ent.body.id, ent.body); self.linked.add(ent.id); }
        }
        world.step(dt);
      },
    });
  }
}
