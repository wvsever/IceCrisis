"""Measure the terrain at shore ends of the two AF-LANDSCAPE-002 docks.

Review evidence only, not a road design, terrain alteration or navigation test.
Samples include LOD0 boulders and rock ledges. The deck height and shore-end
dimensions describe these two specific assets; they are not inferred from
their decorative mesh bounds.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

DOCKS = {"quay": ("jetty_concrete", 15.0, 1.8),
         "jetty-timber": ("jetty_timber", 12.0, 1.8)}
OFFSETS = (-.8, 0., .8)
DISTANCES = tuple(i / 2 for i in range(-4, 25))


def profile(site, *, shore_end, deck, ground):
    """Three parallel cross-sections along local +Z, from dock to land."""
    x0, z0 = site["x"], site["z"]
    angle = math.radians(site["yawDegrees"])
    c, s = math.cos(angle), math.sin(angle)
    y = site["y"] + deck
    lanes = []
    for lateral in OFFSETS:
        samples = []
        previous = None
        for distance in DISTANCES:
            along = shore_end + distance
            x = x0 + lateral * c + along * s
            z = z0 - lateral * s + along * c
            h = ground(x, z)
            valid = math.isfinite(h)
            delta = h - y if valid else None
            grade = (h - previous) / .5 if valid and previous is not None else None
            samples.append({"distanceFromDockEndMetres": distance,
                            "x": round(x, 6), "z": round(z, 6),
                            "terrainHeightMetres": round(h, 6) if valid else None,
                            "terrainMinusDeckMetres": round(delta, 6) if valid else None,
                            "gradeFromPrevious": round(grade, 6) if grade is not None else None})
            previous = h if valid else None
        at_end = next(v for v in samples if v["distanceFromDockEndMetres"] == 0)
        ashore = [v for v in samples if v["distanceFromDockEndMetres"] >= 0]
        lanes.append({"lateralOffsetMetres": lateral, "deckEnd": at_end,
                      "missingTerrainSamplesAshore": sum(v["terrainHeightMetres"] is None for v in ashore),
                      "samplesAboveDeckByHalfMetreAshore": sum(v["terrainMinusDeckMetres"] is not None
                                                               and v["terrainMinusDeckMetres"] > .5 for v in ashore),
                      "samples": samples})
    return {"deckHeightMetres": y, "shoreEndLocalZMetres": shore_end, "lanes": lanes}


def review(layout, ground, commit):
    if layout["sceneId"] != "AF-LANDSCAPE-002":
        raise ValueError("review requires AF-LANDSCAPE-002")
    sites = {s["id"]: s for s in layout["structures"]["placements"]}
    docks = {}
    for name, (part, end, deck) in DOCKS.items():
        site = sites[name]
        if site["assetId"] != "AF-PROP-001" or site["part"] != part or not isinstance(site["y"], (int, float)):
            raise ValueError(f"{name}: dock definition changed; review its dimensions")
        docks[name] = profile(site, shore_end=end, deck=deck, ground=ground)
    return {"sceneId": layout["sceneId"], "commit": commit, "terrainLOD": 0, "docks": docks,
            "limitations": ["Highest terrain triangle, including scattered boulders and ledges.",
                            "Samples do not include placed buildings, deck fittings or other structures.",
                            "No clearance, road design, collision or traversability certification.",
                            "Positive height difference identifies terrain above the dock datum, not a confirmed obstruction."]}


def main():
    from .layout import read_layout
    from .clearance import asset_surface
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--built", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    layout = read_layout(args.layout)
    terrain = asset_surface(args.built, layout["tileSets"][0]["assetId"])
    report = review(layout, terrain.top, args.commit)
    with args.out.open("x", encoding="utf-8") as output:
        json.dump(report, output, indent=2, allow_nan=False)
        output.write("\n")


if __name__ == "__main__":
    main()
