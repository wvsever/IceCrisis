"""CPU-only tests for the vehicle inspection input and camera contracts."""
import json
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
import unittest

import inspect_vehicle as v


class Inspection(unittest.TestCase):
    def test_mounts_and_cameras(self):
        meta = {"anchors": {"axleFront": [.87, .43, 1.62],
                            "axleRear": [.87, .43, -1.78],
                            "steering": [.4, 1.44, .37]}}
        wheels, steering = v.mounts(meta)
        self.assertEqual(wheels, [(.87, .43, 1.62), (-.87, .43, 1.62),
                                  (.87, .43, -1.78), (-.87, .43, -1.78)])
        self.assertEqual(steering, (.4, 1.44, .37))
        args = SimpleNamespace(size="1280x720", samples=32, threads=2, views="")
        self.assertEqual(v.settings(args), (1280, 720, list(v.VIEWS)))
        self.assertEqual(len(v.VIEWS), 8)
        for eye, target, fov in v.VIEWS.values():
            self.assertNotEqual(eye, target)
            self.assertTrue(0 < fov < 90)
        for bad in ("front,front", "../front", "unknown"):
            args.views = bad
            with self.assertRaises(ValueError):
                v.settings(args)

    def test_source_digest_and_parts(self):
        # Structural fixture only; not a render or production asset.
        with tempfile.TemporaryDirectory() as tmp:
            glb, manifest = Path(tmp) / "asset.glb", Path(tmp) / "manifest.json"
            doc = json.dumps({"nodes": [{"name": n} for n in sorted(v.PARTS)]}).encode()
            doc += b" " * (-len(doc) % 4)
            data = struct.pack("<5I", 0x46546C67, 2, 20 + len(doc), len(doc), 0x4E4F534A) + doc
            glb.write_bytes(data)
            meta = {"id": "test", "sha256": v.digest(data), "bytes": len(data),
                    "anchors": {n: [0, 1, 2] for n in ("axleFront", "axleRear", "steering")}}
            manifest.write_text(json.dumps(meta))
            self.assertEqual(v.read_source(glb, manifest), meta)
            glb.write_bytes(data + b"x")
            with self.assertRaisesRegex(ValueError, "does not match"):
                v.read_source(glb, manifest)


if __name__ == "__main__":
    unittest.main()
