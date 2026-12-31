import json
import tempfile
import unittest
import zipfile
from pathlib import Path
import runtime_preview as p

HEAD = "a" * 40
REV = "b" * 64
REV2 = "c" * 64

class Fixture:
    head = HEAD
    def __init__(self):
        self.specs = [{"id": a, "category": "environment", "kind": "model", "required": True} for a in ("iceberg", "ice-floe-a")]
        self.files = {}
        for s in self.specs:
            self.add(s["id"], REV)
    def add(self, asset, rev, deps=()):
        glb = b"test-fixture-binary\x00\xff"
        master = b"test-fixture-master\x00\xfe"
        m = {"id": asset, "revision": rev, "runtime": {"path": "model.glb", "sha256": p.sha(glb)},
             "source": {"path": "source.blend", "sha256": p.sha(master)}, "dependencies": list(deps)}
        self.files[p.PREFIX + "environment/" + asset + "/" + rev] = {"candidate.json": p.canonical(m), "model.glb": glb, "source.blend": master}
    def inventory(self):
        return p.canonical({"assets": self.specs})
    def candidate(self, prefix):
        return self.files[prefix]

class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.source = Fixture()
    def build(self, selection):
        return p.build(self.source, selection, validate=lambda *a: None)
    def test_dependency_closure_and_dedup(self):
        self.source.add("iceberg", REV, [{"id": "ice-floe-a", "revision": REV}])
        m, objects = self.build({"iceberg": REV})
        self.assertEqual(len(m["assets"]), 2)
        self.assertEqual(len(objects), 1)
        self.assertEqual(m["missing"], [])
        self.assertGreater(m["deduplicatedBytes"], 0)
        self.assertFalse(m["releaseReady"])
        self.assertTrue(all(k.endswith(".glb") for k in objects))
    def test_missing_and_no_acceptance_claim(self):
        m, _ = self.build({"iceberg": REV})
        self.assertEqual(m["missing"], ["ice-floe-a"])
        self.assertEqual(m["performanceMeasurements"], [])
        self.assertFalse(m["releaseReady"])
    def test_conflicting_dependencies(self):
        self.source.add("iceberg", REV, [{"id": "ice-floe-a", "revision": REV2}])
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.build({"iceberg": REV, "ice-floe-a": REV})
    def test_dependency_cycle(self):
        self.source.add("iceberg", REV, [{"id": "ice-floe-a", "revision": REV}])
        self.source.add("ice-floe-a", REV, [{"id": "iceberg", "revision": REV}])
        with self.assertRaisesRegex(ValueError, "cycle"):
            self.build({"iceberg": REV})
    def test_checksum_mismatch(self):
        self.source.files[p.PREFIX+"environment/iceberg/"+REV]["model.glb"] += b"x"
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.build({"iceberg": REV})
    def test_reproducibility_and_no_overwrite(self):
        m, objects = self.build({"iceberg": REV})
        with tempfile.TemporaryDirectory() as d:
            a,b = Path(d)/"a.zip", Path(d)/"b.zip"
            digest=p.write_package(a,m,objects)
            self.assertEqual(p.write_package(b,m,objects), digest)
            self.assertEqual(a.read_bytes(),b.read_bytes())
            self.assertEqual(p.verify_package(a,digest,HEAD),m)
            with self.assertRaisesRegex(ValueError,"overwrite"):
                p.write_package(a,m,objects)
            with self.assertRaisesRegex(ValueError,"Manifest checksum"):
                p.verify_package(a,"d"*64,HEAD)
    def test_independent_verifier_rejects_inconsistent_graph_with_matching_digest(self):
        import copy
        self.source.add("iceberg", REV, [{"id": "ice-floe-a", "revision": REV}])
        m, objects = self.build({"iceberg": REV})
        variants = []
        bad = copy.deepcopy(m)
        bad["assets"].append(copy.deepcopy(bad["assets"][0]))
        bad["assets"][-1]["revision"] = REV2
        variants.append(("duplicate", bad, "Duplicate or conflicting"))
        bad = copy.deepcopy(m)
        bad["assets"][1]["dependencies"][0]["revision"] = REV2
        variants.append(("conflict", bad, "Conflicting dependency revisions"))
        bad = copy.deepcopy(m)
        bad["assets"].pop(0)
        bad["missing"] = ["ice-floe-a"]
        variants.append(("missing", bad, "Missing dependency"))
        bad = copy.deepcopy(m)
        bad["assets"][0]["dependencies"] = [{"id": "iceberg", "revision": REV}]
        variants.append(("cycle", bad, "Dependency cycle"))
        bad = copy.deepcopy(m)
        bad["missing"] = ["ice-floe-a"]
        variants.append(("inventory", bad, "Incorrect missing"))
        with tempfile.TemporaryDirectory() as d:
            good = Path(d)/"good.zip"
            digest = p.write_package(good, m, objects)
            self.assertEqual(p.verify_package(good, digest, HEAD), m)
            for name, manifest, error in variants:
                with self.subTest(name=name):
                    # Bypass builder and supply a matching digest, to isolate semantic verification.
                    archive = Path(d)/(name+".zip")
                    raw = p.canonical(manifest)
                    with zipfile.ZipFile(archive, "w") as z:
                        for member, data in {"runtime-manifest.json": raw, **objects}.items():
                            i = zipfile.ZipInfo(member)
                            i.create_system = 3
                            i.external_attr = 0o100644 << 16
                            z.writestr(i, data)
                    with self.assertRaisesRegex(ValueError, error):
                        p.verify_package(archive, p.sha(raw), HEAD)
                    with self.assertRaisesRegex(ValueError, error):
                        p.write_package(Path(d)/(name+"-writer.zip"), manifest, objects)
                    self.assertFalse((Path(d)/(name+"-writer.zip")).exists())

    def test_corrupted_object_and_extra_file(self):
        m, objects = self.build({"iceberg": REV})
        with tempfile.TemporaryDirectory() as d:
            a=Path(d)/"bad.zip"
            key=next(iter(objects))
            with zipfile.ZipFile(a,"w") as z:
                for name,data in {"runtime-manifest.json":p.canonical(m),key:b"corrupted"}.items():
                    i=zipfile.ZipInfo(name);i.create_system=3;i.external_attr=0o100644<<16;z.writestr(i,data)
            with self.assertRaisesRegex(ValueError,"byte mismatch"):
                p.verify_package(a,p.sha(p.canonical(m)),HEAD)
            with zipfile.ZipFile(a,"a") as z:
                z.writestr("../escape",b"bad")
            with self.assertRaisesRegex(ValueError,"Unsafe"):
                p.verify_package(a,p.sha(p.canonical(m)),HEAD)

if __name__ == "__main__":
    unittest.main()
