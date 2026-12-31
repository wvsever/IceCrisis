"""Synthetic independent revoker and witness keys; no production enrollment."""
import base64
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import acceptance_revocation as rev
import revocation_witness as witness
import verify_acceptance as v


class WitnessTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.rev_key, rev_public = self.key("revoker")
        self.witness_key, witness_public = self.key("witness")
        self.acceptance = v.canonical({"version":2,"repository":v.REPO,
            "producerIds":[1],"revalidatorIds":[5],"gates":{
                g:{"reviewerIds":[i],"criteriaSHA256":"a"*64,"requiredEvidence":["qa.json"]}
                for i,g in enumerate(v.GATES,2)}})
        self.revocation = v.canonical({"version":1,"repository":v.REPO,"epoch":"e"*64,
            "acceptancePolicySHA256":v.sha(self.acceptance),
            "revokers":[{"actorId":6,"publicKey":rev_public}]})
        self.policy = {"version":1,"repository":v.REPO,"epoch":"e"*64,
            "revocationPolicySHA256":v.sha(self.revocation),
            "acceptancePolicySHA256":v.sha(self.acceptance),
            "actorId":7,"publicKey":witness_public}
        self.witness_raw = v.canonical(self.policy)
        self.prior = rev.checkpoint(0,rev.genesis(self.revocation))
        self.challenge = "a"*64
        self.started = 1000000
        self.observed = 1001000

    def key(self, name):
        key = self.root/(name+".pem")
        subprocess.run(["openssl","genpkey","-algorithm","ED25519","-out",str(key)],
                       check=True,capture_output=True,timeout=5)
        public = subprocess.check_output(["openssl","pkey","-in",str(key),
                       "-pubout","-outform","DER"],timeout=5)
        self.assertEqual(public[:12],rev.ED25519_SPKI)
        return key,base64.b64encode(public[12:]).decode()

    def sign(self, key, payload):
        path = self.root/"payload"
        path.write_bytes(v.canonical(payload))
        sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(key),
                                      "-rawin","-in",str(path)],timeout=5)
        return {"payload":payload,"signature":base64.b64encode(sig).decode()}

    def record(self, **overrides):
        payload = {"version":1,"kind":"arctic-leap-acceptance-revocation",
            "repository":v.REPO,"epoch":"e"*64,"policySHA256":v.sha(self.revocation),
            "sequence":1,"previousSHA256":rev.genesis(self.revocation),"actorId":6,
            "archiveSHA256":"b"*64,"acceptanceBindingSHA256":"c"*64,
            "reason":"evidence-corrupt","findingSHA256":"d"*64}
        payload.update(overrides)
        return self.sign(self.rev_key,payload)

    def head(self, records):
        return rev.checkpoint(len(records),v.sha(v.canonical(records[-1]))
                              if records else rev.genesis(self.revocation))

    def receipt(self, records, **overrides):
        payload = {"version":1,"kind":"arctic-leap-revocation-head-witness",
            "repository":v.REPO,"epoch":"e"*64,"witnessPolicySHA256":v.sha(self.witness_raw),
            "revocationPolicySHA256":v.sha(self.revocation),
            "acceptancePolicySHA256":v.sha(self.acceptance),"actorId":7,
            "challenge":self.challenge,"challengeStartedAtMs":self.started,
            "issuedAtMs":self.started+500,"priorCheckpoint":self.prior,
            "checkpoint":self.head(records)}
        payload.update(overrides)
        return v.canonical(self.sign(self.witness_key,payload))

    def check(self, records, receipt=None, **overrides):
        args = {"receipt_raw":self.receipt(records) if receipt is None else receipt,
                "witness_raw":self.witness_raw,
                "expected_witness_digest":v.sha(self.witness_raw),
                "prior_checkpoint":self.prior,"challenge":self.challenge,
                "started_ms":self.started,"observed_ms":self.observed}
        args.update(overrides)
        return witness.verify_witnessed_chain(v.canonical(records),self.revocation,
                                              self.acceptance,**args)

    def test_signed_head_and_monotonic_extension(self):
        first = self.record()
        self.prior = self.head([first])
        second = self.record(sequence=2,previousSHA256=self.prior["digest"],
                             archiveSHA256="1"*64,acceptanceBindingSHA256="2"*64)
        report = self.check([first,second])
        self.assertEqual(report["checkpoint"],self.head([first,second]))
        self.assertTrue(report["witnessReceiptAuthenticated"])
        self.assertTrue(report["retainedCheckpointContinuityVerified"])
        self.assertFalse(report["latestCheckpointVerified"])
        self.assertFalse(report["currentAcceptanceVerified"])
        self.assertFalse(report["promotionAuthorized"])
        self.assertEqual(self.check([first])["checkpoint"],self.prior)

    def test_replay_time_and_signature(self):
        records = [self.record()]
        receipt = self.receipt(records)
        with self.assertRaisesRegex(ValueError,"receipt binding"):
            self.check(records,receipt,challenge="b"*64)
        with self.assertRaisesRegex(ValueError,"expired witness challenge"):
            self.check(records,receipt,observed_ms=self.started+60001)
        with self.assertRaisesRegex(ValueError,"timestamp outside"):
            self.check(records,self.receipt(records,issuedAtMs=self.started-1))
        with self.assertRaisesRegex(ValueError,"timestamp outside"):
            self.check(records,self.receipt(records,issuedAtMs=self.observed+1))
        altered = json.loads(receipt)
        altered["payload"]["issuedAtMs"] += 1
        with self.assertRaisesRegex(ValueError,"Invalid revocation signature"):
            self.check(records,v.canonical(altered))

    def test_rollback_and_valid_signed_fork(self):
        first = self.record()
        self.prior = self.head([first])
        with self.assertRaisesRegex(ValueError,"checkpoint rollback"):
            self.check([])
        fork = self.record(reason="review-invalid")
        with self.assertRaisesRegex(ValueError,"checkpoint prefix mismatch"):
            self.check([fork])
        second = self.record(sequence=2,previousSHA256=self.head([fork])["digest"],
                             archiveSHA256="1"*64,acceptanceBindingSHA256="2"*64)
        with self.assertRaisesRegex(ValueError,"checkpoint prefix mismatch"):
            self.check([fork,second])
        with self.assertRaisesRegex(ValueError,"checkpoint length mismatch"):
            self.check([first],self.receipt([first, self.record(sequence=2,
                previousSHA256=self.prior["digest"],archiveSHA256="1"*64,
                acceptanceBindingSHA256="2"*64)]))

    def test_policy_pin_and_disjoint_roles_and_keys(self):
        records = [self.record()]
        with self.assertRaisesRegex(ValueError,"Independent witness policy mismatch"):
            self.check(records,expected_witness_digest="0"*64)
        for actor in range(1,7):
            with self.subTest(actor=actor):
                raw = v.canonical(dict(self.policy,actorId=actor))
                with self.assertRaisesRegex(ValueError,"Witness identity overlaps"):
                    self.check(records,witness_raw=raw,expected_witness_digest=v.sha(raw))
        key = json.loads(self.revocation)["revokers"][0]["publicKey"]
        raw = v.canonical(dict(self.policy,publicKey=key))
        with self.assertRaisesRegex(ValueError,"Witness key overlaps"):
            self.check(records,witness_raw=raw,expected_witness_digest=v.sha(raw))
        raw = v.canonical(dict(self.policy,epoch="0"*64))
        with self.assertRaisesRegex(ValueError,"Witness policy binding mismatch"):
            self.check(records,witness_raw=raw,expected_witness_digest=v.sha(raw))

    def test_prior_checkpoint_and_policy_binding(self):
        records = [self.record()]
        receipt = self.receipt(records)
        with self.assertRaisesRegex(ValueError,"receipt binding"):
            self.check(records,receipt,prior_checkpoint=rev.checkpoint(0,"0"*64))
        self.prior = rev.checkpoint(0,"0"*64)
        with self.assertRaisesRegex(ValueError,"checkpoint prefix mismatch"):
            self.check(records)
        self.prior = rev.checkpoint(0,rev.genesis(self.revocation))
        with self.assertRaisesRegex(ValueError,"receipt binding"):
            self.check(records,self.receipt(records,revocationPolicySHA256="0"*64))
        with self.assertRaisesRegex(ValueError,"receipt binding"):
            self.check(records,self.receipt(records,acceptancePolicySHA256="0"*64))

    def provision_store(self):
        import revocation_checkpoint_store as durable
        path = self.root/"checkpoint.db"
        args = dict(witness_raw=self.witness_raw,expected_witness_digest=v.sha(self.witness_raw),
                    revocation_raw=self.revocation,acceptance_raw=self.acceptance)
        anchor = durable.initialize(path,initial_checkpoint=self.prior,**args)
        return path,args,anchor,durable.CheckpointStore(path,clock=lambda:self.observed,**args)

    def store_receipt(self, store, anchor, records):
        pending = store.issue(anchor)
        self.challenge = pending["challenge"]
        self.started = pending["startedAtMs"]
        self.prior = pending["priorCheckpoint"]
        self.observed = self.started+1000
        return pending,self.receipt(records)

    def test_durable_checkpoint_restart_and_same_head_replay(self):
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        restarted = durable.CheckpointStore(path,clock=lambda:self.observed,**args)
        self.assertEqual(restarted.issue(anchor),pending)
        report = restarted.consume(anchor,receipt,v.canonical([first]))
        new = report["retainedAnchor"]
        self.assertTrue(report["checkpointStateCommitted"])
        self.assertEqual(new["generation"],1)
        self.assertEqual(new["checkpoint"],self.head([first]))
        self.assertEqual(new["lastReceiptSHA256"],v.sha(receipt))
        self.assertFalse(report["promotionAuthorized"])
        with self.assertRaisesRegex(ValueError,"anchor mismatch"):
            store.consume(anchor,receipt,v.canonical([first]))
        with self.assertRaisesRegex(ValueError,"No outstanding"):
            store.consume(new,receipt,v.canonical([first]))
        # Same ledger head still consumes a unique challenge and advances the
        # retained generation, so restoring the prior DB cannot reenable it.
        self.observed += 1
        pending2,receipt2 = self.store_receipt(store,new,[first])
        self.assertNotEqual(pending2["challenge"],pending["challenge"])
        before = path.read_bytes()
        same = store.consume(new,receipt2,v.canonical([first]))["retainedAnchor"]
        self.assertEqual(same["checkpoint"],new["checkpoint"])
        self.assertEqual(same["generation"],2)
        restored = self.root/"restored.db"
        restored.write_bytes(before)
        restored_store = durable.CheckpointStore(restored,clock=lambda:self.observed,**args)
        with self.assertRaisesRegex(ValueError,"anchor mismatch"):
            restored_store.consume(same,receipt2,v.canonical([first]))

    def test_durable_expiry_and_interrupted_transaction(self):
        from unittest.mock import patch
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        self.observed = pending["startedAtMs"]+60001
        with self.assertRaisesRegex(ValueError,"expired witness challenge"):
            store.consume(anchor,receipt,v.canonical([first]))
        fresh,fresh_receipt = self.store_receipt(store,anchor,[first])
        self.assertNotEqual(fresh["challenge"],pending["challenge"])
        with self.assertRaisesRegex(ValueError,"receipt binding"):
            store.consume(anchor,receipt,v.canonical([first]))
        original = store._write
        def interrupted(db,state):
            original(db,state)
            raise RuntimeError("synthetic interrupted transaction")
        with patch.object(store,"_write",side_effect=interrupted):
            with self.assertRaisesRegex(RuntimeError,"interrupted"):
                store.consume(anchor,fresh_receipt,v.canonical([first]))
        restarted = durable.CheckpointStore(path,clock=lambda:self.observed,**args)
        self.assertEqual(restarted.issue(anchor),fresh)
        self.assertEqual(restarted.consume(anchor,fresh_receipt,v.canonical([first]))
                         ["retainedAnchor"]["generation"],1)

    def test_durable_concurrent_consumption_exactly_one_winner(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from unittest.mock import patch
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        _,receipt = self.store_receipt(store,anchor,[first])
        barrier = Barrier(2)
        original = durable.verify_witnessed_chain
        def verified(*a,**kw):
            result = original(*a,**kw)
            barrier.wait(timeout=10)
            return result
        def consume():
            local = durable.CheckpointStore(path,clock=lambda:self.observed,**args)
            try:
                return local.consume(anchor,receipt,v.canonical([first]))
            except ValueError as exc:
                return str(exc)
        with patch.object(durable,"verify_witnessed_chain",side_effect=verified):
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _:consume(),range(2)))
        winners = [r for r in results if isinstance(r,dict)]
        self.assertEqual(len(winners),1)
        self.assertIn("Independent checkpoint store anchor mismatch",results)
        self.assertEqual(winners[0]["retainedAnchor"]["generation"],1)

    def test_durable_expiry_at_commit_and_policy_anchor_refusal(self):
        from unittest.mock import patch
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        original = durable.verify_witnessed_chain
        def slow(*a,**kw):
            result = original(*a,**kw)
            self.observed = pending["startedAtMs"]+60001
            return result
        with patch.object(durable,"verify_witnessed_chain",side_effect=slow):
            with self.assertRaisesRegex(ValueError,"expired before commit"):
                store.consume(anchor,receipt,v.canonical([first]))
        with self.assertRaises(FileExistsError):
            durable.initialize(path,initial_checkpoint=self.prior,**args)
        wrong = dict(anchor,storeId="0"*64)
        with self.assertRaisesRegex(ValueError,"anchor mismatch"):
            store.issue(wrong)
        self.observed = pending["startedAtMs"]-1
        with self.assertRaisesRegex(ValueError,"clock rollback"):
            store.issue(anchor)
        self.observed = pending["startedAtMs"]+60001
        self.assertNotEqual(store.issue(anchor)["challenge"],pending["challenge"])

    def test_recover_committed_transition_after_lost_response(self):
        import sqlite3
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        observed = self.observed
        ledger = v.canonical([first])
        expected = store.consume(anchor,receipt,ledger)["retainedAnchor"]
        # Simulate lost response and a restart after the challenge expires.
        self.observed += 120000
        restarted = durable.CheckpointStore(path,clock=lambda:self.observed,**args)
        before = path.read_bytes()
        recovered = restarted.recover(anchor,retained_challenge=pending,receipt_raw=receipt,
                                      ledger_raw=ledger,observed_ms=observed)
        self.assertEqual(recovered["retainedAnchor"],expected)
        self.assertTrue(recovered["recoveredTransition"])
        self.assertFalse(recovered["latestCheckpointVerified"])
        self.assertFalse(recovered["promotionAuthorized"])
        self.assertEqual(path.read_bytes(),before)
        with sqlite3.connect(path) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM transitions").fetchone()[0],1)
        with self.assertRaisesRegex(ValueError,"anchor mismatch"):
            restarted.issue(anchor)
        fresh,receipt2 = self.store_receipt(restarted,expected,[first])
        second = restarted.consume(expected,receipt2,ledger)["retainedAnchor"]
        self.assertEqual(second["checkpoint"],expected["checkpoint"])
        self.assertEqual(second["generation"],2)
        with self.assertRaisesRegex(ValueError,"exactly one"):
            restarted.recover(anchor,retained_challenge=pending,receipt_raw=receipt,
                              ledger_raw=ledger,observed_ms=observed)
        self.assertEqual(restarted.recover(expected,retained_challenge=fresh,
                         receipt_raw=receipt2,ledger_raw=ledger,observed_ms=self.observed)
                         ["retainedAnchor"],second)
        with sqlite3.connect(path) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM transitions").fetchone()[0],2)

    def test_recovery_requires_independent_evidence_and_rejects_tampering(self):
        import sqlite3
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        ledger = v.canonical([first])
        store.consume(anchor,receipt,ledger)
        kw = dict(retained_challenge=pending,receipt_raw=receipt,ledger_raw=ledger,
                  observed_ms=self.observed)
        for override,reason in (
            ({"retained_challenge":dict(pending,challenge="0"*64)},"challenge mismatch"),
            ({"receipt_raw":receipt+b" "},"evidence mismatch"),
            ({"ledger_raw":b"[]"},"evidence mismatch"),
            ({"observed_ms":self.observed+1},"time mismatch"),
            ({"observed_ms":pending["startedAtMs"]},"timestamp outside")):
            with self.subTest(override=override):
                with self.assertRaisesRegex(ValueError,reason):
                    store.recover(anchor,**dict(kw,**override))
        with sqlite3.connect(path) as db:
            raw = db.execute("SELECT metadata FROM transitions").fetchone()[0]
            modified = json.loads(raw)
            modified["priorAnchor"]["storeId"] = "0"*64
            db.execute("UPDATE transitions SET metadata=?", (v.canonical(modified),))
        with self.assertRaisesRegex(ValueError,"transition anchor mismatch"):
            store.recover(anchor,**kw)
        with sqlite3.connect(path) as db:
            db.execute("DELETE FROM transitions")
        with self.assertRaisesRegex(ValueError,"Missing or invalid"):
            store.recover(anchor,**kw)

    def test_transition_retention_atomic_with_state_and_recovery_reread(self):
        from unittest.mock import patch
        import sqlite3
        import revocation_checkpoint_store as durable
        path,args,anchor,store = self.provision_store()
        first = self.record()
        pending,receipt = self.store_receipt(store,anchor,[first])
        ledger = v.canonical([first])
        kw = dict(retained_challenge=pending,receipt_raw=receipt,ledger_raw=ledger,
                  observed_ms=self.observed)
        original = store._write
        def interrupted(db,state):
            original(db,state)
            raise RuntimeError("interrupted after transition insert")
        with patch.object(store,"_write",side_effect=interrupted):
            with self.assertRaisesRegex(RuntimeError,"interrupted"):
                store.consume(anchor,receipt,ledger)
        with sqlite3.connect(path) as db:
            self.assertIsNone(db.execute("SELECT 1 FROM sqlite_master WHERE name='transitions'").fetchone())
        with self.assertRaisesRegex(ValueError,"exactly one"):
            store.recover(anchor,**kw)
        store.consume(anchor,receipt,ledger)
        original_verify = durable.verify_witnessed_chain
        def mutate(*a,**k):
            report = original_verify(*a,**k)
            with sqlite3.connect(path) as db:
                db.execute("UPDATE transitions SET receipt=?", (b"tampered",))
            return report
        with patch.object(durable,"verify_witnessed_chain",side_effect=mutate):
            with self.assertRaisesRegex(ValueError,"changed during recovery"):
                store.recover(anchor,**kw)

if __name__ == "__main__":
    unittest.main()
