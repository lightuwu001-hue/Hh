/* ============================================================================
 * 07_upstream.js — runtime bridge for the three COMPLETE upstream repositories.
 * Generated data is injected by tools/build.mjs from tools/upstream-manifest.json,
 * GameDesignTokens/registry and mapsynth/level-atmosphere skill references.
 * Pure module (no DOM access at import time), so dist/core.mjs can audit it.
 * ==========================================================================*/
'use strict';

// { repos:[{id,slug,sha,files,bytes,label,url,dirs}], totalFiles, totalBytes,
//   paths:{ "GameDesignTokens/registry/core/foundations.json":[size,sha12], ... } }
const UPSTREAM = /*__UPSTREAM__*/{ repos: [], totalFiles: 0, totalBytes: 0, paths: {}, stats: {} };
// Flattened OKLCH→sRGB design tokens + dimensions/durations/typography.
const GDT = /*__GDT__*/{ colors: {}, css: {}, dimensions: {}, durations: {}, type: {}, meta: {} };
// All 20 feedback recipes, 3 compounds and 5 ergonomic device targets.
const GDT_RECIPES = /*__RECIPES__*/[];
const GDT_COMPOUNDS = /*__COMPOUNDS__*/[];
const GDT_ERGONOMICS = /*__ERGONOMICS__*/[];

// The 9 rendering techniques requested for this round, each bound to the
// shader / renderer / geometry code that actually implements it.
const RENDER_TECHNIQUES = [
  { id: 'procedural-geometry', name: 'Procedural geometry', impl: 'buildWorldData/buildCliffCubeMesh', stage: 'shape' },
  { id: 'pbr-textures', name: 'PBR textures', impl: 'MATERIAL_UTIL/triplanarPBR/uAtlasPBR', stage: 'shape' },
  { id: 'atmospheric-scattering', name: 'Atmospheric scattering', impl: 'SCATTER_UTIL/atmosphericScattering', stage: 'light' },
  { id: 'volumetric-clouds', name: 'Volumetric clouds', impl: 'SCATTER_UTIL/volumetricClouds', stage: 'light' },
  { id: 'gpu-particles', name: 'GPU particles', impl: 'part.vert/PBatch/PBATCH', stage: 'fx' },
  { id: 'color-grading', name: 'Color grading', impl: 'composite.frag/gradeColor/ACES', stage: 'grade' },
  { id: 'planar-reflections', name: 'Planar reflections', impl: 'Renderer.planarReflection/uReflectTex', stage: 'water' },
  { id: 'volumetric-light', name: 'Volumetric light', impl: 'composite.frag/godRays/uSunScreen', stage: 'light' },
  { id: 'emissive-bloom', name: 'Emissive bloom', impl: 'Renderer.post/threshold/uBloomAmt', stage: 'grade' },
];

// Every installed upstream file is addressable from the running game.
function upstreamPath(id, path) { return `${id}/${path}`; }
function upstreamHas(file) { return Object.prototype.hasOwnProperty.call(UPSTREAM.paths, file); }
function upstreamFile(file) {
  const v = UPSTREAM.paths[file];
  if (!v) return null;
  return { file, size: v[0], sha: v[1], repo: file.split('/')[0], path: file.slice(file.indexOf('/') + 1) };
}
function upstreamFiles(repo, prefix = '') {
  return Object.keys(UPSTREAM.paths).filter((p) => p.startsWith((repo ? repo + '/' : '') + prefix));
}
function designToken(name) { return GDT.css[name] || GDT.colors[name] || GDT.dimensions[name] || GDT.durations[name] || null; }
function designRecipe(id) { return GDT_RECIPES.find((r) => r.id === id) || null; }
function applyDesignTokens(doc) {
  if (!doc || !doc.documentElement || !doc.createElement) return 0;
  const keys = Object.keys(GDT.css);
  if (!keys.length) return 0;
  let st = doc.getElementById('gdt-tokens');
  if (st) st.parentNode && st.parentNode.removeChild(st);
  st = doc.createElement('style'); st.id = 'gdt-tokens';
  st.textContent = ':root{' + keys.map((k) => `${k}:${GDT.css[k]}`).join(';') + '}';
  (doc.head || doc.documentElement).appendChild(st);
  return keys.length;
}
function upstreamSummary() {
  return {
    totalFiles: UPSTREAM.totalFiles, totalBytes: UPSTREAM.totalBytes,
    repos: UPSTREAM.repos.map((r) => ({ id: r.id, sha: r.sha, files: r.files, bytes: r.bytes, label: r.label })),
    tokens: Object.keys(GDT.css).length, recipes: GDT_RECIPES.length,
    compounds: GDT_COMPOUNDS.length, ergonomics: GDT_ERGONOMICS.length,
    techniques: RENDER_TECHNIQUES.length,
    atmos: typeof ATMOS !== 'undefined' ? ATMOS.length : 0,
    presets: typeof MAPSYNTH_PRESETS !== 'undefined' ? MAPSYNTH_PRESETS.length : 0,
  };
}
