"""Families of ice and built snow. Ice is drawn in af-glacial-ice, where `wear` is how far light goes in: 0.4 crust, 1 a fresh break."""
import numpy as np
from ..fields import F, fbm
from ..fracture import noise3, soft
from .broken import chip, planes, rotation, solid, union
from .families import family
from .houses_snow import FLOWN, SNOW
from .shapes import block, dice, drift

ICE = dict(material="af-glacial-ice", snow=.9)
LAND = ("platformer", "exploration", "adventure", "puzzle")


@family("Ice block", (*LAND, "racing"), **ICE, rests=True, size=(.3, 10.0), shape=("broken", "cut", "slab", "wedge", "tower", "worn", "table"), clear=(.3, 1.0), faces=(0, 14), high=(.3, 2.5), deep=(.3, 2.5))
def ice_block(k, size=1.6, shape="broken", clear=.7, faces=0, high=1.0, deep=1.0):
    """`cut` is sawn square by people, the others broke off a glacier; the sea has rounded a `worn` one. `clear` is how far light goes in: white or deep blue.

    `high` and `deep` stretch it, `faces` is how many corners came off, 0 for the usual number.
    """
    stretch = deep
    if shape == "cut":
        block(k, (0, size * .5 - .04, 0), (size, size, size), "cut", 26, 9, .008, wear=clear, fine=(22, 8, 3), shape=lambda p: np.clip(p * 1.7, -.5, .5)); return
    if shape == "worn":
        block(k, (0, size * .32 * high, 0), (size * 1.1, size * .9 * high, size * stretch), "worn", faces + 8 if faces else 18, 5, .05, wear=clear, fine=(30, 12, 5)); return
    r = dice(k, "b"); w, h, d = (size * v for v in ((1, .95, .85) if shape == "broken" else {"wedge": (1.15, .9, .8), "tower": (.62, 1.7, .6), "table": (1.5, .6, 1.3)}.get(shape, (1.5, .42, 1.1)))); h, d = h * high, d * stretch; deep = .2 * h
    tip = rotation(0, r.uniform(-14, 14), r.uniform(-14, 14)) if shape in ("broken", "wedge") else rotation(0, r.uniform(-5, 5), r.uniform(-7, 7))
    body = chip(r, (w, h, d), (0, h / 2 - deep, 0), tip, faces or 6, {"broken": 2.5, "wedge": 6.0, "tower": 2.0, "table": .3}.get(shape, .6)); m = .72 * max(w, d)
    solid(k, "b", body, (-m, -deep - .25 * size, -m), (m, 1.25 * h, m), size, (shape,), wear=clear - .2, lost=.5 if shape == "broken" else .5)


@family("Ice spires", LAND, **ICE, height=(.5, 25.0), count=(1, 11), lean=(.0, 1.0))
def ice_spires(k, height=4.0, count=5, lean=.4):
    """What is left standing of a serac: sharp horns with flat sides, out of one foot."""
    r = dice(k, "spires"); horns, reach = [], 0
    for i in range(count):
        h = height * (1 if i == 0 else .30 + .5 * r.rand()); a = i * 2.39996 + r.rand() * .8; far = 0 if i == 0 else height * (.12 + .034 * i); w = h * (.13 + .06 * r.rand()); sides = r.randint(4, 7); deep = max(1.0, .12 * h)
        tip = rotation(90 - np.degrees(a), (lean * (18 + 14 * r.rand()) * (i > 0) + 4 * lean)); b = (np.arange(sides) + r.uniform(-.35, .35, sides)) * 2 * np.pi / sides; foot = np.array([far * np.cos(a), 0, far * np.sin(a)])
        slope = r.uniform(.5, 1.0, sides) * w / h * 1.15; n = np.stack([np.cos(b), slope, np.sin(b)], 1); d = w * r.uniform(.75, 1.05, sides) / np.linalg.norm(n, axis=1)
        horns.append(planes(np.concatenate([n, [[0, -1, 0], [r.uniform(-.9, .9), 1, r.uniform(-.9, .9)]]]) @ tip.T, [*d, deep, h * .93], foot)); reach = max(reach, far + w * 1.3 + h * np.sin(np.radians(36 * lean)) * (i > 0) + .1 * h)
    low = -max(1.0, .12 * height) - .1; solid(k, "horns", union(*horns), (-reach, low, -reach), (reach, 1.06 * height, reach), .42 * height, (count, lean), wear=.45, lost=.6)


@family("Ice arch", LAND, **ICE, span=(2.0, 30.0), height=(2.0, 20.0), thick=(.5, 7.0))
def ice_arch(k, span=6.0, height=4.5, thick=1.3):
    """A bridge of ice that the sea or a stream has cut through: free of ice for `span` at the ground and up to `height`."""
    r = dice(k, "arch"); a, h = span / 2, height; tip = [r.uniform(-.16, .16) for _ in range(4)]; top = h + .95 * thick; out = a + 1.55 * thick
    side = planes([(1, .22 + tip[0], 0), (-1, .22 + tip[1], 0), (.55, 1, tip[2]), (-.60, 1, tip[3]), (.04, 1, 0), (tip[2], .10, 1), (tip[3], .13, -1), (.5, .1, 1), (-.45, .1, -1), (0, -1, 0)],
                  [out, out, (top * .93 + .30 * out), (top * .95 + .32 * out), top, .95 * thick, .90 * thick, .95 * thick + .30 * out, .95 * thick + .30 * out, 1.4])
    def whole(p):
        y = np.maximum(p[:, 1], 0); q = np.sqrt((p[:, 0] / F(a)) ** 2 + (y / F(h)) ** 2); hole = (q - 1) * F(min(a, h))
        return np.minimum(side(p), hole - F(.05) * thick - F(.06) * thick * np.abs(p[:, 2]) / thick)
    m = out + .3 * (1 + thick); solid(k, "arch", whole, (-m, -1.5, -1.7 * thick), (m, top * 1.1 + .2, 1.7 * thick), 1.7 * thick, (), wear=.45, lost=.75)


@family("Ice wall", (*LAND, "racing"), **ICE, length=(2.0, 20.0), height=(.8, 15.0))
def ice_wall(k, length=6.0, height=3.0):
    """A row of towers as in a calving front; its ends overlap those of the next one."""
    r = dice(k, "wall"); m = max(2, int(round(length / max(.9, height * .42)))); step = length / m; deep = 1.05; towers = []
    for i in range(m):
        h = height * r.uniform(.80, 1.04); w = step * r.uniform(1.15, 1.5); d = height * r.uniform(.32, .44)
        towers.append(chip(r, (w, h + deep, d), ((i + .5) * step - length / 2, (h - deep) / 2, r.uniform(-.06, .06) * height), rotation(r.uniform(-14, 14), r.uniform(-4, 4), r.uniform(-5, 5)), r.randint(5, 7), 4))
    core = chip(r, (length * 1.04, .62 * height + deep, .28 * height), (0, (.62 * height - deep) / 2, 0), None, 4); m = length / 2 + .30 * step + .05 * height
    solid(k, "wall", union(core, *towers), (-m, -1.2, -.36 * height), (m, 1.15 * height, .36 * height), .55 * height, (), wear=.45, lost=.8)


@family("Ice step on the water", ("platformer", "puzzle", "boating"), **ICE, kind="water", size=(1.0, 15.0), above=(.1, 1.5))
def ice_step(k, size=3.0, above=.65):
    """A small slab afloat with a level top. Below about half a metre the sea washes the snow off."""
    r = dice(k, "step"); thick = max(1.2, above * 4); side = chip(r, (size, 99, size * .88), (0, 0, 0), None, 8)
    def whole(p):                                            # the sea cuts a notch at the water line and leaves a foot below it
        y = p[:, 1]; notch = F(.05 * size) * np.exp(-((y - .05) / F(.10 + .1 * above)) ** 2); foot = F(.05 * size) * soft(-.05, -.4, y) - F(.10) * size * soft(-.35 * thick, above - thick, y)
        return np.minimum(np.minimum(side(p) - notch + foot, F(above) - y), y - F(above - thick))
    m = .62 * size; solid(k, "step", whole, (-m, above - thick - .1, -m), (m, above + .1 + .03 * size, m), max(.5, min(.6 * size, 1.6 * thick)), (above,), wear=.45, lost=.7, calm=lambda p: soft(above - .02, above - .16, p[:, 1]))


def _bent(length, turn):
    """Coordinates of a border that runs along X and turns by `turn` degrees at the middle, its inside towards +Z: (along, inwards)."""
    h = np.radians(turn) / 2; c, s = F(np.cos(h)), F(np.sin(h))
    def f(p):
        x = np.abs(p[:, 0]); return (x * c + p[:, 2] * s) * np.sign(p[:, 0] + F(1e-9)), p[:, 2] * c - x * s
    return f, lambda along, inward: np.array([np.sign(along) * (abs(along) * np.cos(h) - inward * np.sin(h)), 0, abs(along) * np.sin(h) + inward * np.cos(h)]), np.degrees(h)


@family("Broken edge of an ice floe", ("platformer", "puzzle", "boating", "survival"), **ICE, kind="water", dry=True, length=(1.0, 12.0), above=(.15, 1.2), turn=(0.0, 100.0))
def floe_edge(k, length=4.0, above=.45, turn=0.0):
    """Rim for a floe of any convex outline. The outline runs along X at Z = 0 with the water towards -Z; put one piece after the other, `length` apart.

    With `turn` the outline bends by so many degrees in the middle, for a corner. The top is level at `above` and slips under the game's own ice behind it.
    """
    r = dice(k, "edge"); way, place, half = _bent(length, turn); deep = 2.6 * above + .35; w = 1.1 + 1.2 * above; blocks = []; n = max(2, int(length / (1.1 * above + .55)))
    for i in range(n):                                        # pieces that have split off and tipped towards the water
        if r.rand() < .55:
            at = ((i + r.uniform(.3, .7)) / n - .5) * length * .92; size = above * r.uniform(.7, 1.3) + .2; c = place(at, r.uniform(-.25, .12) * size); c[1] = above * r.uniform(-.25, .25)
            blocks.append(chip(r, (size * 1.5, size * .75, size), c, rotation(-np.sign(at) * half + r.uniform(-25, 25), r.uniform(-32, 6), r.uniform(-14, 14)), 5))
    def whole(p):
        a, z = way(p); y = p[:, 1]; out = F(.16 + .1 * above) * (.9 * noise3(p * (1, 0, 1), (1.7, 1, 1.7), 41) + .5 * noise3(p * (1, 0, 1), (.6, 1, .6), 42))
        notch = F(.10 + .16 * above) * np.exp(-((y - .04) / F(.07 + .12 * above)) ** 2); foot = F(.30 * above + .1) * soft(.0, -.35, y) - F(.5 * above) * soft(-.4 * deep, -deep, y)
        top = F(above) - F(.16) * soft(.45 * w, w, z) - y
        return np.minimum(np.minimum(np.minimum(z + out - notch + foot, F(w) - z), np.minimum(top, y + F(deep))), F(length / 2 + .12) - np.abs(a))
    corner = np.stack([place(s * (length / 2 + .2), v) for s in (-1, 1) for v in (-.7 - .6 * above, w + .1)] + [place(0, -.8 - .6 * above), place(0, w + .2)]); lo, hi = corner.min(0), corner.max(0)
    solid(k, "edge", union(whole, *blocks), (lo[0] - .1, -deep - .1, lo[2] - .1), (hi[0] + .1, above * 1.9 + .35, hi[2] + .1), .75 * above + .45, (above, turn), wear=.42, lost=.75,
          calm=lambda p: 1 - soft(.25 * w, .5 * w, way(p)[1]) * soft(above - .25, above - .1, p[:, 1]))


@family("Pressure ridge", ("survival", "exploration", "adventure", "platformer", "racing"), **ICE, rests=True, length=(1.5, 15.0), height=(.3, 4.0), turn=(0.0, 100.0))
def pressure_ridge(k, length=5.0, height=1.1, turn=0.0):
    """Plates that two floes pushed up against each other, heaped along X. Pieces follow each other `length` apart; with `turn` the heap bends in the middle."""
    r = dice(k, "ridge"); way, place, half = _bent(length, turn); thick = .12 + .16 * height; n = int(np.clip(6.0 * length / height, 8, 60)); parts = []
    for i in range(n):
        at = ((i + r.rand()) / n - .5) * length * 1.02; side = r.uniform(-1, 1); up = (1 - abs(side)) * r.uniform(.55, 1.0); long = height * r.uniform(.6, 1.3) * (.6 + .5 * up)
        c = place(at, side * .95 * height); c[1] = max(.04, up * .68 * height); steep = np.sign(-side) * r.uniform(20, 65) * (.5 + .7 * up)
        parts.append(chip(r, (long * r.uniform(.8, 1.3), thick * r.uniform(.8, 1.25), long), c, rotation(-np.sign(at) * half + r.uniform(-38, 38), steep, r.uniform(-16, 16)), r.randint(4, 7), .8))
    def heap(p):                                             # small rubble and snow fill the gaps
        a, z = way(p); crest = F(.34 * height) * (1 + .7 * noise3(p * (1, 0, 1), (1.3 * height,) * 3, 43)) * soft(length / 2 + .45 * height, length / 2 - .5 * height, np.abs(a))
        return np.minimum(np.minimum((crest - np.abs(z) * F(.26) - p[:, 1]) * F(.9), p[:, 1] + F(.14 + .05 * height)), F(length / 2 + .5 * height) - np.abs(a))
    box = np.stack([place(s * (length / 2 + .55 * height), v * 1.75 * height) for s in (-1, 1) for v in (-1, 1)] + [place(0, -1.8 * height), place(0, 1.8 * height)]); lo, hi = box.min(0), box.max(0); under = .16 + .06 * height
    solid(k, "ridge", lambda p: np.minimum(union(heap, *parts)(p), p[:, 1] + F(under - .01)), (lo[0], -under - .08, lo[2]), (hi[0], 1.55 * height + .1, hi[2]), .62 * height, (turn,), wear=.45, lost=.3, cells=.8)


@family("Snow wall", ("survival", "sports", "racing", "settlement"), rests=True, length=(1.0, 12.0), height=(.4, 2.5))
def snow_wall(k, length=3.0, height=1.1):
    """Wall of sawn snow blocks, as a windbreak or the edge of a course."""
    h = .34; rows = max(1, int(round(height / h))); h = height / rows; w = .72
    for j in range(rows):
        m = max(1, int(round(length / w))); step = length / m
        for i in range(m + j % 2):
            a, b = max(-length / 2, -length / 2 + (i - .5 * (j % 2)) * step), min(length / 2, -length / 2 + (i + 1 - .5 * (j % 2)) * step); key = f"{j}/{i}"
            if j == rows - 1 and m > 3 and k.rand(key + "gone") < .14:
                continue
            block(k, ((a + b) / 2, (j + .5) * h - .03, k.rand(key, -.03, .03)), (b - a + .02, h * 1.05, .42), key, 24, 9, .012, SNOW, FLOWN, .1, fine=(8, 3, 1), shape=lambda p: np.clip(p * 1.55, -.5, .5))
    drift(k, [(-length / 2, 0, .3), (length / 2, 0, .3)], .8, .3 * min(1, height), "lee"); drift(k, [(-length / 2, 0, -.3), (length / 2, 0, -.3)], .5, .14, "wind")


@family("Snow shelter", ("survival", "exploration", "adventure"), rests=True, radius=(1.0, 4.0))
def snow_shelter(k, radius=1.7):
    """Dome of sawn snow blocks with a low way in at the front."""
    R, d = radius, k.detail; rows = (7, 4, 2)[d]; sides = (18, 9, 6)[d]; door = .42
    for j in range(rows):
        e0, e1 = (j / rows) * 1.45, ((j + 1) / rows) * 1.45; m = max(5, int(round(sides * np.cos(e0))))
        for i in range(m):
            a0 = (i + .5 * (j % 2)) * 2 * np.pi / m; a1 = a0 + 2 * np.pi / m; mid = (a0 + a1) / 2
            if abs(np.sin(mid / 2)) < np.sin(.34 / R) and R * np.sin(e1) < door * 1.6:          # the way in, towards -Z
                continue
            gap = .012 / R; out = 1 + k.rand((j, i), -.012, .012); n = 3 if d == 0 else 2
            g = np.array([[(r * np.cos(e) * np.sin(a), r * np.sin(e), -r * np.cos(e) * np.cos(a)) for a in np.linspace(a0 + gap, a1 - gap, n)] for r, e in
                          ((R * .84, e0 + gap), (R * out * .985, e0 + gap), (R * out, e0 + 3 * gap), (R * out, e1 - 3 * gap), (R * out * .985, e1 - gap), (R * .84, e1 - gap))])
            g = g[:, ::-1]; k.grid(g, SNOW, FLOWN, .1, crease=50, both=True)
            for q in (0, -1) if d == 0 else ():
                p = g[:, q]; k.poly(p if q else p[::-1], SNOW, FLOWN, .1)
    k.lathe([(0, R * .84 * np.sin(1.35)), (R * .22, R * .84 * np.sin(1.35)), (R * .20, R * 1.0), (0, R * 1.02)], SNOW, FLOWN, .1, (12, 7, 5)[d])
    w, L = door * 1.15, R * .9; t = np.linspace(0, np.pi, (11, 6, 4)[d])
    for a, b, f in ((w + .22, w + .30, 1), (w, w + .02, -1)):                                                   # the tunnel, outside and inside
        g = np.array([[(r * np.cos(q), r * np.sin(q) * 1.05 - .03, z) for q in t] for r, z in ((a, -R - L * .55), (b, -R * .84))]); k.grid(g if f > 0 else g[::-1], SNOW, FLOWN, .1, crease=60)
    g = np.array([[(r * np.cos(q), r * np.sin(q) * 1.05 - .03, -R - L * .55) for q in t] for r in (w, w + .22)]); k.grid(g[::-1], SNOW, FLOWN, .1)
    drift(k, [(R * 1.05 * np.sin(a), 0, -R * 1.05 * np.cos(a)) for a in np.linspace(.75, 2 * np.pi - .75, 14)], .7, .3, "foot")


@family("Snow drift", (*LAND, "racing", "survival"), rests=True, length=(1.0, 25.0), height=(.2, 3.0))
def snow_drift(k, length=5.0, height=.7):
    """Blown from -Z: a long windward side and a steep lee."""
    m = ((60, 26), (20, 10), (8, 5))[k.detail]; s = int(k.rand("drift") * 1e5); from_ = np.linspace(0, 1, m[1]); x = np.linspace(-.5, .5, m[0]); X, T = np.meshgrid(x, from_)
    end = np.clip(1 - (2 * X) ** 2, 0, 1) ** .7; wave = 1 + .5 * fbm(X * 4, T * 2, s, 3); up = np.where(T < .68, np.sin(np.clip(T / .68, 0, 1) * np.pi / 2) ** 1.5, np.maximum(np.cos(np.clip((T - .68) / .32, 0, 1) * np.pi / 2), 0) ** .8)
    y = height * end * up * wave + .04 * height * fbm(X * 22, T * 9, s + 1, 3) * end - .05
    bend = .35 * height * np.sin(X * 5 + s); k.grid(np.stack([X * length, y, -((.5 - T) * height * 4.6 * (.55 + .45 * end) + bend)], -1)[::-1], SNOW, FLOWN, .1, crease=80)


@family("Icicles", LAND, rests=True, length=(1.0, 10.0), drop=(.3, 4.0))
def icicle_curtain(k, length=3.0, drop=1.2):
    """A curtain of icicles that hangs down from Y = 0, for under an arch, a ledge or a roof. Lift it to where it hangs."""
    m = int(length / .16 / (1, 2, 4)[k.detail]); r = dice(k, "curtain")
    for i in range(m):
        t = (i + .2 + .6 * r.rand()) / m; here = .35 + .65 * np.sin(t * np.pi) * abs(np.sin(t * 7 + k.rand("w", 0, 6))) ** .5; h = drop * here * (.35 + .65 * r.rand()); w = .03 + .055 * h * (1, 1.5, 2.6)[k.detail]
        x = (t - .5) * length; z = .10 * np.sin(t * 15) + .06 * r.rand()
        k.lathe([(0, -h), (w * .25, -h * .9), (w * .6, -h * .45), (w, -h * .12), (w * 1.7, .0), (0, .05)], "ice", (.82, .91, .96), .2 + .3 * r.rand(), (9, 5, 3)[k.detail], (x, 0, z), crease=70)
