import unittest
import numpy as np
from paw_load import deform, rigid_attachment


class PawLoad(unittest.TestCase):
    def setUp(self):
        self.pivot = np.array([.118,.088,.050])
        self.angle = -.21

    def place(self, local, side=1):
        x,y,z = np.asarray(local).T
        c,s = np.cos(self.angle),np.sin(self.angle)
        return np.stack([side*(self.pivot[0]+c*x+s*z),y,
                         self.pivot[2]-s*x+c*z],1)

    def test_identity_and_strict_boundary(self):
        p = self.place([[.04,.025,.085],[.03,.105,.07],
                        [.105,.03,.07],[.01,.03,-.05],[.02,-.01,.07]])
        np.testing.assert_array_equal(deform(p,self.pivot,self.angle,1,True,0),p)
        np.testing.assert_array_equal(deform(p,self.pivot,self.angle,1,True,1)[1:],p[1:])

    def test_splay_compression_and_sole(self):
        p = self.place([[-.04,.025,.09],[.04,.025,.09],
                        [.04,0.,.09],[0,.05,.05]])
        out = deform(p,self.pivot,self.angle,1,True,1)
        self.assertGreater(np.linalg.norm(out[0]-out[1]),np.linalg.norm(p[0]-p[1]))
        self.assertTrue((out[[0,1,3],1]<p[[0,1,3],1]).all())
        self.assertEqual(out[2,1],0.)
        self.assertTrue((out[:,1]>=0).all())
        half = deform(p,self.pivot,self.angle,1,True,.5)
        np.testing.assert_allclose(half,(p+out)/2)

    def test_mirror_and_other_paw(self):
        p = self.place([[.04,.025,.09],[-.04,.025,.08],[0,.05,.05]])
        mirror = [-1,1,1]
        left = deform(p,self.pivot,self.angle,1,True,1)
        right = deform(p*mirror,self.pivot,self.angle,-1,True,1)
        np.testing.assert_allclose(left*mirror,right)
        np.testing.assert_array_equal(deform(p*mirror,self.pivot,self.angle,1,True,1),p*mirror)

    def test_rigid_attachment_preserves_pairwise_distances(self):
        p = self.place([[.04,.037,.09],[.04,.027,.12],[.043,.02,.125]])
        out = rigid_attachment(p,p[0],self.pivot,self.angle,1,True,1)
        np.testing.assert_allclose(out-out[0],p-p[0])
        np.testing.assert_allclose(out[0],deform(p[:1],self.pivot,self.angle,1,True,1)[0])

    def test_invalid_load_and_bounded_hind_map(self):
        p = self.place(np.random.default_rng(42).uniform(
            [-.09,0,-.05],[.09,.12,.19],(10000,3)))
        out = deform(p,self.pivot,self.angle,1,False,1)
        self.assertTrue(np.isfinite(out).all())
        self.assertTrue((out[:,1]>=0).all())
        self.assertLess(np.linalg.norm(out-p,axis=1).max(),.015)
        for load in (-.1,1.1,float("nan")):
            with self.assertRaises(ValueError):
                deform(p,self.pivot,self.angle,1,True,load)


if __name__ == "__main__":
    unittest.main()
