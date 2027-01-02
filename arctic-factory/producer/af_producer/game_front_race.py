"""The glacier of Ice Race along the course through the pack ice, made with the calving front of AF-GLACIER-001 (``icefront``).

    python -m af_producer.game_front_race --out FILE.glb

Metres along the foot of the wall (x, seen from the glacier, so against the way the boats go), up (y) and back into the ice (z).
The game bends this along its shore. Two stretches come down during a race. For each the file holds what falls (``front-N``) and
the fresh break behind it (``scar-N``), which starts where the front was; the rest is ``stay``.
Each mesh has places, directions and ``_AIR`` (how deep and blue the ice is), and no pictures.
"""
import argparse
import json
from pathlib import Path

import numpy as np

from .fields import F, perlin
from .fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft
from .game_front import SCALE, pack
from .icefront import Front
from .terrain import TERMINUS_Z, centreline

LONG = F(133.17)                                     # of the foot, as the game measures it; its test compares the two
FALLS = ((25.55, 68.61), (80.70, 105.60))            # what comes down, in metres along the course
HIGH, FOOT, BACK = F(16.5), F(-1.6), F(47)
SEED = 2031


def rise(x):
    """The wall comes up out of the coast at both ends."""
    end = np.clip(np.minimum(x, LONG - x) / (LONG * F(.16)), 0, 1)
    return (np.sqrt(end * (2 - end)) * (F(.90) + F(.16) * perlin(x / 31, x * 0, SEED))).astype(F)


def line(x):
    """How far the towers stand back from the foot, never nearer than the rules of the game allow."""
    return (F(1.1) * (1 + perlin(x / 17, x * 0, SEED + 1)) + 7 * (1 - np.minimum(rise(x) / F(.9), 1))).astype(F)


def crown(x, z):
    """The snow behind the front: it climbs a little, and goes down behind everything that can be seen."""
    return (HIGH * rise(x) * (F(.70) + F(.32) * soft(6, 26, z)) + F(1.1) * perlin(x / 13, z / 11, SEED + 2) * soft(0, .5, rise(x)) - (HIGH + 6) * soft(26, 46, z)).astype(F)


def notch(p, n):
    """Metres inside the part that falls. Hollow, deepest in the middle and above the foot."""
    x, y, z = p.T; a, b = FALLS[n]; a, b = LONG - F(b), LONG - F(a); wave = F(.9) * perlin(y / 3.1, x * 0 + n, SEED + 20) + F(.5) * perlin(y / 1.1, z / 2, SEED + 21)
    side = np.minimum(x - a, b - x) + wave * soft(0, 3, y) + 1.1 * soft(7, 12, y)      # wider and deeper at the top, where a cut leaves thin splinters
    deep = F(1.4) + 8.2 * soft(0, 7, side) * soft(-.5, 5, y) * (F(.75) + F(.25) * perlin(x / 8, y / 7, SEED + 22 + n)) + 1.6 * soft(8, 12, y)
    return np.minimum(side, line(x) + deep - z).astype(F)


class Towers(Front):
    """Towers as in the fjord, but the cracks between them gape wider, so that they read as towers from a boat close by; none has lost so much that the land shows over it."""

    def towers(self, i, j):
        t = super().towers(i, j); lift = np.maximum(F(38) - t["top"], 0) * F(.85)
        return {**t, "top": t["top"] + lift, "h": t["h"] + lift, "back": t["back"] * F(.40)}

    def plan(self, x, z):
        m = super().plan(x, z); m["walls"] = [(e, nx, nz, wide * F(1.5) + F(.9), deep * F(1.5), tip) for e, nx, nz, wide, deep, tip in m["walls"]]; return m


class Wall:
    """Broken towers in front of a body of ice under snow."""

    def __init__(self):
        self.axis = F(centreline(TERMINUS_Z)); to = lambda u: -u / SCALE
        self.front = Towers(lambda u: -line(to(u)) * SCALE, lambda u, l: HIGH * SCALE * F(1.12) * rise(to(u)) + 5 * perlin(u / 60, l / 60, SEED + 3) - 80 * soft(20, 75, l), lambda u, l: 0 * u, SEED)
        self.big, self.small = Breaks((2.3, 4.0, 2.0), SEED + 7), Breaks((.9, 1.4, .9), SEED + 8)

        self.stout = None; self.stout = self.slender()

    def slender(self, step=.4, r=3):
        """Share of ice in a cube of 2.8 m around each place of a lattice. Needles that no glacier keeps standing have hardly any."""
        low = np.array([-2, FOOT - 2, -2], F); axes = [(a + np.arange(int((b - a) / step)) * step).astype(F) for a, b in zip(low, (LONG + 2, 26, 22))]
        b = (self.grid(axes[0][:, None, None], axes[1][None, :, None], axes[2][None, None, :]) > 0).astype(F)
        for k in range(3):
            b = np.moveaxis(b, k, 0); c = np.cumsum(np.concatenate([np.repeat(b[:1], r + 1, 0), b, np.repeat(b[-1:], r, 0)]), 0, dtype=np.float64); b = np.moveaxis(((c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)).astype(F), 0, k)
        return low, F(step), b

    def sturdy(self, x, y, z):
        """Above 0 where enough ice stands around a place, roughly in metres; only asked in the front."""
        low, step, b = self.stout; q = [np.clip((v - l) / step, 0, n - F(1.001)) for v, l, n in zip((x, y, z), low, b.shape)]; i = [v.astype(int) for v in q]; f = [v - k for v, k in zip(q, i)]; s = 0
        for c in np.ndindex(2, 2, 2):
            s = s + b[i[0] + c[0], i[1] + c[1], i[2] + c[2]] * abs(1 - c[0] - f[0]) * abs(1 - c[1] - f[1]) * abs(1 - c[2] - f[2])
        return ((s - F(.085)) * 6 + 9 * soft(18, 21, z) + 9 * soft(1, 0, y)).astype(F)

    def there(self, x, y, z):
        return self.axis - SCALE * x, SCALE * y, TERMINUS_Z - SCALE * z

    def plain(self, x, y, z):
        face = z - line(x) - F(5.9) - F(1.1) * perlin(x / 6, y / 7, SEED + 4)
        return np.minimum(face, crown(x, z) - y).astype(F)

    def limits(self, x, y, z):
        v = np.minimum(np.minimum(z - F(.02), BACK - z), np.minimum(y - FOOT, np.minimum(x, LONG - x))).astype(F)
        return v if self.stout is None else np.minimum(v, self.sturdy(x, y, z))

    def grid(self, x, y, z):
        u, v, w = self.there(x, y, z); gx, gz = np.meshgrid(u.ravel(), w.ravel(), indexing="ij"); m = Front._lift(self.front.plan(gx.ravel(), gz.ravel()), gx.shape)
        return np.minimum(np.maximum(self.front.envelope(m, u.astype(F), v.astype(F), w.astype(F)) / SCALE, self.plain(x, y, z)), self.limits(x, y, z))

    def body(self, p):
        """``plain``, its face broken like the towers and its top smooth under snow."""
        f = numeric(lambda q: self.plain(*q.T), p, .05); near = soft(8, 4, p[:, 2] - line(p[:, 0]))
        f = blend(f, self.big.field(p, lambda q: self.plain(*q.T) > .5), .9 * near, 1.5)
        return blend(f, self.small.field(p, lambda q: self.plain(*q.T) > .25), .7 * near * soft(-.1, .5, noise3(p, (4, 6, 4), SEED + 9)), .5)

    def field(self, p):
        v, g = [], []
        for s in range(0, len(p), 400000):
            q = p[s:s + 400000]; a, b = self.front.field(np.stack(self.there(*q.T), 1).astype(F)); a = a / SCALE; b = b * F([-1, 1, -1])
            for (c, d), least in ((self.body(q), False), (numeric(lambda o: self.limits(*o.T), q, .05), True)):
                k = c < a if least else c > a
                a = np.where(k, c, a); b = np.where(k[:, None], d, b)
            v.append(a.astype(F)); g.append(b.astype(F))
        return np.concatenate(v), np.concatenate(g)

    def scar(self, n):
        """The ice after part ``n`` has gone: field and cheap field."""
        rough, fine = Breaks((2.1, 3.2, 1.9), SEED + 30 + n), Breaks((.8, 1.2, .8), SEED + 40 + n)
        def cut(p):
            f = numeric(lambda q: -notch(q, n), p, .05)
            f = blend(f, rough.field(p, lambda q: notch(q, n) < -.5), .9, 1.3)
            return blend(f, fine.field(p, lambda q: notch(q, n) < -.2), .7, .45)
        def field(p):
            (a, b), (c, d) = self.field(p), cut(p); k = c < a
            return np.where(k, c, a).astype(F), np.where(k[:, None], d, b).astype(F)
        def grid(x, y, z):
            full = np.stack([np.broadcast_to(v, np.broadcast_shapes(x.shape, y.shape, z.shape)).ravel() for v in (x, y, z)], 1)
            return np.minimum(self.grid(x, y, z), -np.concatenate([notch(full[s:s + 2000000], n) for s in range(0, len(full), 2000000)]).reshape(np.broadcast_shapes(x.shape, y.shape, z.shape)))
        return grid, field


def split(q, more, tri, value):
    """Cuts triangles where ``value`` per point changes sign: (points, other numbers, triangles inside, triangles outside)."""
    s = value > 0; count = s[tri].sum(1); whole = [tri[count == 3], tri[count == 0]]; some = tri[(count == 1) | (count == 2)]; one = s[some].sum(1) == 1
    alone = np.argmax(s[some] == one[:, None], 1); a, b, c = (some[np.arange(len(some)), (alone + k) % 3] for k in range(3)); base = len(q)
    def middle(i, j):
        t = (value[i] / (value[i] - value[j]))[:, None]; lower = (i < j)[:, None]; t2 = (value[j] / (value[j] - value[i]))[:, None]      # both sides of an edge give the same point
        return np.where(lower, q[i] + (q[j] - q[i]) * t, q[j] + (q[i] - q[j]) * t2), more[i] + (more[j] - more[i]) * t
    (ab, mab), (ac, mac) = middle(a, b), middle(a, c); n = len(some); i, j = base + np.arange(n), base + n + np.arange(n)
    tip, rest = np.stack([a, i, j], 1), np.concatenate([np.stack([i, b, c], 1), np.stack([i, c, j], 1)]); two = np.tile(one, 2)
    return np.concatenate([q, ab, ac]), np.concatenate([more, mab, mac]), np.concatenate([whole[0], tip[one], rest[~two]]), np.concatenate([whole[1], tip[~one], rest[two]])


def coloured(q, nrm, look, fresh):
    """How deep the ice looks: blue in cracks and where a piece came off lately, white where snow and air lie in it."""
    near, wide = look(q, nrm); f = q.astype(F); steep = soft(.55, .1, nrm[:, 1]); hidden = 1 - np.clip(.40 * soft(.30, .80, near) + .60 * soft(.38, .80, wide), 0, 1)
    new = soft(.15, .45, noise3(f, (8, 10, 8), SEED + 10)) * steep; run = soft(.05, .5, perlin(f[:, 0] / 1.9, f[:, 1] / 16, SEED + 11)) * steep
    v = np.clip(hidden + (.36 * new + .28 * run + .30 * fresh) * (1 - hidden), 0, 1)
    return np.stack([v, 0 * v, 0 * v], 1)


def build(step, most):
    """{name: (points, directions, air, triangles)}"""
    wall = Wall(); low, high = (-1, FOOT - 1, -1), (LONG + 1, 24, BACK + 1); ends = [(LONG - F(b), LONG - F(a)) for a, b in FALLS]
    p, tri, inside = contour(wall.grid, wall.field, low, high, step, 1.5 + step); p, tri = largest(p, tri, 400); look = openness(inside, low, step, (1.5, 5.0)); move = F(.02)
    def simpler(p, tri, move, longest=3.5):
        away = soft(3, 22, p[:, 2] - line(p[:, 0].astype(F))); below = p[:, 1] < -.9; falls = np.maximum.reduce([soft(-2, 0, np.minimum(p[:, 0] - a, b - p[:, 0])) for a, b in ends]) * (away < .4)
        return decimate(p, tri, move * (1 + 5 * away) + .2 * below, np.where(below, 9, longest + 5 * away) * (1 - falls) + np.minimum(1.9, longest) * falls)[:2]
    while True:
        p, tri = simpler(p, tri, move)
        if len(tri) <= most:
            break
        move *= F(1.15)
    parts = {}
    def finish(name, q, more, tri, least=80):
        _, same = np.unique(np.round(q * 1e4).astype(np.int64), axis=0, return_inverse=True); same = same.reshape(-1); label = np.arange(same.max() + 1)      # without the flakes that a cut leaves in the air
        while True:
            m = label[same[tri]].min(1); new = label.copy()
            for k in range(3):
                np.minimum.at(new, same[tri[:, k]], m)
            new = new[new]
            if (new == label).all():
                break
            label = new
        own = label[same[tri[:, 0]]]; tri = tri[np.bincount(own, minlength=len(label))[own] >= least]
        used, tri = np.unique(tri, return_inverse=True); n = more[used, :3]; parts[name] = (q[used], n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9), more[used, 3:], tri.reshape(-1, 3))
    def seen(p, tri):
        n = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; c = p[tri].mean(1)
        return tri[~((n[:, 1] < -.9) & (c[:, 1] < FOOT + .3) | (n[:, 2] > .9) & (c[:, 2] > BACK - .5) | (p[tri][:, :, 1].max(1) < -1.2))]
    src, nrm, tri = shade(p, seen(p, tri)); q = p[src]; more = np.concatenate([nrm, coloured(q, nrm, look, 0)], 1)
    for n, (a, b) in enumerate(ends):
        q, more, gone, tri = split(q, more, tri, notch(q.astype(F), n) - F(.35)); finish(f"front-{n}", q, more, gone)
        grid, field = wall.scar(n); box = (a - 2, FOOT - 1, -1), (b + 2, 24, 15)
        v, t, hollow = contour(grid, field, box[0], box[1], step, 1.5 + step); v, t = simpler(*largest(v, t, 200), move)
        c = v[t].mean(1); t = seen(v, t[(c[:, 0] > a - 1.5) & (c[:, 0] < b + 1.5) & (c[:, 2] < 14.4)])
        src, m, t = shade(v, t); v = v[src]; m = np.concatenate([m, coloured(v, m, openness(hollow, box[0], step, (1.5, 5.0)), 1)], 1)
        at = v.astype(F); v, m, t, _ = split(v, m, t, np.where((ice := wall.field(at)[0]) > .1, ice, np.minimum(ice + F(.06), notch(at, n) + F(.35)))); finish(f"scar-{n}", v, m, t, 1)      # what was inside the ice, and a narrow rim so that no gap shows
    finish("stay", q, more, tri, 25)
    return parts, float(move)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", type=Path, required=True); parser.add_argument("--step", type=float, default=.2); parser.add_argument("--triangles", type=int, default=60000)
    a = parser.parse_args(); parts, move = build(a.step, a.triangles); pack(a.out, parts, "af_producer.game_front_race")
    print(json.dumps(dict(bytes=a.out.stat().st_size, moved=round(move, 3), **{k: dict(triangles=len(t), points=len(p), low=p.min(0).round(2).tolist(), high=p.max(0).round(2).tolist()) for k, (p, _, _, t) in parts.items()})))


if __name__ == "__main__":
    main()
