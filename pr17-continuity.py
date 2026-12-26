import sys,json,hashlib,subprocess
from pathlib import Path
from PIL import Image
ROOT=Path.cwd()
sys.path.insert(0,str(ROOT/"tools"))
import artwork_qa as qa
import validate
src=Path(sys.argv[1])
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
data=b"".join((src/f"{i}.bin").read_bytes() for i in range(4))
assert len(data)==1336201 and hashlib.sha256(data).hexdigest()=="51b4e52eee3e36d0b7447b76007a283f97f48400ac707900dc65cacab8d3c225"
assert hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()=="e2ffb7225670ee443822e4c8286c8a5ced053c2c"
proposal=out/"lead-continuity-ten.png";proposal.write_bytes(data)
names=["idle","tense","alert0","alert1","cheer","jump","swim0","swim1","sink","dive"]
with Image.open(proposal) as im:
    im.load();assert im.mode=="RGBA" and im.size==(2432,1632)
    replacement={n:im.crop(qa.cell_bounds(*im.size,4,3,i)) for i,n in enumerate(names)}
    for i in (10,11): assert im.crop(qa.cell_bounds(*im.size,4,3,i)).getchannel("A").getbbox() is None
manifest=json.loads((ROOT/"manifest.json").read_text())
expected={"lead-a":"f51fa5e8982e88b8479674d3153536bd577cbfe1","lead-b":"88f54c9411e428ffac37b2b3b8ab10aef4151c8d","project-manager-a":"c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0","project-manager-b":"bae184e0645a2ac8e6412ea5a13fed865b676199"}
report={"scope":"candidate artwork continuity redraw; no runtime or independent approval","source_head":"b52015105e79657e92f2b2a04d7bde0348152074","source_main":"f14d1753209f518b1c9557a294d4cd7a58c1a663","source_proposal":qa.digest(proposal),"preserved_frames":["walk0","walk1","walk2","walk3","walk4","walk5","all project-manager frames"],"records":{},"runtime_scale_verified":False}
allframes={};orig={}
gen=ROOT/"validation/role-identity/generate-review.py";code=gen.read_text()
for stem,sha in expected.items():
    path=ROOT/"candidates/characters"/(stem+".png");before=qa.digest(path);assert before["git_blob"]==sha
    spec=manifest["sheets"]["characters/"+stem+".png"]
    with Image.open(path) as im: im.load(); image=im.copy()
    old={n:image.crop(qa.cell_bounds(*image.size,4,2,i)) for i,n in enumerate(spec["frames"])}
    frames=old.copy()
    if stem.startswith("lead"):
        assert image.size==(2432,1088) and image.mode=="RGBA"
        orig.update(old)
        for i,n in enumerate(spec["frames"]):
            if n in replacement:
                image.paste(replacement[n],((i%4)*608,(i//4)*544));frames[n]=replacement[n]
        image.save(path)
        with Image.open(path) as im:
            for i,n in enumerate(spec["frames"]):
                if n.startswith("walk"):assert im.crop(qa.cell_bounds(*im.size,4,2,i)).tobytes()==old[n].tobytes()
        allframes.update(frames)
    errors,checked=validate.check(path,spec,manifest);assert not errors,errors
    after=qa.digest(path)
    if stem.startswith("project-manager"):assert before==after
    else:
        # generator still pinned to the pre-gait lead A; update in working checkout only
        prev="0f87efd0904fdedf4f297ef6d1aeed9f852c2217" if stem=="lead-a" else sha
        assert code.count(prev)==1
        code=code.replace(prev,after["git_blob"])
    report["records"][stem]={"before":before,"after":after,"canonical_errors":errors,"canonical_frames":checked,"alpha":{n:qa.alpha_metrics(f,connected=False) for n,f in frames.items()}}
gen.write_text(code)
for label,height in (("desktop",144),("mobile",160)):
    for bg,bgrgb in qa.BACKGROUNDS.items():
        cells=[];labels=[]
        for n in names:cells.extend([orig[n],allframes[n]]);labels.extend([n+" before",n+" after"])
        qa.contact_sheet(cells,labels,out/f"lead-continuity-{label}-{bg}.png",height,bgrgb,4)
(out/"continuity-report.json").write_text(json.dumps(report,indent=2)+"\n")
subprocess.run([sys.executable,str(gen),"--out",str(out/"current-review")],check=True)
print(json.dumps({k:v["after"] for k,v in report["records"].items()}))
