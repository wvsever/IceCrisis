"""What the steps of the producer share: writing meshes and metadata, clocks, and work in a forked process."""
import hashlib
import json
import os
import pickle
import resource
import sys
import time
import traceback
import numpy as np
from .fields import F
from .glb import write_glb, validate
from .materials_data import MATERIALS
from .mesh import Mesh

LEVELS = 3


def peak_rss_mib():
    """Largest resident size so far of this process or one of its finished children."""
    k = max(resource.getrusage(who).ru_maxrss for who in (resource.RUSAGE_SELF, resource.RUSAGE_CHILDREN))
    return round(k / (1 << 20 if sys.platform == "darwin" else 1024), 1)


class Clock:
    def __init__(self):
        self.t = self.start = time.perf_counter(); self.stages = []

    def __call__(self, name, **more):
        now = time.perf_counter()
        self.stages.append({"stage": name, "seconds": round(now - self.t, 3), "peakRssMiB": peak_rss_mib(), **more})
        self.t = now

    def total(self):
        return round(time.perf_counter() - self.start, 3)


class Fork:
    """`make()` in a forked process, which sees all data of this one without a copy; `result()` waits and raises what it raised.

    With `apart` false, or where there is no fork, `make` runs in this process when the result is asked for.
    """

    def __init__(self, make, apart=True):
        self.make, self.pid = make, None
        if not (apart and hasattr(os, "fork")):
            return
        sys.stdout.flush(); sys.stderr.flush()
        self.pipe, w = os.pipe()
        self.pid = os.fork()
        if self.pid:
            os.close(w)
            return
        status = 1
        try:
            os.close(self.pipe)
            try:
                answer = (True, make())
            except BaseException:
                answer = (False, traceback.format_exc())
            with os.fdopen(w, "wb") as f:
                pickle.dump(answer, f, pickle.HIGHEST_PROTOCOL)
            status = 0
        finally:
            os._exit(status)                                    # no clean-up of what belongs to the parent

    def result(self):
        if self.make is None:
            return self.value
        if self.pid is None:
            self.value = self.make()
        else:
            with os.fdopen(self.pipe, "rb") as f:
                data = f.read()
            _, status = os.waitpid(self.pid, 0)
            if status or not data:
                raise RuntimeError(f"a forked step ended with status {status}; was there enough memory?")
            good, self.value = pickle.loads(data)
            if not good:
                raise RuntimeError(f"a forked step failed:\n{self.value}")
        self.make = None
        return self.value


def spread(work, items, workers):
    """[work(item) for item in items] on up to `workers` forked processes."""
    items = list(items); n = max(1, min(workers, len(items)))
    parts = [Fork(lambda k=k: [work(x) for x in items[k::n]], n > 1) for k in range(n)]
    out = [None] * len(items)
    for k, part in enumerate(parts):
        out[k::n] = part.result()
    return out


def tile_metres(material):
    return float(MATERIALS[material]["tileMetres"])


def _write_json(path, obj):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, sort_keys=True, indent=1, allow_nan=False, ensure_ascii=False)
        f.write("\n")


def grid_level(g, level, asset, part, material, masks, uv, normals, errors):
    tile = tile_metres(material)
    P, M, U = g.p.reshape(-1, 3), masks.reshape(-1, 4), uv
    out = []

    def make(v, tri):
        return Mesh(P[v], normals[v], U(v) / F(tile), tri, material, M[v])
    for r, c, m in g.meshes(level, make):
        m.name = f"{asset}/{part(c, r)}/lod{level}"
        m.extras = {"geometricErrorMetres": round(float(errors[r, c]), 4)}
        out.append(m)
    return out


def _emit(out, asset, stem, levels, split_tiles=False):
    """Write bundled levels, or one independently retrievable GLB per tile and level."""
    os.makedirs(os.path.join(out, asset), exist_ok=True)
    files = []
    for k, meshes in enumerate(levels):
        groups = [(stem, meshes)] if not split_tiles else [(m.name.split("/")[1], [m]) for m in sorted(meshes, key=lambda m: m.name)]
        for part, group in groups:
            path = f"{asset}/{part}-lod{k}.glb"
            bad = validate(group)
            if bad:
                raise RuntimeError(f"{path}: " + "; ".join(bad[:5]))
            data = write_glb(group, os.path.join(out, path))
            files.append({"path": path, "lod": k, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                          "nodes": len(group), "vertices": sum(len(m.positions) for m in group),
                          "triangles": sum(len(m.indices) for m in group),
                          "geometricErrorMetres": max(m.extras["geometricErrorMetres"] for m in group)})
    return files


def _bounds(levels):
    b = np.array([m.bounds for m in levels[0]])
    return [b[:, 0].min(0).tolist(), b[:, 1].max(0).tolist()]


def _tile_table(levels):
    parts = {}
    for k, meshes in enumerate(levels):
        for m in meshes:
            part = m.name.split("/")[1]
            e = parts.setdefault(part, {"part": part, "bounds": m.bounds, "lods": []})
            b = m.bounds
            e["bounds"] = [np.minimum(e["bounds"][0], b[0]).tolist(), np.maximum(e["bounds"][1], b[1]).tolist()]
            e["lods"].append({"lod": k, "node": m.name, "vertices": len(m.positions), "triangles": len(m.indices),
                              "geometricErrorMetres": m.extras["geometricErrorMetres"]})
    return [parts[k] for k in sorted(parts)]
