"""Generate matched Frost drafts with only isolated lip relief changed."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT.parents[1]/"3d-factory"),str(PROJECT.parents[1]/"3d-factory/producer")]
import pb11_assemble as assembly
from lip_relief_profile import wrap


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","lip"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_face
    original=bear_face.lips
    record={}
    calls=0
    if args.variant=="lip":
        correction=wrap(original,bear_face.smooth_normals,record)
        def replacement(path):
            nonlocal calls
            calls+=1
            return correction(path)
        bear_face.lips=replacement
    saved=sys.argv
    try:
        # Keep the canonical Frost recipe, explicitly NOT the experimental
        # lid-rim-v2 wrapper whose new irregular edge needs further work.
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        bear_face.lips=original
    if args.variant=="lip" and (calls!=1 or set(record)!={"upper","lower"}):
        raise ValueError("Lip correction did not execute exactly once")
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"lip_relief_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "calls":calls,"geometry":record,
            "artisticAcceptance":False,"mouthPoseQualification":False}
    (args.out/"lip-review.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    main()
