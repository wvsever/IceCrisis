"""Review-only redistribution of existing building descriptions over explicit sites.

No generated coordinates, new assets, runtime changes or collision authority.
"""
from __future__ import annotations

import argparse
from collections import Counter
from copy import deepcopy
import itertools
import json
import math
from pathlib import Path

from .settlement_footprints import footprint_guard


def redistribute(layout: dict, slot_ids: list[str], radius: float = 35.0, *,
                 house_metadata: dict | None = None, minimum_gap: float = 2.0) -> tuple[dict, dict]:
    """Reduce nearby identical parts using deterministic, strictly improving swaps.

    Callers select compatible sites explicitly. Keep the exact part inventory and
    site transforms, so the existing composer can recheck ground footprints.
    The objective is a repetition diagnostic, not photographic acceptance.
    """
    if not math.isfinite(radius) or radius <= 0:
        raise ValueError("radius must be finite and positive")
    if len(slot_ids) != len(set(slot_ids)) or not 2 <= len(slot_ids) <= 64:
        raise ValueError("select 2 to 64 distinct sites")
    candidate = deepcopy(layout)
    placements = candidate.get("structures", {}).get("placements", [])
    by_id = {p["id"]: p for p in placements}
    if len(by_id) != len(placements) or not set(slot_ids) <= by_id.keys():
        raise ValueError("unknown or duplicate placement ID")
    sites = [by_id[i] for i in sorted(slot_ids)]
    if any(p["assetId"] != "AF-HOUSE-001" or p["y"] != "ground" for p in sites):
        raise ValueError("sites must be ground-fitted house placements")
    if len({p.get("fill") for p in sites}) != 1:
        raise ValueError("select sites with the same foundation fill")
    guard = (footprint_guard(placements, [p["id"] for p in sites], house_metadata, minimum_gap)
             if house_metadata is not None else None)
    original = [p["part"] for p in sites]
    parts = original.copy()
    pairs = list(itertools.combinations(range(len(sites)), 2))
    weights = {}
    for i, j in pairs:
        distance = math.hypot(sites[i]["x"] - sites[j]["x"], sites[i]["z"] - sites[j]["z"])
        if not math.isfinite(distance) or distance <= 0:
            raise ValueError("sites must have finite distinct coordinates")
        if distance < radius:
            weights[i, j] = (1 - distance / radius) ** 2

    def score(values):
        return math.fsum(w for (i, j), w in weights.items() if values[i] == values[j])

    before = score(parts)
    current = before
    # Bounded deterministic local search; no random global state.
    swaps = 0
    for _ in range(32):
        best = current
        choice = None
        for i, j in pairs:
            if parts[i] == parts[j]:
                continue
            parts[i], parts[j] = parts[j], parts[i]
            value = score(parts)
            eligible = value < best - 1e-12 and (guard is None or guard(parts))
            parts[i], parts[j] = parts[j], parts[i]
            if eligible:
                best, choice = value, (i, j)
        if choice is None:
            break
        i, j = choice
        parts[i], parts[j] = parts[j], parts[i]
        current = best
        swaps += 1
    for site, part in zip(sites, parts):
        site["part"] = part
    return candidate, {
        "radiusMetres": radius,
        "before": before,
        "after": current,
        "swaps": swaps,
        "footprintGuard": {"profile": house_metadata["profile"], "minimumAxisGapMetres": minimum_gap}
        if guard is not None else None,
        "inventory": dict(sorted(Counter(parts).items())),
        "changes": [
            {"id": p["id"], "before": old, "after": new}
            for p, old, new in zip(sites, original, parts) if old != new
        ],
    }


def main() -> None:
    from .layout import check_layout, read_layout

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--slots", nargs="+", required=True)
    parser.add_argument("--radius", type=float, default=35.0)
    parser.add_argument("--house-metadata", type=Path, help="built/AF-HOUSE-001/house.json from the same producer revision")
    parser.add_argument("--minimum-gap", type=float, default=2.0)
    args = parser.parse_args()
    if args.out.resolve() == args.layout.resolve():
        parser.error("output must not overwrite the baseline")
    try:
        metadata = json.loads(args.house_metadata.read_text(encoding="utf-8")) if args.house_metadata else None
        candidate, report = redistribute(read_layout(args.layout), args.slots, args.radius,
                                         house_metadata=metadata, minimum_gap=args.minimum_gap)
        check_layout(candidate)
        with args.out.open("x", encoding="utf-8") as output:
            json.dump(candidate, output, indent=2, allow_nan=False)
            output.write("\n")
    except (ValueError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
