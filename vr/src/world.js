import * as THREE from 'three';

const TAU = Math.PI * 2;
const material = (color, options = {}) => new THREE.MeshStandardMaterial({
  color, roughness: 0.48, metalness: 0.28, ...options,
});
const glow = (color, options = {}) => new THREE.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity: 1.4, roughness: 0.25, metalness: 0.15, ...options,
});
function mesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function limb(parent, x, y, z, length, radius, mat) {
  const pivot = group(parent, x, y, z);
  mesh(pivot, new THREE.CylinderGeometry(radius * 0.82, radius, length, 7), mat, 0, -length / 2, 0);
  return pivot;
}
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Original procedural astronaut/swordfighter. No external character assets. */
export function createPlayerModel(variant = 'player') {
  const enemy = variant === 'blade';
  const warden = variant === 'warden';
  const root = new THREE.Group();
  const armor = material(enemy ? 0x271b2d : warden ? 0x293548 : 0x26394a, { metalness: 0.72, roughness: 0.3 });
  const cloth = material(enemy ? 0x48202d : warden ? 0x182c46 : 0x163e4b, { roughness: 0.88, metalness: 0.05 });
  const trim = material(enemy ? 0xd84b62 : warden ? 0x65a9ff : 0x67e8e0, { emissive: enemy ? 0x5c1020 : 0x0c6f78, emissiveIntensity: 0.8 });
  const skin = material(enemy ? 0x8b6670 : 0xb8a28c, { roughness: 0.8 });
  const dark = material(0x101923, { metalness: 0.65, roughness: 0.35 });
  const bladeMat = glow(enemy ? 0xff4969 : warden ? 0x73b9ff : 0x9cf9ef, { emissiveIntensity: 1.8 });

  const hips = group(root, 0, 0.96, 0);
  const torso = group(hips, 0, 0.42, 0);
  const body = mesh(torso, new THREE.CapsuleGeometry(0.32, 0.56, 4, 8), armor, 0, 0.34, 0);
  body.scale.set(warden ? 1.35 : 1, 1, warden ? 1.2 : 0.82);
  mesh(torso, new THREE.BoxGeometry(0.56, 0.12, 0.38), trim, 0, 0.18, 0.02);
  const head = group(torso, 0, 0.91, 0);
  mesh(head, new THREE.SphereGeometry(0.255, 12, 8), skin, 0, 0, 0);
  const hood = mesh(head, new THREE.SphereGeometry(0.29, 12, 8, 0, TAU, 0, Math.PI * 0.72), cloth, 0, 0.04, -0.035);
  hood.scale.z = 0.9;
  mesh(head, new THREE.BoxGeometry(0.29, 0.055, 0.035), trim, 0, 0.025, 0.245);
  if (warden) {
    const hornL = mesh(head, new THREE.ConeGeometry(0.09, 0.55, 5), trim, -0.22, 0.28, 0);
    hornL.rotation.z = -0.45;
    const hornR = mesh(head, new THREE.ConeGeometry(0.09, 0.55, 5), trim, 0.22, 0.28, 0);
    hornR.rotation.z = 0.45;
  }

  const armL = limb(torso, -0.43, 0.59, 0, 0.62, 0.105, armor);
  const armR = limb(torso, 0.43, 0.59, 0, 0.62, 0.105, armor);
  const foreL = limb(armL, 0, -0.61, 0, 0.54, 0.09, cloth);
  const foreR = limb(armR, 0, -0.61, 0, 0.54, 0.09, cloth);
  mesh(foreL, new THREE.SphereGeometry(0.11, 8, 6), skin, 0, -0.55, 0);
  mesh(foreR, new THREE.SphereGeometry(0.11, 8, 6), skin, 0, -0.55, 0);

  const legL = limb(hips, -0.19, 0, 0, 0.48, 0.13, cloth);
  const legR = limb(hips, 0.19, 0, 0, 0.48, 0.13, cloth);
  const shinL = limb(legL, 0, -0.47, 0, 0.43, 0.11, armor);
  const shinR = limb(legR, 0, -0.47, 0, 0.43, 0.11, armor);
  mesh(shinL, new THREE.BoxGeometry(0.22, 0.13, 0.38), dark, 0, -0.43, 0.09);
  mesh(shinR, new THREE.BoxGeometry(0.22, 0.13, 0.38), dark, 0, -0.43, 0.09);

  if (!enemy) {
    const cloak = mesh(torso, new THREE.ConeGeometry(0.48, 1.12, 7, 1, true), cloth, 0, 0.05, -0.22);
    cloak.rotation.x = 0.12;
    cloak.material.side = THREE.DoubleSide;
  }

  const sword = group(foreR, 0, -0.58, 0.03);
  mesh(sword, new THREE.CylinderGeometry(0.045, 0.045, 0.32, 8), dark, 0, -0.04, 0);
  mesh(sword, new THREE.BoxGeometry(0.42, 0.07, 0.1), trim, 0, 0.13, 0);
  const blade = mesh(sword, new THREE.BoxGeometry(0.105, 1.28, 0.055), bladeMat, 0, 0.82, 0);
  blade.scale.x = warden ? 1.5 : 1;
  const tip = mesh(sword, new THREE.ConeGeometry(0.075, 0.28, 4), bladeMat, 0, 1.59, 0);
  tip.rotation.y = Math.PI / 4;
  if (warden) root.scale.setScalar(1.28);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, hips, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, sword, blade, materials: [armor, cloth, trim, bladeMat] };
}

export function createDroneModel() {
  const root = new THREE.Group();
  const shell = material(0x202638, { metalness: 0.82, roughness: 0.25 });
  const coreMat = glow(0xff416c, { emissiveIntensity: 2.2 });
  const ringMat = glow(0x9b5cff, { emissiveIntensity: 1.2, transparent: true, opacity: 0.72 });
  const body = mesh(root, new THREE.IcosahedronGeometry(0.58, 1), shell, 0, 1.35, 0);
  body.scale.y = 0.82;
  const core = mesh(root, new THREE.SphereGeometry(0.23, 12, 8), coreMat, 0, 1.35, 0.42);
  const ringA = mesh(root, new THREE.TorusGeometry(0.82, 0.035, 6, 32), ringMat, 0, 1.35, 0);
  ringA.rotation.x = Math.PI / 2;
  const ringB = mesh(root, new THREE.TorusGeometry(0.68, 0.025, 6, 28), ringMat, 0, 1.35, 0);
  ringB.rotation.y = Math.PI / 2;
  const shards = [];
  for (let i = 0; i < 3; i++) {
    const shard = mesh(root, new THREE.OctahedronGeometry(0.13, 0), coreMat, Math.cos(i * TAU / 3) * 0.92, 1.35 + Math.sin(i * TAU / 3) * 0.25, Math.sin(i * TAU / 3) * 0.92);
    shards.push(shard);
  }
  return { root, body, core, ringA, ringB, shards, materials: [shell, coreMat, ringMat] };
}

export function animateHumanoid(model, state, time) {
  const { armL, armR, foreL, foreR, legL, legR, shinL, shinR, torso, hips } = model;
  armL.rotation.set(0, 0, 0); armR.rotation.set(0, 0, 0);
  foreL.rotation.set(0, 0, 0); foreR.rotation.set(0, 0, 0);
  legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0);
  shinL.rotation.set(0, 0, 0); shinR.rotation.set(0, 0, 0);
  torso.rotation.set(0, 0, 0); hips.rotation.set(0, 0, 0);
  const walk = state.moving ? Math.sin(time * (state.sprinting ? 15 : 10)) : 0;
  const amount = state.moving ? 0.58 : 0.035;
  legL.rotation.x = walk * amount;
  legR.rotation.x = -walk * amount;
  shinL.rotation.x = Math.max(0, -walk) * amount * 0.65;
  shinR.rotation.x = Math.max(0, walk) * amount * 0.65;
  armL.rotation.x = -walk * amount * 0.65;
  armR.rotation.x = walk * amount * 0.65;
  torso.position.y = 0.42 + (state.moving ? Math.abs(Math.sin(time * 10)) * 0.035 : Math.sin(time * 2) * 0.018);
  if (state.attackT > 0) {
    const p = Math.min(1, state.attackT / (state.attackDuration || 0.5));
    const swing = Math.sin(p * Math.PI);
    armR.rotation.x = -1.65 * swing;
    armR.rotation.z = -0.85 * swing;
    foreR.rotation.x = -0.45 * swing;
    torso.rotation.y = (p - 0.5) * 1.1;
    hips.rotation.y = (p - 0.5) * 0.35;
  }
  if (state.dodgeT > 0) {
    hips.rotation.z = Math.sin(state.dodgeT * 18) * 0.28;
    torso.rotation.x = -0.35;
  }
  if (state.hitFlash > 0) torso.rotation.z = Math.sin(state.hitFlash * 70) * 0.12;
  if (state.dead) {
    hips.rotation.z = 1.25;
    rootYOffset(model, -0.35);
  } else rootYOffset(model, 0);
}
function rootYOffset(model, y) { model.hips.position.y = 0.96 + y; }

export function animateEnemy(model, enemy, time) {
  if (enemy.type === 'drone') {
    model.root.position.y = enemy.y + Math.sin(time * 3 + enemy.phase) * 0.18;
    model.ringA.rotation.z = time * 1.7 + enemy.phase;
    model.ringB.rotation.x = time * 1.2;
    model.core.scale.setScalar(1 + Math.sin(time * 5 + enemy.phase) * 0.12);
    model.shards.forEach((s, i) => { s.rotation.y = time * 2 + i; s.position.y = 1.35 + Math.sin(time * 2 + i * 2) * 0.35; });
    return;
  }
  animateHumanoid(model, enemy, time);
  if (enemy.dead) model.root.rotation.z = Math.min(1.3, (0.55 - enemy.deathT) * 2.4);
}

/** Procedural arena, sky, portal and particles. All geometry is generated locally. */
export function createWorld(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const floorMat = material(0x111d2c, { metalness: 0.72, roughness: 0.32 });
  const floor = mesh(root, new THREE.CylinderGeometry(18, 19, 1, 64), floorMat, 0, -0.55, 0);
  floor.receiveShadow = true;
  const inner = mesh(root, new THREE.CylinderGeometry(15.8, 15.8, 0.08, 64), material(0x172b3c, { metalness: 0.5, roughness: 0.42 }), 0, -0.02, 0);
  inner.receiveShadow = true;
  const grid = new THREE.GridHelper(32, 32, 0x2b7b8c, 0x1c3c50);
  grid.position.y = 0.035;
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  root.add(grid);

  const rings = [];
  for (const [radius, color, opacity] of [[4.2, 0x38d9d0, 0.48], [9.5, 0x5577ff, 0.28], [16.8, 0x38d9d0, 0.5]]) {
    const ring = mesh(root, new THREE.TorusGeometry(radius, 0.045, 6, 80), glow(color, { transparent: true, opacity, emissiveIntensity: 1.1 }), 0, 0.07, 0);
    ring.rotation.x = Math.PI / 2;
    rings.push(ring);
  }
  const runeMat = glow(0x58f5e5, { emissiveIntensity: 1.8 });
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * TAU;
    const rune = mesh(root, new THREE.BoxGeometry(0.16, 0.04, 0.65), runeMat, Math.sin(a) * 16.1, 0.08, Math.cos(a) * 16.1);
    rune.rotation.y = a;
  }
  const pillars = new THREE.Group();
  root.add(pillars);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + 0.2;
    const p = group(pillars, Math.sin(a) * 19, 0, Math.cos(a) * 19);
    mesh(p, new THREE.CylinderGeometry(0.38, 0.65, 5.5, 6), material(0x1b2b3c, { metalness: 0.7 }), 0, 2.2, 0);
    const crystal = mesh(p, new THREE.OctahedronGeometry(0.38, 0), glow(i % 2 ? 0x6b8cff : 0x4ce6d5), 0, 5.3, 0);
    crystal.scale.y = 1.8;
  }

  const random = seeded(0xA57A1);
  const rocks = new THREE.Group();
  root.add(rocks);
  for (let i = 0; i < 24; i++) {
    const a = random() * TAU, r = 24 + random() * 30;
    const rock = mesh(rocks, new THREE.IcosahedronGeometry(0.5 + random() * 1.7, 0), material(0x17253a, { roughness: 0.9, metalness: 0.1 }), Math.sin(a) * r, -3 + random() * 12, Math.cos(a) * r);
    rock.rotation.set(random() * TAU, random() * TAU, random() * TAU);
    rock.scale.y = 0.5 + random();
  }

  const portal = new THREE.Group();
  portal.position.set(0, 5.5, -25);
  root.add(portal);
  const portalRing = mesh(portal, new THREE.TorusGeometry(4.1, 0.12, 8, 64), glow(0x7768ff, { emissiveIntensity: 2.2 }), 0, 0, 0);
  const portalInner = mesh(portal, new THREE.CircleGeometry(3.85, 64), new THREE.MeshBasicMaterial({ color: 0x172d66, transparent: true, opacity: 0.34, side: THREE.DoubleSide }), 0, 0, -0.03);
  const portalCore = mesh(portal, new THREE.CircleGeometry(2.8, 64), new THREE.MeshBasicMaterial({ color: 0x65e8e0, transparent: true, opacity: 0.09, side: THREE.DoubleSide }), 0, 0, -0.02);

  const starCount = 650;
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = random() * TAU, r = 45 + random() * 100;
    positions[i * 3] = Math.sin(a) * r;
    positions[i * 3 + 1] = 8 + random() * 65;
    positions[i * 3 + 2] = Math.cos(a) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x8dd9ff, size: 0.16, transparent: true, opacity: 0.72, sizeAttenuation: true }));
  root.add(stars);

  const dustCount = 180;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (random() - 0.5) * 38;
    dustPos[i * 3 + 1] = random() * 8;
    dustPos[i * 3 + 2] = (random() - 0.5) * 38;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x5ee8df, size: 0.075, transparent: true, opacity: 0.5 }));
  root.add(dust);

  return {
    root, rings, portal, portalRing, stars, dust,
    update(time) {
      rings.forEach((ring, i) => { ring.rotation.z = time * (i % 2 ? -0.035 : 0.025); });
      portalRing.rotation.z = time * 0.12;
      portalInner.rotation.z = -time * 0.08;
      portalCore.rotation.z = time * 0.16;
      stars.rotation.y = time * 0.003;
      dust.rotation.y = time * 0.018;
      dust.position.y = Math.sin(time * 0.4) * 0.25;
    },
  };
}
