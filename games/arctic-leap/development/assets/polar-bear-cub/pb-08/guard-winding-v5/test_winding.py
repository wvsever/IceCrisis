"""Synthetic positive and negative fixtures for the v4 winding correction."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from winding_profile import orient, wrap


class WindingTests(unittest.TestCase):
    def setUp(self):
        self.v = np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.],[1.,1.,0.]])
        self.t = np.array([[0,2,1],[1,2,3]])
        self.uv = self.v[self.t.ravel(), :2].copy()
        self.n = np.tile([0.,0.,1.], (4,1))
        self.w = np.arange(8).reshape(4,2)

    def test_flip_uv_and_preserve_inputs(self):
        old_t, old_uv = self.t.copy(), self.uv.copy()
        t, uv, record = orient(self.v,self.t,self.uv,self.n,True)
        np.testing.assert_array_equal(t, self.t[:, [0,2,1]])
        np.testing.assert_array_equal(uv, self.v[t.ravel(), :2])
        np.testing.assert_array_equal(self.t, old_t)
        np.testing.assert_array_equal(self.uv, old_uv)
        self.assertEqual(record["reversedBefore"], 2)
        self.assertEqual(record["reversedAfter"], 0)

    def test_control_and_wrapper(self):
        records = []
        args = (self.v,self.t,self.uv,self.n,self.w)
        out = wrap(lambda: args,False,records)()
        for a,b in zip(args,out):
            np.testing.assert_array_equal(a,b)
        self.assertEqual(records[0]["reversedAfter"],2)
        records = []
        out = wrap(lambda: args,True,records)()
        self.assertIs(out[0],self.v)
        self.assertIs(out[3],self.n)
        self.assertIs(out[4],self.w)

    def test_fail_closed(self):
        with self.assertRaises(ValueError):
            orient(self.v,self.t[:, [0,2,1]],self.uv,self.n,True)
        with self.assertRaises(ValueError):
            orient(self.v,np.array([[0,0,1],[1,2,3]]),self.uv,self.n,True)
        with self.assertRaises(ValueError):
            orient(self.v,self.t,self.uv[:-1],self.n,True)


if __name__ == "__main__":
    result = unittest.main(argv=[__file__], exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Winding regression failed")
