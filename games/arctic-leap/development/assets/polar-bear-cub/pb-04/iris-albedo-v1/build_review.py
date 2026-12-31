"""Matched integrated Frost drafts; isolate iris texture only."""
import argparse
import json
from pathlib import Path
import sys
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT.parents[1]/"3d-factory"),str(PROJECT.parents[1]/"3d-factory/producer")]
import pb11_assemble as assembly
from iris_profile import wrap


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","iris"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_face
    original=bear_face.eye_texture
    record={}
    calls=0
    if args.variant=="iris":
        correction=wrap(original,record)
        def replacement(size=256):
            nonlocal calls
            calls+=1
            return correction(size)
        bear_face.eye_texture=replacement
    saved=sys.argv
    try:
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        bear_face.eye_texture=original
    if args.variant=="iris" and (calls!=1 or not record):
        raise ValueError("Iris correction did not execute exactly once")
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"iris_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "calls":calls,"texture":record,
            "artisticAcceptance":False,"runtimeAcceptance":False}
    (args.out/"iris-review.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    main()
