/* ============================================================================
 * 30_gl.js — WebGL2 renderer: instanced batches, shadow map, HDR + bloom,
 * ACES composite. Browser-only (uses `gl`, `document` via canvas).
 * ==========================================================================*/
'use strict';

// mat4(16) + colour(3) + params(3: emissive, alpha, tint) = 22 floats.
const INST_FLOATS = 22;
const PART_FLOATS = 10;
const WHITE3 = [1, 1, 1];

class Prog {
  constructor(gl, def) {
    this.gl = gl; this.name = def.name;
    this.p = gl.createProgram();
    const vs = this.compile(gl.VERTEX_SHADER, def.vert);
    const fs = this.compile(gl.FRAGMENT_SHADER, def.frag);
    if (vs && fs) {
      gl.attachShader(this.p, vs); gl.attachShader(this.p, fs);
      gl.linkProgram(this.p);
      if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) {
        console.error(`[${this.name}] link:`, gl.getProgramInfoLog(this.p));
      }
      gl.deleteShader(vs); gl.deleteShader(fs);
    }
    this.u = {};
    for (const n of def.uniforms || []) this.u[n] = gl.getUniformLocation(this.p, n);
  }
  compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(`[${this.name}] compile:`, gl.getShaderInfoLog(s));
      gl.deleteShader(s); return null;
    }
    return s;
  }
  use() { this.gl.useProgram(this.p); return this; }
  set(name, value) {
    const gl = this.gl, loc = this.u[name];
    if (loc === undefined || loc === null) return this;
    if (typeof value === 'number') gl.uniform1f(loc, value);
    else if (value instanceof Float32Array && value.length === 16) gl.uniformMatrix4fv(loc, false, value);
    else if (Array.isArray(value) || value instanceof Float32Array) {
      if (value.length === 2) gl.uniform2fv(loc, value);
      else if (value.length === 3) gl.uniform3fv(loc, value);
      else if (value.length === 4) gl.uniform4fv(loc, value);
      else if (value.length === 16) gl.uniformMatrix4fv(loc, false, value);
    }
    return this;
  }
  tex(name, unit, texture) {
    const gl = this.gl;
    if (this.u[name] === undefined || this.u[name] === null) return this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.u[name], unit);
    return this;
  }
}

class Mesh {
  // `instanced` adds an instance buffer with `stride` floats and `attrs`:
  // [ [location, size, offset], ... ]
  constructor(gl, geom, opts = {}) {
    this.gl = gl;
    this.geom = geom;
    this.stats = opts.stats || null;
    this.count = geom.i.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geom.v, gl.STATIC_DRAW);
    const S = VERT_FLOATS * 4;
    for (const [loc, size, off] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 2, 36]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, off);
    }
    this.ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.i, gl.STATIC_DRAW);
    this.instanced = !!opts.instanced;
    if (this.instanced) {
      this.stride = opts.stride || INST_FLOATS;
      this.instAttrs = opts.attrs || [];
      this.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ARRAY_BUFFER, this.stride * 4 * 4, gl.DYNAMIC_DRAW);
      this.capacity = 4;
      this.bindInstanceAttribs();
    }
    gl.bindVertexArray(null);
    this.instances = 0;
  }
  // ANGLE/Adreno (Android Chrome) ทิ้งการผูก attrib ของ VAO เมื่อ buffer ที่
  // vertexAttribPointer ชี้อยู่ถูก allocate ใหม่ด้วย bufferData → attribute อ่าน
  // เป็นศูนย์ → mat4 ของ instance เป็นศูนย์ → gl_Position หายไปทั้ง batch
  // (static มีแค่ 1 instance จึงไม่เคย reallocate และยังเห็นเสมอ) จึงต้อง
  // ระบุ vertexAttribPointer + divisor ใหม่ทุกครั้งหลัง bufferData
  bindInstanceAttribs() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
    for (const [loc, size, off] of this.instAttrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, this.stride * 4, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
  }
  upload(data, count) {
    const gl = this.gl;
    const len = count * this.stride;
    // ใช้ overload 3 อาร์กิวเมนต์ (WebGL1-compatible) แทน
    // bufferSubData(target,off,src,srcOffset,length) ที่ไดรเวอร์มือถือบางรุ่น
    // ตีความ srcOffset/length เป็นไบต์ → อัปโหลดข้อมูล instance ไม่ครบ
    const view = data.length === len ? data : data.subarray(0, len);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibo);
    if (count > this.capacity) {
      this.capacity = Math.max(count, this.capacity * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.capacity * this.stride * 4, gl.DYNAMIC_DRAW);
      this.bindInstanceAttribs();
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
    this.instances = count;
  }
  bind() { this.gl.bindVertexArray(this.vao); return this; }
  draw() {
    if (this.instanced && this.instances === 0) return;
    const gl = this.gl;
    if (this.instanced) gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0, this.instances);
    else gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    if (this.stats) { this.stats.drawCalls++; this.stats.instances += this.instances || 1; }
  }
}

// Accumulates instance matrices for one mesh, then uploads in one call.
class Batch {
  constructor(mesh, capacity = 512) {
    this.mesh = mesh;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * INST_FLOATS);
    this.n = 0;
  }
  reset() { this.n = 0; return this; }
  grow() {
    const d = new Float32Array(this.capacity * 2 * INST_FLOATS);
    d.set(this.data); this.data = d; this.capacity *= 2;
  }
  add(m, col = WHITE3, emissive = 0, alpha = 1, tint = 1) {
    if (this.n >= this.capacity) this.grow();
    let k = this.n * INST_FLOATS;
    const d = this.data;
    for (let i = 0; i < 16; i++) d[k + i] = m[i];
    d[k + 16] = col[0]; d[k + 17] = col[1]; d[k + 18] = col[2];
    d[k + 19] = emissive; d[k + 20] = alpha; d[k + 21] = tint;
    this.n++;
    return this;
  }
  // Convenience: build the matrix from position / rotation / scale.
  addTRS(x, y, z, rx, ry, rz, sx, sy, sz, col, emissive, alpha, tint, out) {
    const m = out || m4();
    m4compose(m, x, y, z, rx, ry, rz, sx, sy, sz);
    return this.add(m, col, emissive, alpha, tint);
  }
  // start>0 = ข้าม instance ของผู้เล่น (วาดแล้วด้วย solid pass) แต่ยังเก็บไว้ให้ shadow pass
  flush(upload = true, start = 0) {
    if (!this.n || start >= this.n) return;
    if (upload) {
      const view = start ? this.data.subarray(start * INST_FLOATS, this.n * INST_FLOATS) : this.data;
      this.mesh.upload(view, this.n - start);
    }
    this.mesh.bind().draw();
  }
}

// Per-particle instances: pos3 size rot alpha mode col3.
class PBatch {
  constructor(mesh, capacity = 2048) {
    this.mesh = mesh;
    this.capacity = capacity;
    this.data = new Float32Array(capacity * PART_FLOATS);
    this.n = 0;
  }
  reset() { this.n = 0; return this; }
  grow() {
    const d = new Float32Array(this.capacity * 2 * PART_FLOATS);
    d.set(this.data); this.data = d; this.capacity *= 2;
  }
  add(x, y, z, size, rot, alpha, mode, col) {
    if (this.n >= this.capacity) this.grow();
    const k = this.n * PART_FLOATS, d = this.data;
    d[k] = x; d[k + 1] = y; d[k + 2] = z;
    d[k + 3] = size; d[k + 4] = rot; d[k + 5] = alpha; d[k + 6] = mode;
    d[k + 7] = col[0]; d[k + 8] = col[1]; d[k + 9] = col[2];
    this.n++;
  }
  flush() {
    if (!this.n) return;
    this.mesh.upload(this.data, this.n);
    this.mesh.bind().draw();
  }
}

const DYNAMIC_BATCHES = ['box', 'blob', 'cyl', 'sword', 'katana', 'hair', 'beard', 'haori', 'drone', 'rifle'];
// ชิ้นส่วนโมเดลที่ผู้เล่นใช้จริง (วาดซ้ำด้วย pass ที่ไม่พึ่ง instancing)
const CHAR_GEOS = ['box', 'blob', 'cyl', 'sword', 'katana', 'hair', 'beard', 'haori'];

const INST_ATTRS = [
  [4, 4, 0], [5, 4, 4], [6, 4, 8], [7, 4, 12], [8, 3, 16], [9, 3, 19],
];
const PART_ATTRS = [
  [4, 3, 0], [5, 1, 3], [6, 1, 4], [7, 1, 5], [8, 1, 6], [9, 3, 7],
];

function makeTarget(gl, w, h, opts = {}) {
  const { depth = false, float = false, filter = gl.LINEAR } = opts;
  const fb = gl.createFramebuffer();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internal = float ? gl.RGBA16F : gl.RGBA8;
  const type = float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (depth) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  // มือถือบางรุ่นรายงาน EXT_color_buffer_float แต่ FBO RGBA16F ไม่สมบูรณ์
  // → จะได้จอดำเงียบ ๆ ตรวจสถานะแล้วถอยไปใช้ RGBA8 แทน
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    if (rb) gl.deleteRenderbuffer(rb);
    if (float) return makeTarget(gl, w, h, { ...opts, float: false });
    if (depth) return makeTarget(gl, w, h, { ...opts, depth: false });
  }
  return { fb, tex, rb, w, h };
}

function disposeTarget(gl, t) {
  if (!t) return;
  gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex);
  if (t.rb) gl.deleteRenderbuffer(t.rb);
}

class Renderer {
  constructor(canvas, world, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('ต้องใช้เบราว์เซอร์ที่รองรับ WebGL2');
    this.gl = gl;
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float');
    this.stats = { drawCalls: 0, instances: 0, lodNear: 0, lodFar: 0 };
    this.progs = {};
    for (const name of SHADER_ORDER) this.progs[name] = new Prog(gl, { name, ...SHADERS[name] });

    // Geometry
    const M = (g, inst = false, stride = INST_FLOATS, attrs = INST_ATTRS) =>
      new Mesh(gl, g, { instanced: inst, stride, attrs, stats: this.stats });
    this.meshes = {
      terrain: M(world.terrain), far: M(world.far), water: M(world.water), sky: M(world.sky),
      static: M(world.static, true),
      trees: world.treeGeos.map((g) => M(g, true)),
      trees1: world.treeLOD[1].map((g) => M(g, true)),
      trees2: world.treeLOD[2].map((g) => M(g, true)),
      rocks: world.rockGeos.map((g) => M(g, true)),
      rocks1: world.rockLOD[1].map((g) => M(g, true)),
      lanterns: world.lanternGeos.map((g) => M(g, true)),
      grass: M(world.misc.grass, true),
      grass1: M(world.grassLOD[1], true),
      grass2: M(world.grassLOD[2], true),
      flower: M(world.misc.flower, true),
      flower1: M(world.flowerLOD[1], true),
      chest: M(world.misc.chest, true),
      bird: M(world.misc.bird, true),
      box: M(world.partGeos.box, true),
      blob: M(world.partGeos.blob, true),
      cyl: M(world.partGeos.cyl, true),
      sword: M(world.partGeos.sword, true),
      katana: M(world.partGeos.katana, true), hair: M(world.partGeos.hair, true),
      beard: M(world.partGeos.beard, true), haori: M(world.partGeos.haori, true),
      cliff: M(buildCliffCubeMesh(14), true),
      drone: M(buildDroneMesh(), true),
      rifle: M(buildRifleMesh(), true),
      sett: M(buildSettMesh(), true),
      quad: M(world.quad, true, PART_FLOATS, PART_ATTRS),
      screen: M(buildScreenQuad()),
    };
    this.batches = {};
    for (const [k, m] of Object.entries(this.meshes)) {
      if (Array.isArray(m)) this.batches[k] = m.map((x) => new Batch(x, 256));
      else if (m.instanced && k !== 'quad') this.batches[k] = new Batch(m, 512);
    }
    // VAO แบบไม่มี instance attribute สำหรับโมเดลผู้เล่น: ใช้ uniform mat4
    // ทีละชิ้น → รอดแม้ drawElementsInstanced/vertexAttribDivisor ของไดรเวอร์พัง
    this.solidMeshes = {};
    for (const k of CHAR_GEOS) this.solidMeshes[k] = new Mesh(gl, world.partGeos[k]);
    this.playerParts = [];
    this.playerRec = {};
    for (const k of CHAR_GEOS) {
      this.playerRec[k] = {
        add: (m, col, em, alpha, mat) => this.playerParts.push({
          g: k, m: m.slice(), col: [col[0], col[1], col[2]], params: [em, alpha, mat],
        }),
      };
    }
    this.pbatch = new PBatch(this.meshes.quad, 3000);

    // Shadow map
    this.shadowSize = opts.shadowSize || 1024;
    this.shadow = this.makeShadow(this.shadowSize);
    // Code-grown textures (base64 PNGs made by tools/make-textures.py).
    this.textures = { bark: this.loadTexture(TEX.bark, [110, 84, 62]), stone: this.loadTexture(TEX.stone, [100, 98, 92]),
      pbr: this.loadTexture(TEX.pbr, [128, 128, 255]),
      atlas: this.loadTexture(TEX.atlas, [140, 110, 80]),
      atlasPBR: this.loadTexture(TEX.atlasPBR, [128, 128, 255]) };
    this.textureReady = 0;
    this.hdr = null; this.bloomA = null; this.bloomB = null; this.refract = null; this.reflect = null;
    this.w = 0; this.h = 0; this.dpr = 1;

    this.common = {
      uSunDir: [0.4, 0.8, 0.3], uSunCol: [1.0, 0.92, 0.78], uAmbient: [0.36, 0.40, 0.46],
      uFogCol: [0.86, 0.88, 0.90], uFogDensity: 0.00004, uTime: 0,
      uCamPos: [0, 20, 50], uVP: m4(), uLightVP: m4(),
      uSkyTop: [0.18, 0.32, 0.48], uSkyHorizon: [0.72, 0.76, 0.74], uCloud: 0.65,
      uExposure: 1.42, uBloomAmt: 0.30, uVignette: 0.18, uTint: [1, 1, 1], uNearFade: 0.4,
      uCamRight: [1, 0, 0], uCamUp: [0, 1, 0],
      uDetail: 0.85, uSSS: 1, uResolution: [1280, 720], uWaveAmp: 1,
      uFogHeight: 0.000015, uSunScreen: [0.74, 0.24], uGodRay: 0.55, uGrade: [0, 1, 1.01],
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720, opts.dpr || 1);
  }

  // Upload a 1x1 placeholder immediately, then replace it when the browser
  // decodes the embedded PNG. Falls back gracefully in headless environments.
  loadTexture(uri, rgb) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([rgb[0], rgb[1], rgb[2], 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (typeof Image !== 'undefined' && uri && uri.length > 128) {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            this.textureReady++;
            if (gl.getError && gl.getError() !== gl.NO_ERROR) console.warn('[wuxia] texture upload');
          } catch (e) { console.warn('[wuxia] texture decode:', e); }
        };
        img.onerror = () => console.warn('[wuxia] embedded PNG failed to decode');
        img.src = uri;
      } catch (e) { /* no DOM image support: procedural detail still works */ }
    }
    return tex;
  }

  bindTextures(p) {
    p.tex('uShadowMap', 0, this.shadow.tex);
    p.tex('uBarkTex', 2, this.textures.bark);
    p.tex('uStoneTex', 3, this.textures.stone);
    p.tex('uPBRTex', 6, this.textures.pbr);
    p.tex('uAtlasTex', 7, this.textures.atlas);
    p.tex('uAtlasPBR', 8, this.textures.atlasPBR);
    return p;
  }

  makeShadow(size) {
    const gl = this.gl;
    const fb = gl.createFramebuffer();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    // GPU มือถือบางรุ่นไม่รองรับ depth-only FBO ที่ DEPTH_COMPONENT24
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
      const s2 = Math.max(256, size >> 1);
      const fb2 = gl.createFramebuffer(), tex2 = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, s2, s2, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb2);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex2, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fb: fb2, tex: tex2, size: s2 };
    }
    return { fb, tex, size };
  }

  resize(cw, ch, dpr = 1) {
    const gl = this.gl;
    dpr = clamp(dpr, 0.5, 2);
    const w = Math.max(2, Math.floor(cw * dpr)), h = Math.max(2, Math.floor(ch * dpr));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = w; this.canvas.height = h;
    if (this.hdr) disposeTarget(gl, this.hdr);
    if (this.bloomA) disposeTarget(gl, this.bloomA);
    if (this.bloomB) disposeTarget(gl, this.bloomB);
    const flt = this.floatOK;
    this.hdr = makeTarget(gl, w, h, { depth: true, float: flt });
    const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
    this.bloomA = makeTarget(gl, bw, bh, { float: flt });
    this.bloomB = makeTarget(gl, bw, bh, { float: flt });
    if (this.refract) disposeTarget(gl, this.refract);
    this.refract = makeTarget(gl, Math.max(2, Math.floor(w * 0.75)), Math.max(2, Math.floor(h * 0.75)), { float: flt });
    if (this.reflect) disposeTarget(gl, this.reflect);
    this.reflect = makeTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), { depth: true, float: flt });
    // เริ่มด้วยสีหมอก เพื่อให้เชเดอร์น้ำมีภาพสะท้อนที่ใช้ได้เสมอ
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflect.fb);
    gl.viewport(0, 0, this.reflect.w, this.reflect.h);
    gl.clearColor(this.common.uFogCol[0], this.common.uFogCol[1], this.common.uFogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---- planar reflections: render the world mirrored about the water plane ----
  planarReflection(names) {
    const gl = this.gl, t = this.reflect;
    if (!t) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, t.w, t.h);
    gl.clearColor(this.common.uFogCol[0], this.common.uFogCol[1], this.common.uFogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    // y' = 2*WATER_LEVEL - y ; composed with the real camera VP.
    const M = m4();
    M[0] = 1; M[5] = -1; M[10] = 1; M[15] = 1; M[13] = 2 * WATER_LEVEL;
    const reflVP = m4();
    m4mul(reflVP, this.common.uVP, M);
    const oldVP = this.common.uVP;
    this.common.uVP = reflVP;
    gl.cullFace(gl.FRONT);          // mirrored geometry reverses winding
    this.drawFar();
    this.drawTerrain();
    this.drawBatches(names);
    this.drawCharacters(false);
    this.drawPlayerSolid(this.playerParts);
    gl.cullFace(gl.BACK);
    this.common.uVP = oldVP;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fb);
    gl.viewport(0, 0, this.w, this.h);
  }

  setCommon(obj) { Object.assign(this.common, obj); }
  applyCommon(p) {
    const c = this.common;
    for (const n of Object.keys(p.u)) {
      if (n === 'uShadowMap') continue;
      if (c[n] !== undefined) p.set(n, c[n]);
    }
  }

  // ---- shadow pass: all opaque instanced batches rendered from the sun -----
  shadowPass(drawBatches) {
    const gl = this.gl, s = this.shadow;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.viewport(0, 0, s.size, s.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // ต้องคูลเหมือน pass หลักพอดี: เมื่อก่อน disable(CULL_FACE) ทำให้ด้านหลัง
    // ของหญ้า/หลังคา/โดมไปลง depth map → เกิด "เงาที่สร้างขึ้นมาเอง" ลอยเกลื่อนแผนที่
    // (ตัวต้นไม้ถูกคูลแต่เงายังอยู่) นี่คือสาเหตุของเงาบัคในภาพจอมือถือ
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    const p = this.progs.shadow.use();
    p.set('uLightVP', this.common.uLightVP);
    drawBatches(p, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  beginScene() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(this.common.uFogCol[0], this.common.uFogCol[1], this.common.uFogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }

  drawSky() {
    const gl = this.gl;
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    const p = this.progs.sky.use();
    this.applyCommon(p);
    this.meshes.sky.bind().draw();
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }
  drawFar() {
    const p = this.progs.far.use(); this.applyCommon(p);
    this.meshes.far.bind().draw();
  }
  drawTerrain() {
    const p = this.progs.terrain.use(); this.applyCommon(p); this.bindTextures(p);
    this.meshes.terrain.bind().draw();
  }
  drawStatic() {
    const p = this.progs.main.use(); this.applyCommon(p); this.bindTextures(p);
    this.batches.static.flush(false);
  }
  drawBatchGroup(name, kind) {
    const p = this.progs.main.use(); this.applyCommon(p); this.bindTextures(p);
    const b = this.batches[name];
    if (kind === undefined) b.flush(false);
    else b[kind].flush(false);
  }
  drawBatches(names) {
    const p = this.progs.main.use(); this.applyCommon(p); this.bindTextures(p);
    for (const n of names) {
      const b = this.batches[n];
      if (DYNAMIC_BATCHES.includes(n)) continue;   // วาดใน drawCharacters แทน
      const up = n === 'cliff' || n === 'sett';
      if (Array.isArray(b)) for (const x of b) x.flush(up);
      else b.flush(up);
    }
  }
  // ตัวละคร = ส่วนที่ผู้ใช้รายงานว่าหายไป วาดแบบสองด้าน + อัปโหลดเองทุกเฟรม
  // (ไม่พึ่ง shadow pass, ไม่สนทิศทาง winding ของกระดูกที่หมุน/สเกลไม่สม่ำเสมอ)
  drawCharacters(upload = true, startMap = null) {
    const gl = this.gl;
    const p = this.progs.main.use(); this.applyCommon(p); this.bindTextures(p);
    gl.disable(gl.CULL_FACE);
    for (const n of DYNAMIC_BATCHES) {
      const b = this.batches[n];
      if (b) b.flush(upload, (startMap && startMap[n]) || 0);
    }
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }
  // โมเดลซามูไรผู้เล่น: วาดทีละชิ้น ไม่พึ่ง instance buffer / divisor เลย
  drawPlayerSolid(parts) {
    if (!parts || !parts.length) return;
    const gl = this.gl;
    const p = this.progs.solid.use();
    this.applyCommon(p);
    gl.disable(gl.CULL_FACE);
    for (const q of parts) {
      const m = this.solidMeshes[q.g];
      if (!m) continue;
      p.set('uModel', q.m).set('uCol', q.col).set('uParams', q.params);
      m.bind().draw();
    }
    gl.enable(gl.CULL_FACE);
  }
  // Copy the opaque scene for the water's refraction/reflection lookups.
  captureRefraction() {
    const gl = this.gl;
    this.drawQuad(this.refract, this.hdr.tex, { dir: [0, 0], threshold: 0 });
    // Restore the HDR framebuffer: the water and particle passes must keep
    // drawing into the scene, not into the copy we just made.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fb);
    gl.viewport(0, 0, this.w, this.h);
  }
  drawWater() {
    const gl = this.gl;
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const p = this.progs.water.use(); this.applyCommon(p);
    p.tex('uSceneTex', 4, this.refract.tex);
    p.tex('uReflectTex', 5, this.reflect.tex);
    this.meshes.water.bind().draw();
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  // Additive/alpha particle passes: bAdd + bAlpha + rain/snow (alpha)
  drawParticles(bAdd, bAlpha, bRain) {
    const gl = this.gl;
    const p = this.progs.part.use(); this.applyCommon(p);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    bAdd.flush();
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    bAlpha.flush();
    if (bRain) bRain.flush();
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
  drawQuad(target, tex, opts = {}) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    const w = target ? target.w : this.w, h = target ? target.h : this.h;
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const p = opts.prog || this.progs.blur;
    p.use().tex(opts.texName || 'uTex', 0, tex);
    if (opts.dir) p.set('uDir', opts.dir);
    if (opts.threshold !== undefined) p.set('uThreshold', opts.threshold);
    this.meshes.screen.bind().draw();
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }
  post() {
    const gl = this.gl, bw = this.bloomA.w, bh = this.bloomA.h;
    // Bright extract + first blur
    this.drawQuad(this.bloomA, this.hdr.tex, { dir: [1 / bw, 0], threshold: 1.05 });
    this.drawQuad(this.bloomB, this.bloomA.tex, { dir: [1.4 / bw, 0], threshold: 0 });
    this.drawQuad(this.bloomA, this.bloomB.tex, { dir: [0, 1.4 / bh], threshold: 0 });
    // Final composite to screen
    // ต้อง useProgram ก่อน set uniform เสมอ: gl.uniform* ใช้โปรแกรมที่ผูกอยู่
    // (เดิม applyCommon ถูกเรียกตอน blur ยังผูกอยู่ → uExposure/uTint เป็น 0 → จอดำ)
    const p = this.progs.composite.use();
    this.applyCommon(p);
    p.tex('uScene', 0, this.hdr.tex).tex('uBloom', 1, this.bloomA.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    this.meshes.screen.bind().draw();
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }
  resetBatches() {
    for (const b of Object.values(this.batches)) {
      if (Array.isArray(b)) for (const x of b) x.reset(); else b.reset();
    }
    this.pbatch.reset();
    this.pAdd && this.pAdd.reset();
    this.pAlpha && this.pAlpha.reset();
  }
}

function buildScreenQuad() {
  const mb = new MeshBuilder();
  const b = mb.vertexCount;
  mb.vert(-1, -1, 0, 0, 0, 1, [1, 1, 1], 0, 0);
  mb.vert(1, -1, 0, 0, 0, 1, [1, 1, 1], 1, 0);
  mb.vert(1, 1, 0, 0, 0, 1, [1, 1, 1], 1, 1);
  mb.vert(-1, 1, 0, 0, 0, 1, [1, 1, 1], 0, 1);
  mb.quad(b, b + 1, b + 2, b + 3);
  return mb.build();
}

function resetAllBatches(R) {
  for (const b of Object.values(R.batches)) {
    if (Array.isArray(b)) for (const x of b) x.reset(); else b.reset();
  }
}
