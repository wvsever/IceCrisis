"""Drift ice (AF-SEAICE-001): fractured floes, brash, rafts of brash and icebergs, closed solids at Y = 0.

A floe is not one lathe-turned slab but what a real one is: angular plates frozen into a thinner sheet, pressure
ridges of tilted blocks along the joints and plates rafted over each other.  Every plate, block and sheet is a closed
shell of its own, so their union needs no booleans.  Bergs and brash are single shells cut by fracture planes.
"""
import numpy as np
from .fields import F, facets, perlin, smoothstep
from .lod import surface_distance
from .mesh import Mesh, signed_volume, vertex_normals
from .terrain import centreline, SEED, TERMINUS_Z

ASSET = "AF-SEAICE-001"
FLOE_RADII = (3.2, 4.6, 6.0, 7.5, 9.0, 11.0, 13.5, 16.0, 19.5, 24.0)
BRASH_RADII = (.7, 1.0, 1.35, 1.8)
BERGS = ("tabular", "pinnacled", "tilted")
GROWLER_RADII = (9.5, 5.0, 3.0, 1.9)
RAFT_RADII = (5.0, 7.5, 10.0, 13.0)
CHANNEL_HALF_WIDTH = 85.0
# Horns of the pinnacled berg in units of its size: foot (x, z), top (x, z), height, half width at sea level, sides.
PINNACLES = ((-.16, -.02, -.30, .04, 1.0, .56, 7), (.16, -.08, .12, -.14, .74, .44, 6), (.42, -.02, .46, .06, .47, .36, 6),
             (-.52, .10, -.60, .16, .42, .32, 6), (.08, .30, .16, .38, .34, .36, 5))
WATER_SHARE = .87                 # of an iceberg's volume: ice 0.90, less for bubbles and crevasses
BINS = 48                         # directions of a part's published outline
# Large ice by hand: (part, z, metres right of the centreline, yaw in degrees, scale). Off the line from the boat camera
# to the glacier front; those that a layout needs the room of are dropped by its keep-out circles.
SITES = (
    ("iceberg_15", 190, 330, 310, 1.0), ("iceberg_15", -1000, -262, 343, 1.15), ("iceberg_14", -1290, 152, 62, 1.15),
    ("iceberg_16", -190, -315, 300, .8), ("iceberg_14", -2250, 236, 15, .8), ("iceberg_15", -3050, -300, 200, .8),
    ("iceberg_16", -3900, 235, 80, .9), ("iceberg_14", -4750, 215, 115, 1.1), ("iceberg_15", -5450, 250, 310, 1.1),
    ("iceberg_16", -5900, -230, 10, .8), ("iceberg_14", -6330, 235, 170, .75), ("iceberg_15", -6560, 330, 75, .7),
    ("growler_17", 60, 395, 40, 1.0), ("growler_17", -905, -222, 120, .8), ("growler_17", -1390, 200, 210, 1.1),
    ("growler_18", -775, -182, 70, 1.0), ("growler_18", -835, 150, 10, 1.2), ("growler_17", -2650, -240, 300, 1.2),
    ("growler_17", -4300, -190, 20, 1.2), ("growler_17", -5050, 160, 260, 1.0), ("growler_17", -6480, -210, 330, 1.1),
)


def _rng(seed, *key):
    return np.random.Generator(np.random.PCG64([int(seed) + 9000, *key]))


# --- closed shells -------------------------------------------------------------------------------------------------

def _lathe(rings, cols):
    """Closed shell from rings of equal length; the first and last ring are single points."""
    R, S = len(rings), len(rings[1])
    p = np.concatenate([rings[0][:1], *rings[1:-1], rings[-1][:1]]); c = np.concatenate([cols[0][:1], *cols[1:-1], cols[-1][:1]])
    i = np.arange(S); j = (i + 1) % S
    tri = [np.stack([np.zeros(S, int), 1 + i, 1 + j], 1)]
    for r in range(R - 3):
        a, b = 1 + r * S, 1 + (r + 1) * S
        tri += [np.stack([a + i, b + i, b + j], 1), np.stack([a + i, b + j, a + j], 1)]
    a, last = 1 + (R - 3) * S, 1 + (R - 2) * S
    tri.append(np.stack([np.full(S, last), a + j, a + i], 1))
    return p, c, np.concatenate(tri)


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
        best = np.zeros(len(q))
        for path in self.crest:
            for a, b in zip(path[:-1], path[1:]):
                t = np.clip(((q - a) @ (b - a)) / max((b - a) @ (b - a), 1e-9), 0, 1)
                best = np.maximum(best, np.exp(-(np.linalg.norm(q - a - t[:, None] * (b - a), axis=1) / (.5 + .045 * self.R)) ** 2))
        return best * np.clip(.65 + .8 * perlin(q[:, 0] / 3.1 + self.ox[0], q[:, 1] / 3.1, self.seed + 20), .1, 1)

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

    def plate(self, i, step, rings, lift=None):
        """One plate: snow-covered top, chipped lip, layered wall with a wave-cut notch, all as jagged as its joints."""
        poly = self.cells[i]; off, tilt = self.offset[i], self.tilt[i]
        c0 = poly.mean(0)
        if lift is not None:                                       # rafted: a broken copy lies on its neighbours
            poly, off, tilt = c0 + (poly - c0) * lift[0] + lift[1], off + lift[2], tilt + lift[3]; c0 = poly.mean(0)
        b = []
        for a, e in zip(poly, np.roll(poly, -1, 0)):
            m = max(1, int(round(np.linalg.norm(e - a) / step))); b.append(a + (e - a) * (np.arange(m) / m)[:, None])
        b = self.warp(np.concatenate(b))[::-1]; c = b.mean(0); ray = b - c; rad = np.linalg.norm(ray, axis=1)
        lip = np.minimum(.32, .3 * rad)
        base = -.32 if lift is None else -.05

        def at(inset, f=1.0):
            return c + ray * (f * (1 - inset / rad))[:, None]

        def height(q):
            h = self.free + off + (q - c0) @ tilt + .05 * perlin(q[:, 0] / 2.3 + self.ox[0], q[:, 1] / 2.3, self.seed + 25)
            h = h + self.drift(q) + .5 * self.crest_height * self.ridge(q)
            return h * (1 - .62 * self.pond(q)) if lift is None else h
        P, C = [], []

        def add(q, y, snow, ao, lum, wet=None):
            y = np.broadcast_to(y, (len(q),)); P.append(np.stack([q[:, 0], y, q[:, 1]], 1))
            w = smoothstep(.17, .02, y) if wet is None else wet
            C.append(np.stack(np.broadcast_arrays(snow, ao, w, lum), 1).astype(np.float64))
        for f in np.linspace(0, 1, rings + 1):
            q = at(lip, f); pond = self.pond(q) if lift is None else np.zeros(len(q))
            snow = np.clip(.42 + 3.4 * self.drift(q) + .25 * perlin(q[:, 0] / 1.7, q[:, 1] / 1.7 + self.ox[0], self.seed + 26), 0, 1)
            add(q, height(q), snow * (1 - pond), 1, .22 + .6 * pond, pond * .9)
        chip = .5 + .5 * perlin(b[:, 0] / .8, b[:, 1] / .8 + self.ox[1], self.seed + 27)
        h = height(b)
        add(at(lip * (.18 + .3 * chip)), h - .03 - .06 * chip, .5, .96, .3)
        wall = h - base
        add(at(-.02 - .05 * chip), base + wall * (.62 - .14 * chip), .12, .82, .45)
        add(at(.05 + .09 * chip), base + wall * .42, 0, .66, .55)      # waves undercut it here
        add(at(-.03 * chip), np.full(len(b), base), 0, .5, .7)
        add(at(0, .0), np.full(len(b), base - .02), 0, .5, .7)
        return _lathe(P, C)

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

    def sheet(self, n):
        """The thinner ice that holds the plates together; its foot reaches out under water."""
        d, r = self.outline(n); k = min(1, self.R / 6)
        x = d * 2.2; foot = k * (.5 + .55 * np.clip(perlin(x[:, 0] + self.ox[0], x[:, 1] + self.ox[1], self.seed + 30) + .5, 0, 1.3))
        smooth = np.minimum(r, (np.roll(r, 1) + np.roll(r, -1)) / 2)
        keel = self.free * 6.5
        P, C = [], []
        for rad, y, ao, lum in ((0 * r, .035, .6, .45), (.5 * r, .035, .6, .45), (np.maximum(smooth - .28, .4 * r), .03, .55, .6), (r + .06, -.12, .6, .75),
                                (r + foot, -.30 - .25 * foot, .6, .9), (r + .75 * foot, -.35 * keel - .3, .6, .9), (.72 * r, -.85 * keel, .5, .9), (0 * r, -keel, .5, .9)):
            P.append(np.stack(np.broadcast_arrays(d[:, 0] * rad, y, d[:, 1] * rad), 1))
            C.append(np.broadcast_to([0, ao, 1, lum], (n, 4)).astype(np.float64))
        return _lathe(P, C)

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

    def level(self, step, rings, segments, share):
        shells = [self.sheet(segments)]
        order = _rng(self.seed, 2); n = len(self.cells)
        for i in range(n):
            width = np.linalg.norm(self.cells[i] - self.cells[i].mean(0), axis=1).mean()
            shells.append(self.plate(i, step, max(1, int(round(rings * width / 4)))))
        for i in order.permutation(n)[:0 if self.R < 5 else 1 + (self.R > 12) + (self.R > 18)]:
            m = self.cells[i].mean(0); inward = -m / max(np.linalg.norm(m), .1)
            lift = (.7, inward * order.uniform(.25, .5) * np.linalg.norm(self.cells[i] - m, axis=1).mean(), self.free * order.uniform(.5, .8), order.normal(0, .035, 2))
            shells.append(self.plate(i, step, max(1, rings // 2), lift))
        blocks = self.rubble()
        return _merge(shells + blocks[:int(np.ceil(len(blocks) * share))])


# --- bergs, growlers and brash: one shell cut by planes ---------------------------------------------------------------

def _sphere(n):
    """Icosahedron split n times along each edge, with the coarser meshes that share its vertices."""
    g = (1 + 5 ** .5) / 2
    v = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)])
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    index, pts, levels = {}, [], []
    for m in (n, n // 2, n // 4):
        s, tri = n // m, []

        def at(a, b, c, i, j):
            w = np.zeros(12, int); w[a] += (m - i - j) * s; w[b] += i * s; w[c] += j * s; key = w.tobytes()
            if key not in index:
                index[key] = len(pts); pts.append(w @ v / n)
            return index[key]
        for a, b, c in f:
            for i in range(m):
                for j in range(m - i):
                    tri.append((at(a, b, c, i, j), at(a, b, c, i + 1, j), at(a, b, c, i, j + 1)))
                    if i + j < m - 1:
                        tri.append((at(a, b, c, i + 1, j), at(a, b, c, i + 1, j + 1), at(a, b, c, i, j + 1)))
        levels.append(np.array(tri))
    p = np.array(pts)
    return p / np.linalg.norm(p, axis=1)[:, None], levels


def _noise(p, size, seed):
    x, y, z = (p / size).T
    return .72 * (perlin(x + .43 * y, z - .31 * y, seed) + perlin(y + .27 * x + 7, x * .6 - z * .8, seed + 1))


def _planes(rng, k, radius, steep, squash=1.0, turn=0.0):
    """Side planes of a broken block: (normals, distances)."""
    a = (np.arange(k) + rng.uniform(-.36, .36, k)) * 2 * np.pi / k; y = rng.uniform(*steep, k)
    n = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1)
    d = radius * rng.uniform(.68, 1, k) * np.sqrt(np.cos(a - turn) ** 2 + (squash * np.sin(a - turn)) ** 2)
    return n, d


def _cut(u, bodies):
    """Radius along each direction of a union of convex bodies around the origin, and the plane that ends it."""
    best, which, base = np.zeros(len(u)), np.zeros(len(u), int), 0
    for n, d in bodies:
        q = (u @ n.T) / np.maximum(d, 1e-3); k = q.argmax(1); r = 1 / np.maximum(q.max(1), 1e-3)
        which = np.where(r > best, base + k, which); best = np.maximum(best, r); base += len(d)
    return best, which


def _chips(rng, body, u, count, depth, up=(-.2, .95)):
    """Fracture faces: planes that cut off corners."""
    p = u * _cut(u, [body])[0][:, None]; n, d = [], []
    for _ in range(count):
        y = rng.uniform(*up); a = rng.uniform(0, 6.28); q = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)])
        n.append(q); d.append((p @ q).max() * (1 - rng.uniform(*depth)))
    return np.concatenate([body[0], n]), np.concatenate([body[1], d])


def _turn(x, z):
    cx, sx, cz, sz = np.cos(x), np.sin(x), np.cos(z), np.sin(z)
    return np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])


def _berg(kind, size, rng, seed, n):
    """Positions, masks and nested levels of one iceberg, growler or brash lump."""
    s, levels = _sphere(n)
    # Three quarters of the vertices go above the centre, and more of them to the cliffs than to the top.
    y = np.where(s[:, 1] > -.5, (s[:, 1] + .5) / 1.5, (s[:, 1] + .5) * 2); flat = .55 if kind in ("tabular", "tilted") else .8
    h = np.sqrt(np.maximum(s[:, 0] ** 2 + s[:, 2] ** 2, 1e-18)); side = np.sqrt(np.maximum(1 - y * y, 0))
    u = np.stack([s[:, 0] / h * side, y * flat, s[:, 2] / h * side], 1); u /= np.linalg.norm(u, axis=1)[:, None]
    big = kind in BERGS; lines, troughs = [], None
    deep = np.array([[0, -1.0, 0]])
    frame = np.eye(3)
    if kind in ("tabular", "tilted"):
        tall = size * (.30 if kind == "tabular" else .40); turn = rng.uniform(0, 3)
        sides = _planes(rng, 9, size, (-.05, .16), .66, turn)
        top = np.array([[.03, 1, -.02]]) / np.linalg.norm([.03, 1, -.02])
        main = _chips(rng, (np.concatenate([sides[0], top, deep]), np.concatenate([sides[1], [tall], [size]])), u, 16, (.02, .10), (.05, .7))
        # one end has broken down to a lower step
        lower = _planes(rng, 8, size * 1.12, (.0, .3), .7, turn)
        step = (np.concatenate([lower[0], [[-.10, .99, .06]], deep]), np.concatenate([lower[1], [tall * .52], [size]]))
        bodies = [main, _chips(rng, step, u, 10, (.02, .12), (.1, .8))]
        troughs = rng.uniform(0, 3.14)
        if kind == "tilted":
            frame = _turn(rng.uniform(.17, .22), rng.uniform(-.16, -.10)); lines = [-.02 * size, .10 * size, .19 * size]
            bodies = [(b @ frame.T, d) for b, d in bodies]
    else:                                                           # growlers are melt-smoothed, brash is broken slab
        low = .42 if kind == "brash" else .62
        body = (np.concatenate([_planes(rng, 7, size, (-.15, .5), .75)[0], [[.12, .98, .1]], deep]), np.concatenate([_planes(rng, 7, size, (0, .1), .75)[1], [low * size], [size]]))
        bodies = [_chips(rng, body, u, 22, (.03, .24), (-.3, .95))]
    r, which = _cut(u, bodies); p = u * r[:, None]; p[:, 1] -= .06 * size if big else .1 * size
    detail = min(size / 26, 1.0)
    nrm = vertex_normals(p, levels[0]).astype(np.float64); steep = np.clip(1.25 - 1.4 * np.abs(nrm[:, 1]), 0, 1)
    grow = detail * (1.1 * _noise(p, 9 * detail + 1, seed + 40) + .5 * _noise(p, 3.4 * detail + .4, seed + 42))
    # flutes run down the cliffs, melt undercuts them at the water
    arc = np.arctan2(p[:, 2], p[:, 0]) * np.hypot(p[:, 0], p[:, 2])
    grow -= detail * steep * .75 * np.abs(perlin(arc / (4.2 * detail + .4), p[:, 1] / 40, seed + 44)) * (p[:, 1] > 0)
    notch, foot = min(.42 + .5 * detail, .11 * size), min(.35 + .75 * detail, .16 * size)    # small pieces are not undercut to a stem
    bite = np.exp(-((p[:, 1] - .25 * notch) / (.75 * notch)) ** 2) * np.clip(steep * 1.4, 0, 1)
    grow += -notch * 1.15 * bite + foot * np.exp(-((p[:, 1] + 1.9 * foot) / (1.3 * foot)) ** 2)
    old = np.zeros(len(p)); level_y = p @ frame[:, 1] + .5 * detail * _noise(p, 8, seed + 52)
    for y0 in lines:
        old = np.maximum(old, np.exp(-((level_y - y0) / (.55 * notch)) ** 2) * steep * (p[:, 1] > .8))
    old *= smoothstep(-.35, .45, _noise(p, 13 * detail + 1, seed + 54))          # falls and later breaks took parts of the old line
    grow -= .6 * notch * old
    p += nrm * grow[:, None]
    gap = np.zeros(len(p))
    if troughs is not None:                                        # healed crevasses cross the plateau
        across = p[:, 0] * np.cos(troughs) + p[:, 2] * np.sin(troughs) + 3 * _noise(p, 14, seed + 46)
        q = np.abs(across / 8.5 - np.round(across / 8.5)) * 8.5
        gap = smoothstep(1.5, .2, q) * (nrm[:, 1] > .75) * smoothstep(-.1, .4, perlin(across / 30 + 5, p[:, 2] / 25, seed + 47)); p[:, 1] -= 1.6 * detail * gap
    # deepen what is under water until it carries the rest
    under, below = p[:, 1] < -2 * foot, p[:, 1].copy(); lo, hi = .2, 9.0
    for _ in range(24):
        k = (lo + hi) / 2; p[:, 1] = np.where(under, -2 * foot + (below + 2 * foot) * k, below)
        lo, hi = (k, hi) if submerged(p, levels[0]) < WATER_SHARE else (lo, k)
    tri = levels[0]; nrm = vertex_normals(p, tri).astype(np.float64)
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); deg = np.bincount(e[:, 0], minlength=len(p))
    hollow = np.bincount(e[:, 0], ((p[e[:, 1]] - p[e[:, 0]]) * nrm[e[:, 0]]).sum(1) / np.linalg.norm(p[e[:, 1]] - p[e[:, 0]], axis=1), len(p)) / deg
    fresh = _rng(seed, 77).random(which.max() + 1)[which]
    c = np.zeros((len(p), 4)); snowy = 0 if kind == "growler" else 1
    c[:, 0] = snowy * np.clip(smoothstep(.55, .9, nrm[:, 1]) * (.86 if kind != "brash" else .7) + .25 * _noise(p, 6 * detail + .6, seed + 48), 0, 1) * (p[:, 1] > .1)
    c[:, 1] = np.clip(1 - 1.7 * np.maximum(hollow, 0) - .40 * bite - .2 * old - .45 * gap, .3, 1)
    c[:, 2] = smoothstep(.5 + .55 * detail, .1, p[:, 1])
    c[:, 3] = np.clip(np.where(fresh > .7, .62 + .3 * (fresh - .7) / .3, .42 + .14 * fresh) + .25 * bite + .12 * _noise(p, 7 * detail + .6, seed + 50), .4, 1)
    if kind != "brash" and not big:
        c[:, 3] = np.clip(c[:, 3] + .18, .4, 1)
    return p, c, levels


def _net(f, axes):
    """Closed surface of f > 0 on a grid by naive surface nets: a vertex per cell that the surface crosses."""
    inside = f > 0; v = np.zeros(tuple(n - 1 for n in f.shape) + (3,)); count = np.zeros(v.shape[:3])
    cell = tuple(slice(0, n) for n in v.shape[:3]); steps = []
    for ax in range(3):
        a, b = [slice(None)] * 3, [slice(None)] * 3; a[ax], b[ax] = slice(0, -1), slice(1, None)
        cross = inside[tuple(a)] != inside[tuple(b)]; fa, fb = f[tuple(a)], f[tuple(b)]
        at = np.where(cross, fa / np.where(cross, fa - fb, 1), 0); steps.append((cross, inside[tuple(a)]))
        o, q = [k for k in range(3) if k != ax]
        for i in (0, 1):
            for j in (0, 1):                                       # the four edges of a cell along this axis
                s = [slice(None)] * 3; s[o], s[q] = slice(i, i + v.shape[o]), slice(j, j + v.shape[q]); c = cross[tuple(s)]
                count += c; v[..., ax] += at[tuple(s)]; v[..., o] += i * c; v[..., q] += j * c
    used = count > 0; index = np.full(count.shape, -1); index[used] = np.arange(used.sum())
    p = v[used] / count[used][:, None] + np.argwhere(used)
    tri = []
    for ax, (cross, first) in enumerate(steps):
        o, q = [k for k in range(3) if k != ax]; e = np.argwhere(cross); e = e[(e[:, o] > 0) & (e[:, q] > 0)]
        corner = lambda i, j: index[tuple((e - np.eye(3, dtype=int)[o] * i - np.eye(3, dtype=int)[q] * j).T)]
        a, b, c, d = corner(1, 1), corner(0, 1), corner(0, 0), corner(1, 0); flip = first[tuple(e.T)] == (ax == 1)
        b, d = np.where(flip, d, b), np.where(flip, b, d)
        short = np.linalg.norm(p[a] - p[c], axis=1) <= np.linalg.norm(p[b] - p[d], axis=1); s = short[:, None]
        tri += [np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))]
    return np.stack([np.interp(p[:, k], np.arange(len(axes[k])), axes[k]) for k in range(3)], 1), np.concatenate(tri)


def _pinnacled(size, rng, seed, h):
    """Weathered berg of several horns, carved from a distance field so that gullies, ribs and ledges can be any shape.

    A crooked crest steps down from one tall horn; melt has cut runnels down the walls, falls left flat breaks, and
    former waterlines cross it at a tilt because it has rolled since.
    """
    wide = _planes(rng, 11, .84 * size, (-.16, .08), .74, .2); horns = []
    for x, z, tx, tz, tall, half, k in PINNACLES:
        a = (np.arange(k) + rng.uniform(-.34, .34, k)) * 2 * np.pi / k + rng.uniform(0, 1); w = half * rng.uniform(.55, 1.15, k) * (1 + .35 * np.cos(a) ** 2)
        axis = np.array([tx - x, tall, tz - z]); tip = rng.uniform(-.06, .05, k)              # planes from the foot to a blunt, broken top
        out = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); foot = np.array([x, 0, z]) + out * w[:, None]; top = np.array([x, 0, z]) + axis + out * (w * tip)[:, None]
        n = np.cross(top - foot, np.stack([-np.sin(a), 0 * a, np.cos(a)], 1)); n /= np.linalg.norm(n, axis=1)[:, None]; n *= np.sign((n * out).sum(1))[:, None]
        y = rng.uniform(.3, .8, 3); b = rng.uniform(0, 6.28, 3); m = np.stack([np.cos(b) * np.sqrt(1 - y * y), y, np.sin(b) * np.sqrt(1 - y * y)], 1)
        d = m @ (np.array([x, 0, z]) + axis * rng.uniform(.90, 1.0)); cap = np.array([[rng.uniform(-.5, .5), 1, rng.uniform(-.5, .5)]]); cap /= np.linalg.norm(cap)
        horns.append((np.concatenate([n, m, cap]), np.concatenate([(n * foot).sum(1), d + .03, cap @ (np.array([x, 0, z]) + 1.02 * axis)]) * size))
    ramp = np.array([.26, .95, .20]); ramp /= np.linalg.norm(ramp); frame = _turn(.13, -.11)[:, 1]
    detail = size / 26

    def field(p):
        side = np.min(wide[1] - p @ wide[0].T, axis=1); base = np.minimum(np.minimum(side, .15 * size - p @ ramp), p[:, 1] + 1.15 * size)
        f = base
        for n, d in horns:
            g = np.minimum(np.min(d - p @ n.T, axis=1), side + .8); s = np.clip(.5 + (g - f) / 1.8, 0, 1); f = f + (g - f) * s + .45 * s * (1 - s)
        x, y, z = p.T; dry = smoothstep(-.5, 2.5, y)
        f = f + detail * (1.0 * _noise(p, 9, seed + 40) + .32 * _noise(p, 3.1, seed + 42) + .14 * _noise(p, 1.35, seed + 43))
        # runnels: channels that follow the fall line, wide and narrow, wandering a little
        wx, wz = x + .10 * y + 1.6 * _noise(p, 9, seed + 44), z - .07 * y + 1.6 * _noise(p, 9, seed + 45)
        deep = np.abs(perlin(wx / 5.2, wz / 5.2 + y / 55, seed + 46)); fine = np.abs(perlin(wx / 1.9 + y / 40, wz / 1.9, seed + 47))
        f = f - dry * detail * (1.9 * np.clip(1 - 3.2 * deep, 0, 1) ** 1.5 + .55 * np.clip(1 - 2.6 * fine, 0, 1)) * smoothstep(1.05 * size, .7 * size, y)
        block, lean, _ = facets((x * .8 - z * .6) / 6 + y / 14, y / 7 + (x * .6 + z * .8) / 8, seed + 48)
        f = f + dry * detail * (.65 * block + .8 * lean)
        level = p @ frame + .5 * _noise(p, 9, seed + 52); kept = smoothstep(-.45, .35, _noise(p, 14, seed + 54))
        for y0, depth in ((.115 * size, .9), (.20 * size, .7), (.255 * size, .45)):
            f = f - kept * dry * depth * (np.exp(-((level - y0) / .55) ** 2) + .45 * smoothstep(0, .8, level - y0))
        return f - 1.0 * np.exp(-((y - .25) / .75) ** 2) + 1.0 * np.exp(-((y + 2.0) / 1.4) ** 2)
    shells = []
    for step in (h, 2 * h, 4 * h):
        half = 1.4 * size; x = np.arange(-half, half + step, step)
        y = np.concatenate([np.linspace(-1.3 * size, -4, int(np.ceil(1.3 * size / (5 * step))) + 1)[:-1], np.arange(-4, 1.25 * size + step, step)])
        grid = np.stack(np.meshgrid(x, y, x, indexing="ij"), -1); f = field(grid.reshape(-1, 3)).reshape(grid.shape[:3])
        for ax in range(3):                                        # melt leaves no needles thinner than a cell
            f = .7 * f + .15 * (np.roll(f, 1, ax) + np.roll(f, -1, ax))
        f[np.abs(f) < 1e-3 * step] = 1e-3 * step; edge = np.ones(f.shape, bool); edge[1:-1, 1:-1, 1:-1] = False; f[edge] = -step
        body = np.zeros(f.shape, bool); body[len(x) // 2, int(np.searchsorted(y, -3)), len(x) // 2] = True; count = 0
        while count != (count := body.sum()):                      # keep what hangs together with the core
            for ax in range(3):
                body |= np.roll(body, 1, ax) | np.roll(body, -1, ax); body &= f > 0
        f = np.where(body, f, -np.abs(f))
        for _ in range(40):                                        # two sheets may meet in one cell: open such pinches
            p, tri = _net(f, (x, y, x)); e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
            pair, times = np.unique(e, axis=0, return_counts=True); bad = p[np.unique(pair[times > 2])]
            if not len(bad):
                break
            i = [np.clip(np.searchsorted(a, bad[:, k]), 1, len(a) - 2) for k, a in enumerate((x, y, x))]
            for a in (-1, 0):
                for b in (-1, 0):
                    for c in (-1, 0):
                        at = (i[0] + a, i[1] + b, i[2] + c); f[at] = np.maximum(f[at], .25 * step)
        shells.append((p, tri))
    lo, hi = .1, 9.0; deepen = lambda p, k: np.stack([p[:, 0], np.where(p[:, 1] < -3, -3 + (p[:, 1] + 3) * k, p[:, 1]), p[:, 2]], 1)
    for _ in range(24):
        k = (lo + hi) / 2; lo, hi = (k, hi) if submerged(deepen(shells[0][0], k), shells[0][1]) < WATER_SHARE else (lo, k)
    out = []
    for p, tri in shells:
        p = deepen(p, k); nrm = vertex_normals(p, tri).astype(np.float64); level = p @ frame; c = np.zeros((len(p), 4))
        # open to the sky or in a gully: the field a few metres out along the normal
        cleft = np.mean([np.clip(field(p + nrm * r) / r + 1, 0, 1) for r in (1.2, 3.0)], axis=0)
        c[:, 0] = np.clip(smoothstep(.62, .92, nrm[:, 1]) * .95 + .25 * _noise(p, 5, seed + 60) - .1, 0, 1) * (p[:, 1] > .8)
        c[:, 1] = np.clip(1.05 - .75 * cleft, .42, 1); c[:, 2] = smoothstep(1.3, .2, p[:, 1])
        c[:, 3] = np.clip(.44 + .32 * smoothstep(.15, .5, _noise(p, 11, seed + 61)) + .30 * cleft + .12 * _noise(p, 2.6, seed + 62), .4, .95)
        out.append((p, c, tri))
    return out


def submerged(p, tri):
    """Share of a closed solid's volume below Y = 0."""
    dry = p.copy(); dry[:, 1] = np.maximum(dry[:, 1], 0)
    return 1 - signed_volume(dry, tri) / signed_volume(p, tri)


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

def _error(p, tri_points):
    """Largest exact distance from LOD0 vertices to the coarser surface."""
    corners = np.unique(tri_points.reshape(-1, 3), axis=0); near = np.empty(len(p))
    for i in range(0, len(p), 512):
        q = p[i:i + 512]; near[i:i + 512] = np.sqrt(((q[:, None] - corners[None]) ** 2).sum(-1).min(1))
    top = np.argsort(-near, kind="stable")[:64]
    e = float(surface_distance(p[top], tri_points, near[top], 4.0).max()); k = near > e
    return max(e, float(surface_distance(p[k], tri_points, near[k], 4.0).max())) if k.any() else e


def _footprint(p):
    """Reach in BINS directions, on the safe side: each covers its neighbours too. Ring vertices lie on the borders of the bins, hence the nudge."""
    r = np.zeros(BINS); q = np.floor(np.arctan2(p[:, 2], p[:, 0]) / (2 * np.pi) * BINS + .5 + 1e-6).astype(int) % BINS
    np.maximum.at(r, q, np.hypot(p[:, 0], p[:, 2])); return np.maximum(r, np.maximum(np.roll(r, 1), np.roll(r, -1)))


def _part(index, seed, detail):
    """(name, kind, material, [(p, c, tri) per level]) of one part. Existing indices keep their meaning."""
    rng, full = _rng(seed, index), detail > 1; i = index
    if i < len(FLOE_RADII):
        R = FLOE_RADII[i]; f = _Floe(R, rng, seed, i)
        fine = (.34 + .012 * R, 7, 128) if full else (1.6, 2, 24)
        steps = ((*fine, 1.0), (fine[0] * 2.6, 3 if full else 1, 48 if full else 16, .6), (fine[0] * 9, 1, 16 if full else 10, .12))
        shells = [f.level(*s) for s in steps]; k = R / np.hypot(shells[0][0][:, 0], shells[0][0][:, 2]).max()
        return f"floe_{index:02d}", "floe", "af-sea-ice", [(p * [k, 1, k], c, t) for p, c, t in shells]
    i -= len(FLOE_RADII)
    if i < len(BRASH_RADII) + len(BERGS) + len(GROWLER_RADII):
        if i < len(BRASH_RADII):
            kind, name, R, n, material = "brash", "brash", BRASH_RADII[i], 8, "af-sea-ice"
        elif i < len(BRASH_RADII) + len(BERGS):
            kind = BERGS[i - len(BRASH_RADII)]; name, R, n, material = "iceberg", {"tabular": 29.0, "pinnacled": 23.0, "tilted": 25.0}[kind], 40, "af-glacial-ice"
        else:
            kind, name, R, material = "growler", "growler", GROWLER_RADII[i - len(BRASH_RADII) - len(BERGS)], "af-glacial-ice"; n = 24 if R > 6 else 16
        if kind == "pinnacled":
            out = _pinnacled(R, rng, seed + 61 * index, .5 if full else 1.2); k = R / np.hypot(out[0][0][:, 0], out[0][0][:, 2]).max()
            return f"{name}_{index:02d}", name, material, [(p * [k, 1, k], c, tri) for p, c, tri in out]
        p, c, levels = _berg(kind, R, rng, seed + 61 * index, n if full else 8)
        k = R / np.hypot(p[:, 0], p[:, 2]).max(); out = []
        for tri in levels:
            used, inv = np.unique(tri, return_inverse=True); out.append((p[used] * k, c[used], inv.reshape(-1, 3)))
        return f"{name}_{index:02d}", name, material, out
    i -= len(BRASH_RADII) + len(BERGS) + len(GROWLER_RADII); R = RAFT_RADII[i]; pieces = _raft(R, rng)
    return f"raft_{index:02d}", "raft", "af-sea-ice", [_merge(pieces[:int(np.ceil(len(pieces) * s))]) for s in (1, .6, .28)]


PARTS = len(FLOE_RADII) + len(BRASH_RADII) + len(BERGS) + len(GROWLER_RADII) + len(RAFT_RADII)


def build_seaice(profile, seed=SEED, tile=1.0):
    """All parts: list of per-level mesh lists and a metadata table."""
    levels, table = [[], [], []], []
    for index in range(PARTS):
        part, kind, material, shells = _part(index, seed, profile.floe_detail); errs = []
        for k, (p, c, tri) in enumerate(shells):
            p = p.astype(F); errs.append(0.0 if k == 0 else round(_error(shells[0][0], p[tri].astype(np.float64)), 4))
            uv = np.stack([p[:, 0] + .6 * p[:, 1], p[:, 2] - .6 * p[:, 1]], 1) / tile
            levels[k].append(Mesh(p, vertex_normals(p, tri), uv, tri, material, (np.clip(c, 0, 1) * 255 + .5).astype(np.uint8),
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
