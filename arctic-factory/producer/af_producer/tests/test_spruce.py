"""CPU regression checks for the shared spruce shoot geometry."""
import unittest

import numpy as np

from af_producer.structures.kit import Kit
from af_producer.structures.spruce import _leaves, _shoot_planes, _terminal_shoot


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

    def test_zero_length_shoot_is_ignored(self):
        k = Kit(11, 0, "spruce")
        _leaves(k, self.root[:1], self.root[:1], self.width[:1],
                self.normal[:1], self.tone[:1], kite=False)
        self.assertFalse(k.chunks)


if __name__ == "__main__":
    unittest.main()
