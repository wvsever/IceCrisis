import copy
import unittest
from datetime import datetime, timezone

from vpt_retention import plan, REPO, REPO_ID


class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 30, 21, 40, tzinfo=timezone.utc)
        self.refs = [dict(repository=REPO, run=1, artifactId=i, checkout='a'*40,
                          artifactDigest='sha256:'+'b'*64, expiresAt='2027-01-01T00:00:00Z',
                          priority=p) for i,p in [(2,'minor'),(3,'critical')]]
        self.snap = dict(repository=REPO, run=1, fetchedAt='2026-12-30T21:39:00Z',
                         total_count=2, artifacts=[dict(id=r['artifactId'],
                         name='vpt-'+'a'*40+'-targeted-webgpu-1',
                         digest=r['artifactDigest'], expires_at=r['expiresAt'], expired=False,
                         size_in_bytes=100, workflow_run=dict(id=1,repository_id=REPO_ID,
                         head_sha='a'*40)) for r in self.refs])

    def report(self, budget=200, count=2):
        return plan(self.refs,[self.snap],budget,count,now=self.now)

    def test_priority_and_byte_budget(self):
        result = self.report(budget=150)
        self.assertEqual(result['plannedArchiveBytes'],100)
        self.assertEqual(result['references'][0]['artifactId'],3)
        self.assertEqual(result['references'][0]['availability'],'EXPIRING_METADATA_ONLY')
        self.assertEqual(result['references'][1]['plan'],'OUTSIDE_BUDGET')

    def test_count_budget(self):
        self.assertEqual(self.report(count=1)['plannedArchives'],1)

    def test_missing_complete(self):
        self.snap['artifacts'].pop()
        self.snap['total_count']=1
        self.assertEqual(self.report()['references'][0]['availability'],'MISSING_FROM_COMPLETE_LIST')

    def test_missing_partial(self):
        self.snap['artifacts'].pop()
        self.assertEqual(self.report()['references'][0]['availability'],'UNKNOWN_PARTIAL_LIST')

    def test_stale_snapshot(self):
        self.snap['fetchedAt']='2026-12-30T20:00:00Z'
        self.assertEqual(self.report()['plannedArchives'],0)
        self.assertEqual(self.report()['references'][0]['availability'],'STALE_SNAPSHOT')

    def test_expired_flag(self):
        self.snap['artifacts'][1]['expired']=True
        self.assertEqual(self.report()['references'][0]['availability'],'EXPIRED')

    def test_wrong_digest(self):
        self.snap['artifacts'][1]['digest']='sha256:'+'c'*64
        self.assertEqual(self.report()['references'][0]['availability'],'IDENTITY_MISMATCH')

    def test_wrong_checkout(self):
        self.snap['artifacts'][1]['workflow_run']['head_sha']='c'*40
        self.assertEqual(self.report()['references'][0]['availability'],'IDENTITY_MISMATCH')

    def test_distinct_workflow_and_game_commits(self):
        self.refs[1]["workflowHead"] = "c"*40
        self.snap["artifacts"][1]["workflow_run"]["head_sha"] = "c"*40
        self.assertEqual(self.report()["references"][0]["availability"], "EXPIRING_METADATA_ONLY")

    def test_wrong_game_commit_in_artifact_name(self):
        self.refs[1]["workflowHead"] = "c"*40
        self.snap["artifacts"][1]["workflow_run"]["head_sha"] = "c"*40
        self.snap["artifacts"][1]["name"] = "vpt-"+"c"*40+"-targeted-webgpu-1"
        self.assertEqual(self.report()["references"][0]["availability"], "IDENTITY_MISMATCH")

    def test_non_capture_artifact_name(self):
        self.snap["artifacts"][1]["name"] = "vpt-"+"a"*40+"-not-a-capture"
        self.assertEqual(self.report()["references"][0]["availability"], "IDENTITY_MISMATCH")

    def test_invalid_workflow_head(self):
        self.refs[1]["workflowHead"] = "main"
        with self.assertRaises(ValueError):
            self.report()

    def test_duplicate_reference(self):
        self.refs.append(copy.deepcopy(self.refs[0]))
        with self.assertRaises(ValueError):
            self.report()

    def test_no_snapshot(self):
        result=plan(self.refs,[],200,2,now=self.now)
        self.assertEqual(result['plannedArchives'],0)
        self.assertEqual(result['references'][0]['availability'],'NO_SNAPSHOT')

    def test_wrong_repository(self):
        self.snap['artifacts'][0]['workflow_run']['repository_id']=123
        with self.assertRaises(ValueError):
            self.report()

    def test_future_snapshot(self):
        self.snap['fetchedAt']='2026-12-31T00:00:00Z'
        with self.assertRaises(ValueError):
            self.report()

    def test_invalid_budget(self):
        with self.assertRaises(ValueError):
            self.report(budget=0)


if __name__ == '__main__':
    unittest.main()
