"""Targeted deterministic refinement, not newly generated anatomy or artistic approval."""
import base64
import io
import json
import math
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from PIL import Image, ImageChops
from artwork_qa import alpha_metrics, cell_bounds, contact_sheet, loop, BACKGROUNDS
from publish_artwork import API, token, digest, publish, scoped_files
from retrieve_artwork import retrieve
from validate import check

MAIN = "f14d1753209f518b1c9557a294d4cd7a58c1a663"
HEAD = "0ebf0edcb951555a02d51a21e61c2b579bcc32f9"
ROLE = sys.argv[1]
OUT = Path(os.environ["RUNNER_TEMP"]) / f"refinement-{ROLE}"
OUT.mkdir()
MANIFEST = json.loads(Path("manifest.json").read_text())
API_CLIENT = API(os.environ["GITHUB_REPOSITORY"], token())
HASHES = {
    "auditor": {"a": "6626d1fd6bfcaa4d49e49b00360736115ce2b7dd", "b": "94172206400cda2a96e73e2cb96cf6d679635d91"},
    "colleague": {"a": "6ef462edfd7ab161bbcbb40b7bf50d6d179bb84e", "b": "14ba9e3fda32ef61f936589997b3e1d711e1fb2f"}
}
source = HEAD if ROLE == "auditor" else MAIN
report = {"role": ROLE, "source_head": source, "base": MAIN, "source": {}, "output": {},
          "changes": {}, "scale_note": "Representative fixed-cell-height simulation, not engine contract"}
source_bytes, cells, specs = {}, {}, {}
for sheet in "ab":
    rel = f"characters/{ROLE}-{sheet}.png"
    path = "candidates/" + rel
    raw, meta = retrieve(source, path, API_CLIENT)
    assert meta["sha"] == HASHES[ROLE][sheet]
    spec = MANIFEST["sheets"][rel]
    errors, _ = check(io.BytesIO(raw), spec, MANIFEST)
    assert not errors, errors
    specs[sheet] = spec
    source_bytes[sheet] = raw
    report["source"][path] = meta
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        assert im.mode == "RGBA"
        for i, name in enumerate(spec["frames"]):
            cells[name] = im.crop(cell_bounds(*im.size, 4, 2, i))

def bbox(im):
    return im.getchannel("A").getbbox()

def clean_detached(im):
    # Only independently disconnected tiny alpha>0 components; never touch connected edge pixels.
    w, h = im.size
    a = bytearray(im.getchannel("A").tobytes())
    visited = bytearray(w*h)
    remove = []
    sizes = []
    for p, alpha in enumerate(a):
        if not alpha or visited[p]:
            continue
        visited[p] = 1
        stack = [p]
        comp = []
        while stack:
            i = stack.pop()
            comp.append(i)
            x, y = i%w, i//w
            for yy in range(max(0,y-1), min(h,y+2)):
                for xx in range(max(0,x-1), min(w,x+2)):
                    j = yy*w+xx
                    if a[j] and not visited[j]:
                        visited[j] = 1
                        stack.append(j)
        sizes.append(len(comp))
        if len(comp) <= 8:
            remove.extend(comp)
    assert max(sizes) > 10000 and len(remove) < 100
    raw = bytearray(im.tobytes())
    for i in remove:
        raw[4*i:4*i+4] = b"\0\0\0\0"
    new = Image.frombytes("RGBA", im.size, bytes(raw))
    assert sum(1 for x,y in zip(im.getdata(), new.getdata()) if x != y) == len(remove)
    return new, {"removed_pixels": len(remove), "removed_components": sum(n<=8 for n in sizes),
                 "before_components": len(sizes), "after_components": sum(n>8 for n in sizes),
                 "main_component_pixels": max(sizes)}

new = {}
if ROLE == "colleague":
    new = {name: im.copy() for name, im in cells.items()}
    for name in ("swim0", "swim1"):
        new[name], report["changes"][name] = clean_detached(cells[name])
    assert sum(v["removed_pixels"] for v in report["changes"].values()) > 0, "No safe detached specks; do not create an empty correction"
    for name in cells:
        if name not in ("swim0","swim1"):
            assert new[name].tobytes() == cells[name].tobytes()
    report["limitations"] = ["No costume, anatomy, gait, or reciprocal-stroke redesign performed. Only detached pixel contamination removed.",
                             "Preserved accepted cub and other roles; source A remains byte-identical."]
else:
    # One common isotropic scale across all poses, chosen to make the adult visibly taller than cub
    # without matching the taller PM silhouette. Widen only as needed for horizontal poses.
    scale = 1.30
    margin = 24
    height = 544
    scaled = {}
    for name, im in cells.items():
        l,t,r,b = bbox(im)
        # Pad source before premultiplied-alpha Lanczos, keeping all resampling fringe.
        patch = Image.new("RGBA", (r-l+8,b-t+8))
        patch.paste(im.crop((l,t,r,b)), (4,4))
        patch = patch.resize((round(patch.width*scale),round(patch.height*scale)), Image.Resampling.LANCZOS)
        patch = patch.crop(bbox(patch))
        scaled[name] = patch
    width = max(480, 32*math.ceil((max(p.width for p in scaled.values())+2*margin)/32))
    assert width <= 576
    ground_before = bbox(cells["idle"])[3]
    ground_after = 510
    assert ground_before == 470
    for name, patch in scaled.items():
        old = bbox(cells[name])
        x = round((width-patch.width)/2)
        if name.startswith("walk") or name in ("idle","tense","alert0","alert1","cheer","jump"):
            target_bottom = ground_after + round((old[3]-ground_before)*scale)
            desired_y = target_bottom - patch.height
        else:
            old_center = (old[1]+old[3])/2
            desired_y = round(height/2+(old_center-height/2)*scale-patch.height/2)
        y = max(margin,min(height-margin-patch.height,desired_y))
        assert x >= margin and y >= margin and x+patch.width <= width-margin and y+patch.height <= height-margin
        canvas = Image.new("RGBA",(width,height))
        canvas.paste(patch,(x,y))
        # Explicitly zero RGB for alpha=0, without changing any visible RGB or alpha.
        pixels=bytearray(canvas.tobytes())
        for i in range(0,len(pixels),4):
            if pixels[i+3]==0:
                pixels[i:i+3]=b"\0\0\0"
        new[name] = Image.frombytes("RGBA",canvas.size,bytes(pixels))
        report["changes"][name] = {"before_bbox": old, "after_bbox": bbox(new[name]),
                                   "vertical_anchor_clamp_px": y-desired_y}
    assert all(bbox(new[n])[3]==510 for n in ("idle","walk0","walk1","walk2","walk3","walk4","walk5","tense","alert0","alert1","cheer"))
    report["scale_factor"] = scale
    report["source_cell_dimensions"] = list(cells["idle"].size)
    report["output_cell_dimensions"] = list(new["idle"].size)
    report["limitations"] = ["Cell aspect ratio changes to accommodate wide strokes without clipping. Engine must preserve source aspect and confirm anchor/collision contract.",
                             "Resampling increases visible height but adds no anatomical detail and does not correct gait, grip, or stroke articulation.",
                             "Provisional adult scale selected against accepted cub and PM reference; independent artistic/runtime acceptance pending."]

# Exact cell order, source A byte reuse for colleague, no unrelated role edits.
files = {}
for sheet in "ab":
    path = f"candidates/characters/{ROLE}-{sheet}.png"
    target = OUT / path
    target.parent.mkdir(parents=True,exist_ok=True)
    spec = specs[sheet]
    if ROLE == "colleague" and sheet == "a":
        target.write_bytes(source_bytes[sheet])
    else:
        w,h = new["idle"].size
        im = Image.new("RGBA",(4*w,2*h))
        for i,name in enumerate(spec["frames"]):
            im.paste(new[name],(i%4*w,i//4*h))
        im.save(target,format="PNG",optimize=True)
    errors, frames = check(target,spec,MANIFEST)
    assert not errors, errors
    report["output"][path] = digest(target.read_bytes())
    files[path] = target

if ROLE=="colleague":
    assert report["output"][f"candidates/characters/{ROLE}-a.png"]["sha"] == HASHES[ROLE]["a"]
    assert report["output"][f"candidates/characters/{ROLE}-b.png"]["sha"] != HASHES[ROLE]["b"]

before = {n:alpha_metrics(im,connected=False) for n,im in cells.items()}
after = {n:alpha_metrics(im,connected=False) for n,im in new.items()}
report["metrics_before"] = {n:{k:v for k,v in x.items() if k!="histogram"} for n,x in before.items()}
report["metrics_after"] = {n:{k:v for k,v in x.items() if k!="histogram"} for n,x in after.items()}
assert all(x["clear_margin_px"]>=MANIFEST["minimum_clear_margin_px"] for x in after.values())
assert len({im.tobytes() for im in new.values()})==16

ref = {}
for role, rel in [("cub","cub"),("PM visual reference","lead")]:
    path = f"assets/characters/{rel}-a.png"
    raw, meta = retrieve(MAIN,path,API_CLIENT)
    with Image.open(io.BytesIO(raw)) as im:
        ref[role] = im.crop(cell_bounds(*im.size,4,2,0))
    report.setdefault("reference",{})[role] = meta
report["visible_idle_height_fractions"] = {"before":before["idle"]["extent_fraction"][1],
    "after":after["idle"]["extent_fraction"][1],**{r:alpha_metrics(c,connected=False)["extent_fraction"][1] for r,c in ref.items()}}
if ROLE == "auditor":
    assert report["visible_idle_height_fractions"]["after"] > report["visible_idle_height_fractions"]["cub"]
    assert report["visible_idle_height_fractions"]["after"] < report["visible_idle_height_fractions"]["PM visual reference"]

evidence = f"validation/{ROLE}/refinement-16"
def target(name):
    rel = f"{evidence}/{name}"
    p = OUT/rel
    p.parent.mkdir(parents=True,exist_ok=True)
    files[rel]=p
    return p

names = list(cells)
for scale,height in (("desktop",96),("mobile",48)):
    for label, sequence, ms in [("walk",[f"walk{i}" for i in range(6)],150),
                                ("swim",["swim0","swim1"],300),
                                ("complete",names,220)]:
        path=target(f"{scale}-{label}.gif")
        loop([new[n] for n in sequence],path,height,BACKGROUNDS["water"],ms)
        with Image.open(path) as gif:
            assert gif.n_frames==len(sequence),(path,gif.n_frames,len(sequence))
            for i in range(gif.n_frames):
                gif.seek(i)
                gif.load()
    path=target(f"{scale}-comparison.png")
    contact_sheet([cells["idle"],new["idle"],ref["cub"],ref["PM visual reference"]],
                  ["before","after","cub","PM reference"],path,height,BACKGROUNDS["light"],4)
    if scale=="desktop":
        print("REFINEMENT_VISUAL "+base64.b64encode(path.read_bytes()).decode())
    contact_sheet([new[n] for n in names],names,target(f"{scale}-complete-dark.png"),height,BACKGROUNDS["dark"],4)

summary = {"role":ROLE,"source":source,"output_cells":list(new["idle"].size),
           "idle_height_fractions":report["visible_idle_height_fractions"],
           "min_margin_before":min(v["clear_margin_px"] for v in before.values()),
           "min_margin_after":min(v["clear_margin_px"] for v in after.values()),
           "source_bytes":sum(len(x) for x in source_bytes.values()),
           "output_bytes":sum(v["bytes"] for v in report["output"].values()),
           "changed":report["changes"],"limitations":report["limitations"]}
report["summary"] = summary
target("report.json").write_text(json.dumps(report,indent=2))
target("README.md").write_text("# Scoped refinement — refs #16\n\n"+
    ("Uniform 1.30× isotropic scale and consistent standing baseline, preserving original anatomy and pose order. Widened cells only as required for horizontal poses. "
     if ROLE=="auditor" else "Removed only independently disconnected tiny alpha components from swim0/swim1. Sheet A is byte-identical; every other frame is pixel-identical. ")+
    "Previous evidence is historical and bound to the previous source hashes. See report.json for source/output digests, exact geometric and pixel measurements, limitations, and representative previews. This is not a gait, stroke or costume redesign, independent artistic approval, or live engine verification. Keep candidate-only.\n")
prepared=scoped_files([ROLE],[f"{p}={s}" for p,s in files.items()],[])
args=SimpleNamespace(role=[ROLE],sheet=[],branch="artwork/auditor-qa-correction" if ROLE=="auditor" else "artwork/colleague-detached-alpha-16",
    expected_main=MAIN,expected_head=HEAD if ROLE=="auditor" else None,
    pr=26 if ROLE=="auditor" else None,title=f"Refine {ROLE} candidate geometry and alpha (refs #16)",
    notes="Scoped measurable refinement only; independent artistic and runtime acceptance pending",issue=16)
print("REFINEMENT_SUMMARY "+json.dumps(summary))
receipt=publish(API_CLIENT,args,prepared)
(OUT/"receipt.json").write_text(json.dumps(receipt,indent=2))
print("REFINEMENT_RECEIPT "+json.dumps(receipt))
