"""Verify bounded gradient noise and its fBm consumer against unblocked evaluation."""
import unittest
from unittest.mock import patch

import numpy as np

from af_producer import materials_noise as noise


def original(u, v, nx, ny, seed, salt):
    a = noise.hash_grid(nx, ny, seed, salt) * 2 - 1
    b = noise.hash_grid(nx, ny, seed, salt + 7919) * 2 - 1
    length = np.sqrt(a * a + b * b) + np.float32(1e-6)
    return noise._gradient_block(u, v, nx, ny, (a / length).ravel(), (b / length).ravel())


class GradientMemory(unittest.TestCase):
    def compare(self, u, v, nx, ny, salt):
        before = (u.tobytes(), v.tobytes())
        expected = original(u, v, nx, ny, 42, salt)
        actual = noise.gradient(u, v, nx, ny, 42, salt)
        self.assertEqual(actual.dtype, expected.dtype)
        self.assertEqual(actual.shape, expected.shape)
        self.assertEqual(actual.tobytes(), expected.tobytes())
        with patch.object(noise, "gradient", original):
            expected_fbm = noise.fbm(u, v, nx, ny, 42, salt)
        actual_fbm = noise.fbm(u, v, nx, ny, 42, salt)
        self.assertEqual(actual_fbm.dtype, expected_fbm.dtype)
        self.assertEqual(actual_fbm.shape, expected_fbm.shape)
        self.assertEqual(actual_fbm.tobytes(), expected_fbm.tobytes())
        self.assertEqual((u.tobytes(), v.tobytes()), before)

    def test_exact_bytes_across_block_boundaries(self):
        rng = np.random.default_rng(42)
        for shape in ((1, 1), (63, 17), (64, 19), (65, 1), (129, 65), (257, 129)):
            for dtype in (np.float32, np.float64):
                for nx, ny in ((1, 1), (2, 5), (83, 67)):
                    for salt in (0, 19, 71):
                        u = rng.uniform(-2, 3, shape).astype(dtype)
                        v = rng.uniform(-2, 3, shape).astype(dtype)
                        for a, b in ((u, v), (u[::-1], v[::-1]),
                                     (np.asfortranarray(u), np.asfortranarray(v))):
                            with self.subTest(shape=shape, dtype=dtype, nx=nx, ny=ny, salt=salt):
                                self.compare(a, b, nx, ny, salt)

    def test_non_grid_and_broadcast_coordinates(self):
        x = np.linspace(-1, 1, 129)
        self.compare(x, x[::-1], 7, 9, 19)
        u, v = np.meshgrid(x, x[:65])
        self.compare(u, v[:1], 7, 9, 19)

    def test_read_only_coordinates(self):
        u, v = np.meshgrid(np.linspace(0, 1, 129), np.linspace(0, 1, 65))
        u.flags.writeable = v.flags.writeable = False
        self.compare(u, v, 7, 9, 19)


if __name__ == "__main__":
    unittest.main()
