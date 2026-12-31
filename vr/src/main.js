import * as THREE from 'three';
import { createWorld, createPlayerModel, createDroneModel, animateHumanoid, animateEnemy } from './world.js';
import {
  RULES, clamp, distanceXZ, angleBetween, createPlayerState, createEnemy,
  movePlayer, startDodge, startAttack, attackHits, damageEnemy, damagePlayer,
  updateEnemy, useArcSkill, useHeal, waveDefinition,
} from './logic.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const enemyLayer = $('enemy-layer');
const fxLayer = $('fx-layer');
const TAU = Math.PI * 2;
const player = createPlayerState();
const keys = Object.create(null);
const touchMove = { x: 0, z: 0 };
const particleGeometry = new THREE.OctahedronGeometry(0.085, 0);
const particles = [];
const effects = [];
const floaters = [];

let renderer, scene, camera, world, playerModel;
let mode = 'menu';
let wave = 1;
let score = 0;
let highScore = readHighScore();
let enemies = [];
let nextEnemyId = 1;
let elapsed = 0;
let lastFrame = performance.now();
let cameraYaw = 0;
let cameraPitch = 0.34;
let cameraDistance = 8.4;
let firstPerson = false;
let lockedTarget = null;
let cameraShake = 0;
let waveDelay = 0;
let toastTimer = 0;
let audioContext = null;
let muted = false;
let ambientNodes = [];
let joystickPointer = null;
let drag = null;

function readHighScore() {
  try { return Number(localStorage.getItem('astral-blade-best') || 0) || 0; } catch { return 0; }
}
function saveHighScore() {
  try { localStorage.setItem('astral-blade-best', String(highScore)); } catch { /* private mode */ }
}
function padScore(value) { return String(Math.max(0, Math.round(value))).padStart(6, '0'); }
function showToast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}
function setScreen(id) {
  for (const name of ['menu', 'pause-screen', 'gameover-screen', 'victory-screen']) {
    $(name).classList.toggle('is-hidden', name !== id);
  }
}
function setHud(visible) { $('hud').classList.toggle('is-hidden', !visible); }
function setTouchVisible(visible) {
  $('touch-controls').classList.toggle('is-hidden', !visible);
  $('app').classList.toggle('touch-active', visible);
}

// ---------- Renderer and original procedural scene ----------
function init() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07111f);
    scene.fog = new THREE.FogExp2(0x07111f, 0.012);
    camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 260);
    camera.position.set(0, 5, 14);

    scene.add(new THREE.HemisphereLight(0x8dd9ff, 0x07111f, 1.45));
    const sun = new THREE.DirectionalLight(0xffe0b0, 2.1);
    sun.position.set(8, 16, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 55;
    scene.add(sun);
    const cyanLight = new THREE.PointLight(0x36e8dc, 32, 34, 2);
    cyanLight.position.set(-8, 4, 2); scene.add(cyanLight);
    const violetLight = new THREE.PointLight(0x7768ff, 38, 38, 2);
    violetLight.position.set(0, 6, -16); scene.add(violetLight);

    world = createWorld(scene);
    playerModel = createPlayerModel('player');
    scene.add(playerModel.root);
    playerModel.root.position.set(player.x, player.y, player.z);
    playerModel.root.rotation.y = player.yaw;
    bindEvents();
    resize();
    updateHud();
    requestAnimationFrame(frame);
    window.__ASTRAL__ = {
      getState: () => ({ mode, wave, score, player: { ...player }, enemies: enemies.map((e) => ({ id: e.id, type: e.type, hp: e.hp, dead: e.dead })) }),
      start: startGame,
      attack,
      skill: arcSkill,
      heal: heal,
      spawnWave,
      toggleView,
    };
  } catch (error) {
    console.error('ASTRAL BLADE renderer initialization failed:', error);
    $('fallback').classList.remove('is-hidden');
    $('menu').classList.add('is-hidden');
  }
}

function resize() {
  if (!renderer || !camera) return;
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

// ---------- Audio: tiny procedural WebAudio cues, started by user gesture ----------
function initAudio() {
  if (audioContext || muted) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    audioContext = new AudioCtor();
    const gain = audioContext.createGain();
    gain.gain.value = 0.018;
    const filter = audioContext.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    const osc = audioContext.createOscillator();
    osc.type = 'sawtooth'; osc.frequency.value = 55;
    osc.connect(filter); filter.connect(gain); gain.connect(audioContext.destination);
    osc.start();
    ambientNodes = [osc, gain, filter];
  } catch { audioContext = null; }
}
function tone(frequency, duration, type = 'sine', volume = 0.035, endFrequency = null) {
  if (!audioContext || muted) return;
  try {
    const now = audioContext.currentTime;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = type; osc.frequency.setValueAtTime(frequency, now);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain); gain.connect(audioContext.destination);
    osc.start(now); osc.stop(now + duration + 0.02);
  } catch { /* audio is optional */ }
}
function soundSwing() { tone(190, 0.13, 'sawtooth', 0.025, 640); }
function soundHit() { tone(105, 0.16, 'square', 0.045, 48); tone(720, 0.07, 'sine', 0.02, 240); }
function soundSkill() { tone(180, 0.45, 'sawtooth', 0.035, 920); }
function soundHeal() { tone(420, 0.35, 'sine', 0.025, 840); }

// ---------- Game state ----------
function disposeModel(root) {
  const geometries = new Set(), materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const mat of materials) mat.dispose();
}
function clearEnemies() {
  for (const enemy of enemies) {
    if (enemy.model) { scene.remove(enemy.model.root); disposeModel(enemy.model.root); }
    if (enemy.tag) enemy.tag.remove();
  }
  enemies = [];
  lockedTarget = null;
  for (const p of particles) { scene.remove(p.mesh); p.mesh.material.dispose(); }
  particles.length = 0;
  for (const effect of effects) { scene.remove(effect.mesh); effect.mesh.geometry.dispose(); effect.mesh.material.dispose(); }
  effects.length = 0;
  for (const floater of floaters) floater.el.remove();
  floaters.length = 0;
}
function rewardEnemy(enemy) {
  if (enemy.rewarded) return;
  enemy.rewarded = true;
  score += enemy.score;
  highScore = Math.max(highScore, score);
  saveHighScore();
  showToast(`TARGET PURGED // +${enemy.score}`);
}
function spawnEnemy(type, x, z) {
  const enemy = createEnemy(type, x, z, nextEnemyId++);
  enemy.y = 0; // model roots sit on the arena; drone geometry hovers internally
  const model = type === 'drone' ? createDroneModel() : createPlayerModel(type === 'warden' ? 'warden' : 'blade');
  enemy.model = model;
  enemy.root = model.root;
  enemy.root.position.set(enemy.x, enemy.y, enemy.z);
  enemy.root.rotation.y = enemy.yaw;
  scene.add(enemy.root);
  const tag = document.createElement('div');
  tag.className = 'enemy-tag';
  const name = document.createElement('div'); name.className = 'enemy-name'; name.textContent = enemy.name;
  const meter = document.createElement('div'); meter.className = 'enemy-meter';
  const fill = document.createElement('i'); meter.appendChild(fill);
  tag.append(name, meter); enemyLayer.appendChild(tag);
  enemy.tag = tag; enemy.tagFill = fill;
  enemies.push(enemy);
  return enemy;
}
function spawnWave(number) {
  clearEnemies();
  wave = number;
  waveDelay = 0;
  const types = waveDefinition(number);
  types.forEach((type, index) => {
    const angle = index / types.length * TAU + (number * 0.7);
    const radius = type === 'warden' ? 7.5 : 10.5;
    spawnEnemy(type, Math.sin(angle) * radius, Math.cos(angle) * radius - 2);
  });
  $('wave-label').textContent = `WAVE 0${number} / 03`;
  $('objective').textContent = number === 3 ? 'DESTROY THE ASTRAL WARDEN' : 'PURGE THE SENTINELS';
  showToast(`WAVE 0${number} // ${number === 3 ? 'WARDEN SIGNATURE' : 'RIFT CONTACT'}`);
  updateHud();
}
function startGame() {
  initAudio();
  if (audioContext?.state === 'suspended') audioContext.resume().catch(() => {});
  Object.assign(player, createPlayerState());
  clearEnemies();
  score = 0; wave = 1; waveDelay = 0; cameraShake = 0; lockedTarget = null;
  cameraYaw = 0; cameraPitch = 0.34; cameraDistance = 8.4;
  firstPerson = false; $('vr-frame').classList.add('is-hidden'); playerModel.root.visible = true;
  mode = 'playing';
  setScreen(null); setHud(true);
  setTouchVisible(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  spawnWave(1);
  showToast('ASTRAL LINK ESTABLISHED');
}
function returnToMenu() {
  mode = 'menu'; clearEnemies(); Object.assign(player, createPlayerState());
  firstPerson = false; $('vr-frame').classList.add('is-hidden'); playerModel.root.visible = true;
  setScreen('menu'); setHud(false); setTouchVisible(false);
}
function pauseGame() {
  if (mode === 'playing') { mode = 'paused'; setScreen('pause-screen'); setTouchVisible(false); }
  else if (mode === 'paused') { mode = 'playing'; setScreen(null); setTouchVisible(window.matchMedia?.('(pointer: coarse)').matches ?? false); }
}
function finishGame(victory) {
  if (mode !== 'playing') return;
  mode = victory ? 'victory' : 'gameover';
  highScore = Math.max(highScore, score); saveHighScore();
  setTouchVisible(false);
  if (victory) {
    $('victory-stats').textContent = `SCORE ${padScore(score)} · BEST ${padScore(highScore)}`;
    setScreen('victory-screen');
    soundSkill();
  } else {
    $('gameover-stats').textContent = `WAVE 0${wave} · SCORE ${padScore(score)}`;
    setScreen('gameover-screen');
    tone(120, 0.7, 'sawtooth', 0.04, 35);
  }
  updateHud();
}

// ---------- Player actions ----------
function nearestEnemy(maxDistance = Infinity) {
  let best = null, bestDistance = maxDistance;
  for (const enemy of enemies) {
    if (enemy.dead) continue;
    const d = distanceXZ(player, enemy);
    if (d < bestDistance) { best = enemy; bestDistance = d; }
  }
  return best;
}
function attack() {
  if (mode !== 'playing') return;
  const target = lockedTarget && !lockedTarget.dead ? lockedTarget : nearestEnemy(4.2);
  if (target) player.yaw = angleBetween(player, target);
  if (startAttack(player)) soundSwing();
}
function dodge() {
  if (mode !== 'playing') return;
  if (startDodge(player, getMoveInput())) { soundSwing(); spawnBurst(new THREE.Vector3(player.x, 0.25, player.z), 0x6df5e7, 5); }
}
function arcSkill() {
  if (mode !== 'playing') return;
  const wasReady = !player.dead && player.skillCooldown <= 0 && player.stamina >= 25;
  const hits = useArcSkill(player, enemies);
  for (const enemy of enemies) if (enemy.dead) rewardEnemy(enemy);
  if (wasReady) {
    soundSkill(); cameraShake = 0.22;
    spawnRing(new THREE.Vector3(player.x, 0.18, player.z), 0x78a7ff, 6.2);
    spawnBurst(new THREE.Vector3(player.x, 1.1, player.z), 0x78a7ff, 18);
    showToast(hits ? `ARC RUSH // ${hits} TARGET${hits === 1 ? '' : 'S'}` : 'ARC RUSH // EMPTY');
  } else showToast('ARC RUSH // RECHARGING');
  updateHud();
}
function heal() {
  if (mode !== 'playing') return;
  const amount = useHeal(player);
  if (amount > 0) { soundHeal(); showDamage(`+${amount}`, new THREE.Vector3(player.x, 2.2, player.z), 'heal'); }
  else showToast(player.healCharges <= 0 ? 'REPAIR // NO CHARGES' : 'REPAIR // UNAVAILABLE');
  updateHud();
}
function toggleView() {
  firstPerson = !firstPerson;
  $('vr-frame').classList.toggle('is-hidden', !firstPerson);
  playerModel.root.visible = !firstPerson;
  showToast(firstPerson ? 'VR SIM // FIRST PERSON' : 'VR SIM // THIRD PERSON');
}
function toggleLock() {
  if (mode !== 'playing') return;
  lockedTarget = lockedTarget && !lockedTarget.dead ? null : nearestEnemy(18);
  showToast(lockedTarget ? `TARGET LOCK // ${lockedTarget.name}` : 'TARGET RELEASED');
}

// ---------- Input ----------
function getMoveInput() {
  const forward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touchMove.z;
  const right = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touchMove.x;
  return {
    x: -Math.sin(cameraYaw) * forward + Math.cos(cameraYaw) * right,
    z: -Math.cos(cameraYaw) * forward - Math.sin(cameraYaw) * right,
    sprint: !!(keys.ShiftLeft || keys.ShiftRight),
  };
}
function bindEvents() {
  window.addEventListener('resize', resize);
  window.addEventListener('keydown', (event) => {
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyP') { pauseGame(); return; }
    if (mode === 'menu' && (event.code === 'Enter' || event.code === 'Space')) { startGame(); return; }
    if (mode !== 'playing') return;
    if (event.code === 'KeyJ') attack();
    if (event.code === 'Space') dodge();
    if (event.code === 'KeyQ') arcSkill();
    if (event.code === 'KeyE') heal();
    if (event.code === 'KeyV') toggleView();
    if (event.code === 'KeyM') toggleMute();
    if (event.code === 'Tab') toggleLock();
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  window.addEventListener('blur', () => { for (const key of Object.keys(keys)) keys[key] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'playing') pauseGame(); });

  canvas.addEventListener('pointerdown', (event) => {
    if (mode !== 'playing') return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.lastX, dy = event.clientY - drag.lastY;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) {
      cameraYaw -= dx * 0.005;
      cameraPitch = clamp(cameraPitch + dy * 0.004, 0.08, 1.05);
    }
    drag.lastX = event.clientX; drag.lastY = event.clientY;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && event.button === 0) attack();
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    cameraDistance = clamp(cameraDistance + event.deltaY * 0.008, 4.2, 13);
  }, { passive: false });
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); showToast('GRAPHICS CONTEXT LOST // RELOAD TO RECONNECT'); });

  const click = (id, fn) => $(id).addEventListener('click', (event) => { event.stopPropagation(); fn(); });
  click('enter-btn', startGame);
  click('how-btn', () => $('how-panel').classList.toggle('is-hidden'));
  click('attack-btn', attack); click('touch-attack', attack);
  click('dodge-btn', dodge); click('touch-dodge', dodge);
  click('skill-btn', arcSkill); click('touch-skill', arcSkill);
  click('heal-btn', heal); click('touch-heal', heal);
  click('view-btn', toggleView); click('mute-btn', toggleMute); click('pause-btn', pauseGame);
  click('resume-btn', pauseGame); click('restart-pause-btn', startGame); click('retry-btn', startGame);
  click('again-btn', startGame); click('menu-btn', returnToMenu); click('victory-menu-btn', returnToMenu);
  bindJoystick();
}
function toggleMute() {
  muted = !muted;
  $('mute-btn').innerHTML = `${muted ? 'MUTED' : 'SOUND'} <kbd>M</kbd>`;
  if (muted && audioContext) audioContext.suspend().catch(() => {});
  else if (!muted && audioContext) { audioContext.resume().catch(() => {}); initAudio(); }
}
function bindJoystick() {
  const joystick = $('joystick'), stick = $('stick');
  const update = (event) => {
    const rect = joystick.getBoundingClientRect();
    let x = (event.clientX - (rect.left + rect.width / 2)) / 42;
    let z = (event.clientY - (rect.top + rect.height / 2)) / 42;
    const length = Math.hypot(x, z);
    if (length > 1) { x /= length; z /= length; }
    touchMove.x = x; touchMove.z = z;
    stick.style.transform = `translate(${x * 28}px,${z * 28}px)`;
  };
  joystick.addEventListener('pointerdown', (event) => {
    joystickPointer = event.pointerId; joystick.setPointerCapture?.(event.pointerId); update(event); event.preventDefault();
  });
  joystick.addEventListener('pointermove', (event) => { if (joystickPointer === event.pointerId) update(event); });
  const end = (event) => {
    if (joystickPointer !== event.pointerId) return;
    joystickPointer = null; touchMove.x = 0; touchMove.z = 0; stick.style.transform = '';
  };
  joystick.addEventListener('pointerup', end); joystick.addEventListener('pointercancel', end);
}

// ---------- Combat and effects ----------
function spawnBurst(position, color, count = 8) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(particleGeometry, mat);
    mesh.position.copy(position);
    scene.add(mesh);
    const angle = Math.random() * TAU, speed = 1.5 + Math.random() * 4;
    particles.push({ mesh, vx: Math.cos(angle) * speed, vy: 1 + Math.random() * 3, vz: Math.sin(angle) * speed, life: 0.45 + Math.random() * 0.35, maxLife: 0.8 });
  }
}
function spawnRing(position, color, radius = 2) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.045, 6, 40), mat);
  ring.position.copy(position); ring.rotation.x = Math.PI / 2; scene.add(ring);
  effects.push({ mesh: ring, life: 0.5, maxLife: 0.5, radius });
}
function showDamage(text, position, className = '') {
  const el = document.createElement('div');
  el.className = `damage-number ${className}`; el.textContent = text;
  fxLayer.appendChild(el);
  floaters.push({ el, position: position.clone(), life: 0.8 });
}
function updateEffects(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt;
    p.vy -= 7 * dt;
    p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += dt * 5; p.mesh.rotation.y += dt * 7;
    p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
    p.mesh.scale.setScalar(Math.max(0.05, p.life / p.maxLife));
    if (p.life <= 0) { scene.remove(p.mesh); p.mesh.material.dispose(); particles.splice(i, 1); }
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const effect = effects[i]; effect.life -= dt;
    const p = 1 - effect.life / effect.maxLife;
    effect.mesh.scale.setScalar(1 + p * effect.radius);
    effect.mesh.material.opacity = Math.max(0, 0.75 * (1 - p));
    if (effect.life <= 0) { scene.remove(effect.mesh); effect.mesh.geometry.dispose(); effect.mesh.material.dispose(); effects.splice(i, 1); }
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.life -= dt; f.position.y += dt * 0.8;
    const projected = project(f.position);
    if (projected) { f.el.style.left = `${projected.x}px`; f.el.style.top = `${projected.y}px`; }
    if (f.life <= 0) { f.el.remove(); floaters.splice(i, 1); }
  }
}
function project(position) {
  const v = position.clone().project(camera);
  if (v.z < -1 || v.z > 1) return null;
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
}
function updateEnemyLabels() {
  for (const enemy of enemies) {
    if (!enemy.tag) continue;
    const height = enemy.type === 'drone' ? 2.35 : enemy.type === 'warden' ? 3.5 : 2.65;
    const projected = project(new THREE.Vector3(enemy.x, height, enemy.z));
    enemy.tag.style.display = projected && !enemy.dead ? 'block' : 'none';
    if (projected) {
      enemy.tag.style.left = `${projected.x}px`; enemy.tag.style.top = `${projected.y}px`;
      enemy.tagFill.style.width = `${Math.max(0, enemy.hp / enemy.maxHp * 100)}%`;
    }
  }
  const marker = $('lock-marker');
  if (lockedTarget && !lockedTarget.dead) {
    const height = lockedTarget.type === 'drone' ? 1.8 : lockedTarget.type === 'warden' ? 3 : 2.1;
    const projected = project(new THREE.Vector3(lockedTarget.x, height, lockedTarget.z));
    marker.classList.toggle('is-hidden', !projected);
    if (projected) { marker.style.left = `${projected.x}px`; marker.style.top = `${projected.y}px`; }
  } else { lockedTarget = null; marker.classList.add('is-hidden'); }
}

function updatePlayer(dt) {
  movePlayer(player, getMoveInput(), dt);
  if (player.attackT > 0) {
    player.attackT += dt;
    for (const enemy of enemies) {
      if (attackHits(player, enemy)) {
        const damage = 17 + player.combo * 5;
        const dealt = damageEnemy(enemy, damage);
        if (dealt > 0) {
          showDamage(`-${dealt}`, new THREE.Vector3(enemy.x, enemy.type === 'drone' ? 2 : 2.4, enemy.z));
          spawnBurst(new THREE.Vector3(enemy.x, enemy.type === 'drone' ? 1.4 : 1.2, enemy.z), enemy.type === 'drone' ? 0xff5b78 : 0xf4c77a, 9);
          soundHit(); cameraShake = Math.max(cameraShake, 0.12);
          if (enemy.dead) rewardEnemy(enemy);
        }
      }
    }
    if (player.attackT >= player.attackDuration) { player.attackT = 0; player.attackHit = false; }
  }
  playerModel.root.position.set(player.x, player.y, player.z);
  playerModel.root.rotation.y = player.yaw;
  animateHumanoid(playerModel, player, elapsed);
  if (player.dead) finishGame(false);
}
function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const incoming = updateEnemy(enemy, player, dt);
    if (incoming > 0 && damagePlayer(player, incoming) > 0) {
      showDamage(`-${incoming}`, new THREE.Vector3(player.x, 2.1, player.z), 'player-hit');
      spawnBurst(new THREE.Vector3(player.x, 1.1, player.z), 0xff5b78, 7);
      soundHit(); cameraShake = Math.max(cameraShake, 0.2);
    }
    enemy.root.position.x = enemy.x; enemy.root.position.z = enemy.z;
    enemy.moving = !enemy.dead && distanceXZ(enemy, player) > enemy.range;
    if (enemy.type !== 'drone') enemy.root.rotation.y = enemy.yaw;
    animateEnemy(enemy.model, enemy, elapsed);
    if (enemy.dead && enemy.deathT <= 0) {
      scene.remove(enemy.root); disposeModel(enemy.model.root); enemy.tag?.remove(); enemies.splice(i, 1);
      if (lockedTarget === enemy) lockedTarget = null;
    }
  }
  // Soft separation keeps the arena readable when several enemies converge.
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j];
    if (a.dead || b.dead) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
    const min = (a.radius + b.radius) * 0.8;
    if (d < min) { const push = (min - d) * 0.5; a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push; }
  }
}
function updateWave(dt) {
  if (enemies.length || player.dead) return;
  waveDelay += dt;
  if (waveDelay < 1.35) return;
  if (wave >= 3) finishGame(true);
  else spawnWave(wave + 1);
}
function updateHud() {
  $('hp-fill').style.width = `${clamp(player.hp / player.maxHp * 100, 0, 100)}%`;
  $('stamina-fill').style.width = `${clamp(player.stamina / player.maxStamina * 100, 0, 100)}%`;
  $('hp-text').textContent = Math.ceil(player.hp);
  $('stamina-text').textContent = Math.ceil(player.stamina);
  $('score').textContent = padScore(score);
  $('high-score').textContent = padScore(highScore);
  $('skill-cd').textContent = player.skillCooldown > 0 ? `${player.skillCooldown.toFixed(1)}s` : 'READY';
  $('heal-cd').textContent = player.healCharges > 0 ? `${player.healCharges} CHARGES` : 'EMPTY';
}

// ---------- Camera and main loop ----------
function updateCamera(dt) {
  const target = new THREE.Vector3(player.x, player.y + 1.35, player.z);
  if (mode === 'menu') {
    const a = elapsed * 0.09;
    const desired = new THREE.Vector3(Math.sin(a) * 11, 5.2 + Math.sin(elapsed * 0.2) * 0.4, Math.cos(a) * 11);
    camera.position.lerp(desired, 1 - Math.exp(-3 * dt));
    camera.lookAt(0, 1.2, 0);
    return;
  }
  if (firstPerson) {
    const head = new THREE.Vector3(player.x, player.y + 1.85, player.z);
    camera.position.lerp(head, 1 - Math.exp(-18 * dt));
    const look = new THREE.Vector3(player.x - Math.sin(cameraYaw) * 8, player.y + 1.55, player.z - Math.cos(cameraYaw) * 8);
    camera.lookAt(look);
  } else {
    const horizontal = Math.cos(cameraPitch) * cameraDistance;
    const desired = new THREE.Vector3(
      target.x + Math.sin(cameraYaw) * horizontal,
      target.y + Math.sin(cameraPitch) * cameraDistance + 0.5,
      target.z + Math.cos(cameraYaw) * horizontal,
    );
    camera.position.lerp(desired, 1 - Math.exp(-9 * dt));
    camera.lookAt(target);
  }
  if (cameraShake > 0) {
    camera.position.x += (Math.random() - 0.5) * cameraShake;
    camera.position.y += (Math.random() - 0.5) * cameraShake * 0.5;
    cameraShake = Math.max(0, cameraShake - dt * 1.8);
  }
}
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now; elapsed += dt;
  world.update(elapsed);
  if (mode === 'playing') {
    updatePlayer(dt); updateEnemies(dt); updateWave(dt); updateHud();
  } else if (mode === 'menu') {
    playerModel.root.position.set(player.x, player.y, player.z);
    playerModel.root.rotation.y = player.yaw + Math.sin(elapsed * 0.3) * 0.15;
    animateHumanoid(playerModel, player, elapsed);
  }
  updateEffects(dt);
  updateCamera(dt);
  updateEnemyLabels();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

init();
