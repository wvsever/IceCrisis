#!/usr/bin/env python3
"""PR17: assemble actual six newly drawn gait cells; preserve every other pose."""
import sys,json,hashlib
from pathlib import Path
from PIL import Image
ROOT=Path.cwd()
sys.path.insert(0,str(ROOT/"tools"))
import artwork_qa as qa
import validate
OUT=Path(sys.argv[1]).resolve(); OUT.mkdir(parents=True,exist_ok=True)
manifest=json.loads((ROOT/"manifest.json").read_text())
expected={"lead-a":"0f87efd0904fdedf4f297ef6d1aeed9f852c2217","lead-b":"88f54c9411e428ffac37b2b3b8ab10aef4151c8d","project-manager-a":"c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0","project-manager-b":"bae184e0645a2ac8e6412ea5a13fed865b676199"}
paths={k:ROOT/"candidates/characters"/(k+".png") for k in expected}
for k,path in paths.items():
    if qa.digest(path)["git_blob"]!=expected[k]: raise ValueError("Unexpected source: "+k)
strip_path=ROOT/"validation/role-identity/gait-proposal/lead-walk-six.png"
strip_meta=qa.digest(strip_path)
if strip_meta!={"git_blob":"8dfa542a66d85f468b6a2341bf53127202a72617","sha256":"d223a697d8dd5edb46bc786a479b8cd8e471a99617ae3f6c7d31b625dc5802c7"}: raise ValueError("Gait strip mismatch")
def load(path,size):
    with Image.open(path) as im:
        im.load()
        if im.mode!="RGBA" or im.size!=size: raise ValueError("Unexpected image contract: "+str(path))
        return im.copy()
old=load(paths["lead-a"],(2432,1088))
strip=load(strip_path,(1824,1088))
action=load(paths["lead-b"],(2432,1088))
def cell(im,i,cols): return im.crop(qa.cell_bounds(*im.size,cols,2,i))
before=[cell(old,i,4) for i in range(8)]
new=old.copy()
names=manifest["sheets"]["characters/lead-a.png"]["frames"]
gait=[]
for i in range(6):
    frame=cell(strip,i,3)
    bbox=frame.getchannel("A").getbbox()
    if not bbox or bbox[3]!=510 or min(bbox[0],bbox[1],608-bbox[2],544-bbox[3])<34: raise ValueError("Gait baseline/margin failure")
    new.paste(frame,qa.cell_bounds(*new.size,4,2,i+1)[:2])
    gait.append(frame)
after=[cell(new,i,4) for i in range(8)]
for i in (0,7):
    if after[i].tobytes()!=before[i].tobytes(): raise ValueError("Preserved cell changed")
for i in range(6):
    if after[i+1].tobytes()!=gait[i].tobytes(): raise ValueError("Walk cell differs from source")
new.save(paths["lead-a"],format="PNG")
report={"scope":"draft gait proposal, not artistic acceptance; original idle, tense, B and PM preserved","source_main":"c02fc38f1bf6f1c3bd8c1e56e5ae9faf5c28f209","source_head":"a20672479cf6dd7fe4f2a44a64116532cbe4e6bc","source_strip":strip_meta,"source_candidate_git_blobs":expected,"preserved_frames":["idle","tense","all eight lead B frames","all project-manager frames"],"runtime_scale_verified":False,"artistic_limits":["New chest harness, jacket pockets, shoulder patch and boot details vary from retained idle/tense/action poses; independent costume continuity review required.","Foot-contact alternation and gait require independent animation review. No runtime engine."],"records":{}}
for k,path in paths.items():
    rel="characters/"+k+".png"
    errors,frames=validate.check(path,manifest["sheets"][rel],manifest)
    if errors: raise ValueError(str(errors))
    meta=qa.digest(path)
    if k!="lead-a" and meta["git_blob"]!=expected[k]: raise ValueError("Unrelated PNG modified")
    report["records"][rel]={**meta,"canonical_errors":errors,"canonical_frames":frames}
    if k=="lead-a":
        report["records"][rel]["alpha"]={name:qa.alpha_metrics(im,connected=False) for name,im in zip(names,after)}
actions=[cell(action,i,4) for i in range(8)]
action_names=manifest["sheets"]["characters/lead-b.png"]["frames"]
for scale,height in (("desktop",144),("mobile",160)):
    for label,seq,timing in (("walk-before",before[1:7],150),("walk-after",after[1:7],150),("complete",after+actions,220)):
        out=OUT/f"lead-{scale}-{label}.gif"
        qa.loop(seq,out,height,qa.BACKGROUNDS["water"],timing)
        with Image.open(out) as im:
            if im.n_frames!=len(seq): raise ValueError("GIF frame count")
    for bg in ("light","dark"):
        cells=[]; labels=[]
        for i in range(1,7):
            cells.extend([before[i],after[i]])
            labels.extend([names[i]+" before",names[i]+" after"])
        qa.contact_sheet(cells,labels,OUT/f"lead-{scale}-gait-{bg}.png",height,qa.BACKGROUNDS[bg],4)
    qa.contact_sheet(after+actions,names+action_names,OUT/f"lead-{scale}-complete.png",height,qa.BACKGROUNDS["water"],4)
report["outputs"]={p.name:qa.digest(p) for p in sorted(OUT.iterdir()) if p.is_file()}
(OUT/"gait-assembly.json").write_text(json.dumps(report,indent=2)+"\n")
print(json.dumps({"new_candidate":report["records"]["characters/lead-a.png"]["git_blob"],"unchanged":{k:qa.digest(paths[k])["git_blob"] for k in paths if k!="lead-a"},"validated":4,"outputs":len(report["outputs"])},indent=2))
