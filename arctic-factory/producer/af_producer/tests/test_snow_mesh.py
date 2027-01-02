"""AFR-05: CPU-only regression checks for the emitted architectural snow mesh."""
import unittest

import numpy as np

from af_producer.structures.houses_snow import drifts, trail
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class SnowMeshTest(unittest.TestCase):
    def assert_snow_mesh(self, kit):
        self.assertTrue(kit.chunks)
        for chunk in kit.chunks:
            vertices, normals, *_, triangles = chunk
            self.assertTrue(np.isfinite(vertices).all())
            self.assertTrue(np.isfinite(normals).all())
            self.assertEqual(chunk[4][0], INDEX["snow"])
            self.assertGreater(len(triangles), 0)
            self.assertGreaterEqual(triangles.min(), 0)
            self.assertLess(triangles.max(), len(vertices))
            p = vertices[triangles]
            area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
            self.assertTrue(np.all(area > 0))

    def test_drift_cap_applies_to_emitted_geometry_at_each_lod(self):
        # A constant cap is deliberate: it also constrains interpolated
        # clipping vertices and the buried skirt, not just grid samples.
        cap = .08
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                plain = Kit(11, detail, "afr05-drift")
                limited = Kit(11, detail, "afr05-drift")
                args = ([(-3, -3, 3, 3)], (.5, .86))
                drifts(plain, *args, height=1.2)
                drifts(limited, *args, height=1.2,
                       height_limit=lambda x, z: np.full_like(x, cap))
                self.assert_snow_mesh(plain)
                self.assert_snow_mesh(limited)
                self.assertGreater(max(c[0][:, 1].max() for c in plain.chunks), cap)
                self.assertLessEqual(max(c[0][:, 1].max() for c in limited.chunks),
                                     cap + 1e-6)

    def test_footprint_mesh_is_deterministic_and_finite(self):
        def generate(seed):
            kit = Kit(seed, 0, "afr05-trail")
            trail(kit, [(0, 0), (3, 0), (5, 2)], .75, "walk")
            self.assert_snow_mesh(kit)
            return kit.chunks

        first, repeat, other = generate(11), generate(11), generate(12)
        self.assertEqual(len(first), len(repeat))
        for a, b in zip(first, repeat):
            np.testing.assert_array_equal(a[0], b[0])
            np.testing.assert_array_equal(a[1], b[1])
            np.testing.assert_array_equal(a[6], b[6])
        self.assertFalse(np.array_equal(first[0][0], other[0][0]))

    def test_footprints_are_omitted_at_coarser_lods(self):
        for detail in (1, 2):
            kit = Kit(11, detail, "afr05-trail")
            trail(kit, [(0, 0), (3, 0)], .75, "walk")
            self.assertFalse(kit.chunks)


if __name__ == "__main__":
    unittest.main()
