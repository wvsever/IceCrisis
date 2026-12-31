"""Generate isolated same-checkout Frost controls and torso-v3 drafts."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
OVERLAY = HERE.parent / "torso-v3/torso_refinement.py"
sys.path[:0] = [str(PROJECT.parents[1] / "3d-factory"), str(HERE.parent / "torso-v2"),
                str(OVERLAY.parent)]
import pb11_assemble as assembly


def components(original, variant, enabled):
    return original(variant) + [(OVERLAY, enabled)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("control", "torso-v3"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    import adult_body_profile as torso
    import torso_refinement
    enabled = args.variant == "torso-v3"
    original, expected, argv = torso.review_field, assembly.expected_components, sys.argv
    calls = {"configured": 0, "evaluated": 0}

    def compose(baseline, shift):
        calls["configured"] += 1
        field = original(baseline, shift)
        if enabled:
            field = torso_refinement.review_field(field, shift)

        def evaluate(points):
            calls["evaluated"] += 1
            return field(points)
        return evaluate

    try:
        torso.review_field = compose
        assembly.expected_components = lambda variant: components(expected, variant, enabled)
        sys.argv = [str(assembly.__file__), "--", "--expected-head", args.expected_head,
                    "--variant", "frost", "--out", str(args.out)]
        assembly.main()
    finally:
        torso.review_field, assembly.expected_components, sys.argv = original, expected, argv
    if calls["configured"] != 1 or calls["evaluated"] < 1:
        raise ValueError("Expected one torso configuration and actual field evaluation")
    receipt = {"head": args.expected_head, "variant": args.variant, "overlayApplied": enabled,
               "overlaySha256": assembly.sha(OVERLAY), "builderSha256": assembly.sha(Path(__file__)),
               "assemblerSha256": assembly.sha(Path(assembly.__file__)),
               "assemblySha256": assembly.sha(args.out / "assembly.json"),
               "fieldCalls": calls, "artisticAcceptance": False, "runtimeAcceptance": False}
    (args.out / "torso-review.json").write_text(json.dumps(receipt, indent=2)+"\n")


if __name__ == "__main__":
    main()
