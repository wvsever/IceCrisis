"""Modelling kit for structures. Every generator draws with this, so masks, UVs and levels of detail stay uniform.

    def cabin(k):                                # k is a Kit; runs once for each level of detail
        k.box((0, 1.2, 0), (6, 2.4, 4), "painted-boards", RED)
        if k.detail == 0:
            k.pipe([(2, 2, 0), (2, 4, 0)], .08, "metal")

Space: metres, +Y up, the front or bow faces -Z, +X is to the right seen from behind. Land parts have the ground at
Y = 0 and foundations down to about -3, water parts have sea level at Y = 0.
Colours are sRGB triples from 0 to 1. `wear` runs from 0 (new) to 1 (derelict).
Faces are one-sided: close every solid or draw both sides. Numbers from `rand` depend on the key only, never on the
order of calls, so levels of detail stay alike.
"""
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Callable
import zlib
import numpy as np
from ..mesh import Mesh, cross, unit
from .surfaces import INDEX, TILE
from .weathering import WeatheringProfile

MATERIAL = "af-structure"
LEVELS = 3
UPRIGHT, REACH, PANE = np.float32(.45), 8.0, 4.0   # shared with runtime/src/structure.js: see Kit.mesh
ROUND_PANE_CELL = 64  # reserved U cell offset; ordinary pane seeds occupy 0..60


@dataclass(frozen=True)
class Part:
    name: str                       # slug, unique within the asset
    title: str
    kind: str                       # "land" or "water"
    make: Callable                  # make(kit)
    snow: float = 1.0               # how much settled snow the part carries
    material: str = MATERIAL        # or "af-rock" for ground, which then blends with the landscape, or "af-glacial-ice"
    rests: bool = False             # lies on the surface; everything else reaches at least 0.8 m into the ground or water
    dry: bool = False               # a "water" part whose top the sea never reaches: snow settles on it and it weathers as on land
    design: object = None           # the resolved YAML definition it is made from: see design.py
    reads: tuple = ()               # IDs of other definitions whose numbers its code looks up


def _v(p):
    return np.asarray(p, np.float64)


def _basis(direction, up=(0, 1, 0)):
    """Right, up and forward unit vectors with forward = direction."""
    f = _v(direction) / np.linalg.norm(direction)
    u = _v(up)
    if abs(f @ u) > .999 * np.linalg.norm(u):
        u = _v((0, 0, -1)) if abs(f[1]) > .9 else _v((0, 1, 0))
    r = cross(f, u); r /= np.linalg.norm(r)
    return r, cross(r, f), f


class Kit:
    def __init__(self, seed=0, detail=0, name=""):
        self.seed, self.detail, self.name = seed, detail, name
        self.m = np.eye(4); self.flip = False
        self.shift = (0.0, 0.0)          # added to UVs in metres; vary it to avoid equal boards on equal walls
        self.snow = 1.0                  # multiplies the snow that settles on what is drawn next
        self.weathering = None           # opt-in WeatheringProfile; legacy numeric wear stays unchanged
        self.cell = (1.6, 4.0, 1e9)[detail]   # large faces are split to about this size so occlusion has vertices
        self.chunks = []

    # ---- helpers ---------------------------------------------------------------------------------------------------
    def rand(self, key, lo=0.0, hi=1.0):
        """Repeatable number in [lo, hi) for a key."""
        h = zlib.crc32(f"{self.seed}|{self.name}|{key}".encode())
        h = (h ^ (h >> 15)) * 0x2C1B3C6D & 0xFFFFFFFF; h = (h ^ (h >> 12)) * 0x297A2D39 & 0xFFFFFFFF
        return lo + (hi - lo) * ((h ^ (h >> 15)) / 4294967296)

    def choice(self, key, items):
        return items[int(self.rand(key) * len(items))]

    @contextmanager
    def at(self, position=(0, 0, 0), yaw=0.0, pitch=0.0, roll=0.0, scale=1.0):
        """Draw in a moved frame. Degrees; yaw about +Y, then pitch about +X, then roll about +Z."""
        y, p, r = np.radians([yaw, pitch, roll]); c, s = np.cos, np.sin
        ry = np.array([[c(y), 0, s(y)], [0, 1, 0], [-s(y), 0, c(y)]])
        rx = np.array([[1, 0, 0], [0, c(p), -s(p)], [0, s(p), c(p)]])
        rz = np.array([[c(r), -s(r), 0], [s(r), c(r), 0], [0, 0, 1]])
        t = np.eye(4); t[:3, :3] = ry @ rx @ rz @ np.diag(np.broadcast_to(_v(scale), 3)); t[:3, 3] = position
        old = self.m; self.m = old @ t
        try:
            yield self
        finally:
            self.m = old

    @contextmanager
    def mirror(self, axis="x"):
        """Draw mirrored, for the other half of a symmetrical object."""
        t = np.eye(4); i = "xyz".index(axis); t[i, i] = -1
        old, flip = self.m, self.flip; self.m, self.flip = old @ t, not flip
        try:
            yield self
        finally:
            self.m, self.flip = old, flip

    @contextmanager
    def using(self, **values):
        """Temporarily set shift, snow, cell or weathering."""
        old = {n: getattr(self, n) for n in values}
        for n, v in values.items():
            setattr(self, n, v)
        try:
            yield self
        finally:
            for n, v in old.items():
                setattr(self, n, v)

    # ---- raw geometry ----------------------------------------------------------------------------------------------
    def add(self, p, tri, n, uv, surface, tint=(1, 1, 1), wear=.2, snow=None):
        """Triangles counter-clockwise seen from outside. `uv` in metres. `snow`: the snow that lies on each point, instead of `self.snow`."""
        p, n = np.asarray(p, np.float64), np.asarray(n, np.float64)
        tri = np.asarray(tri, np.int64).reshape(-1, 3)
        a = self.m[:3, :3]
        q = p @ a.T + self.m[:3, 3]
        n = n @ np.linalg.inv(a)
        if self.flip:
            tri = tri[:, ::-1]
        c = q[tri]
        area = np.linalg.norm(cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) / 2
        tri = tri[area > 1e-6]
        if not len(tri):
            return
        used, tri = np.unique(tri, return_inverse=True)
        if self.weathering is not None:
            if not isinstance(self.weathering, WeatheringProfile):
                raise TypeError("weathering must be a WeatheringProfile")
            wear = self.weathering.wear_for(surface, wear, self.rand(f"weathering:{surface}"))
        t = np.empty((len(used), 4)); t[:, :3] = tint; t[:, 3] = wear
        uv = np.asarray(uv, np.float64)[used] + self.shift
        if surface == "snow":
            uv = _even(q[used], uv, tri.reshape(-1, 3))
        self.chunks.append((q[used], unit(n[used]), uv / TILE[surface],
                            t, np.full(len(used), INDEX[surface]), np.full(len(used), self.snow) if snow is None else np.asarray(snow, np.float64)[used], tri.reshape(-1, 3)))

    def panel(self, a, b, d, surface, tint=(1, 1, 1), wear=.2, holes=(), along=None, cell=None):
        """Rectangle or parallelogram from corner `a`, along a->b and a->d; the outside sees a, b, then up to d.

        `holes` are (u0, v0, u1, v1) in metres from `a`. `along` is the direction of the boards (default a->b).
        """
        a, b, d = _v(a), _v(b), _v(d)
        U, V = b - a, d - a; lu, lv = np.linalg.norm(U), np.linalg.norm(V)
        if lu < 1e-6 or lv < 1e-6:
            return
        cell = cell or self.cell

        def cuts(length, k):
            c = {0.0, length}
            for h in holes:
                c |= {min(max(h[k], 0), length), min(max(h[k + 2], 0), length)}
            c = sorted(c); out = [c[0]]
            for s, e in zip(c, c[1:]):
                if e - s > 1e-6:
                    m = max(1, int(np.ceil((e - s) / cell - 1e-6)))
                    out += [s + (e - s) * i / m for i in range(1, m + 1)]
            return np.array(out)
        cu, cv = cuts(lu, 0), cuts(lv, 1); nu, nv = len(cu), len(cv)
        gu, gv = np.meshgrid(cu, cv)
        p = a + gu[..., None] * (U / lu) + gv[..., None] * (V / lv)
        mu, mv = np.meshgrid((cu[1:] + cu[:-1]) / 2, (cv[1:] + cv[:-1]) / 2)
        keep = np.ones(mu.shape, bool)
        for h in holes:
            keep &= ~((mu > h[0]) & (mu < h[2]) & (mv > h[1]) & (mv < h[3]))
        r, c = np.nonzero(keep); i = r * nu + c
        tri = np.concatenate([np.stack([i, i + 1, i + nu + 1], 1), np.stack([i, i + nu + 1, i + nu], 1)])
        self._flat(p.reshape(-1, 3), tri, cross(U, V), surface, tint, wear, along if along is not None else U)

    def _flat(self, p, tri, normal, surface, tint, wear, along):
        n = normal / np.linalg.norm(normal)
        u = _v(along) - n * (n @ _v(along)); length = np.linalg.norm(u)
        u = u / length if length > 1e-6 else _basis(n)[0]
        v = cross(u, n)                       # points down for an upright face with a horizontal u
        if v[1] > 1e-6 or (abs(v[1]) <= 1e-6 and v.sum() < 0):
            u, v = -u, -v
        self.add(p, tri, np.broadcast_to(n, p.shape), np.stack([p @ u, p @ v], 1), surface, tint, wear)

    def poly(self, points, surface, tint=(1, 1, 1), wear=.2, along=None):
        """Flat simple polygon, counter-clockwise seen from outside; may be concave."""
        p = np.array([_v(q) for q in points])
        n = cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)
        r, u, _ = _basis(n); q = np.stack([p @ r, p @ -u if np.dot(cross(r, -u), n) > 0 else p @ u], 1)
        self._flat(p, _ears(q), n, surface, tint, wear, along if along is not None else p[1] - p[0])

    # ---- solids ----------------------------------------------------------------------------------------------------
    def box(self, centre, size, surface, tint=(1, 1, 1), wear=.2, along=None, skip="", cell=None):
        """Axis-aligned box. `along` is 'x', 'y' or 'z' for boards; `skip` omits faces, e.g. "-y+z"."""
        c, h = _v(centre), _v(size) / 2
        g = {None: None, "x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[along]
        skip = {skip[i:i + 2] for i in range(0, len(skip), 2)}
        for name, o, u, v in (("+x", (1, -1, 1), (0, 0, -2), (0, 2, 0)), ("-x", (-1, -1, -1), (0, 0, 2), (0, 2, 0)),
                              ("+y", (-1, 1, 1), (2, 0, 0), (0, 0, -2)), ("-y", (-1, -1, -1), (2, 0, 0), (0, 0, 2)),
                              ("+z", (-1, -1, 1), (2, 0, 0), (0, 2, 0)), ("-z", (1, -1, -1), (-2, 0, 0), (0, 2, 0))):
            if name in skip:
                continue
            a = c + h * o
            grain = g if g is not None and abs(_v(g)["xyz".index(name[1])]) < .5 else None
            self.panel(a, a + h * u, a + h * v, surface, tint, wear, along=grain, cell=cell)

    def beam(self, a, b, width, height, surface, tint=(1, 1, 1), wear=.2, up=(0, 1, 0), caps=True):
        """Rectangular bar from a to b; boards run along it."""
        a, b = _v(a), _v(b); r, u, f = _basis(b - a, up)
        r, u = r * width / 2, u * height / 2
        for s, t in ((r, u), (u, -r), (-r, -u), (-u, r)):    # outward s, across t
            self.panel(a + s - t, b + s - t, a + s + t, surface, tint, wear, along=f)
        if caps:
            self.panel(b - r - u, b + r - u, b - r + u, surface, tint, wear) if np.dot(cross(r, u), f) > 0 else \
                self.panel(b + r - u, b - r - u, b + r + u, surface, tint, wear)
            self.panel(a + r - u, a - r - u, a + r + u, surface, tint, wear) if np.dot(cross(r, u), f) > 0 else \
                self.panel(a - r - u, a + r - u, a - r + u, surface, tint, wear)

    def prism(self, outline, z0, z1, surface, tint=(1, 1, 1), wear=.2, sides=None, caps=True, along=None):
        """Extrude an (x, y) outline, counter-clockwise seen from +Z, from z0 to z1. `sides`: (surface, tint, wear)."""
        o = [(float(x), float(y)) for x, y in outline]
        s, t, w = sides or (surface, tint, wear)
        for (x0, y0), (x1, y1) in zip(o, o[1:] + o[:1]):
            self.panel((x0, y0, z1), (x0, y0, z0), (x1, y1, z1), s, t, w, along=along)
        if caps:
            self.poly([(x, y, z1) for x, y in o], surface, tint, wear, along=(1, 0, 0))
            self.poly([(x, y, z0) for x, y in o[::-1]], surface, tint, wear, along=(1, 0, 0))

    def grid(self, points, surface, tint=(1, 1, 1), wear=.2, crease=35.0, close=False, uv=None, both=False):
        """Lofted sheet (rows, columns, 3). The outside sees rows run upwards when columns run to the right.

        Edges sharper than `crease` degrees stay sharp. `close` joins the last column to the first.
        """
        p = np.asarray(points, np.float64); R, C = p.shape[:2]
        if close:
            p = np.concatenate([p, p[:, :1]], 1); C += 1
        if uv is None:
            du = np.linalg.norm(np.diff(p, axis=1), axis=2).max(0); dv = np.linalg.norm(np.diff(p, axis=0), axis=2).max(1)
            u, v = np.concatenate([[0], np.cumsum(du)]), np.concatenate([[0], np.cumsum(dv)])
            uv = np.stack(np.broadcast_arrays(u[None], -v[:, None]), -1)
        r, c = [x.ravel() for x in np.mgrid[0:R - 1, 0:C - 1]]
        corner = np.stack([r * C + c, r * C + c + 1, (r + 1) * C + c + 1, (r + 1) * C + c], 1)
        q, w = p.reshape(-1, 3), np.asarray(uv, np.float64).reshape(-1, 2)
        fn = cross(q[corner[:, 2]] - q[corner[:, 0]], q[corner[:, 3]] - q[corner[:, 1]])
        ln = np.linalg.norm(fn, axis=1, keepdims=True); un = fn / np.maximum(ln, 1e-12)
        F = {}                                                  # position -> faces round it, seams and poles included
        key = [[tuple(k) for k in face] for face in np.round(q[corner] * 1e4).astype(np.int64).tolist()]
        real = np.flatnonzero(ln[:, 0] > 1e-9).tolist()
        for f in real:
            for k in set(key[f]):
                F.setdefault(k, []).append(f)
        F = {k: (un[faces], fn[faces]) for k, faces in F.items()}   # looked up once for all corners that meet there
        cos = np.cos(np.radians(crease)); normal = np.zeros((len(corner), 4, 3))
        for f in real:
            for j in range(4):
                way, size = F[key[f][j]]
                normal[f, j] = size[way @ un[f] >= cos - 1e-9].sum(0)
        i = np.arange(len(corner) * 4).reshape(-1, 4)
        tri = np.concatenate([i[:, [0, 1, 2]], i[:, [0, 2, 3]]])
        P, W, N = q[corner].reshape(-1, 3), w[corner].reshape(-1, 2), normal.reshape(-1, 3)
        rows = np.concatenate([np.round(P * 1e5), np.round(unit(N) * 1e3), np.round(W * 1e5)], 1).astype(np.int64)
        _, first, back = np.unique(rows, axis=0, return_index=True, return_inverse=True)
        tri = back.reshape(-1)[tri]
        self.add(P[first], tri, N[first], W[first], surface, tint, wear)
        if both:
            self.add(P[first], tri[:, ::-1], -N[first], W[first], surface, tint, wear)

    def lathe(self, profile, surface, tint=(1, 1, 1), wear=.2, sides=16, base=(0, 0, 0), axis=(0, 1, 0), crease=35.0, turn=0.0):
        """Turn (radius, height) points, bottom to top, about an axis through `base`. Start or end at radius 0 to close."""
        r, u, f = _basis(axis, (0, 0, 1)); t = np.arange(sides) * 2 * np.pi / sides + np.radians(turn)
        ring = np.cos(t)[:, None] * r - np.sin(t)[:, None] * u   # counter-clockwise about the axis
        if np.dot(cross(ring[0], ring[1]), f) < 0:
            ring = ring[::-1]
        self.grid(np.stack([_v(base) + f * h + ring * rad for rad, h in profile]), surface, tint, wear, crease, close=True)

    def cylinder(self, a, b, radius, surface, tint=(1, 1, 1), wear=.2, sides=12, top=None, caps=True):
        """Round bar, tank or cone from a to b; `top` is the radius at b."""
        a, b = _v(a), _v(b); h = float(np.linalg.norm(b - a)); t = radius if top is None else top
        body = [(radius, 0), (t, h)]
        self.lathe(([(0, 0)] if caps else []) + body + ([(0, h)] if caps and t > 1e-6 else []), surface, tint, wear, sides, a, b - a)

    def pipe(self, points, radius, surface, tint=(1, 1, 1), wear=.2, sides=8, caps=True, closed=False):
        """Tube through the points with mitred corners."""
        p = np.array([_v(q) for q in points]); n = len(p)
        d = unit(np.roll(p, -1, 0) - p).astype(np.float64) if closed else unit(np.diff(p, axis=0)).astype(np.float64)
        t = np.arange(sides) * 2 * np.pi / sides
        r, rings = _basis(d[-1] if closed else d[0])[0], []      # r stays square to the bar and turns with it
        for i in range(n + (1 if closed else 0)):
            j = i % n
            if closed:
                a, b = d[j - 1], d[j]
            else:
                a, b = d[max(j - 1, 0)], d[min(j, n - 2)]
            mid = a + b if np.linalg.norm(a + b) > 1e-6 else b
            mid = mid / np.linalg.norm(mid)
            u = cross(r, a)
            circle = (np.cos(t)[:, None] * r + np.sin(t)[:, None] * u) * radius
            k = max(a @ mid, .35)
            rings.append(p[j] + circle - np.outer(circle @ mid, a) / k)      # slide along the bar onto the mitre plane
            axis = cross(a, b); c = a @ b                     # rotate a onto b
            r = r * c + cross(axis, r) + axis * (axis @ r) / (1 + c) if c > -.999 else r
            r = r - b * (r @ b); r /= np.linalg.norm(r)
        g = np.array(rings)[:, ::-1]
        self.grid(g, surface, tint, wear, 60 if sides > 5 else 40, close=True)
        if caps and not closed:
            self.poly(g[-1], surface, tint, wear); self.poly(g[0][::-1], surface, tint, wear)

    def rail(self, points, height=1.05, spacing=1.6, surface="metal", tint=(.75, .76, .76), wear=.3, bars=2, radius=.024, closed=False):
        """Hand rail with posts along a path at deck level. Nothing at detail 2, plain bars at detail 1."""
        if self.detail == 2:
            return
        p = [_v(q) for q in points]; up = _v((0, height, 0)); sides = 6 if self.detail == 0 else 3
        for b in range(1, bars + 1):
            if self.detail == 0 or b == bars:
                self.pipe([q + up * b / bars for q in p], radius, surface, tint, wear, sides, closed=closed)
        for a, b in zip(p, p[1:] + (p[:1] if closed else [])):
            m = max(1, int(round(np.linalg.norm(b - a) / (spacing * (1 if self.detail == 0 else 2)))))
            for i in range(m):
                q = a + (b - a) * i / m
                self.pipe([q, q + up], radius, surface, tint, wear, sides, caps=False)
        if not closed:
            self.pipe([p[-1], p[-1] + up], radius, surface, tint, wear, sides, caps=False)

    def icicles(self, a, b, length=.35, key="ice", spacing=.11, cover=.7, tint=(.86, .93, .97), wear=.35):
        """Icicles under an edge from a to b, in uneven clusters. `cover` is the share of the edge that has any. Close views only."""
        if self.detail or cover <= 0 or length <= 0 or spacing <= 0:
            return
        a, b = _v(a), _v(b); m = int(np.linalg.norm(b - a) / spacing)
        for i in range(m):
            t = (i + self.rand((key, i), .1, .9)) / m
            j = t * m * spacing / 1.3; f = j % 1; j = int(j)         # clusters of about 1.3 m
            here = self.rand((key, "c", j)) * (1 - f) + self.rand((key, "c", j + 1)) * f
            if here > .2 + .6 * cover or self.rand((key, "s", i)) > cover + .2:
                continue
            h = length * (.15 + .85 * self.rand((key, "h", i)) ** 2.2) * (1.25 - here); r = .006 + .045 * h
            p = a + (b - a) * t; lean = _v((self.rand((key, "x", i), -.03, .03), 0, self.rand((key, "z", i), -.03, .03))) * h
            # Keep the attachment centred on the eave; only the hanging tip leans.
            # Close the root so detached or exposed undersides never reveal an empty shell.
            tip = p - (0, h, 0) + lean; axis = p - tip; span = np.linalg.norm(axis)
            neck = self.rand((key, "neck", i), .70, 1.05)
            collar = self.rand((key, "collar", i), 1.25, 1.75)
            profile = [(0, 0), (r * .22, span * .06), (r * .5, span * .45),
                       (r * neck, span * .80), (r * collar, span * 1.02), (0, span * 1.02)]
            self.lathe(profile, "ice", tint, wear, 5, tip, axis, crease=80)

    def rope(self, a, b, sag=.3, radius=.018, surface="moulded", tint=(.62, .55, .38), wear=.5, steps=10, sides=6):
        """Slack line or chain from a to b that hangs `sag` metres below the straight line in the middle."""
        a, b = _v(a), _v(b); n = (steps, max(3, steps // 3), 2)[self.detail]
        t = np.linspace(0, 1, n + 1)[:, None]
        self.pipe(a + (b - a) * t - np.array([[0, 4 * sag, 0]]) * t * (1 - t), radius * (1, 1.3, 1.6)[self.detail], surface, tint, wear, (sides, 3, 3)[self.detail], caps=False)

    def bank(self, points, width=.8, height=.35, key="bank", taper=True, skirt=0.0):
        """Ridge of loose snow along a path on the ground: ploughed up, or blown against a wall. Sinks into the ground at its rim.

        `skirt` continues both sides that many metres down, at 50 degrees, for places where the ground may fall away.
        """
        p = np.array([_v(q) for q in points]); step = (.22, .9, 3)[self.detail]
        far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); n = max(2, int(far[-1] / step))
        s = np.linspace(0, far[-1], n + 1); mid = np.stack([np.interp(s, far, p[:, i]) for i in range(3)], 1)
        d = np.gradient(mid, axis=0); d[:, 1] = 0; d = unit(d); side = np.stack([-d[:, 2], 0 * d[:, 0], d[:, 0]], 1)
        m = (9, 5, 3)[self.detail]; q = np.linspace(-1, 1, m)
        def wave(scale, salt):                                     # smooth noise along the path
            x = s / scale; i = np.floor(x).astype(int); f = x - i; f = f * f * (3 - 2 * f)
            v = np.array([self.rand((key, salt, j)) for j in range(i[-1] + 2)]); return v[i] * (1 - f) + v[i + 1] * f
        end = np.clip(np.minimum(s, far[-1] - s) / max(width, 1e-6), 0, 1) ** .5 if taper else np.ones(n + 1)
        h = height * (.55 + .9 * wave(1.7, "h")) * end; w = width / 2 * (.7 + .6 * wave(2.3, "w")); off = width * .25 * (wave(3.1, "o") - .5)
        rough = np.array([[self.rand((key, i, j), -.12, .12) for j in range(m)] for i in range(n + 1)]) if self.detail == 0 else 0
        up = h[:, None] * ((1 - q ** 2) ** 1.2 * (1 + rough) - .12)
        g = mid[:, None] + side[:, None] * (w[:, None] * q + off[:, None])[..., None]; g[..., 1] += up
        if skirt:
            out = side * skirt / 1.2 + np.array([0, -skirt, 0])
            g = np.concatenate([(g[:, 0] + out * (-1, 1, -1))[:, None], g, (g[:, -1] + out)[:, None]], 1)
        self.grid(g.transpose(1, 0, 2)[::-1], "snow", (.93, .95, .98), .1, crease=75)

    # ---- result ----------------------------------------------------------------------------------------------------
    def mesh(self, part, quality=(40, 400_000)):
        """Join everything and bake occlusion, settled snow and wetness into the masks."""
        if not self.chunks:
            raise ValueError(f"{part.name}: nothing was drawn at detail {self.detail}")
        size = np.cumsum([0] + [len(c[0]) for c in self.chunks])
        p, n, uv, tint, surface, snow = (np.concatenate([c[i] for c in self.chunks]) for i in range(6))
        tri = np.concatenate([c[6] + s for c, s in zip(self.chunks, size)])
        cloud = _samples(p, tri, quality[1])
        around, above = occlusion(p, n, cloud, quality[0])
        mask = np.zeros((len(p), 4)); land = part.kind == "land" or part.dry
        flat = np.clip((n[:, 1] - .45) / .3, 0, 1); plain = (surface != INDEX["glass"]) & (surface != INDEX["ice"])
        mask[:, 0] = np.where(surface == INDEX["snow"], 1, flat * np.clip(above * 1.5 - .3, 0, 1) * snow * part.snow) * plain
        mask[:, 1] = around
        mask[:, 2] = 0 if land else np.clip((1.1 - p[:, 1]) / .9, 0, 1)
        if part.material != MATERIAL:
            if part.material == "af-glacial-ice":
                mask[:, 3] = tint[:, 3]                          # how far light goes into it; `wear` of what was drawn
                if part.kind == "water" and part.dry:
                    mask[:, 2] = np.clip((.24 - p[:, 1]) / .2, 0, 1)   # waves wash the foot of its walls only
            return Mesh(p, n, uv, tri, part.material, (np.clip(mask, 0, 1) * 255 + .5).astype(np.uint8))
        # Upright faces hold no snow and need no wetness as such, so there R and B carry the causes of weathering instead.
        # Both are lengths, which interpolate exactly over a large face; the shader decodes them at the vertices.
        steep = n[:, 1].astype(np.float32) < UPRIGHT
        islands = _islands(tri, len(p)); top = np.full(len(p), -1.0); np.maximum.at(top, islands, n[:, 1])
        edge = steep & plain & (surface != INDEX["snow"]) & (top[islands] < UPRIGHT)
        mask[edge, 0] = 1 - drips(p[edge], n[edge], cloud) / REACH
        mask[steep, 2] = .5 - p[steep, 1] / REACH
        glass = np.nonzero(surface == INDEX["glass"])[0]
        if len(glass):
            uv = uv.copy(); uv[glass], mask[glass, 0], mask[glass, 2] = _panes(p, n, uv, tri, glass)
        bytes_ = (np.clip(mask, 0, 1) * 255 + .5).astype(np.uint8)
        bytes_[:, 2] = np.minimum(np.floor(np.clip(mask[:, 2], 0, 1) * 127 + .5), 127) * 2 + land     # the lowest bit tells land from water
        bytes_[:, 3] = surface
        return Mesh(p, n, uv, tri, MATERIAL, bytes_, tints=(np.clip(tint, 0, 1) * 255 + .5).astype(np.uint8))


def _ears(q):
    """Triangulate a simple counter-clockwise polygon of (x, y) points."""
    ids, out = list(range(len(q))), []
    x = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if sum(q[i - 1][0] * q[i][1] - q[i][0] * q[i - 1][1] for i in range(len(q))) < 0:
        return _ears(q * [1, -1])
    while len(ids) > 3:
        best = None
        for k in range(len(ids)):
            a, b, c = ids[k - 1], ids[k], ids[(k + 1) % len(ids)]
            s = x(q[a], q[b], q[c])
            if s < 1e-10:
                if abs(s) <= 1e-10:
                    best = (k, None); break              # on a straight edge
                continue
            if any(x(q[a], q[b], q[j]) > -1e-12 and x(q[b], q[c], q[j]) > -1e-12 and x(q[c], q[a], q[j]) > -1e-12
                   for j in ids if j not in (a, b, c)):
                continue
            best = (k, (a, b, c)); break
        if best is None:
            raise ValueError("polygon crosses itself")
        if best[1]:
            out.append(best[1])
        ids.pop(best[0])
    return np.array(out + [tuple(ids)])


def _even(p, uv, tri):
    """UVs in metres along the surface on average, whatever projection they came from: relief on a steep roof must not stretch."""
    e, w = p[tri[:, 1:]] - p[tri[:, :1]], uv[tri[:, 1:]] - uv[tri[:, :1]]
    det = np.linalg.det(w); good = np.abs(det) > 1e-9
    if not good.any():
        return uv
    j = np.linalg.solve(w[good], e[good]); area = np.linalg.norm(cross(e[good][:, 0], e[good][:, 1]), axis=1)
    # The mean of the inverse metric, because the nearly upright rim of a snow cap, seen edge-on, would outweigh everything else.
    value, axes = np.linalg.eigh(np.einsum("n,nij->ij", area / area.sum(), np.linalg.pinv(j @ j.transpose(0, 2, 1))))
    return uv @ (axes / np.sqrt(np.clip(value, .01, 100))) @ axes.T


def _samples(p, tri, samples):
    """Points spread evenly over the surface, the normals of their triangles and the spacing that suits a depth map of them."""
    c = p[tri]; normal = cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); area = np.linalg.norm(normal, axis=1) / 2
    total = area.sum(); cell = max(.07, float(np.sqrt(3 * total / samples)))
    at = (np.arange(samples) + .5) / samples * total         # stratified by area, no random state needed
    f = np.minimum(np.searchsorted(np.cumsum(area), at), len(tri) - 1)
    i = np.arange(samples); a, b = (i * .7548776662466927) % 1, (i * .5698402909980532) % 1
    over = a + b > 1; a, b = np.where(over, 1 - a, a), np.where(over, 1 - b, b)
    s = c[f, 0] + a[:, None] * (c[f, 1] - c[f, 0]) + b[:, None] * (c[f, 2] - c[f, 0])
    return s, (normal / np.maximum(2 * area, 1e-12)[:, None])[f], cell


def _islands(tri, count):
    """The lowest vertex of the connected piece that each vertex belongs to."""
    label = np.arange(count)
    while True:
        old = label.copy(); corner = label[tri]; low = np.repeat(corner.min(1), 3)
        np.minimum.at(label, corner.ravel(), low); np.minimum.at(label, tri.ravel(), low); label = label[label]
        if np.array_equal(old, label):
            return label


def _panes(p, n, uv, tri, glass):
    """UVs of windows in metres from the middle of the window, and its width and height in PANE metres.

    Panes that touch in one plane are one window. A cell of 16 m of UV space per window tells windows apart in the shader.
    Lamps and other curved or edge-on glass get the full size, which means that there is no room behind it.
    """
    key = np.concatenate([np.round(p[glass] * 1e3), np.round(n[glass] * 20)], 1).astype(np.int64)
    _, first, same = np.unique(key, axis=0, return_index=True, return_inverse=True); same = same.reshape(-1)
    where = np.full(len(p), -1); where[glass] = same
    face = where[tri]; face = face[face[:, 0] >= 0]
    _, group = np.unique(_islands(face, len(first))[same], return_inverse=True); m = group.max() + 1
    def span(x):
        lo, hi = np.full((m, x.shape[1]), np.inf), np.full((m, x.shape[1]), -np.inf)
        np.minimum.at(lo, group, x); np.maximum.at(hi, group, x); return lo, hi
    lo, hi = span(uv[glass]); nl, nh = span(n[glass]); pl, ph = span(p[glass])
    size = hi - lo
    no_room = ((nh - nl).max(1) > .1) | (size.max(1) >= PANE) | (np.abs(nl[:, 1]) > .7)
    # A full round pane has at least twelve distinct coplanar perimeter vertices
    # at near-unit radius in centered, dimension-normalized UV space.
    local = uv[glass] - ((lo + hi) / 2)[group]
    radius = np.linalg.norm(local / np.maximum(size[group] * .5, 1e-8), axis=1)
    error = np.zeros(m); np.maximum.at(error, group, np.abs(radius - 1))
    count = np.bincount(group[first], minlength=m)
    round_pane = (~no_room) & (count >= 12) & (error < .015) & (size.min(1) > .05) & (np.abs(size[:, 0] - size[:, 1]) < size.max(1) * .03)
    size[no_room] = PANE
    # The place in steps of half a metre, so that a window keeps its room from one level of detail to the next.
    spot = np.floor((pl + ph) + .5).astype(np.int64) @ (7, 113, 1009); cell = np.stack([spot % 61, spot // 61 % 61], 1)
    cell[round_pane, 0] += ROUND_PANE_CELL
    return local + (cell[group] + .5) * 16, size[group, 0] / PANE, size[group, 1] / PANE


def drips(p, n, cloud):
    """Metres below the edge from which rain and melt water run down an upright face; REACH where the face stays dry.

    That edge is the top of the wall, if it stands in the open, or a sill, strake or other narrow ledge closer above.
    """
    s, face, cell = cloud; out = np.full(len(p), REACH)
    side = n * (1, 0, 1); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    low = s.min(0) - 4; pack = lambda q: q[:, 0] * (1 << 40) + q[:, 1] * (1 << 20) + q[:, 2]
    # Climb the wall through a grid of the upright samples, following its flare, until there is no more wall.
    g = max(.25, 2.5 * cell); wall = np.abs(face[:, 1]) < .7
    keys, back = np.unique(pack(np.floor((s[wall] - low) / g).astype(np.int64)), return_inverse=True)
    crest = np.full(len(keys) + 1, -np.inf); np.maximum.at(crest, back.reshape(-1), s[wall, 1])
    def find(q):
        k = pack(np.floor((q - low) / g).astype(np.int64)); i = np.minimum(np.searchsorted(keys, k), len(keys) - 1)
        return np.where(keys[i] == k, i, len(keys))
    if len(keys):
        q = p.copy(); top = np.maximum(p[:, 1], crest[find(q)]); climbing = np.ones(len(p), bool)
        for _ in range(int(REACH / g) + 1):
            stay = q + (0, g, 0); hit = np.full(len(p), len(keys)); step = stay
            for shift in (0, .7, -.7):
                there = stay + side * g * shift; i = find(there); new = (hit == len(keys)) & (i < len(keys))
                hit = np.where(new, i, hit); step = np.where(new[:, None], there, step)
            climbing &= hit < len(keys)
            if not climbing.any():
                break
            q = np.where(climbing[:, None], step, q); top = np.where(climbing, np.maximum(top, crest[hit]), top)
        # Eaves and decks above that edge keep it dry.
        plan = lambda x: pack(np.floor((x * (1, 0, 1) - low * (1, 0, 1)) / g).astype(np.int64))
        roof, back = np.unique(plan(s), return_inverse=True); high = np.full(len(roof), -np.inf); np.maximum.at(high, back.reshape(-1), s[:, 1])
        k = plan(q + side * .3); i = np.minimum(np.searchsorted(roof, k), len(roof) - 1)
        out = np.where((roof[i] == k) & (high[i] > top + .3), out, np.minimum(out, top - p[:, 1]))
    flat = np.abs(face[:, 1]) > .7; e = max(.1, 1.2 * cell)
    if flat.any() and e < .25:                                    # coarser samples cannot tell a sill from an eave
        f = s[flat]; column = lambda x: (np.floor((x[:, 0] - low[0]) / e) * (1 << 20) + np.floor((x[:, 2] - low[2]) / e)) * 4096
        order = np.sort(column(f) + f[:, 1] + 1024)
        def ledge(x):
            c = column(x); i = np.minimum(np.searchsorted(order, c + x[:, 1] + 1024), len(order) - 1); h = order[i] - c - 1024 - x[:, 1]
            return np.where((h >= 0) & (h < REACH), h, np.inf)
        near = ledge(p + side * e * .5 + (0, .01, 0)); near = np.where(near < 4, near, 1e3)
        broad = ledge(p + side * .4 + np.stack([0 * near, near - .25, 0 * near], 1)) < .5
        out = np.where(broad, out, np.minimum(out, near))
    return out


def occlusion(p, n, cloud, directions):
    """(open share of the hemisphere, open share of the sky overhead) per vertex, from depth maps of surface samples.

    The ground is left out: it may lie metres below the origin of a part, and then what is under Y = 0 stands in the light too."""
    s, _, cell = cloud
    v = p + n * cell * 1.5
    k = np.arange(directions) + .5
    y = 1 - 1.15 * k / directions; r = np.sqrt(np.maximum(0, 1 - y * y)); g = k * np.pi * (3 - np.sqrt(5))
    d = np.stack([r * np.cos(g), y, r * np.sin(g)], 1)       # down to a little below the horizon
    open_, weight, sky, skyweight = (np.zeros(len(p)) for _ in range(4))
    for q in d:
        u, w, _ = _basis(q); base = np.stack([u, w], 1); x = s @ base
        low = np.array([x[:, 0].min(), x[:, 1].min()]) - 2 * cell        # by column: several times faster than min(0)
        size = np.ceil((np.array([x[:, 0].max(), x[:, 1].max()]) - low) / cell).astype(int) + 3
        depth = np.full(size[0] * size[1], -np.inf); height = s @ q
        for i in range(0, len(s), 16384):                        # in blocks that stay in the processor's cache
            j = ((x[i:i + 16384] - low) / cell).astype(np.int64)  # samples lie inside the map: nothing to clip or to floor
            np.maximum.at(depth, j[:, 0] * size[1] + j[:, 1], height[i:i + 16384])
        j = np.floor((v @ base - low) / cell).astype(np.int64)
        free = depth[np.clip(j[:, 0], 0, size[0] - 1) * size[1] + np.clip(j[:, 1], 0, size[1] - 1)] <= v @ q + cell * 1.5
        w = np.maximum(n @ q, 0); open_ += w * free; weight += w
        if q[1] > .75:
            sky += free; skyweight += 1
    around = np.where(weight > .02 * directions / 4, open_ / np.maximum(weight, 1e-9), .45)   # undersides see little sky
    return .22 + .78 * np.clip(around, 0, 1), sky / np.maximum(skyweight, 1)
