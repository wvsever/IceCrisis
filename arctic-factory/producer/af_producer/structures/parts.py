"""One structure part: its levels of detail, their measured error, and the same from the cache."""
import os
import numpy as np
from ..cache import from_environment
from ..glb import read_glb, write_glb
from ..lod import surface_distance
from .assets import MODULES, parts_of
from .kit import LEVELS, Kit

QUALITY = {"fixture": (10, 20_000), "full": (48, 400_000)}      # directions and surface samples of the occlusion bake
CHECKED = 6000                                                  # LOD0 points measured per part


def make_part(asset, name, profile, seed):
    """All levels of one part with their measured error against LOD0."""
    part = next(p for p in parts_of(asset) if p.name == name); levels = []
    for detail in range(LEVELS):
        kit = Kit(seed, detail, name); part.make(kit)
        m = kit.mesh(part, QUALITY[profile]); m.name = f"{asset}/{name}/lod{detail}"
        levels.append(m)
    p = levels[0].positions
    lo, hi = p.min(0), p.max(0); far = p[np.unique(np.concatenate([p.argmin(0), p.argmax(0)]))]
    step = max(1, len(p) // CHECKED); p = np.concatenate([p[::step], far])
    worst, zoom = 0.0, max(1.0, 160 / float((hi - lo).max()))    # the distance search is tuned for kilometres
    for m in levels:
        if m is not levels[0]:                                  # never let a coarser level claim to be better
            worst = max(worst, float(surface_distance(p * zoom, m.positions[m.indices] * zoom).max()) / zoom, .001)
        m.extras = {"geometricErrorMetres": round(worst, 4)}
    counts = [len(m.indices) for m in levels]
    if any(b > a for a, b in zip(counts, counts[1:])):
        raise RuntimeError(f"{asset}/{name}: a coarser level has more triangles {counts}")
    return levels


def part_key(asset, name, profile, seed):
    """Key of a part, or None without a cache. Ask for it before the work is handed out, so that it names the code that is loaded."""
    cache = from_environment()
    return cache.key("part", ["structures.parts", f"structures.{MODULES[asset]}"], asset=asset, part=name, profile=profile, seed=seed) if cache else None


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
