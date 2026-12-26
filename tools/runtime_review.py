#!/usr/bin/env python3
"""Build a read-only, exact-commit artwork SIMULATION and release inventory."""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image
from validate import check
from artwork_factory import load_cells
from artwork_qa import alpha_metrics, loop, BACKGROUNDS
from transfer_binary import metadata

ROOT = Path(__file__).resolve().parents[1]
A = ["idle", *[f"walk{i}" for i in range(6)], "tense"]
B = ["alert0", "alert1", "cheer", "jump", "swim0", "swim1", "sink", "dive"]
ROLES = ["rescuer", "lead", "developer", "consultant", "colleague", "project-manager", "auditor", "cub"]
ACCEPTED = {
    "assets/environment/floes-wide.png": ("sha256", "3a72804d9229c5c98e0089d7e64b18bb37a09c17772d4c0725d654e06ba00da5", "validation/wide-ice/acceptance.json"),
    "assets/environment/berg-wide.png": ("sha256", "e3f076d988cd2b046fcfc31d75cb4968e44d88212b70acb3723803e9a60eaeb1", "validation/wide-ice/acceptance.json"),
    "assets/environment/breakup.png": ("sha256", "9bd7713d4ead323daabdc87cc80d6ead66bc4906f56145b24ccced04d0df1fab", "validation/breakup-badges/acceptance.json"),
    "assets/ui/achievement-badges.png": ("sha256", "ec2db5c3cb9204bceb3c0990e2bd1693a5a71235bd0a18ede556f295cb022daf", "validation/breakup-badges/acceptance.json"),
    "candidates/environment/floes-tall.png": ("git_blob_sha", "cabbd0f671eb0019a3f7e76b5c381292e3c080e4", "validation/mobile-ice/independent-qa.md"),
    "candidates/environment/berg-tall.png": ("git_blob_sha", "1844ae9c5bd832202cefe0e37d742e772d2cab48", "validation/mobile-ice/independent-qa.md"),
}
# Sheets that once had the wrong role name: rejected under any role but their own.
IDENTITY = {
    "0f9abed3e0b0406886c1e352680cec49e97c6436": "auditor", "116ff96a714b4fad900f01eac2faf5d76f4ae95a": "auditor",
    "c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0": "project-manager", "bae184e0645a2ac8e6412ea5a13fed865b676199": "project-manager",
}
REFERENCES = [
    "references/pack-2.3/characters/idle-characters.png",
    "references/pack-2.3/characters/action-poses.png",
    "references/pack-2.3/environment/surface-ice.png",
    "references/pack-2.3/environment/underwater-ice.png",
    "references/game-2.2/desktop-chromium-02-introduction.jpg",
    "references/game-2.2/desktop-chromium-04-level1.jpg",
    "references/game-2.2/mobile-webkit-04-level1.jpg",
    "references/game-2.2/desktop-chromium-11-underwater.jpg",
]

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()

def exact_bytes(root, commit, name):
    path = root / name
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root):
        raise ValueError(f"Missing/nonregular input: {name}")
    data = path.read_bytes()
    receipt = metadata(data)
    if git(root, "rev-parse", f"{commit}:{name}") != receipt["git_blob_sha"]:
        raise ValueError(f"Committed-byte mismatch: {name}")
    return data, receipt

def validate_contract(m):
    specs = m["sheets"]
    expected = {f"characters/{r}-{s}.png" for r in ROLES for s in "ab"}
    expected |= {"environment/floes-wide.png", "environment/floes-tall.png", "environment/berg-wide.png",
                 "environment/berg-tall.png", "environment/breakup.png", "ui/achievement-badges.png"}
    if set(specs) != expected or m["target_sheet_count"] != 22 or m["target_occupied_cells"] != 168:
        raise ValueError("Unexpected canonical inventory")
    if sum(f is not None for s in specs.values() for f in s["frames"]) != 168:
        raise ValueError("Unexpected occupied cell count")
    environment_order = {
        "environment/floes-wide.png": [f"{p}-{s}" for p in "AB" for s in ("intact","melting","cracked","critical")],
        "environment/floes-tall.png": [f"{p}-{s}" for p in "AB" for s in ("intact","melting","cracked","critical")],
        "environment/berg-wide.png": ["melting","cracked","critical",None],
        "environment/berg-tall.png": ["melting","cracked","critical",None],
        "environment/breakup.png": [f"{p}-{s}" for p in ("wide","tall") for s in ("large-pieces","smaller-pieces","small-remains")],
    }
    for name, spec in specs.items():
        f = spec["frames"]
        if len(f) != spec["rows"] * spec["columns"] or len(set(x for x in f if x is not None)) != sum(x is not None for x in f):
            raise ValueError(f"Invalid frame grid: {name}")
        if name.startswith("characters/") and (f != (A if name.endswith("-a.png") else B) or (spec["columns"], spec["rows"]) != (4,2)):
            raise ValueError(f"Incorrect canonical character order: {name}")
        if name in environment_order and f != environment_order[name]:
            raise ValueError(f"Incorrect deterioration order: {name}")

def disposition(name, receipt):
    role = IDENTITY.get(receipt["git_blob_sha"])
    if role and Path(name).stem[:-2] != role:
        return {"status": "REJECTED", "evidence": "issue #16 (incorrect role identity)"}
    known = ACCEPTED.get(name)
    if known and receipt[known[0]] == known[1]:
        return {"status": "ACCEPTED", "evidence": known[2]}
    return {"status": "UNVERIFIED", "evidence": "No exact-byte acceptance registered in this harness"}

def sequences(name, frames):
    if name.startswith("characters/"):
        return {}
    if name.startswith("environment/floes"):
        return {p: [f for f in frames if f.startswith(p+"-")] for p in ("A","B")}
    if name.endswith("breakup.png"):
        return {p: [f for f in frames if f.startswith(p+"-")] for p in ("wide","tall")}
    return {"all": list(frames)}

def build(root, out, commit):
    root, out = root.resolve(), out.resolve()
    if not re.fullmatch(r"[0-9a-f]{40}", commit) or git(root, "rev-parse", "HEAD") != commit:
        raise ValueError("Expected exact checked-out commit")
    if out.is_relative_to(root):
        raise ValueError("Output must be outside artwork checkout")
    raw, manifest_hash = exact_bytes(root, commit, "manifest.json")
    m = json.loads(raw)
    validate_contract(m)
    site = out / "site"
    site.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT/"validation/runtime-review/index.html", site/"index.html")
    report = {"mode": "SIMULATION_ONLY", "commit": commit, "manifest": manifest_hash,
              "runtime_contract": {"engine": None, "bindings": None, "collision_polygons": None,
                                   "anchors": None, "timing": None, "waterline": None},
              "roles": ROLES, "canonical": {}, "references": {}, "errors": []}
    pairs = {}
    pair_hashes = {}
    for name, spec in m["sheets"].items():
        entry = {"occupied_cells": sum(f is not None for f in spec["frames"]), "variants": {},
                 "owner": name.split("/")[0] if not name.startswith("characters/") else name.split("/")[1][:-6]}
        report["canonical"][name] = entry
        for folder in ("assets","candidates"):
            full = folder+"/"+name
            if not (root/full).exists() and not (root/full).is_symlink():
                continue
            rec = {"path": full, "binary_integrity": "FAIL", "structural": "NOT_RUN",
                   "artistic": {"status":"UNVERIFIED"}, "runtime": "BLOCKED", "promotion": "NOT_AUTHORIZED"}
            entry["variants"][folder] = rec
            try:
                data, receipt = exact_bytes(root, commit, full)
                rec.update(receipt, binary_integrity="VERIFIED", artistic=disposition(full,receipt))
                errors, frames = check(root/full, spec, m)
                rec.update(structural="FAIL" if errors else "PASS", errors=errors, frames=frames)
                if errors:
                    report["errors"].extend(f"{full}: {e}" for e in errors)
                    continue
                cells = load_cells(root/full, spec)
                dest = site/folder/name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                rec["frames_by_name"] = {}
                for fr in frames:
                    key = fr["name"]
                    if key is None:
                        continue
                    cell = cells[key]
                    metrics = alpha_metrics(cell, connected=False)
                    rec["frames_by_name"][key] = {"cell": fr["cell"], "bbox": metrics["bbox"],
                        "center_x_fraction": metrics["center_x_fraction"], "bottom_fraction": metrics["bottom_fraction"],
                        "extent_fraction": metrics["extent_fraction"], "opaque_pct": metrics["opaque_pct"],
                        "interior_below_230_pct": metrics["interior_below_230_pct"],
                        "hidden_rgb_pixels": metrics["hidden_rgb_pixels"]}
                rec["diagnostics"] = {}
                groups = sequences(name, cells)
                if name.startswith("characters/"):
                    role = name.split("/")[1][:-6]
                    pairs.setdefault((folder,role),{}).update(cells)
                    for key, cell in cells.items():
                        crop=cell.crop(cell.getchannel("A").getbbox())
                        clean=Image.new("RGBA",crop.size)
                        clean.alpha_composite(crop)
                        digest=hashlib.sha256(str(clean.size).encode()+clean.tobytes()).hexdigest()
                        pair_hashes.setdefault((folder,role),{}).setdefault(digest,[]).append(key)
                    groups = {"sheet": list(cells)}
                    if name.endswith("-a.png"):
                        groups["walk"] = A[1:7]
                    else:
                        groups["swim"] = ["swim0","swim1"]
                for label, seq in groups.items():
                    vals = [rec["frames_by_name"][k] for k in seq]
                    rec["diagnostics"][label] = {
                        "center_x_range": max(v["center_x_fraction"] for v in vals)-min(v["center_x_fraction"] for v in vals),
                        "bottom_range": max(v["bottom_fraction"] for v in vals)-min(v["bottom_fraction"] for v in vals),
                        "note": "Geometric proxies; no semantic feet, top-surface or collision conclusion"}
                    for scale,h in (("desktop",96),("mobile",48)):
                        p = out/"previews"/folder/name.removesuffix(".png")/f"{label}-{scale}.gif"
                        p.parent.mkdir(parents=True,exist_ok=True)
                        loop([cells[k] for k in seq],p,h,BACKGROUNDS["water"],200)
            except (OSError,ValueError,KeyError,subprocess.CalledProcessError) as exc:
                rec["error"] = str(exc)
                report["errors"].append(f"{full}: {exc}")
        entry["availability"] = "FINAL_PATH" if "assets" in entry["variants"] else "CANDIDATE_ONLY" if entry["variants"] else "MISSING"
    report["duplicate_pose_flags"] = [{"folder":folder,"role":role,"frames":names} for (folder,role), hashes in pair_hashes.items() for names in hashes.values() if len(names)>1]
    for (folder, role), cells in pairs.items():
        if set(cells) == set(A+B):
            p = out/"previews"/folder/f"{role}-complete.gif"
            p.parent.mkdir(parents=True,exist_ok=True)
            loop([cells[k] for k in A+B],p,96,BACKGROUNDS["water"],200)
    for name in REFERENCES:
        try:
            data, receipt = exact_bytes(root,commit,name)
            dest = site/name
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data)
            report["references"][name] = receipt
        except (OSError,ValueError,subprocess.CalledProcessError) as exc:
            report["errors"].append(str(exc))
    report["summary"] = {"canonical_sheets": 22, "canonical_cells":168,
        "present": sum(bool(e["variants"]) for e in report["canonical"].values()),
        "represented_cells": sum(e["occupied_cells"] for e in report["canonical"].values() if e["variants"]),
        "missing": [n for n,e in report["canonical"].items() if not e["variants"]],
        "runtime_verified":0, "promotion_authorized":0}
    (site/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report["summary"],indent=2))
    return int(bool(report["errors"]))

if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=ROOT)
    p.add_argument("--out",type=Path,required=True)
    p.add_argument("--expected-head",required=True)
    a=p.parse_args()
    raise SystemExit(build(a.root,a.out,a.expected_head))
