"""CC0 scans of real surfaces that recipes build on. Files and receipts are in `sources/`.

A scan is read at the resolution of the map, by averaging whole texels, and only after its bytes agree with the hash here.
"""
from __future__ import annotations

import hashlib
from functools import lru_cache
from pathlib import Path

import numpy as np

from .materials_png import decode_png

FOLDER = Path(__file__).resolve().parents[2] / "sources" / "scans"
SCANS = {
    "marble-cliff-05": {
        "receipt": "SRC-AF-POLYHAVEN-MARBLE-CLIFF-05",
        "tileMetres": 20.0,
        # The height file has no unit. Fitted to the slopes of the normal map that comes with it; correlation 0.92.
        "heightMetres": 1.28,
        "sha256": {
            "color": "71b3c70110955b6b2d991af042c8529f606a1aeb3e7c8530330476f5e125c059",
            "height": "768f936e0ac929c906040e0e232494e6574558551fd2b3dbedca6ffd65ad90e2",
        },
    },
}


@lru_cache(maxsize=None)
def _read(name: str, key: str) -> np.ndarray:
    data = (FOLDER / name / f"{key}.png").read_bytes()
    if hashlib.sha256(data).hexdigest() != SCANS[name]["sha256"][key]:
        raise ValueError(f"scan {name}/{key}.png has other bytes than expected")
    return decode_png(data)


def _resample(x: np.ndarray, resolution: int) -> np.ndarray:
    size = x.shape[0]
    if resolution <= size:
        k = size // resolution
        return x.reshape(resolution, k, resolution, k, -1).mean((1, 3))
    for _ in range((resolution // size).bit_length() - 1):        # periodic, linear
        for axis in (0, 1):
            after, before = np.roll(x, -1, axis), np.roll(x, 1, axis)
            pair = np.stack([0.75 * x + 0.25 * before, 0.75 * x + 0.25 * after], axis + 1)
            shape = list(x.shape)
            shape[axis] *= 2
            x = pair.reshape(shape)
    return x


def scan(name: str, resolution: int) -> tuple[np.ndarray, np.ndarray]:
    """Linear colour (H, W, 3) and height in metres (H, W), float32, periodic, about a mean height of 0."""
    c = _read(name, "color") / 255.0
    c = np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))
    h = _read(name, "height")[..., None] * (SCANS[name]["heightMetres"] / 65535)
    h = _resample(h, resolution)[..., 0]
    return _resample(c, resolution).astype(np.float32), (h - h.mean()).astype(np.float32)
