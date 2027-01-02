"""Drift ice (AF-SEAICE-001): fractured floes, brash, rafts of brash and icebergs, closed solids at Y = 0.

A floe is not one lathe-turned slab but what a real one is: angular plates frozen into a thinner sheet, pressure
ridges of tilted blocks along the joints, plates rafted over each other and snow that rounds over it all. This file says
where those are; ``floes`` and ``bergs`` make the solids. Rafts of brash are loose closed blocks in one mesh.
"""
import numpy as np
from .bergs import KINDS, berg
from .fields import F, facets, perlin, smoothstep
from .floes import Solid
from .fracture import farthest, spread
from .mesh import Mesh, signed_volume, unit, vertex_normals
from .terrain import centreline, SEED, TERMINUS_Z

ASSET = "AF-SEAICE-001"
FLOE_RADII = (3.2, 4.6, 6.0, 7.5, 9.0, 11.0, 13.5, 16.0, 19.5, 24.0)
BRASH_RADII = (.7, 1.0, 1.35, 1.8)
BERGS = ("tabular", "pinnacled", "tilted")          # the first three keep their old numbers; the others follow the rafts
MORE_BERGS = ("blocky", "wedge", "drydock", "arched", "dome", "castle")
GROWLERS = (("blocky", 9.5), ("dome", 5.0), ("wedge", 3.0), ("dome", 1.9))
RAFT_RADII = (5.0, 7.5, 10.0, 13.0)
CHANNEL_HALF_WIDTH = 85.0
BINS = 48                         # directions of a part's published outline
# Large ice by hand: (part, z, metres right of the centreline, yaw in degrees, scale). Off the line from the boat camera
# to the glacier front; those that a layout needs the room of are dropped by its keep-out circles.
SITES = (
    ("iceberg_15", 190, 330, 310, 1.0), ("iceberg_28", -1000, -262, 343, 1.0), ("iceberg_14", -1290, 152, 62, 1.0),
    ("iceberg_16", -190, -315, 300, .8), ("iceberg_25", -2250, 236, 15, .9), ("iceberg_27", -3050, -300, 200, .85),
    ("iceberg_26", -3900, 235, 80, .9), ("iceberg_14", -4750, 215, 115, .9), ("iceberg_30", -5450, 250, 310, .85),
    ("iceberg_16", -5900, -230, 10, .8), ("iceberg_29", -6330, 235, 170, .8), ("iceberg_15", -6560, 330, 75, .7),
    ("growler_17", 60, 395, 40, 1.0), ("growler_17", -905, -222, 120, .8), ("growler_17", -1390, 200, 210, 1.1),
    ("growler_18", -775, -182, 70, 1.0), ("growler_18", -835, 150, 10, 1.2), ("growler_17", -2650, -285, 300, 1.2),
    ("growler_17", -4300, -190, 20, 1.2), ("growler_17", -5050, 160, 260, 1.0), ("growler_17", -6480, -210, 330, 1.1),
)
SIGHT = (88.0, -600.0), (-529.5, -6850.0)     # from the low boat camera to the glacier: nothing tall stands on this line


def _rng(seed, *key):
    return np.random.Generator(np.random.PCG64([int(seed) + 9000, *key]))


# --- closed shells -------------------------------------------------------------------------------------------------

def _merge(shells):
    off = np.cumsum([0] + [len(p) for p, _, _ in shells])
    return (np.concatenate([p for p, _, _ in shells]), np.concatenate([c for _, c, _ in shells]),
            np.concatenate([t + o for (_, _, t), o in zip(shells, off)]))


def _chunk(rng, at, size, thick, tilt, lum=.4, snow=.2):
    """Broken slab: an uneven prism of four to six sides, tipped about a random horizontal axis."""
    k = int(rng.integers(4, 7)); a = -(np.arange(k) + rng.uniform(-.3, .3, k)) * 2 * np.pi / k
    r = rng.uniform(.62, 1, k) * size; s = rng.uniform(.6, 1)
    foot = np.stack([r * np.cos(a), r * np.sin(a) * s], 1)
    top = foot * rng.uniform(.72, 1.0, (k, 1)) + rng.uniform(-.08, .08, 2) * size
    p = np.concatenate([np.insert(top, 1, thick * rng.uniform(.38, .55, k), 1), np.insert(foot, 1, -thick * .5, 1)])
    w, ax = rng.uniform(0, 6.28), tilt
    ca, sa, cw, sw = np.cos(ax), np.sin(ax), np.cos(w), np.sin(w)
    p = p @ np.array([[cw, 0, sw], [0, 1, 0], [-sw, 0, cw]]) @ np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]) \
        @ np.array([[cw, 0, -sw], [0, 1, 0], [sw, 0, cw]]) + at
    i = np.arange(k); j = (i + 1) % k; f = np.arange(1, k - 1)
    tri = np.concatenate([np.stack([0 * f, f, f + 1], 1), np.stack([0 * f + k, f + 1 + k, f + k], 1),
                          np.stack([i, i + k, j + k], 1), np.stack([i, j + k, j], 1)])
    if signed_volume(p, tri) < 0:
        tri = tri[:, ::-1]
    c = np.zeros((2 * k, 4)); c[:k, 0] = snow; c[:, 1] = np.where(np.arange(2 * k) < k, 1, .72); c[:, 3] = lum
    c[:, 2] = smoothstep(.16, .0, p[:, 1])
    return p, c, tri


# --- floes ---------------------------------------------------------------------------------------------------------

def _clip(poly, n, d):
    """Part of a convex polygon where n . p <= d."""
    s = poly @ n - d; out = []
    for i in range(len(poly)):
        a, b, sa, sb = poly[i], poly[(i + 1) % len(poly)], s[i], s[(i + 1) % len(poly)]
        if sa <= 0:
            out.append(a)
        if sa * sb < 0:
            out.append(a + (b - a) * sa / (sa - sb))
    return np.array(out).reshape(-1, 2)


def _tidy(poly, least):
    """Drop corners closer than ``least`` to the one before."""
    return poly[np.linalg.norm(poly - np.roll(poly, 1, 0), axis=1) > least]


def _cells(R, rng):
    """Angular outline and the plates it broke into, with narrow joints between them."""
    k = int(rng.integers(6, 9)); a = (np.arange(k) + rng.uniform(-.36, .36, k)) * 2 * np.pi / k + rng.uniform(0, 6.28)
    t = np.arange(12) * np.pi / 6; poly = np.stack([np.cos(t), np.sin(t)], 1) * 1.3
    turn, squash = rng.uniform(0, np.pi), rng.uniform(.62, .95)
    for q, d in zip(a, rng.uniform(.60, 1.0, k)):
        poly = _clip(poly, np.array([np.cos(q), np.sin(q)]), d)
    ax = np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]])
    poly = (poly @ ax.T * [1, squash]) @ ax * R
    count = int(np.clip(round(1.2 + R * .55), 2, 14))
    sites = []
    while len(sites) < count:                                      # uneven: small plates beside large ones
        q = rng.uniform(-1, 1, 2) * R
        if all(np.linalg.norm(q - s) > R * (.42 if len(sites) < count // 2 else .2) for s in sites) and len(_clip(poly - q, q * 0 + [1, 0], 0)) \
                and np.linalg.norm(q) < R * .85:
            sites.append(q)
    cells = []
    for i, s in enumerate(sites):
        c = poly
        for j, o in enumerate(sites):
            if j != i and len(c):
                n = (o - s) / np.linalg.norm(o - s)
                joint = (.02 + .10 * _rng(int(R * 10), min(i, j), max(i, j)).random() ** 2) * min(1.6, .5 + R / 12)
                c = _clip(c, n, n @ (o + s) / 2 - joint)
        c = _tidy(c, .12 + .015 * R) if len(c) else c
        if len(c) >= 3:
            q = c - c.mean(0)
            if np.linalg.norm(q, axis=1).min() > .09 * R ** .5:
                cells.append(c)
    # pieces that drifted off leave angular bites
    if len(cells) > 4:
        far = np.argsort([-np.linalg.norm(c.mean(0)) for c in cells])[:int(rng.integers(1, 3))]
        small = min(far, key=lambda i: len(cells[i])); cells = [c for i, c in enumerate(cells) if i != small]
    return cells


class _Floe:
    """Shape functions of one floe, shared by all of its levels."""

    def __init__(self, R, rng, seed, index):
        self.R, self.rng, self.seed, self.ox = R, rng, seed + 71 + 13 * index, rng.uniform(-60, 60, 2)
        self.cells = _cells(R, rng); n = len(self.cells)
        self.free = .13 + .055 * np.sqrt(R) + .08 * rng.random()
        self.offset = rng.uniform(-.28, .3, n) * self.free; self.tilt = rng.normal(0, .010 + .03 / R, (n, 2))
        self.ponds = R > 8.5 and rng.random() < .75
        self.wind = rng.uniform(0, 6.28)
        self.crest = []
        if R > 5:                                                   # ridges wander across the floe, broken off here and there
            for _ in range(1 + (R > 10) + (R > 18)):
                a = rng.uniform(0, 6.28); d = np.array([np.cos(a), np.sin(a)]); m = int(4 + R / 4)
                along = np.linspace(-.9, .9, m) + rng.uniform(-.05, .05, m); side = rng.uniform(-.4, .4) + np.cumsum(rng.normal(0, .16, m))
                self.crest.append((along[:, None] * d + (side - side.mean() * .5)[:, None] * [-d[1], d[0]]) * R * .8)
        self.crest_height = rng.uniform(.7, 1.1) * (.40 + .030 * R)

    def warp(self, q):
        """Fracture edges are jagged at every size; both sides of a joint move alike, so they still fit."""
        out = q.astype(np.float64)
        for size, amp, k in ((4.3, .42, 0), (1.3, .17, 1), (.45, .07, 2)):
            a = amp * min(1, self.R / 7)
            f, _, _ = facets(q[:, 0] / size + self.ox[0], q[:, 1] / size + self.ox[1], self.seed + k)
            s = perlin(q[:, 0] / size + self.ox[1], q[:, 1] / size + self.ox[0], self.seed + k + 5)
            g = perlin(q[:, 0] / size - self.ox[1], q[:, 1] / size + self.ox[0], self.seed + k + 9)
            out += a * np.stack([.35 * f + .8 * s, .8 * g - .35 * f], 1)
        return out

    def ridge(self, q):
        """0 to 1 near the crest of a pressure ridge."""
        far = np.full(len(q), np.inf)
        for path in self.crest:
            for a, b in zip(path[:-1], path[1:]):
                t = np.clip(((q - a) @ (b - a)) / max((b - a) @ (b - a), 1e-9), 0, 1)
                x, z = (q - a - t[:, None] * (b - a)).T; np.minimum(far, x * x + z * z, out=far)
        return np.exp(-(np.sqrt(far) / (.5 + .045 * self.R)) ** 2) * np.clip(.65 + .8 * perlin(q[:, 0] / 3.1 + self.ox[0], q[:, 1] / 3.1, self.seed + 20), .1, 1)

    def pond(self, q):
        if not self.ponds:
            return np.zeros(len(q))
        n = perlin(q[:, 0] / (.42 * self.R) + self.ox[1], q[:, 1] / (.30 * self.R) + self.ox[0], self.seed + 21)
        n = n + .18 * perlin(q[:, 0] / 1.4 + 3, q[:, 1] / 1.4, self.seed + 22)
        return smoothstep(.40, .52, n) * (1 - smoothstep(.1, .3, self.ridge(q)))

    def drift(self, q):
        """Snow lies in long tongues along the wind and in the lee of ridges."""
        c, s = np.cos(self.wind), np.sin(self.wind); u, v = q[:, 0] * c + q[:, 1] * s, q[:, 1] * c - q[:, 0] * s
        t = perlin(u / 5.5 + self.ox[0], v / 1.9 + self.ox[1] + .35 * perlin(u / 3, v / 3, self.seed + 24), self.seed + 23)
        lee = self.ridge(q - np.array([c, s]) * (.9 + .05 * self.R))
        return smoothstep(-.25, .75, t) * .16 + .5 * self.crest_height * .55 * lee

    def outline(self, n):
        """Reach of the plates in n directions."""
        a = -np.arange(n) * 2 * np.pi / n; d = np.stack([np.cos(a), np.sin(a)], 1); r = np.full(n, .2 * self.R)
        for poly in self.cells:
            p = np.concatenate([p0 + (p1 - p0) * (np.arange(24) / 24)[:, None] for p0, p1 in zip(poly, np.roll(poly, -1, 0))])
            p = self.warp(p); q = np.roll(p, -1, 0); e = q - p
            det = d[:, :1] * e[None, :, 1] - d[:, 1:] * e[None, :, 0]
            det = np.where(np.abs(det) < 1e-9, 1e-9, det)
            t = (p[None, :, 0] * e[None, :, 1] - p[None, :, 1] * e[None, :, 0]) / det
            s = (p[None, :, 0] * d[:, 1:] - p[None, :, 1] * d[:, :1]) / det
            r = np.maximum(r, np.where((t > 0) & (s >= 0) & (s <= 1), t, 0).max(1))
        return d, r

    def carried(self, q):
        """Whether a plate lies under this point; over a joint or a bite a block would hang in the air."""
        for c in self.cells:
            e = np.roll(c, -1, 0) - c; d = q - c; s = (e[:, 0] * d[:, 1] - e[:, 1] * d[:, 0]) / np.linalg.norm(e, axis=1)
            if (s > .22).all() or (s < -.22).all():
                return True
        return False

    def rubble(self):
        """Blocks of the pressure ridges and a few along the edge, largest first."""
        rng, out = _rng(self.seed, 1), []; d, reach = self.outline(64)
        for path in self.crest:
            for a, b in zip(path[:-1], path[1:]):
                L = np.linalg.norm(b - a)
                for _ in range(int(L * 3.6)):
                    q = a + (b - a) * rng.random() + rng.normal(0, .30 + .022 * self.R, 2); r = self.ridge(q[None])[0]
                    if r > .2 and np.hypot(*q) < reach[int(round(-np.arctan2(q[1], q[0]) / (2 * np.pi) * 64)) % 64] - .3 and self.carried(q):
                        size = (.22 + .55 * rng.random() ** 2) * (.75 + .02 * self.R) * (.6 + .5 * r)
                        y = self.free + self.crest_height * r * rng.uniform(.15, .6) + .12 * size    # the lowest stand in the mound, others lean on them
                        out.append((size, _chunk(rng, [q[0], y, q[1]], size, size * rng.uniform(.3, .55), rng.uniform(.1, 1.2), rng.uniform(.25, .75), rng.uniform(0, .75))))
        for _ in range(int(3 + self.R * 1.1)):
            i = int(rng.integers(64)); size = rng.uniform(.18, .5) * min(1, self.R / 6); q = d[i] * (reach[i] - rng.uniform(0, 1.2) * min(1, self.R / 6))
            if not self.carried(q):
                continue
            out.append((size, _chunk(rng, [q[0], self.free * rng.uniform(.7, 1.15) + size * .15, q[1]], size, size * .5, rng.uniform(0, .5), rng.uniform(.3, .6), rng.uniform(.1, .7))))
        return [c for _, c in sorted(out, key=lambda c: -c[0])]


# --- rafts of brash ------------------------------------------------------------------------------------------------

def _raft(R, rng):
    """Loose brash and slush cakes gathered by wind: an elongated patch that thins out, largest piece first."""
    pieces, at = [], np.zeros((0, 3)); squash = rng.uniform(.36, .5); ox = rng.uniform(0, 90)
    for size in np.sort(np.clip(.24 * rng.random(int(30 + 17 * R)) ** -.66, .22, 2.6))[::-1]:
        for _ in range(40):
            r = min(abs(rng.normal()) * .42, 1) * (R - size); a = rng.uniform(0, 6.28); q = np.array([r * np.cos(a), r * np.sin(a) * squash])
            if perlin(q[0] / 3.7 + ox, q[1] / 2.3, 5) < rng.uniform(-.45, .15):
                continue                                             # clots and gaps, thinning outwards, never an even disc
            if not len(at) or (np.hypot(at[:, 0] - q[0], at[:, 1] - q[1]) > (at[:, 2] + size) * .80).all():
                break
        else:
            continue
        at = np.vstack([at, [*q, size]]); cake = rng.random() < .55
        thick = size * (rng.uniform(.28, .45) if cake else rng.uniform(.6, .95))
        pieces.append(_chunk(rng, [q[0], thick * rng.uniform(-.30, -.12), q[1]], size, thick, rng.uniform(0, .10 if cake else .5), rng.uniform(.3, .75), rng.uniform(.45, .85) if cake else .1))
    return pieces


# --- asset ---------------------------------------------------------------------------------------------------------

def _footprint(p):
    """Reach in BINS directions, on the safe side: each covers its neighbours too. Ring vertices lie on the borders of the bins, hence the nudge."""
    r = np.zeros(BINS); q = np.floor(np.arctan2(p[:, 2], p[:, 0]) / (2 * np.pi) * BINS + .5 + 1e-6).astype(int) % BINS
    np.maximum.at(r, q, np.hypot(p[:, 0], p[:, 2])); return np.maximum(r, np.maximum(np.roll(r, 1), np.roll(r, -1)))


def _part(index, seed, detail):
    """(name, kind, material, [(p, c, tri) per level]) of one part. Existing indices keep their meaning."""
    rng, full = _rng(seed, index), detail > 1; i = index
    if i < len(FLOE_RADII):
        R = FLOE_RADII[i]; f = _Floe(R, rng, seed, i)
        shells = Solid(f, f.rubble(), seed + 13 * i).levels(max(.05, R / 75) if full else R / 14, (.012 + .0006 * R, .05 + .003 * R, .12 + .01 * R))
        k = R / np.hypot(shells[0][0][:, 0], shells[0][0][:, 2]).max()
        return f"floe_{index:02d}", "floe", "af-sea-ice", [(p * [k, 1, k], c, t, n) for p, n, c, t in shells]
    i -= len(FLOE_RADII)
    for name, group in (("brash", BRASH_RADII), ("iceberg", BERGS), ("growler", GROWLERS), ("raft", RAFT_RADII), ("iceberg", MORE_BERGS)):
        if i < len(group):
            break
        i -= len(group)
    if name != "raft":
        kind, R = {"brash": lambda q: (("blocky", "wedge")[i % 2], q), "growler": lambda q: q, "iceberg": lambda q: (q, KINDS[q][0])}[name](group[i])
        step = R / ({"brash": 15, "growler": 32, "iceberg": 46}[name] if full else 9); tolerance = tuple(max(.014, R * k) for k in ((.012, .05, .12) if name == "brash" else (.0016, .013, .045)))
        shells = berg(kind, seed + 61 * index, step, tolerance, R); material = "af-sea-ice" if name == "brash" else "af-glacial-ice"
        return f"{name}_{index:02d}", name, material, [(p, c, tri, n) for p, n, c, tri in shells]
    R = RAFT_RADII[i]; pieces = _raft(R, rng)
    return f"raft_{index:02d}", "raft", "af-sea-ice", [_merge(pieces[:int(np.ceil(len(pieces) * s))]) for s in (1, .6, .28)]


PARTS = sum(map(len, (FLOE_RADII, BRASH_RADII, BERGS, GROWLERS, RAFT_RADII, MORE_BERGS)))


def build_seaice(profile, seed=SEED, tile=1.0, workers=None):
    """All parts: list of per-level mesh lists and a metadata table."""
    levels, table = [[], [], []], []
    def make(index):
        part, kind, material, shells = _part(index, seed, profile.floe_detail); fine = shells[0][0].astype(F)
        return part, kind, material, shells, [0.0] + [round(farthest(fine, s[0].astype(F)[s[2]]), 4) for s in shells[1:]]
    for part, kind, material, shells, errs in spread(make, range(PARTS), workers):
        for k, (p, c, tri, *normals) in enumerate(shells):
            p = p.astype(F)
            uv = np.stack([p[:, 0] + .6 * p[:, 1], p[:, 2] - .6 * p[:, 1]], 1) / tile
            levels[k].append(Mesh(p, unit(normals[0]) if normals else vertex_normals(p, tri), uv, tri, material, (np.clip(c, 0, 1) * 255 + .5).astype(np.uint8),
                                  f"{ASSET}/{part}/lod{k}", {"geometricErrorMetres": errs[k]}))
        p = shells[0][0].astype(F).astype(np.float64)               # the stored positions; the last bits of a double differ from run to run
        table.append({"part": part, "kind": kind, "radiusMetres": float(np.hypot(p[:, 0], p[:, 2]).max()),
                      "freeboardMetres": round(float(p[:, 1].max()), 3), "keelMetres": round(float(-p[:, 1].min()), 3),
                      "outlineMetres": [round(float(v), 2) for v in _footprint(p)], "geometricErrorMetres": errs,
                      "triangles": [len(levels[k][-1].indices) for k in range(3)], "bounds": levels[0][-1].bounds})
    return levels, table


def concentration(terrain, x, z, seed=SEED):
    """(floes, brash) between 0 and 1: patches, long streaks along the fjord, shores and the melange at the front."""
    off = x - centreline(z)
    bend = 130 * perlin(z / 610, off / 480, seed + 81)
    patch = smoothstep(.0, .42, perlin((off + bend) / 230, z / 520, seed + 82) + .35 * perlin(x / 85, z / 130, seed + 83))
    line = np.abs(perlin((off + bend) / 190 + 11, z / 1500, seed + 84))
    streak = smoothstep(.13, .03, line) * smoothstep(-.25, .3, perlin(x / 150, z / 260, seed + 85))
    shore = smoothstep(-75, -20, terrain.height_at(x, z)) * smoothstep(-.1, .45, perlin(x / 130, z / 210, seed + 86))
    front = smoothstep(-5700, -6700, z) * (.55 + .45 * smoothstep(-.3, .3, perlin(x / 110, z / 90, seed + 87)))
    return np.clip(patch + .30 * streak + .4 * shore + .7 * front, 0, 1), np.clip(.45 * patch + streak + .7 * shore + front, 0, 1)


class _Water:
    """Occupancy grid of the fjord at 0.75 m, so that ice of any outline packs tightly without touching."""
    CELL, X, Z = .75, -1300.0, TERMINUS_Z + 60

    def __init__(self):
        self.taken = np.zeros((int((1000 - self.Z) / self.CELL), int(2400 / self.CELL)), bool)

    def put(self, outline, r, x, z, yaw, scale):
        """Claim the outline if it is free, with a margin of about half a metre."""
        n = int(r / self.CELL) + 2; ix, iz = int((x - self.X) / self.CELL), int((z - self.Z) / self.CELL)
        if iz < n or ix < n or iz + n >= self.taken.shape[0] or ix + n >= self.taken.shape[1]:
            return False
        area = self.taken[iz - n:iz + n + 1, ix - n:ix + n + 1]
        gx = (np.arange(ix - n, ix + n + 1) + .5) * self.CELL + self.X - x; gz = (np.arange(iz - n, iz + n + 1) + .5) * self.CELL + self.Z - z
        gx, gz = np.meshgrid(gx, gz)
        # a yaw about +Y turns (x, z) by -yaw, seen as an angle from x to z
        a = (np.arctan2(gz, gx) + yaw) / (2 * np.pi) * BINS
        mine = np.hypot(gx, gz) < outline[np.floor(a + .5).astype(int) % BINS] * scale + .55
        if (area & mine).any():
            return False
        area |= mine; return True


def place_floes(terrain, table, seed=SEED, count=(1500, 2400)):
    """Deterministic placements without overlaps that keep the boat channel open; ``count`` is floes, then brash."""
    rng, water, out = _rng(seed, 900), _Water(), []
    index = {t["part"]: t for t in table}; outlines = {t["part"]: np.array(t["outlineMetres"]) for t in table}

    def put(part, x, z, yaw, scale):
        t = index[part]; r = t["radiusMetres"] * scale; around = np.arange(8) * np.pi / 4
        clear = all(abs(x + dx - centreline(z + dz)) > CHANNEL_HALF_WIDTH + (0 if dz else r) for dx, dz in ((0, 0), (0, r), (0, -r)))
        if abs(x - centreline(z)) <= CHANNEL_HALF_WIDTH + r + .1 or not clear:
            return False
        (x0, z0), (x1, z1) = SIGHT
        if t["kind"] in ("iceberg", "growler") and z1 < z < z0 and abs(x - x0 - (x1 - x0) * (z - z0) / (z1 - z0)) < r + 2:
            return False
        ground = np.max(terrain.height_at(x + np.cos(around) * r, z + np.sin(around) * r))
        need = t["keelMetres"] * scale + 4 if t["kind"] in ("iceberg", "growler") else 3
        if ground > -need or not water.put(outlines[part], r, x, z, yaw, scale):
            return False
        out.append({"part": part, "x": round(float(x), 3), "z": round(float(z), 3), "yawRadians": round(float(yaw % (2 * np.pi)), 5), "scale": round(float(scale), 4)})
        return True
    for part, z, off, yaw, scale in SITES:
        put(part, float(centreline(z)) + off, z, np.radians(yaw), scale)
    bergs = [(p["x"], p["z"], index[p["part"]]["radiusMetres"] * p["scale"]) for p in out]
    parts = lambda kind: [t["part"] for t in table if t["kind"] == kind]
    # (parts, share of its count, field of concentration, sharpness)
    floes, rafts, small = parts("floe"), parts("raft"), parts("brash")
    stages = [(floes[7:], .08 * count[0], 0, 3.0), (rafts[2:], .13 * count[1], 1, 2.5), (floes[4:7], .22 * count[0], 0, 2.5),
              (parts("growler"), .05 * count[1], 1, 2), (floes[:4], .70 * count[0], 0, 2.0), (rafts[:2], .22 * count[1], 1, 2.0), (small, .60 * count[1], 1, 1.5)]
    for names, want, field, sharp in stages:
        got = 0; big = [(p["x"], p["z"], index[p["part"]]["radiusMetres"] * p["scale"]) for p in out if p["part"] in floes[4:]]
        heaps = [(p["x"], p["z"], index[p["part"]]["radiusMetres"] * p["scale"]) for p in out if p["part"] in rafts[2:]]
        for _ in range(60):
            m = 1500; z = np.where(rng.random(m) < .5, rng.uniform(-2600, 760, m), rng.uniform(TERMINUS_Z + 110, -2600, m))
            x = centreline(z) + rng.uniform(-700, 700, m); yaw = rng.uniform(0, 2 * np.pi, m); pick, size = rng.random(m), rng.random(m)
            if names[0].startswith("growler") or names is small:   # some breaks off bergs and drifts away from them
                k = np.flatnonzero(rng.random(m) < (.5 if names[0].startswith("growler") else .14)); b = np.array(bergs)[rng.integers(0, len(bergs), len(k))] if bergs else np.zeros((0, 3))
                if len(b):
                    d = b[:, 2] * (1.1 + 5 * rng.random(len(k)) ** 2.5); a = rng.normal(1.9, 1.3, len(k)); x[k], z[k] = b[:, 0] + d * np.cos(a), b[:, 1] + d * np.sin(a); pick[k] = 0
            if (names == floes[:4] or names is small) and big:                        # broken off the large ones and still beside them
                k = np.flatnonzero((rng.random(m) < .6) & (pick > 0)); b = np.array(big)[rng.integers(0, len(big), len(k))]
                d = b[:, 2] * (1 + 1.1 * rng.random(len(k)) ** 2) + (1.5 if names is small else 5); a = rng.uniform(0, 6.28, len(k)); x[k], z[k] = b[:, 0] + d * np.cos(a), b[:, 1] + d * np.sin(a)
            elif names == rafts[:2] and heaps:                      # streaks grow from the thick ends
                k = np.flatnonzero(rng.random(m) < .7); b = np.array(heaps)[rng.integers(0, len(heaps), len(k))]
                d = rng.uniform(.8, 3.2, len(k)) * b[:, 2]; a = np.pi / 2 + np.pi * rng.integers(0, 2, len(k)) + rng.normal(0, .45, len(k)); x[k], z[k] = b[:, 0] + d * np.cos(a), b[:, 1] + d * np.sin(a)
            chance = concentration(terrain, x, z, seed)[field] ** sharp
            if names[0].startswith("raft"):                        # streaks lie along the fjord
                yaw = np.pi / 2 - np.arctan2(centreline(z + 20) - centreline(z - 20), 40) + rng.normal(0, .5, m)
            for k in np.flatnonzero((pick < chance + (0 if names[0].startswith("raft") else .008)) & (np.abs(x - centreline(z)) > CHANNEL_HALF_WIDTH)):
                if got >= want:
                    break
                got += put(names[min(int(size[k] ** 1.25 * len(names)), len(names) - 1)], x[k], z[k], yaw[k], .75 + .6 * float(rng.random()))
            if got >= want:
                break
    return out
