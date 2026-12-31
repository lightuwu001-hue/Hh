#!/usr/bin/env python3
"""Grow materials from math — a Python port of the MapSynth bark/ground idea.

Reads the *installed* upstream preset vendor/mapsynth/presets/pine_bark.preset
(MPL-2.0) and grows a deterministic, tileable 2048x2048 PBR set:

    assets/pine_bark.png          albedo (the requested 2048 PNG)
    assets/pine_bark_nor_gl.png   OpenGL normal
    assets/pine_bark_rough.png    roughness
    assets/pine_bark_disp.png     height
    assets/stone_ground.png       FBM-rough ground/rock albedo (for stage 1)
    assets/stone_ground_nor_gl.png

No photo, scan or downloaded image is used: every pixel is grown here from the
preset numbers and periodic FBM/value noise. Requires Pillow + numpy.
"""
import os, sys, math, json
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
os.makedirs(ASSETS, exist_ok=True)
SIZE = 2048

# ------------------------------------------------------------------ preset --
def read_preset(path):
    out, lines = {}, open(path, encoding='utf8').read().splitlines()
    calib = []
    in_calib = False
    for l in lines:
        t = l.strip()
        if not t or t.startswith('#'):
            continue
        if t == 'calib':
            in_calib = True
            continue
        if in_calib:
            calib.append([float(x) for x in t.split()])
            continue
        p = t.split()
        if len(p) == 2 and p[0] not in ('mapsynth',):
            try: out[p[0]] = float(p[1])
            except ValueError: out[p[0]] = p[1]
        elif len(p) > 2:
            out[p[0]] = [float(x) if _isnum(x) else x for x in p[1:]]
    out['calib'] = calib
    return out

def _isnum(x):
    try: float(x); return True
    except ValueError: return False

PRESET = read_preset(os.path.join(ROOT, 'vendor', 'mapsynth', 'presets', 'pine_bark.preset'))
SEED = int(PRESET.get('seed', 7))
rng = np.random.default_rng(SEED)

# ------------------------------------------------------- tileable FBM noise --
def periodic_noise(freq_y, freq_x, seed):
    """Smooth value noise on a wrapping freq_y x freq_x lattice -> SIZE² float32."""
    g = np.random.default_rng(seed).random((freq_y, freq_x)).astype(np.float32)
    y = np.linspace(0, freq_y, SIZE, endpoint=False, dtype=np.float32)
    x = np.linspace(0, freq_x, SIZE, endpoint=False, dtype=np.float32)
    iy = np.floor(y).astype(np.int32); ix = np.floor(x).astype(np.int32)
    ty = (y - iy); tx = (x - ix)
    ty = (ty * ty * (3 - 2 * ty)).astype(np.float32)
    tx = (tx * tx * (3 - 2 * tx)).astype(np.float32)
    a = g[np.ix_(iy % freq_y, ix % freq_x)]
    b = g[np.ix_(iy % freq_y, (ix + 1) % freq_x)]
    c = g[np.ix_((iy + 1) % freq_y, ix % freq_x)]
    d = g[np.ix_((iy + 1) % freq_y, (ix + 1) % freq_x)]
    top = a + (b - a) * tx[None, :]
    bot = c + (d - c) * tx[None, :]
    return top + (bot - top) * ty[:, None]

def fbm(base_y, base_x, octaves=6, gain=0.5, lac=2.0, tag=0, h=0.82):
    """Hurst-controlled periodic FBM. h=0.82 is the rock-face joint exponent
    used by MapSynth; bark uses a slightly smoother 0.7."""
    out = np.zeros((SIZE, SIZE), np.float32)
    amp, norm, fy, fx = 1.0, 0.0, base_y, base_x
    for i in range(octaves):
        fy = max(2, int(round(base_y * (lac ** i))))
        fx = max(2, int(round(base_x * (lac ** i))))
        a = gain ** (h * i / 0.5) if h != 0.5 else gain ** i
        out += a * periodic_noise(fy, fx, SEED * 977 + tag * 131 + i * 7919)
        norm += a
        amp *= gain
    return out / max(norm, 1e-6)

def ridged_fbm(base_y, base_x, octaves=5, tag=0):
    out = np.zeros((SIZE, SIZE), np.float32)
    a, norm = 1.0, 0.0
    for i in range(octaves):
        fy = max(2, int(round(base_y * (2.02 ** i))))
        fx = max(2, int(round(base_x * (2.02 ** i))))
        n = periodic_noise(fy, fx, SEED * 613 + tag * 97 + i * 3571) * 2 - 1
        out += a * (1 - np.abs(n)) ** 2
        norm += a; a *= 0.52
    return out / max(norm, 1e-6)


def cellular_plates(fy, fx, seed):
    """Tileable jittered Voronoi: returns (edge, plate_id, lift).
    Pine bark grows as overlapping scales/plates; the crack network is the
    difference between the two nearest feature distances (F1, F2)."""
    r = np.random.default_rng(seed)
    jy = r.random((fy, fx)).astype(np.float32) * 0.72 + 0.14
    jx = r.random((fy, fx)).astype(np.float32) * 0.72 + 0.14
    lift = r.random((fy, fx)).astype(np.float32)
    gy = (np.arange(SIZE, dtype=np.float32)[:, None] / SIZE * fy) * np.ones((1, SIZE), np.float32)
    gx = np.ones((SIZE, 1), np.float32) * (np.arange(SIZE, dtype=np.float32)[None, :] / SIZE * fx)
    cy = np.floor(gy).astype(np.int32); cx = np.floor(gx).astype(np.int32)
    best = np.full((SIZE, SIZE), 1e9, np.float32)
    second = np.full((SIZE, SIZE), 1e9, np.float32)
    pid = np.zeros((SIZE, SIZE), np.int32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            iy = (cy + oy) % fy; ix = (cx + ox) % fx
            py = np.floor(gy).astype(np.float32) + oy + jy[iy, ix]
            px = np.floor(gx).astype(np.float32) + ox + jx[iy, ix]
            d = (gy - py) ** 2 + (gx - px) ** 2
            take = d < best
            second = np.where(take, best, np.minimum(second, d))
            best = np.where(take, d, best)
            pid = np.where(take, iy * fx + ix, pid)
    edge = np.sqrt(second) - np.sqrt(best)          # 0 exactly on a crack
    return edge, pid, lift

# ------------------------------------------------------------ tone curves ----
def apply_curve(v, curve):
    """Map [0,1] through a 17-point monotone brightness curve (preset calib)."""
    c = np.asarray(curve, np.float32)
    n = len(c)
    t = np.clip(v, 0, 1) * (n - 1)
    i = np.clip(np.floor(t).astype(np.int32), 0, n - 2)
    f = t - i
    return c[i] + (c[i + 1] - c[i]) * f

# --------------------------------------------------------------- bark grow --
def grow_bark():
    p = PRESET
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    u = xx / SIZE          # across the grain
    v = yy / SIZE          # along the grain
    # 1. Girth-growth strain: the trunk widens, splits interlace along the grain.
    wander = fbm(3, 5, 4, tag=1) - 0.5
    uw = u + float(p['wander']) * wander * 1.2
    n_fur = 10
    ph = uw * n_fur + 0.85 * (fbm(3, 4, 5, tag=2) - 0.5)
    frac = ph - np.floor(ph)
    furrow = (1 - np.clip(np.abs(frac - 0.5) / 0.115, 0, 1)) ** 1.3
    # 2. Scales / flakes: overlapping plates with lifted, worn edges.
    edge, pid, lift = cellular_plates(22, 18, SEED * 31 + 5)
    crack = 1 - np.clip(edge / 0.24, 0, 1)
    crack = crack ** 1.5
    plate = np.clip(edge / 0.30, 0, 1)
    inside = np.clip(edge / 0.10, 0, 1)
    lift_px = lift[pid // 18, pid % 18]
    edge_mask = np.clip((0.30 - edge) / 0.30, 0, 1)
    inner_mask = np.clip((0.55 - plate) * 1.6, 0, 1)
    fibre = fbm(int(float(p['scale_len']) / 8), int(float(p['scale_wid']) / 2), 5, tag=3)
    grain = fbm(9, 9, 6, tag=5, h=0.82)
    micro = periodic_noise(210, 190, SEED * 71 + 3)
    height = (0.26 * plate + 0.22 * lift_px * inside + 0.09 * fibre + 0.08 * grain
              + 0.06 * micro - 0.62 * crack - 0.48 * furrow + 0.14 * edge_mask)
    height = (height - height.min()) / max(1e-6, height.max() - height.min())
    for k in range(3):   # exact tile seam for the derived normal
        a = (height[k] + height[-1 - k]) * 0.5; height[k] = a; height[-1 - k] = a
        b = (height[:, k] + height[:, -1 - k]) * 0.5; height[:, k] = b; height[:, -1 - k] = b
    # 3. Palette from the preset's measured linear colours.
    face = np.array(p['col_face'], np.float32)
    fur = np.array(p['col_furrow'], np.float32)
    inner = np.array(p['col_inner'], np.float32)
    edge_c = np.array(p['col_edge'], np.float32)
    col = face[None, None, :] * np.ones((SIZE, SIZE, 1), np.float32)
    col = col * (1 - crack[..., None]) + fur[None, None, :] * crack[..., None]
    col = col * (1 - furrow[..., None]) + fur[None, None, :] * furrow[..., None]
    col = col * (1 - inner_mask[..., None] * 0.7) + inner[None, None, :] * inner_mask[..., None] * 0.7
    col = col * (1 - edge_mask[..., None] * 0.55) + edge_c[None, None, :] * edge_mask[..., None] * 0.55
    # Per-plate tint, relief shading, fibre/grain and crack AO.
    tint = (0.78 + 0.46 * lift_px)[..., None]
    shade = 0.35 + 1.35 * height
    fine = (grain - 0.5) * 0.45 + (fibre - 0.5) * 0.30 + (micro - 0.5) * 0.22
    col *= tint * (shade + fine)[..., None]
    col *= (1 - 0.48 * crack - 0.25 * furrow)[..., None]
    calib = p['calib']
    if len(calib) >= 3:
        lum = np.maximum(col.mean(axis=2), 1e-5)
        tone = apply_curve(np.clip(lum * 2.4, 0, 1), calib[0][:17])
        col *= (tone / lum)[..., None]
        wb = np.array(calib[1][:3], np.float32)
        col *= wb[None, None, :]
        rough_curve = calib[2][:17]
    else:
        rough_curve = np.linspace(0.6, 0.95, 17)
    # Linear -> sRGB for the albedo PNG.
    srgb = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.power(np.clip(col, 0, None), 1 / 2.4) - 0.055)
    albedo = np.clip(srgb * 255, 0, 255).astype(np.uint8)
    # Roughness: furrows rougher, lifted flake edges slightly smoother/worn.
    r = 0.62 + 0.22 * crack + 0.14 * furrow - 0.12 * edge_mask + 0.18 * (grain - 0.5)
    rough = np.clip(apply_curve(r, rough_curve), 0, 1)
    rough_u8 = np.clip(rough * 255, 0, 255).astype(np.uint8)
    # OpenGL normal from the height field (tileable via np.roll).
    depth = float(p['depth_max']) / 0.00746 * 1.0
    hp = np.pad(height, 2, mode='wrap')
    dx = (hp[2:-2, 3:-1] - hp[2:-2, 1:-3]) * SIZE * depth * 0.0016
    dy = (hp[3:-1, 2:-2] - hp[1:-3, 2:-2]) * SIZE * depth * 0.0016
    nx, ny, nz = -dx, -dy, np.ones_like(dx)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([(nx / l * 0.5 + 0.5) * 255, (ny / l * 0.5 + 0.5) * 255, (nz / l * 0.5 + 0.5) * 255], -1).astype(np.uint8)
    disp = np.clip(height * 255, 0, 255).astype(np.uint8)
    return dict(albedo=albedo, normal=normal, rough=rough_u8, disp=disp)

# ---------------------------------------------------- FBM stone/ground grow --
def grow_stone():
    """FBM-roughened ground & rock: the 'not plastic' material from stage 1."""
    macro = fbm(4, 4, 6, tag=11, h=0.82)
    joints = ridged_fbm(6, 7, 5, tag=12)
    chips = fbm(32, 32, 5, tag=13, h=0.88)
    micro = fbm(96, 96, 3, tag=14, h=0.9)
    h = 0.46 * macro + 0.24 * (1 - joints) + 0.18 * chips + 0.12 * micro
    h = (h - h.min()) / max(1e-6, h.max() - h.min())
    for k in range(3):
        a = (h[k] + h[-1 - k]) * 0.5; h[k] = a; h[-1 - k] = a
        b = (h[:, k] + h[:, -1 - k]) * 0.5; h[:, k] = b; h[:, -1 - k] = b
    base = np.array([0.36, 0.36, 0.35], np.float32)
    warm = np.array([0.46, 0.40, 0.33], np.float32)
    t = np.clip((macro - 0.35) * 1.6, 0, 1)[..., None]
    col = base * (1 - t) + warm * t
    col *= (0.72 + 0.55 * h[..., None]) * (0.90 + 0.20 * chips[..., None])
    albedo = np.clip(col * 255, 0, 255).astype(np.uint8)
    hp = np.pad(h, 2, mode='wrap')
    dx = (hp[2:-2, 3:-1] - hp[2:-2, 1:-3]) * 14
    dy = (hp[3:-1, 2:-2] - hp[1:-3, 2:-2]) * 14
    nx, ny, nz = -dx, -dy, np.ones_like(dx)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([(nx / l * .5 + .5) * 255, (ny / l * .5 + .5) * 255, (nz / l * .5 + .5) * 255], -1).astype(np.uint8)
    return dict(albedo=albedo, normal=normal)

def save_rgb(name, arr):
    Image.fromarray(arr, 'RGB').save(os.path.join(ASSETS, name), optimize=True, compress_level=9)
def save_gray(name, arr):
    Image.fromarray(arr, 'L').save(os.path.join(ASSETS, name), optimize=True, compress_level=9)

def seam(a):
    """Max absolute difference between opposite edges (0 = perfectly tileable)."""
    return int(max(np.abs(a[0].astype(int) - a[-1].astype(int)).max(),
                   np.abs(a[:, 0].astype(int) - a[:, -1].astype(int)).max()))

def main():
    print(f'preset: {PRESET["name"]} engine={PRESET["engine"]} seed={SEED} size_m={PRESET["size_m"]}')
    print('growing pine_bark (2048²) …', flush=True)
    b = grow_bark()
    save_rgb('pine_bark.png', b['albedo'])
    save_rgb('pine_bark_nor_gl.png', b['normal'])
    save_gray('pine_bark_rough.png', b['rough'])
    save_gray('pine_bark_disp.png', b['disp'])
    print('growing FBM stone ground (2048²) …', flush=True)
    s = grow_stone()
    save_rgb('stone_ground.png', s['albedo'])
    save_rgb('stone_ground_nor_gl.png', s['normal'])
    # Runtime copy: a 512² version embedded in the single-file HTML build.
    Image.fromarray(s['albedo'], 'RGB').resize((512, 512), Image.LANCZOS).save(
        os.path.join(ASSETS, 'stone_ground_512.png'), optimize=True, compress_level=9)
    # PBR atlas for the game: RGB = tangent-space normal, A = roughness.
    # Packed into one RGBA PNG so a single sampler carries both PBR channels.
    nor = Image.fromarray(b['normal'], 'RGB').resize((512, 512), Image.LANCZOS)
    rough = Image.fromarray(b['rough'], 'L').resize((512, 512), Image.LANCZOS)
    pbr = nor.convert('RGBA')
    pbr.putalpha(rough)
    pbr.save(os.path.join(ASSETS, 'pbr_512.png'), optimize=True, compress_level=9)
    report = {
        'preset': PRESET['name'], 'seed': SEED, 'size': SIZE,
        'albedo': 'assets/pine_bark.png',
        'maps': ['pine_bark_nor_gl.png', 'pine_bark_rough.png', 'pine_bark_disp.png',
                 'stone_ground.png', 'stone_ground_nor_gl.png', 'stone_ground_512.png', 'pbr_512.png'],
        'seam_albedo': seam(b['albedo']), 'seam_normal': seam(b['normal']),
        'seam_stone': seam(s['albedo']),
        'seam_normal_mean': round(float(np.abs(b['normal'][0].astype(int) - b['normal'][-1].astype(int)).mean()), 2),
        'files': {f: os.path.getsize(os.path.join(ASSETS, f)) for f in os.listdir(ASSETS) if f.endswith('.png')},
    }
    with open(os.path.join(ASSETS, 'textures.json'), 'w') as f: json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))
    if max(report['seam_albedo'], report['seam_stone']) > 24 or report['seam_normal_mean'] > 8:
        print('WARNING: tile seams too strong', file=sys.stderr); sys.exit(1)

if __name__ == '__main__':
    main()
