"""Flat and low roofs with what the wind leaves on them, and the things that stand on a roof.

The things are drawn in their own frame: the roof is at Y = 0 and their front looks to -Z.
"""
import numpy as np
from ..design import Flag, Material, Number, Whole, component_type
from ..harbour import GALV, _truss
from ..houses_snow import FLOWN, SNOW, cut, noise, pillow, smooth
from . import shaded
from .walls import DARK, STEEL, glazed

WHITE = ("moulded", (.84, .85, .85), .2)


def flat_snow(k, x0, z0, x1, z1, y, wind, depth, key, walled=True, bare=.10):
    """Snow on a level roof. The wind scours the middle and heaps it up behind the parapet on its own side, or in the lee of an open edge."""
    d = k.detail
    if depth <= 0:
        return
    step = (.4, 1.6, 6)[d]; nx, nz = (max(2, int(np.ceil((b - a) / step))) for a, b in ((x0, x1), (z0, z1)))
    X, Z = np.meshgrid(np.linspace(x0, x1, nx + 1), np.linspace(z1, z0, nz + 1)); w = np.array(wind, float) / max(np.hypot(*wind), 1e-9)
    near = lambda q, a, b, v: smooth(1.9, 0, q - a) * max(v, 0) + smooth(1.9, 0, b - q) * max(-v, 0)        # `wind` is where it comes from
    heap = near(Z, z0, z1, -w[1] if walled else w[1]) + near(X, x0, x1, -w[0] if walled else w[0])
    edge = np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Z - z0, z1 - Z))
    lie = depth * (.15 + 1.1 * noise(k, key + "a", X / 4.2 + 50, Z / 3.1 + 50) + .35 * noise(k, key + "b", X / 1.1 + 50, Z / .9 + 50) + (.9 if walled else .4) * heap) - bare
    if not walled:
        lie = np.where(lie > 0, lie * np.sqrt(np.clip(edge / .35, 0, 1)), lie) - .004
    base = np.stack([X, 0 * X + y + .004, Z], -1); cut(k, base + np.stack([0 * X, np.maximum(lie, -.05), 0 * X], -1), base, lie)


def flat_roof(k, rect, y, parapet, looks, wind, depth, key):
    """Roofing inside a parapet with a coping; the walls already reach up to its top. `looks` has `roof`, `trim` and `facade`."""
    x0, z0, x1, z1 = rect; t, top = .28, y + parapet
    k.panel((x0, y, z1), (x1, y, z1), (x0, y, z0), *looks["roof"])
    for a, b, c in (((x0 + t, y, z0 + t), (x1 - t, y, z0 + t), (x0 + t, top, z0 + t)), ((x1 - t, y, z1 - t), (x0 + t, y, z1 - t), (x1 - t, top, z1 - t)),
                    ((x0 + t, y, z1 - t), (x0 + t, y, z0 + t), (x0 + t, top, z1 - t)), ((x1 - t, y, z0 + t), (x1 - t, y, z1 - t), (x1 - t, top, z0 + t))):
        k.panel(a, b, c, *shaded(looks["facade"], .8))
    wide, out = t + .10, .06
    for c, s in (((((x0 + x1) / 2), top + .03, z0 - out + wide / 2), (x1 - x0 + 2 * out, .07, wide)), (((x0 + x1) / 2, top + .03, z1 + out - wide / 2), (x1 - x0 + 2 * out, .07, wide)),
                 ((x0 - out + wide / 2, top + .03, (z0 + z1) / 2), (wide, .07, z1 - z0 + 2 * out - 2 * wide)), ((x1 + out - wide / 2, top + .03, (z0 + z1) / 2), (wide, .07, z1 - z0 + 2 * out - 2 * wide))):
        k.box(c, s, *looks["trim"])
    flat_snow(k, x0 + t, z0 + t, x1 - t, z1 - t, y, wind, depth, key)


def low_roof(k, rect, y, form, pitch, over, looks, wind, depth, key, cover="smooth"):
    """A gable roof with its ridge along X, or a single slope that rises towards +Z ("mono"). Closes the walls between eaves and roof. Returns the height of its top."""
    x0, z0, x1, z1 = rect; cx, mid, t = (x0 + x1) / 2, (z0 + z1) / 2, np.tan(np.radians(pitch)); d = k.detail; thick = .24; long = x1 - x0 + 2 * over
    gable = form == "gable"; run = (z1 - z0) / 2 if gable else z1 - z0; ridge = y + run * t; crest = mid if gable else z1
    for x, yaw in ((x0, -90), (x1, 90)):
        with k.at((x, 0, mid), yaw=yaw):
            h = (z1 - z0) / 2; s = 1 if x == x0 else -1
            k.poly([(-h, y, 0), (h, y, 0), (0, ridge, 0)] if gable else [(-h, y, 0), (h, y, 0), (s * h, ridge, 0)], *_end(looks), along=(1, 0, 0) if _end(looks).surface != "corrugated" else None)
    if not gable:
        k.panel((x0, y, z1), (x1, y, z1), (x0, ridge, z1), *looks["facade"])
    w = np.array(wind, float) / max(np.hypot(*wind), 1e-9); lift = over * t if not gable else 0
    for way in (1, -1) if gable else (-1,):                                 # -1 looks to -Z
        with k.at((cx, ridge, crest), yaw=0 if way > 0 else 180), k.at(pitch=pitch):
            up = over if not gable else 0; low = (run + over) / np.cos(np.radians(pitch)); lower = low
            k.box((0, thick / 2, (lower - up) / 2), (long, thick, lower + up), *looks["roof"])
            k.box((0, thick / 2 - .02, lower + .02), (long + .02, thick + .06, .05), *looks["trim"])
            for s in (-1, 1):
                k.box((s * (long / 2 + .02), thick / 2 - .01, (lower - up) / 2), (.05, thick + .08, lower + up + .06), *looks["trim"])
            if d < 2:
                k.pipe([(-long / 2, .02, lower + .10), (long / 2, .02, lower + .10)], .065, *looks["trim"], (8, 4)[d])
            for x in _ribs(k, long / 2 - .05) if cover == "seamed" else ():
                k.box((x, thick + .02, (lower - up) / 2), (.035, .05, lower + up), *shaded(looks["roof"], .88), skip="-y")
            if depth <= 0:
                continue
            n = ((int(long / .33), int(lower / .28)), (int(long / 1.4), int(lower / 1.2)), (4, 3))[d]; X, Z = np.meshgrid(np.linspace(-long / 2, long / 2, max(n[0], 3)), np.linspace(lower + .12, -up, max(n[1], 3)))
            big, small = noise(k, f"{key}{way}", X / 3.1 + 50, Z / 2.4 + 50), noise(k, f"{key}{way}s", X / .7 + 50, Z / .6 + 50); lee = smooth(.5, -.5, way * w[1])
            lie = depth * (.35 + .55 * lee + 1.0 * (big - .35) + .3 * (small - .5) + .35 * smooth(.3, 1, Z / lower)) - .04
            edge = np.minimum(np.minimum(X + long / 2, long / 2 - X), lower + .12 - Z); lie = np.where(lie > 0, lie * np.sqrt(np.clip(edge / .25, 0, 1)), lie) - .004
            base = np.stack([X, 0 * X + thick + .004, Z], -1); cut(k, base + np.stack([0 * X, np.maximum(lie, -.05), 0 * X], -1), base, lie)
            k.icicles((-long / 2, .0, lower + .14), (long / 2, .0, lower + .14), .42, f"{key}{way}i", .1, .35)
    if gable:
        k.cylinder((x0 - over, ridge + thick + .02, mid), (x1 + over, ridge + thick + .02, mid), .10, *looks["trim"], (8, 5, 3)[d])
    return ridge + thick + lift


_end = lambda looks: looks.get("gable") or looks["facade"]                  # what the triangles under a gable roof are clad with


def _ribs(k, half):
    """Standing seams of a metal roof, fewer further away."""
    step = (.55, 1.65)[k.detail] if k.detail < 2 else 0; n = int(half / step) if step else -1
    return [i * step for i in range(-n, n + 1)]


FORMS = ("flat", "gable", "mono", "gambrel", "hip", "mansard", "barrel")


def profile(form, c, pitch, n=12):
    """(z, height over the eaves) across a gambrel or a barrel roof of half depth `c`, from its front to its back."""
    t = np.radians(pitch)
    if form == "gambrel":                                                   # steep below, a third of that above the knee
        z, h = c * .62, c * .38 * np.tan(t); return [(-c, 0), (-z, h), (0, h + z * np.tan(t * .36)), (z, h), (c, 0)]
    r = c / np.sin(t); return [(r * np.sin(a), r * (np.cos(a) - np.cos(t))) for a in np.linspace(-t, t, n + 1)]


def rise(form, a, c, pitch, tall, x, z):
    """Height of a roof over its eaves at (x, z) from its middle; the ridge runs along X and `tall` is the height of a mansard."""
    t = np.tan(np.radians(pitch)); z = min(abs(z), c) if form != "mono" else z
    if form in ("gambrel", "barrel"):
        zs, hs = zip(*profile(form, c, pitch, 24)); return float(np.interp(z, zs, hs))
    if form in ("hip", "mansard"):
        h = max(0, min(c - z, a - abs(x))) * t; return min(h, tall) if form == "mansard" else h
    return 0.0 if form == "flat" else (c - z if form == "gable" else c + z) * t


def shaped_roof(k, a, c, y, form, pitch, over, tall, looks, wind, depth, key, cover="smooth"):
    """A gambrel, barrel, hip or mansard roof over a building of half width `a` and half depth `c` about the origin, with eaves at `y`."""
    d, t, thick = k.detail, np.tan(np.radians(pitch)), .22; w = np.array(wind, float) / max(np.hypot(*wind), 1e-9); rib = shaded(looks["roof"], .88)
    if form in ("gambrel", "barrel"):
        line = np.array(profile(form, c, pitch, (16, 10, 6)[d])); first, last = (line[i] - line[j] for i, j in ((0, 1), (-1, -2)))
        out = [line[0] + first / np.hypot(*first) * over, *line, line[-1] + last / np.hypot(*last) * over]; out = np.array(out[:1] + list(line[1:-1]) + out[-1:]); A = a + over
        for s in (-1, 1):
            with k.at((s * a, 0, 0), yaw=90 * s):                           # seen from outside u runs towards -Z at +X and towards +Z at -X
                top = [(-s * z, y + h, 0) for z, h in line]; k.poly(top[::-1] if top[0][0] < top[-1][0] else top, *_end(looks), along=(1, 0, 0) if _end(looks).surface != "corrugated" else None)
        sheet = lambda up: np.array([[(x, y + h + up, z) for x in (A, -A)] for z, h in out])
        crease = 20 if form == "gambrel" else 50; k.grid(sheet(thick), *looks["roof"], crease=crease); k.grid(sheet(0)[::-1], *shaded(looks["roof"], .7), crease=crease)
        for s in (-1, 1):                                                   # verges and eaves
            edge = [[(s * A, y + h - .03, z), (s * A, y + h + thick + .03, z)] for z, h in out]; rows = np.array(edge).transpose(1, 0, 2); k.grid(rows[:, ::-s], *looks["trim"], crease=crease)
            z, h = out[0] if s < 0 else out[-1]; k.box((0, y + h + thick / 2, z + s * .02), (2 * A, thick + .06, .05), *looks["trim"])
            if d < 2:
                k.pipe([(-A, y + h, z + s * .09), (A, y + h, z + s * .09)], .065, *looks["trim"], (8, 4)[d])
            k.icicles((-A, y + h, z + s * .05), (A, y + h, z + s * .05), .4, f"{key}{s}i", .1, .35)
        for x in _ribs(k, A - .05) if cover == "seamed" else ():
            for p, q in zip(out, out[1:]):
                k.beam((x, y + p[1] + thick + .02, p[0]), (x, y + q[1] + thick + .02, q[0]), .035, .05, *rib, caps=False)
        if depth > 0:
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(out, axis=0).T))]); m = max(4, int(s[-1] / (.3, 1.1, 3)[d])); S = np.linspace(0, s[-1], m + 1); Z, H = np.interp(S, s, out[:, 0]), np.interp(S, s, out[:, 1])
            steep = np.degrees(np.arctan(np.abs(np.gradient(H, Z)))); xs = np.linspace(A, -A, max(3, int(2 * A / (.33, 1.4, 5)[d]))); X, zz = np.meshgrid(xs, Z); lee = smooth(-.6, .6, -zz / c * w[1])
            lie = depth * (.35 + .6 * lee + 1.0 * (noise(k, key, X / 3.1 + 50, zz / 2.4 + 50) - .35) + .3 * (noise(k, key + "s", X / .7 + 50, zz / .6 + 50) - .5)) * smooth(58, 30, steep)[:, None] - .04
            edge = np.minimum(np.minimum(A - np.abs(X), S[:, None]), (s[-1] - S)[:, None]); lie = np.where(lie > 0, lie * np.sqrt(np.clip(edge / .25, 0, 1)), lie) - .004
            base = np.stack([X, y + thick + .004 + np.broadcast_to(H[:, None], X.shape), zz], -1); cut(k, base + np.stack([0 * X, np.maximum(lie, -.05), 0 * X], -1), base, lie)
        return
    run = min(a, c) if form == "hip" else min(tall / t, min(a, c) - .5); top = y + run * t; low = y - over * t                                   # four planes, or the steep sides of a mansard
    k.panel((-a - over, low, -c - over), (a + over, low, -c - over), (-a - over, low, c + over), *shaded(looks["roof"], .7))
    for yaw, wide, deep in ((0, a, c), (180, a, c), (90, c, a), (-90, c, a)):
        slope = np.hypot(run + over, top - low); b0, b1 = wide + over, max(0.0, wide - run); m = (top - low) / (run + over)
        spot = lambda u, v, up=0.0: (u, low + (top - low) * v + up, deep + over - (run + over) * v)
        with k.at((0, 0, 0), yaw=yaw):
            k.poly([spot(-b0, 0, thick), spot(b0, 0, thick), *([spot(b1, 1, thick), spot(-b1, 1, thick)] if b1 > .01 else [spot(0, 1, thick)])], *looks["roof"], along=(1, 0, 0))
            k.box((0, low + thick / 2, deep + over), (2 * b0 + .04, thick + .06, .05), *looks["trim"])
            if d < 2:
                k.pipe([(-b0, low, deep + over + .08), (b0, low, deep + over + .08)], .065, *looks["trim"], (8, 4)[d])
                k.beam(spot(b0, 0, thick + .01), spot(b1, 1, thick + .01), .16, .05, *looks["trim"])
            for x in _ribs(k, b0 - .1) if cover == "seamed" else ():
                v = 1.0 if abs(x) <= b1 else (b0 - abs(x)) / (b0 - b1); k.beam(spot(x, 0, thick + .02), spot(x, v, thick + .02), .035, .05, *rib, caps=False)
            if depth > 0 and m < 1.5:
                V, U = np.meshgrid(np.linspace(0, .985 if b1 < .05 else 1, max(4, int(slope / (.3, 1.1, 3)[d]))), np.linspace(-1, 1, max(4, int(2 * b0 / (.35, 1.4, 5)[d]))), indexing="ij"); half = b0 + (b1 - b0) * V; X = U * half
                face = w[0] * np.sin(np.radians(yaw)) + w[1] * np.cos(np.radians(yaw)); hide = depth * float(smooth(1.5, .55, m))
                lie = hide * (.35 + .55 * smooth(.5, -.5, face) + 1.0 * (noise(k, f"{key}{yaw}", X / 3.1 + 50, V * slope / 2.4 + 50) - .35) + .3 * (noise(k, f"{key}{yaw}s", X / .7 + 50, V * slope / .6 + 50) - .5)) - .04
                edge = np.minimum((half - np.abs(X)) * .8 + .05, V * slope); lie = np.where(lie > 0, lie * np.sqrt(np.clip(edge / .25, 0, 1)), lie) - .004
                base = np.stack(spot(X, V, thick + .004), -1); cut(k, base + np.stack([0 * X, np.maximum(lie, -.05), 0 * X], -1), base, lie)
            k.icicles((-b0, low, deep + over + .05), (b0, low, deep + over + .05), .4, f"{key}{yaw}i", .1, .35)
    if form == "hip":
        if a - run > .05 or c - run > .05:
            k.cylinder((-(a - run), top + thick + .02, -(c - run)), (a - run, top + thick + .02, c - run), .09, *looks["trim"], (8, 5, 3)[d])
    else:
        p, q = a - run, c - run; k.panel((-p, top + thick, q), (p, top + thick, q), (-p, top + thick, -q), *looks["roof"])
        for x, z, s in ((0, -q, (2 * p + .2, .16, .2)), (0, q, (2 * p + .2, .16, .2)), (-p, 0, (.2, .16, 2 * q)), (p, 0, (.2, .16, 2 * q))):
            k.box((x, top + thick + .05, z), s, *looks["trim"])
        flat_snow(k, -p + .1, -q + .1, p - .1, q - .1, top + thick, wind, depth, key + "top", bare=.06)


# ---- things on a roof --------------------------------------------------------------------------------------------------------
def air_handler(k, c, materials):
    """Ventilation unit on bearers: louvres at the front, doors along the side, fans on top and a duct down into the roof."""
    w, h, l, d = c.width, c.height, c.length, k.detail; y = .25; f = c.finish
    for x in (-w / 2 + .12, w / 2 - .12):
        k.box((x, y / 2 - .02, 0), (.12, y + .04, l), *STEEL)
    k.box((0, y + h / 2, 0), (w, h, l), *f)
    if d < 2:
        k.box((0, y + h + .025, 0), (w + .08, .05, l + .08), *shaded(f, .8))
        for s in (-1, 1):
            with k.at((0, 0, s * l / 2), yaw=180 if s < 0 else 0):
                k.panel((-w * .4, y + h * .15, .012), (w * .4, y + h * .15, .012), (-w * .4, y + h * .88, .012), *DARK)
                for i in range(int(h * .73 / .09) if d == 0 else 0):
                    k.box((0, y + h * .15 + .09 * (i + .5), .035), (w * .8, .022, .05), *shaded(f, .75), skip="-z")
        n = max(1, int(l / 1.3))
        for s in (-1, 1):
            for i in range(n) if d == 0 else ():
                z = -l / 2 + (i + .5) * l / n; k.box((s * (w / 2 + .012), y + h / 2, z), (.024, h * .84, l / n - .12), *shaded(f, .95)); k.box((s * (w / 2 + .04), y + h * .5, z + l / n * .32), (.04, .2, .03), *DARK)
        for i in range(c.fans):
            z = -l / 2 + (i + .5) * l / c.fans; r = min(w, l / c.fans) * .36; n = (24, 9)[d]
            k.lathe([(r, 0), (r * 1.04, .22), (r * .94, .22), (r * .92, .05), (0, .05)], *STEEL, n, (0, y + h + .04, z)); k.lathe([(r * .92, .08), (0, .08)], *DARK, n, (0, y + h + .04, z))
            if d == 0:
                for q in np.linspace(-.8, .8, 7):
                    half = r * (1 - q * q) ** .5; k.pipe([(-half, y + h + .25, z + q * r), (half, y + h + .25, z + q * r)], .008, *STEEL, 4, caps=False)
    if c.duct:
        a = (w / 2 + .1, y + h * .62, l * .22); k.box((a[0] + .2, a[1], a[2]), (.7, .42, .5), *STEEL); k.box((a[0] + .55, a[1] / 2 + .07, a[2]), (.42, a[1] + .30, .5), *STEEL)
    pillow(k, (0, y + h + .05, 0), (w - .05, l - .05), .09 if c.fans else .16, c.id)


def vent_stack(k, c, materials):
    d = k.detail; r, h = c.radius, c.height; n = (16, 8, 4)[d]; k.cylinder((0, -.05, 0), (0, h, 0), r, *STEEL, n)
    k.lathe([(r * 1.9, 0), (r * 1.9, .05), (r * 1.1, r * 1.1), (0, r * 1.5)], *STEEL, n, (0, h + r * .5, 0))
    if d == 0:
        for i in range(3):
            a = i * 2 * np.pi / 3; k.pipe([(r * .9 * np.cos(a), h - .02, r * .9 * np.sin(a)), (r * 1.5 * np.cos(a), h + r * .55, r * 1.5 * np.sin(a))], .01, *STEEL, 4)
        k.lathe([(r * 1.9, 0), (r * 1.4, .12), (r * .98, .14)], *shaded(materials["trim"], 1), n, (0, 0, 0))
    pillow(k, (0, h + r * 1.9, 0), (r * 1.6, r * 1.6), .06, c.id)


def antenna_mast(k, c, materials):
    """A lattice mast with whips, a small dish and a red lamp."""
    d, h = k.detail, c.height; w = .16 + .012 * h; _truss(k, (0, -.05, 0), (0, h, 0), w, w, max(4, int(h / .45)), GALV, chord=.018, lace=.009)
    k.box((0, .02, 0), (w * 2.4, .05, w * 2.4), *STEEL)
    for i, (x, y) in enumerate(((.55, .72), (-.55, .84))) if d < 2 else ():
        k.pipe([(0, h * y, 0), (x, h * y, 0), (x, h * y + 1.5, 0)], .014, *STEEL, (6, 3)[d])
    k.pipe([(0, h, 0), (0, h + 1.2, 0)], .012, *STEEL, (6, 3, 3)[d]); k.lathe([(.05, 0), (.05, .09), (0, .13)], "glass", (1, .16, .10), .9, (10, 6, 4)[d], (w / 2, h + .02, 0))
    if c.dish:
        r = .38; prof = [(0, 0), (r * .5, .03), (r, .12)]
        k.lathe(prof, *WHITE, (24, 10, 5)[d], (0, h * .6, -w / 2 - .12), (0, .1, -1)); k.lathe([(r, .12), (r, .10), (r * .5, .01), (0, -.03)], *WHITE, (24, 10, 5)[d], (0, h * .6, -w / 2 - .12), (0, .1, -1))
    if d < 2:
        for i in range(3):
            a = i * 2 * np.pi / 3 + .5; k.pipe([(0, h * .8, 0), (c.guys * np.cos(a), .0, c.guys * np.sin(a))], (.005, .010)[d], "metal", (.5, .5, .5), .4, (4, 3)[d], caps=False)


def dome(k, c, materials):
    """A panelled radome on a ring."""
    R, d = c.radius, k.detail; m, n = (10, 6, 4)[d], (20, 11, 7)[d]; y = .35 + R * .55; a = np.linspace(-.58, np.pi / 2, m); prof = [(R * np.cos(q) if i < m - 1 else 0, y + R * np.sin(q)) for i, q in enumerate(a)]
    k.lathe([(prof[0][0] * .98, -.05), (prof[0][0] * .98, prof[0][1] + .02)], *shaded(materials["trim"], 1), n); k.lathe(prof, *c.finish, n, crease=8 if d == 0 else 40)
    if d == 0:
        for r, h in prof[1:-1]:
            k.pipe([(r * 1.002 * np.cos(q), h, r * 1.002 * np.sin(q)) for q in np.arange(n) * 2 * np.pi / n], .012, "moulded", (.66, .68, .69), .3, 4, closed=True)
        for q in np.arange(n) * 2 * np.pi / n:
            k.pipe([(r * 1.002 * np.cos(q), h, r * 1.002 * np.sin(q)) for r, h in prof[:-1]], .010, "moulded", (.66, .68, .69), .3, 4, caps=False)


def lantern(k, c, materials):
    """A room with glass all round on top of a building, under a flat roof that juts out, with a rail on it."""
    w, l, h, d = c.width, c.length, c.height, k.detail; looks = {"frame": materials["frame"], "spandrel": c.finish, "ledge": materials["trim"]}
    for s, half, yaw, wide in ((-1, l / 2, 180, w), (1, l / 2, 0, w), (1, w / 2, 90, l), (-1, w / 2, -90, l)):
        with k.at((s * half, 0, 0) if yaw in (90, -90) else (0, 0, s * half), yaw=yaw):
            k.panel((-wide / 2, -.05, 0), (wide / 2, -.05, 0), (-wide / 2, .9, 0), *c.finish); k.panel((-wide / 2, h - .25, 0), (wide / 2, h - .25, 0), (-wide / 2, h, 0), *c.finish)
            glazed(k, 0, .9, wide, h - 1.15, looks, max(2, int(round(wide / 1.25))), 1, c.lit, 0, .06, f"{c.id}/{yaw}", ledge=False)
    k.box((0, h + .12, 0), (w + .9, .24, l + .9), *materials["trim"]); flat_snow(k, -w / 2 - .4, -l / 2 - .4, w / 2 + .4, l / 2 + .4, h + .24, (1, .3), .14, c.id, walled=False, bare=.05)
    if c.rail:
        k.rail([(-w / 2 - .3, h + .24, -l / 2 - .3), (w / 2 + .3, h + .24, -l / 2 - .3), (w / 2 + .3, h + .24, l / 2 + .3), (-w / 2 - .3, h + .24, l / 2 + .3)], 1.0, 1.5, closed=True)


def solar_rack(k, c, materials):
    """A row of modules on a light frame, towards -Z."""
    w, h, n, d = 1.05, 1.75, c.panels, k.detail; W = n * (w + .03); t = np.radians(c.tilt); mid = .22 + h / 2 * np.sin(t)
    with k.using(snow=.06), k.at((0, mid, 0), pitch=90 - c.tilt):       # too steep and smooth for snow
        if d == 2:
            k.box((0, 0, 0), (W, h, .04), "metal", (.5, .51, .52), .2, skip="-z", cell=99); k.panel((W / 2, -h / 2, -.021), (-W / 2, -h / 2, -.021), (W / 2, h / 2, -.021), "solar", (1, 1, 1), .15, cell=99)
        for i in range(n if d < 2 else 0):
            x = -W / 2 + (i + .5) * (w + .03); k.box((x, 0, 0), (w, h, .04), "metal", (.50, .51, .52), .2, skip="-z", cell=9); k.panel((x + w / 2 - .02, -h / 2 + .02, -.021), (x - w / 2 + .02, -h / 2 + .02, -.021), (x + w / 2 - .02, h / 2 - .02, -.021), "solar", (1, 1, 1), .15, cell=9)
    dz = h / 2 * np.cos(t) * .8
    for x in np.linspace(-W / 2 + .2, W / 2 - .2, max(2, n // 2 + 1)) if d < 2 else ():
        k.box((x, .03, 0), (.08, .06, 2 * dz + .3), *STEEL); k.pipe([(x, .05, dz), (x, mid + h * .38 * np.sin(t), dz * .93)], .022, *STEEL, (6, 3)[d])
    pillow(k, (0, .02, dz * .6), (W, .9), .22, c.id)



def chimney(k, c, materials):
    """A stack of brick, or of whatever its finish is, with a slab on top; it starts below the roof."""
    w, l, h, d = c.width, c.length, c.height, k.detail; k.box((0, h / 2 - 1, 0), (w, h + 2, l), *c.finish, skip="-y"); k.box((0, h + .05, 0), (w + .16, .10, l + .16), *materials["trim"])
    n = max(1, int(l / .55))
    for i in range(n) if d < 2 else ():
        z = (i + .5) * l / n - l / 2; k.cylinder((0, h + .08, z), (0, h + .42, z), .12, *shaded(materials["trim"], 1.2), (12, 6)[d])
    pillow(k, (0, h + .10, 0), (w + .1, l + .1), .08, c.id)


def skylight(k, c, materials):
    """A glass ridge on a low upstand, lit from below."""
    w, l, h, d = c.width, c.length, c.height, k.detail; k.box((0, .08, 0), (w, .36, l), *materials["trim"], skip="-y"); n = max(1, int(l / 1.1)); glass = ("glass", (.80, .70, .52) if c.lit else (.16, .19, .22), .35 if c.lit else 0)
    with k.using(snow=.05):
        for s in (-1, 1):
            a, b = (s * w / 2, .26), (0, .26 + h); k.panel((a[0], a[1], s * l / 2), (a[0], a[1], -s * l / 2), (b[0], b[1], s * l / 2), *glass)
            k.poly([(-s * w / 2, .26, s * l / 2), (s * w / 2, .26, s * l / 2), (0, .26 + h, s * l / 2)], *glass)
            for i in range(n + 1) if d < 2 else ():
                z = -l / 2 + i * l / n; k.beam((a[0], a[1] + .02, z), (b[0], b[1] + .02, z), .05, .05, *materials["frame"])
    k.box((0, .28 + h, 0), (.10, .06, l), *materials["frame"])


def flagpole(k, c, materials):
    """A pole with a pennant in the accent colour. It has no nation on it."""
    h, d = c.height, k.detail; k.cylinder((0, -.1, 0), (0, h, 0), .05, *WHITE, (10, 6, 4)[d], top=.03); k.lathe([(.06, 0), (.07, .05), (0, .11)], *STEEL, (10, 6, 4)[d], (0, h, 0))
    n = (9, 4, 2)[d]; u = np.linspace(0, c.width, n); wave = .10 * np.sin(u / c.width * 5) * u / c.width; tall = c.width * .36 * (1 - .75 * u / c.width)
    k.grid(np.array([np.stack([u + .05, h - .15 - c.width * .18 - s * tall / 2 - .1 * u, wave], -1) for s in (1, -1)]), *c.finish, both=True)


ROOF_TYPES = (
    component_type("air-handler", air_handler, width=Number(.8, 4, 1.9), height=Number(.6, 3, 1.5), length=Number(.8, 8, 3.2), fans=Whole(0, 4, 2), duct=Flag(True), finish=Material("plant")),
    component_type("vent-stack", vent_stack, radius=Number(.06, .6, .16), height=Number(.3, 4, .9)),
    component_type("antenna-mast", antenna_mast, height=Number(1.5, 20, 6), dish=Flag(True), guys=Number(.5, 8, 1.6)),
    component_type("dome", dome, radius=Number(.5, 5, 1.4), finish=Material("dome")),
    component_type("lantern", lantern, width=Number(2, 12, 4.5), length=Number(2, 12, 4.5), height=Number(2.3, 4, 2.7), lit=Number(0, 1, .5, "share"), rail=Flag(True), finish=Material("facade")),
    component_type("solar-rack", solar_rack, panels=Whole(1, 24, 6), tilt=Number(15, 80, 50, "degrees")),
    component_type("chimney", chimney, width=Number(.3, 3, .7), length=Number(.3, 4, .9), height=Number(.4, 8, 1.5), finish=Material("foundation")),
    component_type("skylight", skylight, width=Number(.6, 6, 1.6), length=Number(.6, 30, 4), height=Number(.1, 2, .5), lit=Flag(True)),
    component_type("flagpole", flagpole, height=Number(2, 14, 6), width=Number(.5, 4, 1.8), finish=Material("accent")),
)
ROOF_MATERIALS = ("roof", "trim", "plant", "dome", "frame", "facade")
