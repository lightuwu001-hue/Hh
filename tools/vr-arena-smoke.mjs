/* Headless smoke test for the bundled ASTRAL BLADE HTML.
 * Uses JSDOM + a permissive WebGL2 mock; world/logic are also tested in Node.
 */
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../vr-arena.html', import.meta.url), 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
if (!match) throw new Error('inline game bundle not found');
const bundle = match[1];
const errors = [];
let checks = 0, failed = 0;
const check = (condition, label, detail = '') => {
  checks++; console.log(`  ${condition ? 'OK  ' : 'FAIL'}  ${label}${detail ? ' · ' + detail : ''}`);
  if (!condition) failed++;
};
check(!/<script[^>]+src=/i.test(html) && !/<link[^>]+href=/i.test(html), 'single-file HTML has no external script/link');
check(html.includes('ASTRAL BLADE') && html.includes('game-canvas'), 'original game shell and canvas are present');
check(!html.includes('Kirito') && !html.includes('Sword Art Online'), 'no SAO character/name assets are embedded');

const dom = new JSDOM(html.replace(/<script>[\s\S]*?<\/script>/, '<script></script>'), {
  runScripts: 'outside-only', pretendToBeVisual: true, url: process.env.VR_ARENA_URL || 'https://local.test/',
});
const w = dom.window;
w.addEventListener('error', (event) => errors.push(event.error?.stack || event.message));
const originalError = console.error;
console.error = (...args) => { errors.push(args.map(String).join(' ')); originalError(...args); };
w.console.error = console.error;
w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

// A permissive WebGL2 proxy is enough to exercise Three.js initialization and
// the game loop without claiming to prove pixels on a real GPU.
const constant = (name) => {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return (h >>> 0) || 1;
};
let drawCalls = 0, objectId = 0;
const glTarget = {};
const gl = new Proxy(glTarget, {
  get(target, key) {
    if (typeof key !== 'string') return target[key];
    if (/^[A-Z][A-Z0-9_]+$/.test(key)) {
      const numeric = /^(VERSION|SHADING_LANGUAGE_VERSION|VENDOR|RENDERER|VERSION|DEPTH_BITS|STENCIL_BITS|MAX_(?:.*UNITS|ATTRIBS|TEXTURE_SIZE|RENDERBUFFER_SIZE|CUBE_MAP_TEXTURE_SIZE|VERTEX_UNIFORM_VECTORS|FRAGMENT_UNIFORM_VECTORS|VARYING_VECTORS|COMBINED_TEXTURE_IMAGE_UNITS)|SUBPIXEL_BITS|RED_BITS|GREEN_BITS|BLUE_BITS|ALPHA_BITS)$/.test(key);
      if (!numeric) target[key] = constant(key);
      return constant(key);
    }
    if (key in target) return target[key];
    const fn = (...args) => {
      switch (key) {
        case 'createShader': case 'createProgram': case 'createBuffer': case 'createTexture':
        case 'createFramebuffer': case 'createRenderbuffer': case 'createVertexArray': case 'fenceSync':
          return { id: ++objectId, kind: key };
        case 'getShaderParameter': return true;
        case 'getSyncParameter': return true;
        case 'getProgramParameter': {
          const p = args[1];
          if (p === constant('ACTIVE_UNIFORMS') || p === constant('ACTIVE_ATTRIBUTES')) return 0;
          return true;
        }
        case 'getShaderInfoLog': case 'getProgramInfoLog': return '';
        case 'getShaderPrecisionFormat': return { precision: 23, rangeMin: 127, rangeMax: 127 };
        case 'getExtension': return {};
        case 'getSupportedExtensions': return [];
        case 'getError': return 0;
        case 'isContextLost': return false;
        case 'checkFramebufferStatus': return constant('FRAMEBUFFER_COMPLETE');
        case 'getContextAttributes': return { alpha: false, antialias: true, depth: true, stencil: false };
        case 'getParameter': {
          const p = args[0];
          if (p === constant('VERSION') || p === constant('SHADING_LANGUAGE_VERSION')) return 'WebGL 2.0';
          if (p === constant('VENDOR') || p === constant('RENDERER')) return 'headless-smoke';
          if (p === constant('MAX_TEXTURE_SIZE') || p === constant('MAX_RENDERBUFFER_SIZE') || p === constant('MAX_CUBE_MAP_TEXTURE_SIZE')) return 4096;
          if (p === constant('MAX_VERTEX_ATTRIBS') || p === constant('MAX_TEXTURE_IMAGE_UNITS') || p === constant('MAX_VERTEX_TEXTURE_IMAGE_UNITS')) return 16;
          if (p === constant('VIEWPORT') || p === constant('SCISSOR_BOX')) return new Int32Array([0, 0, 1024, 768]);
          return 4096;
        }
        case 'getUniformLocation': return { id: ++objectId, name: args[1] };
        case 'getAttribLocation': return 0;
        case 'getActiveUniform': case 'getActiveAttrib': return null;
        case 'getVertexAttrib': return 0;
        case 'getVertexAttribOffset': return 0;
        case 'drawArrays': case 'drawElements': case 'drawArraysInstanced': case 'drawElementsInstanced': drawCalls++; return undefined;
        default: return undefined;
      }
    };
    target[key] = fn;
    return fn;
  },
  set(target, key, value) { target[key] = value; return true; },
});
function mock2d() {
  return new Proxy({}, { get(t, k) { if (k in t) return t[k]; const fn = () => undefined; t[k] = fn; return fn; }, set(t, k, v) { t[k] = v; return true; } });
}
w.HTMLCanvasElement.prototype.getContext = function (kind) { return String(kind).includes('webgl') ? gl : mock2d(); };
let raf = null;
w.requestAnimationFrame = (callback) => { raf = callback; return 1; };
w.cancelAnimationFrame = () => {};
async function frames(count = 3) {
  for (let i = 0; i < count; i++) {
    const callback = raf; raf = null;
    if (callback) { try { callback(performance.now() + i * 16); } catch (error) { errors.push(error.stack || String(error)); } }
    await Promise.resolve();
  }
}
try { w.eval(bundle); } catch (error) { errors.push(error.stack || String(error)); }
await frames(3);
const api = w.__ASTRAL__;
check(!!api, 'game booted and exposed debug API', errors[0] || '');
if (api) {
  api.start(); await frames(4);
  check(api.getState().mode === 'playing' && api.getState().enemies.length === 3, 'start enters wave 1 with three enemies');
  api.attack(); await frames(8);
  check(api.getState().player.stamina <= 100, 'attack updates player state without runtime errors');
  api.skill(); api.heal(); api.toggleView(); await frames(3);
  check(api.getState().mode === 'playing', 'skill/heal/view actions remain stable');
  check(!w.document.getElementById('vr-frame').classList.contains('is-hidden'), 'first-person VR simulation frame is available');
  w.document.getElementById('pause-btn').click();
  check(api.getState().mode === 'paused', 'pause button suspends the run');
  w.document.getElementById('resume-btn').click();
  check(api.getState().mode === 'playing', 'resume button continues the run');
  api.spawnWave(2);
  check(api.getState().wave === 2 && api.getState().enemies.some((enemy) => enemy.type === 'blade'), 'wave 2 includes blade enemies');
  api.spawnWave(3);
  check(api.getState().wave === 3 && api.getState().enemies.some((enemy) => enemy.type === 'warden'), 'wave 3 includes the warden');
  api.start();
  check(api.getState().wave === 1 && api.getState().player.hp === 100, 'restart resets the run and player');
}
check(drawCalls > 0, 'Three.js issued draw calls through WebGL2 mock', `${drawCalls} draws`);
check(errors.length === 0, 'no browser/runtime errors', errors[0] || '');
console.log(`\n=== ASTRAL BLADE smoke: ${checks} checks · ${failed} failed ===`);
if (failed || errors.length) process.exitCode = 1;
