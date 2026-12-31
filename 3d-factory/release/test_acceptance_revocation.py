"""Synthetic ephemeral Ed25519 keys only; no production identity enrollment."""
import base64
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import acceptance_revocation as r
import verify_acceptance as v


class RevocationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.key = self.root / "private.pem"
        subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519",
                        "-out", str(self.key)], check=True, capture_output=True, timeout=5)
        public = subprocess.check_output(["openssl", "pkey", "-in", str(self.key),
                     "-pubout", "-outform", "DER"], timeout=5)
        self.assertEqual(public[:12], r.ED25519_SPKI)
        self.acceptance = v.canonical({"version":2,"repository":v.REPO,
            "producerIds":[1],"revalidatorIds":[5],"gates":{
                g:{"reviewerIds":[i],"criteriaSHA256":"a"*64,"requiredEvidence":["qa.json"]}
                for i,g in enumerate(v.GATES,2)}})
        self.policy = {"version":1,"repository":v.REPO,"epoch":"e"*64,
            "acceptancePolicySHA256":v.sha(self.acceptance),
            "revokers":[{"actorId":6,"publicKey":base64.b64encode(public[12:]).decode()}]}
        self.raw = v.canonical(self.policy)
        self.binding = {"policySHA256":v.sha(self.acceptance),"gate":"structural"}
        self.archive = "b"*64

    def payload(self, **changes):
        p = {"version":1,"kind":"arctic-leap-acceptance-revocation","repository":v.REPO,
            "epoch":self.policy["epoch"],"policySHA256":v.sha(self.raw),
            "sequence":1,"previousSHA256":r.genesis(self.raw),"actorId":6,
            "archiveSHA256":self.archive,"acceptanceBindingSHA256":v.sha(v.canonical(self.binding)),
            "reason":"evidence-corrupt","findingSHA256":"f"*64}
        p.update(changes)
        return p

    def sign(self, payload):
        path = self.root / "payload"
        path.write_bytes(v.canonical(payload))
        sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(self.key),
                                      "-rawin","-in",str(path)], timeout=5)
        return {"payload":payload,"signature":base64.b64encode(sig).decode()}

    def check(self, records, trusted=None):
        if trusted is None:
            trusted = r.checkpoint(len(records),v.sha(v.canonical(records[-1]))
                                   if records else r.genesis(self.raw))
        return r.verify_chain(v.canonical(records),self.raw,self.acceptance,trusted)

    def test_signed_revocation_and_checkpoint(self):
        first = self.sign(self.payload())
        second = self.sign(self.payload(sequence=2,previousSHA256=v.sha(v.canonical(first)),
                                        archiveSHA256="c"*64,acceptanceBindingSHA256="d"*64))
        self.assertEqual(self.check([first,second]),[first,second])
        trusted = r.checkpoint(2,v.sha(v.canonical(second)))
        with self.assertRaisesRegex(ValueError,"checkpoint length"):
            self.check([first],trusted)
        with self.assertRaisesRegex(ValueError,"checkpoint digest"):
            self.check([first,second],r.checkpoint(2,"0"*64))

    def test_tampering_and_replay(self):
        record = self.sign(self.payload())
        record["payload"]["reason"] = "policy-invalid"
        with self.assertRaisesRegex(ValueError,"Invalid revocation signature"):
            self.check([record])
        first = self.sign(self.payload())
        with self.assertRaisesRegex(ValueError,"chain or policy"):
            self.check([first,first])
        duplicate = self.sign(self.payload(sequence=2,previousSHA256=v.sha(v.canonical(first))))
        with self.assertRaisesRegex(ValueError,"Duplicate revocation target"):
            self.check([first,duplicate])
        rearchive = self.sign(self.payload(sequence=2,previousSHA256=v.sha(v.canonical(first)),
                                           archiveSHA256="c"*64))
        with self.assertRaisesRegex(ValueError,"Duplicate revocation target"):
            self.check([first,rearchive])

    def test_role_separation_and_policy_binding(self):
        for uid in (1,2,3,4,5):
            self.policy["revokers"][0]["actorId"] = uid
            with self.assertRaisesRegex(ValueError,"overlaps"):
                r.policy_keys(v.canonical(self.policy),self.acceptance)
        with self.assertRaisesRegex(ValueError,"Unauthorized revoker"):
            self.check([self.sign(self.payload(actorId=7))])
        with self.assertRaisesRegex(ValueError,"chain or policy"):
            self.check([self.sign(self.payload(epoch="0"*64))])

    def test_independent_checkpoint_required(self):
        with self.assertRaisesRegex(ValueError,"Independent revocation checkpoint"):
            r.verify_chain(b"[]",self.raw,self.acceptance,None)
        self.assertEqual(self.check([]),[])

    def test_archive_binding_and_no_promotion(self):
        record = self.sign(self.payload())
        trusted = r.checkpoint(1,v.sha(v.canonical(record)))
        with patch.object(r,"verify_archive",return_value={"binding":self.binding}):
            report = r.assess(None,self.archive,v.canonical([record]),self.raw,
                              self.acceptance,trusted)
            self.assertEqual(report["status"],"revoked-at-trusted-checkpoint")
            self.assertFalse(report["currentAcceptanceVerified"])
            self.assertFalse(report["latestCheckpointVerified"])
            self.assertFalse(report["promotionAuthorized"])
            # A different independently anchored archive of the exact same
            # acceptance cannot bypass the signed binding-level revocation.
            repacked = r.assess(None,"c"*64,v.canonical([record]),self.raw,
                                self.acceptance,trusted)
            self.assertEqual(repacked["status"],"revoked-at-trusted-checkpoint")
            wrong = self.sign(self.payload(acceptanceBindingSHA256="0"*64))
            with self.assertRaisesRegex(ValueError,"target binding mismatch"):
                r.assess(None,self.archive,v.canonical([wrong]),self.raw,self.acceptance,
                         r.checkpoint(1,v.sha(v.canonical(wrong))))
            report = r.assess(None,self.archive,b"[]",self.raw,self.acceptance,
                              r.checkpoint(0,r.genesis(self.raw)))
            self.assertEqual(report["status"],"no-revocation-at-trusted-checkpoint")
            self.assertFalse(report["promotionAuthorized"])

if __name__ == "__main__":
    unittest.main()
