import sys
import unittest
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from iris_profile import restrain, wrap


class IrisTests(unittest.TestCase):
    def test_mask_and_determinism(self):
        src = np.full((256,256,3), [80,45,25], dtype=np.uint8)
        out = restrain(src)
        y,x = (np.mgrid[0:256,0:256]+.5)/256*2-1
        r = np.hypot(x,y)*90
        np.testing.assert_array_equal(out[(r<=16)|(r>=39)],src[(r<=16)|(r>=39)])
        np.testing.assert_array_equal(out,restrain(src))
        self.assertTrue(np.all(out<=src))
        self.assertTrue(np.all(out[(r>=20)&(r<=33),0] < src[(r>=20)&(r<=33),0]))
        self.assertEqual(int(src[128,128,0]),80)

    def test_wrapper(self):
        record = {}
        out = wrap(lambda size: np.full((size,size,3),80,dtype=np.uint8),record)(64)
        self.assertEqual(out.shape,(64,64,3))
        self.assertGreater(record["changedTexels"],0)
        self.assertEqual(record["size"],64)

    def test_reject_invalid(self):
        for bad in (np.zeros((64,64,3)), np.zeros((64,32,3),dtype=np.uint8)):
            with self.assertRaises(ValueError):
                restrain(bad)

if __name__ == "__main__":
    unittest.main(argv=[__file__])
