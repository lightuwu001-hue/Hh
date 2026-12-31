# ยุทธภพ WebGL2 Engine v1.0.0

เอนจินที่เขียนเองใน repo นี้ **ไม่ใช้ Unity / Unreal / Godot / Three.js / Babylon / PlayCanvas**
และไม่มีแพ็กเกจภายนอกที่ต้องติดตั้ง (`npm install` ไม่จำเป็น) ทำงานบน Node 22+ ได้เลย

## ชั้นของเอนจิน

| ชั้น | ไฟล์ | หน้าที่ |
|---|---|---|
| เคอร์เนลบริสุทธิ์ | `core.mjs` | `Engine` (ECS + ลูป fixed-step 60 Hz + accumulator + maxSubSteps), `System`, `EventBus`, `ResourceTable` (นับอ้างอิง/dispose), `mulberry32`, clamp/lerp/smoothstep |
| กราฟเรนเดอร์ | `graph.mjs` | `PASS_GRAPH` 15 pass แบบ declarative (shadow → scene → sky → far → terrain → batches → characters → planar → refraction → water → particles → bright → blur H/V → composite), `validatePassGraph()`, `assertMatchesGame()` |
| ทรัพยากร | `assets.mjs` | `ATLAS_QUADRANTS` (4 พรีเซต Mapsynth), `atlasUV()` ตรง GLSL, `AssetRegistry`, `gameAssets()` |
| โลก | `worldgen.mjs` | `buildWorldPlan()` สร้าง heightfield/biome/instance/LOD แบบทำซ้ำได้, `deterministic()` |

`src/js/30_gl.js` + `28_shaders.js` ในเกมคือ **แบ็กเอนด์ WebGL2 จริง** ของกราฟนี้
(9 โปรแกรม GLSL, อินสแตนซิง, shadow map, HDR+bloom, ACES+sRGB, planar reflection)
ส่วน `engine/` คือชั้นออกแบบ/ตรวจสอบที่แยกออกมาให้เอาไปสร้างเกมอื่นได้โดยไม่พึ่ง DOM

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
node tools/engine-smoke.mjs
```

ทดสอบ ECS/events/fixed-step/dispose, ความถูกต้องของกราฟ 15 pass,
ความสอดคล้องกับ `src/js/30_gl.js` และ `80_main.js` ที่รันจริง,
ความซ้ำได้ของ worldgen, atlas UV และทะเบียนทรัพยากร (6 รายการ · 5.25 MB)

ข้อจำกัดที่บอกตรง ๆ: `engine/` เป็นเคอร์เนล + พิมพ์เขียว ไม่มี GPU backend แยกไฟล์
(backend คือ `src/js/30_gl.js` ในเกม) และไม่มีเครื่องมือแก้ไขฉากแบบกราฟิก
หากต้องการให้แยก backend ออกมาเป็นแพ็กเกจใช้ซ้ำได้จริง หรือเพิ่ม editor/physics/audio
บอกได้เลย ทำต่อจากโครงนี้ได้ทันที
