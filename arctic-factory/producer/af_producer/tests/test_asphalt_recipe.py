"""AFR-16: deterministic dry asphalt PBR recipe at CPU fixture and preview scales."""
import unittest
import numpy as np
from af_producer.structures.textures_recipes import Grid, asphalt


class AsphaltRecipeTest(unittest.TestCase):
    def test_seeded_finite_physical_ranges(self):
        for size in (128, 256):
            with self.subTest(size=size):
                a, h, r, cavity, paint = asphalt(Grid(size, 11, 4.0))
                self.assertEqual(a.shape, (size, size, 3))
                self.assertEqual(h.shape, (size, size))
                self.assertEqual(r.shape, h.shape)
                self.assertTrue(all(np.isfinite(v).all() for v in (a, h, r)))
                self.assertGreater(float(a.std()), .005)
                self.assertGreater(float(h.std()), .0001)
                self.assertGreater(float(r.std()), .005)
                self.assertGreaterEqual(float(r.min()), .55 - 1e-6)
                self.assertLessEqual(float(r.max()), .96 + 1e-6)
                self.assertLess(float(np.abs(h).max()), .012)
                self.assertEqual(cavity, 1.0)
                self.assertIsNone(paint)
                repeat = asphalt(Grid(size, 11, 4.0))
                other = asphalt(Grid(size, 12, 4.0))
                for i, v in enumerate((a, h, r)):
                    np.testing.assert_array_equal(v, repeat[i])
                    self.assertFalse(np.array_equal(v, other[i]))


if __name__ == "__main__":
    unittest.main()
