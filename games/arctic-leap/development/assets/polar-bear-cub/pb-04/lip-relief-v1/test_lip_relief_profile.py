"""Synthetic ring fixtures for local geometry invariants."""
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from lip_relief_profile import flatten


class LipTest(unittest.TestCase):
    def fixture(self):
        rows=41
        a=np.linspace(0,2*np.pi,9)
        v=np.stack([np.stack([np.full_like(a,x),.001*np.sin(a),
                              .001*np.cos(a)],axis=-1)
                    for x in np.linspace(-.03,.03,rows)]).reshape(-1,3)
        t=[]
        for i in range(rows-1):
            for j in range(8):
                k=i*9+j
                t.extend([[k,k+1,k+9],[k+1,k+10,k+9]])
        return v,np.array(t),rows

    def test_bounds_and_seam(self):
        v,t,n=self.fixture()
        out=flatten(v,t,n,.25)
        np.testing.assert_array_equal(out[:,1],v[:,1])
        np.testing.assert_array_equal(out[:9],v[:9])
        np.testing.assert_array_equal(out[-9:],v[-9:])
        np.testing.assert_allclose(out.reshape(n,9,3)[:,0],
                                   out.reshape(n,9,3)[:,-1],atol=1e-12)
        np.testing.assert_allclose(out.reshape(n,9,3)[20,:,2],
                                   v.reshape(n,9,3)[20,:,2]*.75,atol=1e-12)

    def test_invalid_geometry(self):
        v,t,n=self.fixture()
        with self.assertRaises(ValueError):
            flatten(v,t,n,.5)
        with self.assertRaises(ValueError):
            flatten(v,t[:1]*0,n,.25)
        v[0,2]+=.0001
        with self.assertRaises(ValueError):
            flatten(v,t,n,.25)


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Lip relief tests failed")
