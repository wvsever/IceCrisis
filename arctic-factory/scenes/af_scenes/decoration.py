"""Opt-in authoring aid for decorative clusters; emits ordinary layout placements.

No existing placement is moved. Pass conservative footprint disks derived from
built assets and reserved areas, and an actual ground-height sampler.
"""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import math
import random
import re
from typing import Callable


@dataclass(frozen=True)
class Disk:
    x: float
    z: float
    radius: float


@dataclass(frozen=True)
class Decoration:
    asset_id: str
    part: str
    radius: float


def _valid_disk(disk: Disk) -> bool:
    return all(math.isfinite(v) for v in (disk.x, disk.z, disk.radius)) and disk.radius > 0


def _overlaps(a: Disk, b: Disk, gap: float) -> bool:
    return math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius + gap


def propose_cluster(
    *, layer: str, seed: int, region: Disk, variants: tuple[Decoration, ...],
    count: int, attempts: int, reserved: tuple[Disk, ...],
    ground: Callable[[float, float], float], max_relief: float,
    min_height: float = 0.0, gap: float = 0.2,
    yaw_start: float = 0.0, yaw_span: float = 360.0,
    existing_ids: frozenset[str] = frozenset(),
) -> list[dict]:
    """Generate layout-ready ground placements in a circular authored zone.

    Uniform-area disk samples, per-layer RNG and bounded attempts. Return fewer
    than requested rather than forcing unsuitable placements. No automatic
    insertion into a scene. Ground queries are conservative samples, not a
    replacement for the composer's full footprint and LOD0 clearance checks.
    """
    slug = r"[a-z0-9]+([_-]+[a-z0-9]+)*"
    if not re.fullmatch(slug, layer) or not isinstance(seed, int):
        raise ValueError("invalid layer or seed")
    if not isinstance(count, int) or not isinstance(attempts, int) or not 0 <= count <= attempts <= 4096:
        raise ValueError("expected 0 <= count <= attempts <= 4096")
    if not _valid_disk(region) or not all(_valid_disk(d) for d in reserved):
        raise ValueError("invalid region or reserved footprint")
    if not variants or any(not re.fullmatch(r"AF-[A-Z]+-[0-9]{3}", v.asset_id)
                           or not re.fullmatch(slug, v.part)
                           or not math.isfinite(v.radius) or v.radius <= 0 for v in variants):
        raise ValueError("invalid decoration variant")
    if not all(math.isfinite(v) for v in (max_relief, min_height, gap, yaw_start, yaw_span)):
        raise ValueError("non-finite placement limit")
    if max_relief < 0 or gap < 0 or not 0 <= yaw_span <= 360:
        raise ValueError("invalid placement limit")

    digest = hashlib.sha256(f"{seed}:{layer}".encode()).digest()
    rng = random.Random(int.from_bytes(digest, "big"))
    occupied = list(reserved)
    result = []
    for attempt in range(attempts):
        if len(result) == count:
            break
        variant = variants[min(int(rng.random() * len(variants)), len(variants) - 1)]
        angle, distance = rng.random() * math.tau, math.sqrt(rng.random()) * region.radius
        yaw = round((yaw_start + rng.random() * yaw_span) % 360, 3) % 360
        disk = Disk(round(region.x + math.cos(angle) * distance, 3),
                    round(region.z + math.sin(angle) * distance, 3), variant.radius)
        name = f"{layer}-{attempt:04d}"
        if name in existing_ids:
            continue
        if math.hypot(disk.x - region.x, disk.z - region.z) + disk.radius > region.radius:
            continue
        if any(_overlaps(disk, other, gap) for other in occupied):
            continue
        heights = [ground(disk.x, disk.z)]
        heights.extend(ground(disk.x + disk.radius * math.cos(i * math.tau / 8),
                              disk.z + disk.radius * math.sin(i * math.tau / 8)) for i in range(8))
        if not all(math.isfinite(h) and h >= min_height for h in heights):
            continue
        if max(heights) - min(heights) > max_relief:
            continue
        occupied.append(disk)
        result.append({"id": name, "assetId": variant.asset_id, "part": variant.part,
                       "x": disk.x, "y": "ground", "z": disk.z, "yawDegrees": yaw})
    return result
