"""Verify bounded Worley noise against an unblocked evaluation."""
import unittest

import numpy as np

from af_producer.materials_noise import cellular, hash_grid, _cellular_block


def original(u, v, nx, ny, seed, salt, jitter):
    px = (hash_grid(nx, ny, seed, salt) - 0.5) * np.float32(jitter) + 0.5
    py = (hash_grid(nx, ny, seed, salt + 7919) - 0.5) * np.float32(jitter) + 0.5
    return _cellular_block(u, v, nx, ny, px.ravel(), py.ravel())


class CellularMemory(unittest.TestCase):
    def compare(self, u, v, nx, ny, jitter):
        before = (u.tobytes(), v.tobytes())
        expected = original(u, v, nx, ny, 42, 19, jitter)
        actual = cellular(u, v, nx, ny, 42, 19, jitter)
        self.assertEqual(len(actual), 5)
        for a, b in zip(actual, expected):
            self.assertEqual(a.shape, b.shape)
            self.assertEqual(a.dtype, b.dtype)
            self.assertEqual(a.tobytes(), b.tobytes())
        self.assertEqual((u.tobytes(), v.tobytes()), before)

    def test_exact_bytes_across_block_boundaries(self):
        rng = np.random.default_rng(42)
        for shape in ((1, 1), (63, 17), (64, 19), (65, 1), (129, 65), (257, 129)):
            for dtype in (np.float32, np.float64):
                for nx, ny in ((1, 1), (2, 5), (83, 67)):
                    for jitter in (0, .9, 1):
                        u = rng.uniform(-2, 3, shape).astype(dtype)
                        v = rng.uniform(-2, 3, shape).astype(dtype)
                        for a, b in ((u, v), (u[::-1], v[::-1]),
                                     (np.asfortranarray(u), np.asfortranarray(v))):
                            with self.subTest(shape=shape, dtype=dtype, nx=nx, ny=ny, jitter=jitter):
                                self.compare(a, b, nx, ny, jitter)

    def test_legacy_non_grid_inputs(self):
        u = np.linspace(-1, 1, 129)
        self.compare(u, u[::-1], 7, 9, .9)
        u, v = np.meshgrid(u, u[:65])
        self.compare(u, v[:1], 7, 9, .9)

    def test_read_only_inputs(self):
        u, v = np.meshgrid(np.linspace(0, 1, 129), np.linspace(0, 1, 65))
        u.flags.writeable = v.flags.writeable = False
        self.compare(u, v, 7, 9, .9)


if __name__ == "__main__":
    unittest.main()
