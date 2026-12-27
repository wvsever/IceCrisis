import json
import unittest
from copy import deepcopy
import test_merge_reconciliation as fixtures
from engineering_acceptance import accept,verify_dependencies,read_acceptance_refs
from discovery import discover

RULES=fixtures.RULES
CRITERIA="c"*64
REVIEW="d"*64

class AcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.fixture=fixtures.MergeTests("test_merge_scope_and_content_mismatch")
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.setUp()
        self.fixture.run_reconcile()
        self.ledger=self.fixture.ledger
        self.api=self.fixture.api
        self.rule=dict(scope=[fixtures.PATH],priority=1,dependencies=[])
        self.policy={62:self.rule,68:dict(scope=["games/arctic-leap/docs"],priority=1,dependencies=[62])}
        self.ci={62:RULES}
        self.refs={62:dict(reviewer="reviewer",request="accept",criteriaDigest=CRITERIA)}
    def approve(self,reviewer="reviewer",**changes):
        args=dict(producer="a",merge_request="merge",issue=62,rule=self.rule,
                  required=RULES,criteria_digest=CRITERIA,review_digest=REVIEW,
                  authorized_reviewers={"reviewer"})
        return accept(self.ledger,lambda:self.api,reviewer,"accept",**dict(args,**changes))
    def verify(self,**changes):
        args=dict(policy=self.policy,ci_policy=self.ci,refs=self.refs,needed=[62],open_issues={68})
        return verify_dependencies(self.ledger,self.api,**dict(args,**changes))

    def test_operator_review_and_current_dependency(self):
        self.assertEqual(self.verify(),{})
        result=self.approve()
        self.assertTrue(result["closureVerified"])
        self.assertTrue(self.approve()["replayed"])
        self.assertIn(62,self.verify())
        self.assertEqual(self.verify(refs={}),{})
        self.assertEqual(self.verify(open_issues={62,68}),{})

    def test_independence_and_policy_binding(self):
        with self.assertRaisesRegex(ValueError,"REVIEWER_NOT_AUTHORIZED"):
            self.approve("a",authorized_reviewers={"a"})
        with self.assertRaisesRegex(ValueError,"REVIEWER_NOT_AUTHORIZED"):
            self.approve("other")
        self.approve()
        self.assertEqual(self.verify(refs={62:dict(self.refs[62],criteriaDigest="e"*64)}),{})
        self.assertEqual(self.verify(ci_policy={62:RULES[:1]}),{})
        self.assertEqual(self.verify(policy=self.policy|{62:dict(self.rule,priority=2)}),{})

    def test_reopened_reclosed_or_mutated_evidence_blocks(self):
        self.approve()
        self.api.issue.update(state="open",state_reason=None,closed_at=None)
        self.assertEqual(self.verify(),{})
        self.api.issue.update(state="closed",state_reason="completed",closed_at="t")
        self.api.events.extend([dict(id=124,event="reopened",commit_id=None,created_at="u"),
                                dict(id=125,event="closed",commit_id=fixtures.M,created_at="v")])
        self.assertEqual(self.verify(),{})
        self.api.events=self.api.events[:1]
        self.api.files[fixtures.sha(13)][fixtures.PATH]=fixtures.sha(99)
        self.assertEqual(self.verify(),{})

    def test_superseded_ci_and_missing_merge_link(self):
        self.approve()
        self.fixture.fixture.api.runs[0]["run_attempt"]=2
        self.assertEqual(self.verify(),{})
        self.fixture.fixture.api.runs[0]["run_attempt"]=1
        self.api.events[0]["commit_id"]=None
        self.assertEqual(self.verify(),{})

    def test_transitive_missing_and_cycle(self):
        self.approve()
        # A changed policy or cyclic prerequisite cannot reuse a former receipt.
        self.assertEqual(self.verify(policy=self.policy|{62:dict(self.rule,dependencies=[68])}),{})
        self.assertEqual(self.verify(policy=self.policy|{62:dict(self.rule,dependencies=[99])}),{})

    def test_discovery_admits_only_current_accepted_dependency(self):
        self.approve()
        api=self.api
        original=api.get
        def get(path):
            if path.startswith("issues?"):
                return [dict(number=68,state="open",updated_at="t")]
            if path.startswith("pulls?"):
                return []
            return original(path)
        api.get=get
        def provider(api,needed,open_issues):
            return verify_dependencies(self.ledger,api,self.policy,self.ci,self.refs,needed,open_issues)
        snapshot=discover(api,self.policy,clock=self.ledger.clock,dependency_verifier=provider)["snapshot"]
        self.assertTrue(snapshot["issues"][0]["dependenciesSatisfied"])
        self.assertIn("62",snapshot["dependencyEvidence"])
        self.ledger.operate("a","release","release",issue=62,fence=1,service_request=True)
        result=self.ledger.operate("b","next","claim",ttl=60,snapshot=snapshot,service_request=True)
        self.assertEqual(result["issue"],68)
        self.api.events[0]["commit_id"]=None
        snapshot=discover(api,self.policy,clock=self.ledger.clock,dependency_verifier=provider)["snapshot"]
        self.assertFalse(snapshot["issues"][0]["dependenciesSatisfied"])

if __name__=="__main__":
    unittest.main()
