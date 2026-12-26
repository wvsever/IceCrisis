#!/usr/bin/env python3
"""Generate role-reconciliation evidence, never edit or promote source artwork."""
import argparse
import json
import subprocess
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import artwork_qa as qa

EXPECTED = {
    "lead-a": "03a62d40524ce796e76b82bceaa0115cc46d9025",
    "lead-b": "b0c47b6068062c4e3e308c963a207ae6fb895bf4",
    "project-manager-a": "c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0",
    "project-manager-b": "bae184e0645a2ac8e6412ea5a13fed865b676199",
}

def load(path, spec):
    with Image.open(path) as source:
        source.load()
        if source.mode != "RGBA" or source.format != "PNG":
            raise ValueError(f"Expected RGBA PNG: {path}")
        return {name: source.crop(qa.cell_bounds(*source.size, spec["columns"], spec["rows"], i))
                for i, name in enumerate(spec["frames"]) if name is not None}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--desktop-cell-height", type=int, default=144)
    parser.add_argument("--mobile-cell-height", type=int, default=160)
    args = parser.parse_args()
    if min(args.desktop_cell_height, args.mobile_cell_height) < 1:
        parser.error("cell heights must be positive")
    out = args.out.resolve()
    # Do not write into the repository or alter the evidence inputs.
    if out == ROOT or ROOT in out.parents:
        parser.error("choose an output directory outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ROOT / "manifest.json").read_text())
    records = {}
    groups = {}
    for stem, expected in EXPECTED.items():
        relative = f"characters/{stem}.png"
        path = ROOT / "candidates" / relative
        record = qa.digest(path)
        if record["git_blob"] != expected:
            raise ValueError(f"Candidate hash changed: {relative}")
        frames = load(path, manifest["sheets"][relative])
        role = stem.rsplit("-", 1)[0]
        groups.setdefault(role, {}).update(frames)
        records[relative] = {**record, "alpha": {
            name: qa.alpha_metrics(cell, connected=False) for name, cell in frames.items()}}
    run = subprocess.run([sys.executable, str(ROOT / "tools/validate.py"),
                          "--root", "candidates", "--report", str(out / "canonical-structural.json")],
                         cwd=ROOT, capture_output=True, text=True)
    (out / "canonical-structural.log").write_text(run.stdout + run.stderr)
    report = json.loads((out / "canonical-structural.json").read_text())
    for name, record in records.items():
        result = report["sheets"].get(name)
        if not result or result["sha256"] != record["sha256"]:
            raise ValueError(f"Validator did not inspect exact candidate: {name}")
        record["canonical_errors"] = result["errors"]
    for role, frames in groups.items():
        if len(frames) != 16:
            raise ValueError(f"Expected sixteen frames: {role}")
        for scale, height in (("desktop", args.desktop_cell_height), ("mobile", args.mobile_cell_height)):
            for bgname, bg in qa.BACKGROUNDS.items():
                qa.contact_sheet(list(frames.values()), list(frames), out / f"{role}-{scale}-{bgname}.png",
                                 height, bg, 4)
            for label, sequence, ms in (
                ("complete", list(frames), 220),
                ("walk", [f"walk{i}" for i in range(6)], 150),
                ("swim", ["swim0", "swim1"], 300),
                ("water-transition", ["jump", "swim0", "swim1", "sink", "dive"], 300),
            ):
                qa.loop([frames[name] for name in sequence], out / f"{role}-{scale}-{label}.gif",
                        height, qa.BACKGROUNDS["water"], ms)
    comparators = {
        "auditor (candidate)": ("candidates", "auditor", "10ed5f2af13a220ee5c16324df9529f430e7f219"),
        "developer": ("assets", "developer", "f5a0a4105f3473ce7044fbf5e02a927eaa4d685f"),
        "cub": ("assets", "cub", "b2e6190fc9dedefcc92f771b414a6ac0177335bb"),
    }
    for label, (folder, role, expected) in comparators.items():
        relative = f"characters/{role}-a.png"
        path = ROOT / folder / relative
        record = qa.digest(path)
        if record["git_blob"] != expected:
            raise ValueError(f"Comparison source changed: {folder}/{relative}")
        groups[label] = load(path, manifest["sheets"][relative])
        records[f"{folder}/{relative}"] = record
    for scale, height in (("desktop", args.desktop_cell_height), ("mobile", args.mobile_cell_height)):
        for bgname, bg in qa.BACKGROUNDS.items():
            qa.contact_sheet([frames["idle"] for frames in groups.values()], list(groups),
                             out / f"cross-role-{scale}-{bgname}.png", height, bg, len(groups))
    output = {"scope": "exact-hash structural diagnostics and representative previews only",
              "runtime_scale_verified": False, "canonical_exit_code": run.returncode,
              "records": records, "outputs": {
                  p.name: qa.digest(p) for p in sorted(out.iterdir())
                  if p.is_file() and p.suffix in (".png", ".gif")}}
    (out / "review.json").write_text(json.dumps(output, indent=2) + "\n")
    return int(any(record.get("canonical_errors") for record in records.values()))

if __name__ == "__main__":
    raise SystemExit(main())
