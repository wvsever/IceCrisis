import unittest
import struct
import zlib
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from nasal_surface import refine,wrap
from clay_png import clay_payload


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


class ClayEvidenceTest(unittest.TestCase):
    @staticmethod
    def chunk(kind, payload):
        return (struct.pack(">I",len(payload)) + kind + payload
                + struct.pack(">I",zlib.crc32(kind+payload)))

    def png(self, pixel=b"\x01\x02\x03", path=b"baseline", date=b"first",
            stable=b"camera", render_time=b"1.0"):
        chunk=self.chunk
        return (b"\x89PNG\r\n\x1a\n"
                + chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))
                + chunk(b"tEXt",b"File\0"+path)
                + chunk(b"tEXt",b"Date\0"+date)
                + chunk(b"tEXt",b"RenderTime\0"+render_time)
                + chunk(b"tEXt",b"Camera\0"+stable)
                + chunk(b"IDAT",zlib.compress(b"\0"+pixel))
                + chunk(b"IEND",b""))

    def test_only_volatile_metadata_is_excluded(self):
        base=self.png()
        other=self.png(path=b"nose",date=b"later",render_time=b"2.0")
        self.assertNotEqual(base,other)
        self.assertEqual(clay_payload(base),clay_payload(other))
        self.assertNotEqual(clay_payload(base),clay_payload(self.png(pixel=b"\x01\x02\x04")))
        self.assertNotEqual(clay_payload(base),clay_payload(self.png(stable=b"other camera")))

    def test_rejects_corrupted_or_incomplete_png(self):
        base=self.png()
        damaged=bytearray(base)
        damaged[damaged.index(b"baseline")] ^= 1
        for invalid in (bytes(damaged),base[:-12],base+b"trailing"):
            with self.assertRaises(ValueError):
                clay_payload(invalid)


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Nasal surface tests failed")
