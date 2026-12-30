"""Deterministic PNG encoder (standard library + NumPy).

8-bit RGB or 16-bit grayscale, no ancillary chunks except sRGB on colour maps.
Bytes depend only on the pixels and on the zlib build.
"""
from __future__ import annotations

import struct
import zlib

import numpy as np


def _chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def encode_png(pixels: np.ndarray, srgb: bool = False, level: int = 6) -> bytes:
    """Encode (H, W, 3) uint8 as RGB or (H, W) uint16 as grayscale."""
    pixels = np.asarray(pixels)
    if pixels.ndim == 3 and pixels.shape[2] == 3 and pixels.dtype == np.uint8:
        depth, colour, bpp, raw = 8, 2, 3, pixels
    elif pixels.ndim == 2 and pixels.dtype == np.uint16:
        depth, colour, bpp, raw = 16, 0, 2, pixels.astype(">u2")
    else:
        raise ValueError("expected (H, W, 3) uint8 or (H, W) uint16 pixels")
    height, width = pixels.shape[:2]
    if height < 1 or width < 1:
        raise ValueError("empty image")
    rows = np.frombuffer(raw.tobytes(), np.uint8).reshape(height, -1)
    # Up filter on every row but the first: cheap to compute and good on noise.
    up = rows.copy()
    up[1:] -= rows[:-1]
    # Sub filter; keep per row whichever has the smaller absolute sum.
    sub = rows.copy()
    sub[:, bpp:] -= rows[:, :-bpp]
    cost_up = np.abs(up.view(np.int8).astype(np.int32)).sum(1)
    cost_sub = np.abs(sub.view(np.int8).astype(np.int32)).sum(1)
    use_sub = cost_sub <= cost_up
    out = np.empty((height, rows.shape[1] + 1), np.uint8)
    out[:, 0] = np.where(use_sub, 1, 2)
    out[:, 1:] = np.where(use_sub[:, None], sub, up)
    data = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, depth, colour, 0, 0, 0))
    if srgb:
        data += _chunk(b"sRGB", b"\0")
    return data + _chunk(b"IDAT", zlib.compress(out.tobytes(), level)) + _chunk(b"IEND", b"")
