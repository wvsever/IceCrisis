"""Use the existing Frost recipe; isolate one geometry change per process."""
import argparse
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path[:0] = [str(HERE), str(PROJECT.parents[1]/"3d-factory"), str(PROJECT.parents[1]/"3d-factory/producer")]
import pb11_assemble as assembly
from lid_rim_profile import wrap, refine, upper_mask


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("baseline","rim"), required=True)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import bear_face
    import numpy as np
    # Exercise actual producer rim before the build, including triangle audit.
    v,t,_,_ = bear_face.eye_rim()
    corrected = refine(v,t,bear_face.EYE,bear_face.EYE_R,32)
    displacement = float(np.max(np.linalg.norm(corrected-v,axis=1)))
    if not 0 < displacement <= .000451:
        raise ValueError("Unexpected measured rest rim displacement")
    protected = upper_mask(32) == 0
    if not np.array_equal(corrected.reshape(7,33,3)[:,protected], v.reshape(7,33,3)[:,protected]):
        raise ValueError("Protected lower rim or canthus moved")
    original = bear_face.eye_rim
    calls = 0
    if args.variant == "rim":
        corrected_rim = wrap(original,bear_face.EYE,bear_face.EYE_R,bear_face.smooth_normals)
        def replacement(segments=32):
            nonlocal calls
            calls += 1
            return corrected_rim(segments)
        bear_face.eye_rim = replacement
    saved_argv = sys.argv
    try:
        # Keep identical full Frost assembly, saved source/runtime pair, cameras
        # and lights. Only the rim generator is altered, in this process only.
        sys.argv = [__file__,"--","--expected-head",args.expected_head,
                    "--variant","frost","--out",str(args.out)]
        assembly.main()
    finally:
        sys.argv = saved_argv
        bear_face.eye_rim = original
    if args.variant == "rim" and calls == 0:
        raise ValueError("Rim correction did not execute")
    report = {"head":args.expected_head,"variant":args.variant,
              "profileSha256":assembly.sha(HERE/"lid_rim_profile.py"),
              "builderSha256":assembly.sha(Path(__file__)),
              "assemblySha256":assembly.sha(args.out/"assembly.json"),
              "calls":calls,"auditedMaxRestDisplacementMetres":displacement,
              "protectedLowerAndCanthiUnchanged":True,
              "artisticAcceptance":False,"blinkQualification":False}
    (args.out/"rim-review.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
