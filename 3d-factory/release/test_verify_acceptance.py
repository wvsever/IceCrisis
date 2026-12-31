import json
import unittest
import verify_acceptance as v

HEAD = "a" * 40
H = "b" * 64
PAYLOAD = v.receipt_payload(1, HEAD, "iceberg", H, "artistic", None, H, {"a.glb": H}, {"preview.png": H}, H, H, base="c" * 40, inventory_hash=H)

def review(uid=2, state="APPROVED", head=HEAD, payload=None, rid=1, time="2026-01-01T00:00:00Z"):
    return {"id": rid, "state": state, "commit_id": head, "submitted_at": time,
            "user": {"id": uid, "type": "User", "login": "reviewer"},
            "body": json.dumps(dict(PAYLOAD, reviewerId=uid) if payload is None else payload)}

class ReceiptTests(unittest.TestCase):
    def verify(self, reviews):
        return v.select_review(reviews, PAYLOAD, {2, 3}, {1})

    def test_exact_authenticated_review(self):
        self.assertEqual(self.verify([review()])[0]["reviewId"], 1)

    def test_self_or_unauthorized_review(self):
        for uid in (1, 4):
            with self.assertRaisesRegex(ValueError, "No current"):
                self.verify([review(uid=uid)])

    def test_non_numeric_reviewer_identity_refused(self):
        # bool is an int subclass and would otherwise alias numeric account 1.
        with self.assertRaisesRegex(ValueError, "Unverifiable review identity"):
            v.select_review([review(uid=True)], PAYLOAD, {1}, set())

    def test_stale_commit(self):
        with self.assertRaisesRegex(ValueError, "No current"):
            self.verify([review(head="c" * 40)])

    def test_wrong_gate_evidence_revision_or_criteria(self):
        for fields in ({"version": 1}, {"base": "d" * 40}, {"inventorySHA256": "c" * 64}, {"gate": "runtime"}, {"revision": "c" * 64}, {"criteriaSHA256": "c" * 64}, {"evidence": {"preview.png": "c" * 64}}, {"policySHA256": "c" * 64}, {"reviewerId": 3}):
            body = dict(PAYLOAD, reviewerId=2)
            body.update(fields)
            with self.assertRaisesRegex(ValueError, "No current"):
                self.verify([review(payload=body)])

    def test_dismissed_or_superseded(self):
        for state in ("DISMISSED", "APPROVED"):
            newer = review(state=state, head="c" * 40, rid=2, time="2026-01-02T00:00:00Z")
            with self.assertRaisesRegex(ValueError, "No current"):
                self.verify([review(), newer])

    def test_unresolved_changes_requested(self):
        with self.assertRaisesRegex(ValueError, "requests changes"):
            self.verify([review(), review(uid=3, state="CHANGES_REQUESTED", rid=2)])

    def test_paginated_review_list_refuses(self):
        with self.assertRaisesRegex(ValueError, "incomplete"):
            self.verify([review()] * 100)

    def test_producer_excluded_from_policy(self):
        rule = {"reviewerIds": [1], "criteriaSHA256": H, "requiredEvidence": ["preview.png"]}
        policy = {"version": 1, "repository": v.REPO, "producerIds": [1], "gates": {gate: rule for gate in v.GATES}}
        with self.assertRaisesRegex(ValueError, "Producer"):
            v.load_policy(json.dumps(policy))

    def policy(self):
        return {"version": 1, "repository": v.REPO, "producerIds": [1],
                "gates": {gate: {"reviewerIds": [i], "criteriaSHA256": H,
                                 "requiredEvidence": ["preview.png"]} for i, gate in enumerate(v.GATES, 2)}}

    def test_cross_gate_reviewer_overlap_rejected(self):
        policy = self.policy()
        self.assertEqual(v.load_policy(json.dumps(policy)), policy)
        policy["gates"]["runtime"]["reviewerIds"] = [2]
        with self.assertRaisesRegex(ValueError, "disjoint"):
            v.load_policy(json.dumps(policy))

    def test_unregistered_producer_rejected_before_fetching_candidate(self):
        class API:
            def get(self, path):
                if path != "pulls/1":
                    raise AssertionError("Unexpected candidate fetch")
                return {"state": "open", "head": {"sha": HEAD, "repo": {"full_name": v.REPO}},
                        "base": {"sha": "c"*40, "ref": "main", "repo": {"full_name": v.REPO}},
                        "user": {"id": 9}}
        with self.assertRaisesRegex(ValueError, "not an authorized producer"):
            v.verify(API(), 1, HEAD, "iceberg", H, "artistic", json.dumps(self.policy()), None)

    def test_authorized_producer_without_authority_still_refused(self):
        class API:
            def get(self, path):
                if path != "pulls/1":
                    raise AssertionError("Unexpected candidate fetch")
                return {"state":"open","head":{"sha":HEAD,"repo":{"full_name":v.REPO}},
                        "base":{"sha":"c"*40,"ref":"main","repo":{"full_name":v.REPO}},"user":{"id":1}}
        with self.assertRaisesRegex(ValueError,"AUTHORITY_UNAVAILABLE"):
            v.verify(API(),1,HEAD,"iceberg",H,"artistic",json.dumps(self.policy()),None)

    def test_legacy_receipt_cannot_be_replayed(self):
        legacy = dict(PAYLOAD, reviewerId=2, version=1)
        del legacy["base"]
        del legacy["inventorySHA256"]
        with self.assertRaisesRegex(ValueError, "No current"):
            self.verify([review(payload=legacy)])

    def test_nonmodel_descriptor_binding(self):
        spec = {"kind": "ui", "roles": ["hud"]}
        descriptor = {"kind": "ui", "files": [{"role": "hud", "runtime": {"path": "hud.png", "sha256": H},
                      "source": {"path": "master.png", "sha256": H}}]}
        self.assertEqual(len(v.asset_descriptors(descriptor, spec)), 2)
        descriptor["files"][0]["source"]["path"] = "HUD.png"
        with self.assertRaisesRegex(ValueError, "duplicate"):
            v.asset_descriptors(descriptor, spec)

    def test_duplicate_json_fields(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            v.strict_json('{"a":1,"a":2}')

if __name__ == "__main__":
    unittest.main()
