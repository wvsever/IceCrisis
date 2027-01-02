"""One structure part: its levels of detail, their measured error, and the same from the cache."""
import importlib
import os
import numpy as np
from ..cache import from_environment
from ..glb import read_glb, write_glb
from ..lod import point_triangle_distance
from .assets import MODULES, parts_of
from .design import READING
from .kit import LEVELS, Kit

QUALITY = {"fixture": (10, 20_000), "full": (48, 400_000)}      # directions and surface samples of the occlusion bake
CHECKED = 6000                                                  # LOD0 points measured per part


def _near(x, size):
    """Order that keeps points (n, 3) which lie close together in runs: along a Morton curve."""
    q = ((x - x.min(0)) / max(float(np.ptp(x, 0).max()), 1e-9) * 1023).astype(np.int64); key = np.zeros(len(x), np.int64)
    for bit in range(10):
        for axis in range(3):
            key |= (q[:, axis] >> bit & 1) << (3 * bit + axis)
    o = np.argsort(key, kind="stable"); return [o[i:i + size] for i in range(0, len(o), size)]


def farthest(p, tri):
    """Largest distance from a point of p (n, 3) to the triangles (m, 3, 3): exactly ``lod.surface_distance(p, tri).max()``.

    Every point gets an upper limit from the corners of triangles near it, and only points whose limit
    exceeds the largest distance found so far are measured."""
    blocks = _near(tri.mean(1), 64); lo, hi = tri.min(1), tri.max(1)
    low, high = (np.array([f(x[b], 0) for b in blocks]) for f, x in ((np.min, lo), (np.max, hi)))
    gap = lambda a, b, lo, hi: np.sqrt((np.maximum(np.maximum(lo - b, a - hi), 0).astype(np.float64) ** 2).sum(-1))
    jobs = []
    for g in _near(p, 16):
        q = p[g].astype(np.float64); a, b = q.min(0), q.max(0)
        away = gap(a, b, low, high); best = np.full(len(g), np.inf)
        for i in np.argsort(away, kind="stable"):                # the nearest blocks first, until none can be nearer
            if away[i] >= best.max():
                break
            c = tri[blocks[i]].reshape(-1, 3).astype(np.float64)
            best = np.minimum(best, np.sqrt(((q[:, None] - c) ** 2).sum(-1).min(1)))
        jobs.append((best.max(), g, best, away))
    top = 0.0
    for limit, g, best, away in sorted(jobs, key=lambda j: -j[0]):
        if limit <= top:
            break
        k = best > top; q = p[g[k]]; reach = best[k].max() * (1 + 1e-5) + 1e-5            # boxes are compared in single precision
        t = np.concatenate([blocks[i] for i in np.flatnonzero(away <= reach)])
        t = t[gap(q.min(0), q.max(0), lo[t], hi[t]) <= reach]
        top = max(top, float(point_triangle_distance(q, tri[t]).min(1).max()))
    return top


def make_part(asset, name, profile, seed):
    """All levels of one part with their measured error against LOD0."""
    part = next(p for p in parts_of(asset) if p.name == name); levels = []
    for detail in range(LEVELS):
        kit = Kit(seed, detail, name); READING.append(part.reads)
        try:
            part.make(kit)
        finally:
            READING.pop()
        m = kit.mesh(part, QUALITY[profile]); m.name = f"{asset}/{name}/lod{detail}"
        levels.append(m)
    p = levels[0].positions
    lo, hi = p.min(0), p.max(0); far = p[np.unique(np.concatenate([p.argmin(0), p.argmax(0)]))]
    step = max(1, len(p) // CHECKED); p = np.concatenate([p[::step], far])
    worst, zoom = 0.0, max(1.0, 160 / float((hi - lo).max()))    # the distance search is tuned for kilometres
    for m in levels:
        if m is not levels[0]:                                  # never let a coarser level claim to be better
            worst = max(worst, farthest(p * zoom, m.positions[m.indices] * zoom) / zoom, .001)
        m.extras = {"geometricErrorMetres": round(worst, 4)}
    counts = [len(m.indices) for m in levels]
    if any(b > a for a, b in zip(counts, counts[1:])):
        raise RuntimeError(f"{asset}/{name}: a coarser level has more triangles {counts}")
    return levels


def part_key(asset, name, profile, seed):
    """Key of a part, or None without a cache. Ask for it before the work is handed out, so that it names the code that is loaded."""
    cache = from_environment()
    if not cache:
        return None
    part = next(p for p in parts_of(asset) if p.name == name); modules, more = [f"structures.{MODULES[asset]}"], {}
    if part.design or part.reads:                                # by what a definition says, not by its file: another house may change
        definitions = importlib.import_module(f"{__package__}.definitions")
        if part.design:
            modules = sorted(m.split(".", 1)[1] for m in part.design.modules())
        more = {"designs": [definitions.digest(x) for x in (*((part.design,) if part.design else ()), *map(definitions.resolve, part.reads))]}
    return cache.key("part", ["structures.parts", *modules], asset=asset, part=name, profile=profile, seed=seed, **more)


def part_levels(asset, name, profile, seed, key):
    """(levels, whether they came from the cache). A part is made again only if code or data it can reach has changed."""
    cache = from_environment()
    if not key:
        return make_part(asset, name, profile, seed), False
    with cache.scratch() as folder:
        file = os.path.join(folder, "part.glb")                 # GLB keeps every array of a mesh bit for bit
        if cache.get(key, folder):
            return read_glb(file), True
        levels = make_part(asset, name, profile, seed)
        write_glb(levels, file); cache.put(key, folder, ["part.glb"], f"{asset}/{name}")
    return levels, False
