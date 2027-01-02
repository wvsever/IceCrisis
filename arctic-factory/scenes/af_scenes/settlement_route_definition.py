"""Convert a reviewed corridor report to one declarative DEV structure.

The generated definition and placement are separate files outside the scene.
The caller reviews them before adding them to the normal definitions/layout.
"""
import argparse
import json
import math
from pathlib import Path
import re


def convert(report, name):
    if not re.fullmatch(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*", name):
        raise ValueError("use a hyphenated lowercase definition ID")
    route = report.get("route")
    if route is None:
        raise ValueError("no route was found")
    points = route["points"]
    if not 2 <= len(points) <= 128 or any(len(p) != 3 or not all(math.isfinite(v) for v in p) for p in points):
        raise ValueError("expected 2 to 128 finite three-dimensional points")
    origin = points[0]
    local = [[round(v - o, 6) for v, o in zip(p, origin)] for p in points]
    for a, b in zip(local, local[1:]):
        run = math.hypot(b[0] - a[0], b[2] - a[2])
        rise = abs(b[1] - a[1])
        if not .5 <= run <= 5 or rise / run > .65:
            raise ValueError("segment is outside the pedestrian generator limits")
        if rise / run > .15 and rise > .18 * max(1, math.floor(run / .25)):
            raise ValueError("segment requires a different stair design")
    lines = ["schemaVersion: 1", f"id: {name}", f"title: {name.replace('-', ' ')}",
             "generator: settlement-pedestrian", "part: {asset: AF-HARBOUR-001}",
             "parameters:", "  points: " + json.dumps(local, allow_nan=False),
             "provenance: {source: original-design}"]
    placement = {"id": name, "assetId": "AF-HARBOUR-001", "part": name.replace("-", "_"),
                 "x": origin[0], "y": origin[1], "z": origin[2], "yawDegrees": 0}
    return "\n".join(lines) + "\n", placement


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--id", required=True)
    parser.add_argument("--out", type=Path, required=True, help="new directory outside the scene")
    args = parser.parse_args()
    definition, placement = convert(json.loads(args.report.read_text()), args.id)
    args.out.mkdir(parents=True, exist_ok=False)
    (args.out / (args.id + ".yaml")).write_text(definition, encoding="utf-8")
    (args.out / "placement.json").write_text(json.dumps(placement, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
