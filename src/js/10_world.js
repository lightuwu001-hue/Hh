/* ============================================================================
 * 10_world.js — procedural landscape: heightfield, biomes, rivers, paths,
 * villages, landmarks and navigation. Pure module (runs in Node too).
 * ==========================================================================*/
'use strict';

const SEED = 20240229;
const WORLD_R = 620;          // playable radius
const TERRAIN_R = 700;        // terrain mesh radius
const WATER_LEVEL = -4.6;
const GRID = 2.6;             // heightfield sampling resolution

// Landmark coordinates — deliberately placed on flat, reachable ground.
const VILLAGE = { x: 0, z: 0, r: 44 };
const SPAWN = { x: 0, z: 46, yaw: 0 };   // yaw 0 => faces -Z (toward village)
const CAMP = { x: 268, z: 210 };
const SHRINE = { x: 185, z: -215 };
const LAKE = { x: 0, z: -320, r: 108 };
const BAMBOO = { x: 215, z: 95 };
const GATE = { x: 0, z: 33 };
const FORGE = { x: -25, z: 7 };
const FALLS = { x: 49.3, z: -498 };

const BIOME = {
  WATER: 0, SAND: 1, GRASS: 2, FOREST: 3, ROCK: 4, SNOW: 5,
  PAVING: 6, BAMBOO: 7, CLIFF: 8,
};

const COL = {
  deepWater: [0.055, 0.13, 0.17],
  water: [0.12, 0.27, 0.30],
  sand: [0.58, 0.53, 0.40],
  wetSand: [0.42, 0.39, 0.30],
  grass: [0.27, 0.36, 0.20],
  grassDry: [0.42, 0.44, 0.24],
  forest: [0.16, 0.28, 0.17],
  bamboo: [0.30, 0.43, 0.23],
  rock: [0.36, 0.36, 0.36],
  rockWarm: [0.42, 0.38, 0.34],
  cliff: [0.29, 0.30, 0.31],
  snow: [0.86, 0.88, 0.88],
  paving: [0.47, 0.45, 0.41],
  path: [0.50, 0.43, 0.32],
  mud: [0.33, 0.28, 0.22],
};

// A hand-authored network of spline-ish polylines: roads and the river.
const PATHS = [
  // village -> south gate -> lake -> waterfall
  [[0, 8], [-4, 30], [0, 62], [-14, 96], [-28, 132], [-18, 176], [-34, 220], [-18, 262], [-6, 300], [24, 340], [FALLS.x, -470], [FALLS.x, FALLS.z + 18]],
  // village -> east bamboo -> bandit camp
  [[6, 4], [42, 12], [80, 30], [126, 52], [170, 80], [215, 95], [236, 140], [258, 178], [CAMP.x, CAMP.z]],
  // village -> shrine
  [[4, -6], [34, -38], [70, -76], [104, -118], [140, -166], [SHRINE.x, SHRINE.z]],
  // shrine -> lake
  [[178, -206], [140, -236], [96, -262], [58, -286], [28, -304]],
  // village -> west forge/hill loop
  [[-6, 2], [-42, -10], [-82, -30], [-120, -20], [-150, 24], [-166, 70], [-140, 108], [-96, 120], [-56, 96], [-20, 60]],
  // camp -> north ridge
  [[270, 204], [298, 160], [320, 110], [300, 58], [258, 26], [200, 12]],
];
const PATH_W = [10, 9, 8, 7, 8, 7];

// River centre-line parameterised by z; gentle meander + waterfall at the south.
const RIVER_Z0 = -498;
function riverX(z) {
  const b = RIVER_Z0;
  return FALLS.x + 26 * (Math.sin(z * 0.0062 + 1.1) - Math.sin(b * 0.0062 + 1.1))
    + 11 * (Math.sin(z * 0.019 - 0.4) - Math.sin(b * 0.019 - 0.4));
}
const RIVER_W = 17;

function distPath(px, pz, path) {
  let best = 1e9, bestT = 0, bestI = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const d = distToSegment(px, pz, a[0], a[1], b[0], b[1]);
    if (d < best) { best = d; bestI = i; const dx = b[0] - a[0], dz = b[1] - a[1]; bestT = clamp01(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)); }
  }
  return { d: best, t: bestT, i: bestI };
}
function pathDistance(x, z) {
  let best = 1e9, idx = -1;
  for (let i = 0; i < PATHS.length; i++) {
    const d = distPath(x, z, PATHS[i]).d;
    if (d < best) { best = d; idx = i; }
  }
  return { d: best, idx };
}

/* ---------------------------------------------------------- Heightfield -- */
// Base terrain: broad rolling valleys in the middle, ridges on the perimeter.
function baseHeight(x, z) {
  const r = Math.hypot(x, z);
  const nx = x * 0.00155, nz = z * 0.00155;
  let h = 6.0 * warpFbm(nx, nz, 5, 0.85);
  h += 13.0 * (NOISE.fbm(nx * 2.1 + 11.3, nz * 2.1 - 7.8, 4) + 0.16);
  const ridge = NOISE.ridged(nx * 1.35 - 4.1, nz * 1.35 + 2.7, 5);
  h += 20.0 * Math.pow(clamp01(ridge - 0.42), 1.7);
  // Perimeter mountains — keeps the player inside a bowl-shaped open world.
  const rim = smoothstep(360, 690, r);
  h += rim * rim * (58 + 30 * NOISE.fbm(nx * 3.4, nz * 3.4, 3));
  // A few signature peaks.
  const peaks = [[-390, -300, 74, 130], [430, -330, 66, 150], [-430, 300, 68, 145], [380, 400, 60, 140]];
  for (const p of peaks) {
    const d = Math.hypot(x - p[0], z - p[1]);
    h += p[2] * Math.exp(-(d * d) / (2 * p[3] * p[3]));
  }
  return h;
}

// Flattened pads around hand-placed structures.
const PADS = [
  { x: VILLAGE.x, z: VILLAGE.z, r: VILLAGE.r, h: 13.2, feather: 24 },
  { x: CAMP.x, z: CAMP.z, r: 32, h: 22.4, feather: 20 },
  { x: SHRINE.x, z: SHRINE.z, r: 34, h: 28.4, feather: 24 },
  { x: BAMBOO.x, z: BAMBOO.z, r: 30, h: 19.5, feather: 18 },
  { x: 0, z: 46, r: 20, h: 13.0, feather: 16 },
  { x: FALLS.x, z: -470, r: 30, h: 8.0, feather: 30 },
];
function padInfluence(x, z) {
  let h = 0, w = 0;
  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z);
    const k = 1 - smoothstep(p.r, p.r + p.feather, d);
    if (k > 0) { h += p.h * k; w = Math.max(w, k); }
  }
  return { h, w };
}

function rawHeight(x, z) {
  let h = baseHeight(x, z);
  const pad = padInfluence(x, z);
  h = lerp(h, pad.h, pad.w * 0.96);
  // Lake basin in the south-west of centre.
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  const lk = 1 - smoothstep(LAKE.r - 26, LAKE.r + 42, dl);
  h = lerp(h, -9.5 - 2.5 * Math.cos(dl * 0.03), lk * 0.93);
  // River carve along x = riverX(z), from lake down to the falls.
  if (z < -250 && z > -525) {
    const d = Math.abs(x - riverX(z));
    const k = 1 - smoothstep(RIVER_W - 5, RIVER_W + 13, d);
    const target = -6.0 - (z < -430 ? (-430 - z) * 0.035 : 0);
    h = lerp(h, Math.min(h, target), k * 0.9);
  }
  // Flatten road corridors (after the pads, before detail).
  const pd = pathDistance(x, z);
  if (pd.idx >= 0) {
    const w = PATH_W[pd.idx];
    const k = 1 - smoothstep(w, w + 9, pd.d);
    h = lerp(h, h - Math.min(4.2, h * 0.12), k);
  }
  // Micro detail (kept small so collision and visuals agree).
  h += 1.35 * NOISE.fbm(x * 0.016, z * 0.016, 3);
  h += 0.95 * NOISE.fbm(x * 0.062, z * 0.062, 4);   // FBM ความขรุขระ
  h += 0.32 * NOISE.fbm(x * 0.21, z * 0.21, 3);
  h += 0.45 * NOISE.n(x * 0.075, z * 0.075);
  return h;
}

// Cached heightfield sampler used everywhere (render, collision, scatter).
class HeightField {
  constructor() { this.cache = new Map(); }
  at(x, z) {
    const gx = Math.round(x / GRID), gz = Math.round(z / GRID);
    const key = gx * 8192 + gz;
    let v = this.cache.get(key);
    if (v === undefined) {
      v = rawHeight(gx * GRID, gz * GRID);
      this.cache.set(key, v);
    }
    return v;
  }
  // Bilinear/continuous height at any point.
  y(x, z) {
    const fx = x / GRID, fz = z / GRID;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = smoothstep(0, 1, fx - ix), tz = smoothstep(0, 1, fz - iz);
    const a = this.at(ix * GRID, iz * GRID), b = this.at((ix + 1) * GRID, iz * GRID);
    const c = this.at(ix * GRID, (iz + 1) * GRID), d = this.at((ix + 1) * GRID, (iz + 1) * GRID);
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }
  normal(o, x, z, e = 1.2) {
    const hL = this.y(x - e, z), hR = this.y(x + e, z), hD = this.y(x, z - e), hU = this.y(x, z + e);
    o.x = hL - hR; o.y = 2 * e; o.z = hD - hU;
    return vnorm(o, o);
  }
  slope(x, z) {
    const n = this.normal(v3(), x, z, 2.0);
    return 1 - clamp01(n.y);
  }
}
const HF = new HeightField();
function terrainY(x, z) { return HF.y(x, z); }
function terrainNormal(o, x, z) { return HF.normal(o, x, z); }

/* --------------------------------------------------------------- Biomes -- */
function biomeAt(x, z, h) {
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (h < WATER_LEVEL + 0.9 || dl < LAKE.r - 8) return BIOME.WATER;
  const n = terrainNormal(v3(), x, z, 2.4);
  const steep = 1 - clamp01(n.y);
  if (steep > 0.55 && h > 22) return BIOME.CLIFF;
  if (aabb2(x, z, -VILLAGE.r, -VILLAGE.r, VILLAGE.r, VILLAGE.r) && Math.hypot(x, z) < 24) return BIOME.PAVING;
  if (Math.hypot(x - SHRINE.x, z - SHRINE.z) < 22) return BIOME.PAVING;
  if (Math.hypot(x - CAMP.x, z - CAMP.z) < 14) return BIOME.PAVING;
  if (Math.hypot(x - BAMBOO.x, z - BAMBOO.z) < 30) return BIOME.BAMBOO;
  const pd = pathDistance(x, z);
  if (pd.idx >= 0 && pd.d < PATH_W[pd.idx] * 0.62) return BIOME.PAVING;
  if (h > 66) return BIOME.SNOW;
  if (h > 43) return BIOME.ROCK;
  if (h < WATER_LEVEL + 3.2) return BIOME.SAND;
  const f = NOISE.fbm(x * 0.0045 + 30, z * 0.0045 - 12, 3);
  if (f > 0.14 && h < 45) return BIOME.FOREST;
  return BIOME.GRASS;
}
function biomeColor(x, z, h, b) {
  const n = NOISE.fbm(x * 0.035, z * 0.035, 3);
  const dry = clamp01(NOISE.fbm(x * 0.002 + 8, z * 0.002 + 4, 2) * 0.5 + 0.5);
  let c;
  switch (b) {
    case BIOME.WATER: c = mixPalette([[0, COL.deepWater], [1, COL.water]], clamp01((h + 12) / 16)); break;
    case BIOME.SAND: c = lerpColor(COL.wetSand, COL.sand, clamp01((h - WATER_LEVEL) / 4) * 0.7 + 0.3); break;
    case BIOME.GRASS: c = lerpColor(COL.grass, COL.grassDry, dry * 0.75); break;
    case BIOME.FOREST: c = COL.forest.slice(); break;
    case BIOME.ROCK: c = lerpColor(COL.rockWarm, COL.rock, clamp01((h - 43) / 30)); break;
    case BIOME.CLIFF: c = COL.cliff.slice(); break;
    case BIOME.SNOW: c = lerpColor(COL.rock, COL.snow, clamp01((h - 66) / 22)); break;
    case BIOME.PAVING: c = lerpColor(COL.paving, COL.path, dry * 0.6); break;
    case BIOME.BAMBOO: c = COL.bamboo.slice(); break;
    default: c = COL.grass.slice();
  }
  const v = 0.88 + n * 0.26;
  return [c[0] * v, c[1] * v, c[2] * v];
}
function isWater(x, z) { return terrainY(x, z) < WATER_LEVEL; }
function isRoad(x, z) { const p = pathDistance(x, z); return p.idx >= 0 && p.d < PATH_W[p.idx] * 0.8; }
function isFlatPad(x, z) { for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < p.r) return true; return false; }
function canWalk(x, z) {
  if (Math.hypot(x, z) > WORLD_R) return false;
  const h = terrainY(x, z);
  if (h < WATER_LEVEL + 0.35) return false;
  if (terrainNormal(v3(), x, z).y < 0.52) return false;
  return true;
}

/* ---------------------------------------------------------- Scatter ---- */
// Deterministic blue-noise-ish scatter over a disc, filtered by a callback.
function scatter(seed, radius, count, filter, minDist = 0) {
  const rnd = mulberry32(seed);
  const out = [];
  const cell = minDist > 0 ? Math.max(1, Math.floor(radius * 2 / minDist)) : 0;
  const grid = cell ? new Map() : null;
  let tries = 0;
  while (out.length < count && tries < count * 24) {
    tries++;
    const a = rnd() * TAU, r = Math.sqrt(rnd()) * radius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (grid) {
      const cx = Math.floor(x / minDist), cz = Math.floor(z / minDist);
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1; j++) {
        const k = (cx + i) * 8192 + (cz + j);
        const arr = grid.get(k);
        if (arr) for (const p of arr) if ((p.x - x) ** 2 + (p.z - z) ** 2 < minDist * minDist) { ok = false; break; }
      }
      if (!ok) continue;
      const k = cx * 8192 + cz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push({ x, z });
    }
    if (filter && !filter(x, z, rnd, out.length)) continue;
    out.push({ x, z, r: rnd(), s: rnd(), h: terrainY(x, z), b: biomeAt(x, z, terrainY(x, z)) });
  }
  return out;
}

/* --------------------------------------------------- Structures/layout -- */
// Village layout: houses, walls, lanterns, props; all deterministic.
// ------------------------------------------------------- house physics --
// Sample the terrain under the *whole* rotated footprint, not just the centre:
// the old centre-only height made houses on slopes hang in mid-air.
function houseFoundation(h) {
  const scale = Math.max(h.w / 7, h.d / 6) * 0.98;
  const halfW = 3.8 * scale, halfD = 3.3 * scale;
  const c = Math.cos(h.rot), sn = Math.sin(h.rot);
  let low = Infinity, high = -Infinity;
  for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
    for (const [a, b] of [[ix * halfW, iz * halfD], [ix * halfW * 0.5, iz * halfD]]) {
      const wx = h.x + (a * c - b * sn), wz = h.z + (a * sn + b * c);
      const ty = terrainY(wx, wz);
      low = Math.min(low, ty); high = Math.max(high, ty);
    }
  }
  return { low, high, halfW, halfD, scale };
}
// Rotated-rectangle test used by the physics ground sampler.
function insideHouse(h, x, z) {
  const dx = x - h.x, dz = z - h.z, c = Math.cos(h.rot), sn = Math.sin(h.rot);
  const lx = dx * c + dz * sn, lz = -dx * sn + dz * c;
  return Math.abs(lx) <= h.halfW && Math.abs(lz) <= h.halfD;
}
// Physics ground = terrain OR the solid stone floor of a house foundation.
function worldGround(x, z, layout) {
  const base = terrainY(x, z);
  if (!layout || !layout.village) return base;
  let y = base;
  for (const h of layout.village.houses) {
    if (h.floor !== undefined && insideHouse(h, x, z)) y = Math.max(y, h.floor);
  }
  return y;
}
// Wall colliders: 4 sides of the rotated footprint, leaving the doorway open.
function houseColliders(ph, h) {
  const c = Math.cos(h.rot), sn = Math.sin(h.rot);
  const put = (a, b) => {
    const x = h.x + (a * c - b * sn), z = h.z + (a * sn + b * c);
    // ความสูงผนัง = จากพื้นเดินถึงสันหลังคา (roof cy=4.05*scale + h=2.0*scale)
    ph.addObstacle(x, z, 0.62, h.floor, 6.05 * (h.scale || 1) - 0.445 * (h.scale || 1));
  };
  // เดิม loop ด้านข้างใช้ i<0 ? -halfW : +halfW → ผนังซ้ายมีแค่ครึ่งเดียว,
  // ผนังขวามีแค่ครึ่งเดียว และประตูถูกเจาะทั้งหน้า+หลัง = เดินทะลุบ้านได้
  // ใหม่: วางทุกด้านจริง ระยะห่าง < 2*r (=1.24) จึงเป็นผนังต่อเนื่อง เจาะประตูด้าน +Z only
  const nx = Math.max(2, Math.ceil(h.halfW / 0.95)), nz = Math.max(2, Math.ceil(h.halfD / 0.95));
  for (let i = -nx; i <= nx; i++) {
    const a = i * h.halfW / nx;
    if (Math.abs(a) >= 1.0) put(a, h.halfD);   // ประตูกว้าง 2.0 เฉพาะด้าน +Z
    put(a, -h.halfD);
  }
  for (let i = -nz; i <= nz; i++) {
    const b = i * h.halfD / nz;
    put(-h.halfW, b); put(h.halfW, b);
  }
}

function buildVillage() {
  const houses = [], walls = [], lanterns = [], props = [], decals = [];
  const rnd = mulberry32(SEED + 71);
  const spots = [
    [-30, -14, 0.2], [-13, -22, -0.4], [12, -24, 0.5], [31, -12, -0.25],
    [-34, 8, 0.5], [30, 12, -0.5], [-18, 22, 0.1], [13, 25, -0.15],
    [-44, -34, 0.6], [43, -30, -0.6], [0, -36, 0.0],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [x, z, rot] = spots[i];
    const h = { x, z, rot, w: 7 + rnd() * 3, d: 6 + rnd() * 2.5, h: 4.2 + rnd() * 1.4, style: i % 3 };
    // ฟิสิกส์จริง: สุ่มตัวอย่างพื้นใต้ฐานทุกมุม + กึ่งกลาง แล้วตั้งบ้านบนจุดสูงสุด
    // ยืดฐานหินลงถึงจุดต่ำสุด → ไม่มีบ้านลอย / ไม่มีพื้นทะลุผนัง
    const f = houseFoundation(h);
    h.y = f.high + 0.20;          // ใต้ฐานหิน = h.y-0.2 = จุดสูงสุดของพื้น
    // พื้นเดินต้องตรงกับ "บนฐานหินของโมเดล" (box สูง 0.45*scale ที่ y=0.22*scale)
    // เดิมตรึง +0.45 ไม่สน scale → บ้านใหญ่ผู้เล่นจมลงในโมเดลฐานหิน
    h.floor = f.high + 0.445 * f.scale;
    h.groundLow = f.low;
    h.plinth = f.high - f.low + 0.50;
    h.halfW = f.halfW; h.halfD = f.halfD; h.scale = f.scale;
    houses.push(h);
  }
  // Perimeter walls with gaps at the north/south gates.
  for (let side = 0; side < 4; side++) {
    for (let t = -1; t <= 1; t += 1 / 14) {
      const q = t * VILLAGE.r;
      let x, z, rot;
      if (side === 0) { x = q; z = -VILLAGE.r; rot = 0; }
      else if (side === 1) { x = q; z = VILLAGE.r; rot = 0; }
      else if (side === 2) { x = -VILLAGE.r; z = q; rot = PI / 2; }
      else { x = VILLAGE.r; z = q; rot = PI / 2; }
      if (Math.abs(q) < 7 && (side === 0 || side === 1)) continue;
      walls.push({ x, z, rot, y: terrainY(x, z) });
    }
  }
  const lampSpots = [[-8, 8], [8, 8], [-8, -8], [8, -8], [0, 33], [-22, 0], [22, 0], [0, -14]];
  for (const [x, z] of lampSpots) lanterns.push({ x, z, y: terrainY(x, z), kind: 0 });
  // Market stalls, barrels, hay, banners, well, signpost.
  props.push({ type: 'well', x: -3, z: 5, y: terrainY(-3, 5), rot: 0 });
  for (const [x, z, type, rot] of [
    [10, 4, 'stall', 0], [-13, 4, 'stall', PI], [18, -6, 'barrel', 0], [20, -7, 'barrel', 0],
    [-20, -8, 'crate', 0.3], [-21, -6, 'crate', -0.4], [26, 4, 'hay', 0], [-28, 18, 'hay', 0],
    [5, -12, 'banner', 0], [-6, 30, 'sign', 0], [36, 2, 'barrel', 0], [0, 15, 'crate', 0],
  ]) props.push({ type, x, z, y: terrainY(x, z), rot });
  return { houses, walls, lanterns, props, decals };
}

function buildCamp() {
  const rnd = mulberry32(SEED + 991);
  const tents = [], torches = [], crates = [], fence = [];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + 0.3;
    const x = CAMP.x + Math.cos(a) * 17, z = CAMP.z + Math.sin(a) * 17;
    tents.push({ x, z, rot: -a + PI / 2, y: terrainY(x, z), s: 0.9 + rnd() * 0.25 });
  }
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    const x = CAMP.x + Math.cos(a) * 27, z = CAMP.z + Math.sin(a) * 27;
    torches.push({ x, z, y: terrainY(x, z), kind: 1 });
    fence.push({ x, z, rot: -a, y: terrainY(x, z) });
  }
  for (let i = 0; i < 7; i++) {
    const x = CAMP.x + (rnd() - 0.5) * 24, z = CAMP.z + (rnd() - 0.5) * 24;
    crates.push({ x, z, y: terrainY(x, z), rot: rnd() * TAU, s: 0.8 + rnd() * 0.4 });
  }
  return { tents, torches, crates, fence };
}

function buildShrine() {
  const rnd = mulberry32(SEED + 442);
  const pillars = [], steps = [], lanterns = [], torii = [];
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    pillars.push({ x: SHRINE.x + Math.cos(a) * 19, z: SHRINE.z + Math.sin(a) * 19, y: terrainY(SHRINE.x + Math.cos(a) * 19, SHRINE.z + Math.sin(a) * 19), h: 6.5 });
    if (i % 2 === 0) lanterns.push({ x: SHRINE.x + Math.cos(a) * 15, z: SHRINE.z + Math.sin(a) * 15, y: terrainY(SHRINE.x + Math.cos(a) * 15, SHRINE.z + Math.sin(a) * 15), kind: 2 });
  }
  for (let i = 0; i < 4; i++) steps.push({ x: SHRINE.x, z: SHRINE.z + 14 + i * 2.2, y: terrainY(SHRINE.x, SHRINE.z + 14 + i * 2.2), w: 16 - i });
  for (let i = 0; i < 3; i++) torii.push({ x: SHRINE.x, z: SHRINE.z + 30 - i * 14, y: terrainY(SHRINE.x, SHRINE.z + 30 - i * 14), s: 1 + i * 0.1 });
  return { pillars, steps, lanterns, torii, altar: { x: SHRINE.x, z: SHRINE.z, y: terrainY(SHRINE.x, SHRINE.z) } };
}

// Bridges over the river on the south road.
function buildBridges() {
  const out = [];
  for (const z of [-386, -456]) {
    const x = riverX(z);
    out.push({ x, z, y: terrainY(x, z) + 1.4, len: 78, rot: 0.1 });
  }
  return out;
}

/* ------------------------------------------------------------ Quests --- */
const NPC_DEFS = [
  { id: 'elder', name: 'ผู้เฒ่า · หม่อว์เก่า', x: 3, z: 8, role: 'elder', color: [0.44, 0.36, 0.30], robe: [0.36, 0.32, 0.30] },
  { id: 'smith', name: 'ช่างตีเหล็ก · เล่ย์จิ่ว', x: -25, z: 7, role: 'smith', color: [0.32, 0.29, 0.28], robe: [0.30, 0.25, 0.22] },
  { id: 'herbal', name: 'หมอยา · ชิงหลัว', x: 16, z: -10, role: 'herbal', color: [0.30, 0.45, 0.36], robe: [0.35, 0.48, 0.40] },
  { id: 'merchant', name: 'พ่อค้า · จ้าวซาน', x: 10, z: 4, role: 'merchant', color: [0.50, 0.40, 0.26], robe: [0.48, 0.38, 0.26] },
  { id: 'monk', name: 'สมณะจาริก · อู๋เฉิน', x: SHRINE.x + 6, z: SHRINE.z + 8, role: 'monk', color: [0.62, 0.38, 0.20], robe: [0.60, 0.36, 0.18] },
  { id: 'hunter', name: 'พรานป่า · อาหลาน', x: 126, z: 52, role: 'hunter', color: [0.34, 0.36, 0.28], robe: [0.32, 0.34, 0.26] },
  { id: 'scholar', name: 'บัณฑิต · ไป๋ยู่', x: 215, z: 95, role: 'scholar', color: [0.82, 0.82, 0.80], robe: [0.78, 0.79, 0.78] },
  { id: 'fisher', name: 'ชาวประมง · ลุงเจียง', x: 24, z: -268, role: 'fisher', color: [0.36, 0.42, 0.40], robe: [0.34, 0.40, 0.38] },
  { id: 'child', name: 'เด็กน้อย · อาป่า', x: -10, z: 18, role: 'child', color: [0.62, 0.42, 0.32], robe: [0.60, 0.40, 0.30], scale: 0.78 },
];

const ENEMY_DEFS = [
  { id: 'b0', x: CAMP.x - 6, z: CAMP.z - 4, type: 'bandit', level: 2 },
  { id: 'b1', x: CAMP.x + 8, z: CAMP.z + 3, type: 'bandit', level: 2 },
  { id: 'b2', x: CAMP.x + 1, z: CAMP.z + 12, type: 'bandit', level: 3 },
  { id: 'b3', x: CAMP.x - 14, z: CAMP.z + 8, type: 'archer', level: 3 },
  { id: 'b4', x: 236, z: 140, type: 'bandit', level: 3, patrol: 16 },
  { id: 'b5', x: 170, z: 80, type: 'archer', level: 4, patrol: 20 },
  { id: 'w0', x: -120, z: -20, type: 'wolf', level: 3, patrol: 22 },
  { id: 'w1', x: -150, z: 24, type: 'wolf', level: 4, patrol: 26 },
  { id: 's0', x: 140, z: -166, type: 'shade', level: 5, patrol: 18 },
  { id: 's1', x: 96, z: -262, type: 'shade', level: 6, patrol: 20 },
  { id: 'c0', x: 320, z: 110, type: 'captain', level: 8, patrol: 12 },
  { id: 'boss', x: CAMP.x + 2, z: CAMP.z - 20, type: 'boss', level: 12, patrol: 8 },
];

const CHEST_LOOT = ['coin', 'herb', 'qi_pill', 'sword_jade', 'scroll'];
const CHESTS = [
  { x: -30, z: -14, loot: 'coin', y: terrainY(-30, -14) },
  { x: 31, z: 12, loot: 'herb', y: terrainY(31, 12) },
  { x: CAMP.x - 10, z: CAMP.z + 15, loot: 'sword_jade', y: terrainY(CAMP.x - 10, CAMP.z + 15) },
  { x: SHRINE.x - 14, z: SHRINE.z - 8, loot: 'qi_pill', y: terrainY(SHRINE.x - 14, SHRINE.z - 8) },
  { x: 215, z: 95, loot: 'scroll', y: terrainY(215, 95) },
  { x: 24, z: -268, loot: 'coin', y: terrainY(24, -268) },
];

/* ----------------------------------------------------------- World data - */
function buildLayout() {
  const village = buildVillage();
  const camp = buildCamp();
  const shrine = buildShrine();
  const bridges = buildBridges();
  const rnd = mulberry32(SEED + 12345);
  // Trees, rocks, grass, flowers, bamboo, reeds.
  const trees = scatter(SEED + 1, TERRAIN_R - 20, 2600, (x, z) => {
    const h = terrainY(x, z), b = biomeAt(x, z, h);
    if (b !== BIOME.FOREST && b !== BIOME.GRASS && b !== BIOME.BAMBOO) return false;
    if (h < WATER_LEVEL + 2 || h > 56) return false;
    if (terrainNormal(v3(), x, z).y < 0.78) return false;
    if (isRoad(x, z) || isFlatPad(x, z)) return false;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < 36) return false;
    return rnd() < 0.82;
  }, 5.2);
  const rocks = scatter(SEED + 2, TERRAIN_R - 10, 1000, (x, z) => {
    const h = terrainY(x, z);
    if (h < WATER_LEVEL + 1) return false;
    if (isFlatPad(x, z)) return false;
    return rnd() < (h > 40 ? 0.9 : 0.35);
  }, 4.0);
  const bamboo = scatter(SEED + 3, 42, 210, (x, z) => true, 2.4).map((p) => ({
    ...p, x: BAMBOO.x + p.x, z: BAMBOO.z + p.z, h: terrainY(BAMBOO.x + p.x, BAMBOO.z + p.z),
  }));
  const grass = scatter(SEED + 4, 230, 5200, (x, z) => {
    const h = terrainY(x, z), b = biomeAt(x, z, h);
    return h > WATER_LEVEL + 1 && (b === BIOME.GRASS || b === BIOME.FOREST || b === BIOME.BAMBOO) && !isRoad(x, z);
  }, 1.6);
  const flowers = scatter(SEED + 5, 170, 1500, (x, z) => terrainY(x, z) > WATER_LEVEL + 1.5 && !isRoad(x, z), 2.2);
  const reeds = scatter(SEED + 6, LAKE.r + 34, 700, (x, z) => {
    const d = Math.hypot(x - LAKE.x, z - LAKE.z);
    return d > LAKE.r - 18 && d < LAKE.r + 22;
  }, 1.8).map((p) => ({ ...p, x: LAKE.x + p.x, z: LAKE.z + p.z, h: terrainY(LAKE.x + p.x, LAKE.z + p.z) }));
  // Torii/stone lanterns along paths, distant pagodas.
  const landmarks = [];
  for (const [x, z, type] of [[-4, 30, 'gate'], [126, 52, 'stone'], [140, -166, 'stone'], [-82, -30, 'stone'], [298, 160, 'stone']]) {
    landmarks.push({ x, z, y: terrainY(x, z), type });
  }
  return { village, camp, shrine, bridges, trees, rocks, bamboo, grass, flowers, reeds, landmarks,
    npcs: NPC_DEFS, enemies: ENEMY_DEFS, chests: CHESTS };
}

/* ------------------------------------------------------------- Nav ---- */
// Simple waypoint graph for NPC wander / enemy chase around obstacles.
function nearestPathPoint(x, z) {
  let best = null, bd = 1e9;
  for (const path of PATHS) for (const p of path) {
    const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function insideWorld(x, z) { return Math.hypot(x, z) < WORLD_R; }

// Landmark names for the map / minimap.
const PLACES = [
  { name: 'หมู่บ้านชิงซี', en: 'หมู่บ้านชิงซี · บ้านเกิด', x: VILLAGE.x, z: VILLAGE.z, r: 50, icon: 'village' },
  { name: 'ค่ายลมดำ', en: 'ค่ายลมดำ · รังโจร', x: CAMP.x, z: CAMP.z, r: 40, icon: 'camp' },
  { name: 'วัดยอดเมฆ', en: 'วัดยอดเมฆ · ที่พำนักสมณะ', x: SHRINE.x, z: SHRINE.z, r: 40, icon: 'shrine' },
  { name: 'ทะเลสาบกระจก', en: 'ทะเลสาบกระจก · สายน้ำนิ่ง', x: LAKE.x, z: LAKE.z, r: LAKE.r, icon: 'lake' },
  { name: 'ทะเลไผ่', en: 'ทะเลไผ่ · ป่าไผ้เขียว', x: BAMBOO.x, z: BAMBOO.z, r: 45, icon: 'bamboo' },
  { name: 'น้ำตกแสงสนธยา', en: 'น้ำตกแสงสนธยา · สายน้ำตก', x: FALLS.x, z: FALLS.z + 28, r: 40, icon: 'falls' },
];
