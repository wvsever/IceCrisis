"""Build structure assets: GLB per level of detail and one JSON per asset, in the layout of af_producer.build."""
import importlib
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from ..emit import _bounds, _emit, _tile_table, _write_json, peak_rss_mib
from .assets import ASSETS, MODULES, SKERRIES, YARD, parts_of
from .parts import CHECKED, QUALITY, make_part, part_key, part_levels  # noqa: F401
from .surfaces import INDEX, SURFACES

SEED = 11
PROVENANCE = "Original procedural design, generic and artistic; not a copy of a real building, vessel or installation."


def ground_footprint(m):
    """Bounds of everything but modelled snow. Drifts spread wide and lie on whatever is there, so they must not decide where a part stands."""
    p = m.positions if m.tints is None else m.positions[m.colors[:, 3] != INDEX["snow"]]
    if not len(p):                                              # a heap of snow stands on itself
        p = m.positions
    return [p.min(0).tolist(), p.max(0).tolist()]


def chosen(assets, parts=None):
    """(asset, part) of everything to make. In `parts` NAME limits all assets, for quick previews only, and ASSET/NAME limits that
    asset alone, for a scene that holds only what it places."""
    names, limits = {x for x in parts or () if "/" not in x}, {}
    for asset, name in (x.split("/", 1) for x in parts or () if "/" in x):
        if asset not in assets or asset not in MODULES or name not in {p.name for p in parts_of(asset)}:
            raise ValueError(f"there is no part {asset}/{name} in the requested assets")
        limits.setdefault(asset, set()).add(name)
    return [(a, p.name) for a in assets if a in MODULES for p in parts_of(a)
            if (p.name in limits[a] if a in limits else not names or p.name in names)]


def build(profile="full", seed=SEED, out=None, assets=ASSETS, parts=None, workers=None):
    """Build the requested assets into `out`, or only some of their `parts`; see chosen()."""
    start = time.perf_counter(); result, stages = {}, []
    os.makedirs(out, exist_ok=True)
    base = {"generator": "af_producer.structures 1", "profile": profile, "seed": seed, "units": "metres"}
    jobs = [(asset, name, profile, seed) for asset, name in chosen(assets, parts)]
    made, reused = {}, 0
    keys = [part_key(*job) for job in jobs]
    if jobs:
        with ProcessPoolExecutor(max_workers=workers or min(4, os.cpu_count() or 1)) as pool:
            for job, (levels, cached) in zip(jobs, pool.map(part_levels, *zip(*jobs), keys)):
                made.setdefault(job[0], []).append(levels); reused += cached
    stages.append({"stage": "structures.parts", "seconds": round(time.perf_counter() - start, 3), "parts": len(jobs), "partsFromCache": reused})
    for asset in assets:
        if asset == YARD:
            from .yard import build_yard
            info = {**base, "assetId": YARD, **build_yard(out, YARD, seed)}
        elif asset == SKERRIES:
            from .skerries import build_skerries
            info = {**base, "assetId": SKERRIES, **build_skerries(out, SKERRIES, seed, profile)}
        elif asset in made:
            definitions = importlib.import_module(f"{__package__}.definitions")
            levels = [list(x) for x in zip(*made[asset])]
            table = _tile_table(levels); described = {p.name: p for p in parts_of(asset)}
            feet = {m.name.split("/")[1]: ground_footprint(m) for m in levels[0]}
            for e in table:
                e.update(title=described[e["part"]].title, kind=described[e["part"]].kind, groundFootprint=feet[e["part"]])
                if described[e["part"]].design:
                    e["definition"] = definitions.library().provenance(described[e["part"]].design)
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
