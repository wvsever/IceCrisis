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

    def test_side_irregularity_is_seeded_bounded_and_lod_stable(self):
        x = np.linspace(-2, 2, 65)
        y = np.linspace(.1, 1.2, 65)
        profiles = [green.hedge_side_offset(Kit(11, d, "hedge"), x, y, 1) for d in (0, 1, 2)]
        for profile in profiles:
            self.assertTrue(np.all(np.isfinite(profile)))
            self.assertLessEqual(float(np.abs(profile).max()), .0850001)
            np.testing.assert_allclose(profile[[0, -1]], 0, atol=1e-12)
            np.testing.assert_array_equal(profile, profiles[0])
        self.assertGreater(float(np.ptp(profiles[0])), .04)
        self.assertFalse(np.allclose(profiles[0], green.hedge_side_offset(Kit(12, 0, "hedge"), x, y, 1)))

    def test_rounded_core_has_recessed_top_and_buried_foundation(self):
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "hedge")
            green.hedge_core(k)
            vertices = np.concatenate([c[0] for c in k.chunks])
            counts.append(sum(len(c[6]) for c in k.chunks))
            self.assertTrue(np.all(np.isfinite(vertices)))
            self.assertGreater(float(vertices[:, 1].max()), 1.18)
            self.assertLess(float(vertices[:, 1].max()), 1.22)
            self.assertLess(float(vertices[:, 1].min()), -1.0)
            self.assertLessEqual(float(np.abs(vertices[:, 0]).max()), 2.0)
            self.assertLessEqual(float(np.abs(vertices[:, 2]).max()), .436)
            shoulders = vertices[vertices[:, 1] > 1.15]
            self.assertLess(float(np.abs(shoulders[:, 2]).max()), .25)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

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


class SpruceVariantTest(unittest.TestCase):
    def test_variant_meshes_within_lod_budgets(self):
        for name, make, height in (
            ("spruce_broad", green.spruce_broad, 12.4),
            ("spruce_young_narrow", green.spruce_young_narrow, 5.2),
        ):
            bounds, counts = [], []
            for detail, limit in ((0, 110_000), (1, 50_000), (2, 5_000)):
                with self.subTest(name=name, detail=detail):
                    k = Kit(11, detail, name)
                    make(k)
                    points = np.concatenate([c[0] for c in k.chunks])
                    self.assertTrue(np.all(np.isfinite(points)))
                    self.assertLess(float(points[:, 1].min()), -.8)
                    self.assertLess(abs(float(points[:, 1].max()) - height), .8)
                    count = sum(len(c[6]) for c in k.chunks)
                    bounds.append(np.stack([points.min(0), points.max(0)]))
                    counts.append(count)
                    self.assertLessEqual(count, limit)
            # A failed subtest may leave an incomplete sample; report the original failure.
            if len(counts) != 3:
                continue
            self.assertGreater(counts[0], counts[1])
            self.assertGreater(counts[1], counts[2])
            for box in bounds[1:]:
                self.assertLess(float(np.abs(box - bounds[0]).max()), 1.0)

    def test_coarse_variant_is_deterministic(self):
        for name, make in (("spruce_broad", green.spruce_broad),
                           ("spruce_young_narrow", green.spruce_young_narrow)):
            a, b = Kit(11, 2, name), Kit(11, 2, name)
            make(a)
            make(b)
            self.assertEqual(len(a.chunks), len(b.chunks))
            for left, right in zip(a.chunks, b.chunks):
                for x, y in zip(left, right):
                    np.testing.assert_array_equal(x, y)


if __name__ == "__main__":
    unittest.main()
