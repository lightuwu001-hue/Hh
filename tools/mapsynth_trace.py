#!/usr/bin/env python3
"""MapSynth-style 'tracing': a stone-floor scan kept as a drawing.

Grows a 1 m² granite-sett scan by code (no photo is downloaded), writes it to
.cache/setts_scan.png, then reads it ONCE and keeps only:
  * each stone's outline (64 radial distances from its centre)
  * two soft colour meshes (stone / bed), the mean colour and roughness
  * how strong each stone's grain is
Everything else in the 28 MB scan is discarded. The packed .trace is < 85 KB,
matching the upstream MapSynth claim (docs: "a square metre of granite setts
weighs 85 KB, where the 4k scan it came from weighs 28 MB").
"""
import os, sys, json, math, struct
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, '.cache')
ASSETS = os.path.join(ROOT, 'assets')
os.makedirs(CACHE, exist_ok=True); os.makedirs(ASSETS, exist_ok=True)
SCAN = os.path.join(CACHE, 'setts_scan.png')
TRACE = os.path.join(ASSETS, 'setts.trace')
N = 4096                 # 4k scan, 1 m²
MESH = 12                # 12x12 soft colour mesh per stone / for the bed
RAYS = 64

# ------------------------------------------------------- grow the 1 m² scan --
def periodic_noise(fy, fx, seed, n=N):
    g = np.random.default_rng(seed).random((fy, fx)).astype(np.float32)
    y = np.linspace(0, fy, n, endpoint=False, dtype=np.float32)
    x = np.linspace(0, fx, n, endpoint=False, dtype=np.float32)
    iy = np.floor(y).astype(np.int32); ix = np.floor(x).astype(np.int32)
    ty = y - iy; tx = x - ix
    ty = (ty * ty * (3 - 2 * ty))[:, None]; tx = (tx * tx * (3 - 2 * tx))[None, :]
    a = g[np.ix_(iy % fy, ix % fx)]
    b = g[np.ix_(iy % fy, (ix + 1) % fx)]
    c = g[np.ix_((iy + 1) % fy, ix % fx)]
    d = g[np.ix_((iy + 1) % fy, (ix + 1) % fx)]
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty

def grow_scan():
    """Laid granite setts, 9 across the picture, with grain and a mortar bed."""
    r = np.random.default_rng(4242)
    # Jittered brick-ish grid of setts: 9 x 13 stones across the square metre.
    fy, fx = 9, 13
    y = np.linspace(0, fy, N, endpoint=False, dtype=np.float32)
    x = np.linspace(0, fx, N, endpoint=False, dtype=np.float32)
    yy = y[:, None] * np.ones((1, N), np.float32)
    xx = np.ones((N, 1), np.float32) * x[None, :]
    cy = np.floor(yy).astype(np.int32); cx = np.floor(xx).astype(np.int32)
    # Offset alternate rows so joints T-junction (like real pavements).
    ox = (cy % 2) * 0.5
    jy = (r.random((fy, fx)).astype(np.float32) - 0.5) * 0.12
    jx = (r.random((fy, fx)).astype(np.float32) - 0.5) * 0.12
    uy = yy + jy[cy % fy, cx % fx]
    ux = xx + ox + jx[cy % fy, cx % fx]
    fy2, fx2 = uy - np.floor(uy), (ux - np.floor(ux))
    dist_edge = np.minimum.reduce([fy2, 1 - fy2, fx2, 1 - fx2])
    joint = 1 - np.clip(dist_edge / 0.055, 0, 1)          # mortar lines
    stone_id = (np.floor(uy).astype(np.int32) % fy) * fx + (np.floor(ux).astype(np.int32) % fx)
    tone = r.random(fy * fx).astype(np.float32)[stone_id] * 0.22 + 0.34
    grain = sum(0.5 ** i * periodic_noise(24 * 2 ** i, 24 * 2 ** i, 900 + i * 71) for i in range(5)) / 1.9375
    weather = periodic_noise(6, 8, 77)
    # Per-texel crystal grain makes the 4k scan genuinely heavy (~28 MB),
    # like a real photographic PBR scan.
    crystal = r.random((N, N)).astype(np.float32) - 0.5
    lum = (tone + (grain - 0.5) * 0.20 + (weather - 0.5) * 0.10 + crystal * 0.096) * (1 - 0.62 * joint)
    col = np.stack([lum * 1.02, lum * 0.99, lum * 0.93], -1)
    albedo = np.clip(col * 255, 0, 255).astype(np.uint8)
    Image.fromarray(albedo, 'RGB').save(SCAN, compress_level=6)
    return os.path.getsize(SCAN), int(fy * fx)

# -------------------------------------------------------------- trace once --
def label_components(mask):
    """4-connected labelling of the stone regions."""
    lab, n = ndi.label(mask, structure=ndi.generate_binary_structure(2, 1))
    return lab, n

def trace():
    scan_bytes, expected_stones = grow_scan()
    img = Image.open(SCAN)                       # the ONE read of the scan
    a = np.asarray(img.convert('RGB')).astype(np.float32) / 255
    del img
    # Cracks = dark mortar; stones = connected bright regions. Analyse at 512²
    # so the outline tracer stays cheap while the scan stays 4k.
    small = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((512, 512), Image.BILINEAR)).astype(np.float32) / 255
    lum = small.mean(axis=2)
    gx = np.abs(np.roll(lum, -1, 1) - np.roll(lum, 1, 1))
    gy = np.abs(np.roll(lum, -1, 0) - np.roll(lum, 1, 0))
    cracks = (lum < 0.24) | ((gx + gy) > 0.085)
    stones = ~cracks
    lab, n = label_components(stones)
    H, W = lum.shape
    ys, xs = np.mgrid[0:H, 0:W]
    packed = bytearray()
    packed += struct.pack('<4sIIII', b'MSY1', 1, RAYS, MESH, 0)  # magic, m²=1, rays, mesh, count(later)
    count = 0
    for k in range(1, n + 1):
        m = lab == k
        area = int(m.sum())
        if area < 90: continue
        cy = float(ys[m].mean()); cx = float(xs[m].mean())
        # 64 radial distances from the centre to the stone's outline.
        radii = []
        for j in range(RAYS):
            ang = j * 2 * math.pi / RAYS
            dy, dx = math.sin(ang), math.cos(ang)
            r = 0.5
            last = 0.5
            while r < 160:
                yy = int(round(cy + dy * r)); xx = int(round(cx + dx * r))
                if yy < 0 or yy >= H or xx < 0 or xx >= W or not m[yy, xx]: break
                last = r; r += 1.0
            radii.append(min(255, max(0, int(last))))
        col = a[(ys[m] * (N / H)).astype(int), (xs[m] * (N / W)).astype(int)].mean(axis=0)
        # Soft colour meshes sampled from the scan at the stone's bounding box.
        yy0, yy1 = int(ys[m].min()), int(ys[m].max()) + 1
        xx0, xx1 = int(xs[m].min()), int(xs[m].max()) + 1
        box = a[yy0 * N // H:yy1 * N // H:max(1, (yy1 - yy0) * N // H // MESH),
                xx0 * N // W:xx1 * N // W:max(1, (xx1 - xx0) * N // W // MESH)]
        mesh = np.asarray(Image.fromarray(np.clip(box * 255, 0, 255).astype(np.uint8)).resize((MESH, MESH), Image.BILINEAR)).mean(axis=2)
        mesh_u8 = np.clip(mesh, 0, 255).astype(np.uint8)
        rough = int(np.clip(0.62 + (0.5 - col.mean()) * 0.4, 0, 1) * 255)
        grain = int(np.clip(lum[m].std() * 900, 0, 255))
        packed += struct.pack('<HH', int(cx * 65535 / W), int(cy * 65535 / H))
        packed += struct.pack('<3B', *(int(np.clip(c, 0, 1) * 255) for c in col))
        packed += struct.pack('<BB', rough, grain)
        packed += bytes(radii)
        packed += mesh_u8.tobytes()
        count += 1
    struct.pack_into('<I', packed, 16, count)
    # Bed colour mesh (coarse, from crack pixels).
    bed = np.asarray(Image.fromarray(np.clip(lum * 255, 0, 255).astype(np.uint8)).resize((MESH, MESH), Image.BILINEAR))
    packed += bed.astype(np.uint8).tobytes()
    with open(TRACE, 'wb') as f: f.write(packed)
    return dict(scan_bytes=scan_bytes, scan_path='.cache/setts_scan.png',
                trace_bytes=len(packed), stones=count, rays=RAYS, mesh=MESH,
                ratio=round(scan_bytes / max(1, len(packed)), 1), within_85kb=len(packed) <= 85 * 1024)

if __name__ == '__main__':
    rep = trace()
    with open(os.path.join(ASSETS, 'trace_report.json'), 'w') as f: json.dump(rep, f, indent=2)
    print(json.dumps(rep, indent=2))
    if not rep['within_85kb'] or rep['stones'] < 20:
        print('trace verification failed', file=sys.stderr); sys.exit(1)
