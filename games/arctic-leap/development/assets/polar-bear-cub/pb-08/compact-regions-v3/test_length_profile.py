import unittest
import numpy as np
from length_profile import length_factor, wrap


def masks(**values):
    def regions(q):
        return {key: np.broadcast_to(values.get(key, 0.), (len(q),))
                for key in ("head", "ear", "paw", "neck", "shoulder", "limb")}
    return regions


class CompactRegions(unittest.TestCase):
    def test_neck_and_lateral_limb_shortening_is_bounded(self):
        q = np.array([[.12,.55,.25],[.13,.25,.12],[.12,.25,.12]])
        n = np.array([[0.,1.,0.],[1.,0.,0.],[1.,0.,0.]])
        regions = masks(neck=[1,0,1], limb=[0,1,1])
        factor = length_factor(q,n,regions)
        np.testing.assert_allclose(factor,[.84,.82,.82])
        np.testing.assert_allclose(wrap(lambda q,n: np.full(len(q),.05),regions)(q,n),
                                   [.042,.041,.041])

    def test_ventral_head_ear_paw_and_central_belly_are_protected(self):
        q = np.array([[.12,.55,.25],[.12,.60,.4],[.09,.73,.35],
                      [.12,.10,.2],[0.,.30,0.],[.12,.30,.15]])
        n = np.array([[0.,-1.,0.],[1.,0.,0.],[0.,1.,0.],
                      [1.,0.,0.],[1.,0.,0.],[0.,-1.,0.]])
        regions = masks(neck=[1,1,1,0,0,1], limb=1, head=[0,1,0,0,0,0],
                        ear=[0,0,1,0,0,0], paw=[0,0,0,1,0,0])
        np.testing.assert_array_equal(length_factor(q,n,regions),np.ones(len(q)))

    def test_paw_transition_is_continuous_and_zero_length_stays_zero(self):
        y = np.linspace(.139,.201,1001)
        q = np.column_stack((np.full(len(y),.12),y,np.zeros(len(y))))
        n = np.tile([1.,0.,0.],(len(q),1))
        regions = masks(limb=1)
        factor = length_factor(q,n,regions)
        self.assertEqual(factor[0],1)
        self.assertAlmostEqual(factor[-1],.82)
        self.assertTrue(np.all(np.diff(factor)<=1e-12))
        self.assertLess(np.max(np.abs(np.diff(factor))),.001)
        np.testing.assert_array_equal(wrap(lambda q,n: np.zeros(len(q)),regions)(q,n),np.zeros(len(q)))


if __name__ == "__main__":
    unittest.main()
