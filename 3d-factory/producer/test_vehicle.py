"""The pickup: whole, the same bytes every time, and of the size that the rules of its game expect. Needs only NumPy."""
import hashlib
import json
import re
import struct
import sys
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
        pinned = re.search(r"'arctic-pickup': '([0-9a-f]{64})'", (ROOT / "games/charge-rage/models.ts").read_text(encoding="utf-8")).group(1)
        record = json.loads((ASSET / pinned / "descriptor.json").read_text(encoding="utf-8"))
        self.assertEqual(record["assetId"], vehicle.NAME)
        self.assertEqual(record["revision"], pinned)
        runtime = [entry for entry in record["files"] if entry["role"] == "runtime-glb"]
        self.assertEqual(len(runtime), 1)
        for entry in record["files"]:
            path = ROOT / entry["path"]
            data = path.read_bytes()
            self.assertEqual(len(data), entry["bytes"], entry["path"])
            self.assertEqual(hashlib.sha256(data).hexdigest(), entry["sha256"], entry["path"])
        made, manifest = vehicle.build()
        self.assertEqual(hashlib.sha256(made).hexdigest(), runtime[0]["sha256"])
        self.assertEqual(made, (ROOT / runtime[0]["path"]).read_bytes())
        manifests = [entry for entry in record["files"] if Path(entry["path"]).name == "manifest.json"]
        self.assertEqual(len(manifests), 1)
        registered = json.loads((ROOT / manifests[0]["path"]).read_text(encoding="utf-8"))
        self.assertEqual(manifest, registered)
        size = struct.unpack("<I", made[12:16])[0]
        doc = json.loads(made[20:20 + size])
        nodes = {n["name"]: doc["meshes"][n["mesh"]] for n in doc["nodes"]}
        self.assertEqual(set(nodes), {"body", "wheel", "steering", "body-lod1", "wheel-lod1"})
        materials = {m["name"]: m for m in doc["materials"]}
        self.assertEqual(set(materials), set(vehicle.MATERIALS))
        self.assertEqual(materials["screen"]["alphaMode"], "BLEND")
        for material in materials.values():
            pbr = material["pbrMetallicRoughness"]
            for key in ("metallicFactor", "roughnessFactor"):
                self.assertTrue(0 <= pbr[key] <= 1, (material["name"], key))
        def triangles(node):
            return sum(doc["accessors"][p["indices"]]["count"] // 3 for p in nodes[node]["primitives"])
        for part in ("body", "wheel"):
            self.assertGreater(triangles(part + "-lod1"), 0)
            self.assertLess(triangles(part + "-lod1"), triangles(part))
        for mesh in nodes.values():
            for primitive in mesh["primitives"]:
                attrs = primitive["attributes"]
                self.assertEqual(set(attrs), {"POSITION", "NORMAL", "COLOR_0"})
                pos, normal, color = (doc["accessors"][attrs[k]] for k in ("POSITION", "NORMAL", "COLOR_0"))
                self.assertEqual(pos["count"], normal["count"])
                self.assertEqual(pos["count"], color["count"])
                self.assertEqual(color["type"], "VEC4")
                self.assertEqual(color["componentType"], 5121)
                self.assertTrue(color["normalized"])

    def test_pickup_visual_mounts_preserve_game_dimensions(self):
        # The current game-owned PICKUP specification and steering mount, in metres.
        # Deliberate physics changes require separate coordination; visual edits must
        # not silently move the wheels, driver or controls.
        np.testing.assert_allclose(vehicle.ANCHORS["axleFront"], [0.87, 0.43, 1.62])
        np.testing.assert_allclose(vehicle.ANCHORS["axleRear"], [0.87, 0.43, -1.78])
        np.testing.assert_allclose(vehicle.ANCHORS["driver"], [0.4, 0.84, -0.52])
        np.testing.assert_allclose(vehicle.ANCHORS["steering"], [0.4, 1.44, 0.37])
        self.assertAlmostEqual(vehicle.RADIUS, 0.43)
        self.assertAlmostEqual(vehicle.WIDE, 0.31)



if __name__ == "__main__":
    unittest.main()
