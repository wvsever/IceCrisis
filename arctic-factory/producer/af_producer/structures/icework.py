"""Families of ice and built snow. Ice is drawn in af-glacial-ice, where `wear` is how far light goes in: 0.4 crust, 1 a fresh break."""
import numpy as np
from ..fields import fbm
from .families import family
from .houses_snow import FLOWN, SNOW
from .shapes import block, dice, drift, tube

ICE = dict(material="af-glacial-ice", snow=.9)
LAND = ("platformer", "exploration", "adventure", "puzzle")


@family("Ice block", (*LAND, "racing"), **ICE, rests=True, size=(.3, 10.0), shape=("broken", "cut", "slab"), clear=(.3, 1.0))
def ice_block(k, size=1.6, shape="broken", clear=.7):
    """`cut` is sawn square by people, the others broke off a glacier."""
    if shape == "cut":
        block(k, (0, size * .5 - .04, 0), (size, size, size), "cut", 26, 9, .008, wear=clear, fine=(22, 8, 3), shape=lambda p: np.clip(p * 1.7, -.5, .5)); return
    w, h, d = (1, .9, .85) if shape == "broken" else (1.5, .38, 1.1); deep = .22 * h * size
    block(k, (0, h * size / 2 - deep, 0), (w * size, h * size, d * size), "b", 9, 40, .025, wear=clear)


@family("Ice spires", LAND, **ICE, height=(.5, 25.0), count=(1, 11), lean=(.0, 1.0))
def ice_spires(k, height=4.0, count=5, lean=.4):
    """Sharp crystals of ice that stand out of the ground together."""
    r = dice(k, "spires")
    for i in range(count):
        h = height * (1 if i == 0 else .30 + .5 * r.rand()); a = i * 2.39996 + r.rand() * .8; far = 0 if i == 0 else height * (.13 + .035 * i) ; w = h * (.20 + .08 * r.rand()); deep = max(1.0, .12 * h)
        out = lean * (22 + 16 * r.rand()) * (i > 0) + 4 * lean
        def form(p):
            t = np.clip(p[:, 1] + .5, 0, 1); return p * np.stack([1.25 - 1.12 * t ** 1.5, 0 * t + 1, 1.25 - 1.12 * t ** 1.5], 1)
        with k.at((far * np.cos(a), 0, far * np.sin(a)), yaw=90 - np.degrees(a), pitch=out):
            block(k, (0, (h - deep) / 2, 0), (w, h + deep, w * .85), f"i{i}", 7, 46, .016, wear=.62 + .3 * r.rand(), fine=(16, 7, 3), shape=form)


@family("Ice arch", LAND, **ICE, span=(2.0, 30.0), height=(2.0, 20.0), thick=(.5, 7.0))
def ice_arch(k, span=6.0, height=4.5, thick=1.3):
    a, h = span / 2 + thick * .75, height + thick * .6
    tube(k, [(-a * 1.1, -1.8, 0), (-a * 1.03, h * .4, 0), (-a * .68, h * .88, .1), (0, h, 0), (a * .72, h * .86, -.1), (a * 1.02, h * .38, 0), (a * 1.12, -1.8, 0)],
         np.array([1.5, 1.0, .78, .62, .80, 1.05, 1.5]) * thick, "arch", .06, wear=.62, flat=.9)


@family("Ice wall", (*LAND, "racing"), **ICE, length=(2.0, 20.0), height=(.8, 15.0))
def ice_wall(k, length=6.0, height=3.0):
    """Upright slabs, frozen together; its ends overlap those of the next one."""
    m = max(2, int(round(length / max(.9, height * .42)))); step = length / m
    for i in range(m):
        h = height * k.rand(i, .82, 1.08); block(k, ((i + .5) * step - length / 2, (h - 1.1) / 2, k.rand(("z", i), -.08, .08) * height), (step * 1.55, h + 1.1, height * k.rand(("d", i), .30, .44)), f"w{i}", 9, 34, .022,
                                                 wear=k.rand(("c", i), .45, .85), fine=(16, 7, 3), yaw=k.rand(("y", i), -9, 9))


@family("Ice step on the water", ("platformer", "puzzle", "boating"), **ICE, kind="water", size=(1.0, 15.0), above=(.1, 1.5))
def ice_step(k, size=3.0, above=.65):
    """A small slab afloat with a level top. Below about half a metre the sea washes the snow off."""
    thick = max(1.2, above * 4)
    block(k, (0, above - thick / 2, 0), (size, thick, size * .84), "step", 9, 30, .010, wear=.6, top=.55, fine=(26, 10, 4), shape=lambda p: p * (1.0, 1.8, 1.0))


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
