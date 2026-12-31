"""Numerical contracts for the isolated PB-03 review field."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent / "producer"))
from bear_rig import EYE, SHIFT
from pb03_head import author_field_offset, review_field


def mouth(z):
    # Synthetic lip plane; the real producer's callable is used by the renderer.
    return np.full_like(z, .624)


class HeadReviewTest(unittest.TestCase):
    def offset(self, xyz):
        return author_field_offset(np.asarray(xyz) + SHIFT, mouth)

    def test_interface_centers_and_neck_are_unchanged(self):
        points = [EYE - SHIFT, [.089, .726, .346], [0, .6695, .608],
                  [.04, .624, .55], [.07, .69, .36], [.06, .55, .45]]
        np.testing.assert_array_equal(self.offset(points), np.zeros(len(points)))

    def test_direction_and_symmetry(self):
        self.assertGreater(self.offset([0, .752, .427]), .001)
        self.assertLess(self.offset([.017, .707, .548]), -.001)
        self.assertLess(self.offset([.032, .584, .538]), -.001)
        self.assertAlmostEqual(float(self.offset([.083, .650, .431])),
                               float(self.offset([-.083, .650, .431])))

    def test_finite_bounded_vectorized_non_mutating(self):
        rng = np.random.default_rng(3)
        p = rng.uniform([-.15, .50, .30], [.15, .82, .67], (32, 24, 3)) + SHIFT
        original = p.copy()
        delta = author_field_offset(p, mouth)
        self.assertEqual(delta.shape, (32, 24))
        self.assertTrue(np.isfinite(delta).all())
        self.assertLessEqual(np.abs(delta).max(), .0275)
        np.testing.assert_array_equal(p, original)
        base = lambda x: np.linalg.norm(x, axis=-1) - .5
        np.testing.assert_allclose(review_field(base, mouth)(p), base(p) + delta)

    def test_continuity_at_neck_boundary(self):
        a = self.offset([.06, .72, .365 - 1e-6])
        b = self.offset([.06, .72, .365 + 1e-6])
        self.assertLess(abs(a - b), 1e-9)


if __name__ == "__main__":
    unittest.main()
