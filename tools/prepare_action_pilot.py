#!/usr/bin/env python3
"""Prepare exact-commit reference art and an intentionally incomplete repair plan."""
import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from assemble_character import (ROOT, GROUPS, anchor_names, bounds, digest, git_blob,
                                png, require, sha, unique_object)
from validate import check

def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])

def read_blob(repo, revision, path):
    listing = git(repo, "ls-tree", revision, "--", path).decode().strip()
    parts = listing.split("\t")
    require(len(parts) == 2 and parts[1] == path, f"Missing exact Git path: {path}")
    mode, kind, expected = parts[0].split()
    require(mode == "100644" and kind == "blob", f"Not a regular Git blob: {path}")
    data = git(repo, "cat-file", "blob", expected)
    require(git_blob(data) == expected, f"Git blob mismatch: {path}")
    return data

def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n")

def prepare(repo, revision, role, action, out):
    repo, out = Path(repo).resolve(), Path(out).absolute()
    require(re.fullmatch(r"[0-9a-f]{40}", revision), "Expected full commit SHA")
    require(git(repo, "rev-parse", "--verify", revision + "^{commit}").decode().strip() == revision,
            "Revision is not the exact commit")
    require(re.fullmatch(r"[a-z][a-z-]*", role), "Invalid role")
    require(action in GROUPS, "Unknown action group")
    require(out.parent.is_dir() and out.parent.resolve() == out.parent,
            "Output parent must be an existing resolved directory")
    require(not out.is_relative_to(repo) and not out.exists() and not out.is_symlink(),
            "Use a fresh output directory outside the repository")
    raw_manifest = read_blob(repo, revision, "manifest.json")
    manifest = json.loads(raw_manifest, object_pairs_hook=unique_object)
    specs = {}
    for s in ("a", "b"):
        key = f"characters/{role}-{s}.png"
        require(key in manifest["sheets"], "Unknown canonical role")
        specs[s] = manifest["sheets"][key]
    ordered = [f for s in ("a","b") for f in specs[s]["frames"]]
    require(len(ordered) == 16 and set(ordered) == {f for fs in GROUPS.values() for f in fs},
            "Unsupported character manifest")
    stage = Path(tempfile.mkdtemp(prefix=".pilot-", dir=out.parent))
    try:
        (stage/"baseline-frames").mkdir()
        (stage/"generated").mkdir()
        (stage/"manifest.json").write_bytes(raw_manifest)
        baselines, records = {}, {}
        selected = set(GROUPS[action])
        for s, spec in specs.items():
            name = f"{role}-{s}.png"
            path = f"candidates/characters/{name}"
            data = read_blob(repo, revision, path)
            target = stage/name
            target.write_bytes(data)
            errors, _ = check(target, spec, manifest)
            require(not errors, f"Invalid baseline {path}: {errors}")
            baselines[s] = {"path":name,"sha256":sha(data)}
            im = png(data, path)
            for i, frame in enumerate(spec["frames"]):
                box = bounds(im, spec, i)
                cell = im.crop(box)
                bbox = cell.getchannel("A").getbbox()
                require(bbox is not None, f"Empty baseline frame: {frame}")
                entry = {"path":path,"blob_sha1":git_blob(data),"sheet_sha256":sha(data),
                         "cell":list(box),"size":list(cell.size),
                         "alpha_bbox":list(bbox),"pixel_sha256":digest(cell)}
                if frame in selected:
                    file = stage/"baseline-frames"/f"{frame}.png"
                    cell.save(file, format="PNG", compress_level=9)
                    entry["extracted_sha256"] = sha(file.read_bytes())
                    entry["extracted_path"] = file.relative_to(stage).as_posix()
                if frame == "idle":
                    ref = stage/"reference.png"
                    cell.save(ref, format="PNG", compress_level=9)
                records[frame] = entry
        reference_hash = sha((stage/"reference.png").read_bytes())
        plan = {"role":role,"base_commit":revision,"manifest_sha256":sha(raw_manifest),
                "reference":{"path":"reference.png","sha256":reference_hash,"approval":""},
                "scale_note":"","baseline":baselines,"cell_size":None,
                "frames":{f:{"path":f"generated/{f}.png","sha256":"",
                             "offset":None,"anchors":{k:None for k in sorted(anchor_names(f))}}
                          for f in GROUPS[action]}}
        write_json(stage/"plan.template.json", plan)
        receipt = {"schema":1,"role":role,"action":action,"revision":revision,
                   "manifest_sha256":sha(raw_manifest),"reference_sha256":reference_hash,
                   "reference_status":"candidate idle comparison only; owner approval required",
                   "baseline_frames":records,"replace":GROUPS[action],
                   "preserve":[f for f in ordered if f not in selected]}
        write_json(stage/"baseline-receipt.json", receipt)
        phases = {
            "walk":"Six coordinated phases: one leading-foot contact, weight transfer, passing; "
                   "then opposite leading-foot contact, weight transfer, passing. Review loop closure.",
            "swim":"Two reciprocal strokes; preserve physical handedness, body scale and waterline.",
            "alert":"Two coherent alert phases; retain costume and equipment.",
        }.get(action,"One independently articulated pose; preserve character identity.")
        target = records["idle"]["alpha_bbox"]
        brief = (f"# {role}: {action} generation input\n\n"
                 f"Exact baseline commit: {revision}\n\n"
                 "Attach the actual reference.png and relevant baseline-frames PNGs to the generator. "
                 "The baseline is a candidate comparison, not owner approval. Do not generate a dashboard, "
                 "contact-sheet labels or a complete A/B delivery pair.\n\n"
                 f"Generate only {', '.join(GROUPS[action])}. {phases}\n\n"
                 f"Idle reference foreground bounds: {target}; height {target[3]-target[1]} px. "
                 "Match role proportions, facing, camera, costume, equipment handedness and light. "
                 "Use transparent background, complete limbs, no ground or shadow. "
                 "Keep a consistent scale; no independent pose fitting, mirroring or stretching.\n\n"
                 "Review isolation, anatomy, opacity and movement before packing. Save isolated native "
                 "RGBA frames in generated/. Copy plan.template.json to plan.json, supply actual hashes, "
                 "owner approval, scale note, offsets and semantic anchors. Nulls and blanks intentionally "
                 "fail assembly. Preserve all non-selected decoded cells. Do not publish this package "
                 "or rejected attempts as candidate art. Independent exact-pair review is mandatory.\n")
        (stage/"generation-brief.md").write_text(brief)
        require(not out.exists() and not out.is_symlink(), "Output appeared during preparation")
        stage.rename(out)
        return receipt
    finally:
        if stage.exists():
            shutil.rmtree(stage)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--role", required=True)
    parser.add_argument("--action", required=True, choices=GROUPS)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = prepare(ROOT, args.revision, args.role, args.action, args.out)
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Pilot preparation rejected: {exc}\n")
    print(json.dumps(result, indent=2, sort_keys=True))

if __name__ == "__main__":
    main()
