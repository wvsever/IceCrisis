"""REF-only negative fixtures. No generated screenshot is evidence."""
import copy
import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

import evidence as e


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.head = "a" * 40
        self.run = dict(id=19, run_attempt=2, path=".github/workflows/" + e.WORKFLOW,
                        event="workflow_dispatch", head_branch="main", status="completed",
                        conclusion="success", head_sha="b" * 40,
                        repository=dict(id=1, full_name=e.REPO),
                        head_repository=dict(id=1, full_name=e.REPO))
        self.response = dict(resolved=dict(gameCommit=self.head),
                             runs=[dict(workflow=e.WORKFLOW, runId=19, attempt=2)])
        self.rows = [dict(id=i, name=f"vpt-{self.head}-comprehensive-{b}-{suffix}-2",
                          size_in_bytes=10, expired=False, expires_at="2099-01-01T00:00:00Z",
                          workflow_run=dict(id=19, head_sha="b"*40, repository_id=1,
                                            head_repository_id=1))
                     for i, ((b, _), suffix) in enumerate(e.LANES.items(), 1)]

    def discover(self):
        return e.discover(self.response, self.run, dict(total_count=len(self.rows), artifacts=self.rows))

    def reject(self, code):
        with self.assertRaises(e.EvidenceError) as ctx:
            self.discover()
        self.assertEqual(ctx.exception.code, code)

    def test_exact_four_lanes(self):
        self.assertEqual(len(self.discover()), 4)

    def test_missing(self):
        self.rows.pop()
        self.reject("ARTIFACT_MISSING")

    def test_duplicate(self):
        self.rows.append({**self.rows[0], "id": 99})
        self.reject("INVENTORY_INVALID")

    def test_expired(self):
        self.rows[0]["expired"] = True
        self.reject("ARTIFACT_EXPIRED")

    def test_expiry_clock(self):
        self.rows[0]["expires_at"] = "2000-01-01T00:00:00Z"
        self.reject("ARTIFACT_EXPIRED")

    def test_wrong_attempt(self):
        self.run["run_attempt"] = 3
        self.reject("RUN_MISMATCH")

    def test_wrong_run(self):
        self.rows[0]["workflow_run"]["id"] = 20
        self.reject("RUN_MISMATCH")

    def test_corrupt_archive(self):
        with TemporaryDirectory() as t:
            p = Path(t) / "1.zip"
            p.write_bytes(b"not an archive")
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(p, {**self.rows[0], "size_in_bytes": p.stat().st_size},
                            self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_CORRUPT")

    def test_missing_archive(self):
        with TemporaryDirectory() as t:
            with self.assertRaises(e.EvidenceError) as ctx:
                e.read_lane(Path(t) / "1.zip", self.rows[0], self.response["resolved"], "webgpu", "engine")
            self.assertEqual(ctx.exception.code, "ARTIFACT_MISSING")

    def test_duplicate_manifest_key(self):
        with self.assertRaises(e.EvidenceError):
            e.parse(b'{"id":1,"id":2}')


if __name__ == "__main__":
    unittest.main()
