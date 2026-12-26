#!/usr/bin/env python3
"""PR17: uniform Operations sprite scale correction; no new poses or PM edits."""
import argparse
import json
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import artwork_qa as qa

OLD = {"lead-a":"973a5f6e2cbdb0b6b6ef0a8ede9006e27a989925",
       "lead-b":"56732a2c2733d435b5631404464f4a9084385823"}
FACTOR = 1.12
CELL_W, CELL_H = 608, 544

def transform(cell, name):
    assert cell.size == (544, 544) and cell.mode == "RGBA"
    l,t,r,b = cell.getchannel("A").getbbox()
    src = cell.crop((l,t,r,b))
    # Pillow RGBA Lanczos uses premultiplied alpha internally. Keep the
    # source antialiasing and never force opaque pixels or stretch limbs.
    scaled = src.resize((round(src.width*FACTOR), round(src.height*FACTOR)), Image.Resampling.LANCZOS)
    ay = 285 if name in ("swim0","swim1","dive") else 510
    x = round(CELL_W/2 + (l-272)*FACTOR)
    y = round(ay + (t-ay)*FACTOR)
    if x < 20 or y < 20 or x+scaled.width > CELL_W-20 or y+scaled.height > CELL_H-20:
        raise ValueError(f"Scaled frame violates margin: {name}")
    result = Image.new("RGBA",(CELL_W,CELL_H))
    result.paste(scaled,(x,y))
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    manifest = json.loads((ROOT/"manifest.json").read_text())
    generator = ROOT/"validation/role-identity/generate-review.py"
    source = generator.read_text()
    report = {"scope":"uniform scale candidate; no new gait artwork or runtime proof",
              "scale":FACTOR,"cell_before":[544,544],"cell_after":[CELL_W,CELL_H],"sheets":{}}
    originals, replacements, labels = [], [], []
    for stem, expected in OLD.items():
        relative = f"characters/{stem}.png"
        path = ROOT/"candidates"/relative
        before = qa.digest(path)
        if before["git_blob"] != expected:
            raise ValueError(f"Unexpected source blob: {stem}")
        spec = manifest["sheets"][relative]
        with Image.open(path) as im:
            im.load()
            assert im.size == (2176,1088) and im.mode == "RGBA"
            old_cells = [im.crop(qa.cell_bounds(*im.size,4,2,i)) for i in range(8)]
        new_cells = [transform(cell,name) for cell,name in zip(old_cells,spec["frames"])]
        canvas = Image.new("RGBA",(CELL_W*4,CELL_H*2))
        frames = []
        for i,(name,old,new) in enumerate(zip(spec["frames"],old_cells,new_cells)):
            canvas.paste(new,((i%4)*CELL_W,(i//4)*CELL_H))
            old_bbox = old.getchannel("A").getbbox()
            new_bbox = new.getchannel("A").getbbox()
            frames.append({"frame":name,"old_bbox":old_bbox,"new_bbox":new_bbox,
                           "old_height":old_bbox[3]-old_bbox[1],"new_height":new_bbox[3]-new_bbox[1]})
            originals.append(old); replacements.append(new); labels.append(name)
        canvas.save(path)
        after = qa.digest(path)
        if before == after or source.count(expected) != 1:
            raise ValueError("Missing new candidate or hash pin")
        source = source.replace(expected,after["git_blob"])
        report["sheets"][relative] = {"before":before,"after":after,"frames":frames}
    generator.write_text(source)
    for label,height in (("desktop",144),("mobile",160)):
        for bg,bgrgb in qa.BACKGROUNDS.items():
            cells=[]; names=[]
            for old,new,name in zip(originals,replacements,labels):
                cells.extend([old,new]); names.extend([name+" before",name+" after"])
            qa.contact_sheet(cells,names,out/f"lead-scale-{label}-{bg}.png",height,bgrgb,4)
    (out/"scale-correction.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__ == "__main__":
    main()
