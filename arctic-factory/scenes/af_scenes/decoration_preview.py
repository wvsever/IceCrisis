"""Read-only, geometry-backed decoration preview for existing land scenes.

Run from scenes/: python -m af_scenes.decoration_preview --help
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Callable

from .decoration import Decoration, Disk, propose_cluster


def footprint_radius(bounds: dict) -> float:
    """Conservative horizontal radius about the part origin, not its centre."""
    low, high = bounds["min"], bounds["max"]
    if (len(low) != 3 or len(high) != 3
            or not all(math.isfinite(v) for v in (*low, *high))
            or any(a > b for a, b in zip(low, high))):
        raise ValueError("invalid built bounds")
    radius = math.hypot(max(abs(low[0]), abs(high[0])), max(abs(low[2]), abs(high[2])))
    if radius <= 0 or not math.isfinite(radius):
        raise ValueError("invalid horizontal footprint")
    return radius


def reservations(layout: dict, radius: Callable[[str, str], float],
                 anchors: dict[str, list[float]]) -> tuple[tuple[Disk, ...], frozenset[str]]:
    """Include explicit/expanded structures, their rock fills and terrain anchors."""
    disks, ids = [], set()
    for item in layout["structures"]["placements"]:
        r = radius(item["assetId"], item["part"])
        ids.add(item["id"])
        if "fill" in item:
            r = max(r, radius("AF-PROP-001", item["fill"]))
            ids.add(item["id"] + "-fill")
        disks.append(Disk(item["x"], item["z"], r))
    for item in layout["clearanceAnchors"]:
        point = anchors.get(item["terrainAnchor"])
        if point is None:
            raise ValueError(f"missing terrain anchor: {item['terrainAnchor']}")
        disks.append(Disk(point[0], point[2], item["radiusMetres"]))
    for item in layout.get("floes", {}).get("explicit", []):
        ids.add(item["id"])
    return tuple(disks), frozenset(ids)


def preview(layout: dict, built: Path, profile: str, *, layer: str, seed: int,
            region: Disk, parts: tuple[tuple[str, str], ...], count: int, attempts: int,
            max_relief: float, min_height: float, gap: float,
            keep_out: tuple[Disk, ...] = ()) -> dict:
    """Return candidate records only; never edit a source layout or game."""
    from af_contracts.errors import ContractError
    from .built import BuiltAsset
    from .clearance import asset_surface
    from .compose import TERRAIN
    from .layout import check_layout

    check_layout(layout)
    structures = layout.get("structures")
    if not structures or structures.get("gameGround") or "collections" in structures:
        raise ValueError("requires an expanded land layout without gameGround")
    if not any(tile["assetId"] == TERRAIN for tile in layout["tileSets"]):
        raise ValueError("requires AF-TERRAIN-001 land; other ground types are not supported")
    if not layer.startswith("decor-"):
        raise ValueError("preview layer must start with decor-")
    if any(asset not in ("AF-ROCK-001", "AF-PLANT-001") for asset, _ in parts):
        raise ValueError("preview supports rock and plant decorations only")
    if min_height <= 0 or max_relief > structures["maxGroundRangeMetres"]:
        raise ValueError("require positive land elevation and relief within the layout limit")

    low, high = layout["extent"]["min"], layout["extent"]["max"]
    if not (low[0] <= region.x - region.radius <= region.x + region.radius <= high[0]
            and low[2] <= region.z - region.radius <= region.z + region.radius <= high[2]):
        raise ValueError("decoration region must lie inside the scene extent")

    assets = {}

    def asset(asset_id):
        if asset_id not in assets:
            assets[asset_id] = BuiltAsset(built, asset_id, profile)
        return assets[asset_id]

    def radius(asset_id, part):
        for item in asset(asset_id).parts:
            if item["part"] == part:
                return footprint_radius(item["lods"][0]["bounds"])
        raise ContractError(f"{asset_id}/{part}: part was not built")

    terrain = asset(TERRAIN)
    anchors = {item["id"]: item["position"] for item in terrain.meta["anchors"]}
    occupied, existing_ids = reservations(layout, radius, anchors)
    # A generated tile or floe ID must not collide with a preview ID.
    tile_ids = {f"{tile['idPrefix']}-{part['part']}"
                for tile in layout["tileSets"] for part in asset(tile["assetId"]).parts}
    variants = tuple(Decoration(a, p, radius(a, p)) for a, p in parts)
    surface = asset_surface(built, TERRAIN)
    candidates = propose_cluster(layer=layer, seed=seed, region=region, variants=variants,
                                 count=count, attempts=attempts, reserved=occupied + keep_out,
                                 ground=surface.top, max_relief=max_relief, min_height=min_height,
                                 gap=gap, existing_ids=existing_ids | tile_ids)
    # Validate exactly the same shape that a reviewer could append to the layout.
    proposed = {**layout, "structures": {**structures,
                "placements": [*structures["placements"], *candidates]}}
    check_layout(proposed)
    from .decoration_plan import layout_sha256
    return {"sceneId": layout["sceneId"], "profile": profile, "layer": layer, "seed": seed,
            "baselineLayoutSha256": layout_sha256(layout),
            "requested": count, "proposed": len(candidates), "placements": candidates}


def main(argv: list[str] | None = None) -> int:
    from af_contracts.errors import ContractError
    from .layout import read_layout

    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--built", type=Path, required=True)
    parser.add_argument("--profile", choices=("fixture", "full"), default="full")
    parser.add_argument("--layer", required=True)
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--region", type=float, nargs=3, metavar=("X", "Z", "RADIUS"), required=True)
    parser.add_argument("--part", nargs=2, metavar=("ASSET", "PART"), action="append", required=True)
    parser.add_argument("--count", type=int, required=True)
    parser.add_argument("--attempts", type=int, default=128)
    parser.add_argument("--max-relief", type=float, default=0.1)
    parser.add_argument("--min-height", type=float, default=0.1)
    parser.add_argument("--gap", type=float, default=0.5)
    parser.add_argument("--keep-out", type=float, nargs=3, metavar=("X", "Z", "RADIUS"),
                        action="append", default=[])
    args = parser.parse_args(argv)
    try:
        result = preview(read_layout(args.layout), args.built, args.profile,
                         layer=args.layer, seed=args.seed, region=Disk(*args.region),
                         parts=tuple(tuple(part) for part in args.part), count=args.count,
                         attempts=args.attempts, max_relief=args.max_relief,
                         min_height=args.min_height, gap=args.gap,
                         keep_out=tuple(Disk(*disk) for disk in args.keep_out))
    except (ContractError, OSError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
