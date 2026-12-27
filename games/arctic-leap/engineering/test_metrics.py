import json
import random
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ledger import Ledger, ScopeIndex, overlaps
from metrics import Metrics, MeteredAPI
import test_service as fixtures

class TelemetryTests(unittest.TestCase):
    def test_histograms_fixed_cardinality_and_concurrent_counts(self):
        m=Metrics()
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(lambda _:m.observe("request",5_000_000),range(80)))
        m.observe("request",61_000_000_000)
        r=m.report()["latencies"]["request"]
        self.assertEqual(r["count"],81)
        self.assertEqual(r["p95UpperMs"],5)
        self.assertIsNone(r["p99UpperMs"])
        self.assertEqual(r["overflowCount"],1)
        self.assertEqual(r["maxMs"],61000)
        self.assertIsNone(m.report()["latencies"]["api"]["p50UpperMs"])

    def test_bounded_recent_events_and_distinct_historical_acceptance(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"ledger"
            Ledger.provision(p)
            ledger=Ledger(p,lambda:100)
            with ledger.transaction() as (db,now):
                rows=[("a",str(i),"{}",json.dumps({"status":"claimed"}),now) for i in range(1100)]
                rows.extend(("a","accept"+str(i),"{}",json.dumps(
                    {"status":"engineering-accepted","closureVerified":True,"issue":62}),now)
                            for i in range(2))
                db.executemany("INSERT INTO events(session,request,input,result,at) VALUES(?,?,?,?,?)",rows)
            report=ledger.telemetry(10)
            self.assertEqual(report["sampleSize"],10)
            self.assertTrue(report["hasOlderEvents"])
            self.assertEqual(report["firstSeq"],1093)
            self.assertEqual(report["lastSeq"],1102)
            self.assertEqual(report["decisions"],{"engineering-accepted":2,"claimed":8})
            self.assertEqual(report["historicalAcceptedDistinctIssues"],1)
            self.assertIsNone(report["verifiedClosures"])
            with self.assertRaisesRegex(ValueError,"INVALID_TELEMETRY_LIMIT"):
                ledger.telemetry(1001)

    def test_service_replay_and_api_measurements(self):
        f=fixtures.ServiceTests("test_replay_survives_discovery_failure_and_expiry")
        self.addCleanup(f.doCleanups)
        f.setUp()
        request={"action":"claim","request":"x","ttl":10}
        self.assertEqual(f.call("a",request)[0],200)
        prior=f.svc.telemetry()
        self.assertGreater(prior["service"]["counters"]["apiCalls"],0)
        self.assertEqual(prior["ledger"]["allocation"]["samples"],1)
        self.assertEqual(prior["ledger"]["allocation"]["examined"],1)
        self.assertEqual(prior["ledger"]["allocation"]["eligible"],1)
        self.assertEqual(f.call("a",request)[0],200)
        after=f.svc.telemetry()
        self.assertEqual(after["service"]["counters"]["apiCalls"],prior["service"]["counters"]["apiCalls"])
        self.assertEqual(after["service"]["counters"]["requestReplay"],1)
        self.assertEqual(after["service"]["latencies"]["request"]["count"],2)
        self.assertEqual(after["service"]["latencies"]["discovery"]["count"],1)
        self.assertEqual(after["ledger"]["sampleSize"],1)

    def test_api_failure_and_rollback_are_distinguished(self):
        class Broken:
            def get(self,path):
                raise OSError("private")
        m=Metrics()
        with self.assertRaises(OSError):
            MeteredAPI(Broken(),m).get("issues")
        self.assertEqual(m.report()["counters"]["apiFailed"],1)
        self.assertEqual(m.report()["latencies"]["api"]["count"],1)
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"ledger"
            Ledger.provision(p)
            ledger=Ledger(p,lambda:100)
            with self.assertRaises(ValueError):
                with ledger.transaction():
                    raise ValueError("abort")
            report=ledger.telemetry()["process"]
            self.assertEqual(report["counters"]["dbRolledBack"],1)
            self.assertEqual(report["counters"]["dbCommitted"],0)
            self.assertEqual(report["latencies"]["dbBegin"]["count"],1)

class ScopeIndexTests(unittest.TestCase):
    def test_equivalence_including_prefix_boundaries_and_unicode(self):
        rng=random.Random(42)
        universe=["a","a/b","a/b/c","a-b","a/bb","b/a","b/a/b","é","é/a","e/a"]
        for _ in range(100):
            paths=rng.sample(universe,rng.randrange(len(universe)+1))
            candidates=rng.sample(universe,rng.randrange(len(universe)+1))
            index=ScopeIndex(paths)
            self.assertEqual(index.conflicts(candidates),overlaps(candidates,paths))

    def test_maximum_inventory_comparison_benchmark(self):
        # Worst-case disjoint 500 candidates x 5000 PR paths. Print measured
        # fixture timing, not a production speed guarantee or CI timing gate.
        paths=[f"games/arctic-leap/docs/a/{i}" for i in range(5000)]
        candidates=[[f"games/arctic-leap/engineering/{i}"] for i in range(500)]
        start=time.perf_counter()
        old=[overlaps(p,paths) for p in candidates]
        old_seconds=time.perf_counter()-start
        start=time.perf_counter()
        index=ScopeIndex(paths)
        new=[index.conflicts(p) for p in candidates]
        new_seconds=time.perf_counter()-start
        self.assertEqual(old,new)
        self.assertFalse(any(new))
        print(f"scope fixture: 500 x 5000; pairwise={old_seconds:.6f}s indexed={new_seconds:.6f}s")

if __name__=="__main__":
    unittest.main()
