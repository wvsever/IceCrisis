"""Conservative horizontal building-envelope checks for settlement authoring.

The source is producer LOD0 groundFootprint metadata (non-snow bounds).
This is a visual spacing heuristic, not collision or terrain clearance.
"""
from __future__ import annotations

from functools import lru_cache
from itertools import combinations
import math


def footprint_rectangle(site, bounds):
    low, high = bounds
    x0, z0 = low[0], low[2]
    x1, z1 = high[0], high[2]
    if not all(math.isfinite(v) for v in (x0, z0, x1, z1, site["x"], site["z"], site["yawDegrees"])):
        raise ValueError("nonfinite footprint or site")
    if x0 >= x1 or z0 >= z1:
        raise ValueError("degenerate footprint")
    angle = math.radians(site["yawDegrees"])
    c, s = math.cos(angle), math.sin(angle)
    return tuple((site["x"] + x * c + z * s, site["z"] - x * s + z * c)
                 for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1)))


def axis_gap(a, b):
    """Largest signed interval separation along either rectangle's axes.

    Positive is a conservative lower bound on distance, negative means
    intersecting envelopes, and zero means touching. Not exact mesh distance.
    """
    gaps = []
    for rect in (a, b):
        for i in (0, 1):
            dx = rect[i + 1][0] - rect[i][0]
            dz = rect[i + 1][1] - rect[i][1]
            length = math.hypot(dx, dz)
            ux, uz = dx / length, dz / length
            pa = [x * ux + z * uz for x, z in a]
            pb = [x * ux + z * uz for x, z in b]
            gaps.append(max(min(pb) - max(pa), min(pa) - max(pb)))
    return max(gaps)


def footprint_guard(placements, selected_ids, metadata, minimum_gap):
    """Return a predicate for proposed parts, in selected_ids order.

    Each affected pair must preserve at least the smaller of the original
    axis gap and requested gap. Existing cramped sites may improve but not
    deteriorate. All other ground-fitted houses act as fixed neighbours.
    """
    if not math.isfinite(minimum_gap) or minimum_gap < 0:
        raise ValueError("minimum gap must be finite and nonnegative")
    if (metadata.get("assetId") != "AF-HOUSE-001" or metadata.get("units") != "metres"
            or metadata.get("profile") not in ("full", "fixture")):
        raise ValueError("expected AF-HOUSE-001 producer metadata in metres")
    entries = metadata.get("parts", [])
    bounds = {p["part"]: p["groundFootprint"] for p in entries if "groundFootprint" in p}
    if len(bounds) != len(entries):
        raise ValueError("missing or duplicate house footprint")
    houses = sorted((p for p in placements if p["assetId"] == "AF-HOUSE-001" and p["y"] == "ground"),
                    key=lambda p: p["id"])
    by_id = {p["id"]: p for p in houses}
    if not set(selected_ids) <= by_id.keys() or any(p["part"] not in bounds for p in houses):
        raise ValueError("missing house site or producer footprint")
    selected = set(selected_ids)
    original = {p["id"]: p["part"] for p in houses}

    @lru_cache(maxsize=4096)
    def rect(site, part):
        return footprint_rectangle(by_id[site], bounds[part])

    @lru_cache(maxsize=32768)
    def gap(a, pa, b, pb):
        return axis_gap(rect(a, pa), rect(b, pb))

    limits = [(a, b, min(minimum_gap, gap(a, original[a], b, original[b])))
              for a, b in combinations(by_id, 2) if a in selected or b in selected]

    def accepts(parts):
        if len(parts) != len(selected_ids):
            raise ValueError("candidate inventory does not match selected sites")
        proposed = dict(zip(selected_ids, parts))
        return all(gap(a, proposed.get(a, original[a]), b, proposed.get(b, original[b])) >= limit - 1e-8
                   for a, b, limit in limits)

    return accepts
