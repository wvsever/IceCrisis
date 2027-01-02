"""AF-TERRAIN-001: tiles in three levels, snow map, anchors and measured clearances of the fjord ground."""
import hashlib
import os
import numpy as np
from . import glacier as gl, ledges, shore as sh
from .emit import F, LEVELS, _bounds, _emit, _tile_table, _write_json, grid_level, spread, tile_metres
from .fields import blur, grad, refine, sample, shifted, smoothstep
from .lod import GridLod, measured_error
from .materials_png import encode_png
from .mesh import creases
from .terrain import SIZE, TILES, X0, X1, Z0, Z1, TERMINUS_Z, centreline

TERRAIN = "AF-TERRAIN-001"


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


def _terrain_weight(t, points):
    """Threshold multiplier: 1 on walls beside the channel, larger where unseen."""
    c = np.arange(t.n + 1) * t.d
    x, z = (c + X0)[None], (c + Z0)[:, None]
    ax = np.abs(x - centreline(z)).astype(F)
    w = 1 + 4.2 * smoothstep(900, 3000, ax) + .8 * smoothstep(-5000, -9500, z)
    w = w * (1 + 3 * (1 - smoothstep(.02, .5, _visibility(t))))
    w = w * (1 + 1.4 * smoothstep(260, 750, t.h))              # detail goes where a boat or a bear gets close
    close = .4 * smoothstep(1100, 800, ax) * smoothstep(330, 200, t.h)            # the lower walls, 50 to 300 m from a boat
    for sx, sz in [a[::2] for a in landings(points)] + list(sh.COAST):   # refined by add_shore; what stands there fits that ground
        r = np.hypot(x - sx, z - sz).astype(F)
        close, w = close * smoothstep(sh.REACH, sh.REACH + 120, r), np.where((np.abs(t.h) < 45) & (r < sh.REACH + 60), np.minimum(w, F(.8)), w)
    w = w * (1 - close)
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


def landings(points):
    """The places where people land and build; the outer coast, ``shore.COAST``, gets the same detail."""
    return [a["position"] for a in points if a["id"].startswith("shore-landing")][:3]


def terrain_lod(t, profile, points):
    p = t.positions()
    g = GridLod(p, profile.n // TILES)
    # Snow needs no vertices of its own: it comes from the snow map at every level.
    return g.build(profile.lod_errors, _terrain_weight(t, points), t.masks[..., 1:3].astype(F) * np.array([1.5, 2.5], F) / 255)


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


def add_shore(t, levels, points, profile, seed, workers=1):
    """Refine the foreshore around the first landings, scatter boulders and measure the levels again."""
    edge, near, far = profile.shore
    shore = sh.Shore(landings(points), edge, seed, sh.COAST)
    changed = sh.refine_levels(levels, shore)
    blocks = sh.boulders(t, shore, (near, far), seed)
    before = {m.name: len(m.positions) for m in levels[0]}
    kept = sh.add_boulders(levels[0], blocks, t, tile_metres("af-rock"))
    steps = ledges.add(levels[0], t, seed, tile_metres("af-rock"))
    coarse = [{m.name.rsplit("/", 1)[0]: m for m in meshes} for meshes in levels[1:]]
    work = []
    for m in levels[0]:
        part = m.name.rsplit("/", 1)[0]
        whole = part in changed
        if whole or len(m.positions) > before[m.name]:
            p = m.positions if whole else m.positions[before[m.name]:]
            work += [(whole, p, level[part]) for level in coarse]
    errors = spread(lambda w: measured_error(w[1], w[2].positions[w[2].indices]), work, workers)
    for (whole, _, c), e in zip(work, errors):
        c.extras["geometricErrorMetres"] = round(e if whole else max(e, c.extras["geometricErrorMetres"]), 4)
    for k, level in enumerate(levels):                        # the blocks at the landings are flatter, so their edges count sooner
        for m in level:
            p = m.positions; away = smoothstep(900, 1600, np.abs(p[:, 0] - centreline(p[:, 2]).astype(F)))
            tri = m.indices.reshape(-1, 3); q = p[tri].astype(F); reach = np.zeros(len(p), F)
            for c in range(3):                                # the longest edge at each vertex; a hard edge round a large triangle shows the triangle, not rock
                np.maximum.at(reach, tri[:, c], np.sqrt(np.maximum(((q[:, c] - q[:, c - 1]) ** 2).sum(1), ((q[:, c] - q[:, c - 2]) ** 2).sum(1))))
            large = smoothstep(5, 12, reach)
            creases(m, before[m.name] if k == 0 else len(p), np.zeros(len(p), bool), np.where(shore.weight(p) > 0, 36, (40, 50, 60)[k] + 25 * away) + 120 * large)
    return {"targetEdgeMetres": edge, "reachMetres": sh.REACH, "refinedParts": sorted(p.split("/")[1] for p in changed),
            "boulders": kept, "stepTriangles": steps, "note": "heightAt and the anchors describe the ground without boulders, steps or this relief, which moves it by up to about 3 m."}


def make(out, t, prof, seed, base, clock, workers=1, split=False):
    """Write the asset into ``out`` and return its metadata."""
    points = anchors(t)
    g = terrain_lod(t, prof, points); n = g.normals(); clock("terrain.lod_select")
    W = t.n + 1

    def uv(v):
        return np.stack([(v % W) * F(t.d), (v // W) * F(t.d)], 1).astype(F)
    levels = [grid_level(g, k, TERRAIN, lambda ix, iz: f"tile_{ix:02d}_{iz:02d}", "af-rock", t.masks, uv, n,
                         g.tile_errors(k, tile_local=True)) for k in range(LEVELS)]
    clock("terrain.lod_mesh_and_error")
    blocks = add_shore(t, levels, points, prof, seed, workers); clock("terrain.shore")
    files = _emit(out, TERRAIN, "terrain", levels, split_tiles=split); clock("terrain.write")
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
    if split:
        info["geometryLayout"] = "tile-lod"
    _write_json(os.path.join(out, TERRAIN, "terrain.json"), info)
    clock("terrain.metadata")
    return info
