/* ============================================================================
 * graph.mjs — กราฟ pass ของเรนเดอเรอร์ (declarative render graph)
 * เป็นพิมพ์เขียวของ Renderer ใน src/js/30_gl.js + ลำดับใน src/js/80_main.js
 * ตรวจได้โดยไม่ต้องมี GPU: ลำดับ, เป้าหมาย FBO, การพึ่งพา texture, สถานะ GL
 * ==========================================================================*/
'use strict';

/** target: 'shadow' | 'hdr' | 'reflect' | 'refract' | 'bloomA' | 'bloomB' | 'screen' */
export const PASS_GRAPH = [
  { id: 'shadow', target: 'shadow', program: 'shadow', cull: 'BACK', depth: true,
    batches: 'SHADOW_BATCHES', needs: [], clear: 'DEPTH' },
  { id: 'scene-clear', target: 'hdr', program: null, cull: 'BACK', depth: true,
    batches: null, needs: ['shadow'], clear: 'COLOR|DEPTH' },
  { id: 'sky', target: 'hdr', program: 'sky', cull: false, depth: false, needs: ['scene-clear'] },
  { id: 'far', target: 'hdr', program: 'far', cull: 'BACK', depth: true, needs: ['sky'] },
  { id: 'terrain', target: 'hdr', program: 'terrain', cull: 'BACK', depth: true,
    textures: ['uStoneTex', 'uPBRTex', 'uAtlasTex', 'uAtlasPBR'], needs: ['far'] },
  { id: 'batches', target: 'hdr', program: 'main', cull: 'BACK', depth: true,
    batches: 'ALL_BATCHES', textures: ['uBarkTex', 'uStoneTex', 'uPBRTex', 'uAtlasTex', 'uAtlasPBR'], needs: ['terrain'] },
  { id: 'characters', target: 'hdr', program: 'main', cull: false, depth: true,
    batches: 'DYNAMIC_BATCHES', needs: ['batches'] },
  { id: 'planar', target: 'reflect', program: 'main', cull: 'FRONT', depth: true,
    batches: 'REFLECT_BATCHES', needs: ['characters'], clear: 'COLOR|DEPTH' },
  { id: 'refraction', target: 'refract', program: 'blur', cull: false, depth: false,
    textures: ['uSceneTex'], needs: ['planar'], reads: 'hdr' },
  { id: 'water', target: 'hdr', program: 'water', cull: 'BACK', depth: false,
    textures: ['uSceneTex', 'uReflectTex'], needs: ['refraction', 'planar'] },
  { id: 'particles', target: 'hdr', program: 'part', cull: false, depth: false, needs: ['water'] },
  { id: 'bright', target: 'bloomA', program: 'blur', cull: false, depth: false,
    needs: ['particles'], reads: 'hdr', threshold: 1.05 },
  { id: 'blur-h', target: 'bloomB', program: 'blur', cull: false, depth: false, needs: ['bright'], reads: 'bloomA' },
  { id: 'blur-v', target: 'bloomA', program: 'blur', cull: false, depth: false, needs: ['blur-h'], reads: 'bloomB' },
  { id: 'composite', target: 'screen', program: 'composite', cull: false, depth: false,
    textures: ['uScene', 'uBloom'], needs: ['blur-v', 'water'], reads: ['hdr', 'bloomA'] },
];

/** ตรวจกราฟ: ไม่มี pass ที่อ่าน target ก่อนถูกเขียน, dependency มีอยู่จริง, ไม่มีวงจร */
export function validatePassGraph(graph = PASS_GRAPH) {
  const errs = [];
  const ids = new Set(graph.map((p) => p.id));
  const written = new Set();
  const targets = new Set(['shadow', 'hdr', 'reflect', 'refract', 'bloomA', 'bloomB', 'screen']);
  for (const p of graph) {
    if (!targets.has(p.target)) errs.push(`${p.id}: target ไม่รู้จัก ${p.target}`);
    for (const n of p.needs || []) if (!ids.has(n)) errs.push(`${p.id}: พึ่งพา ${n} ที่ไม่มี`);
    for (const n of p.needs || []) if (!written.has(n)) errs.push(`${p.id}: พึ่งพา ${n} ก่อนลำดับ`);
    const reads = p.reads ? (Array.isArray(p.reads) ? p.reads : [p.reads]) : [];
    for (const r of reads) {
      if (!targets.has(r)) errs.push(`${p.id}: อ่าน target ไม่รู้จัก ${r}`);
      if (r !== 'shadow' && !graph.slice(0, graph.indexOf(p)).some((q) => q.target === r))
        errs.push(`${p.id}: อ่าน ${r} ก่อนมีคนเขียน`);
    }
    written.add(p.id);
  }
  if (!graph.some((p) => p.target === 'screen')) errs.push('ไม่มี pass ส่งภาพออกจอ');
  return { ok: errs.length === 0, errors: errs, passes: graph.length };
}

/** เปรียบเทียบกับโค้ดจริงของเกม เพื่อไม่ให้เอกสาร/เอนจินหลุดจากของจริง */
export function assertMatchesGame({ glSrc, mainSrc, shaderSrc }) {
  const checks = [
    ['shadow pass คูล BACK', glSrc.includes('gl.enable(gl.CULL_FACE);\n    gl.cullFace(gl.BACK);\n    const p = this.progs.shadow.use()')],
    ['ตัวละครสองด้าน', glSrc.includes('drawCharacters(') && glSrc.includes('DYNAMIC_BATCHES')],
    ['planar reflection กลับด้านคูล', glSrc.includes('gl.cullFace(gl.FRONT);')],
    ['บลูม threshold 1.05 (ภาพไม่ฟุ้ง)', glSrc.includes('threshold: 1.05')],
    ['composite ใช้โปรแกรมก่อน uniform', glSrc.includes('const p = this.progs.composite.use();\n    this.applyCommon(p);')],
    ['ลำดับเฟรมครบ', ['shadowPass', 'beginScene', 'drawSky', 'drawFar', 'drawTerrain', 'drawBatches',
      'drawCharacters', 'planarReflection', 'captureRefraction', 'drawWater', 'drawParticles', 'post']
      .every((k, i, a) => mainSrc.indexOf(k) > 0 && (i === 0 || mainSrc.indexOf(k) > mainSrc.indexOf(a[i - 1])))],
    ['9 โปรแกรม GLSL', (shaderSrc.match(/^\s{2}\w+: \{$/gm) || []).length >= 9],
  ];
  return { ok: checks.every((c) => c[1]), checks };
}
