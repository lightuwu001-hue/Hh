/* ============================================================================
 * 50_particles.js — pooled particle system, procedural emitters & weather.
 * Browser-friendly but DOM-free (pure JS, no gl calls).
 * ==========================================================================*/
'use strict';

const PK = {
  PETAL: 0, LEAF: 1, SPARK: 2, SLASH: 3, DUST: 4, SMOKE: 5, FIRE: 6,
  FIREFLY: 7, RAIN: 8, SNOW: 9, SPLASH: 10, QI: 11, GOLD: 12, IMPACT: 13,
  DEBRIS: 14, EMBER: 15,
};

// kind -> [mode, additive, base colour, drag, gravity, spin]
const PK_INFO = [
  [2, false, [0.92, 0.66, 0.74], 0.55, -0.35, 1.4],   // petal
  [2, false, [0.48, 0.56, 0.28], 0.6, -0.5, 1.1],    // leaf
  [3, true, [1.0, 0.78, 0.36], 1.6, -3.0, 5],        // spark
  [1, true, [0.72, 0.90, 1.0], 2.4, 0, 0],           // slash streak
  [0, false, [0.66, 0.62, 0.54], 2.2, -0.4, 0],      // dust
  [0, false, [0.30, 0.30, 0.32], 1.1, 0.35, 0.3],    // smoke
  [0, true, [1.0, 0.54, 0.18], 1.4, 1.3, 0],         // fire
  [0, true, [0.92, 0.92, 0.48], 0.4, 0.02, 0],       // firefly
  [1, false, [0.66, 0.76, 0.84], 0.0, -24, 0],       // rain
  [0, false, [0.92, 0.95, 0.98], 0.25, -0.6, 0.6],   // snow
  [0, false, [0.62, 0.80, 0.86], 2.0, -3.2, 0],      // splash
  [0, true, [0.42, 0.86, 0.92], 1.1, 0.15, 1.0],     // qi
  [3, true, [1.0, 0.84, 0.38], 1.6, -1.2, 3],        // gold
  [3, true, [1.0, 0.92, 0.74], 2.6, -1.0, 4],        // impact
  [2, false, [0.48, 0.36, 0.26], 0.55, -9.0, 7],     // flying debris (ชิ้นหินปลิว)
  [3, true, [1.0, 0.32, 0.08], 1.1, 1.9, 2],        // ถ่านไฟลอย (ember)
];

class ParticleSystem {
  constructor(max = 3600) {
    this.max = max;
    this.n = 0;
    this.x = new Float32Array(max); this.y = new Float32Array(max); this.z = new Float32Array(max);
    this.vx = new Float32Array(max); this.vy = new Float32Array(max); this.vz = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max); this.rot = new Float32Array(max); this.spin = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.cr = new Float32Array(max); this.cg = new Float32Array(max); this.cb = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.emitAcc = 0; this.weatherAcc = 0;
    this.weather = 'clear'; this.weatherT = 0;
    this.windPhase = 0;
    this.gather = { add: null, alpha: null, rain: null };
  }
  // Swap-remove keeps the active particles packed at the front.
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (const a of [this.x,this.y,this.z,this.vx,this.vy,this.vz,this.life,this.maxLife,this.size,
      this.rot,this.spin,this.kind,this.cr,this.cg,this.cb,this.alpha,this.seed]) a[i] = a[j];
  }
  spawn(kind, x, y, z, vx, vy, vz, life, size, col, rot = 0) {
    if (this.n >= this.max) return -1;
    const i = this.n++;
    const info = PK_INFO[kind];
    this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size; this.rot[i] = rot; this.spin[i] = (Math.random() - 0.5) * info[5];
    this.kind[i] = kind;
    const c = col || info[2];
    this.cr[i] = c[0]; this.cg[i] = c[1]; this.cb[i] = c[2];
    this.alpha[i] = 1;
    this.seed[i] = Math.random() * 100;
    return i;
  }
  burst(kind, x, y, z, count = 12, opts = {}) {
    const info = PK_INFO[kind];
    const spd = opts.speed || 3.0;
    const col = opts.col || info[2];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, p = (Math.random() - 0.2) * PI * 0.5;
      const s = spd * (0.35 + Math.random() * 0.9);
      this.spawn(kind, x + (Math.random() - 0.5) * (opts.spread || 0.3),
        y + (Math.random() - 0.5) * (opts.spread || 0.3),
        z + (Math.random() - 0.5) * (opts.spread || 0.3),
        Math.cos(a) * Math.cos(p) * s, Math.sin(p) * s + (opts.up || 0), Math.sin(a) * Math.cos(p) * s,
        (opts.life || 0.9) * (0.6 + Math.random() * 0.8),
        (opts.size || 0.16) * (0.6 + Math.random() * 0.9), col, Math.random() * TAU);
    }
  }
  // Directional crescent of slash streaks for combat feedback.
  slash(x, y, z, yaw, opts = {}) {
    const n = opts.count || 12;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1) - 0.5) * 2;
      const a = yaw + t * 0.9;
      const s = 6 + Math.random() * 5;
      const idx = this.spawn(PK.SLASH, x + Math.sin(a) * 0.7, y + 0.9 + t * 0.35, z + Math.cos(a) * 0.7,
        Math.sin(a) * s, 0.6 + t * 1.3, Math.cos(a) * s,
        0.22 + Math.random() * 0.16, 0.30 + Math.random() * 0.25, opts.col || [0.78, 0.92, 1.0], a + PI / 2);
      if (idx >= 0) this.spin[idx] = 0;
    }
  }

  update(dt, game) {
    dt = Math.min(dt, 0.05);
    this.windPhase += dt;
    const cam = game ? game.player.pos : v3();
    const windX = Math.sin(this.windPhase * 0.27) * 0.7 + 0.35;
    const windZ = Math.cos(this.windPhase * 0.19) * 0.5;
    for (let i = 0; i < this.n; i++) {
      const k = this.kind[i], info = PK_INFO[k];
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); i--; continue; }
      const drag = Math.exp(-info[3] * dt);
      this.vx[i] *= drag; this.vy[i] *= drag; this.vz[i] *= drag;
      this.vy[i] += info[4] * dt;
      if (k === PK.PETAL || k === PK.LEAF || k === PK.SNOW || k === PK.FIREFLY) {
        this.vx[i] += (windX + Math.sin(this.seed[i] + this.windPhase * 2) * 0.35) * dt;
        this.vz[i] += (windZ + Math.cos(this.seed[i] * 1.3 + this.windPhase * 1.7) * 0.3) * dt;
      }
      if (k === PK.RAIN) { this.vx[i] = windX * 1.8; this.vz[i] = windZ * 1.8; this.vy[i] = -24; }
      if (k === PK.DEBRIS) { this.vx[i] += windX * 3.4 * dt; this.vz[i] += windZ * 3.4 * dt; }
      if (k === PK.DEBRIS && this.y[i] < terrainY(this.x[i], this.z[i]) + 0.12) {
        this.vy[i] *= -0.28; this.vx[i] *= 0.6; this.vz[i] *= 0.6;
        this.y[i] = terrainY(this.x[i], this.z[i]) + 0.12;
      }
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this.rot[i] += this.spin[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = k === PK.SLASH ? Math.sin(t * PI) : (k === PK.FIRE || k === PK.SMOKE ? t * t : clamp01(t * 1.8));
      if (k === PK.FIREFLY) this.alpha[i] *= 0.55 + 0.45 * Math.sin(this.windPhase * 3 + this.seed[i]);
      // Ground collision for snow/petals: settle and fade.
      if ((k === PK.SNOW || k === PK.PETAL) && this.y[i] < terrainY(this.x[i], this.z[i]) + 0.1) {
        this.vx[i] *= 0.2; this.vz[i] *= 0.2; this.vy[i] = 0;
        this.y[i] = terrainY(this.x[i], this.z[i]) + 0.1;
        this.life[i] = Math.min(this.life[i], 0.5);
      }
    }
    this.emitters(dt, game, cam);
  }

  emitters(dt, game, cam) {
    this.emitAcc += dt;
    const step = 0.075;
    while (this.emitAcc >= step) {
      this.emitAcc -= step;
      // Ambient petals / leaves near the camera.
      if (this.n < this.max * 0.82) {
        for (let j = 0; j < 2; j++) {
          const x = cam.x + (Math.random() - 0.5) * 70, z = cam.z + (Math.random() - 0.5) * 70;
          const y = terrainY(x, z);
          if (y < WATER_LEVEL + 2) continue;
          const night = game ? game.state.night : 0;
          if (night > 0.55 && Math.random() < 0.55) {
            this.spawn(PK.FIREFLY, x, y + 0.6 + Math.random() * 2.4, z, 0, 0.05, 0,
              3 + Math.random() * 3, 0.055 + Math.random() * 0.05);
          } else if (Math.random() < 0.7) {
            this.spawn(Math.random() < 0.75 ? PK.PETAL : PK.LEAF, x, y + 4 + Math.random() * 9, z,
              (Math.random() - 0.5) * 1.2, -0.4, (Math.random() - 0.5) * 1.2,
              5 + Math.random() * 5, 0.10 + Math.random() * 0.09);
          }
        }
      }
      // Torch and lantern flames (world-defined emitters).
      if (game && game.world && game.world.groups) {
        const L = game.world.groups;
        for (const l of L.lanterns) {
          const d = Math.hypot(l.x - cam.x, l.z - cam.z);
          if (d > 90 || Math.random() > 0.35) continue;
          const i = this.spawn(PK.FIRE, l.x + (Math.random() - 0.5) * 0.25, l.y + 2.85 * l.s, l.z + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.7, (Math.random() - 0.5) * 0.3,
            0.45 + Math.random() * 0.4, 0.16 + Math.random() * 0.12);
          if (i >= 0 && Math.random() < 0.3) this.spawn(PK.SMOKE, l.x, l.y + 3.2, l.z, 0, 0.6, 0, 1.2, 0.25, [0.24, 0.24, 0.26]);
        }
      }
      // Fire / sparks / flying debris: ไฟจากคบเพลิง ประกายจากเตา เศษหินในพายุฝุ่น
      const storm = game ? game.state.dust : 0;
      if (storm > 0.28 && this.n < this.max * 0.94) {
        for (let j = 0; j < 3; j++) {
          const x = cam.x + (Math.random() - 0.5) * 34, z = cam.z + (Math.random() - 0.5) * 34;
          const y = terrainY(x, z) + 1 + Math.random() * 7;
          this.spawn(PK.DEBRIS, x, y, z, (Math.random() - 0.5) * 5 + 3, 1 + Math.random() * 3,
            (Math.random() - 0.5) * 5, 1.4 + Math.random() * 1.3, 0.10 + Math.random() * 0.16);
          if (Math.random() < 0.32) this.spawn(PK.EMBER, x, y, z, 1 + Math.random() * 2,
            0.6 + Math.random(), (Math.random() - 0.5) * 2, 0.8, 0.07);
        }
      }
      // Forge sparks.
      if (game && Math.random() < 0.22) {
        const d = Math.hypot(FORGE.x - cam.x, FORGE.z - cam.z);
        if (d < 60) this.burst(PK.SPARK, FORGE.x - 1, terrainY(FORGE.x, FORGE.z) + 1.3, FORGE.z, 3, { speed: 2.2, life: 0.6, size: 0.06 });
      }
    }
    // Weather emission follows camera, so any location has weather.
    this.weatherAcc += dt;
    const wstep = 0.045;
    while (this.weatherAcc >= wstep) {
      this.weatherAcc -= wstep;
      if (this.weather === 'rain' && this.n < this.max * 0.95) {
        for (let i = 0; i < 3; i++) {
          const x = cam.x + (Math.random() - 0.5) * 46, z = cam.z + (Math.random() - 0.5) * 46;
          this.spawn(PK.RAIN, x, cam.y + 14 + Math.random() * 8, z, 0, -24, 0, 0.65, 0.10 + Math.random() * 0.07);
        }
      } else if (this.weather === 'snow' && this.n < this.max * 0.95) {
        for (let i = 0; i < 2; i++) {
          const x = cam.x + (Math.random() - 0.5) * 60, z = cam.z + (Math.random() - 0.5) * 60;
          this.spawn(PK.SNOW, x, cam.y + 12 + Math.random() * 10, z,
            (Math.random() - 0.5) * 0.6, -0.8, (Math.random() - 0.5) * 0.6, 7 + Math.random() * 4, 0.07 + Math.random() * 0.09);
        }
      }
    }
  }

  // Render into three PBatches: additive, alpha, rain/snow.
  render(bAdd, bAlpha, bRain) {
    bAdd.reset(); bAlpha.reset(); bRain.reset();
    for (let i = 0; i < this.n; i++) {
      const k = this.kind[i], info = PK_INFO[k];
      const b = k === PK.RAIN ? bRain : (info[1] ? bAdd : bAlpha);
      let size = this.size[i];
      if (k === PK.SLASH) size *= 1.0 + (1 - this.life[i] / this.maxLife[i]) * 0.7;
      if (k === PK.FIRE) size *= 0.55 + 0.45 * (this.life[i] / this.maxLife[i]);
      b.add(this.x[i], this.y[i], this.z[i], size, this.rot[i], this.alpha[i], info[0],
        [this.cr[i], this.cg[i], this.cb[i]]);
    }
  }
}
