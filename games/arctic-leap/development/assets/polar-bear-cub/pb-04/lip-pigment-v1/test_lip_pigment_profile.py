"""Test the source atlas mask, bounded deltas and unchanged ORM."""
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from lip_pigment_profile import pigment,wrap


class PigmentTest(unittest.TestCase):
    def test_mask_and_delta(self):
        for size in (128,512,513):
            src=np.full((size,size,3),20,dtype=np.uint8)
            out,meta=pigment(src)
            y,x=(np.mgrid[:size,:size]+.5)/size
            allowed=(x>2/3)&(y<.5)
            np.testing.assert_array_equal(out[~allowed],src[~allowed])
            self.assertEqual(int(out.max()),27)
            self.assertTrue(meta["outsideMaskUnchanged"])
            self.assertEqual(meta["maxChannelDelta"],7)
            self.assertNotEqual(meta["beforeSha256"],meta["afterSha256"])
            self.assertEqual(int(src.max()),20)

    def test_orm_identity(self):
        src=np.full((512,512,3),50,dtype=np.uint8)
        orm=np.zeros_like(src)
        record={}
        color,actual=wrap(lambda size:(src,orm),record)()
        self.assertIs(actual,orm)
        self.assertEqual(record["maxChannelDelta"],12)

    def test_reject_invalid(self):
        with self.assertRaises(ValueError):
            pigment(np.zeros((512,512,3),dtype=np.float32))
        with self.assertRaises(ValueError):
            pigment(np.zeros((512,512,3),dtype=np.uint8))


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Lip pigment tests failed")
