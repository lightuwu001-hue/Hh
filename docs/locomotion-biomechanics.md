# วิชาการเคลื่อนที่มนุษย์ก่อนวางท่า (รอบที่ 10)

วิจัยก่อนเขียนโค้ดท่าใด ๆ ตามลำดับที่สกิล `character-locomotion-setup` กำหนด:
"Study the gait first … Give each movement numbers … Set joint limits … Split stance from swing …
Counter-rotate and steady the head … Offset the arm timing … Write the checks into the request".
ไฟล์ `skills/character-locomotion-setup/SKILL.md` และ `references/biomechanics-defaults.md`
ติดตั้งครบในเครื่องแล้ว (11 ไฟล์จาก `skill-smith/character-locomotion-setup`);
`vendor/anime-pilot/` (80 ไฟล์จาก `andrewtdiz/anime-pilot`) มีตาราง `models/gaits.ts`
6 จังหวะจริงและ `models/gait.ts` ที่แก้ IK/FK แบบ C¹ ไว้เป็นต้นแบบวิศวกรรม

## 1. สิ่งที่เห็นจากภาพเคลื่อนที่ / งานวิจัย

| หลักการ | ค่าที่วัดได้ | แหล่ง |
|---|---|---|
| วัฏจักรเดิน = heel strike → heel strike เดิม; stance ≈ 60–62 %, swing ≈ 38–40 %, double support ≈ 20 % | เดินสบาย 1.33 m/s, 113 ก้าว/นาที, stride 1.41 m | [3](https://musculoskeletalkey.com/human-walking/), [2](https://musculoskeletalkey.com/assessment-of-gait/) |
| วิ่งไม่มี double support แต่มี flight phase; stance < 50 %, กระชากพื้น 2–3 เท่าน้ำหนักตัว | stance ~31 % (150–200 ms), swing 62 %; cadence 160–165 (ideal 180–190) | [4](https://walk.analyticszone.app/en/stride-mechanics/), [7](https://www.uncmedicalcenter.org/app/files/public/d36786d4-f9ed-401d-a20f-2c52292d5609/pdf-uncmc-rehab-therapies-running-symposium-running-gait-analysis.pdf), [5](https://www.slideshare.net/slideshow/biomechanics-of-the-running-gaitppt/265304886) |
| ความเร็ว = cadence × stride / 120 (ก้าว/นาที × เมตร / 120) | ความเร็วเดิน 1.2–1.4 m/s; step 0.6–0.7 m; stride 1.3–1.5 m | [9](https://wikimsk.org/wiki/Gait), สกิล `biomechanics-defaults.md` |
| เอียงลำตัว: เดิน 0–5°, จ๊อก 5–10°, วิ่งเร็ว 10–20°; trunk flexion วิ่ง 3–13° | ศีรษะอยู่เหนือไหล่ ตามแนวสายตา | สกิล, [1](https://www.academia.edu/18821143/The_Anatomy_and_Biomechanics_of_Running) |
| เชิงกรานหมุน 4–8° ต่อด้าน ( swinging side ไปข้างหน้า), อกหมุนสวนทาง; ก้มเอียง 5–7°, เลื่อนข้าง 2–5 cm | hips 8° รวม, femur 13°, tibia 18°, ลดการแกว่ง COM < 5 cm | [2](https://musculoskeletalkey.com/assessment-of-gait/), [4](https://walk.analyticszone.app/en/stride-mechanics/), [8](https://www.mayoclinicproceedings.org/article/S0025-6196(12)61642-5/pdf) |
| แขนแกว้งสลับขา 15–20° จากแนวตั้ง (เดิน), ข้อมือ/นิ้วตามหลังไหล่ | 90° ข้อศอก power walk, 110–120° เดินปกติ; ห้ามไขว้ midline | [4](https://walk.analyticszone.app/en/stride-mechanics/), [5](https://www.mimiccartoon.com/post/walk-cycle-animation) |
| จังหวะคีย์โพส: contact → down → passing → up; 24 fps ≈ 12 เฟรม/ก้าว; ศีรษะนิ่งที่สุดเท่าที่ทำได้ | toe clearance < 2.5 cm; เข่างอสูงสุด mid-swing | [3](https://musculoskeletalkey.com/human-walking/), [5](https://www.mimiccartoon.com/post/walk-cycle-animation) |

## 2. ตารางจังหวะของเกม (ตัวเลขตั้งต้น + ปรับตามขายาว 0.86 m ของ rig)

`src/js/08_locomotion.js` → `GAITS`; `cycle = 120 / cadence`, `speed = stride / cycle`,
`stanceTravel = stride × duty`, `ahead = stanceTravel / 2`; 1 หน่วยเกม = 3.6 หน่วยชีวกลศาสตร์
(ความเร็วเดินในเกม 4.7 ≈ 1.3 m/s, วิ่งอัตโนมัติ 10.4 ≈ 2.9 m/s)

| gait | cadence (ก้าว/นาที) | cycle (s) | stride (m, สองก้าว) | ความเร็วตั้งต้น (m/s) | เอียงลำตัว | duty/stance | สังเกต |
|---|---|---|---|---|---|---|---|
| walk | 112 | 1.071 | 1.30 | 1.21 | 3° | 0.60 | heel strike, double support, แขนสลับขา |
| jog | 160 | 0.750 | 2.10 | 2.80 | 8° | 0.34 | flight phase, ลงกลางเท้า |
| run | 180 | 0.667 | 3.00 | 4.50 | 12° | 0.28 | flight นานขึ้น, เข่าสูง |
| sprint | 240 | 0.500 | 4.20 | 8.40 | 17° | 0.16 | flight ยาวสุด, แขนขับแรง |

ตารางเปรียบเทียบจาก `vendor/anime-pilot/models/gaits.ts` (ฝังในเกมเป็น `ANIME_PILOT.gaits`):
Stroll 0.75 m/s / 1.24 s / 57 %, Walk 1.45 / 0.93 / 55 %, Trot 3.0 / 0.74 / 29 %,
Jog 4.4 / 0.68 / 23 %, Run 5.7 / 0.63 / 19 %, Sprint 7.0 / 0.585 / 16.5 %.
ตารางของเกมยึดช่วง cadence/stride/lean ที่สกิลให้ และ duty ของ anime-pilot เป็นหลัก
(คำนวณ speed = cadence × stride / 120 ให้สอดคล้องกันเสมอ)

## 3. ขีดจำกัดทางกายวิภาค (องศา)

`JOINT_LIMITS` ในโค้ด = ค่าอ้างอิง AAOS/AMA จาก
[1](https://www.physio-pedia.com/Range_of_Motion_Normative_Values),
[3](https://motionarc.ai/resources/normal-range-of-motion/),
[4](https://www.zdrovia.ca/resources/range-of-motion-norms/),
[5](https://fadavispt.mhmedical.com/content.aspx?bookid=2124&sectionid=158980269)
และชื่อช่องสัญญาณของ `skills/character-locomotion-setup/scripts/check_locomotion.py`:

| ช่อง | พิสัย | หมายเหตุ |
|---|---|---|
| `wrist_deviation` (radial→ulnar) | −20 … 30 | เดินปกติเก็บใกล้ neutral (±8°) |
| `wrist_flexion` | −70 … 80 | มือห้อยตามปลายแขน |
| `wrist_rotation` | −90 … 90 | ไม่บิดข้อมือเอาแขนเข้าเอว |
| `elbow_flexion` | 0 … 150 | เดิน ~20–35°, วิ่ง ~50–110° |
| `shoulder_flexion` | −60 … 180 | แขนแกว้งจากไหล่ ไม่ใช่จากข้อมือ |
| `hip_flexion` | −30 … 125 | เดิน 40–45°, วิ่ง 60–75° (ช่วงจริง) |
| `hip_rotation` | −45 … 45 | เชิงกราน ±8° |
| `knee_flexion` | 0 … 150 | mid-swing วิ่ง 90–130° |
| `ankle_flexion` (plantar→dorsi) | −50 … 20 | boot crease ≤ 30° ที่นิ้วเท้า |
| `spine_rotation` | −45 … 45 | อกสวนเชิงกราน |
| `neck_rotation` | −80 … 80 | ศีรษะนิ่งกว่าอกมาก |

ไหล่ 180/60, ข้อศอก 140–150, ข้อมือ radial 20 / ulnar 30, สะโพก 120,
เข่า 135, ข้อเท้า dorsi 20 / plantar 50, inversion 35 / eversion 15 องศา ตาม AAOS

## 4. วิธีสร้างท่า (IK/FK/การทรงตัว)

1. **เท้าที่เหยียบ = IK ล็อกโลก**: ขณะ stance ตำแหน่งส้นเท้าในพิกัดของเชิงกรานคือ
   `z = ahead − stride × q` → เคลื่อนถอยหลังด้วยความเร็วพื้นพอดี (treadmill speed = stride/cycle);
   แก้ 2-bone law-of-cosines (`solveLegIK`) ให้ข้อเข่าชี้ไปข้างหน้าและงอเล็กน้อยเสมอ
   ไม่มีทางลื่น เพราะ `LocomotionController` เลื่อน phase ตาม **ระยะทางที่ตัวละครเคลื่อนจริง**
   (`distance / (stride × 3.6)`) ไม่ใช่ตามเวลา → distance matching ตาม
   [3](https://salivity.github.io/game-development/article/preventing-foot-sliding-in-game-animation)
2. **ขาแกว่ง / ลอย = FK นำด้วยสะโพก**: `swingFK` ใช้ Hermite `bow()` รับค่าและความเร็ว
   ของมุมสะโพก/เข่าจาก IK ตอน toe-off ไปถึงมุมตอน heel strike ถัดไป (C¹ ต่อเนื่อง)
   บวก `sin²(πu)` สำหรับยกเข่าสูงสุดและ clearance; ตำแหน่งเท้าได้จาก FK
   (`ankle = hip − L1·cos(thigh) − L2·cos(thigh−knee)`) ไม่ได้บังคับตำแหน่งเท้าก่อนแล้วแก้ IK
   เปลี่ยนผ่าน 1–2 เฟรมด้วย smooth blend ที่ heel strike / toe off
3. **เชิงกราน↔อก สวนrotation, ศีรษะนิ่ง**: hips `ry = +twist·cos(2πp)`, torso
   `ry = −counter·cos(2π(p−0.045))` (เชิงกรานนำ อกตามช้ากว่า), อกเอียงไปข้างสวนเอียงเชิงกราน,
   head `rx ≈ −0.85(hips+torso lean)` และ `ry` lag 0.10 cycle → สายตาไม่กระโดดตามการกระแทก
4. **ไหล่ → ข้อศอก → ข้อมือ ตามหลังเป็นชั้น**: lag 0 / 0.06 / 0.12 cycle (≈2 เฟรมต่อชั้นที่ 30 fps);
   ด้านขวาช้ากว่าและแอมปลิจูดน้อยกว่า 7% (`LATE`, `CALM`) เพื่อไม่ให้เดินเหมือนนาฬิกา;
   ข้อมือใกล้ neutral และอยู่ในพิสัย radial/ulnar deviation
5. **ผม/ฮาโอริ/ดาบ**: สปริงหน่วงแบบ damped ตาม `body.md` ของสกิล `anime-character-in-code`
   (root  stiff 17/9, damping 0.60, bend ≤ 15°), มือขวายังกำดาบคาตานะ

## 5. การตรวจตัวเอง (เขียนเป็นโค้ด ไม่ใช่ดูด้วยตา)

`tools/locomotion-audit.mjs` ส่งออกคลิป JSON 4 จังหวะ แล้วรัน
`skills/character-locomotion-setup/scripts/check_locomotion.py` ที่ติดตั้งจริง ตรวจ
`joint_limits`, `foot_sliding`, `joint_snapping`, `duplicate_end_frame`, `loop_continuity`;
ตรวจเพิ่มว่าแกนกระดูกที่ `Character.computeBones()` คำนวณจริงตรงกับตำแหน่งเท้าของ IK/FK,
ความต่อเนื่องของ seam, และ cadence × stride / 120 = speed
นอกจากนี้ `tools/headless.mjs` ตรวจ DOM ไม่มีปุ่มกระเป๋า, `window.__wuxia.LOCOMOTION_API`
และ gait ของผู้เล่นขยับตามระยะทางจริง

## 6. ภาพอ้างอิงโมเดลที่ผู้ใช้ให้มา (ห้ามลบ)

`assets/references/samurai-01.jpg` … `samurai-04.jpg` + `samurai-02-duplicate.jpg`
คือภาพซามูไรผมยาว ไว้เครา ฮาโอริ/คิโมโนสีเข้ม ฮากามะยาว ดาบคาตานะสองเล่มที่เอว
(ต้นฉบับ 5 ไฟล์ยังอยู่ใน `/tmp/arena-coding-uploads/` ครบถ้วน) ใช้เป็นข้อกำหนด
สัดส่วน/สี/เสื้อผ้าของ `SAMURAI_PARTS` (23 ชิ้น solid) และโทนผม/เครา/โอบิทอง

## 7. Clay Engine ตามวิธีทางการ

หน้า https://clayengine.com ปุ่ม "Install Launcher / For Linux 64-bit" ชี้
`https://clayengine.com/download/launcher/linux-x64` (tar ของ `ClayLauncher/claylauncher`).
[เอกสารทางการ](https://docs.clayengine.com/basics/getting-started) ระบุวิธีติดตั้ง Linux:
แตก archive, ใช้ "Install clay command" ใน Launcher หรือ link `clay` เข้า PATH,
เก็บไฟล์ติดตั้งไว้ด้วยกัน, `clay --version`, แล้ว `clay new my-game && cd my-game && clay run`
(ต้อง sign in ที่ clayengine.com ก่อนดาวน์โหลด; `clay run` ของ anime-pilot ใช้ Clay 0.5.8)
สคริปต์ `tools/install-clay-engine.mjs` ทำตามขั้นตอนนี้เป๊ะ (ไม่มีแพ็กเกจนอกทางการ)
แต่ sandbox อนุญาตเฉพาะ github.com / api.github.com / codeload.github.com /
registry.npmjs.org / pypi.org / files.pythonhosted.org → `curl` ไป clayengine.com
ล้มเหลว `SSL_ERROR_SYSCALL` (exit 3) และต้องมีบัญชีเพื่อกดปุ่ม download
จึง **ยังไม่มีไบนารี Clay Engine ในเครื่อง**: ติดตั้งโปรเจกต์ Clay `anime-pilot` ครบ 80 ไฟล์
พร้อมสกิล `.claude/skills/anime-character-in-code` และแปลงตาราง gait/วิธี IK ของมัน
มาใช้ในเอนจินของเกมแทน; เมื่อนำ archive ทางการมาใส่ให้รัน
`CLAY_LAUNCHER_ARCHIVE=/path/to/archive.tar node tools/install-clay-engine.mjs`
