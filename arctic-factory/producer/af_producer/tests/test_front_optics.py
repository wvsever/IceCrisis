"""AFR-05: optical mask regression for enclosed glacier fractures."""
import unittest

import numpy as np

from af_producer.icefront import front_optical_masks
from af_producer.fracture import soft


class FrontOpticsTest(unittest.TestCase):
    def test_enclosure_darkens_and_lengthens_light_path(self):
        openness = np.linspace(0, 1, 101)
        zero = np.zeros_like(openness)
        ao, path = front_optical_masks(openness, openness, zero, zero, zero, zero)
        self.assertTrue(np.all(np.diff(ao) >= -1e-12))
        self.assertTrue(np.all(np.diff(path) <= 1e-12))
        self.assertLess(ao[0], .10)
        self.assertGreater(path[0], .95)
        self.assertAlmostEqual(ao[-1], 1)
        self.assertAlmostEqual(path[-1], .40)

    def test_open_faces_unchanged(self):
        near = np.linspace(0, 1, 101)
        wide = np.full_like(near, .8)
        stuff = near - .5
        big = -stuff
        fresh = near * .2
        run = stuff * .4
        ao, path = front_optical_masks(near, wide, stuff, big, fresh, run)
        old_ao = np.clip(.10 + .40 * soft(.05, .56, near) +
                         .50 * soft(.05, .66, wide) - .20 * soft(.0, .5, run), .1, 1)
        old_path = np.clip(.40 + .09 * stuff + .12 * big +
                           .22 * fresh + .26 * run, .345, 1)
        np.testing.assert_allclose(ao, old_ao)
        np.testing.assert_allclose(path, old_path)

    def test_bounds_and_debris_separation(self):
        rng = np.random.default_rng(42)
        near, wide, fresh = rng.random((3, 4096))
        stuff, big, run = rng.uniform(-1, 1, (3, 4096))
        ao, path = front_optical_masks(near, wide, stuff, big, fresh, run)
        self.assertTrue(np.isfinite(ao).all() and np.isfinite(path).all())
        self.assertTrue(np.all((ao >= .08) & (ao <= 1)))
        self.assertTrue(np.all((path >= .345) & (path <= 1)))


if __name__ == "__main__":
    unittest.main()
