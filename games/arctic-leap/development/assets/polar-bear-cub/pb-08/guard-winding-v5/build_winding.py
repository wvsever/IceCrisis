"""Generate same-head v4 controls and v5 candidate with one topology change."""
import argparse
import importlib.util
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
PREVIOUS = HERE.parent / "guard-relief-v4"
sys.path[:0] = [str(HERE), str(PREVIOUS), str(PROJECT / "factory"),
                str(PROJECT / "factory/producer")]
from winding_profile import wrap
from pb11_assemble import sha


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("control", "winding"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    import bear_coat
    # Load under a distinct module name: assembly imports its own build_review.
    spec = importlib.util.spec_from_file_location("pb08_guard_v4_builder",
                                                  PREVIOUS / "build_review.py")
    prior = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prior)
    original, saved = bear_coat.locks, sys.argv
    records = []
    try:
        bear_coat.locks = wrap(original, args.variant == "winding", records)
        sys.argv = [str(PREVIOUS / "build_review.py"), "--", "--expected-head",
                    args.expected_head, "--variant", "guard", "--out", str(args.out)]
        prior.main()
    finally:
        bear_coat.locks, sys.argv = original, saved
    if len(records) != 1:
        raise ValueError("Expected exactly one guard-card generation")
    receipt = {"head": args.expected_head, "variant": args.variant,
               "profileSha256": sha(HERE / "winding_profile.py"),
               "builderSha256": sha(Path(__file__)),
               "priorReceiptSha256": sha(args.out / "guard-review.json"),
               "assemblySha256": sha(args.out / "assembly.json"),
               "orientation": records[0], "artisticAcceptance": False,
               "runtimeAcceptance": False}
    (args.out / "winding-review.json").write_text(json.dumps(receipt, indent=2) + "\n")


if __name__ == "__main__":
    main()
