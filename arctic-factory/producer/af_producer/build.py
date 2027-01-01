"""Build the three AF-PROD assets side by side, and only those whose inputs changed since they were last built.

The terrain fields come first because the glacier and the floes stand on them. The assets are then independent: each is made in
a forked process that shares those fields. asset_*.py make one asset each, so that a change to the sea ice leaves the terrain
in the cache (cache.py).
"""
import os
import sys
import numpy as np
from . import asset_glacier, asset_seaice, asset_terrain
from .asset_glacier import GLACIER
from .asset_seaice import SEAICE
from .asset_terrain import TERRAIN, channel_widths  # noqa: F401  channel_widths is used through this module
from .cache import from_environment
from .emit import Clock, Fork, _bounds, _emit, _tile_table, _write_json, peak_rss_mib  # noqa: F401
from .glb import read_glb, validate
from .terrain import PROFILES, SEED, Terrain, build_terrain

ASSETS = (TERRAIN, GLACIER, SEAICE)
MODULES = {TERRAIN: "asset_terrain", GLACIER: "asset_glacier", SEAICE: "asset_seaice"}
FIELDS = "fields"                                               # folder of the cached terrain fields, within a scratch directory


def _save_fields(t, folder):
    """Every attribute of the terrain as one .npy each; returns the names, or None if it holds something else than arrays and numbers."""
    names = []
    for name, value in vars(t).items():
        items = value if isinstance(value, tuple) else (value,)
        if not all(isinstance(a, (np.ndarray, int, float)) for a in items):
            return None
        for i, a in enumerate(items):
            names.append(f"{name}.{i if isinstance(value, tuple) else 'one' if isinstance(a, np.ndarray) else 'number'}.npy")
            np.save(os.path.join(folder, names[-1]), a)
    return names


def _load_fields(folder, names):
    t, tuples = Terrain.__new__(Terrain), {}
    for name in names:
        key, kind, _ = name.split("."); a = np.load(os.path.join(folder, name), allow_pickle=False)
        if kind in ("one", "number"):
            setattr(t, key, a if kind == "one" else a.item())
        else:
            tuples.setdefault(key, {})[int(kind)] = a
    for key, items in tuples.items():
        setattr(t, key, tuple(items[i] for i in sorted(items)))
    return t


def fields(prof, seed, clock, cache):
    """The working terrain, from the cache if its sources did not change."""
    if not cache:
        return build_terrain(prof, seed, clock)
    key = cache.key("terrain-fields", ["terrain"], profile=prof, seed=seed)
    with cache.scratch() as folder:
        names = cache.get(key, folder)
        if names:
            t = _load_fields(folder, names); clock("terrain.fields", cached=True)
            return t
        t = build_terrain(prof, seed, clock)
        names = _save_fields(t, folder)
        if names:
            cache.put(key, folder, names, "terrain fields"); clock("terrain.fields_store")
        return t


def build(profile="full", seed=SEED, out=None, assets=ASSETS, *, split_terrain_tiles=False, workers=None):
    """Build the requested assets into ``out`` and return the metadata. ``workers`` bounds the processes; 1 forks none."""
    prof = PROFILES[profile]; clock = Clock(); cache = from_environment()
    workers = workers or min(4, os.cpu_count() or 1)
    os.makedirs(out, exist_ok=True)
    base = {"generator": "af_producer 1", "profile": profile, "seed": seed, "units": "metres",
            "provenance": "Original synthetic terrain, Greenland-inspired artistic source; not surveyed geography."}
    keys = {a: cache.key(a, [MODULES[a]], profile=prof, seed=seed, base=base, split=split_terrain_tiles and a == TERRAIN) for a in assets} if cache else {}
    result, missing = {}, []
    for asset in assets:
        found = cache.get(keys[asset], out) if cache else None
        if found:
            result[asset] = cache.read_json(os.path.join(out, asset, f"{asset.split('-')[1].lower()}.json")); clock(asset, cached=True)
        else:
            missing.append(asset)

    def apart(make):
        """Run make(clock) in a fork; its clock stages come back with what it returns."""
        def work():
            own = Clock(); value = make(own)
            return value, own.stages
        return Fork(work, workers > 1)

    if missing:
        sea = Fork(lambda: asset_seaice.meshes(out, prof, seed), workers > 1) if SEAICE in missing else None
        t = fields(prof, seed, clock, cache)
        tasks = {}
        if TERRAIN in missing:
            tasks[TERRAIN] = apart(lambda own: asset_terrain.make(out, t, prof, seed, base, own, workers, split_terrain_tiles))
        if GLACIER in missing:
            tasks[GLACIER] = apart(lambda own: asset_glacier.make(out, t, prof, seed, base, own))
        if sea:
            made = sea.result()
            tasks[SEAICE] = apart(lambda own: asset_seaice.finish(out, t, made, prof, seed, base, own))
        for asset, task in tasks.items():
            result[asset], stages = task.result()
            clock.stages += stages
            folder = os.path.join(out, asset)
            cache.put(keys.get(asset), out, [f"{asset}/{name}" for name in os.listdir(folder)], asset)
        clock("assets.wait_and_store")
    result = {asset: result[asset] for asset in assets}
    timings = {"profile": profile, "seed": seed, "assets": list(assets), "totalSeconds": clock.total(),
               "peakRssMiB": peak_rss_mib(), "stages": clock.stages, "workers": workers, "numpy": np.__version__,
               "python": sys.version.split()[0],
               "method": "perf_counter wall time, assets side by side, so stages add up to more than the total; getrusage ru_maxrss of the largest process"}
    _write_json(os.path.join(out, "timings.json"), timings)
    result["timings"] = timings
    return result


def verify(out):
    """Re-read every emitted GLB from disk and return all defects found."""
    bad = []
    for root, _, names in sorted(os.walk(out)):
        for n in sorted(names):
            if n.endswith(".glb"):
                bad += [f"{n}: {e}" for e in validate(read_glb(os.path.join(root, n)))]
    return bad
