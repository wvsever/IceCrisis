"""AFR-15 drainage fittings: deterministic, bounded visual-only geometry."""
import unittest
import numpy as np
from af_producer.structures.harbour import _drain_grating
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class DrainGratingTest(unittest.TestCase):
    def make(self, detail, length=20., width=.22, yaw=0., closed=False):
        k = Kit(11, detail, "dock-drain")
        _drain_grating(k, 0, 1.8, 0, length, width, yaw=yaw, closed_ends=closed)
        return k

    def test_footprint_and_height_across_lods(self):
        for detail in (0, 1):
            for length, width, yaw, closed in ((20., .22, 90., False), (26., .36, 0., True)):
                with self.subTest(detail=detail, length=length):
                    k = self.make(detail, length, width, yaw, closed)
                    xyz = np.concatenate([c[0] for c in k.chunks])
                    self.assertTrue(np.isfinite(xyz).all())
                    self.assertTrue(all(np.all(c[4] == INDEX["metal"]) for c in k.chunks))
                    expected = (length, width) if yaw else (width, length)
                    np.testing.assert_allclose(np.ptp(xyz[:, [0, 2]], axis=0), expected, atol=1e-8)
                    self.assertGreaterEqual(xyz[:, 1].min(), 1.8 - 1e-8)
                    self.assertAlmostEqual(xyz[:, 1].max(), 1.812)
        self.assertEqual(self.make(2).chunks, [])

    def test_real_bar_spacing_and_lod_reduction(self):
        near, mid = self.make(0), self.make(1)
        tops = [c[0] for c in near.chunks if np.all(c[1][:, 1] > .99)
                and np.allclose(c[0][:, 1], 1.812) and np.ptp(c[0][:, 2]) < .05
                and np.ptp(c[0][:, 0]) > .1]
        centres = sorted(p[:, 2].mean() for p in tops)
        self.assertEqual(len(centres), round(20 / .15))
        np.testing.assert_allclose(np.diff(centres), 20 / len(centres))
        self.assertLess(sum(len(c[6]) for c in mid.chunks), sum(len(c[6]) for c in near.chunks) / 4)
        other = self.make(0)
        self.assertEqual(len(near.chunks), len(other.chunks))
        for a, b in zip(near.chunks, other.chunks):
            for x, y in zip(a, b):
                np.testing.assert_array_equal(x, y)

    def test_rejects_bad_dimensions(self):
        for length, width in ((0, .22), (20, 0), (float("nan"), .22)):
            with self.assertRaises(ValueError):
                _drain_grating(Kit(), 0, 1.8, 0, length, width)
