#!/usr/bin/env python3
"""Regenerate mobile ice from the original full-resolution candidate pixels.
This is a deterministic texture-preserving geometry correction, not a runtime test.
"""
import base64
import hashlib
import json
import math
import os
from collections import deque
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from PIL import Image, ImageChops, ImageDraw
import sys
sys.path.insert(0, str(Path.cwd() / "tools"))
from validate import check
from transfer_binary import metadata, upload_blob

ROOT = Path.cwd()
REPO = "wvsever/IceCrisis"
BASE = "ea6320b3f2a3f0c456c04546bf9cb2377e6915ea"
BASE_TREE = "f8c448d6368b8c0953eb688733a478c3718b163c"
BRANCH = "artwork/mobile-ice-correction-16"
OUT = ROOT / "validation/mobile-ice"
OUT.mkdir(parents=True, exist_ok=True)
manifest = json.loads((ROOT / "manifest.json").read_text())
resample = Image.Resampling.BICUBIC

def cells(sheet, spec):
    w, h = sheet.size
    c, r = spec["columns"], spec["rows"]
    for i, name in enumerate(spec["frames"]):
        x, y = i % c, i // c
        box = (x*w//c, y*h//r, (x+1)*w//c, (y+1)*h//r)
        yield i, name, box, sheet.crop(box)

def warp(cell, width, height, wall, variant):
    """Compress the projected wall vertically, regularize the horizontal silhouette.
    Apply exactly the same projected outline and cell anchor within each sequence."""
    bbox = cell.getchannel("A").getbbox()
    if not bbox:
        raise ValueError("Empty occupied source cell")
    src = cell.crop(bbox)
    # Approximate the original front wall boundary from the inspected source;
    # this is a visual model, not an engine collision polygon.
    split = round(src.height * 0.79)
    top = src.crop((0,0,src.width,split)).resize((src.width,height-wall),resample)
    bottom = src.crop((0,split,src.width,src.height)).resize((src.width,wall),resample)
    scaled = Image.new("RGBA",(src.width,height))
    scaled.paste(top,(0,0))
    scaled.paste(bottom,(0,height-wall))
    dest = Image.new("RGBA",(width,height))
    ry = (height-wall-1)/2
    for y in range(height):
        row = scaled.crop((0,y,scaled.width,y+1))
        bounds = row.getchannel("A").getbbox()
        if not bounds:
            continue
        # Union of projected elliptical top and downward extruded front wall.
        # Small deterministic edge irregularities preserve a natural outline.
        yy = min(max(y,ry),ry+wall)
        distance = min(abs(y-ry), abs(y-ry-wall)) if y < ry or y > ry+wall else 0
        radius = math.sqrt(max(0,1-(distance/max(ry,1))**2))
        irregular = 1 + .022*math.sin(y*.083+variant) + .014*math.cos(y*.137+variant)
        span = max(3,min(width-4,round((width-6)*radius*irregular)))
        dx = round(2.2*math.sin(y*.05+variant))
        left = max(0,min(width-span,(width-span)//2+dx))
        strip = row.crop((bounds[0],0,bounds[2],1)).resize((span,1),resample)
        # Keep the original internal alpha, softening only the new outer edge.
        a = strip.getchannel("A")
        if span > 3:
            a.putpixel((0,0),min(128,a.getpixel((0,0))))
            a.putpixel((span-1,0),min(128,a.getpixel((span-1,0))))
        strip.putalpha(a)
        dest.paste(strip,(left,y))
    return dest

def largest_component(im):
    a=im.getchannel("A")
    w,h=a.size
    raw=a.tobytes()
    pending={i for i,v in enumerate(raw) if v>=128}
    total=len(pending)
    largest=0
    while pending:
        start=pending.pop()
        q=deque([start])
        n=1
        while q:
            p=q.popleft()
            for nxt in ((p-1 if p%w else -1),(p+1 if p%w<w-1 else -1),p-w,p+w):
                if nxt in pending:
                    pending.remove(nxt)
                    q.append(nxt)
                    n+=1
        largest=max(largest,n)
    return total,largest

results={}
old_frames={}
new_frames={}
files=[]
for sheet_name in ("floes-tall.png","berg-tall.png"):
    rel="environment/"+sheet_name
    path=ROOT/"candidates"/rel
    source=Image.open(path).convert("RGBA")
    spec=manifest["sheets"][rel]
    # Preserve the exact canonical canvas dimensions, or enlarge only if required.
    width,height=source.size
    width=max(width,manifest["minimum_dimensions"][0])
    height=max(height,manifest["minimum_dimensions"][1])
    target=Image.new("RGBA",(width,height))
    before=[]; after=[]; evidence=[]
    for i,name,box,cell in cells(source,spec):
        if name is None:
            if cell.getchannel("A").getbbox():
                raise ValueError("Nonempty unused source cell")
            continue
        if sheet_name=="floes-tall.png":
            dims=(276,356,38,0.2) if i<4 else (288,348,36,1.8)
        else:
            dims=(362,438,44,0.9)
        corrected=warp(cell,*dims)
        c,r=spec["columns"],spec["rows"]
        xx,yy=i%c,i//c
        x0,x1=xx*width//c,(xx+1)*width//c
        y0,y1=yy*height//r,(yy+1)*height//r
        x=x0+(x1-x0-corrected.width)//2
        y=y0+(y1-y0-corrected.height)//2
        target.paste(corrected,(x,y))
        prior=cell.crop(cell.getchannel("A").getbbox())
        before.append((name,prior))
        after.append((name,corrected))
        total,largest=largest_component(corrected)
        evidence.append({"frame":name,"source_bbox":list(cell.getchannel("A").getbbox()),
            "corrected_bbox_in_cell":[x-x0,y-y0,x-x0+corrected.width,y-y0+corrected.height],
            "alpha_128_pixels":total,"largest_connected_alpha_128_component":largest,
            "connected_fraction":round(largest/max(total,1),5)})
        if largest/max(total,1)<0.98:
            raise ValueError("Unexpected discontinuity in corrected silhouette: "+name)
    target.save(path,format="PNG",optimize=True)
    errors,frames=check(path,spec,manifest)
    if errors:
        raise ValueError(str(errors))
    results[rel]={"source_canvas":source.size,"output_canvas":target.size,
        "validator_errors":errors,"canonical_frames":frames,"geometry":evidence}
    old_frames[sheet_name]=before
    new_frames[sheet_name]=after
    files.append(path)

# Comparison at approximate screenshot-derived display footprint.
# The sea texture is a crop of the actual mobile screenshot, not a runtime render.
shot=Image.open(ROOT/"references/game-2.2/mobile-webkit-04-level1.jpg").convert("RGB")
sw,sh=shot.size
water=shot.crop((int(sw*.34),int(sh*.25),int(sw*.58),int(sh*.37))).resize((250,276),Image.Resampling.LANCZOS)
def panel(sprite, label, size, scale):
    canvas=Image.new("RGB",size,(8,27,42))
    for x in range(0,size[0],water.width):
        for y in range(0,size[1],water.height):
            canvas.paste(water,(x,y))
    w,h=max(1,round(sprite.width*scale)),max(1,round(sprite.height*scale))
    im=sprite.resize((w,h),Image.Resampling.LANCZOS)
    canvas.paste(im,((size[0]-w)//2,(size[1]-h)//2+8),im)
    d=ImageDraw.Draw(canvas)
    d.rectangle((0,0,size[0],23),fill=(8,27,42))
    d.text((5,5),label,fill="white")
    return canvas

for sheet_name in old_frames:
    before,after=old_frames[sheet_name],new_frames[sheet_name]
    prefix=sheet_name.removesuffix(".png")
    scale=.59 if prefix=="floes-tall" else .55
    psize=(250,300)
    # Four columns for the floes, three for the berg; old/new rows per variant.
    n=4 if prefix=="floes-tall" else 3
    comparison=Image.new("RGB",(psize[0]*n,psize[1]*(len(before)//n)*2),(8,27,42))
    for i,((name,old),(_,new)) in enumerate(zip(before,after)):
        x=(i%n)*psize[0]
        y=(i//n)*psize[1]*2
        comparison.paste(panel(old,"Before "+name,psize,scale),(x,y))
        comparison.paste(panel(new,"After "+name,psize,scale),(x,y+psize[1]))
    p=OUT/(prefix+"-mobile-comparison.png")
    comparison.save(p,optimize=True)
    files.append(p)
    for start in range(0,len(after),n):
        frames=[panel(sprite,name,psize,scale) for name,sprite in after[start:start+n]]
        suffix="-"+chr(65+start//n) if prefix=="floes-tall" else ""
        p=OUT/(prefix+suffix+"-deterioration.gif")
        frames[0].save(p,save_all=True,append_images=frames[1:],duration=700,loop=0,disposal=2)
        files.append(p)

token=os.environ["GITHUB_TOKEN"]
def api(method,path,body=None):
    req=Request("https://api.github.com/repos/"+REPO+path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
                 "Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},
        method=method)
    with urlopen(req,timeout=120) as response:
        return json.load(response)

def readback(sha, data):
    blob=api("GET","/git/blobs/"+sha)
    got=base64.b64decode(blob["content"])
    if got!=data or metadata(got)!=metadata(data) or blob["sha"]!=sha:
        raise RuntimeError("Blob byte readback mismatch "+sha)

def binary_entry(path):
    data=path.read_bytes()
    receipt=upload_blob(data,REPO,token)
    sha=receipt["returned_sha"]
    readback(sha,data)
    return {"path":path.relative_to(ROOT).as_posix(),"mode":"100644","type":"blob","sha":sha},receipt

entries=[]; receipts={}
for path in files:
    entry,receipt=binary_entry(path)
    entries.append(entry)
    receipts[entry["path"]]=receipt

report=OUT/"report.json"
report.write_text(json.dumps({"base_commit":BASE,"scope":"structural and geometric; not independent artistic acceptance",
    "results":results,"binary_receipts":receipts,
    "runtime_limitations":"No engine execution, collision polygon or authoritative scaling available. Display previews use screenshot-derived approximate scale and a crop of screenshot water. The front-wall boundary is visually estimated. Original source textures and underwater-facing ice shading preserved; no gameplay code or accepted assets modified."},indent=2)+"\n")
notes=OUT/"README.md"
notes.write_text("""# Mobile ice correction — issue #16

Texture-preserving geometry normalization of the existing full-resolution mobile candidates. The projected oval and cell anchor remain fixed through deterioration. A thinner apparent front wall preserves the continuous top; original snow, melt and fissure pixels are retained. The final berg cell is unused and remains transparent.

The mobile reference screenshot shows compact vertical oval platforms. The accepted wide assets serve as material/perspective references and are not changed. Exact canonical structural results, alpha connectivity measurements and verified binary hashes are in report.json. The two comparison PNGs and three GIFs are approximate display-scale composites over a crop of the actual mobile screenshot, not captured engine output.

The oval is a visual approximation, not an authoritative collision shape. Runtime collision, scaling, anchor semantics and underwater rendering remain unverified. Independent artistic QA is required before promotion. This work does not close #16.
""")
for path in (report,notes,OUT/"build.py"):
    data=path.read_bytes()
    # Text files are stored using the same lossless blob API.
    entry,_=binary_entry(path)
    entries.append(entry)
# The publication branch must be new; no force or overwrite.
try:
    api("GET","/git/ref/heads/"+BRANCH)
except HTTPError as exc:
    if exc.code!=404:
        raise
else:
    raise RuntimeError("Publication branch already exists; reconcile instead")
tree=api("POST","/git/trees",{"base_tree":BASE_TREE,"tree":entries})["sha"]
commit=api("POST","/git/commits",{"message":"Correct mobile ice candidate geometry and add verified previews","tree":tree,"parents":[BASE]})["sha"]
actual=api("GET","/git/trees/"+tree+"?recursive=1")
by_path={x["path"]:x["sha"] for x in actual["tree"]}
for entry in entries:
    if by_path.get(entry["path"])!=entry["sha"]:
        raise RuntimeError("Committed tree path mismatch "+entry["path"])
    readback(entry["sha"],(ROOT/entry["path"]).read_bytes())
api("POST","/git/refs",{"ref":"refs/heads/"+BRANCH,"sha":commit})
if api("GET","/git/ref/heads/"+BRANCH)["object"]["sha"]!=commit:
    raise RuntimeError("Published head mismatch")
print("VERIFIED_PUBLICATION_COMMIT="+commit,flush=True)
try:
    existing=api("GET","/pulls?state=open&head=wvsever%3Aartwork%2Fmobile-ice-correction-16")
    if existing:
        print("PR="+existing[0]["html_url"],flush=True)
    else:
        pr=api("POST","/pulls",{"title":"Correct mobile ice formations and verify candidate binaries",
            "head":BRANCH,"base":"main","draft":True,
            "body":"Refs #16. Candidate-only texture-preserving mobile geometry corrections. Exact binary checksums, structural checks, comparison PNGs and deterioration GIFs in validation/mobile-ice/. Approximate screenshot-based compositing only; runtime collision and independent artistic QA remain outstanding. No accepted wide assets or gameplay rules modified."})
        print("PR="+pr["html_url"],flush=True)
except HTTPError as exc:
    print("PR creation unavailable (HTTP %s); verified branch is available for connector PR creation."%exc.code,flush=True)
