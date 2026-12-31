import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from nasal_surface import refine,wrap


class SurfaceTest(unittest.TestCase):
    def test_isolation_and_partition(self):
        p=np.array([[.001,.68,.62],[.002,.68,.62],[.004,.68,.62],
                    [.006,.68,.62],[.009,.68,.62]])
        k=np.array([1,0,1,1,2])
        v=(np.full((5,3),.15),np.full(5,.55),np.full(5,.8),np.zeros(5))
        distance=lambda q:q[:,0]
        noise=lambda q,seed:np.sin(q[:,0]+seed)
        args=(np.zeros(3),distance,noise,1)
        out,count=refine(p,k,v,*args)
        self.assertEqual(count,2)
        for a,b in zip(out,v):
            np.testing.assert_array_equal(a[[0,1,4]],b[[0,1,4]])
        np.testing.assert_array_equal(out[2],v[2])
        self.assertTrue(np.all((out[1][[2,3]]>=.38)&(out[1][[2,3]]<=.8)))
        self.assertTrue(np.any(out[3][[2,3]]!=0))
        self.assertLessEqual(np.abs(out[3]).max(),.00010000001)
        parts=[refine(p[s],k[s],tuple(a[s] for a in v),*args)[0]
               for s in (slice(0,2),slice(2,5))]
        for i,a in enumerate(out):
            np.testing.assert_array_equal(a,np.concatenate([part[i] for part in parts]))
        record={}
        wrapped=wrap(lambda p,n,k:v,*args,record)
        wrapped(p,np.zeros_like(p),k)
        self.assertEqual(record["eligibleTexels"],2)
        self.assertEqual(record["changedTexels"],2)
        self.assertTrue(record["nonNasalUnchanged"])

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            refine(np.zeros((1,3)),np.zeros(2), (np.zeros((1,3)),)*4,
                   np.zeros(3),lambda q:q[:,0],lambda q,s:q[:,0],1)

if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Nasal surface tests failed")
