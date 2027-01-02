"""Test the original declarative sample through the normal structure producer."""
import unittest
import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures.kit import Kit


class PedestrianGeometry(unittest.TestCase):
    def test_sample_draws_deterministic_geometry(self):
        design = defs.resolve("settlement-pedestrian-demo")
        self.assertEqual(design.asset, "AF-HARBOUR-001")
        counts = []
        for detail in range(3):
            first = Kit(11, detail, design.part)
            second = Kit(11, detail, design.part)
            design.draw(first)
            design.draw(second)
            p = np.concatenate([c[0] for c in first.chunks])
            self.assertTrue(np.isfinite(p).all())
            self.assertGreater(p[:, 0].max(), 5.9)
            self.assertGreater(p[:, 1].max(), 1.6)
            self.assertGreater(p[:, 2].max(), 2.9)
            self.assertEqual(len(first.chunks), len(second.chunks))
            for a, b in zip(first.chunks, second.chunks, strict=True):
                for left, right in zip(a, b, strict=True):
                    np.testing.assert_array_equal(left, right)
            counts.append(sum(len(c[6]) for c in first.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])
