"""Pure Python identity and malformed-input tests; no Blender or reference images."""
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import pb12_static as pb


def glb(doc):
    payload = json.dumps(doc).encode()
    payload += b" " * (-len(payload) % 4)
    return struct.pack("<4sIII4s", b"glTF", 2, 20 + len(payload), len(payload), b"JSON") + payload


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.path = self.root / pb.MODEL
        self.path.parent.mkdir(parents=True)
        self.head = "a" * 40
        self.rev = "b" * 64
        names = ["bear-coat", "bear-fur", "bear-eye", "bear-claw", "bear-mouth"]
        self.doc = {"asset": {"version": "2.0"},
                    "materials": [{"name": n} for n in names],
                    "meshes": [{"primitives": [{"material": 0}]},
                               {"primitives": [{"material": 1}]},
                               {"primitives": [{"material": i} for i in [2,3,4]]}]}
        self.data = glb(self.doc)
        self.path.write_bytes(self.data)
        self.expected = hashlib.sha256(self.data).hexdigest()
        self.blob = hashlib.sha1(("blob %d\0" % len(self.data)).encode() + self.data).hexdigest()
        self.register = "| `polar-bear-cub.glb` | `%s` | `%s` |" % (self.expected, self.rev)

    def fake_git(self, *args):
        if args == ("rev-parse", "HEAD"):
            return self.head.encode()
        if args == ("show", self.head + ":" + pb.REGISTER):
            return self.register.encode()
        if args == ("rev-parse", self.head + ":" + pb.MODEL):
            return self.blob.encode()
        raise AssertionError(args)

    def preflight(self, head=None):
        with patch.object(pb, "ROOT", self.root), patch.object(pb, "git", self.fake_git):
            return pb.preflight(head or self.head)

    def test_exact_input(self):
        path, report = self.preflight()
        self.assertEqual(path, self.path)
        self.assertEqual(report["runtimeSHA256"], self.expected)
        self.assertEqual(report["gitBlob"], self.blob)
        self.assertFalse(report["artisticAcceptance"])
        self.assertFalse(report["runtimeAcceptance"])

    def test_wrong_head(self):
        with self.assertRaisesRegex(ValueError, "Wrong checkout"):
            self.preflight("c" * 40)

    def test_wrong_blob(self):
        self.blob = "c" * 40
        with self.assertRaisesRegex(ValueError, "exact Git head"):
            self.preflight()

    def test_corrupted_bytes(self):
        self.path.write_bytes(self.data + b"bad")
        with self.assertRaisesRegex(ValueError, "owner-registered"):
            self.preflight()

    def test_duplicate_register(self):
        self.register += "\n" + self.register
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            self.preflight()

    def test_external_uri(self):
        with self.assertRaisesRegex(ValueError, "URI"):
            pb.glb_json(glb({"asset": {"version":"2.0"}, "images":[{"uri":"external.png"}]}))

    def test_bad_header(self):
        with self.assertRaisesRegex(ValueError, "header"):
            pb.glb_json(self.data + b"bad")

    def test_wrong_material_partition(self):
        self.doc["materials"][1]["name"] = "unreviewed-fur"
        self.data = glb(self.doc)
        self.path.write_bytes(self.data)
        self.expected = hashlib.sha256(self.data).hexdigest()
        self.blob = hashlib.sha1(("blob %d\0" % len(self.data)).encode() + self.data).hexdigest()
        self.register = "| `polar-bear-cub.glb` | `%s` | `%s` |" % (self.expected, self.rev)
        with self.assertRaisesRegex(ValueError, "Unknown mesh partition"):
            self.preflight()


class RegionTests(unittest.TestCase):
    def test_four_quadrants(self):
        points = [(.1, -.15, .03), (-.1, -.15, .03),
                  (.14, .26, .03), (-.14, .26, .03)]
        groups = pb.paw_landmarks(points)
        self.assertEqual(list(groups), list(pb.PAW_CENTERS))
        self.assertEqual([groups[name][0] for name in pb.PAW_CENTERS], points)

    def test_missing_region(self):
        with self.assertRaisesRegex(ValueError, "Missing one or more"):
            pb.paw_landmarks([(.1, -.15, .03)])

    def test_ambiguous_claw_position(self):
        for point in [(0, -.15, .03), (.1, 0, .03), (.1, -.15, .3)]:
            with self.subTest(point=point), self.assertRaisesRegex(ValueError, "incompatible"):
                pb.paw_region(point)

    def test_nonfinite_claw_position(self):
        with self.assertRaisesRegex(ValueError, "Nonfinite"):
            pb.paw_region((float("nan"), -.15, .03))

    def test_fixed_profile_separate_from_full_body(self):
        self.assertNotEqual(pb.DETAIL_PROFILE, pb.PROFILE)
        self.assertEqual(pb.SCALE, 1.6)
        self.assertEqual(pb.RESOLUTION, 768)
        self.assertLess(pb.DETAIL_RESOLUTION, pb.RESOLUTION)


class RenderPngTests(unittest.TestCase):
    def test_binary_signature_and_dimensions(self):
        # Minimal header fixture; this tests the render header contract, not decoding.
        header = b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", pb.RESOLUTION, pb.RESOLUTION)
        data = header + bytes(100)
        self.assertTrue(pb.valid_render_png(data, pb.RESOLUTION))
        self.assertFalse(pb.valid_render_png(data, pb.DETAIL_RESOLUTION))
        self.assertFalse(pb.valid_render_png(data[:24], pb.RESOLUTION))
        self.assertFalse(pb.valid_render_png(b"\\x89PNG\\r\\n\\x1a\\n" + data[8:], pb.RESOLUTION))


class TopologyTests(unittest.TestCase):
    def test_indexed_boundary_and_shared_edge(self):
        edges = [(0,1),(1,2),(2,0),(1,3),(3,2),(4,5)]
        result = pb.edge_incidence(edges, [(0,1,2),(2,1,3)])
        self.assertEqual(result, {"edges":6, "polygons":2, "looseEdges":1,
                                  "boundaryEdges":4, "twoFaceEdges":1, "multiFaceEdges":0})

    def test_multi_face_edge(self):
        result = pb.edge_incidence([(0,1),(1,2),(2,0),(1,3),(3,0),(1,4),(4,0)],
                                   [(0,1,2),(1,0,3),(0,1,4)])
        self.assertEqual(result["multiFaceEdges"], 1)

    def test_invalid_edges(self):
        for edges, faces in [([(0,1),(1,0)], []), ([(0,1)], [(0,1,2)])]:
            with self.subTest(edges=edges), self.assertRaises(ValueError):
                pb.edge_incidence(edges, faces)

    def test_rig_svg_projection_and_escaping(self):
        svg = pb.rig_svg([{"name":"ear<&", "head":(.25,.5), "tail":(.75,.25)}])
        self.assertIn("ear&lt;&amp;", svg)
        self.assertIn('x1="192.0000" y1="384.0000"', svg)
        self.assertIn('x2="576.0000" y2="576.0000"', svg)

    def test_outside_projection_rejected(self):
        for point in [(-.1,.5), (float("nan"),.5), (1.1,.5)]:
            with self.subTest(point=point), self.assertRaises(ValueError):
                pb.rig_svg([{"name":"bone", "head":point, "tail":(.5,.5)}])


if __name__ == "__main__":
    unittest.main()
