#!/usr/bin/env python3
"""Read-only artwork QA. Structural errors are not artistic acceptance."""
import argparse
import hashlib
import json
from pathlib import Path
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
BACKGROUNDS = {"light": (238, 242, 245), "dark": (17, 26, 42), "water": (47, 105, 145)}

def digest(path):
    data = path.read_bytes()
    return {"sha256": hashlib.sha256(data).hexdigest(),
            "git_blob": hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()}

def fraction(n, d):
    return round(100 * n / d, 4) if d else None

def components(mask):
    """8-connected foreground; report even single pixels, do not erase them."""
    w, h = mask.size
    remaining = bytearray(mask.tobytes())
    sizes = []
    for p in range(len(remaining)):
        if not remaining[p]:
            continue
        remaining[p] = 0
        q = deque([p])
        count = 0
        while q:
            i = q.popleft()
            count += 1
            x, y = i % w, i // w
            for yy in range(max(0, y-1), min(h, y+2)):
                for xx in range(max(0, x-1), min(w, x+2)):
                    j = yy*w + xx
                    if remaining[j]:
                        remaining[j] = 0
                        q.append(j)
        sizes.append(count)
    return sorted(sizes, reverse=True)

def alpha_metrics(cell, connected=True):
    a = cell.getchannel("A")
    hist = a.histogram()
    n = sum(hist[1:])
    mask = a.point([0]+[255]*255)
    # Erosion excludes a three-pixel edge band; not a semantic clothing mask.
    interior = mask.filter(ImageFilter.MinFilter(7))
    # Pillow extends edges for filters. Explicitly exclude cell-edge neighbourhoods.
    d = ImageDraw.Draw(interior)
    w, h = a.size
    if w <= 6 or h <= 6:
        d.rectangle((0,0,w-1,h-1), fill=0)
    else:
        for box in [(0,0,w-1,2),(0,h-3,w-1,h-1),(0,0,2,h-1),(w-3,0,w-1,h-1)]:
            d.rectangle(box, fill=0)
    core_hist = a.histogram(mask=interior)
    bbox = a.getbbox()
    result = {
        "histogram": hist, "nonzero": n, "opaque_pct": fraction(hist[255], n),
        "foreground_alpha_below_128_pct": fraction(sum(hist[1:128]), n),
        "interior_pixels": sum(core_hist),
        "interior_below_250_pct": fraction(sum(core_hist[:250]), sum(core_hist)),
        "interior_below_230_pct": fraction(sum(core_hist[:230]), sum(core_hist)),
        "interior_below_128_pct": fraction(sum(core_hist[:128]), sum(core_hist)),
        "bbox": bbox, "hidden_rgb_pixels": sum(1 for r,g,b,a in cell.getdata() if not a and (r or g or b)),
    }
    if bbox:
        l,t,r,b = bbox
        result.update(clear_margin_px=min(l,t,w-r,h-b),
                      bottom_fraction=round(b/h,6),
                      center_x_fraction=round((l+r)/(2*w),6),
                      extent_fraction=[round((r-l)/w,6),round((b-t)/h,6)])
    if connected and n:
        sizes = components(mask)
        result.update(component_count=len(sizes), largest_components=sizes[:20],
                      single_pixel_components=sizes.count(1),
                      outside_largest_pct=fraction(n-sizes[0],n))
    return result

def cell_bounds(w,h,c,r,i):
    x,y=i%c,i//c
    return (x*w//c,y*h//r,(x+1)*w//c,(y+1)*h//r)

def preview(cell, height, bg):
    # Preserve complete cell, aspect ratio and original anchor. No bbox recentering.
    width=max(1,round(cell.width*height/cell.height))
    scaled=cell.resize((width,height),Image.Resampling.LANCZOS)
    out=Image.new("RGBA",scaled.size,(*bg,255))
    out.alpha_composite(scaled)
    return out.convert("RGB")

def contact_sheet(cells, labels, output, height, bg, cols):
    tiles=[preview(cell,height,bg) for cell in cells]
    tw=max(t.width for t in tiles)+8
    th=height+20
    rows=(len(tiles)+cols-1)//cols
    out=Image.new("RGB",(tw*cols,th*rows),bg)
    draw=ImageDraw.Draw(out)
    ink=(20,28,40) if sum(bg)>450 else (245,245,245)
    for i,(tile,label) in enumerate(zip(tiles,labels)):
        x,y=(i%cols)*tw,(i//cols)*th
        out.paste(tile,(x+4,y))
        draw.text((x+4,y+height+2),label,fill=ink)
    out.save(output)

def loop(cells, output, height, bg, ms):
    images=[preview(c,height,bg) for c in cells]
    w=max(im.width for im in images)
    frames=[]
    for im in images:
        canvas=Image.new("RGB",(w,height),bg)
        canvas.paste(im,(0,0))
        frames.append(canvas)
    frames[0].save(output,save_all=True,append_images=frames[1:],duration=ms,loop=0,disposal=2)

def run(root, out, desktop, mobile, connected=True):
    manifest=json.loads((root/"manifest.json").read_text())
    out.mkdir(parents=True,exist_ok=True)
    records={}; missing=[]; canonical={}; idle=[]
    # Enumerate physical files, not just manifest declarations or preferred assets.
    paths=sorted(p for folder in ("assets","candidates","references")
                 for p in (root/folder).rglob("*") if p.is_file() and p.suffix.lower()==".png")
    for path in paths:
        name=path.relative_to(root).as_posix()
        kind,_,relative=name.partition("/")
        spec=manifest["sheets"].get(relative) if kind in ("assets","candidates") else None
        rec={"path":name,"kind":kind,"contract":bool(spec),**digest(path),"errors":[]}
        records[name]=rec
        try:
            with Image.open(path) as source:
                source.load()
                rec.update(size=source.size,format=source.format,mode=source.mode)
                if spec and (source.format!="PNG" or source.mode!="RGBA"):
                    rec["errors"].append("Manifest requires RGBA PNG")
                if spec and any(a<b for a,b in zip(source.size,manifest["minimum_dimensions"])):
                    rec["errors"].append("Insufficient dimensions")
                im=source.convert("RGBA")
            if not spec:
                rec["whole_image"]=alpha_metrics(im,connected=False)
                # No invented reference grid or margin assertions.
                continue
            c,r=spec["columns"],spec["rows"]
            if len(spec["frames"])!=c*r:
                rec["errors"].append("Manifest frame count differs from grid")
                continue
            cells=[]; labels=[]; entries=[]
            for i,frame in enumerate(spec["frames"]):
                bounds=cell_bounds(*im.size,c,r,i)
                cell=im.crop(bounds)
                metrics=alpha_metrics(cell,connected=connected)
                metrics.update(index=i,frame=frame,cell_bounds=bounds)
                entries.append(metrics)
                cells.append(cell); labels.append(frame or "unused")
                if frame is None and metrics["nonzero"]:
                    rec["errors"].append(f"Cell {i}: unused but nontransparent")
                elif frame is not None and not metrics["nonzero"]:
                    rec["errors"].append(f"Cell {i}: occupied but empty")
                elif frame is not None and metrics["clear_margin_px"]<manifest["minimum_clear_margin_px"]:
                    rec["errors"].append(f"Cell {i}: insufficient clear margin")
            rec["cells"]=entries
            stem=name.replace("/","__").removesuffix(".png")
            for bgname,bg in BACKGROUNDS.items():
                contact_sheet(cells,labels,out/f"{stem}-{bgname}.png",desktop,bg,c)
            contact_sheet(cells,labels,out/f"{stem}-mobile.png",mobile,BACKGROUNDS["water"],c)
            for label,seq in [("walk",[f"walk{i}" for i in range(6)]),("swim",["swim0","swim1"])]:
                if all(f in labels for f in seq):
                    loop([cells[labels.index(f)] for f in seq],out/f"{stem}-{label}.gif",desktop,BACKGROUNDS["water"],150 if label=="walk" else 300)
            if "idle" in labels:
                idle.append((name,cells[labels.index("idle")]))
        except (OSError,ValueError) as exc:
            rec["errors"].append(f"Decode/analysis failure: {exc}")
    for name in manifest["sheets"]:
        existing=[f"{folder}/{name}" for folder in ("assets","candidates") if f"{folder}/{name}" in records]
        if not existing:
            missing.append(name)
        else:
            canonical[name]=existing
    if idle:
        for bgname,bg in BACKGROUNDS.items():
            contact_sheet([c for _,c in idle],[n.split("/")[-1].removesuffix(".png") for n,_ in idle],
                          out/f"standing-{bgname}.png",desktop,bg,4)
        contact_sheet([c for _,c in idle],[n.split("/")[-1].removesuffix(".png") for n,_ in idle],
                      out/"standing-mobile.png",mobile,BACKGROUNDS["water"],4)
    report={"scope":"pixel diagnostics only; never approval",
            "preview_cell_heights_px":{"desktop":desktop,"mobile":mobile},
            "preview_limit":"Representative scale only; verify runtime destination rectangles separately",
            "anchor_limit":"Bounding-box bottom/center are geometric proxies, not semantic feet or waterline",
            "canonical_paths":canonical,"missing":missing,"files":records}
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    return int(any(r["errors"] for r in records.values()))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=ROOT)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--desktop-cell-height",type=int,default=96)
    p.add_argument("--mobile-cell-height",type=int,default=48)
    p.add_argument("--skip-components",action="store_true")
    args=p.parse_args()
    if min(args.desktop_cell_height,args.mobile_cell_height)<1:
        p.error("cell heights must be positive")
    return run(args.root,args.out,args.desktop_cell_height,args.mobile_cell_height,not args.skip_components)

if __name__=="__main__":
    raise SystemExit(main())
