"""Tests for the benchmark harness, not photographic evidence."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import benchmark_materials as bench


class BenchmarkMaterials(unittest.TestCase):
    def test_inventory_and_hash_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            maps = {}
            for name in ("baseColor", "normal", "orm", "height"):
                data = name.encode()
                path = name + ".png"
                (root / path).write_bytes(data)
                maps[name] = {"path": path, "bytes": len(data),
                              "sha256": hashlib.sha256(data).hexdigest()}
            (root / "materials.json").write_text(json.dumps({"materials": [{"maps": maps}]}))
            self.assertEqual(len(bench.inventory(root)), 5)
            (root / "extra.png").write_bytes(b"extra")
            with self.assertRaisesRegex(ValueError, "unexpected files"):
                bench.inventory(root)
            (root / "extra.png").unlink()
            (root / "normal.png").write_bytes(b"wrong")
            with self.assertRaisesRegex(ValueError, "incorrect map"):
                bench.inventory(root)
            (root / "normal.png").unlink()
            with self.assertRaisesRegex(ValueError, "missing or incorrect map"):
                bench.inventory(root)

    def test_comparison_checks_every_repeat_and_variant(self):
        def sample(variant, seconds, rss, files):
            return dict(variant=variant, seconds=seconds, peakRssMiB=rss, files=files)
        a = {"a.png": {"bytes": 7, "sha256": "a"}}
        b = {"a.png": {"bytes": 7, "sha256": "b"}}
        samples = [sample("baseline", 2, 20, a), sample("candidate", 1, 10, a),
                   sample("candidate", 3, 30, a), sample("baseline", 4, 40, a)]
        result = bench.compare(samples)
        self.assertTrue(result["identical"])
        self.assertEqual(result["variants"]["baseline"]["medianSeconds"], 3)
        self.assertEqual(result["variants"]["candidate"]["medianPeakRssMiB"], 20)
        samples[-1]["files"] = b
        self.assertEqual(bench.compare(samples)["changedFiles"], ["a.png"])
        self.assertFalse(bench.compare(samples)["identical"])
        with self.assertRaisesRegex(ValueError, "incomplete"):
            bench.compare(samples[:1])

    def test_snapshot_reverts_only_two_modules(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            repo = root / "repo"
            repo.mkdir()
            def git(*args):
                return subprocess.check_output(["git", "-C", str(repo), *args])
            git("init", "-q")
            git("config", "user.email", "test@example.invalid")
            git("config", "user.name", "Benchmark fixture")
            package = repo / bench.PACKAGE
            package.mkdir(parents=True)
            sources = repo / "arctic-factory/sources"
            sources.mkdir(parents=True)
            for name in (*bench.MODULES, "recipe.py"):
                (package / name).write_text("old")
            (sources / "scan.txt").write_text("old scan")
            git("add", ".")
            git("commit", "-qm", "baseline")
            baseline = git("rev-parse", "HEAD").decode().strip()
            for name in (*bench.MODULES, "recipe.py"):
                (package / name).write_text("new")
            (sources / "scan.txt").write_text("new scan")
            git("add", ".")
            git("commit", "-qm", "candidate")
            candidate = git("rev-parse", "HEAD").decode().strip()
            (package / "recipe.py").write_text("uncommitted")
            scratch = root / "scratch"
            scratch.mkdir()
            with patch.object(bench, "ROOT", repo), patch.object(bench, "BASELINE", baseline):
                variants = bench.snapshot(scratch, candidate)
            for variant, target in variants.items():
                self.assertEqual((target / bench.PACKAGE / "recipe.py").read_text(), "new")
                self.assertEqual((target / "arctic-factory/sources/scan.txt").read_text(), "new scan")
                for name in bench.MODULES:
                    self.assertEqual((target / bench.PACKAGE / name).read_text(),
                                     "old" if variant == "baseline" else "new")


if __name__ == "__main__":
    unittest.main()
