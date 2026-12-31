import unittest
from vpt_resource_report import summarize


class ResourceReportTests(unittest.TestCase):
    def setUp(self):
        self.run = dict(id=42, run_attempt=1, status="completed", conclusion="success",
                        head_sha="a"*40, created_at="2026-12-30T12:00:00Z",
                        run_started_at="2026-12-30T12:00:00Z", updated_at="2026-12-30T12:05:00Z")
        self.job = dict(id=1, run_id=42, run_attempt=1, status="completed", conclusion="success",
                        name="capture", created_at="2026-12-30T12:00:00Z",
                        started_at="2026-12-30T12:01:00Z", completed_at="2026-12-30T12:02:00Z")
        self.artifact = dict(id=9, name="vpt-example", expired=False, size_in_bytes=100)

    def report(self, jobs=None, artifacts=None):
        jobs = [self.job] if jobs is None else jobs
        artifacts = [self.artifact] if artifacts is None else artifacts
        return summarize(self.run, [dict(total_count=len(jobs), jobs=jobs)],
                         [dict(total_count=len(artifacts), artifacts=artifacts)])

    def test_execution_is_summed_not_wall_time_and_skipped_is_excluded(self):
        result = self.report([self.job, dict(self.job, id=2), dict(self.job, id=3, conclusion="skipped")])
        self.assertEqual(result["runnerExecutionSeconds"], 120)
        self.assertEqual(result["runCreationToUpdateSeconds"], 300)
        self.assertEqual(result["jobs"][0]["queueSeconds"], 60)
        self.assertIsNone(result["jobs"][2]["executionSeconds"])

    def test_mixed_attempt_rejected(self):
        with self.assertRaises(ValueError):
            self.report([dict(self.job, run_attempt=2)])

    def test_incomplete_or_duplicate_pages_rejected(self):
        with self.assertRaises(ValueError):
            summarize(self.run, [dict(total_count=2, jobs=[self.job])], [dict(total_count=0, artifacts=[])])
        with self.assertRaises(ValueError):
            self.report([self.job, self.job])

    def test_missing_execution_is_not_zero(self):
        self.assertIsNone(self.report([dict(self.job, started_at=None)])["runnerExecutionSeconds"])

    def test_only_current_unexpired_vpt_artifacts(self):
        result = self.report(artifacts=[self.artifact, dict(self.artifact, id=10, expired=True),
                                        dict(self.artifact, id=11, name="other")])
        self.assertEqual(result["currentUnexpiredVptArtifactBytes"], 100)

    def test_unfinished_run_rejected(self):
        self.run["status"] = "in_progress"
        with self.assertRaises(ValueError):
            self.report()


if __name__ == "__main__":
    unittest.main()
