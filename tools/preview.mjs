/* ASCII preview of the procedural world (no browser required).
 *   node tools/preview.mjs map
 *   node tools/preview.mjs view <x> <z> <yaw> <pitch> [fov] [-m]
 */
import * as C from '../dist/core.mjs';

const W = C.buildWorldData(0);
const CH = ' .:-=+*#%@';
const args = process.argv.slice(2);
const cmd = args[0] || 'map';

if (cmd === 'map') {
  const cols = 108, rows = 52, R = 700;
  let out = '';
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1) * 2 - 1) * R, z = (r / (rows - 1) * 2 - 1) * R;
      const h = C.terrainY(x, z), b = C.biomeAt(x, z, h);
      let ch;
      if (b === C.BIOME.WATER) ch = '~';
      else if (b === C.BIOME.PAVING) ch = '=';
      else if (b === C.BIOME.SNOW) ch = '^';
      else if (b === C.BIOME.CLIFF || b === C.BIOME.ROCK) ch = CH[Math.min(9, 4 + Math.floor(h / 14))];
      else if (b === C.BIOME.BAMBOO) ch = '|';
      else if (b === C.BIOME.FOREST) ch = '*';
      else if (b === C.BIOME.SAND) ch = ':';
      else ch = CH[Math.max(1, Math.min(6, Math.floor(h / 12) + 1))];
      for (const pl of C.PLACES) if (Math.abs(x - pl.x) < R / cols && Math.abs(z - pl.z) < R / rows * 1.4) ch = pl.icon[0].toUpperCase();
      for (const p of [C.VILLAGE, C.CAMP, C.SHRINE]) if (Math.abs(x - p.x) < 12 && Math.abs(z - p.z) < 20) ch = 'O';
      line += ch;
    }
    out += line + '\n';
  }
  console.log(out);
  console.log(`terrain radius ${R} · water ${C.WATER_LEVEL} · spawn (${C.SPAWN.x},${C.SPAWN.z}) · village (0,0) · camp (${C.CAMP.x},${C.CAMP.z})`);
  process.exit(0);
}

if (cmd === 'view') {
  const x = +args[1] || 0, z = +args[2] || 46, yaw = +args[3] || 0, pitch = +args[4] || 0.12;
  const fov = (+args[5] || 62) * C.DEG;
  const marker = args.includes('-m');
  const cols = process.stdout.columns ? Math.min(150, process.stdout.columns - 1) : 120;
  const rows = Math.max(24, Math.floor(cols * 0.42));
  const aspect = cols / (rows * 2.1);
  const eye = C.v3(x, C.terrainY(x, z) + 2.6, z);
  const f = C.v3(x - Math.sin(yaw) * 10, eye.y + Math.sin(pitch) * 10, z - Math.cos(yaw) * 10);
  const proj = C.m4(), view = C.m4(), vp = C.m4();
  C.m4perspective(proj, fov, aspect, 0.2, 900);
  C.m4lookAt(view, eye, f, C.v3(0, 1, 0));
  C.m4mul(vp, proj, view);
  const zbuf = new Float32Array(cols * rows).fill(1e9);
  const cbuf = new Array(cols * rows).fill(' ');
  const lum = new Float32Array(cols * rows);
  const sun = C.vnorm(C.v3(), C.v3(0.5, 0.8, 0.35));

  function tri(p0, p1, p2, col, emis = 0) {
    // Clip against near plane in clip space
    let pts = [p0, p1, p2].map((p) => {
      const cw = vp[3] * p.x + vp[7] * p.y + vp[11] * p.z + vp[15];
      const cx = (vp[0] * p.x + vp[4] * p.y + vp[8] * p.z + vp[12]);
      const cy = (vp[1] * p.x + vp[5] * p.y + vp[9] * p.z + vp[13]);
      const cz = (vp[2] * p.x + vp[6] * p.y + vp[10] * p.z + vp[14]);
      return { x: cx, y: cy, z: cz, w: cw };
    });
    const out = [];
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[(i + 1) % 3];
      const ain = a.w > 0.2, bin = b.w > 0.2;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (0.2 - a.w) / (b.w - a.w);
        out.push({ x: C.lerp(a.x, b.x, t), y: C.lerp(a.y, b.y, t), z: C.lerp(a.z, b.z, t), w: 0.2 });
      }
    }
    if (out.length < 3) return;
    // Normal + simple lambert
    const e1 = C.v3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    const e2 = C.v3(p2.x - p0.x, p2.y - p0.y, p2.z - p0.z);
    const n = C.vnorm(C.v3(), C.vcross(C.v3(), e1, e2));
    let L = 0.30 + 0.70 * Math.max(0, C.vdot(n, sun)) + emis;
    L = C.clamp(L, 0, 1.6);
    const brightness = C.clamp01((col[0] + col[1] + col[2]) / 2.2 * L);
    const dist = C.vdist(eye, p0);
    const fog = C.clamp01(dist / 620);
    const shade = brightness * (1 - fog * 0.75) + fog * 0.42;
    const ch = CH[Math.max(0, Math.min(CH.length - 1, Math.round(shade * (CH.length - 1))))];
    const poly = out.map((p) => ({ sx: (p.x / p.w * 0.5 + 0.5) * cols, sy: (-p.y / p.w * 0.5 + 0.5) * rows, d: p.w }));
    const minX = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.sx))));
    const maxX = Math.min(cols - 1, Math.ceil(Math.max(...poly.map((p) => p.sx))));
    const minY = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.sy))));
    const maxY = Math.min(rows - 1, Math.ceil(Math.max(...poly.map((p) => p.sy))));
    const [a, b, c] = poly;
    const area = (b.sx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (b.sy - a.sy);
    if (Math.abs(area) < 1e-6 || maxX - minX > cols || maxY - minY > rows) return;
    for (let py = minY; py <= maxY; py++) for (let px = minX; px <= maxX; px++) {
      const qx = px + 0.5, qy = py + 0.5;
      const w0 = ((b.sx - a.sx) * (qy - a.sy) - (qx - a.sx) * (b.sy - a.sy)) / area;
      const w1 = ((qx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (qy - a.sy)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const d = w2 * a.d + w1 * b.d + w0 * c.d;
      const k = py * cols + px;
      if (d < zbuf[k]) { zbuf[k] = d; cbuf[k] = ch; lum[k] = shade; }
    }
  }
  function geom(g, M = null, tint = 1, emis = 0) {
    const v = g.v, idx = g.i;
    const P = (j) => {
      const k = j * C.VERT_FLOATS;
      if (!M) return C.v3(v[k], v[k+1], v[k+2]);
      return C.m4point(C.v3(), M, v[k], v[k+1], v[k+2]);
    };
    const C0 = (j) => { const k = j * C.VERT_FLOATS; return [v[k+6]*tint, v[k+7]*tint, v[k+8]*tint]; };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i+1], c = idx[i+2];
      tri(P(a), P(b), P(c), C0(a), emis);
    }
  }
  // Terrain (coarse quality) + water + far
  geom(W.terrain);
  geom(W.far);
  geom(W.static, null, 1);
  const M = C.m4();
  const near = 260;
  for (const t of W.groups.trees) {
    if (Math.hypot(t.x - x, t.z - z) > near) continue;
    C.m4compose(M, t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s);
    geom(W.treeGeos[t.kind], M, t.tint);
  }
  for (const t of W.groups.rocks) {
    if (Math.hypot(t.x - x, t.z - z) > near * 0.7) continue;
    C.m4compose(M, t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s);
    geom(W.rockGeos[t.kind], M, t.tint);
  }
  for (const l of W.groups.lanterns) {
    if (Math.hypot(l.x - x, l.z - z) > 120) continue;
    C.m4compose(M, l.x, l.y, l.z, 0, 0, 0, l.s, l.s, l.s);
    geom(W.lanternGeos[l.kind], M, 1, 0.5);
  }
  let out = '';
  for (let r = 0; r < rows; r++) { out += cbuf.slice(r * cols, r * cols + cols).join('') + '\n'; }
  console.log(out);
  if (marker) console.log(`view (${x},${z}) yaw ${yaw} pitch ${pitch} fov ${(fov/C.DEG).toFixed(0)} · trees ${W.stats.trees} · static tris ${W.static.tris}`);
  process.exit(0);
}
console.log('usage: preview.mjs map | view <x> <z> <yaw> <pitch> [fov] [-m]');
