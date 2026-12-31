import json
from pathlib import Path
import sys
import tempfile
import unittest
from vpt_capture_process_resources import parse_stat, run_capture, tree_sample


class CaptureResourcesTests(unittest.TestCase):
    def test_parse_proc_stat_with_parentheses(self):
        fields = ["S", "12"] + ["0"] * 19 + ["50"]
        self.assertEqual(parse_stat("123 (name ) with spaces) " + " ".join(fields)),
                         (123, 12, "name ) with spaces", 50))

    def test_tree_does_not_count_unrelated_processes(self):
        rows = [(1, 0, "init", 100), (2, 1, "node", 20),
                (3, 2, "chrome", 30), (4, 3, "chrome", 40),
                (5, 2, "vite", 5), (6, 1, "chrome", 200)]
        self.assertEqual(tree_sample(rows, 2, 4096),
                         dict(processCount=4, summedRssBytes=95*4096,
                              chromiumNamedProcessCount=2, chromiumNamedSummedRssBytes=70*4096))

    def test_missing_root_is_not_a_valid_sample(self):
        self.assertEqual(tree_sample([(2, 1, "chrome", 10)], 1, 4096)["processCount"], 0)

    @unittest.skipUnless(Path("/proc/self/stat").is_file(), "Linux procfs only")
    def test_actual_child_failure_preserved_and_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "report.json"
            code = run_capture([sys.executable, "-c", "import time; time.sleep(0.15); raise SystemExit(7)"],
                               output, interval=0.05)
            self.assertEqual(code, 7)
            report = json.loads(output.read_text())
            self.assertEqual(report["commandExitCode"], 7)
            self.assertGreater(report["samples"], 0)
            self.assertGreater(report["sampledPeaks"]["summedRssBytes"], 0)


if __name__ == "__main__":
    unittest.main()
