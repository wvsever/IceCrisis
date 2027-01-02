"""Families of loose and standing rock. Drawn in af-rock, so the landscape's own stone, snow and lichen cover them."""
import numpy as np
from ..fields import F
from .broken import planes, solid, union
from .families import family
from .shapes import block, dice, tube

ROCK = dict(material="af-rock")
CHIPPED = ((.0020, .10), (.009, .28), (.035, .9))           # as LEVELS in broken.py: rock shows its chips from nearer by than ice
PLAIN = ((.0045, .17), (.018, .5), (.06, 1.3))               # the same for the small stones of a group
LAND = ("exploration", "adventure", "platformer", "survival")


def broken_rock(k, centre, size, key, count=14, out=2, steps=2, levels=CHIPPED):
    """A block as frost splits it off a wall: flat faces that meet in edges, some pushed out, and ledges where a corner came
    away along two joints. `size` is its full width, height and depth. Pushing faces out of a random convex solid is the method of
    Infinigen's BoulderFactory (Princeton University, BSD 3-Clause); nothing of its code is used.
    """
    r = dice(k, key); turn = r.rand() * 6.28; half = np.array(size, float) / 2; at = np.array(centre, float); y = 1 - 2 * (np.arange(count) + .5) / count; a = np.arange(count) * 2.39996 + r.rand() * 6.28; c = np.sqrt(1 - y * y)
    n = np.stack([c * np.cos(a), y, c * np.sin(a)], 1) + (r.rand(count, 3) - .5) * .8; n /= np.linalg.norm(n, axis=1, keepdims=True); far = np.where(n[:, 1] < -.12, 1.02, .70 + .24 * r.rand(count))     # full below, where it stands in the ground
    lean = (r.rand(2) - .5) * .7; top = np.argmax(n[:, 1]); n[top] = np.array([lean[0], 1, lean[1]]) / np.hypot(1, np.hypot(*lean)); far[top] = r.uniform(.66, .86)     # a top on which snow can lie
    m = n / half; long = np.linalg.norm(m, axis=1); m, reach = m / long[:, None], far / long                      # the same planes in metres
    bodies = [planes(m, reach, at)]; side = np.flatnonzero(np.abs(n[:, 1]) < .75)
    for i in r.permutation(side)[:out]:
        foot = m[i] * reach[i] * .98; share = r.uniform(.55, .85); others = np.arange(count) != i                  # the other faces, drawn in towards this one
        bodies.append(planes(np.concatenate([m[others], m[i:i + 1]]), np.concatenate([(reach - m @ foot)[others] * share, [r.uniform(.07, .17) * half.min() * 2]]), at + foot))
    whole, ledges = union(*bodies), []
    for j in range(steps):
        a = (j + r.uniform(-.25, .25)) * 2.6 + turn; side = np.array([np.cos(a), r.uniform(-.15, .2), np.sin(a)]); up = np.array([r.uniform(-.25, .25), 1, r.uniform(-.25, .25)])      # the joint behind and the joint below
        ledges.append([v.astype(F) for v in (side, up, side @ at + r.uniform(.34, .58) * np.linalg.norm(side * half), up @ at + r.uniform(-.05, .55) * half[1])])
    def field(p):
        v = whole(p)
        for side, up, x, y in ledges:
            v = np.minimum(v, np.maximum(x - p @ side, y - p @ up))
        return v
    low, high = at - half * 1.25, at + half * 1.25; solid(k, key, field, low, high, float(np.prod(size)) ** (1 / 3), (tuple(size), count, out, steps), wear=.05, lost=.6, cells=1.35, levels=levels, grain=1.9)


@family("Boulder", (*LAND, "racing", "driving"), **ROCK, size=(.3, 12.0), shape=("broken", "worn", "slab", "tall", "pillar", "pyramid", "table", "split", "stepped"), faces=(0, 30), ledges=(-1, 5), high=(.3, 2.5), deep=(.3, 2.5), rough=(.2, 2.5))
def boulder(k, size=1.8, shape="broken", faces=0, ledges=-1, high=1.0, deep=1.0, rough=1.0):
    """Sunk in the ground for a fifth of its height or more; at least 0.9 m deep, so that it may stand on a slope.

    `high` and `deep` stretch the shape. `faces` is from how many planes it is cut: few for a crystal, many for a lump; 0 is as usual.
    `ledges` is how many corners broke away in steps, -1 is as usual, and `rough` the weathering of a worn one. `split` is cleft by frost.
    """
    spread = deep; w, h, d = {"broken": (1, .86, .9), "worn": (1, .72, .85), "slab": (1.25, .42, .95), "tall": (.72, 1.35, .66), "pillar": (.5, 1.9, .46),
                              "pyramid": (1.1, 1.0, 1.0), "table": (1.2, .62, 1.05), "split": (1.15, .9, .95), "stepped": (1.2, .8, 1.0)}[shape]; h, d = h * high, d * spread
    deep = max(1.0, .2 * h * size); tall = h * size + deep; middle = (0, tall / 2 - deep, 0)
    if shape == "worn":                                          # rounded by ice and water
        block(k, middle, (w * size, tall, d * size), "b", faces or 22, 7, .035 * rough)
    elif shape == "pyramid":                                     # narrows to the top, as a stone that frost has worked on from all sides
        block(k, middle, (w * size, tall, d * size), "b", faces or 12, 26, .03 * rough, shape=lambda p: p * np.stack([1.3 - .95 * (p[:, 1] + .5), 0 * p[:, 0] + 1, 1.3 - .95 * (p[:, 1] + .5)], 1))
    elif shape == "table":                                       # a flat top on a foot that the ice has hollowed out
        block(k, middle, (w * size, tall, d * size), "b", faces or 13, 24, .025 * rough, top=.8, shape=lambda p: p * np.stack([.72 + .34 * np.clip(p[:, 1] * 3 + .6, 0, 1), 0 * p[:, 0] + 1, .72 + .34 * np.clip(p[:, 1] * 3 + .6, 0, 1)], 1))
    elif shape == "split":                                       # two halves that lean away from each other
        r = dice(k, "split"); share = r.uniform(.42, .6)
        for part, side, wide in (("b", -1, share), ("c", 1, 1 - share)):
            with k.at((side * (1 - wide) * w * size * .54, 0, side * r.uniform(-.05, .05) * size), r.uniform(-9, 9), 0, -side * r.uniform(3, 9)):
                broken_rock(k, middle, (wide * w * size, tall * r.uniform(.86, 1), d * size), part, faces or 14, 1, max(0, ledges) if ledges >= 0 else 1)
    else:
        broken_rock(k, middle, (w * size, tall, d * size), "b", faces or 14, out=0 if shape in ("tall", "pillar") else 2, steps=ledges if ledges >= 0 else {"broken": 2, "stepped": 5}.get(shape, 1))


@family("Group of rocks", LAND, **ROCK, size=(.5, 6.0), count=(3, 14), spread=(.6, 3.0))
def rock_group(k, size=1.6, count=6, spread=1.2):
    r = dice(k, "group")
    for i in range(count):
        s = size * (1 if i == 0 else .22 + .5 * r.rand() ** 1.6); a = i * 2.39996 + r.rand(); far = 0 if i == 0 else size * spread * (.55 + .45 * r.rand() + .04 * i)
        h = s * (.6 + .5 * r.rand()); deep = max(.9, h * .25); x, z = far * np.cos(a), far * np.sin(a) * .8
        full = (s, h + deep, s * (.7 + .3 * r.rand())); turn = r.rand() * 360
        with k.at((x, 0, z), turn):
            broken_rock(k, (0, (h - deep) / 2, 0), full, f"g{i}", 14, *((2, 2, CHIPPED) if i == 0 else (1, 1, PLAIN)))
    r = dice(k, "chips")
    for i in range((14, 9, 0)[k.detail]):                        # what has fallen off the largest stone lies at its foot
        a = i * 2.39996 + r.rand(); far = size * (.52 + .28 * r.rand() ** 2); s = size * (.05 + .10 * r.rand() ** 2)
        block(k, (far * np.cos(a), s * .12, far * np.sin(a) * .85), (s * 1.4, s, s), f"chip{i}", 8, 26, .04, fine=(4, 2, 1), yaw=r.rand() * 360)


@family("Scree", LAND, **ROCK, length=(2.0, 20.0), height=(.5, 6.0))
def scree(k, length=6.0, height=2.0):
    """A cone of fallen stones against something higher at its back (+Z)."""
    r = dice(k, "scree"); deep = 1.0
    block(k, (0, (height * .62 - deep) / 2, height * .55), (length, height * .62 + deep, height * 2.3), "core", 14, 5, .05, fine=(20, 8, 4))
    for i in range((110, 34, 9)[k.detail]):
        u, v = r.rand() * 2 - 1, r.rand() ** .7; x = u * length * .5 * (.55 + .45 * v); z = height * (.62 - 1.25 * v); y = height * .52 * (1 - v) * (1 - .55 * u * u)
        s = height * (.09 + .22 * r.rand() ** 2.5) * (.7 + .6 * v) * (1, 1.3, 2.0)[k.detail]
        block(k, (x, y, z), (s * 1.3, s * .85, s), f"s{i}", 9, 24, .04, fine=(5, 2, 1), yaw=r.rand() * 360)


@family("Sea stack", ("boating", "exploration", "racing"), **ROCK, kind="water", height=(4.0, 60.0), width=(2.0, 30.0), lean=(.0, .6), taper=(.3, 1.3), undercut=(.0, 2.0), layers=(.0, 3.0), depth=(.4, 2.5))
def sea_stack(k, height=18.0, width=8.0, lean=0.0, taper=1.0, undercut=1.0, layers=1.0, depth=1.0):
    """A pillar of layered rock in the sea, undercut at the water; its foot goes 12 m down.

    `taper` below 1 ends in a point and above it in a broad head; `undercut`, `layers` and `depth` (along Z) are times the usual.
    """
    lean = k.rand("lean", -.10, .10) + lean
    def form(p):
        t = np.clip(p[:, 1] + .5, 0, 1); out = 1.35 - .62 * t ** .8 - .20 * undercut * np.exp(-((t * (height + 12) - 12.6) / 1.1) ** 2); layer = layers * (.05 * np.sin(t * 31 + 2 * np.sin(t * 9)) + .03 * np.sin(t * 74)); out = out if taper == 1 else out * (1 - (1 - taper) * t ** 1.3)
        return p * np.stack([out + layer, 0 * t + 1, out + layer], 1) + np.stack([lean * t, 0 * t, 0 * t], 1)
    block(k, (0, (height - 12) / 2, 0), (width, height + 12, width * .8 * depth), "s", 15, 16, .045, fine=(44, 15, 5), shape=form)
    for i in range((7, 3, 0)[k.detail]):
        a = i * 2.4 + k.rand("foot", 0, 6); s = width * k.rand(i, .18, .42); block(k, (np.cos(a) * width * .72, -s * .3, np.sin(a) * width * .62), (s, s * 1.5, s), f"f{i}", 10, 20, .05, fine=(9, 4, 2))


@family("Rock arch", LAND, **ROCK, span=(3.0, 30.0), height=(2.5, 20.0), thick=(.8, 8.0))
def rock_arch(k, span=7.0, height=5.0, thick=1.8):
    """A natural arch along X; `span` and `height` are the clear opening, but for its rough edge."""
    a, h = span / 2 + thick * .75, height + thick * .62
    tube(k, [(-a * 1.12, -2.2, 0), (-a * 1.02, h * .35, .1), (-a * .74, h * .82, 0), (0, h * 1.02, -.1), (a * .78, h * .80, 0), (a * 1.03, h * .34, .1), (a * 1.15, -2.2, 0)],
         np.array([1.35, 1.02, .88, .70, .84, 1.0, 1.45]) * thick, "arch", .085, flat=.85)


@family("Rock ledge", ("platformer", "adventure"), **ROCK, length=(1.0, 20.0), width=(1.0, 20.0), height=(.3, 10.0))
def rock_ledge(k, length=4.0, width=3.0, height=1.2):
    """Broken block with a level top to stand on, at `height`."""
    full = height + 1.0; edge = 1.9
    def form(p):
        return p * (edge / 1.25, 1, edge / 1.25) * np.stack([1 + .10 * (.5 - p[:, 1]), 0 * p[:, 0] + 1, 1 + .10 * (.5 - p[:, 1])], 1)
    d = dict(sharp=30, relief=.018, fine=(30, 11, 4), shape=lambda p: np.stack([form(p)[:, 0], np.minimum(p[:, 1] * 2, .5), form(p)[:, 2]], 1))
    block(k, (0, height / 2 - .5, 0), (length, full, width), "ledge", 10, **d)


@family("Cairn", ("exploration", "adventure", "sports"), **ROCK, height=(.5, 3.0))
def cairn(k, height=1.3):
    """Stones piled by hand to mark a path."""
    y, i, r = -.15, 0, dice(k, "cairn"); block(k, (0, -.5, 0), (height * .8, 1.1, height * .7), "bed", 10, 20, .03, fine=(10, 5, 2))
    while y < height:
        t = max(0.0, y / height); ring = max(1, int(round(6 * (1 - t) ** 1.1))); s = height * (.36 - .12 * t); h = height * (.15 - .03 * t)
        for j in range(ring):
            a = 2 * np.pi * j / ring + i * .9 + r.rand() * .3; far = 0 if ring == 1 else height * .27 * (1 - t) + .02
            block(k, (far * np.cos(a), y + h / 2, far * np.sin(a)), (s * (1.15 + .3 * r.rand()), h * 1.35, s * (.85 + .2 * r.rand())), f"c{i}-{j}", 10, 16, .035, fine=(8, 4, 2), yaw=r.rand() * 360)
        y += h; i += 1
