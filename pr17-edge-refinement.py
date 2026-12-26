"""Conservative chromatic fringe cleanup on exact lead source pixels.
Preserves alpha, opaque pixels, positions and all original animation phases."""
import json, sys, subprocess
from pathlib import Path
from PIL import Image, ImageFilter, ImageDraw
ROOT = Path.cwd()
sys.path.insert(0,str(ROOT/"tools"))
import artwork_qa as qa
import validate
OUT=Path(sys.argv[1]).resolve()
OUT.mkdir(parents=True,exist_ok=True)
EXPECTED={"lead-a":"811212329735ad2807dcbee61e1403eba18833f7","lead-b":"a1fe120454b377242fc19b1de6c0c3db3756788c"}
manifest=json.loads((ROOT/"manifest.json").read_text())
generator=ROOT/"validation/role-identity/generate-review.py"
code=generator.read_text()
report={"scope":"conservative chromatic fringe refinement only; no pose, geometry, alpha or runtime changes","source_head":"add6270acf1f2244c5cf9902735c829d2412eec7","source_main":"37ab7194cdd8e037e6b6900cc16f821e66b3d2fb","sheets":{}}
examples=[]
for stem, expected in EXPECTED.items():
    path=ROOT/"candidates/characters"/(stem+".png")
    before=qa.digest(path)
    if before["git_blob"]!=expected: raise ValueError("source changed")
    with Image.open(path) as im: im.load(); source=im.copy()
    assert source.mode=="RGBA" and source.size==(2432,1088)
    result=source.copy()
    spec=manifest["sheets"]["characters/"+stem+".png"]
    frames=[]
    for i,name in enumerate(spec["frames"]):
        bounds=qa.cell_bounds(*source.size,4,2,i)
        cell=source.crop(bounds); fixed=cell.copy()
        p=cell.load(); q=fixed.load(); w,h=cell.size
        alpha=cell.getchannel("A")
        # Erode by 3px to exclude interior. Only replace anomalous low-alpha
        # edge RGB; never change opacity or any highly opaque source pixel.
        eroded=alpha.point([0]+[255]*255).filter(ImageFilter.MinFilter(7)).load()
        offsets=sorted(((dx,dy) for dx in range(-5,6) for dy in range(-5,6) if 0<dx*dx+dy*dy<=25),key=lambda d:d[0]*d[0]+d[1]*d[1])
        changed=[]
        l,t,r,b=alpha.getbbox()
        for y in range(max(t,5),min(b,h-5)):
            for x in range(max(l,5),min(r,w-5)):
                rr,gg,bb,a=p[x,y]
                if not 0<a<224 or eroded[x,y] or max(rr,gg,bb)-min(rr,gg,bb)<85: continue
                neighbours=[]
                for dx,dy in offsets:
                    s=p[x+dx,y+dy]
                    if s[3]>=245: neighbours.append(s[:3])
                    if len(neighbours)==3: break
                if len(neighbours)<3: continue
                rgb=tuple(sorted(s[k] for s in neighbours)[1] for k in range(3))
                old=(rr,gg,bb)
                distance=sum(abs(old[k]-rgb[k]) for k in range(3))
                # Avoid legitimate saturated orange trim: source and nearby
                # interior must differ strongly in both hue and RGB distance.
                hi=old.index(max(old)); lo=old.index(min(old))
                if distance<125 or (old[hi]-old[lo])-(rgb[hi]-rgb[lo])<70: continue
                q[x,y]=(*rgb,a)
                changed.append((x,y))
        assert fixed.getchannel("A").tobytes()==alpha.tobytes()
        assert all(p[x,y][3]<224 for x,y in changed)
        if changed:
            # Show the most affected 64px local region with exact same crop,
            # nearest-neighbour magnification and contrasting backgrounds.
            best=max(changed,key=lambda xy:sum(1 for x,y in changed if abs(x-xy[0])<24 and abs(y-xy[1])<24)) if len(changed)<2000 else changed[len(changed)//2]
            x,y=best; x=max(0,min(w-64,x-32)); y=max(0,min(h-64,y-32))
            examples.append((stem+" "+name,cell.crop((x,y,x+64,y+64)),fixed.crop((x,y,x+64,y+64))))
        result.paste(fixed,bounds[:2])
        frames.append({"frame":name,"corrected_edge_rgb_pixels":len(changed),"alpha_unchanged":True,"bbox":alpha.getbbox()})
    if not sum(f["corrected_edge_rgb_pixels"] for f in frames): raise ValueError("no demonstrated correction "+stem)
    assert source.getchannel("A").tobytes()==result.getchannel("A").tobytes()
    result.save(path)
    errors,_=validate.check(path,spec,manifest)
    if errors: raise ValueError(errors)
    after=qa.digest(path)
    assert before!=after and code.count(expected)==1
    code=code.replace(expected,after["git_blob"])
    report["sheets"][stem]={"before":before,"after":after,"frames":frames}
generator.write_text(code)
for label,bg in (("dark",(17,26,42)),("light",(238,242,245))):
    panel=Image.new("RGB",(512,len(examples)*152),bg); d=ImageDraw.Draw(panel)
    ink=(240,240,240) if label=="dark" else (20,20,20)
    for i,(name,old,new) in enumerate(examples):
        for j,c in enumerate((old,new)):
            comp=Image.new("RGBA",c.size,(*bg,255)); comp.alpha_composite(c)
            panel.paste(comp.convert("RGB").resize((128,128),Image.Resampling.NEAREST),(j*256,i*152))
        d.text((0,i*152+130),name+" before",fill=ink)
        d.text((256,i*152+130),name+" after",fill=ink)
    panel.save(OUT/("lead-edge-detail-"+label+".png"))
(OUT/"edge-correction.json").write_text(json.dumps(report,indent=2)+"\n")
subprocess.run([sys.executable,str(generator),"--out",str(OUT)],check=True)
(OUT/"canonical-structural.txt").write_bytes((OUT/"canonical-structural.log").read_bytes())
print(json.dumps(report,indent=2))
