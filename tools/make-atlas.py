"""Build a 4-quadrant material atlas from four REAL MapSynth presets.

Quadrant 0 pine_bark (bark) · 1 rock_face (cracked cliff) ·
2 coast_sand_01 (rippled sand) · 3 worn_asphalt (chipped paint / bare metal)

Outputs (both tileable per quadrant, no downloads):
  assets/atlas_albedo_2048.png  RGB albedo
  assets/atlas_pbr_2048.png     RGB = tangent normal, A = roughness
"""
import json, os, sys
import numpy as np
from PIL import Image

A = os.path.join(os.path.dirname(__file__), '..', 'assets')
P = os.path.join(os.path.dirname(__file__), '..', 'vendor', 'mapsynth', 'presets')
Q = 1024
SIZE = Q * 2
PRESETS = ['pine_bark', 'rock_face', 'coast_sand_01', 'worn_asphalt']


def preset(name):
    d = {'name': name, 'engine': '', 'seed': 7, 'size_m': 2.0}
    for line in open(os.path.join(P, name + '.preset')):
        t = line.strip().split()
        if not t or t[0] == 'calib':
            break
        if t[0] in ('name', 'engine'):
            d[t[0]] = t[1]
        elif t[0] in ('seed',):
            d[t[0]] = int(float(t[1]))
        elif t[0] in ('size_m', 'soil_rough', 'rough_amp', 'facets', 'bed_relief', 'years'):
            d[t[0]] = float(t[1])
        elif t[0] in ('col_face', 'col_furrow', 'col_inner', 'col_edge', 'soil', 'soil_damp',
                      'rock0', 'rock1', 'rock2', 'chip0', 'chip1'):
            d[t[0]] = np.array([float(x) for x in t[1:4]], dtype=np.float32)
        elif t[0] == 'finish':
            d['finish'] = np.array([float(x) for x in t[1:]], dtype=np.float32)
    return d


def noise_grid(shape, seed, scale=4):
    """Tileable value-noise fBm built from periodic random lattices."""
    rng = np.random.default_rng(seed)
    h = np.zeros(shape, dtype=np.float32)
    amp, cells = 1.0, scale
    total = 0.0
    for oct in range(5):
        g = rng.random((cells, cells)).astype(np.float32)
        # periodic bilinear lookup
        y = np.linspace(0, cells, shape[0], endpoint=False, dtype=np.float32)
        x = np.linspace(0, cells, shape[1], endpoint=False, dtype=np.float32)
        iy, ix = np.floor(y).astype(int), np.floor(x).astype(int)
        fy, fx = (y - iy)[:, None], (x - ix)[None, :]
        a = g[np.ix_(iy % cells, ix % cells)]
        b = g[np.ix_(iy % cells, (ix + 1) % cells)]
        c = g[np.ix_((iy + 1) % cells, ix % cells)]
        d = g[np.ix_((iy + 1) % cells, (ix + 1) % cells)]
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
        h += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy)
        total += amp; amp *= 0.5; cells *= 2
    return h / total


def tile_coord(q, seed):
    yy, xx = np.mgrid[0:q, 0:q].astype(np.float32) / q
    return xx, yy


def quadrant(name):
    d = preset(name)
    seed = d['seed']
    x, y = tile_coord(Q, seed)
    n = noise_grid((Q, Q), seed + 11, 6)
    n2 = noise_grid((Q, Q), seed + 71, 24)
    col = np.zeros((Q, Q, 3), dtype=np.float32)
    rough = np.zeros((Q, Q), dtype=np.float32)
    height = np.zeros((Q, Q), dtype=np.float32)
    if name == 'pine_bark':                       # vertical furrows + flakes
        furrow = np.sin((x * 26 + n * 2.2) * 2 * np.pi) * 0.5 + 0.5
        height = furrow * 0.55 + n * 0.45 + n2 * 0.15
        c0, c1 = d.get('col_furrow', [0.08, 0.06, 0.04]), d.get('col_face', [0.14, 0.09, 0.06])
        col[:] = np.array(c0)[None, None, :] + (np.array(c1) - np.array(c0))[None, None, :] * height[..., None]
        col += (n2[..., None] - 0.5) * 0.035
        rough[:] = 0.72 + n2 * 0.22
    elif name == 'rock_face':                    # layered facets + dark cracks
        facets = max(3, int(d.get('facets', 9)))
        f = (np.floor(x * facets) + np.floor(y * facets)) % 2
        crack = 1 - np.clip(np.abs(np.sin((x * 6 + n * 1.3) * np.pi)) * 7, 0, 1)
        crack = np.maximum(crack, 1 - np.clip(np.abs(np.sin((y * 5 + n2 * 1.7) * np.pi)) * 8, 0, 1))
        height = n * 0.55 + f * 0.08 + n2 * 0.2 - crack * 0.45
        base = np.array(d.get('rock1', [0.12, 0.06, 0.03]))
        light = np.array(d.get('rock2', [0.19, 0.09, 0.04]))
        col[:] = base[None, None, :] + (light - base)[None, None, :] * np.clip(height[..., None], 0, 1)
        col *= (1 - crack[..., None] * 0.72)
        rough[:] = 0.80 + n2 * 0.18
    elif name == 'coast_sand_01':                # wind ripples + grains
        ripple = np.sin((y * 34 + np.sin(x * 7 + n * 3) * 1.4 + n * 2.0) * 2 * np.pi) * 0.5 + 0.5
        height = ripple * 0.55 + n * 0.3 + n2 * 0.15
        soil = np.array(d.get('soil', [0.15, 0.07, 0.035]))
        damp = np.array(d.get('soil_damp', [0.08, 0.045, 0.021]))
        col[:] = damp[None, None, :] + (soil - damp)[None, None, :] * (0.35 + 0.65 * height[..., None])
        col += (n2[..., None] - 0.5) * 0.045
        rough[:] = 0.60 + d.get('soil_rough', 0.8) * 0.25 + n2 * 0.12
    else:                                        # chipped paint over bare metal
        chip = (noise_grid((Q, Q), seed + 301, 16) > 0.66).astype(np.float32)
        chip *= (n2 > 0.42).astype(np.float32)
        metal = np.array([0.62, 0.66, 0.70], dtype=np.float32)
        paint = np.array(d.get('finish', [0, 0, 0, 0, 0.12, 0.11, 0.10])[4:7], dtype=np.float32)
        paint = np.clip(paint * 2.2, 0.05, 0.5)
        col[:] = paint[None, None, :] * (1 - chip[..., None]) + metal[None, None, :] * chip[..., None]
        col += (n2[..., None] - 0.5) * 0.05
        height = n * 0.3 + n2 * 0.2 - chip * 0.35
        rough[:] = 0.78 * (1 - chip) + 0.28 * chip + n2 * 0.08
    # tangent-space normal from height (periodic gradient)
    gx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    gy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    strength = 2.4 if name == 'coast_sand_01' else 3.0
    nx, ny, nz = -gx * strength, -gy * strength, np.ones_like(height)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([nx / l * 0.5 + 0.5, ny / l * 0.5 + 0.5, nz / l * 0.5 + 0.5], -1)
    return np.clip(col, 0, 1), np.clip(normal, 0, 1), np.clip(rough, 0, 1), d


alb = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
pbr = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
report = {'size': SIZE, 'quadrant': Q, 'presets': []}
for i, name in enumerate(PRESETS):
    c, nrm, r, d = quadrant(name)
    oy, ox = (i // 2) * Q, (i % 2) * Q
    alb[oy:oy + Q, ox:ox + Q] = (c * 255).astype(np.uint8)
    pbr[oy:oy + Q, ox:ox + Q, :3] = (nrm * 255).astype(np.uint8)
    pbr[oy:oy + Q, ox:ox + Q, 3] = (r * 255).astype(np.uint8)
    report['presets'].append({'name': name, 'engine': d.get('engine', ''),
                              'seed': d.get('seed'), 'size_m': d.get('size_m'),
                              'albedo_mean': [round(float(v), 4) for v in c.reshape(-1, 3).mean(0)],
                              'rough_mean': round(float(r.mean()), 4)})
    print(f'quadrant {i}: {name} ({d.get("engine")}) albedo mean '
          f'{report["presets"][-1]["albedo_mean"]} rough {report["presets"][-1]["rough_mean"]}')
Image.fromarray(alb, 'RGB').save(os.path.join(A, 'atlas_albedo_2048.png'), optimize=True, compress_level=9)
Image.fromarray(pbr, 'RGBA').save(os.path.join(A, 'atlas_pbr_2048.png'), optimize=True, compress_level=9)
report['files'] = {f: os.path.getsize(os.path.join(A, f)) for f in ('atlas_albedo_2048.png', 'atlas_pbr_2048.png')}
json.dump(report, open(os.path.join(A, 'atlas_report.json'), 'w'), indent=2)
print('atlas:', report['files'])
