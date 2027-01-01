"""Regression checks for procedural office landscaping."""
import unittest

import numpy as np

from af_producer.structures.kit import Kit
from af_producer.structures import landmark_green as green
from af_producer.structures.surfaces import INDEX


class HedgeTest(unittest.TestCase):
    def test_snow_field_exposes_foliage_and_joins_segments(self):
        k = Kit(11, 0, "hedge")
        x, q = np.meshgrid(np.linspace(-2, 2, 72), np.linspace(-1, 1, 19))
        g = green.hedge_snow_coverage(k, x, q)
        self.assertTrue(np.all(np.isfinite(g)))
        self.assertGreater(np.mean(g > 0), .1)
        self.assertGreater(np.mean(g < 0), .1)
        self.assertLess(float(green.hedge_snow_coverage(k, np.array([.45]), np.array([-.22]))[0]), 0)
        np.testing.assert_allclose(g[:, 0], g[:, -1])

    def test_hedge_mesh_has_foliage_snow_and_descending_detail(self):
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "hedge")
            green.hedge(k)
            counts.append(sum(len(c[6]) for c in k.chunks))
            for surface in ("foliage", "snow"):
                chunks = [c for c in k.chunks if c[4][0] == INDEX[surface]]
                self.assertTrue(chunks, surface)
                for c in chunks:
                    self.assertTrue(np.all(np.isfinite(c[0])))
            foliage = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["foliage"]])
            self.assertGreater(float(foliage[:, 1].max()), 1.30)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])


if __name__ == "__main__":
    unittest.main()
