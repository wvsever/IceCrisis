"""Synthetic ledger fixtures only; real PNG decode and comparisons run in the workflow."""
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("comparison", Path(__file__).with_name("compare-orchestration.py"))
comparison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(comparison)
COMMIT = "a" * 40


def fixture(root, mode):
    folder = root / "last-bear-standing"
    folder.mkdir(parents=True)
    records, files, timings = [], [], []
    for case in comparison.CASES:
        # A header fixture, not a decoded or visually verified screenshot.
        data = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", *comparison.SIZE)
        name = case + ".png"
        (folder / name).write_bytes(data)
        digest = hashlib.sha256(data).hexdigest()
        records.append(dict(id=case, sha256=digest, backend="webgpu", done=True, problems=[],
                            tick=10, bear=0, calls=25, triangles=100, gpu="fixture"))
        files.append(dict(file=name, sha256=digest, width=1280, height=720, bytes=len(data)))
        timings.append(dict(id=case, success=True, lane=0, launchMs=1, contextMs=1, readyMs=1,
                            screenshotMs=1, verifyMs=1, cleanupMs=1, elapsedMs=6))
    ledger = dict(mode=mode, requested=list(comparison.CASES), lanes=2, contexts=8, failed=0,
                  launches=8 if mode == "fresh-process" else 2, frames=3, lens=58,
                  elapsedMs=100 if mode == "fresh-process" else 75, timings=timings)
    (folder / "record.json").write_text(json.dumps(dict(commit=COMMIT, changed=False, backend="webgpu",
        graphics="software", width=1280, height=720, pictures=records, orchestration=ledger)))
    (folder / "part.json").write_text(json.dumps(dict(commit=COMMIT, changed=[], good=True,
        part="last-bear-standing", pictures=files)))
    return folder


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.fresh = Path(self.temp.name) / "fresh"
        self.reuse = Path(self.temp.name) / "reuse"
        fixture(self.fresh, "fresh-process")
        self.folder = fixture(self.reuse, "process-reuse")

    def change(self, edit):
        path = self.folder / "record.json"
        record = json.loads(path.read_text())
        edit(record)
        path.write_text(json.dumps(record))

    def test_matched_pair(self):
        report = comparison.compare(self.fresh, self.reuse, COMMIT)
        self.assertEqual(report["sessionReductionPercent"], 25)
        self.assertEqual(len(report["cases"]), 8)

    def test_missing_original(self):
        (self.folder / "start.png").unlink()
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)

    def test_wrong_hash(self):
        path = self.folder / "start.png"
        path.write_bytes(path.read_bytes() + b"bad")
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)

    def test_backend_fallback(self):
        self.change(lambda r: r["pictures"][0].update(backend="webgl2"))
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)

    def test_changed_tick(self):
        self.change(lambda r: r["pictures"][0].update(tick=11))
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)

    def test_duplicate_case(self):
        self.change(lambda r: r["pictures"].append(r["pictures"][0]))
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)

    def test_failed_context(self):
        self.change(lambda r: r["orchestration"].update(failed=1))
        with self.assertRaises(ValueError):
            comparison.compare(self.fresh, self.reuse, COMMIT)


if __name__ == "__main__":
    unittest.main()
