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
from clay_png import clay_payload


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--head",required=True)
    p.add_argument("--root",required=True,type=Path)
    p.add_argument("--blender",required=True,type=Path)
    args = p.parse_args()
    roots = [args.root.resolve()/v for v in ("baseline","nose")]
    reviews = []
    details = []
    for root, variant in zip(roots,("baseline","nose")):
        r = json.loads((root/"nose-review.json").read_text())
        require(r["head"] == args.head and r["variant"] == variant
                and r["profileSha256"] == sha(HERE/"nasal_surface.py")
                and r["builderSha256"] == sha(HERE/"build_review.py")
                and r["assemblySha256"] == sha(root/"assembly.json")
                and (r["calls"] > 0 if variant == "nose" else r["calls"] == 0)
                and (r["material"]["batches"] == r["calls"]
                     and 0 < r["material"]["changedTexels"] <= r["material"]["eligibleTexels"]
                     and r["material"]["nonNasalUnchanged"] is True
                     and r["material"]["occlusionUnchanged"] is True
                     if variant == "nose" else not r["material"])
                and r["artisticAcceptance"] is False
                and r["runtimeAcceptance"] is False, "Nasal receipt mismatch")
        a=json.loads((root/"assembly.json").read_text())
        reviews.append(a["visualReview"])
        detail=r["closeups"]
        names={f"{view}-{mode}.png" for view in ("nose-front","nose-oblique")
               for mode in ("cards-on","clay")}
        folder=root/"nasal-renders"
        require(detail["masterSha256"]==a["files"]["master.blend"]["sha256"]
                and detail["resolution"]==[512,512]
                and set(detail["views"])=={"nose-front","nose-oblique"}
                and set(detail["files"])==names
                and {p.name for p in folder.iterdir()}==names,
                "Invalid nasal detail inventory")
        for name in sorted(names):
            p=folder/name
            require(p.is_file() and not p.is_symlink()
                    and detail["files"][name]=={"bytes":p.stat().st_size,"sha256":sha(p)},
                    "Nasal PNG hash mismatch")
            with p.open("rb") as stream:
                prefix=stream.read(24)
            require(len(prefix)==24 and prefix[:8]==b"\x89PNG\r\n\x1a\n"
                    and prefix[12:16]==b"IHDR"
                    and struct.unpack(">II",prefix[16:24])==(512,512),
                    "Invalid nasal PNG")
        details.append(detail)
    for key in ("views","lights","resolution"):
        require(details[0][key]==details[1][key],"Unmatched nasal detail: "+key)
    for key in ("profile","resolution","views","lights","renderInputs"):
        require(reviews[0][key] == reviews[1][key],"Unmatched review configuration: "+key)
    for folder,key in (("renders",reviews),("nasal-renders",details)):
        for name in key[0]["files"]:
            if name.endswith("-clay.png"):
                require(clay_payload((roots[0]/folder/name).read_bytes()) ==
                        clay_payload((roots[1]/folder/name).read_bytes()),
                        "Clay image or stable metadata changed: "+name)
    base,candidate = [qualify(root,args.head,"frost",args.blender.resolve()) for root in roots]
    require(base[1] != candidate[1],"Nasal intervention did not change GLB")
    r = subprocess.run(["node",str(PROJECT.parents[1]/"3d-factory/pb11_compatibility.cjs"),
                        str(base[0]),base[1],str(candidate[0]),candidate[1]],
                       text=True,capture_output=True,timeout=180)
    (args.root/"compatibility.json").write_text(r.stdout)
    require(r.returncode == 0,"Incompatible or invalid assembly: "+r.stderr+r.stdout)
    c = json.loads(r.stdout)
    require(c["baseSha256"] == base[1] and c["nextSha256"] == candidate[1]
            and c["status"] == "unchanged-interfaces" and not c["review"] and not c["blockers"],
            "Compatibility receipt identity mismatch")
    print("Matched offline evidence verified; runtime and artistic review outstanding.")


if __name__ == "__main__":
    main()
