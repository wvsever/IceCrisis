"""Real isolated Git recovery integration; synthetic fixtures only."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from authority import Authority,Refused,initialize
import publish_candidate as pub
from projection_recovery import recover_pending,recover_next,pending_page,verify_recorded_projection
from test_integrated_lifecycle import LocalGitAPI,MANIFEST,fixture

class ProjectionRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root=Path(self.tmp.name)/"repo"
        root.mkdir()
        self.api=LocalGitAPI(root)
        db=Path(self.tmp.name)/"authority.db"
        initialize(db,MANIFEST,[1,2])
        self.store=Authority(db,MANIFEST,[1,2],self.api,lambda:1000000)
        self.base=self.api.main()
        self.requests=[]
        for asset,claim_id,request in (("game-hud","1"*32,"2"*32),
                                        ("ice-floe-a","3"*32,"4"*32)):
            revision,files=fixture(asset)
            claim=self.store.change(1,asset,claim_id,b"a"*32,"claim")
            self.store.submit(1,asset,request,b"a"*32,claim["fence"],self.base,files)
            self.requests.append((request,asset,revision,files))

    def test_conflict_does_not_starve_later_projection_and_lost_response_recovers(self):
        first,second=self.requests
        # Unrecorded identical ref must not be adopted or overwritten.
        rogue=pub.publish(self.api,self.base,first[3],MANIFEST)
        page=recover_pending(self.store,self.api,limit=1)
        self.assertEqual(page["outcomes"][0]["status"],"deferred-conflict")
        self.assertEqual(page["nextCursor"],first[0])
        self.assertEqual(page["verified"],0)
        self.api.lose_response=True
        page2=recover_pending(self.store,self.api,limit=1,after=page["nextCursor"])
        self.assertEqual(page2["verified"],1)
        self.assertEqual(page2["outcomes"][0]["requestId"],second[0])
        self.assertIsNone(page2["nextCursor"])
        self.assertEqual(self.api.ref_writes,2)
        self.assertEqual(self.api.get("git/ref/heads/"+rogue["branch"])["object"]["sha"],rogue["commit"])
        self.assertIsNone(self.store.projection(first[0]))
        self.assertIsNotNone(self.store.projection(second[0]))
        again=recover_pending(self.store,self.api,limit=2)
        self.assertEqual(again["attempted"],1)
        self.assertEqual(again["deferred"],1)
        self.assertEqual(self.api.ref_writes,2)
        self.assertEqual(self.store.pending_projections(),[first[0]])

    def test_authority_fencing_stops_before_later_attempt(self):
        with patch.object(self.store,"project",side_effect=Refused("WITNESS_STATE_DIVERGED")) as project:
            result=recover_pending(self.store,self.api,limit=2)
        self.assertEqual(result["status"],"stopped")
        self.assertTrue(result["restartRequired"])
        self.assertIsNone(result["nextCursor"])
        self.assertEqual(result["attempted"],1)
        self.assertEqual(result["verified"],0)
        self.assertEqual(project.call_count,1)
        self.assertEqual(self.api.ref_writes,0)

    def test_inventory_exhausts_admission_before_first_request(self):
        for cursor in (None,self.requests[0][0]):
            with self.subTest(cursor=cursor):
                # Simulate a slow page observation, without patching the
                # shared clock used by authority or subprocess internals.
                with patch("projection_recovery.time") as clock, \
                     patch.object(self.store,"project",wraps=self.store.project) as project:
                    clock.monotonic.side_effect=[0,2,2]
                    result=recover_pending(self.store,self.api,limit=1,after=cursor,
                                           admission_seconds=1)
                    project.assert_not_called()
                self.assertEqual(result["attempted"],0)
                self.assertEqual(result["verified"],0)
                self.assertTrue(result["admissionDeadlineReached"])
                self.assertTrue(result["continuationRequired"])
                self.assertFalse(result["pageExhausted"])
                self.assertFalse(result["restartRequired"])
                self.assertEqual(result["nextCursor"],cursor)
                self.assertEqual(self.api.ref_writes,0)

    def assert_post_commit_failure(self, failure):
        first,second=self.requests
        with patch.object(self.store,"verify_publication",side_effect=failure):
            result=recover_pending(self.store,self.api,limit=2)
        self.assertEqual(result["status"],"stopped")
        self.assertTrue(result["restartRequired"])
        self.assertIsNone(result["nextCursor"])
        self.assertEqual(result["attempted"],1)
        self.assertEqual(result["verified"],0)
        self.assertEqual(result["deferred"],0)
        outcome=result["outcomes"][0]
        self.assertEqual(outcome["status"],"stopped-recorded-projection-unverified")
        self.assertTrue(outcome["reconciliationRequired"])
        self.assertEqual(outcome["requestId"],first[0])
        recorded=self.store.projection(first[0])
        self.assertEqual(outcome["recordedHead"],recorded["git"]["commit"])
        self.assertEqual(self.store.pending_projections(),[second[0]])
        self.assertEqual(self.api.ref_writes,1)
        with patch.object(self.store,"project",side_effect=AssertionError("must not reproject")):
            verified=verify_recorded_projection(self.store,self.api,first[0])
            self.assertEqual(verified["gitProjection"],recorded)
            with self.assertRaises(Refused) as exc:
                verify_recorded_projection(self.store,self.api,second[0])
            self.assertEqual(exc.exception.code,"PROJECTION_PENDING")
        self.assertEqual(self.api.ref_writes,1)
        again=recover_pending(self.store,self.api,limit=2)
        self.assertEqual(again["verified"],1)
        self.assertEqual(self.api.ref_writes,2)

    def test_recorded_projection_readback_outage_requires_reconciliation(self):
        self.assert_post_commit_failure(OSError("injected readback outage"))

    def test_recorded_projection_refusal_requires_reconciliation(self):
        self.assert_post_commit_failure(Refused("PROJECTION_REF_CHANGED"))

    def test_journal_interruption_after_projection_commit_requires_read_only_reconciliation(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        first,second=self.requests
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        # Simulate interruption after the immutable projection committed, but
        # before the worker can return its independently verified outcome.
        with patch.object(self.store,"verify_publication",side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                recover_pending(self.store,self.api,limit=2,journal=journal)
        reopened=RecoveryJournal(path)
        row=reopened.latest(self.store)
        self.assertEqual(row["request"],first[0])
        self.assertIsNone(row["status"])
        self.assertIsNotNone(self.store.projection(first[0]))
        self.assertEqual(self.store.pending_projections(),[second[0]])
        writes=self.api.ref_writes
        self.assertEqual(writes,1)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            recover_pending(self.store,self.api,limit=2,journal=reopened)
        with self.assertRaisesRegex(Refused,"RECOVERY_OPERATOR_QUIESCENCE_REQUIRED"):
            reopened.reconcile(self.store,self.api)
        with patch.object(self.store,"project",side_effect=AssertionError("must not project")):
            observation=reopened.reconcile(self.store,self.api,operator_quiesced=True)
        self.assertEqual(observation["status"],"verified-recorded-projection")
        self.assertEqual(observation["head"],self.store.projection(first[0])["git"]["commit"])
        self.assertEqual(self.api.ref_writes,writes)
        report=recover_pending(self.store,self.api,limit=2,journal=reopened)
        self.assertEqual(report["verified"],1)
        self.assertEqual(report["journalScope"],"local-operator-observations")
        self.assertEqual(self.api.ref_writes,2)
        history=reopened.history(self.store,limit=1)
        self.assertIsNone(history["attempts"][0]["status"])
        self.assertEqual(history["attempts"][0]["reconciliation_status"],
                         "verified-recorded-projection")
        later=reopened.history(self.store,after=history["nextCursor"],limit=1)
        self.assertEqual(later["attempts"][0]["request"],second[0])
        self.assertEqual(later["attempts"][0]["status"],"verified-projected")
        self.assertIsNone(later["nextCursor"])

    def test_journal_sweep_excludes_competing_inventory_and_reconciliation(self):
        import threading
        from concurrent.futures import ThreadPoolExecutor
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        competing=RecoveryJournal(path)
        entered=threading.Event()
        release=threading.Event()
        original=self.store.project
        def paused(request,api):
            entered.set()
            if not release.wait(10):
                raise AssertionError("test release missing")
            return original(request,api)
        with patch.object(self.store,"project",side_effect=paused) as dispatch:
            with ThreadPoolExecutor(1) as pool:
                future=pool.submit(recover_pending,self.store,self.api,limit=1,journal=journal)
                try:
                    self.assertTrue(entered.wait(5))
                    with patch("projection_recovery.pending_page",
                               side_effect=AssertionError("busy worker selected inventory")):
                        with self.assertRaisesRegex(Refused,"RECOVERY_WORKER_BUSY"):
                            recover_pending(self.store,self.api,journal=competing)
                    with self.assertRaisesRegex(Refused,"RECOVERY_WORKER_BUSY"):
                        competing.reconcile(self.store,self.api,operator_quiesced=True)
                    self.assertEqual(dispatch.call_count,1)
                finally:
                    release.set()
                self.assertEqual(future.result(timeout=30)["verified"],1)
        report=recover_pending(self.store,self.api,limit=1,journal=competing)
        self.assertEqual(report["outcomes"][0]["requestId"],self.requests[1][0])
        self.assertEqual(self.api.ref_writes,2)

    def test_journal_worker_lock_cross_process_and_abrupt_exit(self):
        import subprocess
        import sys
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        code=("import os,sys; from pathlib import Path; "
              "from authority import Authority; from recovery_journal import RecoveryJournal; "
              "store=Authority(Path(sys.argv[1]),Path('../manifest.json').read_bytes(),[1,2],None); "
              "journal=RecoveryJournal(Path(sys.argv[2])); "
              "guard=journal.exclusive_worker(store); guard.__enter__(); "
              "journal.begin(store,sys.argv[3]); print('locked',flush=True); "
              "sys.stdin.buffer.read(1); os._exit(17)")
        child=subprocess.Popen([sys.executable,"-c",code,str(self.store.path),str(path),
                                self.requests[0][0]],cwd=Path(__file__).resolve().parent,
                               stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        try:
            # Wait for the durable attempt rather than blocking on a pipe read.
            import time
            until=time.monotonic()+10
            while journal.latest(self.store) is None and child.poll() is None:
                if time.monotonic()>=until:
                    self.fail("child failed to acquire worker lock")
                time.sleep(0.02)
            self.assertIsNone(child.poll())
            with self.assertRaisesRegex(Refused,"RECOVERY_WORKER_BUSY"):
                recover_pending(self.store,self.api,journal=journal)
            with self.assertRaisesRegex(Refused,"RECOVERY_WORKER_BUSY"):
                journal.reconcile(self.store,self.api,operator_quiesced=True)
            out,err=child.communicate(input=b"x",timeout=10)
            self.assertEqual(child.returncode,17,err.decode(errors="replace"))
            self.assertIn(b"locked",out)
        finally:
            if child.poll() is None:
                child.kill()
                child.communicate()
        # OS exclusion disappears on exit, but durable recovery fencing remains.
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            recover_pending(self.store,self.api,journal=journal)
        self.assertEqual(journal.reconcile(self.store,self.api,operator_quiesced=True)["status"],
                         "observed-pending-projection")
        self.assertEqual(self.api.ref_writes,0)

    def test_journal_worker_lock_releases_on_exception_and_refuses_unsupported(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with self.assertRaises(KeyboardInterrupt):
            with journal.exclusive_worker(self.store):
                raise KeyboardInterrupt
        with journal.exclusive_worker(self.store):
            pass
        with patch("recovery_journal.fcntl",None):
            with self.assertRaisesRegex(Refused,"RECOVERY_LOCK_UNSUPPORTED"):
                recover_pending(self.store,self.api,journal=journal)
        self.assertEqual(self.api.ref_writes,0)

    def test_journal_persists_admission_across_abrupt_process_exit(self):
        import subprocess
        import sys
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        code=("import os,sys; from pathlib import Path; "
              "from authority import Authority; from recovery_journal import RecoveryJournal; "
              "store=Authority(Path(sys.argv[1]),Path('../manifest.json').read_bytes(),[1,2],None); "
              "RecoveryJournal(Path(sys.argv[2])).begin(store,sys.argv[3]); os._exit(17)")
        child=subprocess.run([sys.executable,"-c",code,str(self.store.path),str(path),
                              self.requests[0][0]],cwd=Path(__file__).resolve().parent,
                             capture_output=True,timeout=10)
        self.assertEqual(child.returncode,17,child.stderr.decode(errors="replace"))
        journal=RecoveryJournal(path)
        row=journal.latest(self.store)
        self.assertEqual(row["request"],self.requests[0][0])
        self.assertIsNone(row["status"])
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            recover_pending(self.store,self.api,journal=journal)
        self.assertEqual(self.api.ref_writes,0)

    def test_journal_admission_deadline_records_no_dispatch(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with patch("projection_recovery.time") as clock, \
             patch.object(self.store,"project",wraps=self.store.project) as project:
            clock.monotonic.side_effect=[0,0,0,2,2,2]
            report=recover_pending(self.store,self.api,limit=1,admission_seconds=1,journal=journal)
            project.assert_not_called()
        self.assertEqual(report["attempted"],0)
        self.assertTrue(report["admissionDeadlineReached"])
        self.assertTrue(report["continuationRequired"])
        self.assertIsNone(report["nextCursor"])
        row=journal.latest(self.store)
        self.assertEqual(row["status"],"not-dispatched-deadline")
        self.assertEqual(row["requires_reconciliation"],0)
        journal.check_ready(self.store)
        self.assertEqual(self.api.ref_writes,0)

    def test_journal_refuses_loss_of_previously_recorded_projection(self):
        import sqlite3
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with patch.object(self.store,"verify_publication",side_effect=OSError("readback unavailable")):
            report=recover_pending(self.store,self.api,limit=1,journal=journal)
        row=journal.latest(self.store)
        self.assertEqual(row["status"],"stopped-recorded-projection-unverified")
        self.assertEqual(row["head"],report["outcomes"][0]["recordedHead"])
        # Deliberately corrupt isolated state: the journal must not silently
        # reinterpret the previously recorded projection as pending.
        with sqlite3.connect(self.store.path) as db:
            db.execute("DELETE FROM projections WHERE request=?",(row["request"],))
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_PROJECTION_MISMATCH"):
            journal.reconcile(self.store,self.api,operator_quiesced=True)
        self.assertIsNone(journal.latest(self.store)["reconciliation_status"])
        self.assertEqual(self.api.ref_writes,1)

    def test_journal_pending_interruption_and_binding_refusals(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        journal=RecoveryJournal(path)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_UNAVAILABLE"):
            recover_pending(self.store,self.api,journal=journal)
        self.assertFalse(path.exists())
        initialize_journal(path,self.store)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_ALREADY_EXISTS"):
            initialize_journal(path,self.store)
        first=self.requests[0][0]
        attempt=journal.begin(self.store,first)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            journal.begin(self.store,self.requests[1][0])
        other_path=Path(self.tmp.name)/"other.db"
        initialize(other_path,MANIFEST,[1,2])
        other=Authority(other_path,MANIFEST,[1,2],self.api,lambda:1000000)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_BINDING_MISMATCH"):
            journal.history(other)
        observed=journal.reconcile(self.store,self.api,operator_quiesced=True)
        self.assertEqual(observed["attemptId"],attempt)
        self.assertEqual(observed["status"],"observed-pending-projection")
        self.assertIsNone(observed["head"])
        self.assertEqual(self.api.ref_writes,0)
        self.assertEqual(self.store.pending_projections(),[x[0] for x in self.requests])
        journal.check_ready(self.store)

    def test_journal_unavailable_outcome_stops_and_persists(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with patch.object(self.store,"project",side_effect=OSError("private failure")) as project:
            report=recover_pending(self.store,self.api,limit=2,journal=journal)
        self.assertEqual(project.call_count,1)
        self.assertEqual(report["status"],"stopped")
        self.assertEqual(report["outcomes"][0]["status"],"deferred-unavailable")
        self.assertTrue(report["outcomes"][0]["reconciliationRequired"])
        row=journal.latest(self.store)
        self.assertEqual(row["status"],"deferred-unavailable")
        self.assertEqual(row["requires_reconciliation"],1)
        self.assertNotIn("private failure",str(row))
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            recover_pending(self.store,self.api,journal=journal)
        self.assertEqual(self.api.ref_writes,0)

    def test_scheduled_recovery_resumes_conflict_after_lost_response_and_wraps(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        first,second=self.requests
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        rogue=pub.publish(self.api,self.base,first[3],MANIFEST)
        # Discard the response; a fresh caller has no in-memory cursor.
        recover_next(self.store,self.api,limit=1,journal=RecoveryJournal(path))
        journal=RecoveryJournal(path)
        self.assertEqual(journal.latest(self.store)["status"],"deferred-conflict")
        next_page=recover_next(self.store,self.api,limit=1,journal=journal)
        self.assertEqual(next_page["schedulerMode"],"durable-journal-tail")
        self.assertEqual(next_page["journalCursor"],first[0])
        self.assertFalse(next_page["journalCursorInclusive"])
        self.assertEqual(next_page["outcomes"][0]["requestId"],second[0])
        self.assertEqual(next_page["verified"],1)
        self.assertFalse(next_page["wrapped"])
        wrapped=recover_next(self.store,self.api,limit=1,journal=RecoveryJournal(path))
        self.assertTrue(wrapped["wrapped"])
        self.assertEqual(wrapped["journalCursor"],second[0])
        self.assertEqual(wrapped["outcomes"][0]["requestId"],first[0])
        self.assertEqual(wrapped["deferred"],1)
        self.assertEqual(self.api.ref_writes,2)
        self.assertEqual(self.api.get("git/ref/heads/"+rogue["branch"])["object"]["sha"],rogue["commit"])

    def test_scheduled_recovery_deadline_does_not_skip_undispatched_request(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with patch("projection_recovery.time") as clock, \
             patch.object(self.store,"project",wraps=self.store.project) as project:
            # started, cursor budget, per-request admission, attempt start,
            # post-journal admission, elapsed, report elapsed.
            clock.monotonic.side_effect=[0,0,0,0,2,2,2]
            report=recover_next(self.store,self.api,limit=1,admission_seconds=1,journal=journal)
            project.assert_not_called()
        self.assertTrue(report["admissionDeadlineReached"])
        self.assertEqual(report["attempted"],0)
        self.assertEqual(journal.latest(self.store)["status"],"not-dispatched-deadline")
        next_page=recover_next(self.store,self.api,limit=1,journal=RecoveryJournal(path))
        self.assertTrue(next_page["journalCursorInclusive"])
        self.assertEqual(next_page["outcomes"][0]["requestId"],self.requests[0][0])
        self.assertEqual(next_page["verified"],1)

    def test_scheduled_recovery_resumes_reconciled_pending_request(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        request=self.requests[0][0]
        journal.begin(self.store,request)
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECONCILIATION_REQUIRED"):
            recover_next(self.store,self.api,journal=journal)
        journal.reconcile(self.store,self.api,operator_quiesced=True)
        page=recover_next(self.store,self.api,limit=1,journal=RecoveryJournal(path))
        self.assertTrue(page["journalCursorInclusive"])
        self.assertEqual(page["outcomes"][0]["requestId"],request)
        self.assertEqual(self.api.ref_writes,1)

    def test_scheduled_recovery_refuses_tail_receipt_or_projection_loss(self):
        import sqlite3
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        recover_next(self.store,self.api,limit=1,journal=journal)
        row=journal.latest(self.store)
        with sqlite3.connect(path) as db:
            db.execute("UPDATE attempts SET receipt_digest=? WHERE id=?",("f"*64,row["id"]))
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_RECEIPT_MISMATCH"):
            recover_next(self.store,self.api,journal=journal)
        with sqlite3.connect(path) as db:
            db.execute("UPDATE attempts SET receipt_digest=? WHERE id=?",(row["receipt_digest"],row["id"]))
        with sqlite3.connect(self.store.path) as db:
            db.execute("DELETE FROM projections WHERE request=?",(row["request"],))
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_PROJECTION_MISMATCH"):
            recover_next(self.store,self.api,journal=journal)
        self.assertEqual(self.api.ref_writes,1)

    def test_scheduled_recovery_wrap_budget_preserves_continuation(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        recover_next(self.store,self.api,limit=2,journal=journal)
        with patch("projection_recovery.time") as clock, \
             patch("projection_recovery.pending_page",wraps=pending_page) as inventory:
            clock.monotonic.side_effect=[0,0,2,2]
            report=recover_next(self.store,self.api,limit=1,admission_seconds=1,journal=journal)
            self.assertEqual(inventory.call_count,1)
        self.assertTrue(report["admissionDeadlineReached"])
        self.assertTrue(report["continuationRequired"])
        self.assertFalse(report["pageExhausted"])
        self.assertFalse(report["wrapped"])
        next_page=recover_next(self.store,self.api,limit=1,journal=journal)
        self.assertTrue(next_page["wrapped"])
        self.assertTrue(next_page["pageExhausted"])
        self.assertEqual(next_page["attempted"],0)
        self.assertEqual(self.api.ref_writes,2)

    def test_journal_diagnostics_distinguish_retries_reconciliation_and_dispatch(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        first,second=self.requests
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        # Exact deterministic durations isolate the arithmetic from runner speed.
        attempt=journal.begin(self.store,first[0])
        journal.finish(self.store,attempt,{"requestId":first[0],"status":"deferred-conflict",
                       "code":"UNRECORDED_PROJECTION_REF","elapsedMs":10})
        attempt=journal.begin(self.store,second[0])
        journal.finish(self.store,attempt,{"requestId":second[0],"status":"not-dispatched-deadline",
                       "elapsedMs":999})
        journal.begin(self.store,second[0])
        journal.reconcile(self.store,self.api,operator_quiesced=True)
        attempt=journal.begin(self.store,second[0])
        projection=self.store.project(second[0],self.api)
        verify_recorded_projection(self.store,self.api,second[0])
        journal.finish(self.store,attempt,{"requestId":second[0],"status":"verified-projected",
                       "head":projection["git"]["commit"],"elapsedMs":30})
        journal.begin(self.store,first[0])
        writes=self.api.ref_writes
        before=path.read_bytes()
        with patch.object(self.store,"project",side_effect=AssertionError("read-only")):
            report=journal.diagnostics(self.store,limit=5)
        self.assertEqual(path.read_bytes(),before)
        self.assertEqual(self.api.ref_writes,writes)
        self.assertEqual(report["pageRecords"],5)
        self.assertEqual(report["distinctRequestsInPage"],2)
        self.assertEqual(report["repeatedRequestRecordsInPage"],3)
        self.assertEqual(report["knownDispatched"],2)
        self.assertEqual(report["notDispatched"],1)
        self.assertEqual(report["dispatchUnknown"],2)
        self.assertEqual(report["withoutOutcome"],2)
        self.assertEqual(report["unresolvedInPage"],1)
        self.assertEqual(report["reconciliations"]["observed-pending-projection"],1)
        self.assertEqual(report["distinctVerifiedRequestsInPage"],1)
        self.assertEqual(report["completedElapsed"],{"samples":2,"minMs":10,
                         "maxMs":30,"meanMs":20,"p50Ms":10,"p95Ms":30,"p99Ms":30})
        self.assertEqual(report["verifiedElapsed"]["samples"],1)
        self.assertIsNone(report["wallClockThroughput"])
        self.assertIsNone(report["nextCursor"])
        page1=journal.diagnostics(self.store,limit=2)
        self.assertEqual(page1["pageRecords"],2)
        self.assertEqual(page1["nextCursor"],2)
        self.assertEqual(page1["completedElapsed"]["samples"],1)
        page2=journal.diagnostics(self.store,after=page1["nextCursor"],limit=2)
        self.assertEqual(page2["distinctRequestsInPage"],1)
        self.assertEqual(page2["nextCursor"],4)
        self.assertEqual(page2["completedElapsed"]["p95Ms"],30)
        page3=journal.diagnostics(self.store,after=page2["nextCursor"],limit=2)
        self.assertEqual(page3["unresolvedInPage"],1)
        self.assertIsNone(page3["completedElapsed"]["p95Ms"])
        self.assertIsNone(page3["nextCursor"])

    def test_journal_diagnostics_reconciled_projection_not_a_timed_success(self):
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        with patch.object(self.store,"verify_publication",side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                recover_pending(self.store,self.api,limit=1,journal=journal)
        journal.reconcile(self.store,self.api,operator_quiesced=True)
        report=journal.diagnostics(self.store)
        self.assertEqual(report["reconciliations"]["verified-recorded-projection"],1)
        self.assertEqual(report["distinctVerifiedRequestsInPage"],1)
        self.assertEqual(report["dispatchUnknown"],1)
        self.assertEqual(report["unresolvedInPage"],0)
        self.assertEqual(report["verifiedElapsed"]["samples"],0)
        self.assertIsNone(report["verifiedElapsed"]["p99Ms"])

    def test_journal_diagnostics_empty_history_and_corrupt_evidence(self):
        import sqlite3
        from recovery_journal import RecoveryJournal,initialize_journal
        path=Path(self.tmp.name)/"recovery.db"
        initialize_journal(path,self.store)
        journal=RecoveryJournal(path)
        report=journal.diagnostics(self.store)
        self.assertEqual(report["pageRecords"],0)
        self.assertIsNone(report["completedElapsed"]["meanMs"])
        self.assertIsNone(report["nextCursor"])
        with self.assertRaisesRegex(Refused,"INVALID_RECOVERY_JOURNAL_PAGE"):
            journal.diagnostics(self.store,limit=101)
        request=self.requests[0][0]
        attempt=journal.begin(self.store,request)
        journal.finish(self.store,attempt,{"requestId":request,"status":"deferred-conflict",
                       "code":"UNRECORDED_PROJECTION_REF","elapsedMs":10})
        for column,value in (("elapsed_ms",-1),("status","unknown"),
                             ("requires_reconciliation",1),("head","a"*40),
                             ("code","UNKNOWN_CONFLICT")):
            with self.subTest(column=column):
                with sqlite3.connect(path) as db:
                    old=db.execute("SELECT "+column+" FROM outcomes").fetchone()[0]
                    db.execute("UPDATE outcomes SET "+column+"=?",(value,))
                with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_STATE_CORRUPT"):
                    journal.diagnostics(self.store)
                with sqlite3.connect(path) as db:
                    db.execute("UPDATE outcomes SET "+column+"=?",(old,))
        with sqlite3.connect(path) as db:
            db.execute("INSERT INTO reconciliations VALUES (?,?,?,?)",
                       (attempt,"observed-pending-projection",None,1000000))
        with self.assertRaisesRegex(Refused,"RECOVERY_JOURNAL_STATE_CORRUPT"):
            journal.diagnostics(self.store)
        self.assertEqual(self.api.ref_writes,0)

    def test_bounded_projection_final_ref_timeout_preserves_exact_intent_for_retry(self):
        import time
        from authority_projection_api import ProjectionAPI
        from authority_remote import run_observation
        request,asset,revision,_=self.requests[0]
        branch="arctic-leap/candidate/"+asset+"/"+revision
        api=ProjectionAPI("wvsever/IceCrisis","a"*30)
        worker=Path(self.tmp.name)/"sleeping-observation.py"
        worker.write_text("import sys,time\nsys.stdin.buffer.read()\ntime.sleep(30)\n")
        # Only the final ref check inside the writer stalls. Other operations
        # use actual isolated Git, including a committed immutable intent.
        reads=0
        def observe(payload,timeout):
            nonlocal reads
            reads+=1
            if reads==4:
                return run_observation(payload,timeout)
            try:
                head=self.api.get("git/ref/"+payload["ref"].removeprefix("refs/"))["object"]["sha"]
            except ValueError:
                return {"status":"not-found"}
            return {"status":"ok","sha":head}
        def create(payload,timeout,worker):
            body={k:payload[k] for k in ("ref","sha")}
            self.api.call("POST","git/refs",body)
            return {"status":"created",**body}
        def objects(repo,credential,method,path,body=None,*,allow_write=False):
            self.assertTrue(allow_write)
            return self.api.get(path) if method=="GET" else self.api.call(method,path,body)
        with patch("authority_projection_api.object_call",side_effect=objects), \
             patch("authority_projection_api.run_observation",side_effect=observe), \
             patch("authority_projection_api.run_worker",side_effect=create) as creation, \
             patch("authority_remote.WORKER",worker), \
             patch("authority_projection_api.REF_DEADLINE_SECONDS",0.2):
            started=time.monotonic()
            with self.assertRaisesRegex(Refused,"REMOTE_REF_UNAVAILABLE"):
                self.store.project(request,api)
            elapsed=time.monotonic()-started
            self.assertGreaterEqual(elapsed,0.18)
            self.assertEqual(reads,4)
            self.assertIsNone(self.store.projection(request))
            intent=self.store.projection_intent(request)
            self.assertEqual(intent["commit"],self.api.get("git/ref/heads/"+branch)["object"]["sha"])
            metrics=self.store.telemetry()["writerDiagnostics"]["metrics"]["projectionRefCheckUnderWriter"]
            self.assertEqual(metrics["count"],1)
            self.assertEqual(metrics["failed"],1)
            self.assertLess(metrics["maxMs"],5000)
            print("Isolated bounded projection final-ref refusal: %d ms" % metrics["maxMs"])
            result=self.store.project(request,api)
            self.assertEqual(result["git"]["commit"],intent["commit"])
            creation.assert_called_once()
        self.assertEqual(self.api.ref_writes,1)

    def test_bounded_projection_ambiguous_create_recovers_only_exact_ref(self):
        from authority_projection_api import ProjectionAPI
        request,asset,revision,_=self.requests[0]
        api=ProjectionAPI("wvsever/IceCrisis","a"*30)
        def observe(payload,timeout):
            try:
                head=self.api.get("git/ref/"+payload["ref"].removeprefix("refs/"))["object"]["sha"]
            except ValueError:
                return {"status":"not-found"}
            return {"status":"ok","sha":head}
        def create(payload,timeout,worker):
            self.api.call("POST","git/refs",{k:payload[k] for k in ("ref","sha")})
            return {"status":"unavailable"}
        def objects(repo,credential,method,path,body=None,*,allow_write=False):
            self.assertTrue(allow_write)
            return self.api.get(path) if method=="GET" else self.api.call(method,path,body)
        with patch("authority_projection_api.object_call",side_effect=objects), \
             patch("authority_projection_api.run_observation",side_effect=observe), \
             patch("authority_projection_api.run_worker",side_effect=create) as creation:
            report=recover_pending(self.store,api,limit=1)
            self.assertEqual(report["verified"],1)
            self.assertEqual(self.store.projection_intent(request)["commit"],report["outcomes"][0]["head"])
            creation.assert_called_once()
        self.assertEqual(self.api.ref_writes,1)

    def test_invalid_cursor_and_limits_fail_without_writes(self):
        for kwargs in ({"after":"f"*32},{"after":"bad"},{"limit":51},{"limit":0}):
            with self.assertRaises(Refused):
                pending_page(self.store,**kwargs)
        self.assertEqual(self.api.ref_writes,0)

if __name__=="__main__":
    unittest.main()
