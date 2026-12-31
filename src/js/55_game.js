/* ============================================================================
 * 55_game.js — camera, items, skills, quests and the game simulation.
 * ==========================================================================*/
'use strict';

const WEAPONS = {
  iron_sword:  { name: 'ดาบเหล็ก', en: 'ดาบเหล็ก · ศาสตราเริ่มต้น', dmg: 16, reach: 2.7, arc: 1.25, col: [0.74, 0.78, 0.82], price: 0 },
  jade_sword:  { name: 'ดาบหยกเขียว', en: 'ดาบหยกเขียว · คมเย็น', dmg: 26, reach: 3.0, arc: 1.35, col: [0.48, 0.82, 0.72], price: 320 },
  wind_saber:  { name: 'ดาบขับลม', en: 'ดาบขับลม · คมเร็ว', dmg: 34, reach: 3.1, arc: 1.5, col: [0.86, 0.88, 0.78], price: 620 },
  star_blade:  { name: 'ดาวตก', en: 'ดาบดาวตก · คมสวรรค์', dmg: 48, reach: 3.4, arc: 1.6, col: [0.70, 0.78, 1.0], price: 1400 },
};
const ITEMS = {
  herb:      { name: 'สมุนไพร', en: 'สมุนไพร', price: 24, desc: 'ฟื้นพลังชีวิต 35', icon: 'herb' },
  qi_pill:   { name: 'ยาเติมชี่', en: 'ยาเติมชี่', price: 60, desc: 'ฟื้นชี่ 45', icon: 'pill' },
  coin:      { name: 'เงินตำลึง', en: 'เงินตำลึง', price: 0, desc: 'เงินตราใช้ซื้อขาย', icon: 'coin' },
  scroll:    { name: 'คัมภีร์เก่า', en: 'คัมภีร์เก่า', price: 90, desc: 'จดบันทึกวิชาที่สาบสูญ', icon: 'scroll' },
  sword_jade:{ name: 'หยกดาบ', en: 'หยกดาบ', price: 180, desc: 'วัสดุสำหรับตีดาบหยกเขียว', icon: 'gem' },
  elixir:    { name: 'ยาเก้าหมุน', en: 'ยาเก้าหมุน', price: 130, desc: 'ฟื้นพลังชีวิตทั้งหมด', icon: 'pill' },
};
const SKILLS = {
  wave: { name: 'คลื่นดาบ', en: 'คลื่นดาบ', qi: 18, cd: 3.2, dmg: 30, icon: 'wave', desc: 'ฟันคลื่นดาบพุ่งไปข้างหน้า' },
  dash: { name: 'ก้าวลม', en: 'ก้าวลม', qi: 12, cd: 2.0, dmg: 18, icon: 'dash', desc: 'พุ่งกายเร็วและสร้างความเสียหาย' },
  palm: { name: 'ฝ่ามือเขย่าภู', en: 'ฝ่ามือเขย่าภู', qi: 24, cd: 5.0, dmg: 42, icon: 'palm', desc: 'สะบัดศัตรูรอบกายถอยไป' },
  heal: { name: 'ลมหายใจใน', en: 'ลมหายใจใน', qi: 0, cd: 9.0, dmg: 0, icon: 'heal', desc: 'ค่อย ๆ ฟื้นพลังชีวิต' },
};

const QUESTS = [
  { id: 'first', name: 'ก้าวแรกสู่ยุทธภพ', en: 'ยุทธภพ · ตอนที่ ๑', desc: 'คุยกับผู้เฒ่าหม่อว์เก่า เพื่อฟังข่าวคราวของหมู่บ้านชิงซี',
    objective: 'talk:elder', target: 1, reward: { coin: 40, xp: 20 }, next: 'bandits', giver: 'elder' },
  { id: 'bandits', name: 'ภัยค่ายลมดำ', en: 'ยุทธภพ · ตอนที่ ๒', desc: 'ขับไล่โจรจากค่ายลมดำ (0/3)',
    objective: 'kill:bandit', target: 3, reward: { coin: 90, xp: 50 }, next: 'herbs', giver: 'elder' },
  { id: 'herbs', name: 'เก็บยาช่วยชีวิต', en: 'ยุทธภพ · ตอนที่ ๓', desc: 'เก็บสมุนไพรให้หมอยาชิงหลัว (0/2)',
    objective: 'have:herb', target: 2, reward: { coin: 60, xp: 45 }, next: 'shrine', giver: 'herbal' },
  { id: 'shrine', name: 'นัดหมายยอดเมฆ', en: 'ยุทธภพ · ตอนที่ ๔', desc: 'เดินทางไปวัดยอดเมฆเพื่อคุยกับอู๋เฉิน',
    objective: 'talk:monk', target: 1, reward: { coin: 120, xp: 70 }, next: 'boss', giver: 'monk' },
  { id: 'boss', name: 'ปราบหัวหน้าโจร', en: 'ยุทธภพ · ตอนที่ ๕', desc: 'ปราบหัวหน้าค่ายลมดำ «ยมราชหน้าแดง»',
    objective: 'kill:boss', target: 1, reward: { coin: 300, xp: 180, item: 'wind_saber' }, next: null, giver: 'elder' },
  { id: 'wander', name: 'เสียงใสแห่งขุนเขา', en: 'ยุทธภพ · ตอนพิเศษ', desc: 'ไปหาบัณฑิตไป๋ยู่ ฟังเรื่องเล่าทะเลไผ่',
    objective: 'talk:scholar', target: 1, reward: { coin: 50, xp: 30 }, next: null, giver: 'scholar' },
];
const QMAP = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

const DIALOGUE = {
  elder: [
    'มาได้จังหวะพอดี ระยะนี้โจรค่ายลมดำยิ่งกำเริบ เส้นทางการค้านอกหมู่บ้านถูกตัดขาดแล้ว',
    'ข้าเห็นท่าทีของท่านไม่ธรรมดา มีวิชาติดตัว หากช่วยหมู่บ้านชิงซีกำจัดภัยนี้ ชาวบ้านจะไม่ลืมบุญคุณ',
    'ทางยุทธภพยังไกล จงฝึกตนก่อน กด Shift ค้างเพื่อวิ่ง, Space กระโดด, Ctrl หลบ',
  ],
  smith: [
    'ไฟเตาไม่มอด ดาบดีย่อมกำเนิด อยากได้ศาสตราใหม่ ไปดูที่ร้านค้าหรือหาวัสดุเองก็ได้',
    'ดาบหยกเขียวต้องใช้หยกดาบ ดาบดาวตกยิ่งต้องวาสนา ดาบอยู่ในมือ ใจต้องมั่น',
  ],
  herbal: [
    'สมุนไพรเขาช่วยชีวิตได้ หากเก็บกลับมาบ้าง ข้าจะปรุงยาเติมชี่ให้สักชุด',
    'หีบสมบัติและทุ่งหญ้ามักมีสมุนไพรซ่อนอยู่ ลองสังเกตข้างทางให้ดี',
  ],
  merchant: [
    'เดินเหนือล่องใต้ ขาดได้สารพัดยกเว้นเรื่องเล่า จะซื้ออะไรดี?',
    'สะสมเงินตำลึงให้พอ ศาสตราดีย่อมมาเอง',
  ],
  monk: [
    'ลมพัดผ่านป่าไผ่ เสียงนั้นคือความว่าง โยมเดินทั่วขุนเขา แสวงหาสิ่งใด?',
    'หัวหน้าค่ายลมดำเคยเป็นพี่ร่วมสำนัก ขาดสติเพียงวูบเดียวก็ตกสู่กรรมฆ่า หากพบเขา อย่าประมาท',
  ],
  hunter: ['ฝูงหมาป่าแถวนี้ดุที่สุดตอนกลางคืน พกธนูให้พอ', 'เดินไปทางตะวันออกคือทะเลไผ่ ทิวทัศน์งามยิ่ง'],
  scholar: ['ฟังคลื่นไผ่ ชมน้ำตกแสงสนธยา ขุนเขาสายน้ำนี้อ่านได้ทุกบท', 'ข้าเขียน «จดหมายเสียงใส» ได้ครึ่งม้วน เสียดายยังขาดตอนจบอีกบท'],
  fisher: ['ปลาในทะเลสาบกระจกอ้วนที่สุด แต่สองสามปีมานี้มีหมอกประหลาดเหนือผิวน้ำ', 'กลางทะเลสาบมีเจดีย์เล็ก ๆ คนเฒ่าเล่าว่าเป็นหอดูดาวของราชวงศ์ก่อน'],
  child: ['พี่ ๆ บอกว่าท่านเดินบนหลังคาได้จริงเหรอ?', 'โตขึ้นหนูจะเป็นยอดยุทธ์เหมือนกัน!'],
};

/* --------------------------------------------------------------- Camera -- */
class Camera {
  constructor() {
    this.pos = v3(0, 20, 56);
    this.target = v3(0, 13, 46);
    this.yaw = 0; this.pitch = 0.28; this.dist = 7.4;
    this.yawT = 0; this.pitchT = 0.28;       // เป้าหมายละเมียด (กันกล้องกระตุกตอนลากจอ)
    this.fov = 62 * DEG;
    this.vp = m4(); this.proj = m4(); this.view = m4();
    this.tmp = m4();
    this.shake = 0; this.shakeT = 0;
    this.smooth = v3(0, 20, 56);
    // จุดเล็งที่กรองแล้ว + ระยะกล้องที่กรองแล้ว: กันจอสั่นตอนเดินบนพื้นลาด/ขอบบ้าน
    this.look = v3(0, 13, 46);
    this.distSmooth = this.dist;
    this.distHit = this.dist;
    this.ready = false;
    // Roblox-like third-person: follow (default), shift lock, short steady hold.
    this.mode = 'follow'; this.shiftLock = false; this.holdT = 0;
    this.steady = v3(0, 20, 56); this.steadyTarget = v3(0, 13, 46);
    this.physics = null;
    this.dragYaw = 0; this.dragPitch = 0;
  }
  setMode(mode) {
    if (mode !== 'follow' && mode !== 'lock' && mode !== 'hold') mode = 'follow';
    this.mode = mode;
    this.shiftLock = mode === 'lock';
    if (mode === 'hold') {
      this.holdT = 1.8;
      vcopy(this.steady, this.smooth);
      vcopy(this.steadyTarget, this.target);
    } else this.holdT = 0;
    return this.mode;
  }
  hold(seconds = 1.8) {
    this.setMode('hold');
    this.holdT = clamp(seconds, 0.3, 6);
    return this.holdT;
  }
  // Dragging must be smooth & bounded: no unbounded accumulation, no axis flips.
  addDrag(dx, dy, sens = 0.0032) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const cx = clamp(dx, -140, 140), cy = clamp(dy, -140, 140);
    const dead = (v) => Math.abs(v) < 1.5 ? 0 : v;
    this.dragYaw = clamp(this.dragYaw - dead(cx) * sens, -0.22, 0.22);
    this.dragPitch = clamp(this.dragPitch - dead(cy) * sens * 0.88, -0.16, 0.16);
  }
  collideAt(x, y, z) {
    const ph = this.physics;
    if (!ph) return false;
    for (const o of ph.nearby(x, z)) {
      const dx = x - o.x, dz = z - o.z;
      if (y >= o.y - 0.3 && y <= o.y + o.h + 0.4 && dx * dx + dz * dz < (o.r + 0.35) ** 2) return true;
    }
    return false;
  }
  update(dt, player, input) {
    // Consume drag deltas once per frame, then damp toward the target angles.
    if (input && input.camYaw !== undefined) this.addDrag(-input.camYaw / 0.0032, -input.camPitch / (0.0032 * 0.88), 0.0032);
    const dy = this.dragYaw, dp = this.dragPitch;
    this.dragYaw = 0; this.dragPitch = 0;
    if (this.holdT > 0) this.holdT -= dt;
    const frozen = this.mode === 'hold' && this.holdT > 0;
    if (!frozen) {
      if (this.mode === 'lock' && Math.abs(dy) < 0.001) {
        // Shift-lock: กล้องค่อย ๆ กลับไปหลังตัวละครเหมือน Roblox
        this.yawT = damp(this.yawT, player.yaw + PI, 2.2, dt);
      } else this.yawT += dy;
      this.pitchT = clamp(this.pitchT + dp, -0.55, 1.25);
    }
    this.yaw = damp(this.yaw, this.yawT, 15, dt);
    this.pitch = damp(this.pitch, this.pitchT, 15, dt);
    if (frozen) {
      vcopy(this.smooth, this.steady);
      vcopy(this.target, this.steadyTarget);
      this.shake = 0;      // ล็อกสั้น = กล้องอยู่นิ่งจริง ไม่มีสั่น
    } else {
      const pp = player.pos;
      // เป้าหมายดิบจากฟิสิกส์อาจกระโดดเมื่อข้ามขอบฐานบ้าน/พื้นลาด → กรองก่อนใช้
      const wantLook = v3(pp.x, pp.y + 1.35, pp.z);
      const kLook = 1 - Math.exp(-20 * dt), kLookY = 1 - Math.exp(-10 * dt);
      this.look.x = lerp(this.look.x, wantLook.x, kLook);
      this.look.y = lerp(this.look.y, wantLook.y, kLookY);
      this.look.z = lerp(this.look.z, wantLook.z, kLook);
      const look = this.look;
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const dx = Math.sin(this.yaw) * cp, dyv = sp, dz = Math.cos(this.yaw) * cp;
      // Ray-march ละเอียด + กรองระยะ: เดิมขั้น 0.35 ทำให้ dist กระโดดทีละ 0.35
      // เมื่อกล้องเฉียดบ้าน → อยากได้กล้องที่สั่นทุกเฟรมขณะเดิน
      let hit = this.dist;
      for (let t = 0.4; t <= this.dist; t += 0.12) {
        const x = look.x + dx * t, y = look.y + dyv * t, z = look.z + dz * t;
        if (terrainY(x, z) > y - 0.35 || this.collideAt(x, y, z)) { hit = Math.max(1.4, t - 0.35); break; }
      }
      this.distHit = hit;
      // เฟรมแรก / teleport: ตั้งตรงตำแหน่งจริงเลย ไม่ให้กล้องวิ่ง/กระตุกจากค่าเริ่มต้น
      const jump = !this.ready || Math.hypot(wantLook.x - this.look.x, wantLook.y - this.look.y,
        wantLook.z - this.look.z) > 2.5;
      if (jump) { this.ready = true; this.distSmooth = hit; vcopy(this.look, wantLook); }
      else {
        // จำกัดอัตราดึง/ดันกล้องกันกระตุกตอนเดินเฉียดมุมบ้าน
        const wanted = damp(this.distSmooth, hit, 14, dt), rate = 6 * dt;
        this.distSmooth = clamp(wanted, this.distSmooth - rate, this.distSmooth + rate);
      }
      const dist = this.distSmooth;
      const want = v3(this.look.x + dx * dist, this.look.y + dyv * dist, this.look.z + dz * dist);
      if (jump) vcopy(this.smooth, want);
      else {
        const k = 1 - Math.exp(-13 * dt);
        this.smooth.x = lerp(this.smooth.x, want.x, k);
        this.smooth.y = lerp(this.smooth.y, want.y, k);
        this.smooth.z = lerp(this.smooth.z, want.z, k);
      }
      vcopy(this.target, this.look);
    }
    if (this.shake > 0) {
      this.shakeT += dt * 42;
      const s = this.shake;
      this.pos.x = this.smooth.x + Math.sin(this.shakeT) * s;
      this.pos.y = this.smooth.y + Math.sin(this.shakeT * 1.7) * s * 0.6;
      this.pos.z = this.smooth.z + Math.cos(this.shakeT * 1.3) * s;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    } else vcopy(this.pos, this.smooth);
  }
  getVP(aspect) {
    m4perspective(this.proj, this.fov, aspect, 0.14, 1900);
    m4lookAt(this.view, this.pos, this.target, v3(0, 1, 0));
    return m4mul(this.vp, this.proj, this.view);
  }
  basis(right, up) {
    // Camera basis for billboards.
    const dx = this.target.x - this.pos.x, dy = this.target.y - this.pos.y, dz = this.target.z - this.pos.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    const fx = dx / l, fy = dy / l, fz = dz / l;
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    vset(right, rx, ry, rz);
    vset(up, ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx);
    vnorm(up, up);
  }
  kick(s) { this.shake = Math.max(this.shake, s); }
}

/* ---------------------------------------------------------------- Game -- */
class Game {
  constructor(world, R, audio) {
    this.world = world; this.R = R; this.audio = audio;
    this.state = {
      time: 17.15,        // hours 0..24 — ชั่วโมงทอง (golden hour) แต่ยังสว่างจัด
      night: 0,
      weather: 'clear',
      weatherTimer: 90,
      sunDir: v3(0.62, 0.46, 0.30), sunCol: [1.62, 0.98, 0.52],
      ambient: [0.58, 0.56, 0.52], fogCol: [0.94, 0.76, 0.58], fogDensity: 0.00004,
      skyTop: [0.38, 0.30, 0.36], skyHorizon: [1.02, 0.64, 0.34], cloud: 0.65,
      t: 0, fps: 60, quality: 1, lang: 'th', volume: 0.7, music: true,
      paused: false, started: true, dead: false, curPanel: null,
      showHints: true, shadowSize: 1024,
      golden: 0.92, dust: 0.012, dustTimer: 42, dustStorm: 0,
    };
    this.player = new Player({ x: SPAWN.x, y: terrainY(SPAWN.x, SPAWN.z), z: SPAWN.z, yaw: SPAWN.yaw });
    this.player.inventory = { herb: 1, qi_pill: 1 };
    // ---- ระบบฟิสิกส์จริงในเกม (แรงโน้มถ่วง/ชน/พื้น/raycast) ----
    const layout = world.layout || null;
    this.physics = new GamePhysics({ terrain: (x, z) => worldGround(x, z, layout), gravity: 20, substeps: 3 });
    const gs = world.groups || {};
    // บ้านเป็นวัตถุฟิสิกส์จริง: พื้นฐานหิน + ผนังชนได้ (ไม่ลอย / ไม่ทะลุ)
    for (const h of (layout && layout.village ? layout.village.houses : [])) houseColliders(this.physics, h);
    for (const t of gs.trees || []) this.physics.addObstacle(t.x, t.z, 0.35 * (t.s || 1), null, 5 * (t.s || 1));
    for (const r of gs.rocks || []) this.physics.addObstacle(r.x, r.z, 0.75 * (r.s || 1), null, 1.6 * (r.s || 1));
    for (const b of gs.bamboo || []) this.physics.addObstacle(b.x, b.z, 0.20 * (b.s || 1), null, 6);
    for (const l of gs.lanterns || []) this.physics.addObstacle(l.x, l.z, 0.24, null, 2.2);
    this.body = this.physics.addBody({ x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z,
      radius: 0.40, height: 1.75, player: true, name: 'samurai' });
    this.camera = new Camera();
    this.camera.physics = this.physics;   // กล้องชนบ้าน/ต้นไม้ผ่านระบบฟิสิกส์เดียวกับตัวละคร
    this.camera.smooth = v3(SPAWN.x, terrainY(SPAWN.x, SPAWN.z) + 4, SPAWN.z + 7);
    this.npcs = NPC_DEFS.map((d) => new NPC(d));
    this.enemies = ENEMY_DEFS.map((d) => new Enemy(d));
    this.particles = new ParticleSystem(5200);
    this.projectiles = [];
    this.damageNumbers = [];
    this.pickups = [];
    this.quests = {};
    for (const q of QUESTS) this.quests[q.id] = { active: false, done: false, progress: 0, ready: false };
    this.quests.first.active = true;
    this.dialogue = null;
    this.toasts = [];
    this.nearby = null;
    this.talkTarget = null;
    this.chests = world.groups.chests.map((c, i) => ({ ...c, opened: false, id: 'ch' + i }));
    this.ui = null; this.input = null;
    this.kills = 0;
    this.playTime = 0;
    this.autosaveT = 0;
    this.lastHitBy = null;
    // บัฟเฟอร์คำสั่งวิชาสำหรับมือถือ: กดตอนกำลังตีแล้วไม่เงียบ/ไม่หาย
    this.pendingSkill = null; this.pendingSkillT = 0;
    this.updateSky(0);
  }

  /* ---------------------------------------------------------- helpers -- */
  toast(text, kind = 'info') {
    this.toasts.push({ text, kind, t: 0, life: 3.2 });
    if (this.toasts.length > 5) this.toasts.shift();
    if (this.ui && this.ui.toast) this.ui.toast(text, kind);
  }
  play(name) { if (this.audio && this.audio.play) this.audio.play(name); }
  addDamage(x, y, z, n, crit = false) {
    this.damageNumbers.push({ x, y, z, n: Math.round(n), t: 0, life: 0.85, crit });
    if (this.damageNumbers.length > 40) this.damageNumbers.shift();
  }
  xp(v) {
    this.player.xp += v;
    const need = () => 60 + (this.player.level - 1) * 55;
    while (this.player.xp >= need()) {
      this.player.xp -= need();
      this.player.level++;
      this.player.maxHp += 12; this.player.hp = this.player.maxHp;
      this.player.maxQi += 6; this.player.qi = this.player.maxQi;
      this.player.maxStamina += 4; this.player.stamina = this.player.maxStamina;
      this.toast(`เลื่อนขั้น · ${this.player.level} ขั้น`, 'good');
      this.play('levelup');
      this.particles.burst(PK.GOLD, this.player.pos.x, this.player.pos.y + 1, this.player.pos.z, 34, { speed: 4, size: 0.13, life: 1.3 });
    }
  }

  /* ------------------------------------------------------ sky / weather - */
  updateSky(dt) {
    const s = this.state;
    s.t += dt;
    s.time = mod(s.time + dt * (1 / 260), 24);  // ช้าลงเพื่อคงแสงกลางวันไว้นาน
    const h = s.time;
    const sunAngle = ((h - 6) / 12) * PI;
    const sy = Math.sin(sunAngle);
    vset(s.sunDir, Math.cos(sunAngle) * 0.72 + 0.12, Math.max(-0.35, sy), 0.42);
    vnorm(s.sunDir, s.sunDir);
    const day = smoothstep(-0.12, 0.30, sy);
    s.night = 1 - day;
    const dawn = Math.exp(-Math.pow((h - 6.2) / 1.1, 2)) + Math.exp(-Math.pow((h - 18.0) / 1.1, 2));
    // ชั่วโมงทอง: ทั้งแคนยอนเป็นส้ม แต่ยังคงความสว่าง (แสงอาทิตย์แรงกว่าแอมเบียนต์)
    const G = s.golden;
    const warmSun = [lerp(0.36, 1.68, day) + dawn * 0.30, lerp(0.42, 1.02, day) + dawn * 0.02, lerp(0.72, 0.56, day)];
    s.sunCol = lerpColor([lerp(0.36, 1.42, day) + dawn * 0.3, lerp(0.42, 1.26, day) + dawn * 0.02, lerp(0.72, 1.02, day) - dawn * 0.10], warmSun, G);
    s.ambient = shadeColor(lerpColor([lerp(0.28, 0.52, day), lerp(0.30, 0.55, day), lerp(0.34, 0.58, day)],
      [lerp(0.30, 0.66, day), lerp(0.29, 0.58, day), lerp(0.30, 0.52, day)], G), 1.0);
    s.skyTop = lerpColor([lerp(0.035, 0.26, day), lerp(0.055, 0.44, day), lerp(0.13, 0.70, day)],
      [lerp(0.05, 0.42, day), lerp(0.06, 0.31, day), lerp(0.14, 0.38, day)], G);
    s.skyHorizon = lerpColor([lerp(0.10, 0.80, day) + dawn * 0.28, lerp(0.13, 0.85, day) + dawn * 0.05, lerp(0.24, 0.90, day) - dawn * 0.06],
      [lerp(0.14, 1.06, day), lerp(0.12, 0.66, day), lerp(0.20, 0.36, day)], G);
    // ลบหมอก: สีฟ้าสดใส ความหนาแน่นต่ำมาก (เฉพาะขอบฟ้าไกล ๆ ที่ยังจำเป็น)
    s.fogCol = lerpColor([lerp(0.40, 0.86, day), lerp(0.46, 0.88, day), lerp(0.56, 0.92, day)],
      [lerp(0.42, 0.98, day), lerp(0.40, 0.80, day), lerp(0.42, 0.64, day)], G);
    s.cloud = 0.16 + 0.06 * Math.sin(s.t * 0.013);
    if (s.weather === 'rain') { s.fogDensity = 0.00012; s.cloud = 0.55; s.fogCol = shadeColor(s.fogCol, 0.88); }
    else if (s.weather === 'snow') { s.fogDensity = 0.00010; s.cloud = 0.48; s.fogCol = lerpColor(s.fogCol, [0.88, 0.91, 0.94], 0.35); }
    else s.fogDensity = 0.00004 + s.night * 0.00002;
    // ฝุ่นเป็นอนุภาคจริงในอากาศ ไม่ใช่หมอกทึบที่บดบังภาพ (เทคนิค 18/19 คงไว้แบบเบา)
    s.dustTimer -= dt;
    if (s.dustTimer <= 0) { s.dustStorm = s.dustStorm ? 0 : 1; s.dustTimer = s.dustStorm ? 12 : 90; }
    const wantDust = s.dustStorm ? 0.075 : 0.012;
    s.dust += clamp(wantDust - s.dust, -dt * 0.06, dt * 0.06);
    s.fogDensity += s.dust * 0.00002;
  }
  updateWeather(dt) {
    const s = this.state;
    s.weatherTimer -= dt;
    if (s.weatherTimer <= 0) {
      s.weatherTimer = 80 + Math.random() * 140;
      const r = Math.random();
      const next = r < 0.16 ? 'rain' : (r < 0.28 ? 'snow' : 'clear');
      if (next !== s.weather) {
        s.weather = next; this.particles.weather = next;
        this.toast(next === 'rain' ? 'ฝนขุนเขากำลังมา' : (next === 'snow' ? 'หิมะโปรยเงียบ' : 'หมอกจางฟ้าสาง'), 'info');
        if (this.ui && this.ui.updateWeather) this.ui.updateWeather(next);
      }
    }
  }

  /* ------------------------------------------------------------ physics - */
  movePlayer(dt, input) {
    const p = this.player, cam = this.camera, ph = this.physics, b = this.body;
    if (p.dead) return;
    // ตำแหน่งที่ถูกย้ายทันที (ก้าวลม / ฟื้นคืน / โหลดเซฟ / teleport) ต้อง sync กับร่างฟิสิกส์
    if (Math.hypot(p.pos.x - b.x, p.pos.z - b.z) > 2.5 || Math.abs(p.pos.y - b.y) > 4) {
      b.x = p.pos.x; b.z = p.pos.z; b.y = Math.max(p.pos.y, ph.ground(p.pos.x, p.pos.z));
      b.vx = b.vy = b.vz = 0; b.grounded = b.y <= ph.ground(b.x, b.z) + 0.001;
    }
    // Camera-relative input basis
    let ix = 0, iz = 0;
    if (input) {
      if (input.keys['KeyW'] || input.keys['ArrowUp']) iz -= 1;
      if (input.keys['KeyS'] || input.keys['ArrowDown']) iz += 1;
      if (input.keys['KeyA'] || input.keys['ArrowLeft']) ix -= 1;
      if (input.keys['KeyD'] || input.keys['ArrowRight']) ix += 1;
      if (input.joyX || input.joyY) { ix += input.joyX; iz += input.joyY; }
    }
    const il = Math.hypot(ix, iz);
    if (il > 1) { ix /= il; iz /= il; }
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    // forward = (-sin(yaw), -cos(yaw)) in XZ when camera is behind player
    let wx = (-sy * -iz + cy * ix), wz = (-cy * -iz - sy * ix);
    // ---- วิ่งอัตโนมัติ: ดันจอย/ปุ่มเดินไปข้างหน้า = วิ่งทันที (ไม่มีปุ่มวิ่ง) ----
    // ไม่มีการสะสมเวลา / ไม่มีช่วงรอ / ไม่มีปุ่ม Q-Shift-C อีกต่อไป
    const blocked = p.state === 'meditate' || !!this.dialogue;
    const forward = iz < -0.05;           // ทิศหน้าสัมพัทธ์กับกล้อง (W / จอยดันขึ้น)
    const canRun = forward && il > 0.05 && p.stamina > 5 && !blocked;
    p.runTime = canRun ? RUN_STAGES[2].from : 0;
    const stage = runStageFor(p.runTime);
    p.runStage = canRun ? stage.id : 0;
    p.sprinting = canRun;
    p.gait = il > 0.05 ? (canRun ? ['run1', 'run2', 'run3'][stage.id - 1] : 'walk') : 'idle';
    let spd = canRun ? stage.speed : 4.7;
    if (p.state === 'attack') spd *= 0.32;
    if (p.state === 'dodge') spd = 12.5;
    if (p.state === 'hit' || p.state === 'cast' || p.state === 'skill') spd *= 0.20;
    if (blocked) { spd = 0; wx = 0; wz = 0; }
    const moving = il > 0.05 && spd > 0;
    p.moving = moving;
    if (moving) p.yaw = damp(p.yaw, Math.atan2(wx, wz), 12, dt);
    // Roblox shift-lock: ตัวละครหันตามกล้องเสมอ (แม้ยืนนิ่ง)
    if (cam.shiftLock) p.yaw = damp(p.yaw, cam.yaw + PI, 12, dt);
    // เป้าหมายความเร็วส่งเข้าระบบฟิสิกส์ (fixed substeps) ไม่ขยับ p.pos ตรง ๆ
    let vx = wx * spd, vz = wz * spd;
    if (vx && !canWalk(b.x + vx * dt, b.z)) vx = 0;
    if (vz && !canWalk(b.x, b.z + vz * dt)) vz = 0;
    // กระโดดที่กดจาก Player.jump() แปลเป็นแรงใน PhysicsWorld
    if (p.airborne && b.grounded && p.jumpV > 0) ph.jump(b, p.jumpV);
    const wasAir = !b.grounded;
    // วัดระยะจริงจากตำแหน่งก่อน/หลัง step (ไม่ใช่ความเร็วที่ถูก friction ลดทอน)
    const bx0 = b.x, bz0 = b.z;
    ph.step(dt, (body) => { body.vx = vx; body.vz = vz; });
    const ddx = b.x - bx0, ddz = b.z - bz0, travel = Math.hypot(ddx, ddz);
    p.pos.x = b.x; p.pos.y = b.y; p.pos.z = b.z;
    // ระบบ IK/FK เดินตามระยะทางจริง → ชนกำแพง/หยุดแล้วไม่เดินอยู่กับที่
    p.speedActual = travel / Math.max(dt, 1e-4);
    p.walkDistance = travel;
    p.airborne = !b.grounded; p.jumpV = b.vy;
    if (wasAir && b.grounded && b.impact > 2) {
      this.particles.burst(PK.DUST, p.pos.x, p.pos.y + 0.1, p.pos.z, 8, { speed: 1.9, size: 0.18, life: 0.5 });
    }
    if (canRun) p.stamina = Math.max(0, p.stamina - dt * stage.stamina);
    // กันตัวจมน้ำ/ลอยเกินขอบโลก (physics ยังคงเป็นคนคำนวณน้ำหนัก)
    const gy = terrainY(p.pos.x, p.pos.z);
    if (gy < WATER_LEVEL - 0.2) {
      p.pos.y = Math.max(p.pos.y, WATER_LEVEL - 0.3); b.y = p.pos.y;
      this.particles.burst(PK.SPLASH, p.pos.x, WATER_LEVEL, p.pos.z, 2, { speed: 1.5, size: 0.14, life: 0.5 });
    }
  }
  // สลับศาสตราจากแถบเปลี่ยนอาวุธ (ไม่มีปุ่มวิ่งในระบบควบคุมอีกต่อไป)
  equipWeapon(id) {
    if (!WEAPONS[id]) return false;
    this.player.weapon = id;
    this.player.tags.sword = true;
    this.toast(`สวมใส่ · ${WEAPONS[id].name}`, 'good');
    if (this.ui && this.ui.updateHUD) this.ui.updateHUD();
    return true;
  }

  /* ------------------------------------------------------------ combat -- */
  weapon() { return WEAPONS[this.player.weapon] || WEAPONS.iron_sword; }
  playerHit(key) {
    const p = this.player, w = this.weapon();
    const mult = ATK_DMG[key] || 1;
    const reach = w.reach * (key === 'heavy' ? 1.25 : 1);
    const arc = w.arc * (key === 'slash3' || key === 'heavy' ? 1.5 : 1);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    this.play(key === 'heavy' ? 'heavy' : 'slash');
    this.particles.slash(p.pos.x, p.pos.y, p.pos.z, p.yaw, { count: key === 'heavy' ? 20 : 12, col: w.col });
    this.camera.kick(key === 'heavy' ? 0.16 : 0.07);
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > reach + 0.7) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot < Math.cos(arc)) continue;
      const crit = Math.random() < 0.14 + p.combo * 0.02;
      const dmg = (w.dmg * mult + p.level * 2.2 + Math.random() * 5) * (crit ? 1.7 : 1) * (1 + (p.combo - 1) * 0.06);
      this.hitEnemy(e, dmg, crit, { x: dx / (d || 1), z: dz / (d || 1) }, key);
      hits++;
    }
    if (hits === 0 && Math.random() < 0.4) this.particles.burst(PK.DUST, p.pos.x + fx * 1.4, p.pos.y + 0.1, p.pos.z + fz * 1.4, 3, { speed: 1.2, size: 0.2, life: 0.5 });
  }
  hitEnemy(e, dmg, crit, dir, key) {
    const died = e.hurt(dmg, this.player, dir);
    this.addDamage(e.pos.x, e.pos.y + 1.9, e.pos.z, dmg, crit);
    this.particles.burst(crit ? PK.GOLD : PK.IMPACT, e.pos.x, e.pos.y + 1.1, e.pos.z, crit ? 16 : 10,
      { speed: 4.2, size: 0.09, life: 0.45, spread: 0.5 });
    this.particles.burst(PK.SPARK, e.pos.x, e.pos.y + 1.1, e.pos.z, 6, { speed: 3, size: 0.06, life: 0.4 });
    this.play(died ? 'kill' : 'hit');
    if (died) this.onKill(e);
  }
  onKill(e) {
    this.kills++;
    const st = e.st;
    this.xp(st.xp);
    this.player.coin += st.coin;
    this.player.qi = clamp(this.player.qi + 8, 0, this.player.maxQi);
    this.toast(`ปราบ ${e.name || this.enemyName(e)}  +${st.xp} ค่าประสบการณ์`, 'good');
    this.particles.burst(PK.QI, e.pos.x, e.pos.y + 1, e.pos.z, 22, { speed: 3, size: 0.14, life: 1.1 });
    this.questEvent('kill', e.type);
    if (Math.random() < 0.4) this.dropItem(e.pos.x, e.pos.z, Math.random() < 0.75 ? 'herb' : 'qi_pill');
  }
  enemyName(e) {
    return ({ bandit: 'โจรภูเขา', archer: 'โจรธนู', wolf: 'หมาป่า', shade: 'ภูตเขา', captain: 'องครักษ์ลมดำ', boss: 'ยมราชหน้าแดง' })[e.type] || 'ศัตรู';
  }
  enemyStrike(e, dist) {
    if (this.player.dead) return;
    if (e.st.ranged) {
      const dx = this.player.pos.x - e.pos.x, dz = this.player.pos.z - e.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      this.projectiles.push({ x: e.pos.x, y: e.pos.y + 1.4, z: e.pos.z,
        vx: dx / d * 17, vy: 0.6, vz: dz / d * 17, life: 2.2, dmg: e.st.dmg + e.level * 1.5, from: e });
      this.play('arrow');
    } else if (dist < e.st.range + 0.6) {
      const dmg = e.st.dmg + e.level * 1.6;
      if (this.player.hurt(dmg, e)) {
        this.play('hurt'); this.camera.kick(0.28);
        this.particles.burst(PK.IMPACT, this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z, 12, { speed: 3.5, size: 0.10, life: 0.45, col: [0.9, 0.3, 0.24] });
        this.addDamage(this.player.pos.x, this.player.pos.y + 2.1, this.player.pos.z, dmg, false);
        if (this.player.dead) this.onDeath();
      }
    }
    this.particles.slash(e.pos.x, e.pos.y, e.pos.z, e.yaw, { count: 6, col: [0.86, 0.52, 0.36] });
  }
  updateProjectiles(dt) {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 3 * dt;
      const pl = this.player;
      const d = Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z);
      if (!p.friendly && d < 0.9 && Math.abs(p.y - (pl.pos.y + 1.1)) < 1.3) {
        if (pl.hurt(p.dmg, p.from)) {
          this.play('hurt'); this.camera.kick(0.2);
          this.addDamage(pl.pos.x, pl.pos.y + 2.1, pl.pos.z, p.dmg);
          if (pl.dead) this.onDeath();
        }
        p.life = 0;
      }
      if (p.y < terrainY(p.x, p.z) || p.life <= 0) { this.projectiles.splice(i--, 1); continue; }
      if (Math.random() < 0.4) this.particles.spawn(PK.DUST, p.x, p.y, p.z, 0, 0, 0, 0.3, 0.05);
    }
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const d = this.damageNumbers[i]; d.t += dt; d.y += dt * 1.4;
      if (d.t > d.life) this.damageNumbers.splice(i--, 1);
    }
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i]; p.t += dt;
      const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z);
      if (d < 1.6) {
        this.addItem(p.item, 1); this.play('pickup');
        this.particles.burst(PK.GOLD, p.x, p.y, p.z, 10, { speed: 2.4, size: 0.1, life: 0.7 });
        this.pickups.splice(i--, 1);
      } else if (p.t > 90) this.pickups.splice(i--, 1);
    }
    for (let i = 0; i < this.toasts.length; i++) {
      this.toasts[i].t += dt;
      if (this.toasts[i].t > this.toasts[i].life) this.toasts.splice(i--, 1);
    }
  }
  dropItem(x, z, item) {
    this.pickups.push({ x, z, y: terrainY(x, z) + 0.6, item, t: 0 });
  }

  /* ------------------------------------------------------------ skills -- */
  useSkill(key) {
    const p = this.player, sk = SKILLS[key];
    if (!sk || p.skillCD[key] > 0 || p.qi < sk.qi || p.dead || this.dialogue) return false;
    if (!p.canAct() && key !== 'dash') return false;
    p.qi -= sk.qi; p.skillCD[key] = sk.cd;
    // ผสานสกิลเข้ากับแอนิเมชัน: ทุกวิชามีท่าเฉพาะของตัวเอง
    p.skillAnim = key; p.state = 'skill'; p.stateT = 0;
    this.play('skill');
    // เอฟเฟกต์เริ่มคาสต์ที่เห็นได้ชัดทุกวิชา (ไม่พึ่งพาเฉพาะ branch ด้านล่าง)
    this.particles.burst(PK.QI, p.pos.x, p.pos.y + 1.0, p.pos.z, 34,
      { speed: 6.5, size: 0.22, life: 0.85, col: [0.62, 0.94, 1.0] });
    this.particles.slash(p.pos.x, p.pos.y + 0.9, p.pos.z, p.yaw,
      { count: 16, col: [0.72, 0.96, 1.0] });
    this.camera.kick(0.12);
    // ไม่แสดงชื่อวิชากลางจอ (เสียง/อนุภาค/คูลดาวน์ยังทำงานเหมือนเดิม)
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    if (key === 'wave') {
      this.projectiles.push({ x: p.pos.x + fx * 1.2, y: p.pos.y + 1.2, z: p.pos.z + fz * 1.2,
        vx: fx * 22, vy: 0, vz: fz * 22, life: 1.1, dmg: sk.dmg + p.level * 3, from: p, friendly: true, wave: true });
      this.particles.slash(p.pos.x, p.pos.y, p.pos.z, p.yaw, { count: 18, col: [0.52, 0.92, 1.0] });
    } else if (key === 'dash') {
      for (let i = 0; i < 3; i++) {
        const nx = p.pos.x + fx * (i + 1) * 1.6, nz = p.pos.z + fz * (i + 1) * 1.6;
        if (canWalk(nx, nz)) { p.pos.x = nx; p.pos.z = nz; p.pos.y = terrainY(nx, nz); }
      }
      p.invuln = 0.4;
      this.camera.kick(0.22);
      this.particles.burst(PK.QI, p.pos.x, p.pos.y + 1, p.pos.z, 26, { speed: 5, size: 0.14, life: 0.8 });
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 3.4)
          this.hitEnemy(e, sk.dmg + p.level * 2, false, { x: fx, z: fz }, 'dash');
      }
    } else if (key === 'palm') {
      this.camera.kick(0.4);
      this.particles.burst(PK.QI, p.pos.x, p.pos.y + 0.8, p.pos.z, 40, { speed: 8, size: 0.20, life: 0.9, col: [0.60, 0.88, 1.0] });
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < 5.2) this.hitEnemy(e, sk.dmg + p.level * 3, false, { x: dx / (d || 1) * 2, z: dz / (d || 1) * 2 }, 'palm');
      }
    } else if (key === 'heal') {
      this.healT = 3.0;
      this.particles.burst(PK.QI, p.pos.x, p.pos.y + 1, p.pos.z, 24, { speed: 2, size: 0.13, life: 1.5, col: [0.52, 0.94, 0.72] });
    }
    return true;
  }

  // กันปุ่มสกิล "กดแล้วไม่มีอะไรเกิดขึ้น" ขณะตัวละครติดแอนิเมชันตี/หลบ
  bufferSkill(key) {
    if (!SKILLS[key] || this.player.dead || this.dialogue) return false;
    const p = this.player;
    this.pendingSkill = key; this.pendingSkillT = 0.90;
    this.particles.burst(PK.QI, p.pos.x, p.pos.y + 1.0, p.pos.z, 10,
      { speed: 3.2, size: 0.13, life: 0.45, col: [0.68, 0.95, 1.0] });
    return true;
  }

  /* ------------------------------------------------------------ quests -- */
  questEvent(type, arg) {
    for (const q of QUESTS) {
      const st = this.quests[q.id];
      if (!st.active || st.done) continue;
      const [o, a] = q.objective.split(':');
      if (o === type && (a === undefined || a === arg || (a === 'bandit' && (arg === 'bandit' || arg === 'archer')))) {
        st.progress = Math.min(q.target, st.progress + 1);
        this.toast(`ภารกิจ · ${q.name}  ${st.progress}/${q.target}`, 'quest');
        if (st.progress >= q.target) { st.ready = true; this.toast('ภารกิจสำเร็จ กลับไปรายงาน', 'good'); this.play('quest'); }
      } else if (o === 'have' && type === 'item') {
        st.progress = Math.min(q.target, this.player.inventory[a] || 0);
        if (st.progress >= q.target) st.ready = true;
      }
    }
    if (this.ui && this.ui.updateTracker) this.ui.updateTracker();
  }
  acceptQuest(id) {
    const q = QMAP[id], st = this.quests[id];
    if (!q || !st || st.active || st.done) return false;
    st.active = true; st.progress = 0; st.ready = false;
    this.toast(`รับภารกิจ · ${q.name}`, 'quest');
    this.play('quest');
    if (q.objective.startsWith('have:')) this.questEvent('item', q.objective.split(':')[1]);
    if (this.ui && this.ui.updateTracker) this.ui.updateTracker();
    return true;
  }
  completeQuest(id) {
    const q = QMAP[id], st = this.quests[id];
    if (!q || !st || !st.active || st.done || !st.ready) return false;
    st.done = true; st.active = false;
    if (q.reward.coin) this.player.coin += q.reward.coin;
    if (q.reward.xp) this.xp(q.reward.xp);
    if (q.reward.item) this.addItem(q.reward.item, 1);
    this.toast(`สำเร็จ · ${q.name}  +${q.reward.coin || 0} ตำลึง`, 'good');
    this.play('quest');
    if (q.next && this.quests[q.next]) this.acceptQuest(q.next);
    if (this.ui && this.ui.updateTracker) this.ui.updateTracker();
    return true;
  }
  activeQuests() { return QUESTS.filter((q) => this.quests[q.id].active); }

  /* ------------------------------------------------------- interaction -- */
  addItem(id, n = 1) {
    this.player.inventory[id] = (this.player.inventory[id] || 0) + n;
    if (id === 'wind_saber' || id === 'jade_sword' || id === 'star_blade' || WEAPONS[id]) {
      this.player.weapon = id;
      this.player.tags.sword = true;
      this.toast(`สวมใส่ · ${WEAPONS[id].name}`, 'good');
    } else {
      this.toast(`ได้รับ · ${(ITEMS[id] && ITEMS[id].name) || id} ×${n}`, 'good');
    }
    this.questEvent('item', id);
    if (this.ui && this.ui.updateInventory) this.ui.updateInventory();
  }
  useItem(id) {
    const p = this.player, inv = p.inventory;
    if (!inv[id]) return false;
    if (id === 'herb') { p.hp = Math.min(p.maxHp, p.hp + 35); this.toast('พลังชีวิต +35', 'good'); }
    else if (id === 'qi_pill') { p.qi = Math.min(p.maxQi, p.qi + 45); this.toast('ชี่ +45', 'good'); }
    else if (id === 'elixir') { p.hp = p.maxHp; this.toast('พลังชีวิตเต็ม', 'good'); }
    else return false;
    inv[id]--; if (!inv[id]) delete inv[id];
    this.play('heal');
    if (this.ui && this.ui.updateInventory) this.ui.updateInventory();
    return true;
  }
  buy(id) {
    const it = ITEMS[id] || (WEAPONS[id] ? { ...WEAPONS[id], desc: `ความเสียหาย ${WEAPONS[id].dmg}` } : null);
    if (!it || !it.price) return false;
    if (this.player.coin < it.price) { this.toast('เงินตำลึงไม่พอ', 'bad'); return false; }
    this.player.coin -= it.price;
    this.addItem(id, 1);
    this.play('coin');
    if (this.ui && this.ui.updateShop) this.ui.updateShop();
    return true;
  }
  findNearby() {
    const p = this.player;
    let best = null, bd = 3.2;
    for (const n of this.npcs) {
      const d = Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z);
      if (d < bd) { bd = d; best = { type: 'npc', obj: n, d }; }
    }
    for (const c of this.chests) {
      if (c.opened) continue;
      const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
      if (d < bd) { bd = d; best = { type: 'chest', obj: c, d }; }
    }
    return best;
  }
  interact() {
    if (this.dialogue) { this.advanceDialogue(); return; }
    const n = this.findNearby();
    if (!n) { this.toast('ไม่มีสิ่งให้กระทำใกล้ ๆ', 'info'); return; }
    if (n.type === 'chest') {
      const c = n.obj; c.opened = true;
      if (c.loot === 'coin') {
        this.player.coin += 45;
        this.toast('ได้รับ · เงินตำลึง ×45', 'good');
      } else this.addItem(c.loot, 1);
      this.particles.burst(PK.GOLD, c.x, c.y + 0.6, c.z, 22, { speed: 3, size: 0.12, life: 1.0 });
      this.play('chest');
      this.questEvent('chest', c.loot);
    } else this.talk(n.obj);
  }
  talk(npc) {
    const lines = DIALOGUE[npc.role] || ['……'];
    this.dialogue = { npc, lines: lines.slice(), idx: 0 };
    npc.talking = true;
    this.talkTarget = npc;
    this.play('talk');
    this.questEvent('talk', npc.role);
    // Offer / turn-in quests tied to this NPC.
    const q = QUESTS.find((x) => x.giver === npc.role && this.quests[x.id].active);
    this.dialogue.quest = q ? q.id : null;
    if (this.ui && this.ui.showDialogue) this.ui.showDialogue(this.dialogue);
  }
  advanceDialogue() {
    const d = this.dialogue;
    if (!d) return;
    // Handle quest turn-in / offer on finishing the lines.
    if (d.idx >= d.lines.length - 1) {
      if (d.quest && this.quests[d.quest].ready) this.completeQuest(d.quest);
      else if (d.quest && d.quest === 'first') this.acceptQuest('bandits');
      else {
        const q = QUESTS.find((x) => x.giver === d.npc.role && !this.quests[x.id].active && !this.quests[x.id].done);
        if (q && q.id !== 'first' && q.id !== 'bandits') this.acceptQuest(q.id);
      }
      this.closeDialogue();
      return;
    }
    d.idx++;
    if (this.ui && this.ui.showDialogue) this.ui.showDialogue(d);
    this.play('talk');
  }
  closeDialogue() {
    if (this.talkTarget) this.talkTarget.talking = false;
    this.talkTarget = null; this.dialogue = null;
    if (this.ui && this.ui.hideDialogue) this.ui.hideDialogue();
  }
  onDeath() {
    this.state.dead = true;
    this.play('death');
    if (this.ui && this.ui.showDeath) this.ui.showDeath();
  }
  respawn() {
    const p = this.player;
    p.dead = false; p.hp = p.maxHp; p.qi = p.maxQi; p.stamina = p.maxStamina;
    p.pos.x = SPAWN.x; p.pos.z = SPAWN.z; p.pos.y = terrainY(SPAWN.x, SPAWN.z);
    p.yaw = SPAWN.yaw; p.airborne = false; p.jumpV = 0; p.state = 'idle'; p.stateT = 0; p.invuln = 2;
    for (const k in p.skillCD) p.skillCD[k] = 0;
    p.gcd = 0; p.dodgeCD = 0; p.combo = 0; p.comboT = 0; p.attackT = 0;
    this.healT = 0;
    this.state.dead = false;
    if (this.ui && this.ui.hideDeath) this.ui.hideDeath();
    this.toast('ตื่นขึ้นที่หมู่บ้านชิงซี', 'info');
  }

  /* ---------------------------------------------------------- save/load - */
  save() {
    try {
      const p = this.player;
      const data = {
        v: 1, x: p.pos.x, z: p.pos.z, yaw: p.yaw, hp: p.hp, qi: p.qi, stamina: p.stamina,
        coin: p.coin, level: p.level, xp: p.xp, weapon: p.weapon, inventory: p.inventory,
        kills: this.kills, quests: this.quests, time: this.state.time, playTime: this.playTime,
        chests: this.chests.map((c) => c.opened), enemies: this.enemies.map((e) => (e.dead ? 1 : 0)),
        lang: this.state.lang, quality: this.state.quality, volume: this.state.volume, music: this.state.music,
      };
      localStorage.setItem('wuxia_save_v1', JSON.stringify(data));
      this.toast('บันทึกแล้ว', 'good');
      return true;
    } catch (e) { this.toast('บันทึกไม่สำเร็จ', 'bad'); return false; }
  }
  hasSave() { try { return !!localStorage.getItem('wuxia_save_v1'); } catch (e) { return false; } }
  load() {
    try {
      const raw = localStorage.getItem('wuxia_save_v1');
      if (!raw) return false;
      const d = JSON.parse(raw), p = this.player;
      // ค่าในเซฟอาจเสีย/ติดลบ/เป็น NaN: ตรวจก่อนใส่กลับเข้า player เสมอ
      const num = (v, fallback, lo = -Infinity, hi = Infinity) =>
        (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
      p.pos.x = num(d.x, SPAWN.x, -WORLD_R, WORLD_R); p.pos.z = num(d.z, SPAWN.z, -WORLD_R, WORLD_R); p.yaw = num(d.yaw, 0);
      p.pos.y = terrainY(p.pos.x, p.pos.z);
      p.level = Math.max(1, Math.floor(num(d.level, 1, 1, 999)));
      p.maxHp = 120 + (p.level - 1) * 12;
      p.maxQi = 60 + (p.level - 1) * 6;
      p.maxStamina = 100 + (p.level - 1) * 4;
      p.hp = num(d.hp, p.maxHp, 1, p.maxHp);
      p.qi = num(d.qi, p.maxQi, 0, p.maxQi);
      p.stamina = num(d.stamina, p.maxStamina, 0, p.maxStamina);
      p.coin = Math.max(0, Math.floor(num(d.coin, 80))); p.xp = Math.max(0, num(d.xp, 0));
      p.weapon = WEAPONS[d.weapon] ? d.weapon : 'iron_sword';
      p.inventory = (d.inventory && typeof d.inventory === 'object') ? d.inventory : {};
      p.dead = false; p.state = 'idle'; p.stateT = 0; p.hitFlash = 0;
      // รีเซ็ตคูลดาวน์/สถานะแอ็กชัน ไม่ให้ค้างจากก่อนโหลด
      for (const k in p.skillCD) p.skillCD[k] = 0;
      p.gcd = 0; p.dodgeCD = 0; p.combo = 0; p.comboT = 0; p.attackT = 0;
      p.airborne = false; p.jumpV = 0; p.invuln = 0.6;
      this.healT = 0; this.dialogue = null; this.state.dead = false;
      if (this.ui && this.ui.hideDeath) this.ui.hideDeath();
      this.kills = Math.max(0, Math.floor(num(d.kills, 0)));
      if (d.quests) for (const id in d.quests) if (this.quests[id]) Object.assign(this.quests[id], d.quests[id]);
      this.state.time = num(d.time, 11.0, 0, 24); this.playTime = Math.max(0, num(d.playTime, 0));
      if (d.chests) d.chests.forEach((o, i) => { if (this.chests[i]) this.chests[i].opened = !!o; });
      if (d.enemies) d.enemies.forEach((o, i) => { if (this.enemies[i]) { this.enemies[i].dead = !!o; this.enemies[i].state = o ? 'dead' : 'idle'; } });
      if (d.lang) this.state.lang = d.lang;
      this.camera.smooth = v3(p.pos.x, p.pos.y + 4, p.pos.z + 7);
      this.toast('โหลดสำเร็จ', 'good');
      this.updateSky(0);
      if (this.ui && this.ui.updateAll) this.ui.updateAll();
      return true;
    } catch (e) { this.toast('โหลดไม่สำเร็จ', 'bad'); return false; }
  }

  /* ------------------------------------------------------------ update -- */
  update(dt) {
    dt = clamp(dt, 0, 0.05);
    if (!this.state.started || this.state.paused) return;
    const p = this.player;
    this.playTime += dt;
    this.updateSky(dt);
    this.updateWeather(dt);
    this.camera.update(dt, p, this.input);
    this.movePlayer(dt, this.input);
    p.update(dt, this);
    if (this.pendingSkill) {
      this.pendingSkillT -= dt;
      if (p.canAct() || this.pendingSkill === 'dash') {
        const k = this.pendingSkill; this.pendingSkill = null; this.useSkill(k);
      } else if (this.pendingSkillT <= 0) this.pendingSkill = null;
    }
    if (this.healT > 0) {
      this.healT -= dt;
      p.hp = Math.min(p.maxHp, p.hp + dt * 12);
      if (this.healT <= 0 && p.state === 'meditate') p.state = 'idle';
    }
    for (const n of this.npcs) n.update(dt, this);
    // Only update enemies within a reasonable radius (open-world LOD).
    for (const e of this.enemies) {
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (e.dead && d < 90) { e.tickCommon(dt); sampleAnim(e, 'dead', e.stateT, 1); continue; }
      if (d > 110) continue;
      e.update(dt, this);
    }
    // Friendly wave projectile hits enemies.
    for (const pr of this.projectiles) {
      if (!pr.friendly) continue;
      for (const e of this.enemies) {
        if (e.dead || pr.life <= 0) continue;
        if (Math.hypot(pr.x - e.pos.x, pr.z - e.pos.z) < 1.4 && Math.abs(pr.y - e.pos.y - 1) < 1.6) {
          this.hitEnemy(e, pr.dmg, false, { x: pr.vx / 22, z: pr.vz / 22 }, 'wave');
          pr.life = 0;
          this.particles.burst(PK.QI, pr.x, pr.y, pr.z, 14, { speed: 4, size: 0.13, life: 0.6 });
        }
      }
    }
    this.updateProjectiles(dt);
    this.particles.update(dt, this);
    this.nearby = this.findNearby();
    this.autosaveT += dt;
    if (this.autosaveT > 60) { this.autosaveT = 0; this.save(); }
    if (this.ui && this.ui.update) this.ui.update(dt);
  }
}
