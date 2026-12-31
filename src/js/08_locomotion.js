/* ============================================================================
 * 08_locomotion.js — ชีวกลศาสตร์การเดิน/วิ่งของซามูrai (pure, ไม่พึ่ง DOM/WebGL)
 *
 * ศึกษางานวิจัยก่อนวางท่า (docs/locomotion-biomechanics.md), ถอดตารางจังหวะจาก
 * vendor/anime-pilot/models/gaits.ts และวิธี IK/FK จาก models/gait.ts,
 * ใช้ขีดจำกัดทางกายวิภาคและชื่อช่องสัญญาณของสกิล character-locomotion-setup
 *   · ฝั่งเหยียบ = IK ล็อกกับพื้น (distance-matched, ไม่มี foot sliding)
 *   · ฝั่งลอย/แกว่ง = FK นำด้วยสะโพก, ต่อ C¹ ด้วย Hermite bow()
 *   · เชิงกราน↔อก counter-rotation, ศีรษะทรงตัว, ไหล่→ข้อศอก→ข้อมือหน่วงเป็นชั้น
 * ==========================================================================*/
'use strict';

/* ข้อมูลจาก repo ที่ติดตั้งครบ 80 ไฟล์ ฝังโดย tools/build.mjs */
const ANIME_PILOT = /*__ANIME_PILOT__*/{ url: 'github.com/andrewtdiz/anime-pilot', version: 'Clay 0.5.8', files: [], gaits: [] };

const LDEG = Math.PI / 180, LRAD = 180 / Math.PI;
/* 1 เมตรชีวกลศาสตร์ = 3.6 หน่วยเกม: เดิน 1.21 m/s ≈ 4.4 หน่วย/วิ, วิ่งอัตโนมัติ 2.89 ≈ 10.4 */
const LOCO_UNITS_PER_METRE = 3.6;

/* ชื่อช่องสัญญาณตรงกับ skills/character-locomotion-setup/scripts/check_locomotion.py */
const JOINT_LIMITS = {
  wrist_deviation: [-20, 30], wrist_flexion: [-70, 80], wrist_rotation: [-90, 90],
  elbow_flexion: [0, 150], shoulder_flexion: [-60, 180], hip_flexion: [-30, 125],
  hip_rotation: [-45, 45], knee_flexion: [0, 150], ankle_flexion: [-50, 20],
  spine_rotation: [-45, 45], neck_rotation: [-80, 80],
};
function clampJoint(kind, deg) {
  const r = JOINT_LIMITS[kind];
  return r ? Math.max(r[0], Math.min(r[1], deg)) : deg;
}

/* cadence = ก้าว/นาที (2 ก้าวต่อวัฏจักร), stride = เมตร/วัฏจักร,
 * lean/angles เป็นองศา; duty = สัดส่วน stance ต่อวัฏจักร */
const GAITS = [
  { id: 'walk',   name: 'เดิน',    cadence: 112, stride: 1.30, lean: 3,  duty: 0.60,
    twist: 4.0, counter: 6.0, tilt: 2.4, slope: 1.8, bounce: 0.012, sit: 0.010,
    thighPeak: 28, kneePeak: 62, arm: 18, elbow: [11, 34], roll: -12, push: 10,
    clearance: 0.030, sway: 0.022, headGain: 0.85 },
  { id: 'jog',    name: 'จ๊อกกิ้ง', cadence: 160, stride: 2.10, lean: 8,  duty: 0.34,
    twist: 6.0, counter: 9.0, tilt: 4.0, slope: 4.0, bounce: 0.026, sit: 0.036,
    thighPeak: 42, kneePeak: 90, arm: 32, elbow: [46, 84], roll: -7, push: 11,
    clearance: 0.055, sway: 0.016, headGain: 0.88 },
  { id: 'run',    name: 'วิ่ง',    cadence: 180, stride: 3.00, lean: 12, duty: 0.28,
    twist: 7.5, counter: 12.0, tilt: 3.8, slope: 3.6, bounce: 0.032, sit: 0.052,
    thighPeak: 54, kneePeak: 102, arm: 40, elbow: [56, 108], roll: -3, push: 13,
    clearance: 0.070, sway: 0.011, headGain: 0.90 },
  { id: 'sprint', name: 'พุ่งตัว', cadence: 240, stride: 4.20, lean: 17, duty: 0.16,
    twist: 8.0, counter: 13.0, tilt: 3.6, slope: 3.2, bounce: 0.031, sit: 0.060,
    thighPeak: 64, kneePeak: 104, arm: 48, elbow: [62, 110], roll: -2, push: 16,
    clearance: 0.085, sway: 0.009, headGain: 0.92 },
];
function gaitSpec(id) {
  const g = GAITS.find((x) => x.id === id) || GAITS[0];
  const cycle = 120 / g.cadence;                 // วินาทีต่อ 2 ก้าว
  const speed = g.stride / cycle;                // m/s = cadence × stride / 120
  const stanceTravel = g.stride * g.duty;        // ระยะที่เท้าเหยียบไหลถอยหลัง
  return { ...g, cycle, speed, stanceTravel, ahead: stanceTravel / 2,
    stepLength: g.stride / 2, stepTime: cycle / 2, gameStride: g.stride * LOCO_UNITS_PER_METRE };
}
/* เลือกจังหวะจากความเร็วจริงของ physics body (หน่วยเกม → m/s) */
function gaitForSpeed(speed, units = LOCO_UNITS_PER_METRE) {
  const mps = Math.max(0, speed) / units;
  let best = GAITS[0];
  for (const g of GAITS) if (mps >= gaitSpec(g.id).speed * 0.86) best = g;
  return best.id;
}
function gaitPhaseAt(id, t) { return ((t / gaitSpec(id).cycle + 0.66) % 1 + 1) % 1; }

/* ---- เรขาคณิต rig (BONES ใน 40_entities.js): ขา 0.44 + 0.42 ---- */
const THIGH_LEN = 0.44, SHIN_LEN = 0.42, HIP_Y = 0.93, HIP_LOCAL_Y = -0.06,
  HIP_SIDE = 0.14, ANKLE_Y = 0.14, FOOT_SIDE = 0.14, START = 0.66, LATE = 0.010, CALM = 0.93;

/* ---- มุม/เมทริกซ์ของ rig ตาม m4compose ใน 00_core.js ---- */
/* rot3 เก็บ 3 คอลัมน์ (column-major): c=[c0x,c0y,c0z,c1x,c1y,c1z,c2x,c2y,c2z] */
function rot3(rx, ry, rz) {
  const cx = Math.cos(rx), sxr = Math.sin(rx), cy = Math.cos(ry), syr = Math.sin(ry),
    cz = Math.cos(rz), szr = Math.sin(rz);
  // เก็บเป็น 3 คอลัมน์ของ m4compose: (m00,m01,m02), (m10,m11,m12), (m20,m21,m22)
  return [cy * cz + syr * sxr * szr, cx * szr, -syr * cz + cy * sxr * szr,
    -cy * szr + syr * sxr * cz, cx * cz, syr * szr + cy * sxr * cz,
    syr * cx, -sxr, cy * cx];
}
function apply3(c, v) {
  return [c[0] * v[0] + c[3] * v[1] + c[6] * v[2],
    c[1] * v[0] + c[4] * v[1] + c[7] * v[2],
    c[2] * v[0] + c[5] * v[1] + c[8] * v[2]];
}
function mul3(A, B) {
  const o = new Array(9);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++)
    o[j * 3 + i] = A[i] * B[j * 3] + A[3 + i] * B[j * 3 + 1] + A[6 + i] * B[j * 3 + 2];
  return o;
}
function inv3(A) { return [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]; }
function euler3(c) {
  return [Math.asin(Math.max(-1, Math.min(1, -c[7]))),
    Math.atan2(c[6], c[8]), Math.atan2(c[1], c[4])];
}
/* หมุนน้อยที่สุดจากเวกเตอร์ a ไป b (Rodrigues) */
function rotFromTo(a, b) {
  const k = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const s = Math.hypot(k[0], k[1], k[2]), d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  if (s < 1e-9) return d > 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : rot3(Math.PI, 0, 0);
  const x = k[0] / s, y = k[1] / s, z = k[2] / s, t = 1 - d, si = Math.sqrt(Math.max(0, 1 - d * d));
  const K = [0, -z, y, z, 0, -x, -y, x, 0]; // row-major skew
  const R = [d + K[0] * si + t * x * x, K[1] * si + t * x * y, K[2] * si + t * x * z,
    K[3] * si + t * y * x, d + K[4] * si + t * y * y, K[5] * si + t * y * z,
    K[6] * si + t * z * x, K[7] * si + t * z * y, d + K[8] * si + t * z * z];
  return [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]; // → column-major
}
const DOWN = [0, -1, 0], FORWARD = [0, 0, 1];
function unit(v) { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }

/* IK วิเคราะห์ 2 ท่อน (law of cosines) ใช้เป็นค่าเริ่ม/ตรวจสอบ */
function solveLegIK(hipY, hipZ, ankleY, ankleZ, l1 = THIGH_LEN, l2 = SHIN_LEN) {
  const dy = ankleY - hipY, dz = ankleZ - hipZ;
  const raw = Math.hypot(dy, dz), r = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, raw));
  const theta = Math.atan2(dz, -dy);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + r * r - l2 * l2) / (2 * l1 * r))));
  const beta = Math.acos(Math.max(-1, Math.min(1, (l2 * l2 + r * r - l1 * l1) / (2 * l2 * r))));
  const thigh = theta + alpha, knee = alpha + beta, shinAbs = theta - beta;
  return { thigh: thigh * LRAD, knee: knee * LRAD, shinAbs: shinAbs * LRAD,
    reach: raw, reachClamped: raw > l1 + l2 - 1e-4 };
}
/* FK: ตำแหน่งข้อเท้าจากมุมสะโพก/เข่า (hip-led) */
function legFK(g, thighDeg, kneeDeg) {
  const a = thighDeg * LDEG, b = (thighDeg - kneeDeg) * LDEG;
  return { y: HIP_LOCAL_Y - THIGH_LEN * Math.cos(a) - SHIN_LEN * Math.cos(b),
    z: THIGH_LEN * Math.sin(a) + SHIN_LEN * Math.sin(b), shinAbsDeg: thighDeg - kneeDeg };
}
/* Hermite อันดับ 3 ที่รับความเร็วต้น/ปลาย (จาก models/gait.ts) */
function bow(a, va, b, vb, h, t) {
  const u = Math.max(0, Math.min(1, t / h)), u2 = u * u, u3 = u2 * u;
  return a * (2 * u3 - 3 * u2 + 1) + va * h * (u3 - 2 * u2 + u)
    + b * (3 * u2 - 2 * u3) + vb * h * (u3 - u2);
}
function curve(keys, x) {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  const u = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  return a[1] + (b[1] - a[1]) * (u * u * (3 - 2 * u)); // smoothstep, อนุพันธ์ 0 ที่คีย์
}
function rollCurve(g, q) {
  const u = q / g.duty;
  return curve([[0, g.roll], [0.12, g.roll * 0.35], [0.24, 0], [0.45, 1.5], [0.72, 5], [1, g.push]], u);
}
function ride(g, p) { return -g.sit - g.bounce * Math.cos((p - 0.03) * 4 * Math.PI); }

/* สร้างท่าขาแบบตรงกับ computeBones() ทุกประการ:
 * R_abs = R_parent × R_local; ตำแหน่งข้อเท้า = hip + R_thigh·(0,−L1,0) + R_shin·(0,−L2,0)
 * คืน Euler ของแต่ละข้อ (เรเดียน) + ตำแหน่งจริงของกระดูกเท้า → โมเดลกับแอนิเมชันตรงกัน 100% */
function legChain(g, p, side, hipsE, dirThigh, dirShin, ankleDeg) {
  const Rh = rot3(hipsE[0], hipsE[1], hipsE[2]);
  const hipPos = apply3(Rh, [-side * HIP_SIDE, HIP_LOCAL_Y, 0]);
  hipPos[1] += HIP_Y + ride(g, p);
  const Rt = rotFromTo(DOWN, unit(dirThigh)), Rs = rotFromTo(DOWN, unit(dirShin));
  const Rf = rot3(ankleDeg * LDEG, 0, 0);
  const thighE = euler3(mul3(inv3(Rh), Rt));
  const shinE = euler3(mul3(inv3(Rt), Rs));
  const footE = euler3(mul3(inv3(Rs), Rf));
  const dt = apply3(Rt, DOWN), ds = apply3(Rs, DOWN);
  const pos = [hipPos[0] + THIGH_LEN * dt[0] + SHIN_LEN * ds[0],
    hipPos[1] + THIGH_LEN * dt[1] + SHIN_LEN * ds[1],
    hipPos[2] + THIGH_LEN * dt[2] + SHIN_LEN * ds[2]];
  return { thighE, shinE, footE, position: pos,
    thigh: Math.atan2(dt[2], -dt[1]) * LRAD,
    shinAbs: Math.atan2(ds[2], -ds[1]) * LRAD,
    dirThigh: dt, dirShin: ds };
}
/* IK ที่เหยียบ: แก้ 3 มิติจาก hip จริง (รวม rotation ของเชิงกราน) ไปตำแหน่งส้นเท้าที่ล็อกไว้ */
function stanceChain(g, q, p, hipsE, side) {
  const z = g.ahead - g.stride * q;
  const target = [-side * FOOT_SIDE, ANKLE_Y, z];
  const Rh = rot3(hipsE[0], hipsE[1], hipsE[2]);
  const hip = apply3(Rh, [-side * HIP_SIDE, HIP_LOCAL_Y, 0]); hip[1] += HIP_Y + ride(g, p);
  const d = [target[0] - hip[0], target[1] - hip[1], target[2] - hip[2]];
  const raw = Math.hypot(d[0], d[1], d[2]);
  const r = Math.max(Math.abs(THIGH_LEN - SHIN_LEN) + 1e-4, Math.min(THIGH_LEN + SHIN_LEN - 1e-4, raw));
  const dir = unit(d), pole = unit(apply3(Rh, FORWARD));
  let f = [pole[0] - dir[0] * (pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2]),
    pole[1] - dir[1] * (pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2]),
    pole[2] - dir[2] * (pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2])];
  if (Math.hypot(f[0], f[1], f[2]) < 1e-6) f = FORWARD.slice();
  f = unit(f);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (THIGH_LEN ** 2 + r ** 2 - SHIN_LEN ** 2) / (2 * THIGH_LEN * r))));
  const beta = Math.acos(Math.max(-1, Math.min(1, (SHIN_LEN ** 2 + r ** 2 - THIGH_LEN ** 2) / (2 * SHIN_LEN * r))));
  const ca = Math.cos(alpha), sa = Math.sin(alpha), cb = Math.cos(beta), sb = Math.sin(beta);
  const dt = unit([ca * dir[0] + sa * f[0], ca * dir[1] + sa * f[1], ca * dir[2] + sa * f[2]]);
  const ds = unit([cb * dir[0] - sb * f[0], cb * dir[1] - sb * f[1], cb * dir[2] - sb * f[2]]);
  const ankle = clampJoint('ankle_flexion', rollCurve(g, q));
  const c = legChain(g, p, side, hipsE, dt, ds, ankle);
  return { ...c, knee: c.thigh - c.shinAbs, ankle, q, z, mode: 'IK', planted: true,
    reach: raw, reachClamped: raw > THIGH_LEN + SHIN_LEN - 1e-4 };
}
/* FK ที่ลอย: มุมสะโพกเป็นตัวนำ เข่า/ข้อเท้าตามหลัง; ตำแหน่งเท้ามาจาก FK ไม่ได้บังคับเป้าหมาย */
const E = 0.002;
function swingChain(g, q, p, hipsE, side) {
  const all = 1 - g.duty, u = (q - g.duty) / all, bell = Math.sin(Math.PI * u) ** 2;
  const off = stanceChain(g, g.duty, p, hipsE, side), on = stanceChain(g, 0, p, hipsE, side);
  const offB = stanceChain(g, g.duty - E, p, hipsE, side), onA = stanceChain(g, E, p, hipsE, side);
  // ความเร็วต้น/ปลายจาก IK แต่จำกัดไม่ให้ Hermite แกว่งเกินจนขาเหยียดทะลุพื้น
  const vel = (a, b, k) => Math.max(-90, Math.min(90, (a[k] - b[k]) / E * all));
  const th = clampJoint('hip_flexion', bow(off.thigh, vel(off, offB, 'thigh'), on.thigh, vel(onA, on, 'thigh'), 1, u) + g.thighPeak * bell);
  const kn = clampJoint('knee_flexion', bow(off.knee, vel(off, offB, 'knee'), on.knee, vel(onA, on, 'knee'), 1, u) + g.kneePeak * bell);
  const an = clampJoint('ankle_flexion', bow(off.ankle, vel(off, offB, 'ankle'), on.ankle, vel(onA, on, 'ankle'), 1, u) - 5 * bell);
  const a = th * LDEG, s = (th - kn) * LDEG;
  const dt = [0, -Math.cos(a), Math.sin(a)], ds = [0, -Math.cos(s), Math.sin(s)];
  const c = legChain(g, p, side, hipsE, dt, ds, an);
  return { ...c, knee: kn, ankle: an, q, z: c.position[2], mode: 'FK', planted: false,
    reach: 0, reachClamped: false, clearanceBoost: g.clearance * bell };
}
/* q ของเท้าแต่ละข้างในวัฏจักร; ขวาช้ากว่าเล็กน้อย (LATE) */
function legAt(g, p, side, hipsE) {
  const begin = side > 0 ? 0 : 0.5 + LATE * 0.5;
  const q = (((p - begin) % 1) + 1) % 1;
  const calm = side > 0 ? 1 : CALM;
  const a = q <= g.duty ? stanceChain(g, q, p, hipsE, side) : swingChain(g, q, p, hipsE, side);
  return { ...a, side, calm };
}

/* ---- ท่าทั้งตัว: มุมเป็นเรเดียนสำหรับ Character.pose ---- */
function locomotionPose(id, phase) {
  const g = gaitSpec(id);
  const p = ((phase % 1) + 1) % 1;
  const once = (at) => Math.cos((p - at) * 2 * Math.PI);
  const twice = (at) => Math.cos((p - at) * 4 * Math.PI);
  const hipsLean = g.lean * 0.45 + 0.5 * twice(0.055);
  const torsoLean = g.lean + 0.8 * twice(0.10);
  const pelvisYaw = g.twist * once(0.01);
  const torsoYaw = -g.counter * once(0.045);
  const tilt = g.tilt * once(0.15), slope = -g.slope * once(0.20) - 0.3;
  /* ศีรษะทรงตัว: หักล้าง lean รวม + lag อกเล็กน้อย */
  const headLean = -g.headGain * (hipsLean + torsoLean) + g.lean * 0.12;
  const headYaw = 0.16 * g.counter * once(0.10);
  const hipsE = [hipsLean * LDEG, pelvisYaw * LDEG, tilt * LDEG];
  // เชิงกรานหมุนจริง → IK/FK แก้ใน 3 มิติโดยอ้าง R_hips เดียวกับ computeBones()
  const L = legAt(g, p, 1, hipsE), R = legAt(g, p, -1, hipsE);
  /* ไหล่นำ → ข้อศอกตาม 0.06 cycle → ข้อมือตามอีก 0.06 cycle (≈2 เฟรม/ชั้นที่ 30 fps) */
  const armSide = (s) => {
    const late = s > 0 ? 0 : LATE, calm = s > 0 ? 1 : CALM;
    const shoulder = -s * g.arm * calm * once(0.015 + late);
    const elbow = g.elbow[0] + (g.elbow[1] - g.elbow[0]) * (0.5 + 0.5 * -s * once(0.075 + late));
    const wrist = 6 * calm * once(0.135 + late);       // deviation ใกล้ neutral
    const droop = -4 + 4 * once(0.195 + late);
    return { shoulder: clampJoint('shoulder_flexion', shoulder),
      elbow: clampJoint('elbow_flexion', elbow),
      wristDev: clampJoint('wrist_deviation', wrist),
      wristFlex: clampJoint('wrist_flexion', droop),
      wristRot: clampJoint('wrist_rotation', 0.5 * wrist) };
  };
  const AL = armSide(1), AR = armSide(-1);
  const angles = {
    hips: hipsE.slice(),
    torso: [torsoLean * LDEG, torsoYaw * LDEG, slope * LDEG],
    head: [headLean * LDEG, headYaw * LDEG, 0.30 * tilt * LDEG],
    // Euler ของแต่ละข้อจาก legChain(): ตรงกับ computeBones() ทุกแกน
    legL: L.thighE.slice(), shinL: L.shinE.slice(), footL: L.footE.slice(),
    legR: R.thighE.slice(), shinR: R.shinE.slice(), footR: R.footE.slice(),
    armL: [-AL.shoulder * LDEG, 0, 0.14], foreL: [-AL.elbow * LDEG, 0, 0], handL: [-AL.wristFlex * LDEG, AL.wristRot * LDEG, AL.wristDev * LDEG],
    armR: [-AR.shoulder * LDEG, 0, -0.14], foreR: [-AR.elbow * LDEG, 0, 0], handR: [-AR.wristFlex * LDEG, AR.wristRot * LDEG, AR.wristDev * LDEG],
    hair: [-g.lean * 0.009, 0.10 * Math.sin((p - 0.05) * 2 * Math.PI), 0],
    robe: [g.lean * 0.006, 0, 0.05 * once(0.02)],
    sword: [-0.35 - g.lean * 0.005, 0.10, 0.12],
  };
  const channels = {
    left_hip: { flexion_deg: L.thigh }, right_hip: { flexion_deg: R.thigh },
    left_knee: { flexion_deg: L.knee }, right_knee: { flexion_deg: R.knee },
    left_ankle: { flexion_deg: L.ankle }, right_ankle: { flexion_deg: R.ankle },
    left_shoulder: { flexion_deg: AL.shoulder }, right_shoulder: { flexion_deg: AR.shoulder },
    left_elbow: { flexion_deg: AL.elbow }, right_elbow: { flexion_deg: AR.elbow },
    left_wrist: { deviation_deg: AL.wristDev, flexion_deg: AL.wristFlex, rotation_deg: AL.wristRot },
    right_wrist: { deviation_deg: AR.wristDev, flexion_deg: AR.wristFlex, rotation_deg: AR.wristRot },
    pelvis: { rotation_deg: pelvisYaw }, spine: { rotation_deg: torsoYaw },
    neck: { rotation_deg: headYaw },
  };
  return { gait: g.id, phase: p, cycle: g.cycle, cadence: g.cadence, stride: g.stride,
    speed: g.speed, lean: g.lean, stance: g.duty, angles, channels,
    feet: { left: { position: L.position.slice(), planted: L.planted, mode: L.mode, q: L.q },
      right: { position: R.position.slice(), planted: R.planted, mode: R.mode, q: R.q } },
    counterRotation: { pelvis: pelvisYaw, torso: torsoYaw }, headStabilization: headLean,
    armTiming: { shoulder: 0, elbow: 0.06, wrist: 0.12 },
    method: { stance: 'IK (world-locked, distance matched)', swing: 'FK (hip-led, C1 Hermite)' },
    ride: ride(g, p), sway: g.sway * once(0.26) };
}
/* ใช้ B ของ 40_entities.js ตอนรันจริง (โมดูลนี้โหลดก่อนจึงอ้างในฟังก์ชันเท่านั้น) */
/* ผสมท่า IK/FK กับท่ายืนและท่าจังหวะก่อนหน้า → เริ่ม/หยุด/เปลี่ยนจังหวะไม่กระตุก */
function blendPoseAngles(A, B, k) {
  const out = {};
  for (const key of Object.keys(A)) out[key] = A[key].map((v, i) => v + (B[key][i] - v) * k);
  return out;
}
function mixLocomotionPoses(a, b, k) {
  const mix = (x, y) => x + (y - x) * k;
  const pose = { ...b,
    angles: blendPoseAngles(a.angles, b.angles, k),
    ride: mix(a.ride, b.ride, k),
    headStabilization: mix(a.headStabilization, b.headStabilization, k),
    counterRotation: { pelvis: mix(a.counterRotation.pelvis, b.counterRotation.pelvis, k),
      torso: mix(a.counterRotation.torso, b.counterRotation.torso, k) },
    feet: { left: { ...b.feet.left, position: a.feet.left.position.map((v, i) => mix(v, b.feet.left.position[i], k)) },
      right: { ...b.feet.right, position: a.feet.right.position.map((v, i) => mix(v, b.feet.right.position[i], k)) } },
  };
  return pose;
}
function applyPoseAngles(ch, pose, blend = 1) {
  const W = Math.max(0, Math.min(1, blend));
  const A = pose.angles;
  const BB = typeof B !== 'undefined' ? B : null; // 40_entities.js ประกาศ B ไว้ในสโคปเดียวกัน
  // ท่ายืน (หายใจ/กะพริบตา) ผสมเข้า W=0 → 100% IK/FK ที่ W=1
  ch.clearPose();
  if (W < 0.999 && typeof sampleAnim === 'function') sampleAnim(ch, 'idle', ch.animT, 1);
  for (let i = 0; i < ch.pose.length; i++) ch.pose[i] *= 1 - W;
  const add = (name, v) => { if (BB && BB[name] !== undefined) ch.poseAdd(BB[name], v[0] * W, v[1] * W, v[2] * W); };
  add('HIPS', A.hips); add('TORSO', A.torso); add('HEAD', A.head);
  add('LEGL', A.legL); add('SHINL', A.shinL); add('FOOTL', A.footL);
  add('LEGR', A.legR); add('SHINR', A.shinR); add('FOOTR', A.footR);
  add('ARML', A.armL); add('FOREL', A.foreL); add('HANDL', A.handL);
  add('ARMR', A.armR); add('FORER', A.foreR); add('HANDR', A.handR);
  add('HAIR', A.hair); add('ROBE', A.robe); add('SWORD', A.sword);
  if (ch.rootOffset) { ch.rootOffset.x = 0; ch.rootOffset.y = pose.ride * W; ch.rootOffset.z = 0; }
  pose.blend = W;
  ch.locoPose = W > 0.001 ? pose : null; // metadata (ห้ามทับ this.locomotion = controller)
  return pose;
}
function applyLocomotion(ch, id, phase, blend = 1) {
  return applyPoseAngles(ch, locomotionPose(id, phase), blend);
}

/* phase มาจากระยะทางจริง → ตีนเหยียบไม่มีทางลื่นแม้เร่ง/เบา/หยุดกะทันหัน */
class LocomotionController {
  constructor() {
    this.phase = START; this.gait = 'idle'; this.speed = 0; this.distance = 0; this.steps = 0;
    this.blend = 0; this.prevGait = null; this.mix = 1;
  }
  advance(dt, speed, distance) {
    this.speed = Math.max(0, speed || 0);
    const d = distance !== undefined ? Math.max(0, distance) : this.speed * Math.max(0, dt);
    let next = d > 1e-5 ? gaitForSpeed(this.speed) : 'idle';
    // hysteresis: อย่าเปลี่ยนจังหวะกลับไปมาทุกเฟรมเมื่อความเร็วแกว่งรอบขอบ
    if (next !== 'idle' && this.gait !== 'idle' && next !== this.gait) {
      const order = (id) => GAITS.findIndex((g) => g.id === id);
      const up = order(next) > order(this.gait), mps = this.speed / LOCO_UNITS_PER_METRE;
      if (up ? mps < gaitSpec(next).speed * 1.06 : mps > gaitSpec(this.gait).speed * 0.74) next = this.gait;
    }
    if (next !== this.gait) {
      this.prevGait = this.gait === 'idle' ? null : this.gait;
      this.mix = 0; this.gait = next;
    }
    this.mix = Math.min(1, this.mix + Math.max(0, dt) / 0.16);
    const wantBlend = d > 1e-5 ? 1 : 0;
    // หยุดแล้วให้เข้าท่ายืนเร็ว (22/s) แต่เริ่มเดินค่อย ๆ เข้า (10/s) → ไม่สะบัด
    this.blend = damp(this.blend, wantBlend, wantBlend > this.blend ? 10 : 22, dt);
    this.distance += d;
    if (this.gait === 'idle') return this.phase;
    const g = gaitSpec(this.gait);
    this.steps += d / (g.gameStride / 2);
    this.phase = (this.phase + d / g.gameStride) % 1;
    return this.phase;
  }
  apply(ch, dt, speed, distance) {
    this.advance(dt, speed, distance);
    if (this.gait === 'idle' || this.blend <= 0.001) {
      if (this.blend <= 0.001) {
        ch.locoPose = null;
        if (ch.rootOffset) ch.rootOffset.y = 0;
        if (typeof sampleAnim === 'function') sampleAnim(ch, 'idle', ch.animT, 1);
      }
      return null;
    }
    let pose = locomotionPose(this.gait, this.phase);
    if (this.prevGait && this.mix < 1) pose = mixLocomotionPoses(locomotionPose(this.prevGait, this.phase), pose, this.mix * this.mix * (3 - 2 * this.mix));
    return applyPoseAngles(ch, pose, this.blend);
  }
  summary() {
    return { gait: this.gait, phase: this.phase, speed: this.speed, distance: this.distance,
      steps: this.steps, blend: this.blend, prevGait: this.prevGait, mix: this.mix,
      unitsPerMetre: LOCO_UNITS_PER_METRE };
  }
}

/* ------------------------------------------------------------------
 * โมเดล anime-pilot บนตัวละครหลัก: ผม/ชุด/ดาบเป็น spring ตามสกิล
 * (stiff 17 / 9, damping .60) ขับด้วยเฟสเดียวกับ IK/FK → โมเดลกับ
 * แอนิเมชันทำงานร่วมกัน 100% ไม่ใช่ของแข็งติดหลังตัวละคร
 * ---------------------------------------------------------------- */
const PILOT_SPRINGS = {
  hair: { stiff: 17, damping: 0.60, limit: 0.22 },
  coat: { stiff: 9, damping: 0.60, limit: 0.30 },
  sword: { stiff: 12, damping: 0.65, limit: 0.10 },
};
function springStep(state, target, cfg, dt) {
  const step = Math.max(0, Math.min(dt || 0, 1 / 30));
  const c = 2 * cfg.damping * Math.sqrt(cfg.stiff);
  state.v += (cfg.stiff * (target - state.x) - c * state.v) * step;
  state.x = Math.max(-cfg.limit, Math.min(cfg.limit, state.x + state.v * step));
  return state.x;
}
function applyPilotSprings(ch, dt, speed = 0) {
  const BB = typeof B !== 'undefined' ? B : null;
  if (!BB) return null;
  if (!ch.pilotSprings) ch.pilotSprings = {
    hair: { x: 0, v: 0 }, coat: { x: 0, v: 0 }, sword: { x: 0, v: 0 },
  };
  const st = ch.pilotSprings, ctrl = ch.locomotion;
  const gait = ctrl ? ctrl.gait : 'idle', phase = ctrl ? ctrl.phase : 0;
  const v = Math.max(0, speed || 0);
  const drive = Math.min(1, v / (4 * LOCO_UNITS_PER_METRE));
  const wave = Math.sin(phase * TAU2);
  // เป้าหมายจากจังหวะก้าว + ความเฉื่อย (หยุด → ค่อย ๆ หยุด ไม่กระตุก)
  const targets = {
    hair: drive * (0.16 * wave + 0.06 * Math.sin(phase * 2 * TAU2 + 0.8)),
    coat: drive * (0.24 * wave + 0.05),
    sword: drive * 0.07 * Math.sin(phase * TAU2 + 1.1),
  };
  const out = {};
  for (const k of Object.keys(st)) out[k] = springStep(st[k], targets[k], PILOT_SPRINGS[k], dt);
  // ใส่เพิ่มบนโพส IK/FK (poseAdd) → ไม่ทำลายตำแหน่งเท้า/กระดูกที่ล็อกไว้
  ch.poseAdd(BB.HAIR, out.hair * 0.55, out.hair * 0.30, out.hair);
  ch.poseAdd(BB.ROBE, out.coat * 0.20, 0, out.coat);
  ch.poseAdd(BB.SWORD, out.sword, 0, out.sword * 0.5);
  ch.pilotPose = { gait, phase, drive, ...out };
  return ch.pilotPose;
}
const TAU2 = Math.PI * 2;

/* ส่งออกคลิปตามฟอร์แมตของสกิล → ใช้กับ check_locomotion.py ได้เลย */
function exportLocomotionClip(id, fpsWanted = 30) {
  const g = gaitSpec(id);
  const n = Math.max(12, Math.round(fpsWanted * g.cycle));
  const fps = n / g.cycle;                     // เฟรมสุดท้าย = เฟรมก่อนท่าแรกพอดี (ไม่มี duplicate end)
  const frames = [];
  for (let i = 0; i < n; i++) {
    const pose = locomotionPose(id, gaitPhaseAt(id, i / fps));
    frames.push({ frame: i, joints: pose.channels, feet: {
      left: { position: pose.feet.left.position, planted: pose.feet.left.planted },
      right: { position: pose.feet.right.position, planted: pose.feet.right.planted } } });
  }
  return { name: 'samurai-' + id, fps, loop: true, in_place: true, up_axis: 'y',
    ground_height: 0, root_speed: g.stride / g.cycle, frames };
}
function locomotionSummary() {
  return { unitsPerMetre: LOCO_UNITS_PER_METRE,
    gaits: GAITS.map((g) => { const s = gaitSpec(g.id); return { id: g.id, name: g.name,
      cadence: g.cadence, cycle: s.cycle, stride: g.stride, speed: s.speed,
      lean: g.lean, stance: g.duty, stanceTravel: s.stanceTravel,
      gameStride: s.gameStride, thighPeak: g.thighPeak, kneePeak: g.kneePeak }; }),
    limits: JOINT_LIMITS, source: ANIME_PILOT.url, skill: 'character-locomotion-setup' };
}
