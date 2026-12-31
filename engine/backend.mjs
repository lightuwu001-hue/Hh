/* ============================================================================
 * backend.mjs — GPU backend แยกไฟล์ ใช้ซ้ำได้จริง (WebGL2)
 * ไม่พึ่งโกลบอลของเกม: รับ gl context ธรรมดา + กราฟ pass จาก graph.mjs
 * จัดการ program / mesh / instanced batch / FBO / state และรันกราฟตามลำดับ
 * ==========================================================================*/
'use strict';
import { PASS_GRAPH, validatePassGraph } from './graph.mjs';
import { clamp } from './core.mjs';

export const INST_FLOATS = 22;

export class GLBackend {
  constructor(gl, opts = {}) {
    this.gl = gl; this.programs = new Map(); this.meshes = new Map(); this.targets = new Map();
    this.handlers = new Map(); this.common = {}; this.textureUnits = new Map();
    this.passLog = []; this.errors = [];
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float');
    this.w = 0; this.h = 0;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    if (opts.width) this.resize(opts.width, opts.height || opts.width, opts.dpr || 1);
  }
  /* ---- shader programs ---- */
  program(name, def) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, def.vert], [gl.FRAGMENT_SHADER, def.frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) this.errors.push(`${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) this.errors.push(`${name} link: ${gl.getProgramInfoLog(p)}`);
    const u = {};
    for (const n of def.uniforms || []) u[n] = gl.getUniformLocation(p, n);
    const obj = { name, p, u, def };
    this.programs.set(name, obj); return obj;
  }
  use(name) { const o = this.programs.get(name); if (o) this.gl.useProgram(o.p); return o; }
  setCommon(obj) { Object.assign(this.common, obj); }
  applyCommon(prog) {
    if (typeof prog === 'string') prog = this.programs.get(prog);
    if (!prog) return;
    for (const n of Object.keys(prog.u)) {
      const loc = prog.u[n], v = this.common[n];
      if (!loc || v === undefined || n === 'uShadowMap') continue;
      const gl = this.gl;
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (Array.isArray(v) || v instanceof Float32Array) {
        if (v.length === 2) gl.uniform2fv(loc, v);
        else if (v.length === 3) gl.uniform3fv(loc, v);
        else if (v.length === 4) gl.uniform4fv(loc, v);
        else if (v.length === 16) gl.uniformMatrix4fv(loc, false, v);
      }
    }
  }
  tex(progName, uniform, unit, tex) {
    const p = this.programs.get(progName), gl = this.gl;
    if (!p || !p.u[uniform]) return;
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.u[uniform], unit); this.textureUnits.set(uniform, unit);
  }
  /* ---- geometry ---- */
  mesh(name, geom, opts = {}) {
    const gl = this.gl;
    const m = { name, count: geom.i.length, vao: gl.createVertexArray(), instanced: !!opts.instanced,
      stride: opts.stride || INST_FLOATS, attrs: opts.attrs || [], instances: 0, capacity: 4 };
    gl.bindVertexArray(m.vao);
    m.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferData(gl.ARRAY_BUFFER, geom.v, gl.STATIC_DRAW);
    const S = (opts.vertFloats || 11) * 4;
    for (const [loc, size, off] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 2, 36]]) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, off);
    }
    m.ebo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.i, gl.STATIC_DRAW);
    if (m.instanced) {
      m.ibo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo);
      gl.bufferData(gl.ARRAY_BUFFER, m.stride * 4 * 4, gl.DYNAMIC_DRAW);
      for (const [loc, size, off] of m.attrs) {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, m.stride * 4, off * 4);
        gl.vertexAttribDivisor(loc, 1);
      }
    }
    gl.bindVertexArray(null);
    this.meshes.set(name, m); return m;
  }
  upload(name, data, count) {
    const m = this.meshes.get(name), gl = this.gl;
    if (!m || !m.instanced || !count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo);
    if (count > m.capacity) {
      m.capacity = Math.max(count, m.capacity * 2);
      gl.bufferData(gl.ARRAY_BUFFER, m.capacity * m.stride * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * m.stride);
    m.instances = count;
  }
  draw(name) {
    const m = this.meshes.get(name), gl = this.gl;
    if (!m) { this.errors.push(`draw: ไม่มี mesh ${name}`); return; }
    if (m.instanced && m.instances === 0) return;
    gl.bindVertexArray(m.vao);
    if (m.instanced) gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.instances);
    else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }
  /* ---- render targets ---- */
  target(name, w, h, opts = {}) {
    const gl = this.gl, { depth = false, float = false, filter = gl.LINEAR } = opts;
    const fb = gl.createFramebuffer(), tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA,
      float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      // ถอยกลับเหมือนเกมจริง: RGBA16F → RGBA8 → ไม่มี depth
      gl.deleteFramebuffer(fb); gl.deleteTexture(tex); if (rb) gl.deleteRenderbuffer(rb);
      if (float) return this.target(name, w, h, { ...opts, float: false });
      if (depth) return this.target(name, w, h, { ...opts, depth: false });
    }
    const o = { name, fb, tex, rb, w, h, float, depth };
    this.targets.set(name, o); return o;
  }
  resize(w, h, dpr = 1) {
    const gl = this.gl; dpr = clamp(dpr, 0.5, 2);
    this.w = Math.max(2, Math.floor(w * dpr)); this.h = Math.max(2, Math.floor(h * dpr));
    const f = this.floatOK, W = this.w, H = this.h;
    this.target('hdr', W, H, { depth: true, float: f });
    this.target('bloomA', Math.max(2, W >> 2), Math.max(2, H >> 2), { float: f });
    this.target('bloomB', Math.max(2, W >> 2), Math.max(2, H >> 2), { float: f });
    this.target('refract', Math.max(2, Math.floor(W * 0.75)), Math.max(2, Math.floor(H * 0.75)), { float: f });
    this.target('reflect', Math.max(2, W >> 1), Math.max(2, H >> 1), { depth: true, float: f });
    const s = Math.max(256, Math.min(4096, W > 1800 ? 4096 : 2048));
    const st = gl.createFramebuffer(), stex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, stex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, s, s, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, st);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, stex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.checkFramebufferStatus(gl.FRAMEBUFFER); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.targets.set('shadow', { name: 'shadow', fb: st, tex: stex, w: s, h: s, depth: true });
    this.targets.set('screen', { name: 'screen', fb: null, tex: null, w: W, h: H });
  }
  /* ---- pass graph execution ---- */
  onPass(id, fn) { this.handlers.set(id, fn); return this; }
  execute(graph = PASS_GRAPH) {
    const v = validatePassGraph(graph);
    if (!v.ok) { this.errors.push(...v.errors); return this.passLog; }
    const gl = this.gl;
    this.passLog.length = 0;
    for (const p of graph) {
      const t = this.targets.get(p.target);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
      gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h);
      if (p.cull) { gl.enable(gl.CULL_FACE); gl.cullFace(p.cull === 'FRONT' ? gl.FRONT : gl.BACK); }
      else gl.disable(gl.CULL_FACE);
      if (p.depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
      if (p.clear) {
        const mask = p.clear === 'COLOR|DEPTH' ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT
          : (p.clear === 'DEPTH' ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT);
        gl.clear(mask);
      }
      if (p.program) { const prog = this.use(p.program); if (prog) this.applyCommon(prog); }
      const h = this.handlers.get(p.id);
      if (h) h(this, p);
      this.passLog.push({ id: p.id, target: p.target, program: p.program || null, cull: p.cull || false });
    }
    return this.passLog;
  }
}
