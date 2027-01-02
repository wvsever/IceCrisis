"""AFR-15: close-up hatch tread is within the existing visual envelope."""
import unittest
import numpy as np
from af_producer.structures.components.quayside import _hatch_tread, hatch
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class HatchTreadTest(unittest.TestCase):
    def test_tread_has_64_four_facet_diamonds(self):
        k = Kit(11, 0, "hatch")
        _hatch_tread(k, 0, .014, 0)
        self.assertEqual(len(k.chunks), 256)
        self.assertEqual(sum(len(c[6]) for c in k.chunks), 256)
        p = np.concatenate([c[0] for c in k.chunks])
        self.assertTrue(np.isfinite(p).all())
        self.assertLessEqual(np.abs(p[:, [0, 2]]).max(), .465 + 1e-8)
        self.assertAlmostEqual(p[:, 1].min(), .014)
        self.assertAlmostEqual(p[:, 1].max(), .017)
        self.assertTrue(all(np.all(c[1][:, 1] > 0) for c in k.chunks))
        self.assertTrue(all(np.all(c[4] == INDEX["metal"]) for c in k.chunks))
        area = sum(np.linalg.norm(np.cross(c[0][c[6][:, 1]] - c[0][c[6][:, 0]],
                   c[0][c[6][:, 2]] - c[0][c[6][:, 0]]), axis=1).sum() / 2 for c in k.chunks)
        self.assertAlmostEqual(area, 64 * 2 * np.sqrt((.045 * .012)**2 + (.045 * .003)**2 + (.012 * .003)**2))

    def test_mounted_hatch_bounds_and_lods(self):
        for yaw in (0, 90):
            for detail in (0, 1):
                k = Kit(11, detail, "mounted")
                hatch(k, (2, 1.8, 3), yaw)
                p = np.concatenate([c[0] for c in k.chunks])
                self.assertTrue(np.isfinite(p).all())
                self.assertLessEqual(np.abs(p[:, [0, 2]] - (2, 3)).max(), .59 + 1e-8)
                self.assertLessEqual(p[:, 1].max(), 1.818 + 1e-8)
                self.assertEqual(sum(len(c[6]) == 1 for c in k.chunks), 256 if detail == 0 else 0)
