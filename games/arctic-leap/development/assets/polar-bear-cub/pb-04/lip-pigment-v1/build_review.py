"""Full Frost comparison plus original, matched lip detail views."""
import argparse
import json
from pathlib import Path
import sys
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT.parents[1]/"3d-factory"),str(PROJECT.parents[1]/"3d-factory/producer")]
import pb11_assemble as assembly
from lip_pigment_profile import wrap


def detail(out):
    import bpy
    # The assembly has already imported the canonical grooming review helper.
    import build_review as review
    master=out/"candidate/master.blend"
    original_hash=assembly.sha(master)
    bpy.ops.wm.open_mainfile(filepath=str(master))
    folder=out/"lip-renders"
    folder.mkdir()
    review.VIEWS={
        "lip-front":((0,.626,.575),(0,-1,.10),.14),
        "lip-oblique":((0,.626,.575),(1,-1,.10),.14),
    }
    review.MODES=("cards-on","clay")
    views,lights=review.render(folder,bpy.data.objects["Bear rig"],
                              bpy.data.objects["Bear fur cards"])
    if assembly.sha(master)!=original_hash:
        raise ValueError("Detail render modified source")
    return {"views":views,"lights":lights,"resolution":[512,512],
            "masterSha256":original_hash,
            "files":{p.name:{"bytes":p.stat().st_size,"sha256":assembly.sha(p)}
                     for p in sorted(folder.glob("*.png"))}}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","pigment"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_face
    original=bear_face.atlas
    record={}
    calls=0
    if args.variant=="pigment":
        correction=wrap(original,record)
        def replacement(size=512):
            nonlocal calls
            calls+=1
            return correction(size)
        bear_face.atlas=replacement
    saved=sys.argv
    try:
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        bear_face.atlas=original
    if args.variant=="pigment" and (calls!=1 or not record):
        raise ValueError("Lip pigment correction did not execute exactly once")
    closeups=detail(args.out)
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"lip_pigment_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "calls":calls,"pigment":record,"closeups":closeups,
            "artisticAcceptance":False,"runtimeAcceptance":False}
    (args.out/"lip-review.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    main()
