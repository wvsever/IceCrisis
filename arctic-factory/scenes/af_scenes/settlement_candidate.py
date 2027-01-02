"""Prepare one real-terrain pedestrian candidate for an isolated DEV review.

Never modify the authored layout or definitions in place.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess

from .settlement_routes import plan
from .settlement_route_definition import convert

SCENE = "AF-LANDSCAPE-002"
NAME = "afr18-village-corridor"
# Exploratory corridors between the existing church and residential area.
# These are not door positions or surveyed routes.
TRIALS = (((580, -3018), (550, -3018)),
          ((580, -3016), (550, -3016)),
          ((580, -3020), (550, -3020)),
          ((580, -3014), (550, -3014)))


def append_candidate(raw, placement):
    if raw["sceneId"] != SCENE:
        raise ValueError("requires settlement layout")
    result = deepcopy(raw)
    structures = result["structures"]
    if any(p["id"] == placement["id"] for p in structures["placements"]):
        raise ValueError("candidate placement ID already exists")
    structures["placements"].append(deepcopy(placement))
    if "AF-HARBOUR-001" not in structures.setdefault("onlyPlaced", []):
        structures["onlyPlaced"].append("AF-HARBOUR-001")
    return result


def propose(ground, rectangles, trials=TRIALS):
    attempts = []
    for start, end in trials:
        route = plan(start, end, ground=ground, rectangles=rectangles, step=2,
                     margin=12, half_width=1.15)
        record = {"start": start, "end": end}
        if route is None:
            attempts.append({**record, "status": "no-route"})
            continue
        try:
            definition, placement = convert({"route": route}, NAME)
        except ValueError as error:
            attempts.append({**record, "status": "generator-rejected", "reason": str(error)})
            continue
        attempts.append({**record, "status": "candidate"})
        return attempts, route, definition, placement
    return attempts, None, None, None


def main():
    from .layout import read_layout, expand_collections, check_layout
    from .clearance import asset_surface
    from .built import BuiltAsset
    from .settlement_footprints import footprint_rectangle
    import numpy as np

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, required=True, help="canonical full landscape build directory")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    if args.out.resolve().is_relative_to(root.parent):
        parser.error("output must be outside the repository")
    commit = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    report = json.loads((args.baseline / "build-report.json").read_text())
    if (report.get("scene") != SCENE or report.get("profile") != "full"
            or report.get("commit") != commit or report.get("workingTreeDirty") is not False
            or report.get("canonicalInterpreter") is not True):
        raise ValueError("baseline must be a clean canonical full build of this exact settlement revision")
    if subprocess.check_output(["git", "-C", str(root), "status", "--porcelain", "--untracked-files=all", "--", "."], text=True):
        raise ValueError("prepare the candidate from a clean Factory checkout")
    raw_bytes = args.layout.read_bytes()
    expected = root / "scenes" / (SCENE + ".layout.json")
    if raw_bytes != expected.read_bytes():
        raise ValueError("layout must match the current checkout")
    raw = json.loads(raw_bytes)
    layout = read_layout(args.layout)
    built = args.baseline / "built"
    BuiltAsset(built, "AF-TERRAIN-001", "full")
    terrain = asset_surface(built, "AF-TERRAIN-001")
    # Limit expensive height sampling to the authored local search region.
    xs = [p[0] for pair in TRIALS for p in pair]
    zs = [p[1] for pair in TRIALS for p in pair]
    terrain = terrain.around(np.array([[min(xs)-16, 0, min(zs)-16],
                                       [max(xs)+16, 0, max(zs)+16]]))
    assets, rectangles = {}, []
    for site in layout["structures"]["placements"]:
        if site["assetId"] not in assets:
            assets[site["assetId"]] = BuiltAsset(built, site["assetId"], "full")
        entry = next(p for p in assets[site["assetId"]].meta["parts"] if p["part"] == site["part"])
        # Include fixed-height land props, not only ground-fitted houses.
        if site["y"] in ("ground", "beside") or entry["kind"] == "land":
            bounds = entry["groundFootprint"] if "groundFootprint" in entry else entry["bounds"]
            rectangles.append(footprint_rectangle(site, bounds))
    attempts, route, definition, placement = propose(terrain.top, rectangles)
    args.out.mkdir(parents=True, exist_ok=False)
    result = {"sceneId": SCENE, "commit": commit, "baselineLayoutSha256": hashlib.sha256(raw_bytes).hexdigest(),
              "baselineRevision": report["revisions"][SCENE], "attempts": attempts,
              "route": route, "status": "candidate" if route else "no-candidate",
              "limitations": ["Exploratory endpoints; not building entrances",
                              "Terrain sampling is not final geometric clearance",
                              "Footprints exclude water-kind assets and generated foundation fill"]}
    if route:
        candidate = append_candidate(raw, placement)
        check_layout(expand_collections(candidate))
        (args.out / (NAME + ".yaml")).write_text(definition, encoding="utf-8")
        (args.out / "candidate.layout.json").write_text(json.dumps(candidate, indent=2) + "\n", encoding="utf-8")
    (args.out / "candidate-report.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(result["status"])


if __name__ == "__main__":
    main()
