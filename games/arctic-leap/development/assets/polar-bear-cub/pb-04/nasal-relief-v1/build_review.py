"""Full Frost comparison plus original, matched nasal detail views."""
import argparse
import json
from pathlib import Path
import sys
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT.parents[1]/"3d-factory"),str(PROJECT.parents[1]/"3d-factory/producer")]
import pb11_assemble as assembly
from nasal_profile import wrap


def detail(out):
    import bpy
    # The assembly has already imported the canonical grooming review helper.
    import build_review as review
    master=out/"candidate/master.blend"
    original_hash=assembly.sha(master)
    bpy.ops.wm.open_mainfile(filepath=str(master))
    folder=out/"nasal-renders"
    folder.mkdir()
    review.VIEWS={
        "nose-front":((0,.665,.614),(0,-1,.12),.10),
        "nose-oblique":((0,.665,.614),(1,-1,.22),.10),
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
    parser.add_argument("--variant",choices=("baseline","nose"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_face
    original=bear_face.nose
    record={}
    calls=0
    if args.variant=="nose":
        correction=wrap(original,bear_face.SHIFT,bear_face.nostril,record)
        def replacement(triangles=1500):
            nonlocal calls
            calls+=1
            return correction(triangles)
        bear_face.nose=replacement
    saved=sys.argv
    try:
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        bear_face.nose=original
    if args.variant=="nose" and (calls!=1 or not record):
        raise ValueError("Nasal correction did not execute exactly once")
    closeups=detail(args.out)
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"nasal_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "calls":calls,"geometry":record,"closeups":closeups,
            "artisticAcceptance":False,"runtimeAcceptance":False}
    (args.out/"nose-review.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    main()
