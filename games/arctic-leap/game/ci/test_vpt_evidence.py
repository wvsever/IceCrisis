import copy
import unittest

from vpt_evidence import compare


def fixture():
    return {
        "schemaVersion": 1, "scope": "targeted-engine-witness-v1",
        "backend": "webgpu", "artifactUrl": "https://github.com/wvsever/IceCrisis/actions/runs/1/artifacts/2",
        "cases": [{"caseId": "engine-spawn", "session": "first",
                   "config": {"seed": 1, "tick": 0, "light": "daylight"},
                   "original": "first/engine-spawn.png", "sha256": "a" * 64}],
    }


class ComparisonTests(unittest.TestCase):
    def test_matched_revision_change(self):
        before = fixture()
        after = copy.deepcopy(before)
        after["cases"][0]["sha256"] = "b" * 64
        result = compare(before, after)
        self.assertTrue(result[0]["matched"])
        self.assertNotEqual(result[0]["before"]["sha256"], result[0]["after"]["sha256"])

    def test_camera_or_light_change_not_matched(self):
        before = fixture()
        after = copy.deepcopy(before)
        after["cases"][0]["config"]["light"] = "night"
        self.assertFalse(compare(before, after)[0]["matched"])

    def test_missing_case(self):
        before = fixture()
        after = copy.deepcopy(before)
        after["cases"] = []
        with self.assertRaises(ValueError):
            compare(before, after)

    def test_duplicate_case(self):
        before = fixture()
        after = copy.deepcopy(before)
        after["cases"] *= 2
        with self.assertRaises(ValueError):
            compare(before, after)

    def test_backend_change(self):
        before = fixture()
        after = copy.deepcopy(before)
        after["backend"] = "webgl2"
        with self.assertRaises(ValueError):
            compare(before, after)


if __name__ == "__main__":
    unittest.main()
