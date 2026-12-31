import unittest
import numpy as np
from heel_binding import interpolate


class HeelBinding(unittest.TestCase):
    def setUp(self):
        self.tri=np.array([[0,0,0],[1,0,0],[0,1,0]],float)

    def test_vertex_and_midpoint(self):
        w=np.eye(3)
        np.testing.assert_array_equal(interpolate([0,0,0],self.tri,w),w[0])
        np.testing.assert_allclose(interpolate([.5,.25,0],self.tri,w),[.25,.5,.25])

    def test_four_limit_and_tie(self):
        w=np.full((3,6),1/6)
        np.testing.assert_allclose(interpolate([.2,.3,0],self.tri,w),[.25]*4+[0,0])

    def test_invalid_support(self):
        for p,t,w in (([2,0,0],self.tri,np.eye(3)),([0,0,0],np.zeros((3,3)),np.eye(3)),
                      ([0,0,0],self.tri,np.ones((3,3)))):
            with self.assertRaises(ValueError):
                interpolate(p,t,w)

    def test_bilateral_equivalence(self):
        w=np.array([[.2,.8],[.8,.2],[.5,.5]])
        p=np.array([.25,.3,0])
        np.testing.assert_allclose(interpolate(p,self.tri,w),
                                   interpolate(p*[-1,1,1],self.tri*[-1,1,1],w))


if __name__=="__main__":
    unittest.main()
