"""PB-03 v2 numerical sculpt contracts; no Blender or artistic verdict."""
import unittest
import numpy as np
from head_profile import sculpt


SHIFT = np.array([0., 0., -.10])
EYE = np.array([.0452, .6899, .4960]) + SHIFT


def mouth(z):
    return .6265 - .0045 * smooth(.614, .578, z) - .009 * smooth(.580, .508, z)


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


class SculptTests(unittest.TestCase):
    def delta(self, q):
        p = np.asarray(q, dtype=float) + SHIFT
        return sculpt(p, SHIFT, EYE, mouth) - p

    def test_attachment_and_seam_invariance(self):
        points = [EYE-SHIFT, (-(EYE-SHIFT)[0], *(EYE-SHIFT)[1:]),
                  (.089,.726,.346), (-.089,.726,.346), (0,.6695,.608),
                  (.055,mouth(.55),.55), (.08,.72,.365), (.05,.555,.45),
                  (.07,.40,.10)]
        np.testing.assert_array_equal(self.delta(points), np.zeros((len(points),3)))

    def test_sculpt_direction(self):
        self.assertLess(self.delta([0,.752,.438])[1], -.005)
        self.assertLess(self.delta([.080,.650,.443])[0], -.003)
        self.assertGreater(self.delta([.04,.585,.435])[1], .001)
        self.assertEqual(self.delta([0,.707,.548])[0], 0.)

    def test_symmetry_and_non_mutation(self):
        rng = np.random.default_rng(42)
        p = rng.uniform([0,.55,.365],[.13,.80,.62],(1000,3)) + SHIFT
        original = p.copy()
        changed = sculpt(p,SHIFT,EYE,mouth)
        mirror = np.array([-1,1,1])
        np.testing.assert_allclose(sculpt(p*mirror,SHIFT,EYE,mouth),changed*mirror,atol=1e-14)
        np.testing.assert_array_equal(p, original)
        np.testing.assert_array_equal(p[:,2],changed[:,2])
        self.assertTrue(np.isfinite(changed).all())
        self.assertLessEqual(np.max(np.linalg.norm(changed-p,axis=1)), .026)

    def test_lip_transition_continuity(self):
        # Inside v1's discontinuous mask transition, at the same lip height.
        z = .483
        a = self.delta([.075,mouth(z),z-1e-7])
        b = self.delta([.075,mouth(z),z+1e-7])
        self.assertLess(np.linalg.norm(a-b), 1e-6)

    def test_shape_and_invalid_input(self):
        p = np.zeros((2,3,3))
        self.assertEqual(sculpt(p,SHIFT,EYE,mouth).shape,p.shape)
        with self.assertRaises(ValueError):
            sculpt([[np.nan,0,0]],SHIFT,EYE,mouth)


if __name__ == "__main__":
    unittest.main()
