import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
import authority as a
from test_publish_candidate import MAIN, MANIFEST, fixture

class API:
    def get(self,path):
        if path=="git/ref/heads/main":
            return {"object":{"sha":MAIN}}
        return {"tree":{"sha":"b"*40}}

class AuthorityTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"authority.db"
        self.now=1000000
        a.initialize(self.path,MANIFEST,[1,2])
        self.store=a.Authority(self.path,MANIFEST,[1,2],API(),lambda:self.now)
        self.cap=b"a"*32
    def claim(self,actor=1,request="1"*32,cap=None):
        return self.store.change(actor,"iceberg",request,cap or self.cap,"claim",ttl=60)
    def submit(self,request="2"*32,fence=1,validate=None):
        with patch.object(a,"lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==a.MANIFEST else None),patch.object(a,"read_remote",return_value=MANIFEST),patch.object(a,"check_dependencies",side_effect=validate):
            return self.store.submit(1,"iceberg",request,self.cap,fence,MAIN,fixture())
    def test_observations_do_not_wait_for_reserved_writer_slot(self):
        import time
        original=self.claim()
        entered=threading.Event()
        release=threading.Event()
        def writer():
            with self.store.transaction() as db:
                db.execute("INSERT INTO counters VALUES ('test-writer',1)")
                entered.set()
                if not release.wait(10):
                    raise RuntimeError("test writer was not released")
        def observe():
            started=time.monotonic()
            self.assertEqual(self.store.status(1,"1"*32),original)
            self.assertEqual(self.store.pending_projections(),[])
            self.assertEqual(self.store.audit_state()["leaseEvents"],1)
            return time.monotonic()-started
        with ThreadPoolExecutor(max_workers=2) as pool:
            held=pool.submit(writer)
            try:
                self.assertTrue(entered.wait(5))
                reader=pool.submit(observe)
                elapsed=reader.result(timeout=3)
                self.assertFalse(held.done())
                print("Isolated read-only observations under reserved writer: %.3f ms" % (elapsed*1000))
            finally:
                release.set()
            held.result(timeout=5)

    def test_read_snapshot_rejects_writes(self):
        with self.assertRaisesRegex(a.Refused,"STATE_UNAVAILABLE"):
            with self.store.read_transaction() as db:
                db.execute("DELETE FROM meta")
        self.assertEqual(self.claim()["fence"],1)

    def test_writer_metrics_capture_slow_remote_and_failed_ref_check(self):
        import json
        import time
        manifest=json.loads(MANIFEST)
        manifest["assets"].append({"id":"fish"})
        encoded=json.dumps(manifest).encode()
        path=Path(self.tmp.name)/"writer.db"
        a.initialize(path,encoded,[1,2])
        store=a.Authority(path,encoded,[1,2],API(),lambda:self.now)
        store.change(1,"iceberg","1"*32,self.cap,"claim")
        entered=threading.Event()
        release=threading.Event()
        competing=threading.Event()
        reads=0
        def get(remote_path):
            nonlocal reads
            if remote_path=="git/ref/heads/main":
                reads+=1
                if reads==2:
                    entered.set()
                    if not release.wait(5):
                        raise RuntimeError("test remote was not released")
                    return {"object":{"sha":"c"*40}}
            return API().get(remote_path)
        def independent():
            competing.set()
            return store.change(2,"fish","3"*32,b"b"*32,"claim")
        with patch.object(store.api,"get",side_effect=get), \
             patch.object(a,"lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==a.MANIFEST else None), \
             patch.object(a,"read_remote",return_value=encoded), \
             patch.object(a,"check_dependencies"):
            with ThreadPoolExecutor(2) as pool:
                publication=pool.submit(store.submit,1,"iceberg","2"*32,self.cap,1,MAIN,fixture())
                try:
                    self.assertTrue(entered.wait(5))
                    claim=pool.submit(independent)
                    self.assertTrue(competing.wait(5))
                    time.sleep(0.1)
                    self.assertFalse(claim.done())
                finally:
                    release.set()
                with self.assertRaisesRegex(a.Refused,"STALE_BASE"):
                    publication.result(timeout=5)
                self.assertEqual(claim.result(timeout=5)["asset"],"fish")
        metrics=store.telemetry()["writerDiagnostics"]["metrics"]
        self.assertEqual(metrics["mainRefCheckUnderWriter"]["count"],1)
        self.assertEqual(metrics["mainRefCheckUnderWriter"]["failed"],1)
        self.assertGreaterEqual(metrics["mainRefCheckUnderWriter"]["maxMs"],100)
        self.assertGreaterEqual(metrics["writerHold"]["maxMs"],100)
        self.assertGreaterEqual(metrics["writerWait"]["count"],4)
        self.assertGreater(metrics["writerWait"]["maxMs"],0)
        self.assertEqual(store.telemetry()["successes"],0)
        with self.assertRaisesRegex(a.Refused,"REQUEST_NOT_FOUND"):
            store.status(1,"2"*32)
        fresh=a.Authority(path,encoded,[1,2],API(),lambda:self.now)
        self.assertEqual(fresh.telemetry()["writerDiagnostics"]["metrics"]["writerWait"]["count"],0)
        print("Isolated writer diagnostics:",metrics)

    def test_reconciliation_ref_drift_after_observation_refuses_page(self):
        self.claim()
        self.submit()
        with patch.object(a,"optional_ref",side_effect=[None,"c"*40]) as ref:
            with self.assertRaisesRegex(a.Refused,"RECONCILIATION_CHANGED"):
                self.store.reconcile_projections(API(),limit=1)
        self.assertEqual(ref.call_count,2)

    def test_reconciliation_page_rejects_corrupt_projection_intent(self):
        import sqlite3
        self.claim()
        self.submit()
        with sqlite3.connect(self.path) as db:
            db.execute("INSERT INTO projection_intents VALUES (?,?)",("2"*32,b"{}"))
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.reconcile_projections(API(),limit=1)

    def test_page_only_audit_skips_global_scan_and_never_reports_success(self):
        from authority_audit import build_audit,audit_exit
        self.claim()
        self.submit()
        with patch.object(self.store,"audit_state",side_effect=AssertionError("global scan")), \
             patch.object(self.store,"telemetry",side_effect=AssertionError("global telemetry")), \
             patch.object(a,"optional_ref",return_value=None):
            result=build_audit(self.store,API(),limit=1,page_only=True)
        self.assertEqual(result["auditScope"],"remote-page-only")
        self.assertEqual(result["localState"],{"status":"not-performed"})
        self.assertIsNone(result["telemetry"])
        self.assertTrue(result["remoteReconciliation"]["complete"])
        self.assertFalse(result["productionReady"])
        self.assertEqual(audit_exit(result),2)
        with self.assertRaisesRegex(a.Refused,"INVALID_AUDIT_SCOPE"):
            build_audit(self.store,page_only=True)
        full=build_audit(self.store)
        self.assertEqual(full["localState"]["status"],"local-state-verified")
        self.assertEqual(audit_exit(full),0)

    def test_page_only_reconciliation_uses_keyset_lookahead_without_population_counts(self):
        import json
        from contextlib import contextmanager
        from authority_audit import build_audit,audit_exit
        self.claim()
        for request,revision in (("e"*32,"a"*64),("2"*32,"b"*64)):
            files=fixture()
            descriptor=json.loads(files["candidate.json"])
            descriptor["revision"]=revision
            files["candidate.json"]=json.dumps(descriptor).encode()
            with patch.object(a,"lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==a.MANIFEST else None), \
                 patch.object(a,"read_remote",return_value=MANIFEST),patch.object(a,"check_dependencies"):
                self.store.submit(1,"iceberg",request,self.cap,1,MAIN,files)
        statements=[]
        original=self.store.read_transaction
        @contextmanager
        def traced():
            with original() as db:
                db.set_trace_callback(statements.append)
                yield db
        with patch.object(self.store,"read_transaction",side_effect=traced), \
             patch.object(a,"optional_ref",return_value=None):
            first=build_audit(self.store,API(),limit=1,page_only=True)
            page=first["remoteReconciliation"]
            self.assertEqual(page["findings"][0]["requestId"],"2"*32)
            self.assertEqual(page["nextCursor"],"2"*32)
            self.assertIsNone(page["totalPublications"])
            self.assertIsNone(page["remainingAfterPage"])
            self.assertEqual(page["populationCounts"],"not-computed")
            self.assertEqual(audit_exit(first),2)
            second=build_audit(self.store,API(),limit=1,after=page["nextCursor"],page_only=True)
            page2=second["remoteReconciliation"]
            self.assertEqual(page2["findings"][0]["requestId"],"e"*32)
            self.assertIsNone(page2["nextCursor"])
            self.assertFalse(page2["complete"])
            self.assertEqual(audit_exit(second),2)
            self.assertFalse(any("count(*) from publications" in stmt.lower() for stmt in statements))
            self.assertEqual(sum("order by p.request limit 2" in stmt.lower() for stmt in statements),4)
            statements.clear()
            full=self.store.reconcile_projections(API(),limit=1)
            self.assertEqual(full["totalPublications"],2)
            self.assertEqual(full["remainingAfterPage"],1)
            self.assertEqual(full["populationCounts"],"exact-at-observation")
            self.assertTrue(any("count(*) from publications" in stmt.lower() for stmt in statements))

    def test_contention(self):
        barrier=threading.Barrier(2)
        def run(actor):
            barrier.wait()
            try:
                return self.claim(actor,str(actor)*32,bytes([actor])*32)["actorId"]
            except a.Refused as exc:
                return exc.code
        with ThreadPoolExecutor(2) as pool:
            result=list(pool.map(run,[1,2]))
        self.assertIn("CLAIM_CONTENTION",result)
        self.assertEqual(len([v for v in result if type(v) is int]),1)
        self.assertEqual(self.store.telemetry()["claimContention"],1)
    def test_bounded_writer_admission_refusal_and_exact_retry(self):
        import sqlite3
        import time
        from authority_service import http_status
        store=a.Authority(self.path,MANIFEST,[1,2],API(),lambda:self.now,writer_wait_ms=80)
        with sqlite3.connect(self.path,isolation_level=None) as held:
            held.execute("BEGIN IMMEDIATE")
            started=time.monotonic()
            try:
                with patch.object(store,"check_binding",wraps=store.check_binding) as binding:
                    with self.assertRaisesRegex(a.Refused,"WRITER_BUSY"):
                        store.change(1,"iceberg","1"*32,self.cap,"claim",ttl=60)
                    binding.assert_not_called()
                elapsed=(time.monotonic()-started)*1000
                self.assertGreaterEqual(elapsed,50)
                self.assertLess(elapsed,3000)
                self.assertEqual(held.execute("SELECT count(*) FROM requests").fetchone()[0],0)
            finally:
                held.rollback()
        self.assertEqual(http_status("WRITER_BUSY"),503)
        self.assertEqual(store.telemetry()["writerDiagnostics"]["metrics"]["writerWait"]["failed"],1)
        self.assertEqual(store.telemetry()["writerDiagnostics"]["metrics"]["writerHold"]["count"],0)
        receipt=store.change(1,"iceberg","1"*32,self.cap,"claim",ttl=60)
        self.assertEqual(receipt["fence"],1)
        self.assertEqual(store.change(1,"iceberg","1"*32,self.cap,"claim",ttl=60),receipt)
        self.assertEqual(store.audit_state()["leaseEvents"],1)
        with store.transaction() as db:
            self.assertEqual(db.execute("PRAGMA busy_timeout").fetchone()[0],15000)
        print("Isolated pre-admission writer refusal: %.3f ms" % elapsed)

    def test_invalid_writer_admission_configuration(self):
        for value in (0,-1,15001,True,1.5):
            with self.assertRaisesRegex(a.Refused,"INVALID_WRITER_WAIT"):
                a.Authority(self.path,MANIFEST,[1,2],API(),lambda:self.now,writer_wait_ms=value)

    def test_expiry_during_validation(self):
        self.claim()
        def expire(*args,**kwargs):
            self.now+=60000
        with self.assertRaisesRegex(a.Refused,"LEASE_INACTIVE"):
            self.submit(validate=expire)
        with self.assertRaisesRegex(a.Refused,"REQUEST_NOT_FOUND"):
            self.store.status(1,"2"*32)
    def test_reassignment_during_validation(self):
        self.claim()
        def reassign(*args,**kwargs):
            self.now+=60000
            self.claim(2,"3"*32,b"b"*32)
        with self.assertRaisesRegex(a.Refused,"STALE_FENCE"):
            self.submit(validate=reassign)
    def test_lost_response_and_replay_after_expiry(self):
        self.claim()
        receipt=self.submit()
        self.now+=60000
        self.claim(2,"3"*32,b"b"*32)
        self.assertEqual(self.submit(),receipt)
        self.assertEqual(self.store.status(1,"2"*32),receipt)
        self.assertEqual(self.store.publication_bytes("2"*32)[1],fixture())
        with self.assertRaisesRegex(a.Refused,"REQUEST_CONFLICT"):
            self.submit(fence=2)
    def test_unauthorized_wrong_capability_and_fence(self):
        self.claim()
        with self.assertRaisesRegex(a.Refused,"UNAUTHORIZED"):
            self.store.discover(9)
        with self.assertRaisesRegex(a.Refused,"INVALID_CAPABILITY"):
            self.store.check(1,"iceberg",1,b"x"*32)
        with self.assertRaisesRegex(a.Refused,"STALE_FENCE"):
            self.store.check(1,"iceberg",2,self.cap)
        with self.assertRaisesRegex(a.Refused,"REQUEST_NOT_FOUND"):
            self.store.status(2,"1"*32)
        self.assertEqual(self.store.telemetry()["authorizationFailures"],2)
        self.assertEqual(self.store.telemetry()["staleRejections"],1)
    def test_renew_release_and_stale_submission(self):
        self.claim()
        self.store.change(1,"iceberg","3"*32,self.cap,"renew",1,60)
        with self.assertRaisesRegex(a.Refused,"STALE_FENCE"):
            self.submit()
        self.store.change(1,"iceberg","4"*32,self.cap,"release",2)
        with self.assertRaisesRegex(a.Refused,"LEASE_INACTIVE"):
            self.submit(fence=2)
    def test_duplicate_revision(self):
        self.claim()
        self.submit()
        with self.assertRaisesRegex(a.Refused,"REVISION_ALREADY_PUBLISHED"):
            self.submit("3"*32)
    def test_failed_validation_has_no_receipt(self):
        self.claim()
        with self.assertRaisesRegex(ValueError,"invalid"):
            self.submit(validate=ValueError("invalid"))
        with self.assertRaisesRegex(a.Refused,"REQUEST_NOT_FOUND"):
            self.store.status(1,"2"*32)
    def test_unavailable_state_does_not_recreate(self):
        self.path.unlink()
        with self.assertRaisesRegex(a.Refused,"STATE_UNAVAILABLE"):
            self.claim()
        self.assertFalse(self.path.exists())
    def test_corrupt_state(self):
        self.path.write_bytes(b"not a database")
        with self.assertRaisesRegex(a.Refused,"STATE_UNAVAILABLE"):
            self.claim()
    def test_clock_rollback(self):
        self.claim()
        self.now-=1
        with self.assertRaisesRegex(a.Refused,"CLOCK_UNAVAILABLE"):
            self.store.discover(1)
    def test_rejected_expiry_retains_clock_high_water(self):
        self.claim()
        self.now+=60000
        with self.assertRaisesRegex(a.Refused,"LEASE_INACTIVE"):
            self.store.check(1,"iceberg",1,self.cap)
        self.now-=1
        with self.assertRaisesRegex(a.Refused,"CLOCK_UNAVAILABLE"):
            self.store.check(1,"iceberg",1,self.cap)

    def test_independent_assets_and_durable_telemetry(self):
        import json
        manifest=json.dumps({"assets":[{"id":"iceberg"},{"id":"fish"}]}).encode()
        path=Path(self.tmp.name)/"second.db"
        a.initialize(path,manifest,[1,2])
        store=a.Authority(path,manifest,[1,2],API(),lambda:self.now)
        with ThreadPoolExecutor(2) as pool:
            futures=[pool.submit(store.change,i,asset,str(i)*32,bytes([i])*32,"claim") for i,asset in [(1,"iceberg"),(2,"fish")]]
            self.assertEqual({f.result()["asset"] for f in futures},{"iceberg","fish"})
        self.assertEqual(store.telemetry()["activeLeases"],2)
        self.assertEqual(store.telemetry()["claimContention"],0)
        self.assertEqual(store.telemetry()["successes"],0)

    def test_durable_latency_buckets_quantiles_and_legacy_coverage(self):
        from unittest.mock import patch
        # Deterministic isolated observations, not live performance results.
        with self.store.transaction() as db:
            for ms in [1]*50+[11]*45+[51]*4+[400000]:
                with patch("authority.time.monotonic_ns",return_value=ms*1_000_000):
                    self.store.duration(db,"publication",0)
            # Old v2 aggregate without corresponding histogram counters.
            db.execute("INSERT INTO durations VALUES ('projection',1,5,5)")
        metrics=self.store.telemetry()
        latency=metrics["publicationLatency"]
        self.assertEqual(latency["count"],100)
        self.assertEqual(latency["histogramSamples"],100)
        self.assertTrue(latency["histogramComplete"])
        self.assertEqual([latency["p50UpperBoundMs"],latency["p95UpperBoundMs"],
                          latency["p99UpperBoundMs"]],[1,20,100])
        self.assertEqual(latency["maxMs"],400000)
        legacy=metrics["projectionLatency"]
        self.assertEqual(legacy["meanMs"],5)
        self.assertEqual(legacy["histogramSamples"],0)
        self.assertFalse(legacy["histogramComplete"])
        self.assertIsNone(legacy["p50UpperBoundMs"])
        with self.assertRaises(RuntimeError):
            with self.store.transaction() as db:
                self.store.duration(db,"publication",0)
                raise RuntimeError("interrupted metric transaction")
        self.assertEqual(self.store.telemetry()["publicationLatency"],latency)

    def test_latency_telemetry_refuses_impossible_durable_histograms(self):
        # All rows are synthetic corruption fixtures in the isolated test DB.
        # In particular, a low max must never clamp an impossible high bucket.
        cases=(
            ("aggregate-exceeds-maximum",1,100,1,{}),
            ("bucket-exceeds-maximum",1,1,1,{"20":1}),
            ("complete-missing-maximum",2,10,9,{"1":2}),
            ("total-below-bucket-minima",2,10,10,{"10":2}),
            ("total-above-bucket-maxima",3,16,10,{"1":2,"10":1}),
            ("overflow-with-low-maximum",1,300000,300000,{"overflow":1}),
            ("partial-below-feasible-total",3,10,10,{"10":1,"1":1}),
            ("unknown-bucket",1,1,1,{"bogus":1}),
        )
        for name,count,total,maximum,buckets in cases:
            with self.subTest(case=name):
                with self.store.transaction() as db:
                    db.execute("DELETE FROM durations")
                    db.execute("DELETE FROM counters")
                    db.execute("INSERT INTO durations VALUES ('publication',?,?,?)",
                               (count,total,maximum))
                    for label,n in buckets.items():
                        db.execute("INSERT INTO counters VALUES (?,?)",
                                   ("latency:publication:"+label,n))
                with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
                    self.store.telemetry()
        with self.store.transaction() as db:
            db.execute("DELETE FROM durations")
            db.execute("DELETE FROM counters")
            db.execute("INSERT INTO counters VALUES ('latency:publication:1',1)")
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.telemetry()

    def test_latency_telemetry_preserves_feasible_partial_and_overflow_samples(self):
        # Three known samples (1, 7, 9) and one legacy sample (10).
        # The maximum is in the same interval as some of the known samples,
        # but the exact historical quantiles are unavailable.
        with self.store.transaction() as db:
            db.execute("INSERT INTO durations VALUES ('publication',4,27,10)")
            db.execute("INSERT INTO counters VALUES ('latency:publication:1',1)")
            db.execute("INSERT INTO counters VALUES ('latency:publication:10',2)")
            db.execute("INSERT INTO durations VALUES ('projection',2,700001,400000)")
            db.execute("INSERT INTO counters VALUES ('latency:projection:overflow',2)")
            db.execute("INSERT INTO durations VALUES ('claim',2,0,0)")
            db.execute("INSERT INTO counters VALUES ('latency:claim:0',2)")
        metrics=self.store.telemetry()
        partial=metrics["publicationLatency"]
        self.assertEqual(partial["histogramSamples"],3)
        self.assertFalse(partial["histogramComplete"])
        self.assertEqual(partial["meanMs"],6.75)
        self.assertIsNone(partial["p95UpperBoundMs"])
        self.assertEqual(metrics["projectionLatency"]["p99UpperBoundMs"],400000)
        self.assertEqual(metrics["claimLatency"]["p50UpperBoundMs"],0)

    def test_successful_lease_latency_excludes_replay_and_refusal(self):
        from unittest.mock import patch
        with patch("authority.time.monotonic_ns",side_effect=[0,5_000_000,0]):
            original=self.claim()
            self.assertEqual(self.claim(),original)
        claim=self.store.telemetry()["claimLatency"]
        self.assertEqual(claim["count"],1)
        self.assertEqual(claim["p95UpperBoundMs"],5)
        with self.assertRaisesRegex(a.Refused,"CLAIM_CONTENTION"):
            self.claim(actor=2,request="3"*32,cap=b"b"*32)
        self.assertEqual(self.store.telemetry()["claimLatency"],claim)

    def test_concurrent_duplicate_publication(self):
        self.claim()
        barrier=threading.Barrier(2)
        with patch.object(a,"lookup",side_effect=lambda api,tree,path: {"manifest":True} if path==a.MANIFEST else None),patch.object(a,"read_remote",return_value=MANIFEST),patch.object(a,"check_dependencies",side_effect=lambda *args,**kwargs:barrier.wait(timeout=10)):
            with ThreadPoolExecutor(2) as pool:
                futures=[pool.submit(self.store.submit,1,"iceberg","2"*32,self.cap,1,MAIN,fixture()) for _ in range(2)]
                self.assertEqual(futures[0].result(),futures[1].result())
        self.assertEqual(self.store.telemetry()["successes"],1)
        self.assertEqual(self.store.telemetry()["pendingProjections"],1)
        self.assertEqual(self.store.telemetry()["duplicateSuppression"],1)
        self.assertEqual(self.store.telemetry()["publicationLatency"]["count"],1)
        self.assertEqual(self.store.pending_projections(),["2"*32])

    def test_history_replay_and_capability_reuse_after_intervening_claim(self):
        self.claim()
        self.store.change(1,"iceberg","3"*32,self.cap,"release",1)
        self.claim(2,"4"*32,b"b"*32)
        self.store.change(2,"iceberg","5"*32,b"b"*32,"release",3)
        with self.assertRaisesRegex(a.Refused,"FRESH_CAPABILITY_REQUIRED"):
            self.claim(1,"6"*32,self.cap)
        self.assertEqual(self.store.audit_state()["leaseEvents"],4)

    def test_corrupt_mutable_lease_cache_cannot_grant_authority(self):
        import sqlite3
        self.claim()
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE leases SET actor=2,fence=9")
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.check(2,"iceberg",9,self.cap)
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.audit_state()

    def test_deleted_lease_cache_cannot_reissue_first_fence(self):
        import sqlite3
        self.claim()
        with sqlite3.connect(self.path) as db:
            db.execute("DELETE FROM leases")
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.claim(2,"3"*32,b"b"*32)

    def test_historical_event_corruption_detected(self):
        import sqlite3
        self.claim()
        self.store.change(1,"iceberg","3"*32,self.cap,"renew",1)
        self.store.change(1,"iceberg","4"*32,self.cap,"renew",2)
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE lease_events SET event=? WHERE fence=1",(b'{}',))
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.audit_state()

    def test_audit_checks_publication_bytes_and_lease_history(self):
        import sqlite3
        self.claim()
        self.submit()
        result=self.store.audit_state()
        self.assertEqual((result["leaseEvents"],result["publications"],result["pendingProjections"]),(1,1,1))
        self.assertEqual(result["externalBackupFreshness"],"not-verified")
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE files SET data=? WHERE name='model.glb'",(b'corrupt',))
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.audit_state()

    def test_corrupt_request_receipt_refused_on_status_and_retry(self):
        import sqlite3
        self.claim()
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE requests SET receipt=? WHERE id=?",(b'{}',"1"*32))
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.status(1,"1"*32)
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.claim()

    def test_corrupt_publication_fingerprint_refused_on_status(self):
        import sqlite3
        self.claim()
        self.submit()
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE requests SET fingerprint=? WHERE id=?",("0"*64,"2"*32))
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.status(1,"2"*32)
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.publication_bytes("2"*32)
        with self.assertRaisesRegex(a.Refused,"STATE_CORRUPT"):
            self.store.audit_state()

    def test_transaction_rolls_back_on_interruption(self):
        self.claim()
        with patch.object(self.store,"record",side_effect=RuntimeError("interrupted")):
            with self.assertRaisesRegex(RuntimeError,"interrupted"):
                self.submit()
        self.assertEqual(self.submit()["status"],"authority-committed")


class RestorationWitnessTests(unittest.TestCase):
    class Witness:
        """Synthetic linearizable adapter; never production infrastructure."""
        def __init__(self):
            self.epoch="e"*64
            self.value=(0,"a"*64)
            self.lock=threading.Lock()
            self.failure=None
        def read(self,epoch):
            with self.lock:
                if epoch!=self.epoch or self.failure=="read":
                    raise OSError("unavailable")
                return self.value
        def advance(self,epoch,expected,successor):
            with self.lock:
                if epoch!=self.epoch or self.failure=="before":
                    raise OSError("unavailable")
                if self.value!=expected:
                    return self.value
                self.value=successor
                if self.failure=="after":
                    raise OSError("response lost")
                return self.value

    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"authority.db"
        self.witness=self.Witness()
        self.config={"witness":self.witness,"witness_epoch":self.witness.epoch}
        a.initialize(self.path,MANIFEST,[1,2],**self.config)
        self.store=self.open(self.path)
    def open(self,path):
        return a.Authority(path,MANIFEST,[1,2],API(),lambda:1000000,**self.config)
    def claim(self,store,request="1"*32):
        return store.change(1,"iceberg",request,b"a"*32,"claim",ttl=60)
    def copy(self,name):
        import shutil
        target=Path(self.tmp.name)/name
        shutil.copyfile(self.path,target)
        return target
    def test_coherent_stale_restore_is_refused_even_on_reads(self):
        backup=self.copy("backup.db")
        receipt=self.claim(self.store)
        self.assertEqual(self.store.status(1,"1"*32),receipt)
        stale=self.open(backup)
        for operation in (lambda: stale.audit_state(),lambda: stale.telemetry(),
                          lambda: stale.status(1,"1"*32),lambda: self.claim(stale)):
            with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
                operation()
        self.assertEqual(self.store.status(1,"1"*32),receipt)
    def test_witnessed_store_cannot_fall_back_to_local_mode(self):
        unwitnessed=a.Authority(self.path,MANIFEST,[1,2],API(),lambda:1000000)
        with self.assertRaisesRegex(a.Refused,"WITNESS_CONFIGURATION_MISMATCH"):
            unwitnessed.audit_state()
        with self.assertRaisesRegex(a.Refused,"WITNESS_CONFIGURATION_MISMATCH"):
            unwitnessed.telemetry()
    def test_unavailable_witness_and_pre_advance_failure_allow_safe_retry(self):
        self.witness.failure="read"
        with self.assertRaisesRegex(a.Refused,"WITNESS_UNAVAILABLE"):
            self.claim(self.store)
        self.witness.failure="before"
        with self.assertRaisesRegex(a.Refused,"WITNESS_ADVANCE_UNCERTAIN"):
            self.claim(self.store)
        self.assertEqual(self.witness.value[0],0)
        self.witness.failure=None
        self.assertEqual(self.claim(self.store)["fence"],1)
    def test_unchanged_clock_and_rolled_back_refusal_do_not_advance_witness(self):
        self.claim(self.store)
        checkpoint=self.witness.value
        self.witness.failure="after"
        with patch.object(self.witness,"advance",wraps=self.witness.advance) as advance:
            self.assertEqual(self.store.check(1,"iceberg",1,b"a"*32)["observedAtMs"],1000000)
            self.store.discover(1)
            with self.assertRaisesRegex(a.Refused,"SYNTHETIC_REFUSAL"):
                with self.store.transaction() as db:
                    self.store.now(db)
                    db.execute("INSERT INTO counters VALUES ('rolled-back-only',1)")
                    raise a.Refused("SYNTHETIC_REFUSAL")
            advance.assert_not_called()
        self.assertEqual(self.witness.value,checkpoint)
        with self.store.read_transaction() as db:
            self.assertIsNone(db.execute("SELECT count FROM counters WHERE name='rolled-back-only'").fetchone())
        self.assertEqual(self.store.status(1,"1"*32)["fence"],1)

    def test_refusal_retains_clock_and_counted_rejection_with_witness(self):
        self.claim(self.store)
        checkpoint=self.witness.value
        self.store.clock=lambda:1000001
        with self.assertRaisesRegex(a.Refused,"SYNTHETIC_REFUSAL"):
            with self.store.transaction() as db:
                self.store.now(db)
                db.execute("INSERT INTO counters VALUES ('rolled-back-only',1)")
                raise a.Refused("SYNTHETIC_REFUSAL")
        self.assertEqual(self.witness.value[0],checkpoint[0]+1)
        with self.store.read_transaction() as db:
            self.assertEqual(db.execute("SELECT last_time FROM meta WHERE id=1").fetchone()[0],1000001)
            self.assertIsNone(db.execute("SELECT count FROM counters WHERE name='rolled-back-only'").fetchone())
        # A counted rejection is a real durable mutation even at the same time.
        checkpoint=self.witness.value
        with self.assertRaisesRegex(a.Refused,"CLAIM_CONTENTION"):
            self.store.change(2,"iceberg","2"*32,b"b"*32,"claim")
        self.assertEqual(self.witness.value[0],checkpoint[0]+1)
        self.assertEqual(self.store.telemetry()["claimContention"],1)
        self.store.clock=lambda:1000000
        with self.assertRaisesRegex(a.Refused,"CLOCK_UNAVAILABLE"):
            self.store.discover(1)
        self.assertEqual(self.witness.value[0],checkpoint[0]+2)

    def test_noop_transaction_still_checks_external_checkpoint_before_return(self):
        self.claim(self.store)
        previous=self.witness.value
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            with self.store.transaction() as db:
                self.store.now(db)
                self.witness.advance(self.witness.epoch,previous,(previous[0]+1,"d"*64))
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            self.store.audit_state()

    def test_lost_advance_response_fences_old_local_state(self):
        self.witness.failure="after"
        with self.assertRaisesRegex(a.Refused,"WITNESS_ADVANCE_UNCERTAIN"):
            self.claim(self.store)
        self.assertEqual(self.witness.value[0],1)
        self.witness.failure=None
        for operation in (lambda: self.claim(self.store),lambda: self.store.audit_state()):
            with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
                operation()
    def test_hung_witness_releases_writer_and_late_advance_stays_fenced(self):
        import time
        for name,code in (("read","WITNESS_UNAVAILABLE"),("advance","WITNESS_ADVANCE_UNCERTAIN")):
            with self.subTest(call=name):
                release=threading.Event()
                landed=threading.Event()
                def hang(*args,call=getattr(self.witness,name)):
                    release.wait(10)
                    try:
                        return call(*args)
                    finally:
                        landed.set()
                try:
                    with patch("authority_witness.WITNESS_DEADLINE_SECONDS",0.2), \
                         patch.object(self.witness,name,side_effect=hang):
                        started=time.monotonic()
                        with self.assertRaisesRegex(a.Refused,code):
                            self.claim(self.store)
                        elapsed=time.monotonic()-started
                    self.assertGreaterEqual(elapsed,0.18)
                    self.assertLess(elapsed,5)
                    print("Isolated bounded witness %s refusal: %.3f ms" % (name,elapsed*1000))
                    # The adapter is still hung, but the writer slot is free.
                    with closing(sqlite3.connect(self.path,timeout=0,isolation_level=None)) as db:
                        db.execute("BEGIN IMMEDIATE")
                        self.assertEqual(db.execute("SELECT count(*) FROM requests").fetchone()[0],0)
                        db.execute("ROLLBACK")
                    self.assertEqual(self.witness.value[0],0)
                finally:
                    release.set()
                self.assertTrue(landed.wait(5))
        # The late advance took effect after the refusal. Never adopt it.
        self.assertEqual(self.witness.value[0],1)
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            self.claim(self.store)

    def test_hung_witness_calls_are_bounded_in_number(self):
        release=threading.Event()
        try:
            with patch("authority_witness.WITNESS_DEADLINE_SECONDS",0.02), \
                 patch.object(self.witness,"read",side_effect=lambda epoch: release.wait(10)) as read:
                for _ in range(12):
                    with self.assertRaisesRegex(a.Refused,"WITNESS_UNAVAILABLE"):
                        self.claim(self.store)
                self.assertEqual(read.call_count,8)
        finally:
            release.set()
        self.assertEqual(self.claim(self.store)["fence"],1)

    def test_process_crash_on_either_side_of_commit_fences_or_replays(self):
        import json
        import subprocess
        import sys
        # A real child exits abruptly after the external CAS, either before or
        # after the local commit. The parent retains only the external value.
        script=("import json,os,sys; from pathlib import Path; import authority as a\n"
                "path,manifest,saved,mode=sys.argv[1:]\n"
                "class Witness:\n"
                "    value=(0,'a'*64)\n"
                "    def read(self,epoch): return self.value\n"
                "    def advance(self,epoch,expected,successor):\n"
                "        self.value=successor; Path(saved).write_text(json.dumps(successor))\n"
                "        if mode=='before-commit': os._exit(17)\n"
                "        return successor\n"
                "store=a.Authority(path,manifest.encode(),[1,2],None,lambda:1000000,"
                "witness=Witness(),witness_epoch='e'*64)\n"
                "store.change(1,'iceberg','1'*32,b'a'*32,'claim',ttl=60); os._exit(17)\n")
        for mode in ("before-commit","after-commit"):
            with self.subTest(mode=mode):
                path=self.copy(mode+".db")
                saved=path.with_suffix(".json")
                child=subprocess.run([sys.executable,"-c",script,str(path),MANIFEST.decode(),
                                      str(saved),mode],cwd=Path(__file__).parent,
                                     capture_output=True,timeout=30)
                self.assertEqual(child.returncode,17,child.stderr)
                self.witness.value=tuple(json.loads(saved.read_text()))
                self.assertEqual(self.witness.value[0],1)
                store=self.open(path)
                if mode=="before-commit":
                    for operation in (lambda: self.claim(store),store.audit_state,
                                      lambda: store.status(1,"1"*32)):
                        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
                            operation()
                    continue
                # Equal checkpoints return the original decision, never a second one.
                receipt=store.status(1,"1"*32)
                self.assertEqual(self.claim(store),receipt)
                self.assertEqual(receipt["fence"],1)
                self.assertEqual(store.audit_state()["leaseEvents"],1)
                with self.assertRaisesRegex(a.Refused,"REQUEST_CONFLICT"):
                    store.change(2,"iceberg","1"*32,b"b"*32,"claim",ttl=60)

    def test_competing_copies_cannot_both_commit(self):
        other=self.open(self.copy("other.db"))
        barrier=threading.Barrier(2)
        original=self.witness.advance
        def advance(*args):
            barrier.wait(timeout=5)
            return original(*args)
        with patch.object(self.witness,"advance",side_effect=advance):
            def attempt(store):
                try:
                    return self.claim(store)
                except a.Refused as exc:
                    return exc.code
            with ThreadPoolExecutor(max_workers=2) as pool:
                results=list(pool.map(attempt,(self.store,other)))
        self.assertEqual(sum(isinstance(x,dict) for x in results),1)
        self.assertIn("WITNESS_STATE_DIVERGED",results)
        self.assertEqual(self.witness.value[0],1)
    def test_read_snapshot_fences_when_external_checkpoint_changes(self):
        previous=self.witness.value
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            with self.store.read_transaction() as db:
                self.assertEqual(db.execute("SELECT count(*) FROM requests").fetchone()[0],0)
                self.witness.advance(self.witness.epoch,previous,(1,"b"*64))
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            self.store.audit_state()

    def test_offline_restoration_candidate_checks_exact_backup_and_witness(self):
        import hashlib
        from restoration_candidate import verify_restoration_candidate
        stale=self.copy("stale.db")
        receipt=self.claim(self.store)
        current=self.copy("current.db")
        def verify(path,**kwargs):
            digest=hashlib.sha256(path.read_bytes()).hexdigest()
            return verify_restoration_candidate(path,MANIFEST,[1,2],**self.config,
                         **dict({"expected_sha256":digest},**kwargs))
        checkpoint=self.witness.value
        before=current.read_bytes()
        result=verify(current)
        self.assertEqual(result["status"],"offline-candidate-verified-at-observation")
        self.assertEqual(result["backupSHA256"],hashlib.sha256(before).hexdigest())
        self.assertEqual(result["backupBytes"],len(before))
        self.assertEqual(result["auditInput"],"private-exact-byte-snapshot")
        self.assertEqual(result["witnessSequence"],checkpoint[0])
        self.assertFalse(result["restoreAuthorized"])
        self.assertFalse(result["productionReady"])
        self.assertEqual(current.read_bytes(),before)
        self.assertEqual(self.witness.value,checkpoint)
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            verify(stale)
        with self.assertRaisesRegex(a.Refused,"BACKUP_DIGEST_MISMATCH"):
            verify(current,expected_sha256="b"*64)
        with self.assertRaisesRegex(a.Refused,"BACKUP_SIZE_OR_TYPE"):
            verify(current,max_bytes=100)
        sidecar=Path(str(current)+"-wal")
        sidecar.write_bytes(b"synthetic sidecar")
        with self.assertRaisesRegex(a.Refused,"BACKUP_NOT_STANDALONE"):
            verify(current)
        sidecar.unlink()
        self.assertEqual(self.store.status(1,"1"*32),receipt)

    def test_offline_restoration_audits_hashed_bytes_not_transient_path_replacement(self):
        import hashlib
        import os
        import sqlite3
        from restoration_candidate import verify_restoration_candidate
        self.claim(self.store)
        valid=self.copy("valid.db")
        corrupt=self.copy("candidate.db")
        with sqlite3.connect(corrupt) as db:
            db.execute("UPDATE meta SET policy=?",("f"*64,))
        original_bytes=corrupt.read_bytes()
        valid_bytes=valid.read_bytes()
        self.assertNotEqual(original_bytes,valid_bytes)
        original=a.Authority.audit_state
        snapshots=[]
        saved=corrupt.with_name("saved-corrupt.db")
        def transient_replacement(store):
            snapshots.append(store.path)
            # Replace only the original pathname during the SQLite audit,
            # then restore the exact corrupted bytes before final digest.
            os.replace(corrupt,saved)
            corrupt.write_bytes(valid_bytes)
            try:
                return original(store)
            finally:
                os.replace(saved,corrupt)
        checkpoint=self.witness.value
        with patch.object(a.Authority,"audit_state",transient_replacement):
            with self.assertRaisesRegex(a.Refused,"STATE_BINDING_MISMATCH"):
                verify_restoration_candidate(corrupt,MANIFEST,[1,2],**self.config,
                    expected_sha256=hashlib.sha256(original_bytes).hexdigest())
        self.assertEqual(len(snapshots),1)
        self.assertNotEqual(snapshots[0],corrupt)
        self.assertFalse(snapshots[0].exists())
        self.assertFalse(snapshots[0].parent.exists())
        self.assertEqual(corrupt.read_bytes(),original_bytes)
        self.assertEqual(self.witness.value,checkpoint)
        snapshots.clear()
        def valid_audit(store):
            snapshots.append(store.path)
            self.assertEqual(store.path.read_bytes(),valid_bytes)
            self.assertNotEqual(store.path,valid)
            return original(store)
        with patch.object(a.Authority,"audit_state",valid_audit):
            result=verify_restoration_candidate(valid,MANIFEST,[1,2],**self.config,
                expected_sha256=hashlib.sha256(valid_bytes).hexdigest())
        self.assertEqual(result["auditInput"],"private-exact-byte-snapshot")
        self.assertFalse(snapshots[0].parent.exists())
        self.assertEqual(valid.read_bytes(),valid_bytes)
        self.assertEqual(self.witness.value,checkpoint)

    def test_offline_checkpoint_diagnostic_classifies_actual_lost_advance(self):
        import hashlib
        from restoration_candidate import diagnose_restoration_checkpoint,verify_restoration_candidate
        self.witness.failure="before"
        with self.assertRaisesRegex(a.Refused,"WITNESS_ADVANCE_UNCERTAIN"):
            self.claim(self.store)
        self.witness.failure=None
        backup=self.copy("before.db")
        before=backup.read_bytes()
        inputs=dict(self.config,expected_sha256=hashlib.sha256(before).hexdigest())
        with patch.object(self.witness,"advance",wraps=self.witness.advance) as advance:
            report=diagnose_restoration_checkpoint(backup,MANIFEST,[1,2],**inputs)
            self.assertEqual(report["relation"],"checkpoint-match")
            self.assertEqual(report["localSequence"],0)
            self.assertEqual(report["remoteSequence"],0)
            self.assertEqual(report["localIntegrityAudit"],"not-performed")
            self.assertFalse(report["restoreAuthorized"])
            self.assertFalse(report["receiptAccessAuthorized"])
            self.assertFalse(report["repairAuthorized"])
            self.assertFalse(report["productionReady"])
            advance.assert_not_called()
        self.witness.failure="after"
        with self.assertRaisesRegex(a.Refused,"WITNESS_ADVANCE_UNCERTAIN"):
            self.claim(self.store)
        self.witness.failure=None
        checkpoint=self.witness.value
        with patch.object(self.witness,"advance",wraps=self.witness.advance) as advance, \
             patch.object(a.Authority,"audit_state",side_effect=AssertionError("not a full audit")), \
             patch.object(a.Authority,"read_transaction",side_effect=AssertionError("no receipt access")):
            report=diagnose_restoration_checkpoint(backup,MANIFEST,[1,2],**inputs)
            self.assertEqual(report["relation"],"remote-ahead")
            self.assertEqual(report["remoteSequence"],1)
            self.assertEqual(report["localSequence"],0)
            self.assertNotIn(checkpoint[1],str(report))
            self.assertNotIn("a"*64,str(report))
            self.assertNotIn(self.witness.epoch,str(report))
            advance.assert_not_called()
        self.assertEqual(backup.read_bytes(),before)
        self.assertEqual(self.witness.value,checkpoint)
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            self.store.audit_state()
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            verify_restoration_candidate(backup,MANIFEST,[1,2],**inputs)

    def test_offline_checkpoint_diagnostic_classifies_local_ahead_and_token_conflict(self):
        import hashlib
        import sqlite3
        from restoration_candidate import diagnose_restoration_checkpoint
        candidate=self.copy("diagnostic.db")
        def diagnose():
            return diagnose_restoration_checkpoint(candidate,MANIFEST,[1,2],**self.config,
                         expected_sha256=hashlib.sha256(candidate.read_bytes()).hexdigest())
        for seq,token,relation in ((1,"b"*64,"local-ahead"),(0,"c"*64,"same-sequence-different-token")):
            with self.subTest(relation=relation):
                with sqlite3.connect(candidate) as db:
                    db.execute("UPDATE witness_checkpoint SET sequence=?,token=?",(seq,token))
                before=candidate.read_bytes()
                report=diagnose()
                self.assertEqual(report["relation"],relation)
                self.assertEqual(report["localSequence"],seq)
                self.assertEqual(report["remoteSequence"],0)
                self.assertNotIn(token,str(report))
                self.assertEqual(candidate.read_bytes(),before)
        self.assertEqual(self.witness.value,(0,"a"*64))

    def test_offline_checkpoint_diagnostic_refuses_untrusted_or_unstable_observations(self):
        import hashlib
        import sqlite3
        from restoration_candidate import diagnose_restoration_checkpoint
        candidate=self.copy("diagnostic.db")
        original=candidate.read_bytes()
        def diagnose(**kwargs):
            return diagnose_restoration_checkpoint(candidate,MANIFEST,[1,2],**self.config,
                         **dict({"expected_sha256":hashlib.sha256(candidate.read_bytes()).hexdigest()},**kwargs))
        with self.assertRaisesRegex(a.Refused,"BACKUP_DIGEST_MISMATCH"):
            diagnose(expected_sha256="b"*64)
        self.witness.failure="read"
        with self.assertRaisesRegex(a.Refused,"WITNESS_UNAVAILABLE"):
            diagnose()
        self.witness.failure=None
        with patch.object(self.witness,"read",side_effect=[(0,"a"*64),(1,"b"*64)]):
            with self.assertRaisesRegex(a.Refused,"WITNESS_OBSERVATION_CHANGED"):
                diagnose()
        with patch.object(self.witness,"read",return_value=(0,"invalid")):
            with self.assertRaisesRegex(a.Refused,"WITNESS_INVALID_RESPONSE"):
                diagnose()
        for statement,code in (("UPDATE meta SET policy='"+("f"*64)+"'","STATE_BINDING_MISMATCH"),
                               ("UPDATE witness_checkpoint SET epoch='"+("f"*64)+"'","WITNESS_EPOCH_MISMATCH"),
                               ("UPDATE witness_checkpoint SET token='invalid'","STATE_CORRUPT"),
                               ("UPDATE meta SET version=4","WITNESS_CONFIGURATION_MISMATCH")):
            with self.subTest(code=code):
                candidate.write_bytes(original)
                with sqlite3.connect(candidate) as db:
                    db.execute(statement)
                with self.assertRaisesRegex(a.Refused,code):
                    diagnose()
        candidate.write_bytes(original)
        self.assertEqual(diagnose()["relation"],"checkpoint-match")
        self.assertEqual(candidate.read_bytes(),original)

    def test_offline_checkpoint_diagnostic_reads_exact_snapshot_not_replaced_path(self):
        import hashlib
        import os
        import sqlite3
        import restoration_candidate as diagnostic
        valid=self.copy("valid.db")
        candidate=self.copy("candidate.db")
        with sqlite3.connect(candidate) as db:
            db.execute("UPDATE meta SET policy=?",("f"*64,))
        original=candidate.read_bytes()
        saved=candidate.with_name("saved.db")
        snapshots=[]
        read=diagnostic.local_checkpoint
        def replace_path(snapshot,*args):
            snapshots.append(snapshot)
            os.replace(candidate,saved)
            candidate.write_bytes(valid.read_bytes())
            try:
                return read(snapshot,*args)
            finally:
                os.replace(saved,candidate)
        with patch.object(diagnostic,"local_checkpoint",side_effect=replace_path):
            with self.assertRaisesRegex(a.Refused,"STATE_BINDING_MISMATCH"):
                diagnostic.diagnose_restoration_checkpoint(candidate,MANIFEST,[1,2],**self.config,
                    expected_sha256=hashlib.sha256(original).hexdigest())
        self.assertEqual(len(snapshots),1)
        self.assertNotEqual(snapshots[0],candidate)
        self.assertFalse(snapshots[0].parent.exists())
        self.assertEqual(candidate.read_bytes(),original)
        self.assertEqual(self.witness.value,(0,"a"*64))

    def test_ambiguous_witness_advance_does_not_authorize_old_backup(self):
        import hashlib
        from restoration_candidate import verify_restoration_candidate
        backup=self.copy("before.db")
        self.witness.failure="after"
        with self.assertRaisesRegex(a.Refused,"WITNESS_ADVANCE_UNCERTAIN"):
            self.claim(self.store)
        self.witness.failure=None
        with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
            verify_restoration_candidate(backup,MANIFEST,[1,2],**self.config,
                expected_sha256=hashlib.sha256(backup.read_bytes()).hexdigest())
        self.assertEqual(self.witness.value[0],1)

    def test_offline_restoration_candidate_refuses_witness_drift(self):
        import hashlib
        from restoration_candidate import verify_restoration_candidate
        backup=self.copy("offline.db")
        original=a.Authority.audit_state
        def drift(store):
            audit=original(store)
            self.witness.advance(self.witness.epoch,self.witness.value,(1,"c"*64))
            return audit
        with patch.object(a.Authority,"audit_state",drift):
            with self.assertRaisesRegex(a.Refused,"WITNESS_STATE_DIVERGED"):
                verify_restoration_candidate(backup,MANIFEST,[1,2],**self.config,
                    expected_sha256=hashlib.sha256(backup.read_bytes()).hexdigest())

    def test_interrupted_local_transaction_before_advance(self):
        with self.assertRaises(RuntimeError):
            with self.store.transaction() as db:
                self.store.now(db)
                raise RuntimeError("interrupted")
        self.assertEqual(self.witness.value[0],0)
        self.assertEqual(self.claim(self.store)["fence"],1)

if __name__=="__main__":
    unittest.main()
