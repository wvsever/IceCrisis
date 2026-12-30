"""Numerical support/continuity contract; not mesh or artistic acceptance."""
import unittest
import numpy as np
from torso_refinement import displacement, review_field


class TorsoRefinement(unittest.TestCase):
    def test_directional_controls(self):
        points = np.array([[0,.655,-.22],[.135,.49,-.035],
                           [.035,.65,.16],[0,.30,-.015]])
        self.assertTrue(np.all(displacement(points)*[1,-1,1,-1] > 0))

    def test_protected_domains_exactly_unchanged(self):
        x,y,z = np.meshgrid(np.linspace(-.30,.30,31),
                            np.linspace(0,.85,44),
                            np.linspace(-.45,.65,56), indexing="ij")
        q = np.stack((x,y,z),-1)
        d = displacement(q)
        protected = ((y<=.33)&(np.abs(x)>=.045)) | (z>=.24) | (z<=-.33) | (y<=.255) | (np.abs(x)>=.23)
        self.assertTrue(np.all(d[protected] == 0))
        self.assertTrue(np.isfinite(d).all())
        self.assertLessEqual(np.max(np.abs(d)), .02)
        np.testing.assert_array_equal(d, displacement(q*[-1,1,1]))

    def test_smooth_support_boundary(self):
        for p, axis in [([.045,.30,0],0),([.10,.33,0],1),
                        ([.10,.50,.24],2),([.10,.50,-.33],2)]:
            p = np.array(p)
            a = p.copy()
            b = p.copy()
            a[axis] -= 1e-5
            b[axis] += 1e-5
            self.assertLess(abs(displacement(a)-displacement(b)),1e-7)

    def test_shift_dtype_and_no_mutation(self):
        shift = np.array([.1,.2,.3], dtype=np.float32)
        q = np.array([[0,.30,-.015],[0,.10,0]], dtype=np.float32)
        p = q+shift
        before = p.copy()
        baseline = lambda v: np.full(v.shape[:-1],.25,dtype=np.float32)
        result = review_field(baseline,shift)(p)
        self.assertEqual(result.dtype,np.float32)
        self.assertEqual(result[1],.25)
        self.assertLess(result[0],.25)
        np.testing.assert_array_equal(p,before)
        with self.assertRaises(ValueError):
            review_field(baseline,[0,0,float("nan")])


if __name__ == "__main__":
    unittest.main()
