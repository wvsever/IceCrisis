import tempfile
import unittest
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from ledger import Ledger
from metrics import Metrics
from telemetry_history import TelemetryHistory

class HistoryTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.now=100
        self.path=self.root/"ledger.db"
        Ledger.provision(self.path)
        self.ledger=Ledger(self.path,lambda:self.now)
        self.metrics=Metrics()
        self.history_path=self.root/"history.db"
        TelemetryHistory.provision(self.history_path,self.ledger)
        self.history=TelemetryHistory(self.history_path,self.ledger)

    def claim(self,request="claim"):
        s=dict(complete=True,observedAt=self.now,openPRPathsComplete=True,openPRPaths=[],
               issues=[dict(issue=62,scope=["games/arctic-leap/engineering"],priority=1,
                            eligible=True,openPR=False,dependenciesSatisfied=True)])
        return self.ledger.operate("a",request,"claim",ttl=10,snapshot=s,service_request=True)

    def test_persistent_deltas_and_restart_boundary(self):
        self.claim()
        self.metrics.increment("apiCalls")
        self.metrics.observe("request",5_000_000)
        a=self.history.checkpoint("one",self.metrics)
        self.assertIsNone(a["serviceDelta"])
        self.assertEqual(a["events"]["decisions"],{"claimed":1})
        self.assertEqual(a["assignments"]["active"],1)
        self.now=111
        self.metrics.increment("apiCalls")
        self.metrics.observe("request",10_000_000)
        b=self.history.checkpoint("two",self.metrics)
        self.assertEqual(b["serviceDelta"]["counters"]["apiCalls"],1)
        self.assertEqual(sum(b["serviceDelta"]["latencyBuckets"]["request"]),1)
        self.assertEqual(b["events"]["sampleSize"],0)
        self.assertEqual(b["assignments"]["expiredUnreleased"],1)
        restarted=Ledger(self.path,lambda:self.now)
        h=TelemetryHistory(self.history_path,restarted)
        c=h.checkpoint("three",Metrics())
        self.assertIsNone(c["serviceDelta"])
        self.assertIsNone(c["ledgerProcessDelta"])
        self.assertEqual(len(h.report()["checkpoints"]),3)

    def test_bounded_disjoint_pages_and_no_duplicate_replay(self):
        for i in range(5):
            self.claim("r"+str(i))
        a=self.history.checkpoint("one",self.metrics,limit=2)
        b=self.history.checkpoint("two",self.metrics,limit=2)
        c=self.history.checkpoint("three",self.metrics,limit=2)
        self.assertEqual([(x["cursorBefore"],x["cursorAfter"]) for x in (a,b,c)],
                         [(0,2),(2,4),(4,5)])
        self.assertTrue(a["hasMoreEvents"])
        self.assertFalse(c["hasMoreEvents"])
        self.assertEqual(self.history.checkpoint("one",self.metrics,limit=2),dict(a,replayed=True))
        self.assertEqual(sum(x["events"]["sampleSize"] for x in (a,b,c)),5)
        with self.assertRaisesRegex(ValueError,"REQUEST_CONFLICT"):
            self.history.checkpoint("one",self.metrics,limit=3)
        page=self.history.report(limit=2)
        self.assertEqual(page["nextAfter"],2)
        self.assertEqual(self.history.report(after=2)["checkpoints"][0]["sequence"],3)

    def test_ledger_anchor_detects_replaced_event(self):
        self.claim()
        self.history.checkpoint("one",self.metrics)
        with self.ledger.transaction() as (db,_):
            db.execute("UPDATE events SET result='{}' WHERE seq=1")
        with self.assertRaisesRegex(ValueError,"HISTORY_LEDGER_DIVERGED"):
            self.history.checkpoint("two",self.metrics)
        self.assertEqual(len(self.history.report()["checkpoints"]),1)

    def test_concurrent_checkpoint_requests_converge(self):
        self.claim()
        with ThreadPoolExecutor(max_workers=4) as pool:
            result=list(pool.map(lambda _:self.history.checkpoint("same",self.metrics),range(4)))
        self.assertEqual(sum(x.get("replayed") is True for x in result),3)
        self.assertEqual(len(self.history.report()["checkpoints"]),1)

    def test_wrong_source_and_invalid_bounds(self):
        p=self.root/"different.db"
        Ledger.provision(p)
        with self.assertRaisesRegex(ValueError,"HISTORY_SOURCE_MISMATCH"):
            TelemetryHistory(self.history_path,Ledger(p))
        with self.assertRaisesRegex(ValueError,"INVALID_HISTORY_LIMIT"):
            self.history.checkpoint("one",self.metrics,limit=1001)
        with self.assertRaisesRegex(ValueError,"INVALID_HISTORY_LIMIT"):
            self.history.report(limit=101)
        with self.assertRaises(FileExistsError):
            TelemetryHistory.provision(self.history_path,self.ledger)

    def test_clock_rollback_and_unobserved_history(self):
        self.history.checkpoint("one",self.metrics)
        self.now=99
        with self.assertRaisesRegex(ValueError,"HISTORY_CLOCK_ROLLBACK"):
            self.history.checkpoint("two",self.metrics)
        self.assertEqual(len(self.history.report()["checkpoints"]),1)
        self.assertIsNone(self.history.report()["checkpoints"][0]["serviceDelta"])

if __name__=="__main__":
    unittest.main()
