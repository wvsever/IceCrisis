import unittest
import numpy as np
from limb_profile import displacement, review_field


class LimbProfile(unittest.TestCase):
    def test_scope_and_nonoverlap(self):
        points = np.array([[.12,.105,.15],[.12,.33,.15],
                           [.12,.20,0],[.12,.20,-.04],
                           [.045,.22,.12],[.23,.22,-.24],
                           [.12,.22,.26],[.12,.22,-.37]])
        np.testing.assert_array_equal(displacement(points), 0.)

    def test_region_intent(self):
        for point in ([.135,.285,.085],[.123,.235,.127],
                      [.133,.278,-.145],[.127,.237,-.250]):
            self.assertLess(displacement(point), -.005, point)
        self.assertGreater(displacement([.161,.177,.153]), .002)
        self.assertGreater(displacement([.139,.176,-.212]), .002)

    def test_bilateral_bounded_deterministic(self):
        p = np.random.default_rng(42).uniform(
            [-.3,0,-.5],[.3,.85,.5], (20000,3))
        d = displacement(p)
        np.testing.assert_array_equal(d, displacement(p))
        np.testing.assert_array_equal(d, displacement(p*[-1,1,1]))
        self.assertTrue(np.isfinite(d).all())
        self.assertLessEqual(np.abs(d).max(), .020)
        self.assertTrue((d[p[:,1] <= .105] == 0).all())
        self.assertTrue((d[p[:,1] >= .33] == 0).all())

    def test_wrapper_preserves_baseline_dtype_and_untouched_values(self):
        shift = np.array([0,0,-.1])
        q = np.array([[.12,.05,.15],[.12,.4,.15],[.135,.285,.085]])
        base = lambda p: np.full(p.shape[:-1], .1, np.float32)
        result = review_field(base, shift)(q+shift)
        np.testing.assert_array_equal(result[:2], base(q)[:2])
        self.assertLess(result[2], base(q)[2])
        self.assertEqual(result.dtype, np.float32)


if __name__ == "__main__":
    unittest.main()
