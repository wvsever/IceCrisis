import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ledger import Ledger, allocation_rank

class FairAllocationTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"engineering.db"
        Ledger.provision(self.path)
        self.now=100
        self.ledger=Ledger(self.path,lambda:self.now)

    def snapshot(self, priorities, shared=False):
        return dict(complete=True,observedAt=self.now,openPRPathsComplete=True,openPRPaths=[],
                    issues=[dict(issue=n,priority=p,
                                 scope=["games/arctic-leap/engineering/shared" if shared else
                                        f"games/arctic-leap/engineering/{n}"],
                                 eligible=True,openPR=False,dependenciesSatisfied=True)
                            for n,p in priorities])

    def claim(self, session, request, priorities, shared=False):
        return self.ledger.operate(session,request,"claim",ttl=10,
                                   snapshot=self.snapshot(priorities,shared),service_request=True)

    def release(self, session, request, result):
        return self.ledger.operate(session,request,"release",issue=result["issue"],
                                   fence=result["fence"],service_request=True)

    def test_priority_and_bounded_repeated_reclaims(self):
        # The lowest-priority untouched issue wins after four prior claims of
        # the highest-priority issue; no wall-clock waiting or sleeps.
        priorities=[(62,100),(139,0)]
        chosen=[]
        for i in range(5):
            result=self.claim("a",f"claim{i}",priorities)
            chosen.append(result["issue"])
            self.release("a",f"release{i}",result)
        self.assertEqual(chosen,[62,62,62,62,139])
        self.assertTrue(result["scheduling"]["differedFromStaticPriority"])
        self.assertEqual(self.ledger.telemetry()["scheduling"],
                         {"weightedClaims":5,"priorityOverrides":1})

    def test_expired_reclaims_rotate_and_survive_reopen(self):
        priorities=[(62,50),(68,50)]
        a=self.claim("a","first",priorities)
        self.assertEqual(a["issue"],62)
        self.now+=10
        self.ledger=Ledger(self.path,lambda:self.now)
        b=self.claim("b","next",priorities)
        self.assertEqual(b["issue"],68)
        self.now+=10
        c=self.claim("c","recover",priorities)
        self.assertEqual((c["issue"],c["fence"],c["recoveredExpired"]),(62,2,True))
        with self.assertRaisesRegex(ValueError,"STALE_FENCE"):
            self.release("a","stale",a)

    def test_single_candidate_remains_recoverable(self):
        a=self.claim("a","first",[(62,100)])
        self.now+=10
        b=self.claim("b","retry",[(62,100)])
        self.assertEqual((b["issue"],b["fence"],b["recoveredExpired"]),(62,2,True))
        self.assertFalse(b["scheduling"]["differedFromStaticPriority"])

    def test_replay_and_busy_session_do_not_increase_claim_debt(self):
        priorities=[(62,50),(68,50)]
        a=self.claim("a","first",priorities)
        self.assertEqual(self.claim("a","first",priorities),dict(a,replayed=True))
        self.assertEqual(self.claim("a","busy",priorities)["status"],"session-busy")
        self.release("a","release",a)
        b=self.claim("a","next",priorities)
        self.assertEqual(b["issue"],68)
        self.release("a","release2",b)
        c=self.claim("a","third",priorities)
        self.assertEqual(c["scheduling"]["priorClaims"],1)
        self.assertEqual(c["issue"],62)

    def test_concurrent_scope_conflicts_still_exclusive(self):
        priorities=[(62,100),(68,0)]
        with ThreadPoolExecutor(max_workers=8) as pool:
            outcomes=list(pool.map(lambda i:self.claim(f"a{i}","r",priorities,True),range(8)))
        self.assertEqual(sum(r["status"]=="claimed" for r in outcomes),1)
        self.assertEqual(sum(r["status"]=="no-eligible-work" for r in outcomes),7)
        self.assertEqual(self.ledger.telemetry()["scheduling"]["weightedClaims"],1)

    def test_fairness_never_overrides_eligibility(self):
        a=self.claim("a","first",[(62,100)])
        self.release("a","release",a)
        s=self.snapshot([(62,100),(68,0)])
        s["issues"][1]["dependenciesSatisfied"]=False
        result=self.ledger.operate("b","claim","claim",ttl=10,snapshot=s,service_request=True)
        self.assertEqual(result["issue"],62)
        self.assertEqual(result["allocationDiagnostics"]["blocked"]["dependencies"],1)

if __name__=="__main__":
    unittest.main()
