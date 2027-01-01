"""Build structure assets: GLB per level of detail and one JSON per asset, in the layout of af_producer.build."""
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from ..build import _bounds, _emit, _tile_table, _write_json, peak_rss_mib
from ..lod import surface_distance
from .assets import ASSETS, MODULES, YARD, parts_of
from .kit import LEVELS, Kit
from .surfaces import INDEX, SURFACES

SEED = 11
QUALITY = {"fixture": (10, 20_000), "full": (48, 400_000)}      # directions and surface samples of the occlusion bake
CHECKED = 6000                                                  # LOD0 points measured per part
PROVENANCE = "Original procedural design, generic and artistic; not a copy of a real building, vessel or installation."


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


def ground_footprint(m):
    """Bounds of everything but modelled snow. Drifts spread wide and lie on whatever is there, so they must not decide where a part stands."""
    p = m.positions if m.tints is None else m.positions[m.colors[:, 3] != INDEX["snow"]]
    if not len(p):                                              # a heap of snow stands on itself
        p = m.positions
    return [p.min(0).tolist(), p.max(0).tolist()]


def build(profile="full", seed=SEED, out=None, assets=ASSETS, parts=None, workers=None):
    """Build the requested assets into `out`. `parts` limits which parts are made, for quick previews only."""
    start = time.perf_counter(); result, stages = {}, []
    os.makedirs(out, exist_ok=True)
    base = {"generator": "af_producer.structures 1", "profile": profile, "seed": seed, "units": "metres"}
    jobs = [(a, p.name, profile, seed) for a in assets if a in MODULES for p in parts_of(a) if not parts or p.name in parts]
    made = {}
    if jobs:
        with ProcessPoolExecutor(max_workers=workers or min(4, os.cpu_count() or 1)) as pool:
            for job, levels in zip(jobs, pool.map(make_part, *zip(*jobs))):
                made.setdefault(job[0], []).append(levels)
    stages.append({"stage": "structures.parts", "seconds": round(time.perf_counter() - start, 3)})
    for asset in assets:
        if asset == YARD:
            from .yard import build_yard
            info = {**base, "assetId": YARD, **build_yard(out, YARD, seed)}
        elif asset in made:
            levels = [list(x) for x in zip(*made[asset])]
            table = _tile_table(levels); described = {p.name: p for p in parts_of(asset)}
            feet = {m.name.split("/")[1]: ground_footprint(m) for m in levels[0]}
            for e in table:
                e.update(title=described[e["part"]].title, kind=described[e["part"]].kind, groundFootprint=feet[e["part"]])
            info = {**base, "assetId": asset, "provenance": PROVENANCE, "files": _emit(out, asset, asset.split("-")[1].lower(), levels),
                    "bounds": _bounds(levels), "parts": table, "surfaces": [n for n, _ in SURFACES],
                    "maskChannels": {"R": "settled snow; on upright faces, metres below the edge that drips on them; for glass, pane width",
                                     "G": "ambient occlusion", "B": "wetness; on upright faces, height; for glass, pane height; the lowest bit is 1 on land",
                                     "A": "index of the surface, times 255"},
                    "tintChannels": {"RGB": "paint colour, sRGB", "A": "wear; for glass, light from inside"},
                    "errorMethod": f"largest distance from at most about {CHECKED} evenly picked LOD0 vertices and its six extremes to the coarser surface"}
        else:
            continue
        _write_json(os.path.join(out, asset, f"{asset.split('-')[1].lower()}.json"), info); result[asset] = info
    timings = {"profile": profile, "seed": seed, "assets": sorted(result), "totalSeconds": round(time.perf_counter() - start, 3),
               "peakRssMiB": peak_rss_mib(), "stages": stages, "numpy": np.__version__, "python": sys.version.split()[0],
               "method": "perf_counter wall time; getrusage ru_maxrss of the parent process"}
    _write_json(os.path.join(out, "timings-structures.json"), timings)
    return result
