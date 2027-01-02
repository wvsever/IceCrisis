"""The glacier of Ice Race stays behind its foot, and what falls leaves no hole."""
import unittest

import numpy as np
from af_producer import game_front_race as gr


class RaceFrontTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.wall = gr.Wall()

    def test_nothing_stands_nearer_than_the_foot_or_past_the_ends(self):
        r = np.random.Generator(np.random.PCG64(1)); n = 3000; L = float(gr.LONG)
        for low, high in (((0, -1, -6), (L, 20, 0)), ((-5, -1, 0), (0, 20, 20)), ((L, -1, 0), (L + 5, 20, 20))):
            self.assertLessEqual(self.wall.field(r.uniform(low, high, (n, 3)).astype(np.float32))[0].max(), 0)

    def test_ice_stands_behind_every_part_that_falls(self):
        for n, (a, b) in enumerate(gr.FALLS):
            x, y = np.meshgrid(np.linspace(float(gr.LONG) - b - 1, float(gr.LONG) - a + 1, 60), np.linspace(0, 8, 9)); p = np.stack([x.ravel(), y.ravel(), np.full(x.size, 15)], 1).astype(np.float32)
            self.assertLess(gr.notch(p, n).max(), 0); self.assertGreater(self.wall.field(p)[0].min(), 0)

    def test_split_cuts_without_losing_area(self):
        q = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], float); tri = np.array([[0, 1, 2], [1, 3, 2]]); p, more, a, b = gr.split(q, q.copy(), tri, q[:, 0] - .3)
        area = lambda t: np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1).sum() / 2
        self.assertAlmostEqual(area(a), .7); self.assertAlmostEqual(area(b), .3); np.testing.assert_allclose(p, more)
        self.assertTrue((np.cross(p[a[:, 1]] - p[a[:, 0]], p[a[:, 2]] - p[a[:, 0]])[:, 2] > 0).all())


if __name__ == "__main__":
    unittest.main()
