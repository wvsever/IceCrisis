"""Deterministic perspective inspection cameras in Y-up metre coordinates."""
from __future__ import annotations

import math
from itertools import product

# Yaw relative to the front (-Z at zero subject yaw), elevation, framing multiplier.
VIEWS = {
    "front34": (38, 11, 1.0), "back34": (215, 14, 1.0),
    "front": (0, 5, 1.0), "side": (90, 5, 1.0), "left": (270, 5, 1.0),
    "aerial": (50, 38, 1.05), "near": (30, 4, .42),
    "nearback": (205, 6, .42), "far": (30, 3, 4.0),
    "front-elevation": (0, 0, 1.0), "rear": (180, 0, 1.0),
    "right-elevation": (90, 0, 1.0), "left-elevation": (270, 0, 1.0),
    "overhead": (0, 89.5, 1.0), "isometric": (45, 35.26438968, 1.0),
    "material-closeup": (30, 8, .32),
}


def vertical_fov(focal_length_mm: float | None = None) -> float:
    """Full-frame-equivalent focal length with a fixed 24 mm vertical gate."""
    if focal_length_mm is None:
        return 34.0
    if not math.isfinite(focal_length_mm) or focal_length_mm <= 0:
        raise ValueError("focal length must be positive and finite")
    fov = math.degrees(2 * math.atan(12 / focal_length_mm))
    if not 5 <= fov <= 100:
        raise ValueError("focal length must produce a vertical field of view of 5–100 degrees")
    return fov


def review_camera(name, view, bounds, *, yaw_degrees=0, aspect=16 / 9,
                  fov=34.0, minimum_eye_y=1.0):
    """Frame a world-space AABB using its eight corners and the actual image aspect.

    Cropping presets deliberately reduce the framing distance but keep the eye
    outside the bounding box along the viewing axis.
    """
    if view not in VIEWS:
        raise ValueError(f"unknown view {view}")
    low, high = bounds
    values = (*low, *high, yaw_degrees, aspect, fov, minimum_eye_y)
    if (len(low) != 3 or len(high) != 3 or not all(map(math.isfinite, values))
            or any(a >= b for a, b in zip(low, high)) or aspect <= 0
            or not 5 <= fov <= 100 or minimum_eye_y < 1):
        raise ValueError("invalid camera bounds, aspect, field of view or eye height")
    yaw, elevation, scale = VIEWS[view]
    a, e = math.radians(yaw_degrees + yaw), math.radians(elevation)
    direction = (math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e))
    right = (math.cos(a), 0.0, math.sin(a))
    up = (-math.sin(a) * math.sin(e), math.cos(e), math.cos(a) * math.sin(e))
    centre = [(l + h) / 2 for l, h in zip(low, high)]
    if elevation == 0:
        centre[1] = max(centre[1], minimum_eye_y)
    def dot(x, y):
        return sum(i * j for i, j in zip(x, y))
    corners = [tuple(v - c for v, c in zip(p, centre)) for p in product(*zip(low, high))]
    tan_y = math.tan(math.radians(fov / 2))
    tan_x = tan_y * aspect
    front = max(dot(p, direction) for p in corners)
    framed = max(dot(p, direction) + 1.12 * max(abs(dot(p, right)) / tan_x,
                                               abs(dot(p, up)) / tan_y)
                 for p in corners)
    distance = max(1.01, front + .3, front + (framed - front) * scale)
    if direction[1] > 0:
        distance = max(distance, (minimum_eye_y - centre[1]) / direction[1])
    position = [c + distance * v for c, v in zip(centre, direction)]
    far = max(14000.0, distance + math.dist(low, high) + 1)
    return {"id": f"{name}-{view}", "purpose": f"{name}, {view}",
            "position": [round(v, 6) for v in position],
            "target": [round(v, 6) for v in centre],
            "verticalFovDegrees": fov, "near": .15, "far": far}
