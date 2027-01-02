"""AFR-15: verify reused vehicle tyre profiles and LODs."""
import unittest
import numpy as np
from af_producer.structures.harbour import _tyre
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class TyreFenderTest(unittest.TestCase):
    def make(self, detail, axis=(0, 0, 1), key="a"):
        k = Kit(11, detail, "fender")
        _tyre(k, (0, 0, 0), axis, .47, key=key)
        return k

    def test_radius_axial_envelope_and_detail(self):
        counts = []
        for detail in (0, 1, 2):
            k = self.make(detail)
            p = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(p).all())
            self.assertLessEqual(np.linalg.norm(p[:, :2], axis=1).max(), .47 + 1e-8)
            self.assertLessEqual(abs(p[:, 2]).max(), .13 * 1.15 + 1e-8)
            self.assertGreaterEqual(np.linalg.norm(p[:, :2], axis=1).min(), .21 - 1e-8)
            self.assertTrue(all(np.all(c[4] == INDEX["moulded"]) for c in k.chunks))
            counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_key_changes_tint_not_geometry(self):
        a, b, same = (self.make(0, key=key) for key in ("a", "b", "a"))
        for x, y, z in zip(a.chunks, b.chunks, same.chunks):
            np.testing.assert_array_equal(x[0], y[0])
            np.testing.assert_array_equal(x[3], z[3])
        self.assertTrue(any(not np.array_equal(x[3], y[3]) for x, y in zip(a.chunks, b.chunks)))

    def test_mount_is_finite_for_both_pier_orientations(self):
        for axis in ((1, 0, 0), (0, 0, 1)):
            k = Kit(11, 0, "mount")
            _tyre(k, (0, .85, 0), axis, .47, 1.78)
            p = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(p).all())
            self.assertGreater(p[:, 1].max(), 1.75)
