"""Families for camps and supplies: shelters, stores and the small things of people who live outside."""
import numpy as np
from .families import COLOUR, PALETTE, family
from .harbour import BLACK, GALV, GREYWOOD, ROPE, RUST, _barrel, _coil, _grain, _lod, _pole, _wave
from .houses_snow import FLOWN, SNOW, pillow
from .houses_things import sled as dog_sled
from .props import _jerrycan
from .shapes import block, drift

OUT = ("survival", "exploration", "adventure")
WOOD, STEEL = (.74, .62, .46), "painted-steel"


def _shade(tint, f):
    return tuple(min(1, c * f) for c in tint)


def _guy(k, a, b, peg=True):
    if k.detail < 2:
        k.pipe([a, b], _lod(k, .005, .010), "moulded", (.80, .55, .14), .3, _lod(k, 4, 3), caps=False)
        if peg and k.detail == 0:
            k.pipe([(b[0], b[1] + .05, b[2]), (b[0], b[1] - .2, b[2])], .008, "metal", GALV, .4, 5)


@family("Tent", OUT, rests=True, style=("dome", "tunnel", "ridge"), length=(1.8, 8.0), colour=COLOUR, torn=bool)
def tent(k, style="dome", length=2.6, colour="orange", torn=False):
    """The way in is at the front. `torn` lets the cloth of the front half hang from its poles."""
    d, L, t = k.detail, length, PALETTE[colour]; dark = _shade(t, .62); n = _lod(k, 25, 11, 5); ribs = {"dome": 2, "tunnel": 4, "ridge": 2}[style]; W = {"dome": L, "tunnel": L * .46, "ridge": L * .68}[style]; H = {"dome": L * .47, "tunnel": L * .30, "ridge": L * .50}[style]
    a = np.linspace(0, np.pi, n); m = _lod(k, 29, 9, 4); u = np.linspace(-1, 1, m)
    def skin(u, a, out=0.0):
        """Point of the cloth: u from front (-1) to back (1), a over the top from right to left."""
        if style == "dome":
            r = np.sqrt(np.clip(1 - u * u, 0, 1)); sag = 1 - .035 * np.sin(4 * np.arctan2(u, np.cos(a) * r + 1e-9)) ** 2 * (d == 0); return np.stack([np.cos(a) * r * W / 2 * sag, np.sin(a) ** .8 * r ** .75 * H * sag + out - .03, u * W / 2], -1)
        if style == "tunnel":
            hoop = 1 - .05 * np.sin((u + 1) * 1.5 * np.pi) ** 2; end = np.clip((1 - np.abs(u)) / .10, 0, 1) ** .5; r = hoop * (.10 + .90 * end); return np.stack([np.cos(a) * W / 2 * r, np.sin(a) * H * r + out - .03, u * L / 2], -1)
        s = np.abs(1 - 2 * a / np.pi); sag = .06 * H * (1 - u * u) * (1 - s) + .05 * H * np.sin(s * np.pi) * (1 - u ** 4); return np.stack([np.sign(np.pi / 2 - a) * s * W / 2, (1 - s) * H - sag + out - .03, u * L / 2], -1)
    U, A = np.meshgrid(u, a, indexing="ij"); g = skin(U, A)
    if d == 0:
        g = g + np.stack([0 * U, _wave(k, g, "cloth", .5) * .008 * np.sin(A), 0 * U], -1)
    if torn:
        fall = np.clip((-U - .05) * 2.2, 0, 1); g[..., 1] *= 1 - fall * (.72 + .2 * np.sin(A * 5) * np.sin(U * 9))
    k.grid(g[::-1, ::-1], "moulded", t, .5 if torn else .25, 50, both=True)
    if style == "ridge":
        for e in (-1, 1):
            if torn and e < 0:
                continue
            q = [(-W / 2, -.03, e * L / 2), (W / 2, -.03, e * L / 2), (0, H, e * L / 2)]; k.poly(q if e > 0 else q[::-1], "moulded", dark, .3); k.poly(q[::-1] if e > 0 else q, "moulded", dark, .3)
    if d < 2:
        for i in range(ribs):                                       # poles in their sleeves
            if style == "dome":
                w = np.linspace(0, np.pi, n); c, s = ((.707, .707), (.707, -.707))[i]; x = np.cos(w); p = np.stack([x * c * W / 2, np.sin(w) ** .75 * H + .012, x * s * W / 2], 1)
            elif style == "tunnel":
                v = -.9 + 1.8 * i / (ribs - 1); p = skin(np.full(n, v), a, .0); p = p * (1.012, 1.012, 1) + (0, .008, 0)
            else:
                v = (-1, 1)[i] * 1.004; p = np.array([(W / 2, -.1, v * L / 2), (0, H + .03, v * L / 2), (-W / 2, -.1, v * L / 2)])
            k.pipe(p, _lod(k, .011, .016), "moulded" if style != "ridge" else "timber", dark if style != "ridge" else WOOD, .3, _lod(k, 6, 3))
        if style == "ridge":
            k.pipe([(0, H + .015, -L / 2 - .1), (0, H - (.0 if not torn else .02), L / 2 + .1)], .018, "timber", WOOD, .4, _lod(k, 6, 3))
        front = {"dome": -.80, "tunnel": -.93, "ridge": -1.0}[style]
        if not torn and d == 0:                                     # the door: a darker panel with its zip and a storm flap
            z = skin(np.array([front]), np.array([np.pi / 2]))[0][2] - (.05 if style != "ridge" else .012); h = H * (.66 if style != "ridge" else .78); w = W * .20; arch = [(w * np.cos(q), h * np.sin(q) ** .7) for q in np.linspace(0, np.pi, 13)]
            lie = (.30 if style == "dome" else .10) * H if style != "ridge" else 0; p = [(x, y - .02, z - lie * (1 - y / h)) for x, y in arch]; k.poly(p[::-1], "moulded", _shade(t, .45), .2); k.pipe(p, .008, "moulded", (.1, .1, .1), .2, 4)
        for sx in (-1, 1):
            for v in ((-.62, .62) if style == "dome" else (-.9, 0, .9)):
                q = skin(np.array([v]), np.array([np.pi / 2 - sx * .75]))[0]
                if not torn or v > 0:
                    _guy(k, q, (q[0] + sx * W * .42, .02, q[2] + v * .35))
    for sx in (-1, 1):
        drift(k, [(sx * W * .5 * (.72 if style == "dome" else 1), 0, -L * .33), (sx * W * .54, 0, 0), (sx * W * .5 * (.72 if style == "dome" else 1), 0, L * .36)], .42, .16, f"v{sx}")
    drift(k, [(-W * .42, 0, L * .47), (0, 0, L * .53), (W * .42, 0, L * .47)], .7, .32, "back")


@family("Supply crate", (*OUT, "platformer", "puzzle"), rests=True, width=(.3, 3.0), height=(.3, 3.0), depth=(.3, 3.0), style=("planks", "framed", "plastic", "steel"), colour=COLOUR, open=bool)
def crate(k, width=1.0, height=1.0, depth=1.0, style="framed", colour="olive", open=False):
    """`open` takes the lid off and leans it on the side."""
    w, h, d0, d = width, height, depth, k.detail; t = PALETTE[colour]; s = min(w, h, d0); y0 = -.03
    if style in ("planks", "framed"):
        b = max(.018, .03 * s); wood = WOOD
        if open and d == 0:
            for x, z, sx, sz in ((0, -1, w, b), (0, 1, w, b), (-1, 0, b, d0), (1, 0, b, d0)):
                k.box((x * (w - b) / 2, h / 2 + y0, z * (d0 - b) / 2), (sx, h, sz), "timber", wood, .45, along="x" if sz == b else "z")
            k.box((0, h * .36, 0), (w - 2 * b, h * .6, d0 - 2 * b), SNOW, FLOWN, .1)
        else:
            k.box((0, h / 2 + y0, 0), (w, h, d0), "timber", wood, .45, along="x")
            if open and d:
                k.panel((-w / 2 + b, h + y0 + .004, d0 / 2 - b), (w / 2 - b, h + y0 + .004, d0 / 2 - b), (-w / 2 + b, h + y0 + .004, -d0 / 2 + b), SNOW, FLOWN, .1)
        if d == 0 or (d == 1 and style == "framed"):
            f = (.11 if style == "framed" else .07) * s; e = b * .9; tint = _shade(wood, .84)
            for z in (-1, 1):
                for x in (-1, 1):
                    k.box((x * (w / 2 - f / 2), h / 2 + y0, z * (d0 / 2 + e / 2)), (f, h, e), "timber", tint, .5, along="y")
                for y in (0, 1):
                    k.box((0, y0 + f / 2 + y * (h - f), z * (d0 / 2 + e / 2)), (w - 2 * f, f, e), "timber", tint, .5, along="x")
                if style == "framed":
                    k.beam((-w / 2 + f, y0 + f, z * (d0 / 2 + e / 2)), (w / 2 - f, h + y0 - f, z * (d0 / 2 + e / 2)), e, f, "timber", tint, .5, up=(0, 1, 0))
            for x in (-1, 1):
                for z in (-1, 1):
                    k.box((x * (w / 2 + e / 2), h / 2 + y0, z * (d0 / 2 - f / 2 + e)), (e, h, f), "timber", tint, .5, along="y")
                for y in (0, 1):
                    k.box((x * (w / 2 + e / 2), y0 + f / 2 + y * (h - f), 0), (e, f, d0 - 2 * f + 2 * e), "timber", tint, .5, along="z")
            for x, z in ((a, c) for a in (-1, 1) for c in (-1, 1)) if d == 0 else ():
                for y in (.06, .5, .94):
                    k.cylinder((x * (w / 2 - f / 2), y * h + y0, z * (d0 / 2 + e)), (x * (w / 2 - f / 2), y * h + y0, z * (d0 / 2 + e + .004)), .012 * s ** .5, "metal", RUST, .7, 6)
        if open and d < 2:
            with k.at((w / 2 + b + h * .16, 0, 0), roll=17):
                k.box((0, d0 * .48, 0), (b * 1.4, d0, w), "timber", _shade(wood, .9), .5, along="z")
        elif d == 0 and style == "planks":                            # gaps between the boards of the lid
            for i in range(1, int(d0 / .16)):
                k.box((0, h + y0 + .001, -d0 / 2 + i * .16), (w, .003, .012), "timber", _shade(wood, .3), .5, along="x")
    else:
        surface = "moulded" if style == "plastic" else STEEL; r = .06 * s; ring = lambda a, y: [(sx * (w / 2 - a) + q * 0, y, sz * (d0 / 2 - a)) for sx, sz, q in ((-1, 1, 0), (1, 1, 0), (1, -1, 0), (-1, -1, 0))]
        if d:
            k.box((0, h / 2 + y0, 0), (w, h, d0), surface, t, .35)
        else:
            lid = h * .78; k.grid(np.array([ring(r, y0), ring(r * .3, y0 + r), ring(0, lid - r), ring(0, lid - .02 * s)], float), surface, t, .35, 30, close=True); k.poly(ring(r, y0)[::-1], surface, t, .35)
            if open:
                k.poly(ring(0, lid - .02 * s), SNOW, FLOWN, .1); k.grid(np.array([ring(0, lid - .02 * s), ring(-.02 * s, lid - .02 * s), ring(-.02 * s, lid + .01), ring(.05 * s, lid + .01), ring(.05 * s, lid - .02 * s)], float), surface, t, .35, 30, close=True)
            else:
                k.grid(np.array([ring(-.025 * s, lid - .02 * s), ring(-.025 * s, lid + .04 * s), ring(.01 * s, lid + .04 * s), ring(r * .4, h + y0 - r * .5), ring(r, h + y0)], float), surface, _shade(t, .9), .35, 30, close=True); k.poly(ring(r, h + y0), surface, _shade(t, .9), .35)
            n = max(2, int(w / .28))
            for i in range(n):                                      # stiffening ribs, latches and handles
                x = -w / 2 + w * (i + .5) / n
                for z in (-1, 1):
                    k.box((x, lid * .45, z * (d0 / 2 + .008 * s)), (.05 * s, lid * .72, .03 * s), surface, t, .35)
            for x in (-.28, .28):
                k.box((x * w, lid, -d0 / 2 - .03 * s), (.10 * s, .16 * s, .03 * s), "metal", GALV, .4)
            for x in (-1, 1):
                k.pipe([(x * w / 2, lid * .62, -.14 * s), (x * (w / 2 + .05 * s), lid * .62, -.14 * s), (x * (w / 2 + .05 * s), lid * .62, .14 * s), (x * w / 2, lid * .62, .14 * s)], .014 * s ** .5, "metal", GALV, .4, 6)
    if not open:
        pillow(k, (0, h + y0, 0), (w * .96, d0 * .96), .05 + .04 * s, "lid")


@family("Barrels", (*OUT, "racing", "driving", "platformer"), rests=True, count=(1, 7), colour=COLOUR, made_of=("steel", "plastic"), fallen=(0, 3))
def barrels(k, count=1, colour="blue", made_of="steel", fallen=0):
    surface = STEEL if made_of == "steel" else "moulded"; t = PALETTE[colour]
    spots = [(0, 0), (.62, .1), (.28, .60), (-.36, .58), (-.60, .02), (-.28, -.56), (.36, -.52)]
    for i in range(count):
        x, z = spots[i]
        with k.at((x + k.rand(i, -.02, .02), -.02, z), yaw=k.rand(("y", i), 0, 360)):
            _barrel(k, (0, 0, 0), _shade(t, k.rand(("t", i), .85, 1.1)), surface); pillow(k, (0, .88, 0), (.46, .46), .05, f"p{i}")
    for i in range(fallen):
        with k.at((-1.0 - .35 * i, .27, -.5 + i * .85), yaw=k.rand(("f", i), 0, 360)), k.at((0, 0, -.44), pitch=90):
            _barrel(k, (0, 0, 0), _shade(t, .9), surface)
    drift(k, [(-.8 * min(1, count / 3) - .3, 0, .45 + .35 * (count > 2)), (.8 * min(1, count / 3) + .3, 0, .45 + .35 * (count > 2))], .6, .2, "lee")


@family("Camp fire", OUT, rests=True, lit=bool, kettle=bool)
def camp_fire(k, lit=True, kettle=True):
    """A ring of stones with burning or burnt wood. Flames and light are the game's. The coals glow when `lit`."""
    d = k.detail; n = _lod(k, 11, 9, 5)
    for i in range(n):
        a = 2 * np.pi * i / n; s = k.rand(i, .17, .25); block(k, (.42 * np.cos(a), s * .26, .42 * np.sin(a)), (s * 1.2, s, s), f"s{i}", 10, 16, .04, fine=(8, 3, 1), yaw=-np.degrees(a) + 90)
    k.lathe([(.38, .02), (.22, .05), (0, .07)], "masonry", (.10, .10, .10), .6, _lod(k, 14, 7, 5))
    for i in range(_lod(k, 6, 4, 3)):
        a = i * 2 * np.pi / 6 * (1, 1.5, 2)[d] + .3; c = np.array([np.cos(a), 0, np.sin(a)])
        with _grain(k, f"l{i}"):
            k.pipe([c * .34 + (0, .07, 0), -c * .05 + (0, .30, 0)], .035, "timber", (.16, .13, .11), .8, _lod(k, 7, 4, 3))
        if lit and d < 2:
            for q in (.30, .55, .8):
                p = c * (.34 - .39 * q) + (0, .07 + .23 * q - .03, 0); k.lathe([(0, -.03), (.033, 0), (0, .03)], "glass", (1, .34, .06), .9, _lod(k, 6, 4), p)
    if lit and d < 2:
        for i in range(_lod(k, 16, 5)):
            a, r = k.rand(("c", i), 0, 6.28), k.rand(("r", i)) ** .5 * .24; k.lathe([(0, -.02), (.035, .0), (0, .03)], "glass", (1, .30, .04), k.rand(("g", i), .5, 1), 5, (r * np.cos(a), .075, r * np.sin(a)))
    if kettle and d < 2:
        for i in range(3):
            a = i * 2 * np.pi / 3 + .5; _pole(k, (.62 * np.cos(a), -.03, .62 * np.sin(a)), (-.05 * np.cos(a), 1.25, -.05 * np.sin(a)), .018, f"t{i}", WOOD)
        k.pipe([(0, 1.18, 0), (0, .68, 0)], .006, "metal", (.3, .3, .3), .5, 4, caps=False)
        k.lathe([(0, .40), (.10, .40), (.12, .44), (.10, .55), (.05, .585), (0, .60)], "metal", (.20, .20, .21), .6, _lod(k, 14, 7)); k.pipe([(-.10, .52, 0), (-.08, .66, 0), (0, .70, 0), (.08, .66, 0), (.10, .52, 0)], .007, "metal", (.3, .3, .3), .5, 5)
        k.pipe([(0, .47, -.10), (0, .53, -.19)], .016, "metal", (.20, .20, .21), .6, 6)


@family("Lean-to", OUT, width=(1.5, 6.0), colour=COLOUR)
def lean_to(k, width=2.6, colour="olive"):
    """A tarpaulin over poles, open at the front."""
    W, d = width, k.detail; H, D = 1.75, 2.1; n, m = _lod(k, 21, 7, 3), _lod(k, 15, 5, 3); u, v = np.meshgrid(np.linspace(-.54, .54, n), np.linspace(1, 0, m))
    for s in (-1, 1):
        _pole(k, (s * W / 2, -.9, -D / 2), (s * W / 2, H + .1, -D / 2), .045, f"p{s}", WOOD)
    _pole(k, (-W / 2 - .2, H, -D / 2), (W / 2 + .2, H, -D / 2), .04, "ridge", WOOD)
    y = H * (1 - v) + .045 - .22 * np.sin(v * np.pi) * (1 - (2 * u) ** 2 * .75) + .02 * np.sin(u * 23) * v; g = np.stack([u * W, y, (v - .5) * D], -1)
    k.grid(np.concatenate([g, (g[-1] + (0, -.22, -.03))[None]])[:, :], "moulded", PALETTE[colour], .45, 60, both=True)
    for s in (-1, 0, 1):
        _guy(k, (s * W / 2, H, -D / 2), (s * W * .62, .0, -D * 1.15)) if s else None
    drift(k, [(-W * .55, 0, D / 2), (W * .55, 0, D / 2)], .8, .30, "lee")
    for i in range(_lod(k, 5, 2, 0)):
        k.box((-W * .25 + k.rand(i, -.1, .1), .10 + (i // 3) * .16, .25 - .18 * (i % 3)), (.9, .14, .15), "timber", _shade(WOOD, k.rand(("t", i), .7, 1)), .5, along="x")


@family("Marker flag", ("exploration", "racing", "sports", "survival"), height=(.6, 6.0), colour=COLOUR, torn=bool)
def marker_flag(k, height=1.9, colour="red", torn=False):
    """A cane with a flag that blows towards +X."""
    H, d = height, k.detail; lean = k.rand("lean", -2.5, 2.5)
    with k.at((0, 0, 0), roll=lean):
        k.pipe([(0, -.9, 0), (0, H, 0)], .006 + .005 * H, "timber", (.80, .68, .42), .4, _lod(k, 8, 4, 3)); w, h = H * .30 * (.6 if torn else 1), H * .17; n, m = _lod(k, 17, 5, 2), _lod(k, 7, 3, 2)
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m)); end = 1 - (.25 * np.abs(np.sin(v * 9 + 1)) if torn else 0)
        z = .13 * w * np.sin(u * 7 - v * 1.5) * u ** .6; g = np.stack([u * w * end, H - h * 1.05 + v * h * (1 - .12 * u) - .16 * h * u, z], -1); k.grid(g, "moulded", PALETTE[colour], .5 if torn else .3, 60, both=True)
    drift(k, [(-.22, 0, .05), (.22, 0, 0)], .4, .1, "foot")


@family("Dog sled", OUT, rests=True, length=(1.6, 3.6), buried=bool)
def sled(k, length=2.4, buried=False):
    """`buried`: left behind, its back half under a drift."""
    with k.at((0, -.10 if buried else 0, 0), yaw=-90, roll=-7 if buried else 0):
        if k.detail == 2:
            k.box((0, .22, 0), (length * .9, .22, .62), "timber", WOOD, .5)
        else:
            dog_sled(k, 0, 0, 0, 0, length)
    drift(k, [(-.6, 0, length * .22), (.7, 0, length * .36)], 1.5 if buried else .5, .75 if buried else .12, "drift")


@family("Cache on posts", OUT, height=(1.5, 4.0))
def cache(k, height=2.4):
    """A small store on legs, out of reach of bears, with its ladder."""
    H, d = height, k.detail; w = 1.8
    for x in (-1, 1):
        for z in (-1, 1):
            _pole(k, (x * .85, -1.0, z * .85), (x * .72, H, z * .72), .085, f"{x}{z}", GREYWOOD)
            if d == 0:
                k.lathe([(.11, 0), (.12, .02), (.12, .38), (.11, .40)], "metal", GALV, .5, 10, (x * .78, H * .55, z * .78))
    k.box((0, H + .06, 0), (w + .3, .12, w + .3), "timber", GREYWOOD, .5, along="x"); wall = 1.15
    k.box((0, H + .12 + wall / 2, 0), (w, wall, w), "timber", _shade(WOOD, .85), .5, along="x")
    if d == 0:
        for i in range(1, 6):
            for z in (-1, 1):
                k.box((0, H + .12 + i * wall / 6, z * (w / 2 + .002)), (w, .014, .006), "timber", (.16, .13, .10), .5, along="x")
    for s in (-1, 1):
        a, b = (s * (w / 2 + .28), H + wall - .05, 0), (0, H + wall + .72, 0); q = np.array([(a[0], a[1], -w / 2 - .25), (a[0], a[1], w / 2 + .25), (b[0], b[1], w / 2 + .25), (b[0], b[1], -w / 2 - .25)]); q = q if s < 0 else q[::-1]
        k.poly(q if np.cross(q[1] - q[0], q[2] - q[1])[1] > 0 else q[::-1], "roofing", (.30, .30, .31), .5, along=(0, 0, 1)); k.poly((q if np.cross(q[1] - q[0], q[2] - q[1])[1] < 0 else q[::-1]) - (0, .05, 0), "timber", WOOD, .5)
    for z in (-1, 1):
        q = [(-w / 2, H + .12 + wall, z * w / 2), (w / 2, H + .12 + wall, z * w / 2), (0, H + wall + .70, z * w / 2)]; k.poly(q if z > 0 else q[::-1], "timber", _shade(WOOD, .8), .5, along=(0, 1, 0))
    if d < 2:
        k.box((0, H + .12 + .5, -w / 2 - .02), (.62, .86, .05), "timber", (.40, .18, .12), .5, along="y")
        with k.at((.1, 0, -w / 2 - .12), pitch=14, yaw=180):
            for x in (-.2, .2):
                _pole(k, (x, -.05, 0), (x, H + .25, 0), .03, f"l{x}", WOOD)
            for i in range(int(H / _lod(k, .32, .64))):
                k.pipe([(-.23, .25 + i * _lod(k, .32, .64), 0), (.23, .25 + i * _lod(k, .32, .64), 0)], .02, "timber", WOOD, .5, _lod(k, 6, 3))
    k.icicles((-w / 2 - .28, H + wall - .05, -w / 2 - .2), (-w / 2 - .28, H + wall - .05, w / 2 + .2), .3, "eave")


@family("Field stores", (*OUT, "settlement", "boating"), rests=True, load=("fuel", "rope", "skis"))
def stores(k, load="fuel"):
    """Small things people leave beside a tent or a hut."""
    d = k.detail
    if load == "fuel":
        for i in range(5):
            with k.at((-.5 + .26 * i, 0, .1 * (i % 2)), yaw=k.rand(i, -14, 14)):
                _jerrycan(k, PALETTE[("red", "olive", "red", "blue", "olive")[i]])
    elif load == "rope":
        for i, (x, z) in enumerate(((-.35, 0), (.42, .15), (.02, .55))[:_lod(k, 3, 3, 2)]):
            _coil(k, (x, 0, z), .30 - .03 * i, 5 - i, .02, (ROPE, (.55, .16, .10), (.12, .22, .36))[i], f"coil{i}")
    else:
        for x in (-.75, .75):
            _pole(k, (x, 0, -.3), (x * .97, 1.25, .1), .035, f"a{x}", WOOD); _pole(k, (x, 0, .5), (x * .97, 1.25, .1), .03, f"b{x}", WOOD)
        _pole(k, (-.9, 1.2, .1), (.9, 1.2, .1), .035, "top", WOOD)
        for i in range(_lod(k, 6, 6, 3)):
            x = -.6 + i * .24 * _lod(k, 1, 1, 2); t = PALETTE[("red", "red", "blue", "blue", "yellow", "yellow")[i]]; p = [(x, .0, -.42), (x, .9, -.05), (x, 1.75, .28), (x, 1.90, .25)]
            for a, b in zip(p, p[1:]):
                k.beam(a, b, .075, .014, "moulded", t, .3, up=(0, .4, -1))
    drift(k, [(-.9, 0, .55), (.9, 0, .6)], .6, .16, "lee")
