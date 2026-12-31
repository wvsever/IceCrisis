"""Numerical fixtures; production geometry is checked during assembly."""
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from lip_seat_profile import seat


class LipTest(unittest.TestCase):
    def fixture(self):
        rows=41
        a=np.linspace(0,2*np.pi,9)
        path=np.stack([np.linspace(-.03,.03,rows),np.zeros(rows),
                       np.full(rows,.06)],axis=1)
        ring=np.stack([np.zeros_like(a),.001*np.sin(a),.001*np.cos(a)],axis=1)
        v=(path[:,None,:]+ring[None,:,:]).reshape(-1,3)
        t=[]
        for i in range(rows-1):
            for j in range(8):
                k=i*9+j
                t.extend([[k,k+1,k+9],[k+1,k+10,k+9]])
        return v,np.array(t),path

    def test_inward_seating(self):
        v,t,path=self.fixture()
        out=seat(v,t,path,np.zeros(3),.00065)
        np.testing.assert_array_equal(out[:,1],v[:,1])
        np.testing.assert_array_equal(out[:9],v[:9])
        np.testing.assert_array_equal(out[-9:],v[-9:])
        rings=out.reshape(-1,9,3)
        np.testing.assert_allclose(rings[:,0],rings[:,-1],atol=1e-12)
        np.testing.assert_allclose(rings[20]-v.reshape(-1,9,3)[20],
                                   np.tile([0.,0.,-.00065],(9,1)),atol=1e-12)
        np.testing.assert_allclose(rings-rings[:,:1],
                                   v.reshape(-1,9,3)-v.reshape(-1,9,3)[:,:1],atol=1e-12)
        np.testing.assert_array_equal(out,seat(v,t,path,np.zeros(3),.00065))

    def test_invalid_geometry(self):
        v,t,path=self.fixture()
        with self.assertRaises(ValueError):
            seat(v,t,path,np.zeros(3),.002)
        with self.assertRaises(ValueError):
            seat(v,t[:1]*0,path,np.zeros(3),.00065)
        v[0,2]+=.0001
        with self.assertRaises(ValueError):
            seat(v,t,path,np.zeros(3),.00065)


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Lip seating tests failed")
