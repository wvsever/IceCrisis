"""The rally car: whole, the same bytes every time, and with its wheels where the rules of its game have them. Needs only NumPy."""
import hashlib
import json
import re
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rally_car  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
ASSET = ROOT / "3d-factory/development/assets/rally-car"


class RallyCar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meshes = {"body": rally_car.body(), "wheel": rally_car.wheel(), "driver": rally_car.driver(), "steering": rally_car.steering()}

    def test_surfaces_are_whole_and_face_outwards(self):
        for name, mesh in self.meshes.items():
            for material, pieces in mesh.parts.items():
                for p, n, t in pieces:
                    with self.subTest(name=name, material=material):
                        self.assertTrue(np.isfinite(p).all()); np.testing.assert_allclose(np.linalg.norm(n, axis=1), 1, atol=1e-3); self.assertLess(t.max(), len(p))
                        a = p[t]; face = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); self.assertGreater(float((np.einsum("ij,ij->i", face, n[t].mean(1)) > -1e-9).mean()), .97)

    def test_shut_lines_belong_to_points(self):
        body = self.meshes["body"]; self.assertTrue(body.seams)
        for (material, k), seam in body.seams.items():
            self.assertEqual(len(seam), len(body.parts[material][k][0])); self.assertTrue(((seam >= 0) & (seam <= 1)).all())

    def test_wheels_stand_where_the_rules_have_them(self):
        """The engine's RALLY_CAR gives metres from the middle of the mass, which lies over Z = 0."""
        text = (ROOT / "arctic-engine/sim/car.ts").read_text(encoding="utf-8"); text = text[text.index("RALLY_CAR: CarSpec"):]; number = lambda key: float(re.search(rf"\b{key}: (-?[0-9.]+)", text).group(1))
        self.assertEqual((rally_car.FRONT, -rally_car.REAR, rally_car.SIDE, rally_car.RADIUS), (number("front"), number("rear"), number("side"), number("radius")))

    def test_game_turns_the_steering_wheel_about_its_own_axis(self):
        text = (ROOT / "games/bear-left-rally/src/view/car.ts").read_text(encoding="utf-8"); found = re.search(r"WHEEL = \{ at: \[([^\]]+)\], axis: \[0, -Math\.sin\(([0-9.]+)\), Math\.cos\(([0-9.]+)\)\]", text)
        self.assertEqual([float(v) for v in found.group(1).split(",")], rally_car.STEER.tolist()); self.assertEqual({float(found.group(2)), float(found.group(3))}, {rally_car.LEAN}); np.testing.assert_allclose(rally_car.rot(0, rally_car.LEAN) @ (0, 0, 1), (0, -np.sin(rally_car.LEAN), np.cos(rally_car.LEAN)), atol=1e-12)
        for (material, k), share in self.meshes["steering"].goes.items():
            self.assertEqual(len(share), len(self.meshes["steering"].parts[material][k][0])); self.assertEqual((share.min(), share.max()), (0, 1))

    def test_committed_file_is_what_the_producer_makes(self):
        pinned = re.search(r"'rally-car': '([0-9a-f]{64})'", (ROOT / "games/bear-left-rally/models.ts").read_text(encoding="utf-8")).group(1); made = rally_car.build()[0]; digest = hashlib.sha256(made).hexdigest()
        record = json.loads((ASSET / pinned / "descriptor.json").read_text(encoding="utf-8")); self.assertIn(digest, [f["sha256"] for f in record["files"]]); self.assertEqual(hashlib.sha256((ASSET / digest / "rally-car.glb").read_bytes()).hexdigest(), digest)


if __name__ == "__main__":
    unittest.main()
