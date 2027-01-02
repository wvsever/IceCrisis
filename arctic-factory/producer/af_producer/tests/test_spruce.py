"""CPU regression checks for the shared spruce shoot geometry."""
import unittest

import numpy as np

from af_producer.structures.kit import Kit
from af_producer.structures.spruce import (_leaves, _shoot_planes, _terminal_shoot, _needle_spraylets,
                                                _cushion_relief, _cushion_rim, _cushions)


class SpruceSnowTest(unittest.TestCase):
    def test_relief_is_bounded_and_smooths_isolated_peaks(self):
        raw = np.zeros((9, 7))
        raw[4, 3] = 1
        for m, w in ((9, 7), (7, 5)):
            relief = _cushion_relief(raw, m, w)
            self.assertEqual(relief.shape, (m, w))
            self.assertTrue(np.all(np.isfinite(relief)))
            self.assertGreaterEqual(float(relief.min()), .85)
            self.assertLess(float(relief.max()), .90)
            np.testing.assert_array_equal(relief, _cushion_relief(raw, m, w))
            np.testing.assert_allclose(_cushion_relief(np.ones((9, 7)), m, w), 1.15)

    def test_rim_smooths_seeded_sawtooth(self):
        rim = _cushion_rim([0, 1, 0, 1, 0, 1, 0], np.linspace(0, 1, 7))
        self.assertTrue(np.all((rim >= .50) & (rim <= 1.15)))
        self.assertLess(float(np.ptp(rim)), .20)
        self.assertGreater(float(np.ptp(rim)), 0)

    def test_cushion_mesh_is_finite_deterministic_and_bounded(self):
        def along(s):
            s = np.asarray(s)
            return np.stack([2 * s, np.ones_like(s), np.zeros_like(s)], axis=1)
        def half(s):
            return np.full_like(s, .35)
        for detail, limit in ((0, 3 * 2 * 8 * 6), (1, 3 * 2 * 4 * 2), (2, 3 * 2 * 1 * 2)):
            meshes = []
            for _ in range(2):
                k = Kit(11, detail, "spruce-snow")
                _cushions(k, along, np.array([0., 0., 1.]), 2., half,
                          np.random.RandomState(11), detail, True)
                self.assertTrue(k.chunks)
                self.assertLessEqual(sum(len(c[6]) for c in k.chunks), limit)
                p = np.concatenate([c[0] for c in k.chunks])
                self.assertTrue(np.isfinite(p).all())
                self.assertGreater(float(p[:, 1].max()), 1.)
                self.assertLess(float(p[:, 1].max()), 1.3)
                meshes.append(p)
            np.testing.assert_array_equal(*meshes)


class SpruceShootsTest(unittest.TestCase):
    def setUp(self):
        self.root = np.stack([np.arange(12) * .3, np.ones(12), np.zeros(12)], axis=1)
        self.tip = self.root + (.2, 0, 0)
        self.width = np.full(12, .04)
        self.normal = np.tile((1., 0, 0), (12, 1))  # deliberately parallel
        self.tone = np.ones(12)

    def test_perpendicular_frames_and_bounded_extra_planes(self):
        args = (self.root, self.tip, self.width, self.normal, self.tone)
        plain = _shoot_planes(*args, False)
        fine = _shoot_planes(*args, True)
        self.assertEqual(len(plain[0]), 12)
        self.assertEqual(len(fine[0]), 15)
        for actual, repeated in zip(fine, _shoot_planes(*args, True)):
            np.testing.assert_array_equal(actual, repeated)
            self.assertTrue(np.all(np.isfinite(actual)))
        np.testing.assert_allclose(np.linalg.norm(fine[3], axis=1), 1, atol=1e-6)
        np.testing.assert_allclose(np.sum((fine[1] - fine[0]) * fine[3], axis=1), 0, atol=1e-6)
        np.testing.assert_allclose(np.sum(fine[3][12:] * fine[3][:12:4], axis=1), 0, atol=1e-6)
        np.testing.assert_allclose(fine[2][12:], .55 * self.width[::4])

    def test_emitted_faces_normals_and_underside_snow(self):
        for detail in (0, 1, 2):
            k = Kit(11, detail, "spruce")
            _leaves(k, self.root, self.tip, self.width, self.normal, self.tone,
                    kite=detail > 0, snow=.6)
            self.assertTrue(k.chunks)
            self.assertTrue(any(np.all(c[5] == 0) for c in k.chunks))
            self.assertTrue(any(np.all(c[5] == .6) for c in k.chunks))
            for vertices, normals, _, _, _, _, faces in k.chunks:
                self.assertTrue(np.all(np.isfinite(vertices)))
                tri = vertices[faces]
                outward = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                self.assertTrue(np.all(np.sum(outward * normals[faces[:, 0]], axis=1) > 0))
            count = sum(len(c[6]) for c in k.chunks)
            self.assertEqual(count, 30 if detail == 0 else 48)

    def test_crossed_planes_respect_remaining_triangle_budget(self):
        for budget, expected in ((30, 30), (29, 28), (26, 26), (24, 24), (10, 24)):
            with self.subTest(budget=budget):
                k = Kit(11, 0, "spruce")
                _leaves(k, self.root, self.tip, self.width, self.normal, self.tone,
                        kite=False, triangle_budget=budget)
                self.assertEqual(sum(len(c[6]) for c in k.chunks), expected)

    def test_upper_terminal_shoot_reuses_geometry_across_lods(self):
        def along(s):
            s = np.asarray(s)
            return np.stack([s, 9.2 + .3 * s, np.zeros_like(s)], axis=1)
        original = along(np.array([.72, 1.03]))
        lower, width = _terminal_shoot(along, 6, 10, 1, 0)
        np.testing.assert_array_equal(lower, original)
        self.assertAlmostEqual(width, .05)
        upper, width = _terminal_shoot(along, 9.6, 10, 1, 0)
        self.assertLess(float(upper[0, 0]), .12)
        self.assertGreater(float(upper[1, 1]), original[1, 1])
        self.assertLessEqual(float(upper[1, 1]), 10)
        self.assertEqual(upper.shape, original.shape)
        self.assertAlmostEqual(width, .0675)
        for detail in (1, 2):
            end, coarse_width = _terminal_shoot(along, 9.6, 10, 1, detail)
            np.testing.assert_array_equal(end, upper)
            self.assertAlmostEqual(coarse_width, (.05 + .05 * detail) * 1.35)
        # A continuous blend avoids a ring of abruptly changed foliage.
        mid, _ = _terminal_shoot(along, 8.4, 10, 1, 0)
        self.assertLess(upper[0, 0], mid[0, 0])
        self.assertLess(mid[0, 0], lower[0, 0])

    def test_upper_terminal_shoot_does_not_raise_existing_high_tip(self):
        def along(s):
            s = np.asarray(s)
            return np.stack([s, 10 + s * .2, np.zeros_like(s)], axis=1)
        end, _ = _terminal_shoot(along, 9.9, 10, 1, 0)
        self.assertAlmostEqual(end[1, 1], along(np.array([1.03]))[0, 1])

    def test_needle_spraylets_are_radial_narrow_and_deterministic(self):
        e = np.linspace(.05, .95, 12)
        v = np.random.RandomState(11).rand(len(e), 5)
        for go in ((1., 0, 0), (0., 1, 0), (0., -1, 0)):
            with self.subTest(go=go):
                offsets, widths, normals = _needle_spraylets(go, e, v, 15.5, .6)
                self.assertEqual(offsets.shape, (len(e), 3))
                self.assertEqual(widths.shape, (len(e),))
                self.assertTrue(np.all(np.isfinite(offsets)))
                self.assertTrue(np.all(np.isfinite(normals)))
                size = (.050 + .0025 * 15.5 + .22 * .6 * (1 - e) ** .8) * (.75 + .5 * v[:, 0])
                np.testing.assert_allclose(np.linalg.norm(offsets, axis=1), size, atol=1e-6)
                ratio = widths / (.012 + .0020 * 15.5 + .13 * size)
                self.assertTrue(np.all((ratio >= .65) & (ratio <= .90)))
                np.testing.assert_allclose(np.linalg.norm(normals, axis=1), 1, atol=1e-6)
                np.testing.assert_allclose(normals @ np.asarray(go), 0, atol=1e-6)
                radial = offsets - (offsets @ np.asarray(go))[:, None] * np.asarray(go)
                self.assertGreater(np.linalg.matrix_rank(radial, tol=1e-5), 1)
                for x, y in zip((offsets, widths, normals),
                                _needle_spraylets(go, e, v, 15.5, .6)):
                    np.testing.assert_array_equal(x, y)

    def test_zero_length_shoot_is_ignored(self):
        k = Kit(11, 0, "spruce")
        _leaves(k, self.root[:1], self.root[:1], self.width[:1],
                self.normal[:1], self.tone[:1], kite=False)
        self.assertFalse(k.chunks)


if __name__ == "__main__":
    unittest.main()
