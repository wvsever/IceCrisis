import unittest
import numpy as np
from groom_statistics import decode_groom, regional_stats


class GroomStatistics(unittest.TestCase):
    def test_uv_seams_count_once_and_decode_sign(self):
        loops = np.array([1, 0, 1, 2, 0])
        tip = np.array([[.01, -.02, .03], [0, 0, 0], [.05, .02, -.04]])
        clump = np.array([.3, .0, .8])
        a = np.column_stack((tip[:, 0], 1-tip[:, 1]))
        b = np.column_stack((tip[:, 2], 1-clump))
        actual_tip, actual_clump = decode_groom(3, loops, a[loops], b[loops])
        np.testing.assert_allclose(actual_tip, tip, atol=1e-12)
        np.testing.assert_allclose(actual_clump, clump, atol=1e-12)

    def test_bad_seam_and_missing_vertices_rejected(self):
        with self.assertRaisesRegex(ValueError, "Inconsistent"):
            decode_groom(1, [0, 0], [[0, 1], [.02, 1]], [[0, 1], [0, 1]])
        with self.assertRaisesRegex(ValueError, "Missing"):
            decode_groom(2, [0], [[0, 1]], [[0, 1]])
        with self.assertRaisesRegex(ValueError, "Invalid"):
            decode_groom(1, [-1], [[0, 1]], [[0, 1]])
        with self.assertRaisesRegex(ValueError, "clumping"):
            decode_groom(1, [0], [[0, 1]], [[0, 2]])

    def test_regions_disjoint_and_complete(self):
        p = np.array([[0,.65,.45],[0,.55,.2],[0,.6,-.1],
                      [0,.4,-.1],[0,.22,.1],[0,.05,.1]])
        tip = np.tile([0., .03, 0.], (6, 1))
        tip[-1] = 0
        stats = regional_stats(p, tip, np.full(6, .3))
        self.assertEqual(sum(r["vertices"] for r in stats.values()), 6)
        self.assertTrue(all(r["vertices"] == 1 for r in stats.values()))
        self.assertEqual(stats["paws"]["zeroTips"], 1)
        self.assertEqual(stats["face"]["tipLengthP05P50P95Max"], [.03]*4)
        with self.assertRaisesRegex(ValueError, "Empty"):
            regional_stats(p[:-1], tip[:-1], np.full(5, .3))


if __name__ == "__main__":
    unittest.main()
