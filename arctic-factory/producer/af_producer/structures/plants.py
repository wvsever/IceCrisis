"""Families of plants and dead wood of the far north, as plain geometry."""
import numpy as np
from ..mesh import unit
from .families import COLOUR, PALETTE, family
from .harbour import _grain
from .houses_snow import FLOWN, SNOW
from .landmark_green import blades
from .shapes import dice, drift
from .spruce import spruce_tree
from .surfaces import INDEX

WILD = ("exploration", "survival", "adventure", "racing", "driving")
GREY, BIRCH, WILLOW = (.74, .71, .67), (.78, .765, .73), (.60, .45, .34)      # birch bark is drawn smooth; the texture of foliage darkens the others
TWIG = (.44, .33, .29)
LEAF = {"green": (.50, .70, .24), "spring": (.74, .90, .34), "yellow": (1.0, .80, .18), "orange": (1.0, .50, .12), "red": (.88, .20, .11), "brown": (.64, .42, .25)}      # bright, as the texture takes two thirds of the light
LEAVES = ("none", *LEAF)
BARK = {"birch": BIRCH, "grey": GREY, "dark": (.34, .27, .23), "red": (.56, .33, .22)}


def _leaves(k, at, go, long, r, colour, each, size, full=1.0):
    """Small leaves along twigs; a few are of the next colour, as no tree turns all at once."""
    each = (each, max(1, each // 3), 1)[k.detail]; at, go, long = (np.repeat(x, each, 0) for x in (at, go, long)); z = r.rand(len(at), 8); few = z[:, 7] < full; at, go, long, z = at[few], go[few], long[few], z[few]
    names = list(LEAF); other = names[min(len(names) - 1, names.index(colour) + 1)]; grow = (1, 1.9, 3.6)[k.detail]
    for pick, name in ((z[:, 6] < .82, colour), (z[:, 6] >= .82, other)):
        q = z[pick]; way = go[pick] * .4 + (q[:, 1:4] - .5) * 2.2 - (0, .5, 0)
        blades(k, at[pick] + go[pick] * (q[:, :1] * long[pick, None]), way, q[:, 3:6] - .5 + (0, .9, 0), size * grow * (.7 + .6 * q[:, 0]), size * grow * .72, LEAF[name], .15, .65 + .7 * q[:, 5])


@family("Spruce", WILD, height=(1.0, 25.0), spread=(.12, .4), load=(.0, 1.0), needles=("spruce", "blue", "pale", "olive", "larch"), drifted=bool)
def conifer(k, height=8.0, spread=.24, load=1.0, needles="spruce", drifted=True):
    """Under snow, as much as `load` says. `spread` is its widest reach as a share of its height; a `larch` has turned yellow."""
    first = len(k.chunks); spruce_tree(k, height, height * spread, load=load)
    if needles != "spruce":
        recolour(k, first, NEEDLES[needles])
    drifted and drift(k, [(-.3, 0, .05), (.3, 0, -.05)], .5 + height * spread, .12 + .02 * height, "foot")


NEEDLES = {"blue": (.80, 1.02, 1.45), "pale": (1.45, 1.35, 1.25), "olive": (1.5, 1.15, .7), "larch": (4.2, 2.3, .7)}


def recolour(k, first, times):
    """Multiply the green of what was drawn since chunk `first`; bark, which is no green, and snow stay."""
    for i in range(first, len(k.chunks)):
        c = list(k.chunks[i]); t = np.array(c[3], float)
        green = (c[4] == INDEX["foliage"]) & (t[:, 1] > t[:, 0])
        if green.any():
            t[green, :3] = np.clip(t[green, :3] * times, 0, 1); c[3] = t.astype(c[3].dtype); k.chunks[i] = type(k.chunks[i])(c)


def _limb(k, a, way, long, thick, r, bend, tint, sides, snow, steps, taper=.55, surface="foliage"):
    """One bending branch, and its points and last direction."""
    p = [np.array(a, float)]; way = unit(np.array(way, float)[None])[0].astype(float)
    for _ in range(6):
        way = way + (r.rand(3) - .5) * bend + (0, .07, 0); way /= np.linalg.norm(way); p.append(p[-1] + way * long / 6)
    q = np.array(p[::steps]); ring = np.linspace(1, taper, len(q)) * thick
    if sides:
        f = unit(np.gradient(q, axis=0)).astype(float); u = unit(np.cross(f, (.31, .1, .95))).astype(float); v = np.cross(f, u); t = np.arange(sides) * 2 * np.pi / sides
        k.grid(q[:, None] + (np.cos(t)[None, :, None] * u[:, None] + np.sin(t)[None, :, None] * v[:, None]) * ring[:, None, None], surface, tint, .2, 70, close=True)
        if snow and k.detail == 0:
            m = np.linspace(-1, 1, 4); s = unit(np.cross(f, (0, 1, 0))).astype(float); flat = np.clip(1.15 - np.abs(f[:, 1]), 0, 1)
            g = q[:, None] + s[:, None] * (m * .95)[None, :, None] * ring[:, None, None]; g[..., 1] += ring[:, None] * (.5 + .9 * (1 - m ** 2)) * flat[:, None] + (.03 * flat - .03)[:, None]
            k.grid(g.transpose(1, 0, 2)[::-1], SNOW, FLOWN, .1, crease=80)
    return p, way


def _marks(k, path, thick, r):
    """Dark bands and scars that go part of the way round the white bark of a birch."""
    n = (90, 0, 0)[k.detail]; z = r.rand(90, 5)[:n]
    if not n:
        return
    p = np.array(path); s = z[:, 0] ** 1.5 * .8 * (len(p) - 1); i = s.astype(int); f = (s - i)[:, None]; way = unit(p[i + 1] - p[i]).astype(float); ring = np.linspace(1, .22, len(p)) * thick; w = ring[i] * (1 - f[:, 0]) + ring[i + 1] * f[:, 0]
    c, a = p[i] * (1 - f) + p[i + 1] * f, z[:, 1] * 2 * np.pi; u = unit(np.cross(way, (.31, .1, .95))).astype(float); v = np.cross(way, u); e = np.linspace(-1, 1, 5); wide, high = .25 + .9 * z[:, 2] ** 2, .004 + .016 * z[:, 3] ** 3
    for j in range(n):
        t = a[j] + e * wide[j]; out = np.cos(t)[:, None] * u[j] + np.sin(t)[:, None] * v[j]; edge = way[j] * (high[j] * np.sqrt(1.02 - e ** 2))[:, None]; mid = c[j] + out * (w[j] * 1.02 + .002)
        k.grid(np.stack([mid - edge, mid + edge]), "moulded", (.13, .12, .115), .3, both=True)


@family("Bare tree", WILD, height=(1.5, 18.0), form=("birch", "dead", "windswept"), snowy=bool, leaves=LEAVES, full=(.1, 1.0), bark=("usual", *BARK), stems=(1, 5))
def bare_tree(k, height=6.0, form="birch", snowy=True, leaves="none", full=.8, bark="usual", stems=1):
    """`leaves` is their colour and `full` how many still hang; `stems` is how many trunks rise from one foot."""
    d = k.detail; r = dice(k, "tree"); tips = []; live = form != "dead"; tint = BARK[bark] if bark != "usual" else BIRCH if live else GREY; lean = .55 if form == "windswept" else .05
    def grow(a, way, long, thick, level):
        last = (2, 1, 1)[d] if live else (2, 2, 1)[d]
        pale = live and (level == 0 or level == 1 and thick > .02)
        p, end = _limb(k, a, way, long, thick, r, (.20, .30, .42, .42)[level] if live else .6, tint if level == 0 or not live else tuple(c * .80 for c in tint) if pale else TWIG, ((10, 5, 3, 3), (5, 3, 0, 0), (4, 3, 0, 0))[d][level],
                       snowy and level < (2 if live else 3), (1, 2, 3)[d], .22 if live and level == 0 else .45, "moulded" if pale else "foliage")
        if live and level == 0 and bark in ("usual", "birch"):
            _marks(k, p, thick, r)
        kids = {"birch": (21, 7, 4, 0), "dead": (8, 4, 0, 0), "windswept": (17, 7, 4, 0)}[form][level]
        seeds = r.randint(1 << 30, size=max(kids, 1))
        for i in range(kids):
            r.seed(seeds[i]); s = .28 + .70 * (i + .5) / kids if level == 0 else .25 + .75 * (i + 1) / kids; j = min(5, int(s * 6 - 1e-6)); at = p[j] + (p[j + 1] - p[j]) * (s * 6 - j)
            turn = 2.4 * i + r.rand(); q = unit(np.cross(end, (np.cos(turn), .25, np.sin(turn)))[None])[0].astype(float); size = long * ((.38 if live else .46) if level == 0 else .50 if live else .55) * (1.15 - (.72 if live else .55) * s) * (.65 + .55 * r.rand())
            go = end * (.95 if live else .75) + q + (lean * 1.3, .1, 0); go_thick = thick * ((.34 if live else .42) if level == 0 else .5) * (1.1 - (.7 if live else .4) * s)
            if level + 1 <= last:
                grow(at, go, size, go_thick, level + 1)
            tips.append((at, go, size))
    k.lathe([(height * .030, -1.1), (height * .023, 0), (height * .0185, height * .05)], "foliage", tuple(c * .55 for c in tint), .3, (10, 6, 4)[d])
    grow((0, 0, 0), (lean, 1, 0), height * .97, height * (.0165 if live else .019), 0)
    for i in range(1, stems):
        a = i * 2.39996 + k.rand("stems", 0, 6); share = .9 - .12 * i; grow((.045 * height * np.cos(a), -.1, .045 * height * np.sin(a)), (lean + .30 * np.cos(a), 1, .30 * np.sin(a)), height * share, height * share * .0145, 0)
    if leaves != "none" and tips:
        at, go, long = (np.array(x) for x in zip(*tips)); _leaves(k, at, unit(go).astype(float), long, dice(k, "leaves"), leaves, max(3, int(18 / stems ** .5)), .034 + .0035 * height, full)
    if live and tips:                                            # fine twigs, and on them still finer ones, that hang a little
        at, go, long = (np.array(x) for x in zip(*tips)); each = (6, 7, 5)[d]; at, go, long = (np.repeat(x, each, 0) for x in (at, unit(go).astype(float), long)); z = r.rand(len(at), 7)
        blades(k, at + go * (z[:, :1] * .9 * long[:, None]), go * .9 + (z[:, 1:4] - .5) * 1.5 - (0, .25, 0), z[:, 4:7] - .5 + (0, .8, 0), np.clip(long * (.30 + .5 * z[:, 0]), .10, height * .085) * (1, 1.3, 1.9)[d], height * (.0011, .0035, .010)[d], TWIG, .14, .75 + .5 * z[:, 5])
    if snowy:
        drift(k, [(-.6, 0, .1), (.6, 0, -.1)], 1.3, .28, "foot")


@family("Low shrub", ("exploration", "survival", "settlement"), height=(.2, 2.0), berries=bool, leaves=LEAVES, full=(.1, 1.0), twigs=("willow", "red", "grey", "dark"), fruit=COLOUR, drifted=bool)
def shrub(k, height=.7, berries=False, leaves="none", full=.8, twigs="willow", fruit="red", drifted=True):
    """Dwarf willow or birch: stems that fork and bend outwards from one foot, half buried in the drift they have caught, unless it is not `drifted`."""
    WILLOW = {"willow": (.60, .45, .34), "red": (.62, .20, .14), "grey": (.58, .55, .50), "dark": (.30, .23, .20)}[twigs]
    d = k.detail; r = dice(k, "shrub"); n = (30, 18, 9)[d]; z = r.rand(30, 8)[:n]; a = z[:, 0] * 2 * np.pi; far = .25 + 1.15 * z[:, 1]; out = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); long = height * (.60 + .50 * z[:, 2]); foot = out * (z[:, 3] * height * .28)[:, None]
    k.lathe([(.05 * height, -.95), (.10 * height, 0), (0, .12 * height)], "foliage", WILLOW, .3, (7, 5, 3)[d]); at, way, size = [], [], []
    for i in range(n):
        seed = np.random.RandomState(int(z[i, 7] * (1 << 30))); g = out[i] * far[i] + (0, 1, 0); g /= np.linalg.norm(g); kink = (seed.rand(4, 3) - .5) * long[i] * .11; e = np.linspace(0, 1, 5)[:, None]
        p = foot[i] + g * long[i] * e + out[i] * long[i] * .22 * far[i] * e * (1 - e) * (-1, 0, -1) + np.concatenate([[[0, -.05, 0]], kink])
        if d < 2:
            k.pipe(p[::(1, 2)[d]], height * (.0065, .012)[d] * (.7 + .6 * z[i, 4]), "foliage", tuple(c * (.65 + .5 * z[i, 5]) for c in WILLOW), .2, 3, caps=False)
        for j in range((9, 4, 3)[d]):                            # side shoots, longest in the middle
            q = seed.rand(5); s = (.22 + .78 * (j + q[0]) / (9, 4, 3)[d]) * 4 - 1e-6; b = min(3, int(s)); f = unit((p[b + 1] - p[b])[None])[0]
            at.append(p[b] + (p[b + 1] - p[b]) * (s - b)); way.append(f + (q[1:4] - .5) * 1.5 + (0, .15, 0)); size.append(height * (.14 + .22 * q[4]) * (1.25 - s / 5))
    at, way, size = np.array(at), unit(np.array(way)).astype(float), np.array(size); z = r.rand(len(at), 4); thin = height * (.0075, .022, .05)[d]; blades(k, at, way, z[:, :3] - .5 + (0, .8, 0), size, thin, WILLOW, .04, .7 + .5 * z[:, 3])
    each = (5, 2, 2)[d]; at, way, size = (np.repeat(x, each, 0) for x in (at, way, size)); z = r.rand(len(at), 7); at = at + way * size[:, None] * (.25 + .7 * z[:, :1])
    blades(k, at, way + (z[:, 1:4] - .5) * 1.5, z[:, 4:7] - .5 + (0, .8, 0), size * (.45 + .3 * z[:, 0]), thin * .7, tuple(c * .9 for c in WILLOW), .06, .7 + .6 * z[:, 5])
    if leaves != "none":
        _leaves(k, at, way, size * .5, dice(k, "leaves"), leaves, 1, .020 + .028 * height, full)
    if berries and d == 0:
        for p in at[::11]:
            k.lathe([(0, -.012), (.009, -.007), (.012, 0), (.008, .008), (0, .012)], "moulded", (.60, .05, .05) if fruit == "red" else PALETTE[fruit], .1, 6, p, crease=180)
    drifted and drift(k, [(-height * .5, 0, 0), (height * .5, 0, .05)], height * 1.5, height * .36, "foot")


@family("Winter grass", ("exploration", "survival", "settlement"), size=(.3, 3.0), height=(.15, 1.0), colour=("straw", "green", "olive", "red", "grey"), heads=("none", "seed", "cotton", "flowers"), flower=COLOUR, drifted=bool)
def grass(k, size=.9, height=.4, colour="straw", heads="none", flower="pink", drifted=True):
    """A tussock of dry stalks that come through the snow, or a green one of summer, with cotton grass or flowers on some of the stalks."""
    d = k.detail; r = dice(k, "grass"); n = int((420, 120, 26)[d] * min(3, size ** 1.2)); z = r.rand(n, 8); a = z[:, 0] * 2 * np.pi; far = size / 2 * z[:, 1] ** .6
    root = np.stack([np.cos(a) * far, 0 * a - .04, np.sin(a) * far], 1); way = np.stack([np.cos(a) * far * .9 / size + (z[:, 2] - .3) * .55, 1 + 0 * a, np.sin(a) * far * .9 / size + (z[:, 3] - .5) * .5], 1)
    blades(k, root, way, z[:, 4:7] - .5, height * (.5 + .6 * z[:, 7]) * (1 - .4 * z[:, 1]), np.maximum(.004, height * (.011, .035, .10)[d]), {"straw": (.88, .75, .52), "green": (.60, .80, .30), "olive": (.76, .74, .38), "red": (.66, .30, .18), "grey": (.66, .64, .57)}[colour], .30, .6 + .6 * z[:, 2])
    if heads != "none" and d < 2:
        tip = unit(way).astype(float); tall = (height * (.5 + .6 * z[:, 7]) * (1 - .4 * z[:, 1])); each = {"seed": 3, "cotton": 9, "flowers": 7}[heads] * (1, 2)[d]; w = height * {"seed": .03, "cotton": .075, "flowers": .11}[heads]
        for i in range(0, n, each):
            p = root[i] + tip[i] * tall[i] + (0, -.3 * .5 * tall[i] + height * .18, 0); stalk = (.50, .49, .24)
            k.pipe([root[i], (root[i] + p) / 2 + (0, .04 * height, 0), p], .004 + .003 * height, "foliage", stalk, .2, 3, caps=False)
            if heads == "flowers":                                # five petals round a yellow middle
                a = np.arange(5) * 1.2566 + z[i, 0] * 6; out = np.stack([np.cos(a), 0 * a + .25, np.sin(a)], 1); blades(k, np.repeat(p[None], 5, 0), out, np.tile((0., 1., 0.), (5, 1)), w, w * .8, PALETTE[flower], .1, .9 + .2 * out[:, 2], "moulded")
                k.lathe([(0, -.1 * w), (w * .22, 0), (0, .2 * w)], "moulded", (.82, .61, .12), .1, 6, p, crease=180)
            else:
                k.lathe([(0, -w), (w * .8, -w * .3), (w * .7, w * .5), (0, w)] if heads == "cotton" else [(0, -2.5 * w), (w * .6, 0), (0, 2.5 * w)], "moulded", (.90, .89, .85) if heads == "cotton" else (.52, .36, .20), .1, (7, 4)[d], p, crease=180)
    drifted and drift(k, [(-size * .2, 0, 0), (size * .2, 0, .02)], size * 1.1, height * .22, "foot"); k.cylinder((0, -.9, 0), (0, -.05, 0), size * .2, "foliage", (.2, .17, .12), .3, (7, 5, 3)[d])


@family("Log", ("survival", "platformer", "puzzle", "settlement"), rests=True, length=(.4, 12.0), radius=(.06, .7), snowy=bool, bark=("usual", "birch", "grey", "red", "mossy"))
def log(k, length=3.0, radius=.2, snowy=True, bark="usual"):
    """A felled trunk along X with sawn ends."""
    skin = {"usual": (.42, .36, .30), "birch": BIRCH, "grey": GREY, "red": (.52, .31, .21), "mossy": (.27, .33, .15)}[bark]
    d = k.detail; n, m = ((15, 16), (4, 8), (2, 5))[d]; x = np.linspace(-length / 2, length / 2, n); t = np.arange(m) * 2 * np.pi / m; off = np.array([k.rand(i, -.05, .05) for i in range(16)]) * radius * 2; s = np.interp(x, np.linspace(-length / 2, length / 2, 16), off)
    w = radius * (1.06 - .12 * (x / length + .5)); ridge = 1 + (.045 * np.sin(t * 7) + .03 * np.sin(t * 11 + 2) if d == 0 else 0 * t)
    g = np.stack([np.broadcast_to(x[:, None], (n, m)), radius * .94 + s[:, None] + np.cos(t) * ridge * w[:, None], np.sin(t) * ridge * w[:, None]], -1)
    k.grid(g, "foliage", skin, .4, 60, close=True)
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


@family("Driftwood", ("exploration", "survival", "boating"), rests=True, length=(.6, 8.0), pieces=(1, 9), wood=("bleached", "grey", "brown", "dark"))
def driftwood(k, length=2.4, pieces=4, wood="bleached"):
    """Bleached trunks that the sea has left, or younger ones that still have their colour."""
    tint = {"bleached": (.86, .84, .79), "grey": (.60, .59, .57), "brown": (.55, .41, .28), "dark": (.32, .26, .22)}[wood]
    d = k.detail; r = dice(k, "drift")
    for i in range(pieces):
        z = r.rand(8); long = length * (1 if i == 0 else .35 + .5 * z[0]); w = long * (.028 + .02 * z[1]) + .015; a = z[2] * 1.1 - .55 + (1.2 if i % 3 == 2 else 0); c = np.array([(z[3] - .5) * length * .4 * (i > 0), w + (i % 2) * length * .03, (i - pieces / 2) * length * .09])
        way = np.array([np.cos(a), (.06 if i % 2 else 0), np.sin(a)]); side = np.array([-np.sin(a), 0, np.cos(a)]); n = (6, 3, 1)[d]
        p = [c + way * long * (u - .5) + side * long * .05 * np.sin(u * 5 + z[4] * 6) + (0, .03 * long * np.sin(u * 4 + z[5] * 6) ** 2, 0) for u in np.linspace(0, 1, n + 1)]
        with _grain(k, f"d{i}"):
            k.pipe(p, w, "timber", tint, .6, (9, 5, 3)[d])
            if d == 0 and i < 3:
                for j in range(3):
                    q = p[1 + j]; k.pipe([q, q + side * (1 if j % 2 else -1) * long * .10 + (0, long * .05, 0), q + side * (1 if j % 2 else -1) * long * .16 + (0, long * .11, 0) + way * .05], w * .35, "timber", (.84, .82, .77), .6, 5)
