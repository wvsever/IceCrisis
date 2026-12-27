"""Bounded proper transverse triangle crossings, not collision/acceptance.

Coplanar, tangent, containment and topologically adjacent faces are not
classified. All coordinates are evaluated world-space metres.
"""
import math
import time
import resource

MAX_TRIANGLES_POSE = 100000
MAX_TRIANGLES_MODEL = 800000
MAX_SWEEP_POSE = 500000
MAX_SWEEP_MODEL = 4000000
MAX_WITNESSES = 12


def sub(a, b):
    return tuple(x-y for x, y in zip(a, b))


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2],
            a[0]*b[1]-a[1]*b[0])


def unit(v):
    n = math.hypot(*v)
    return tuple(x/n for x in v) if n else None


def section(tri, origin, normal, eps):
    distances = [dot(sub(p, origin), normal) for p in tri]
    if min(distances) >= -eps or max(distances) <= eps:
        return None
    points = [p for p, d in zip(tri, distances) if abs(d) <= eps]
    for i, j in ((0, 1), (1, 2), (2, 0)):
        a, b = distances[i], distances[j]
        if (a < -eps and b > eps) or (b < -eps and a > eps):
            t = a/(a-b)
            points.append(tuple(x+t*(y-x) for x, y in zip(tri[i], tri[j])))
    return points if len(points) == 2 else None


def proper_crossing(a, b, eps):
    """Return length of a shared transverse interior segment, or zero.

    Both faces must strictly straddle the other's plane. Excludes contact
    solely on a boundary and nearly parallel/coplanar configurations.
    """
    na = unit(cross(sub(a[1], a[0]), sub(a[2], a[0])))
    nb = unit(cross(sub(b[1], b[0]), sub(b[2], b[0])))
    if na is None or nb is None:
        return 0.0
    direction = cross(na, nb)
    if math.hypot(*direction) <= 1e-8:
        return 0.0
    direction = unit(direction)
    sa = section(a, b[0], nb, eps)
    sb = section(b, a[0], na, eps)
    if sa is None or sb is None:
        return 0.0
    x = sorted(dot(sub(p, a[0]), direction) for p in sa)
    y = sorted(dot(sub(p, a[0]), direction) for p in sb)
    overlap = min(x[1], y[1])-max(x[0], y[0])
    return overlap if overlap > eps else 0.0


def new_budget():
    return {"trianglesRemaining": MAX_TRIANGLES_MODEL,
            "sweepStepsRemaining": MAX_SWEEP_MODEL}


def diagnose(triangles, budget, extent):
    """Input tuples: (object, triangle index, vertex indices, points).

    Caller bounds extraction before allocating. A sweep step includes every
    active-list inspection, even if its AABB is rejected. No pair list is
    materialized. Partial counts are lower bounds, never a clean result.
    """
    started = time.perf_counter()
    eps = max(1e-10, extent * 1e-8)
    result = {"scope": "proper-transverse-nonadjacent-triangle-crossings",
              "status": "measured-scope-only", "triangleCount": len(triangles),
              "sweepSteps": 0, "narrowPhasePairs": 0, "crossingPairs": 0,
              "sameObjectPairs": 0, "differentObjectPairs": 0,
              "adjacentPairsExcluded": 0, "degenerateTrianglesExcluded": 0,
              "toleranceMetres": eps, "witnesses": [],
              "unsupported": ["coplanar overlap", "touching", "containment",
                              "adjacent faces", "intentional-overlap classification",
                              "unsampled poses"]}
    def finish():
        result["elapsedSeconds"] = time.perf_counter()-started
        result["processPeakRssKiB"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return result

    if len(triangles) > min(MAX_TRIANGLES_POSE, budget["trianglesRemaining"]):
        result["status"] = "unmeasured-triangle-budget"
        return finish()
    budget["trianglesRemaining"] -= len(triangles)
    limit = min(MAX_SWEEP_POSE, budget["sweepStepsRemaining"])
    if limit <= 0:
        result["status"] = "unmeasured-sweep-budget"
        return finish()
    boxes = []
    for obj, index, vertices, pts in triangles:
        if not all(math.isfinite(x) for p in pts for x in p):
            raise ValueError("Nonfinite evaluated triangle")
        lo = tuple(min(p[k] for p in pts) for k in range(3))
        hi = tuple(max(p[k] for p in pts) for k in range(3))
        if math.hypot(*cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))) <= eps**2:
            result["degenerateTrianglesExcluded"] += 1
            continue
        boxes.append((lo, hi, obj, index, vertices, pts))
    if not boxes:
        result["status"] = "unmeasured-no-nondegenerate-triangles"
        return finish()
    axis = max(range(3), key=lambda k: max(b[1][k] for b in boxes)-min(b[0][k] for b in boxes))
    boxes.sort(key=lambda b: (b[0][axis], b[2], b[3]))
    other = [k for k in range(3) if k != axis]
    active = []
    for box in boxes:
        survivors = []
        for prior in active:
            if result["sweepSteps"] >= limit:
                result["status"] = "partial-sweep-budget"
                budget["sweepStepsRemaining"] -= result["sweepSteps"]
                return finish()
            result["sweepSteps"] += 1
            if prior[1][axis] < box[0][axis]-eps:
                continue
            survivors.append(prior)
            if any(prior[1][k] < box[0][k]-eps or box[1][k] < prior[0][k]-eps for k in other):
                continue
            if prior[2] == box[2] and set(prior[4]).intersection(box[4]):
                result["adjacentPairsExcluded"] += 1
                continue
            result["narrowPhasePairs"] += 1
            length = proper_crossing(prior[5], box[5], eps)
            if length:
                result["crossingPairs"] += 1
                key = "sameObjectPairs" if prior[2] == box[2] else "differentObjectPairs"
                result[key] += 1
                if len(result["witnesses"]) < MAX_WITNESSES:
                    result["witnesses"].append({
                        "a": {"object": prior[2], "triangle": prior[3], "vertices": list(prior[4])},
                        "b": {"object": box[2], "triangle": box[3], "vertices": list(box[4])},
                        "intersectionLengthMetres": length})
        survivors.append(box)
        active = survivors
    budget["sweepStepsRemaining"] -= result["sweepSteps"]
    return finish()
