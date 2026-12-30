"""First-year sea-ice floes and brash (AF-SEAICE-001), closed solids at Y = 0."""
import numpy as np
from .fields import F, perlin, smoothstep
from .mesh import Mesh, vertex_normals
from .terrain import centreline, SEED, TERMINUS_Z

ASSET = "AF-SEAICE-001"
FLOE_RADII = (3.2, 4.6, 6.0, 7.5, 9.0, 11.0, 13.5, 16.0, 19.5, 24.0)
BRASH_RADII = (.7, 1.0, 1.35, 1.8)
CHANNEL_HALF_WIDTH = 85.0


def _outline(theta, rng, brash):
    """Angular broken outline: intersection of half planes with softened corners."""
    k = int(rng.integers(6, 11))
    ang = (np.arange(k) + rng.uniform(-.34, .34, k)) * 2 * np.pi / k + rng.uniform(0, 6.28)
    off = rng.uniform(.66, 1.0, k)
    stretch, turn = rng.uniform(.62, .95), rng.uniform(0, np.pi)
    c = np.cos(theta[:, None] - ang[None])
    r = 1 / (np.maximum(c / off, 1e-3) ** 34).sum(1) ** (1 / 34)
    r *= 1 / np.sqrt(np.cos(theta - turn) ** 2 + (np.sin(theta - turn) / stretch) ** 2)
    for f, amp in ((1.6, .13), (4.2, .07), (11, .045)):       # aperiodic break-up of the edge
        q = rng.uniform(-90, 90, 2)
        r *= 1 + amp * perlin(np.cos(theta) * f + q[0], np.sin(theta) * f + q[1], 7)
    if not brash and rng.random() < .55:                   # broken bite
        at = rng.uniform(0, 6.28); d = np.angle(np.exp(1j * (theta - at)))
        r *= 1 - rng.uniform(.12, .26) * np.exp(-(d / rng.uniform(.13, .28)) ** 2)
    return r / r.max()


def floe_grid(index, seed, detail):
    """Dense closed grid (rings, segments, 3), masks and uv; first/last ring are poles."""
    brash = index >= len(FLOE_RADII)
    R = BRASH_RADII[index - len(FLOE_RADII)] if brash else FLOE_RADII[index]
    rng = np.random.Generator(np.random.PCG64(seed + 9000 + index))
    n = (32 if brash else 64) if detail > 1 else 16
    n = n * 3 // 2 if detail > 1 and R > 8 else n
    th = np.arange(n) * 2 * np.pi / n
    r = _outline(th, rng, brash) * R
    free = (.10 + .10 * rng.random() + .06 * np.sqrt(R)) * (1.5 if brash else 1)
    keel = free * rng.uniform(3.2, 4.4)
    snow = 0 if brash and rng.random() < .5 else rng.uniform(.06, .2)
    wall = np.minimum(.12 * R, .45)
    # (radius factor or inset metres, height, kind)
    top = [.0, .22, .42, .60, .75, .87] if detail > 1 else [0, .5]
    ox, oz = rng.uniform(-50, 50, 2)
    rings, kind = [], []
    tilt = rng.uniform(-.05, .05, 2) * (2.0 if brash else .25)
    sc = max(R * .35, .5)

    def add(rad, y, k):
        x, zz = rad * np.cos(th), -rad * np.sin(th)
        nse = perlin(x / sc + ox, zz / sc + oz, seed + 71) * (.35 if brash else .16) * min(1, R / 3) ** .5
        fine = perlin(x / (sc * .3) + ox, zz / (sc * .3) + oz, seed + 72) * .035
        yy = y + (nse + fine if k in "tr" else 0) * (1 if k == "t" else .6) + x * tilt[0] + zz * tilt[1]
        rings.append(np.stack([x, yy, zz], -1)); kind.append(k)
    ridge = np.clip(perlin(np.cos(th) * 2.4 + ox, np.sin(th) * 2.4 + oz, seed + 73) * 1.3 + .45, .05, 1.2)
    crest = (.12 + .05 * np.sqrt(R)) * (1.4 if not brash else .3) * ridge
    hinner = np.maximum(r - (1.1 + .06 * R) * min(1, R / 5), r * .55)
    for f in top:
        add(hinner * f, free + snow * (1 - .5 * f), "t")
    if detail > 1:
        add(hinner, free + snow * .35 + crest * .25, "t")
        add(r - (r - hinner) * .5, free + crest, "r")
        add(r - (r - hinner) * .18, free + crest * .62, "r")
    j = perlin(np.cos(th) * 7 + ox, np.sin(th) * 7 + oz, seed + 74) * wall * .5
    add(r - wall * .12 + j * .4, free * .72, "e")
    add(r - wall * .55 + j, np.full(n, .02), "e")          # wave-cut notch
    add(r + wall * .28 + j * .5, np.full(n, -free * .8), "k")   # submerged ice foot
    add(r * .9, np.full(n, -keel * .62), "k")
    add(r * .62, -keel * (.92 + .16 * ridge), "k")
    if detail > 1:
        add(r * .3, -keel * (1 + .1 * ridge), "k")
    add(r * 0, np.full(n, -keel), "k")
    p = np.stack(rings).astype(np.float64)
    p[0] = p[0].mean(0); p[-1] = p[-1].mean(0)
    kind = np.array(kind)
    m = np.zeros(p.shape[:2] + (4,))
    scour = perlin(p[..., 0] / (sc * .8) + ox, p[..., 2] / (sc * .8) + oz, seed + 75)
    t = (kind == "t")[:, None]; e = np.isin(kind, ("e", "k"))[:, None]
    m[..., 0] = np.where(t, np.clip(.88 + .5 * scour, .25, 1), np.where(e, 0, .35)) * (1 if snow > 0 else .15)
    m[..., 1] = np.where(kind == "e", .72, np.where(kind == "k", .55, 1.0))[:, None]
    m[..., 2] = smoothstep(.32 * free + .12, .02, p[..., 1])
    m[..., 3] = np.clip((keel + free) / 5, .05, 1)
    return p, (np.clip(m, 0, 1) * 255 + .5).astype(np.uint8), {"radiusMetres": float(np.hypot(p[..., 0], p[..., 2]).max()),
        "freeboardMetres": float(free), "keelMetres": float(keel), "kind": "brash" if brash else "floe"}


def _mesh(p, m, ring_ix, seg, name, tile):
    """Closed mesh from selected rings and every ``seg``-th column."""
    q, c = p[ring_ix][:, ::seg], m[ring_ix][:, ::seg]
    R, S = q.shape[:2]
    pos = np.concatenate([q[0, :1], q[1:-1].reshape(-1, 3), q[-1, :1]])
    col = np.concatenate([c[0, :1], c[1:-1].reshape(-1, 4), c[-1, :1]])
    i = np.arange(S); j = (i + 1) % S
    tri = [np.stack([np.zeros(S, int), 1 + i, 1 + j], 1)]
    for r in range(R - 3):
        a, b = 1 + r * S, 1 + (r + 1) * S
        tri += [np.stack([a + i, b + i, b + j], 1), np.stack([a + i, b + j, a + j], 1)]
    last = 1 + (R - 2) * S; a = 1 + (R - 3) * S
    tri.append(np.stack([np.full(S, last), a + j, a + i], 1))
    tri = np.concatenate(tri)
    pos = pos.astype(F)
    uv = np.stack([pos[:, 0] + .6 * pos[:, 1], pos[:, 2] - .6 * pos[:, 1]], 1) / tile
    return Mesh(pos, vertex_normals(pos, tri), uv, tri, "af-sea-ice", col, name)


def _deviation(p, ring_ix, seg):
    """Largest distance between dense samples and the coarse grid at equal parameters."""
    R, S = p.shape[:2]
    ref = p.reshape(R, S, 3)
    q = p[ring_ix][:, ::seg]
    q = np.concatenate([q, q[:, :1]], 1)
    c = np.arange(S) / seg; ci = c.astype(int); cf = (c - ci)[None, :, None]
    along = q[:, ci] * (1 - cf) + q[:, ci + 1] * cf
    ring_ix = np.asarray(ring_ix); r = np.arange(R)
    k = np.clip(np.searchsorted(ring_ix, r, "right") - 1, 0, len(ring_ix) - 2)
    f = ((r - ring_ix[k]) / (ring_ix[k + 1] - ring_ix[k]))[:, None, None]
    return float(np.linalg.norm(along[k] * (1 - f) + along[k + 1] * f - ref, axis=-1).max())


def build_seaice(profile, seed=SEED, tile=1.0):
    """All floes: list of per-level mesh lists and a metadata table."""
    levels, table = [[], [], []], []
    for i in range(len(FLOE_RADII) + len(BRASH_RADII)):
        p, m, info = floe_grid(i, seed, profile.floe_detail)
        R = len(p); part = f"{info['kind']}_{i:02d}"
        sel = [list(range(R)), None, None]
        if R > 12:
            sel[1] = [0, 2, 4, 6, 7, 9, 10, 11, 12, 13, R - 1]
            sel[2] = [0, 4, 7, 10, 11, 13, R - 1]
        else:
            sel[1] = sel[2] = sel[0]
        errs = []
        for k in range(3):
            seg = 2 ** k if p.shape[1] >> k >= 8 else p.shape[1] // 8
            errs.append(0.0 if k == 0 else _deviation(p, sel[k], seg))
            levels[k].append(_mesh(p, m, sel[k], seg, f"{ASSET}/{part}/lod{k}", tile))
        for k in range(3):
            levels[k][-1].extras = {"geometricErrorMetres": errs[k]}
        table.append({"part": part, **info, "geometricErrorMetres": errs,
                      "triangles": [len(levels[k][-1].indices) for k in range(3)],
                      "bounds": levels[0][-1].bounds})
    return levels, table


def place_floes(terrain, table, seed=SEED, count=(900, 900)):
    """Deterministic non-overlapping placements that keep the boat channel open."""
    rng = np.random.Generator(np.random.PCG64(seed + 9900))
    placed, out = np.zeros((0, 3)), []
    big = [i for i, t in enumerate(table) if t["kind"] == "floe"]
    small = [i for i, t in enumerate(table) if t["kind"] == "brash"]
    for ids, want in ((big, count[0]), (small, count[1])):
        got = 0
        for _ in range(90):
            m = 600
            i = np.array(ids)[np.minimum((rng.random(m) ** 1.35 * len(ids)).astype(int), len(ids) - 1)]
            sc = rng.uniform(.8, 1.25, m)
            r = np.array([table[k]["radiusMetres"] for k in i]) * sc
            z = np.where(rng.random(m) < .55, rng.uniform(-2600, 750, m), rng.uniform(TERMINUS_Z + 90, -2600, m))
            off = rng.uniform(-760, 760, m); yaw = rng.uniform(0, 2 * np.pi, m); pick = rng.random(m)
            x = centreline(z) + off
            # ice drifts into bands: noise clusters, more towards shores and the front
            dens = .16 + 1.5 * perlin(x / 210, z / 330, seed + 81) + .25 * smoothstep(-5200, -6800, z) + .2 * smoothstep(200, 520, np.abs(off))
            ok = (pick < dens) & (np.abs(off) > CHANNEL_HALF_WIDTH + r)
            for a in (0, 1.57, 3.14, 4.71):
                ok &= terrain.height_at(x + np.cos(a) * r, z + np.sin(a) * r) < -3.0
            for k in np.flatnonzero(ok):
                if got >= want:
                    break
                if len(placed) and (np.hypot(placed[:, 0] - x[k], placed[:, 1] - z[k]) < (placed[:, 2] + r[k]) * .97 + .3).any():
                    continue
                placed = np.vstack([placed, [x[k], z[k], r[k]]]); got += 1
                out.append({"part": table[i[k]]["part"], "x": round(float(x[k]), 3), "z": round(float(z[k]), 3),
                            "yawRadians": round(float(yaw[k]), 5), "scale": round(float(sc[k]), 4)})
            if got >= want:
                break
    return out
