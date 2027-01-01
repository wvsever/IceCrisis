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

    def test_gable_review_camera_inside_foreground_tree_line(self):
        camera = next(c for c in LAYOUT["cameras"] if c["id"] == "office-gable")
        # Previous position x=65 pointed directly through young-spruce-4 at x=61.
        # Keep the shot on the gable-facing side but inside this foreground tree.
        self.assertGreater(camera["position"][0], self.parts["office"]["x"] + landmark.GABLE)
        self.assertLess(camera["position"][0], self.parts["young-spruce-4"]["x"] - 2)
        self.assertLess(camera["target"][0], camera["position"][0])

    def test_chargers(self):
        rows = np.reshape(numbers("CHARGERS"), (-1, 3))
        for n, (x, z, turned) in enumerate(rows, 1):
            p = self.parts[f"charger-{n}"]
            self.assertEqual((p["x"] - self.site[0], p["z"] - self.site[1], p["yawDegrees"]), (x, z, turned))
        self.assertNotIn(f"charger-{len(rows) + 1}", self.parts)

    def test_drive(self):
        drive, lane = numbers("DRIVE"), landmark.LANE
        self.assertAlmostEqual(drive["z"], self.office + lane["z"])
        self.assertAlmostEqual(drive["end"], self.office + lane["end"])
        for name in ("half", "x", "r"):
            self.assertAlmostEqual(drive[name], lane[name])
        self.assertEqual(drive["door"], landmark.HALF)
        # A quarter of a turn, out at right angles to the door, and down all the way.
        start, end = np.array(landmark.lane(0.0)), np.array(landmark.lane(landmark.LONG))
        self.assertAlmostEqual(float(end[0] - start[0]), landmark.TURN + lane["r"])
        self.assertAlmostEqual(float(start[1] - end[1]), lane["r"])
        self.assertAlmostEqual(float(landmark.lane_height(0.0)), -drive["deep"], places=2)

    def test_terrace(self):
        text = (RULES / "yard.ts").read_text(encoding="utf-8")
        x, up, z = map(float, re.search(r"EGG = \[(-?[\d.]+), LEVEL \+ ([\d.]+), ([\d.]+)\]", text).groups())
        self.assertAlmostEqual(x, landmark.EGG[0]); self.assertAlmostEqual(z, self.office + landmark.EGG[1]); self.assertAlmostEqual(up, landmark.TERRACE)
        for name, place in (("TABLE", landmark.TABLE), ("CRATE", landmark.CRATES)):
            at = numbers(name, "meal.ts")
            self.assertAlmostEqual(at["x"], place[0]); self.assertAlmostEqual(at["z"], self.office + place[1])


if __name__ == "__main__":
    unittest.main()
