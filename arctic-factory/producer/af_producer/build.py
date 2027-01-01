"""Assemble meshes, LODs and metadata for the three AF-PROD assets."""
import hashlib
import json
import os
import resource
import sys
import time
import numpy as np
from .fields import F, blur, smoothstep, perlin, refine, sample, shifted, grad
from .glb import write_glb, validate, read_glb
from .lod import GridLod, measured_error
from .mesh import Mesh, creases
from .materials_data import MATERIALS
from .materials_png import encode_png
from .terrain import (PROFILES, SEED, SIZE, TILES, X0, X1, Z0, Z1, TERMINUS_Z, build_terrain,
                      centreline)
from . import glacier as gl, seaice as si, shore as sh

TERRAIN, GLACIER, SEAICE = "AF-TERRAIN-001", "AF-GLACIER-001", "AF-SEAICE-001"
ASSETS = (TERRAIN, GLACIER, SEAICE)
LEVELS = 3


def peak_rss_mib():
    k = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(k / (1 << 20 if sys.platform == "darwin" else 1024), 1)


class Clock:
    def __init__(self):
        self.t = self.start = time.perf_counter(); self.stages = []

    def __call__(self, name):
        now = time.perf_counter()
        self.stages.append({"stage": name, "seconds": round(now - self.t, 3), "peakRssMiB": peak_rss_mib()})
        self.t = now

    def total(self):
        return round(time.perf_counter() - self.start, 3)


def tile_metres(material):
    return float(MATERIALS[material]["tileMetres"])


def _write_json(path, obj):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, sort_keys=True, indent=1, allow_nan=False, ensure_ascii=False)
        f.write("\n")


def _visibility(t):
    """1 where some point near the channel can see the ground, else 0 (coarse)."""
    k = t.n // 192; h = t.h[::k, ::k]; d = t.d * k; n = h.shape[0]
    top = h.copy()
    for dr, dc in ((0, 1), (1, 0), (1, 1), (-1, 1), (0, -1), (-1, 0), (-1, -1), (1, -1)):
        top = np.maximum(top, shifted(h, dr, dc, F(-1e4)))
    rr, cc = np.meshgrid(np.arange(n, dtype=F), np.arange(n, dtype=F), indexing="ij")
    seen = np.zeros_like(h, bool); f = np.linspace(.03, .97, 72)
    for z, y in ((900, 5), (900, 420), (0, 5), (-1500, 5), (-3000, 5), (-3000, 300), (-4500, 5), (-6000, 5), (-6600, 250)):
        r0, c0 = (z - Z0) / d, (centreline(z) - X0) / d
        clear = np.ones_like(seen)
        for s in f:
            g = sample(h, r0 + (rr - r0) * s, c0 + (cc - c0) * s)
            clear &= g < y + (top + 25 - y) * F(s)
        seen |= clear
    return refine(blur(seen.astype(F), 2, 1), t.n)


def _terrain_weight(t, ice_x):
    """Threshold multiplier: 1 on walls beside the channel, larger where unseen."""
    c = np.arange(t.n + 1) * t.d
    x, z = (c + X0)[None], (c + Z0)[:, None]
    ax = np.abs(x - centreline(z)).astype(F)
    w = 1 + 3.2 * smoothstep(900, 3600, ax) + .8 * smoothstep(-5000, -9500, z)
    w = w * (1 + 3 * (1 - smoothstep(.02, .5, _visibility(t))))
    w = w * (1 + .8 * smoothstep(260, 750, t.h))              # detail goes where a boat or a bear gets close
    w = w * np.where(np.abs(t.h) < 45, .8, 1)
    w = np.where(t.h < -10, 9, w)
    under = (z < TERMINUS_Z - 150) & (t.h < gl.surface_height(TERMINUS_Z - z) - 60)
    return np.where(under & (ax < 1500), 14, w).astype(F)


def channel_widths(t):
    """(z, left x, right x) of the contiguous water around the centreline."""
    out = []
    for r in range(0, t.n + 1, max(1, t.n // 384)):
        z = Z0 + r * t.d
        if z < TERMINUS_Z:
            continue
        c = int(round((centreline(z) - X0) / t.d)); land = t.h[r] >= 0
        a, b = np.flatnonzero(land[:c]), np.flatnonzero(land[c:])
        out.append((z, X0 + (a[-1] if len(a) else 0) * t.d, X0 + (c + b[0] if len(b) else t.n) * t.d))
    return np.array(out)


def anchors(t):
    """Semantic points for scene composition and game adapters."""
    w = channel_widths(t); res = []

    def add(name, x, z, y=None, note=""):
        res.append({"id": name, "position": [round(float(v), 3) for v in
                    (x, t.height_at(x, z) if y is None else y, z)], "note": note})
    for name, z in (("channel-mouth", 600), ("channel-start", 0), ("channel-middle", -3500), ("glacier-viewpoint", -5900)):
        add(name, centreline(z), z, 0, "on the water, centre of the boat channel")
    # the gentlest reachable shores make landings
    gx, gz = grad(blur(t.h, max(1, int(16 / t.d))), t.d); sl = np.sqrt(gx * gx + gz * gz)
    cand = []
    for z, a, b in w[(w[:, 0] > -6400) & (w[:, 0] < 0)]:
        for side, x in (("west", a - 18), ("east", b + 18)):
            r, c = int(round((z - Z0) / t.d)), int(round((x - X0) / t.d))
            k = max(1, int(24 / t.d))
            cand.append((float(sl[r - k:r + k + 1, c - k:c + k + 1].mean()), side, x, z))
    chosen = []
    for s, side, x, z in sorted(cand):
        if all(np.hypot(x - q[2], z - q[3]) > 900 for q in chosen):
            chosen.append((s, side, x, z))
        if len(chosen) == 6:
            break
    for i, (s, side, x, z) in enumerate(chosen):
        add(f"shore-landing-{i + 1}", x, z, note=f"{side} shore, mean slope {np.degrees(np.arctan(s)):.0f} degrees")
    i = np.unravel_index(np.argmax(np.where(t.h > 0, t.h, 0)), t.h.shape)
    add("highest-summit", X0 + i[1] * t.d, Z0 + i[0] * t.d)
    return res


def terrain_lod(t, profile):
    p = t.positions()
    g = GridLod(p, profile.n // TILES)
    # Snow needs no vertices of its own: it comes from the snow map at every level.
    return g.build(profile.lod_errors, _terrain_weight(t, None), t.masks[..., 1:3].astype(F) * np.array([1.5, 2.5], F) / 255)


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


def _emit_snow(out, t):
    """The snow field as a grey PNG and the ground it lies on: columns run along +X, rows along +Z."""
    def put(name, pixels):
        data = encode_png(pixels); path = f"{TERRAIN}/{name}.png"
        with open(os.path.join(out, path), "wb") as f:
            f.write(data)
        return {"path": path, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "size": pixels.shape[0]}
    low, step = -400.0, 1 / 16                                # browsers decode PNG to eight bits, so two channels hold the height
    q = np.clip((t.ground - F(low)) / F(step) + F(.5), 0, 65535).astype(np.uint16)
    height = np.stack([q >> 8, q & 255, np.zeros_like(q)], -1).astype(np.uint8)
    return {**put("snow", t.snow.astype(np.uint16) << 8), "origin": [X0, Z0], "extentMetres": SIZE, "edge": .5,
            "ground": {**put("ground", height), "lowestMetres": low, "stepMetres": step, "encoding": "metres = lowest + step * (256 R + G)"}}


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


def add_shore(t, levels, points, profile, seed):
    """Refine the foreshore around the first landings, scatter boulders and measure the levels again."""
    edge, near, far = profile.shore
    shore = sh.Shore([a["position"] for a in points if a["id"].startswith("shore-landing")][:3], edge, seed)
    changed = sh.refine_levels(levels, shore)
    blocks = sh.boulders(t, shore, (near, far), seed)
    before = {m.name: len(m.positions) for m in levels[0]}
    kept = sh.add_boulders(levels[0], blocks, t, tile_metres("af-rock"))
    coarse = [{m.name.rsplit("/", 1)[0]: m for m in meshes} for meshes in levels[1:]]
    for m in levels[0]:
        part = m.name.rsplit("/", 1)[0]
        whole = part in changed
        if whole or len(m.positions) > before[m.name]:
            p = m.positions if whole else m.positions[before[m.name]:]
            for level in coarse:
                c = level[part]; e = measured_error(p, c.positions[c.indices])
                c.extras["geometricErrorMetres"] = round(e if whole else max(e, c.extras["geometricErrorMetres"]), 4)
    for k, level in enumerate(levels):                        # worn rock at the landings and boulders stay round
        for m in level:
            creases(m, before[m.name] if k == 0 else len(m.positions), shore.distance(m.positions) < sh.REACH + 25, (40, 50, 60)[k])
    return {"targetEdgeMetres": edge, "reachMetres": sh.REACH, "refinedParts": sorted(p.split("/")[1] for p in changed),
            "boulders": kept, "note": "heightAt and the anchors describe the ground without boulders or this relief, which moves it by up to about 3 m."}


def make_glacier(t, profile, seed):
    p, masks, uv, info = gl.build_glacier(t, profile, seed)
    # row order runs towards +Z like the terrain, so winding is shared
    p, masks, uv = p[::-1], masks[::-1], uv[::-1]
    tile = 256 if profile.n > 1000 else 32
    g = GridLod(p.copy(), tile)
    scale = profile.lod_errors[0]
    weight = gl.local_weight(p, masks, info["faceRows"])
    # The front asks for finer shape, not finer masks: occlusion alone would keep every sample.
    g.build((.5 * scale, 2 * scale, 5.5 * scale), weight,
            masks[..., :3].astype(F) * np.array([1.2, .7, .8], F) / 255 * np.minimum(weight, 1)[..., None] ** F(.6))
    return g, masks, uv, info


def add_seracs(g, masks, levels, face_rows, profile, seed):
    """Towers and rubble as closed shells inside the glacier tiles; levels they are missing from count that as error."""
    blocks = gl.seracs(g.p[::-1], masks[::-1], face_rows, (160, 800) if profile.n > 1000 else (6, 12), seed)
    size, rows = tile_metres("af-glacial-ice"), g.p.shape[0] - 1
    points = gl.add_blocks(levels[0], [(b, b["fine"]) for b in blocks], g.s, rows, size)
    gl.add_blocks(levels[1], [(b, b["coarse"]) for b in blocks if b["coarse"]], g.s, rows, size)
    for level in levels[1:]:
        surface = np.concatenate([m.positions[m.indices] for m in level])      # a block may lean over the next tile
        for m in level:
            if m.name.split("/")[1] in points:
                e = measured_error(points[m.name.split("/")[1]], surface)
                m.extras["geometricErrorMetres"] = round(max(e, m.extras["geometricErrorMetres"]), 4)
    return len(blocks)


def build(profile="full", seed=SEED, out=None, assets=ASSETS, *, split_terrain_tiles=False):
    """Build the requested assets into ``out`` and return the metadata."""
    prof = PROFILES[profile]; clock = Clock()
    os.makedirs(out, exist_ok=True)
    base = {"generator": "af_producer 1", "profile": profile, "seed": seed, "units": "metres",
            "provenance": "Original synthetic terrain, Greenland-inspired artistic source; not surveyed geography."}
    result = {}
    t = build_terrain(prof, seed, clock)

    if TERRAIN in assets:
        g = terrain_lod(t, prof); n = g.normals(); clock("terrain.lod_select")
        W = t.n + 1

        def uv(v):
            return np.stack([(v % W) * F(t.d), (v // W) * F(t.d)], 1).astype(F)
        levels = [grid_level(g, k, TERRAIN, lambda ix, iz: f"tile_{ix:02d}_{iz:02d}", "af-rock", t.masks, uv, n,
                             g.tile_errors(k)) for k in range(LEVELS)]
        clock("terrain.lod_mesh_and_error")
        points = anchors(t)
        blocks = add_shore(t, levels, points, prof, seed); clock("terrain.shore")
        files = _emit(out, TERRAIN, "terrain", levels, split_tiles=split_terrain_tiles); clock("terrain.write")
        w = channel_widths(t); zs = np.arange(1000, -11001, -100.0)
        widths = w[:, 2] - w[:, 1]
        info = {**base, "assetId": TERRAIN, "files": files, "snowMap": _emit_snow(out, t), "bounds": _bounds(levels),
                "extent": {"x": [X0, X1], "z": [Z0, Z1]}, "workingGridMetres": t.d,
                "tileGrid": {"columns": TILES, "rows": TILES, "tileMetres": SIZE / TILES, "origin": [X0, Z0],
                             "naming": "tile_<ix>_<iz>, ix towards +X, iz towards +Z"},
                "centreline": [[round(float(centreline(z)), 3), float(z)] for z in zs],
                "anchors": points, "shoreDetail": blocks, "tiles": _tile_table(levels),
                "clearances": {"channelWidthMetres": {"min": float(widths.min()), "mean": round(float(widths.mean()), 1)},
                               "waterDepthOnCentrelineMetres": round(float(min(
                                   -t.height_at(centreline(z), z) for z in range(-6900, 1000, 50))), 2),
                               "channelSamples": [[float(a), float(b), float(c)] for a, b, c in w[::4]]},
                "maskChannels": {"R": "coarse snow cover for tools; the runtime uses snowMap", "G": "ambient occlusion", "B": "wetness/shore", "A": "relative light path in ice: 0 bare rock and debris, about 0.4 the weathered ice cap"},
                "openBoundaries": "Outer edges of the 12 km square are open; no skirts are needed between tiles."}
        if split_terrain_tiles:
            info["geometryLayout"] = "tile-lod"
        _write_json(os.path.join(out, TERRAIN, "terrain.json"), info); result[TERRAIN] = info
        del g, levels, n; clock("terrain.metadata")

    if GLACIER in assets:
        g, masks, uvg, gi = make_glacier(t, prof, seed); n = g.normals()
        U = uvg.reshape(-1, 2)
        levels = [grid_level(g, k, GLACIER, lambda ix, iz: f"tile_{ix:02d}_{iz:02d}", "af-glacial-ice", masks,
                             lambda v: U[v], n, g.tile_errors(k)) for k in range(LEVELS)]
        gi["blocks"] = add_seracs(g, masks, levels, gi["faceRows"], prof, seed)
        clock("glacier.mesh")
        files = _emit(out, GLACIER, "glacier", levels)
        info = {**base, "assetId": GLACIER, "files": files, "bounds": _bounds(levels), "tiles": _tile_table(levels), **gi,
                "maskChannels": {"R": "snow cover; 0 on crevasse walls, face and moraine debris", "G": "ambient occlusion; also darkened on moraines",
                                 "B": "wetness/shore", "A": "ice thickness seen by light, relative: about 0.4 weathered crust, up to 1 in fresh breaks and deep crevasses, below 0.3 debris"}}
        _write_json(os.path.join(out, GLACIER, "glacier.json"), info); result[GLACIER] = info
        clock("glacier.write")

    if SEAICE in assets:
        levels, table = si.build_seaice(prof, seed, tile_metres("af-sea-ice"))
        place = si.place_floes(t, table, seed, (1500, 2400) if prof.n > 1000 else (60, 40)); clock("seaice.build")
        files = _emit(out, SEAICE, "seaice", levels)
        info = {**base, "assetId": SEAICE, "files": files, "floes": table, "placements": place,
                "placementConvention": "Origin at the waterline; rotate yaw about +Y, uniform scale, translate to (x, 0, z).",
                "clearChannelHalfWidthMetres": si.CHANNEL_HALF_WIDTH}
        _write_json(os.path.join(out, SEAICE, "seaice.json"), info); result[SEAICE] = info
        clock("seaice.write")
    timings = {"profile": profile, "seed": seed, "assets": list(assets), "totalSeconds": clock.total(),
               "peakRssMiB": peak_rss_mib(), "stages": clock.stages, "numpy": np.__version__,
               "python": sys.version.split()[0], "method": "perf_counter wall time; getrusage ru_maxrss of the process"}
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
