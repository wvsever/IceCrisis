"""Regenerate isolated baseline or shoulder-weight DEV draft in Blender."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / ".git").exists())
sys.path.insert(0, str(REPO / "games/arctic-leap/factory/producer"))
import bear
import bear_rig
import worker
from bear_rig_contract import skin_diagnostics
from rig import limit
from shoulder_weights import correct


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("baseline", "pb06"), required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git", "-C", str(REPO), "rev-parse", "HEAD"], text=True).strip()
    if head != args.expected_head or subprocess.check_output(
            ["git", "-C", str(REPO), "status", "--porcelain"], text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version != (4, 5, 14):
        parser.error("Use pinned Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("Generate drafts outside repository")
    out.mkdir(parents=True, exist_ok=False)
    original = bear.weigh
    evidence = {}

    def weigh(verts, tri, kind, bones):
        names, baseline = original(verts, tri, kind, bones)
        changed, metrics = correct(verts, names, baseline, bones, limit)
        evidence.update({"shoulders": metrics,
                         "changed_vertices": int(np.count_nonzero(np.any(changed != baseline, axis=1))),
                         "baseline": skin_diagnostics(names, baseline, bones),
                         "proposal": skin_diagnostics(names, changed, bones)})
        # Only the explicit candidate variant uses the correction. Fur
        # subsequently inherits the same corrected body weights.
        return names, changed if args.variant == "pb06" else baseline

    bear.weigh = weigh
    try:
        facts = worker.build("polar-bear-cub", out)
    finally:
        bear.weigh = original
    report = {"head": head, "variant": args.variant, "facts": facts,
              "rig_space": "A1: shifted author-space, before reach",
              "skin_diagnostics": evidence,
              "hashes": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                         for p in sorted(out.iterdir()) if p.is_file()},
              "scope": "regenerated DEV draft; not original approved master, TST or PRD"}
    (out/"pb06-shoulder-report.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
