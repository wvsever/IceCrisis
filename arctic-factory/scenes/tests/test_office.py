"""The office scene and the rules of Charge Rage have the same places. Each has its own list, as no game build may depend on the Factory."""
import json
import re
import sys
import unittest
from pathlib import Path

import numpy as np

FACTORY = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(FACTORY / "producer"))
from af_producer.structures import landmark  # noqa: E402

LAYOUT = json.loads((FACTORY / "scenes" / "AF-LANDSCAPE-006.layout.json").read_text(encoding="utf-8"))
RULES = FACTORY.parent / "games" / "charge-rage" / "src" / "sim"
HQ = landmark.headquarters()


def numbers(name, file="yard.ts"):
    """The numbers of a constant in the rules, by name where it has names."""
    text = re.search(rf"\b{name} = ([\[{{].*?[\]}}]) as const", (RULES / file).read_text(encoding="utf-8")).group(1)
    named = re.findall(r"(\w+): (-?[\d.]+)", text)
    return {k: float(v) for k, v in named} if named else [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", text)]


class Office(unittest.TestCase):
    def setUp(self):
        self.site = numbers("SITE")[:2]
        self.parts = {p["id"]: p for p in LAYOUT["structures"]["placements"]}
        self.office = self.parts["office"]["z"] - self.site[1]

    def test_owner_corrected_headquarters_identity(self):
        """Independent design intent: do not derive expected features from the YAML under test."""
        opening_types = ("window", "window-band", "round-window", "garage-door", "roller-shutter")
        expected = {
            "parking-front": {
                **{f"front-{i}": "window" for i in range(1, 5)},
                **{f"cellar-{i}": "window" for i in range(1, 4)},
            },
            "street-front": {"round-1": "round-window", "round-2": "round-window"},
            "upper-street-front": {"band-1": "window-band", "band-2": "window-band"},
            "entrance-front": {"entrance-shutter": "roller-shutter"},
            "entrance-return": {"entrance-glass": "window"},
            "gable-end": {"slit": "window", "garage-door": "garage-door"},
        }
        for host, features in expected.items():
            with self.subTest(host=host):
                self.assertEqual({c.id: c.type for c in HQ.on(host, *opening_types)}, features)
        circles = HQ.on("street-front", "round-window")
        self.assertAlmostEqual(circles[0].position[1], circles[1].position[1])
        self.assertAlmostEqual(circles[0].radius, circles[1].radius)
        self.assertTrue(all(c.recess > 0 for c in circles))
        gable = HQ.on("gable", "staggered-joints")
        self.assertEqual([c.id for c in gable], ["gable-cladding"])
        self.assertEqual(len(gable[0].upright), 7)
        self.assertEqual(len(gable[0].level), 6)
        self.assertEqual((HQ.roof.columns, HQ.roof.rows), (17, 3))

    def test_gable_review_camera_inside_foreground_tree_line(self):
        camera = next(c for c in LAYOUT["cameras"] if c["id"] == "office-gable")
        # Previous position x=65 pointed directly through young-spruce-4 at x=61.
        # Keep the shot on the gable-facing side but inside this foreground tree.
        self.assertGreater(camera["position"][0], self.parts["office"]["x"] + HQ.gable)
        self.assertLess(camera["position"][0], self.parts["young-spruce-4"]["x"] - 2)
        self.assertLess(camera["target"][0], camera["position"][0])

    def test_architectural_review_camera_coverage(self):
        cameras = {c["id"]: c for c in LAYOUT["cameras"]}
        expected = {"office-overview", "office-front", "office-gable",
                    "office-street", "office-chargers", "office-terrace",
                    "office-west", "office-roof", "office-entry",
                    "office-basement", "office-garage"}
        self.assertTrue(expected <= cameras.keys())
        self.assertEqual(len(cameras), len(LAYOUT["cameras"]))
        office = self.parts["office"]
        x, y, z = (office[a] for a in ("x", "y", "z"))
        for key in expected:
            c = cameras[key]
            self.assertTrue(np.isfinite(c["position"]).all())
            self.assertTrue(np.isfinite(c["target"]).all())
            self.assertGreater(np.linalg.norm(np.subtract(c["position"], c["target"])), 1)
            self.assertGreater(c["near"], 0)
            self.assertGreater(c["far"], c["near"])
        self.assertLess(cameras["office-west"]["position"][0], x - HQ.half)
        self.assertGreater(cameras["office-roof"]["position"][1], y + HQ.ridge)
        self.assertGreater(cameras["office-entry"]["position"][0], x + 1)
        self.assertGreater(cameras["office-entry"]["target"][2], z + HQ.back)
        self.assertLess(cameras["office-basement"]["position"][2], z - HQ.back)
        self.assertLess(cameras["office-basement"]["target"][1], y + HQ.foot)
        self.assertGreater(cameras["office-garage"]["position"][0], x + HQ.half)
        self.assertAlmostEqual(cameras["office-garage"]["target"][2], z + HQ.drive.z)

    def test_vegetation_inspection_cameras(self):
        cameras = {c["id"]: c for c in LAYOUT["cameras"]}
        expected = {
            "office-vegetation-spruce-detail": ("spruce-6", 3.5, 6.5),
            "office-vegetation-spruce-crown": ("spruce-6", 6., 10.),
            "office-vegetation-young": ("young-spruce-3", 5., 10.),
            "office-vegetation-hedge": ("hedge-4", 2.5, 5.),
            # The beech uses a distant, narrow-FOV viewpoint for clearance.
            "office-vegetation-beech": ("beech", 25., 30.),
        }
        for camera, (part, minimum, maximum) in expected.items():
            with self.subTest(camera=camera):
                c, p = cameras[camera], self.parts[part]
                centre = np.array([p["x"], p["y"], p["z"]])
                position, target = np.array(c["position"]), np.array(c["target"])
                self.assertTrue(np.isfinite(position).all() and np.isfinite(target).all())
                distance = np.linalg.norm((position - centre)[[0, 2]])
                self.assertGreaterEqual(distance, minimum)
                self.assertLessEqual(distance, maximum)
                self.assertLess(np.linalg.norm((target - centre)[[0, 2]]), 2.)
                self.assertGreater(position[1], centre[1])
                self.assertGreater(target[1], centre[1])
                self.assertGreater(np.linalg.norm(position - target), 1.)
                if camera == "office-vegetation-beech":
                    self.assertTrue(16 <= c["verticalFovDegrees"] <= 20)
                    # Bound the target-plane framing as well as the camera distance.
                    frame_height = (2 * np.linalg.norm(position - target)
                                    * np.tan(np.deg2rad(c["verticalFovDegrees"]) / 2))
                    self.assertTrue(7. <= frame_height <= 11.)
                else:
                    self.assertTrue(30 <= c["verticalFovDegrees"] <= 55)
                self.assertTrue(0 < c["near"] < c["far"])
        self.assertGreater(cameras["office-vegetation-spruce-crown"]["target"][1],
                           self.parts["spruce-6"]["y"] + 10.)
        # Keep the existing architectural/yard cameras and use existing light profiles.
        self.assertIn("office-yard", cameras)
        self.assertTrue({"neutral-overcast", "clear-daylight"} <=
                        {p["id"] for p in LAYOUT["lighting"]["profiles"]})

    def test_spruce_variants_are_registered_and_reused(self):
        trees = [p for p in self.parts.values()
                 if p["id"].startswith(("spruce-", "young-spruce-"))]
        self.assertEqual(len(trees), 14)
        parts = {p["part"] for p in trees}
        self.assertEqual(parts, {"spruce", "spruce_broad", "spruce_small", "spruce_young_narrow"})
        self.assertTrue(parts <= {p.name for p in landmark.PARTS})
        for part in parts:
            self.assertGreaterEqual(sum(p["part"] == part for p in trees), 2)
        self.assertTrue(all(p["lodPolicy"] == "plant" for p in trees))

    def test_chargers(self):
        rows = np.reshape(numbers("CHARGERS"), (-1, 3))
        for n, (x, z, turned) in enumerate(rows, 1):
            p = self.parts[f"charger-{n}"]
            self.assertEqual((p["x"] - self.site[0], p["z"] - self.site[1], p["yawDegrees"]), (x, z, turned))
        self.assertNotIn(f"charger-{len(rows) + 1}", self.parts)

    def test_slope(self):
        """The rules, the model of the yard and what stands on it go up and down together."""
        fall = numbers("FALL")
        self.assertEqual(fall, {k: float(v) for k, v in landmark.FALL.items()})
        floor = LAYOUT["structures"]["gameGround"]
        text = (RULES / "yard.ts").read_text(encoding="utf-8")
        self.assertEqual(float(re.search(r"LEVEL = ([\d.]+)", text).group(1)), floor["y"])
        self.assertEqual(floor["gradeOf"], "parking")
        for p in self.parts.values():
            if p["part"] in ("charger", "yard_lamp", "hedge", "snow_bank", "beech", "beech_full", "spruce_old"):
                self.assertAlmostEqual(p["y"], floor["y"] + float(landmark.grade(p["x"] - self.site[0], p["z"] - self.site[1])), delta=.21, msg=p["id"])

    def test_drive(self):
        drive, lane = numbers("DRIVE"), HQ.drive
        self.assertAlmostEqual(drive["z"], self.office + lane.z)
        self.assertAlmostEqual(drive["end"], self.office + lane.end)
        for name in ("half", "x", "r"):
            self.assertAlmostEqual(drive[name], getattr(lane, {"half": "half", "x": "turn", "r": "radius"}[name]))
        self.assertEqual(drive["door"], HQ.half)
        # A quarter of a turn, out at right angles to the door, and down all the way.
        start, end = np.array(HQ.drive.at(0.0)), np.array(HQ.drive.at(HQ.drive.long))
        self.assertAlmostEqual(float(end[0] - start[0]), lane.straight + lane.radius)
        self.assertAlmostEqual(float(start[1] - end[1]), lane.radius)
        self.assertAlmostEqual(float(HQ.drive.height(0.0)), -drive["deep"], places=2)

    def test_terrace(self):
        text = (RULES / "yard.ts").read_text(encoding="utf-8")
        x, up, z = map(float, re.search(r"EGG = \[(-?[\d.]+), LEVEL \+ ([\d.]+), ([\d.]+)\]", text).groups())
        self.assertAlmostEqual(x, HQ.components["cooker"].position[0]); self.assertAlmostEqual(z, self.office + HQ.components["cooker"].position[2]); self.assertAlmostEqual(up, HQ.terrace)
        for name, place in (("TABLE", HQ.components["table"].position), ("CRATE", HQ.components["crates"].position)):
            at = numbers(name, "meal.ts")
            self.assertAlmostEqual(at["x"], place[0]); self.assertAlmostEqual(at["z"], self.office + place[2])


if __name__ == "__main__":
    unittest.main()
