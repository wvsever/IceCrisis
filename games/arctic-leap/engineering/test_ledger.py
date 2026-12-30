import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ledger import Ledger

class AllocationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.now=100
        self.path=Path(self.tmp.name)/"engineering.db"
        Ledger.provision(self.path)
        self.ledger=Ledger(self.path,lambda:self.now)
    def snap(self,*rows):
        return {"complete":True,"observedAt":self.now,
                "openPRPathsComplete":True,"openPRPaths":[],"issues":[
            dict(issue=n,scope=[scope],eligible=True,openPR=False,
                 dependenciesSatisfied=True,priority=1) for n,scope in rows]}
    def claim(self,session,request,snapshot,ttl=10):
        return self.ledger.operate(session,request,"claim",ttl=ttl,snapshot=snapshot)
    def test_competing_claims(self):
        s=self.snap((99,"games/arctic-leap/engineering"))
        with ThreadPoolExecutor(max_workers=8) as pool:
            result=list(pool.map(lambda i:self.claim("agent"+str(i),"r",s),range(8)))
        self.assertEqual(sum(r["status"]=="claimed" for r in result),1)
        self.assertEqual(self.ledger.telemetry()["decisions"]["no-eligible-work"],7)
    def test_scope_and_expiry(self):
        s=self.snap((99,"games/arctic-leap/engineering"),(102,"games/arctic-leap/engineering/ledger.py"),
                    (103,"games/arctic-leap/docs"))
        first=self.claim("a","r",s)
        self.assertEqual(first["issue"],99)
        self.assertEqual(self.claim("b","r",s)["issue"],103)
        self.now=110
        new=self.claim("c","r",self.snap((99,"games/arctic-leap/engineering")))
        self.assertEqual(new["fence"],2)
        self.assertTrue(new["recoveredExpired"])
        with self.assertRaisesRegex(ValueError,"STALE_FENCE"):
            self.ledger.operate("a","release","release",issue=99,fence=1)
        self.assertTrue(self.claim("a","r",s)["replayed"])
    def test_fail_closed_and_registration(self):
        s=self.snap((70,"games/arctic-leap/docs"),(99,"games/arctic-leap/engineering"))
        with self.assertRaisesRegex(ValueError,"STALE_OR_INCOMPLETE"):
            self.claim("a","bad",dict(s,complete=False))
        s["issues"][1]["openPR"]=True
        self.assertEqual(self.claim("a","blocked",s)["status"],"no-eligible-work")
        s["issues"][1]["openPR"]=False
        self.claim("a","r",s)
        with self.assertRaisesRegex(ValueError,"REQUEST_CONFLICT"):
            self.claim("a","r",s,20)
        result=self.ledger.operate("a","pr","register",issue=99,fence=1,
                                   pr=104,head="a"*40,base="b"*40)
        self.assertFalse(result["verified"])
        with self.assertRaisesRegex(ValueError,"REGISTRATION_CONFLICT"):
            self.ledger.operate("a","pr2","register",issue=99,fence=1,
                                pr=104,head="a"*40,base="c"*40)
    def test_renew_and_release(self):
        self.claim("a","r",self.snap((99,"games/arctic-leap/engineering")))
        self.now=105
        self.assertEqual(self.ledger.operate("a","renew","renew",issue=99,fence=1,ttl=20)["expiresAt"],125)
        self.ledger.operate("a","release","release",issue=99,fence=1)
        self.assertEqual(self.claim("b","r",self.snap((99,"games/arctic-leap/engineering")))["fence"],2)
    def test_unrelated_open_pr_scope_conflict(self):
        s=self.snap((139,"games/arctic-leap/engineering"),
                    (62,"games/arctic-leap/docs/operational-readiness.md"))
        s["openPRPaths"]=["games/arctic-leap/engineering/ledger.py",
                          "unrelated/readme.md"]
        result=self.claim("a","r",s)
        self.assertEqual(result["issue"],62)
        self.assertEqual(self.claim("b","r",s)["status"],"no-eligible-work")
        s["openPRPaths"]=[]
        self.assertEqual(self.claim("b","r2",s)["issue"],139)

    def test_incomplete_or_invalid_pr_paths_fail_closed(self):
        s=self.snap((139,"games/arctic-leap/engineering"))
        for i,bad in enumerate((dict(s,openPRPathsComplete=False),
                               dict(s,openPRPaths=None),
                               dict(s,openPRPaths=["../unsafe"]),
                               dict(s,openPRPaths=[""]*5001))):
            with self.assertRaisesRegex(ValueError,"OPEN_PR_PATHS"):
                self.claim("a",str(i),bad)
        del s["openPRPathsComplete"]
        with self.assertRaisesRegex(ValueError,"INCOMPLETE_OPEN_PR_PATHS"):
            self.claim("a","missing",s)
        self.assertEqual(self.ledger.telemetry()["decisions"],{})

    def test_candidate_and_asset_scopes_rejected(self):
        for i,scope in enumerate(("games/arctic-leap/candidates",
                                 "games/arctic-leap/candidates/characters",
                                 "games/arctic-leap/assets",
                                 "games/arctic-leap/assets/characters",
                                 "games/arctic-leap/game/public/models",
                                 "games/arctic-leap/game/public/models/iceberg.glb")):
            with self.assertRaisesRegex(ValueError,"PRODUCTION_SCOPE"):
                self.claim("a",str(i),self.snap((139,scope)))

    def test_clock_rollback(self):
        self.claim("a","r",self.snap((99,"games/arctic-leap/engineering")))
        self.now=99
        with self.assertRaisesRegex(ValueError,"CLOCK_ROLLBACK"):
            self.claim("b","r",self.snap((102,"games/arctic-leap/docs")))

if __name__=="__main__":
    unittest.main()
