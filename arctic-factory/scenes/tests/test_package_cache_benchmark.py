"""Pure tests for matched package-cache benchmark reporting (no rendering)."""
import json
import tempfile
import unittest
from pathlib import Path

from benchmark_package_cache import comparison, reused_steps, summarize


class PackageBenchmark(unittest.TestCase):
    def fixture(self, directory):
        package = directory / "package"
        package.mkdir()
        scene, revision, commit = "AF-LANDSCAPE-006", "r-" + "0" * 32, "a" * 40
        manifest = package / "af-package.json"
        manifest.write_text(json.dumps({"packageVersion": 1, "buildKind": "isolated",
                                        "scene": {"assetId": scene, "revision": revision}}))
        (package / "test.bin").write_bytes(b"fixture")
        report = {"canonicalInterpreter": True, "workingTreeDirty": False, "commit": commit, "scene": scene,
                  "profile": "fixture", "jobs": 1, "cache": str(directory / "cache"),
                  "revisions": {scene: revision}, "packageBytes": manifest.stat().st_size + 7,
                  "totalSeconds": 10, "stages": [{"stage": "materials", "seconds": 2}],
                  "peakChildRssMiB": 32, "toolchain": {"python": "test"}, "machine": "test"}
        (directory / "build-report.json").write_text(json.dumps(report))
        return report, {"commit": commit, "scene": scene, "profile": "fixture",
                        "jobs": 1, "cache": directory / "cache", "elapsed": 12}

    def test_summary_checks_package_and_effective_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            report, expected = self.fixture(directory)
            cold = summarize(directory, report, **expected)
            self.assertFalse(cold["wholeCacheHit"])
            report["stages"] = [{"stage": "landscape", "seconds": 1, "cached": True}]
            warm = summarize(directory, report, **(expected | {"elapsed": 3}))
            self.assertTrue(warm["wholeCacheHit"])
            self.assertEqual(comparison(cold, warm)["speedup"], 4)
            (directory / "package" / "test.bin").write_bytes(b"changed")
            changed = summarize(directory, report, **expected)
            with self.assertRaisesRegex(ValueError, "packageIdentity"):
                comparison(cold, changed)
            with self.assertRaisesRegex(ValueError, "effective job count"):
                summarize(directory, report, **(expected | {"jobs": 2}))

    def test_no_cache_hit_is_not_step_reuse(self):
        self.assertEqual(reused_steps({"stages": [{"stage": "landscape", "cached": True}]}), [])
        self.assertEqual(reused_steps({"stages": [{"stage": "materials", "cached": True},
                                                  {"stage": "structures", "partsFromCache": 2},
                                                  {"stage": "compose", "seconds": 1}]}),
                         ["materials", "structures"])
