import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from assemble_character import GROUPS, assemble, bounds, digest, sha
from prepare_action_pilot import prepare

class PilotPackageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.repo = self.root/"repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.order = [f for fs in GROUPS.values() for f in fs]
        self.specs = {s:{"columns":4,"rows":2,"frames":self.order[i:i+8]}
                      for s,i in (("a",0),("b",8))}
        self.manifest = {"minimum_dimensions":[120,60],"minimum_clear_margin_px":2,
                         "sheets":{f"characters/auditor-{s}.png":v for s,v in self.specs.items()}}
        (self.repo/"manifest.json").write_text(json.dumps(self.manifest))
        self.candidates = self.repo/"candidates/characters"
        self.candidates.mkdir(parents=True)
        for s,spec in self.specs.items():
            im = Image.new("RGBA",(120,60))
            for i,name in enumerate(spec["frames"]):
                cell = Image.new("RGBA",(30,30))
                ImageDraw.Draw(cell).rectangle((5,5,20,20),fill=(self.order.index(name),90,130,255))
                cell.putpixel((4,10),(40,60,80,121))
                im.paste(cell,bounds(im,spec,i)[:2])
            im.save(self.candidates/f"auditor-{s}.png")
        self.git("add",".")
        self.git("commit","-qm","fixture")
        self.rev = self.git("rev-parse","HEAD").decode().strip()

    def git(self,*args):
        return subprocess.check_output(["git","-C",str(self.repo),*args])

    def test_exact_pinned_package(self):
        # A dirty working copy must not affect a Git-pinned package.
        original = (self.candidates/"auditor-a.png").read_bytes()
        (self.candidates/"auditor-a.png").write_bytes(b"dirty")
        out = self.root/"pilot"
        result = prepare(self.repo,self.rev,"auditor","walk",out)
        self.assertEqual((out/"auditor-a.png").read_bytes(),original)
        self.assertEqual(result["replace"],GROUPS["walk"])
        self.assertEqual(len(result["preserve"]),10)
        self.assertEqual(set(p.stem for p in (out/"baseline-frames").glob("*.png")),set(GROUPS["walk"]))
        with Image.open(out/"auditor-a.png") as image:
            for i,name in enumerate(self.specs["a"]["frames"]):
                if name in GROUPS["walk"]:
                    with Image.open(out/"baseline-frames"/f"{name}.png") as cell:
                        self.assertEqual(cell.tobytes(),image.crop(bounds(image,self.specs["a"],i)).tobytes())
                        self.assertEqual(digest(cell),result["baseline_frames"][name]["pixel_sha256"])
            with Image.open(out/"reference.png") as ref:
                self.assertEqual(ref.tobytes(),image.crop(bounds(image,self.specs["a"],0)).tobytes())
        template = json.loads((out/"plan.template.json").read_text())
        self.assertEqual(template["manifest_sha256"],sha((out/"manifest.json").read_bytes()))
        self.assertEqual(template["reference"]["approval"],"")
        self.assertIsNone(template["frames"]["walk0"]["offset"])
        with self.assertRaises(ValueError):
            assemble(out/"plan.template.json",self.root/"invalid",manifest_path=out/"manifest.json")

    def test_roundtrip_extracted_frames_through_assembler(self):
        out = self.root/"pilot"
        receipt = prepare(self.repo,self.rev,"auditor","walk",out)
        plan = json.loads((out/"plan.template.json").read_text())
        plan["reference"]["approval"] = "synthetic fixture only"
        plan["scale_note"] = "No-op technical extraction and packing test"
        for name,entry in plan["frames"].items():
            entry["path"] = f"baseline-frames/{name}.png"
            entry["sha256"] = sha((out/entry["path"]).read_bytes())
            entry["offset"] = [0,0]
            entry["anchors"] = {"body_center":[12,12],"foot_contact":[12,20]}
        (out/"plan.json").write_text(json.dumps(plan))
        result = assemble(out/"plan.json",self.root/"assembled",manifest_path=out/"manifest.json")
        for name,frame in result["frames"].items():
            self.assertEqual(frame["pixel_sha256"],receipt["baseline_frames"][name]["pixel_sha256"])

    def test_fail_closed_and_no_overwrite(self):
        for role,action,rev in (("unknown","walk",self.rev),("auditor","unknown",self.rev),
                                ("../auditor","walk",self.rev),("auditor","walk","HEAD")):
            with self.subTest(role=role,action=action,revision=rev):
                out=self.root/"invalid"
                with self.assertRaises(ValueError):
                    prepare(self.repo,rev,role,action,out)
                self.assertFalse(out.exists())
        out=self.root/"exists"
        out.mkdir()
        (out/"sentinel").write_text("unchanged")
        with self.assertRaises(ValueError):
            prepare(self.repo,self.rev,"auditor","walk",out)
        self.assertEqual((out/"sentinel").read_text(),"unchanged")
        self.assertFalse(list(self.root.glob(".pilot-*")))

if __name__=="__main__":
    unittest.main()
