"""CI-only actual Blender editable rig, canonical validation and preview lifecycle."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
import publish_candidate as pub
import runtime_preview as preview
from test_integrated_lifecycle import LocalGitAPI,MANIFEST,SPECS,HERE

def require(ok,message):
    if not ok:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def blender_run(blender,asset,out,mode):
    env={k:v for k,v in os.environ.items() if k in {"PATH","LANG","LC_ALL","SYSTEMROOT"}}
    env["HOME"]=str(out)
    env["BLENDER_USER_CONFIG"]=str(out/"config")
    subprocess.run([str(blender),"--background","--factory-startup","--disable-autoexec",
                    "--threads","2","--python-exit-code","1","--python",
                    str(HERE/"rigged_blender_fixture.py"),"--","--asset",asset,
                    "--manifest",str(HERE/"manifest.json"),"--out",str(out),"--mode",mode],
                   check=True,timeout=120,env=env)

def candidate(asset,out):
    spec=SPECS[asset]
    files={name:(out/name).read_bytes() for name in ("model.glb","master.blend")}
    require(all(0<len(x)<=pub.MAX_FILE for x in files.values()),"Fixture byte budget exceeded")
    require(files["model.glb"]==(out/"reexport.glb").read_bytes(),
            "Reopened editable master does not reproduce exact exported GLB")
    m={"schemaVersion":1,"id":asset,"author":"Synthetic QA only","license":"CC0-1.0",
       "provenance":"Synthetic editable rig fixture; never production artwork",
       "exporter":"Blender 4.5.14 fixture","units":"metres",
       "orientation":"right-handed Y-up +Z-forward","origin":"center","dependencies":[],
       "runtime":{"path":"model.glb","sha256":digest(files["model.glb"])},
       "source":{"path":"master.blend","sha256":digest(files["master.blend"])},
       "collision":{"type":"box","center":[0,0,0],"size":[1,.7,1.4]} if spec["collision"] else None}
    m["revision"]=subprocess.check_output(["node","-e",
       "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
       input=json.dumps(m).encode(),cwd=HERE,timeout=30).decode()
    files["candidate.json"]=json.dumps(m).encode()
    return m,files

def run(blender,head,output):
    started=time.monotonic()
    evidence=[]
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        repo=root/"isolated-git"
        repo.mkdir()
        api=LocalGitAPI(repo)
        selection={}
        for asset in ("polar-bear-cub","arctic-fish"):
            out=root/asset
            out.mkdir()
            blender_run(blender,asset,out,"build")
            blender_run(blender,asset,out,"reopen")
            m,files=candidate(asset,out)
            pub.validate_snapshot(files,m,SPECS[asset])
            receipt=api.install(files)
            require(receipt["revision"]==m["revision"] and not receipt["artisticAcceptance"],
                    "Synthetic publication identity mismatch")
            selection[asset]=m["revision"]
            evidence.append(dict(json.loads((out/"source-evidence.json").read_bytes()),
                                 runtimeSHA256=m["runtime"]["sha256"],sourceSHA256=m["source"]["sha256"],
                                 runtimeBytes=len(files["model.glb"]),sourceBytes=len(files["master.blend"]),
                                 exactReexport=True,canonicalValidation=True,isolatedGitVerified=True))
        report,objects=preview.build(preview.GitSource(api.main(),repo),selection)
        require({r["id"] for r in report["assets"]}==set(selection),"Missing rigged preview assets")
        require(not report["releaseReady"],"Synthetic preview cannot be release-ready")
        package=root/"preview.zip"
        checksum=preview.write_package(package,report,objects)
        require(preview.verify_package(package,checksum,api.main())==report,"Preview verification failed")
        result={"head":head,"synthetic":True,"assets":evidence,"previewVerified":True,
                "isolatedRefWrites":api.ref_writes,"elapsedSeconds":round(time.monotonic()-started,3),
                "artisticAcceptance":False,"runtimeAcceptance":False,"productionArtwork":False}
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_text(json.dumps(result,indent=2))
        print(json.dumps(result,indent=2))

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--blender",type=Path,required=True)
    parser.add_argument("--head",required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    require(subprocess.check_output(["git","rev-parse","HEAD"],cwd=HERE,text=True).strip()==args.head,
            "Incorrect checkout head")
    run(args.blender,args.head,args.out)
