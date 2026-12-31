/* ============================================================================
 * 25_layout.js — static world assembly & instance lists. Pure module.
 * All geometry is generated here once at boot; nothing is fetched.
 * ==========================================================================*/
'use strict';

const PAL = {
  ink: [0.13, 0.16, 0.18],
  wood: [0.32, 0.23, 0.18],
  woodLight: [0.48, 0.35, 0.24],
  stone: [0.44, 0.44, 0.42],
  stoneDark: [0.30, 0.31, 0.32],
  roof: [0.20, 0.24, 0.27],
  roofRed: [0.42, 0.18, 0.16],
  paper: [0.88, 0.80, 0.66],
  gold: [0.68, 0.52, 0.24],
  jade: [0.36, 0.62, 0.52],
  red: [0.62, 0.20, 0.18],
  flame: [1.0, 0.58, 0.22],
};

// ---------------------------------------------------------- static props ---
function staticWorld(layout) {
  const mb = new MeshBuilder();
  const { village, camp, shrine, bridges, landmarks } = layout;

  // Houses
  const houseGeos = [buildHouseMesh(0), buildHouseMesh(1), buildHouseMesh(2)];
  for (const h of village.houses) {
    // ฐานหินจริงยืดจากจุดต่ำสุดของพื้นถึงใต้ตัวบ้าน → บ้านไม่ลอยบนฟ้า
    if (h.plinth > 0.05) {
      const pg = new MeshBuilder();
      pg.box(0, 0, 0, h.halfW * 1.94, h.plinth, h.halfD * 1.94, PAL.stoneDark);
      mb.merge(pg.build(), { x: h.x, y: h.y - 0.2 - h.plinth / 2, z: h.z, rotY: h.rot });
    }
    mb.merge(houseGeos[h.style], { x: h.x, y: h.y - 0.2, z: h.z, rotY: h.rot, scale: Math.max(h.w / 7, h.d / 6) * 0.98 });
  }
  // Village walls
  const wallGeo = (() => {
    const m = new MeshBuilder();
    m.box(0, 1.1, 0, 3.0, 2.2, 0.7, PAL.stone);
    m.roof(0, 2.2, 0, 3.3, 1.1, 0.45, PAL.roof, { tiles: 3, upturn: 0.2, ridge: false });
    return m.build();
  })();
  for (const w of village.walls) mb.merge(wallGeo, { x: w.x, y: w.y, z: w.z, rotY: w.rot });
  // South / north gates
  const gateGeo = (() => {
    const m = new MeshBuilder();
    for (const s of [-1, 1]) m.cyl(s * 4.2, 0, 0, 0.42, 0.34, 6.4, 8, PAL.wood);
    m.box(0, 5.7, 0, 10.4, 0.6, 1.1, PAL.woodLight);
    m.roof(0, 6.1, 0, 12.0, 2.6, 1.4, PAL.roof, { tiles: 6, upturn: 0.9 });
    m.box(0, 4.6, 0, 8.4, 0.36, 0.5, PAL.wood);
    return m.build();
  })();
  mb.merge(gateGeo, { x: 0, y: terrainY(0, -VILLAGE.r), z: -VILLAGE.r, rotY: 0 });
  mb.merge(gateGeo, { x: 0, y: terrainY(0, VILLAGE.r), z: VILLAGE.r, rotY: 0 });

  // Props
  const propGeos = {};
  propGeos.well = (() => {
    const m = new MeshBuilder();
    m.cyl(0, 0, 0, 1.25, 1.2, 1.0, 12, PAL.stone, { capTop: false });
    m.cyl(0, 0.12, 0, 1.02, 1.02, 0.12, 12, [0.08, 0.16, 0.18]);
    for (const s of [-1, 1]) m.box(s * 1.1, 2.0, 0, 0.22, 2.0, 0.22, PAL.wood);
    m.roof(0, 2.9, 0, 3.3, 2.6, 0.8, PAL.roof, { tiles: 4, upturn: 0.4 });
    return m.build();
  })();
  propGeos.stall = (() => {
    const m = new MeshBuilder();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 1.25, 1.0, sz * 0.85, 0.14, 2.0, 0.14, PAL.wood);
    m.box(0, 1.0, 0, 2.9, 0.16, 2.0, PAL.woodLight);
    m.roof(0, 2.0, 0, 3.6, 2.6, 0.9, [0.52, 0.24, 0.18], { tiles: 4, upturn: 0.3 });
    for (let i = 0; i < 4; i++) m.blob(-0.8 + i * 0.5, 1.2, 0.35, 0.22, 0.18, 0.22, 6, 3, [0.62, 0.30, 0.22]);
    return m.build();
  })();
  propGeos.barrel = (() => {
    const m = new MeshBuilder();
    m.cyl(0, 0, 0, 0.46, 0.46, 1.05, 9, PAL.wood);
    m.cyl(0, 0.18, 0, 0.48, 0.48, 0.09, 9, PAL.stoneDark);
    m.cyl(0, 0.8, 0, 0.48, 0.48, 0.09, 9, PAL.stoneDark);
    return m.build();
  })();
  propGeos.crate = (() => {
    const m = new MeshBuilder();
    m.box(0, 0.45, 0, 1.0, 0.9, 1.0, PAL.woodLight);
    for (const s of [-1, 1]) m.box(s * 0.5, 0.45, 0, 0.06, 0.92, 1.02, PAL.wood);
    return m.build();
  })();
  propGeos.hay = (() => {
    const m = new MeshBuilder();
    for (let i = 0; i < 3; i++) m.cyl(Math.cos(i * 2.1) * 0.4, 0, Math.sin(i * 2.1) * 0.4, 0.7, 0.6, 0.9, 8, [0.62, 0.54, 0.28]);
    return m.build();
  })();
  propGeos.banner = (() => {
    const m = new MeshBuilder();
    m.cyl(0, 0, 0, 0.09, 0.07, 6.0, 6, PAL.wood);
    m.box(0.7, 4.0, 0, 1.4, 2.4, 0.06, [0.62, 0.20, 0.18]);
    m.box(0.7, 4.0, 0.05, 0.9, 1.5, 0.03, [0.84, 0.70, 0.34]);
    return m.build();
  })();
  propGeos.sign = (() => {
    const m = new MeshBuilder();
    m.box(0, 1.2, 0, 0.18, 2.4, 0.18, PAL.wood);
    m.box(0, 2.1, 0, 2.0, 0.9, 0.12, PAL.woodLight);
    return m.build();
  })();
  for (const p of village.props) {
    const g = propGeos[p.type];
    if (g) mb.merge(g, { x: p.x, y: p.y, z: p.z, rotY: p.rot });
  }

  // Camp
  const tentGeo = buildTentMesh();
  for (const t of camp.tents) mb.merge(tentGeo, { x: t.x, y: t.y, z: t.z, rotY: t.rot, scale: t.s });
  for (const c of camp.crates) mb.merge(propGeos.crate, { x: c.x, y: c.y, z: c.z, rotY: c.rot, scale: c.s });
  for (const f of camp.fence) {
    mb.box(f.x, f.y + 0.9, f.z, 2.4, 1.8, 0.18, PAL.wood, f.rot);
    mb.cyl(f.x + Math.cos(f.rot) * 1.2, f.y, f.z + Math.sin(f.rot) * 1.2, 0.13, 0.07, 2.1, 5, PAL.wood);
  }

  // Shrine
  const toriiGeo = buildToriiMesh();
  for (const t of shrine.torii) mb.merge(toriiGeo, { x: t.x, y: t.y, z: t.z - 1, scale: t.s });
  for (const p of shrine.pillars) {
    mb.cyl(p.x, p.y, p.z, 0.55, 0.46, p.h, 8, PAL.stone);
    mb.box(p.x, p.y + p.h + 0.16, p.z, 1.4, 0.32, 1.4, PAL.stoneDark);
  }
  for (const s of shrine.steps) mb.box(s.x, s.y + 0.18, s.z, s.w, 0.36, 2.0, PAL.stone);
  const altar = shrine.altar;
  mb.box(altar.x, altar.y + 0.7, altar.z, 3.6, 1.4, 2.4, PAL.stoneDark);
  mb.roof(altar.x, altar.y + 6.5, altar.z, 13.0, 11.0, 3.2, PAL.roofRed, { tiles: 8, upturn: 1.3 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.cyl(altar.x + sx * 4.6, altar.y, altar.z + sz * 3.8, 0.34, 0.28, 6.5, 8, [0.48, 0.18, 0.15]);
  mb.blob(altar.x, altar.y + 2.1, altar.z, 0.8, 1.1, 0.8, 8, 6, PAL.gold, { shade: false });

  // Bridges
  const bridgeGeo = buildBridgeMesh();
  for (const b of bridges) mb.merge(bridgeGeo, { x: b.x, y: b.y - 0.6, z: b.z, rotY: b.rot });
  // Lake island pagoda (a distant, reachable silhouette)
  const ix = LAKE.x + 20, iz = LAKE.z - 6, iy = terrainY(ix, iz);
  mb.cyl(ix, iy + 0.2, iz, 6.0, 5.4, 1.4, 12, PAL.stone);
  for (let k = 0; k < 3; k++) {
    const s = 1 - k * 0.16;
    mb.box(ix, iy + 2.4 + k * 3.0, iz, 5.2 * s, 2.6, 5.2 * s, PAL.paper);
    mb.roof(ix, iy + 3.7 + k * 3.0, iz, 8.4 * s, 8.4 * s, 1.5, k === 2 ? PAL.roofRed : PAL.roof, { tiles: 6, upturn: 0.8 });
  }
  mb.cyl(ix, iy + 12.5, iz, 0.22, 0.05, 2.4, 6, PAL.gold);

  // Landmark stones
  for (const l of landmarks) {
    if (l.type === 'gate') mb.merge(gateGeo, { x: l.x, y: l.y, z: l.z, scale: 0.72 });
    else {
      mb.box(l.x, l.y + 1.3, l.z, 1.5, 2.6, 0.6, PAL.stone, 0.3);
      mb.roof(l.x, l.y + 2.6, l.z, 2.2, 1.5, 0.5, PAL.stoneDark, { tiles: 3, upturn: 0.2, ridge: false });
    }
  }

  // Road decals: flattened ribbons following PATHS, drawn as geometry slightly
  // above the terrain so paths read clearly from above.
  for (let pi = 0; pi < PATHS.length; pi++) {
    const path = PATHS[pi], w = PATH_W[pi];
    const pts = [];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        const x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
        pts.push([x, terrainY(x, z) + 0.09, z]);
      }
    }
    const last = path[path.length - 1];
    pts.push([last[0], terrainY(last[0], last[1]) + 0.09, last[1]]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const dx = q[0] - p[0], dz = q[2] - p[2];
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      const ww = w * (0.62 + 0.16 * Math.sin(i * 1.7));
      const c = shadeColor(COL.path, 0.88 + 0.12 * Math.sin(i * 0.9));
      const base = mb.vertexCount;
      for (const [px, pz, u] of [[p[0] + nx * ww, p[2] + nz * ww, 0], [p[0] - nx * ww, p[2] - nz * ww, 1],
        [q[0] - nx * ww, q[2] - nz * ww, 1], [q[0] + nx * ww, q[2] + nz * ww, 0]]) {
        mb.vert(px, terrainY(px, pz) + 0.075, pz, 0, 1, 0, c, u, 0);
      }
      mb.quad(base, base + 1, base + 2, base + 3);
    }
  }
  return { geom: mb.build(), propGeos };
}

/* ------------------------------------------------------ instance lists -- */
function makeInstances(layout) {
  const groups = {};
  const rnd = mulberry32(SEED + 808);
  groups.trees = layout.trees.map((p, i) => {
    const b = p.b;
    let kind = b === BIOME.BAMBOO ? 3 : (b === BIOME.FOREST ? (p.r > 0.55 ? 1 : 0) : (p.r > 0.93 ? 4 : 2));
    if (p.h > 38) kind = 0;
    return { kind, x: p.x, y: p.h, z: p.z, s: 0.72 + p.s * 0.75, rot: p.r * TAU, ph: rnd() * TAU,
      tint: 0.82 + p.r * 0.34 };
  });
  groups.rocks = layout.rocks.map((p) => ({
    kind: p.r > 0.7 ? 2 : (p.r > 0.35 ? 1 : 0), x: p.x, y: p.h - 0.25, z: p.z,
    s: 0.5 + p.s * 1.9, rot: p.r * TAU, tint: 0.8 + p.r * 0.3,
  }));
  groups.bamboo = layout.bamboo.map((p) => ({ kind: 3, x: p.x, y: p.h, z: p.z, s: 0.7 + p.s * 0.7, rot: p.r * TAU, tint: 0.85 + p.r * 0.3 }));
  groups.grass = layout.grass.map((p) => ({ x: p.x, y: p.h, z: p.z, s: 0.7 + p.s * 1.3, rot: p.r * TAU, tint: 0.75 + p.r * 0.5 }));
  groups.flowers = layout.flowers.map((p) => ({ x: p.x, y: p.h, z: p.z, s: 0.7 + p.s * 0.9, rot: p.r * TAU, tint: 0.8 + p.r * 0.4 }));
  groups.reeds = layout.reeds.map((p) => ({ x: p.x, y: WATER_LEVEL, z: p.z, s: 0.7 + p.s * 1.1, rot: p.r * TAU, tint: 0.8 + p.r * 0.4 }));
  const lanternGeoKinds = [buildLanternMesh(0), buildLanternMesh(1), buildLanternMesh(2)];
  groups.lanterns = [...layout.village.lanterns, ...layout.camp.torches, ...layout.shrine.lanterns].map((l) => ({
    kind: l.kind, x: l.x, y: l.y, z: l.z, s: l.kind === 1 ? 0.82 : 1, rot: 0,
  }));
  groups.chests = layout.chests.map((c, i) => ({ x: c.x, y: c.y, z: c.z, s: 1, rot: i * 0.8, loot: c.loot }));
  return { groups, lanternGeoKinds };
}

/* ------------------------------------------------------ world assembly -- */
function buildWorldData(quality = 1) {
  const q = clamp(quality, 0, 2);
  const layout = buildLayout();
  const step = q >= 2 ? 4 : (q >= 1 ? 6 : 9);
  const terrain = buildTerrainMesh({ step });
  const far = buildFarMesh();
  const water = buildWaterMesh({ step: q >= 1 ? 14 : 22 });
  const sky = buildSkyMesh();
  const quad = buildParticleQuad();
  const stat = staticWorld(layout);
  const inst = makeInstances(layout);
  // Three LOD bands per species: near (full), mid (simplified), far (impostor).
  const treeLOD = [0, 1, 2].map((l) => [0, 1, 2, 3, 4].map((k) => buildTreeMesh(k, l)));
  const rockLOD = [0, 1].map((l) => [0, 1, 2].map((k) => buildRockMesh(k, l)));
  const grassLOD = [0, 1, 2].map((l) => buildGrassMesh(l));
  const flowerLOD = [0, 1].map((l) => buildFlowerMesh(l));
  const treeGeos = treeLOD[0];
  const rockGeos = rockLOD[0];
  const partGeos = { box: buildBoxGeom(), blob: buildBlobGeom(), cyl: buildCylGeom(), sword: buildSwordGeom(),
    katana: buildKatanaMesh(), hair: buildHairMesh(), beard: buildBeardMesh(), haori: buildHaoriMesh() };
  const misc = {
    grass: grassLOD[0], flower: flowerLOD[0], chest: buildChestMesh(),
    bird: buildBirdMesh(), petal: buildPetalMesh(), tent: buildTentMesh(),
    bridge: buildBridgeMesh(), torii: buildToriiMesh(),
  };
  return {
    quality: q, layout, terrain, far, water, sky, quad, static: stat.geom, propGeos: stat.propGeos,
    treeGeos, rockGeos, treeLOD, rockLOD, grassLOD, flowerLOD,
    lanternGeos: inst.lanternGeoKinds, partGeos, misc, groups: inst.groups,
    stats: {
      trees: inst.groups.trees.length, rocks: inst.groups.rocks.length,
      grass: inst.groups.grass.length, bamboo: inst.groups.bamboo.length,
      terrainVerts: terrain.verts, staticVerts: stat.geom.verts,
      lodTris: treeLOD.map((arr) => arr.reduce((a, g) => a + g.tris, 0)),
    },
  };
}
