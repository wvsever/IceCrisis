"""Regenerate the identical Frost recipe, varying only atlas sample coverage."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT/"factory"),str(PROJECT/"factory/producer")]
import pb11_assemble as assembly
from atlas_coverage_profile import wrap

MODES=("cards-on","cards-off","clay")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","coverage"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import core
    import bear_rig
    import bear_coat
    original=core.rasterize
    modes=assembly.RENDER_MODES
    record=[]
    core.rasterize=wrap(original,bear_rig.reach,bear_coat.FUR,args.variant=="coverage",record)
    assembly.RENDER_MODES=MODES
    saved=sys.argv
    try:
        # Keep the canonical Frost recipe, without experimental eye, lip,
        # or guard-v4 modifications, to isolate one atlas intervention.
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        core.rasterize=original
        assembly.RENDER_MODES=modes
    if len(record)!=1 or record[0]["rescuedTriangles"]<2:
        raise ValueError("Expected at least two isolated missed throat triangles")
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"atlas_coverage_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "renderModes":list(MODES),"coverage":record[0],
            "artisticAcceptance":False,"runtimeAcceptance":False}
    (args.out/"coverage-review.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    main()
