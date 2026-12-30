import unittest
import numpy as np
from adult_body_profile import displacement, review_field


class AdultBodyProfile(unittest.TestCase):
    def test_strict_scope(self):
        points = np.array([[0,.26,0],[0,.60,.30],[0,.60,-.36],
                           [.25,.5,0],[0,.75,0],[.12,.08,.15],
                           [.12,.31,.05],[0,.30,-.13],[0,.30,.18]])
        np.testing.assert_array_equal(displacement(points), np.zeros(len(points)))

    def test_direction_of_anatomical_change(self):
        self.assertLess(displacement([.135,.47,.045]), -.020)
        self.assertGreater(displacement([0,.68,-.215]), .020)
        self.assertLess(displacement([.13,.49,-.24]), -.005)
        self.assertLess(displacement([0,.30,.055]), -.012)
        self.assertGreater(displacement([.045,.65,.19]), .006)

    def test_symmetry_bound_and_determinism(self):
        rng = np.random.default_rng(42)
        points = rng.uniform([-.3,0,-.5],[.3,.85,.5], (10000,3))
        d = displacement(points)
        np.testing.assert_array_equal(d, displacement(points))
        np.testing.assert_array_equal(d, displacement(points*[-1,1,1]))
        self.assertTrue(np.isfinite(d).all())
        self.assertLessEqual(np.abs(d).max(), .104)

    def test_wrapper(self):
        shift = np.array([0,0,-.1])
        q = np.array([[.12,.31,.05],[0,.65,.45],[.135,.47,.045]])
        baseline = lambda p: np.full(p.shape[:-1], .1, np.float32)
        d = review_field(baseline, shift)(q+shift)
        np.testing.assert_array_equal(d[:2], baseline(q)[:2])
        self.assertLess(d[2], baseline(q)[2])
        self.assertEqual(d.dtype, np.float32)


if __name__ == "__main__":
    unittest.main()
