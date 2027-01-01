"""Synthetic lifecycle tests: real Git objects, actual canonical validator, no network or production art."""
import base64
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from factory_paths import FACTORY as HERE
import publish_candidate as pub
import runtime_preview as preview

MANIFEST = (HERE / "manifest.json").read_bytes()
SPECS = {s["id"]: s for s in json.loads(MANIFEST)["assets"]}

def png(color_type, pixels, width):
    def chunk(kind, b):
        return struct.pack(">I", len(b)) + kind + b + struct.pack(">I", zlib.crc32(kind + b))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, 1, 8, color_type, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" + pixels)) + chunk(b"IEND", b""))

def wav(seconds, channels):
    count = int(48000 * seconds)
    samples = struct.pack("<hh", 1000, -1000) * (count * channels // 2)
    fmt = struct.pack("<HHIIHH", 1, channels, 48000, 48000 * channels * 2, channels * 2, 16)
    body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(samples)) + samples
    return b"RIFF" + struct.pack("<I", len(body)) + body

def fixture(asset, deps=(), label="Synthetic integration fixture"):
    spec = SPECS[asset]
    m = {"schemaVersion": 1, "id": asset, "author": label, "license": "CC0-1.0",
         "provenance": "Synthetic QA fixture, not artwork", "exporter": "test",
         "dependencies": [{"id": a, "revision": r} for a, r in sorted(deps)]}
    files = {}
    def entry(name, data):
        files[name] = data
        return {"path": name, "sha256": hashlib.sha256(data).hexdigest()}
    if spec["kind"] == "model":
        # The default tetrahedron measures 2 x 1 x 2 metres. Keep that
        # fixture where valid; otherwise choose an interior point of the
        # asset's own dimensional envelope (e.g. the longer pickup truck).
        default_dimensions = [2, 1, 2]
        dimensions = [d if lo <= d <= hi else (lo + hi) / 2
                      for d, lo, hi in zip(default_dimensions, spec["minDimensions"], spec["maxDimensions"])]
        scale = [d / original for d, original in zip(dimensions, default_dimensions)]
        data = subprocess.check_output(["node", "-e",
            "process.stdout.write(require('./synthetic_model_fixture.cjs').fixture({scale:JSON.parse(process.argv[1])}))",
            json.dumps(scale)], cwd=HERE)
        m.update(units="metres", orientation="right-handed Y-up +Z-forward", origin="center",
                 runtime=entry("model.glb", data), source=entry("master.blend", b"BLENDER synthetic header only"),
                 collision={"type": "box", "center": [0,0,0], "size": dimensions} if spec["collision"] else None)
    else:
        kind = spec["kind"]
        frames = spec.get("minFrames", 1)
        m.update(kind=kind, files=[], layout={"columns": frames, "rows": 1, "frames": frames,
                                             "fps": 12 if frames > 1 else 0} if kind == "effect" else None)
        for role in spec["roles"]:
            if kind == "audio":
                data, suffix = wav(spec["minSeconds"] + .05, spec["channels"][0]), ".wav"
            elif kind == "material":
                data = png(0, b"\x80\x80", 2) if role in ("metallic", "roughness") else png(2, b"\x80\x80\xff"*2, 2)
                suffix = ".png"
            else:
                data, suffix = png(6, b"\xff\x00\x00\xff\x00\x00\x00\x00" * frames, 2 * frames), ".png"
            m["files"].append({"role": role, "runtime": entry(role+suffix, data),
                               "source": entry(role+"-master"+suffix, data)})
    raw = json.dumps(m).encode()
    m["revision"] = subprocess.check_output(["node", "-e",
        "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
        cwd=HERE, input=raw).decode()
    files["candidate.json"] = json.dumps(m).encode()
    return m["revision"], files

class LocalGitAPI:
    """REST-shaped test adapter over actual temporary Git object storage; no credentials."""
    def __init__(self, root):
        self.root = root
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Synthetic QA")
        self.git("config", "user.email", "qa@example.invalid")
        path = root / pub.MANIFEST
        path.parent.mkdir(parents=True)
        path.write_bytes(MANIFEST)
        self.git("add", ".")
        self.git("commit", "-m", "Synthetic baseline")
        self.ref_writes = 0
        self.lose_response = False

    def git(self, *args, data=None, env=None):
        return subprocess.check_output(["git", *args], cwd=self.root, input=data, env=env, stderr=subprocess.PIPE, timeout=30)

    def get(self, path):
        if path.startswith("git/ref/"):
            try:
                oid = self.git("show-ref", "--verify", "--hash", "refs/"+path[len("git/ref/"):]).decode().strip()
            except subprocess.CalledProcessError:
                raise ValueError("HTTP 404")
            return {"object": {"sha": oid}}
        oid = path.split("/")[-1]
        if path.startswith("git/commits/"):
            data = self.git("show", "-s", "--format=%T%n%P", oid).decode().splitlines()
            return {"sha": oid, "tree": {"sha": data[0]}, "parents": [{"sha": p} for p in data[1].split()]}
        if path.startswith("git/trees/"):
            entries = []
            for item in self.git("ls-tree", "-z", oid).split(b"\0"):
                if not item:
                    continue
                meta, name = item.split(b"\t", 1)
                mode, kind, sha = meta.decode().split()
                e = {"path": name.decode(), "mode": mode, "type": kind, "sha": sha}
                if kind == "blob":
                    e["size"] = int(self.git("cat-file", "-s", sha))
                entries.append(e)
            return {"tree": entries, "truncated": False}
        if path.startswith("git/blobs/"):
            try:
                b = self.git("cat-file", "blob", oid)
            except subprocess.CalledProcessError:
                raise ValueError("HTTP 404")
            return {"encoding": "base64", "content": base64.b64encode(b).decode(), "sha": oid, "size": len(b)}
        raise AssertionError(path)

    def call(self, method, path, body):
        assert method == "POST"
        if path == "git/blobs":
            return {"sha": self.git("hash-object", "-w", "--stdin", data=base64.b64decode(body["content"])).decode().strip()}
        if path == "git/trees":
            with tempfile.TemporaryDirectory() as tmp:
                env = dict(os.environ, GIT_INDEX_FILE=str(Path(tmp)/"index"))
                self.git("read-tree", body["base_tree"], env=env)
                for e in body["tree"]:
                    self.git("update-index", "--add", "--cacheinfo", e["mode"], e["sha"], e["path"], env=env)
                return {"sha": self.git("write-tree", env=env).decode().strip()}
        if path == "git/commits":
            return {"sha": self.git("commit-tree", body["tree"], "-p", body["parents"][0], "-m", body["message"]).decode().strip()}
        if path == "git/refs":
            self.git("update-ref", body["ref"], body["sha"], "0"*40)
            self.ref_writes += 1
            if self.lose_response:
                self.lose_response = False
                raise ValueError("Simulated lost create-ref response")
            return {}
        raise AssertionError(path)

    def main(self):
        return self.git("rev-parse", "main").decode().strip()

    def install(self, files):
        base = self.main()
        receipt = pub.publish(self, base, files, MANIFEST)
        # Re-read before advancing the isolated fixture repository.
        assert pub.publish(self, base, files, MANIFEST) == receipt
        self.git("merge", "--ff-only", receipt["commit"])
        return receipt

class LifecycleTests(unittest.TestCase):
    def test_postmerge_historical_impact_exact_dependency_and_review(self):
        from unittest.mock import patch
        import acceptance_evidence as evidence
        import historical_impact as impact
        import verify_acceptance as v
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)/"repo"
            root.mkdir()
            api = LocalGitAPI(root)
            dep, dep_files = fixture("ice")
            api.install(dep_files)
            base = api.main()
            revision, files = fixture("game-hud", [("ice", dep)])
            published = api.install(files)
            head = published["commit"]
            merge = api.main()
            policy = v.canonical({"version":1,"repository":v.REPO,"producerIds":[1],
                "gates":{g:{"reviewerIds":[i],"criteriaSHA256":"a"*64,
                           "requiredEvidence":["qa.json"]} for i,g in enumerate(v.GATES,2)}})
            raw = b"synthetic historical evidence"
            binding = v.receipt_payload(1,head,"game-hud",revision,"structural",None,
                v.sha(files["candidate.json"]),{k:v.sha(d) for k,d in files.items() if k!="candidate.json"},
                {"qa.json":v.sha(raw)},"a"*64,v.sha(policy),base=base,inventory_hash=v.sha(MANIFEST))
            review = {"id":5,"state":"APPROVED","commit_id":head,
                      "submitted_at":"2026-01-01T00:00:00Z",
                      "user":{"id":2,"type":"User","login":"synthetic"},
                      "body":json.dumps(dict(binding,reviewerId=2))}
            receipt = {"actorId":1,"asset":"game-hud","revision":revision,
                       "base":base,"inventorySHA256":v.sha(MANIFEST)}
            record = {"version":1,"result":{
                "status":"authenticated-review-receipt-verified","binding":binding,
                "reviews":v.select_review([review],binding,{2},{1}),
                "publicationAuthority":{"authority":receipt,"gitProjection":{
                    "git":{"commit":head},"authorityReceiptSHA256":v.sha(v.canonical(receipt))}},
                "promotionAuthorized":False,"otherGatesVerified":False},
                "reviewObservations":[review]}
            archive, digest = evidence.write_archive(Path(tmp),record,policy,{"qa.json":raw})
            old_get = api.get
            def get(path):
                if path == "pulls/1":
                    return {"state":"closed","merged":True,"merge_commit_sha":merge,
                        "head":{"sha":head,"repo":{"full_name":v.REPO}},
                        "base":{"ref":"main","repo":{"full_name":v.REPO}}}
                if path == "pulls/1/reviews?per_page=100":
                    return [review]
                return old_get(path)
            with patch.object(api,"get",side_effect=get):
                api.git("commit","--allow-empty","-m","Unrelated main advance")
                report = impact.assess(api,archive,digest,policy)
                self.assertEqual(report["status"],"no-observed-historical-impact")
                self.assertEqual(set(report["dependencyClosure"]),{"ice","game-hud"})
                self.assertFalse(report["promotionAuthorized"])
                self.assertFalse(report["currentAcceptanceVerified"])
                self.assertFalse(report["revocationStatusVerified"])
                # New immutable revision of the same dependency is not drift.
                _, other = fixture("ice",label="New synthetic revision")
                api.install(other)
                self.assertEqual(impact.assess(api,archive,digest,policy)["findings"],[])
                # Remove one byte-bound dependency file from the original revision.
                _,_,dep_path = pub.describe(dep_files,SPECS)
                name = next(k for k in dep_files if k!="candidate.json")
                api.git("rm",dep_path+"/"+name)
                api.git("commit","-m","Synthetic dependency damage")
                review["state"] = "DISMISSED"
                report = impact.assess(api,archive,digest,policy+b"\n")
                self.assertEqual({f["kind"] for f in report["findings"]},
                                 {"dependency-changed","policy-changed","current-gate-review-unverified"})
                self.assertEqual([f["stage"] for f in report["findings"] if f["kind"]=="dependency-changed"],
                                 ["current"])
                # Restore exact original bytes: endpoint-only analysis would
                # now hide the intervening immutable revision violation.
                damaged_commit = api.main()
                (root/dep_path/name).write_bytes(dep_files[name])
                api.git("add",dep_path+"/"+name)
                api.git("commit","-m","Restore synthetic dependency bytes")
                # Also change and restore the inventory without changing the
                # current policy or accepted candidate.
                manifest_path = root/pub.MANIFEST
                manifest_path.write_bytes(MANIFEST+b"\n")
                api.git("add",pub.MANIFEST)
                api.git("commit","-m","Synthetic transient inventory change")
                inventory_commit = api.main()
                manifest_path.write_bytes(MANIFEST)
                api.git("add",pub.MANIFEST)
                api.git("commit","-m","Restore exact inventory")
                review["state"] = "APPROVED"
                report = impact.assess(api,archive,digest,policy)
                self.assertEqual(report["status"],"historical-impact-observed")
                self.assertEqual({(f["kind"],f["stage"],f["commit"])
                                  for f in report["findings"]},
                                 {("dependency-changed","intermediate",damaged_commit),
                                  ("inventory-changed","intermediate",inventory_commit)})
                self.assertGreaterEqual(report["intermediateCommitsInspected"], 2)
                self.assertGreater(report["intermediateObjectReads"], 0)
                self.assertFalse(report["promotionAuthorized"])
                self.assertFalse(report["currentAcceptanceVerified"])
                with patch.object(impact,"MAX_HISTORY_READS",0):
                    with self.assertRaisesRegex(ValueError,"read budget exhausted"):
                        impact.assess(api,archive,digest,policy)
                with patch.object(impact,"MAX_ANCESTRY",1):
                    with self.assertRaisesRegex(ValueError,"ANCESTRY_UNPROVEN"):
                        impact.assess(api,archive,digest,policy)
                # Historical evidence remains verifiable, despite current drift.
                self.assertEqual(evidence.verify_archive(archive,digest)["status"],
                                 "historical-evidence-integrity-verified")
                with self.assertRaisesRegex(ValueError,"Archive digest mismatch"):
                    impact.assess(api,archive,"0"*64,policy)

    def test_postmerge_successor_closure_and_revalidator_impact(self):
        from unittest.mock import patch
        import zipfile
        import acceptance_evidence as evidence
        import historical_impact as impact
        import verify_acceptance as v
        from authority import Authority, initialize
        from successor_revalidation import prepare, record
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)/"repo"
            root.mkdir()
            api = LocalGitAPI(root)
            dep, dep_files = fixture("ice")
            api.install(dep_files)
            db = Path(tmp)/"authority.db"
            initialize(db,MANIFEST,[1])
            store = Authority(db,MANIFEST,[1],api,lambda:1000000)
            old = api.main()
            revision, files = fixture("game-hud",[("ice",dep)])
            claim = store.change(1,"game-hud","1"*32,b"a"*32,"claim")
            store.submit(1,"game-hud","2"*32,b"a"*32,claim["fence"],old,files)
            head = store.project("2"*32,api)["git"]["commit"]
            api.git("commit","--allow-empty","-m","Advance main independently")
            base = api.main()
            policy = v.canonical({"version":2,"repository":v.REPO,"producerIds":[1],
                "revalidatorIds":[5],"gates":{g:{"reviewerIds":[i],
                "criteriaSHA256":"a"*64,"requiredEvidence":["qa.json"]}
                for i,g in enumerate(v.GATES,2)}})
            raw = b"synthetic evidence"
            directory = Path(tmp)/"evidence"
            directory.mkdir()
            (directory/"qa.json").write_bytes(raw)
            reviews = []
            merged = [None]
            old_get = api.get
            def get(path):
                if path == "pulls/1":
                    return {"state":"closed" if merged[0] else "open",
                        "merged":bool(merged[0]),"merge_commit_sha":merged[0],
                        "head":{"sha":head,"repo":{"full_name":v.REPO}},
                        "base":{"sha":base,"ref":"main","repo":{"full_name":v.REPO}},
                        "user":{"id":1}}
                if path == "pulls/1/reviews?per_page=100":
                    return list(reviews)
                if path == "pulls/1/files?per_page=100":
                    _,_,candidate_path = pub.describe(files,SPECS)
                    return [{"filename":candidate_path+"/"+name,"status":"added"} for name in files]
                return old_get(path)
            def review(uid, review_id, binding):
                return {"id":review_id,"state":"APPROVED","commit_id":head,
                        "submitted_at":"2026-01-01T00:00:00Z",
                        "user":{"id":uid,"type":"User","login":"synthetic"},
                        "body":json.dumps(dict(binding,reviewerId=uid))}
            args = (store,api,1,"game-hud",revision,base,head,1,policy)
            with patch.object(api,"get",side_effect=get):
                payload,_ = prepare(*args)
                reviews.append(review(5,10,payload))
                record(*args)
                gate = v.receipt_payload(1,head,"game-hud",revision,"structural",None,
                    v.sha(files["candidate.json"]),{k:v.sha(d) for k,d in files.items() if k!="candidate.json"},
                    {"qa.json":v.sha(raw)},"a"*64,v.sha(policy),base=base,
                    inventory_hash=v.sha(MANIFEST))
                reviews.append(review(2,11,gate))
                archive,digest = evidence.capture(api,1,head,"game-hud",revision,
                    "structural",policy,directory,store,Path(tmp))
                import acceptance_set as combined
                import acceptance_revocation as revocation
                entries = {"structural": (archive, digest)}
                for uid, name in enumerate(v.GATES, 2):
                    if name == "structural":
                        continue
                    reviews.append(review(uid, uid+9, dict(gate, gate=name)))
                    entries[name] = evidence.capture(api,1,head,"game-hud",revision,
                        name,policy,directory,store,Path(tmp))
                key = Path(tmp)/"revoker.pem"
                subprocess.run(["openssl","genpkey","-algorithm","ED25519","-out",str(key)],
                               check=True,capture_output=True,timeout=5)
                public = subprocess.check_output(["openssl","pkey","-in",str(key),
                    "-pubout","-outform","DER"],timeout=5)
                rev_policy = v.canonical({"version":1,"repository":v.REPO,
                    "epoch":"e"*64,"acceptancePolicySHA256":v.sha(policy),
                    "revokers":[{"actorId":6,"publicKey":base64.b64encode(public[12:]).decode()}]})
                checkpoint = revocation.checkpoint(0,revocation.genesis(rev_policy))
                def assess_set():
                    return combined.assess_postmerge(api,entries,b"[]",rev_policy,policy,
                                                     checkpoint,policy)
                api.git("merge","--no-ff",head,"-m","Merge synthetic successor")
                merged[0] = api.main()
                result = impact.assess(api,archive,digest,policy)
                self.assertEqual(result["findings"],[])
                self.assertTrue(result["successorClosureVerified"])
                self.assertTrue(result["successorReviewObservedCurrent"])
                self.assertFalse(result["currentAcceptanceVerified"])
                self.assertFalse(result["promotionAuthorized"])
                self.assertEqual(set(result["dependencyClosure"]),{"ice","game-hud"})
                with patch.object(combined,"_observe_history",wraps=impact._observe_history) as observed:
                    report = assess_set()
                    self.assertEqual(observed.call_count,1)
                self.assertEqual(report["status"],"no-observed-combined-postmerge-impact-at-checkpoint")
                self.assertEqual(report["observedMain"],merged[0])
                self.assertEqual(report["findings"],[])
                self.assertTrue(report["successorClosureVerified"])
                self.assertFalse(report["currentAcceptanceVerified"])
                self.assertFalse(report["latestCheckpointVerified"])
                self.assertFalse(report["promotionAuthorized"])
                self.assertEqual(report["reviewSnapshotSHA256"],v.sha(v.canonical(reviews)))
                runtime = next(r for r in reviews if r["user"]["id"] == 4)
                runtime["state"] = "DISMISSED"
                report = assess_set()
                self.assertEqual(report["findings"],[
                    {"kind":"current-gate-review-unverified","gate":"runtime"}])
                runtime["state"] = "APPROVED"
                calls = [0]
                def changed_snapshot(path):
                    result = get(path)
                    if path == "pulls/1/reviews?per_page=100":
                        calls[0] += 1
                        if calls[0] == 2:
                            return [dict(r,state="DISMISSED") if r is runtime else r for r in result]
                    return result
                with patch.object(api,"get",side_effect=changed_snapshot):
                    with self.assertRaisesRegex(ValueError,"Reviews changed"):
                        assess_set()
                self.assertEqual(calls[0],2)
                calls = [0]
                def changed_main(path):
                    result = get(path)
                    if path == "git/ref/heads/main":
                        calls[0] += 1
                        if calls[0] == 2:
                            return {"object":{"sha":"0"*40}}
                    return result
                with patch.object(api,"get",side_effect=changed_main):
                    with self.assertRaisesRegex(ValueError,"Main or merge identity changed"):
                        assess_set()
                self.assertEqual(calls[0],2)
                reviews[0]["state"] = "DISMISSED"
                result = impact.assess(api,archive,digest,policy)
                self.assertEqual(result["findings"],[{"kind":"current-successor-review-unverified"}])
                self.assertFalse(result["successorReviewObservedCurrent"])
                self.assertEqual(assess_set()["findings"],[
                    {"kind":"current-successor-review-unverified"}])
                reviews[0] = review(5,20,payload)
                result = impact.assess(api,archive,digest,policy)
                self.assertEqual(result["findings"],[{"kind":"archived-successor-review-changed"}])
                reviews[0] = review(5,10,payload)
                changed = json.loads(policy)
                changed["revalidatorIds"] = [6]
                result = impact.assess(api,archive,digest,v.canonical(changed))
                self.assertEqual({f["kind"] for f in result["findings"]},
                                 {"policy-changed","current-successor-review-unverified"})
                # Internally coherent synthetic archive with one dependency
                # omitted. The independently rebuilt closure must reject it.
                with zipfile.ZipFile(archive) as bundle:
                    retained = json.loads(bundle.read("record.json"))
                att = retained["result"]["publicationAuthority"]["successorRevalidation"]
                del att["binding"]["dependencyClosure"]["ice"]
                altered_review = review(5,10,att["binding"])
                att["reviews"] = v.select_review([altered_review],att["binding"],{5},{1})
                retained["successorReviewObservations"] = [altered_review]
                altered, altered_digest = evidence.write_archive(
                    Path(tmp),retained,policy,{"qa.json":raw})
                with self.assertRaisesRegex(ValueError,"Historical successor dependency closure mismatch"):
                    impact.assess(api,altered,altered_digest,policy)
                # Legacy evidence remains readable but is not silently treated
                # as retaining original authenticated review observations.
                with zipfile.ZipFile(archive) as bundle:
                    retained = json.loads(bundle.read("record.json"))
                retained["version"] = 1
                del retained["successorReviewObservations"]
                legacy, legacy_digest = evidence.write_archive(
                    Path(tmp),retained,policy,{"qa.json":raw})
                result = impact.assess(api,legacy,legacy_digest,policy)
                self.assertEqual(result["findings"],[{"kind":"historical-successor-observations-missing"}])
                # One damaged dependency is reported once, not once per gate.
                _,_,dep_path = pub.describe(dep_files,SPECS)
                name = next(k for k in dep_files if k!="candidate.json")
                api.git("rm",dep_path+"/"+name)
                api.git("commit","-m","Synthetic dependency damage")
                report = assess_set()
                self.assertEqual([(f["kind"],f["stage"]) for f in report["findings"]],
                                 [("dependency-changed","current")])
                self.assertFalse(report["promotionAuthorized"])


    def test_all_five_kinds_and_immutable_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            api = LocalGitAPI(root)
            selection = {}
            # Rigged wildlife/character model contracts have separate visual fixture tests.
            supported = [a for a,s in SPECS.items() if not s.get("rig")]
            for asset in supported:
                rev, files = fixture(asset)
                api.lose_response = asset == "ice-floe-a"
                receipt = api.install(files)
                selection[asset] = rev
                self.assertEqual(receipt["revision"], rev)
                self.assertFalse(receipt["artisticAcceptance"])
            self.assertEqual(api.ref_writes, len(supported))
            source = preview.GitSource(api.main(), root)
            report, objects = preview.build(source, selection)
            self.assertEqual({r["kind"] for r in report["assets"]}, {"model","material","effect","audio","ui"})
            self.assertEqual(set(report["missing"]), {"polar-bear-cub","arctic-fish"})
            self.assertFalse(report["releaseReady"])
            first, second = root/"one.zip", root/"two.zip"
            digest = preview.write_package(first, report, objects)
            self.assertEqual(preview.write_package(second, report, objects), digest)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            self.assertEqual(preview.verify_package(first, digest, api.main()), report)

    def test_authoritative_projection_lost_response_and_exact_receipt(self):
        from authority import Authority, initialize, Refused
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"repo"
            root.mkdir()
            api=LocalGitAPI(root)
            path=Path(tmp)/"private.db"
            initialize(path,MANIFEST,[1,2])
            now=[1000000]
            store=Authority(path,MANIFEST,[1,2],api,lambda:now[0])
            base=api.main()
            revision,files=fixture("game-hud")
            claim=store.change(1,"game-hud","1"*32,b"a"*32,"claim",ttl=60)
            receipt=store.submit(1,"game-hud","2"*32,b"a"*32,claim["fence"],base,files)
            self.assertEqual(api.ref_writes,0)
            self.assertEqual(store.reconcile_projections(api)["findings"][0]["status"],"unprepared-no-ref")
            now[0]+=60000
            store.change(2,"game-hud","3"*32,b"b"*32,"claim")
            # Authority receipt was committed before expiry; downstream recovery
            # is not permission for the old producer to submit a second revision.
            api.git("commit","--allow-empty","-m","Advance isolated main")
            api.lose_response=True
            # Simulate crash after ref creation but before the projection receipt.
            original_transaction=store.transaction
            from contextlib import contextmanager
            @contextmanager
            def interrupted():
                with original_transaction() as db:
                    yield db
                    if db.execute("SELECT 1 FROM projections").fetchone():
                        raise RuntimeError("interrupted projection receipt")
            with patch.object(store,"transaction",side_effect=interrupted):
                with self.assertRaisesRegex(RuntimeError,"interrupted projection receipt"):
                    store.project("2"*32,api)
            self.assertEqual(store.pending_projections(),["2"*32])
            self.assertIsNotNone(store.projection_intent("2"*32))
            self.assertIsNone(store.projection("2"*32))
            observation=store.reconcile_projections(api)["findings"][0]
            self.assertEqual(observation["status"],"prepared-ref-exact-verified")
            self.assertFalse(observation["baseCurrent"])
            projected=store.project("2"*32,api)
            self.assertEqual(api.ref_writes,1)
            self.assertEqual(store.project("2"*32,api),projected)
            self.assertEqual(api.ref_writes,1)
            head=projected["git"]["commit"]
            self.assertEqual(store.verify_publication(api,"game-hud",revision,base,head,1)["authority"],receipt)
            self.assertEqual(store.reconcile_projections(api)["findings"][0]["status"],"completed-exact-verified")
            self.assertEqual(store.audit_state()["projections"],1)
            with self.assertRaisesRegex(Refused,"PUBLICATION_BINDING_MISMATCH"):
                store.verify_publication(api,"game-hud",revision,api.main(),head,1)
            branch=projected["git"]["branch"]
            api.git("update-ref","refs/heads/"+branch,api.main(),head)
            self.assertEqual(store.reconcile_projections(api)["findings"][0]["status"],"completed-ref-conflict")
            with self.assertRaisesRegex(Refused,"PROJECTION_REF_CHANGED"):
                store.verify_publication(api,"game-hud",revision,base,head,1)
            with self.assertRaisesRegex(Refused,"PROJECTION_REF_CHANGED"):
                store.project("2"*32,api)
            self.assertEqual(store.telemetry()["gitProjections"],1)
            self.assertEqual(store.pending_projections(),[])
            self.assertGreaterEqual(store.telemetry()["recoveryOperations"],1)

    def test_remote_reconciliation_paginates_without_hiding_later_records(self):
        from authority import Authority, initialize, Refused
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"repo"
            root.mkdir()
            api=LocalGitAPI(root)
            path=Path(tmp)/"private.db"
            initialize(path,MANIFEST,[1,2])
            store=Authority(path,MANIFEST,[1,2],api,lambda:1000000)
            base=api.main()
            # Deliberately insert in the opposite order to immutable request keys.
            for asset,claim_id,request in (("game-hud","1"*32,"e"*32),
                                           ("ice-floe-a","3"*32,"2"*32)):
                _,files=fixture(asset)
                claim=store.change(1,asset,claim_id,b"a"*32,"claim")
                store.submit(1,asset,request,b"a"*32,claim["fence"],base,files)
            first=store.reconcile_projections(api,limit=1)
            self.assertEqual(first["totalPublications"],2)
            self.assertEqual(first["findings"][0]["requestId"],"2"*32)
            self.assertEqual(first["nextCursor"],"2"*32)
            self.assertEqual(first["remainingAfterPage"],1)
            self.assertFalse(first["complete"])
            second=store.reconcile_projections(api,limit=1,after=first["nextCursor"])
            self.assertEqual(second["findings"][0]["requestId"],"e"*32)
            self.assertIsNone(second["nextCursor"])
            self.assertEqual(second["remainingAfterPage"],0)
            self.assertFalse(second["complete"])
            self.assertFalse(second["crossPageAtomic"])
            self.assertTrue(store.reconcile_projections(api,limit=2)["complete"])
            with self.assertRaisesRegex(Refused,"INVALID_CURSOR"):
                store.reconcile_projections(api,limit=1,after="f"*32)
            self.assertEqual(api.ref_writes,0)

    def test_successor_revalidation_requires_new_independent_exact_base_review(self):
        from authority import Authority, initialize
        from successor_revalidation import prepare,record,verify_for_acceptance
        from verify_acceptance import REPO,GATES,receipt_payload,verify,sha
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"repo"
            root.mkdir()
            api=LocalGitAPI(root)
            path=Path(tmp)/"private.db"
            initialize(path,MANIFEST,[1,2])
            store=Authority(path,MANIFEST,[1,2],api,lambda:1000000)
            old=api.main()
            revision,files=fixture("game-hud")
            claim=store.change(1,"game-hud","1"*32,b"a"*32,"claim")
            original=store.submit(1,"game-hud","2"*32,b"a"*32,claim["fence"],old,files)
            projected=store.project("2"*32,api)
            head=projected["git"]["commit"]
            api.git("commit","--allow-empty","-m","Advance main independently")
            base=api.main()
            policy=json.dumps({"version":2,"repository":REPO,"producerIds":[1,2],
                  "revalidatorIds":[6],"gates":{g:{"reviewerIds":[i],
                  "criteriaSHA256":"a"*64,"requiredEvidence":["qa.json"]}
                  for i,g in enumerate(GATES,3)}}).encode()
            reviews=[]
            old_get=api.get
            def get(path):
                if path=="pulls/1":
                    return {"state":"open","head":{"sha":head,"repo":{"full_name":REPO}},
                            "base":{"sha":api.main(),"ref":"main","repo":{"full_name":REPO}},
                            "user":{"id":1}}
                if path=="pulls/1/reviews?per_page=100":
                    return list(reviews)
                if path=="pulls/1/files?per_page=100":
                    _,_,candidate_path=pub.describe(files,SPECS)
                    return [{"filename":candidate_path+"/"+name,"status":"added"} for name in files]
                return old_get(path)
            args=(store,api,1,"game-hud",revision,base,head,1,policy)
            with patch.object(api,"get",side_effect=get):
                payload,_=prepare(*args)
                def review(uid,body):
                    return {"id":7,"state":"APPROVED","commit_id":head,
                            "submitted_at":"2026-01-01T00:00:00Z",
                            "user":{"id":uid,"type":"User","login":"synthetic"},
                            "body":json.dumps(dict(body,reviewerId=uid))}
                reviews[:]=[review(1,payload)]
                with self.assertRaisesRegex(ValueError,"No current"):
                    record(*args)
                reviews[:]=[review(6,dict(payload,base=old))]
                with self.assertRaisesRegex(ValueError,"No current"):
                    record(*args)
                reviews[:]=[review(6,payload)]
                with self.assertRaisesRegex(ValueError,"SUCCESSOR_ATTESTATION_MISSING"):
                    verify_for_acceptance(*args)
                attestation=record(*args)
                self.assertEqual(record(*args),attestation)
                result=verify_for_acceptance(*args)
                self.assertEqual(result["authority"],original)
                self.assertEqual(result["gitProjection"],projected)
                self.assertEqual(result["successorRevalidation"],attestation)
                self.assertEqual(api.ref_writes,1)
                # Full acceptance still requires a separate exact-new-base gate approval.
                evidence=Path(tmp)/"evidence"
                evidence.mkdir()
                (evidence/"qa.json").write_bytes(b"synthetic evidence")
                gate_payload=receipt_payload(1,head,"game-hud",revision,"structural",None,
                    sha(files["candidate.json"]),{k:sha(v) for k,v in files.items() if k!="candidate.json"},
                    {"qa.json":sha(b"synthetic evidence")},"a"*64,sha(policy),
                    base=base,inventory_hash=sha(MANIFEST))
                reviews.append(review(3,dict(gate_payload,base=old)))
                with self.assertRaisesRegex(ValueError,"No current"):
                    verify(api,1,head,"game-hud",revision,"structural",policy,evidence,store)
                reviews[-1]=review(3,gate_payload)
                gate=verify(api,1,head,"game-hud",revision,"structural",policy,evidence,store)
                self.assertEqual(gate["publicationAuthority"]["successorRevalidation"],attestation)
                self.assertFalse(gate["promotionAuthorized"])
                # Gate dismissal or evidence mutation during the second authority
                # verification must invalidate the result, even if the successor
                # revalidator remains approved and the authority bytes are intact.
                from unittest.mock import patch as patch_call
                original_verify = store.verify_publication
                for mutation, error in (
                    (lambda: reviews[-1].update(state="DISMISSED"), "Reviews changed"),
                    (lambda: (evidence/"qa.json").write_bytes(b"changed"), "Evidence changed"),
                ):
                    calls = []
                    def verify_with_mutation(*a, **kw):
                        result = original_verify(*a, **kw)
                        calls.append(1)
                        if len(calls) == 2:
                            mutation()
                        return result
                    with patch_call.object(store, "verify_publication", side_effect=verify_with_mutation):
                        with self.assertRaisesRegex(ValueError, error):
                            verify(api,1,head,"game-hud",revision,"structural",policy,evidence,store)
                    self.assertEqual(len(calls), 2)
                    reviews[-1] = review(3,gate_payload)
                    (evidence/"qa.json").write_bytes(b"synthetic evidence")
                self.assertEqual(store.audit_state()["successorAttestations"],1)
                reviews[0]["state"]="DISMISSED"
                with self.assertRaisesRegex(ValueError,"No current"):
                    verify_for_acceptance(*args)
                reviews[:]=[review(6,payload)]
                api.git("commit","--allow-empty","-m","Advance again")
                with self.assertRaisesRegex(ValueError,"SUCCESSOR_PR_CHANGED"):
                    verify_for_acceptance(*args)
            self.assertEqual(store.publication_bytes("2"*32)[0],original)
            self.assertEqual(store.projection("2"*32),projected)
            with store.read_transaction() as db:
                self.assertEqual(db.execute("SELECT count(*) FROM successor_attestations").fetchone()[0],1)
            # Corrupt an immutable attestation and require the local audit to refuse.
            with store.transaction() as db:
                db.execute("UPDATE successor_attestations SET receipt=?",(b"{}",))
            with self.assertRaisesRegex(ValueError,"STATE_CORRUPT"):
                store.audit_state()

    def test_successor_revalidation_refuses_rewrite_collision_and_drift(self):
        from authority import Authority, initialize
        from successor_revalidation import prepare,record
        from verify_acceptance import REPO,GATES
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"repo"
            root.mkdir()
            api=LocalGitAPI(root)
            dep,dep_files=fixture("ice")
            api.install(dep_files)
            _,_,dep_path=pub.describe(dep_files,SPECS)
            path=Path(tmp)/"private.db"
            initialize(path,MANIFEST,[1])
            store=Authority(path,MANIFEST,[1],api,lambda:1000000)
            old=api.main()
            revision,files=fixture("game-hud",[("ice",dep)])
            claim=store.change(1,"game-hud","1"*32,b"a"*32,"claim")
            original=store.submit(1,"game-hud","2"*32,b"a"*32,claim["fence"],old,files)
            projected=store.project("2"*32,api)
            head=projected["git"]["commit"]
            policy=json.dumps({"version":2,"repository":REPO,"producerIds":[1],
                  "revalidatorIds":[5],"gates":{g:{"reviewerIds":[i],
                  "criteriaSHA256":"a"*64,"requiredEvidence":["qa.json"]}
                  for i,g in enumerate(GATES,2)}}).encode()
            old_get=api.get
            def get(path):
                if path=="pulls/1":
                    return {"state":"open","head":{"sha":head,"repo":{"full_name":REPO}},
                            "base":{"sha":api.main(),"ref":"main","repo":{"full_name":REPO}},
                            "user":{"id":1}}
                if path=="pulls/1/reviews?per_page=100":
                    raise AssertionError("Refused successor must not reach review selection")
                return old_get(path)
            def commit_change(relative,data):
                (root/relative).write_bytes(data)
                api.git("add",relative)
                api.git("commit","-m","Synthetic main change")
            def rewrite():
                # Same tree as the original base, but history no longer contains it.
                orphan=api.git("commit-tree",old+"^{tree}","-m","Rewritten main").decode().strip()
                api.git("reset","--hard",orphan)
            def remove_dependency():
                api.git("rm","-r",dep_path)
                api.git("commit","-m","Synthetic dependency removal")
            asset_file=next(k for k in dep_files if k!="candidate.json")
            scenarios=(
                ("rewritten history",rewrite,"SUCCESSOR_ANCESTRY_UNPROVEN"),
                ("inventory",lambda:commit_change(pub.MANIFEST,MANIFEST+b"\n"),"STALE_INVENTORY"),
                ("collision",lambda:api.git("merge","--ff-only",head),"SUCCESSOR_CANDIDATE_COLLISION"),
                # Still a valid descriptor for the same revision, but different bytes.
                ("dependency descriptor",lambda:commit_change(dep_path+"/candidate.json",
                    dep_files["candidate.json"]+b"\n"),"SUCCESSOR_DEPENDENCY_CHANGED"),
                ("dependency bytes",lambda:commit_change(dep_path+"/"+asset_file,b"changed"),
                    "File checksum mismatch"),
                ("dependency absent",remove_dependency,"Dependency absent from pinned main"),
            )
            with patch.object(api,"get",side_effect=get):
                for name,advance,error in scenarios:
                    with self.subTest(name):
                        api.git("reset","--hard",old)
                        advance()
                        args=(store,api,1,"game-hud",revision,api.main(),head,1,policy)
                        with self.assertRaisesRegex(ValueError,error):
                            record(*args)
                # Control: the same candidate stays eligible after a harmless advance.
                api.git("reset","--hard",old)
                api.git("commit","--allow-empty","-m","Unrelated main advance")
                payload,_=prepare(store,api,1,"game-hud",revision,api.main(),head,1,policy)
                self.assertEqual(set(payload["dependencyClosure"]),{"ice","game-hud"})
            self.assertEqual(store.audit_state()["successorAttestations"],0)
            self.assertEqual(store.publication_bytes("2"*32)[0],original)
            self.assertEqual(store.projection("2"*32),projected)

    def test_unrecorded_identical_branch_is_not_adopted(self):
        from authority import Authority, initialize, Refused
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"repo"
            root.mkdir()
            api=LocalGitAPI(root)
            path=Path(tmp)/"private.db"
            initialize(path,MANIFEST,[1,2])
            store=Authority(path,MANIFEST,[1,2],api,lambda:1000000)
            base=api.main()
            revision,files=fixture("game-hud")
            claim=store.change(1,"game-hud","1"*32,b"a"*32,"claim")
            store.submit(1,"game-hud","2"*32,b"a"*32,claim["fence"],base,files)
            rogue=pub.publish(api,base,files,MANIFEST)
            self.assertEqual(store.reconcile_projections(api)["findings"][0]["status"],"unrecorded-ref-conflict")
            with self.assertRaisesRegex(Refused,"UNRECORDED_PROJECTION_REF"):
                store.project("2"*32,api)
            self.assertIsNone(store.projection_intent("2"*32))
            self.assertIsNone(store.projection("2"*32))
            self.assertEqual(store.pending_projections(),["2"*32])
            self.assertEqual(store.telemetry()["projectionConflicts"],1)
            self.assertEqual(api.ref_writes,1)

    def test_conflicting_closure_refused_before_any_new_ref(self):
        with tempfile.TemporaryDirectory() as tmp:
            api = LocalGitAPI(Path(tmp))
            a, fa = fixture("snow", label="First synthetic revision")
            b, fb = fixture("snow", label="Second synthetic revision")
            api.install(fa)
            api.install(fb)
            left, fl = fixture("ice", [("snow",a)])
            right, fr = fixture("water", [("snow",b)])
            api.install(fl)
            api.install(fr)
            _, root = fixture("game-hud", [("ice",left),("water",right)])
            count = api.ref_writes
            with self.assertRaisesRegex(ValueError, "Conflicting dependency revisions"):
                pub.publish(api, api.main(), root, MANIFEST)
            self.assertEqual(api.ref_writes, count)
            with self.assertRaisesRegex(ValueError, "Conflicting dependency revisions"):
                preview.build(preview.GitSource(api.main(), Path(tmp)), {"ice":left,"water":right})

    def test_dependency_on_older_root_revision_refused_everywhere(self):
        # The two root revisions are distinct (ID, revision) pairs, so only a
        # one-revision-per-ID closure rule can detect this selection.
        with tempfile.TemporaryDirectory() as tmp:
            api = LocalGitAPI(Path(tmp))
            older, old_files = fixture("game-hud", label="Older synthetic root")
            api.install(old_files)
            ice, ice_files = fixture("ice", [("game-hud",older)])
            api.install(ice_files)
            newer, files = fixture("game-hud", [("ice",ice)], label="Newer synthetic root")
            count = api.ref_writes
            with self.assertRaisesRegex(ValueError, "Conflicting dependency revisions: game-hud"):
                pub.publish(api, api.main(), files, MANIFEST)
            self.assertEqual(api.ref_writes, count)
            # Distribution refuses it even if such bytes reached the tree.
            _, _, path = pub.describe(files, SPECS)
            (Path(tmp)/path).mkdir(parents=True)
            for name, data in files.items():
                (Path(tmp)/path/name).write_bytes(data)
            api.git("add", path)
            api.git("commit", "-m", "Synthetic unpublished candidate")
            # Its traversal is keyed by asset ID, so the same defect reads as a cycle.
            with self.assertRaisesRegex(ValueError, "Dependency cycle"):
                preview.build(preview.GitSource(api.main(), Path(tmp)), {"game-hud":newer})

if __name__ == "__main__":
    unittest.main()
