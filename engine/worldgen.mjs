/* ============================================================================
 * worldgen.mjs — พิมพ์เขียวสร้างโลกแบบกำหนดได้ซ้ำ (deterministic)
 * ไม่ขึ้นกับ DOM: ใช้วางผัง heightfield → biome → instance → LOD → batch
 * ==========================================================================*/
'use strict';
import { mulberry32, clamp, lerp, smoothstep } from './core.mjs';

export function buildWorldPlan(opts = {}) {
  const seed = opts.seed === undefined ? 20240229 : opts.seed;
  const radius = opts.radius || 700, step = opts.step || 4;
  const rnd = mulberry32(seed);
  const n = Math.round(radius * 2 / step);
  const tiles = [], instances = [], lods = [];
  for (let k = 0; k <= n; k += 16) for (let j = 0; j <= n; j += 16) {
    const x = -radius + j * step, z = -radius + k * step;
    const h = smoothstep(-1, 1, Math.sin(x * 0.004) * 0.5 + Math.cos(z * 0.005) * 0.5) * 70;
    const b = h > 45 ? 'rock' : (h > 12 ? 'forest' : 'sand');
    tiles.push({ x, z, h, biome: b });
  }
  for (let i = 0; i < (opts.instances || 2600); i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
    instances.push({ x: Math.cos(a) * r, z: Math.sin(a) * r,
      kind: (rnd() * 5) | 0, scale: lerp(0.72, 1.47, rnd()), rot: rnd() * Math.PI * 2 });
  }
  for (const [band, dist, tris] of [['near', 85, 2640], ['mid', 190, 750], ['far', 400, 220]])
    lods.push({ band, dist, tris });
  return {
    seed, radius, step, triangles: n * n * 2,
    biomeTiles: tiles.length, instances: instances.length,
    biomes: [...new Set(tiles.map((t) => t.biome))],
    lods, sample: { tiles: tiles.slice(0, 4), instances: instances.slice(0, 3) },
    digest: Math.floor(rnd() * 4294967295),
  };
}

/** ยืนยันว่า seed เดียวกันให้โลกเดียวกันเสมอ (กันบั๊กสุ่มเพี้ยนในเซฟ/โหลด) */
export function deterministic(opts, runs = 3) {
  const base = buildWorldPlan(opts);
  for (let i = 1; i < runs; i++) {
    const p = buildWorldPlan(opts);
    if (p.digest !== base.digest || p.triangles !== base.triangles || p.instances !== base.instances) return false;
  }
  return true;
}
