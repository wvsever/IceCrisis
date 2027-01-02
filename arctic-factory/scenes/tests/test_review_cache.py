"""CPU-only tests for exact cache identities and restored screenshot receipts."""
import hashlib
import json
import struct
import tempfile
import unittest
from pathlib import Path

from review_cache import inspect_picture, package_identity, restore_picture


class ReviewCache(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.package = self.root / "package"
        self.package.mkdir()
        (self.package / "af-package.json").write_text("{}")
        (self.package / "mesh.glb").write_bytes(b"geometry")
        self.identity = package_identity(self.package)
        self.revision = "r-" + "0" * 32
        self.commit = "a" * 40
        self.case = "front:day"
        self.expected = {"identity": self.identity, "revision": self.revision,
                         "commit": self.commit, "size": "4x3",
                         "settings": {"quality": "preview", "samples": 24, "seed": 1, "threads": 0}}

    def test_exact_package_bytes_affect_key(self):
        self.assertEqual(self.identity, package_identity(self.package))
        (self.package / "mesh.glb").write_bytes(b"GEOMETRY")
        self.assertNotEqual(self.identity, package_identity(self.package))
        (self.package / "mesh.glb").write_bytes(b"geometry")
        (self.package / "af-package.json").write_text('{"revision":"new"}')
        self.assertNotEqual(self.identity, package_identity(self.package))

    def test_receipt_identity_and_cache_miss(self):
        import shutil
        source = self.root / "source"
        source.mkdir()
        # Header-only synthetic fixture: this checks cache metadata, not image decoding.
        png = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 4, 3)
        (source / "front--day.png").write_bytes(png)
        record = {"caseId": "front--day", "sceneRevision": self.revision,
                  "packageManifestSha256": self.identity["manifestSha256"],
                  "renderer": "Blender test Cycles CPU", "quality": "preview",
                  "sha256": hashlib.sha256(png).hexdigest(), "image": "front--day.png",
                  "settings": {"size": [4, 3], "samples": 24, "seed": 1, "threads": "all", "clay": False}}
        receipt = source / "front--day.json"
        receipt.write_text(json.dumps(record))
        self.assertEqual(inspect_picture(source, self.case, "cycles", **self.expected)["imageSha256"], record["sha256"])

        class Cache:
            def get(self, key, folder):
                for path in source.iterdir():
                    shutil.copyfile(path, folder / path.name)
                return sorted(p.name for p in source.iterdir())

        out = self.root / "out"
        out.mkdir()
        self.assertTrue(restore_picture(Cache(), "key", out, self.case, "cycles", **self.expected))
        self.assertEqual((out / "front--day.png").read_bytes(), png)
        for path in out.iterdir():
            path.unlink()
        record["sceneRevision"] = "r-" + "1" * 32
        receipt.write_text(json.dumps(record))
        self.assertFalse(restore_picture(Cache(), "key", out, self.case, "cycles", **self.expected))
        self.assertEqual(list(out.iterdir()), [])
