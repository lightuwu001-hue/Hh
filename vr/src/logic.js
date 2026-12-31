// Pure gameplay rules for ASTRAL BLADE. No DOM or renderer dependencies.
export const RULES = Object.freeze({
  arenaRadius: 16.5,
  playerSpeed: 5.2,
  sprintSpeed: 8.1,
  maxHp: 100,
  maxStamina: 100,
  attackRange: 3.25,
  attackArc: Math.PI * 0.72,
  dodgeSpeed: 12,
  dodgeDuration: 0.42,
});

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const distanceXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angleBetween = (a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z;
  return Math.atan2(dx, dz);
};
export const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function createPlayerState() {
  return {
    x: 0, z: 7, y: 0, yaw: Math.PI,
    hp: RULES.maxHp, maxHp: RULES.maxHp,
    stamina: RULES.maxStamina, maxStamina: RULES.maxStamina,
    speed: 0, moving: false, sprinting: false,
    attackT: 0, attackDuration: 0.48, attackHit: false, combo: 0,
    dodgeT: 0, dodgeCooldown: 0, invulnerable: 0,
    skillCooldown: 0, healCooldown: 0, healCharges: 2,
    hitFlash: 0, dead: false,
  };
}

export const ENEMY_TYPES = Object.freeze({
  drone: { name: 'RIFT DRONE', hp: 42, speed: 2.5, range: 2.2, damage: 8, cooldown: 1.5, score: 100, radius: 0.75 },
  blade: { name: 'HOLLOW BLADE', hp: 68, speed: 3.1, range: 2.5, damage: 12, cooldown: 1.25, score: 180, radius: 0.8 },
  warden: { name: 'ASTRAL WARDEN', hp: 220, speed: 2.0, range: 3.0, damage: 18, cooldown: 1.7, score: 600, radius: 1.25 },
});

export function createEnemy(type, x, z, id) {
  const spec = ENEMY_TYPES[type] || ENEMY_TYPES.drone;
  return {
    id, type, ...spec,
    x, z, y: type === 'drone' ? 1.25 : 0,
    hp: spec.hp, maxHp: spec.hp, cooldownMax: spec.cooldown,
    yaw: 0, cooldown: spec.cooldown * (0.7 + Math.random() * 0.6),
    attackT: 0, attackHit: false, hitFlash: 0,
    dead: false, deathT: 0, phase: Math.random() * Math.PI * 2,
  };
}

export function movePlayer(player, input, dt) {
  if (player.dead) return;
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);
  player.skillCooldown = Math.max(0, player.skillCooldown - dt);
  player.healCooldown = Math.max(0, player.healCooldown - dt);
  player.hitFlash = Math.max(0, player.hitFlash - dt);
  player.stamina = clamp(player.stamina + dt * (player.moving ? 8 : 18), 0, player.maxStamina);

  if (player.dodgeT > 0) {
    player.moving = false;
    player.speed = 0;
    player.dodgeT = Math.max(0, player.dodgeT - dt);
    const step = RULES.dodgeSpeed * dt;
    player.x += Math.sin(player.yaw) * step;
    player.z += Math.cos(player.yaw) * step;
    player.invulnerable = Math.max(player.invulnerable, 0.12);
  } else {
    const rawLength = Math.hypot(input.x, input.z);
    const len = rawLength || 1;
    const nx = input.x / len, nz = input.z / len;
    player.moving = rawLength > 0.01;
    player.sprinting = player.moving && input.sprint && player.stamina > 1;
    const speed = player.sprinting ? RULES.sprintSpeed : RULES.playerSpeed;
    player.speed = player.moving ? speed : 0;
    if (player.moving) {
      player.x += nx * speed * dt;
      player.z += nz * speed * dt;
      player.yaw = Math.atan2(nx, nz);
      if (player.sprinting) player.stamina = Math.max(0, player.stamina - dt * 18);
    }
  }
  const radius = Math.hypot(player.x, player.z);
  if (radius > RULES.arenaRadius) {
    player.x *= RULES.arenaRadius / radius;
    player.z *= RULES.arenaRadius / radius;
  }
}

export function startDodge(player, input) {
  if (player.dead || player.dodgeCooldown > 0 || player.stamina < 20) return false;
  const len = Math.hypot(input.x, input.z);
  if (len > 0.01) player.yaw = Math.atan2(input.x / len, input.z / len);
  player.dodgeT = RULES.dodgeDuration;
  player.dodgeCooldown = 0.8;
  player.stamina -= 20;
  player.invulnerable = RULES.dodgeDuration + 0.12;
  return true;
}

export function startAttack(player) {
  if (player.dead || player.attackT > 0 || player.stamina < 10) return false;
  player.combo = (player.combo % 3) + 1;
  player.attackT = 0.001;
  player.attackDuration = 0.42 + player.combo * 0.055;
  player.attackHit = false;
  player.stamina -= 10;
  return true;
}

export function attackHits(player, enemy) {
  if (enemy.dead || player.attackT <= 0 || player.attackHit || player.attackT / player.attackDuration < 0.28) return false;
  const d = distanceXZ(player, enemy);
  if (d > RULES.attackRange + enemy.radius) return false;
  const facing = angleBetween(player, enemy);
  if (Math.abs(angleDelta(facing, player.yaw)) > RULES.attackArc / 2) return false;
  player.attackHit = true;
  return true;
}

export function damageEnemy(enemy, amount) {
  if (enemy.dead) return 0;
  const dealt = Math.min(enemy.hp, amount);
  enemy.hp = Math.max(0, enemy.hp - amount);
  enemy.hitFlash = 0.18;
  if (enemy.hp <= 0) {
    enemy.dead = true;
    enemy.deathT = 0.55;
  }
  return dealt;
}

export function damagePlayer(player, amount) {
  if (player.dead || player.invulnerable > 0) return 0;
  const dealt = Math.min(player.hp, amount);
  player.hp = Math.max(0, player.hp - amount);
  player.invulnerable = 0.48;
  player.hitFlash = 0.22;
  if (player.hp <= 0) player.dead = true;
  return dealt;
}

export function updateEnemy(enemy, player, dt) {
  if (enemy.dead) {
    enemy.deathT = Math.max(0, enemy.deathT - dt);
    return null;
  }
  enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
  enemy.cooldown = Math.max(0, enemy.cooldown - dt);
  const d = distanceXZ(enemy, player);
  enemy.yaw = angleBetween(enemy, player);
  let attacked = false;
  if (enemy.attackT > 0) {
    enemy.attackT = Math.max(0, enemy.attackT - dt);
    if (!enemy.attackHit && enemy.attackT < 0.24) {
      enemy.attackHit = true;
      if (distanceXZ(enemy, player) <= enemy.range + 0.65) attacked = true;
    }
  } else if (d > enemy.range) {
    const step = enemy.speed * dt;
    const safeDistance = d || 1;
    enemy.x += (player.x - enemy.x) / safeDistance * step;
    enemy.z += (player.z - enemy.z) / safeDistance * step;
  } else if (enemy.cooldown <= 0) {
    enemy.attackT = 0.52;
    enemy.attackHit = false;
    enemy.cooldown = enemy.cooldownMax || (enemy.type === 'warden' ? 1.7 : 1.25);
  }
  return attacked ? enemy.damage : 0;
}

export function useArcSkill(player, enemies) {
  if (player.dead || player.skillCooldown > 0 || player.stamina < 25) return 0;
  player.skillCooldown = 8;
  player.stamina -= 25;
  let hits = 0;
  for (const enemy of enemies) {
    if (!enemy.dead && distanceXZ(player, enemy) < 6.2) {
      damageEnemy(enemy, 32);
      hits++;
    }
  }
  return hits;
}

export function useHeal(player) {
  if (player.dead || player.healCooldown > 0 || player.healCharges <= 0 || player.hp >= player.maxHp) return 0;
  player.healCharges--;
  player.healCooldown = 10;
  const amount = Math.min(30, player.maxHp - player.hp);
  player.hp += amount;
  return amount;
}

export function waveDefinition(wave) {
  if (wave === 1) return ['drone', 'drone', 'drone'];
  if (wave === 2) return ['blade', 'drone', 'blade'];
  if (wave === 3) return ['warden', 'drone', 'drone'];
  return [];
}
