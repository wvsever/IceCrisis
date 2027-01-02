"""Synthetic capture directories: one complete, then one defect at a time."""

import contextlib
import hashlib
import io
import json
import struct
import tempfile
import unittest
import zlib
from pathlib import Path

import check_captures as checker

COMMIT, OTHER = "a" * 40, "b" * 40
CASES = ["fjord-overview--clear-daylight", "fjord-coast--golden-hour"]
SIZE = (4, 3)


def png(shade, size=SIZE, extra=b""):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + bytes([shade]) * size[0] * 3 for _ in range(size[1])) + extra
    return (checker.SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", *size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


class CaptureEvidence(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.summary = {"schemaVersion": 1, "commit": COMMIT, "workingTreeDirty": False, "sceneRevision": "r-" + "0" * 32,
                        "packageProducer": {"commits": [COMMIT], "workingTreeDirty": False},
                        "backend": "webgpu", "expected": list(CASES), "missing": [], "passed": True, "cases": []}
        for shade, case in enumerate(CASES):
            image, (camera, profile) = png(shade), case.split("--")
            (self.directory / f"{case}.png").write_bytes(image)
            digest = hashlib.sha256(image).hexdigest()
            self.write_record(case, {
                "caseId": case, "passed": True, "problems": [], "commit": COMMIT, "workingTreeDirty": False,
                "packageProducer": self.summary["packageProducer"],
                "image": {"path": f"{case}.png", "bytes": len(image), "sha256": digest, "width": SIZE[0], "height": SIZE[1]},
                "receipt": {"commit": COMMIT, "state": "ready", "errors": [], "backend": {"actual": "webgpu"},
                            "camera": {"id": camera}, "lighting": {"id": profile},
                            "viewport": {"width": SIZE[0], "height": SIZE[1]},
                            "package": {"scene": {"revision": self.summary["sceneRevision"]}}}})
            self.summary["cases"].append({"caseId": case, "passed": True, "problems": [], "backend": "webgpu", "imageSha256": digest,
                                          "receiptSha256": self.digest(f"{case}.json")})
        self.write_summary()

    def digest(self, name):
        return hashlib.sha256((self.directory / name).read_bytes()).hexdigest()

    def write_summary(self):
        (self.directory / "captures.json").write_text(json.dumps(self.summary))

    def write_record(self, case, record):
        (self.directory / f"{case}.json").write_text(json.dumps(record))

    def change_record(self, keys, value):
        """Change one receipt value and reseal its hash, so only the value itself can be the defect."""
        path = self.directory / f"{CASES[0]}.json"
        record = target = json.loads(path.read_text())
        for key in keys[:-1]:
            target = target[key]
        target[keys[-1]] = value
        self.write_record(CASES[0], record)
        self.summary["cases"][0]["receiptSha256"] = self.digest(path.name)
        self.write_summary()

    def replace_image(self, data, reseal):
        (self.directory / f"{CASES[0]}.png").write_bytes(data)
        if reseal:
            self.change_record(("image", "sha256"), hashlib.sha256(data).hexdigest())
            self.change_record(("image", "bytes"), len(data))
            self.summary["cases"][0]["imageSha256"] = hashlib.sha256(data).hexdigest()
            self.write_summary()

    def problems(self, **changes):
        options = {"commit": COMMIT, "cases": CASES, "size": SIZE} | changes
        return checker.check_captures(self.directory, **options)

    def rejects(self, expected, **changes):
        found = self.problems(**changes)
        self.assertTrue(any(expected in p for p in found), found)

    def test_complete_evidence_passes(self):
        self.assertEqual(self.problems(), [])
        arguments = [str(self.directory), "--commit", COMMIT, "--size", "4x3", "--cases"]
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(checker.main([*arguments, ",".join(c.replace("--", ":") for c in CASES)]), 0)
            self.assertEqual(checker.main([*arguments, CASES[0].replace("--", ":")]), 1)
            with self.assertRaises(SystemExit):
                checker.main([*arguments, ""])

    def test_structure_preview_case_ids(self):
        for case in ("yard_lamp-front34--clear-daylight", "yard_lamp-back34--clear-daylight"):
            with self.subTest(case=case):
                self.assertIsNotNone(checker.CASE_ID.fullmatch(case))
        for case in ("../yard_lamp--clear-daylight", "yard__lamp--clear-daylight",
                     "yard/lamp--clear-daylight", "yard_lamp--clear_daylight",
                     "yard_lamp--clear-daylight--extra"):
            with self.subTest(case=case):
                self.assertIsNone(checker.CASE_ID.fullmatch(case))

    def test_corrupt_images(self):
        good = png(0)
        flipped = bytearray(good)
        flipped[45] ^= 1
        for data, expected in ((b"GIF89a" + good, "signature"), (good[:-6], "truncated"), (bytes(flipped), "corrupt"),
                               (good + b"x", "after the end"), (png(0, extra=b"\0"), "wrong length"), (b"", "signature")):
            with self.subTest(expected):
                self.replace_image(data, reseal=True)
                self.rejects(expected)

    def test_wrong_dimensions(self):
        self.replace_image(png(0, (8, 3)), reseal=True)
        self.rejects("image size is (8, 3)")

    def test_substituted_image(self):
        self.replace_image(png(99), reseal=False)
        self.rejects("imageSha256")

    def test_one_image_for_two_cases(self):
        self.replace_image((self.directory / f"{CASES[1]}.png").read_bytes(), reseal=True)
        self.rejects("same image bytes")

    def test_edited_receipt(self):
        path = self.directory / f"{CASES[0]}.json"
        path.write_text(path.read_text() + " ")
        self.rejects("receiptSha256")

    def test_missing_files_and_cases(self):
        self.rejects("lacks fjord-bear--golden-hour", cases=[*CASES, "fjord-bear--golden-hour"])
        (self.directory / f"{CASES[0]}.png").unlink()
        self.rejects("file is missing")
        self.summary["cases"].pop()
        self.summary["missing"] = [CASES[1]]
        self.write_summary()
        self.rejects("missing is")
        self.rejects(f"cases lacks {CASES[1]}")
        (self.directory / "captures.json").unlink()
        self.rejects("captures.json")

    def test_duplicate_and_unrequested_cases(self):
        self.rejects("unrequested", cases=CASES[:1])
        self.rejects("repeats a case", cases=[CASES[0], *CASES])
        self.summary["cases"].append(self.summary["cases"][0])
        self.write_summary()
        self.rejects(f"cases repeats {CASES[0]}")
        (self.directory / "extra.png").write_bytes(png(5))
        self.rejects("not part of the evidence")

    def test_wrong_backend(self):
        self.change_record(("receipt", "backend", "actual"), "webgl2")
        self.rejects("receipt.backend.actual is 'webgl2'")
        self.summary["cases"][0]["backend"] = "webgl2"
        self.write_summary()
        self.rejects("listed backend")
        self.rejects("captures.json: backend", backend="webgl2")

    def test_wrong_revision(self):
        self.rejects("commit", commit=OTHER)
        self.change_record(("receipt", "commit"), OTHER)
        self.rejects("receipt.commit")

    def test_package_from_other_sources(self):
        for producer, expected in (({"commits": [OTHER], "workingTreeDirty": False}, "packageProducer.commits"),
                                   ({"commits": [COMMIT, OTHER], "workingTreeDirty": False}, "packageProducer.commits"),
                                   ({"commits": [COMMIT], "workingTreeDirty": True}, "packageProducer.workingTreeDirty")):
            with self.subTest(producer):
                self.summary["packageProducer"] = producer
                self.change_record(("packageProducer",), producer)
                self.rejects(f"captures.json: {expected}")
                self.rejects(f"captures.json: {expected}", allow_dirty=True)
                self.assertFalse([p for p in self.problems(allow_dirty_package=True) if CASES[0] in p or "captures.json" in p])
        self.rejects(f"{CASES[1]}: packageProducer", allow_dirty_package=True)  # the receipts disagree
        del self.summary["packageProducer"]
        self.write_summary()
        self.rejects("captures.json: packageProducer")
        self.rejects("captures.json: packageProducer is missing", allow_dirty_package=True)

    def test_other_receipt_defects(self):
        for keys, value in ((("commit",), OTHER), (("receipt", "package", "scene", "revision"), "r-" + "1" * 32),
                            (("problems",), ["page error: x"]), (("receipt", "errors"), ["shader"]), (("receipt", "state"), "lost"),
                            (("receipt", "camera", "id"), "fjord-seam"), (("workingTreeDirty",), True), (("passed",), 1)):
            with self.subTest(keys):
                original = (self.directory / f"{CASES[0]}.json").read_text()
                self.change_record(keys, value)
                self.rejects(".".join(keys))
                (self.directory / f"{CASES[0]}.json").write_text(original)

    def test_malformed_documents(self):
        for text in ("[]", "{", '{"a": 1, "a": 2}', '{"cases": 3}', '{"cases": [1], "expected": [{}]}'):
            with self.subTest(text):
                (self.directory / "captures.json").write_text(text)
                self.rejects("captures.json")

    def test_contact_sheets_preserve_originals(self):
        from contact_sheets import make_sheets
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "sheets"
            before = {p.name: p.read_bytes() for p in self.directory.iterdir()}
            result = make_sheets(self.directory, out, commit=COMMIT)
            self.assertEqual(result["kind"], "resized-contact-sheet-not-original-evidence")
            self.assertEqual([p["caseId"] for p in result["originals"]], CASES)
            self.assertEqual(result["captureManifestSha256"], self.digest("captures.json"))
            self.assertEqual(result["pages"][0]["sha256"], hashlib.sha256((out / "contact-sheet-01.png").read_bytes()).hexdigest())
            self.assertIn("Untouched PNG", (out / "index.html").read_text())
            self.assertEqual(before, {p.name: p.read_bytes() for p in self.directory.iterdir()})
            with self.assertRaises(checker.EvidenceError):
                make_sheets(self.directory, out, commit=COMMIT)

    def test_contact_sheets_reject_invalid_evidence_and_output(self):
        from contact_sheets import make_sheets
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "sheets"
            with self.assertRaises(checker.EvidenceError):
                make_sheets(self.directory, self.directory / "sheets", commit=COMMIT)
            with self.assertRaises(checker.EvidenceError):
                make_sheets(self.directory, out, commit=OTHER)
            self.replace_image(png(99), reseal=False)
            with self.assertRaises(checker.EvidenceError):
                make_sheets(self.directory, out, commit=COMMIT)
            self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
