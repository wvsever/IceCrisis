"""Review-only pedestrian corridor planning on actual LOD0 terrain.

Outputs candidate centerlines, never collision or navigation geometry.
"""
from __future__ import annotations

import argparse
from functools import lru_cache
import heapq
import json
import math
from pathlib import Path

from .settlement_footprints import footprint_rectangle


def point_distance(point, rectangle):
    """Horizontal distance to a rotated rectangular footprint (zero inside)."""
    x, z = point
    a, b, _, d = rectangle
    u = (b[0] - a[0], b[1] - a[1])
    v = (d[0] - a[0], d[1] - a[1])
    w = (x - a[0], z - a[1])
    def excess(edge):
        length = math.hypot(*edge)
        p = sum(e * q for e, q in zip(edge, w)) / length
        return max(0.0, -p, p - length)
    return math.hypot(excess(u), excess(v))


def probe(x, z, *, ground, rectangles, half_width, min_height, max_grade):
    """Classify a sampled point without relaxing the planner's constraints."""
    if any(point_distance((x, z), rect) < half_width for rect in rectangles):
        return None, "footprint"
    heights = [ground(x + dx, z + dz) for dx, dz in
               ((0, 0), (half_width, 0), (-half_width, 0), (0, half_width), (0, -half_width))]
    if not all(math.isfinite(h) for h in heights):
        return None, "missing-terrain"
    if min(heights) < min_height:
        return None, "low-ground"
    if max(heights) - min(heights) > 2 * half_width * max_grade:
        return None, "cross-relief"
    return heights[0], "usable"


def plan(start, end, *, ground, rectangles=(), step=2.0, margin=20.0,
         half_width=0.8, min_height=0.3, max_grade=0.65, walk_grade=0.15, diagnostics=None):
    """Bounded deterministic four-neighbour search; grade is rise / run.

    Endpoints must lie on the same sampling grid. A route is only a candidate:
    narrow terrain features between samples can be missed.
    """
    values = (*start, *end, step, margin, half_width, min_height, max_grade, walk_grade)
    if not all(math.isfinite(v) for v in values):
        raise ValueError("nonfinite route input")
    if not 0.5 <= step <= 5 or not 0 <= margin <= 60 or not 0 < half_width <= 5:
        raise ValueError("invalid step, margin or width")
    if not 0 < walk_grade <= max_grade <= 1:
        raise ValueError("invalid grade limits")
    goal = tuple(round((b - a) / step) for a, b in zip(start, end))
    if any(abs(a + i * step - b) > 1e-7 for a, b, i in zip(start, end, goal)):
        raise ValueError("end must align with the start sampling grid")
    pad = math.ceil(margin / step)
    low = tuple(min(0, i) - pad for i in goal)
    high = tuple(max(0, i) + pad for i in goal)
    if math.prod(b - a + 1 for a, b in zip(low, high)) > 12000:
        raise ValueError("route grid exceeds 12000 cells")

    def world(cell):
        return tuple(a + i * step for a, i in zip(start, cell))

    @lru_cache(maxsize=None)
    def height(cell):
        x, z = world(cell)
        return sample(x, z)

    @lru_cache(maxsize=None)
    def sample(x, z):
        h, reason = probe(x, z, ground=ground, rectangles=rectangles, half_width=half_width,
                          min_height=min_height, max_grade=max_grade)
        if diagnostics is not None:
            counts = diagnostics.setdefault("samples", {})
            counts[reason] = counts.get(reason, 0) + 1
        return h

    origin = (0, 0)
    start_height, end_height = height(origin), height(goal)
    if diagnostics is not None:
        diagnostics["startStatus"] = probe(*start, ground=ground, rectangles=rectangles, half_width=half_width,
                                           min_height=min_height, max_grade=max_grade)[1]
        diagnostics["endStatus"] = probe(*end, ground=ground, rectangles=rectangles, half_width=half_width,
                                         min_height=min_height, max_grade=max_grade)[1]
    if start_height is None or end_height is None:
        if diagnostics is not None:
            diagnostics["outcome"] = "blocked-endpoint"
        return None
    costs = {origin: 0.0}
    parents = {}
    queue = [(math.dist(origin, goal) * step, 0.0, origin)]
    while queue:
        _, cost, cell = heapq.heappop(queue)
        if cost != costs[cell]:
            continue
        if cell == goal:
            break
        for dx, dz in ((-1, 0), (0, -1), (0, 1), (1, 0)):
            nxt = (cell[0] + dx, cell[1] + dz)
            if not all(a <= n <= b for a, n, b in zip(low, nxt, high)):
                continue
            h = height(nxt)
            if h is None:
                continue
            p, q = world(cell), world(nxt)
            mid = sample((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if mid is None:
                continue
            grade = max(abs(mid - height(cell)), abs(h - mid)) / (step / 2)
            if grade > max_grade:
                if diagnostics is not None:
                    diagnostics["steepEdgeRejections"] = diagnostics.get("steepEdgeRejections", 0) + 1
                continue
            new_cost = cost + step * (1 + 4 * grade ** 2 + (grade > walk_grade))
            if new_cost < costs.get(nxt, math.inf):
                costs[nxt] = new_cost
                parents[nxt] = (cell, grade)
                heapq.heappush(queue, (new_cost + math.dist(nxt, goal) * step, new_cost, nxt))
    if diagnostics is not None:
        diagnostics["reachedCells"] = len(costs)
        diagnostics["outcome"] = "connected" if goal in costs else "disconnected"
    if goal not in costs:
        return None
    cells, grades = [goal], []
    while cells[-1] != origin:
        prev, grade = parents[cells[-1]]
        cells.append(prev)
        grades.append(grade)
    cells.reverse()
    grades.reverse()
    return {"points": [[world(c)[0], height(c), world(c)[1]] for c in cells],
            "segments": [{"grade": g, "suggestion": "stairs-review" if g > walk_grade else "walkway-review"}
                         for g in grades],
            "horizontalLengthMetres": len(grades) * step, "cost": costs[goal]}


def main():
    from .layout import read_layout
    from .clearance import asset_surface
    from .built import BuiltAsset

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--built", type=Path, required=True)
    parser.add_argument("--profile", choices=["full", "fixture"], default="full")
    parser.add_argument("--start", nargs=2, type=float, required=True, metavar=("X", "Z"))
    parser.add_argument("--end", nargs=2, type=float, required=True, metavar=("X", "Z"))
    parser.add_argument("--step", type=float, default=2.0)
    parser.add_argument("--margin", type=float, default=20.0)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    layout = read_layout(args.layout)
    assets = {}
    rectangles = []
    for site in layout["structures"]["placements"]:
        if site["y"] not in ("ground", "beside"):
            continue
        asset_id = site["assetId"]
        if asset_id not in assets:
            assets[asset_id] = BuiltAsset(args.built, asset_id, args.profile)
        entry = next(p for p in assets[asset_id].meta["parts"] if p["part"] == site["part"])
        rectangles.append(footprint_rectangle(site, entry.get("groundFootprint", entry["bounds"])))
    ground = asset_surface(args.built, layout["tileSets"][0]["assetId"])
    route = plan(args.start, args.end, ground=ground.top, rectangles=rectangles,
                 step=args.step, margin=args.margin)
    with args.out.open("x", encoding="utf-8") as output:
        json.dump({"sceneId": layout["sceneId"], "profile": args.profile, "route": route,
                   "limitations": ["Sampled terrain only; no collision or navigation authority",
                                   "Stair segments require geometric design and visual review"]},
                  output, indent=2, allow_nan=False)
        output.write("\n")


if __name__ == "__main__":
    main()
