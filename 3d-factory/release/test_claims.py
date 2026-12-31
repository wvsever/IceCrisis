import base64
import hashlib
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

import claims as c

ASSET = "iceberg"
SECRET = b"a"*32
OTHER = b"b"*32
REQ = lambda n: format(n, "032x")

class FakeAPI:
    """Models GitHub's immutable objects and atomic non-force ref updates."""
    def __init__(self):
        self.actor = 1
        self.now = 1000
        self.blobs, self.trees, self.commits, self.refs = {}, {}, {}, {}
        self.lock = threading.Lock()
        self.barrier = None
        self.lose = False

    def trusted_identity(self):
        return self.actor, self.now

    def get(self, path):
        with self.lock:
            if path.startswith("git/ref/"):
                ref = path.replace("git/ref/", "refs/", 1)
                if ref not in self.refs:
                    raise ValueError("HTTP 404")
                return {"object": {"sha": self.refs[ref]}}
            oid = path.split("/")[-1]
            if path.startswith("git/commits/"):
                return self.commits[oid]
            if path.startswith("git/trees/"):
                return {"tree": self.trees[oid], "truncated": False}
            if path.startswith("git/blobs/"):
                b = self.blobs[oid]
                return {"encoding":"base64","content":base64.b64encode(b).decode(),"sha":oid,"size":len(b)}
            raise AssertionError(path)

    def call(self, method, path, body):
        if path == "git/refs" and self.barrier:
            self.barrier.wait(timeout=5)
        with self.lock:
            if path == "git/blobs":
                raw = body["content"].encode()
                oid = c.git_blob_sha(raw)
                self.blobs[oid] = raw
                return {"sha":oid}
            if path == "git/trees":
                entries = [dict(e, size=len(self.blobs[e["sha"]])) for e in body["tree"]]
                oid = hashlib.sha1(c.canonical(entries)).hexdigest()
                self.trees[oid] = entries
                return {"sha":oid}
            if path == "git/commits":
                oid = hashlib.sha1(c.canonical(body)).hexdigest()
                self.commits[oid] = {"sha":oid,"tree":{"sha":body["tree"]},
                                     "parents":[{"sha":p} for p in body["parents"]]}
                return {"sha":oid}
            if path == "git/refs":
                ref = body["ref"]
                if ref in self.refs:
                    raise ValueError("Ref exists")
            elif path.startswith("git/refs/heads/"):
                assert method == "PATCH" and body["force"] is False
                ref = path.replace("git/refs/", "refs/", 1)
                if self.commits[body["sha"]]["parents"] != [{"sha": self.refs[ref]}]:
                    raise ValueError("Non-fast-forward")
            else:
                raise AssertionError(path)
            self.refs[ref] = body["sha"]
            if self.lose:
                self.lose = False
                raise ValueError("Lost response")
            return {}

class LeaseTests(unittest.TestCase):
    def setUp(self):
        self.api = FakeAPI()
        self.store = c.LeaseStore(self.api, {ASSET: {}}, {1,2})

    def claim(self, secret=SECRET, request=1):
        return self.store.change(ASSET, "claim", secret, REQ(request), ttl=120)

    def test_exclusive_and_idempotent(self):
        self.api.lose = True
        first = self.claim()
        self.assertEqual(self.claim(), first)
        self.assertEqual(first["status"], "active")
        with self.assertRaisesRegex(ValueError, "already"):
            self.claim(OTHER, 2)
        self.assertEqual(self.store.assert_fence(ASSET, first["fence"], SECRET), first)

    def test_expiry_recovery_and_stale_fence(self):
        first = self.claim()
        self.api.now = 1120
        self.assertEqual(self.store.discover()[0]["status"], "expired")
        with self.assertRaisesRegex(ValueError, "fresh capability"):
            self.claim(SECRET, 2)
        self.api.actor = 2
        second = self.claim(OTHER, 3)
        self.assertNotEqual(first["fence"], second["fence"])
        with self.assertRaisesRegex(ValueError, "Stale"):
            self.store.assert_fence(ASSET, first["fence"], SECRET)

    def test_renew_release_and_lost_response(self):
        first = self.claim()
        self.api.now = 1050
        self.api.lose = True
        renewed = self.store.change(ASSET, "renew", SECRET, REQ(2), 120, first["fence"])
        self.assertEqual(self.store.change(ASSET, "renew", SECRET, REQ(2), 120, first["fence"]), renewed)
        self.assertEqual(renewed["claim"]["expiresAt"], 1170)
        with self.assertRaisesRegex(ValueError, "Stale"):
            self.store.change(ASSET, "release", SECRET, REQ(3), expected_head=first["fence"])
        with self.assertRaisesRegex(ValueError, "capability"):
            self.store.change(ASSET, "release", OTHER, REQ(3), expected_head=renewed["fence"])
        released = self.store.change(ASSET, "release", SECRET, REQ(3), expected_head=renewed["fence"])
        self.assertEqual(released["status"], "released")
        self.assertEqual(self.claim(OTHER, 4)["status"], "active")

    def test_concurrent_initial_claims_only_one_wins(self):
        self.api.barrier = threading.Barrier(2)
        def run(secret, req):
            try:
                return self.claim(secret, req)
            except ValueError as exc:
                return str(exc)
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = [pool.submit(run, SECRET, 1), pool.submit(run, OTHER, 2)]
            results = [f.result(timeout=10) for f in outcomes]
        self.assertEqual(sum(isinstance(x, dict) for x in results), 1)
        self.assertTrue(any("contention" in x for x in results if isinstance(x,str)))

    def test_unauthorized_and_corrupt_state(self):
        self.api.actor = 9
        with self.assertRaisesRegex(ValueError, "Unauthorized"):
            self.claim()
        self.assertFalse(self.api.refs)
        self.api.actor = 1
        first = self.claim()
        self.api.commits[first["fence"]]["parents"] = [{"sha":"0"*40}]
        with self.assertRaisesRegex(ValueError, "parent mismatch"):
            self.store.discover()

    def test_replay_different_operation_rejected(self):
        first = self.claim()
        with self.assertRaisesRegex(ValueError, "replay"):
            self.store.change(ASSET, "renew", SECRET, REQ(1), expected_head=first["fence"])

if __name__ == "__main__":
    unittest.main()
