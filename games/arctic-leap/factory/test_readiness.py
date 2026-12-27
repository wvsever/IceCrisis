import unittest
import readiness as r

HEAD = "a"*40
REV = "b"*64
SPEC = {"iceberg": {"id":"iceberg", "category":"environment", "kind":"model", "required":True},
        "hud": {"id":"hud", "category":"ui", "kind":"ui", "required":True}}

class ReadinessTests(unittest.TestCase):
    def assemble(self, structural=None, revisions=None, claims=None, pending=None, rc=0):
        return r.assemble(HEAD, "c"*64, SPEC, revisions if revisions is not None else {"iceberg":{}, "hud":{}}, [],
                          structural if structural is not None else {"head":HEAD,"base":HEAD,"validated":[],"findings":[]},
                          2.0, rc, claims, pending)

    def test_missing_is_not_accepted(self):
        report = self.assemble()
        self.assertEqual(report["totals"]["missingAssets"], 2)
        self.assertIsNone(report["totals"]["activeClaims"])
        self.assertFalse(report["releaseReady"])
        self.assertEqual(report["totals"]["verifiedArtisticAcceptances"], 0)

    def test_exact_head_structural_does_not_authorize_release(self):
        report = self.assemble({"head":HEAD,"base":HEAD,"validated":[{"id":"iceberg","revision":REV,"dependencies":[]}],"findings":[]},
                               {"iceberg":{REV:{"model.glb":"d"*40}},"hud":{}})
        row = next(x for x in report["assets"] if x["id"]=="iceberg")["candidates"][0]
        self.assertEqual(row["structural"], "validated-current-head")
        self.assertEqual(row["publicationReceipt"], "not-verified")
        self.assertEqual(row["artisticAcceptance"], "not-verified")
        self.assertFalse(report["releaseReady"])

    def test_stale_or_unknown_evidence_refused(self):
        with self.assertRaisesRegex(ValueError, "exact-head"):
            self.assemble({"head":"d"*40,"base":HEAD,"validated":[],"findings":[]})
        with self.assertRaisesRegex(ValueError, "unknown"):
            self.assemble({"head":HEAD,"base":HEAD,"validated":[{"id":"iceberg","revision":REV}],"findings":[]})

    def test_global_failure_never_counts_clean_validation(self):
        report = self.assemble({"head":HEAD,"base":HEAD,"validated":[{"id":"iceberg","revision":REV}],"findings":[{"message":"dependency conflict"}]},
                               {"iceberg":{REV:{"model.glb":"d"*40}},"hud":{}},rc=1)
        self.assertEqual(report["totals"]["validatedRevisions"],0)
        self.assertEqual(report["telemetry"]["validatorExitCode"],1)
        self.assertFalse(report["releaseReady"])

    def test_observed_claim_and_pending_pr_counts(self):
        report = self.assemble(claims={"iceberg":{"status":"active"},"hud":{"status":"expired"}},
                               pending={"iceberg":[{"number":12}],"hud":[]})
        self.assertEqual(report["totals"]["activeClaims"],1)
        self.assertEqual(report["totals"]["expiredClaims"],1)
        self.assertIn("Candidate PRs",r.summary(report))

class ExactHeadCITests(unittest.TestCase):
    class API:
        def __init__(self, pages):
            self.pages=iter(pages)
        def get(self, path):
            return next(self.pages)

    def test_exact_head_pending_is_not_a_pass(self):
        report=r.exact_head_ci(self.API([{"total_count":1,"workflow_runs":[
            {"id":1,"head_sha":HEAD,"status":"in_progress","conclusion":None}]}]), HEAD)
        self.assertEqual(report["requiredCheckVerdict"],"not-verified")
        self.assertEqual(report["runs"][0]["status"],"in_progress")

    def test_stale_duplicate_and_truncated_refused(self):
        for rows,total in [
            ([{"id":1,"head_sha":"c"*40}],1),
            ([{"id":1,"head_sha":HEAD},{"id":1,"head_sha":HEAD}],2),
            ([],1), ([],301)]:
            with self.subTest(rows=rows,total=total):
                with self.assertRaises(ValueError):
                    r.exact_head_ci(self.API([{"total_count":total,"workflow_runs":rows}]),HEAD)

    def test_workflow_timestamps_are_observations_not_runner_metrics(self):
        row = dict(id=1, head_sha=HEAD, status="completed", conclusion="success",
                   run_attempt=1, created_at="2026-12-27T09:00:00Z",
                   run_started_at="2026-12-27T09:00:03Z",
                   updated_at="2026-12-27T09:00:20Z")
        report = r.exact_head_ci(self.API([{"total_count":1,"workflow_runs":[row]}]), HEAD)
        self.assertEqual(report["runs"][0]["timing"],
                         {"creationToRunStartSeconds":3,"runStartToLastUpdateSeconds":17})
        self.assertEqual(report["requiredCheckVerdict"],"not-verified")
        self.assertIsNone(r.observed_run_timing(dict(row,status="in_progress"))["runStartToLastUpdateSeconds"])
        self.assertIsNone(r.observed_run_timing(dict(row,run_attempt=2))["creationToRunStartSeconds"])
        for bad in (None,"invalid","2026-12-27T09:00:30Z","2026-02-30T09:00:00Z"):
            self.assertIsNone(r.observed_run_timing(dict(row,run_started_at=bad))["runStartToLastUpdateSeconds"])

    def test_empty_observation_is_not_a_pass(self):
        report=r.exact_head_ci(self.API([{"total_count":0,"workflow_runs":[]}]),HEAD)
        self.assertEqual(report["runs"],[])
        self.assertEqual(report["requiredCheckVerdict"],"not-verified")

if __name__ == "__main__":
    unittest.main()
