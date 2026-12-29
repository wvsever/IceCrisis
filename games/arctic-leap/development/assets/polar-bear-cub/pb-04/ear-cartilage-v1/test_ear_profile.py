import unittest
import numpy as np
from ear_profile import EAR_CENTER, EAR_ROOT, MAX_OFFSET, SHIFT, ear_offset, review_field


class EarProfileTests(unittest.TestCase):
    def test_interior_relief(self):
        points = np.array([[.092, .729, .352], [.096, .735, .354]]) + SHIFT
        d = ear_offset(points)
        self.assertGreater(d[0], .0005)
        self.assertLess(d[1], -.0003)

    def test_protected_boundaries(self):
        points = np.array([EAR_ROOT, EAR_CENTER + [.034, 0, 0],
                           [.092, .733, .340], [.112, .733, .354],
                           [.0452, .6899, .496], [0., .6695, .608],
                           [.0, .45, .05]])
        np.testing.assert_array_equal(ear_offset(points + SHIFT), 0.)

    def test_bounded_and_local(self):
        rng = np.random.default_rng(42)
        q = rng.uniform([-.13, .68, .30], [.13, .78, .40], (20000, 3))
        d = ear_offset(q + SHIFT)
        q[:, 0] = np.abs(q[:, 0])
        outside = np.linalg.norm(q - EAR_CENTER, axis=1) >= .034
        self.assertTrue(np.isfinite(d).all())
        self.assertLessEqual(np.abs(d).max(), MAX_OFFSET)
        np.testing.assert_array_equal(d[outside], 0.)

    def test_small_asymmetry(self):
        p = np.array([[.092, .729, .352], [-.092, .729, .352]]) + SHIFT
        d = ear_offset(p)
        self.assertGreater(d[0], d[1])
        self.assertAlmostEqual(d[0] / d[1], 1.06 / .94)

    def test_composition(self):
        p = np.array([[.092, .729, .352], [0., .45, .05]]) + SHIFT
        def base(points):
            return np.full(points.shape[:-1], .1)
        np.testing.assert_allclose(review_field(base)(p), base(p) + ear_offset(p))
        np.testing.assert_array_equal(base(p), [.1, .1])

    def test_reject_nonfinite(self):
        with self.assertRaises(ValueError):
            ear_offset([[0., np.nan, 0.]])


if __name__ == "__main__":
    unittest.main()
