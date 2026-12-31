"""Verify paired original offline evidence; no stage nomination."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
PROJECT = next(p for p in HERE.parents if p.name == "arctic-leap")
sys.path.insert(0, str(PROJECT.parents[1] / "3d-factory"))
from pb11_qualify_assembly import qualify, require
from pb11_assemble import sha


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--head", required=True)
    p.add_argument("--root", required=True, type=Path)
    p.add_argument("--blender", required=True, type=Path)
    args = p.parse_args()
    require(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=PROJECT,
                                    text=True).strip() == args.head,
            "Checkout mismatch")
    root = args.root.resolve()
    require(not root.is_relative_to(PROJECT.parents[1]), "External review directory required")
    variants = ("baseline", "hindpaw")
    roots = [root / v for v in variants]
    reports = []
    for folder, variant in zip(roots, variants):
        r = json.loads((folder / "hindpaw-review.json").read_text())
        require(r["head"] == args.head and r["variant"] == variant
                and r["profileSha256"] == sha(HERE / "hindpaw_contour.py")
                and r["builderSha256"] == sha(HERE / "build_review.py")
                and r["assemblySha256"] == sha(folder / "assembly.json")
                and r["artisticAcceptance"] is False
                and r["runtimeAcceptance"] is False, "Review identity mismatch")
        if variant == "hindpaw":
            require(r["applications"] == 1 and r["fieldEvaluations"] > 0
                    and -.00301 <= r["probes"]["heelFieldDelta"] < -.002
                    and r["probes"]["protectedFieldDeltas"] == [0, 0],
                    "Correction not witnessed")
        else:
            require(r["applications"] == r["fieldEvaluations"] == 0 and not r["probes"],
                    "Contaminated comparator")
        reports.append(json.loads((folder / "assembly.json").read_text()))
    for key in ("componentInputs", "producerInputs", "headFraction", "blender"):
        require(reports[0][key] == reports[1][key], "Unmatched assembly: " + key)
    visuals = [r["visualReview"] for r in reports]
    for key in ("profile", "resolution", "views", "lights", "renderInputs"):
        require(visuals[0][key] == visuals[1][key], "Unmatched render: " + key)
    base, candidate = [qualify(folder, args.head, "frost", args.blender.resolve())
                       for folder in roots]
    require(base[1] != candidate[1], "Intervention did not change GLB")
    r = subprocess.run(["node", str(PROJECT.parents[1] / "3d-factory/pb11_compatibility.cjs"),
                        str(base[0]), base[1], str(candidate[0]), candidate[1]],
                       text=True, capture_output=True, timeout=180)
    (root / "compatibility.json").write_text(r.stdout)
    require(r.returncode in (0, 2), "Invalid compatibility: " + r.stderr + r.stdout)
    c = json.loads(r.stdout)
    require(c["baseSha256"] == base[1] and c["nextSha256"] == candidate[1],
            "Compatibility receipt identity mismatch")
    pairs = {name: {"baseline": f["sha256"],
                    "hindpaw": visuals[1]["files"][name]["sha256"],
                    "identicalBytes": f == visuals[1]["files"][name]}
             for name, f in visuals[0]["files"].items()}
    (root / "matched-review.json").write_text(json.dumps({
        "head": args.head, "kind": "offline-blender-rest-review",
        "baselineGlbSha256": base[1], "hindpawGlbSha256": candidate[1],
        "pairs": pairs, "artisticAcceptance": False, "runtimeAcceptance": False,
        "contactQualification": False,
    }, indent=2) + "\n")
    print("Matched original evidence verified; inspect PNGs and qualify posed contact separately.")


if __name__ == "__main__":
    main()
