"""Generate matched, review-only integrated DEV drafts in Blender 4.5.14."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
LANE = REPO / "games/arctic-leap/development/assets/polar-bear-cub"
COMPONENTS = [
    LANE / "pb-02/torso-v2/adult_body_profile.py",
    LANE / "pb-06/shoulder-weights-v1/shoulder_weights.py",
]


def sha(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def git(*args):
    return subprocess.check_output(["git", "-C", str(REPO), *args], text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("baseline", "integrated"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if git("rev-parse", "HEAD") != args.expected_head or git("status", "--porcelain"):
        parser.error("Exact clean checkout required")
    out = args.out.resolve()
    if out.is_relative_to(REPO) or out.exists():
        parser.error("Use a new output directory outside the repository")
    import bpy
    import numpy as np
    if bpy.app.version != (4, 5, 14):
        parser.error("Use Blender 4.5.14")
    sys.path.insert(0, str(HERE / "producer"))
    for component in COMPONENTS:
        sys.path.insert(0, str(component.parent))
    import bear
    import bear_rig
    import worker
    from adult_body_profile import review_field
    from shoulder_weights import correct
    from rig import limit
    from bear_rig_contract import skin_diagnostics

    out.mkdir(parents=True)
    folder = out / "candidate"
    folder.mkdir()
    original_field, original_weigh = bear.field, bear.weigh
    evidence = {}
    if args.variant == "integrated":
        bear.field = review_field(original_field, bear_rig.SHIFT)

        def weigh(verts, tri, kind, bones):
            names, baseline = original_weigh(verts, tri, kind, bones)
            changed, metrics = correct(verts, names, baseline, bones, limit)
            evidence.update({
                "shoulders": metrics,
                "changedVertices": int(np.count_nonzero(np.any(changed != baseline, axis=1))),
                "baseline": skin_diagnostics(names, baseline, bones),
                "proposal": skin_diagnostics(names, changed, bones)
            })
            return names, changed
        bear.weigh = weigh
    try:
        facts = worker.build("polar-bear-cub", folder)
    finally:
        bear.field, bear.weigh = original_field, original_weigh
    if args.variant == "integrated" and not evidence:
        raise ValueError("Shoulder correction did not execute")
    report = {
        "schemaVersion": 1, "head": args.expected_head, "variant": args.variant,
        "blender": bpy.app.version_string, "facts": facts,
        "componentInputs": [{
            "path": str(p.relative_to(REPO)), "sha256": sha(p),
            "applied": args.variant == "integrated"
        } for p in COMPONENTS],
        "producerInputs": [{"path": str(p.relative_to(REPO)), "sha256": sha(p)}
                           for p in sorted((HERE / "producer").glob("*.py"))],
        "skinDiagnostics": evidence,
        "files": {p.name: {"bytes": p.stat().st_size, "sha256": sha(p)}
                  for p in sorted(folder.iterdir()) if p.is_file()},
        "classification": "regenerated-review-only-dev-draft",
        "approvedMaster": False, "published": False, "artisticAcceptance": False
    }
    (out / "assembly.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
