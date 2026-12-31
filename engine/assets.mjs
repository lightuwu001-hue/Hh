/* ============================================================================
 * assets.mjs — ตัวจัดการ atlas/ทรัพยากรแบบเดียวกับเชเดอร์เกม (pure JS)
 * ==========================================================================*/
'use strict';
import { clamp } from './core.mjs';

/** 4 ช่อง 1024² บน atlas 2048² จากพรีเซต Mapsynth จริง */
export const ATLAS_QUADRANTS = [
  { q: 0, preset: 'pine_bark', engine: 'bark', use: 'เปลือกสน/ต้นไม้' },
  { q: 1, preset: 'rock_face', engine: 'rock', use: 'รอยแตกหน้าผา' },
  { q: 2, preset: 'coast_sand_01', engine: 'ground', use: 'ริ้วคลื่นทราย' },
  { q: 3, preset: 'worn_asphalt', engine: 'masonry', use: 'สีลอกเห็นโลหะ' },
];

/** เหมือน atlasUV() ใน 28_shaders.js: uv โลก → uv ในช่อง atlas */
export function atlasUV(u, v, q) {
  const qq = clamp(Math.floor(q), 0, 3);
  return [(qq % 2) * 0.5 + (u - Math.floor(u)) * 0.5,
    Math.floor(qq / 2) * 0.5 + (v - Math.floor(v)) * 0.5];
}

/** ทะเบียนทรัพยากรฝังในตัว (ไม่มี URL ภายนอก) */
export class AssetRegistry {
  constructor() { this.items = new Map(); }
  add(name, { type, size, bytes, source }) {
    this.items.set(name, { type, size, bytes, source }); return this;
  }
  get(name) { return this.items.get(name); }
  totalBytes() { let n = 0; for (const a of this.items.values()) n += a.bytes || 0; return n; }
  byType(type) { return [...this.items.entries()].filter(([, a]) => a.type === type); }
}

/** ทะเบียนจริงของเกม (อ่านจาก build log ของ tools/build.mjs) */
export function gameAssets() {
  return new AssetRegistry()
    .add('pine_bark.png', { type: 'albedo', size: 2048, bytes: 1571238, source: 'vendor/mapsynth/presets/pine_bark.preset' })
    .add('stone_ground_512.png', { type: 'albedo', size: 512, bytes: 177898, source: 'tools/make-textures.py' })
    .add('pbr_512.png', { type: 'normal+roughness', size: 512, bytes: 380595, source: 'tools/make-textures.py' })
    .add('atlas_albedo_2048.png', { type: 'albedo-atlas', size: 2048, bytes: 1333098, source: 'tools/make-atlas.py' })
    .add('atlas_pbr_2048.png', { type: 'normal+roughness-atlas', size: 2048, bytes: 2019924, source: 'tools/make-atlas.py' })
    .add('setts.trace', { type: 'trace', size: 115, bytes: 25119, source: 'tools/mapsynth_trace.py' });
}
