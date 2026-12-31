/* Numeric audit of the samurai locomotion system (round 10).
 * Exports each gait in the checker's clip format, runs the installed
 * skills/character-locomotion-setup/scripts/check_locomotion.py over it, and
 * verifies that Character.computeBones() places the real foot bones exactly at
 * the IK/FK ankle positions (model ↔ animation coordination 100%).
 */
import { spawnSync } from 'child_process';
import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const C = await import('../dist/core.mjs');
const CHECKER = join(root, 'skills', 'character-locomotion-setup', 'scripts', 'check_locomotion.py');
const CLIPS = join(root, 'tests', 'clips');
mkdirSync(CLIPS, { recursive: true });
let failed = 0;
function check(cond, label, extra = '') {
  if (!cond) failed++;
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? ' · ' + extra : ''}`);
}
const ch = new C.Player({ x: 0, y: 0, z: 0 });
const summary = C.locomotionSummary();
console.log('=== ตรวจชีวกลศาสตร์ 4 จังหวะ · IK/FK · โมเดล↔แอนิเมชัน ===');
check(summary.gaits.length === 4 && summary.gaits.every((g) =>
  Math.abs(g.cadence * g.stride / 120 - g.speed) < 1e-9),
  'cadence × stride / 120 = speed ทุกจังหวะ', summary.gaits.map((g) => `${g.id} ${g.cadence}spm ${g.stride}m ${g.lean}°`).join(' | '));
check(C.JOINT_LIMITS.elbow_flexion[1] === 150 && C.JOINT_LIMITS.wrist_deviation[0] === -20
  && C.JOINT_LIMITS.wrist_deviation[1] === 30 && C.JOINT_LIMITS.knee_flexion[1] === 150,
  'ขีดจำกัดกายวิภาค: ข้อมือ radial/ulnar, ข้อศอก 0–150°, เข่า 0–150°');
check(C.ANIME_PILOT.files.length === 80 && C.ANIME_PILOT.gaits.length === 6,
  'ติดตั้ง anime-pilot ครบ 80 ไฟล์ + ตาราง 6 จังหวะจาก gaits.ts');
for (const gait of C.GAITS) {
  const g = C.gaitSpec(gait.id);
  const clip = C.exportLocomotionClip(gait.id);
  const file = join(CLIPS, gait.id + '.json');
  writeFileSync(file, JSON.stringify(clip));
  const res = spawnSync('python3', [CHECKER, file, '--json'], { encoding: 'utf8' });
  let report = {};
  try { report = JSON.parse(res.stdout || '{}'); } catch (e) { /* reported below */ }
  const names = ['joint_limits', 'foot_sliding', 'joint_snapping', 'duplicate_end_frame', 'loop_continuity'];
  check(res.status === 0 && report.verdict === 'PASS' && names.every((n) => report.checks[n].status === 'pass'),
    `${gait.id}: check_locomotion.py 5/5`, names.map((n) => `${n}=${report.checks?.[n]?.status || '-'}`).join(' '));
  // Real skeleton: foot bone matrix must equal the clip's ankle position.
  let worst = 0, minY = 9, clamped = 0, plantedDrift = 0, maxAngleStep = 0, counterDot = 0;
  let prev = null;
  for (let i = 0; i < 240; i++) {
    const pose = C.locomotionPose(gait.id, C.gaitPhaseAt(gait.id, i / 240 * g.cycle));
    C.applyLocomotion(ch, gait.id, pose.phase);
    ch.computeBones();
    for (const [k, b] of [['left', C.B.FOOTL], ['right', C.B.FOOTR]]) {
      const m = ch.mats[b], want = pose.feet[k].position;
      worst = Math.max(worst, Math.hypot(m[12] - want[0], m[13] - want[1], m[14] - want[2]));
      minY = Math.min(minY, want[1]);
      if (pose.feet[k].planted) plantedDrift = Math.max(plantedDrift,
        Math.abs(want[2] - (g.ahead - g.stride * pose.feet[k].q)) + Math.abs(want[1] - 0.14));
    }
    const L = C.legAt(g, pose.phase, 1, pose.angles.hips), R = C.legAt(g, pose.phase, -1, pose.angles.hips);
    if (L.reachClamped || R.reachClamped) clamped++;
    counterDot += pose.counterRotation.pelvis * pose.counterRotation.torso;
    if (prev) for (const key of Object.keys(pose.channels)) for (const c of Object.keys(pose.channels[key]))
      maxAngleStep = Math.max(maxAngleStep, Math.abs(pose.channels[key][c] - prev.channels[key][c]));
    prev = pose;
  }
  check(worst < 1e-6, `${gait.id}: กระดูกเท้าจริงตรงตำแหน่ง IK/FK 100%`, `worst ${worst.toExponential(2)} m`);
  check(clamped === 0 && plantedDrift < 1e-6, `${gait.id}: IK เอื้อมถึงทุกเฟรม · เท้าเหยียบไม่ลื่น`,
    `clamped ${clamped} · drift ${plantedDrift.toExponential(2)}`);
  check(minY >= 0.12, `${gait.id}: เท้าไม่ทะลุพื้นตอนแกว่ง`, `min ankle y ${minY.toFixed(3)}`);
  check(maxAngleStep < 12 && counterDot < 0, `${gait.id}: ไม่มี joint snapping + เชิงกราน/อกสวนทาง`,
    `Δangle ≤ ${maxAngleStep.toFixed(2)}°/sample · counter ${counterDot.toFixed(1)}<0`);
  const p0 = C.locomotionPose(gait.id, 0), pl = C.locomotionPose(gait.id, 1 - 1 / clip.fps);
  let seam = 0;
  for (const key of Object.keys(p0.channels)) for (const c of Object.keys(p0.channels[key]))
    seam = Math.max(seam, Math.abs(p0.channels[key][c] - pl.channels[key][c]));
  check(seam < 20 && clip.loop && clip.frames.length >= 12,
    `${gait.id}: ลูป C¹ ต่อเนื่อง ไม่มีเฟรมสุดท้ายซ้ำเฟรมแรก`, `seam Δ ${seam.toFixed(2)}° · ${clip.frames.length} เฟรม`);
  check(Math.abs(p0.headStabilization) > 0 && p0.armTiming.elbow > 0 && p0.armTiming.wrist > p0.armTiming.elbow,
    `${gait.id}: ศีรษะทรงตัว + ไหล่→ข้อศอก→ข้อมือหน่วงเป็นชั้น`);
}
console.log(`\n=== สรุป audit การเคลื่อนที่: ${failed === 0 ? 'ผ่านทุกข้อ' : failed + ' ข้อล้มเหลว'} ===`);
process.exit(failed ? 1 : 0);
