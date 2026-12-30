"""Verify the paired Frost candidate bytes, atlas coverage witness and 36 PNGs."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path.insert(0,str(PROJECT/"factory"))
import pb11_qualify_assembly as qualification
from pb11_qualify_assembly import qualify,require
from pb11_assemble import sha

MODES=("cards-on","cards-off","clay")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--head",required=True)
    p.add_argument("--root",required=True,type=Path)
    p.add_argument("--blender",required=True,type=Path)
    args=p.parse_args()
    roots=[args.root.resolve()/v for v in ("baseline","coverage")]
    reviews,records=[],[]
    for root,variant in zip(roots,("baseline","coverage")):
        r=json.loads((root/"coverage-review.json").read_text())
        require(r["head"]==args.head and r["variant"]==variant
                and r["profileSha256"]==sha(HERE/"atlas_coverage_profile.py")
                and r["builderSha256"]==sha(HERE/"build_review.py")
                and r["assemblySha256"]==sha(root/"assembly.json")
                and r["renderModes"]==list(MODES)
                and r["artisticAcceptance"] is False
                and r["runtimeAcceptance"] is False,"Coverage receipt mismatch")
        reviews.append(json.loads((root/"assembly.json").read_text())["visualReview"])
        records.append(r["coverage"])
    before,after=records
    for key in ("originalMaskSha256","proposedTexels","rescuedTriangles",
                "skippedConflicts","witnesses"):
        require(before[key]==after[key],"Unmatched coverage witness: "+key)
    require(before["addedTexels"]==0 and before["resultMaskSha256"]==before["originalMaskSha256"]
            and after["addedTexels"]==after["proposedTexels"]>0
            and after["resultMaskSha256"]!=before["resultMaskSha256"]
            and after["rescuedTriangles"]>=2,"Invalid coverage intervention")
    for key in ("profile","resolution","views","lights","renderInputs","groomStatistics"):
        require(reviews[0][key]==reviews[1][key],"Unmatched review configuration: "+key)
    # Existing verification function checks the exact inventory, hashes and
    # dimensions; use our extra control mode only inside this process.
    qualification.RENDER_MODES=MODES
    base,candidate=[qualify(root,args.head,"frost",args.blender.resolve()) for root in roots]
    require(base[1]!=candidate[1],"Coverage intervention did not change GLB")
    r=subprocess.run(["node",str(PROJECT/"factory/pb11_compatibility.cjs"),
                      str(base[0]),base[1],str(candidate[0]),candidate[1]],
                     text=True,capture_output=True,timeout=180)
    (args.root/"compatibility.json").write_text(r.stdout)
    require(r.returncode in (0,2),"Incompatible or invalid assembly: "+r.stderr+r.stdout)
    c=json.loads(r.stdout)
    require(c["baseSha256"]==base[1] and c["nextSha256"]==candidate[1],
            "Compatibility receipt identity mismatch")
    print("Matched offline evidence verified; runtime and artistic review outstanding.")


if __name__=="__main__":
    main()
