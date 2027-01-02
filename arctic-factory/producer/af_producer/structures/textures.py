"""AF-MATERIAL-002: seamless surface sets for structures.

    python -m af_producer.structures.textures --profile fixture|full --seed N --out DIR

writes materials.json and <surface>/{baseColor,normal,orm,paint}.png. Output bytes depend on seed, profile, NumPy and zlib only.
"""
import argparse
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from ..materials import _plain, linear_to_srgb, normal_from_height
from ..materials_noise import blur
from ..materials_png import encode_png
from .surfaces import SURFACES
from .textures_recipes import CELLS, RECIPES, Grid

ASSET_ID = "AF-MATERIAL-002"
PROFILES = {"fixture": 128, "full": 1024}
ESTIMATE = {"basis": "artistic estimate", "references": []}
# description, linear albedo range, roughness range
RANGES = {
    "painted-boards": ("Lapped cladding 14 cm wide; the colour is the grey wood under the paint.", (.03, .60), (.65, .95)),
    "timber": ("Bare planks 15 cm wide, silvered, with checks and knots.", (.03, .75), (.65, .95)),
    "painted-steel": ("Welded plate, 2 by 1.33 m, dished between frames; the colour is the rust under the paint.", (.02, .40), (.60, .95)),
    "corrugated": ("Trapezoidal sheet, 7.7 cm pitch; the colour is dull zinc and rust under the paint.", (.03, .55), (.42, .95)),
    "concrete": ("Board-marked concrete with pores, stains and hairline cracks.", (.05, .80), (.70, .97)),
    "concrete-paving": ("Dense cement matrix with fine mineral aggregate; no cast-wall marks or baked joints.", (.35, .65), (.65, .90)),
    "road-paint": ("Traffic marking coating with muted aggregate, abrasion and matte binder.", (.28, .90), (.55, .93)),
    "roofing": ("Bitumen felt with mineral grit in strips of one metre.", (.04, .80), (.65, .98)),
    "masonry": ("Mortared rubble, stones of 20 to 50 cm.", (.04, .80), (.72, .97)),
    "metal": ("Galvanised steel with weathered spangle; the colour is its reflectance.", (.15, .80), (.30, .80)),
    "moulded": ("Smooth plastic, glass fibre, rubber or cloth.", (.45, .90), (.35, .75)),
    "facade-coating": ("Clean satin architectural coating; tint supplies the colour.", (.86, .96), (.40, .60)),
    "coated-aluminium": ("Satin dielectric coating on aluminium profiles.", (.86, .96), (.27, .45)),
    "brushed-stainless": ("Neutral exposed stainless steel with fine brushing.", (.45, .68), (.22, .45)),
    "brick": ("Facing brick of 21 by 5.5 cm in stretcher bond, a light grey that the tint colours.", (.12, .85), (.60, .96)),
    "solar": ("Dark silicon cells of 17 cm under smooth dielectric glass; narrow subsurface conductors.", (.015, .18), (.15, .32)),
    "asphalt": ("Worn asphalt, stones of 5 to 14 mm in tar, with hairline cracks and polished patches.", (.02, .45), (.55, .96)),
    "foliage": ("Needles and leaf edges, a grey that the tint colours.", (.06, .75), (.55, .92)),
}


def _occlusion(height, texel, strength):
    total = np.zeros(height.shape, np.float64)
    for radius in (.012, .045, .15):
        sigma = radius / texel
        if sigma >= .5:
            total += np.clip((blur(height, sigma) - height) / radius, 0, 1)
    return 1 - np.clip(strength * total, 0, .8)


def _rank(field):
    """Replace values by their rank from 0 to 1, so that a threshold t bares exactly the share t of the surface."""
    out = np.empty(field.size, np.float64)
    out[np.argsort(field, axis=None, kind="stable")] = (np.arange(field.size) + .5) / field.size
    return out.reshape(field.shape)


def _unorm8(x):
    return np.floor(np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)


def build_surface(name, resolution, seed, tile):
    """The four maps of one surface as uint8 RGB. Row 0 is v = 0."""
    stream = (seed * 1000003 + int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], "big")) & 0xFFFFFFFF
    albedo, height, rough, cavity, hold = RECIPES[name](Grid(resolution, stream, tile))
    _, (lo, hi), (r_lo, r_hi) = RANGES[name]; height = height.astype(np.float64)
    ones = np.ones(height.shape); texel = tile / resolution
    return {
        "baseColor": _unorm8(linear_to_srgb(np.clip(albedo, lo, hi).astype(np.float64))),
        "normal": _unorm8(normal_from_height(height, texel) * .5 + .5),
        "orm": _unorm8(np.stack([_occlusion(height, texel, cavity), np.clip(rough, r_lo, r_hi), ones * (name in {"metal", "brushed-stainless"})], -1)),
        "paint": np.repeat(_unorm8(ones if hold is None else _rank(hold))[..., None], 3, 2),
    }


def _describe(root, index, name, tile, resolution, seed):
    maps, files = build_surface(name, resolution, seed, tile), {}
    channels = {"baseColor": "rgb", "normal": "tangent-space xyz, OpenGL +Y", "orm": "r occlusion, g roughness, b metalness",
                "paint": "grey: share of the surface that flakes before this point; 1 everywhere means never painted"}
    (root / name).mkdir(parents=True, exist_ok=True)
    for key, pixels in maps.items():
        data = encode_png(pixels, srgb=key == "baseColor"); (root / name / f"{key}.png").write_bytes(data)
        files[key] = {"path": f"{name}/{key}.png", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "mediaType": "image/png",
                      "colorSpace": "srgb" if key == "baseColor" else "linear", "bitDepth": 8, "channels": channels[key]}
    text, albedo, rough = RANGES[name]; c = maps["baseColor"] / 255.0
    linear = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return {"name": name, "description": text, "surfaceIndex": index, "tileMetres": tile, "resolution": resolution, "texelsPerMetre": resolution / tile,
            "piecesPerTile": CELLS[name], "painted": bool(maps["paint"].min() < 255), "maps": files,
            "albedoRange": {"linear": albedo, **ESTIMATE}, "roughnessRange": {"perceptual": rough, **ESTIMATE},
            "measured": {"albedoMeanLinear": [float(x) for x in linear.mean((0, 1))], "roughnessMean": float(maps["orm"][..., 1].mean() / 255)}}


def write_library(out, profile="full", seed=11, threads=4):
    """Generate every textured surface into `out` and return the manifest."""
    if profile not in PROFILES:
        raise ValueError(f"unknown profile {profile!r}; expected one of {', '.join(PROFILES)}")
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= 0xFFFFFFFF:
        raise ValueError("seed must be an integer from 0 to 4294967295")
    root, jobs = Path(out), [(i, name, tile) for i, (name, tile) in enumerate(SURFACES) if tile is not None]
    with ThreadPoolExecutor(max(1, min(threads, 4))) as pool:
        items = list(pool.map(lambda job: _describe(root, *job, PROFILES[profile], seed), jobs))
    meta = _plain({
        "schemaVersion": 1, "assetId": ASSET_ID, "profile": profile, "seed": seed,
        "surfaceLayout": "road-paint-v1",
        "origin": "original procedural work; no third-party textures or data",
        "provenance": "Synthesised from seeded noise by af_producer.structures.textures; no photographs, scans or product designs were used.",
        "conventions": {
            "uv": "glTF: u right, v down, in metres / tileMetres; image row 0 is v = 0",
            "direction": "boards, planks and strips run along u; ridges, streaks and drips run along v, down the wall",
            "paint": "ranked, so a threshold t bares the share t of the area; the vertex tint is the paint, baseColor what is under it",
            "tint": "on surfaces without paint the tint multiplies baseColor, which is therefore a light example of its kind",
            "pieces": "piecesPerTile counts whole boards, plates or strips along u and v, for variation per piece",
        },
        "materials": items,
    })
    (root / "materials.json").write_bytes(json.dumps(meta, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode())
    return meta


def main(argv=None):
    ap = argparse.ArgumentParser(prog="af_producer.structures.textures", description=__doc__.splitlines()[0])
    ap.add_argument("--profile", choices=sorted(PROFILES), default="full")
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--threads", type=int, default=4)
    a = ap.parse_args(argv); start = time.perf_counter()
    meta = write_library(a.out, a.profile, a.seed, a.threads)
    size = sum(m["bytes"] for item in meta["materials"] for m in item["maps"].values())
    print(f"{len(meta['materials'])} surfaces, {PROFILES[a.profile]} px, {size / 1e6:.2f} MB, {time.perf_counter() - start:.1f} s")


if __name__ == "__main__":
    main()
