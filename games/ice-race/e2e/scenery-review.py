"""Validate original PNG evidence and create a separate labelled review sheet."""
import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

source, output = map(Path, sys.argv[1:3])
manifest = json.loads((source / "manifest.json").read_text())
cases = manifest["expectedCases"]
captures = manifest["captures"]
if manifest["issues"] or len(cases) != len(set(cases)) or [c["id"] for c in captures] != cases:
    raise ValueError("Incomplete or inconsistent capture catalogue")
if {p.name for p in source.glob("*.png")} != {c + ".png" for c in cases}:
    raise ValueError("Missing or unexpected PNG evidence")
backend = manifest["backend"]["actual"]
if backend not in ("webgpu", "webgl2") or backend != manifest["backend"]["requested"]:
    raise ValueError("Wrong backend")
width, height = manifest["width"], manifest["height"]
if (width, height) != (1920, 1080):
    raise ValueError("Expected full-HD evidence")
thumb_w, thumb_h, row_h = 480, 270, 294
sheet = Image.new("RGB", (3 * thumb_w, 36 + ((len(cases) + 2) // 3) * row_h), "#171717")
draw = ImageDraw.Draw(sheet)
draw.text((10, 10), f"Ice Race | {manifest['commit']} | {len(cases)} views | {backend} | {manifest['graphics']}", fill="white")
hashes = set()
for i, capture in enumerate(captures):
    if capture["file"] != capture["id"] + ".png" or capture["backend"] != backend:
        raise ValueError("Wrong screenshot identity/backend")
    data = (source / capture["file"]).read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if digest != capture["sha256"] or digest in hashes or len(data) != capture["bytes"]:
        raise ValueError("Corrupt or duplicated screenshot")
    hashes.add(digest)
    with Image.open(io.BytesIO(data)) as original:
        if original.format != "PNG" or original.size != (width, height):
            raise ValueError("Wrong image format or dimensions")
        original.load()
        preview = original.convert("RGB").resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        x, y = (i % 3) * thumb_w, 36 + (i // 3) * row_h
        sheet.paste(preview, (x, y))
        draw.text((x + 6, y + thumb_h + 4), capture["id"], fill="white")
output.parent.mkdir(parents=True, exist_ok=True)
sheet.save(output, quality=92)
print(f"Verified {len(captures)} original PNGs; review sheet: {output}")
