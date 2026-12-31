"""Verify the exact paired full Frost builds; never promote an asset."""
import argparse
import json
from pathlib import Path
import subprocess
import struct
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path.insert(0,str(PROJECT.parents[1]/"3d-factory"))
from pb11_qualify_assembly import qualify, require
from pb11_assemble import sha


def verify_isolation(first, second):
    """Require every non-target buffer view and all GLB semantic JSON identical."""
    def read(path):
        data=path.read_bytes()
        require(len(data)>=28 and struct.unpack_from("<4sII",data)==(b"glTF",2,len(data)),
                "Invalid GLB header")
        size,kind=struct.unpack_from("<I4s",data,12)
        require(kind==b"JSON" and size+28<=len(data),"Invalid JSON chunk")
        doc=json.loads(data[20:20+size])
        length,kind=struct.unpack_from("<I4s",data,20+size)
        binary=data[28+size:]
        require(kind==b"BIN\0" and length==len(binary),"Invalid binary chunk")
        return doc,binary
    a,ab=read(first)
    b,bb=read(second)
    skip={"buffers","bufferViews"}
    require({k:v for k,v in a.items() if k not in skip}==
            {k:v for k,v in b.items() if k not in skip},"GLB semantic JSON changed")
    targets=[im["bufferView"] for im in a["images"] if im.get("name")=="bear-mouth-base-color"]
    require(len(targets)==1,"Mouth base image not unique")
    target=targets[0]
    require(sum(im["bufferView"]==target for im in a["images"])==1
            and not any(ac.get("bufferView")==target for ac in a["accessors"]),
            "Unexpected shared target view")
    require(len(a["bufferViews"])==len(b["bufferViews"]),"Buffer view count changed")
    def bytes_at(binary,view):
        start=view.get("byteOffset",0)
        end=start+view["byteLength"]
        require(view["buffer"]==0 and 0<=start<end<=len(binary),"Invalid view bounds")
        return binary[start:end]
    for i,(x,y) in enumerate(zip(a["bufferViews"],b["bufferViews"])):
        ignored={"byteOffset","byteLength"} if i==target else {"byteOffset"}
        require({k:v for k,v in x.items() if k not in ignored}==
                {k:v for k,v in y.items() if k not in ignored},"Unexpected view metadata change")
        same=bytes_at(ab,x)==bytes_at(bb,y)
        require(same==(i!=target),"Unexpected buffer view change: "+str(i))
    return {"unchangedBufferViews":len(a["bufferViews"])-1,
            "changedImage":"bear-mouth-base-color","geometryAndAnimationBytesUnchanged":True}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--head",required=True)
    p.add_argument("--root",required=True,type=Path)
    p.add_argument("--blender",required=True,type=Path)
    args = p.parse_args()
    roots = [args.root.resolve()/v for v in ("baseline","pigment")]
    reviews = []
    details = []
    for root, variant in zip(roots,("baseline","pigment")):
        r = json.loads((root/"lip-review.json").read_text())
        require(r["head"] == args.head and r["variant"] == variant
                and r["profileSha256"] == sha(HERE/"lip_pigment_profile.py")
                and r["builderSha256"] == sha(HERE/"build_review.py")
                and r["assemblySha256"] == sha(root/"assembly.json")
                and (r["calls"] == 1 if variant == "pigment" else r["calls"] == 0)
                and (r["pigment"]["changedTexels"] > 0
                     and 0 < r["pigment"]["maxChannelDelta"] <= 12
                     and r["pigment"]["outsideMaskUnchanged"] is True
                     and r["pigment"]["beforeSha256"] != r["pigment"]["afterSha256"]
                     if variant == "pigment" else not r["pigment"])
                and r["artisticAcceptance"] is False
                and r["runtimeAcceptance"] is False, "Lip receipt mismatch")
        a=json.loads((root/"assembly.json").read_text())
        reviews.append(a["visualReview"])
        detail=r["closeups"]
        names={f"{view}-{mode}.png" for view in ("lip-front","lip-oblique")
               for mode in ("cards-on","clay")}
        folder=root/"lip-renders"
        require(detail["masterSha256"]==a["files"]["master.blend"]["sha256"]
                and detail["resolution"]==[512,512]
                and set(detail["views"])=={"lip-front","lip-oblique"}
                and set(detail["files"])==names
                and {p.name for p in folder.iterdir()}==names,
                "Invalid lip detail inventory")
        for name in sorted(names):
            p=folder/name
            require(p.is_file() and not p.is_symlink()
                    and detail["files"][name]=={"bytes":p.stat().st_size,"sha256":sha(p)},
                    "Lip PNG hash mismatch")
            with p.open("rb") as stream:
                prefix=stream.read(24)
            require(len(prefix)==24 and prefix[:8]==b"\x89PNG\r\n\x1a\n"
                    and prefix[12:16]==b"IHDR"
                    and struct.unpack(">II",prefix[16:24])==(512,512),
                    "Invalid lip PNG")
        details.append(detail)
    for key in ("views","lights","resolution"):
        require(details[0][key]==details[1][key],"Unmatched lip detail: "+key)
    for key in ("profile","resolution","views","lights","renderInputs"):
        require(reviews[0][key] == reviews[1][key],"Unmatched review configuration: "+key)
    base,candidate = [qualify(root,args.head,"frost",args.blender.resolve()) for root in roots]
    require(base[1] != candidate[1],"Lip intervention did not change GLB")
    isolation=verify_isolation(base[0],candidate[0])
    (args.root/"isolation.json").write_text(json.dumps(isolation,indent=2)+"\n")
    r = subprocess.run(["node",str(PROJECT.parents[1]/"3d-factory/pb11_compatibility.cjs"),
                        str(base[0]),base[1],str(candidate[0]),candidate[1]],
                       text=True,capture_output=True,timeout=180)
    (args.root/"compatibility.json").write_text(r.stdout)
    require(r.returncode in (0,2),"Incompatible or invalid assembly: "+r.stderr+r.stdout)
    c = json.loads(r.stdout)
    require(c["baseSha256"] == base[1] and c["nextSha256"] == candidate[1],
            "Compatibility receipt identity mismatch")
    print("Matched offline evidence verified; runtime and artistic review outstanding.")


if __name__ == "__main__":
    main()
