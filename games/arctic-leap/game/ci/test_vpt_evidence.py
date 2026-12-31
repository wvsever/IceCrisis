import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from vpt_evidence import compare, main, read_bundle, require_complete_comparison_cases, selection_args, validate_selection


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


class SelectionTests(unittest.TestCase):
    def setUp(self):
        self.selection = dict(gameCommit="a"*40, selectionCommit="b"*40, revision="c"*64,
                              glbSha256="d"*64, levelsSha256="e"*64)

    def test_explicit_selection(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory) / "selection.json"
            p.write_text(json.dumps(self.selection))
            self.assertEqual(selection_args(p), {"expected_checkout": self.selection["gameCommit"],
                                                  "expected_selection": self.selection})
        self.assertEqual(selection_args(None), {})

    def test_invalid_selection(self):
        for field in self.selection:
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate_selection(dict(self.selection, **{field: "invalid"}))
        for selection in ({}, dict(self.selection, stage="TST"), None):
            with self.subTest(selection=selection), self.assertRaises(ValueError):
                validate_selection(selection)

    def test_wrong_game_checkout(self):
        with self.assertRaisesRegex(ValueError, "admitted game checkout mismatch"):
            read_bundle(None, {"workflow_run":{"head_sha":"f"*40}}, "webgpu",
                        expected_checkout="f"*40, expected_selection=self.selection)

    def test_admitted_selection_requires_archive_digest(self):
        with self.assertRaisesRegex(ValueError, "authenticated-source archive digest"):
            read_bundle(None, {"workflow_run":{"head_sha":"f"*40}}, "webgpu",
                        expected_checkout=self.selection["gameCommit"], expected_selection=self.selection)

    def test_review_cli_passes_admitted_selection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            selection, metadata = root/"selection.json", root/"metadata.json"
            selection.write_text(json.dumps(self.selection))
            metadata.write_text("{}")
            args = ["vpt_evidence.py", "inspect", "--archive", str(root/"archive.zip"),
                    "--artifact-metadata", str(metadata), "--backend", "webgpu",
                    "--profile", "comprehensive", "--suite", "anatomy",
                    "--selection", str(selection), "--out", str(root/"out")]
            with patch("sys.argv", args), patch("vpt_evidence.read_bundle", return_value=({}, {})) as read, \
                    patch("vpt_evidence.write_review"):
                main()
            self.assertEqual(read.call_args.kwargs, {"expected_checkout":self.selection["gameCommit"],
                                                       "expected_selection":self.selection})

    def test_current_anatomy_slice_comparison(self):
        keys = {("anatomy", case) for case in ("pb-preview-left", "pb-preview-face", "pb-gameplay-steady")}
        for version in (7, 8):
            require_complete_comparison_cases(f"comprehensive-anatomy-slice-v{version}", keys)
            with self.assertRaises(ValueError):
                require_complete_comparison_cases(f"comprehensive-anatomy-slice-v{version}", set())
        with self.assertRaises(ValueError):
            require_complete_comparison_cases("comprehensive-anatomy-slice-v9", keys)


if __name__ == "__main__":
    unittest.main()
