# ยุทธ์ · วู่เซี่ย — โลกเปิดยุทธภพ

เกม 3D โลกเปิดแนวกำลังภายใน บน HTML5 / WebGL2 **เล่นได้ทันทีจากไฟล์เดียว `index.html`**
ขุนเขา สายน้ำ บ้านเรือน ผู้คน ต้นไม้ เมฆหมอก อนุภาค เสียง และไอคอนทุกตัวสร้างจากโค้ดล้วน
ไม่มีภาพ เสียง ฟอนต์ หรือโมเดลจากภายนอก และไม่ใช้อีโมจิเป็นไอคอน ทุกข้อความในเกมเป็นภาษาไทย

## เล่น (กดลิงก์แล้วเล่นได้ทันที)
**https://yuthaphop-round7.vercel.app/** — หรือ https://yuthaphop-round7.vercel.app/game.html
(ดีพลอยจาก Vercel โปรเจกต์ `yuthaphop-round7` deployment `dpl_G2ee8hCjd3DbpkdzvxtAh9fvE8cx` ตรวจแล้ว READY/PROMOTED
โหลดเดอร์ `tools/vercel-loader.html` แสดงหน้า «กำลังเปิดยุทธภพ…» ทันที แล้วโหลด `game.html`
จาก CDN ที่ตรึงคอมมิต `9bcd549` พร้อม `cache:'reload'`; มี timeout 9s, ลิงก์สำรอง (สาขา / GitHub)
และ watchdog 18s ที่เดินทางไป CDN ตรง ๆ หาก `document.write` ถูกข้าม → ไม่มีจอดำอีกต่อไป

เปิด `index.html` ด้วยเบราว์เซอร์ที่รองรับ WebGL2 (Chrome / Edge / Firefox รุ่นใหม่)
หรือวางบนเซิร์ฟเวอร์ไฟล์นิ่ง **ไม่มีหน้าเริ่มเกม / ไม่ต้องกดปุ่มใด ๆ** จะเข้าสู่โลกทันทีหลัง
หน้าโหลดสั้น ๆ (สร้างภูมิประเทศด้วยโค้ด) เสียงจะเริ่มทำงานหลังคลิกหรือกดปุ่มครั้งแรก
ตามกฎ autoplay ของเบราว์เซอร์

## ปุ่มควบคุม
| ปุ่ม | การกระทำ |
| --- | --- |
| W A S D / จอยสติ๊ก | เดิน (ถอย/ sideways) · **ดันไปข้างหน้า = วิ่งทันที** (ไม่มีปุ่มวิ่ง) |
| เมาส์ | มองรอบ (คลิกภาพเพื่อล็อกเคอร์เซอร์) |
| คลิกซ้าย / F | คอมโบสามชั้น |
| คลิกขวา / R | ฟันหนัก |
| Space | กระโดด (ได้สองชั้น) |
| Ctrl / Alt | หลบเร็ว |
| E | คุย / เปิดหีบ |
| 1 2 3 4 | คลื่นดาบ / ก้าวลม / ฝ่ามือเขย่าภู / ลมหายใจใน |
| แถบเปลี่ยนอาวุธ (จอสัมผัส) | สลับดาบเหล็ก / ดาบหยกเขียว / ดาบขับลม / ดาวตก |
| K / J / M / O | วิชา / ภารกิจ / แผนที่ / ร้านค้า (รอบ 10: ไม่มีปุ่มกระเป๋า / ไม่มี Tab) |
| Esc | หยุดชั่วคราว / ปิดหน้าต่าง (เมนูมี «เริ่มใหม่» แทนปุ่มกลับหน้าหลัก) |
| H | ซ่อนหน้าจอ |

## ห้าขั้นของการปรับปรุง (แก้ทีละขั้น)
| ขั้น | สิ่งที่ทำ |
| --- | --- |
| 1 รูปทรง | FBM ดันจุดยอดหิน/พื้นดิน, FBM bump และไตรแพลนาร์ในเชเดอร์, พื้นผิวเปลือกสน 2048² จากพรีเซต Mapsynth |
| 2 แสง | เงา PCF 4 tap, กระจายแสงใต้ผิว (SSS) สำหรับใบไม้ กลีบดอก เส้นผม/ขน, รายละเอียดพื้นผิวตามคุณภาพภาพ |
| 3 น้ำ | เชเดอร์น้ำโดยเฉพาะ: คลื่นแกร์สต์เนอร์ 4 ชั้น, อนุพันธ์คลื่น, Fresnel, สะท้อนฉาก+ฟ้า, หักเหแสง, คอสติกและฟองคลื่น |
| 4 ต้นไม้ | อินสแตนซิง GPU ต่อชนิด/ช่วง LOD, LOD สามชั้น (2640 → 750 → 220 สามเหลี่ยม), คัดทิ้งนอกฉาก, ต้นไม้ 2600 / หญ้า 5200 |
| 5 แต่งภาพรวม | หมอกตามระยะ, ACES Filmic แบบเมทริกซ์สี + RRT/ODT, บลูม, วีเน็ต, เกรน |

## แพ็กเกจและสกิลที่ติดตั้ง
- `vendor/mapsynth/` — โค้ด Mapsynth (226 ไฟล์) + พรีเซต `pine_bark.preset`
- `skills/level-atmosphere/` — บรรยากาศฉาก 54 เทคนิค
- `skills/game-design-tokens/` — โทเคนออกแบบเกม
- `skills/gamedev/` — วนรอบพัฒนาเกม 8 ขั้น กรอบ 60 fps
- `skills/manifest.json` — รายการไฟล์ที่ตรวจสอบแล้ว 281 ไฟล์ / 0 ความล้มเหลว
- แพ็กทั้ง 4 ฝังเป็น manifest ในเกม (`window.__wuxia.SKILLS`) และแสดงในหน้าคู่มือ (H)

### พื้นผิวจากโค้ด
- `tools/make-textures.py` สร้างชุด PBR 2048² (`pine_bark.png`, normal, rough, disp) จากพรีเซต
  `engine=bark seed=7 size_m=2` แบบทำซ้ำได้และต่อกันสนิท + พื้นดินหิน FBM
- `tools/mapsynth_trace.py` จำลองวิธี `trace.rs`: อ่านสแกนพื้นหินแกรนิต 1 ตารางเมตรครั้งเดียว
  แล้วทิ้ง เก็บเพียงขอบของหินแต่ละก้อน (64 รัศมี), ท่า, ตาข่ายสี 12×12, ความขรุขระและเกรน
  → `assets/setts.trace` 25,119 ไบต์ จากสแกน 26,980,591 ไบต์ (อัตราส่วน 1074.1×, ต่ำกว่า 85 KB)

## ตรวจสอบ
```
node tools/build.mjs            # รวม 14 โมดูล + CSS + เชลล์ → index.html ไฟล์เดียว
node tools/check-shaders.mjs    # ตรวจ GLSL 10 โปรแกรม
node tools/headless.mjs         # JSDOM + จำลอง WebGL2: บูต, คอมแบต, ภารกิจ, แผง, เซฟ/โหลด, ซัก 60 fps
node tools/loader-smoke.mjs     # รันโหลดเดอร์ Vercel จริง 5 เส้นทาง กันจอดำ
node tools/preview.mjs map      # แผนที่ ASCII
node tools/verify-stages.mjs    # ตรวจ 5 ขั้นทีละขั้น + ถอดรหัส PNG + ฮาร์เนสจริง
```
ผลลัพธ์ล่าสุด: `shaders: 10 programs, 0 errors, 0 warnings`,
`=== errors: 0 / failed checks: 0 ===`, ผ่านทุกขั้น ไม่มีบั๊ก, ~60 fps

### รอบที่ 8 — จัดระเบียบ UI ตามภาพอ้างอิง + แก้โมเดลบ้าน + วิ่งอัตโนมัติ
จากภาพจอ Android Chrome และภาพอ้างอิง «where winds meet mobile» (5 เฟรม):
- **มินิแม็ปย้ายไปมุมซ้ายบน** (`.hud-minimap`) แถบพลังชีวิต/ชี่/กำลังกายย้ายลงด้านล่างกลางจอ (`.hud-vitals`)
  ให้บางลงตามภาพอ้างอิง; ปุ่มตี/วิชา 4 ปุ่ม/ปุ่ม dash จัดเป็นวงโค้งมุมขวาล่างแบบเดียวกับเกมอ้างอิง
  จอยสติ๊กอยู่ซ้ายล่าง และเพิ่ม **แถบเปลี่ยนอาวุธ** ข้างแถบพลัง (`equipWeapon()` สวมได้จริง)
  ขยับเฉพาะกลุ่มที่กำหนด: ไม่ย้ายปุ่มกระโดด/คุย/ตีหนัก/เหรียญ/ภารกิจ/พรอมต์ (รอบ 9–10 ลบปุ่มแผนที่ที่กดไม่ได้/กากบาท/ถุงผ้าออกแล้ว)
- **ไม่มีปุ่มวิ่ง**: ลบ `.hud-run`, `.t-run`, `.t-jog`, คีย์ `Q`/`Shift`/`C` และ `toggleRun/toggleJog`
  ดันจอยหรือ `W` ไปข้างหน้า → `p.runTime` ตั้งเป็นช่วง «พุ่งตัว» ทันที (10.4 หน่วย/วินาที, ท่า `run3`)
  ไม่มีการสะสมเวลา/ไม่มีชั้นรอ ถอยหลังหรือเดิน sideways ยังเป็นท่าเดินปกติ
- **แก้โมเดลบ้านลอย**: `MeshBuilder.roof()` เดิมเริ่มชายคาที่ `cy + 0.45*h + 0.9*upturn`
  ทำให้หลังคาทุกหลังลอยเหนือผนัง ~1.7 หน่วย เห็นเป็น «แผ่นสีเข้มลอยได้» บนท้องฟ้า
  ตอนนี้ `yAt = cy + h*(1-|2u-1|) + curl` (curl เฉพาะมุม) → ชายคาติดคานผนัง สันหลังคายังสูงเท่าเดิม
  ใช้กับบ้าน ประตูหมู่บ้าน โคม หีบ ศาล และเจดีย์ด้วย ตรวจด้วย `node tools/visual-audit.mjs`

### ไล่บั๊ก «เข้าเกมแล้วจอดำ» (รอบที่ 8 · โหลดเดอร์)
หลักฐานภาพจอ: ทั้งจอเป็นสี `#0b1113` (วัดพิกเซลจริง 11,16,19 ตั้งแต่ y=300 ถึง y=2200)
ไม่มี HUD ไม่มีหน้าโหลด ไม่มีข้อความ error → **ไม่ใช่บั๊ก WebGL/เชเดอร์/โมเดล** (ถ้า WebGL พัง
`bootGame` จะโชว์ «ต้องใช้เบราว์เซอร์ที่รองรับ WebGL2…» และถ้า JS เกมพังก็ยังมีหน้าโหลด «ยุทธ์»)
สาเหตุอยู่ที่ **โหลดเดอร์ Vercel → jsDelivr**: หน้า Vercel เป็นแค่ `<body style="background:#0b1113">`
+ `fetch()` 7.6 MB แล้ว `document.write()` ใน Promise ไม่มี UI ระหว่างโหลด ไม่มี timeout ไม่มีทางออก
เมื่อ CDN edge ของคอมมิตใหม่ยังเย็น / เครือข่ายมือถือค้าง / Chrome ข้าม `document.write()` จากบริบท
แบบอะซิงโครนัส ก็เหลือจอสีเดียวกับ body ตลอดไป
แก้ใน `tools/vercel-loader.html` 4 ชั้น: (1) หน้าโหลด + 3 ลิงก์สำรองแสดงทันที,
(2) `AbortController` timeout 9 วินาที + ตรวจ `html.length >= 100000` กันหน้า error ของ CDN,
(3) error/timeout → `location.replace()` ไปลิงก์ตรงให้ parser ของเบราว์เซอร์โหลดเอง (ไม่พึ่ง `document.write`),
(4) watchdog 18 วินาทีเช็ค `window.__wuxia` แล้วไป CDN ตรง (Window/timer ยังอยู่หลัง `document.open()`)
ทดสอบด้วย `node tools/loader-smoke.mjs` → 8 ข้อ ผ่านทุกข้อ ครบ 5 เส้นทาง
(สำเร็จ / fetch พัง / error page สั้น / fetch ค้าง / `document.write` ถูกข้าม) และ `verify-stages` เรียกใช้อยู่ใน pipeline

### ไล่บั๊ก «โมเดลตัวละครหายบนมือถือ» (รอบที่ 7)
จากภาพจอ Android Chrome เห็นภูมิประเทศ/บ้าน/HUD/ปุ่ม Q-C แต่ไม่เห็นซามูไร ไล่ตามสาย `renderFrame → gatherChars → drawCharacters` แล้วพบ:
- ข้อมูลโมเดล **ถูกต้องแล้ว**: 23 ชิ้น, instance `box=55 / blob=37 / cyl=89 / katana=hair=beard=haori=1`, เมทริกซ์ finite, ตำแหน่ง NDC กลางจอ, ระยะใกล้กว่า terrain (ผ่าน depth test) → ไม่ใช่บั๊ก mesh/คูล/กล้อง/ฟิสิกส์
- จุดผิดคือ **ฝั่งอัปโหลด instance ของ WebGL2 บนไดรเวอร์มือถือ**: `Mesh.upload()` เรียก `gl.bufferData` เพื่อขยาย `ibo` หลัง `vertexAttribPointer` ผูกไว้กับ VAO แล้ว (25 ครั้งต่อเฟรมแรก) + ใช้ `bufferSubData` แบบ 5 อาร์กิวเมนต์ → ANGLE/Adreno ทิ้งการผูก attrib ทำให้ `iM0..iM3` อ่านเป็นศูนย์และทั้ง batch หายไป เฉพาะ `static` (1 instance ไม่เคยขยายบัฟเฟอร์) จึงยังเห็นบ้าน/โคมฝังอยู่
- แก้ 3 ชั้น: (1) `bindInstanceAttribs()` ระบุ pointer+divisor ใหม่หลัง `bufferData` ทุกครั้ง, (2) เปลี่ยนเป็น `bufferSubData` 3 อาร์กิวเมนต์ + `subarray`, (3) เพิ่มโปรแกรม `solid` + `drawPlayerSolid()` วาดซามูไร 23 ชิ้นด้วย `uniform mat4` + `drawElements` (ไม่พึ่ง instancing เลย) ทั้ง pass หลักและ pass สะท้อนน้ำ
- ตรวจซ้ำใน `tools/headless.mjs`: 23 parts / 138 solid draws / 25 reallocs / 420 rebinds, 0 errors 0 failed checks

### ตรวจสอบและแก้บั๊กจอดำ (audit → fix)
เรียงตามความรุนแรง:
1. **เปิดแล้วจอดำ** — `Renderer.post()` เรียก `applyCommon(p)` ก่อน `p.use()` ทำให้ `gl.uniform*`
   ถูกส่งตอนโปรแกรม `blur` ยังผูกอยู่ → GL_INVALID_OPERATION, `uExposure`/`uTint` คง 0 → จอ 3D ดำ
   แก้ด้วย `this.progs.composite.use()` ก่อน `applyCommon`; เพิ่ม mock WebGL ที่จำลองกฎนี้ในฮาร์เนส
   (โค้ดเก่าทำให้เกิด INVALID_OPERATION 3,750 ครั้ง/รัน, โค้ดใหม่ 0 ครั้ง)
2. **กันจอดำบนมือถือ** — `makeTarget()` ตรวจ `checkFramebufferStatus` และถอยไป RGBA8;
   `bootGame` จัดการ `webglcontextlost` / `webglcontextrestored`
3. **ตรรกะ** — คลื่นดาบ (`friendly`) เคยชนผู้เล่นเองได้; เซฟเสียทำให้ HP ติดลบ/NaN และ cap เลเวลหาย;
   คูลดาวน์ค้างหลังโหลด/คืนชีพ → แก้ใน `updateProjectiles`, `Game.load`, `Game.respawn`
4. **UI** — ยกเลิก toast ชื่อวิชากลางจอ (`UI.toast` kind `skill`), ย่อ `.portrait-seal` ให้ข้อความไทยไม่ล้นกรอบ
5. **ลิงก์/ดาวน์โหลด** — `tools/serve-download.py` เสิร์ฟไฟล์เดียวกันแบบ `Content-Disposition: attachment`

### การแก้บั๊ก «กดเริ่มเกมไม่ได้»
ลบหน้าเริ่มเกมออกทั้งหมด (DOM, ปุ่ม, CSS ที่ตกค้าง) และตั้ง `state.started = true` ตั้งแต่บูต
อีกทั้งแก้ `pointer-events`: เดิมกฎ `#ui button, #ui .screen, #ui .panel, #ui .dialogue`
ทำให้หน้าจอ/แผง/บทสนทนาที่ซ่อนอยู่ยังรับคลิกและบังทั้งจอ ตอนนี้เฉพาะ `.screen.on`,
`.panel-wrap.on`, `.dialogue.on` และช่องวิชาใน HUD เท่านั้นที่รับคลิก (คุณสมบัติสืบทอด)


## ปรับปรุงรอบที่ 4 (โหลดครบ / ปุ่มมือถือ / แสงกลางวัน / กราฟิก 3 อย่าง)

- **โหลดครบทุกเฟรม**: แบตช์ตัวละคร/ไอเทม (`box`, `blob`, `cyl`, `sword`) อัปโหลด VBO ใน pass หลักเอง ไม่รอ shadow pass; แผนที่ใหญ่มีทางสำรองเมื่อ `createImageData` ใช้ไม่ได้; เอฟเฟกต์คาสต์สกิล (`PK.QI` + `slash` + `camera.kick`) ทำงานกับทุกวิชา
- **ปุ่มมือถือแบบ MOBA**: ปุ่มตีอยู่ซ้ายล่างพร้อมสกิล 4 ปุ่มเรียงเป็นครึ่งวงกลมล้อมรอบ (มุม -78°, -26°, 26°, 78°), จอยสติ๊ก, ปุ่มกระโดด/หลบ/พูดคุย/ตีหนัก/แผนที่/ถุง; เฉพาะ `pointer:coarse` และลบข้อความสอนเล่นด้านล่าง (`hud-hint`) ออก
- **กลางวัน**: เริ่ม `time=11.0`, ambient/fog สว่างขึ้น, `uExposure=1.38`, vignette อ่อนลง, ดวงอาทิตย์ `pow(sun,2400.0)*3.4`, shadow map 2048, fog density ลดลง
- **1. PBR Textures**: `assets/pbr_512.png` = normal (RGB) + roughness (A) ฝังเป็น base64 ใน `TEX.pbr` หน่วย texture 6; เชเดอร์ `pbrSpec()`/`triplanarPBR()` ใช้ GGX-ish specular บนตัวละคร อาคาร และพื้น
- **2. Planar reflections**: `Renderer.planarReflection()` วาดฉาก mirrored (`y' = 2*WATER_LEVEL - y`) ลง `reflect` target ที่ 1/4 ความละเอียด; เชเดอร์น้ำ mix กับ `uReflectTex`
- **3. Emissive bloom**: วัตถุเรืองแสง `*1.9`, พาร์ติเคิล `*1.10+glow*0.95`, bloom threshold `0.62`, `uBloomAmt=0.95`
- **ไฟล์เดียว**: `game.html` = `index.html` (CSS/JS/PNG/PBR ฝังในตัว ไม่มีลิงก์ภายนอก); ดาวน์โหลดผ่าน `python3 tools/serve-download.py 8081` ที่ `/game.html`


## ตรวจโค้ดแบบทุกบรรทัด (รอบที่ 5): สาเหตุจริงของ «โมเดล / เอฟเฟกต์ / map ไม่โหลด» + ภาพมืด

### ต้นตออันดับ 1 — ทิศทางการวาด (winding) กลับด้าน 94% ของโลก
`MeshBuilder` สร้าง `cyl`, `roof`, `ribbon`, `terrain`, `water`, `far` ด้วยลำดับดัชนีที่ให้
normal เรขาคณิต `(b-a)×(c-a)` ชี้สวนทางกับ `aNormal` ที่แต่งไว้ ขณะที่ `30_gl.js`
ตั้ง `frontFace(CCW)` + `cullFace(BACK)` → GPU คูลหน้าที่ควรเห็นทิ้งเงียบ ๆ
วัดจากโค้ดจริงด้วย `node tools/visual-audit.mjs`:

| mesh | ก่อนแก้ (กลับด้าน/ทั้งหมด) | หลังแก้ |
|---|---|---|
| terrain | 108578 / 108578 | 0 |
| water | 20000 / 20000 | 0 |
| far | 1024 / 1024 | 0 |
| static (บ้าน/ถนน/ประตู) | 10560 / 18864 | 0 |
| trees / cyl / lantern / chest | 280 / 32 / 104 / 36 กลับด้าน | 0 |
| **รวม** | **141700 / 150784 = 94.0%** | **2 / 150784 = 0.001%** (รูปหินจิ๋วที่ FBM บิด) |

นี่คือคำตอบเดียวของอาการทั้งสาม: พื้นที่/แผนที่ = terrain ถูกคูล, โมเดลตัวละคร =
ขา/แขน/ลำตัว `cyl` ถูกคูล, เอฟเฟกต์สกิล = มองไม่เห็นเพราะฉากหน้า (`sky` ที่วาดโดยไม่คูล +
กล่องบ้าน + ก้อน blob) ทับอยู่และไม่มี depth จาก terrain; ในภาพจริงจึงเห็นเพียงพื้นสีเทาเรียบ
และรูปทรงเหลี่ยมใหญ่ ๆ แทนหมู่บ้าน

**แก้**: `MeshBuilder.build()` ทำ canonical winding ทีเดียวทุก mesh — ตรวจ dot ระหว่าง normal
เรขาคณิตกับ `aNormal` แล้วสลับดัชนีเมื่อติดลบ; ข้ามคู่สามเหลี่ยมที่ตั้งใจทำสองด้าน
(ใบหญ้า ปีกนก) ด้วยการนับ key ของดัชนีที่เรียงแล้ว; `sword()` ใส่ normal รัศมีของใบดาบ
`30_gl.js` ปิดการคูลใน shadow pass เพื่อให้เงามาจากทุกด้าน (เดิม `cullFace(FRONT)` พึ่งพา
ทิศทางที่ผิดอยู่)

### ต้นตออันดับ 2 — ไม่มี sRGB OETF หลัง ACES
`composite.frag` ทำ `acesFilmic()` แล้วส่งค่าออกจอเลย ทั้งที่ค่าจาก ACES เป็น linear
display-referred → สีที่แต่งไว้ถูกบีบให้มืด/เทา (จำลองค่าจริง: ผนังถูกแดด 0.591,
ท้องฟ้า 0.560, เงา 0.178) เพิ่ม `pow(c, 1/2.2)` + `uExposure 1.62` + แดด 1.42 ต่อ
แอมเบียนต์ 0.34 + จานดวงอาทิตย์ `smoothstep` + ฮาโล 3 ชั้น + บลูม 1.08
ผลจำลองใหม่: ผนัง 0.792 / ท้องฟ้า 0.772 / เงา 0.458 / ดวงอาทิตย์ 0.989 → คอนทราสต์ 0.334

### ต้นตออันดับ 3 — pass และปุ่มที่ยังไม่สมบูรณ์
- `reflect` FBO ไม่มี depth attachment แต่ `planarReflection()`  Clear/Cull สงสัย depth → เพิ่ม `{depth:true}` และให้ `makeTarget` ถอยกลับเป็น RGBA8/ไม่มี depth เมื่อ FBO ไม่สมบูรณ์; `makeShadow` เองก็มีทางสำรอง DEPTH_COMPONENT16
- เชเดอร์น้ำให้ `uReflectTex` น้ำหนัก 0.90 แทนการเดาจากฉากก็อปปี้
- ปุ่มสกิลมือถือ: ตัวกรองกัน event ซ้ำเดิมบล็อกทุกปุ่มภายใน 90 ms → แก้เป็นรายปุ่ม; เพิ่ม `Game.bufferSkill()` (0.9 วินาที) + อนุภาคชี่ทันที เมื่อกดสกิลระหว่างแอนิเมชันตี (`canAct()` เป็นเท็จ) จะไม่เงียบอีกต่อไป
- `UI.drawBigMap` ลดจำนวนจุดสุ่ม 129,600 → 57,600 และมี fallback เมื่อไม่มี `createImageData`
- `tools/build.mjs` เขียน `game.html` พร้อม `index.html` เสมอ (ไม่มีทางคลาดเคลื่อน)
- `tools/headless.mjs` จำลองสถานะ FBO/cull/program และใช้ PRNG คงที่; `tools/visual-audit.mjs` ตรวจ winding + โทนแมป + โครงสร้าง pass แบบตัวเลข


## รอบที่ 6 — แคนยอนชั่วโมงทอง (แก้ภาพจริงจากภาพถ่ายหน้าจอ 08:13 + ใช้ทรัพยากรดีที่สุดทั้งหมด)

### สาเหตุของ «โมเดลหาย / เงาบัคสร้างขึ้นมาเอง» ที่เหลือจากรอบที่ 5
| จุด | สาเหตุที่ตรวจพบ | การแก้ |
|---|---|---|
| `Renderer.shadowPass()` | รอบที่ 5 ใช้ `gl.disable(CULL_FACE)` เพื่อให้เงามาจากทุกด้าน แต่ pass หลักยัง `cullFace(BACK)` → ด้านหลังของหญ้า/หลังคา/โคมลอยที่ **ถูกคูลจนมองไม่เห็น** ยังไปลง depth map เกิดเป็นก้อนเงาดำลอยเกลื่อนพื้น (ตรงกับภาพถ่าย) | กลับมา `enable(CULL_FACE)` + `cullFace(BACK)` ให้ตรง pass หลัก และตัด `lanterns`/`sword` ออกจาก `SHADOW_BATCHES` |
| `shadowAt()` | ออฟเซ็ต PCF คงที่ 0.0018 ไม่สัมพันธ์กับ texel ของ shadow map, bias ไม่มี normal-offset → ขอบเงาเป็นขั้นบันได + acne | 9-tap PCF ตาม `textureSize(uShadowMap,0)`, normal-offset `0.085`, slope-scaled bias, เงาจางตามระยะ และไม่ดำสนิท (`mix(0.34,1.0,s)`) |
| ตัวละคร | กระดูกที่สเกลไม่สม่ำเสมอ + การคูลด้านหลัง ทำให้บางส่วนของโมเดลหายไป ขณะที่เงายังอยู่ (เพราะ shadow pass ไม่คูล) | `Renderer.drawCharacters()` วาดแบบสองด้าน (`disable(CULL_FACE)`) และอัปโหลด VBO เองทุกเฟรม ไม่พึ่ง shadow pass |
| ความละเอียด | terrain `step=6` (108,578 tris), DPR 1.00, reflect 1/4 จอ, big map 720² | `buildWorldData(2)` → 245,000 tris, DPR 1.15 (พรีเซตสูง 1.50), shadow 2048→4096, reflect 1/2 จอ, refract 3/4 จอ, big map 1080² พร้อมแคช |

### 6 ฟีเจอร์ที่เพิ่ม
1. **High-poly modeling** — `buildCliffCubeMesh(14)` 2,352 tris/ก้อน (ผิว FBM ทุก face), 54 ก้อนล้อมแคนยอน; `buildDroneMesh()` 1,228 tris พร้อม 4 ใบพัดและตาแดง HDR; `buildRifleMesh()` 216 tris สลักหลังผู้เล่น + วางที่เตาหลอม; แผ่นหินจาก `setts.trace`
2. **Layered materials** — atlas 2048² (4 quadrant × 1024²) จากพรีเซตจริง `pine_bark`, `rock_face`, `coast_sand_01`, `worn_asphalt`; `layeredAtlas()` ซ้อนรอยแตกหิน/ริ้วทรายหลายความถี่ + normal/roughness จาก `atlas_pbr_2048.png`
3. **Golden hour** — `time=17.15`, `uGolden=0.92`, แดด `[1.57,1.00,0.60]` / ท้องฟ้าและหมอกส้ม / เกรดภาพอุ่น แต่ยังสว่างจัด (exposure 1.62)
4. **Volumetric dust** — `uDust`, `uFogHeight`, `volumetricVeil()` + เกลียวฝุ่นใน composite: ทุกอย่างจมหาย เหลือตาแดงโดรนที่เป็น HDR (`vCol.r=3.6`) รอดผ่าน bloom
5. **Edge wear** — quadrant 3 สีลอกเห็นเนื้อโลหะ + `wear` ตามความโค้งขอบ/เสียงรบกวน FBM
6. **Particles** — `PK.FIRE`, `PK.SPARK`, `PK.DEBRIS`, `PK.EMBER` (pool 5,200): ไฟคบเพลิง, ประกายเตา, เศษหินปลิวและถ่านไฟในพายุฝุ่น

### ทรัพยากรชุดดีที่สุดที่ถูกนำมาใช้จริง
- `tools/visual-audit.mjs`, `headless.mjs`, `verify-stages.mjs`, `check-shaders.mjs`, `dist/core.mjs`, `preview.mjs` — เพิ่มข้อตรวจรอบที่ 6 ทุกข้อ
- `vendor/mapsynth` 120 พรีเซต → `MAPSYNTH_PRESETS` ฝังใน `06_skillpacks.js` และใช้กำหนดขนาด/โทนหน้าผา; 4 พรีเซตสร้าง atlas จริงด้วย `tools/make-atlas.py`
- `assets/setts.trace` (115 ก้อน / 25,119 ไบต์จากสแกน 4k) → `tools/make-trace-js.py` → `07_trace.js` → แผ่นทางปูจริง
- `skills/level-atmosphere` 54 เทคนิค → `ATMOS` (เทคนิค 18 หมอกต่ำ, 19 ฝุ่นในอากาศ, 16 เงาตรงตัวการ, 17 นาฬิกาแสงเดียว)
- `uFogHeight` (เดิม common:1 shader:0) ถูกใช้จริงในเชเดอร์; `tools/build.mjs` inject atlas/atmos/presets; `game.html` ยังเป็นไฟล์เดียว ไม่มีลิงก์ภายนอก

คำสั่งตรวจ: `node tools/check-shaders.mjs` · `node tools/visual-audit.mjs` ·
`timeout 400 node tools/headless.mjs` · `timeout 600 node tools/verify-stages.mjs`


## รอบที่ 9 — กล้องบุคคลที่ 3 แบบ Roblox · ฟิสิกส์บ้าน · ไอคอน · ติดตั้ง 3 repo ครบ · เอฟเฟกต์ AAA

### 1) กล้องลากจอแล้วผิดปกติ → กล้องบุคคลที่ 3 แบบ Roblox + ปุ่มล็อก/ค้างสั้น
- `Camera` เขียนใหม่ให้มี `yawT/pitchT` (เป้าหมาย) + `damp()` ตามเฟรม, `addDrag()` มีเดดโซน 1.5px, จำกัดความไว `LOOK_SENS=0.0032` และตัด delta `clamp(±0.22/±0.16)` ต่อเฟรม → ไม่กระตุก ไม่หมุนพลิกเมื่อลากจอ
- ไม่ขอ pointer lock อัตโนมัติตอนคลิกตีอีกต่อไป (ต้นเหตุกล้องพริ้ว); คลิกซ้าย = ตี, คลิกขวา/ลาก = มอง, `KeyL` สลับล็อก, `KeyV` ค้างสั้น
- กลุ่มปุ่ม `.cam-group` (`camFree`/`camLock`/`camHold`) ให้ «ล็อกมุมกล้อง» แบบ shift-lock (ตัวละครหันตามกล้อง) และ «ค้างสั้น · นิ่ง» ที่ตรึง `smooth`/`target` ไว้ 1.8 วินาทีและปิด shake เหมือน Roblox
- `Camera.collideAt()` ใช้ `GamePhysics.nearby()` → กล้องชนบ้าน/ต้นไม้จริง ไม่ทะลุวัตถุ

### 2) บ้านลอยขึ้นฟ้า / ฟิสิกส์แปลก ๆ → ฐานหิน + พื้น + ผนังชนได้
- เดิม `y: terrainY(x,z)` ใช้ความสูงแค่ **จุดศูนย์กลาง** บนพื้นที่ลาดชัน (มุมต่างกันถึง 8.85 หน่วย) → บ้านลอย
- `houseFoundation()` สุ่มตัวอย่างพื้นใต้ฐานหมุนทั้ง 18 จุด, `h.y = high+0.20`, `h.floor = high+0.45`, `h.plinth = high-low+0.50`; `25_layout.js` วาดฐานหินยืดลงถึงจุดต่ำสุดของพื้นจริง
- `worldGround()` ให้ `GamePhysics.terrain` คืนพื้นฐานหินเมื่ออยู่ในรูปสี่เหลี่ยมหมุนของบ้าน; `houseColliders()` สร้างผนัง 277 ทรงกระบอก (เว้นช่องประตู) → แรงโน้มถ่วง/ชน/raycast ทำงานกับบ้านเหมือนวัตถุจริง

### 3) สีไอคอนตามภาพอ้างอิง + ลบไอคอนเกิน (แขน/ถุงผ้าถูกยกเลิกในรอบที่ 10)
- ไอคอน/ปุ่มเปลี่ยนเป็นสีขาวงาช้าง `#f2ecdd` บนวงกลมโปร่งแสงเข้มตาม Where Winds Meet, ขอบโฟกัสและปุ่มตีใช้ทอง `#e6c98c`; ลบ **ปุ่มแผนที่ที่กดไม่ได้** (`data-act="map"`, `.t-map`) และกากบาท `.crosshair` (แผนที่ยังเปิดได้จากแถบ panel/KeyM)
- รอบ 9 เคยเพิ่ม `.arm-bag`/`.arm-core` (ถุงผ้า) แต่ **รอบ 10 ผู้ใช้สั่งลบออกทั้งหมด**: ตอนนี้ไม่มีปุ่มกระเป๋า/แขนผ่ากลาง/แท็บ `inv`/คีย์ `Tab`; สูตร `ui.modalOpen` ของ GDT ยังใช้กับแผงอื่น

### 4) ติดตั้ง 3 GitHub repo **ครบทุกไฟล์** และทำให้เกมใช้ได้จริง
| repo | HEAD | ไฟล์ |
|---|---|---|
| `Imeamangryang/GameDesignTokens` (ลิงก์ซ้ำ + `?fbclid` คือ repo เดียวกัน ลงเพิ่มเป็นแพ็กเดียวกัน) | `9eb9d7c760c5e68c6fde601907bd88e66d0d6712` | 390 |
| `xirtus/mapsynth` | `4b2b4022cc9e6c66f907776ca4c65d90fd8e9e4d` | 370 |
| `LordRasier/level-atmosphere` | `13ef046f72f5b0695f7e3c80d60dc41c31707658` | 40 |
| **รวม** | | **800** |

`node tools/install-upstream.mjs --clone` โคลน → คัดลอกทุกไฟล์ที่ git ติดตาม → เขียน `tools/upstream-manifest.json` (path, size, SHA-256, git blob SHA-1); `node tools/install-upstream.mjs` ตรวจ **800/800 ไบต์ตรงกิตบลอบ · หาย 0 · เปลี่ยน 0 · เกิน 0** (`eolNormalized` บันทึก CRLF ของ `.bat` ตาม `.gitattributes`)
`tools/build.mjs` ฝังดัชนี 800 ทาง + โทเคน OKLCH→sRGB (24 สี + ขนาด/ระยะเวลา → CSS vars), 20 สูตร, 3 compound, 5 ergonomics ลง `07_upstream.js`; `applyDesignTokens(document)` เรียกตอนบูต และ `__wuxia.UPSTREAM_API` ให้ `has()/file()/files()/summary()/token()/recipe()` ใช้ได้ในเกมจริง

### 5) 9 เทคนิคเรนเดอร์ + แสงเงาเอฟเฟกต์ AAA
`RENDER_TECHNIQUES` ผูกชื่อเทคนิคกับโค้ดที่รันจริง: Procedural geometry (`buildWorldData`), PBR textures (`triplanarPBR`, `uAtlasPBR`), **Atmospheric scattering** (`SCATTER_UTIL/atmosphericScattering` Rayleigh+Mie), **Volumetric clouds** (`volumetricClouds` 4 ชั้น March), **GPU particles** (flutter ใน `part.vert`/PBatch), **Color grading** (`gradeColor` lift/gamma/gain + ACES), Planar reflections (`planarReflection`), **Volumetric light** (`godRays` radial march + `uSunScreen` จาก VP), Emissive bloom (`post()` threshold 1.05)
คงสเปกเดิมครบ: หน้าผา/โดรน/ปืน high-poly, รอยแตกหิน + ริ้วทราย + สีลอกเห็นโลหะ, แคนยอนชั่วโมงทองส้ม, พายุฝุ่นเชิงปริมาตรที่ตาแดงโดรนรอดผ่าน bloom, ไฟ/ประกาย/เศษหินปลิว, เงา PCF 9-tap และ SSS/SSS hair; โหลดเดอร์กันจอดำและเลย์เอาต์ HUD รอบ 7–8 ไม่เปลี่ยน

ดีพลอยรอบที่ 9: `dpl_C3aaRXHuaCQco373DRyNrjZn55dV` (READY/PROMOTED · alias `https://yuthaphop-round7.vercel.app/`) โหลดเดอร์ตรึง SHA `9bcd549483b5c4c8bf0752e40dba9ef22c53b7df` ซึ่งเป็นคอมมิตเกมรอบ 9; ตรวจจากภายนอกแล้วเจอ «กล้องตามตัว» ใน DOM

คำสั่งตรวจเพิ่ม: `node tools/install-upstream.mjs` · `node tools/build.mjs` · `node tools/check-shaders.mjs` · `node tools/visual-audit.mjs` · `node tools/headless.mjs` · `node tools/verify-stages.mjs` (รันโหลดเดอร์/เอนจิน/เอดิเตอร์/audit ทุกชุดด้วย)


## รอบที่ 10 — ลบปุ่มกระเป๋า · วิจัยชีวกลศาสตร์ · โมเดล/แอนิเมชันซามูไรแบบ IK/FK

### 1) ลบปุ่มกระเป๋าออกจากเกมทั้งหมด (เลื่อนพัฒนาคลังของไปอนาคต)
- ลบ `.arm-bag`/`.arm-half`/`.arm-core`/`.arm-shine`, ไอคอน `bag`, แท็บ `inv`, `renderInv()`, `.inv-tokens`/`.inv-tip`, คีย์ `Tab`, ตัวจัดการ `data-act="inv"` และ CSS ที่เกี่ยวข้องออกจาก `60_ui.js`/`style.css`/`80_main.js`
- ภาพอ้างอิงโมเดลซามูไร 5 ไฟล์ **ไม่ถูกลบ**: คัดลอกเป็น `assets/references/samurai-01.jpg` … `samurai-04.jpg` (+ `samurai-02-duplicate.jpg`) ใช้กำหนดสัดส่วน ผมยาว เครา ฮาโอริเข้ม ฮากามะ ดาบคาตานะที่เอว ของ `SAMURAI_PARTS` 23 ชิ้น

### 2) ติดตั้งลิงก์ GitHub ตามวิธีทางการ + วิธีก่อนวางท่า
- `https://github.com/andrewtdiz/anime-pilot` (ลิงก์ที่พิมพ์ `anime-pilo` ในคำขอเป็นชื่อใกล้เคียง; repo จริงชื่อ `anime-pilot`) โคลนและคัดลอก **ครบ 80 ไฟล์** ไป `vendor/anime-pilot/` รวม `.claude/skills/anime-character-in-code/SKILL.md` + references 5 ไฟล์ + `scripts/compare.py`, ตาราง `models/gaits.ts` 6 จังหวะ, `models/gait.ts`, ภาพ docs/prompt และ texture ทั้งหมด; `tools/build.mjs` ฝังดัชนี 80 ทาง + ตาราง 6 จังหวะเป็น `ANIME_PILOT` ที่ `window.__wuxia` ใช้ได้จริง
- `skill-smith/character-locomotion-setup` ติดตั้งครบ 11 ไฟล์ใน `skills/` (SKILL.md, `references/biomechanics-defaults.md`, `scripts/check_locomotion.py`, ตัวอย่าง/เทสต์) → สกิลแพ็กที่ 5 ในเกม (`packs=5 files=291`)
- **Clay Engine**: หน้า `https://clayengine.com` ปุ่ม Install Launcher → `https://clayengine.com/download/launcher/linux-x64`; เอกสารทางการให้แตก archive, link `clay` เข้า PATH, `clay --version`, `clay run` (`clay.json` ของ anime-pilot ใช้ Clay 0.5.8) `tools/install-clay-engine.mjs` ทำตามนี้เป๊ะ แต่ sandbox อนุญาตเฉพาะโดเมน GitHub/npm/PyPI → ดาวน์โหลดไบนารีไม่สำเร็จ (ต้อง sign in + ใส่ archive เองผ่าน `CLAY_LAUNCHER_ARCHIVE`); จึงไม่มีไบนารี Clay ในเครื่อง แต่โปรเจกต์ สกิล และตารางจังหวะของมันถูกนำมาใช้ในเอนจินของเกมครบ
- วิจัย **ก่อน** วางท่า: บันทึกค่าจริงใน `docs/locomotion-biomechanics.md` (stance 60–62 %, swing 38–40 %, running flight + cadence 160–190, ความเร็ว = cadence×stride/120, การหมุนเชิงกราน 4–8° และอกสวนทาง, ขีดจำกัด AAOS/AMA ทุกข้อต่อ) พร้อมแหล่งอ้างอิง

### 3) ตารางจังหวะ + ขีดจำกัดข้อต่อ
| gait | cadence | cycle | stride | speed | เอียงลำตัว | stance |
|---|---|---|---|---|---|---|
| walk | 112 ก้าว/นาที | 1.071 s | 1.30 m | 1.21 m/s | 3° | 60 % |
| jog | 160 | 0.750 | 2.10 | 2.80 | 8° | 34 % |
| run | 180 | 0.667 | 3.00 | 4.50 | 12° | 28 % |
| sprint | 240 | 0.500 | 4.20 | 8.40 | 17° | 16 % |

`JOINT_LIMITS` มี wrist deviation −20…30, wrist flexion −70…80, wrist rotation ±90, elbow flexion 0…150, shoulder −60…180, hip −30…125, knee 0…150, ankle −50…20, spine ±45, neck ±80 องศา (1 หน่วยเกม = 3.6 m ชีวกลศาสตร์)

### 4) ท่าที่สร้างจริง (`src/js/08_locomotion.js`, pure)
- **เท้าเหยียบ = IK**: `stanceChain()` แก้ 2 ท่อน 3 มิติด้วย law-of-cosines จากตำแหน่งสะโพกจริง (รวม rotation เชิงกราน) ไปส้นเท้าที่ล็อกไว้; ใช้ `legChain()` แปลงเมทริกซ์สัมบูรณ์เป็น Euler ของ `m4compose` ทุกแกน → ท่าที่ส่งเข้า `Character.poseSet()` ตรงกับ `computeBones()` ทุกไบต์
- **ขาลอย/แกว่ง = FK นำด้วยสะโพก**: `swingChain()` ใช้ Hermite `bow()` รับมุม+ความเร็วจาก IK ตอน toe-off/heel-strike (จำกัดความเร็วกันแกว่งเกิน), บวก `sin²(πu)` สำหรับยกเข่า, แล้วคำนวณตำแหน่งเท้าจาก FK; ไม่มีการบังคับตำแหน่งเท้าก่อนแก้ IK
- **เชิงกราน↔อกสวนrotation** (`pelvisYaw` vs `torsoYaw`), **ศีรษะทรงตัว** หักล้าง lean รวม 85–92 %, **ไหล่→ข้อศอก→ข้อมือ** หน่วง 0 / 0.06 / 0.12 วัฏจักร (≈2 เฟรมต่อชั้น), ฝั่งขวาช้ากว่า/นุ่มกว่า 7 %, สปริงผม/ฮาโอริ/ดาบคาตานะ
- **distance matching**: `LocomotionController.advance()` เลื่อน phase ด้วย `ระยะทางจริง / (stride × 3.6)` ไม่ใช่ `dt` → เท้าเหยียบไม่ลื่นแม้เร่ง/เบา/หยุด; `p.speedActual` มาจาก `GamePhysics` และ `window.__wuxia.LOCOMOTION_API` เปิด `summary/gait/gaitForSpeed/pose/clip/limits/controller`

### 5) ตรวจตัวเองด้วยตัวเลข (ไม่ใช่ดูด้วยตา)
`node tools/locomotion-audit.mjs` ส่งออกคลิป JSON 4 จังหวะไป `tests/clips/` แล้วรัน `check_locomotion.py` ของสกิลจริง: `joint_limits`, `foot_sliding`, `joint_snapping`, `duplicate_end_frame`, `loop_continuity` **ผ่าน 5/5 ทุกจังหวะ**; เพิ่มการตรวจกระดูกเท้าจริงเทียบตำแหน่ง IK/FK (คลาดเคลื่อน <1e-6 m = **100 %**), IK เอื้อมถึงทุกเฟรม, เท้าไม่ทะลุพื้น, ลูป C¹, counter-rotation, ศีรษะ/แขนหน่วงเป็นชั้น
`tools/headless.mjs` ตรวจ DOM ไม่มี `arm-bag`/`arm-core`/`data-act="inv"`/`inv-tokens`/แท็บ inv, `Tab` ไม่เปิดแผง, 80 ไฟล์ anime-pilot + 6 จังหวะ, `LOCOMOTION_API`, และ controller ขยับตามระยะทาง; `tools/visual-audit.mjs` + `tools/verify-stages.mjs` ตรวจซ้ำทุกชั้น

คำสั่งตรวจเพิ่มรอบ 10: `node tools/install-clay-engine.mjs` (ต้องมี archive ทางการ) · `node tools/locomotion-audit.mjs` · `python3 skills/character-locomotion-setup/scripts/check_locomotion.py tests/clips/walk.json`


### 6) ส่งมอบรอบที่ 10
- คอมมิตโค้ด `34eef5d874343a1b66c7fb18e9c61b158b3ff4a0` · โหลดเดอร์/พิน `1e1dda2` บน `arena/e13e410a-hh` (PR #1 ยังเปิด)
- ดีพลอย `dpl_C5YqijXnLxiLag3xjPFLLbkzWbEb` READY/PROMOTED · alias `https://yuthaphop-round7.vercel.app/` · `aliasAssigned=true` · timeToReady 3,107 ms
- ตรวจจากภายนอก: หน้า alias แสดง «กล้องตามตัว» และแท็บ วิชา/ภารกิจ/แผนที่/ร้านค้า/ตั้งค่า/คู่มือ **ไม่มี «ถุงผ้า» อีกต่อไป** (เทียบรอบ 9 ที่ยังมีถุงผ้า)
- โหลดเดอร์ตรึง SHA `34eef5d874343a1b66c7fb18e9c61b158b3ff4a0`; jsDelivr ที่ SHA นี้ตอบ `game.html` 971 ชังก์; `tools/loader-smoke.mjs` 8/8; 4 พอร์ตพรีวิว 200


## รอบที่ 11 — ใส่โมเดลบนตัวละครหลัก · แก้จอสั่นตอนเดิน · บั๊ก model object บ้าน · หลังคาลอย · ตรวจโค้ดทุกบรรทัด

**คำสั่งผู้ใช้**: ตรวจสอบโค้ดแก้บัคทั้งหมด «ย้ำไม่มีการข้ามแต่ละบรรทัด» + ใช้เครื่องมือทั้งหมด + รายงานว่าทำอะไร/แก้ตรงไหนบ้าง
→ เพิ่ม `tools/static-audit.mjs` (acorn AST parse 18 ไฟล์ **7,488 บรรทัด / 63,094 โหนด** ตามลำดับ bundle จริง) และ `tools/r11-audit.mjs` (JSDOM + mock WebGL2 รัน bundle จริง 28 ข้อตรวจ)

### 1) นำโมเดล anime-pilot ไปใส่กับตัวละครหลัก
- `src/js/08_locomotion.js:382–425` เพิ่ม `PILOT_SPRINGS` (ผม stiff 17 / ฮาโอริ 9 / คาตานะ 12, damping .60 ตาม `body.md` ของ anime-pilot), `springStep()`, `applyPilotSprings()` → ขยับกระดูก `HAIR`/`ROBE`/`SWORD` ด้วย **เฟสเดียวกับ IK/FK** (`poseAdd` ไม่ทำลายเท้าที่ล็อก) และมี `window.__wuxia.PILOT_SPRINGS` + `LOCOMOTION_API.springs()`
- `src/js/40_entities.js:525` เรียกสปริงทุกเฟรม; `src/js/80_main.js:207–209,222–223,309–311` ข้าม instance ของผู้เล่นใน `drawCharacters` (เก็บไว้เฉพาะ shadow pass) + **ลบ `B.rifle.addTRS(pl.pos.x…)` ปืนลอยหลังซามูไร**; โมเดล 23 ชิ้น (`katana/hair/beard/haori/box/blob/cyl`) วาดด้วย solid pass **ครั้งเดียว** → ไม่ z-fighting
- `src/js/30_gl.js:168–175` `Batch.flush(upload, start)` รองรับการข้ามเฉพาะ instance ของผู้เล่น

### 2) แก้บั๊กเดินแล้วหน้าจอสั่น
- `src/js/55_game.js:84–86,149–183` `Camera.look` กรองเป้าหมาย (แกน X/Z 20/s, Y 10/s), `distSmooth` + `distHit` จำกัดอัตรา 6 หน่วย/s, ray-march ละเอียด 0.12 (เดิม 0.35 → ระยะกล้องกระโดดทีละ 0.35 เมื่อเฉียดบ้าน), sync เฟรมแรก/teleport ไม่ให้กล้องวิ่งจากค่าเริ่มต้น
- `src/js/55_game.js:400–407` `p.speedActual` วัดจาก**ระยะจริงก่อน/หลัง `ph.step`** (ไม่ใช่ความเร็วหลัง friction) + `p.walkDistance`; `src/js/40_entities.js:508–521` ส่งระยะจริงเข้า `LocomotionController` → ชนกำแพง/หยุดแล้วไม่เดินอยู่กับที่ (เดิม fallback `this.speed`=4.7 ทำให้ IK/FK ยังเดินต่อ 106 เฟรม)
- `src/js/08_locomotion.js:293–381` `blendPoseAngles`/`mixLocomotionPoses`/`applyPoseAngles` ผสมท่ายืน↔IK/FK (เข้า 10/s ออก 22/s), hysteresis เปลี่ยนจังหวะ, cross-fade 0.16 s → ไม่สแนปข้อต่อ; `src/js/40_entities.js:481,512–525` เคลียร์ `rootOffset`/`locoPose` เมื่อเปลี่ยนท่าโจมตี/หลบ/วิชา
- ผลวัด 180 เฟรม: ขยับกล้องสูงสุด 0.1558/เฟรม, กระโดด target 0.1669 (= ระยะวิ่งจริงต่อเฟรม), ΔY 0.0449, `cam.shake=0` ทุกเฟรม, อัตราดึงกล้อง 0.0000/เฟรม

### 3) แก้บั๊ก model object บ้าน
- `src/js/10_world.js:314–335` `houseColliders()` เดิม `put(i<0?-halfW:halfW, …)` ทำให้ผนังซ้ายมีแค่ครึ่งเดียว/ผนังขวามีแค่ครึ่งเดียว + เจาะประตูทั้ง +Z และ −Z → เดินทะลุบ้าน; ใหม่เป็น **4 ด้านจริง** ระยะ 0.95 < 2r (1.24) และประตูเฉพาะ +Z → **471 colliders**
- `src/js/10_world.js:318–319` ความสูง collider = `6.05*scale − 0.445*scale` (พื้นเดิน → สันหลังคา) ไม่ใช่ 4.0 คงที่; `src/js/10_world.js:351–354` `h.floor = f.high + 0.445*f.scale` ให้พื้นฟิสิกส์ตรง **บนฐานหินของโมเดลทุกสเกล** (เดิมตรึง +0.45 → บ้านสเกลใหญ่ผู้เล่นจมในฐานหิน)
- ตรวจ 24 จุด/หลัง × 11 หลัง: รูทะลุ 0 หลัง, ประตู +Z เปิดจริง, ตกจาก +6 แล้วหยุดบนพื้น `y=12.302`

### 4) แก้บั๊กหลังคาลอย
- `src/js/20_mesh.js:208–211` ridge `tilt=PI/2` หมุนแกน Y→+Z แต่เดิมเริ่มที่ `cz` → สันโผล่ครึ่งเดียวเลยขอบหลังคา; ย้ายเริ่ม `cz − d*0.49`, ลด `+0.12`→`+0.06` ให้สันนั่งบนสันหลังคา (z −4.10..4.10 ภายใน ±4.3, max y 6.25)
- `src/js/20_mesh.js:190–193` normal ของพื้นผิว y=f(x,z) ต้องเป็น `(−dy/dx, 1, −dy/dz)` เดิมใช้เครื่องหมายบวก → แสง/เงาหลังคาสลับทิศและ `build()` ตัดสิน winding ผิด; ชายคาอยู่ `y=4.05` เสมอยอดคาน 4.03 → ไม่ลอย

### 5) บั๊กอื่นที่เจอจากการตรวจทุกบรรทัด
- `src/js/70_audio.js:111–115` catch ว่างของ `src.start()/lfo.start()` → เคลียร์ `windGain/windFilter` เมื่อ WebAudio ถูกบล็อก (ไม่ให้ `ambienceTick` แตะโหนดที่ไม่ได้ start)
- `src/js/80_main.js:20,397–399` catch ว่างของ `exitPointerLock`/`requestPointerLock` → เคลียร์ `input.locked` และใส่คำอธิบาย (กันสถานะล็อกค้าง)
- `tools/static-audit.mjs`: ไม่มีชื่อซ้ำ/ตัวแปรไม่ประกาศ/global leak/`==` หลวม/NaN/catch เงียบ = ผ่านทุกข้อ

### 6) ผลตรวจรอบที่ 11
`build` 18 ไฟล์ → `index.html` = `game.html` 7,616.9 KB · `dist/core.mjs` 195.4 KB · `cmp` เท่ากัน · `check-shaders` 10/0/0 · `headless` 0/0 · `visual-audit` ผ่านทุกข้อ · `locomotion-audit` ผ่านทุกข้อ (5/5 ทุกจังหวะ) · `static-audit` ผ่านทุกข้อ · `r11-audit` 28 ข้อ errors 0/failed 0 · `verify-stages` ผ่านทุกขั้น · loader/engine/editor-smoke 8/8 · `install-upstream` 800/800 · 4 พอร์ตพรีวิว 200

### 7) ส่งมอบรอบที่ 11
- คอมมิตโค้ด `0001ed14a6bc737d78b212a146ef06c082ebd30b` · พินโหลดเดอร์ `8a5f832` บน `arena/e13e410a-hh` (PR #1 ยังเปิด) · push `529d738..8a5f832`
- ดีพลอย `dpl_DhYUEVEKHhi3yzjbVSAW7PmYVpTk` READY/PROMOTED · alias `https://yuthaphop-round7.vercel.app/` · `aliasAssigned=true` · timeToReady 3,016 ms
- ตรวจจากภายนอก: หน้า alias แสดง HUD ไทย «กล้องตามตัว» แท็บ วิชา/ภารกิจ/แผนที่/ร้านค้า/ตั้งค่า/คู่มือ ไม่มี «ถุงผ้า»; jsDelivr@`0001ed14…` ตอบ `game.html` 972 ชังก์; `loader-smoke` 8/8 (พิน SHA ใหม่); 4 พอร์ตพรีวิว 200 (7,799,657 bytes)

## ดาวน์โหลดไฟล์เกมเดียว `index.html`

- `index.html` = `game.html` เป็น HTML ไฟล์เดียวที่เล่นได้จริง ขนาด **7,799,657 ไบต์ (7.44 MB)** · SHA-256 `cca115cfac6733f125fbb528fe7414d5611f0eee82c82fff7ee821bfd5be3f0d`
- ลิงก์ไฟล์เกมแบบตรึงคอมมิต: <https://cdn.jsdelivr.net/gh/lightuwu001-hue/Hh@0001ed14a6bc737d78b212a146ef06c082ebd30b/index.html>
- `download.html` เป็นหน้าปุ่ม «ดาวน์โหลด index.html» ที่ fetch→Blob→`<a download="index.html">`; มีลิงก์สำรอง CDN/GitHub เมื่อเปิดบน Vercel ซึ่ง `index.html` เป็นโหลดเดอร์
- โค้ดเกม 18 โมดูล + CSS + โมเดลซามูไร 23 ชิ้น + ระบบแอนิเมชัน/IK/FK + texture PNG 5 รายการฝัง base64 อยู่ในไฟล์เดียวแล้ว; ไม่มี `fetch`/`import`/script src/link href/URL ภายนอกขณะเล่น
- ไฟล์ต้นฉบับทั้งหมด (รวม `tests/clips/`, `assets/references/`, `vendor/anime-pilot/`, `skills/`, `engine/`, `tools/` และ `vendor/upstream/`) มีบัญชีอยู่ใน `tools/project-inventory.json`; หน้า download แสดงบัญชีและลิงก์บัญชีเต็ม
- สร้าง/ตรวจหน้าปุ่ม: `node tools/make-download-page.mjs` → `node tools/download-smoke.mjs` (10/10) · พรีวิวดาวน์โหลด: `python3 tools/serve-download.py 8081` → `/download.html` และ `/index.html` (header `Content-Disposition: attachment; filename="index.html"`)

## Compact core 100 KB สำหรับให้ AI สร้างเกมใหม่

- ไฟล์ `compact/index.html` เป็น **data-only / no UI** ขนาด **92,401 ไบต์ (92.40 KB decimal)** · SHA-256 `c34ecd1c80036a3d3fa6a8a65dcc5286ab2ffa89ceee5dbf9e18a2a285c5981a`
- ไม่ใช่การบีบไฟล์เกมเต็ม 7.44 MB ให้เหลือ 100 KB แบบไม่สูญเสีย; ไฟล์นี้ดึงและ minify เฉพาะ pure core: math/RNG, anime-pilot gait metadata, IK/FK locomotion, terrain/world, physics, procedural meshes/layout, samurai rig, animations และ NPC/enemy AI
- ตัด UI/HUD/CSS, WebGL renderer, audio, particles, texture PNG และ upstream indexes ออกแล้ว; ไฟล์เกมสเต็ม `index.html` ยังไม่ถูกเปลี่ยน
- สร้างใหม่ด้วย `node tools/make-core-100kb.mjs` (ต้องการ `npx terser@5.39.0`) และตรวจขนาดไม่เกิน 100,000 ไบต์อัตโนมัติ

## Texture PNG แยก · รวม 10 ไฟล์ไม่เกิน 100 KB

- `textures-100kb/` มี PNG แยกครบ **10 ไฟล์** จาก `assets/` ทุกไฟล์ · ขนาดรวม **96,161 ไบต์**
- `textures-100kb.zip` รวมไฟล์เดียวกัน 10 ไฟล์ · ขนาด **97,424 ไบต์** · ทั้งสองค่าต่ำกว่า 100,000 ไบต์
- เพื่อให้ผ่านงบรวม จึง resize สูงสุด **128×128 px** และลดสี texture สีเหลือ **64 สี**; grayscale displacement/roughness คงเป็น grayscale; ชื่อไฟล์เดิมคงไว้เพื่อเทียบกับต้นฉบับ
- ไฟล์ต้นฉบับใน `assets/` ไม่ถูกแก้ไข; สร้างใหม่ด้วย `/home/user/Hh/.venv/bin/python tools/make-textures-100kb.py`
