"""Real isolated Git recovery integration; synthetic fixtures only."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from authority import Authority,Refused,initialize
import publish_candidate as pub
from projection_recovery import recover_pending,pending_page,verify_recorded_projection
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

    def test_invalid_cursor_and_limits_fail_without_writes(self):
        for kwargs in ({"after":"f"*32},{"after":"bad"},{"limit":51},{"limit":0}):
            with self.assertRaises(Refused):
                pending_page(self.store,**kwargs)
        self.assertEqual(self.api.ref_writes,0)

if __name__=="__main__":
    unittest.main()
