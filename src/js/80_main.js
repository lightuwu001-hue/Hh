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
      try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) { /* ไม่รองรับ API: ใช้โหมดลากธรรมดา */ }
    },
    onQuality(q) {
      APP.quality = clamp(q | 0, 0, QUALITY_PRESETS.length - 1);
      if (APP.R) APP.R.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, QUALITY_PRESETS[clamp(q | 0, 0, 2)].dpr);
    },
  };

  const APP = {
    world: null, R: null, game: null, ui: null, audio: null, input,
    quality: 1, fps: 60, frames: 0, fpsT: 0, last: 0, hudHidden: false,
    started: false,
  };

  const BOOT_STEPS = [
    ['กำลังคำนวณขุนเขาและสายน้ำ…', 8],
    ['กำลังสร้างต้นไม้ ใบหญ้า และบ้านเรือน…', 30],
    ['กำลังแต่งแสงเงาแบบหมึกจีน…', 52],
    ['กำลังปลุกผู้คนในยุทธภพ…', 74],
    ['กำลังตั้งเสียงดนตรี…', 90],
    ['ยุทธภพเปิดแล้ว เชิญเข้าสู่…', 100],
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
    const q = QUALITY_PRESETS[clamp(APP.quality | 0, 0, QUALITY_PRESETS.length - 1)];
    if (name === 'grass' || name === 'flower') return q.grassDist;
    if (name === 'trees' || name === 'rocks') return q.treeDist;
    return q.treeDist * 0.7;
  }

  function gatherProps(g, R, cam) {
    const W = g.world, L = W.groups;
    const cp = cam.pos;
    // Camera forward on the ground plane, for conservative frustum culling.
    let fx = cam.target.x - cp.x, fz = cam.target.z - cp.z;
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const visible = (x, z) => ((x - cp.x) * fx + (z - cp.z) * fz) > -14;
    for (const k of ['trees','trees1','trees2','rocks','rocks1','grass','grass1','grass2','flower','flower1']) {
      const v = R.batches[k];
      if (Array.isArray(v)) for (const b of v) b.reset(); else v.reset();
    }
    R.batches.static.reset().add(IDENTITY, WHITE3, 0, 1, 0);
    const treeLim = cullDist('trees');
    const addTree = (t, band, mat) => {
      const arr = R.batches[band];
      const b = arr[t.kind];
      if (b) b.addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, mat, tmpM);
    };
    // Thousands of trees in ONE instanced draw call per (species, LOD band).
    for (const t of L.trees) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > treeLim * treeLim || !visible(t.x, t.z)) continue;
      const d = Math.sqrt(d2);
      if (d < 85) { addTree(t, 'trees', 1); R.stats.lodNear++; }
      else if (d < 190) addTree(t, 'trees1', 1);
      else { addTree(t, 'trees2', 1); R.stats.lodFar++; }
    }
    for (const t of L.rocks) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > treeLim * treeLim * 0.8 || !visible(t.x, t.z)) continue;
      const arr = R.batches[d2 > 10000 ? 'rocks1' : 'rocks'];
      const b = arr[t.kind];
      if (b) b.addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, 2, tmpM);
    }
    for (const t of L.bamboo) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > treeLim * treeLim || !visible(t.x, t.z)) continue;
      const band = d2 < 85 * 85 ? 'trees' : (d2 < 190 * 190 ? 'trees1' : 'trees2');
      addTree(t, band, 1);
    }
    // Grass / reeds / flowers: cheap LOD + tight distance culling.
    const sway = Math.sin(g.state.t * 1.3) * 0.06;
    const glim = cullDist('grass');
    for (const t of L.grass) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > glim * glim || !visible(t.x, t.z)) continue;
      const b = R.batches[d2 < 45 * 45 ? 'grass' : (d2 < 85 * 85 ? 'grass1' : 'grass2')];
      b.addTRS(t.x, t.y, t.z, sway, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint, t.tint], 0, 1, 3, tmpM);
    }
    for (const t of L.reeds) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > glim * glim || !visible(t.x, t.z)) continue;
      const b = R.batches[d2 < 45 * 45 ? 'grass' : (d2 < 85 * 85 ? 'grass1' : 'grass2')];
      b.addTRS(t.x, t.y, t.z, sway, t.rot, 0, t.s, t.s * 1.5, t.s, [0.6, 0.75, 0.52], 0, 1, 3, tmpM);
    }
    for (const t of L.flowers) {
      const dx = t.x - cp.x, dz = t.z - cp.z, d2 = dx * dx + dz * dz;
      if (d2 > glim * glim || !visible(t.x, t.z)) continue;
      const b = R.batches[d2 < 45 * 45 ? 'flower' : 'flower1'];
      b.addTRS(t.x, t.y, t.z, 0, t.rot, 0, t.s, t.s, t.s, [t.tint, t.tint * 0.9, t.tint], 0, 1, 3, tmpM);
    }
    // Lanterns (emissive paper glow)
    for (let k = 0; k < R.batches.lanterns.length; k++) R.batches.lanterns[k].reset();
    for (const l of L.lanterns) {
      const dx = l.x - cp.x, dz = l.z - cp.z;
      if (dx * dx + dz * dz > 160 ** 2) continue;
      const flicker = 0.55 + 0.12 * Math.sin(g.state.t * 7 + l.x);
      R.batches.lanterns[l.kind].addTRS(l.x, l.y, l.z, 0, 0, 0, l.s, l.s, l.s, [1, 0.92, 0.84], flicker, 1, 0, tmpM);
    }
    // Chests
    R.batches.chest.reset();
    for (const c of g.chests) {
      if (c.opened) continue;
      const dx = c.x - cp.x, dz = c.z - cp.z;
      if (dx * dx + dz * dz > 140 ** 2) continue;
      R.batches.chest.addTRS(c.x, c.y, c.z, 0, c.rot, 0, 1, 1, 1, [1, 1, 1], 0.10, 1, 0, tmpM);
    }
    // Birds circling above landmarks (procedural animation)
    R.batches.bird.reset();
    for (let i = 0; i < 7; i++) {
      const a = g.state.t * (0.16 + i * 0.012) + i * 1.7;
      const cx = [0, 268, 185, -100, 215, 0, 300][i], cz = [0, 210, -215, 60, 95, -320, 110][i];
      const x = cx + Math.cos(a) * (24 + i * 3), z = cz + Math.sin(a) * (24 + i * 3);
      const y = terrainY(x, z) + 24 + Math.sin(a * 2) * 3;
      R.batches.bird.addTRS(x, y, z, 0, -a + PI / 2, Math.sin(a * 6) * 0.25, 1.6, 1.6, 1.6, [0.75, 0.78, 0.80], 0, 1, 0, tmpM);
    }
  }

  // ---- Canyon upgrade: high-poly cliffs, drones, rifle, traced paving -----
  function gatherCanyon(g, R) {
    const B = R.batches, t = g.state.t;
    B.cliff.reset(); B.sett.reset(); B.drone.reset(); B.rifle.reset();
    // 54 eroded cliff-cubes (14x14 quads per face = 2352 tris each) ring the canyon.
    // วัสดุมาจากพรีเซต rock_face ใน atlas quadrant 1 (mat 5).
    for (let i = 0; i < 54; i++) {
      const a = i * TAU / 54 + 0.13;
      const r = 288 + (i % 7) * 19;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = terrainY(x, z);
      // พรีเซต Mapsynth จริง 120 ชุดมากำหนดขนาด/โทนของหน้าผาแต่ละก้อน
      const pr = MAPSYNTH_PRESETS.length ? MAPSYNTH_PRESETS[(i * 7) % MAPSYNTH_PRESETS.length] : null;
      const sm = pr ? clamp(pr[3] || 2, 1, 8) / 2 : 1;
      const s = (26 + (i % 5) * 9) * (0.82 + sm * 0.18);
      B.cliff.addTRS(x, h + s * 0.38, z, 0.04 * (i % 3 - 1), a, 0.05 * (i % 3 - 1),
        s, s * (1.30 + (i % 4) * 0.22), s * 0.86,
        [1.02 + (pr ? pr[2] % 7 : 3) * 0.01, 0.92, 0.76], 0, 1, 5, tmpM);
    }
    // 115 แผ่นหินจาก assets/setts.trace: โทนสี/ความหยาบ/รัศมีจริงจากสแกน 4k
    // วางเป็นทางปูรอบหมู่บ้าน (mat 6 = ทรายริ้วคลื่น, mat 7 = สีลอก/โลหะ)
    for (let i = 0; i < SETTS.length; i++) {
      const st = SETTS[i];
      const col = Math.floor(i / 12), row = i % 12;
      const x = (st[0] - 0.5) * 26 + (col % 2 ? 12 : 0);
      const z = 46 + (st[1] - 0.5) * 26 - 12;
      const y = terrainY(x, z) + 0.02;
      const sc = 0.9 + st[4] * 0.012;
      B.sett.addTRS(x, y, z, 0, (st[2] - 0.5) * 0.5, 0, sc, 1, sc,
        [0.72 + st[2] * 0.45, 0.62 + st[2] * 0.36, 0.52 + st[2] * 0.28],
        0, 1, i % 5 === 0 ? 7 : 6, tmpM);
    }
    // โดรน 12 ตัว: ฮัลล์ 16 ส่วน + 4 ใบพัด + ตาแดง HDR (vCol.r > 2)
    for (let i = 0; i < 12; i++) {
      const a = t * (0.10 + i * 0.009) + i * TAU / 12;
      const rad = 42 + (i % 4) * 22;
      const x = Math.cos(a) * rad + 8, z = 46 + Math.sin(a) * rad * 0.65;
      const y = terrainY(x, z) + 9 + (i % 3) * 4.5 + Math.sin(t * 1.7 + i) * 0.8;
      B.drone.addTRS(x, y, z, Math.sin(t * 2 + i) * 0.08, -a + PI / 2, Math.sin(t * 1.4 + i) * 0.12,
        1.5 + (i % 3) * 0.35, 1.5 + (i % 3) * 0.35, 1.5 + (i % 3) * 0.35,
        [1, 0.94, 0.86], 0, 1, 7, tmpM);
    }
    // ปืนไรเฟิล high-poly วางตามเตา/ค่าย (mat 7 = สีลอกเห็นเนื้อโลหะ)
    for (let i = 0; i < 5; i++) {
      const x = FORGE.x - 5 + i * 2.4, z = FORGE.z + 2 + (i % 2) * 1.4;
      B.rifle.addTRS(x, terrainY(x, z) + 0.55, z, PI / 2, i * 0.7, 0,
        0.9, 0.9, 0.9, [1, 0.98, 0.94], 0, 1, 7, tmpM);
    }
  }

  function gatherChars(g, R) {
    const B = R.batches;
    for (const k of ['box', 'blob', 'cyl', 'sword', 'katana', 'hair', 'beard', 'haori']) B[k].reset();
    const cp = g.camera.pos;
    // Player: instanced batch (เดิม) + บันทึกชิ้นส่วนสำหรับ solid pass
    // ที่ไม่พึ่ง instance attribute → การันตีว่าโมเดลไม่หายบน Android Chrome
    g.player.emit(B, { tint: 1, alpha: 1, emissive: 0 }); // เก็บไว้เฉพาะ shadow pass
    R.playerInstStart = {};
    for (const k of ['box', 'blob', 'cyl', 'sword', 'katana', 'hair', 'beard', 'haori'])
      R.playerInstStart[k] = B[k].n;
    R.playerParts.length = 0;
    g.player.emit(R.playerRec, { tint: 1, alpha: 1, emissive: 0 });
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
    // เอา "ปืนไรเฟิลลอยหลังผู้เล่น" ออก: ตัวละครหลักคือโมเดลซามูไร anime-pilot
    // (คาตานะ/ผมยาว/เครา/ฮาโอริ 23 ชิ้น) ตามภาพอ้างอิง ไม่มี object แปลกปลอมสลักหลัง
    // Projectiles: a small blade-like quad for arrows and a glowing wave
    for (const p of g.projectiles) {
      if (p.friendly) {
        B.sword.addTRS(p.x, p.y, p.z, 0, Math.atan2(p.vx, p.vz), PI / 2, 2.6, 2.6, 2.6, [0.5, 0.95, 1.0], 0.75, 1, 0, tmpM);
      } else {
        B.sword.addTRS(p.x, p.y, p.z, 0, Math.atan2(p.vx, p.vz), PI / 2, 0.55, 0.55, 0.55, [0.62, 0.54, 0.40], 0, 1, 0, tmpM);
      }
    }
    // Pickups as small floating gems
    for (const p of g.pickups) {
      const y = p.y + Math.sin(g.state.t * 3 + p.x) * 0.14;
      B.blob.addTRS(p.x, y, p.z, 0, g.state.t * 1.6, 0, 0.34, 0.34, 0.34, [0.92, 0.76, 0.36], 0.55, 1, 0, tmpM);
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

  const ALL_BATCHES = ['static','cliff','sett','trees','trees1','trees2','rocks','rocks1','lanterns',
    'grass','grass1','grass2','flower','flower1','chest','bird','box','blob','cyl','sword',
    'katana','hair','beard','haori','drone','rifle'];
  // Small or translucent detail need not cast shadows.
  // เงาเฉพาะจากรูปทรงทึบที่มองเห็นจริง: ไม่เอาโคมลอย/ใบดาบบาง ๆ ที่สร้างเงาลอย
  const SHADOW_BATCHES = ['static','cliff','sett','trees','trees1','trees2','rocks','rocks1',
    'chest','box','blob','cyl','katana','hair','beard','haori','drone','rifle'];

  // Projected sun position, used by the volumetric-light pass (god rays).
  function sunScreen(vp, camPos, sd) {
    const x = camPos.x + sd.x * 420, y = camPos.y + sd.y * 420, z = camPos.z + sd.z * 420;
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (!(cw > 0)) return [0.74, 0.24];
    const cx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw;
    const cy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
    return [clamp(cx * 0.5 + 0.5, -0.4, 1.4), clamp(-cy * 0.5 + 0.5, -0.4, 1.4)];
  }

  function setupCommon(g, R) {
    const s = g.state, cam = g.camera;
    const aspect = R.w / Math.max(1, R.h);
    const vp = cam.getVP(aspect);
    // Light view follows the player.
    const sd = s.sunDir;
    const cx = g.player.pos.x, cy = g.player.pos.y, cz = g.player.pos.z;
    m4ortho(lightProj, -104, 104, -104, 104, 1, 420);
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
      uResolution: [R.w, R.h], uWaveAmp: s.weather === 'rain' ? 1.5 : 1.0,
      uDetail: QUALITY_PRESETS[clamp(APP.quality | 0, 0, 2)].detail,
      uSSS: 1, uFogHeight: 0.000015 + s.dust * 0.00002,
      uGolden: s.golden, uDust: s.dust,
      uExposure: 1.42 + s.night * 0.10, uBloomAmt: 0.30 + s.night * 0.12,
      uVignette: 0.18, uTint: [1.02, 1.01, 1.00], uNearFade: 0.4,
      uSunScreen: sunScreen(vp, cam.pos, sd), uGodRay: 0.42 + s.golden * 0.30 + s.dust * 1.6,
      uGrade: [0, 1.0 + s.night * 0.02, 1.01 + s.golden * 0.01],
    });
  }

  function renderFrame(g, R) {
    gatherProps(g, R, g.camera);
    gatherCanyon(g, R);
    gatherChars(g, R);
    setupCommon(g, R);
    R.shadowPass(() => flushInstanced(R, SHADOW_BATCHES, true));
    R.beginScene();
    R.drawSky();
    R.drawFar();
    R.drawTerrain();
    R.drawBatches(ALL_BATCHES);
    // ตัวละคร/โดรน/ปืน: วาดสองด้านและอัปโหลดเอง → ไม่มีทางหายจากการคูล
    // ข้าม instance ของผู้เล่น: กันวาดโมเดลซ้ำ 2 รอบ (z-fighting → จอสั่น/กะพริบตอนเดิน)
    R.drawCharacters(true, R.playerInstStart);
    // วาดโมเดลผู้เล่นครั้งเดียวแบบไม่ใช้ instancing (drawElements + uniform mat4)
    R.drawPlayerSolid(R.playerParts);
    // Planar reflection at half resolution (middle/high quality only).
    if (APP.quality >= 1) R.planarReflection(['static','cliff','sett','trees','rocks','rocks1','lanterns','chest']);
    R.captureRefraction();
    R.drawWater();
    // Particle passes
    if (!R.pAdd) { R.pAdd = new PBatch(R.meshes.quad, 3000); R.pAlpha = new PBatch(R.meshes.quad, 3000); R.pRain = new PBatch(R.meshes.quad, 1000); }
    g.particles.render(R.pAdd, R.pAlpha, R.pRain);
    R.drawParticles(R.pAdd, R.pAlpha, R.pRain);
    R.post();
  }

  /* ------------------------------------------------------------ input -- */
  const panelKey = { KeyM: 'map', KeyJ: 'quests', KeyK: 'skills', KeyO: 'shop' };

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
        case 'KeyL': ui.cameraMode(g.camera.mode === 'lock' ? 'follow' : 'lock'); break;
        case 'KeyV': ui.cameraMode('hold'); break;
        default: break;
      }
    });
    window.addEventListener('keyup', (e) => { input.keys[e.code || e.key] = false; });
    window.addEventListener('blur', () => { for (const k in input.keys) input.keys[k] = false; input.joyX = input.joyY = 0; });

    // Roblox-style third-person: drag = look, bounded sensitivity + dead zone.
    // No automatic pointer-lock on attack (that caused the "กล้องพริ้ว/หมุนแปลก ๆ").
    const LOOK_SENS = 0.0032;
    const lookDelta = (dx, dy) => {
      const cx = clamp(Number.isFinite(dx) ? dx : 0, -140, 140);
      const cy = clamp(Number.isFinite(dy) ? dy : 0, -140, 140);
      const dead = (v) => Math.abs(v) < 1.5 ? 0 : v;
      input.camYaw = clamp(input.camYaw - dead(cx) * LOOK_SENS, -0.22, 0.22);
      input.camPitch = clamp(input.camPitch - dead(cy) * LOOK_SENS * 0.88, -0.16, 0.16);
    };
    canvasEl.addEventListener('mousedown', (e) => {
      if (!g.state.started || g.state.paused || g.state.dead) return;
      input.dragging = true;
      input.dragButton = e.button;
      if (e.button === 2) {
        if (g.dialogue) { g.advanceDialogue(); return; }
        if (g.player.attack('heavy')) A.audio.play('heavy');
        if (!input.locked && canvasEl.requestPointerLock) {
          // ปฏิเสธ pointer lock นอก user gesture → เคลียร์สถานะ ไม่ให้ค้าง "ล็อก" ค้าง
          try { const pr = canvasEl.requestPointerLock(); if (pr && pr.catch) pr.catch(() => { input.locked = false; }); }
          catch (err) { input.locked = false; /* เบราว์เซอร์ไม่รองรับ: ใช้โหมดลาก */ }
        }
      } else if (e.button === 0) {
        if (g.dialogue) { g.advanceDialogue(); return; }
        if (g.player.attack()) A.audio.play('slash');
      }
    });
    window.addEventListener('mouseup', () => { input.dragging = false; input.dragButton = -1; });
    window.addEventListener('contextmenu', (e) => { if (e.preventDefault) e.preventDefault(); });
    window.addEventListener('mousemove', (e) => {
      if (input.locked || input.dragging) lookDelta(e.movementX || 0, e.movementY || 0);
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
        if (!window.__wuxiaTouch && x < window.innerWidth * 0.45 && joyId === null) { joyId = t.identifier; joyOx = x; joyOy = y; }
        else if (lookId === null) { lookId = t.identifier; lookX = x; lookY = y; }
      }
    }, touchOpts);
    canvasEl.addEventListener('touchmove', (e) => {
      if (e.preventDefault) e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          input.joyX = clamp((t.clientX - joyOx) / 55, -1, 1);
          input.joyY = clamp((t.clientY - joyOy) / 55, -1, 1);
        } else if (t.identifier === lookId) {
          lookDelta(t.clientX - lookX, t.clientY - lookY);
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
      if (R()) R().resize(window.innerWidth, window.innerHeight, QUALITY_PRESETS[clamp(A.quality | 0, 0, 2)].dpr);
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
    // ใช้โทเคนจริงจาก GameDesignTokens เป็น CSS variables ของทั้ง HUD
    applyDesignTokens(document);
    progress(0); await nextFrame();
    // ความละเอียดภูมิประเทศขั้นสูงสุด (step 4 แทน 6 → ~245k สามเหลี่ยม)
    const world = buildWorldData(2);
    APP.world = world;
    progress(1); await nextFrame();

    let R;
    try {
      R = new Renderer(canvas, world, { dpr: QUALITY_PRESETS[1].dpr, shadowSize: QUALITY_PRESETS[1].shadow });
    } catch (err) {
      bootMsg.textContent = 'ต้องใช้เบราว์เซอร์ที่รองรับ WebGL2 จึงจะเข้าสู่ยุทธภพได้ (โปรดอัปเดตเบราว์เซอร์หรือเปิดเร่งฮาร์ดแวร์)';
      bootBar.style.width = '100%';
      console.error('[wuxia] WebGL2 unavailable:', err);
      return;
    }
    APP.R = R;
    // มือถืออาจระงับ/คืน WebGL context เมื่อสลับแอป: กันจอดำถาวร
    canvas.addEventListener('webglcontextlost', (e) => {
      if (e.preventDefault) e.preventDefault();
      boot.classList.remove('off');
      bootMsg.textContent = 'กำลังกู้คืนการแสดงผล 3D…';
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try { window.location.reload(); } catch (err) { /* ถ้า reload ไม่ได้ รอรอบถัดไป */ }
    });
    progress(2); await nextFrame();

    const audio = new AudioEngine();
    APP.audio = audio;
    const g = new Game(world, R, audio);
    APP.game = g;
    progress(3); await nextFrame();

    const ui = new UI(g);
    APP.ui = ui;
    bindInput(g, ui);
    // เบราว์เซอร์อนุญาตเสียงหลังผู้ใช้แตะ/กดครั้งแรกเท่านั้น (ไม่มีหน้าเริ่มเกมแล้ว)
    const wakeAudio = () => {
      audio.resume();
      for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchstart'])
        window.removeEventListener(ev, wakeAudio, true);
    };
    for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchstart'])
      window.addEventListener(ev, wakeAudio, true);
    audio.setVolume(g.state.volume);
    audio.setMusic(g.state.music);
    progress(4); await nextFrame();

    // Debug hook for automated smoke tests / tinkering.
    window.__wuxia = {
      game: g, ui, R, world, audio, input, keys: input.keys,
      SKILLS: skillSummary(), STAGES, QUALITY_PRESETS, ATMOS, MAPSYNTH_PRESETS, SETTS,
      UPSTREAM, GDT, GDT_RECIPES, GDT_COMPOUNDS, GDT_ERGONOMICS, RENDER_TECHNIQUES,
      ANIME_PILOT, GAITS, JOINT_LIMITS, PILOT_SPRINGS,
      LOCOMOTION_API: { summary: locomotionSummary, gait: gaitSpec, gaitForSpeed, pose: locomotionPose,
        clip: exportLocomotionClip, limits: JOINT_LIMITS, springs: () => g.player.pilotPose,
        controller: () => g.player.locomotion.summary() },
      UPSTREAM_API: { has: upstreamHas, file: upstreamFile, files: upstreamFiles, summary: upstreamSummary,
        token: designToken, recipe: designRecipe },
      get fps() { return APP.fps; },
      start(load = false) { ui.startGame(load); },
      APP,
    };
    // ไม่มีหน้าเริ่มเกม: state.started = true ตั้งแต่สร้าง Game
    progress(5);
    setTimeout(() => boot.classList.add('off'), 240);
    APP.last = 0;
    (window.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 16)))(loop);
  }

  // Boot delay lets the boot screen paint first.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bootGame, 60));
  else setTimeout(bootGame, 60);
})();
