"""Custom capture plans preserve existing scene contracts and immutable inputs."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

from af_scenes.layout import read_layout
from af_contracts.errors import ContractError
from camera_plan import apply_plan, camera_record, read_plan, snapshot

ROOT = Path(__file__).resolve().parents[1]


class CustomCameraPlan(unittest.TestCase):
    def setUp(self):
        self.layout = read_layout(ROOT / "AF-LANDSCAPE-006.layout.json")
        self.spec = {"id": "photo-reference", "purpose": "Manually matched reference",
                     "position": list(self.layout["cameras"][0]["position"]),
                     "target": list(self.layout["cameras"][0]["target"]),
                     "near": .1, "far": 14000, "focalLengthMm": 50}

    def test_append_and_snapshot(self):
        original = copy.deepcopy(self.layout)
        new = apply_plan(self.layout, [self.spec])
        self.assertEqual(self.layout, original)
        self.assertEqual(new["cameras"][:-1], original["cameras"])
        self.assertEqual(new["structures"], original["structures"])
        self.assertEqual(new["lighting"], original["lighting"])
        self.assertNotIn("focalLengthMm", new["cameras"][-1])
        self.assertEqual(snapshot(new), snapshot(apply_plan(self.layout, [self.spec])))
        self.assertNotEqual(snapshot(new)[1], snapshot(apply_plan(self.layout, [{**self.spec, "focalLengthMm": 85}]))[1])

    def test_invalid_and_duplicate(self):
        for bad in ({"near": 0}, {"focalLengthMm": 0}, {"verticalFovDegrees": 40},
                    {"position": [0, 0, float("inf")]}, {"id": "../camera"},
                    {"target": self.spec["position"]}, {"far": True}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                camera_record({**self.spec, **bad})
        with self.assertRaises(ValueError):
            apply_plan(self.layout, [self.spec, self.spec])
        with self.assertRaises(ValueError):
            apply_plan(self.layout, [{**self.spec, "id": self.layout["cameras"][0]["id"]}])

    def test_protected_reference_scene_is_not_relaxed(self):
        fjord = read_layout(ROOT / "AF-LANDSCAPE-001.layout.json")
        with self.assertRaises(ContractError):
            apply_plan(fjord, [self.spec])

    def test_strict_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "plan.json"
            path.write_text(json.dumps([self.spec]))
            self.assertEqual(read_plan(path), [self.spec])
            for bad in ('[{"id":"a","id":"b"}]', '[NaN]', '{}', '[]', ' ' * 65537):
                path.write_text(bad)
                with self.assertRaises(ValueError):
                    read_plan(path)
