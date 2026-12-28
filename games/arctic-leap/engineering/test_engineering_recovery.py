import tempfile
import unittest
from pathlib import Path
from ledger import Ledger, engineering_branch
from discovery import discover, REPO
from engineering_recovery import recover_completed, recover_batch
import test_discovery as discovery_fixtures
import test_engineering_acceptance as acceptance_fixtures

class StrandedPRTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p=Path(tmp.name)/"engineering.db"
        Ledger.provision(p)
        self.now=100
        self.ledger=Ledger(p,lambda:self.now)
        self.policy={62:dict(scope=["games/arctic-leap/factory/readiness.py"],priority=100,dependencies=[]),
                     68:dict(scope=["games/arctic-leap/AGENTS.md"],priority=1,dependencies=[])}
        self.api=discovery_fixtures.Fake()
        self.api.pr.update(body="",title="No issue reference")
    def claim(self,session,request,snapshot):
        return self.ledger.operate(session,request,"claim",ttl=10,snapshot=snapshot,service_request=True)
    def snapshot(self):
        return discover(self.api,self.policy,clock=self.ledger.clock)["snapshot"]
    def test_namespace_blocks_expired_issue_even_disjoint_paths(self):
        first=self.claim("a","first",self.snapshot())
        self.assertEqual(first["issue"],62)
        self.now=110
        self.api.pr["head"].update(ref=first["branch"],repo={"full_name":REPO})
        snap=self.snapshot()
        self.assertTrue(next(x for x in snap["issues"] if x["issue"]==62)["openPR"])
        result=self.claim("b","next",snap)
        self.assertEqual(result["issue"],68)
    def test_registered_pr_blocks_even_if_branch_and_text_change(self):
        first=self.claim("a","first",self.snapshot())
        self.ledger.operate("a","intent","register",issue=62,fence=first["fence"],
                            pr=154,head="a"*40,base="b"*40)
        self.now=110
        snap=self.snapshot()
        self.assertFalse(next(x for x in snap["issues"] if x["issue"]==62)["openPR"])
        self.assertEqual(snap["openPRNumbers"],[154])
        result=self.claim("b","next",snap)
        self.assertEqual(result["issue"],68)
        self.assertEqual(result["allocationDiagnostics"]["blocked"]["openPR"],1)
    def test_branch_drift_and_missing_copy_source_fail_closed(self):
        original=self.api.get
        def drift(path):
            result=original(path)
            if path=="pulls/154" and self.api.calls.count(path)==2:
                result["head"]["ref"]="changed"
            return result
        self.api.get=drift
        with self.assertRaisesRegex(ValueError,"PR_DRIFT"):
            self.snapshot()
        self.api.get=original
        self.api.files[0]["status"]="copied"
        del self.api.files[0]["previous_filename"]
        with self.assertRaisesRegex(ValueError,"MISSING_RENAME_SOURCE"):
            self.snapshot()

class CompletedRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.fixture=acceptance_fixtures.AcceptanceTests("test_operator_review_and_current_dependency")
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.setUp()
        self.fixture.approve()
        self.ledger=self.fixture.ledger
        self.args=dict(policy=self.fixture.policy,ci_policy=self.fixture.ci,refs=self.fixture.refs)
        self.api=self.fixture.api
    def recover(self,request="recover",**changes):
        return recover_completed(self.ledger,lambda:self.api,"operator",request,issue=62,
                                 **dict(self.args,**changes))
    def test_accepted_lease_released_and_replay_immutable(self):
        r=self.recover()
        self.assertEqual(r["status"],"accepted-lease-released")
        self.assertEqual(r["fence"],1)
        self.assertEqual(self.recover(),dict(r,replayed=True))
        self.assertEqual(self.recover("again")["status"],"no-active-assignment")
        with self.assertRaisesRegex(ValueError,"STALE_FENCE"):
            self.ledger.operate("a","renew","renew",issue=62,fence=1,ttl=20)
        self.assertEqual(self.ledger.telemetry()["decisions"]["accepted-lease-released"],1)
    def test_reopened_or_unlinked_evidence_does_not_release(self):
        self.api.events[0]["commit_id"]=None
        with self.assertRaisesRegex(ValueError,"ACCEPTANCE_NOT_CURRENT"):
            self.recover()
        self.assertEqual(self.ledger.operate("a","renew","renew",issue=62,fence=1,ttl=20)["status"],"renewed")
    def test_successor_generation_preserved(self):
        f=self.fixture.fixture.fixture
        f.now=161
        s=dict(complete=True,observedAt=161,openPRPathsComplete=True,openPRPaths=[],
               issues=[dict(issue=62,scope=[acceptance_fixtures.fixtures.PATH],priority=1,
                            eligible=True,openPR=False,dependenciesSatisfied=True)])
        successor=self.ledger.operate("b","successor","claim",ttl=30,snapshot=s,service_request=True)
        self.assertEqual(successor["fence"],2)
        self.assertEqual(self.recover()["status"],"successor-preserved")
        self.assertEqual(self.ledger.operate("b","renew","renew",issue=62,fence=2,ttl=60)["status"],"renewed")
    def test_batch_is_bounded_and_idempotent(self):
        r=recover_batch(self.ledger,lambda:self.api,"operator","batch",**self.args)
        self.assertEqual(r["results"][0]["status"],"accepted-lease-released")
        self.assertIsNone(r["nextAfter"])
        again=recover_batch(self.ledger,lambda:self.api,"operator","batch",**self.args)
        self.assertTrue(again["results"][0]["replayed"])
        with self.assertRaisesRegex(ValueError,"INVALID_RECOVERY_LIMIT"):
            recover_batch(self.ledger,lambda:self.api,"operator","batch2",limit=9,**self.args)

if __name__=="__main__":
    unittest.main()
