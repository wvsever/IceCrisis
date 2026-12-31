"""Lofted ship hulls: a smooth surface P(s, y) with s from stem (0) to stern (1), and the deck and bulwark that fit it.

Curves over the length take points in metres aft of the bow. Every plate edge is sampled from the same surface, so hull,
bulwark, cap rail and deck share their vertices and stay watertight, and normals come from the surface, not the mesh.
"""
from contextlib import contextmanager
import numpy as np
from ..mesh import unit

RUST = np.array((.34, .17, .09))
STEEL, ALU, WOOD, RUBBER = "painted-steel", "metal", "timber", "moulded"
WHITE, CREAM, GREY, DARK, BLACK = (.86, .87, .85), (.82, .79, .69), (.52, .55, .56), (.16, .18, .19), (.07, .075, .08)
PANE, ORANGE, YELLOW, GALV = (.07, .10, .13), (.86, .33, .08), (.82, .62, .12), (.66, .68, .68)
ANTIFOUL, DECK = (.36, .12, .10), (.27, .37, .33)


def pick(k, *values):
    return values[k.detail]


def quads(k, q, surface, tint, wear=.2):
    """Many flat four-sided faces, counter-clockwise from outside."""
    q = np.asarray(q, np.float64).reshape(-1, 4, 3)
    n = unit(np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])).astype(np.float64)
    a = np.abs(n).argmax(1); uv = np.empty(q.shape[:2] + (2,))
    for i, (u, v) in enumerate(((2, 1), (0, 2), (0, 1))):
        uv[a == i] = np.stack([q[a == i][..., u], -q[a == i][..., v]], -1)
    i = np.arange(len(q))[:, None] * 4
    k.add(q.reshape(-1, 3), np.concatenate([i + (0, 1, 2), i + (0, 2, 3)]), np.repeat(n, 4, 0), uv.reshape(-1, 2), surface, tint, wear)


def ring(inner, outer):
    """Faces between two four-cornered loops, each counter-clockwise from outside."""
    j = [1, 2, 3, 0]; return np.stack([outer, outer[j], inner[j], inner], 1)


def curve(points):
    """Monotone cubic through (x, y) points: no overshoot, straight on beyond the ends."""
    x, y = np.array(points, np.float64).T
    h, d = np.diff(x), np.diff(y) / np.diff(x); m = np.concatenate([[d[0]], np.zeros(len(x) - 2), [d[-1]]])
    for i in range(1, len(x) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i])

    def f(q):
        q = np.asarray(q, np.float64); i = np.clip(np.searchsorted(x, q) - 1, 0, len(h) - 1); t = (q - x[i]) / h[i]
        u = np.clip(t, 0, 1)
        v = y[i] * (1 + 2 * u) * (1 - u) ** 2 + m[i] * h[i] * u * (1 - u) ** 2 + y[i + 1] * u * u * (3 - 2 * u) + m[i + 1] * h[i] * u * u * (u - 1)
        return v + np.where(t < 0, t * h[i] * m[i], np.where(t > 1, (t - 1) * h[i] * m[i + 1], 0))
    return f


def smooth(a, b, x):
    t = np.clip((np.asarray(x, np.float64) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def sheet(k, p, n, uv, surface, tint, wear, keep=None):
    """Grid of points with given normals; tint and wear may vary by point. The winding follows the normals."""
    p, n = np.asarray(p, np.float64), np.asarray(n, np.float64); R, C = p.shape[:2]
    r, c = [x.ravel() for x in np.mgrid[0:R - 1, 0:C - 1]]
    if keep is not None:
        sel = np.asarray(keep).ravel(); r, c = r[sel], c[sel]
    i = r * C + c; flat = p.reshape(-1, 3)
    # the shorter diagonal keeps strongly tapered cells round
    a, b, d, e = i, i + 1, i + C + 1, i + C
    short = np.linalg.norm(flat[a] - flat[d], axis=1) <= np.linalg.norm(flat[b] - flat[e], axis=1)
    tri = np.concatenate([np.stack([a, b, np.where(short, d, e)], 1), np.stack([np.where(short, a, b), d, e], 1)])
    q = flat[tri]; cross = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); area = np.linalg.norm(cross, axis=1) / 2
    tri, cross = tri[area > 4e-6], cross[area > 4e-6]
    if not len(tri):
        return
    if (cross * n.reshape(-1, 3)[tri].sum(1)).sum() < 0:
        tri = tri[:, ::-1]
    used, tri = np.unique(tri, return_inverse=True)
    pick = lambda v, w: np.broadcast_to(np.asarray(v, np.float64), (R, C) + w).reshape((-1,) + w)[used]
    k.add(flat[used], tri.reshape(-1, 3), n.reshape(-1, 3)[used], pick(uv, (2,)), surface, pick(tint, (3,)), np.clip(pick(wear, ()), 0, 1))


def loft_normals(p, out):
    """Normals of a smooth grid, turned so that they agree with `out` on average."""
    n = np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0)); n = unit(n).astype(np.float64)
    return n if (n * out).sum() >= 0 else -n


def spar(k, points, radii, surface, tint, wear, sides=10, caps=True):
    """Round bar through a gently bending path whose grain runs along it."""
    p = np.array(points, np.float64); r = np.broadcast_to(np.asarray(radii, np.float64), len(p)); d = unit(np.gradient(p, axis=0)).astype(np.float64)
    side = unit(np.cross(d, (0, 1, 0) if abs(d[0, 1]) < .9 else (0, 0, 1))).astype(np.float64); up = np.cross(side, d)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    n = np.cos(a)[:, None, None] * side + np.sin(a)[:, None, None] * up; q = p + n * r[:, None]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); around = a * r.max()
    sheet(k, q, n, np.stack(np.broadcast_arrays(along[None], around[:, None]), -1), surface, tint, wear)
    if caps:
        k.poly(q[:-1, 0][::-1], surface, tint, wear); k.poly(q[:-1, -1], surface, tint, wear)


class Hull:
    def __init__(self, length, beam, stem, stern, keel, deck, top, bow=(.42, 2.3, 1.75), entry=(.40, 1.8, 1.2), stern_deck=(.8, .9, 2.5),
                 stern_water=(.62, .8, 2.0), waterline=.97, flare=1.7, bilge=(2.6, 3.2), forefoot=1.25, cruiser=None, reference=None,
                 thickness=.12, bands=(.2, .7)):
        """stem and stern: (y, metres aft of the bow); keel, deck, top: (metres aft, y). deck is the main deck at side, top the plate edge.

        bow and entry: (share of the length, p, q) of the rounded plan at the deck and at the waterline. stern_*: (start, share of the
        breadth left at the transom, power); with `cruiser` = (share, p, q) the stern closes round instead.
        """
        self.L, self.half, self.z0 = length, beam / 2, -length / 2
        self.stem, self.stern = curve(stem), curve(stern)
        scale = lambda pts: curve([(x / length, y) for x, y in pts])
        self.keel, self.deck, self.top = scale(keel), scale(deck), scale(top); self.ref = scale(reference or deck)
        self.bow, self.entry, self.sd, self.sw, self.wl = bow, entry, stern_deck, stern_water, waterline
        self.flare, self.bilge, self.forefoot, self.cruiser = flare, bilge, forefoot, cruiser
        self.t, self.bands = thickness, bands; self.lift = max(.005, length / 3400); self.rusty, self.runs = RUST, 1.0      # lift clears the facets of big plates; colour and size of the rust runs

    # ---- surface ---------------------------------------------------------------------------------------------------
    def _plan(self, s, fore, aft):
        a, p, q = fore; b = np.maximum(1 - (1 - np.clip(s / a, 0, 1)) ** p, 0) ** (1 / q)
        if self.cruiser:
            a, p, q = self.cruiser; return b * np.maximum(1 - (1 - np.clip((1 - s) / a, 0, 1)) ** p, 0) ** (1 / q)
        c, left, r = aft; return b * (1 - (1 - left) * np.clip((s - c) / (1 - c), 0, 1) ** r)

    def breadth(self, s, y):
        s, y = np.broadcast_arrays(np.asarray(s, np.float64), np.asarray(y, np.float64))
        d, w = self._plan(s, self.bow, self.sd), self._plan(s, self.entry, self.sw) * self.wl
        up = w + (d - w) * (np.maximum(y, 0) / self.ref(s)) ** self.flare
        yk = self.keel(s); full = smooth(0, self.entry[0] * 1.1, s) * (1 - .45 * smooth(.72, 1, s))
        p = self.forefoot + (self.bilge[0] - self.forefoot) * full; q = 1 + (self.bilge[1] - 1) * full
        h = np.clip((y - yk) / np.maximum(-yk, .01), 0, 1)
        under = w * np.maximum(1 - (1 - h) ** p, 0) ** (1 / q)
        return self.half * np.where(y >= 0, up, under)

    def z(self, s, y):
        a, b = self.stem(y), self.stern(y); return self.z0 + a + s * (b - a)

    def point(self, s, y):
        s, y = np.broadcast_arrays(np.asarray(s, np.float64), np.asarray(y, np.float64))
        return np.stack([self.breadth(s, y), y, self.z(s, y)], -1)

    def normal(self, s, y):
        """Outward normal of the +X side; straight ahead on the stem so that both halves shade as one."""
        s, y = np.broadcast_arrays(np.asarray(s, np.float64), np.asarray(y, np.float64)); e, g = 2e-4, .01
        lo = np.maximum(y - g, self.keel(s) + 1e-4); hi = np.maximum(y + g, lo + g)
        ds = self.point(np.minimum(s + e, 1), y) - self.point(np.maximum(s - e, 0), y); n = np.cross(self.point(s, hi) - self.point(s, lo), ds)
        ends = (s < 1e-9) | ((s > 1 - 1e-9) & bool(self.cruiser)); n[ends, 0] = 0
        return unit(n).astype(np.float64)

    def inner(self, s, y, t=None):
        """The inside of the plating at the same place."""
        t = self.t if t is None else t; p, n = self.point(s, y), self.normal(s, y); n[..., 1] = 0; n = unit(n)
        q = p - n * t; q[..., 0] = np.maximum(q[..., 0], 0)
        if not self.cruiser:
            q[..., 2] = np.minimum(q[..., 2], self.z0 + self.stern(np.asarray(y)) - t)
        return q

    # ---- lookups in part space -------------------------------------------------------------------------------------
    def s_of(self, z, y):
        a, b = self.stem(y), self.stern(y); return np.clip((np.asarray(z, np.float64) - self.z0 - a) / (b - a), 0, 1)

    def level(self, z, line=None):
        """Height of the deck, or of another curve, at z."""
        line = line or self.deck; y = line(.5)
        for _ in range(8):
            y = line(self.s_of(z, y))
        return float(y)

    def at(self, z, y):
        return float(self.breadth(self.s_of(z, y), y))

    @contextmanager
    def frame(self, k, z, y, out=0.0, plumb=False):
        """Draw on the +X side: local +Z points outward from the plating, +Y up along it."""
        s = self.s_of(z, y); p, n = self.point(s, y), self.normal(s, y)
        if plumb:
            n = unit(n * (1, 0, 1)).astype(np.float64)
        p = p + n * out
        with k.at(p, yaw=np.degrees(np.arctan2(n[0], n[2])), pitch=-np.degrees(np.arcsin(np.clip(n[1], -1, 1)))):
            yield k

    # ---- drawing ---------------------------------------------------------------------------------------------------
    def stations(self, k, count, marks=()):
        """Column positions, closer near the ends, through all marks."""
        n = (count, max(16, int(count * .42)), max(10, int(count * .17)))[k.detail]
        u = np.linspace(0, 1, n + 1); s = u - .85 * np.sin(2 * np.pi * u) / (2 * np.pi)
        s = s * .75 + .25 * u if not self.cruiser else s
        s = np.concatenate([[0, .0006, .0025, .006] if k.detail == 0 else [0, .004] if k.detail == 1 else [0], s[1:]])
        gap = .35 / n
        for m in marks:
            s = s[(np.abs(s - m) > gap) | (s < 1e-9) | (s > 1 - 1e-9)]
        return np.unique(np.round(np.concatenate([s, np.array(marks, np.float64)]), 7))

    def rust(self, z, y, spots):
        w = np.zeros(np.broadcast(z, y).shape)
        for z0, y0, a, wide, long in spots:
            below = y0 - y; w = np.maximum(w, a * np.exp(-((z - z0) / wide) ** 2) * np.where(below > 0, np.exp(-below / long), np.exp(below / .25)))
        return w

    def draw(self, k, paint, count=90, rows=(7, 7, 4), surface="painted-steel", wear=.2, ports=(), spots=(), port_rows=(.06, .42), fine=(), plates=None):
        """Both sides from keel to plate edge. paint: (antifouling, boot topping, side, bulwark). ports: (z0, z1) of freeing ports; fine: extra columns.
        plates = (frame spacing, frame spaces per plate, depth of the hollows as a slope): a steel shell instead of one smooth sheet."""
        self.ports = [tuple(round(float(self.s_of(z, self.level(z))), 7) for z in p) for p in ports] if k.detail == 0 else []
        marks = [m for p in self.ports for m in p]
        near = [float(self.s_of(z0 + d * w, y0)) for z0, y0, _, w, _ in spots for d in (-1.5, -.6, .6, 1.5)] if k.detail == 0 else []
        for m in near + [float(self.s_of(z, self.level(z))) for z in fine[::(1, 2, 4)[k.detail]]]:
            if all(abs(m - o) > .0035 for o in marks):                 # no sliver columns
                marks.append(m)
        self.marks = sorted(marks); s = self.s = self.stations(k, count, self.marks); d = k.detail
        nu, nt, nb = (rows[0], rows[1], rows[2]) if d == 0 else (max(3, rows[0] // 2), max(2, rows[1] // 2), 2) if d == 1 else (2, 1, 1)
        self.plates = plates if d == 0 else None
        fine_s = self._frames(s) if self.plates else s; lo, hi = self.bands; yk, yd, yt = self.keel(s), self.deck(s), self.top(s)
        under = [yk * np.cos(a) ** (2 / self.bilge[0]) for a in np.linspace(0, np.pi / 2, nu + 1)]      # even steps round the bilge
        self.aft = [float(np.asarray(u)[-1]) for u in under]           # the transom ends on the same points
        self.low = low = 1.15 if hi < 1.15 and yd.min() > 2 else hi    # the wet mask ends here, so every level needs this row
        yf = self.deck(fine_s); tf = self.top(fine_s)
        side = [np.full_like(fine_s, hi)] * (low > hi) + [np.minimum(low + (yf - low) * v, tf) for v in np.linspace(0, 1, nt + 1)]
        bulwark = [yd] + ([yd + port_rows[0]] if d == 0 else []) + [np.maximum(yd + port_rows[1], yd) if d == 0 else yd] * (d == 0)
        base = bulwark[-1]; bulwark += [base + (yt - base) * v for v in np.linspace(0, 1, nb + 1)[1:]]
        self.rows = [np.minimum(r, yt) for r in bulwark]; self.strakes = nt
        arc_s = np.linspace(0, 1, 400); q = self.point(arc_s, self.deck(arc_s) * .6)
        arc_q = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        for level, tint, w, s in ((under + [np.full_like(s, lo)], paint[0], wear + .1, s),
                                  ([np.full_like(fine_s, lo), np.full_like(fine_s, hi)], paint[1], wear + .08, fine_s),
                                  (side, paint[2], wear, fine_s), (self.rows, paint[3], wear, s)):
            y = np.stack(np.broadcast_arrays(*level)); p, n = self.point(s, y), self.normal(s, y)
            if level is not side and level is not self.rows and len(level) > 2 and self.plates:
                p[-1] = self.point(s, lo + .05) - n[-1] * .012         # slips behind the finer columns above it
            r = self.rust(p[..., 2], y, spots) if d < 2 else np.zeros(y.shape)
            color = np.asarray(tint) + (RUST - tint) * np.clip(r * .55, 0, .5)[..., None]
            keep = np.ones((len(y) - 1, len(s) - 1), bool); mid = (s[1:] + s[:-1]) / 2
            if level is self.rows and d == 0:
                for a, b in self.ports:
                    keep[1, (mid > a) & (mid < b)] = False
            uv = np.stack(np.broadcast_arrays(np.interp(s, arc_s, arc_q), -y), -1)
            for side_ in (0, 1):
                with k.mirror() if side_ else k.at():
                    if level is side and self.plates:
                        self._plating(k, s, y, p, n, uv + (side_ * 1.7, 0), surface, color, w, r, tint)
                    else:
                        sheet(k, p, n, uv + (side_ * 1.7, 0), surface, color, w + r, keep)

    # ---- shell plating ---------------------------------------------------------------------------------------------
    def _frames(self, s):
        """Four columns to every frame space, so that the plate can sink between the frames; marks and the round ends stay."""
        self.bays = int(round(self.L / self.plates[0])); g = np.arange(self.bays * 4 + 1) / (self.bays * 4)
        own = np.array(sorted({0.0, 1.0, *self.marks, *(x for x in s if x < .012)}))
        near = np.abs(g[:, None] - own[None]).min(1) < .3 / (self.bays * 4)
        return np.unique(np.concatenate([g[~near], own]))

    def plate(self, s, y):
        """(strake, plate) numbers at a place on the side. Butts are staggered from strake to strake."""
        s, y = np.broadcast_arrays(np.asarray(s, np.float64), np.asarray(y, np.float64)); yd = self.deck(s)
        j = np.clip(((y - self.low) / np.maximum(yd - self.low, .1) * self.strakes / 2), 0, (self.strakes + 1) // 2 - 1e-6).astype(int)
        return j, np.floor((s * self.bays + (j * 4) % self.plates[1] + 1e-6) / self.plates[1]).astype(int)

    def shade(self, k, s, y):
        """Brightness of the paint there: plates were painted, patched and bleached at different times."""
        if not self.plates:
            return np.ones(np.broadcast(s, y).shape)
        return np.vectorize(lambda a, b: 1 + k.rand(f"plate{a}.{b}", -1, 1) ** 3 * .23, otypes=[float])(*self.plate(s, y))

    def _plating(self, k, s, y, p, n, uv, surface, color, w, r, tint):
        """Plates with their own shade, hollows between the frames, and proud welds along seams and butts."""
        extra = len(y) - 1 - self.strakes; f = (s * self.bays) % 1; along = unit(np.gradient(p, axis=1)).astype(np.float64)
        mid = (s[1:] + s[:-1]) / 2; welds = []; w_ = max(.03, self.L / 1900)       # dirt and rust gather along the welds, wider on bigger plates
        for j in range((self.strakes + 1) // 2):
            top = min(len(y) - 1, extra + 2 * j + 2); a = 0 if j == 0 else extra + 2 * j; rows_ = slice(a, top + 1)
            height = np.array([0 if q in (a, top) else 1.0 for q in range(a, top + 1)])
            _, number = self.plate(mid, (y[a, 1:] + y[top, 1:]) / 2)
            for i in np.unique(number):
                c = np.nonzero(number == i)[0]; cols = slice(c[0], c[-1] + 2)
                bay = np.floor(s[cols] * self.bays - 1e-6).astype(int)
                deep = np.array([k.rand(f"bay{j}.{b}", .3, 1.4) for b in bay]) * self.plates[2] * smooth(.0, .06, s[cols])
                m = n[rows_, cols] + along[rows_, cols] * (np.outer(height, deep * np.sin(2 * np.pi * f[cols])))[..., None]
                shade = self.shade(k, mid[c[len(c) // 2]], (y[a, c[0]] + y[top, c[0]]) / 2)
                sheet(k, p[rows_, cols], unit(m), uv[rows_, cols] + (k.rand(f"cut{i}{j}") * 4, 0), surface, np.clip(color[rows_, cols] * shade, 0, 1),
                      w + r[rows_, cols] + k.rand(f"old{j}.{i}", -.03, .10))
                if c[0] > 0:                                           # butt weld at the forward edge of the plate
                    welds.append(np.stack([p[rows_, c[0]] + along[rows_, c[0]] * x + n[rows_, c[0]] * o for x, o in ((-w_, -.002), (0, .011), (w_, -.002))]))
            q = [np.interp(np.arange(0, len(s), 3), np.arange(len(s)), v) for v in (s, y[top])]
            line, nn = self.point(*q), self.normal(*q)
            if line[:, 0].max() > .1:
                welds.append(np.stack([line + (0, x, 0) + nn * o for x, o in ((-w_, -.002), (0, .011), (w_, -.002))]))
        for g in welds:
            m = loft_normals(g, np.broadcast_to((1.0, 0, 0), g.shape))
            sheet(k, g, m, g[..., [2, 1]], surface, np.multiply(tint, .78), .5)

    def bulwark(self, k, tint, floor=None, z0=None, z1=None, surface="painted-steel", wear=.25, cap=None, cap_size=(.06, .07), stays=0, depth=.42):
        """Inside of the bulwark from the deck (or the curve `floor`) to the plate edge, freeing port edges, cap rail and stays."""
        own = floor is None; floor = floor or self.deck
        a = 0 if z0 is None else float(self.s_of(z0, self.level(z0, floor))); b = 1 if z1 is None else float(self.s_of(z1, self.level(z1, floor)))
        s = np.unique(np.concatenate([[a, b], self.s[(self.s > a + 1e-4) & (self.s < b - 1e-4)]])); yt = self.top(s); yf = np.minimum(floor(s), yt)
        inner_rows = ([yf, np.minimum(yf + .06, yt), np.minimum(yf + .42, yt), yt] if k.detail == 0 else [yf, yt])
        y = np.stack(inner_rows); q = self.inner(s, y); n = -self.normal(s, y); mid = (s[1:] + s[:-1]) / 2
        keep = np.ones((len(y) - 1, len(s) - 1), bool); ports = [p for p in self.ports if own and p[0] > a and p[1] < b]
        for u, v in ports:
            keep[1, (mid > u) & (mid < v)] = False
        uv = np.stack(np.broadcast_arrays(self.z(s, yf), -y), -1)
        for side in (0, 1):
            with k.mirror() if side else k.at():
                sheet(k, q, n, uv, surface, tint, wear, keep)
                for u, v in ports:                                     # plate edge round the opening and two bars across it
                    c = s[(s >= u - 1e-9) & (s <= v + 1e-9)]; yo = self.deck(c); edge = [(yo + .06, 1), (yo + .42, -1)]
                    for yy, up in edge:
                        g = np.stack([self.point(c, yy), self.inner(c, yy)])
                        sheet(k, g, np.broadcast_to((0, up, 0), g.shape), g[..., [2, 0]], surface, tint, .5)
                    for e, f in ((u, 1), (v, -1)):
                        yy = self.deck(e) + np.array([.06, .42]); g = np.stack([self.point(e, yy), self.inner(e, yy)])
                        sheet(k, g, np.broadcast_to((0, 0, f), g.shape), g[..., [0, 1]], surface, tint, .5)
                    for h in (.18, .30):
                        k.pipe([self.inner(e, self.deck(e) + h, self.t / 2) for e in (u, (u + v) / 2, v)], .013, "metal", (.5, .5, .5), .6, 4,
                                caps=False)
                if stays and k.detail == 0:
                    lo, hi = self.z(a, float(floor(a))), self.z(b, float(floor(b)))
                    for i in range(1, int((hi - lo) / stays)):         # brackets that hold the plate upright
                        z = lo + i * stays; h = self.level(z, floor); e = self.s_of(z, h); t = float(self.top(e))
                        if any(u - .004 < e < v + .004 for u, v in ports) or t - h < .5 or abs(float(self.top(e + .004)) - float(self.top(e - .004))) > .0016 * self.L:
                            continue
                        foot, head = self.inner(e, h), self.inner(e, t); r = min((t - h) * depth, .7)
                        if foot[0] < .8:
                            continue
                        for f in (-.012, .012):
                            c = [foot + (0, 0, f), foot + (-r, 0, f), foot + (-r, .06, f), head + (-.05, -.02, f), head + (0, -.02, f)]
                            k.poly(c if f > 0 else c[::-1], surface, tint, wear)
        if cap is not None:
            self.cap(k, s, cap, cap_size, surface, wear)

    def cap(self, k, s, tint, size, surface, wear, line=None):
        """Flat rail on the plate edge, both sides."""
        if k.detail == 2:
            size = (.01, .03)
        o, h = size; yt = (line or self.top)(s); p, q = self.point(s, yt), self.inner(s, yt); n = unit(self.normal(s, yt) * (1, 0, 1))
        p, q = p + n * o, q - n * o; p[:, 0], q[:, 0] = np.maximum(p[:, 0], 0), np.maximum(q[:, 0], 0); up = np.array((0, h, 0))
        g = np.stack([p - up * .4, p + up, q + up, q - up * .4, p - up * .4])
        for side in (0, 1):
            with k.mirror() if side else k.at():
                k.grid(g[::-1], surface, tint, wear, 40)

    def deck_plate(self, k, tint, surface="painted-steel", wear=.25, line=None, z0=None, z1=None, camber=.12, across=1.5, hole=None, inset=True):
        """Deck between the plating. hole = (x, z0) leaves the middle strip |x| < x aft of z0 open."""
        line = line or self.deck
        a = 0 if z0 is None else float(self.s_of(z0, self.level(z0, line))); b = 1 if z1 is None else float(self.s_of(z1, self.level(z1, line)))
        extra = [float(self.s_of(hole[1], self.level(hole[1], line)))] if hole else []
        s = np.unique(np.concatenate([[a, b], extra, self.s[(self.s > a + 1e-4) & (self.s < b - 1e-4)]]))
        y = line(s); e = self.inner(s, y) if inset else self.point(s, y)
        slope = np.gradient(y, self.z(s, y))
        n_ = max(2, int(np.ceil(self.half * 2 / (across * (1, 2.5, 8)[k.detail])))); n_ += n_ % 2
        spans = [(np.linspace(-1, 1, n_ + 1), None)]
        if hole:
            spans = [(np.linspace(0, 1, n_ // 2 + 1), sgn) for sgn in (-1, 1)]
        for u, sgn in spans:
            x = np.outer(u, e[:, 0]) if sgn is None else None
            if sgn is not None:
                inner_edge = np.where(s >= extra[0] - 1e-9, hole[0], 0.0); x = sgn * (inner_edge + np.outer(u, e[:, 0] - inner_edge))
            v = x / np.maximum(e[:, 0], 1e-6); r = np.clip(e[:, 0] / self.half, 0, 1); rise = camber * r
            flat = np.where(s >= extra[0] - 1e-9, 0, 1) if hole else 1
            p = np.stack(np.broadcast_arrays(x, y + rise * (1 - v ** 2), e[:, 2]), -1)
            n = unit(np.stack(np.broadcast_arrays(2 * rise * v / np.maximum(e[:, 0], .2) * flat, 1.0, -slope), -1))
            if hole and s[-1] > extra[0]:                              # the step in the middle strip is not a face
                i = int(np.argmin(np.abs(s - extra[0])))
                fwd, aft = slice(0, i + 1), slice(i, None)
                pf = p.copy(); ef = e[:, 0]; pf[:, i, 0] = sgn * u * ef[i]; pf[:, i, 1] = y[i] + rise[i] * (1 - u ** 2)
                for part, sl in ((pf, fwd), (p, aft)):
                    sheet(k, part[:, sl], n[:, sl], part[:, sl][..., [2, 0]], surface, tint, wear)
            else:
                sheet(k, p, n, p[..., [2, 0]], surface, tint, wear)

    def transom(self, k, paint, surface="painted-steel", wear=.25, floor=None, ramp=None, rows=6):
        """Flat stern plate with its inside above the deck. ramp = (half width, height of the sill)."""
        floor = float((floor or self.deck)(1.0)); top, yk = float(self.top(1.0)), float(self.keel(1.0)); lo, hi = self.bands; d = k.detail
        zs = lambda y: self.z(1.0, y)
        levels = [(np.array([*self.aft, lo]), paint[0]), (np.array([lo, hi]), paint[1]),
                  (np.linspace(hi, floor, rows if d == 0 else 2), paint[2]), (np.linspace(floor, top, 3 if d == 0 else 2), paint[3])]
        for y, tint in levels:
            y = np.unique(np.concatenate([y, [v for v in (1.15, *(ramp or ())[1:]) if y[0] < v < y[-1]]]))
            b = self.breadth(1.0, y)
            for sgn in (-1, 1):
                for i in range(len(y) - 1):
                    start = ramp[0] if ramp and y[i] >= ramp[1] - 1e-6 else 0.0
                    u = np.linspace(0, 1, 4 if d == 0 else 2); yy = y[i:i + 2]; x = start + (b[i:i + 2, None] - start) * u
                    p = np.stack(np.broadcast_arrays(sgn * x, yy[:, None], zs(yy)[:, None]), -1); n = np.broadcast_to((0, -.1, 1), p.shape)
                    sheet(k, p, unit(n), np.stack([p[..., 0], -p[..., 1]], -1), surface, tint, wear)
                    if yy[0] >= floor - 1e-6:
                        q = p - (0, 0, self.t); q[..., 0] = np.clip(q[..., 0], -(b[i:i + 2, None] - self.t), b[i:i + 2, None] - self.t)
                        sheet(k, q, np.broadcast_to((0, 0, -1), q.shape), q[..., [0, 1]], surface, tint, wear)

    def strake(self, k, line, radius, tint, surface="painted-steel", wear=.35, z0=None, z1=None, sides=8, sink=.35):
        """Half-round rubbing strake along a curve of heights over s."""
        a = 0 if z0 is None else float(self.s_of(z0, self.level(z0, line))); b = 1 if z1 is None else float(self.s_of(z1, self.level(z1, line)))
        n = (34, 16, 8)[k.detail]; s = self.stations(k, n); s = a + (b - a) * s; y = line(s)
        p = self.point(s, y) + self.normal(s, y) * radius * sink
        p[p[:, 0] < 1e-6, 0] = 0
        for side in (0, 1):
            with k.mirror() if side else k.at():
                spar(k, p, radius, surface, tint, wear, (sides, 4, 3)[k.detail], k.detail == 0)
