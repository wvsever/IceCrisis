"""Combined archive regressions use synthetic receipts and an ephemeral key."""
import base64
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
import acceptance_evidence as evidence
import acceptance_revocation as revocation
import acceptance_set as combined
import verify_acceptance as v


class CombinedAcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.key = self.root / "private.pem"
        subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519",
                        "-out", str(self.key)], check=True, capture_output=True, timeout=5)
        public = subprocess.check_output(["openssl", "pkey", "-in", str(self.key),
                     "-pubout", "-outform", "DER"], timeout=5)
        self.assertEqual(public[:12], revocation.ED25519_SPKI)
        self.policy = {"version":2,"repository":v.REPO,"producerIds":[1],
            "revalidatorIds":[5],"gates":{g:{"reviewerIds":[i],
            "criteriaSHA256":str(i)*64,"requiredEvidence":[g+".json"]}
            for i,g in enumerate(v.GATES,2)}}
        self.policy_raw = v.canonical(self.policy)
        self.revocation_raw = v.canonical({"version":1,"repository":v.REPO,"epoch":"e"*64,
            "acceptancePolicySHA256":v.sha(self.policy_raw),
            "revokers":[{"actorId":6,"publicKey":base64.b64encode(public[12:]).decode()}]})

    def archive(self, gate, *, overrides=None, policy_raw=None, publication_variant=False,
                review_id=None, successor=False, successor_review_id=50,
                legacy=False, note=None, evidence_raw=None):
        policy_raw = self.policy_raw if policy_raw is None else policy_raw
        policy = json.loads(policy_raw)
        uid = policy["gates"][gate]["reviewerIds"][0]
        raw = {gate+".json":("synthetic "+gate).encode()} if evidence_raw is None else evidence_raw
        binding = v.receipt_payload(1,"b"*40,"game-hud","c"*64,gate,None,"d"*64,
            {"asset.png":"e"*64,"source.png":"f"*64},
            {name:v.sha(data) for name,data in raw.items()},
            policy["gates"][gate]["criteriaSHA256"],v.sha(policy_raw),
            base="a"*40,inventory_hash="b"*64)
        binding.update(overrides or {})
        files = dict(binding["assetFiles"], **{"candidate.json":binding["descriptorSHA256"]})
        receipt = {"actorId":1,"asset":binding["asset"],"revision":binding["revision"],
                   "base":"9"*40 if successor else binding["base"],
                   "inventorySHA256":binding["inventorySHA256"],"requestId":"8"*32,
                   "files":files}
        projection = {"requestId":receipt["requestId"],
                      "authorityReceiptSHA256":v.sha(v.canonical(receipt)),
                      "git":{"commit":binding["head"],"base":receipt["base"],
                             "revision":receipt["revision"]}}
        if publication_variant:
            projection["syntheticDifferentProjection"] = True
        publication = {"authority":receipt,"gitProjection":projection}
        def approval(actor, rid, payload):
            return {"id":rid,"state":"APPROVED","commit_id":binding["head"],
                    "submitted_at":"2026-01-01T00:00:00Z",
                    "user":{"id":actor,"type":"User","login":"synthetic"},
                    "body":json.dumps(dict(payload,reviewerId=actor))}
        review = approval(uid,uid+10 if review_id is None else review_id,binding)
        result = {"status":"authenticated-review-receipt-verified","binding":binding,
                  "reviews":v.select_review([review],binding,{uid},{1}),
                  "publicationAuthority":publication,"promotionAuthorized":False,
                  "otherGatesVerified":False}
        record = {"version":1,"result":result,"reviewObservations":[review]}
        if successor:
            att = {"version":1,"kind":"arctic-leap-successor-revalidation",
                   "repository":v.REPO,"pr":binding["pullRequest"],"head":binding["head"],
                   "asset":binding["asset"],"revision":binding["revision"],"producerId":1,
                   "originalRequestId":receipt["requestId"],"originalBase":receipt["base"],
                   "base":binding["base"],"inventorySHA256":binding["inventorySHA256"],
                   "policySHA256":binding["policySHA256"],
                   "originalAuthoritySHA256":v.sha(v.canonical(publication)),
                   "dependencyClosure":{binding["asset"]:{"revision":binding["revision"],
                                                         "files":files}}}
            revalidator = approval(5,successor_review_id,att)
            publication["successorRevalidation"] = {
                "binding":att,"reviews":v.select_review([revalidator],att,{5},{1})}
            if not legacy:
                record.update(version=2,successorReviewObservations=[revalidator])
        if note is not None:
            result["syntheticNote"] = note
        return evidence.write_archive(self.root,record,policy_raw,raw)

    def archives(self, **kwargs):
        return {gate:self.archive(gate,**kwargs) for gate in v.GATES}

    def assess(self, archives, records=(), checkpoint=None):
        if checkpoint is None:
            checkpoint = revocation.checkpoint(len(records),
                v.sha(v.canonical(records[-1])) if records else revocation.genesis(self.revocation_raw))
        return combined.assess(archives,v.canonical(list(records)),self.revocation_raw,
                               self.policy_raw,checkpoint)

    def sign_revocation(self, archive_entry):
        path,digest = archive_entry
        binding = evidence.verify_archive(path,digest)["binding"]
        payload = {"version":1,"kind":"arctic-leap-acceptance-revocation",
            "repository":v.REPO,"epoch":"e"*64,"policySHA256":v.sha(self.revocation_raw),
            "sequence":1,"previousSHA256":revocation.genesis(self.revocation_raw),
            "actorId":6,"archiveSHA256":digest,"acceptanceBindingSHA256":v.sha(v.canonical(binding)),
            "reason":"evidence-corrupt","findingSHA256":"f"*64}
        data = self.root/"payload"
        data.write_bytes(v.canonical(payload))
        sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(self.key),
                                      "-rawin","-in",str(data)],timeout=5)
        return {"payload":payload,"signature":base64.b64encode(sig).decode()}

    def test_exact_three_gates_and_one_chain_verification(self):
        entries = self.archives()
        with patch.object(combined,"verify_chain",wraps=revocation.verify_chain) as check:
            report = self.assess(entries)
            self.assertEqual(check.call_count,1)
        self.assertEqual(report["status"],"consistent-historical-gates-at-trusted-checkpoint")
        self.assertEqual(set(report["gates"]),set(v.GATES))
        self.assertTrue(report["historicalGateBindingsConsistent"])
        self.assertTrue(report["allGatesUnrevokedAtCheckpoint"])
        self.assertFalse(report["latestCheckpointVerified"])
        self.assertFalse(report["currentAcceptanceVerified"])
        self.assertFalse(report["promotionAuthorized"])

    def test_missing_duplicate_and_wrong_gate_refused(self):
        entries = self.archives()
        with self.assertRaisesRegex(ValueError,"Exactly three"):
            self.assess({k:entry for k,entry in entries.items() if k!="runtime"})
        entries["runtime"] = entries["structural"]
        with self.assertRaisesRegex(ValueError,"Archive gate mismatch"):
            self.assess(entries)

    def test_mixed_candidate_identity_and_publication_refused(self):
        entries = self.archives()
        for field,value in (("revision","0"*64),("base","0"*40),("head","0"*40),
                            ("inventorySHA256","0"*64),("descriptorSHA256","0"*64),
                            ("pullRequest",2),("asset","other"),
                            ("assetFiles",{"asset.png":"0"*64,"source.png":"f"*64})):
            with self.subTest(field=field):
                entries["runtime"] = self.archive("runtime",overrides={field:value})
                with self.assertRaisesRegex(ValueError,"Gate candidate binding mismatch"):
                    self.assess(entries)
        entries["runtime"] = self.archive("runtime",publication_variant=True)
        with self.assertRaisesRegex(ValueError,"Gate publication binding mismatch"):
            self.assess(entries)

    def test_mixed_policy_and_reused_review_id_refused(self):
        entries = self.archives()
        entries["runtime"] = self.archive("runtime",policy_raw=self.policy_raw+b"\n")
        with self.assertRaisesRegex(ValueError,"policy differs"):
            self.assess(entries)
        entries["runtime"] = self.archive("runtime",review_id=12)
        with self.assertRaisesRegex(ValueError,"Repeated reviewer or review identity"):
            self.assess(entries)

    def test_revocation_blocks_entire_set_even_after_rearchiving(self):
        entries = self.archives()
        signed = self.sign_revocation(entries["artistic"])
        report = self.assess(entries,[signed])
        self.assertEqual(report["status"],"revoked-at-trusted-checkpoint")
        self.assertEqual(report["revokedGates"],["artistic"])
        self.assertFalse(report["allGatesUnrevokedAtCheckpoint"])
        self.assertFalse(report["promotionAuthorized"])
        old = entries["artistic"]
        entries["artistic"] = self.archive("artistic",note="different archive bytes")
        self.assertNotEqual(entries["artistic"][1],old[1])
        self.assertEqual(self.assess(entries,[signed])["revokedGates"],["artistic"])
        with self.assertRaisesRegex(ValueError,"checkpoint length"):
            self.assess(entries,[],revocation.checkpoint(1,v.sha(v.canonical(signed))))

    def test_successor_attestation_and_legacy_observation_distinction(self):
        entries = self.archives(successor=True)
        report = self.assess(entries)
        self.assertTrue(report["historicalSuccessorObservationsComplete"])
        self.assertIsNotNone(report["successorAttestationSHA256"])
        entries["runtime"] = self.archive("runtime",successor=True,successor_review_id=51)
        with self.assertRaisesRegex(ValueError,"Gate successor attestation mismatch"):
            self.assess(entries)
        entries["runtime"] = self.archive("runtime",successor=True,legacy=True)
        report = self.assess(entries)
        self.assertEqual(report["status"],"historical-successor-observations-missing")
        self.assertEqual(report["missingSuccessorObservationGates"],["runtime"])
        self.assertFalse(report["historicalSuccessorObservationsComplete"])
        self.assertFalse(report["currentAcceptanceVerified"])

    def test_postmerge_revoked_gate_precedence_and_truncated_reviews(self):
        import zipfile
        entries = self.archives()
        reviews = []
        for path, _ in entries.values():
            with zipfile.ZipFile(path) as archive:
                reviews.extend(json.loads(archive.read("record.json"))["reviewObservations"])
        signed = self.sign_revocation(entries["artistic"])
        checkpoint = revocation.checkpoint(1,v.sha(v.canonical(signed)))
        history = {"dependencyClosure":{},"findings":[],
                   "intermediateCommitsInspected":0,"intermediateObjectReads":0,
                   "successorClosureVerified":None}
        class API:
            def get(self, path):
                if path == "pulls/1/reviews?per_page=100":
                    return reviews
                raise AssertionError(path)
        def assess():
            return combined.assess_postmerge(API(),entries,v.canonical([signed]),
                self.revocation_raw,self.policy_raw,checkpoint,self.policy_raw)
        with patch.object(combined,"merged_pr",return_value="1"*40), \
             patch.object(combined,"current_main",return_value="2"*40), \
             patch.object(combined,"_observe_history",return_value=history) as observe:
            report = assess()
            self.assertEqual(observe.call_count,1)
            self.assertEqual(report["status"],"revoked-at-trusted-checkpoint")
            self.assertEqual(report["historicalStatus"],"revoked-at-trusted-checkpoint")
            self.assertEqual(report["revokedGates"],["artistic"])
            self.assertEqual(report["findings"],[])
            self.assertFalse(report["promotionAuthorized"])
            reviews.extend([{}]*(100-len(reviews)))
            with self.assertRaisesRegex(ValueError,"Review listing may be incomplete"):
                assess()


    def test_witnessed_combined_assessment_preserves_revocation(self):
        entries = self.archives()
        signed = self.sign_revocation(entries["artistic"])
        prior = revocation.checkpoint(0,revocation.genesis(self.revocation_raw))
        head = revocation.checkpoint(1,v.sha(v.canonical(signed)))
        key = self.root/"witness.pem"
        subprocess.run(["openssl","genpkey","-algorithm","ED25519","-out",str(key)],
                       check=True,capture_output=True,timeout=5)
        public = subprocess.check_output(["openssl","pkey","-in",str(key),
                       "-pubout","-outform","DER"],timeout=5)
        policy = v.canonical({"version":1,"repository":v.REPO,"epoch":"e"*64,
            "revocationPolicySHA256":v.sha(self.revocation_raw),
            "acceptancePolicySHA256":v.sha(self.policy_raw),"actorId":7,
            "publicKey":base64.b64encode(public[12:]).decode()})
        payload = {"version":1,"kind":"arctic-leap-revocation-head-witness",
            "repository":v.REPO,"epoch":"e"*64,"witnessPolicySHA256":v.sha(policy),
            "revocationPolicySHA256":v.sha(self.revocation_raw),
            "acceptancePolicySHA256":v.sha(self.policy_raw),"actorId":7,
            "challenge":"a"*64,"challengeStartedAtMs":1000,"issuedAtMs":1500,
            "priorCheckpoint":prior,"checkpoint":head}
        data = self.root/"witness-payload"
        data.write_bytes(v.canonical(payload))
        sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(key),
                       "-rawin","-in",str(data)],timeout=5)
        receipt = v.canonical({"payload":payload,"signature":base64.b64encode(sig).decode()})
        def assess(records):
            return combined.assess_witnessed(entries,v.canonical(records),
                self.revocation_raw,self.policy_raw,receipt_raw=receipt,witness_raw=policy,
                expected_witness_digest=v.sha(policy),prior_checkpoint=prior,
                challenge="a"*64,started_ms=1000,observed_ms=2000)
        with patch.object(combined,"verify_chain",wraps=revocation.verify_chain) as check:
            report = assess([signed])
            self.assertEqual(check.call_count,1)
        self.assertEqual(report["status"],"revoked-at-trusted-checkpoint")
        self.assertEqual(report["revokedGates"],["artistic"])
        self.assertTrue(report["checkpointWitness"]["retainedCheckpointContinuityVerified"])
        self.assertFalse(report["latestCheckpointVerified"])
        self.assertFalse(report["currentAcceptanceVerified"])
        self.assertFalse(report["promotionAuthorized"])
        with self.assertRaisesRegex(ValueError,"checkpoint length mismatch"):
            assess([])


    def test_durable_postmerge_exact_transition_and_drift(self):
        import sqlite3
        import zipfile
        import revocation_checkpoint_store as durable
        entries = self.archives()
        reviews = []
        for path, _ in entries.values():
            with zipfile.ZipFile(path) as archive:
                reviews.extend(json.loads(archive.read("record.json"))["reviewObservations"])
        signed = self.sign_revocation(entries["artistic"])
        ledger = v.canonical([signed])
        prior = revocation.checkpoint(0,revocation.genesis(self.revocation_raw))
        head = revocation.checkpoint(1,v.sha(v.canonical(signed)))
        key = self.root/"durable-witness.pem"
        subprocess.run(["openssl","genpkey","-algorithm","ED25519","-out",str(key)],
                       check=True,capture_output=True,timeout=5)
        public = subprocess.check_output(["openssl","pkey","-in",str(key),
                       "-pubout","-outform","DER"],timeout=5)
        policy = v.canonical({"version":1,"repository":v.REPO,"epoch":"e"*64,
            "revocationPolicySHA256":v.sha(self.revocation_raw),
            "acceptancePolicySHA256":v.sha(self.policy_raw),"actorId":7,
            "publicKey":base64.b64encode(public[12:]).decode()})
        args = dict(witness_raw=policy,expected_witness_digest=v.sha(policy),
                    revocation_raw=self.revocation_raw,acceptance_raw=self.policy_raw)
        path = self.root/"durable.db"
        prior_anchor = durable.initialize(path,initial_checkpoint=prior,**args)
        now = [1000]
        store = durable.CheckpointStore(path,clock=lambda:now[0],**args)
        challenge = store.issue(prior_anchor)
        payload = {"version":1,"kind":"arctic-leap-revocation-head-witness",
            "repository":v.REPO,"epoch":"e"*64,"witnessPolicySHA256":v.sha(policy),
            "revocationPolicySHA256":v.sha(self.revocation_raw),
            "acceptancePolicySHA256":v.sha(self.policy_raw),"actorId":7,
            "challenge":challenge["challenge"],"challengeStartedAtMs":1000,"issuedAtMs":1500,
            "priorCheckpoint":prior,"checkpoint":head}
        data = self.root/"durable-payload"
        data.write_bytes(v.canonical(payload))
        sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(key),
                       "-rawin","-in",str(data)],timeout=5)
        receipt = v.canonical({"payload":payload,"signature":base64.b64encode(sig).decode()})
        now[0] = 2000
        anchor = store.consume(prior_anchor,receipt,ledger)["retainedAnchor"]
        now[0] = 200000
        history = {"dependencyClosure":{},"findings":[],
                   "intermediateCommitsInspected":0,"intermediateObjectReads":0,
                   "successorClosureVerified":None}
        class API:
            def get(self, path):
                if path == "pulls/1/reviews?per_page=100":
                    return reviews
                raise AssertionError(path)
        def assess(**overrides):
            kw = dict(expected_anchor=anchor,prior_anchor=prior_anchor,
                      retained_challenge=challenge,receipt_raw=receipt,observed_ms=2000)
            kw.update(overrides)
            return combined.assess_durable_postmerge(API(),store,entries,ledger,self.policy_raw,**kw)
        before = path.read_bytes()
        with patch.object(combined,"merged_pr",return_value="1"*40), \
             patch.object(combined,"current_main",return_value="2"*40), \
             patch.object(combined,"_observe_history",return_value=history) as observe:
            report = assess()
            self.assertEqual(observe.call_count,1)
            self.assertEqual(report["status"],"revoked-at-trusted-checkpoint")
            self.assertEqual(report["revokedGates"],["artistic"])
            self.assertTrue(report["durableCheckpointObservationVerified"])
            self.assertFalse(report["durableCheckpointObservationAtomic"])
            self.assertEqual(report["checkpointWitness"]["retainedAnchor"],anchor)
            self.assertTrue(report["checkpointWitness"]["historicalTransitionVerified"])
            self.assertFalse(report["latestCheckpointVerified"])
            self.assertFalse(report["currentAcceptanceVerified"])
            self.assertFalse(report["promotionAuthorized"])
            self.assertEqual(path.read_bytes(),before)
            with self.assertRaisesRegex(ValueError,"anchor mismatch"):
                assess(expected_anchor=prior_anchor)
            with self.assertRaisesRegex(ValueError,"challenge mismatch"):
                assess(retained_challenge=dict(challenge,challenge="0"*64))
            def corrupt_history(*a,**k):
                with sqlite3.connect(path) as db:
                    db.execute("UPDATE transitions SET receipt=?", (b"tampered",))
                return history
            observe.side_effect = corrupt_history
            with self.assertRaisesRegex(ValueError,"changed during assessment"):
                assess()
            with sqlite3.connect(path) as db:
                db.execute("UPDATE transitions SET receipt=?", (receipt,))
            def concurrent_issue(*a,**k):
                store.issue(anchor)
                return history
            observe.side_effect = concurrent_issue
            with self.assertRaisesRegex(ValueError,"changed during assessment"):
                assess()

    def provenance_fixture(self):
        import source_provenance as provenance
        key = self.root/"source-attester.pem"
        subprocess.run(["openssl","genpkey","-algorithm","ED25519","-out",str(key)],
                       check=True,capture_output=True,timeout=5)
        public = subprocess.check_output(["openssl","pkey","-in",str(key),
                       "-pubout","-outform","DER"],timeout=5)
        asset_id, revision = "polar-bear-cub", "c"*64
        spec = {"id":asset_id,"kind":"model","category":"characters"}
        inventory = v.canonical({"assets":[spec]})
        descriptor = {"id":asset_id,"revision":revision,
            "source":{"path":"master.blend","sha256":"e"*64},
            "runtime":{"path":"runtime.glb","sha256":"f"*64}}
        descriptor_raw = v.canonical(descriptor)
        verification_head = "7"*40
        profile = "blender-4.5.14-nla-core-glb-v13"
        policy = {"version":1,"repository":v.REPO,"acceptancePolicySHA256":v.sha(self.policy_raw),
            "attesterId":8,"publicKey":base64.b64encode(public[12:]).decode(),
            "verificationHead":verification_head,"profile":profile,"evidenceName":"structural.json"}
        report = {"synthetic":False,"head":verification_head,
            "artisticAcceptance":False,"runtimeAcceptance":False,"assets":[{
                "asset":asset_id,"revision":revision,"profile":profile,"sourceVerified":True,
                "exactReexport":True,"artisticAcceptance":False,"runtimeAcceptance":False,
                "blenderVersionTuple":[4,5,14],"sourceSHA256":"e"*64,
                "runtimeSHA256":"f"*64,"reexportSHA256":"f"*64}]}
        root = "games/arctic-leap/candidates/characters/"+asset_id+"/"+revision
        closure = {asset_id:{"revision":revision,"path":root,"tree":"6"*40},
                   "ice":{"revision":"5"*64,"path":"dependency/ice","tree":"4"*40}}
        def signed_inputs(report_value=None, policy_value=None, gate="structural", payload_overrides=None):
            raw = v.canonical(report if report_value is None else report_value)
            source_policy = v.canonical(policy if policy_value is None else policy_value)
            path,digest = self.archive(gate,overrides={"asset":asset_id,"revision":revision,
                "descriptorSHA256":v.sha(descriptor_raw),"inventorySHA256":v.sha(inventory),
                "assetFiles":{"master.blend":"e"*64,"runtime.glb":"f"*64}},
                evidence_raw={gate+".json":raw})
            verified = evidence.verify_archive(path,digest)
            payload = {"version":1,"kind":"arctic-leap-model-source-provenance","repository":v.REPO,
                "sourcePolicySHA256":v.sha(source_policy),"acceptancePolicySHA256":v.sha(self.policy_raw),
                "attesterId":policy["attesterId"],"archiveSHA256":digest,
                "acceptanceBindingSHA256":v.sha(v.canonical(verified["binding"])),
                "publicationBindingSHA256":verified["publicationBindingSHA256"],
                "reportSHA256":v.sha(raw),"verificationHead":verification_head,"profile":profile}
            payload.update(payload_overrides or {})
            data = self.root/"source-payload"
            data.write_bytes(v.canonical(payload))
            sig = subprocess.check_output(["openssl","pkeyutl","-sign","-inkey",str(key),
                       "-rawin","-in",str(data)],timeout=5)
            envelope = v.canonical({"payload":payload,"signature":base64.b64encode(sig).decode()})
            return [None,path,digest,raw,envelope,source_policy,v.sha(source_policy),self.policy_raw]
        def observe_tree(api,tree,path):
            return next(row["tree"] for row in closure.values() if row["path"] == path)
        def read(api,entry,limit):
            return inventory if entry == provenance.MANIFEST else descriptor_raw
        return provenance,policy,report,closure,signed_inputs,observe_tree,read

    def test_source_provenance_signed_archive_and_exact_closure(self):
        provenance,policy,report,closure,inputs,observe,read = self.provenance_fixture()
        with (patch.object(provenance,"historical_closure",return_value=closure) as history,
              patch.object(provenance,"tree_at",return_value="3"*40),
              patch.object(provenance,"lookup",side_effect=lambda api,tree,path:path),
              patch.object(provenance,"read_remote",side_effect=read),
              patch.object(provenance,"tree_identity",side_effect=observe) as trees):
            result = provenance.assess(*inputs())
            self.assertEqual(result["status"],"authenticated-historical-model-source-provenance")
            self.assertTrue(result["sourceAttestationAuthenticated"])
            self.assertTrue(result["verificationCommitClosureVerified"])
            self.assertEqual(result["dependencyClosure"],closure)
            self.assertEqual(result["sourceSHA256"],"e"*64)
            self.assertEqual(result["runtimeSHA256"],"f"*64)
            self.assertFalse(result["workflowExecutionVerified"])
            self.assertFalse(result["currentAcceptanceVerified"])
            self.assertFalse(result["promotionAuthorized"])
            self.assertEqual(history.call_count,1)
            self.assertEqual(trees.call_count,2)
            trees.side_effect = lambda api,tree,path: "0"*40 if path=="dependency/ice" else observe(api,tree,path)
            with self.assertRaisesRegex(ValueError,"dependency tree mismatch"):
                provenance.assess(*inputs())
            trees.side_effect = observe
            with patch.object(provenance,"read_remote",return_value=b"changed inventory"):
                with self.assertRaisesRegex(ValueError,"inventory mismatch"):
                    provenance.assess(*inputs())

    def test_source_provenance_refuses_signed_bad_report(self):
        provenance,policy,report,closure,inputs,observe,read = self.provenance_fixture()
        with (patch.object(provenance,"historical_closure",return_value=closure),
              patch.object(provenance,"tree_at",return_value="3"*40),
              patch.object(provenance,"lookup",side_effect=lambda api,tree,path:path),
              patch.object(provenance,"read_remote",side_effect=read),
              patch.object(provenance,"tree_identity",side_effect=observe)):
            for change in ({"synthetic":True},{"head":"0"*40},{"runtimeAcceptance":True}):
                with self.subTest(change=change):
                    with self.assertRaisesRegex(ValueError,"Nonproduction or mismatched"):
                        provenance.assess(*inputs(report_value=dict(report,**change)))
            for change in ({"sourceVerified":False},{"exactReexport":False},{"profile":"other"},
                           {"revision":"0"*64},{"fixtureVariant":"fake"}):
                with self.subTest(change=change):
                    bad = dict(report,assets=[dict(report["assets"][0],**change)])
                    with self.assertRaisesRegex(ValueError,"asset or verification profile mismatch"):
                        provenance.assess(*inputs(report_value=bad))
            for field in ("sourceSHA256","runtimeSHA256","reexportSHA256"):
                bad = dict(report,assets=[dict(report["assets"][0],**{field:"0"*64})])
                with self.assertRaisesRegex(ValueError,"digest mismatch"):
                    provenance.assess(*inputs(report_value=bad))

    def test_source_provenance_policy_signature_and_archive_binding(self):
        provenance,policy,report,closure,inputs,observe,read = self.provenance_fixture()
        for actor in range(1,6):
            with self.subTest(actor=actor):
                with self.assertRaisesRegex(ValueError,"overlaps acceptance role"):
                    provenance.assess(*inputs(policy_value=dict(policy,attesterId=actor)))
        args = inputs()
        args[6] = "0"*64
        with self.assertRaisesRegex(ValueError,"Independent source provenance policy"):
            provenance.assess(*args)
        args = inputs()
        args[3] += b" "
        with self.assertRaisesRegex(ValueError,"not bound"):
            provenance.assess(*args)
        with self.assertRaisesRegex(ValueError,"Structural archive"):
            provenance.assess(*inputs(gate="artistic"))
        with self.assertRaisesRegex(ValueError,"attestation binding mismatch"):
            provenance.assess(*inputs(payload_overrides={"archiveSHA256":"0"*64}))
        args = inputs()
        envelope = json.loads(args[4])
        signature = bytearray(base64.b64decode(envelope["signature"]))
        signature[0] ^= 1
        envelope["signature"] = base64.b64encode(signature).decode()
        args[4] = v.canonical(envelope)
        with self.assertRaisesRegex(ValueError,"Invalid revocation signature"):
            provenance.assess(*args)


if __name__ == "__main__":
    unittest.main()
