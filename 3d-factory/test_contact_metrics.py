import json
from pathlib import Path
import struct
import tempfile
import unittest

from contact_metrics import read_contacts,measure_contacts

class ContactTests(unittest.TestCase):
    def glb(self,markers):
        doc={"nodes":[{"name":"paw"},{"name":"body"}],"skins":[{"joints":[0]}],
             "animations":[{"name":"walk","extras":{"arcticLeapContacts":markers}}]}
        raw=json.dumps(doc).encode()
        raw+=b" "*((-len(raw))%4)
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path=Path(tmp.name)/"test.glb"
        path.write_bytes(struct.pack("<4sIII4s",b"glTF",2,20+len(raw),len(raw),b"JSON")+raw)
        return path

    def test_authored_joint_and_interval(self):
        markers=[{"joint":"paw","intervals":[[0,.5],[.7,1]]}]
        self.assertEqual(read_contacts(self.glb(markers),{"walk":1},"ground-center"),{"walk":markers})

    def test_invalid_nonjoint_overlaps_and_origin(self):
        for markers in ([{"joint":"body","intervals":[[0,1]]}],
                        [{"joint":"paw","intervals":[[0,.6],[.5,1]]}],
                        [{"joint":"paw","intervals":[[0,1.1]]}]):
            with self.assertRaises(ValueError):
                read_contacts(self.glb(markers),{"walk":1},"ground-center")
        with self.assertRaises(ValueError):
            read_contacts(self.glb([{"joint":"paw","intervals":[[0,1]]}]),{"walk":1},"center")

    def test_planted_sliding_and_penetrating(self):
        markers=[{"joint":"paw","intervals":[[0,1]]}]
        samples=[(0,{"paw":[0,0,0]}),(.5,{"paw":[.3,0,-.02]}),(1,{"paw":[0,0,.1]})]
        result=measure_contacts(markers,samples)
        row=result["footContacts"][0]
        self.assertEqual(result["footContactStatus"],"measured-authored-markers")
        self.assertAlmostEqual(row["maxHorizontalExcursionMetres"],.3)
        self.assertAlmostEqual(row["horizontalPathMetres"],.6)
        self.assertAlmostEqual(row["maxPenetrationMetres"],.02)
        self.assertAlmostEqual(row["maxHeightAboveGroundMetres"],.1)
        planted=measure_contacts(markers,[(0,{"paw":[0,0,0]}),(1,{"paw":[0,0,0]})])
        self.assertEqual(planted["footContacts"][0]["maxAbsoluteHeightMetres"],0)

    def test_no_markers_and_short_interval_are_not_measured(self):
        samples=[(0,{"paw":[0,0,0]}),(1,{"paw":[0,0,0]})]
        self.assertEqual(measure_contacts([],samples)["footContactStatus"],"not-measured-no-authored-contact-markers")
        result=measure_contacts([{"joint":"paw","intervals":[[.4,.6]]}],samples)
        self.assertEqual(result["footContactStatus"],"partial-insufficient-contact-samples")
        self.assertNotIn("maxHorizontalExcursionMetres",result["footContacts"][0])

if __name__=="__main__":
    unittest.main()
