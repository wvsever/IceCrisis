import tempfile
import threading
import unittest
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
        with patch.object(a,"lookup"),patch.object(a,"read_remote",return_value=MANIFEST),patch.object(a,"check_dependencies",side_effect=validate):
            return self.store.submit(1,"iceberg",request,self.cap,fence,MAIN,fixture())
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
    def test_transaction_rolls_back_on_interruption(self):
        self.claim()
        with patch.object(self.store,"record",side_effect=RuntimeError("interrupted")):
            with self.assertRaisesRegex(RuntimeError,"interrupted"):
                self.submit()
        self.assertEqual(self.submit()["status"],"authority-committed")

if __name__=="__main__":
    unittest.main()
