import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from PIL import Image
from package_runtime_artwork import package, sha, write_zip
from optimize_artwork import target_size, write_formats


class DistributionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)/"repo"
        self.root.mkdir()
        self.generated = Path(self.temp.name)/"generated"
        self.generated.mkdir()
        self.out = Path(self.temp.name)/"out"
        self.name = "characters/a.png"
        self.spec = {"columns":2,"rows":1,"frames":["idle","walk"]}
        self.source = self.root/"assets"/self.name
        self.source.parent.mkdir(parents=True)
        im = Image.new("RGBA",(40,20))
        im.paste((10,20,30,255),(3,3,17,17))
        im.paste((30,20,10,200),(23,3,37,17))
        im.save(self.source)
        self.master = {"sheets":{self.name:self.spec,"characters/b.png":self.spec}}
        self.rules = {"limits":{"characters":[20,10]},"max_sheet_bytes":100000,
                      "max_total_bytes":100000,"max_total_rgba_bytes":100000}
        self.policy = {"profiles":{"mobile":self.rules}}
        self.dump(self.root/"manifest.json",self.master)
        self.dump(self.root/"runtime-profiles.json",self.policy)
        subprocess.run(["git","init","-q",str(self.root)],check=True)
        subprocess.run(["git","-C",str(self.root),"add","."],check=True)
        subprocess.run(["git","-C",str(self.root),"-c","user.name=Test","-c","user.email=test@example.invalid",
                        "commit","-qm","fixture"],check=True)
        self.head = subprocess.check_output(["git","-C",str(self.root),"rev-parse","HEAD"]).decode().strip()
        size = target_size(im.size,self.spec,[20,10])
        codecs = write_formats(im.resize(size),self.generated/"mobile"/self.name)
        for fmt,data in codecs.items():
            data["path"] = "mobile/characters/a."+fmt
        record = {"source_path":"assets/"+self.name,"source_sha256":sha(self.source.read_bytes()),
                  "source_dimensions":[40,20],"dimensions":list(size),"rgba_bytes":800,
                  "grid":[2,1],"frames":[{"name":"idle"},{"name":"walk"}],"formats":codecs}
        self.report = {"schema_version":1,"source_commit":self.head,"source_mode":"final-only",
                       "master_manifest_sha256":sha((self.root/"manifest.json").read_bytes()),
                       "policy_sha256":sha((self.root/"runtime-profiles.json").read_bytes()),
                       "complete":False,"missing":["characters/b.png"],"errors":[],
                       "distribution_eligible":False,"runtime_contract":"PROVISIONAL",
                       "pillow_version":"fixture","webp_version":"fixture",
                       "profiles":{"mobile":{"limits":self.rules["limits"],"sheets":{self.name:record}}}}
        self.save()

    def dump(self,path,obj):
        path.write_text(json.dumps(obj))

    def save(self):
        self.dump(self.generated/"runtime-manifest.json",self.report)

    def build(self,channel="main"):
        return package(self.root,self.generated,self.out,self.head,channel)

    def test_partial_packages(self):
        idx = self.build()
        self.assertEqual(idx["tier"],"partial-final-preview")
        self.assertFalse(idx["deployment_authorized"])
        self.assertEqual(len(idx["packages"]),2)
        for p in idx["packages"]:
            with ZipFile(self.out/p["path"]) as z:
                m = json.loads(z.read("runtime-manifest.json"))
                self.assertEqual(m["missing"],["characters/b.png"])
                self.assertFalse(m["deployment_authorized"])
                file = m["sheets"][self.name]["file"]
                self.assertEqual(sha(z.read(file["path"])),file["sha256"])
                self.assertEqual(m["format"],p["format"])

    def test_tampering(self):
        (self.generated/"mobile/characters/a.png").write_bytes(b"corruption")
        with self.assertRaisesRegex(ValueError,"Derivative hash mismatch"):
            self.build()
        self.assertFalse((self.out/"distribution-index.json").exists())

    def test_candidate_main_rejected(self):
        self.report["source_mode"] = "candidate-preview"
        self.save()
        with self.assertRaisesRegex(ValueError,"Candidates forbidden"):
            self.build()

    def test_false_complete_rejected(self):
        self.report["complete"] = True
        self.save()
        with self.assertRaisesRegex(ValueError,"completeness"):
            self.build()

    def test_stale_report_rejected(self):
        self.report["source_commit"] = "0"*40
        self.save()
        with self.assertRaisesRegex(ValueError,"Provenance"):
            self.build()

    def test_path_escape_rejected(self):
        self.report["profiles"]["mobile"]["sheets"][self.name]["formats"]["png"]["path"] = "../outside.png"
        self.save()
        with self.assertRaisesRegex(ValueError,"path mismatch"):
            self.build()

    def test_deterministic_zip(self):
        a,b = self.generated/"a.zip",self.generated/"b.zip"
        write_zip(a,{"b":b"2","a":b"1"})
        write_zip(b,{"a":b"1","b":b"2"})
        self.assertEqual(a.read_bytes(),b.read_bytes())
