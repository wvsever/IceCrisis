"""Run with NumPy from this isolated DEV revision."""
from pathlib import Path
import sys
import unittest
import numpy as np
from shoulder_weights import correct, correction_strength

PRODUCER = Path(__file__).resolve().parents[7] / "3d-factory" / "producer"
sys.path.insert(0, str(PRODUCER))
from bear_rig import skeleton
from rig import limit


class ShoulderWeights(unittest.TestCase):
    def setUp(self):
        self.bones = skeleton()
        self.names = list(self.bones)

    def test_localizes_and_preserves_receiver_ratio(self):
        p = self.bones["scapula.L"][1]
        w = np.zeros((1, len(self.names)))
        for n, value in (("chest", .2), ("scapula.L", .3),
                         ("upperarm.L", .3), ("thigh.R", .2)):
            w[0, self.names.index(n)] = value
        out, report = correct(np.array([p]), self.names, w, self.bones, limit)
        self.assertAlmostEqual(out[0, self.names.index("thigh.R")], 0.)
        np.testing.assert_allclose(out[0, [self.names.index(n) for n in
                                   ("chest", "scapula.L", "upperarm.L")]],
                                   [.25, .375, .375])
        self.assertEqual(report["L"]["affected_vertices"], 1)
        self.assertEqual(report["R"]["affected_vertices"], 0)

    def test_mirror_and_no_changes_outside_envelope(self):
        left = self.bones["scapula.L"][1]
        points = np.array([left, left*[-1, 1, 1],
                           self.bones["body"][0], self.bones["head"][0],
                           self.bones["paw.L"][0], self.bones["thigh.L"][0]])
        w = np.zeros((len(points), len(self.names)))
        w[:, self.names.index("chest")] = .5
        w[:, self.names.index("thigh.L")] = .5
        w[0, self.names.index("thigh.L")] = 0.
        w[0, self.names.index("thigh.R")] = .5
        out, _ = correct(points, self.names, w, self.bones, limit)
        np.testing.assert_array_equal(out[2:], w[2:])
        np.testing.assert_allclose(out[:2, self.names.index("chest")], 1.)
        np.testing.assert_allclose(out.sum(axis=1), 1.)
        self.assertTrue((np.count_nonzero(out, axis=1) <= 4).all())
        np.testing.assert_array_equal(out, correct(points, self.names, w, self.bones, limit)[0])

    def test_mask_is_continuous_and_rejects_midline(self):
        joint = self.bones["scapula.L"][1]
        p = np.tile(joint, (301, 1))
        p[:, 0] = np.linspace(0, joint[0], len(p))
        strength = correction_strength(p, self.bones, "L")
        self.assertEqual(strength[0], 0.)
        self.assertAlmostEqual(strength[-1], 1.)
        self.assertLess(np.abs(np.diff(strength)).max(), .03)
        np.testing.assert_allclose(strength, correction_strength(p*[-1, 1, 1], self.bones, "R"))

    def test_invalid_inputs_fail_closed(self):
        p = np.array([self.bones["scapula.L"][1]])
        with self.assertRaises(ValueError):
            correct(p, self.names, np.zeros((1, len(self.names))), self.bones, limit)


if __name__ == "__main__":
    unittest.main()
