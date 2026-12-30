"""Numerical fixtures; actual producer geometry is checked in the review build."""
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from lid_rim_profile import refine, RELIEF_M, upper_mask


class RimTest(unittest.TestCase):
    def fixture(self):
        segments = 32
        center = np.array([.02, .1, -.4])
        angles = np.linspace(0, 2*np.pi, segments+1)
        rays = []
        for angle in np.linspace(.2, 1.1, 7):
            rays.append(np.stack([np.sin(angle)*np.cos(angles),
                                  np.sin(angle)*np.sin(angles),
                                  np.full_like(angles, np.cos(angle))], axis=-1))
        radii = .013 + np.array([-.0004,.0008,.0014,.0019,.0021,.002,-.001])
        v = (center + np.array(rays)*radii[:, None, None]).reshape(-1, 3)
        t = []
        for row in range(6):
            for col in range(segments):
                a = row*(segments+1)+col
                b = a+segments+1
                t.extend([[a,a+1,b], [a+1,b+1,b]])
        return v,np.array(t),center,segments

    def test_exact_boundaries_and_radial_envelope(self):
        v,t,c,n = self.fixture()
        out = refine(v,t,c,.013,n)
        delta = np.linalg.norm(v-out,axis=1).reshape(7,n+1)
        np.testing.assert_array_equal(out.reshape(7,n+1,3)[[0,1,5,6]],
                                      v.reshape(7,n+1,3)[[0,1,5,6]])
        np.testing.assert_allclose(delta,RELIEF_M[:,None]*upper_mask(n)[None,:],atol=1e-12)
        r = np.linalg.norm(out-c,axis=1).reshape(7,n+1)
        self.assertTrue(np.all(r[2:5] >= .013*1.045+.000115-1e-12))
        protected = upper_mask(n) == 0
        np.testing.assert_array_equal(out.reshape(7,n+1,3)[:,protected], v.reshape(7,n+1,3)[:,protected])
        self.assertTrue(np.any(delta[2:5] > 0))
        self.assertTrue(np.all(delta[:,n//2:] == 0))
        np.testing.assert_allclose(out.reshape(7,n+1,3)[:,0],
                                   out.reshape(7,n+1,3)[:,-1],atol=1e-12)

    def test_wrong_topology_or_degenerate_triangle_rejected(self):
        v,t,c,n = self.fixture()
        with self.assertRaises(ValueError):
            refine(v[:-1],t,c,.013,n)
        with self.assertRaises(ValueError):
            refine(v,np.array([[0,0,1]]),c,.013,n)


if __name__ == "__main__":
    result = unittest.main(argv=[__file__], exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Orbital rim tests failed")
