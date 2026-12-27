import json
import unittest
from copy import deepcopy
import test_ci_evidence as fixtures
RULES=fixtures.RULES
from merge_reconciliation import reconcile

H="a"*40; B="b"*40; M="c"*40; P="d"*40; N="e"*40
PATH="games/arctic-leap/factory/readiness.py"
OTHER="games/arctic-leap/docs/other.md"
def sha(n): return format(n,"040x")

class MergeAPI:
    def __init__(self, base):
        self.base=base
        self.row=deepcopy(base.row)
        self.row.update(state="closed",merged=True,merged_at="t",merge_commit_sha=M)
        self.main=N
        self.parents={M:[P,H],P:[B],H:[B],N:[M]}
        self.trees={M:sha(10),P:sha(11),H:sha(12),N:sha(13)}
        self.files={sha(10):{PATH:sha(2),OTHER:sha(3)},sha(11):{PATH:sha(1),OTHER:sha(3)},
                    sha(12):{PATH:sha(2)},sha(13):{PATH:sha(2),OTHER:sha(4)}}
        self.issue=dict(number=62,state="closed",state_reason="completed",closed_at="t",updated_at="t")
        self.events=[dict(id=123,event="closed",commit_id=M,created_at="t")]
    def get(self,path):
        if path=="pulls/155":
            return deepcopy(self.row)
        if path=="branches/main":
            return dict(name="main",commit={"sha":self.main})
        if path.startswith("git/commits/"):
            s=path.split("/")[-1]
            return dict(sha=s,tree={"sha":self.trees[s]},parents=[{"sha":p} for p in self.parents[s]])
        if path.startswith("git/trees/"):
            s=path.split("/")[-1].split("?")[0]
            return dict(sha=s,truncated=False,tree=[dict(path=p,type="blob",mode="100644",sha=v)
                        for p,v in self.files[s].items()])
        if path=="issues/62":
            return deepcopy(self.issue)
        if path.startswith("issues/62/events?"):
            return deepcopy(self.events)
        return self.base.get(path)

class MergeTests(unittest.TestCase):
    def setUp(self):
        # Reuse actual isolated service/ledger setup without inheriting its test cases.
        self.fixture=fixtures.CIReceiptTests("test_exact_head_receipt_and_historical_replay")
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.setUp()
        self.fixture.check()
        self.ledger=self.fixture.ledger
        self.api=MergeAPI(self.fixture.api)
        self.args=dict(self.fixture.args,registration_request="reg",ci_request="ci",required=RULES)
    def run_reconcile(self,request="merge",**changes):
        return reconcile(self.ledger,lambda:self.api,"a",request,**dict(self.args,**changes))

    def test_exact_merge_after_expiry_without_releasing_successor(self):
        self.fixture.now=161
        fresh=dict(complete=True,observedAt=161,openPRPathsComplete=True,openPRPaths=[],
                   issues=[dict(issue=62,scope=[PATH],eligible=True,openPR=False,
                                dependenciesSatisfied=True,priority=1)])
        successor=self.ledger.operate("b","next","claim",ttl=60,snapshot=fresh,service_request=True)
        self.assertEqual(successor["fence"],2)
        result=self.run_reconcile()
        self.assertTrue(result["mergeVerified"])
        self.assertFalse(result["registeredBaseAtMerge"])
        self.assertTrue(result["currentPathsMatch"])
        self.assertTrue(result["closureLinkVerified"])
        self.assertFalse(result["closureVerified"])
        self.assertEqual(self.run_reconcile(),dict(result,replayed=True))
        self.assertEqual(self.ledger.telemetry()["decisions"]["merge-observed"],1)
        self.assertEqual(self.ledger.operate("b","renew","renew",issue=62,fence=2,ttl=90,
                                             service_request=True)["expiresAt"],251)

    def test_merge_scope_and_content_mismatch(self):
        self.api.files[sha(10)][OTHER]=sha(99)
        with self.assertRaisesRegex(ValueError,"MERGE_SCOPE_MISMATCH"):
            self.run_reconcile()
        self.api.files[sha(10)][OTHER]=sha(3)
        self.api.files[sha(10)][PATH]=sha(99)
        with self.assertRaisesRegex(ValueError,"MERGE_CONTENT_MISMATCH"):
            self.run_reconcile()

    def test_squash_or_wrong_parent_rejected(self):
        self.api.parents[M]=[P]
        with self.assertRaisesRegex(ValueError,"UNSUPPORTED_OR_WRONG_MERGE_PARENTAGE"):
            self.run_reconcile()
        self.api.parents[M]=[P,B]
        with self.assertRaisesRegex(ValueError,"UNSUPPORTED_OR_WRONG_MERGE_PARENTAGE"):
            self.run_reconcile()

    def test_manual_closure_and_later_changed_paths_distinguished(self):
        self.api.events[0]["commit_id"]=None
        self.api.files[sha(13)][PATH]=sha(99)
        result=self.run_reconcile()
        self.assertTrue(result["issueClosed"])
        self.assertFalse(result["closureLinkVerified"])
        self.assertFalse(result["currentPathsMatch"])
        self.assertFalse(result["closureVerified"])

    def test_failed_or_rerun_receipt_and_missing_evidence(self):
        self.fixture.api.runs[0]["run_attempt"]=2
        with self.assertRaisesRegex(ValueError,"CI_RECEIPT_SUPERSEDED"):
            self.run_reconcile()
        with self.assertRaisesRegex(ValueError,"CI_RECEIPT_REQUIRED"):
            self.run_reconcile(ci_request="missing")
        with self.assertRaisesRegex(ValueError,"CI_POLICY_OR_EVIDENCE_CHANGED"):
            self.run_reconcile(required=RULES[:1])

    def test_unreachable_merge_and_reopened_issue(self):
        self.api.parents[N]=[]
        with self.assertRaisesRegex(ValueError,"MERGE_NOT_ON_MAIN"):
            self.run_reconcile()
        self.api.parents[N]=[M]
        self.api.issue.update(state="open",state_reason=None,closed_at=None)
        result=self.run_reconcile()
        self.assertFalse(result["issueClosed"])
        self.assertFalse(result["closureLinkVerified"])

if __name__=="__main__":
    unittest.main()
