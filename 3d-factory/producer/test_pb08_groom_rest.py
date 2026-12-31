"""CPU-only regression tests for the groom rest-space contract."""
import unittest
import numpy as np
from bear_groom_rest import export_normals, export_tips


class GroomRest(unittest.TestCase):
    def setUp(self):
        self.p = np.array([[.1, .2, .3], [0., .6, .4], [.2, .1, -.3]])
        self.tip = np.array([[.005, .012, -.021], [0., 0., 0.], [.01, .02, .03]])
        self.normal = np.tile([0., 1., 0.], (3, 1))

    def test_identity_and_translation_preserve_vectors(self):
        np.testing.assert_array_equal(export_tips(self.p, self.tip, lambda p: p), self.tip)
        np.testing.assert_array_equal(export_normals(self.p, self.normal, lambda p: p), self.normal)
        moved = lambda p: p + [.03, .04, .05]
        np.testing.assert_allclose(export_tips(self.p, self.tip, moved), self.tip, atol=1e-15)
        np.testing.assert_allclose(export_normals(self.p, self.normal, moved), self.normal, atol=1e-10)

    def test_affine_transport_keeps_normals_perpendicular_to_mapped_tangents(self):
        matrix = np.array([[1.1, .1, .25], [.2, .9, .15], [0., .25, 1.2]])
        reach = lambda p: p @ matrix.T + [.03, .04, .05]
        np.testing.assert_allclose(export_tips(self.p, self.tip, reach), self.tip @ matrix.T, atol=1e-14)
        n = export_normals(self.p, self.normal, reach)
        np.testing.assert_allclose(n @ matrix[:, [0, 2]], 0, atol=1e-9)
        np.testing.assert_allclose(np.linalg.norm(n, axis=1), 1, atol=1e-12)
        self.assertTrue((n @ matrix[:, 1] > 0).all())

    def test_nonlinear_map_transports_endpoints_and_preserves_bare_skin(self):
        def reach(p):
            out = p.copy()
            out[:, 1] += .2 * p[:, 2] ** 2
            out[:, 2] += .1 * p[:, 0] ** 2
            return out
        mapped = export_tips(self.p, self.tip, reach)
        np.testing.assert_allclose(reach(self.p) + mapped, reach(self.p + self.tip), atol=1e-14)
        np.testing.assert_array_equal(mapped[1], np.zeros(3))
        n = export_normals(self.p, self.normal, reach)
        t = np.tile([0., 0., 1.], (3, 1))
        t[:, 1] = .4 * self.p[:, 2]
        np.testing.assert_allclose(np.sum(n * t, axis=1), 0, atol=1e-9)
        self.assertGreater(np.linalg.norm(mapped[0] - self.tip[0]), 1e-4)

    def test_folded_and_singular_maps_fail_closed(self):
        for scale in ([1, 0, 1], [1, -1, 1]):
            with self.assertRaisesRegex(ValueError, "folded or singular"):
                export_normals(self.p, self.normal, lambda p: p * scale)


if __name__ == "__main__":
    unittest.main()
