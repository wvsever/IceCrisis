"""Small atlas tests for the conservative missed-triangle rescue."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from atlas_coverage_profile import rescue


class CoverageTest(unittest.TestCase):
    def fixture(self):
        size=32
        pixels=np.array([[10.72,5.1],[10.72,20.2],[11.43,10.3]])
        uv=pixels/size
        uv[:,1]=1-uv[:,1]
        tri=np.array([[0,1,2]])
        attrs=np.array([[1.,2.,3.,1.,0.,0.,0.],
                        [1.,4.,3.,1.,0.,0.,0.],
                        [1.,3.,4.,1.,0.,0.,0.]],np.float32)
        baked=np.zeros((size,size,7),np.float32)
        mask=np.zeros((size,size),bool)
        mask[0,0]=True
        baked[0,0]=42
        return uv,tri,attrs,size,baked,mask

    def test_isolated_missed_triangle(self):
        uv,t,a,s,b,m=self.fixture()
        baseline=rescue(uv,t,a,t,s,b,m,np.array([True]),False)
        self.assertEqual(m.sum(),1)
        after=rescue(uv,t,a,t,s,b,m,np.array([True]),True)
        self.assertEqual(after["rescuedTriangles"],1)
        self.assertGreater(after["addedTexels"],0)
        self.assertEqual(after["witnesses"],baseline["witnesses"])
        self.assertEqual(m.sum(),1+after["addedTexels"])
        np.testing.assert_array_equal(b[0,0],np.full(7,42))
        self.assertTrue(np.all(b[m][1:,0]==1))
        self.assertTrue(np.all((b[m][1:,1]>=2)&(b[m][1:,1]<=4)))

    def test_occupied_or_near_other_chart_never_overwritten(self):
        uv,t,a,s,b,m=self.fixture()
        m[9,10]=True
        b[9,10]=99
        r=rescue(uv,t,a,t,s,b,m,np.array([True]),True)
        self.assertEqual(r["addedTexels"],0)
        np.testing.assert_array_equal(b[9,10],np.full(7,99))
        uv,t,a,s,b,m=self.fixture()
        uv=np.concatenate([uv,uv+np.array([.25/s,0])])
        t=np.array([[0,1,2],[3,4,5]])
        r=rescue(uv,t,np.concatenate([a,a]),t,s,b,m,np.array([True,False]),True)
        self.assertEqual(r["addedTexels"],0)

    def test_existing_center_sample_not_touched(self):
        uv,t,a,s,b,m=self.fixture()
        uv[:,0]-=.4/s
        r=rescue(uv,t,a,t,s,b,m,np.array([True]),True)
        self.assertEqual(r["addedTexels"],0)


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Atlas coverage tests failed")
