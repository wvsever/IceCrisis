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

    def make_successor(self):
        policy = json.loads(self.policy)
        policy.update(version=2, revalidatorIds=[5])
        self.policy = v.canonical(policy)
        self.binding["policySHA256"] = v.sha(self.policy)
        self.review["body"] = json.dumps(dict(self.binding, reviewerId=2))
        result = self.record["result"]
        result["reviews"] = v.select_review([self.review], self.binding, {2}, {1})
        publication = result["publicationAuthority"]
        receipt = publication["authority"]
        projected = publication["gitProjection"]
        receipt.update(base="9"*40, requestId="8"*32,
                       files=dict(self.binding["assetFiles"],
                                  **{"candidate.json": self.binding["descriptorSHA256"]}))
        projected.update(requestId=receipt["requestId"],
                         authorityReceiptSHA256=v.sha(v.canonical(receipt)))
        projected["git"].update(base=receipt["base"], revision=receipt["revision"])
        successor = {"version":1,"kind":"arctic-leap-successor-revalidation",
                     "repository":v.REPO,"pr":self.binding["pullRequest"],
                     "head":self.binding["head"],"asset":receipt["asset"],
                     "revision":receipt["revision"],"producerId":receipt["actorId"],
                     "originalRequestId":receipt["requestId"],"originalBase":receipt["base"],
                     "base":self.binding["base"],"inventorySHA256":self.binding["inventorySHA256"],
                     "policySHA256":self.binding["policySHA256"],
                     "originalAuthoritySHA256":v.sha(v.canonical(publication)),
                     "dependencyClosure":{receipt["asset"]:{"revision":receipt["revision"],
                                                            "files":dict(receipt["files"])}}}
        review = {"id":10,"state":"APPROVED","commit_id":self.binding["head"],
                  "submitted_at":"2026-01-01T00:00:00Z",
                  "user":{"id":5,"type":"User","login":"synthetic-revalidator"},
                  "body":json.dumps(dict(successor,reviewerId=5))}
        att = {"binding":successor,"reviews":v.select_review([review],successor,{5},{1})}
        publication["successorRevalidation"] = att
        self.record.update(version=2, successorReviewObservations=[review])
        return att, review

    def test_successor_archive_and_legacy_observation_distinction(self):
        self.make_successor()
        path, digest = self.write()
        result = archive.verify_archive(path, digest)
        self.assertTrue(result["successorReviewObservationsVerified"])
        self.assertFalse(result["currentAcceptanceVerified"])
        self.assertFalse(result["promotionAuthorized"])
        self.record["version"] = 1
        del self.record["successorReviewObservations"]
        legacy, digest = self.write()
        self.assertFalse(archive.verify_archive(legacy,digest)
                         ["successorReviewObservationsVerified"])

    def test_successor_cross_binding_mutations(self):
        att, review = self.make_successor()
        successor = att["binding"]
        for field, wrong in (("policySHA256","0"*64),("inventorySHA256","0"*64),
                             ("producerId",2),("originalRequestId","0"*32),
                             ("asset","other"),("revision","0"*64)):
            with self.subTest(field=field):
                old = successor[field]
                successor[field] = wrong
                # Recompute synthetic review body and summary: a coherent but
                # wrongly bound successor must still be rejected.
                review["body"] = json.dumps(dict(successor,reviewerId=5))
                att["reviews"] = v.select_review([review],successor,{5},{1})
                with self.assertRaisesRegex(ValueError,"Archive successor binding mismatch"):
                    self.write()
                successor[field] = old
        successor["dependencyClosure"][successor["asset"]]["files"]["asset.png"] = "0"*64
        review["body"] = json.dumps(dict(successor,reviewerId=5))
        att["reviews"] = v.select_review([review],successor,{5},{1})
        with self.assertRaisesRegex(ValueError,"root closure mismatch"):
            self.write()

    def test_successor_review_role_digest_and_dismissal(self):
        att, review = self.make_successor()
        summary = att["reviews"][0]
        old = dict(summary)
        for uid in (1,2,3,4,6):
            with self.subTest(uid=uid):
                summary.update(reviewerId=uid, receiptSHA256=v.sha(v.canonical(
                    dict(att["binding"],reviewerId=uid))))
                with self.assertRaisesRegex(ValueError,"successor review binding mismatch"):
                    self.write()
        summary.update(old)
        summary["receiptSHA256"] = "0"*64
        with self.assertRaisesRegex(ValueError,"successor review binding mismatch"):
            self.write()
        summary.update(old)
        review["state"] = "DISMISSED"
        with self.assertRaises(ValueError):
            self.write()

    def test_successor_capture_retains_observations_and_refuses_dismissal(self):
        _, successor_review = self.make_successor()
        evidence_dir = self.directory / "evidence"
        evidence_dir.mkdir()
        (evidence_dir / "qa.json").write_bytes(self.evidence["qa.json"])
        binding = self.binding
        calls = [0]
        dismiss_on_refresh = [False]

        class API:
            def get(inner, path):
                if path == "pulls/1/reviews?per_page=100":
                    calls[0] += 1
                    if dismiss_on_refresh[0] and calls[0] == 2:
                        return [self.review, dict(successor_review, state="DISMISSED")]
                    return [self.review, successor_review]
                if path == "pulls/1":
                    return {"state":"open","head":{"sha":binding["head"],
                            "repo":{"full_name":v.REPO}},"base":{"sha":binding["base"],
                            "ref":"main","repo":{"full_name":v.REPO}},"user":{"id":1}}
                if path == "git/ref/heads/main":
                    return {"object":{"sha":binding["base"]}}
                raise AssertionError(path)

        def capture():
            return archive.capture(API(),1,binding["head"],binding["asset"],
                                   binding["revision"],binding["gate"],self.policy,
                                   evidence_dir,None,self.directory)

        with patch.object(archive,"verify",return_value=self.record["result"]):
            path, digest = capture()
            self.assertTrue(archive.verify_archive(path,digest)
                            ["successorReviewObservationsVerified"])
            calls[0] = 0
            dismiss_on_refresh[0] = True
            with self.assertRaisesRegex(ValueError,"Successor reviews changed"):
                capture()
            self.assertEqual(list(self.directory.glob("*.zip")),[path])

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

    def test_aba_archive_replacement_cannot_substitute_verified_review(self):
        path, digest = self.write()
        original = path.read_bytes()
        original_review_id = self.review["id"]
        # A second internally consistent archive with different review metadata.
        # It is valid in isolation but NOT covered by the original digest.
        self.review["id"] = 99
        self.record["result"]["reviews"] = v.select_review(
            [self.review], self.binding, {2}, {1})
        alternate, alternate_digest = self.write()
        self.assertNotEqual(alternate_digest, digest)
        alternate_bytes = alternate.read_bytes()
        self.assertEqual(archive.verify_archive(alternate, alternate_digest)
                         ["reviews"][0]["reviewId"], 99)
        open_zip = zipfile.ZipFile
        check_record = archive.check_record

        def replace_before_parse(file, *args, **kwargs):
            path.write_bytes(alternate_bytes)
            return open_zip(file, *args, **kwargs)

        def restore_after_parse(*args, **kwargs):
            path.write_bytes(original)
            return check_record(*args, **kwargs)

        with patch.object(archive.zipfile, "ZipFile", side_effect=replace_before_parse), \
             patch.object(archive, "check_record", side_effect=restore_after_parse):
            result = archive.verify_archive(path, digest)
        self.assertEqual(result["archiveSHA256"], digest)
        self.assertEqual(result["reviews"][0]["reviewId"], original_review_id)
        self.assertEqual(path.read_bytes(), original)
        self.assertFalse(result["promotionAuthorized"])

    def test_snapshot_size_limit_and_nonregular_input(self):
        path, digest = self.write()
        with patch.object(archive, "ARCHIVE_LIMIT", 1):
            with self.assertRaisesRegex(ValueError, "Archive size limit"):
                archive.verify_archive(path, digest)
        with self.assertRaisesRegex(ValueError, "Nonregular archive"):
            archive.verify_archive(self.directory, digest)
        link = self.directory / "linked.zip"
        link.symlink_to(path)
        with self.assertRaisesRegex(ValueError, "Nonregular archive"):
            archive.verify_archive(link, digest)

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
