"""AFR-05: CPU-only regression checks for the emitted architectural snow mesh."""
import unittest

import numpy as np

from af_producer.structures.houses_snow import drifts, trail
from af_producer.structures.kit import Kit
from af_producer.structures.landmark import PARKING_FILM_STEP, parking_film, _laid, _blown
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

    def test_parking_film_has_a_continuous_compacted_fringe(self):
        depths = np.linspace(-.4, .16, 113)
        cover = parking_film(depths)
        self.assertEqual(cover[0], 0)
        self.assertEqual(cover[-1], 1)
        self.assertTrue(np.all(np.diff(cover) >= 0))
        self.assertLess(float(np.diff(cover).max()), .025)
        self.assertGreater(float(parking_film(-.24)), 0)
        self.assertLess(float(parking_film(.015)), 1)
        self.assertLess(PARKING_FILM_STEP[0], .55)
        self.assertLess(PARKING_FILM_STEP[1], 1.9)

    def test_parking_markings_and_asphalt_share_the_snow_field(self):
        x = np.linspace(13, 14, 9)
        z = np.linspace(-12, -9, 13)
        k = Kit(11, 0, "afr05-parking")
        _laid(k, x, z, 0, "asphalt", (1, 1, 1))
        _laid(k, x, z, .006, "moulded", (.8, .8, .78))
        self.assertEqual(len(k.chunks), 2)
        first, second = k.chunks
        np.testing.assert_array_equal(first[5], second[5])
        np.testing.assert_array_equal(first[0][:, [0, 2]], second[0][:, [0, 2]])
        expected = parking_film(_blown(k, first[0][:, 0], first[0][:, 2]))
        np.testing.assert_allclose(first[5], expected)
        self.assertTrue(np.all((first[5] >= 0) & (first[5] <= 1)))

    def test_footprints_are_omitted_at_coarser_lods(self):
        for detail in (1, 2):
            kit = Kit(11, detail, "afr05-trail")
            trail(kit, [(0, 0), (3, 0)], .75, "walk")
            self.assertFalse(kit.chunks)


class IcicleMeshTest(unittest.TestCase):
    def generate(self, seed=11, detail=0, **kwargs):
        k = Kit(seed, detail, "afr05-icicles")
        options = dict(length=.62, spacing=.085, cover=1, key="edge")
        options.update(kwargs)
        k.icicles((0, 3, 0), (0, 3, 6), **options)
        return k

    def test_no_icicles_for_absent_ice_or_coarse_lod(self):
        for options in ({"cover": 0}, {"length": 0}, {"spacing": 0}, {"detail": 1}, {"detail": 2}):
            self.assertFalse(self.generate(**options).chunks)

    def test_icicles_are_attached_and_finite(self):
        k = self.generate()
        self.assertTrue(k.chunks)
        for chunk in k.chunks:
            p, n = chunk[:2]
            self.assertTrue(np.isfinite(p).all())
            self.assertTrue(np.isfinite(n).all())
            self.assertTrue(np.all(chunk[4] == INDEX["ice"]))
            self.assertGreaterEqual(p[:, 1].max(), 3)
            self.assertLess(p[:, 1].min(), 3)
            self.assertLessEqual(np.abs(p[:, 0]).max(), .10)

    def test_icicle_profiles_are_deterministic(self):
        first, repeat = self.generate(), self.generate()
        self.assertEqual(len(first.chunks), len(repeat.chunks))
        for a, b in zip(first.chunks, repeat.chunks):
            np.testing.assert_array_equal(a[0], b[0])
            np.testing.assert_array_equal(a[6], b[6])
        other = self.generate(seed=12)
        self.assertFalse(np.array_equal(first.chunks[0][0], other.chunks[0][0]))


if __name__ == "__main__":
    unittest.main()
