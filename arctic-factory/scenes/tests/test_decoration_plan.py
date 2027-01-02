"""Append-only candidate plans, using an existing research-station layout."""
import copy
import tempfile
import unittest
from pathlib import Path

from af_contracts.errors import ContractError
from af_scenes.decoration_plan import apply_plan, layout_sha256, read_plan
from af_scenes.layout import read_layout

ROOT = Path(__file__).resolve().parents[1]


class DecorationPlan(unittest.TestCase):
    def setUp(self):
        self.layout = read_layout(ROOT / "AF-LANDSCAPE-005.layout.json")
        self.item = {"id": "decor-test-0000", "assetId": "AF-ROCK-001",
                     "part": "boulder_small_b", "x": 1800, "y": "ground", "z": 360, "yawDegrees": 33}
        self.plan = {"sceneId": self.layout["sceneId"], "profile": "full", "layer": "decor-test",
                     "seed": 41, "baselineLayoutSha256": layout_sha256(self.layout),
                     "requested": 1, "proposed": 1, "placements": [self.item]}

    def test_append_only_and_repeatable(self):
        before = copy.deepcopy(self.layout)
        new = apply_plan(self.layout, self.plan, "full")
        self.assertEqual(self.layout, before)
        self.assertEqual(new["structures"]["placements"][:-1], before["structures"]["placements"])
        self.assertEqual(new["structures"]["placements"][-1], self.item)
        for key in before.keys() - {"structures", "limitations"}:
            self.assertEqual(new[key], before[key])
        self.assertEqual(new, apply_plan(self.layout, self.plan, "full"))
        self.assertNotEqual(layout_sha256(new), layout_sha256(before))

    def test_refuse_stale_plan_and_wrong_profile(self):
        changed = copy.deepcopy(self.layout)
        changed["title"] += " changed"
        with self.assertRaisesRegex(ValueError, "baseline"):
            apply_plan(changed, self.plan, "full")
        with self.assertRaisesRegex(ValueError, "profile"):
            apply_plan(self.layout, self.plan, "fixture")

    def test_invalid_records(self):
        for changes in ({"assetId": "AF-HOUSE-001"}, {"y": 2}, {"x": 100000}, {"z": float("nan")},
                        {"lift": 1}, {"id": "station"}, {"yawDegrees": 360}):
            with self.subTest(changes=changes), self.assertRaises((ValueError, ContractError)):
                apply_plan(self.layout, {**self.plan, "placements": [{**self.item, **changes}]}, "full")
        with self.assertRaises(ValueError):
            apply_plan(self.layout, {**self.plan, "requested": 2, "proposed": 2,
                                     "placements": [self.item, self.item]}, "full")

    def test_strict_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "plan.json"
            for bad in ('{"sceneId":"a","sceneId":"b"}', '{"x":NaN}', '[]', ' ' * (256 * 1024 + 1)):
                path.write_text(bad)
                with self.assertRaises((ValueError, ContractError)):
                    read_plan(path)


if __name__ == "__main__":
    unittest.main()
