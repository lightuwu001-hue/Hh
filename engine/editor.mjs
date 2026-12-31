/* ============================================================================
 * editor.mjs — แกนเอดิเตอร์ฉาก (headless ได้) : document · command/undo/redo
 * selection · transform · serialize · ray picking · ซิงก์เข้า ECS
 * ==========================================================================*/
'use strict';

export class SceneDocument {
  constructor(opts = {}) {
    this.nextId = 1; this.entities = new Map();
    this.selection = []; this.undoStack = []; this.redoStack = [];
    this.listeners = []; this.limit = opts.limit || 200;
    this.name = opts.name || 'ฉากใหม่';
  }
  onChange(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; }
  emit(action) { for (const f of this.listeners) f(action, this); }
  /** ทุกการแก้ไขผ่านคำสั่งเดียวกัน → undo/redo ใช้ได้กับทุกอย่าง */
  command(label, redo, undo) {
    redo(); this.undoStack.push({ label, redo, undo });
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0; this.emit(label); return true;
  }
  undo() {
    const c = this.undoStack.pop(); if (!c) return false;
    c.undo(); this.redoStack.push(c); this.emit('ย้อนกลับ'); return true;
  }
  redo() {
    const c = this.redoStack.pop(); if (!c) return false;
    c.redo(); this.undoStack.push(c); this.emit('ทำซ้ำ'); return true;
  }
  create(name = 'วัตถุ', t = {}) {
    const id = this.nextId++;
    const ent = { name, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0,
      sx: 1, sy: 1, sz: 1, color: '#d9b579', kind: 'box', ...t, id };
    this.command('สร้างวัตถุ', () => this.entities.set(id, ent), () => this.entities.delete(id));
    this.select([id]); return ent;
  }
  duplicate(id) {
    const src = this.entities.get(id); if (!src) return null;
    const c = this.create(src.name + ' (สำเนา)', { ...src, x: src.x + 2, z: src.z + 2 });
    return c;
  }
  remove(id) {
    const e = this.entities.get(id); if (!e) return false;
    this.command('ลบวัตถุ', () => this.entities.delete(id), () => this.entities.set(id, e));
    this.select(this.selection.filter((x) => x !== id)); return true;
  }
  setTransform(id, patch) {
    const e = this.entities.get(id); if (!e) return false;
    const before = {}; for (const k of Object.keys(patch)) before[k] = e[k];
    const redo = () => Object.assign(e, patch), undo = () => Object.assign(e, before);
    return this.command('แก้ตำแหน่ง', redo, undo);
  }
  select(ids) { this.selection = (Array.isArray(ids) ? ids : [ids]).filter((x) => this.entities.has(x)); this.emit('เลือก'); return this.selection; }
  /** ray-AABB อย่างง่ายบนทรงกล่องรายตัว (ใช้คลิกเลือกใน viewport) */
  pick(ox, oy, oz, dx, dy, dz, maxDist = 2000) {
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let best = null, bt = maxDist;
    const inv = (v) => 1 / (Math.abs(v) < 1e-8 ? (v < 0 ? -1e-8 : 1e-8) : v);
    const ix = inv(dx), iy = inv(dy), iz = inv(dz);
    for (const e of this.entities.values()) {
      const hx = Math.max(0.2, Math.abs(e.sx)), hy = Math.max(0.2, Math.abs(e.sy)), hz = Math.max(0.2, Math.abs(e.sz));
      const t1 = ((e.x - hx) - ox) * ix, t2 = ((e.x + hx) - ox) * ix;
      const u1 = ((e.y - hy) - oy) * iy, u2 = ((e.y + hy) - oy) * iy;
      const v1 = ((e.z - hz) - oz) * iz, v2 = ((e.z + hz) - oz) * iz;
      const tmin = Math.max(Math.min(t1, t2), Math.min(u1, u2), Math.min(v1, v2));
      const tmax = Math.min(Math.max(t1, t2), Math.max(u1, u2), Math.max(v1, v2));
      if (tmax < Math.max(0, tmin) || tmin > bt || tmin < 0) continue;
      if (tmin < bt) { bt = tmin; best = e; }
    }
    return best;
  }
  toJSON() { return { name: this.name, nextId: this.nextId, entities: [...this.entities.values()] }; }
  static fromJSON(j) {
    const d = new SceneDocument({ name: j.name || 'ฉากใหม่' });
    for (const e of j.entities || []) d.entities.set(e.id, { ...e });
    d.nextId = Math.max(1, j.nextId || 1, ...[...d.entities.keys()].map((x) => x + 1));
    return d;
  }
  /** ส่งเอนทิตี้เข้า Engine (ECS) เพื่อให้ระบบของเอนจินประมวลผลได้จริง */
  applyTo(engine, prefix = 'editor:') {
    const made = [];
    for (const e of this.entities.values()) {
      const ent = engine.create({ name: e.name, pos: { x: e.x, y: e.y, z: e.z },
        scale: { x: e.sx, y: e.sy, z: e.sz }, tag: prefix + e.id });
      made.push(ent);
    }
    return made;
  }
}
