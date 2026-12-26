import copy
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from assemble_character import assemble, anchor_names, bounds, sha, GROUPS

class AssemblyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.manifest_path = self.root/"manifest.json"
        self.order = [f for fs in GROUPS.values() for f in fs]
        self.specs = {s:{"columns":4,"rows":2,"frames":self.order[i:i+8]}
                      for s,i in (("a",0),("b",8))}
        self.manifest = {"minimum_dimensions":[120,60],"minimum_clear_margin_px":2,
                         "sheets":{f"characters/cub-{s}.png":v for s,v in self.specs.items()}}
        self.manifest_path.write_text(json.dumps(self.manifest))
        self.frames = {name:self.frame(name,i) for i,name in enumerate(self.order)}
        self.plan = {"role":"cub","base_commit":"a"*40,
                     "manifest_sha256":sha(self.manifest_path.read_bytes()),
                     "reference":{k:self.frames["idle"][k] for k in ("path","sha256")},
                     "scale_note":"native scale; test fixture",
                     "baseline":None,"cell_size":[30,30],"frames":self.frames}
        self.plan["reference"]["approval"] = "synthetic fixture only"

    def frame(self,name,i):
        im = Image.new("RGBA",(12,14))
        ImageDraw.Draw(im).rectangle((2,2,9,11),fill=(i,120,200,255))
        im.putpixel((1,5),(100,70,i,117))
        path = self.root/f"{name}-{i}.png"
        im.save(path)
        return {"path":path.name,"sha256":sha(path.read_bytes()),"offset":[8,9],
                "anchors":{k:[5,7] for k in anchor_names(name)}}

    def run_plan(self,plan=None,name="out",dry_run=False):
        path = self.root/"plan.json"
        path.write_text(json.dumps(self.plan if plan is None else plan))
        return assemble(path,self.root/name,dry_run=dry_run,manifest_path=self.manifest_path)

    def rejected(self,plan):
        with self.assertRaises((ValueError,OSError)):
            self.run_plan(plan)
        self.assertFalse((self.root/"out").exists())
        self.assertFalse(list(self.root.glob(".assembly-*")))

    def test_complete_order_and_alpha(self):
        result = self.run_plan()
        for s,spec in self.specs.items():
            with Image.open(self.root/"out"/f"cub-{s}.png") as im:
                self.assertEqual(im.size,(120,60))
                for i,name in enumerate(spec["frames"]):
                    cell = im.crop(bounds(im,spec,i))
                    self.assertEqual(cell.getpixel((9,14)),(100,70,self.order.index(name),117))
                    self.assertEqual(cell.getpixel((0,0)),(0,0,0,0))
                    self.assertEqual(result["frames"][name]["anchors"]["body_center"]["cell"],[13,16])
        self.assertEqual(result["review_groups"],list(GROUPS))

    def test_repeat_and_dry_run(self):
        dry = self.run_plan(dry_run=True)
        self.assertFalse((self.root/"out").exists())
        first = self.run_plan()
        second = self.run_plan(name="again")
        self.assertEqual(dry,first)
        self.assertEqual(first,second)
        self.assertEqual((self.root/"out"/"cub-a.png").read_bytes(),
                         (self.root/"again"/"cub-a.png").read_bytes())

    def test_partial_exact_pixels(self):
        first = self.run_plan()
        plan = copy.deepcopy(self.plan)
        plan["baseline"] = {s:{"path":f"out/cub-{s}.png",
                                  "sha256":first["outputs"][f"characters/cub-{s}.png"]["sha256"]}
                            for s in ("a","b")}
        plan["cell_size"] = None
        plan["frames"] = {"walk2":self.frame("walk2",99)}
        result = self.run_plan(plan,name="repair")
        self.assertEqual(result["review_groups"],["walk"])
        for name,entry in result["frames"].items():
            if name == "walk2":
                self.assertNotEqual(entry["pixel_sha256"],entry["previous_pixel_sha256"])
            else:
                self.assertEqual(entry["pixel_sha256"],first["frames"][name]["pixel_sha256"])
                self.assertEqual(entry["pixel_sha256"],entry["previous_pixel_sha256"])
        plan["baseline"]["a"]["sha256"] = "0"*64
        with self.assertRaisesRegex(ValueError,"Source hash mismatch"):
            self.run_plan(plan,name="bad")
        self.assertFalse((self.root/"bad").exists())

    def test_reject_invalid_contracts(self):
        for mutation in (
            lambda p:p["frames"].pop("walk1"),
            lambda p:p["frames"].update(unknown=p["frames"]["idle"]),
            lambda p:p["frames"].update(walk1=p["frames"]["idle"]),
            lambda p:p["frames"]["idle"].update(offset=[-1,0]),
            lambda p:p["frames"]["idle"].update(offset=[25,25]),
            lambda p:p["frames"]["idle"].update(anchors={}),
            lambda p:p["frames"]["idle"].update(sha256="0"*64),
            lambda p:p.update(manifest_sha256="0"*64),
            lambda p:p["frames"]["idle"].update(path="../escape.png"),
            lambda p:p.update(cell_size=[20,20]),
        ):
            with self.subTest(mutation=mutation):
                p=copy.deepcopy(self.plan)
                mutation(p)
                self.rejected(p)

    def test_bad_image_modes_empty_and_clipping(self):
        for case in ("RGB","empty","clipped","malformed"):
            with self.subTest(case=case):
                path=self.root/f"{case}.png"
                if case=="malformed":
                    path.write_bytes(b"not a PNG")
                else:
                    im=Image.new("RGB" if case=="RGB" else "RGBA",(12,14))
                    if case=="clipped":
                        im.putpixel((0,0),(255,255,255,255))
                    im.save(path)
                p=copy.deepcopy(self.plan)
                p["frames"]["idle"].update(path=path.name,sha256=sha(path.read_bytes()))
                self.rejected(p)

    def test_duplicate_json_and_symlink(self):
        plan=self.root/"duplicate.json"
        plan.write_text('{"role":"cub","role":"lead"}')
        with self.assertRaisesRegex(ValueError,"Duplicate JSON"):
            assemble(plan,self.root/"out",manifest_path=self.manifest_path)
        p=copy.deepcopy(self.plan)
        link=self.root/"linked.png"
        link.symlink_to(self.root/p["frames"]["idle"]["path"])
        p["frames"]["idle"]["path"]=link.name
        self.rejected(p)

    def test_existing_output_untouched(self):
        out=self.root/"out"
        out.mkdir()
        (out/"sentinel").write_text("keep")
        with self.assertRaisesRegex(ValueError,"already exists"):
            self.run_plan()
        self.assertEqual((out/"sentinel").read_text(),"keep")

if __name__=="__main__":
    unittest.main()
