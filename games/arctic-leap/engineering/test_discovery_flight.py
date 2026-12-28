import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import patch
from discovery_flight import DiscoveryFlight
from metrics import Metrics
import test_service as fixtures

def wait_join(metrics,count=1):
    deadline=time.monotonic()+3
    while time.monotonic()<deadline:
        if metrics.report()["counters"]["discoveryJoined"]>=count:
            return
        time.sleep(.001)
    raise AssertionError("follower did not join")

class DiscoveryFlightTests(unittest.TestCase):
    def setUp(self):
        self.now=100
        self.metrics=Metrics()
        self.flight=DiscoveryFlight(self.metrics,lambda:self.now)
        self.started=Event()
        self.release=Event()
        self.calls=0

    def discover(self):
        self.calls+=1
        self.started.set()
        if not self.release.wait(3):
            raise RuntimeError("fixture timeout")
        return {"complete":True,"observedAt":100,"issues":[{"issue":62}]}

    def test_overlap_shares_observation_without_result_alias_or_later_cache(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            a=pool.submit(self.flight.get,self.discover)
            try:
                self.assertTrue(self.started.wait(3))
                b=pool.submit(self.flight.get,self.discover)
                wait_join(self.metrics)
            finally:
                self.release.set()
            x,y=a.result(),b.result()
        self.assertEqual(self.calls,1)
        self.assertEqual(x,y)
        x["issues"][0]["issue"]=99
        self.assertEqual(y["issues"][0]["issue"],62)
        self.flight.get(self.discover)
        self.assertEqual(self.calls,2)

    def test_failed_leader_never_publishes_partial_evidence(self):
        def fail():
            self.discover()
            raise ValueError("private upstream error")
        with ThreadPoolExecutor(max_workers=2) as pool:
            a=pool.submit(self.flight.get,fail)
            try:
                self.assertTrue(self.started.wait(3))
                b=pool.submit(self.flight.get,self.discover)
                wait_join(self.metrics)
            finally:
                self.release.set()
            with self.assertRaises(ValueError):
                a.result()
            with self.assertRaisesRegex(RuntimeError,"DISCOVERY_UNAVAILABLE"):
                b.result()
        self.assertEqual(self.calls,1)
        self.assertEqual(self.flight.get(self.discover)["observedAt"],100)
        self.assertEqual(self.calls,2)

    def test_stale_and_future_observations_rejected(self):
        for observed in (49,101):
            with self.assertRaisesRegex(RuntimeError,"DISCOVERY_UNAVAILABLE"):
                self.flight.get(lambda:{"complete":True,"observedAt":observed})
        self.assertEqual(self.metrics.report()["counters"]["discoveryStale"],2)

    def test_wait_timeout_does_not_replace_active_leader(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            a=pool.submit(self.flight.get,self.discover)
            try:
                self.assertTrue(self.started.wait(3))
                with patch("discovery_flight.MAX_WAIT_SECONDS",0):
                    with self.assertRaisesRegex(RuntimeError,"DISCOVERY_UNAVAILABLE"):
                        self.flight.get(self.discover)
                self.assertEqual(self.calls,1)
                self.assertEqual(self.metrics.report()["counters"]["discoveryJoinTimeout"],1)
            finally:
                self.release.set()
            self.assertEqual(a.result()["observedAt"],100)

    def test_service_concurrent_claims_share_api_but_not_lease(self):
        f=fixtures.ServiceTests("test_concurrent_same_request_and_changed_snapshot")
        self.addCleanup(f.doCleanups)
        f.setUp()
        original=f.svc.api_factory
        def factory():
            self.started.set()
            if not self.release.wait(3):
                raise RuntimeError("fixture timeout")
            return original()
        f.svc.api_factory=factory
        claim={"action":"claim","request":"x","ttl":10}
        with ThreadPoolExecutor(max_workers=2) as pool:
            a=pool.submit(f.call,"a",claim)
            try:
                self.assertTrue(self.started.wait(3))
                b=pool.submit(f.call,"b",claim)
                wait_join(f.svc.metrics)
            finally:
                self.release.set()
            results=[a.result(),b.result()]
        self.assertEqual([x[0] for x in results],[200,200])
        self.assertEqual(sorted(x[1]["status"] for x in results),["claimed","no-eligible-work"])
        self.assertEqual(f.calls,1)
        report=f.svc.telemetry()
        self.assertEqual(report["service"]["counters"]["discoveryLeaders"],1)
        self.assertEqual(report["service"]["counters"]["discoveryJoined"],1)
        self.assertEqual(report["ledger"]["sampleSize"],2)
        print("coalesced fixture: 2 overlapping claim requests, 1 GitHub API adapter; "+
              str(report["service"]["counters"]["apiCalls"])+" GET observations")

    def test_service_distinct_later_request_refreshes_discovery(self):
        f=fixtures.ServiceTests("test_authentication_and_forged_snapshot")
        self.addCleanup(f.doCleanups)
        f.setUp()
        claim={"action":"claim","request":"x","ttl":10}
        self.assertEqual(f.call("a",claim)[0],200)
        self.assertEqual(f.call("b",claim)[0],200)
        self.assertEqual(f.calls,2)

if __name__=="__main__":
    unittest.main()
