#!/usr/bin/env python3
"""Bounded paired-renderer review of four original fictional interior cutaways.

Run with Blender's bundled Python after setup_cloud.sh. No GPU is required.
Only original images, receipts, layouts, and review reports enter evidence/.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PARTS = ("afr_office_cutaway", "afr_residential_cutaway",
         "afr_research_cutaway", "afr_workshop_cutaway")
SIZE = "960x540"


def run(*args):
    subprocess.run([sys.executable, *map(str, args)], cwd=ROOT, check=True)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def cases(profile):
    return ",".join(f"{part}-front34:{profile}" for part in PARTS)


def matched_layouts(off, on):
    """No placement, camera or global lighting change in the local-light comparison."""
    a, b = read(off), read(on)
    fixtures = []
    for item in b["structures"]["placements"]:
        fixtures.extend(item.pop("photographicLights", []))
    if a != b:
        raise ValueError("spotlight comparison changed layout or camera")
    if len(fixtures) != len(PARTS):
        raise ValueError(f"expected four authored lights, got {len(fixtures)}")
    if len({f["id"] for f in fixtures}) != len(fixtures):
        raise ValueError("duplicate authored lights")
    return fixtures


def verify_review(folder, profile, commit):
    report = read(folder / "review.json")
    expected = {(backend, case) for backend in ("cycles", "webgpu")
                for case in cases(profile).split(",")}
    seen = [(p["renderer"], p["case"]) for p in report["pictures"]]
    if set(seen) != expected or len(seen) != len(expected):
        raise ValueError(f"{folder.name}: unexpected capture matrix")
    if report["commit"] != commit or report["size"] != SIZE:
        raise ValueError(f"{folder.name}: wrong revision or dimensions")
    return {"sceneRevision": report["sceneRevision"], "pictures": len(seen)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    a = parser.parse_args()
    out = a.out.resolve()
    if out.is_relative_to(ROOT.parent) or (out.exists() and any(out.iterdir())):
        parser.error("--out must be new or empty and outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    evidence = out / "evidence"
    evidence.mkdir()
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if os.environ.get("AF_COMMIT", commit) != commit:
        parser.error("checkout does not match AF_COMMIT")
    builds = {}
    for mode in ("off", "on"):
        build = out / f"build-{mode}"
        builds[mode] = build
        run(ROOT / "scenes/preview_structures.py", "--out", build, "--package-only",
            "--views", "front34", "--lod", "0", "--size", SIZE,
            "--cache", out / "textures",
            *(arg for part in PARTS for arg in ("--part", part)),
            *(["--interior-lights"] if mode == "on" else []))
        shutil.copy2(build / "preview.layout.json", evidence / f"layout-{mode}.json")
    fixtures = matched_layouts(evidence / "layout-off.json", evidence / "layout-on.json")
    result = {"commit": commit, "size": SIZE, "parts": list(PARTS),
              "fixtures": fixtures, "status": "incomplete", "reviews": {}}
    manifest = evidence / "interior-review.json"

    def record():
        manifest.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    record()
    for name, mode, profile in (("night-off", "off", "polar-night"),
                                ("night-on", "on", "polar-night"),
                                ("day", "off", "clear-daylight")):
        folder = evidence / name
        before = ["--before", evidence / "night-off"] if name == "night-on" else []
        run(ROOT / "scenes/review_landscape.py", "--out", folder,
            "--package", builds[mode] / "package", "--cases", cases(profile),
            "--renderers", "cycles,webgpu", "--quality", "preview",
            "--size", SIZE, "--samples", "48", "--seed", "1",
            "--no-cache", *before)
        result["reviews"][name] = verify_review(folder, profile, commit)
        record()
    result["status"] = "captured-not-visually-reviewed"
    record()
    print(f"24 original captures validated by existing renderer receipt checks: {evidence}")


if __name__ == "__main__":
    main()
