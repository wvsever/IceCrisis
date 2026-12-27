"""Synthetic archive fixtures only; no real reviewers or production evidence."""
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import acceptance_evidence as archive
import verify_acceptance as v


class HistoricalEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.policy = v.canonical({"version": 1, "repository": v.REPO, "producerIds": [1],
            "gates": {gate: {"reviewerIds": [idx], "criteriaSHA256": "a"*64,
                             "requiredEvidence": ["qa.json"]}
                      for idx, gate in enumerate(v.GATES, 2)}})
        self.evidence = {"qa.json": b"synthetic"}
        self.binding = v.receipt_payload(1, "b"*40, "game-hud", "c"*64, "structural", None,
            "d"*64, {"asset.png": "e"*64, "source.png": "f"*64},
            {"qa.json": v.sha(self.evidence["qa.json"])}, "a"*64, v.sha(self.policy),
            base="a"*40, inventory_hash="b"*64)
        self.review = {"id": 5, "state": "APPROVED", "commit_id": "b"*40,
            "submitted_at": "2026-01-01T00:00:00Z",
            "user": {"id": 2, "type": "User", "login": "synthetic"},
            "body": json.dumps(dict(self.binding, reviewerId=2))}
        receipt = {"actorId": 1, "asset": "game-hud", "revision": "c"*64,
                   "base": "a"*40, "inventorySHA256": "b"*64}
        self.record = {"version": 1, "result": {
            "status": "authenticated-review-receipt-verified", "binding": self.binding,
            "reviews": v.select_review([self.review], self.binding, {2}, {1}),
            "publicationAuthority": {"authority": receipt, "gitProjection": {
                "git": {"commit": "b"*40}, "authorityReceiptSHA256": v.sha(v.canonical(receipt))}},
            "promotionAuthorized": False, "otherGatesVerified": False},
            "reviewObservations": [self.review]}

    def write(self):
        return archive.write_archive(self.directory, self.record, self.policy, self.evidence)

    def test_exact_bytes_and_idempotent_no_overwrite(self):
        path, digest = self.write()
        self.assertEqual(self.write(), (path, digest))
        result = archive.verify_archive(path, digest)
        self.assertEqual(result["status"], "historical-evidence-integrity-verified")
        self.assertFalse(result["currentAcceptanceVerified"])
        self.assertFalse(result["revocationStatusVerified"])
        self.assertFalse(result["promotionAuthorized"])

    def test_corrupted_archive_or_untrusted_digest(self):
        path, digest = self.write()
        with self.assertRaisesRegex(ValueError, "Independent archive digest"):
            archive.verify_archive(path, None)
        with path.open("ab") as stream:
            stream.write(b"corruption")
        with self.assertRaisesRegex(ValueError, "Archive digest mismatch"):
            archive.verify_archive(path, digest)
        with self.assertRaisesRegex(ValueError, "Existing archive content mismatch"):
            self.write()

    def test_evidence_policy_or_review_binding_change_refused(self):
        with self.assertRaisesRegex(ValueError, "receipt binding"):
            archive.write_archive(self.directory, self.record, self.policy,
                                  {"qa.json": b"amended"})
        with self.assertRaisesRegex(ValueError, "receipt binding"):
            archive.write_archive(self.directory, self.record, self.policy + b"\n", self.evidence)
        self.review["state"] = "DISMISSED"
        with self.assertRaisesRegex(ValueError, "No current"):
            self.write()

    def test_repack_with_altered_evidence_even_with_new_digest_refused(self):
        path, _ = self.write()
        tampered = self.directory / "tampered.zip"
        with zipfile.ZipFile(path) as original, zipfile.ZipFile(tampered, "w") as new:
            for name in original.namelist():
                new.writestr(name, b"amended" if name == "evidence/qa.json" else original.read(name))
        with self.assertRaisesRegex(ValueError, "receipt binding"):
            archive.verify_archive(tampered, archive.file_digest(tampered))

    def test_no_capture_if_live_verifier_refuses(self):
        evidence_dir = self.directory / "evidence"
        evidence_dir.mkdir()
        (evidence_dir / "qa.json").write_bytes(b"synthetic")
        with patch.object(archive, "verify", side_effect=ValueError("No current")):
            with self.assertRaisesRegex(ValueError, "No current"):
                archive.capture(None, 1, "b"*40, "game-hud", "c"*64, "structural",
                                self.policy, evidence_dir, None, self.directory)
        self.assertEqual(list(self.directory.glob("*.zip")), [])

    def test_capture_requires_current_api_review(self):
        evidence_dir = self.directory / "evidence"
        evidence_dir.mkdir()
        (evidence_dir / "qa.json").write_bytes(b"synthetic")
        self.review["state"] = "DISMISSED"
        class API:
            def get(inner, path):
                return [self.review]
        with patch.object(archive, "verify", return_value=self.record["result"]):
            with self.assertRaisesRegex(ValueError, "No current"):
                archive.capture(API(), 1, "b"*40, "game-hud", "c"*64, "structural",
                                self.policy, evidence_dir, None, self.directory)
        self.assertEqual(list(self.directory.glob("*.zip")), [])

if __name__ == "__main__":
    unittest.main()
