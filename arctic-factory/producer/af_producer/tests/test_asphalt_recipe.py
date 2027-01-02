"""AFR-16: deterministic dry asphalt PBR recipe at CPU fixture and preview scales."""
import unittest
import numpy as np
from af_producer.structures.textures_recipes import Grid, asphalt, _asphalt_crack_masks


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


    def test_seal_masks_are_sparse_bounded_and_seeded(self):
        for size in (128, 512):
            with self.subTest(size=size):
                hair, seal = _asphalt_crack_masks(Grid(size, 11, 4.0))
                for mask in (hair, seal):
                    self.assertEqual(mask.shape, (size, size))
                    self.assertTrue(np.all(np.isfinite(mask)))
                    self.assertTrue(np.all((mask >= 0) & (mask <= 1)))
                self.assertGreater(float(seal.max()), 0)
                self.assertLess(float(seal.mean()), .04)
                self.assertLess(float(np.mean(seal > .05)), .15)
                # A repair must touch the same crack network, rather than
                # drawing an unrelated full-field overlay.
                self.assertTrue(np.any((seal > 0) & (hair > 0)))
                for value, repeat in zip((hair, seal), _asphalt_crack_masks(Grid(size, 11, 4.0))):
                    np.testing.assert_array_equal(value, repeat)
                self.assertFalse(np.array_equal(seal, _asphalt_crack_masks(Grid(size, 12, 4.0))[1]))
                if size == 128:
                    self.assertLessEqual(float(seal.max()), .006 / (.75 * (4.0 / size)) + 1e-6)


if __name__ == "__main__":
    unittest.main()
