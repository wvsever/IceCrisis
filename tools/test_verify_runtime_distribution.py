import io
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
from package_runtime_artwork import write_zip
from verify_runtime_distribution import verify, digest


class ConsumerVerificationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.head = "a"*40
        self.name = "characters/a.png"
        self.spec = {"columns":1,"rows":1,"frames":["idle"]}
        self.canonical = self.root/"manifest.json"
        self.policy = self.root/"runtime-profiles.json"
        self.canonical.write_text(json.dumps({"sheets":{self.name:self.spec}}))
        self.policy.write_text(json.dumps({"profiles":{"mobile":{
            "limits":{"characters":[20,20]},"max_sheet_bytes":10000,
            "max_total_bytes":10000,"max_total_rgba_bytes":10000}}}))
        im = Image.new("RGBA",(10,10))
        im.paste((50,80,120,255),(2,2,8,8))
        b = io.BytesIO()
        im.save(b,format="PNG")
        self.image = b.getvalue()
        self.meta = {"schema_version":1,"source_commit":self.head,"channel":"main",
                     "tier":"complete-final-integration-preview","source_mode":"final-only",
                     "complete":True,"missing":[],"deployment_authorized":False,
                     "master_manifest_sha256":digest(self.canonical.read_bytes()),
                     "policy_sha256":digest(self.policy.read_bytes()),"optimizer_manifest_sha256":"b"*64}
        self.sheet = {"source_path":"assets/"+self.name,"source_sha256":"c"*64,
                      "source_dimensions":[20,20],"dimensions":[10,10],"grid":[1,1],
                      "rgba_bytes":400,"frames":[{"index":0,"name":"idle","rect":[0,0,10,10],
                      "source_rect":[0,0,20,20],"alpha_bounds":[2,2,8,8]}],
                      "file":{"path":self.name,"bytes":len(self.image),"sha256":digest(self.image)}}
        self.archive = self.root/f"icecrisis-{self.head}-mobile-png.zip"
        self.index = self.root/"distribution-index.json"

    def build(self,extra=None):
        manifest = dict(self.meta,profile="mobile",format="png",encoded_bytes=len(self.image),
                        rgba_bytes=400,sheets={self.name:self.sheet})
        files = {self.name:self.image,"runtime-manifest.json":json.dumps(manifest).encode()}
        files.update(extra or {})
        receipt = write_zip(self.archive,files)
        idx = dict(self.meta,packages=[dict(receipt,profile="mobile",format="png",available=True,
                                           encoded_bytes=len(self.image),rgba_bytes=400)])
        self.index.write_text(json.dumps(idx))
        self.pin = digest(self.index.read_bytes())

    def check(self,**kwargs):
        return verify(self.index,self.archive,self.canonical,self.policy,self.head,self.pin,
                      "mobile","png",**kwargs)

    def test_valid(self):
        self.build()
        self.assertTrue(self.check()["verified"])
        self.assertFalse(self.check()["deployment_authorized"])

    def test_untrusted_index(self):
        self.build()
        self.pin = "0"*64
        with self.assertRaisesRegex(ValueError,"index SHA"):
            self.check()

    def test_tampered_archive(self):
        self.build()
        with self.archive.open("ab") as f:
            f.write(b"x")
        with self.assertRaisesRegex(ValueError,"Package SHA"):
            self.check()

    def test_unexpected_member(self):
        self.build({"../escape":b"x"})
        with self.assertRaisesRegex(ValueError,"ZIP members"):
            self.check()

    def test_wrong_frame(self):
        self.sheet["frames"][0]["rect"] = [0,0,9,10]
        self.build()
        with self.assertRaisesRegex(ValueError,"Frame mapping"):
            self.check()

    def test_wrong_file_hash(self):
        self.sheet["file"]["sha256"] = "0"*64
        self.build()
        with self.assertRaisesRegex(ValueError,"Sheet SHA"):
            self.check()

    def test_review_opt_in(self):
        self.meta.update(channel="review",tier="review-preview")
        self.build()
        with self.assertRaisesRegex(ValueError,"Review snapshots"):
            self.check()
        self.assertTrue(self.check(allow_review=True)["verified"])

    def test_partial_opt_in(self):
        self.canonical.write_text(json.dumps({"sheets":{self.name:self.spec,"characters/b.png":self.spec}}))
        self.meta.update(complete=False,missing=["characters/b.png"],tier="partial-final-preview",
                         master_manifest_sha256=digest(self.canonical.read_bytes()))
        self.build()
        with self.assertRaisesRegex(ValueError,"Incomplete collection"):
            self.check()
        self.assertTrue(self.check(allow_partial=True)["verified"])

    def test_main_candidate_rejected(self):
        self.meta.update(source_mode="candidate-preview")
        self.build()
        with self.assertRaisesRegex(ValueError,"Main cannot"):
            self.check(allow_review=True)

    def test_canonical_pin(self):
        self.build()
        self.canonical.write_text("{}")
        with self.assertRaisesRegex(ValueError,"policy pin"):
            self.check()
