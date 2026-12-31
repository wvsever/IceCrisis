"""Verify the isolated Frost pair and report actual exported-body changes."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build_matched import assembly, components, OVERLAY
sys.path.insert(0, str(HERE.parent / "torso-v3-review-v1"))
from measure_body import measure, compare
import pb11_qualify_assembly as qualification


def require(condition, message):
    if not condition:
        raise ValueError(message)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--blender", type=Path, required=True)
    args = parser.parse_args()
    require(assembly.git("rev-parse", "HEAD") == args.head, "Checkout mismatch")
    root = args.root.resolve()
    require(not root.is_relative_to(assembly.REPO), "External output required")
    expected = qualification.expected_components
    qualified, reports = {}, {}
    for variant in ("control", "torso-v3"):
        folder = root / variant
        enabled = variant == "torso-v3"
        receipt = json.loads((folder / "torso-review.json").read_text())
        require(receipt["head"] == args.head and receipt["variant"] == variant
                and receipt["overlayApplied"] is enabled
                and receipt["overlaySha256"] == assembly.sha(OVERLAY)
                and receipt["builderSha256"] == assembly.sha(HERE / "build_matched.py")
                and receipt["assemblerSha256"] == assembly.sha(Path(assembly.__file__))
                and receipt["assemblySha256"] == assembly.sha(folder / "assembly.json")
                and receipt["fieldCalls"]["configured"] == 1
                and receipt["fieldCalls"]["evaluated"] > 0, "Torso receipt mismatch")
        reports[variant] = json.loads((folder / "assembly.json").read_text())
        try:
            qualification.expected_components = lambda v: components(expected, v, enabled)
            qualified[variant] = qualification.qualify(folder, args.head, "frost", args.blender.resolve())
        finally:
            qualification.expected_components = expected
    a, b = reports["control"], reports["torso-v3"]
    for key in ("producerInputs", "headFraction", "blender"):
        require(a[key] == b[key], "Unmatched " + key)
    require(a["componentInputs"][:-1] == b["componentInputs"][:-1], "Non-torso component changed")
    for key in ("profile", "resolution", "views", "lights", "renderInputs"):
        require(a["visualReview"][key] == b["visualReview"][key], "Unmatched visual configuration: "+key)
    base, candidate = qualified["control"], qualified["torso-v3"]
    baseline, corrected = measure(base[0]), measure(candidate[0])
    require(baseline["sha256"] == base[1] and corrected["sha256"] == candidate[1],
            "Measured GLB identity mismatch")
    delta = compare(baseline, corrected)
    require(any(abs(v) > 1e-6 for section in delta["sections"].values() for v in section.values()),
            "No measurable contour change")
    result = subprocess.run(["node", str(assembly.HERE / "pb11_compatibility.cjs"),
                             str(base[0]), base[1], str(candidate[0]), candidate[1]],
                            text=True, capture_output=True, timeout=180)
    (root / "compatibility.json").write_text(result.stdout)
    require(result.returncode in (0, 2), "Invalid compatibility: "+result.stderr+result.stdout)
    compatibility = json.loads(result.stdout)
    require(compatibility["baseSha256"] == base[1] and compatibility["nextSha256"] == candidate[1],
            "Compatibility identity mismatch")
    report = {"head": args.head, "overlaySha256": assembly.sha(OVERLAY),
              "baseline": baseline, "candidate": corrected, "candidate_minus_baseline": delta,
              "compatibilityStatus": compatibility["status"],
              "artisticAcceptance": False, "runtimeAcceptance": False,
              "scope": "same-checkout rest contour measurements, not biological acceptance"}
    (root / "torso-pair.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
