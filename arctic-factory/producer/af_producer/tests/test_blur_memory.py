"""Check the optimized shared blur against the original algorithm."""
import unittest

import numpy as np

from af_producer.materials_noise import blur


def original(field, sigma_texels):
    radius = max(1, int(round(sigma_texels)))
    out = field.astype(np.float64)
    for axis in (0, 1):
        n = out.shape[axis]
        r = min(radius, (n - 1) // 2)
        for _ in range(3):
            pad = np.take(out, np.arange(-r - 1, n + r) % n, axis=axis)
            c = np.cumsum(pad, axis=axis)
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            out = (hi - lo) / (2 * r + 1)
    return out.astype(np.float32)


class BlurMemory(unittest.TestCase):
    def test_exact_bytes_and_no_input_mutation(self):
        rng = np.random.default_rng(42)
        for shape in ((1, 1), (1, 7), (9, 1), (3, 5), (64, 128),
                      (129, 65), (32, 64, 3)):
            for dtype in (np.float32, np.float64, np.int16):
                for sigma in (0, .5, 1, 2.4, 12, 1000):
                    x = (rng.standard_normal(shape) * 30).astype(dtype)
                    for field in (x, x[::-1], np.asfortranarray(x)):
                        with self.subTest(shape=shape, dtype=dtype, sigma=sigma):
                            before = field.tobytes()
                            expected = original(field, sigma)
                            actual = blur(field, sigma)
                            self.assertEqual(actual.dtype, expected.dtype)
                            self.assertEqual(actual.shape, expected.shape)
                            self.assertEqual(actual.tobytes(), expected.tobytes())
                            self.assertTrue(actual.flags.c_contiguous)
                            self.assertEqual(field.tobytes(), before)

    def test_read_only_input(self):
        field = np.arange(63, dtype=np.float64).reshape(7, 9)
        field.flags.writeable = False
        self.assertEqual(blur(field, 3).tobytes(), original(field, 3).tobytes())


if __name__ == "__main__":
    unittest.main()
