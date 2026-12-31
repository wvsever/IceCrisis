"""Compare exact existing Frost assembly with only the FR2-06 overlay."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path[:0] = [str(HERE), str(PROJECT.parents[1] / "3d-factory"),
                str(PROJECT.parents[1] / "3d-factory/producer"), str(HERE.parent / "limb-v1")]
import pb11_assemble as assembly
import limb_profile
from hindpaw_contour import review_field


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("baseline", "hindpaw"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    import bear_face
    import bear_rig
    import numpy as np
    original = limb_profile.review_field
    applications, evaluations = 0, 0
    probes = {}

    def compose(base, shift):
        nonlocal applications
        applications += 1
        limb = original(base, shift)
        correction = review_field(limb, shift, bear_rig.ANKLE,
                                  bear_rig.HIND_OUT, bear_face.toes(False))
        # Verify the real producer coordinate transform and exact protected
        # regions, not a second hand-authored landmark fixture.
        c, s = np.cos(bear_rig.HIND_OUT), np.sin(bear_rig.HIND_OUT)
        x, y, z = np.array([[.043,.068,.015], [.043,.025,.015],
                           [.043,.110,.015]]).T
        ankle = bear_rig.ANKLE
        p = np.column_stack((ankle[0]+c*x+s*z, y, ankle[2]-s*x+c*z))
        delta = np.asarray(correction(p), dtype=float) - limb(p)
        if not (delta[0] < -.002 and np.all(delta[1:] == 0)):
            raise ValueError("Producer-frame correction/protection probe failed")
        probes.update({"heelFieldDelta": float(delta[0]),
                       "protectedFieldDeltas": delta[1:].tolist()})

        def evaluated(points):
            nonlocal evaluations
            evaluations += 1
            return correction(points)
        return evaluated

    if args.variant == "hindpaw":
        limb_profile.review_field = compose
    saved = sys.argv
    try:
        sys.argv = [__file__, "--", "--expected-head", args.expected_head,
                    "--variant", "frost", "--out", str(args.out)]
        assembly.main()
    finally:
        sys.argv = saved
        limb_profile.review_field = original
    if args.variant == "hindpaw" and (applications != 1 or evaluations < 1):
        raise ValueError("Hindpaw overlay did not execute exactly once in assembly")
    report = {
        "head": args.expected_head, "variant": args.variant,
        "profileSha256": assembly.sha(HERE / "hindpaw_contour.py"),
        "builderSha256": assembly.sha(Path(__file__)),
        "assemblySha256": assembly.sha(args.out / "assembly.json"),
        "applications": applications, "fieldEvaluations": evaluations,
        "probes": probes, "artisticAcceptance": False, "runtimeAcceptance": False,
    }
    (args.out / "hindpaw-review.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
