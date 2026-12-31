/* ============================================================================
 * 20_mesh.js — procedural geometry builders. Pure module (runs in Node too).
 * Everything in the game world is generated from these primitives.
 * ==========================================================================*/
'use strict';

// Vertex layout: position(3) normal(3) colour(3) uv(2) = 11 floats.
const VERT_FLOATS = 11;

class MeshBuilder {
  constructor() { this.v = []; this.i = []; }
  get vertexCount() { return this.v.length / VERT_FLOATS; }
  get triCount() { return this.i.length / 3; }

  vert(x, y, z, nx, ny, nz, c, u = 0, v = 0) {
    this.v.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], u, v);
    return this.vertexCount - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

  // Add a triangle with an explicit colour and computed normal.
  triangle(p0, p1, p2, col, uv0, uv1, uv2) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = this.vert(p0[0], p0[1], p0[2], nx, ny, nz, col, uv0 ? uv0[0] : 0, uv0 ? uv0[1] : 0);
    const b = this.vert(p1[0], p1[1], p1[2], nx, ny, nz, col, uv1 ? uv1[0] : 1, uv1 ? uv1[1] : 0);
    const c = this.vert(p2[0], p2[1], p2[2], nx, ny, nz, col, uv2 ? uv2[0] : 0.5, uv2 ? uv2[1] : 1);
    this.tri(a, b, c);
  }

  box(cx, cy, cz, w, h, d, col, rotY = 0, shade = true) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const faces = [
      [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd], [0, 0, 1]],
      [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd], [0, 0, -1]],
      [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], [1, 0, 0]],
      [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd], [-1, 0, 0]],
      [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd], [0, 1, 0]],
      [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd], [0, -1, 0]],
    ];
    for (const f of faces) {
      const n = f[4];
      const nc = shade ? shadeColor(col, 0.74 + 0.26 * (n[1] * 0.5 + 0.5) + 0.09 * Math.abs(n[0]) + 0.05 * Math.abs(n[2])) : col;
      const base = this.vertexCount;
      for (const p of [f[0], f[1], f[2], f[3]]) {
        const q = P(p[0], p[1], p[2]);
        const nn = [n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c];
        this.vert(q[0], q[1], q[2], nn[0], nn[1], nn[2], nc, (p[0] + hw) / w, (p[2] + hd) / d);
      }
      this.quad(base, base + 1, base + 2, base + 3);
    }
    return this;
  }

  // Cylinder / cone / prism along Y (or arbitrary axis via transform).
  cyl(cx, cy, cz, r0, r1, h, seg, col, opts = {}) {
    const { capTop = true, capBottom = true, phase = 0, shade = true, twist = 0, tilt = 0 } = opts;
    const y0 = cy, y1 = cy + h;
    const cs = Math.sin(tilt), cc = Math.cos(tilt);
    const P = (r, a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
    const rings = [];
    for (let k = 0; k <= 1; k++) {
      const ring = [];
      const r = k ? r1 : r0, y = k ? y1 : y0, a0 = phase + (k ? twist : 0);
      for (let j = 0; j <= seg; j++) {
        const a = a0 + j * TAU / seg;
        const p = P(r, a, y);
        // Tilt around X for leaning trunks.
        const py = cy + (y - cy) * cc - (p[2] - cz) * cs;
        const pz = cz + (y - cy) * cs + (p[2] - cz) * cc;
        const nr = Math.cos(a), nz = Math.sin(a);
        let nx = nr, ny = (r0 - r1) / (h || 1), nnz = nz;
        const l = Math.hypot(nx, ny, nnz) || 1;
        const f = shade ? 0.78 + 0.22 * (nr * 0.4 + 0.5) : 1;
        ring.push(this.vert(p[0], py, pz, nx / l, ny / l, nnz / l, shadeColor(col, f), j / seg, k));
      }
      rings.push(ring);
    }
    for (let j = 0; j < seg; j++) {
      const a = rings[0][j], b = rings[0][j + 1], c = rings[1][j + 1], d = rings[1][j];
      this.quad(a, b, c, d);
    }
    // Caps must follow the same tilt as the barrel: otherwise a tilted cylinder
    // (roof ridge, sword/rifle parts) grows a flat disc at cy + h — a dark slab
    // floating high above the house. Rotate the cap normal (0,±1,0) by tilt too.
    const Q = (x, y, z) => [x, cy + (y - cy) * cc - (z - cz) * cs, cz + (y - cy) * cs + (z - cz) * cc];
    if (capTop && r1 > 0.001) {
      const base = this.vertexCount;
      const q0 = Q(cx, y1, cz);
      this.vert(q0[0], q0[1], q0[2], 0, cc, cs, shadeColor(col, 1.12), 0.5, 0.5);
      for (let j = 0; j <= seg; j++) {
        const a = phase + twist + j * TAU / seg;
        const p = P(r1, a, y1), q = Q(p[0], p[1], p[2]);
        this.vert(q[0], q[1], q[2], 0, cc, cs, shadeColor(col, 1.08), 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      }
      for (let j = 0; j < seg; j++) this.tri(base, base + 1 + j, base + 2 + j);
    }
    if (capBottom && r0 > 0.001) {
      const base = this.vertexCount;
      const q0 = Q(cx, y0, cz);
      this.vert(q0[0], q0[1], q0[2], 0, -cc, -cs, shadeColor(col, 0.68), 0.5, 0.5);
      for (let j = 0; j <= seg; j++) {
        const a = phase + j * TAU / seg;
        const p = P(r0, a, y0), q = Q(p[0], p[1], p[2]);
        this.vert(q[0], q[1], q[2], 0, -cc, -cs, shadeColor(col, 0.7), 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      }
      for (let j = 0; j < seg; j++) this.tri(base, base + 2 + j, base + 1 + j);
    }
    return this;
  }

  // UV-ish sphere / ellipsoid (also used for canopies, rocks, heads).
  blob(cx, cy, cz, rx, ry, rz, seg, rings, col, opts = {}) {
    const { squash = 0, jitter = 0, seed = 0, shade = true, phase = 0 } = opts;
    const rows = [];
    for (let k = 0; k <= rings; k++) {
      const v = k / rings, phi = v * PI;
      const row = [];
      for (let j = 0; j <= seg; j++) {
        const u = j / seg, th = phase + u * TAU;
        let sx = Math.sin(phi) * Math.cos(th), sy = Math.cos(phi), sz = Math.sin(phi) * Math.sin(th);
        const jf = jitter ? 1 + (hash3i(j, k, seg, seed) - 0.5) * jitter : 1;
        const x = cx + sx * rx * jf;
        const y = cy + sy * ry * jf * (1 - squash * (1 - sy * sy));
        const z = cz + sz * rz * jf;
        const nx = sx / (rx || 1), ny = sy / (ry || 1), nz = sz / (rz || 1);
        const l = Math.hypot(nx, ny, nz) || 1;
        const f = shade ? 0.72 + 0.36 * clamp01(ny * 0.55 + 0.45) : 1;
        row.push(this.vert(x, y, z, nx / l, ny / l, nz / l, shadeColor(col, f), u, v));
      }
      rows.push(row);
    }
    for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++)
      this.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
    return this;
  }

  // Flat ribbon/quad strip; used for roads, water, banners, roofs,ผิวน้ำ.
  ribbon(points, col, opts = {}) {
    const { width = 1, yOffset = 0, doubleSided = false, uScale = 1, vScale = 1 } = opts;
    const base = this.vertexCount;
    let acc = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prev = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = (next[2] || next[1]) - (prev[2] || prev[1]);
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      if (i > 0) acc += Math.hypot(p[0] - points[i - 1][0], (p[2] || p[1]) - (points[i - 1][2] || points[i - 1][1]));
      const x = p[0], y = p[1] + yOffset, z = p[2] !== undefined ? p[2] : p[1];
      this.vert(x + nx * width, y, z + nz * width, 0, 1, 0, col, acc * uScale, 0);
      this.vert(x - nx * width, y, z - nz * width, 0, 1, 0, col, acc * uScale, vScale);
    }
    for (let i = 0; i < points.length - 1; i++) this.quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    if (doubleSided) for (let i = 0; i < points.length - 1; i++) this.quad(base + i * 2 + 2, base + i * 2 + 3, base + i * 2 + 1, base + i * 2);
    return this;
  }

  // Extruded roof with curved eaves (Chinese architecture).
  roof(cx, cy, cz, w, d, h, col, opts = {}) {
    const { upturn = 0.65, tiles = 6, ridge = true } = opts;
    const segX = tiles, segZ = tiles;
    const rows = [];
    // Eaves must START on the supporting wall/box (y = cy) instead of floating
    // above it. The old curve began at cy + 0.45*h + 0.9*upturn, which lifted
    // every roof (village houses, gates, lanterns, chests, pagoda) off its
    // walls: from a distance only a detached dark slab was visible. The curl is
    // now a corner-only upturn, so the eave line stays seated on the wall top.
    const yAt = (u, v) => {
      const au = Math.abs(u * 2 - 1), av = Math.abs(v * 2 - 1);
      const curl = Math.pow(au, 3) * Math.pow(av, 3) * upturn * 1.35;
      return cy + h * (1 - au) + curl;
    };
    for (let k = 0; k <= segZ; k++) {
      const v = k / segZ;
      const row = [];
      for (let j = 0; j <= segX; j++) {
        const u = j / segX;
        const x = cx + (u - 0.5) * w, z = cz + (v - 0.5) * d;
        const y = yAt(u, v);
        const dx = (yAt(Math.min(1, u + 0.02), v) - yAt(Math.max(0, u - 0.02), v)) / (w * 0.04 + 1e-6);
        const dz = (yAt(u, Math.min(1, v + 0.02)) - yAt(u, Math.max(0, v - 0.02))) / (d * 0.04 + 1e-6);
        const l = Math.hypot(dx, 1, dz);
        const c = shadeColor(col, 0.82 + 0.22 * (1 - Math.abs(u - 0.5) * 2) + 0.06 * ((j + k) % 2));
        // สำหรับพื้นผิว y=f(x,z) นอร์มอลคือ (-dy/dx, 1, -dy/dz)
        // เดิมใช้เครื่องหมายบวก → แสง/เงาหลังคาสลับทิศ และ winding ถูกตัดสินผิด
        row.push(this.vert(x, y, z, -dx / l, 1 / l, -dz / l, c, u, v));
      }
      rows.push(row);
    }
    for (let k = 0; k < segZ; k++) for (let j = 0; j < segX; j++)
      this.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
    // underside
    for (let k = 0; k < segZ; k++) for (let j = 0; j < segX; j++) {
      const a = rows[k][j], b = rows[k][j + 1], c = rows[k + 1][j + 1], d = rows[k + 1][j];
      const ii = this.vertexCount;
      for (const vi of [a, b, c, d]) {
        const o = vi * VERT_FLOATS;
        this.vert(this.v[o], this.v[o + 1] - 0.22, this.v[o + 2], 0, -1, 0, shadeColor(col, 0.55), this.v[o + 9], this.v[o + 10]);
      }
      this.quad(ii, ii + 3, ii + 2, ii + 1);
    }
    // tilt=PI/2 หมุนแกน Y ไป +Z: จุดเริ่มต้นคือ cz เดิม → สันหลังคาเคยโผล่
    // ครึ่งเดียวเลยขอบหลังคา (= หลังคาลอย) ต้องเริ่มที่ cz - d*0.49
    if (ridge) this.cyl(cx, cy + h + 0.06, cz - d * 0.49, 0.16, 0.16, d * 0.98, 6,
      shadeColor(col, 1.15), { tilt: PI / 2 });
    return this;
  }

  // Sword blade + guard + hilt as one geometry (used by characters/particles).
  sword(cx, cy, cz, len, col, opts = {}) {
    const { rot = 0, width = 0.075, guard = 0.16, hilt = 0.34 } = opts;
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const bladeCol = col || [0.74, 0.79, 0.82];
    const gold = [0.62, 0.48, 0.22];
    const grip = [0.20, 0.16, 0.14];
    // Blade: tapered diamond cross-section.
    const base = this.vertexCount;
    const wl = width * 1.4;
    const pts = [
      P(-wl, -hilt, -width * 0.4), P(wl, -hilt, -width * 0.4), P(wl, -hilt, width * 0.4), P(-wl, -hilt, width * 0.4),
      P(-width * 0.55, len * 0.82, -width * 0.18), P(width * 0.55, len * 0.82, -width * 0.18),
      P(width * 0.55, len * 0.82, width * 0.18), P(-width * 0.55, len * 0.82, width * 0.18),
      P(0, len, 0),
    ];
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j];
      // Radial normal of the diamond cross-section (tip points up).
      const rx = p[0] - cx, rz = p[2] - cz, rl = Math.hypot(rx, rz) || 1;
      this.vert(p[0], p[1], p[2], j === 8 ? 0 : rx / rl, j === 8 ? 1 : 0,
        j === 8 ? 0 : rz / rl, bladeCol, 0, 0);
    }
    const quads = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    for (const q of quads) this.quad(base + q[0], base + q[1], base + q[2], base + q[3]);
    for (let j = 0; j < 4; j++) this.tri(base + 4 + j, base + 4 + (j + 1) % 4, base + 8);
    // Guard + grip + pommel via boxes/tiny cylinders.
    this.box(...P(0, -hilt * 0.55, 0), guard * 2, 0.09, 0.16, gold, rot);
    this.cyl(...P(0, -hilt, 0), 0.055, 0.055, hilt * 0.8, 6, grip);
    this.blob(...P(0, -hilt - 0.06, 0), 0.08, 0.08, 0.08, 6, 3, gold);
    return this;
  }

  // Merge another built geometry (with optional transform + colour tint).
  merge(other, opts = {}) {
    const { x = 0, y = 0, z = 0, rotY = 0, scale = 1, tint = null } = opts;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const base = this.vertexCount;
    for (let k = 0; k < other.v.length; k += VERT_FLOATS) {
      const px = other.v[k] * scale, py = other.v[k + 1] * scale, pz = other.v[k + 2] * scale;
      const nx = other.v[k + 3], ny = other.v[k + 4], nz = other.v[k + 5];
      const col = tint
        ? [other.v[k + 6] * tint[0], other.v[k + 7] * tint[1], other.v[k + 8] * tint[2]]
        : [other.v[k + 6], other.v[k + 7], other.v[k + 8]];
      this.vert(x + px * c - pz * s, y + py, z + px * s + pz * c,
        nx * c - nz * s, ny, nx * s + nz * c, col, other.v[k + 9], other.v[k + 10]);
    }
    for (const idx of other.i) this.i.push(base + idx);
    return this;
  }
  mergeBuilt(built, opts) { return this.merge(built, opts); }

  build() {
    const v = new Float32Array(this.v), i = new Uint32Array(this.i);
    // --- Canonical winding -------------------------------------------------
    // WebGL2 uses frontFace(CCW) + cullFace(BACK): a triangle must be wound so
    // its geometric normal (b-a)x(c-a) agrees with the stored vertex normals.
    // Several primitives (cyl, roof, ribbon, terrain, water, far rings) were
    // authored with the opposite order, so 94% of the world's triangles were
    // silently culled on real GPUs: terrain/map, water, trees, limbs, roofs.
    // Fix it once here, for every mesh at boot, instead of patching each one.
    // Triangles emitted twice with opposite winding are deliberately two-sided
    // (grass blades, bird wings); leave those pairs untouched.
    const F = VERT_FLOATS;
    const keys = new Array(i.length / 3);
    const seen = new Map();
    for (let t = 0; t < keys.length; t++) {
      const a = i[t * 3], b = i[t * 3 + 1], c = i[t * 3 + 2];
      const key = a < b ? (b < c ? `${a}_${b}_${c}` : (a < c ? `${a}_${c}_${b}` : `${c}_${a}_${b}`))
        : (a < c ? `${b}_${a}_${c}` : (b < c ? `${b}_${c}_${a}` : `${c}_${b}_${a}`));
      keys[t] = key;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    for (let t = 0; t < keys.length; t++) {
      if (seen.get(keys[t]) > 1) continue;           // two-sided pair
      const k = t * 3, a = i[k] * F, b = i[k + 1] * F, c = i[k + 2] * F;
      const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2];
      const e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-9) continue;                       // degenerate
      const sx = (v[a + 3] + v[b + 3] + v[c + 3]) / 3;
      const sy = (v[a + 4] + v[b + 4] + v[c + 4]) / 3;
      const sz = (v[a + 5] + v[b + 5] + v[c + 5]) / 3;
      const d = (nx * sx + ny * sy + nz * sz) / nl;
      if (d < -0.02) { const tmp = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = tmp; }
    }
    return { v, i, verts: this.vertexCount, tris: this.triCount };
  }
}

function builtGeom(obj) {
  if (obj && obj.v instanceof Float32Array) return obj;
  return obj.build ? obj.build() : obj;
}

/* --------------------------------------------------------- Terrain mesh -- */
function buildTerrainMesh(opts = {}) {
  const { radius = TERRAIN_R, step = 6, heightFn = terrainY, colorFn = null } = opts;
  const mb = new MeshBuilder();
  const n = Math.round(radius * 2 / step);
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const row = [];
    const z = -radius + k * step;
    for (let j = 0; j <= n; j++) {
      const x = -radius + j * step;
      // Falloff beyond world radius so the terrain edge blends into the fog.
      const r = Math.hypot(x, z);
      const edge = smoothstep(WORLD_R + 30, radius, r);
      const h = heightFn(x, z) - edge * 26;
      const b = biomeAt(x, z, heightFn(x, z));
      const c = colorFn ? colorFn(x, z, h, b) : biomeColor(x, z, h, b);
      const nrm = terrainNormal(v3(), x, z, step * 0.6);
      row.push(mb.vert(x, h, z, nrm.x, nrm.y, nrm.z, c, (j / n) * 24, (k / n) * 24));
    }
    rows.push(row);
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++)
    mb.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
  return mb.build();
}

// Distant mountain silhouette rings (cheap, adds depth beyond the playable area).
function buildFarMesh(opts = {}) {
  const { rings = 4, segments = 128 } = opts;
  const mb = new MeshBuilder();
  const radii = [700, 850, 1050, 1300];
  for (let ri = 0; ri < rings; ri++) {
    const r = radii[ri];
    const rows = [];
    for (let k = 0; k <= 1; k++) {
      const row = [];
      for (let j = 0; j <= segments; j++) {
        const a = j * TAU / segments;
        const px = Math.cos(a), pz = Math.sin(a);
        const n1 = NOISE.fbm(px * 2.2 + ri * 4, pz * 2.2 - ri * 3, 4);
        const n2 = NOISE.ridged(px * 3.6 - ri, pz * 3.6 + ri, 3);
        const peak = 18 + ri * 26 + (n1 * 0.6 + n2 * 0.7) * (30 + ri * 18);
        const y = k ? peak : -30;
        const col = lerpColor([0.28, 0.33, 0.36], [0.46, 0.50, 0.53], ri / (rings - 1));
        const c = shadeColor(col, 0.8 + 0.25 * clamp01(k ? 1 : 0.3) + n1 * 0.14);
        row.push(mb.vert(px * r, y, pz * r, px, k ? 0.55 : 0, pz, c, j / segments * 8, k));
      }
      rows.push(row);
    }
    for (let j = 0; j < segments; j++) mb.quad(rows[0][j], rows[0][j + 1], rows[1][j + 1], rows[1][j]);
  }
  return mb.build();
}

// A single water plane (lake + river + sea) with gentle vertex ripple.
function buildWaterMesh(opts = {}) {
  const { radius = TERRAIN_R, step = 14 } = opts;
  const mb = new MeshBuilder();
  const n = Math.round(radius * 2 / step);
  const rows = [];
  const col = [0.10, 0.24, 0.28];
  const W = WATER_LEVEL;
  for (let k = 0; k <= n; k++) {
    const row = [];
    const z = -radius + k * step;
    for (let j = 0; j <= n; j++) {
      const x = -radius + j * step;
      const wave = 0.16 * Math.sin(x * 0.06 + z * 0.03) + 0.10 * Math.sin(z * 0.09 - x * 0.02);
      row.push(mb.vert(x, W + wave, z, 0, 1, 0, col, x / 40, z / 40));
    }
    rows.push(row);
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++)
    mb.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
  return mb.build();
}

// Sky dome (inward-facing sphere, colour gradient applied in the shader).
function buildSkyMesh(seg = 32, rings = 16) {
  const mb = new MeshBuilder();
  const rows = [];
  for (let k = 0; k <= rings; k++) {
    const v = k / rings, phi = v * PI * 0.52;
    const row = [];
    for (let j = 0; j <= seg; j++) {
      const u = j / seg, th = u * TAU;
      const x = Math.sin(phi) * Math.cos(th), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(th);
      row.push(mb.vert(x, y, z, 0, 1, 0, [1, 1, 1], u, v));
    }
    rows.push(row);
  }
  for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++)
    mb.quad(rows[k][j], rows[k + 1][j], rows[k + 1][j + 1], rows[k][j + 1]);
  return mb.build();
}

/* ----------------------------------------------------- Specific models -- */
// Pine / broadleaf / willow / bamboo / blossom trees share a builder.
function buildTreeMesh(kind = 0, lod = 0) {
  const mb = new MeshBuilder();
  const bark = kind === 1 ? [0.30, 0.24, 0.19] : (kind === 3 ? [0.38, 0.42, 0.26] : [0.26, 0.22, 0.18]);
  const leaf = [
    [0.13, 0.29, 0.15], [0.18, 0.34, 0.17], [0.24, 0.40, 0.20],
    [0.34, 0.52, 0.26], [0.72, 0.48, 0.56],
  ][kind] || [0.18, 0.34, 0.17];
  const h = kind === 3 ? 9.5 : (kind === 4 ? 5.6 : 7.2);
  const seg = lod === 0 ? 8 : (lod === 1 ? 6 : 4);
  const low = lod === 2;
  mb.cyl(0, 0, 0, 0.35, 0.17, h, seg, bark, { capBottom: false });
  if (lod === 0) for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    mb.cyl(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32, 0.16, 0.05, 0.55, 4, shadeColor(bark, 0.85), { tilt: 0.5, phase: a });
  }
  if (kind === 0 || kind === 1) {  // conifer layers
    const layers = low ? 2 : (lod === 1 ? 3 : 4);
    for (let i = 0; i < layers; i++) {
      const y = h * 0.34 + i * h * (4 / layers) * 0.19;
      const r = 2.5 - i * (1.5 / layers);
      mb.cyl(0, y, 0, r, 0.05, h * 0.36, seg, leaf, { capBottom: false, phase: i * 0.4 });
      if (lod === 0) mb.cyl(0, y + h * 0.05, 0, r * 0.82, 0.02, h * 0.3, seg, shadeColor(leaf, 1.12), { capBottom: false, phase: i * 0.4 + 0.2 });
    }
  } else if (kind === 3) {       // bamboo: segmented stalk + sparse leaves
    const n = low ? 3 : (lod === 1 ? 5 : 8);
    for (let i = 0; i < n; i++) mb.cyl(0, 0.7 + i * (8 / n) * 1.15, 0, 0.12, 0.10, 1.4, seg === 4 ? 4 : 6, shadeColor(leaf, 1 + i * 0.01), {});
    const leaves = low ? 0 : (lod === 1 ? 4 : 9);
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.4, y = 3.2 + i * 0.7;
      const len = 1.5 + (i % 3) * 0.4;
      mb.blob(Math.cos(a) * len * 0.6, y, Math.sin(a) * len * 0.6, len * 0.55, 0.14, 0.34, 6, 3,
        shadeColor(leaf, 0.9 + (i % 3) * 0.09), { phase: a, squash: 0.4 });
    }
  } else {                       // broadleaf / blossom canopy
    const lumps = low ? 1 : (lod === 1 ? 3 : (kind === 4 ? 6 : 5));
    for (let i = 0; i < lumps; i++) {
      const a = i * TAU / lumps + 0.4;
      const rr = i === 0 ? 0 : 1.5;
      mb.blob(Math.cos(a) * rr, h * 0.88 + (i % 3) * 0.55, Math.sin(a) * rr,
        low ? 2.6 : 2.0 + (i % 2) * 0.4, low ? 1.9 : 1.55 + (i % 3) * 0.3, low ? 2.5 : 2.0 + (i % 2) * 0.35,
        seg, lod === 0 ? 5 : 4, shadeColor(leaf, 0.88 + (i % 4) * 0.09), { seed: 91 + i, jitter: 0.16, squash: 0.12 });
    }
    if (kind === 4 && lod === 0) for (let i = 0; i < 14; i++) {
      const a = i * 2.4, y = h * 0.6 + (i % 5) * 0.7;
      mb.blob(Math.cos(a) * 2.2, y, Math.sin(a) * 2.2, 0.22, 0.22, 0.22, 5, 3, [0.86, 0.64, 0.70], { shade: false });
    }
  }
  return mb.build();
}

function buildRockMesh(kind = 0, lod = 0) {
  const mb = new MeshBuilder();
  const col = kind === 0 ? [0.38, 0.39, 0.38] : (kind === 1 ? [0.46, 0.42, 0.37] : [0.30, 0.33, 0.35]);
  mb.blob(0, 0.72, 0, 1.25, 0.95, 1.1, lod ? 6 : 9, lod ? 4 : 5, col, { seed: 17 + kind, jitter: 0.34, squash: 0.22 });
  if (!lod) mb.blob(0.75, 0.42, 0.5, 0.6, 0.5, 0.62, 7, 4, shadeColor(col, 0.84), { seed: 44 + kind, jitter: 0.3 });
  if (kind === 2 && !lod) mb.blob(-0.6, 0.55, -0.4, 0.55, 0.72, 0.5, 7, 4, shadeColor(col, 1.12), { seed: 88, jitter: 0.25 });
  // Fractal relief on the actual mesh (not only in the shader): every vertex
  // is pushed along its normal by multi-octave FBM, so silhouettes are rough.
  const g = mb.build();
  for (let k = 0; k < g.v.length; k += VERT_FLOATS) {
    const x = g.v[k], y = g.v[k + 1], z = g.v[k + 2];
    const d = (NOISE.fbm(x * 3.1 + 5, z * 3.1 + y * 1.7, 4) - 0.5) * 0.34
      + (NOISE.n(x * 11 + 2, z * 11 + y * 7)) * 0.055;
    g.v[k] += g.v[k + 3] * d; g.v[k + 1] += g.v[k + 4] * d; g.v[k + 2] += g.v[k + 5] * d;
  }
  return g;
}

function buildLanternMesh(kind = 0) {
  const mb = new MeshBuilder();
  const wood = [0.25, 0.19, 0.15], paper = [0.95, 0.62, 0.34];
  const H = kind === 2 ? 2.3 : 3.2;
  mb.cyl(0, 0, 0, 0.16, 0.12, H, 6, wood);
  mb.box(0, H + 0.06, 0, 0.95, 0.12, 0.95, shadeColor(wood, 1.2));
  mb.roof(0, H + 0.12, 0, 1.2, 1.2, 0.42, [0.18, 0.22, 0.24], { tiles: 3, upturn: 0.5 });
  mb.blob(0, H - 0.38, 0, 0.36, 0.48, 0.36, 8, 5, paper, { shade: false });
  mb.cyl(0, H - 0.86, 0, 0.2, 0.2, 0.06, 6, [0.55, 0.40, 0.20]);
  return mb.build();
}

function buildHouseMesh(style = 0) {
  const mb = new MeshBuilder();
  const wall = [0.68, 0.64, 0.55], wood = [0.30, 0.22, 0.18];
  const roofCol = [[0.20, 0.24, 0.27], [0.30, 0.20, 0.19], [0.26, 0.29, 0.26]][style];
  // Stone base + walls
  mb.box(0, 0.22, 0, 7.6, 0.45, 6.6, [0.44, 0.43, 0.40]);
  mb.box(0, 2.2, 0, 7.0, 3.5, 6.0, wall);
  // Timber frame posts & beams
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box(sx * 3.35, 2.2, sz * 2.85, 0.28, 3.6, 0.28, wood);
  mb.box(0, 3.9, 0, 7.2, 0.26, 0.26, wood);
  mb.box(0, 3.9, -3.0, 7.2, 0.26, 0.26, wood);
  mb.box(0, 3.9, 3.0, 7.2, 0.26, 0.26, wood);
  // Door + lattice window
  mb.box(0, 1.35, 3.03, 1.7, 2.4, 0.12, [0.22, 0.17, 0.14]);
  mb.box(0, 1.35, 3.11, 1.4, 2.1, 0.06, [0.48, 0.35, 0.22]);
  for (const sx of [-1, 1]) {
    mb.box(sx * 2.15, 2.2, 3.05, 1.5, 1.35, 0.1, [0.72, 0.62, 0.44]);
    for (let i = -1; i <= 1; i++) {
      mb.box(sx * 2.15 + i * 0.42, 2.2, 3.12, 0.06, 1.35, 0.06, wood);
      mb.box(sx * 2.15, 2.2 + i * 0.4, 3.12, 1.5, 0.06, 0.06, wood);
    }
  }
  mb.roof(0, 4.05, 0, 9.4, 8.2, 2.0, roofCol, { tiles: 6, upturn: 0.85 });
  // Hanging lanterns
  for (const sx of [-1, 1]) {
    mb.cyl(sx * 2.9, 3.35, 3.35, 0.03, 0.03, 0.5, 4, wood);
    mb.blob(sx * 2.9, 3.05, 3.35, 0.22, 0.3, 0.22, 6, 4, [0.92, 0.45, 0.24], { shade: false });
  }
  return mb.build();
}

function buildTentMesh() {
  const mb = new MeshBuilder();
  const cloth = [0.38, 0.30, 0.25], pole = [0.24, 0.19, 0.15];
  const base = mb.vertexCount;
  const apex = [0, 3.2, 0];
  const corners = [[-2.4, 0, -2.4], [2.4, 0, -2.4], [2.4, 0, 2.4], [-2.4, 0, 2.4]];
  for (let i = 0; i < 4; i++) {
    const p = corners[i], q = corners[(i + 1) % 4];
    const c = shadeColor(cloth, 0.82 + 0.1 * i);
    const a = mb.vert(p[0], p[1], p[2], 0, 0.5, 0, c, 0, 0);
    const b = mb.vert(q[0], q[1], q[2], 0, 0.5, 0, c, 1, 0);
    const d = mb.vert(apex[0], apex[1], apex[2], 0, 1, 0, c, 0.5, 1);
    mb.tri(a, b, d);
  }
  mb.cyl(0, 0, 0, 0.09, 0.06, 3.5, 5, pole);
  mb.box(0, 0.5, 2.3, 1.5, 1.0, 0.06, [0.20, 0.16, 0.14]);
  return mb.build();
}

function buildToriiMesh() {
  const mb = new MeshBuilder();
  const red = [0.52, 0.16, 0.14], dark = [0.22, 0.14, 0.13];
  for (const sx of [-1, 1]) mb.cyl(sx * 3.2, 0, 0, 0.32, 0.26, 6.2, 8, red);
  mb.box(0, 5.6, 0, 8.4, 0.44, 0.7, red);
  mb.roof(0, 6.0, 0, 9.6, 1.5, 0.7, dark, { tiles: 4, upturn: 0.55 });
  mb.box(0, 4.6, 0, 7.2, 0.32, 0.45, red);
  return mb.build();
}

function buildBridgeMesh() {
  const mb = new MeshBuilder();
  const wood = [0.36, 0.27, 0.20], rail = [0.28, 0.20, 0.16];
  const L = 78;
  const seg = 26;
  for (let i = 0; i < seg; i++) {
    const x = -L / 2 + (i + 0.5) * L / seg;
    const y = 0.6 + 0.5 * Math.sin((i / seg) * PI);
    mb.box(x, y, 0, L / seg - 0.08, 0.22, 4.2, shadeColor(wood, 0.9 + (i % 3) * 0.05));
  }
  for (const sz of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const x = -L / 2 + i * L / 8;
      const y = 0.6 + 0.5 * Math.sin((i / 8) * PI);
      mb.box(x, y + 0.75, sz * 2.05, 0.2, 1.6, 0.2, rail);
    }
    mb.box(0, 1.55, sz * 2.05, L, 0.16, 0.16, rail);
  }
  return mb.build();
}

function buildChestMesh() {
  const mb = new MeshBuilder();
  const wood = [0.32, 0.23, 0.17], gold = [0.62, 0.48, 0.22];
  mb.box(0, 0.38, 0, 1.2, 0.72, 0.8, wood);
  mb.roof(0, 0.74, 0, 1.35, 0.95, 0.34, shadeColor(wood, 1.12), { tiles: 3, upturn: 0.18, ridge: false });
  mb.box(0, 0.55, 0.42, 0.22, 0.3, 0.06, gold);
  for (const sx of [-1, 1]) mb.box(sx * 0.48, 0.4, 0, 0.08, 0.8, 0.86, gold);
  return mb.build();
}

function buildFlowerMesh(lod = 0) {
  const mb = new MeshBuilder();
  const stem = [0.24, 0.40, 0.19];
  mb.cyl(0, 0, 0, 0.022, 0.014, 0.55, 4, stem, { capBottom: false, capTop: false });
  for (let i = 0; i < (lod ? 3 : 5); i++) {
    const a = i * TAU / (lod ? 3 : 5);
    mb.blob(Math.cos(a) * 0.1, 0.58, Math.sin(a) * 0.1, 0.085, 0.035, 0.085, 5, 3, [0.86, 0.72, 0.78], { shade: false });
  }
  mb.blob(0, 0.6, 0, 0.055, 0.055, 0.055, 5, 3, [0.95, 0.82, 0.38], { shade: false });
  return mb.build();
}

function buildGrassMesh(lod = 0) {
  const mb = new MeshBuilder();
  const c0 = [0.22, 0.36, 0.18], c1 = [0.42, 0.50, 0.24];
  for (let i = 0; i < (lod === 2 ? 2 : (lod === 1 ? 3 : 5)); i++) {
    const a = i * 2.4, r = 0.08 + (i % 3) * 0.04;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 0.5 + (i % 3) * 0.18;
    const base = mb.vertexCount;
    const c = shadeColor(i % 2 ? c1 : c0, 0.85 + (i % 3) * 0.1);
    mb.vert(x - 0.06, 0, z, 0, 0.4, 0.9, c, 0, 0);
    mb.vert(x + 0.06, 0, z, 0, 0.4, 0.9, c, 1, 0);
    mb.vert(x + Math.cos(a) * 0.16, h, z + Math.sin(a) * 0.16, 0, 0.7, 0.7, shadeColor(c, 1.2), 0.5, 1);
    mb.tri(base, base + 1, base + 2);
    mb.tri(base + 2, base + 1, base);
  }
  return mb.build();
}

function buildBirdMesh() {
  const mb = new MeshBuilder();
  const c = [0.22, 0.24, 0.28];
  mb.blob(0, 0, 0, 0.16, 0.12, 0.32, 6, 4, c);
  for (const s of [-1, 1]) {
    mb.triangle([0, 0.02, -0.05], [s * 0.85, 0.12, 0.18], [s * 0.3, 0, 0.42], shadeColor(c, 0.9));
    mb.triangle([0, 0.02, -0.05], [s * 0.3, 0, 0.42], [s * 0.85, 0.12, 0.18], shadeColor(c, 0.9));
  }
  return mb.build();
}

function buildPetalMesh() { return new MeshBuilder().box(0, 0, 0, 0.13, 0.02, 0.09, [0.92, 0.72, 0.78], 0.4, false).build(); }
function buildSwordGeom() { return new MeshBuilder().sword(0, 0, 0, 1.05, [0.78, 0.82, 0.86]).build(); }
function buildBoxGeom() { return new MeshBuilder().box(0, 0, 0, 1, 1, 1, [1, 1, 1], 0, false).build(); }
function buildBlobGeom() { return new MeshBuilder().blob(0, 0, 0, 0.5, 0.5, 0.5, 8, 6, [1, 1, 1], { shade: false }).build(); }
function buildCylGeom() { return new MeshBuilder().cyl(0, -0.5, 0, 0.5, 0.5, 1, 8, [1, 1, 1], { shade: false }).build(); }

// Rain/snow/splash particle quad, billboarded in the shader.

/* ---------------------------------------------- high-poly canyon assets -- */
// A cube turned into a cliff: every face is subdivided and pushed along its
// normal by multi-octave FBM, so silhouettes are genuinely high-poly rock.
function buildCliffCubeMesh(seg = 14) {
  const mb = new MeshBuilder();
  const faces = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ];
  for (const [n, u, v] of faces) {
    const base = mb.vertexCount;
    for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg - 0.5) * 2, b = (j / seg - 0.5) * 2;
      let x = n[0] * 0.5 + u[0] * a * 0.5 + v[0] * b * 0.5;
      let y = n[1] * 0.5 + u[1] * a * 0.5 + v[1] * b * 0.5;
      let z = n[2] * 0.5 + u[2] * a * 0.5 + v[2] * b * 0.5;
      const d = (NOISE.fbm(x * 3.4 + 17, z * 3.4 + y * 2.1, 5) - 0.5) * 0.30
        + (NOISE.ridged(x * 7 + 4, z * 7 - y * 3, 3) - 0.5) * 0.11;
      x += n[0] * d; y += n[1] * d; z += n[2] * d;
      const shade = 0.72 + 0.30 * NOISE.fbm(x * 9 + y * 4, z * 9 - y * 3, 3);
      mb.vert(x, y, z, n[0], n[1], n[2], shadeColor([0.46, 0.30, 0.20], shade), i / seg, j / seg);
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i;
      mb.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  }
  return mb.build();
}

// Surveillance drone: faceted hull, 4 arms, 4 rotors, HDR red optic eyes.
function buildDroneMesh() {
  const mb = new MeshBuilder();
  const hull = [0.30, 0.33, 0.37], dark = [0.13, 0.15, 0.18];
  mb.blob(0, 0, 0, 0.52, 0.26, 0.52, 16, 10, hull, { jitter: 0.10, seed: 5 });
  mb.blob(0, 0.20, 0, 0.28, 0.16, 0.28, 12, 6, shadeColor(hull, 1.35));
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + PI / 4;
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    mb.box(x * 0.45, -0.02, z * 0.45, 0.10, 0.09, 0.72, dark, -a + PI / 2);
    mb.cyl(x, 0.06, z, 0.30, 0.30, 0.045, 16, shadeColor(hull, 0.8), { capBottom: false });
    mb.cyl(x, 0.11, z, 0.07, 0.07, 0.10, 8, [0.62, 0.66, 0.70]);
    for (let r = 0; r < 3; r++) {
      const ra = r * TAU / 3;
      mb.box(x + Math.cos(ra) * 0.22, 0.09, z + Math.sin(ra) * 0.22,
        0.34, 0.018, 0.055, [0.20, 0.22, 0.25], ra);
    }
  }
  // ตาแดง HDR: รอดผ่านพายุฝุ่นและเข้าบลูม (สี >1 ไม่ถูก clamp ก่อนโทนแมป)
  for (const sx of [-1, 1]) mb.blob(sx * 0.17, -0.03, 0.43, 0.085, 0.07, 0.06, 10, 6,
    [3.6, 0.10, 0.07], { shade: false });
  mb.box(0, -0.18, 0.12, 0.24, 0.14, 0.20, dark);
  return mb.build();
}

// Rifle: receiver, barrel, stock, magazine, scope — painted metal with edges.
function buildRifleMesh() {
  const mb = new MeshBuilder();
  const metal = [0.36, 0.39, 0.43], paint = [0.17, 0.19, 0.21];
  mb.box(0, 0, 0, 0.14, 0.18, 0.92, paint);
  mb.box(0, 0.13, -0.05, 0.10, 0.10, 0.70, [0.40, 0.43, 0.46]);
  mb.cyl(0, 0.02, 0.86, 0.035, 0.030, 0.90, 12, metal, { tilt: PI / 2 });
  mb.cyl(0, 0.02, 1.72, 0.055, 0.045, 0.16, 12, [0.24, 0.26, 0.29], { tilt: PI / 2 });
  mb.box(0, -0.04, -0.62, 0.13, 0.22, 0.52, [0.24, 0.18, 0.14]);
  mb.box(0, -0.22, 0.20, 0.10, 0.30, 0.20, [0.22, 0.24, 0.26], 0.25);
  mb.cyl(0, 0.20, 0.12, 0.055, 0.055, 0.42, 12, metal, { tilt: PI / 2 });
  mb.box(0, 0.28, -0.20, 0.05, 0.09, 0.16, paint);
  mb.box(0, -0.14, -0.22, 0.06, 0.12, 0.09, [0.52, 0.44, 0.22]);
  return mb.build();
}

// One traced granite sett (used as an instanced paving tile).
function buildSettMesh() {
  const mb = new MeshBuilder();
  mb.box(0, 0.035, 0, 0.86, 0.07, 0.86, [0.52, 0.50, 0.47], 0, false);
  return mb.build();
}


/* ---------------------------------------------- ตัวละครซามูไร (ใหม่) ---- */
// ดาบคาตานะโค้ง: ใบดาบสันหลัง + คม + ร่องฮามอน + การ์ดสึบะ + ด้ามพันเชือก
function buildKatanaMesh() {
  const mb = new MeshBuilder();
  const steel = [0.86, 0.90, 0.94], edge = [1.02, 1.05, 1.08];
  const seg = 18;
  for (let k = 0; k < seg; k++) {
    const t0 = k / seg, t1 = (k + 1) / seg;
    const P = (t, side, lift) => {
      const len = 1.05 * t;
      const curve = 0.10 * t * t;               // โค้งโซริ
      return [curve + side * 0.026, lift, len];
    };
    const w0 = 0.030 * (1 - t0 * 0.85) + 0.004, w1 = 0.030 * (1 - t1 * 0.85) + 0.004;
    // ใบดาบสี่เหลี่ยมแบน 3 ชั้น (สัน / ข้าง / คม)
    const a = mb.vertexCount;
    mb.vert(P(t0,-w0,0.012)[0], 0.012, P(t0,-w0,0.012)[2], 0, 1, 0, steel, t0, 0);
    mb.vert(P(t0, w0,0.012)[0], 0.012, P(t0, w0,0.012)[2], 0, 1, 0, steel, t0, 1);
    mb.vert(P(t1, w1,0.012)[0], 0.012, P(t1, w1,0.012)[2], 0, 1, 0, steel, t1, 1);
    mb.vert(P(t1,-w1,0.012)[0], 0.012, P(t1,-w1,0.012)[2], 0, 1, 0, steel, t1, 0);
    mb.quad(a, a+1, a+2, a+3);
    const b = mb.vertexCount;
    mb.vert(P(t0,-w0,0.012)[0], 0.012, P(t0,-w0,0.012)[2], -1, 0, 0, shadeColor(steel,0.75), t0, 0);
    mb.vert(P(t0,-w0,-0.014)[0], -0.014, P(t0,-w0,-0.014)[2], -1, 0, 0, shadeColor(steel,0.75), t0, 1);
    mb.vert(P(t1,-w1,-0.014)[0], -0.014, P(t1,-w1,-0.014)[2], -1, 0, 0, shadeColor(steel,0.75), t1, 1);
    mb.vert(P(t1,-w1,0.012)[0], 0.012, P(t1,-w1,0.012)[2], -1, 0, 0, shadeColor(steel,0.75), t1, 0);
    mb.quad(b, b+1, b+2, b+3);
    const c = mb.vertexCount;
    mb.vert(P(t0, w0,0.012)[0], 0.012, P(t0, w0,0.012)[2], 1, 0, 0, edge, t0, 0);
    mb.vert(P(t0, w0,-0.014)[0], -0.014, P(t0, w0,-0.014)[2], 1, 0, 0, edge, t0, 1);
    mb.vert(P(t1, w1,-0.014)[0], -0.014, P(t1, w1,-0.014)[2], 1, 0, 0, edge, t1, 1);
    mb.vert(P(t1, w1,0.012)[0], 0.012, P(t1, w1,0.012)[2], 1, 0, 0, edge, t1, 0);
    mb.quad(c, c+1, c+2, c+3);
    // ฮามอน (ร่องคลื่นคมดาบ)
    if (k % 2 === 0) {
      const d = mb.vertexCount;
      const hy = -0.015 + Math.sin(t0 * 22) * 0.004;
      mb.vert(P(t0, w0*0.7, hy)[0], hy, P(t0, w0*0.7, hy)[2], 0, -1, 0, [0.62,0.70,0.78], t0, 0);
      mb.vert(P(t0, w0*0.7,-0.014)[0], -0.014, P(t0, w0*0.7,-0.014)[2], 0, -1, 0, [0.62,0.70,0.78], t0, 1);
      mb.vert(P(t1, w1*0.7,-0.014)[0], -0.014, P(t1, w1*0.7,-0.014)[2], 0, -1, 0, [0.62,0.70,0.78], t1, 1);
      mb.vert(P(t1, w1*0.7, hy)[0], hy, P(t1, w1*0.7, hy)[2], 0, -1, 0, [0.62,0.70,0.78], t1, 0);
      mb.quad(d, d+1, d+2, d+3);
    }
  }
  // สึบะ (การ์ดกลม) + ด้าม + โคจิริ
  mb.cyl(0, -0.06, -0.045, 0.085, 0.085, 0.10, 12, [0.24, 0.22, 0.20], { shade: false });
  mb.cyl(0, -0.075, -0.36, 0.028, 0.030, 0.31, 8, [0.15, 0.13, 0.12], { tilt: PI/2, shade: false });
  for (let k = 0; k < 7; k++) {
    const z = -0.34 + k * 0.043;
    mb.cyl(0, -0.075, z, 0.033, 0.033, 0.014, 8, [0.42, 0.36, 0.26], { tilt: PI/2, shade: false });
  }
  mb.cyl(0, -0.075, -0.38, 0.036, 0.030, 0.025, 8, [0.30, 0.27, 0.22], { tilt: PI/2, shade: false });
  return mb.build();
}

// ผมยาวสลวย: เส้นผมหลายชั้นพริ้วตามความยาว (อ้างอิงภาพซามูไรผมยาว)
function buildHairMesh() {
  const mb = new MeshBuilder();
  const dark = [0.085, 0.075, 0.070];
  for (let k = 0; k < 14; k++) {
    const a = k * TAU / 14;
    const x = Math.cos(a) * 0.34, z = Math.sin(a) * 0.32;
    const len = 0.42 + (k % 4) * 0.13;
    const sway = 0.06 * Math.sin(k * 1.7);
    mb.cyl(x, -0.03, z, 0.055, 0.010, len, 6, shadeColor(dark, 0.85 + (k % 3) * 0.08),
      { tilt: 0, phase: a, shade: false });
    mb.blob(x + sway, -len, z, 0.045, 0.07, 0.045, 6, 4, shadeColor(dark, 0.9), { shade: false });
  }
  mb.blob(0, 0.16, 0, 0.37, 0.24, 0.35, 12, 7, dark, { jitter: 0.08, seed: 3, shade: false });
  mb.blob(0, 0.34, -0.04, 0.22, 0.12, 0.22, 10, 5, shadeColor(dark, 1.15), { shade: false });
  return mb.build();
}

// เครา + หนวด (ซามูไรในภาพมีเครายาว)
function buildBeardMesh() {
  const mb = new MeshBuilder();
  const c = [0.10, 0.09, 0.085];
  mb.blob(0, -0.20, 0.12, 0.20, 0.22, 0.13, 10, 6, c, { shade: false });
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * 0.075;
    mb.cyl(x, -0.18, 0.20, 0.030, 0.008, 0.22 + (k % 2) * 0.08, 5,
      shadeColor(c, 0.9 + k * 0.02), { shade: false });
  }
  for (const sx of [-1, 1]) mb.box(sx * 0.11, -0.04, 0.17, 0.15, 0.028, 0.05, c, sx * 0.25, false);
  return mb.build();
}

// ฮาโอริคลุมไหล่กว้าง + ชายผ้าพับหลายชั้น
function buildHaoriMesh() {
  const mb = new MeshBuilder();
  const cloth = [0.105, 0.105, 0.115];
  mb.cyl(0, -0.44, 0, 0.62, 0.46, 0.86, 14, cloth, { capTop: true, capBottom: false, shade: true });
  for (let k = 0; k < 6; k++) {
    const a = k * TAU / 6;
    mb.cyl(Math.cos(a) * 0.50, -0.46, Math.sin(a) * 0.48, 0.10, 0.03, 0.55, 6,
      shadeColor(cloth, 0.82 + (k % 3) * 0.07), { shade: false });
  }
  for (const sx of [-1, 1]) {
    mb.box(sx * 0.44, -0.10, 0, 0.42, 0.52, 0.44, shadeColor(cloth, 1.12), 0, false);
    mb.box(sx * 0.26, 0.20, 0.16, 0.20, 0.06, 0.05, [0.55, 0.47, 0.32], 0, false);
  }
  return mb.build();
}

function buildParticleQuad() {
  const mb = new MeshBuilder();
  const base = mb.vertexCount;
  mb.vert(-1, -1, 0, 0, 0, 1, [1, 1, 1], 0, 0);
  mb.vert(1, -1, 0, 0, 0, 1, [1, 1, 1], 1, 0);
  mb.vert(1, 1, 0, 0, 0, 1, [1, 1, 1], 1, 1);
  mb.vert(-1, 1, 0, 0, 0, 1, [1, 1, 1], 0, 1);
  mb.quad(base, base + 1, base + 2, base + 3);
  return mb.build();
}
