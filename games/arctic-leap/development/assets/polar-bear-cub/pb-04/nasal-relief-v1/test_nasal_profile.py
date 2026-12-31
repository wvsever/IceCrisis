import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from nasal_profile import refine, wrap


class NoseTest(unittest.TestCase):
    def test_protected_and_exposed_regions(self):
        v=np.array([[.014,.680,.619],[.018,.680,.620],
                    [.014,.685,.620],[.018,.685,.621],
                    [.014,.665,.619],[.018,.665,.620],
                    [.014,.680,.619],[.018,.680,.620],
                    [.014,.685,.620]])
        t=np.array([[0,1,2],[1,3,2],[4,5,0],[5,1,0],[6,7,8]])
        def nostril(q):
            # Synthetic fixture: protected region near a lateral opening.
            return np.where(q[:,0]>.016,.001,.010)
        shift=np.array([0.,0.,-.1])
        v+=shift
        out,active=refine(v,t,shift,nostril)
        np.testing.assert_array_equal(out[~active],v[~active])
        np.testing.assert_array_equal(out[:,:2],v[:,:2])
        self.assertTrue(active[0])
        self.assertFalse(active[1])
        self.assertFalse(active[4])
        self.assertAlmostEqual(out[0,2]-v[0,2],-.0009)
        np.testing.assert_array_equal(out,refine(v,t,shift,nostril)[0])
        record={}
        wrapped=wrap(lambda triangles:(v,t),shift,nostril,record)
        a,b=wrapped()
        np.testing.assert_array_equal(a,out)
        np.testing.assert_array_equal(b,t)
        self.assertEqual(record["changedVertices"],int(active.sum()))

    def test_invalid_mesh(self):
        v=np.array([[.014,.680,.619],[.018,.680,.620],[.014,.685,.620]])
        with self.assertRaises(ValueError):
            refine(v,np.array([[0,0,1]]),np.zeros(3),lambda q: np.full(len(q),.01))


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Nasal profile tests failed")
