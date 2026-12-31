#!/usr/bin/env python3
"""แปลง assets/setts.trace (Mapsynth-style outline trace) → src/js/07_trace.js"""
import json, os, struct
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
raw = open(os.path.join(ROOT, 'assets', 'setts.trace'), 'rb').read()
magic, ver, rays, mesh, count = struct.unpack_from('<4sIIII', raw, 0)
assert magic == b'MSY1'
rec = 2 + 2 + 3 + 2 + rays + mesh * mesh
out, off = [], 20
for i in range(count):
    cx, cy = struct.unpack_from('<HH', raw, off)
    r, g, b = struct.unpack_from('<3B', raw, off + 4)
    rough, grain = struct.unpack_from('<BB', raw, off + 7)
    radii = raw[off + 9:off + 9 + rays]
    out.append([round(cx / 65535, 4), round(cy / 65535, 4), round((r + g + b) / 765, 3),
                round(rough / 255, 3), round(sum(radii) / rays, 1)])
    off += rec
src = ("/* ขอบหินจาก assets/setts.trace (115 ก้อน) — สร้างโดย tools/make-trace-js.py */\n"
       "'use strict';\nconst SETTS = " + json.dumps(out, separators=(',', ':')) + ";\n")
open(os.path.join(ROOT, 'src', 'js', '07_trace.js'), 'w').write(src)
print(f'SETTS {len(out)} entries → 07_trace.js')
