"""AF-MATERIAL-001: seamless PBR tile sets for rock, snow, sea ice, glacial ice.

    python -m af_producer.materials --profile fixture|full --seed N --out DIR

writes materials.json and <material>/{baseColor,normal,orm,height}.png. Output
bytes depend on seed, profile, the scans in sources/, NumPy and zlib only. Standard library + NumPy.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .materials_data import ASSET_ID, MACRO_VARIATION, MATERIALS, REFERENCES, SCALAR_DOCS
from .materials_noise import blur
from .materials_png import encode_png
from .materials_recipes import RECIPES
from .materials_scans import SCANS

SCHEMA_VERSION = 1
PROFILES = {"fixture": 128, "full": 1024}
MATERIAL_NAMES = tuple(sorted(MATERIALS))
TILE_METRES = {name: MATERIALS[name]["tileMetres"] for name in MATERIAL_NAMES}


@dataclass(frozen=True)
class MaterialMaps:
    """Quantised maps, ready to encode. Row 0 is the top of the image."""

    name: str
    resolution: int
    tile_metres: float
    height_metres: float
    base_color: np.ndarray  # (H, W, 3) uint8, sRGB
    normal: np.ndarray  # (H, W, 3) uint8, linear, +Y up the image
    orm: np.ndarray  # (H, W, 3) uint8, linear
    height: np.ndarray  # (H, W) uint16, linear


def linear_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def srgb_to_linear(x: np.ndarray) -> np.ndarray:
    return np.where(x <= 0.04045, x / 12.92, np.power((x + 0.055) / 1.055, 2.4))


def normal_from_height(height: np.ndarray, texel_metres: float) -> np.ndarray:
    """Unit tangent-space normals (OpenGL, +Y towards row 0) from metres."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * texel_metres)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * texel_metres)
    n = np.stack([-dx, dy, np.ones_like(dx)], -1).astype(np.float64)
    return n / np.sqrt((n * n).sum(-1, keepdims=True))


def _occlusion(height: np.ndarray, texel_metres: float, strength: float) -> np.ndarray:
    """Cavity occlusion: how far a texel sits below its surroundings."""
    total = np.zeros(height.shape, np.float64)
    for radius in (0.04, 0.12, 0.35):
        sigma = radius / texel_metres
        if sigma >= 0.5:
            total += np.clip((blur(height, sigma) - height) / radius, 0, 1)
    return 1 - np.clip(strength * total * 0.8, 0, 0.75)


def _unorm8(x: np.ndarray) -> np.ndarray:
    return np.floor(np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)


def _check(name: str, resolution: int, seed: int) -> None:
    if name not in MATERIALS:
        raise ValueError(f"unknown material {name!r}; expected one of {', '.join(MATERIAL_NAMES)}")
    if resolution not in (64, 128, 256, 512, 1024, 2048):
        raise ValueError("resolution must be a power of two from 64 to 2048")
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= 0xFFFFFFFF:
        raise ValueError("seed must be an integer from 0 to 4294967295")


def build_material(name: str, resolution: int, seed: int) -> MaterialMaps:
    """Synthesize one material in memory."""
    _check(name, resolution, seed)
    spec = MATERIALS[name]
    tile = spec["tileMetres"]
    texel = tile / resolution
    # Each material gets its own noise streams for the same user seed.
    stream = (seed * 1000003 + int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], "big")) & 0xFFFFFFFF
    albedo, height, roughness, cavity = RECIPES[name](resolution, stream, tile)
    lo, hi = spec["albedoRange"]["linear"]
    r_lo, r_hi = spec["roughnessRange"]["perceptual"]
    height = height.astype(np.float64)
    height -= height.min()
    # Round up to a millimetre so the JSON scale is short and exact.
    height_metres = float(np.ceil(height.max() * 1000) / 1000)
    orm = np.stack(
        [_occlusion(height, texel, cavity), np.clip(roughness, r_lo, r_hi), np.zeros_like(height)], -1
    )
    maps = MaterialMaps(
        name=name,
        resolution=resolution,
        tile_metres=tile,
        height_metres=height_metres,
        base_color=_unorm8(linear_to_srgb(np.clip(albedo, lo, hi).astype(np.float64))),
        normal=_unorm8(normal_from_height(height, texel) * 0.5 + 0.5),
        orm=_unorm8(orm),
        height=np.floor(height / height_metres * 65535 + 0.5).astype(np.uint16),
    )
    return maps


def _plain(value):
    """Integral floats become integers, as in the factory's canonical JSON."""
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    if isinstance(value, float):
        return int(value) if value.is_integer() else round(value, 6)
    return value


def _describe(maps: MaterialMaps, folder: Path, relative: str) -> dict:
    folder.mkdir(parents=True, exist_ok=True)
    encoded = {
        "baseColor": (encode_png(maps.base_color, srgb=True), "srgb", 8, "rgb"),
        "normal": (encode_png(maps.normal), "linear", 8, "tangent-space xyz, OpenGL +Y"),
        "orm": (encode_png(maps.orm), "linear", 8, "r occlusion, g roughness, b metalness"),
        "height": (encode_png(maps.height), "linear", 16, "metres = value / 65535 * heightMetres"),
    }
    files = {}
    for key, (data, space, bits, channels) in encoded.items():
        (folder / f"{key}.png").write_bytes(data)
        files[key] = {
            "path": f"{relative}/{key}.png",
            "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "mediaType": "image/png",
            "colorSpace": space,
            "bitDepth": bits,
            "channels": channels,
        }
    files["height"]["heightMetres"] = maps.height_metres
    linear = srgb_to_linear(maps.base_color / 255.0)
    rough = maps.orm[..., 1] / 255.0
    spec = MATERIALS[maps.name]
    return {
        "name": maps.name,
        "description": spec["description"],
        "tileMetres": maps.tile_metres,
        "resolution": maps.resolution,
        "texelsPerMetre": maps.resolution / maps.tile_metres,
        "maps": files,
        "scalars": spec["scalars"],
        "albedoRange": spec["albedoRange"],
        "roughnessRange": spec["roughnessRange"],
        "measured": {
            "albedoMeanLinear": [float(x) for x in linear.mean((0, 1))],
            "roughnessMean": float(rough.mean()),
            "heightMeanMetres": float(maps.height.mean() / 65535 * maps.height_metres),
        },
    }


def write_library(out: str | os.PathLike, profile: str = "full", seed: int = 1, threads: int = 2) -> dict:
    """Generate every material into `out` and return the manifest."""
    if profile not in PROFILES:
        raise ValueError(f"unknown profile {profile!r}; expected one of {', '.join(PROFILES)}")
    resolution = PROFILES[profile]
    _check(MATERIAL_NAMES[0], resolution, seed)
    root = Path(out)

    def one(name):
        return _describe(build_material(name, resolution, seed), root / name, name)

    with ThreadPoolExecutor(max(1, min(threads, 4))) as pool:
        materials = list(pool.map(one, MATERIAL_NAMES))
    manifest = _plain(
        {
            "schemaVersion": SCHEMA_VERSION,
            "assetId": ASSET_ID,
            "profile": profile,
            "seed": seed,
            "origin": "computed by project code; the rock derives from a CC0 scan, see scans",
            "scans": SCANS,
            "conventions": {
                "uv": "glTF: u right, v down, in metres / tileMetres; image row 0 is v = 0",
                "strata": "rock strata run along u; on cliffs map u horizontal, v down",
                "wind": "snow wind direction is +u",
            },
            "scalarDocs": SCALAR_DOCS,
            "references": REFERENCES,
            "macroVariation": MACRO_VARIATION,
            "materials": materials,
        }
    )
    text = json.dumps(manifest, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    (root / "materials.json").write_bytes(text.encode("utf-8"))
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="af_producer.materials", description=__doc__.splitlines()[0])
    parser.add_argument("--profile", choices=sorted(PROFILES), default="fixture")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args(argv)
    if not 0 <= args.seed <= 0xFFFFFFFF:
        parser.error("--seed must be from 0 to 4294967295")
    start = time.perf_counter()
    manifest = write_library(args.out, args.profile, args.seed, args.threads)
    elapsed = time.perf_counter() - start
    size = sum(m["bytes"] for item in manifest["materials"] for m in item["maps"].values())
    print(f"{len(manifest['materials'])} materials, {PROFILES[args.profile]} px, {size / 1e6:.2f} MB, measured {elapsed:.2f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
