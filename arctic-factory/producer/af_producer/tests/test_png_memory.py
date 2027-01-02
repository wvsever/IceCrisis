"""Verify bounded PNG filtering against the original whole-image algorithm."""
import struct
import unittest
import zlib

import numpy as np

from af_producer.materials_png import _chunk, decode_png, encode_png


def original(pixels, srgb=False, level=6):
    height, width = pixels.shape[:2]
    depth, colour, bpp = (8, 2, 3) if pixels.ndim == 3 else (16, 0, 2)
    raw = pixels if depth == 8 else pixels.astype(">u2")
    rows = np.frombuffer(raw.tobytes(), np.uint8).reshape(height, -1)
    up = rows.copy()
    up[1:] -= rows[:-1]
    sub = rows.copy()
    sub[:, bpp:] -= rows[:, :-bpp]
    use_sub = np.abs(sub.view(np.int8).astype(np.int32)).sum(1) <= np.abs(up.view(np.int8).astype(np.int32)).sum(1)
    out = np.empty((height, rows.shape[1] + 1), np.uint8)
    out[:, 0] = np.where(use_sub, 1, 2)
    out[:, 1:] = np.where(use_sub[:, None], sub, up)
    data = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, depth, colour, 0, 0, 0))
    if srgb:
        data += _chunk(b"sRGB", b"\0")
    return data + _chunk(b"IDAT", zlib.compress(out.tobytes(), level)) + _chunk(b"IEND", b"")


class PngMemory(unittest.TestCase):
    def test_exact_bytes_at_block_boundaries(self):
        rng = np.random.default_rng(42)
        for height in (1, 63, 64, 65, 129):
            for width in (1, 7, 128):
                for pixels in (
                    rng.integers(0, 256, (height, width, 3), dtype=np.uint8),
                    rng.integers(0, 65536, (height, width), dtype=np.uint16),
                ):
                    for srgb, level in ((False, 0), (False, 6), (True, 9)):
                        with self.subTest(shape=pixels.shape, srgb=srgb, level=level):
                            encoded = encode_png(pixels, srgb, level)
                            self.assertEqual(encoded, original(pixels, srgb, level))
                            np.testing.assert_array_equal(decode_png(encoded), pixels)

    def test_all_compression_levels_across_deflate_blocks(self):
        rng = np.random.default_rng(42)
        for pixels in (
            rng.integers(0, 256, (257, 513, 3), dtype=np.uint8),
            rng.integers(0, 65536, (257, 513), dtype=np.uint16),
            np.tile(np.arange(513, dtype=np.uint16), (257, 1)),
        ):
            for level in range(-1, 10):
                with self.subTest(shape=pixels.shape, level=level):
                    self.assertEqual(encode_png(pixels, level=level), original(pixels, level=level))

    def test_up_filter_crosses_block_boundary(self):
        pixels = np.tile(np.arange(128, dtype=np.uint8)[None, :, None], (130, 1, 3))
        self.assertEqual(encode_png(pixels), original(pixels))

    def test_signed_extreme_and_noncontiguous_pixels(self):
        pixels = np.resize(np.array([0, 128, 255, 127], dtype=np.uint8), (129, 8, 3))
        pixels = pixels[:, ::2, :]
        self.assertEqual(encode_png(pixels), original(pixels))


if __name__ == "__main__":
    unittest.main()
