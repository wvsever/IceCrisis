"""Publication transaction tests against a deterministic in-memory Git API."""
import base64
import hashlib
import io
import json
import unittest
from types import SimpleNamespace
from pathlib import Path
from PIL import Image, ImageDraw
from publish_artwork import publish, digest


def sheet():
    im = Image.new("RGBA", (1448, 1086))
    d = ImageDraw.Draw(im)
    for i in range(8):
        x, y = i % 4 * 362, i // 4 * 543
        d.rectangle((x+30, y+30, x+130+i, y+130), fill=(i*25, 30, 150, 255))
    b = io.BytesIO()
    im.save(b, format="PNG")
    return b.getvalue()


class FakeAPI:
    repo = "wvsever/IceCrisis"
    main = "a"*40

    def __init__(self):
        self.blobs, self.trees, self.commits, self.refs = {}, {}, {}, {}
        self.writes = []
        manifest = (Path(__file__).resolve().parents[1] / "manifest.json").read_bytes()
        sha = digest(manifest)["sha"]
        self.blobs[sha] = manifest
        self.root = self.make_tree({"manifest.json": sha})
        self.commits[self.main] = {"sha": self.main, "tree": {"sha": self.root}, "parents": []}
        self.refs["main"] = self.main
        self.fail_create = False
        self.race = False

    def make_tree(self, entries):
        sha = hashlib.sha1(json.dumps(entries, sort_keys=True).encode()).hexdigest()
        self.trees[sha] = dict(entries)
        return sha

    def listing(self, entries):
        names = {}
        for path, sha in entries.items():
            first, sep, remainder = path.partition("/")
            if sep:
                names.setdefault(first, {})[remainder] = sha
            else:
                names[first] = sha
        return {"tree": [{"path": p, "type": "tree", "sha": self.make_tree(v)} if isinstance(v, dict)
                         else {"path": p, "type": "blob", "mode": "100644", "sha": v, "size": len(self.blobs[v])}
                         for p, v in names.items()]}

    def get(self, path):
        if path.startswith("git/ref/heads/"):
            ref = path.removeprefix("git/ref/heads/")
            if ref not in self.refs:
                raise ValueError("HTTP 404")
            return {"object": {"sha": self.refs[ref]}}
        if path.startswith("pulls?"):
            return []
        if path.startswith("git/commits/"):
            return self.commits[path.split("/")[-1]]
        if path.startswith("git/trees/"):
            return self.listing(self.trees[path.split("/")[-1]])
        if path.startswith("git/blobs/"):
            sha = path.split("/")[-1]
            if sha not in self.blobs:
                raise ValueError("HTTP 404")
            b = self.blobs[sha]
            return {"sha": sha, "encoding": "base64", "size": len(b), "content": base64.b64encode(b).decode()}
        if path.startswith("compare/"):
            head = path.split("...")[-1]
            return {"merge_base_commit": {"sha": self.main}, "total_commits": 1,
                    "files": [{"filename": p, "status": "added"} for p in self.trees[self.commits[head]["tree"]["sha"]] if p != "manifest.json"]}
        raise AssertionError(path)

    def call(self, method, path, body=None):
        self.writes.append((method, path))
        assert not path.startswith("pulls"), "PR mutation attempted"
        if path == "git/blobs":
            data = base64.b64decode(body["content"], validate=True)
            sha = digest(data)["sha"]
            self.blobs[sha] = data
            return {"sha": sha}
        if path == "git/trees":
            entries = dict(self.trees[body["base_tree"]])
            entries.update({e["path"]: e["sha"] for e in body["tree"]})
            return {"sha": self.make_tree(entries)}
        if path == "git/commits":
            sha = hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()
            self.commits[sha] = {"sha": sha, "tree": {"sha": body["tree"]},
                                 "parents": [{"sha": p} for p in body["parents"]]}
            return {"sha": sha}
        if path == "git/refs":
            ref = body["ref"].removeprefix("refs/heads/")
            self.refs[ref] = body["sha"]
            if self.fail_create:
                raise ValueError("Simulated response lost after successful ref creation")
            return {}
        if path.startswith("git/refs/heads/"):
            ref = path.removeprefix("git/refs/heads/")
            assert body["force"] is False
            if self.race:
                # A competitor advanced the ref after the preflight GET.
                self.refs[ref] = "b"*40
                raise ValueError("HTTP 422 non-fast-forward")
            self.refs[ref] = body["sha"]
            return {}
        raise AssertionError(path)


class PublicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        b = sheet()
        cls.files = {f"candidates/characters/{role}-{s}.png": b
                     for role in ("lead", "project-manager") for s in "ab"}

    def args(self, head=None):
        return SimpleNamespace(role=["lead", "project-manager"], sheet=[], branch="artwork/factory-test",
                               expected_main=FakeAPI.main, expected_head=head, pr=None,
                               title="test", notes="test", issue=16)

    def test_multirole_branch_only_and_idempotent_retry(self):
        api = FakeAPI()
        first = publish(api, self.args(), self.files)
        self.assertEqual(len(first["verified"]), 4)
        self.assertFalse(first["unchanged"])
        api.writes.clear()
        second = publish(api, self.args(first["commit"]), self.files)
        self.assertTrue(second["unchanged"])
        self.assertEqual(second["commit"], first["commit"])
        self.assertEqual(api.writes, [("POST", "git/trees")])

    def test_response_lost_recovery_requires_inspected_head(self):
        api = FakeAPI()
        api.fail_create = True
        with self.assertRaisesRegex(ValueError, "response lost"):
            publish(api, self.args(), self.files)
        head = api.refs["artwork/factory-test"]
        with self.assertRaisesRegex(ValueError, "not pinned"):
            publish(api, self.args(), self.files)
        self.assertTrue(publish(api, self.args(head), self.files)["unchanged"])

    def test_stale_head_and_concurrent_non_fast_forward(self):
        api = FakeAPI()
        first = publish(api, self.args(), self.files)
        updated = {**self.files, "validation/role-identity/report.json": b'{"revision":2}'}
        api.writes.clear()
        with self.assertRaisesRegex(ValueError, "head changed"):
            publish(api, self.args("c"*40), updated)
        self.assertFalse(api.writes)
        api.race = True
        with self.assertRaisesRegex(ValueError, "non-fast-forward"):
            publish(api, self.args(first["commit"]), updated)
        self.assertEqual(api.refs["artwork/factory-test"], "b"*40)

    def test_corrupt_blob_fails_before_ref_write(self):
        api = FakeAPI()
        data = next(iter(self.files.values()))
        api.blobs[digest(data)["sha"]] = b"corrupt"
        with self.assertRaisesRegex(ValueError, "Read-back mismatch"):
            publish(api, self.args(), self.files)
        self.assertFalse(any("refs" in path for _, path in api.writes))

    def test_pinned_main_manifest_guard(self):
        api = FakeAPI()
        different = b"{}"
        sha = digest(different)["sha"]
        api.blobs[sha] = different
        api.commits[api.main]["tree"]["sha"] = api.make_tree({"manifest.json": sha})
        with self.assertRaisesRegex(ValueError, "manifest differs"):
            publish(api, self.args(), self.files)
        self.assertFalse(api.writes)

    def test_preserve_existing_review_script_without_authorizing_write(self):
        api = FakeAPI()
        first = publish(api, self.args(), self.files)
        old = api.commits[first["commit"]]["tree"]["sha"]
        script = b"print('historical review')"
        sha = digest(script)["sha"]
        api.blobs[sha] = script
        newtree = api.make_tree({**api.trees[old], "validation/role-identity/generate.py": sha})
        previous = api.call("POST", "git/commits", {"message": "historical script", "tree": newtree, "parents": [first["commit"]]})["sha"]
        api.refs["artwork/factory-test"] = previous
        self.assertTrue(publish(api, self.args(previous), self.files)["unchanged"])
        with self.assertRaisesRegex(ValueError, "out-of-scope"):
            publish(api, self.args(previous), {**self.files, "validation/role-identity/generate.py": script})
