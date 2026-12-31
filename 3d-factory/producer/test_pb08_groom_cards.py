"""Local geometric regressions; no model, Blender or GPU required."""
import unittest
import numpy as np
from bear_groom_cards import card_rows


class AnchoredCards(unittest.TestCase):
    def setUp(self):
        roll = np.linspace(-1.1, 1.1, 11)[:, None]
        count = len(roll)
        self.p = np.tile([.1, .2, .3], (count, 1))
        self.n = np.tile([0., 1., 0.], (count, 1))
        self.f = np.tile([0., 0., 1.], (count, 1))
        self.side = np.concatenate([np.cos(roll), np.sin(roll), np.zeros_like(roll)], 1)
        self.length = np.linspace(.024, .085, count)[:, None]
        self.rise = np.linspace(.27, .75, count)[:, None]
        self.width = .264 * self.length
        self.args = (self.p, self.n, self.f, self.side, self.length, self.rise, self.width)

    def test_both_rolled_root_edges_are_below_the_tangent_plane(self):
        rows = card_rows(*self.args, 2)
        for edge in rows[:2]:
            height = np.sum((edge - self.p) * self.n, axis=1)
            self.assertTrue((height <= -.015 * self.length[:, 0] + 1e-12).all())
        # The previous full-width root could cross the plane at extreme roll.
        old = - .06 * self.length[:, 0] + .5 * self.width[:, 0] * np.abs(self.side[:, 1])
        self.assertGreater(old.max(), 0)

    def test_upper_half_retains_previous_shape_and_tip(self):
        for segments in (2, 3, 5):
            rows = card_rows(*self.args, segments)
            for i, s in enumerate(np.linspace(0, 1, segments + 1)):
                if s < .5:
                    continue
                middle = self.p + self.length * (self.f * s * np.sqrt(1 - self.rise ** 2)
                         + self.n * (self.rise * (1.75 * s - .85 * s ** 2) - .06))
                middle -= [0, 1, 0] * self.length * .10 * s ** 2
                for j, m in enumerate((-.5, .5)):
                    old = middle + self.side * self.width * m * (1 - .35 * s)
                    np.testing.assert_allclose(rows[2 * i + j], old, atol=1e-12)

    def test_narrowed_roots_remain_nondegenerate_and_deterministic(self):
        rows = card_rows(*self.args, 2)
        np.testing.assert_array_equal(rows, card_rows(*self.args, 2))
        np.testing.assert_allclose(np.linalg.norm(rows[1] - rows[0], axis=1), .55 * self.width[:, 0])
        for i in range(0, len(rows) - 2, 2):
            for a, b, c in ((rows[i], rows[i+1], rows[i+3]), (rows[i], rows[i+3], rows[i+2])):
                self.assertTrue((np.linalg.norm(np.cross(b - a, c - a), axis=1) > 0).all())


if __name__ == "__main__":
    unittest.main()
