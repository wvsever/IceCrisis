import copy
import unittest

from vpt_evidence import compare


def fixture():
    return {
        "schemaVersion": 1, "scope": "targeted-engine-witness-v1",
        "backend": "webgpu", "artifactUrl": "https://github.com/wvsever/IceCrisis/actions/runs/1/artifacts/2",
        "cases": [{"caseId": case, "session": session,
                   "config": {"seed": 1, "tick": tick, "light": "daylight"},
                   "original": f"{session}/{case}.png", "sha256": "a" * 64}
                  for session in ("first", "second")
                  for case, tick in (("engine-spawn", 0), ("engine-tick-2", 2))],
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

    def test_equally_incomplete_cases(self):
        for count in (0, 3):
            with self.subTest(count=count):
                manifest = fixture()
                manifest["cases"] = manifest["cases"][:count]
                with self.assertRaisesRegex(ValueError, "incomplete catalogue"):
                    compare(manifest, copy.deepcopy(manifest))

    def test_wrong_case_with_correct_count(self):
        manifest = fixture()
        manifest["cases"][0]["caseId"] = "unexpected"
        with self.assertRaisesRegex(ValueError, "incomplete catalogue"):
            compare(manifest, copy.deepcopy(manifest))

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
