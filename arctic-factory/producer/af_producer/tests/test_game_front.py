"""The glacier front of Last Ice leaves free what the rules of the game need."""
import unittest

import numpy as np
from af_producer import game_front as gf


class GameFrontTest(unittest.TestCase):
    def test_ice_stays_behind_the_wall_and_out_of_the_mouth(self):
        cliff = gf.Cliff(); r = np.random.Generator(np.random.PCG64(1)); n = 4000
        sea = np.stack([r.uniform(-140, 155, n), r.uniform(-7, 30, n), r.uniform(-24, gf.WALL, n)], 1).astype(np.float32); self.assertLessEqual(cliff.field(sea)[0].max(), 0)
        for a, b, top in gf.MOUTH:
            free = np.stack([r.uniform(a, b, n), r.uniform(-8, top, n), r.uniform(gf.WALL, gf.BACK, n)], 1).astype(np.float32); self.assertLessEqual(cliff.field(free)[0].max(), 0)

    def test_no_gap_shows_what_lies_behind(self):
        x = np.linspace(-125, 140, 600); y = np.linspace(0, 15, 12); p = np.array([(a, b, gf.BACK - .5) for a in x for b in y if all(a < c - 1 or a > d + 1 or b > top + 1 for c, d, top in gf.MOUTH)], np.float32)
        self.assertGreater((gf.Cliff().field(p)[0] > 0).mean(), .999)


if __name__ == "__main__":
    unittest.main()
