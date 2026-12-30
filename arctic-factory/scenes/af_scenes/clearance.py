"""Geometric checks of a composed scene against the LOD0 triangles that were built. Needs NumPy."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import numpy as np

from af_contracts import canonical
from af_contracts.errors import ContractError

from .compose import PLATFORMS, ROOT, SHIPS, TERRAIN, YARD, centreline

sys.path.insert(0, str(ROOT / "producer"))
from af_producer.glb import read_glb  # noqa: E402

CAMERA_CLEARANCE = 1.0      # metres from any surface
CAMERA_ABOVE_GROUND = 1.5   # metres above the highest surface under the camera
EYE = 3.0                   # boat eye height for the channel sight line


class Surface:
    """Triangles of one or more meshes in scene space."""

    def __init__(self, triangles: np.ndarray):
        self.t = triangles.astype(np.float64)
        self.low, self.high = self.t.min(1), self.t.max(1)

    def heights(self, x: float, z: float) -> np.ndarray:
        """y of every surface crossed by the vertical line through (x, z)."""
        near = (self.low[:, 0] <= x) & (self.high[:, 0] >= x) & (self.low[:, 2] <= z) & (self.high[:, 2] >= z)
        a, b, c = self.t[near].transpose(1, 0, 2)
        det = (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (b[:, 2] - a[:, 2])
        keep = np.abs(det) > 1e-12
        a, b, c, det = a[keep], b[keep], c[keep], det[keep]
        u = ((x - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (z - a[:, 2])) / det
        v = ((b[:, 0] - a[:, 0]) * (z - a[:, 2]) - (x - a[:, 0]) * (b[:, 2] - a[:, 2])) / det
        hit = (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9)
        return (a[:, 1] + u * (b[:, 1] - a[:, 1]) + v * (c[:, 1] - a[:, 1]))[hit]

    def top(self, x: float, z: float) -> float:
        heights = self.heights(x, z)
        return float(heights.max()) if len(heights) else -np.inf

    def distance(self, point: np.ndarray, reach: float) -> float:
        """Distance to the nearest triangle, or `reach` if none is nearer."""
        gap = np.maximum(np.maximum(self.low - point, point - self.high), 0)
        t = self.t[(gap ** 2).sum(1) < reach ** 2]
        if not len(t):
            return reach
        n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
        inside, best = np.ones(len(t), bool), np.full(len(t), np.inf)
        for i in range(3):
            a, b = t[:, i], t[:, (i + 1) % 3]
            ab, ap = b - a, point - a
            s = np.clip((ap * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-12), 0, 1)
            best = np.minimum(best, np.linalg.norm(ap - s[:, None] * ab, axis=1))
            inside &= (np.cross(ab, ap) * n).sum(1) >= 0
        plane = np.abs(((point - t[:, 0]) * n).sum(1))
        return float(min(reach, np.where(inside, plane, best).min()))

    def first_hit(self, start: np.ndarray, end: np.ndarray) -> float | None:
        """Distance along the segment to the first triangle, or None."""
        low, high = np.minimum(start, end), np.maximum(start, end)
        t = self.t[((self.low <= high) & (self.high >= low)).all(1)]
        d = end - start
        e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        p = np.cross(d, e2)
        det = (e1 * p).sum(1)
        with np.errstate(divide="ignore", invalid="ignore"):
            s = start - t[:, 0]
            u = (s * p).sum(1) / det
            q = np.cross(s, e1)
            v = (q @ d) / det
            f = (e2 * q).sum(1) / det
            f = f[(np.abs(det) > 1e-12) & (u >= 0) & (v >= 0) & (u + v <= 1) & (f > 0) & (f <= 1)]
        return float(f.min() * np.linalg.norm(d)) if len(f) else None


def _triangles(built: Path, asset_id: str) -> dict[str, np.ndarray]:
    stem = asset_id.split("-")[1].lower()
    return {mesh.name.rsplit("/", 1)[0]: mesh.positions[mesh.indices] for mesh in read_glb(str(Path(built) / asset_id / f"{stem}-lod0.glb"))}


def asset_triangles(built: Path, asset_id: str) -> np.ndarray:
    """All LOD0 triangles of an asset in its own frame."""
    return np.concatenate(list(_triangles(built, asset_id).values()))


def scene_surfaces(scene: dict[str, Any], built: Path) -> dict[str, Surface]:
    """World-space LOD0 surfaces of the scene, by asset."""
    result = {}
    for asset_id in sorted({instance["assetId"] for instance in scene["instances"]}):
        nodes, placed = _triangles(built, asset_id), []
        for instance in scene["instances"]:
            if instance["assetId"] == asset_id:
                m = np.array(instance["matrix"], np.float64).reshape(4, 4).T
                placed.append(nodes[instance["node"]] @ m[:3, :3].T + m[:3, 3])
        result[asset_id] = Surface(np.concatenate(placed))
    return result


def _aground(scene: dict[str, Any], built: Path, terrain: Surface) -> list[str]:
    """Ships must float clear of the ground, and platforms must stand in water."""
    problems = []
    for asset_id, deepest in ((SHIPS, None), (PLATFORMS, -3.0)):
        items = [instance for instance in scene["instances"] if instance["assetId"] == asset_id]
        nodes = _triangles(built, asset_id) if items else {}
        for item in items:
            points = nodes[item["node"]].reshape(-1, 3)
            low, high = points.min(0), points.max(0)
            m = np.array(item["matrix"], np.float64).reshape(4, 4).T
            local = np.array([(x, low[1], z) for x in np.linspace(low[0], high[0], 7) for z in np.linspace(low[2], high[2], 7)], np.float64)
            world = local @ m[:3, :3].T + m[:3, 3]
            ground = max(terrain.top(x, z) for x, _, z in world)
            if ground > (world[0, 1] if deepest is None else deepest):
                problems.append(f"{item['id']}: the ground under it reaches {ground:.1f} m")
    return problems


def check_clearance(scene: dict[str, Any], layout: dict[str, Any], built: Path) -> dict[str, Any]:
    """Raise ContractError listing every violation, or return the measured clearances."""
    surfaces, problems, report = scene_surfaces(scene, built), [], {"cameras": {}}
    terrain = surfaces[next(asset_id for asset_id in (TERRAIN, YARD) if asset_id in surfaces)]
    for camera in scene["cameras"]:
        p = np.array(camera["position"], np.float64)
        ground = max(surface.top(p[0], p[2]) for surface in surfaces.values())
        nearest = min(surface.distance(p, 50.0) for surface in surfaces.values())
        report["cameras"][camera["id"]] = {"aboveWaterMetres": round(p[1], 2), "aboveGroundMetres": round(p[1] - ground, 2),
                                           "nearestSurfaceMetres": round(nearest, 2)}
        if p[1] - ground < CAMERA_ABOVE_GROUND:
            problems.append(f"{camera['id']}: is {p[1] - ground:.2f} m above the surface at its position")
        if nearest < max(CAMERA_CLEARANCE, 2 * camera["near"]):
            problems.append(f"{camera['id']}: a surface is only {nearest:.2f} m away")
    problems += _aground(scene, built, terrain)

    if not layout.get("floes"):
        if problems:
            raise ContractError("clearance check failed:\n  " + "\n  ".join(problems))
        return report
    axis = centreline(canonical.read_json(Path(built) / TERRAIN / "terrain.json"))
    half = layout["floes"]["clearChannelHalfWidthMetres"]
    line = [np.array([axis(z), EYE, z]) for z in range(950, -6851, -100)]
    depths = [-terrain.top(p[0] + side, p[2]) for p in line for side in (-half, 0, half)]
    report["channelMinimumDepthMetres"] = round(min(depths), 2)
    if min(depths) < 5:
        problems.append(f"the clear channel is only {min(depths):.2f} m deep")
    for a, b in zip(line, line[1:]):
        for name, surface in surfaces.items():
            if surface.first_hit(a, b) is not None:
                problems.append(f"{name} blocks the channel between z {a[2]:.0f} and {b[2]:.0f}")
    eye = next((np.array(c["position"], np.float64) for c in scene["cameras"] if c["id"] == "fjord-waterline"), None)
    front = np.array([axis(-6850), 20.0, -6850.0])
    for name, surface in surfaces.items() if eye is not None else ():
        if surface.first_hit(eye, front) is not None:
            problems.append(f"{name} blocks the view from fjord-waterline to the glacier front")

    depths = []
    for floe in layout["floes"]["explicit"]:
        depths.append(-terrain.top(floe["x"], floe["z"]))
        if depths[-1] < 3:
            problems.append(f"{floe['id']}: only {depths[-1]:.2f} m of water under it")
    if depths:
        report["explicitFloesMinimumDepthMetres"] = round(min(depths), 2)
    if problems:
        raise ContractError("clearance check failed:\n  " + "\n  ".join(problems))
    return report
