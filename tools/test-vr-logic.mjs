import assert from 'node:assert/strict';
import {
  RULES, createPlayerState, createEnemy, movePlayer, startDodge, startAttack,
  attackHits, damageEnemy, damagePlayer, updateEnemy, useArcSkill, useHeal,
  waveDefinition,
} from '../vr/src/logic.js';

let checks = 0;
const test = (name, fn) => { fn(); checks++; console.log(`  OK  ${name}`); };

test('camera-independent movement and stationary input', () => {
  const p = createPlayerState();
  const z = p.z;
  movePlayer(p, { x: 0, z: -1 }, 0.5);
  assert.equal(p.moving, true);
  assert.ok(p.z < z);
  const stopped = p.z;
  movePlayer(p, { x: 0, z: 0 }, 0.5);
  assert.equal(p.moving, false);
  assert.equal(p.z, stopped);
});

test('dodge spends stamina and grants invulnerability', () => {
  const p = createPlayerState();
  assert.equal(startDodge(p, { x: 1, z: 0 }), true);
  assert.equal(p.stamina, 80);
  assert.ok(p.invulnerable > 0);
  assert.equal(damagePlayer(p, 20), 0);
  assert.equal(p.hp, 100);
});

test('sword hit uses facing, range and one-hit timing', () => {
  const p = createPlayerState();
  const e = createEnemy('drone', 0, p.z - 2, 1);
  p.yaw = Math.PI;
  assert.equal(startAttack(p), true);
  p.attackT = p.attackDuration * 0.5;
  assert.equal(attackHits(p, e), true);
  assert.equal(damageEnemy(e, 17), 17);
  assert.equal(attackHits(p, e), false);
  const other = createEnemy('drone', 0, p.z - 2, 2);
  other.dead = true;
  p.attackHit = false;
  assert.equal(attackHits(p, other), false);
});

test('Arc Rush damages nearby enemies and respects cooldown', () => {
  const p = createPlayerState();
  const near = createEnemy('drone', 1, p.z - 1, 1);
  const far = createEnemy('drone', 20, p.z - 1, 2);
  assert.equal(useArcSkill(p, [near, far]), 1);
  assert.equal(near.hp, near.maxHp - 32);
  assert.equal(far.hp, far.maxHp);
  assert.equal(p.skillCooldown, 8);
  assert.equal(useArcSkill(p, [near]), 0);
});

test('repair consumes a charge only when injured', () => {
  const p = createPlayerState();
  assert.equal(useHeal(p), 0);
  p.hp = 40;
  assert.equal(useHeal(p), 30);
  assert.equal(p.hp, 70);
  assert.equal(p.healCharges, 1);
  assert.equal(useHeal(p), 0);
});

test('enemy approaches and telegraphs a damaging attack', () => {
  const p = createPlayerState();
  p.x = 0; p.z = 0; p.invulnerable = 0;
  const e = createEnemy('drone', 0, 5, 1);
  e.cooldown = 0;
  const before = e.z;
  updateEnemy(e, p, 0.1);
  assert.ok(e.z < before);
  e.x = p.x; e.z = p.z + e.range; e.cooldown = 0;
  updateEnemy(e, p, 0.01);
  assert.ok(e.attackT > 0);
  const incoming = updateEnemy(e, p, 0.3);
  assert.ok(e.attackHit);
  assert.equal(incoming, e.damage);
  assert.ok(damagePlayer(p, incoming) > 0);
  assert.ok(p.hp < p.maxHp);
});

test('three waves contain all three original enemy types', () => {
  assert.deepEqual(waveDefinition(1), ['drone', 'drone', 'drone']);
  assert.deepEqual(waveDefinition(2), ['blade', 'drone', 'blade']);
  assert.deepEqual(waveDefinition(3), ['warden', 'drone', 'drone']);
  assert.equal(RULES.arenaRadius > 0, true);
});

console.log(`\n=== ASTRAL BLADE logic: ${checks} checks passed ===`);
