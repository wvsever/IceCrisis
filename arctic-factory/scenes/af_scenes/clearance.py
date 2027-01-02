"""Geometric checks of a composed scene against the LOD0 triangles that were built. Needs NumPy."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import numpy as np

from af_contracts import canonical, paths
from af_contracts.errors import ContractError

from .compose import PLATFORMS, RIDGES, ROOT, SEAICE, SHIPS, STRUCTURES, TERRAIN, GROUNDS, centreline

sys.path.insert(0, str(ROOT / "producer"))
from af_producer.glb import read_glb  # noqa: E402
from af_producer.structures.surfaces import INDEX  # noqa: E402

CAMERA_CLEARANCE = 1.0      # metres from any surface
CAMERA_ABOVE_GROUND = 1.5   # metres above the highest surface under the camera
FLOATING = (SHIPS, "AF-SHIP-002")
PLATFORM_DEPTH = -3.0       # highest ground allowed under a platform
CHANNEL_HALF_WIDTH = 85.0   # metres kept clear on both sides of the centreline when a layout has no floes to say so
FOOT = 0.1                  # vertices up to this height in a land part's own frame are its feet
GAP, BURIED = 0.15, 0.6     # metres a foot may hang above the ground, and the ground may rise above a part's level
EYE = 3.0                   # boat eye height for the channel sight line


class Surface:
    """Triangles of one or more meshes in scene space, kept in the blocks they came in.

    A block is placed only when a query comes near it, and every query tests its triangles one by one. A landscape has
    millions of triangles and a query needs a few thousand of them.
    """

    def __init__(self, *blocks: np.ndarray | tuple[np.ndarray, np.ndarray]):
        """Each block is an array (n, 3, 3) in scene space, or such an array in its own frame with its 4 x 4 matrix."""
        self.blocks = [block if isinstance(block, tuple) else (block, None) for block in blocks]
        self.placed: dict[int, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
        bounds, known = np.empty((len(blocks), 2, 3)), {}
        for i, (triangles, m) in enumerate(self.blocks):
            if id(triangles) not in known:
                points = triangles.reshape(-1, 3)
                known[id(triangles)] = (points.min(0).astype(np.float64), points.max(0).astype(np.float64)) if len(points) else (np.full(3, np.inf), np.full(3, -np.inf))
            low, high = known[id(triangles)]
            if m is not None and len(triangles):
                middle, half = m[:3, :3] @ ((low + high) / 2) + m[:3, 3], np.abs(m[:3, :3]) @ ((high - low) / 2)
                low, high = middle - half - 1e-3, middle + half + 1e-3  # never smaller than the placed triangles
            bounds[i] = low, high
        self.low, self.high = bounds[:, 0], bounds[:, 1]

    def _take(self, blocks: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Triangles of some blocks with their bounds."""
        for i in (i for i in np.flatnonzero(blocks) if i not in self.placed):
            triangles, m = self.blocks[i]
            t = triangles.astype(np.float64) if m is None else triangles @ m[:3, :3].T + m[:3, 3]
            self.placed[i] = t, t.min(1), t.max(1)
        found = [self.placed[i] for i in np.flatnonzero(blocks)]
        if len(found) == 1:
            return found[0]
        return tuple(np.concatenate([item[k] for item in found]) if found else np.empty((0, 3, 3) if k == 0 else (0, 3)) for k in range(3))

    def around(self, points: np.ndarray) -> Surface:
        """Only the triangles above or below the bounds of these points; queries there are then fast."""
        low, high = points.min(0) - 1, points.max(0) + 1
        over = lambda a, b: ((a <= high) & (b >= low))[:, [0, 2]].all(1)
        t, a, b = self._take(over(self.low, self.high))
        return Surface(t[over(a, b)])

    @property
    def points(self) -> np.ndarray:
        return self._take(np.ones(len(self.blocks), bool))[0].reshape(-1, 3)

    def heights(self, x: float, z: float) -> np.ndarray:
        """y of every surface crossed by the vertical line through (x, z)."""
        over = lambda a, b: (a[:, 0] <= x) & (b[:, 0] >= x) & (a[:, 2] <= z) & (b[:, 2] >= z)
        t, low, high = self._take(over(self.low, self.high))
        a, b, c = t[over(low, high)].transpose(1, 0, 2)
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
        outside = lambda low, high: (np.maximum(np.maximum(low - point, point - high), 0) ** 2).sum(1)
        t, low, high = self._take(outside(self.low, self.high) < reach ** 2)
        apart = outside(low, high)
        t, apart = t[apart < reach ** 2], apart[apart < reach ** 2]
        if not len(t):
            return reach
        # No triangle is nearer than its bounds, and the nearest corner is a point of one: only what could beat it is worked out.
        t = t[apart <= ((t[:, 0] - point) ** 2).sum(1).min() + 1e-6]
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
        near = lambda a, b: ((a <= high) & (b >= low)).all(1)
        t, a, b = self._take(near(self.low, self.high))
        t = t[near(a, b)]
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


def _fine_meshes(built: Path, asset_id: str):
    directory = Path(built) / asset_id
    stem = asset_id.split("-")[1].lower()
    meta = canonical.read_json(directory / f"{stem}.json")
    for record in meta["files"]:
        if record["lod"] == 0:
            name = paths.check_relative_path(record["path"]).removeprefix(f"{asset_id}/")
            yield from read_glb(str(directory / name))


def _triangles(built: Path, asset_id: str) -> dict[str, np.ndarray]:
    return {mesh.name.rsplit("/", 1)[0]: mesh.positions[mesh.indices] for mesh in _fine_meshes(built, asset_id)}


def _snow(built: Path, asset_id: str) -> dict[str, np.ndarray]:
    """Which corners of those triangles are modelled snow: it lies on the ground but carries nothing."""
    return {mesh.name.rsplit("/", 1)[0]: (mesh.colors[mesh.indices, 3] == INDEX["snow"] if mesh.tints is not None else np.zeros(mesh.indices.shape, bool))
            for mesh in _fine_meshes(built, asset_id)}


def asset_surface(built: Path, asset_id: str) -> Surface:
    """All LOD0 triangles of an asset in its own frame."""
    return Surface(*_triangles(built, asset_id).values())


def scene_surfaces(scene: dict[str, Any], built: Path) -> dict[str, Surface]:
    """World-space LOD0 surfaces of the scene, by asset."""
    result = {}
    for asset_id in sorted({instance["assetId"] for instance in scene["instances"]}):
        nodes, placed = _triangles(built, asset_id), []
        for instance in scene["instances"]:
            if instance["assetId"] == asset_id:
                m = np.array(instance["matrix"], np.float64).reshape(4, 4).T
                placed.append((nodes[instance["node"]], m))
        result[asset_id] = Surface(*placed)
    return result


def _structures(scene: dict[str, Any], built: Path) -> list[dict[str, Any]]:
    """Every placed structure with its LOD0 vertices in its own frame and in the scene."""
    result = []
    for asset_id in STRUCTURES:
        items = [instance for instance in scene["instances"] if instance["assetId"] == asset_id]
        if not items:
            continue
        nodes, snow = _triangles(built, asset_id), _snow(built, asset_id)
        meta = canonical.read_json(Path(built) / asset_id / f"{asset_id.split('-')[1].lower()}.json")
        kinds = {part["part"]: part["kind"] for part in meta["parts"]}
        for item in items:
            m, part = np.array(item["matrix"], np.float64).reshape(4, 4).T, item["node"].split("/")[1]
            local = nodes[item["node"]].reshape(-1, 3).astype(np.float64)
            result.append({"id": item["id"], "assetId": asset_id, "part": part, "kind": kinds[part], "local": local, "snow": snow[item["node"]].ravel(),
                           "world": local @ m[:3, :3].T + m[:3, 3], "matrix": m})
    return result


def _aground(item: dict[str, Any], terrain: Surface) -> list[str]:
    """Ships must float clear of the ground, and platforms must stand in water."""
    terrain = terrain.around(item["world"])
    low, high, m = item["local"].min(0), item["local"].max(0), item["matrix"]
    x, z = (axis.ravel() for axis in np.meshgrid(np.linspace(low[0], high[0], 7), np.linspace(low[2], high[2], 7)))
    world = np.stack([x, np.full(len(x), low[1]), z], 1) @ m[:3, :3].T + m[:3, 3]
    ground = max(terrain.top(px, pz) for px, _, pz in world)
    # Between those samples the ground is highest at a terrain vertex.
    points = terrain.points
    inside = (points - m[:3, 3]) @ m[:3, :3]
    points = points[(inside[:, 0] >= low[0]) & (inside[:, 0] <= high[0]) & (inside[:, 2] >= low[2]) & (inside[:, 2] <= high[2])]
    ground = max(ground, points[:, 1].max(initial=-np.inf))
    if ground > (world[0, 1] if item["assetId"] in FLOATING else PLATFORM_DEPTH):
        return [f"{item['id']}: the ground under it reaches {ground:.1f} m"]
    return []


def _unsupported(item: dict[str, Any], terrain: Surface, fills: Surface | None, sinks: bool = False) -> list[str]:
    """A land part must reach the ground or rock fill wherever it has a foot, and the ground must not rise into it.

    Drifts of snow may disappear into rising ground. Where the ground falls away their skirt must reach it: in the
    square metre itself or in one next to it, because a skirt slopes outwards. A part that `sinks` may
    be buried, and may bridge a crack in the same way.
    """
    terrain, fills = (surface and surface.around(item["world"]) for surface in (terrain, fills))
    local, world, snow, level = item["local"], item["world"], item["snow"], item["matrix"][1, 3]
    if item["part"].startswith("road_"):  # asphalt that follows its bed: just above it, with an edge that goes down into it
        above = np.array([p[1] - terrain.top(p[0], p[2]) for p in world])
        problems = [f"{item['id']}: hangs {above.max():.2f} m above the ground"] if above.max() > BURIED else []
        return problems + ([f"{item['id']}: the ground rises {-above.min():.2f} m above its edge"] if above.min() < -BURIED else [])
    if item["part"].startswith("ground_"):  # an open sheet: its whole rim must be under the terrain
        half = np.abs(local[:, [0, 2]]).max(0)
        feet, support, tolerance = world[(np.abs(local[:, [0, 2]]) > half - 0.01).any(1)], [terrain], 0.0
    else:
        bank = item["part"].startswith("bank_")  # stones all over a slope: every one of them must be sunk in it
        sinks, foot = sinks or bank, (local[:, 1] <= FOOT) | bank
        if item["part"].startswith("bridge_"):  # it spans a gap along Z and stands on its ends
            foot &= np.abs(local[:, 2]) > np.abs(local[:, 2]).max() - 0.5
        feet, support, tolerance = world[foot], [terrain, *([fills] if fills else [])], GAP
    drifts = {tuple(point) for point in world[snow]}
    hang = lambda p: p[1] - max(surface.top(p[0], p[2]) for surface in support)
    lowest: dict[tuple[int, int], np.ndarray] = {}
    for point in feet:  # the lowest vertex of every square metre
        cell = (int(np.floor(point[0])), int(np.floor(point[2])))
        if cell not in lowest or point[1] < lowest[cell][1]:
            lowest[cell] = point
    if not lowest:
        return [f"{item['id']}: has nothing that reaches the ground"]
    problems = []
    gaps = {cell: hang(point) for cell, point in lowest.items()}
    around = lambda cell: min(gaps.get((cell[0] + i, cell[1] + j), np.inf) for i in (-1, 0, 1) for j in (-1, 0, 1))
    gap = max(around(cell) if sinks or tuple(point) in drifts else gaps[cell] for cell, point in lowest.items())
    if gap > tolerance:
        problems.append(f"{item['id']}: hangs {gap:.2f} m above the ground")
    if not (sinks or item["part"].startswith("ground_")):
        rise = max((max(surface.top(p[0], p[2]) for surface in support) for p in lowest.values() if tuple(p) not in drifts), default=level) - level
        if rise > BURIED:
            problems.append(f"{item['id']}: the ground rises {rise:.2f} m into it")
    return problems


def _graded(floor: dict[str, Any], yard: dict[str, Any]) -> np.ndarray:
    """The ground of a game as triangles, 2 m apart near the yard, with the slope of AF-LANDMARK-001/parking."""
    from af_producer.structures.landmark import grade
    near = np.arange(-100, 101, 2.0)
    lines = lambda axis, size, at: np.unique(np.concatenate([[floor[axis] - floor[size] / 2, floor[axis] + floor[size] / 2], at + near]))
    X, Z = np.meshgrid(lines("x", "width", yard["x"]), lines("z", "depth", yard["z"]))
    p = np.stack([X, floor["y"] + grade(X - yard["x"], Z - yard["z"]), Z], -1)
    a, b, c, d = p[:-1, :-1], p[:-1, 1:], p[1:, 1:], p[1:, :-1]
    return np.concatenate([np.stack(t, 2).reshape(-1, 3, 3) for t in ((a, c, b), (a, d, c))])


def _in_channel(item: dict[str, Any], table: list[list[float]], half: float) -> list[str]:
    z, x = np.array(sorted((z, x) for x, z in table)).T
    points = item["world"][(item["world"][:, 2] >= z[0]) & (item["world"][:, 2] <= z[-1])]
    gap = np.abs(points[:, 0] - np.interp(points[:, 2], z, x)).min(initial=np.inf)
    return [f"{item['id']}: reaches {half - gap:.1f} m into the clear channel"] if gap < half else []


# These fixed DEV photography poses intentionally sit below normal eye height.
# Only the named cameras in their own scene receive the reduced limits.
LOW_REVIEW_CAMERAS = {
    ("AF-LANDSCAPE-006", "office-parking-driver"): (1.0, 1.0),
    ("AF-LANDSCAPE-006", "office-parking-detail"): (0.45, 0.45),
    ("AF-LANDSCAPE-007", "road-driver"): (1.0, 1.0),
    ("AF-LANDSCAPE-007", "road-detail"): (0.45, 0.45),
}


def camera_clearance_limits(scene_id: str, camera: dict[str, Any]) -> tuple[float, float]:
    above, nearest = LOW_REVIEW_CAMERAS.get(
        (scene_id, camera["id"]), (CAMERA_ABOVE_GROUND, CAMERA_CLEARANCE))
    return above, max(nearest, 2 * camera["near"])


def check_clearance(scene: dict[str, Any], layout: dict[str, Any], built: Path) -> dict[str, Any]:
    """Raise ContractError listing every violation, or return the measured clearances."""
    surfaces, problems, report = scene_surfaces(scene, built), [], {"cameras": {}}
    terrain = surfaces[next(asset_id for asset_id in (TERRAIN, *GROUNDS) if asset_id in surfaces)]
    for camera in scene["cameras"]:
        p = np.array(camera["position"], np.float64)
        ground = max(surface.top(p[0], p[2]) for surface in surfaces.values())
        nearest = min(surface.distance(p, 50.0) for surface in surfaces.values())
        report["cameras"][camera["id"]] = {"aboveWaterMetres": round(p[1], 2), "aboveGroundMetres": round(p[1] - ground, 2),
                                           "nearestSurfaceMetres": round(nearest, 2)}
        above_limit, nearest_limit = camera_clearance_limits(layout["sceneId"], camera)
        if p[1] - ground < above_limit:
            problems.append(f"{camera['id']}: is {p[1] - ground:.2f} m above the surface at its position")
        if nearest < nearest_limit:
            problems.append(f"{camera['id']}: a surface is only {nearest:.2f} m away")
    structures = _structures(scene, built)
    fill = [item["world"].reshape(-1, 3, 3) for item in structures if item["part"].startswith("ground_")]
    fills = Surface(np.concatenate(fill)) if fill else None
    floor = (layout.get("structures") or {}).get("gameGround")
    if floor:
        (x0, x1), (z0, z1) = ((floor[a] - floor[b] / 2, floor[a] + floor[b] / 2) for a, b in (("x", "width"), ("z", "depth")))
        a, b, c, d = ([x, floor["y"], z] for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1)))
        flat = np.array([[a, c, b], [a, d, c]], np.float64)
        if "gradeOf" in floor:                                     # it goes up and down with the car park of that placement
            flat = _graded(floor, next(p for p in layout["structures"]["placements"] if p["id"] == floor["gradeOf"]))
        fill.append(flat)
        fills = Surface(np.concatenate(fill))
    on_floor = lambda p: bool(floor) and bool(((p[:, 0] >= x0) & (p[:, 0] <= x1) & (p[:, 2] >= z0) & (p[:, 2] <= z1)).all())
    on_ice = {item["id"] for item in (layout.get("structures") or {}).get("placements", []) if item["y"] == "floe"}
    for item in structures:
        if item["assetId"] in (*FLOATING, PLATFORMS):
            problems += _aground(item, terrain)
        elif item["assetId"] == RIDGES and SEAICE in surfaces and item["id"] in on_ice:
            problems += _unsupported(item, surfaces[SEAICE], None, sinks=True)
        elif item["kind"] == "land":
            problems += _unsupported(item, terrain, fills)

    if TERRAIN not in surfaces:
        if problems:
            raise ContractError("clearance check failed:\n  " + "\n  ".join(problems))
        return report
    meta = canonical.read_json(Path(built) / TERRAIN / "terrain.json")
    axis, floes = centreline(meta), layout.get("floes") or {"clearChannelHalfWidthMetres": CHANNEL_HALF_WIDTH, "explicit": []}
    half = floes["clearChannelHalfWidthMetres"]
    for item in structures:
        if not on_floor(item["world"]):
            problems += _in_channel(item, meta["centreline"], half)
    line = [np.array([axis(z), EYE, z]) for z in range(950, -6851, -100)]
    depths = [-terrain.top(p[0] + side, p[2]) for p in line for side in (-half, 0, half)]
    report["channelMinimumDepthMetres"] = round(min(depths), 2)
    if min(depths) < 5:
        problems.append(f"the clear channel is only {min(depths):.2f} m deep")
    for a, b in zip(line, line[1:]):
        if floor and b[2] < z1 and a[2] > z0:
            continue
        for name, surface in surfaces.items():
            if surface.first_hit(a, b) is not None:
                problems.append(f"{name} blocks the channel between z {a[2]:.0f} and {b[2]:.0f}")
    eye = next((np.array(c["position"], np.float64) for c in scene["cameras"] if c["id"] == "fjord-waterline"), None)
    front = np.array([axis(-6850), 20.0, -6850.0])
    for name, surface in surfaces.items() if eye is not None else ():
        if surface.first_hit(eye, front) is not None:
            problems.append(f"{name} blocks the view from fjord-waterline to the glacier front")

    depths = []
    for floe in floes["explicit"]:
        depths.append(-terrain.top(floe["x"], floe["z"]))
        if depths[-1] < 3:
            problems.append(f"{floe['id']}: only {depths[-1]:.2f} m of water under it")
    if depths:
        report["explicitFloesMinimumDepthMetres"] = round(min(depths), 2)
    if problems:
        raise ContractError("clearance check failed:\n  " + "\n  ".join(problems))
    return report
