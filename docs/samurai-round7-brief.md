# ยุทธภพ · รอบที่ 7 — โมเดลซามูไรใหม่ + ระบบวิ่ง + ลบหมอก

> **อัปเดตรอบที่ 8 (ปัจจุบัน)**: ระบบควบคุมแบบเดิมในเอกสารนี้ (ปุ่ม «วิ่ง» Q/Shift, ปุ่ม «จ๊อกกิ้ง» C, วิ่ง 3 ช่วงแบบสะสมเวลา) ถูกแทนที่แล้ว
> ตอนนี้ **ไม่มีปุ่มวิ่ง** ดันจอย/W ไปข้างหน้า = วิ่ง «พุ่งตัว» ทันที, มินิแม็ปอยู่ซ้ายบน, แถบพลังอยู่ล่างกลางจอ,
> ปุ่มตี/วิชา/dash เป็นวงโค้งมุมขวาล่างตามภาพอ้างอิง «where winds meet mobile», มีแถบเปลี่ยนอาวุธ,
> และ `MeshBuilder.roof()` แก้แล้วให้ชายคาติดผนัง (ไม่มีแผ่นหลังคาลอย) — รายละเอียดใน `README.md` หัวข้อ «รอบที่ 8»

## สิ่งที่ส่งมอบ
- โมเดลผู้เล่นใหม่ `SAMURAI_PARTS` 23 ชิ้น: ผมยาว 14 เส้น + เครา + ฮาโอริคลุมไหล่ + ดาบคาตานะโค้ง (ใบดาบ 3 ชั้น, ฮามอน, สึบะ, ด้ามพันเชือก)
- เมชใหม่ 4 ตัว: คาตานะ 462 / ผม 1276 / เครา 244 / ฮาโอริ 234 สามเหลี่ยม อัปโหลดเป็น dynamic batches และลงเงาทุกเฟรม
- แอนิเมชัน: ใช้สกิล (wave/dash/palm/heal แยกท่า), เดิน, จ๊อกกิ้ง, วิ่ง 3 ช่วง (เร่งตัว 6.4 / ทรงตัว 8.2 / พุ่งตัว 10.4), กระโดด, หลบ, ตี, พูด, นั่งสมาธิ
- ผสานสกิล: `useSkill` ตั้ง `state='skill'` + `skillAnim` → `sampleSkill` ทุกวิชา + อนุภาค + เสียง + คูลดาวน์ + บัฟเฟอร์คำสั่ง
- ปุ่มวิ่งบน HUD (`Q` / Shift) + ปุ่มจ๊อกกิ้ง (`C`) + ปุ่มบนจอสัมผัส แสดงช่วงวิ่งสด ๆ **(ประวัติรอบ 7 · ยกเลิกในรอบ 8)**
- ระบบฟิสิกส์ `src/js/15_physics.js`: แรงโน้มถ่วง 20, fixed substeps 3, ชนทรงกระบอกจากต้นไม้/หิน/ไผ่/โคม, ground snap, raycast, sync ตอนเทเลพอร์ต/ก้าวลม/คืนชีพ
- ลบหมอก: fogDensity 0.0016 → 0.00004, height fog 0.000015, bloom threshold 0.62 → 1.05, bloom 1.08 → 0.30, vignette 0.46 → 0.18, ambient สว่างขึ้น, exposure 1.42

## ผลตรวจสอบ
- `node tools/build.mjs` → 16 โมดูล, index.html/game.html 7,671,398 ไบต์เท่ากัน
- `node tools/check-shaders.mjs` → 10 โปรแกรม 0 error 0 warning
- `node tools/visual-audit.mjs` → ผ่านทุกข้อ (รวม section 7 ใหม่)
- `node tools/headless.mjs` → 0 errors / 0 failed checks; ทดสอบวิ่งอัตโนมัติจากคีย์/จอย + ไม่มีปุ่มวิ่ง, สกิล 4 วิชา, ฟิสิกส์, ค่าหมอก
- `node tools/engine-smoke.mjs`, `tools/editor-smoke.mjs` → ผ่านทุกข้อ
- `timeout 700 node tools/verify-stages.mjs` → `ผ่านทุกขั้น ไม่มีบั๊ก · index.html 7491.6 KB`
- พอร์ต 8000 / 8080 / 8081 ตอบ 200 พร้อมไฟล์เกม, 8082 editor.html 200

## ลิงก์เล่นได้ทันที (ใช้ฟังก์ชันดีพลอยของแอพ ไม่ใช่รายงาน)
- **https://yuthaphop-round7.vercel.app/** และ `/game.html` — Vercel deployment ล่าสุด `dpl_C3aaRXHuaCQco373DRyNrjZn55dV` สถานะ READY/PROMOTED alias `yuthaphop-round7.vercel.app` (ตรึงรหัสเกมที่คอมมิต `9bcd549` = รอบที่ 9)
- **แก้จอดำรอบที่ 8**: โหลดเดอร์เดิม `fetch()` + `document.write()` ใน Promise ไม่มีหน้าโหลด/timeout/ทางออก →
  จอ `#0b1113` สนิทเมื่อ CDN ค้างหรือ Chrome ข้าม `document.write()`; โหลดเดอร์ใหม่ `tools/vercel-loader.html`
  มีหน้าโหลด, timeout 9s, ตรวจขนาดไฟล์, ลิงก์สำรอง 3 เส้นทาง, `location.replace()` fallback และ watchdog 18s
  (`node tools/loader-smoke.mjs` ผ่าน 8 ข้อ) — ไม่ใช่บั๊ก WebGL/เชเดอร์
- กลไก: `create_deployment` แบบ `files` ส่ง `index.html`/`game.html` ขนาดเล็กที่ `fetch()` ไฟล์เกมจริงจาก `https://cdn.jsdelivr.net/gh/lightuwu001-hue/Hh@9bcd549483b5c4c8bf0752e40dba9ef22c53b7df/game.html` (ตรึงคอมมิต + `cache:'reload'` กันแคชสาขา) แล้ว `document.write` ลงหน้า → เปิดลิงก์แล้วเจอ HUD/ภารกิจ/วิชา/ข้อความ «ยุทธภพเปิดแล้ว เชิญเข้าสู่…» ทันที ไม่มีหน้าเริ่มเกม; ตรวจ DOM ภายนอก sandbox แล้วเห็นแถบ «ยุทธ์นิรนามขั้น 1» และข้อความ HUD ครบ
- ตรวจจากภายนอก sandbox แล้วว่าเพจโหลดจริง (ไม่ใช่แค่ audit เชิงตัวเลข): title «ยุทธ์ · วู่เซี่ย — โลกเปิดยุทธภพ» + ข้อความ HUD ครบ
- ข้อจำกัด: Vercel บัญชีนี้ยังไม่มี **Login Connection** กับ GitHub จึงดีพลอยจาก `git_source` ไม่ได้ (`git_info_fail`) และ GitHub Pages API ตอบ 403 `Resource not accessible by integration`; หากเพิ่ม Login Connection จะดีพลอยจากสาขาได้โดยตรงโดยไม่ผ่าน CDN

## ไล่บั๊ก «ยังคงไม่เห็นโมเดล» บน Android Chrome
หลักฐานจากภาพจอ: เห็น terrain / บ้าน / โคม / HUD / ปุ่ม «วิ่ง Q» «จ๊อกกิ้ง C» แต่ไม่มีตัวละครและไม่มีต้นไม้/หญ้า (สิ่งที่เป็น instanced batch) → แปลว่าโหลดเดอร์, DOM, shader `main` และ `static` ทำงานปกติ ขณะที่ข้อมูล instance ของ batch อื่นเสียระหว่างอัปโหลด
- ไล่ `80_main.js: gatherChars → ALL_BATCHES/SHADOW_BATCHES → R.drawCharacters(true)` → `30_gl.js: Batch.flush → Mesh.upload → Mesh.draw` → `28_shaders.js: main VS iM0..iM3`
- ตรวจด้วย mock WebGL2 แบบจำลอง VAO/บัฟเฟอร์: เมทริกซ์ 23 ชิ้น finite, projection อยู่กลางจอ (ndc y −0.27…+0.14), terrain อยู่หลังตัวละคร (depth ผ่าน) → **ไม่ใช่** winding / คูล / กล้อง / ฟิสิกส์ / alpha
- สาเหตุ: `Mesh.upload()` ใช้ `gl.bufferData` ขยาย instance buffer หลัง VAO ผูก `vertexAttribPointer(4..9)` แล้ว และใช้ `bufferSubData(target,off,src,srcOffset,length)` แบบ 5 อาร์กิวเมนต์ → ไดรเวอร์ ANGLE/Adreno บน Android Chrome ทำให้ attrib หลุด/อ่านศูนย์ → `mat4(iM0..iM3)` เป็นศูนย์ → `gl_Position` ถูกตัดทิ้งทั้ง batch; `static` มี 1 instance (ไม่ต้องขยายบัฟเฟอร์) จึงรอด
- แก้: `bindInstanceAttribs()` ผูก attrib+divisor ใหม่หลัง reallocate ทุกครั้ง, เปลี่ยนเป็น `bufferSubData` 3 อาร์กิวเมนต์ + `subarray(0,count*stride)`, และเพิ่มโปรแกรม `solid` ที่วาดผู้เล่น 23 ชิ้นด้วย `uniform uModel` + `drawElements` (ไม่พึ่ง instancing) ใน pass หลัก/สะท้อน
- ผลตรวจเพิ่มใน `tools/headless.mjs`: 23 parts, 138 solid draws, 25 reallocs, 420 rebinds, `0 errors / 0 failed checks`; `check-shaders` 10 โปรแกรม 0 error 0 warning; visual-audit / verify-stages / engine / editor ผ่านทุกข้อ

## งานฝั่งแอพทั้ง 9 ตัว
- **Linear** — issue `WUX-2` ทีม Wuxia (priority 2 / Backlog) <https://linear.app/wuxiadkkxkq/issue/WUX-2/>
- **Google Docs** — รายงานไทย <https://docs.google.com/document/d/1d6hiyG_iZdHbFxdBXw8GP8kejKNSNzGz3Inxdn-I43A/edit>
- **Google Drive** — อัปโหลดบทสรุปนี้ `ยุทธภพ-รอบ7-รายงาน.md` (3,268 B) + คอมเมนต์ตรวจสอบ <https://docs.google.com/document/d/1LUpjkgRP8D5Bfe8sU8FNYXMJn6Fk8ITC/edit>
- **Google Sheets** — ชีตผล audit 2 แท็บ + chart <https://docs.google.com/spreadsheets/d/1pqGc9J5j0qp0gqpER9pENPYvtC7Y2RDiBJDuzgwzRos/edit>
- **Google Slides** — พรีเซนเทชัน 2 สไลด์ <https://docs.google.com/presentation/d/1uBFylGo35p-YS9PU9S50pxnRgP1hHfdNZIyhmlVzGF4/edit>
- **Notion** — หน้าสรุปและเช็กลิสต์ <https://app.notion.com/p/7-3-4478c28c408e816e99b4d64a93be11ef>
- **Canva** — ดีไซน์พรีเซนเทชัน `DAHfQ52jr50` «ยุทธภพ รอบที่ 7 — โมเดลซามูไร + วิ่ง 3 ช่วง»
- **Supabase** — โปรเจกต์ `yuthaphop-round7` (free / ap-southeast-1) + migration `round7_verification_checks` ตาราง `public.round7_checks` 8 แถวผลตรวจ พร้อม RLS
- **Vercel** — โปรเจกต์ `yuthaphop-round7` (`prj_pIVRtvPP6RjzT29mAuyEz4i4WEuE`) + env `ROUND7_AUDIT` ทุก environment

## ดีพลอยรอบที่ 9
- `dpl_C3aaRXHuaCQco373DRyNrjZn55dV` · READY/PROMOTED · `aliasAssigned=true` · timeToReady 3,168 ms · production/iad1
- ตรึง SHA ใหม่ใน `tools/vercel-loader.html`; `fetch_page https://yuthaphop-round7.vercel.app/` เห็น «กล้องตามตัว» (ปุ่ม/กลุ่มล็อกกล้องใหม่) + HUD ภาษาไทยครบ → โหลดเดอร์พาไปไฟล์เกมรอบ 9 จริง
- `fetch_page` jsDelivr@`9bcd549...` chunk 0 แสดง `#f2ecdd` (สีไอคอนใหม่) และ chunk 946 แสดง `planarReflection` → CDN ตรึงคอมมิตใหม่ถูกต้อง
- `tools/loader-smoke.mjs` อ่าน SHA จากโหลดเดอร์เองแล้ว (ไม่ hardcode) → 8/8

## หมายเหตุ
ไม่มีเบราว์เซอร์/ GPU จริงใน sandbox จึงพิสูจน์พิกเซลด้วย mock WebGL2 + JSDOM ไม่ได้ — การยืนยันเป็น audit เชิงตัวเลข + รันโค้ดจริงใน harness

## ภาคผนวก · รอบที่ 9 (กล้อง Roblox / ฟิสิกส์บ้าน / ไอคอน / 800 ไฟล์ / AAA)
- `Camera` ใหม่: `yawT/pitchT` + damp, เดดโซน/ความไวจำกัด, `setMode('follow'|'lock'|'hold')`, `hold()` ค้างสั้น 1.8s, `collideAt()` ผ่าน `GamePhysics`; กลุ่ม `.cam-group` 3 ปุ่ม + `KeyL`/`KeyV`; ไม่มี pointer lock อัตโนมัติตอนตี
- บ้าน: `houseFoundation()` 18 จุดตัวอย่าง, `worldGround()`, `houseColliders()` 277 ตัว, ฐานหิน `h.plinth` → ไม่ลอย, ตกแล้วหยุดบนพื้น, ผนังชนได้
- ไอคอนสีขาวงาช้าง `#f2ecdd` + ทอง `#e6c98c` ตามภาพอ้างอิง; ลบปุ่มแผนที่ที่กดไม่ได้และกากบาท; รอบ 9 เคยมี `.arm-bag`/`.arm-core` แต่รอบ 10 ลบออกทั้งหมดตามคำสั่งใหม่
- `vendor/upstream` + `tools/upstream-manifest.json`: `GameDesignTokens` 390, `mapsynth` 370, `level-atmosphere` 40 = **800 ไฟล์** ตรง git blob ทุกไบต์; HEAD `9eb9d7c`/`4b2b402`/`13ef046`; `07_upstream.js` ฝังดัชนี 800 ทาง + 20 สูตร + 3 compound + CSS vars จากโทเคน OKLCH; `UPSTREAM_API` เรียกได้ในเกม
- 9 เทคนิค: atmospheric scattering / volumetric clouds / god rays / color grading / GPU particles flutter เพิ่มเติมจาก procedural geometry, PBR, planar reflections, emissive bloom เดิม; คงชั่วโมงทอง ฝุ่น เชิงปริมาตร ตาแดงโดรน ไฟ/ประกาย/เศษหิน, เงา PCF + SSS
- ผลตรวจ: build 17 โมดูล, `check-shaders` 10/0/0, `visual-audit` section 7 ผ่านทุกข้อ, `headless` 0 errors / 0 failed checks, `install-upstream` 800/800, `verify-stages` ผ่านทุกขั้น, `loader-smoke` 8/8, engine/editor ผ่าน


## ภาคผนวก · รอบที่ 10 (ลบปุ่มกระเป๋า / ชีวกลศาสตร์ / IK-FK)

ดูรายละเอียดตัวเลข แหล่งอ้างอิง และวิธีติดตั้ง Clay Engine แบบทางการใน `docs/locomotion-biomechanics.md` และ README หัวข้อ «รอบที่ 10»
สรุป: ลบปุ่มกระเป๋า/แขนยาว/แท็บ inv/คีย์ Tab ออกจากเกมทั้งหมด แต่เก็บภาพอ้างอิงซามูไร 5 ภาพไว้ใน `assets/references/`;
ติดตั้ง `andrewtdiz/anime-pilot` ครบ 80 ไฟล์ + สกิล `character-locomotion-setup` 11 ไฟล์; วิจัยท่าเดิน/วิ่งก่อน posing;
`08_locomotion.js` ใช้ IK ล็อกเท้า + FK นำสะโพก + สวนrotation เชิงกราน/อก + ศีรษะนิ่ง + หน่วงไหล่/ข้อศอก/ข้อมือ;
`tools/locomotion-audit.mjs` ตรวจ 5/5 ทุกจังหวะและกระดูกตรงแอนิเมชัน 100 %

ดีพลอยรอบ 10: `dpl_C5YqijXnLxiLag3xjPFLLbkzWbEb` · `https://yuthaphop-round7.vercel.app/` · พิน `34eef5d874343a1b66c7fb18e9c61b158b3ff4a0`


## ภาคผนวก · รอบที่ 11 (โมเดลบนตัวละครหลัก / จอสั่น / บ้าน / หลังคา / ตรวจทุกบรรทัด)

- ตรวจ AST ทุกบรรทัดด้วย `tools/static-audit.mjs`: 18 ไฟล์ · 7,477 บรรทัด · 63,048 โหนด · ไม่มีชื่อซ้ำ/global leak/NaN/catch เงียบ; ตรวจพฤติกรรมจริงด้วย `tools/r11-audit.mjs` (JSDOM + mock WebGL2 · 28 ข้อ errors 0/failed 0)
- โมเดล: `PILOT_SPRINGS` (17/9/12, damping .60) ผูกผม/ฮาโอริ/คาตานะกับเฟส IK/FK ใน `08_locomotion.js`; ผู้เล่นวาด **ครั้งเดียว** 23 ชิ้นด้วย solid pass (`30_gl.js` `flush(upload,start)` + `80_main.js` `R.playerInstStart`); ลบปืนลอยหลังตัวละคร; ยังมีปืน high-poly ในแคนยอนตามสเปก AAA เดิม
- จอสั่น: กรอง `Camera.look`/`distSmooth`, ray-march 0.12, จำกัดอัตรา 6/s; `p.speedActual` จากระยะจริง + `p.walkDistance`; blend เข้า/ออกท่า + hysteresis + cross-fade จังหวะ; เคลียร์ `rootOffset` เมื่อเปลี่ยนท่า → 180 เฟรมไม่มี `camera.shake` และไม่มี IK/FK เดินอยู่กับที่
- บ้าน: ผนัง 4 ด้านต่อเนื่อง (ประตู +Z only), 471 colliders สูงถึงสันหลังคา, พื้นฟิสิกส์ `f.high + 0.445*scale` ตรงฐานหินโมเดล, ฐานยืดถึงจุดต่ำสุด; ตัวละครตกแล้วหยุดบนพื้น `y=12.302`
- หลังคา: ridge เริ่ม `cz − d*0.49` (ไม่โผล่ครึ่งเดียว), normal `(−dy/dx,1,−dy/dz)`, ชายคา `y=4.05` เสมอยอดคาน 4.03, max y 6.25 (ไม่มีชิ้นลอย)
- บั๊กอื่น: WebAudio/pointer-lock catch ว่างได้รับการจัดการสถานะจริง (`70_audio.js`, `80_main.js`)
- ดูตารางเส้น/บรรทัดและตัวเลข audit ทั้งหมดใน README หัวข้อ «รอบที่ 11»

ดีพลอยรอบ 11: `dpl_DhYUEVEKHhi3yzjbVSAW7PmYVpTk` · READY/PROMOTED · `https://yuthaphop-round7.vercel.app/` · พิน `0001ed14a6bc737d78b212a146ef06c082ebd30b` (คอมมิตพิน `8a5f832`) · jsDelivr 972 ชังก์ · 4 พอร์ตพรีวิว 200
