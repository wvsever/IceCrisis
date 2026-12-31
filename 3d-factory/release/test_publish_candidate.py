import json
import hashlib
import unittest
from unittest.mock import patch
import publish_candidate as p

MAIN = "a" * 40
BASE_TREE = "b" * 40
NEW_TREE = "c" * 40
COMMIT = "d" * 40
REV = "e" * 64
ASSET = {"id": "iceberg", "category": "environment", "kind": "model"}
MANIFEST = json.dumps({"assets": [ASSET]}).encode()

def fixture():
    files = {"model.glb": b"\x00\xffglTF", "master.blend": b"BLENDER\x00\xff"}
    files["candidate.json"] = json.dumps({"id": "iceberg", "revision": REV,
        "runtime": {"path": "model.glb", "sha256": hashlib.sha256(files["model.glb"]).hexdigest()},
        "source": {"path": "master.blend", "sha256": hashlib.sha256(files["master.blend"]).hexdigest()},
        "dependencies": []}).encode()
    return files

class FakeAPI:
    def __init__(self):
        self.ref = None
        self.main = MAIN
        self.blobs = {}
        self.writes = []
        self.lose_response = False
        self.corrupt = False
        self.parent = MAIN

    def get(self, path):
        if path == "git/ref/heads/main":
            return {"object": {"sha": self.main}}
        if path.startswith("git/ref/heads/arctic-leap/"):
            if self.ref is None:
                raise ValueError("HTTP 404")
            return {"object": {"sha": self.ref}}
        if path == "git/commits/" + MAIN:
            return {"sha": MAIN, "tree": {"sha": BASE_TREE}}
        if path == "git/commits/" + COMMIT:
            return {"sha": COMMIT, "tree": {"sha": NEW_TREE}, "parents": [{"sha": self.parent}]}
        if path.startswith("git/blobs/"):
            sha = path.split("/")[-1]
            if sha not in self.blobs:
                raise ValueError("HTTP 404")
            b = self.blobs[sha]
            if self.corrupt:
                b = b"x" + b
            return {**p.payload(b), "sha": sha, "size": len(b)}
        raise AssertionError(path)

    def call(self, method, path, body):
        self.writes.append((method, path))
        assert method == "POST"
        if path == "git/blobs":
            b = p.base64.b64decode(body["content"])
            sha = p.digest(b)["sha"]
            self.blobs[sha] = b
            return {"sha": sha}
        if path == "git/trees":
            assert body["base_tree"] == BASE_TREE
            assert len(body["tree"]) == 3
            assert all(e["path"].startswith(p.PREFIX + "environment/iceberg/" + REV + "/") for e in body["tree"])
            return {"sha": NEW_TREE}
        if path == "git/commits":
            return {"sha": COMMIT}
        if path == "git/refs":
            assert self.ref is None
            self.ref = body["sha"]
            if self.lose_response:
                raise ValueError("network failure")
            return {}
        raise AssertionError(path)

class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.api = FakeAPI()
        self.files = fixture()

    def publish(self):
        def lookup(api, tree, path):
            return {"manifest": True} if path == p.MANIFEST else None
        def verify(api, commit, tree, records, scoped):
            for name, data in scoped.items():
                p.verify_blob(api, records[name]["sha"], data)
        with patch.object(p, "lookup", side_effect=lookup), patch.object(p, "read_remote", return_value=MANIFEST), patch.object(p, "exact_directory"), patch.object(p, "verify_commit", side_effect=verify):
            return p.publish(self.api, MAIN, self.files, MANIFEST, validate=lambda *a: None)

    def test_exact_bytes_and_idempotent_retry(self):
        receipt = self.publish()
        self.assertEqual(receipt["commit"], COMMIT)
        self.assertFalse(receipt["artisticAcceptance"])
        self.assertEqual(len(receipt["verified"]), 3)
        self.assertEqual(self.publish(), receipt)
        self.assertEqual(self.api.writes.count(("POST", "git/refs")), 1)
        self.assertEqual(self.api.writes.count(("POST", "git/commits")), 1)

    def test_interrupted_ref_response(self):
        self.api.lose_response = True
        self.assertEqual(self.publish()["commit"], COMMIT)

    def test_stale_main(self):
        self.api.main = "f" * 40
        with self.assertRaisesRegex(ValueError, "main changed"):
            self.publish()
        self.assertFalse(self.api.writes)

    def test_conflicting_branch(self):
        self.api.ref = COMMIT
        self.api.parent = "f" * 40
        with self.assertRaisesRegex(ValueError, "Conflicting or stale"):
            self.publish()
        self.assertNotIn(("POST", "git/refs"), self.api.writes)

    def test_checksum_mismatch(self):
        self.files["model.glb"] += b"x"
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.publish()
        self.assertFalse(self.api.writes)

    def test_extra_file(self):
        self.files["unauthorized.txt"] = b"x"
        with self.assertRaisesRegex(ValueError, "unexpected"):
            self.publish()

    def test_missing_dependency(self):
        m = json.loads(self.files["candidate.json"])
        m["dependencies"] = [{"id": "fish", "revision": REV}]
        self.files["candidate.json"] = json.dumps(m).encode()
        with patch.object(p, "lookup", return_value=None):
            with self.assertRaisesRegex(ValueError, "Dependency absent"):
                p.check_dependencies(self.api, BASE_TREE, self.files, {"iceberg": ASSET, "fish": {"id": "fish", "category": "wildlife", "kind": "model"}}, lambda *a: None)

    def test_corrupt_readback(self):
        self.api.corrupt = True
        with self.assertRaisesRegex(ValueError, "Read-back mismatch"):
            self.publish()
        self.assertIsNone(self.api.ref)

    def test_nonmodel_complete_roles(self):
        image = b"actual PNG bytes would be checked by canonical validator"
        digest = hashlib.sha256(image).hexdigest()
        spec = {"id": "game-hud", "category": "ui", "kind": "ui", "roles": ["hud"]}
        m = {"id": "game-hud", "kind": "ui", "revision": REV, "dependencies": [],
             "files": [{"role": "hud", "runtime": {"path": "hud.png", "sha256": digest},
                        "source": {"path": "master.png", "sha256": digest}}]}
        files = {"candidate.json": json.dumps(m).encode(), "hud.png": image, "master.png": image}
        _, _, destination = p.describe(files, {"game-hud": spec})
        self.assertEqual(destination, p.PREFIX + "ui/game-hud/" + REV)
        del files["master.png"]
        with self.assertRaisesRegex(ValueError, "checksum"):
            p.describe(files, {"game-hud": spec})

    def test_nonmodel_conflicting_case_path(self):
        b = b"binary"
        digest = hashlib.sha256(b).hexdigest()
        spec = {"id": "game-hud", "category": "ui", "kind": "ui", "roles": ["hud"]}
        m = {"id": "game-hud", "kind": "ui", "revision": REV, "dependencies": [],
             "files": [{"role": "hud", "runtime": {"path": "hud.png", "sha256": digest},
                        "source": {"path": "HUD.png", "sha256": digest}}]}
        with self.assertRaisesRegex(ValueError, "Invalid file name"):
            p.describe({"candidate.json": json.dumps(m).encode(), "hud.png": b, "HUD.png": b}, {"game-hud": spec})

    def test_duplicate_descriptor_properties_refused(self):
        files=fixture()
        files["candidate.json"]=files["candidate.json"].replace(b'{"id":',b'{"id":"wrong","id":',1)
        with self.assertRaisesRegex(ValueError,"Duplicate JSON property"):
            p.describe(files,{"iceberg":ASSET})

    def test_oversized_descriptor(self):
        self.files["candidate.json"] = b"x" * 65537
        with self.assertRaisesRegex(ValueError, "oversized"):
            self.publish()

if __name__ == "__main__":
    unittest.main()
