/* ============================================================================
 * mockgl.mjs — WebGL2 จำลองสำหรับทดสอบ backend โดยไม่ต้องมี GPU/เบราว์เซอร์
 * จำลองกฎจริง: uniform ใช้ได้เฉพาะโปรแกรมที่ผูกอยู่, FBO completeness, state
 * ==========================================================================*/
'use strict';

export const GL_CONST = {
  VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30, COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
  ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, STATIC_DRAW: 0x88E4, DYNAMIC_DRAW: 0x88E8,
  FLOAT: 0x1406, UNSIGNED_INT: 0x1405, UNSIGNED_BYTE: 0x1401, TRIANGLES: 4, TEXTURE_2D: 0x0DE1,
  TEXTURE0: 0x84C0, RGBA: 0x1908, RGBA8: 0x8058, RGBA16F: 0x881A, HALF_FLOAT: 0x140B,
  DEPTH_COMPONENT: 0x1902, DEPTH_COMPONENT24: 0x81A6, DEPTH_ATTACHMENT: 0x8D00,
  COLOR_ATTACHMENT0: 0x8CE0, FRAMEBUFFER: 0x8D40, FRAMEBUFFER_COMPLETE: 0x8CD5, RENDERBUFFER: 0x8D41, NONE: 0,
  TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, LINEAR: 0x2601, NEAREST: 0x2600,
  TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, CLAMP_TO_EDGE: 0x812F, REPEAT: 0x2901,
  DEPTH_TEST: 0x0B71, CULL_FACE: 0x0B44, BLEND: 0x0BE2, LEQUAL: 0x0203, BACK: 0x0405,
  FRONT: 0x0404, FRONT_AND_BACK: 0x0408, CCW: 0x0901, COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x100,
  SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303, ONE: 1,
};

export function createMockGL() {
  const t = {};
  const log = { draws: [], clears: [], errors: [], uniforms: [], programs: [], targets: new Map() };
  let boundFb = null, currentProgram = null, cull = true, cullMode = GL_CONST.BACK;
  let depth = true, blend = false, depthMask = true, viewport = [0, 0, 0, 0];
  t.bindFramebuffer = (_t, fb) => { boundFb = fb; };
  t.framebufferTexture2D = (_t, att, _tt, tex) => {
    if (!boundFb) return; const f = log.targets.get(boundFb) || {}; f.color = tex; log.targets.set(boundFb, f);
  };
  t.framebufferRenderbuffer = (_t, att, _tt, rb) => {
    if (!boundFb) return; const f = log.targets.get(boundFb) || {}; f.depth = rb; log.targets.set(boundFb, f);
  };
  t.enable = (cap) => { if (cap === GL_CONST.CULL_FACE) cull = true; if (cap === GL_CONST.DEPTH_TEST) depth = true; if (cap === GL_CONST.BLEND) blend = true; };
  t.disable = (cap) => { if (cap === GL_CONST.CULL_FACE) cull = false; if (cap === GL_CONST.DEPTH_TEST) depth = false; if (cap === GL_CONST.BLEND) blend = false; };
  t.cullFace = (m) => { cullMode = m; };
  t.frontFace = () => {};
  t.depthMask = (v) => { depthMask = v; };
  t.viewport = (...a) => { viewport = a; };
  t.clear = (mask) => log.clears.push({ fb: boundFb, mask });
  t.clearColor = () => {};
  t.createProgram = () => { const p = { id: 'program', uniforms: {} }; log.programs.push(p); return p; };
  t.useProgram = (p) => { currentProgram = p; };
  t.getUniformLocation = (p, name) => {
    const loc = { id: 'uniform', program: p, name, value: null };
    if (p && p.uniforms) p.uniforms[name] = loc;
    return loc;
  };
  for (const fn of ['uniform1f', 'uniform1i', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix4fv']) {
    t[fn] = (loc, ...args) => {
      if (loc && loc.program !== currentProgram) { log.errors.push(`INVALID_OPERATION ${fn} ${loc.name}`); return; }
      if (loc) { loc.value = args.length === 1 ? args[0] : args; log.uniforms.push({ name: loc.name, value: loc.value }); }
    };
  }
  t.checkFramebufferStatus = () => GL_CONST.FRAMEBUFFER_COMPLETE;
  t.drawElements = t.drawArrays = t.drawElementsInstanced = function () {
    log.draws.push({ fb: boundFb, program: currentProgram, cull, cullMode, depth, blend, viewport: viewport.slice() });
  };
  const gl = new Proxy(t, {
    get(tt, k) {
      if (k in GL_CONST) return GL_CONST[k];
      if (k in tt) return tt[k];
      const fn = (...args) => {
        switch (k) {
          case 'createShader': case 'createBuffer': case 'createVertexArray':
          case 'createFramebuffer': case 'createTexture': case 'createRenderbuffer': return { id: k };
          case 'getShaderParameter': case 'getProgramParameter': return true;
          case 'getShaderInfoLog': case 'getProgramInfoLog': return '';
          case 'getExtension': return {};
          case 'getParameter': return 4096;
          case 'getError': return 0;
          default: return undefined;
        }
      };
      tt[k] = fn; return fn;
    },
    set(tt, k, v) { tt[k] = v; return true; },
  });
  return { gl, log, state: () => ({ boundFb, currentProgram, cull, cullMode, depth, blend, depthMask }) };
}
