"""Negative and positive fixtures for PB-03 evidence inventory (not real renders)."""
import hashlib
import json
import struct
import tempfile
import unittest
import zlib
from pathlib import Path
from pb03_verify_review import EXPECTED, verify, check_png


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def fixture_png(value, width=1600):
    # Valid RGB raster, each scanline begins with filter byte zero.
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, 1600, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + bytes([value]) * width * 3) * 1600))
            + chunk(b"IEND", b""))


class ReviewEvidenceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.head = "a" * 40
        self.report = {"schema": "pb03-envelope-review-v1", "head": self.head, "step_m": .004,
                       "blender": "4.5.14", "engine": "CYCLES", "device": "CPU",
                       "variants": {v: {"vertices": 10, "quads": 6} for v in ("baseline", "pb03")},
                       "images": {}}
        pngs = {v: fixture_png(i) for v, i in (("baseline", 80), ("pb03", 90))}
        for name in EXPECTED:
            self.write(name, pngs[name.split("-")[0]])
        self.save()

    def write(self, name, data):
        (self.root / name).write_bytes(data)
        self.report["images"][name] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}

    def save(self):
        (self.root / "report.json").write_text(json.dumps(self.report))

    def test_inventory(self):
        self.assertEqual(verify(self.root, self.head), 12)

    def test_stale(self):
        with self.assertRaisesRegex(ValueError, "Stale"):
            verify(self.root, "b" * 40)

    def test_missing(self):
        (self.root / "pb03-front-clay.png").unlink()
        with self.assertRaisesRegex(ValueError, "inventory"):
            verify(self.root, self.head)

    def test_identical(self):
        self.write("pb03-front-clay.png", (self.root / "baseline-front-clay.png").read_bytes())
        self.save()
        with self.assertRaisesRegex(ValueError, "Identical"):
            verify(self.root, self.head)

    def test_hash_mismatch(self):
        (self.root / "pb03-front-clay.png").write_bytes(fixture_png(11))
        with self.assertRaisesRegex(ValueError, "hash mismatch"):
            verify(self.root, self.head)

    def test_corruption_and_wrong_size(self):
        for data in (fixture_png(1)[:-10], fixture_png(1, width=1200), b"not png"):
            with self.subTest(length=len(data)), self.assertRaises(ValueError):
                check_png(data)


if __name__ == "__main__":
    unittest.main()
