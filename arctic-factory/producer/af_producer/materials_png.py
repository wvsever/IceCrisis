"""Deterministic PNG encoder, and a decoder for its own files (standard library + NumPy).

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
    rows = np.ascontiguousarray(raw).view(np.uint8).reshape(height, -1)
    # Bound filter scratch memory independently of image height. Preserve the
    # previous row across blocks so the chosen filters and PNG bytes do not change.
    # Stored (level 0) DEFLATE block boundaries depend on input chunking.
    # Retain the one-shot path there to preserve the original byte contract.
    compressor = zlib.compressobj(level) if level != 0 else None
    chunks = []
    out = np.empty((height, rows.shape[1] + 1), np.uint8) if compressor is None else None
    for start in range(0, height, 64):
        end = min(start + 64, height)
        block = rows[start:end]
        up = block.copy()
        up[1:] -= block[:-1]
        if start:
            up[0] -= rows[start - 1]
        sub = block.copy()
        sub[:, bpp:] -= block[:, :-bpp]
        # int16 safely represents abs(-128); sum still uses NumPy's wide accumulator.
        cost_up = np.abs(up.view(np.int8).astype(np.int16)).sum(1)
        cost_sub = np.abs(sub.view(np.int8).astype(np.int16)).sum(1)
        use_sub = cost_sub <= cost_up
        filtered = (out[start:end] if compressor is None
                    else np.empty((end - start, rows.shape[1] + 1), np.uint8))
        filtered[:, 0] = np.where(use_sub, 1, 2)
        filtered[:, 1:] = np.where(use_sub[:, None], sub, up)
        if compressor is not None:
            chunks.append(compressor.compress(filtered))
    if compressor is None:
        compressed = zlib.compress(out, level)
    else:
        chunks.append(compressor.flush())
        compressed = b"".join(chunks)
    data = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, depth, colour, 0, 0, 0))
    if srgb:
        data += _chunk(b"sRGB", b"\0")
    return data + _chunk(b"IDAT", compressed) + _chunk(b"IEND", b"")


def decode_png(data: bytes) -> np.ndarray:
    """Pixels of a file that encode_png() wrote: (H, W, 3) uint8 or (H, W) uint16. Other PNG files are refused."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG file")
    at, header, body = 8, None, b""
    while at < len(data):
        size, tag = struct.unpack(">I", data[at : at + 4])[0], data[at + 4 : at + 8]
        chunk = data[at + 8 : at + 8 + size]
        if struct.unpack(">I", data[at + 8 + size : at + 12 + size])[0] != zlib.crc32(tag + chunk):
            raise ValueError("damaged PNG file")
        if tag == b"IHDR":
            header = struct.unpack(">IIBBBBB", chunk)
        elif tag == b"IDAT":
            body += chunk
        at += 12 + size
    if header is None or header[2:] not in ((8, 2, 0, 0, 0), (16, 0, 0, 0, 0)):
        raise ValueError("expected an 8-bit RGB or a 16-bit grayscale PNG")
    width, height, depth = header[:3]
    bpp = 3 if depth == 8 else 2
    rows = np.frombuffer(zlib.decompress(body), np.uint8).reshape(height, width * bpp + 1)
    if not np.isin(rows[:, 0], (1, 2)).all():
        raise ValueError("unsupported PNG filter")
    out = rows[:, 1:].copy()
    for y in range(height):
        if rows[y, 0] == 1:
            out[y] = np.cumsum(out[y].reshape(width, bpp), 0, np.uint8).reshape(-1)
        elif y:
            out[y] += out[y - 1]
    return out.reshape(height, width, 3) if depth == 8 else out.view(">u2").astype(np.uint16)
