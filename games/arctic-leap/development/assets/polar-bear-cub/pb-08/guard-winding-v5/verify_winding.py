"""Qualify paired drafts and verify the actual exported guard-card winding."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path.insert(0, str(PROJECT / "factory"))
from pb11_assemble import sha
import pb11_qualify_assembly as qualification
from pb11_qualify_assembly import qualify, require

MODES = ("cards-on", "cards-off", "clay")


def read_glb(path):
    raw = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", raw)
    require(magic == b"glTF" and version == 2 and length == len(raw), "Invalid GLB")
    size, kind = struct.unpack_from("<I4s", raw, 12)
    require(kind == b"JSON", "Missing GLB JSON")
    doc = json.loads(raw[20:20+size])
    binary_size, kind = struct.unpack_from("<I4s", raw, 20+size)
    require(kind == b"BIN\x00" and 28+size+binary_size == len(raw), "Invalid GLB BIN")
    return doc, raw[28+size:]


def accessor(doc, data, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    require(view["buffer"] == 0 and "sparse" not in a, "Unexpected accessor")
    fmt = {5120:"b",5121:"B",5122:"h",5123:"H",5125:"I",5126:"f"}[a["componentType"]]
    dim = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
    st = struct.Struct("<"+fmt*dim)
    offset = view.get("byteOffset",0)+a.get("byteOffset",0)
    stride = view.get("byteStride",st.size)
    require(stride >= st.size and offset >= 0 and
            offset + (a["count"]-1)*stride + st.size <= view.get("byteOffset",0)+view["byteLength"],
            "Accessor bounds")
    return [st.unpack_from(data,offset+i*stride) for i in range(a["count"])]


def guard_export(path):
    doc, data = read_glb(path)
    meshes = [m for m in doc["meshes"] if m.get("name") == "Bear fur cards"]
    require(len(meshes) == 1 and len(meshes[0]["primitives"]) == 1, "Missing unique guard mesh")
    p = meshes[0]["primitives"][0]
    material = doc["materials"][p["material"]]
    require(p.get("mode",4) == 4 and material.get("alphaMode") == "MASK"
            and not material.get("doubleSided",False), "Guard material or topology changed")
    attrs = p["attributes"]
    names = ("POSITION","NORMAL","TEXCOORD_0","JOINTS_0","WEIGHTS_0")
    values = {k:accessor(doc,data,attrs[k]) for k in names}
    idx = [x[0] for x in accessor(doc,data,p["indices"])]
    require(len(idx)%3 == 0 and idx and min(idx)>=0 and
            max(idx)<len(values["POSITION"]), "Invalid guard indices")
    dots, signatures = [], []
    for i in range(0,len(idx),3):
        t = idx[i:i+3]
        a,b,c = [values["POSITION"][j] for j in t]
        u,v = [tuple(x-y for x,y in zip(k,a)) for k in (b,c)]
        cross = (u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])
        n = tuple(sum(values["NORMAL"][j][k] for j in t)/3 for k in range(3))
        area, length = math.hypot(*cross), math.hypot(*n)
        require(area>1e-14 and length>1e-8, "Degenerate exported guard")
        d = sum(x*y for x,y in zip(cross,n))/(area*length)
        require(math.isfinite(d) and abs(d)>1e-4, "Ambiguous exported winding")
        dots.append(d)
        # Ignore vertex numbering and triangle orientation, but preserve exact
        # per-corner position, UV and skinning tuples (not just point sets).
        signatures.append(tuple(sorted(tuple(values[k][j] for k in names if k!="NORMAL")
                                       for j in t)))
    return {"triangles":len(dots),"reversed":sum(d<0 for d in dots),
            "minDot":min(dots),"maxDot":max(dots)}, sorted(signatures), material


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--blender", type=Path, required=True)
    args = parser.parse_args()
    roots = [args.root.resolve()/v for v in ("control","winding")]
    records, visuals, prior_cards = [], [], []
    for root, variant in zip(roots, ("control","winding")):
        r = json.loads((root/"winding-review.json").read_text())
        require(r["head"]==args.head and r["variant"]==variant and
                r["profileSha256"]==sha(HERE/"winding_profile.py") and
                r["builderSha256"]==sha(HERE/"build_winding.py") and
                r["priorReceiptSha256"]==sha(root/"guard-review.json") and
                r["assemblySha256"]==sha(root/"assembly.json") and
                not r["artisticAcceptance"] and not r["runtimeAcceptance"], "Winding receipt mismatch")
        records.append(r["orientation"])
        prior_cards.append(json.loads((root/"guard-review.json").read_text())["cards"])
        visuals.append(json.loads((root/"assembly.json").read_text())["visualReview"])
    before, after = records
    for key in ("triangles","positionsSha256","normalsSha256","weightsSha256",
                "originalTrianglesSha256","originalCornerUVSha256"):
        require(before[key]==after[key], "Unmatched author arrays: "+key)
    require(before["reversedBefore"]==before["reversedAfter"]==after["reversedBefore"]==before["triangles"]
            and after["reversedAfter"]==0 and
            before["outputTrianglesSha256"]==before["originalTrianglesSha256"] and
            before["outputCornerUVSha256"]==before["originalCornerUVSha256"] and
            after["outputTrianglesSha256"]!=before["outputTrianglesSha256"],
            "Invalid author winding intervention")
    require(prior_cards[0]==prior_cards[1], "Card geometry or v4 profile changed")
    for key in ("profile","resolution","views","lights","renderInputs","groomStatistics"):
        require(visuals[0][key]==visuals[1][key], "Unmatched visual configuration: "+key)
    qualification.RENDER_MODES = MODES
    base, candidate = [qualify(root,args.head,"frost",args.blender.resolve()) for root in roots]
    b, bs, bm = guard_export(base[0])
    c, cs, cm = guard_export(candidate[0])
    require(b["triangles"]==c["triangles"]==before["triangles"] and
            b["reversed"]==b["triangles"] and c["reversed"]==0,
            "Exported winding correction failed")
    require(bs==cs, "Exported position, UV or skinning correspondence changed")
    require(bm==cm, "Exported guard material changed")
    result = subprocess.run(["node",str(PROJECT/"factory/pb11_compatibility.cjs"),
                             str(base[0]),base[1],str(candidate[0]),candidate[1]],
                            text=True,capture_output=True,timeout=180)
    (args.root/"compatibility.json").write_text(result.stdout)
    require(result.returncode in (0,2),"Compatibility failure: "+result.stderr+result.stdout)
    cr = json.loads(result.stdout)
    require(cr["baseSha256"]==base[1] and cr["nextSha256"]==candidate[1],"Compatibility identity mismatch")
    (args.root/"winding-qualification.json").write_text(json.dumps({
        "head":args.head,"baseSha256":base[1],"candidateSha256":candidate[1],
        "control":b,"candidate":c,"exactCornerCorrespondence":True,
        "artisticAcceptance":False,"runtimeAcceptance":False
    },indent=2)+"\n")
    print("Actual exported card winding and matched source/visual evidence qualified; visual review pending.")


if __name__ == "__main__":
    main()
