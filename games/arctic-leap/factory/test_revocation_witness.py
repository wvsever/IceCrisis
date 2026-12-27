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

if __name__ == "__main__":
    unittest.main()
