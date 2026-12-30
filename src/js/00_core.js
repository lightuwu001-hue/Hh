/* ============================================================================
 * 00_core.js — math, noise, rng, colour.  Pure module (runs in Node too).
 * ==========================================================================*/
'use strict';

const TAU = Math.PI * 2;
const PI = Math.PI;
const DEG = PI / 180;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function invLerp(a, b, v) { return (v - a) / (b - a); }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-9));
  return t * t * (3 - 2 * t);
}
function smootherstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-9));
  return t * t * t * (t * (t * 6 - 15) + 10);
}
function mod(a, n) { return ((a % n) + n) % n; }
function sign(x) { return x < 0 ? -1 : (x > 0 ? 1 : 0); }
function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }
function approach(cur, target, rate) {
  if (cur < target) return Math.min(cur + rate, target);
  return Math.max(cur - rate, target);
}
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInCubic(t) { return t * t * t; }
function easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

/* ---------------------------------------------------------------- RNG ---- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function hash3i(x, y, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* -------------------------------------------------------------- Noise ---- */
class Noise2 {
  constructor(seed = 1337) {
    const rnd = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.perm = new Uint8Array(512);
    this.gx = new Float32Array(512);
    this.gy = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      const v = this.perm[i] = p[i & 255];
      const a = (v / 256) * TAU;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }
  n(x, y) {
    const X = Math.floor(x), Y = Math.floor(y);
    const fx = x - X, fy = y - Y;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const xi = X & 255, yi = Y & 255;
    const a = this.perm[xi] + yi, b = this.perm[xi + 1] + yi;
    const n00 = this.gx[a] * fx + this.gy[a] * fy;
    const n10 = this.gx[b] * (fx - 1) + this.gy[b] * fy;
    const n01 = this.gx[a + 1] * fx + this.gy[a + 1] * (fy - 1);
    const n11 = this.gx[b + 1] * (fx - 1) + this.gy[b + 1] * (fy - 1);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.4;
  }
  fbm(x, y, oct = 4, lac = 2.03, gain = 0.5) {
    let a = 0.5, f = 1, s = 0, norm = 0;
    for (let i = 0; i < oct; i++) { s += a * this.n(x * f, y * f); norm += a; a *= gain; f *= lac; }
    return s / norm;
  }
  ridged(x, y, oct = 4, lac = 2.07, gain = 0.5) {
    let a = 0.5, f = 1, s = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const v = 1 - Math.abs(this.n(x * f, y * f));
      s += a * v * v; norm += a; a *= gain; f *= lac;
    }
    return s / norm;
  }
  billow(x, y, oct = 4) {
    let a = 0.5, f = 1, s = 0, norm = 0;
    for (let i = 0; i < oct; i++) { s += a * Math.abs(this.n(x * f, y * f)); norm += a; a *= 0.5; f *= 2.1; }
    return s / norm;
  }
}
const NOISE = new Noise2(20240229);
const NOISE_B = new Noise2(777);

function fbm2(x, y, oct = 4) { return NOISE.fbm(x, y, oct); }
function ridged2(x, y, oct = 4) { return NOISE.ridged(x, y, oct); }
function warpFbm(x, y, oct = 4, amt = 0.6) {
  const wx = NOISE_B.n(x * 0.5 + 5.2, y * 0.5 - 1.3);
  const wy = NOISE_B.n(x * 0.5 - 3.7, y * 0.5 + 9.1);
  return NOISE.fbm(x + wx * amt, y + wy * amt, oct);
}

/* --------------------------------------------------------------- Vec3 ---- */
function v3(x = 0, y = 0, z = 0) { return { x, y, z }; }
function vset(o, x, y, z) { o.x = x; o.y = y; o.z = z; return o; }
function vcopy(o, a) { o.x = a.x; o.y = a.y; o.z = a.z; return o; }
function vclone(a) { return { x: a.x, y: a.y, z: a.z }; }
function vadd(o, a, b) { o.x = a.x + b.x; o.y = a.y + b.y; o.z = a.z + b.z; return o; }
function vsub(o, a, b) { o.x = a.x - b.x; o.y = a.y - b.y; o.z = a.z - b.z; return o; }
function vscale(o, a, s) { o.x = a.x * s; o.y = a.y * s; o.z = a.z * s; return o; }
function vdot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function vcross(o, a, b) {
  const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
  o.x = x; o.y = y; o.z = z; return o;
}
function vlen(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
function vlen2(a) { return a.x * a.x + a.y * a.y + a.z * a.z; }
function vnorm(o, a) {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) || 1;
  o.x = a.x / l; o.y = a.y / l; o.z = a.z / l; return o;
}
function vlerp(o, a, b, t) { o.x = lerp(a.x, b.x, t); o.y = lerp(a.y, b.y, t); o.z = lerp(a.z, b.z, t); return o; }
function vdist(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
function vdist2(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; }
function vdistXZ(a, b) { const dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }
function vrotY(o, a, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  o.x = a.x * c - a.z * s; o.y = a.y; o.z = a.x * s + a.z * c; return o;
}
function vclampLen(o, a, max) {
  const l = vlen(a);
  if (l > max) { const s = max / l; o.x = a.x * s; o.y = a.y * s; o.z = a.z * s; }
  else { o.x = a.x; o.y = a.y; o.z = a.z; }
  return o;
}

/* --------------------------------------------------------------- Mat4 ---- */
function m4() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; }
function m4identity(o) {
  o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = 1; o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = 1; o[11] = 0;
  o[12] = 0; o[13] = 0; o[14] = 0; o[15] = 1;
  return o;
}
function m4mul(o, a, b) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3],
    a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
    a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11],
    a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
    o[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    o[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    o[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    o[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  }
  return o;
}
function m4perspective(o, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  o[0] = f / aspect; o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = f; o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = (far + near) * nf; o[11] = -1;
  o[12] = 0; o[13] = 0; o[14] = 2 * far * near * nf; o[15] = 0;
  return o;
}
function m4ortho(o, l, r, b, t, n, f) {
  const lr = 1 / (l - r), bt = 1 / (b - t), nf = 1 / (n - f);
  o[0] = -2 * lr; o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = -2 * bt; o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = 2 * nf; o[11] = 0;
  o[12] = (l + r) * lr; o[13] = (t + b) * bt; o[14] = (f + n) * nf; o[15] = 1;
  return o;
}
function m4lookAt(o, eye, center, up) {
  let z0 = eye.x - center.x, z1 = eye.y - center.y, z2 = eye.z - center.z;
  let len = Math.sqrt(z0 * z0 + z1 * z1 + z2 * z2) || 1;
  z0 /= len; z1 /= len; z2 /= len;
  let x0 = up.y * z2 - up.z * z1, x1 = up.z * z0 - up.x * z2, x2 = up.x * z1 - up.y * z0;
  len = Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2);
  if (len < 1e-6) { x0 = 1; x1 = 0; x2 = 0; } else { x0 /= len; x1 /= len; x2 /= len; }
  const y0 = z1 * x2 - z2 * x1, y1 = z2 * x0 - z0 * x2, y2 = z0 * x1 - z1 * x0;
  o[0] = x0; o[1] = y0; o[2] = z0; o[3] = 0;
  o[4] = x1; o[5] = y1; o[6] = z1; o[7] = 0;
  o[8] = x2; o[9] = y2; o[10] = z2; o[11] = 0;
  o[12] = -(x0 * eye.x + x1 * eye.y + x2 * eye.z);
  o[13] = -(y0 * eye.x + y1 * eye.y + y2 * eye.z);
  o[14] = -(z0 * eye.x + z1 * eye.y + z2 * eye.z);
  o[15] = 1;
  return o;
}
// Compose T * Ry * Rx * Rz * S
function m4compose(o, px, py, pz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  const m00 = cy * cz + syr * sxr * szr;
  const m01 = cx * szr;
  const m02 = -syr * cz + cy * sxr * szr;
  const m10 = -cy * szr + syr * sxr * cz;
  const m11 = cx * cz;
  const m12 = syr * szr + cy * sxr * cz;
  const m20 = syr * cx;
  const m21 = -sxr;
  const m22 = cy * cx;
  o[0] = m00 * sx; o[1] = m01 * sx; o[2] = m02 * sx; o[3] = 0;
  o[4] = m10 * sy; o[5] = m11 * sy; o[6] = m12 * sy; o[7] = 0;
  o[8] = m20 * sz; o[9] = m21 * sz; o[10] = m22 * sz; o[11] = 0;
  o[12] = px; o[13] = py; o[14] = pz; o[15] = 1;
  return o;
}
function m4invert(o, a) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3],
    a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
    a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11],
    a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
    b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
    b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
    b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return m4identity(o);
  det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return o;
}
function m4transpose(o, a) {
  if (o === a) {
    const a01 = a[1], a02 = a[2], a03 = a[3], a12 = a[6], a13 = a[7], a23 = a[11];
    o[1] = a[4]; o[2] = a[8]; o[3] = a[12];
    o[4] = a01; o[6] = a[9]; o[7] = a[13];
    o[8] = a02; o[9] = a12; o[11] = a[14];
    o[12] = a03; o[13] = a13; o[14] = a23;
  } else {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = a[i * 4 + j];
  }
  return o;
}
function m4point(o, m, x, y, z) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  o.x = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
  o.y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
  o.z = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
  return o;
}
function m4dir(o, m, x, y, z) {
  o.x = m[0] * x + m[4] * y + m[8] * z;
  o.y = m[1] * x + m[5] * y + m[9] * z;
  o.z = m[2] * x + m[6] * y + m[10] * z;
  return o;
}
function m4getTranslation(o, m) { o.x = m[12]; o.y = m[13]; o.z = m[14]; return o; }

/* -------------------------------------------------------------- Colour --- */
function hsl2rgb(h, s, l) {
  h = mod(h, 1); s = clamp01(s); l = clamp01(l);
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    t = mod(t, 1);
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
function rgb2css(c, a) {
  const r = Math.round(clamp01(c[0]) * 255), g = Math.round(clamp01(c[1]) * 255), b = Math.round(clamp01(c[2]) * 255);
  return a === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}
function shadeColor(c, f) { return [clamp01(c[0] * f), clamp01(c[1] * f), clamp01(c[2] * f)]; }
function lerpColor(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function mixPalette(stops, t) {
  t = clamp01(t);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const k = (t - a[0]) / ((b[0] - a[0]) || 1);
      return lerpColor(a[1], b[1], k);
    }
  }
  return stops[stops.length - 1][1].slice();
}
function hex2rgb(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* --------------------------------------------------------------- Misc ---- */
function aabb2(px, pz, minx, minz, maxx, maxz) { return px >= minx && px <= maxx && pz >= minz && pz <= maxz; }
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = clamp01(t);
  const qx = ax + dx * t, qz = az + dz * t;
  return Math.hypot(px - qx, pz - qz);
}
function fmtNum(n) { return n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)); }
