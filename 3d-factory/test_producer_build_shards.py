"""Adversarial assembly tests, using small descriptor-bound test bytes."""
import json
from pathlib import Path
import tempfile
import unittest

from producer_build_shards import SPECS, assignments, assemble, digest, report_for, seal

HEAD = "a"*40


def make_shard(root, group):
    root.mkdir()
    rows = []
    for asset in assignments(group):
        spec = SPECS[asset]
        revision = ("b" if group=="0" else "c")*64
        path = f'candidates/{spec["category"]}/{asset}/{revision}'
        dest = root/path
        dest.mkdir(parents=True)
        desc = {"id":asset,"revision":revision}
        total = 0
        def pair(role):
            nonlocal total
            result = {}
            for key in ("runtime","source"):
                name = role+"-"+key+".bin"
                file = dest/name
                file.write_bytes((asset+role+key).encode())
                result[key] = {"path":name,"sha256":digest(file)}
                if key=="runtime":
                    total += file.stat().st_size
            return result
        row = dict(id=asset,kind=spec["kind"],revision=revision,path=path,
                   structuralValidation=True,elapsedSeconds=1.0)
        if spec["kind"]=="model":
            desc.update(pair("model"))
            row.update(triangles=10,drawCalls=1,textureBytes=4,masterReproducesRuntime=True)
        else:
            desc["files"] = [dict(role=role,**pair(role)) for role in spec["roles"]]
        (dest/"candidate.json").write_text(json.dumps(desc))
        row["runtimeBytes"] = total
        rows.append(row)
    (root/"production.json").write_text(json.dumps(report_for(rows)))
    seal(root,group,HEAD)


class BuildShardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        for group in ("0","1"):
            make_shard(self.root/("build-"+group),group)

    def combine(self, head=HEAD):
        return assemble(self.root,self.root/"produced","split",head)

    def test_complete(self):
        report = self.combine()
        self.assertEqual(list(report["selection"]),list(SPECS))
        self.assertEqual(report["notProduced"],[])
        self.assertFalse(report["releaseReady"])
        self.assertEqual(len(list((self.root/"produced").rglob("candidate.json"))),len(SPECS))

    def test_manual(self):
        make_shard(self.root/"build-all","all")
        report = assemble(self.root,self.root/"manual","all",HEAD)
        self.assertEqual(set(report["selection"]),set(SPECS))

    def test_stale(self):
        with self.assertRaises(ValueError):
            self.combine("d"*40)

    def test_wrong_group(self):
        p = self.root/"build-1/build-shard.json"
        row = json.loads(p.read_text())
        row["group"]="0"
        p.write_text(json.dumps(row))
        with self.assertRaises(ValueError):
            self.combine()

    def test_corrupt_bytes(self):
        p = next((self.root/"build-1").rglob("*.bin"))
        p.write_bytes(b"bad")
        with self.assertRaises(ValueError):
            self.combine()

    def test_extra_file(self):
        (self.root/"build-0/extra").write_text("extra")
        with self.assertRaises(ValueError):
            self.combine()

    def test_duplicate_row(self):
        p = self.root/"build-0/production.json"
        raw = json.loads(p.read_text())
        raw["assets"].append(raw["assets"][0])
        p.write_text(json.dumps(raw))
        with self.assertRaises(ValueError):
            self.combine()

    def test_missing_shard(self):
        (self.root/"build-1").rename(self.root/"missing")
        with self.assertRaises(ValueError):
            self.combine()

    def test_report_tampering(self):
        p = self.root/"build-0/production.json"
        raw = json.loads(p.read_text())
        raw["assets"][0]["elapsedSeconds"]=100.0
        p.write_text(json.dumps(raw))
        with self.assertRaises(ValueError):
            self.combine()

    def test_symlink(self):
        (self.root/"build-0/link").symlink_to(self.root/"build-1/production.json")
        with self.assertRaises(ValueError):
            self.combine()


if __name__ == "__main__":
    unittest.main()
