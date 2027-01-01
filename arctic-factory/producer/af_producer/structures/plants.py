"""Families of plants and dead wood of the far north, as plain geometry."""
import numpy as np
from ..mesh import unit
from .families import family
from .harbour import _grain
from .houses_snow import FLOWN, SNOW
from .landmark_green import _spruce, blades
from .shapes import dice, drift

WILD = ("exploration", "survival", "adventure", "racing", "driving")
GREY, BIRCH, WILLOW = (.56, .53, .49), (.80, .79, .75), (.42, .33, .25)


@family("Spruce", WILD, height=(1.0, 25.0), spread=(.12, .4))
def conifer(k, height=8.0, spread=.24):
    """Under snow. `spread` is its widest reach as a share of its height."""
    _spruce(k, height, int(np.clip(9 + height, 9, 27)), 9, height * spread, "tree")


def _limb(k, a, way, long, thick, r, bend, tint, sides, snow, steps, taper=.55):
    """One bending branch, and its points and last direction."""
    p = [np.array(a, float)]; way = unit(np.array(way, float)[None])[0].astype(float)
    for _ in range(6):
        way = way + (r.rand(3) - .5) * bend + (0, .07, 0); way /= np.linalg.norm(way); p.append(p[-1] + way * long / 6)
    q = np.array(p[::steps]); ring = np.linspace(1, taper, len(q)) * thick
    if sides:
        f = unit(np.gradient(q, axis=0)).astype(float); u = unit(np.cross(f, (.31, .1, .95))).astype(float); v = np.cross(f, u); t = np.arange(sides) * 2 * np.pi / sides
        k.grid(q[:, None] + (np.cos(t)[None, :, None] * u[:, None] + np.sin(t)[None, :, None] * v[:, None]) * ring[:, None, None], "foliage", tint, .2, 70, close=True)
        if snow and k.detail == 0:
            m = np.linspace(-1, 1, 4); s = unit(np.cross(f, (0, 1, 0))).astype(float); flat = np.clip(1.15 - np.abs(f[:, 1]), 0, 1)
            g = q[:, None] + s[:, None] * (m * .95)[None, :, None] * ring[:, None, None]; g[..., 1] += ring[:, None] * (.5 + .9 * (1 - m ** 2)) * flat[:, None] + (.03 * flat - .03)[:, None]
            k.grid(g.transpose(1, 0, 2)[::-1], SNOW, FLOWN, .1, crease=80)
    return p, way


@family("Bare tree", WILD, height=(1.5, 18.0), form=("birch", "dead", "windswept"), snowy=bool)
def bare_tree(k, height=6.0, form="birch", snowy=True):
    d = k.detail; r = dice(k, "tree"); tips = []; tint = BIRCH if form == "birch" else GREY; lean = .55 if form == "windswept" else .05
    def grow(a, way, long, thick, level):
        last = (3, 2, 1)[d] if form != "dead" else (2, 2, 1)[d]
        p, end = _limb(k, a, way, long, thick, r, .34 if form == "birch" else .6, tint if level < 2 else tuple(c * .55 for c in tint), ((10, 6, 4, 3), (5, 3, 3, 0), (4, 3, 0, 0))[d][level], snowy and level < 3, (1, 2, 3)[d])
        kids = {"birch": (11, 5, 4, 0), "dead": (7, 3, 0, 0), "windswept": (9, 5, 4, 0)}[form][level]
        seeds = r.randint(1 << 30, size=max(kids, 1))
        for i in range(kids):
            r.seed(seeds[i]); s = .28 + .70 * (i + .5) / kids if level == 0 else .25 + .75 * (i + 1) / kids; j = min(5, int(s * 6 - 1e-6)); at = p[j] + (p[j + 1] - p[j]) * (s * 6 - j)
            turn = 2.4 * i + r.rand(); q = unit(np.cross(end, (np.cos(turn), .25, np.sin(turn)))[None])[0].astype(float); size = long * (.46 if level == 0 else .55) * (1.15 - .55 * s) * (.7 + .5 * r.rand())
            go = end * .75 + q + (lean * 1.3, .1, 0); go_thick = thick * (.42 if level == 0 else .5) * (1.1 - .4 * s)
            if level + 1 <= last:
                grow(at, go, size, go_thick, level + 1)
            tips.append((at, go, size))
    k.lathe([(height * .035, -1.1), (height * .026, 0), (height * .021, height * .05)], "foliage", tuple(c * .7 for c in tint), .3, (10, 6, 4)[d])
    grow((0, 0, 0), (lean, 1, 0), height * .95, height * .019, 0)
    if form != "dead" and tips:
        at, go, long = (np.array(x) for x in zip(*tips)); each = (5, 4, 3)[d]; at, go, long = (np.repeat(x, each, 0) for x in (at, go, long)); z = r.rand(len(at), 7)
        blades(k, at + unit(go) * (z[:, :1] * .8 * long[:, None]), go + (z[:, 1:4] - .5) * 1.3, z[:, 4:7] - .5 + (0, .8, 0), long * (.35 + .4 * z[:, 0]), np.maximum(.012, height * (.0022, .005, .011)[d]), WILLOW, .05, .75 + .5 * z[:, 5])
    if snowy:
        drift(k, [(-.6, 0, .1), (.6, 0, -.1)], 1.3, .28, "foot")


@family("Low shrub", ("exploration", "survival", "settlement"), height=(.2, 2.0), berries=bool)
def shrub(k, height=.7, berries=False):
    """Dwarf willow or birch: many thin stems from one foot."""
    d = k.detail; r = dice(k, "shrub"); n = (46, 20, 9)[d]; z = r.rand(n, 8); a = z[:, 0] * 2 * np.pi; go = np.stack([np.cos(a), .5 + 1.6 * z[:, 1], np.sin(a)], 1); long = height * (.6 + .5 * z[:, 2])
    k.lathe([(.05 * height, -.95), (.10 * height, 0), (0, .12 * height)], "foliage", WILLOW, .3, (7, 5, 3)[d]); ends = []
    for i in range(n):
        g = unit(go[i][None])[0].astype(float); mid = g * long[i] * .55; end = mid + (g + (0, .5, 0)) * long[i] * .38; ends.append((mid, end))
        if d < 2:
            k.pipe([(0, -.05, 0), mid, end], height * .010 * (1, 1.6)[d], "foliage", tuple(c * (.7 + .5 * z[i, 3]) for c in WILLOW), .2, (4, 3)[d], caps=False)
    each = (9, 4, 4)[d]; root = np.repeat([e[0] + (e[1] - e[0]) * .4 for e in ends], each, 0); way = np.repeat([e[1] - e[0] for e in ends], each, 0); z = r.rand(len(root), 7)
    at = root + way * z[:, :1] * .6; blades(k, at, way + (z[:, 1:4] - .5) * height * .9, z[:, 4:7] - .5 + (0, .8, 0), height * (.20 + .18 * z[:, 0]), height * (.010, .03, .07)[d], WILLOW, .05, .7 + .6 * z[:, 5])
    if berries and d == 0:
        for p in at[::4]:
            k.lathe([(0, -.012), (.011, 0), (0, .012)], "moulded", (.60, .05, .05), .1, 5, p)
    drift(k, [(-height * .5, 0, 0), (height * .5, 0, .05)], height * 1.2, height * .22, "foot")


@family("Winter grass", ("exploration", "survival", "settlement"), size=(.3, 3.0), height=(.15, 1.0))
def grass(k, size=.9, height=.4):
    """A tussock of dry stalks that come through the snow."""
    d = k.detail; r = dice(k, "grass"); n = int((420, 120, 26)[d] * min(3, size ** 1.2)); z = r.rand(n, 8); a = z[:, 0] * 2 * np.pi; far = size / 2 * z[:, 1] ** .6
    root = np.stack([np.cos(a) * far, 0 * a - .04, np.sin(a) * far], 1); way = np.stack([np.cos(a) * far * .9 / size + (z[:, 2] - .3) * .55, 1 + 0 * a, np.sin(a) * far * .9 / size + (z[:, 3] - .5) * .5], 1)
    blades(k, root, way, z[:, 4:7] - .5, height * (.5 + .6 * z[:, 7]) * (1 - .4 * z[:, 1]), np.maximum(.006, height * (.018, .035, .10)[d]), (.62, .52, .33), .22, .7 + .6 * z[:, 2])
    k.cylinder((0, -.9, 0), (0, -.02, 0), size * .2, "foliage", (.2, .17, .12), .3, (7, 5, 3)[d])


@family("Log", ("survival", "platformer", "puzzle", "settlement"), rests=True, length=(.4, 12.0), radius=(.06, .7), snowy=bool)
def log(k, length=3.0, radius=.2, snowy=True):
    """A felled trunk along X with sawn ends."""
    d = k.detail; n, m = ((15, 16), (4, 8), (2, 5))[d]; x = np.linspace(-length / 2, length / 2, n); t = np.arange(m) * 2 * np.pi / m; off = np.array([k.rand(i, -.05, .05) for i in range(16)]) * radius * 2; s = np.interp(x, np.linspace(-length / 2, length / 2, 16), off)
    w = radius * (1.06 - .12 * (x / length + .5)); ridge = 1 + (.045 * np.sin(t * 7) + .03 * np.sin(t * 11 + 2) if d == 0 else 0 * t)
    g = np.stack([np.broadcast_to(x[:, None], (n, m)), radius * .94 + s[:, None] + np.cos(t) * ridge * w[:, None], np.sin(t) * ridge * w[:, None]], -1)
    k.grid(g, "foliage", (.42, .36, .30), .4, 60, close=True)
    for q, e in ((-1, -1), (0, 1)):
        p = g[-1] if e > 0 else g[0]; k.poly(p if e > 0 else p[::-1], "timber", (.84, .70, .50), .25)
    for i in range(int(length * 1.4) if d == 0 else 0):                                     # where branches were
        a, u = k.rand(("k", i), -1.4, 1.4), k.rand(("u", i), -.45, .45) * length; c = np.array([u, radius * .94 + np.cos(a) * radius * .9, np.sin(a) * radius * .9]); k.cylinder(c, c + np.array([.1, np.cos(a), np.sin(a)]) * radius * .55, radius * .16, "timber", (.62, .52, .40), .4, 7)
    if snowy and d < 2:
        m = (9, 4)[d]; q = np.linspace(-1.05, 1.05, m); X, Q = np.meshgrid(x * .97, q); h = np.interp(X, x, s) + radius * .94 + np.cos(Q * .8) * radius + (.05 + .22 * radius) * (1 - Q ** 2 / 1.11) - .02
        k.grid(np.stack([X, h, -np.sin(Q * .8) * radius * 1.03], -1), SNOW, FLOWN, .1, 80)


@family("Stump", ("survival", "platformer", "settlement"), radius=(.08, .8), height=(.15, 1.5))
def stump(k, radius=.24, height=.45):
    d = k.detail; m = (20, 9, 5)[d]; t = np.arange(m) * 2 * np.pi / m; rows = [(-.95, 1.5), (0, 1.55), (height * .25, 1.16), (height * .6, 1.02), (height, 1.0)]; root = .22 * np.maximum(0, np.sin(t * 2.5 + 1)) + .10 * np.sin(t * 4)
    g = np.array([np.stack([np.sin(t) * radius * (w + root * (w - 1) * 1.6 + .03 * np.sin(t * 9)), np.full(m, y + (.05 * radius * np.sin(t) if y == height else 0)), np.cos(t) * radius * (w + root * (w - 1) * 1.6 + .03 * np.sin(t * 9))], 1) for y, w in rows])
    k.grid(g, "foliage", (.42, .36, .30), .4, 60, close=True); k.poly(g[-1], "timber", (.82, .68, .48), .3)
    drift(k, [(-radius * 2, 0, .1), (radius * 2, 0, .1)], radius * 3.4, radius * .7, "foot")


@family("Driftwood", ("exploration", "survival", "boating"), rests=True, length=(.6, 8.0), pieces=(1, 9))
def driftwood(k, length=2.4, pieces=4):
    """Bleached trunks that the sea has left."""
    d = k.detail; r = dice(k, "drift")
    for i in range(pieces):
        z = r.rand(8); long = length * (1 if i == 0 else .35 + .5 * z[0]); w = long * (.028 + .02 * z[1]) + .015; a = z[2] * 1.1 - .55 + (1.2 if i % 3 == 2 else 0); c = np.array([(z[3] - .5) * length * .4 * (i > 0), w + (i % 2) * length * .03, (i - pieces / 2) * length * .09])
        way = np.array([np.cos(a), (.06 if i % 2 else 0), np.sin(a)]); side = np.array([-np.sin(a), 0, np.cos(a)]); n = (6, 3, 1)[d]
        p = [c + way * long * (u - .5) + side * long * .05 * np.sin(u * 5 + z[4] * 6) + (0, .03 * long * np.sin(u * 4 + z[5] * 6) ** 2, 0) for u in np.linspace(0, 1, n + 1)]
        with _grain(k, f"d{i}"):
            k.pipe(p, w, "timber", (.86, .84, .79), .6, (9, 5, 3)[d])
            if d == 0 and i < 3:
                for j in range(3):
                    q = p[1 + j]; k.pipe([q, q + side * (1 if j % 2 else -1) * long * .10 + (0, long * .05, 0), q + side * (1 if j % 2 else -1) * long * .16 + (0, long * .11, 0) + way * .05], w * .35, "timber", (.84, .82, .77), .6, 5)
