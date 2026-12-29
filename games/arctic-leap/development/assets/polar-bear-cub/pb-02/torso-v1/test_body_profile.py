import unittest
import numpy as np
from body_profile import displacement, review_field


class BodyProfile(unittest.TestCase):
    def test_strict_scope(self):
        points = np.array([[0,.32,0],[0,.60,.30],[0,.60,-.36],
                           [.25,.5,0],[0,.75,0],[.12,.08,.15]])
        np.testing.assert_array_equal(displacement(points), np.zeros(len(points)))

    def test_regional_intent(self):
        self.assertLess(displacement([.13,.53,.12]), -.005)
        self.assertLess(displacement([.12,.51,-.24]), -.005)
        self.assertGreater(displacement([.045,.65,.19]), .003)

    def test_symmetry_determinism_and_finite_bound(self):
        rng = np.random.default_rng(42)
        points = rng.uniform([-.3,0,-.5],[.3,.85,.5], (10000,3))
        first = displacement(points)
        np.testing.assert_array_equal(first, displacement(points))
        np.testing.assert_array_equal(first, displacement(points*[-1,1,1]))
        self.assertTrue(np.isfinite(first).all())
        self.assertLessEqual(np.abs(first).max(), .051)

    def test_wrapper_preserves_baseline_outside_owned_volume(self):
        shift = np.array([0,0,-.1])
        q = np.array([[0,.31,0],[.04,.65,.45],[.12,.53,.12]])
        base = lambda p: np.full(p.shape[:-1], .1, np.float32)
        result = review_field(base, shift)(q+shift)
        np.testing.assert_array_equal(result[:2], base(q)[:2])
        self.assertLess(result[2], base(q)[2])
        self.assertEqual(result.dtype, np.float32)


if __name__ == "__main__":
    unittest.main()
