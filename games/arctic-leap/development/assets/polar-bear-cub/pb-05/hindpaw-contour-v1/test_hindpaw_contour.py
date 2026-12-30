import unittest
import numpy as np
from hindpaw_contour import local_delta, review_field

# Fixture mirrors the producer's documented author-space digit recipe.
DIGITS = [(o*1.02*.8, o*1.02*1.03, .14-4.4*(o*1.02)**2-d)
          for o,d in zip((-.048,-.0255,0,.0255,.05),(.008,.002,0,.001,.002))]


class HindpawContour(unittest.TestCase):
    def test_scope_and_bound(self):
        p = np.random.default_rng(42).uniform(
            [-.2,-.01,-.2],[.2,.3,.3],(50000,3))
        d = local_delta(p,DIGITS)
        self.assertTrue(np.isfinite(d).all())
        self.assertGreater(np.max(d),0)
        self.assertLess(np.min(d),0)
        self.assertLessEqual(np.abs(d).max(),.003)
        np.testing.assert_array_equal(d,local_delta(p,DIGITS))
        np.testing.assert_array_equal(d[(p[:,1]<=.052)|(p[:,1]>=.103)],0)

    def test_heel_and_web(self):
        self.assertLess(local_delta([.043,.068,.015],DIGITS),-.002)
        a,b = DIGITS[2:4]
        center = .45*(a[0]+b[0])/2+.55*(a[1]+b[1])/2
        tip = min(a[2],b[2])
        self.assertGreater(local_delta([center,.069,tip-.032],DIGITS),.002)
        self.assertEqual(local_delta([center,.069,tip-.005],DIGITS),0)
        self.assertEqual(local_delta([center,.0375,tip+.007],DIGITS),0)

    def test_frame_and_mirror(self):
        shift = np.array([0,0,-.10])
        ankle = np.array([.118,.092,-.405])
        angle = .17
        c,s = np.cos(angle),np.sin(angle)
        local = np.array([.043,.068,.015])
        world = np.array([ankle[0]+c*local[0]+s*local[2], local[1],
                          ankle[2]-s*local[0]+c*local[2]])
        points = np.array([world,world*[-1,1,1],[.118,.02,-.405],[.118,.068,.05]])
        base = lambda p: np.full(p.shape[:-1],.1,np.float32)
        result = review_field(base,shift,ankle,angle,DIGITS)(points)
        self.assertEqual(result.dtype,np.float32)
        self.assertEqual(result[0],result[1])
        self.assertLess(result[0],.1)
        np.testing.assert_array_equal(result[2:],base(points)[2:])

    def test_bad_landmarks(self):
        with self.assertRaises(ValueError):
            local_delta([0,.06,.1],DIGITS[:4])
        with self.assertRaises(ValueError):
            local_delta([0,.06,.1],DIGITS[::-1])


if __name__ == "__main__":
    unittest.main()
