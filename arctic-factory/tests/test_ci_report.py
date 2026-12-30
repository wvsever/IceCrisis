import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

import ci_report


class Report(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)

    def main(self, *arguments):
        with contextlib.redirect_stdout(io.StringIO()):
            return ci_report.main([str(a) for a in arguments])

    def summary(self, *arguments):
        out = self.directory / "report"
        self.assertEqual(self.main("summary", "--title", "T", "--json", out / "r.json", "--markdown", self.directory / "r.md", *arguments), 0)
        return json.loads((out / "r.json").read_text()), (self.directory / "r.md").read_text()

    def test_run_measures_and_keeps_the_exit_status(self):
        log = self.directory / "logs" / "stages.jsonl"
        code = "import sys, time; block = b'x' * (80 << 20); time.sleep(0.2); sys.exit(int(sys.argv[1]))"
        for status in (0, 7):
            self.assertEqual(self.main("run", "--log", log, "--name", f"exit {status}", "--", sys.executable, "-c", code, status), status)
        self.assertEqual(self.main("run", "--log", log, "--name", "absent", "--", "/no/such/program"), 127)
        report, text = self.summary("--log", log)
        self.assertEqual([s["exitStatus"] for s in report["stages"]], [0, 7, 127])
        self.assertGreaterEqual(report["stages"][0]["seconds"], 0.2)
        self.assertGreater(report["stages"][0]["peakRssMiB"], 80)
        self.assertIn("| exit 7 |", text)

    def test_merges_producer_assets_and_captures(self):
        timings = self.directory / "timings.json"
        timings.write_text(json.dumps({"profile": "fixture", "totalSeconds": 2.5, "peakRssMiB": 85.5,
                                       "stages": [{"stage": "terrain.write", "seconds": 1.5, "peakRssMiB": 80}]}))
        build = self.directory / "build-report.json"
        build.write_text(json.dumps({"profile": "fixture", "totalSeconds": 9.5, "peakChildRssMiB": 99.5,
                                     "stages": [{"stage": "compose", "seconds": 0.5}]}))
        assets, captures = self.directory / "assets", self.directory / "captures"
        assets.mkdir(), captures.mkdir()
        (assets / "a.glb").write_bytes(b"x" * 3000000)
        (captures / "a--b.png").write_bytes(b"x" * 10)
        (captures / "a--b.json").write_text(json.dumps({"receipt": {"timingsMs": {"totalMs": 9, "frameMs": 4}, "frame": {"triangles": 12}}}))
        (captures / "captures.json").write_text(json.dumps({
            "backend": "webgpu", "sceneRevision": "r", "expected": ["a--b", "c--d"],
            "cases": [{"caseId": "a--b", "passed": True, "backend": "webgpu"}, {"caseId": "c--d", "passed": False, "backend": None}]}))
        report, text = self.summary("--timings", timings, "--timings", build, "--assets", f"geometry={assets}", "--captures", captures)
        self.assertEqual(report["notMeasured"], [])
        self.assertEqual((report["assets"][0]["bytes"], report["captures"][0]["captured"], report["captures"][0]["passed"]), (3000000, 1, 1))
        for part in ("| terrain.write | 1.5 | 80 |", "| compose | 0.5 | not measured |", "| total | 9.5 | 99.5 |", "3.00 MB", "1 passed, 1 captured, 2 requested", "| c--d | no | not measured |"):
            self.assertIn(part, text)

    def test_absent_input_is_reported_not_invented(self):
        broken = self.directory / "broken.json"
        broken.write_text("{}")
        report, text = self.summary("--log", self.directory / "none.jsonl", "--timings", broken, "--assets", "geometry=/no/such",
                                    "--captures", self.directory / "none")
        self.assertEqual(len(report["notMeasured"]), 4)
        self.assertEqual((report["stages"], report["producer"], report["assets"], report["captures"]), ([], [], [], []))
        self.assertIn("Not measured: none.jsonl", text)

    def test_file_content_cannot_become_markup(self):
        self.assertEqual(ci_report.cell("a|b\n<img>`@x"), "a&#124;b &lt;img>&#96;&#64;x")


if __name__ == "__main__":
    unittest.main()
