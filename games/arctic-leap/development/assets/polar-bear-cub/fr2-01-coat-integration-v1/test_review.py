"""Synthetic tests of the exact accessor/atlas comparison gate (no artwork)."""
import copy
import unittest
from review import verify_geometry, accessor_payload


class MatchedReview(unittest.TestCase):
    def setUp(self):
        self.doc = {
            "bufferViews": [
                {"buffer": 0, "byteOffset": 0, "byteLength": 8, "byteStride": 4},
                {"buffer": 0, "byteOffset": 8, "byteLength": 2},
            ],
            "accessors": [{"bufferView": 0, "componentType": 5123, "count": 2, "type": "SCALAR"}],
            "meshes": [{"name": "synthetic"}],
            "images": [{"bufferView": 1, "name": "atlas", "mimeType": "image/png"}],
        }
        self.data = b"abXXcdYYUV"

    def check(self, doc, data):
        return verify_geometry("a", "b", lambda name: (self.doc, self.data) if name == "a" else (doc, data))

    def test_texture_only(self):
        self.assertEqual(self.check(copy.deepcopy(self.doc), b"abXXcdYYZW"),
                         {"accessorsVerified": 1, "changedImages": ["atlas"]})

    def test_moved_offsets(self):
        other = copy.deepcopy(self.doc)
        for view in other["bufferViews"]:
            view["byteOffset"] += 4
        self.assertEqual(self.check(other, b"0000abXXcdYYZW")["changedImages"], ["atlas"])

    def test_geometry_rejected(self):
        with self.assertRaisesRegex(ValueError, "Non-atlas accessor changed"):
            self.check(self.doc, b"abXXceYYZW")

    def test_contract_rejected(self):
        other = copy.deepcopy(self.doc)
        other["meshes"][0]["name"] = "different"
        with self.assertRaisesRegex(ValueError, "Non-atlas GLB contract changed"):
            self.check(other, b"abXXcdYYZW")

    def test_no_intervention_rejected(self):
        with self.assertRaisesRegex(ValueError, "No actual atlas image changes"):
            self.check(self.doc, self.data)

    def test_bounds_rejected(self):
        other = copy.deepcopy(self.doc)
        other["accessors"][0]["count"] = 3
        with self.assertRaisesRegex(ValueError, "Accessor bounds"):
            accessor_payload(other, self.data, other["accessors"][0])


if __name__ == "__main__":
    unittest.main()
