#!/usr/bin/env python3
"""Create ten separate, compact PNG textures with a 100,000-byte total budget.

The original assets are never modified. The output folder contains individual
PNGs; the ZIP contains the same ten files for convenient download. Both the
sum of PNG bytes and the ZIP bytes are checked against 100,000 bytes.
"""
from __future__ import annotations

from io import BytesIO
from pathlib import Path
import zipfile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets"
OUT = ROOT / "textures-100kb"
ZIP_PATH = ROOT / "textures-100kb.zip"
LIMIT = 100_000


def encode(image: Image.Image, colors: int) -> bytes:
    if image.mode != "L" and colors:
        method = (Image.Quantize.FASTOCTREE if image.mode == "RGBA"
                  else Image.Quantize.MEDIANCUT)
        image = image.quantize(colors=colors, method=method)
    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True, compress_level=9)
    return buffer.getvalue()


def build_items(max_dimension: int, colors: int):
    items = []
    for source in sorted(SOURCE.rglob("*.png")):
        with Image.open(source) as opened:
            opened.load()
            if opened.mode == "RGBA":
                image = opened.convert("RGBA")
            elif opened.mode == "L":
                image = opened.convert("L")
            else:
                image = opened.convert("RGB")
        image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
        data = encode(image, colors)
        items.append({
            "name": source.name,
            "source": str(source.relative_to(ROOT)),
            "data": data,
            "size": len(data),
            "width": image.width,
            "height": image.height,
            "mode": image.mode,
        })
    return items


def zip_bytes(items) -> bytes:
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED,
                         compresslevel=9) as archive:
        for item in items:
            info = zipfile.ZipInfo(f"textures-100kb/{item['name']}",
                                   date_time=(2026, 12, 30, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o600 << 16
            archive.writestr(info, item["data"], compress_type=zipfile.ZIP_DEFLATED,
                             compresslevel=9)
    return buffer.getvalue()


def main() -> None:
    sources = sorted(SOURCE.rglob("*.png"))
    if len(sources) != 10:
        raise SystemExit(f"expected 10 source PNGs, found {len(sources)}")

    # Prefer the highest resolution/colour count that fits both budgets.
    selected = None
    for max_dimension, colors in [(128, 64), (128, 32), (96, 64), (96, 32), (64, 64)]:
        items = build_items(max_dimension, colors)
        png_total = sum(item["size"] for item in items)
        zipped = zip_bytes(items)
        if png_total <= LIMIT and len(zipped) <= LIMIT:
            selected = (items, zipped, max_dimension, colors)
            break
    if selected is None:
        raise SystemExit("could not fit textures within 100,000 bytes")

    items, zipped, max_dimension, colors = selected
    OUT.mkdir(parents=True, exist_ok=True)
    # Only remove old PNGs in this generated output folder, never source assets.
    for old in OUT.glob("*.png"):
        old.unlink()
    for item in items:
        (OUT / item["name"]).write_bytes(item["data"])
    ZIP_PATH.write_bytes(zipped)

    png_total = sum(item["size"] for item in items)
    print(f"textures-100kb/: {len(items)} PNGs · {png_total} bytes total")
    print(f"textures-100kb.zip: {len(zipped)} bytes")
    for item in items:
        print(f"  {item['name']}: {item['width']}x{item['height']} · {item['size']} bytes · {item['mode']}")


if __name__ == "__main__":
    main()
