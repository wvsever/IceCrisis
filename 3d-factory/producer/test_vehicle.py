"""The pickup: whole, the same bytes every time, and of the size that the rules of its game expect. Needs only NumPy."""
import hashlib
import json
import re
import struct
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vehicle  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
ASSET = ROOT / "3d-factory/development/assets/arctic-pickup"


class Pickup(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meshes = {"body": vehicle.body(True), "wheel": vehicle.wheel(True), "steering": vehicle.steering(True), "far body": vehicle.body(False), "far wheel": vehicle.wheel(False)}

    def each(self):
        for name, mesh in self.meshes.items():
            for material, pieces in mesh.parts.items():
                for points, normals, triangles in pieces:
                    yield name, material, np.asarray(points), np.asarray(normals), np.asarray(triangles)

    def test_surfaces_are_whole_and_face_outwards(self):
        for name, material, p, n, t in self.each():
            with self.subTest(name=name, material=material):
                self.assertTrue(np.isfinite(p).all()); np.testing.assert_allclose(np.linalg.norm(n, axis=1), 1, atol=1e-3); self.assertLess(t.max(), len(p))
                a = p[t]; face = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); self.assertGreater(float((np.einsum("ij,ij->i", face, n[t].mean(1)) > -1e-9).mean()), .97)

    def test_cab_is_open(self):
        """Nothing above the driver: no roof between the windscreen and the hoop."""
        for name, material, p, _, t in self.each():
            if name == "body":
                mid = p[t].mean(1); over = (np.abs(mid[:, 0]) < .7) & (mid[:, 1] > 1.55) & (mid[:, 2] > -1.0) & (mid[:, 2] < .30)
                self.assertFalse(over.any(), material)

    def test_committed_file_is_what_the_producer_makes(self):
        files = list(ASSET.glob("*/arctic-pickup.glb")); pinned = re.search(r"'arctic-pickup': '([0-9a-f]{64})'", (ROOT / "games/charge-rage/models.ts").read_text(encoding="utf-8")).group(1)
        record = json.loads((ASSET / pinned / "descriptor.json").read_text(encoding="utf-8")); made = vehicle.build()[0]; digest = hashlib.sha256(made).hexdigest()
        self.assertIn(digest, [hashlib.sha256(f.read_bytes()).hexdigest() for f in files]); self.assertIn(digest, json.dumps(record))
        size = struct.unpack("<I", made[12:16])[0]; nodes = {n.get("name") for n in json.loads(made[20:20 + size])["nodes"]}
        self.assertLessEqual({"body", "wheel", "steering", "body-lod1", "wheel-lod1"}, nodes)


if __name__ == "__main__":
    unittest.main()
