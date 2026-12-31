# ยุทธภพ WebGL2 Engine v1.1.0

เอนจินที่เขียนเองใน repo นี้ **ไม่ใช้ Unity / Unreal / Godot / Three.js / Babylon / PlayCanvas**
และไม่มีแพ็กเกจภายนอกที่ต้องติดตั้ง (`npm install` ไม่จำเป็น) ทำงานบน Node 22+ ได้เลย

## ชั้นของเอนจิน

| ชั้น | ไฟล์ | หน้าที่ |
|---|---|---|
| เคอร์เนลบริสุทธิ์ | `core.mjs` | `Engine` (ECS + ลูป fixed-step 60 Hz + accumulator + maxSubSteps), `System`, `EventBus`, `ResourceTable` (นับอ้างอิง/dispose), `mulberry32`, clamp/lerp/smoothstep |
| กราฟเรนเดอร์ | `graph.mjs` | `PASS_GRAPH` 15 pass แบบ declarative (shadow → scene → sky → far → terrain → batches → characters → planar → refraction → water → particles → bright → blur H/V → composite), `validatePassGraph()`, `assertMatchesGame()` |
| ทรัพยากร | `assets.mjs` | `ATLAS_QUADRANTS` (4 พรีเซต Mapsynth), `atlasUV()` ตรง GLSL, `AssetRegistry`, `gameAssets()` |
| โลก | `worldgen.mjs` | `buildWorldPlan()` สร้าง heightfield/biome/instance/LOD แบบทำซ้ำได้, `deterministic()` |
| **GPU backend** | `backend.mjs`, `mockgl.mjs` | `GLBackend` แยกไฟล์ใช้ซ้ำได้จริง: program/mesh/instanced batch/FBO/state + `execute(PASS_GRAPH)` 15 pass; `createMockGL()` จำลองกฎ WebGL2 เพื่อทดสอบโดยไม่มี GPU |
| **ฟิสิกส์** | `physics.mjs` | `PhysicsWorld`: แรงโน้มถ่วง, spatial hash broadphase, ชนทรงกลม, พื้นสูงต่ำ, raycast, `asSystem()` ต่อ ECS |
| **เสียง** | `audio.mjs` | `AudioBus` มิกเซอร์ PCM กำหนดได้ซ้ำ + `SFX` 6 เสียง + `WebAudioOutput` ต่อ AudioContext |
| **เอดิเตอร์** | `editor.mjs`, `editor-ui.js` | `SceneDocument`: command/undo/redo, selection, transform, serialize, ray-AABB pick, `applyTo(engine)`; UI ภาษาไทยใน `editor.html` |

`src/js/30_gl.js` + `28_shaders.js` ในเกมคือ **แบ็กเอนด์ WebGL2 ที่รันอยู่จริง** ของกราฟนี้
(9 โปรแกรม GLSL, อินสแตนซิง, shadow map, HDR+bloom, ACES+sRGB, planar reflection)
ส่วน `backend.mjs` คือ backend แบบเดียวกันที่แยกออกมาเป็นแพ็กเกจใช้ซ้ำได้ และ
`assertMatchesGame()` จะตรวจว่าเอนจินไม่หลุดจากโค้ดเกม

## เริ่มใช้

```js
import { Engine, System, buildWorldPlan } from './engine/index.mjs';

const eng = new Engine({ hz: 60, seed: 7 });
eng.addSystem(new System('move', {
  components: ['pos', 'vel'],
  update(dt, e, self) { for (const o of self.query(e)) o.pos.x += o.vel.x * dt; },
}));
eng.create({ pos: { x: 0 }, vel: { x: 3 } });
eng.start();
eng.advance(1 / 60);          // → { ticks, alpha } สำหรับ interpolation
console.log(buildWorldPlan({ seed: 7 }).triangles);
```

## ตรวจสอบ

```
node tools/build-editor.mjs     # รวม engine/* → editor.html ไฟล์เดียว 55.6 KB
node tools/engine-smoke.mjs     # ทดสอบเคอร์เนล/backend/ฟิสิกส์/เสียง/เอดิเตอร์
node tools/editor-smoke.mjs     # เปิด editor.html จริงใน JSDOM แล้วกดทุกปุ่ม
timeout 600 node tools/verify-stages.mjs   # รวมทั้งสองชุดเข้ากับ audit ของเกม
```

ทดสอบ ECS/events/fixed-step/dispose, กราฟ 15 pass, ความสอดคล้องกับ `30_gl.js`/`80_main.js`,
การรัน backend จริงกับ WebGL2 จำลอง (draw ครบ 15 pass, FBO, สถานะคูล, ไม่มี uniform ผิดโปรแกรม),
ฟิสิกส์/raycast/ECS, มิกเซอร์ PCM ที่ทำซ้ำได้, เอดิเตอร์ undo/redo/serialize/pick/ลาก,
และทะเบียนทรัพยากร (6 รายการ · 5.25 MB)

**เอดิเตอร์แบบกดได้**: `editor.html` (สร้างโดย `build-editor.mjs` จากโมดูลเหล่านี้)
เปิดบน `python3 -m http.server 8082 --bind 0.0.0.0` → `/editor.html`
มี viewport 2 มิติ, คลิกเลือก/ลากย้าย, แก้ตำแหน่ง/ขนาด, สร้าง/สำเนา/ลบ, ย้อนกลับ/ทำซ้ำ,
เล่นเสียง, จำลองฟิสิกส์, ส่งออก/นำเข้า JSON และรายการ 15 pass — ภาษาไทย ไม่มีลิงก์ภายนอก

ข้อจำกัดที่บอกตรง ๆ: `editor.html` เป็นเอดิเตอร์ฉาก 2 มิติ (ไม่ใช่ viewport 3D แบบเดินในฉากได้)
และ `WebAudioOutput` จะออกเสียงจริงเฉพาะเมื่อเบราว์เซอร์มี AudioContext
ถ้าต้องการ viewport 3D ที่ใช้ `GLBackend` วาดฉากจริงในเอดิเตอร์ ต่อจากโครงนี้ได้ทันที
