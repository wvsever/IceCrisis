"""Prepare one real-terrain pedestrian candidate for an isolated DEV review.

Never modify the authored layout or definitions in place.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
from functools import lru_cache
from itertools import product
import hashlib
import json
from pathlib import Path
import subprocess

from .settlement_routes import plan, probe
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


STEP = 2
MARGIN = 12
HALF_WIDTH = 1.15
ENDPOINT_RADIUS = 8
MAX_FALLBACK_PAIRS = 16


def nearby(anchor, ground, rectangles):
    """Return bounded nearby usable grid points in distance order."""
    offsets = range(-ENDPOINT_RADIUS, ENDPOINT_RADIUS + 1, STEP)
    positions = [(anchor[0] + dx, anchor[1] + dz) for dx, dz in product(offsets, repeat=2)
                 if dx * dx + dz * dz <= ENDPOINT_RADIUS ** 2]
    positions.sort(key=lambda p: ((p[0] - anchor[0]) ** 2 + (p[1] - anchor[1]) ** 2, p))
    counts, usable = {}, []
    for p in positions:
        _, reason = probe(*p, ground=ground, rectangles=rectangles, half_width=HALF_WIDTH,
                          min_height=.3, max_grade=.65)
        counts[reason] = counts.get(reason, 0) + 1
        if reason == "usable":
            usable.append(p)
    return usable[:4], counts


def propose(ground, rectangles, trials=TRIALS):
    attempts, seen = [], set()
    ground = lru_cache(maxsize=100000)(ground)
    rectangles = tuple(rectangles)

    def attempt(start, end, mode):
        if (start, end) in seen or start == end:
            return None
        seen.add((start, end))
        diagnostics = {}
        route = plan(start, end, ground=ground, rectangles=rectangles, step=STEP,
                     margin=MARGIN, half_width=HALF_WIDTH, diagnostics=diagnostics)
        record = {"start": start, "end": end, "mode": mode, "diagnostics": diagnostics}
        if route is None:
            attempts.append({**record, "status": "no-route"})
            return None
        try:
            definition, placement = convert({"route": route}, NAME)
        except ValueError as error:
            attempts.append({**record, "status": "generator-rejected", "reason": str(error)})
            return None
        attempts.append({**record, "status": "candidate"})
        return route, definition, placement

    trials = tuple(trials)
    for start, end in trials:
        result = attempt(start, end, "authored")
        if result is not None:
            return attempts, *result
    pairs = {}
    for start, end in trials:
        starts, start_counts = nearby(start, ground, rectangles)
        ends, end_counts = nearby(end, ground, rectangles)
        attempts.append({"start": start, "end": end, "mode": "endpoint-search",
                         "status": "sampled", "startSamples": start_counts, "endSamples": end_counts,
                         "usableStarts": starts, "usableEnds": ends})
        for a, b in product(starts, ends):
            distance = sum((x-y)**2 for p, q in ((a, start), (b, end)) for x, y in zip(p, q))
            if a != b and (a, b) not in seen:
                pairs[a, b] = min(distance, pairs.get((a, b), distance))
    for start, end in sorted(pairs, key=lambda pair: (pairs[pair], pair))[:MAX_FALLBACK_PAIRS]:
        result = attempt(start, end, "nearby")
        if result is not None:
            return attempts, *result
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
    terrain = terrain.around(np.array([[min(xs)-MARGIN-ENDPOINT_RADIUS-4, 0, min(zs)-MARGIN-ENDPOINT_RADIUS-4],
                                       [max(xs)+MARGIN+ENDPOINT_RADIUS+4, 0, max(zs)+MARGIN+ENDPOINT_RADIUS+4]]))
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
