"""Regenerate the unchanged Frost recipe with one additional card profile."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
PROJECT=next(p for p in HERE.parents if p.name=="arctic-leap")
sys.path[:0]=[str(HERE),str(PROJECT/"factory"),str(PROJECT/"factory/producer"),
              str(HERE.parent/"finer-cards-v2")]
import pb11_assemble as assembly
from guard_relief_profile import wrap

MODES=("cards-on","cards-off","clay")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","guard"),required=True)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_rig
    import card_profile
    original=card_profile.wrap
    modes=assembly.RENDER_MODES
    record=[]
    # Install after v2's width/roll/taper. The producer's existing v3 length
    # profile, root selection, geometry/UV budget and weights remain intact.
    def replacement(base_rows):
        return wrap(original(base_rows),bear_rig.SHIFT,args.variant=="guard",record)
    card_profile.wrap=replacement
    assembly.RENDER_MODES=MODES
    saved=sys.argv
    try:
        # Neither the unsuccessful rim nor the marginal lip experiment is
        # applied. Both variants start from the same PB-11 Frost recipe.
        sys.argv=[__file__,"--","--expected-head",args.expected_head,
                  "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv=saved
        card_profile.wrap=original
        assembly.RENDER_MODES=modes
    if len(record)!=1 or (args.variant=="guard" and not record[0]["changedCards"]):
        raise ValueError("Guard intervention did not execute exactly once")
    report={"head":args.expected_head,"variant":args.variant,
            "profileSha256":assembly.sha(HERE/"guard_relief_profile.py"),
            "builderSha256":assembly.sha(Path(__file__)),
            "assemblySha256":assembly.sha(args.out/"assembly.json"),
            "renderModes":list(MODES),"cards":record[0],
            "artisticAcceptance":False,"runtimeAcceptance":False}
    (args.out/"guard-review.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    main()
