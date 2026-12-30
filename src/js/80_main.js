/* ============================================================================
 * 80_main.js — boot, input, frame assembly, render loop.
 * ==========================================================================*/
'use strict';

(function main() {
  const canvas = document.getElementById('gl');
  const boot = document.getElementById('boot');
  const bootBar = document.getElementById('bootBar');
  const bootMsg = document.getElementById('bootMsg');

  const input = {
    keys: Object.create(null),
    locked: false,
    camYaw: 0, camPitch: 0,
    joyX: 0, joyY: 0,
    dragging: false,
    exitLock() {
      this.locked = false;
      try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
    },
    onQuality(q) {
      APP.quality = q;
      if (APP.R) APP.R.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, q >= 2 ? 1.5 : (q >= 1 ? 1 : 0.75));
    },
  };

  const APP = {
    world: null, R: null, game: null, ui: null, audio: null, input,
    quality: 1, fps: 60, frames: 0, fpsT: 0, last: 0, hudHidden: false,
    started: false,
  };

  const BOOT_STEPS = [
    ['正在推演山川地势…', 8],
    ['正在生成草木屋宇…', 30],
    ['正在渲染水墨着色…', 52],
    ['正在唤醒江湖人物…', 74],
    ['正在调弄丝竹天籁…', 90],
    ['江湖已开，请入…', 100],
  ];
  function progress(i) {
    const s = BOOT_STEPS[Math.min(i, BOOT_STEPS.length - 1)];
    bootMsg.textContent = s[0];
    bootBar.style.width = s[1] + '%';
  }
  const nextFrame = () => new Promise((r) => (window.requestAnimationFrame ? requestAnimationFrame(r) : setTimeout(r, 16)));

  /* --------------------------------------------------------- framing --- */
  const tmpM = m4();
  const lightProj = m4(), lightView = m4(), lightVP = m4();
  const IDENTITY = m4();
  const camRight = v3(), camUp = v3();

  function cullDist(name) {
    const q = APP.quality;
    if (name === 'grass' || name === 'flower') return q >= 2 ? 105 : (q >= 1 ? 72 : 45);
    if (name === 'trees' || name === 'rocks') return q >= 2 ? 330 : (q >= 1 ? 260 : 190);
    return q >= 1 ? 180 : 120;
  }

  function gatherProps(g, R, cam) {
    const W = g.world, L = W.groups;
    const cp = cam.pos;
    // Static geometry: one identity instance.
    R.batches.static.reset().add(IDENTITY);
    // Trees / rocks by kind
    for (const name of ['trees', 'rocks']) {
      const arr = R.batches[name], insts = L[name], lim = cullDist(name);
      for (const b of arr) b.reset();
      for (const t of insts) {
        const dx = t.x - cp.x, dz = t.z - cp.z;
        if (dx * dx + dz * dz > lim * lim) continue;
        const b = arr[t.kind];
        if (!b) continue;
        b.addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, 1, tmpM);
      }
    }
    // Bamboo uses tree geometry kind 3
    for (const t of L.bamboo) {
      const dx = t.x - cp.x, dz = t.z - cp.z;
      if (dx * dx + dz * dz > cullDist('trees') ** 2) continue;
      R.batches.trees[3].addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, 1, tmpM);
    }
    // Grass/flowers/reeds: cheap, add with sway rotation
    const sway = Math.sin(g.state.t * 1.3) * 0.06;
    const gb = R.batches.grass.reset(), fb = R.batches.flower.reset();
    const glim = cullDist('grass');
    for (const t of L.grass) {
      const dx = t.x - cp.x, dz = t.z - cp.z;
      if (dx * dx + dz * dz > glim * glim) continue;
      gb.addTRS(t.x, t.y, t.z, sway, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, 1, tmpM);
    }
    for (const t of L.reeds) {
      const dx = t.x - cp.x, dz = t.z - cp.z;
      if (dx * dx + dz * dz > glim * glim) continue;
      gb.addTRS(t.x, t.y, t.z, sway, t.rot, 0, t.s, t.s * 1.5, t.s, [0.6, 0.75, 0.52], 0, 1, 1, tmpM);
    }
    for (const t of L.flowers) {
      const dx = t.x - cp.x, dz = t.z - cp.z;
      if (dx * dx + dz * dz > glim * glim) continue;
      fb.addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint * 0.9, t.tint], 0, 1, 1, tmpM);
    }
    // Lanterns (emissive paper glow)
    for (let k = 0; k < R.batches.lanterns.length; k++) R.batches.lanterns[k].reset();
    for (const l of L.lanterns) {
      const dx = l.x - cp.x, dz = l.z - cp.z;
      if (dx * dx + dz * dz > 160 ** 2) continue;
      const flicker = 0.55 + 0.12 * Math.sin(g.state.t * 7 + l.x);
      R.batches.lanterns[l.kind].addTRS(l.x, l.y, l.z, 0, 0, 0, l.s, l.s, l.s, [1, 0.92, 0.84], flicker, 1, 1, tmpM);
    }
    // Chests
    R.batches.chest.reset();
    for (const c of g.chests) {
      if (c.opened) continue;
      const dx = c.x - cp.x, dz = c.z - cp.z;
      if (dx * dx + dz * dz > 140 ** 2) continue;
      R.batches.chest.addTRS(c.x, c.y, c.z, 0, c.rot, 0, 1, 1, 1, [1, 1, 1], 0.10, 1, 1, tmpM);
    }
    // Birds circling above landmarks (procedural animation)
    R.batches.bird.reset();
    for (let i = 0; i < 7; i++) {
      const a = g.state.t * (0.16 + i * 0.012) + i * 1.7;
      const cx = [0, 268, 185, -100, 215, 0, 300][i], cz = [0, 210, -215, 60, 95, -320, 110][i];
      const x = cx + Math.cos(a) * (24 + i * 3), z = cz + Math.sin(a) * (24 + i * 3);
      const y = terrainY(x, z) + 24 + Math.sin(a * 2) * 3;
      R.batches.bird.addTRS(x, y, z, 0, -a + PI / 2, Math.sin(a * 6) * 0.25, 1.6, 1.6, 1.6, [0.75, 0.78, 0.80], 0, 1, 1, tmpM);
    }
  }

  function gatherChars(g, R) {
    const B = R.batches;
    for (const k of ['box', 'blob', 'cyl', 'sword']) B[k].reset();
    const cp = g.camera.pos;
    // Player
    g.player.emit(B, { tint: 1, alpha: 1, emissive: 0 });
    for (const n of g.npcs) {
      if ((n.pos.x - cp.x) ** 2 + (n.pos.z - cp.z) ** 2 > 150 ** 2) continue;
      n.emit(B, { emissive: 0 });
    }
    for (const e of g.enemies) {
      if ((e.pos.x - cp.x) ** 2 + (e.pos.z - cp.z) ** 2 > 170 ** 2) continue;
      const fade = e.dead ? clamp(1 - (e.stateT - 5) / 3, 0, 1) : 1;
      if (fade <= 0) continue;
      e.emit(B, { emissive: e.type === 'shade' ? 0.16 : 0, alpha: fade });
    }
    // Projectiles: a small blade-like quad for arrows and a glowing wave
    for (const p of g.projectiles) {
      if (p.friendly) {
        B.sword.addTRS(p.x, p.y, p.z, 0, Math.atan2(p.vx, p.vz), PI / 2, 2.6, 2.6, 2.6, [0.5, 0.95, 1.0], 0.75, 1, 1, tmpM);
      } else {
        B.sword.addTRS(p.x, p.y, p.z, 0, Math.atan2(p.vx, p.vz), PI / 2, 0.55, 0.55, 0.55, [0.62, 0.54, 0.40], 0, 1, 1, tmpM);
      }
    }
    // Pickups as small floating gems
    for (const p of g.pickups) {
      const y = p.y + Math.sin(g.state.t * 3 + p.x) * 0.14;
      B.blob.addTRS(p.x, y, p.z, 0, g.state.t * 1.6, 0, 0.34, 0.34, 0.34, [0.92, 0.76, 0.36], 0.55, 1, 1, tmpM);
    }
  }

  function flushInstanced(R, names = null, upload = true) {
    const list = names || Object.keys(R.batches);
    for (const n of list) {
      if (n === 'quad') continue;
      const b = R.batches[n];
      if (Array.isArray(b)) for (const x of b) x.flush(upload);
      else b.flush(upload);
    }
  }

  const ALL_BATCHES = ['static','trees','rocks','lanterns','grass','flower','chest','bird','box','blob','cyl','sword'];
  // Small or translucent detail need not cast shadows.
  const SHADOW_BATCHES = ['static','trees','rocks','lanterns','chest','box','blob','cyl','sword'];

  function setupCommon(g, R) {
    const s = g.state, cam = g.camera;
    const aspect = R.w / Math.max(1, R.h);
    const vp = cam.getVP(aspect);
    // Light view follows the player.
    const sd = s.sunDir;
    const cx = g.player.pos.x, cy = g.player.pos.y, cz = g.player.pos.z;
    m4ortho(lightProj, -70, 70, -70, 70, 1, 320);
    m4lookAt(lightView, v3(cx + sd.x * 120, cy + sd.y * 120, cz + sd.z * 120), v3(cx, cy, cz), v3(0, 1, 0));
    m4mul(lightVP, lightProj, lightView);
    cam.basis(camRight, camUp);
    R.setCommon({
      uVP: vp, uLightVP: lightVP, uTime: s.t,
      uCamPos: [cam.pos.x, cam.pos.y, cam.pos.z],
      uCamRight: [camRight.x, camRight.y, camRight.z],
      uCamUp: [camUp.x, camUp.y, camUp.z],
      uSunDir: [sd.x, sd.y, sd.z], uSunCol: s.sunCol, uAmbient: s.ambient,
      uFogCol: s.fogCol, uFogDensity: s.fogDensity,
      uSkyTop: s.skyTop, uSkyHorizon: s.skyHorizon, uCloud: s.cloud,
      uExposure: 1.08 + s.night * 0.22, uBloomAmt: 0.62 + s.night * 0.3,
      uVignette: 0.82, uTint: [1, 1, 1], uNearFade: 0.4,
    });
  }

  function renderFrame(g, R) {
    gatherProps(g, R, g.camera);
    gatherChars(g, R);
    setupCommon(g, R);
    R.shadowPass(() => flushInstanced(R, SHADOW_BATCHES, true));
    R.beginScene();
    R.drawSky();
    R.drawFar();
    R.drawTerrain();
    R.drawBatches(ALL_BATCHES);
    R.drawWater();
    // Particle passes
    if (!R.pAdd) { R.pAdd = new PBatch(R.meshes.quad, 3000); R.pAlpha = new PBatch(R.meshes.quad, 3000); R.pRain = new PBatch(R.meshes.quad, 1000); }
    g.particles.render(R.pAdd, R.pAlpha, R.pRain);
    R.drawParticles(R.pAdd, R.pAlpha, R.pRain);
    R.post();
  }

  /* ------------------------------------------------------------ input -- */
  const panelKey = { Tab: 'inv', KeyM: 'map', KeyJ: 'quests', KeyK: 'skills', KeyO: 'shop' };

  function bindInput(g, ui) {
    const canvasEl = canvas;
    const A = APP;
    g.input = input;

    window.addEventListener('keydown', (e) => {
      const c = e.code || e.key;
      if (c === 'Tab' || c === 'Space' || c.startsWith('Arrow')) { if (e.preventDefault) e.preventDefault(); }
      const wasDown = input.keys[c];
      input.keys[c] = true;
      if (wasDown) return;
      const s = g.state;
      // Escape cascade: dialogue -> panel -> pause
      if (c === 'Escape') {
        if (g.dialogue) g.closeDialogue();
        else if (ui.curPanel) ui.closePanels();
        else if (s.started) ui.togglePause();
        return;
      }
      // Panel keys always work (even while paused) so they can be toggled closed.
      if (panelKey[c]) { ui.togglePanel(panelKey[c]); A.audio && A.audio.play('ui'); return; }
      // Dialogue is intentionally "paused", so it must be handled first.
      if (g.dialogue) {
        if (c === 'Space' || c === 'KeyE' || c === 'Enter') g.advanceDialogue();
        return;
      }
      if (!s.started || s.paused || s.dead) return;
      switch (c) {
        case 'KeyE': g.interact(); break;
        case 'KeyF': if (g.player.attack()) A.audio.play('slash'); break;
        case 'KeyR': if (g.player.attack('heavy')) A.audio.play('heavy'); break;
        case 'Space': if (g.player.jump()) A.audio.play('jump'); break;
        case 'ControlLeft': case 'ControlRight': case 'AltLeft':
          if (g.player.dodge()) { A.audio.play('dodge'); g.particles.burst(PK.DUST, g.player.pos.x, g.player.pos.y + 0.15, g.player.pos.z, 10, { speed: 2.6, size: 0.2, life: 0.55 }); }
          break;
        case 'Digit1': g.useSkill('wave'); break;
        case 'Digit2': g.useSkill('dash'); break;
        case 'Digit3': g.useSkill('palm'); break;
        case 'Digit4': g.useSkill('heal'); break;
        case 'KeyH':
          A.hudHidden = !A.hudHidden;
          ui.hud.style.display = A.hudHidden ? 'none' : '';
          break;
        case 'KeyP': ui.togglePause(); break;
        default: break;
      }
    });
    window.addEventListener('keyup', (e) => { input.keys[e.code || e.key] = false; });
    window.addEventListener('blur', () => { for (const k in input.keys) input.keys[k] = false; input.joyX = input.joyY = 0; });

    canvasEl.addEventListener('mousedown', (e) => {
      if (!g.state.started || g.state.paused || g.state.dead) return;
      if (g.dialogue) { g.advanceDialogue(); return; }
      if (e.button === 0) { if (g.player.attack()) A.audio.play('slash'); }
      else if (e.button === 2) { if (g.player.attack('heavy')) A.audio.play('heavy'); }
      input.dragging = true;
      if (!input.locked && canvasEl.requestPointerLock) {
        try { const p = canvasEl.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) {}
      }
    });
    window.addEventListener('mouseup', () => { input.dragging = false; });
    window.addEventListener('contextmenu', (e) => { if (e.preventDefault) e.preventDefault(); });
    window.addEventListener('mousemove', (e) => {
      if (input.locked || input.dragging) {
        input.camYaw -= (e.movementX || 0) * 0.0024;
        input.camPitch -= (e.movementY || 0) * 0.0021;
      }
    });
    if (document.addEventListener) document.addEventListener('pointerlockchange', () => {
      input.locked = !!(document.pointerLockElement === canvasEl);
    });

    // Touch: left half = virtual joystick, right half = look + tap to attack.
    let joyId = null, joyOx = 0, joyOy = 0, lookId = null, lookX = 0, lookY = 0;
    const touchOpts = { passive: false };
    canvasEl.addEventListener('touchstart', (e) => {
      if (e.preventDefault) e.preventDefault();
      for (const t of e.changedTouches) {
        const x = t.clientX, y = t.clientY;
        if (x < window.innerWidth * 0.45 && joyId === null) { joyId = t.identifier; joyOx = x; joyOy = y; }
        else if (lookId === null) { lookId = t.identifier; lookX = x; lookY = y; }
      }
      if (!g.state.started) ui.startGame(false);
    }, touchOpts);
    canvasEl.addEventListener('touchmove', (e) => {
      if (e.preventDefault) e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          input.joyX = clamp((t.clientX - joyOx) / 55, -1, 1);
          input.joyY = clamp((t.clientY - joyOy) / 55, -1, 1);
        } else if (t.identifier === lookId) {
          input.camYaw -= (t.clientX - lookX) * 0.006;
          input.camPitch -= (t.clientY - lookY) * 0.005;
          lookX = t.clientX; lookY = t.clientY;
        }
      }
    }, touchOpts);
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) { joyId = null; input.joyX = input.joyY = 0; }
        if (t.identifier === lookId) {
          if (Math.abs(t.clientX - lookX) < 8 && Math.abs(t.clientY - lookY) < 8 && g.state.started && !g.state.paused) {
            if (g.dialogue) g.advanceDialogue();
            else if (g.player.attack()) A.audio.play('slash');
          }
          lookId = null;
        }
      }
    };
    canvasEl.addEventListener('touchend', endTouch, touchOpts);
    canvasEl.addEventListener('touchcancel', endTouch, touchOpts);

    window.addEventListener('resize', () => {
      if (R()) R().resize(window.innerWidth, window.innerHeight, A.quality >= 2 ? 1.5 : (A.quality >= 1 ? 1 : 0.75));
    });
    function R() { return A.R; }
  }

  /* ------------------------------------------------------------- loop -- */
  function loop(ts) {
    const g = APP.game, R = APP.R;
    if (!g || !R) return;
    const dt = APP.last ? Math.min(0.05, (ts - APP.last) / 1000) : 1 / 60;
    APP.last = ts;
    APP.frames++; APP.fpsT += dt;
    if (APP.fpsT >= 0.5) { APP.fps = Math.round(APP.frames / APP.fpsT); APP.frames = 0; APP.fpsT = 0; g.state.fps = APP.fps; }
    try {
      g.update(dt);
      APP.audio.tick(g);
      renderFrame(g, R);
    } catch (err) {
      console.error('[wuxia] frame error:', err && err.stack ? err.stack : err);
    }
    // Consume accumulated camera deltas once per frame.
    input.camYaw = 0; input.camPitch = 0;
    (window.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 16)))(loop);
  }

  /* ------------------------------------------------------------- boot -- */
  async function bootGame() {
    progress(0); await nextFrame();
    const world = buildWorldData(1);
    APP.world = world;
    progress(1); await nextFrame();

    let R;
    try {
      R = new Renderer(canvas, world, { dpr: 1, shadowSize: 1024 });
    } catch (err) {
      bootMsg.textContent = '需要支持 WebGL2 的浏览器才能踏入江湖（请更新浏览器或开启硬件加速）';
      bootBar.style.width = '100%';
      console.error('[wuxia] WebGL2 unavailable:', err);
      return;
    }
    APP.R = R;
    progress(2); await nextFrame();

    const audio = new AudioEngine();
    APP.audio = audio;
    const g = new Game(world, R, audio);
    APP.game = g;
    progress(3); await nextFrame();

    const ui = new UI(g);
    APP.ui = ui;
    bindInput(g, ui);
    audio.setVolume(g.state.volume);
    audio.setMusic(g.state.music);
    progress(4); await nextFrame();

    // Debug hook for automated smoke tests / tinkering.
    window.__wuxia = {
      game: g, ui, R, world, audio, input, keys: input.keys,
      get fps() { return APP.fps; },
      start(load = false) { ui.startGame(load); },
      APP,
    };
    ui.title.classList.add('on');
    progress(5);
    setTimeout(() => boot.classList.add('off'), 240);
    APP.last = 0;
    (window.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 16)))(loop);
  }

  // Boot delay lets the boot screen paint first.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bootGame, 60));
  else setTimeout(bootGame, 60);
})();
