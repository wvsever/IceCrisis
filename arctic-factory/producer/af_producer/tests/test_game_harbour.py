"""What the rules of Last Ice get to know of the harbour is where the meshes are."""
import unittest

import numpy as np
from af_producer import game_harbour as gh


class GameHarbourTest(unittest.TestCase):
    def test_heights_follow_a_slope(self):
        h = np.full((5, 5), -np.inf); gh.tops(np.array([[(0, 0, 0), (8, 8, 0), (0, 0, 8)]], float), 0, 0, 1, 5, 5, h)
        self.assertTrue(np.allclose(h[0], range(5))); self.assertTrue(np.allclose(h[:, 2], 2))

    def test_boxes_cover_every_cell_once(self):
        h = np.array([[1, 1, 2], [1, 1, -np.inf], [3, 3, 3]], float); found = gh.boxes(10, 20, h, .5, -1); cover = np.full(h.shape, -np.inf)
        for x0, x1, low, high, z0, z1 in found:
            part = cover[int((z0 - 20) * 2):int((z1 - 20) * 2), int((x0 - 10) * 2):int((x1 - 10) * 2)]; self.assertFalse(np.isfinite(part).any()); self.assertEqual(low, -1); part[:] = high
        self.assertTrue(np.array_equal(cover, h)); self.assertEqual(len(found), 3)


if __name__ == "__main__":
    unittest.main()
