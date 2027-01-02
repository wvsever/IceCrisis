"""Broken steps of bedrock along the water of the outer coast, inside LOD0 of the terrain.

Triangles of the ground are as large as the blocks that frost leaves at the water, and lie wherever the grid put them, so there
they look like crumpled paper.  These steps have rows and columns along their own edges: beds on each other, cut by upright joints.
Each run is closed, and lies against the ground that it covers.
"""
from types import SimpleNamespace
import numpy as np
from .fields import F, smoothstep, perlin
from .mesh import creases, vertex_normals

ALONG = (1690.0, 2150.0)           # x from and to, along shore.COAST; the sea lies towards +z
FINE = 1872.0                      # the station: blocks are widest at the ends
STEP = .25                         # metres between soundings of the ground, inland
SEA, LAND = 7.0, 15.0              # metres sounded on both sides of the waterline
TOP = 5.2                          # metres above the sea where the steps end, more or less


def covered(p):
    """1 where ground at the points p lies under the steps and nobody sees it, 0 where it shows."""
    x, y = p[:, 0], p[:, 1]
    return smoothstep(ALONG[0] + 8, ALONG[0] + 24, x) * smoothstep(ALONG[1] - 8, ALONG[1] - 24, x) * smoothstep(3.6, 2.4, y) * smoothstep(250, 270, p[:, 2])


class Ground:
    """Highest ground on a grid of half a metre, from triangles."""

    def __init__(self, meshes, x, z, cell=.5):
        self.x, self.z, self.cell = x[0], z[0], cell
        self.h = np.full((int((z[1] - z[0]) / cell) + 1, int((x[1] - x[0]) / cell) + 1), -20.0)
        q = np.concatenate([m.positions[m.indices] for m in meshes]).astype(np.float64); lo, hi = q.min(1), q.max(1)
        q = q[(hi[:, 0] > x[0]) & (lo[:, 0] < x[1]) & (hi[:, 2] > z[0]) & (lo[:, 2] < z[1])]
        q[..., 0] = (q[..., 0] - x[0]) / cell; q[..., 2] = (q[..., 2] - z[0]) / cell
        lo, hi = np.ceil(q.min(1)[:, ::2]).astype(int), np.floor(q.max(1)[:, ::2]).astype(int)
        lo = np.maximum(lo, 0); hi = np.minimum(hi, np.array(self.h.shape)[::-1] - 1)
        for t, (i0, j0), (i1, j1) in zip(q, lo, hi):
            if i1 < i0 or j1 < j0:
                continue
            a, b, c = t; det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
            if abs(det) < 1e-9:
                continue
            i, j = np.arange(i0, i1 + 1)[None], np.arange(j0, j1 + 1)[:, None]
            u = ((i - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (j - a[2])) / det; v = ((b[0] - a[0]) * (j - a[2]) - (i - a[0]) * (b[2] - a[2])) / det
            y = np.where((u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6), a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]), -20)
            part = self.h[j0:j1 + 1, i0:i1 + 1]; np.maximum(part, y, out=part)

    def at(self, x, z):
        i = np.clip(np.rint((x - self.x) / self.cell).astype(int), 0, self.h.shape[1] - 1); j = np.clip(np.rint((z - self.z) / self.cell).astype(int), 0, self.h.shape[0] - 1)
        return self.h[j, i]


def waterline(ground):
    """Points a metre apart along the shore, smoothed, and the way inland at each."""
    x = np.arange(ALONG[0] - 20, ALONG[1] + 20, 1.0); z = np.arange(ground.z, ground.z + ground.cell * (ground.h.shape[0] - 1), ground.cell)
    dry = ground.at(x[:, None], z[None]) > .6
    k = np.array([np.flatnonzero(d)[-1] if d.any() else -1 for d in dry]); line = z[k]
    w = np.exp(-.5 * (np.arange(-15, 16) / 5.0) ** 2); line = np.convolve(np.pad(line, 15, "edge"), w / w.sum(), "valid")
    p = np.stack([x, line], 1); far = np.concatenate([[0], np.cumsum(np.sqrt((np.diff(p, axis=0) ** 2).sum(1)))])
    s = np.arange(0, far[-1], 1.0); p = np.stack([np.interp(s, far, p[:, 0]), np.interp(s, far, p[:, 1])], 1)
    d = np.gradient(p, axis=0); d /= np.sqrt((d * d).sum(1, keepdims=True))
    return s, p, np.stack([d[:, 1], -d[:, 0]], 1)


def wear(rings, dark, beds, inland, near, rng):
    """Break the edges of one block: more columns beside the landing, a worn rim along the top of each bed and bites out of it.

    rings: (columns, points, 3) of corners, foot and top of each of `beds` beds and two points in the ground.  Returns rings with three points a bed.
    """
    n, m = rings.shape[:2]; want = max(n, int(np.ceil((near * 4 + 2)))) if near else n
    at = np.linspace(0, n - 1, want); at[1:-1] += rng.uniform(-.3, .3, want - 2) * (n - 1) / (want - 1)
    i = np.minimum(at.astype(int), n - 2); f = (at - i)[:, None, None]; v = rings[i] * (1 - f) + rings[i + 1] * f; dark = dark[i]
    out, deep = [], []; side = v[-1, 0] - v[0, 0]; side = side * [1, 0, 1]; wide = np.sqrt((side * side).sum()); side = side / max(wide, 1e-6)
    for b in range((m - 2) // 2):
        foot, top = v[:, 2 * b].copy(), v[:, 2 * b + 1].copy()
        if b < beds and near:
            high = np.maximum(top[:, 1] - foot[:, 1], .1); room = ((v[:, 2 * b + 2] - top) @ inland if b + 1 < beds else np.full(want, 1.0)).clip(.08, .8)
            bite = (rng.random(want) < .42) * rng.uniform(.35, 1, want); rough = rng.uniform(-.12, .12, (2, want))
            for end, sign in ((0, 1), (-1, -1)):                                                                     # the upright corners are no rulers either: each bed ends where it broke
                shift = sign * side * min(wide * .22, .45); foot[end] += shift * rng.random() * .6; top[end] += shift * rng.random(); bite[end] = max(bite[end], .9 * (rng.random() < .6))
            foot += rough[0, :, None] * inland; top += rough[1, :, None] * inland
            lip = top + (foot - top) * (np.clip(rng.uniform(.05, .2, want) + .55 * bite * rng.uniform(.4, 1, want), 0, .8))[:, None] - inland * (.1 * rng.random(want))[:, None]
            top += inland * (np.minimum(.05 + .25 * rng.random(want) ** 2 + .9 * bite, room))[:, None]; top[:, 1] -= (.1 * rng.random(want) + .3 * bite * rng.random(want)) * high
        else:
            lip = top.copy()                                                                                         # falls together with the top, so it costs nothing
        out += [foot, lip, top]; deep += [dark[:, 2 * b], dark[:, 2 * b + 1], dark[:, 2 * b + 1]]
    return np.stack(out + [v[:, -2], v[:, -1]], 1), np.stack(deep + [dark[:, -2], dark[:, -1]], 1)


def steps(ground, seed):
    """Closed runs of steps: list of (positions, triangles, how deep each point lies in a corner, 0 to 1)."""
    rng = np.random.Generator(np.random.PCG64(seed + 960)); frost = np.random.Generator(np.random.PCG64(seed + 963)); s, line, inland = waterline(ground)
    u = np.arange(-SEA, LAND, STEP)

    def place(at, off):
        at = np.clip(at, 0, s[-1]); p = np.array([np.interp(at, s, line[:, 0]), np.interp(at, s, line[:, 1])]); n = np.array([np.interp(at, s, inland[:, 0]), np.interp(at, s, inland[:, 1])])
        return p + n * off
    sound = np.stack([ground.at(*(line.T[:, :, None] + inland.T[:, :, None] * u[None, None]))])[0]                   # (metres along, metres inland)
    rise = np.maximum.accumulate(sound, 1)
    beds = [-1.0]
    while beds[-1] < TOP + 4:
        beds.append(beds[-1] + (1.5 if len(beds) == 1 else .55 + 1.15 * rng.random() ** 1.3))
    runs, run, left = [], [], 0
    begin = s[np.argmin(np.abs(line[:, 0] - ALONG[0]))]; end = s[np.argmin(np.abs(line[:, 0] - ALONG[1]))]; at = begin
    while at < end:
        x = np.interp(at, s, line[:, 0]); wide = (1.1 + 2.9 * rng.random() ** 1.5) * (1 + 1.1 * smoothstep(30, 150, abs(x - FINE)))
        k = slice(max(0, int(at)), int(at + wide) + 2); column = rise[k].max(0)                                      # a block is straight, so it covers the furthest ground behind it
        if not left:                                                                                                 # a few joints lie and lean together; along a fault they have slipped
            left = int(rng.integers(2, 6)); tip, slip, lead, crown = rng.uniform(-.3, .3), rng.uniform(-.7, .7), at, rng.uniform(-2.6, 1.6)
        left -= 1; dip = slip + tip * (at + wide / 2 - lead - 4)
        top = TOP + 3.4 * float(perlin(np.float32([at / 19]), np.float32([.5]), seed + 961)[0]) + crown + rng.uniform(-.7, .7); top = min(top, column[-1] - .2)
        fit = [b for b in range(len(beds) - 1) if beds[b + 1] + dip < top]
        rows, last, same = [], -99.0, False; jut = rng.random() * .35
        for b in fit:
            low, high = beds[b] + (dip if b else 0), beds[b + 1] + dip + (0 if b + 1 < len(fit) else rng.uniform(-.2, .2))
            if rows and not same and rng.random() < .4:                                                                          # not every bed shows in every block: this one goes on in the same face
                same = True; face, turn, lean, tread = rows[-1][2] + rows[-1][4], rows[-1][3], rows[-1][4] * (high - low) / max(rows[-1][1] - rows[-1][0], .3), 0
            else:
                same = False; foot = u[min(np.searchsorted(column, low + .35 * (high - low)), len(u) - 1)]                         # where the ground comes to this height
                face = max(last + .12, foot - .2 - jut - .9 * rng.random() ** 1.5 + (.9 if b and rng.random() < .12 else 0))
                turn, lean, tread = rng.uniform(-.34, .34), rng.uniform(.04, .48) * (high - low), rng.uniform(-.08, .3)
            last = face + max(lean, 0); rows.append((low, high, face, turn, lean, tip, tread))
        if len(rows) < 2:
            if run: runs.append(run)
            run = []
        else:
            if len(run) == 12: runs.append(run); run = []                                                         # short runs, so each lies in the tile where it is seen
            run.append((at, wide, rows, u[min(np.searchsorted(column, rows[-1][1]), len(u) - 1)]))
        at += wide
    if run: runs.append(run)
    out = []
    for run in runs:
        deep = max(len(r[2]) for r in run); P, D = [], []
        for at, wide, rows, back in run:
            block, depth = [], []
            broken = rng.integers(0, 3, deep) * (rng.random(deep) < .55)                                            # the corner of a block that frost took: 1 left, 2 right
            for f in ((.04, .5, .96) if wide > 1.9 else (.05, .95)):
                ring, dark = [], []
                for b in range(deep):
                    low, high, face, turn, lean, tip, tread = rows[min(b, len(rows) - 1)]; off = (f - .5) * wide
                    chip = rng.uniform(.25, .6) if broken[b] == (1 if f < .3 else 2 if f > .7 else 3) else 0
                    for part in (0, 1):
                        if b >= len(rows):                                                                           # above its last bed a block has no more corners
                            ring.append(ring[-1]); dark.append(dark[-1]); continue
                        y = (low + .06 + np.clip(tread * (face - rows[b - 1][2]), -.1, .5) if part == 0 else high - .05) + (tip * off if b or part else 0)
                        q = place(at + f * wide + rng.uniform(-.09, .09), face + turn * off + lean * part + chip * (.5 + part) + rng.uniform(-.16, .16))
                        ring.append((q[0], y + rng.uniform(-.1, .1) - chip * part * .6 * (high - low), q[1])); dark.append(.75 if part == 0 and b else 0)
                low, high, face, *_ = rows[-1]; q = place(at + f * wide, max(back + 1.2, face + 1.4)); ring.append((q[0], high - .3, q[1])); dark.append(.5)     # into the ground
                q = place(at + f * wide, max(back, 0) + 2.5); ring.append((q[0], -1.6, q[1])); dark.append(1)
                block.append(ring); depth.append(dark)
            way = place(at + wide / 2, 1.0) - place(at + wide / 2, 0.0); x = place(at + wide / 2, 0)[0]
            block, depth = wear(np.array(block), np.array(depth), len(rows), np.array([way[0], 0, way[1]]), float(smoothstep(48, 20, abs(x - FINE))), frost)
            far = abs(x - FINE) > 90 and len(block) == 3; P += list(block[::2] if far else block); D += list(depth[::2] if far else depth)     # its middle does not show from the landing
        P, D = np.array(P), np.array(D); n, m = P.shape[:2]; i, j = np.mgrid[0:n - 1, 0:m]; a, b = i * m + j, i * m + (j + 1) % m
        tri = [np.stack([a, b, a + m], -1).reshape(-1, 3), np.stack([b, b + m, a + m], -1).reshape(-1, 3)]
        for ring, flip in ((0, False), (n - 1, True)):                                                               # both ends are shut
            c = np.array([[ring * m + m - 1, ring * m + k + 2, ring * m + k + 1] for k in range(-1, m - 3)]); tri.append(c[:, ::-1] if flip else c)
        tri = np.concatenate(tri)[:, ::-1]; p = P.reshape(-1, 3).astype(F)
        _, first, inv = np.unique(p, axis=0, return_index=True, return_inverse=True); tri = inv.reshape(-1)[tri]     # corners that fell together are one
        tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])]
        out.append((p[first], tri, D.reshape(-1)[first]))
    return out


def add(meshes, t, seed, tile_metres):
    """Lay the steps against the refined LOD0 tiles and give each run to the tile that holds its middle; returns the number of triangles."""
    from .terrain import SIZE, TILES, X0, Z0
    size = SIZE / TILES; ground = Ground(meshes, (ALONG[0] - 30, ALONG[1] + 30), (250.0, 480.0)); names = {m.name.split("/")[1]: m for m in meshes}; count = 0
    for p, tri, deep in steps(ground, seed):
        mid = p.mean(0); m = names[f"tile_{int((mid[0] - X0) // size):02d}_{int((mid[2] - Z0) // size):02d}"]; off = len(m.positions)
        r, c = np.rint((p[:, 2] - Z0) / t.d).astype(int), np.rint((p[:, 0] - X0) / t.d).astype(int); mask = t.masks[r, c].astype(F)
        mask[:, 1] = 255 * (1 - .5 * deep); mask[:, 2] = 255 * smoothstep(4.0, .3, p[:, 1]); mask[:, 3] = 0
        run = SimpleNamespace(positions=p, normals=vertex_normals(p, tri), uvs=(p[:, [0, 2]] / F(tile_metres)).astype(F), colors=(mask + F(.5)).astype(np.uint8), indices=tri)
        creases(run, len(p), np.zeros(len(p), bool), 28)                                                             # rounded normals would draw the picture of the rock out into streaks
        for part in ("positions", "normals", "uvs", "colors"):
            setattr(m, part, np.concatenate([getattr(m, part), getattr(run, part).astype(getattr(m, part).dtype)]))
        m.indices = np.concatenate([m.indices.astype(np.int64), run.indices.astype(np.int64) + off]).astype(np.uint32); count += len(tri)
    return count
