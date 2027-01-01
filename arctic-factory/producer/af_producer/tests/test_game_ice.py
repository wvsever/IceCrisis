"""The ice that games load as single files: closed, within its budget, and on the numbers that the rules of a game use."""
import unittest

import numpy as np
from af_producer import game_ice


def open_edges(tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); size = tri.max() + 1; key = lambda a: a[:, 0].astype(np.int64) * size + a[:, 1]
    return np.setxor1d(key(e), key(e[:, ::-1]))


class GameIceTest(unittest.TestCase):
    def test_small_pieces_are_closed_and_cheap(self):
        for name, (_, _, _, most) in game_ice.PIECES.items():
            with self.subTest(name):
                p, tri = game_ice.piece(name); self.assertLessEqual(len(tri), most); self.assertEqual(len(open_edges(tri)), 0)
                self.assertLess(np.abs(p).max(), 1.35)

    def test_an_iceberg_on_the_horizon_is_cheap_and_fits_its_box(self):
        p, share, tri = game_ice.far("dome-b"); self.assertLessEqual(len(tri), game_ice.FAR_TRIANGLES); self.assertEqual(len(share), len(p)); self.assertEqual(tri.max() + 1, len(p))
        np.testing.assert_allclose([p.min(0)[[0, 2]], p.max(0)[[0, 2]]], [[-1, -1], [1, 1]], atol=1e-5); self.assertAlmostEqual(float(p[:, 1].max()), 1, 5); self.assertLess(p[:, 1].min(), -.1)
        self.assertTrue(((share >= 0) & (share <= 1)).all())

    def test_a_floe_keeps_its_waterline_and_bounds(self):
        spec = game_ice.FLOES["ice-floe-c"]; piece = game_ice.Floe(**spec); p, tri, _ = piece.surface(.04); p = piece.fitted(p, tri); n = len(spec["edge"])
        found = game_ice.waterline(p, tri, np.arange(n) * 2 * np.pi / n); self.assertLess(np.abs(found - spec["edge"]).max(), .03)
        np.testing.assert_allclose([p.min(0), p.max(0)], [spec["low"], spec["high"]], atol=.005); self.assertLess(np.hypot(p[:, 0], p[:, 2]).max(), spec["reach"] + .01)


if __name__ == "__main__":
    unittest.main()
