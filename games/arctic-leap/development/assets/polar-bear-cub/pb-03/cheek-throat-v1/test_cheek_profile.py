import unittest
import numpy as np
from cheek_profile import displacement, audit, SHIFT, STRETCH, NAPE, SCALE, EYE, EAR


def export(q):
    return SCALE*np.asarray(q)+SHIFT+STRETCH-(SCALE-1.)*NAPE


class SculptTests(unittest.TestCase):
    def test_symmetric_and_scaled(self):
        p = export([[.095,.640,.43],[-.095,.640,.43],[0.,.59,.43]])
        d = displacement(p)
        self.assertLess(d[0,0],0)
        self.assertGreater(d[2,1],0)
        np.testing.assert_allclose(d[0],d[1]*[-1,1,1])
        np.testing.assert_array_equal(displacement(p,0),0)
        np.testing.assert_allclose(displacement(p,.5),d*.5)

    def test_protected(self):
        p = export([EYE,EAR,[.06,.62,.503],[.1,.64,.36],[0.,.55,.45],[.03,.76,.43]])
        np.testing.assert_array_equal(displacement(p),0)

    def test_component_ablation(self):
        p = export([[.095,.640,.43],[-.095,.640,.43],[0.,.59,.43],
                    EYE,EAR,[.06,.62,.503]])
        cheek = displacement(p,1.,"cheek")
        throat = displacement(p,1.,"throat")
        self.assertGreater(np.max(np.abs(cheek[:,0])),0.)
        self.assertGreater(np.max(np.abs(throat[:,1])),0.)
        np.testing.assert_array_equal(cheek[:,1:],0.)
        np.testing.assert_array_equal(throat[:,[0,2]],0.)
        np.testing.assert_array_equal(cheek+throat,displacement(p))
        np.testing.assert_array_equal(cheek[3:],0.)
        np.testing.assert_array_equal(throat[3:],0.)
        np.testing.assert_array_equal(displacement(p,0.,"cheek"),0.)
        np.testing.assert_array_equal(displacement(p,0.,"throat"),0.)
        with self.assertRaises(ValueError):
            displacement(p,1.,"unknown")

    def test_invalid(self):
        with self.assertRaises(ValueError):
            displacement([[0.,0.,float('nan')]])
        with self.assertRaises(ValueError):
            displacement([[0.,0.,0.]],1.1)

    def test_audit_and_reversal(self):
        p = np.array([[0.,0.,0.],[.004,0.,0.],[0.,.004,0.]])
        f = np.array([[0,1,2]])
        self.assertEqual(audit(p,f,np.zeros_like(p))["newlyReversed"],0)
        d = np.zeros_like(p)
        d[1,0] = -.008
        with self.assertRaises(ValueError):
            audit(p,f,d)


if __name__=="__main__":
    unittest.main()
