/* ============================================================================
 * core.mjs — เอนจินเกมเขียนเอง: เคอร์เนลบริสุทธิ์ (ไม่มี DOM / ไม่มี WebGL)
 * ใช้ซ้ำได้กับเกมอื่น แยกจาก src/js/* ของเกมเดี่ยว game.html
 * โครงสร้าง: ECS แบบกะทัดรัด · fixed-step scheduler · event bus · resource table
 * ==========================================================================*/
'use strict';

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a || 1), 0, 1); return t * t * (3 - 2 * t); };
export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** ระบบ: ประมวลผลเอนทิตี้ที่มีคอมโพเนนต์ตามชุดที่ระบุ */
export class System {
  constructor(name, { priority = 0, components = [], update = null, init = null } = {}) {
    this.name = name; this.priority = priority; this.components = components.slice();
    this._update = update; this._init = init; this.enabled = true;
  }
  init(engine) { if (this._init) this._init(engine, this); }
  update(dt, engine) { if (this._update) this._update(dt, engine, this); }
  *query(engine) {
    if (!this.components.length) { yield* engine.entities.values(); return; }
    for (const e of engine.entities.values()) if (this.components.every((c) => c in e)) yield e;
  }
}

export class EventBus {
  constructor() { this.map = new Map(); }
  on(type, fn) { if (!this.map.has(type)) this.map.set(type, []); this.map.get(type).push(fn); return () => this.off(type, fn); }
  off(type, fn) { const a = this.map.get(type); if (a) this.map.set(type, a.filter((f) => f !== fn)); }
  emit(type, payload) { const a = this.map.get(type); if (!a) return 0; for (const f of a.slice()) f(payload, type); return a.length; }
  clear() { this.map.clear(); }
}

/** ตารางทรัพยากร: เก็บวัตถุตามชื่อ พร้อมนับอ้างอิงและ dispose อัตโนมัติ */
export class ResourceTable {
  constructor() { this.map = new Map(); }
  set(name, value, dispose = null) { this.map.set(name, { value, dispose, refs: 1 }); return value; }
  get(name) { const r = this.map.get(name); if (r) r.refs++; return r ? r.value : undefined; }
  has(name) { return this.map.has(name); }
  release(name) {
    const r = this.map.get(name); if (!r) return false;
    if (--r.refs <= 0) { if (r.dispose) r.dispose(r.value); this.map.delete(name); return true; }
    return false;
  }
  dispose() { for (const [k, r] of this.map) if (r.dispose) r.dispose(r.value); this.map.clear(); }
}

/** ECS + ลูปเวลาคงที่ (accumulator) + ระบบเรียงตาม priority */
export class Engine {
  constructor(opts = {}) {
    this.step = 1 / (opts.hz || 60);
    this.maxSubSteps = opts.maxSubSteps || 5;
    this.time = 0; this.frames = 0; this.acc = 0; this.running = false;
    this.nextId = 1; this.entities = new Map();
    this.systems = []; this.events = new EventBus(); this.resources = new ResourceTable();
    this.seed = opts.seed === undefined ? 20240229 : opts.seed;
    this.random = mulberry32(this.seed);
    this.stats = { ticks: 0, created: 0, destroyed: 0 };
  }
  addSystem(s) { this.systems.push(s); this.systems.sort((a, b) => a.priority - b.priority); s.init(this); return s; }
  removeSystem(name) { const i = this.systems.findIndex((s) => s.name === name); if (i >= 0) return this.systems.splice(i, 1)[0]; return null; }
  create(components = {}) {
    const id = this.nextId++; const e = { id, ...components };
    this.entities.set(id, e); this.stats.created++;
    this.events.emit('entity:create', e);
    return e;
  }
  destroy(id) { const ok = this.entities.delete(id); if (ok) { this.stats.destroyed++; this.events.emit('entity:destroy', id); } return ok; }
  tag(name) { return this.resources.get(name); }
  /** ป้อนเวลาจริง (วินาที) → คืนจำนวน tick ที่รันและ alpha สำหรับ interpolation */
  advance(dt) {
    if (!this.running) return { ticks: 0, alpha: 0 };
    dt = clamp(dt, 0, 0.25); this.acc += dt;
    let ticks = 0;
    while (this.acc >= this.step && ticks < this.maxSubSteps) {
      this.tick(this.step); this.acc -= this.step; ticks++;
    }
    if (ticks === this.maxSubSteps) this.acc = 0; // กัน spiral of death
    return { ticks, alpha: this.acc / this.step };
  }
  tick(dt = this.step) {
    this.time += dt; this.frames++; this.stats.ticks++;
    this.events.emit('tick:before', dt);
    for (const s of this.systems) if (s.enabled) s.update(dt, this);
    this.events.emit('tick:after', dt);
  }
  start() { if (!this.running) { this.running = true; this.events.emit('engine:start'); } return this; }
  stop() { if (this.running) { this.running = false; this.events.emit('engine:stop'); } return this; }
  dispose() { this.stop(); this.resources.dispose(); this.events.clear(); this.entities.clear(); }
}
