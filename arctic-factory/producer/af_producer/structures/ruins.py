"""Families of old stone and timber: what a game climbs, crosses, opens or solves. No signs of any real people or faith."""
import numpy as np
from .families import COLOUR, PALETTE, family
from .harbour import GALV, GREYWOOD, RUST, _lod, _pole
from .houses_snow import pillow
from .shapes import block, drift

OLD = ("adventure", "puzzle", "platformer")
STONE, IRON, WOOD = (.60, .59, .57), (.20, .19, .19), (.62, .52, .40)


def _shade(tint, f):
    return tuple(min(1, c * f) for c in tint)


def _ashlar(k, centre, size, key, fine=(9, 3, 1), wear=.4):
    """A squared stone with worn edges."""
    block(k, centre, size, key, 26, 10, .010, "concrete", _shade(STONE, k.rand(key + "t", .82, 1.1)), wear, fine, lambda p: np.clip(p * 1.62, -.5, .5))


@family("Old wall", (*OLD, "racing"), length=(1.0, 12.0), height=(.5, 6.0), thick=(.3, 1.5), ruined=(.0, 1.0))
def stone_wall(k, length=4.0, height=2.0, thick=.6, ruined=.3):
    """Courses of squared stone along X. `ruined` is how much of its top has fallen, and lies in front of it."""
    L, H, T = length, height, thick; h = float(np.clip(H / 7, .22, .5)) * (1, 1, 2)[k.detail]; rows = max(1, int(round(H / h))); h = H / rows; w = h * 1.9
    top = lambda x: H * (1 - ruined * (.18 + .72 * abs(np.sin(x * 1.1 + k.rand("fall", 0, 6)) * np.sin(x * .47 + 1))))
    k.box((0, -.5, 0), (L, 1.0, T * 1.05), "concrete", _shade(STONE, .8), .5)
    for j in range(rows):
        m = max(1, int(round(L / w))); cuts = [-L / 2] + [-L / 2 + (i + (.5 if j % 2 else 0) + k.rand((j, i), -.14, .14)) * L / m for i in range(0 if j % 2 else 1, m)] + [L / 2]
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            if (j + .5) * h > top((a + b) / 2) or b - a < .05:
                continue
            _ashlar(k, ((a + b) / 2, (j + .5) * h, k.rand((j, i, "z"), -.02, .02)), (b - a - .012, h - .010, T * k.rand((j, i, "d"), .95, 1.04)), f"{j}/{i}", (8, 2, 1))
            if (j + 1.5) * h > top((a + b) / 2):
                pillow(k, ((a + b) / 2, (j + 1) * h - .02, 0), (b - a, T * .95), .07, f"s{j}/{i}")
    for i in range(int(ruined * L * 2.2) if k.detail < 2 else 0):
        s = h * k.rand(("f", i), .5, 1.0); block(k, (k.rand(("x", i), -.5, .5) * L, s * .28, -T * .5 - k.rand(("q", i), .2, 1.2)), (s * 1.6, s, s * 1.1), f"fallen{i}", 12, 14, .03, "concrete", _shade(STONE, .9), .5, (7, 3, 1), yaw=k.rand(("r", i), 0, 360))
    drift(k, [(-L / 2, 0, T * .6), (L / 2, 0, T * .6)], .9, .3, "lee")


@family("Stone steps", OLD, steps=(2, 24), width=(.8, 8.0), rise=(.12, .6))
def stone_steps(k, steps=6, width=2.2, rise=.22):
    """Goes up towards +Z. The deeper the higher, and never under 0.34 m."""
    run = max(.34, rise * 1.5 if rise > .3 else rise * 1.9); z0 = -steps * run / 2
    for i in range(steps):
        y = (i + 1) * rise; m = max(1, int(round(width / 1.3))) if k.detail < 2 else 1
        for j in range(m):
            w = width / m; _ashlar(k, (-width / 2 + (j + .5) * w, y - rise / 2, z0 + (i + .5) * run + .04), (w - .01, rise, run + .10), f"{i}/{j}", (9, 3, 1))
        full = y - rise; k.box((0, (full - .95) / 2, z0 + (i + .5) * run + .03), (width * .97, full + .95, run), "concrete", _shade(STONE, .75), .5, skip="+y" if i else "")
        pillow(k, (0, y - .01, z0 + (i + .62) * run), (width * .9, run * .6), .04, f"s{i}")
    drift(k, [(-width / 2, 0, z0), (-width / 2, 0, -z0)], .7, .25, "a"); drift(k, [(width / 2, 0, z0), (width / 2, 0, -z0)], .7, .25, "b")


@family("Pillar", OLD, height=(1.0, 12.0), radius=(.2, 1.5), broken=bool)
def pillar(k, height=3.6, radius=.38, broken=False):
    H, R, d = height, radius, k.detail; n = _lod(k, 36, 12, 6); drum = R * 1.9; m = max(1, int(round(H / drum))); s = int(k.rand("crack") * 99)
    _ashlar(k, (0, -.35, 0), (R * 2.9, 1.2, R * 2.9), "base", (12, 4, 2))
    t = np.arange(n) * 2 * np.pi / n; flute = 1 - .035 * np.abs(np.sin(t * 9)) ** .6 * (d == 0)
    for i in range(m):
        y0, y1 = .24 + i * (H - .24) / m, .24 + (i + 1) * (H - .24) / m; last = broken and i == m - 1; r = R * (1 - .10 * i / m); ring = lambda y, q, up=0: np.stack([np.sin(t) * r * q * flute, y + up * (np.sin(t * 2 + s) * .22 + np.sin(t * 5 + 2 * s) * .09) * R, np.cos(t) * r * q * flute], 1)
        g = [ring(y0, .965), ring(y0 + .025, 1)] + ([ring((y0 + y1) / 2 * .98, 1)] if d == 0 else []) + ([ring(y1 - .45 * R, .99, 1), ring(y1 - .25 * R, .72, 1)] if last else [ring(y1 - .025, 1), ring(y1, .965)])
        with k.at((k.rand(i, -.01, .01), 0, k.rand(("z", i), -.01, .01))):
            k.grid(np.array(g), "concrete", _shade(STONE, k.rand(("t", i), .88, 1.08)), .45, 45, close=True)
            k.grid(np.stack([g[-1], 0 * g[-1] + (0, g[-1][:, 1].mean() - .05 * R, 0)]), "concrete", _shade(STONE, 1.05), .5, 45, close=True)
    if not broken:
        _ashlar(k, (0, H + R * .28, 0), (R * 2.7, R * .6, R * 2.7), "cap", (12, 4, 2)); pillow(k, (0, H + R * .57, 0), (R * 2.5, R * 2.5), .12, "cap")
    elif d < 2:
        for i in range(3):
            q = R * k.rand(("q", i), .5, 1.0); a = k.rand(("a", i), 0, 6.28); block(k, (np.cos(a) * R * 3, q * .3, np.sin(a) * R * 3), (q * 1.5, q, q * 1.2), f"bit{i}", 11, 18, .03, "concrete", STONE, .5, (9, 4, 2))
    drift(k, [(-R * 1.8, 0, R * 1.5), (R * 1.8, 0, R * 1.5)], R * 2.4, R * .7, "lee")


@family("Stone gateway", OLD, width=(.8, 6.0), height=(1.2, 8.0))
def stone_gateway(k, width=1.6, height=2.4):
    """Two uprights and a lintel. `width` and `height` are the clear opening."""
    w, h = width, height; p = .30 + .16 * h
    for s in (-1, 1):
        block(k, (s * (w / 2 + p * .55), (h - 1.0) / 2, 0), (p * 1.2, h + 1.05, p * 1.15), f"u{s}", 24, 11, .016, "concrete", _shade(STONE, k.rand(s, .88, 1.05)), .45, (22, 8, 3), lambda q: np.clip(q * 1.5, -.5, .5))
    block(k, (0, h + p * .5, 0), (w + p * 3.1, p * 1.05, p * 1.3), "lintel", 24, 11, .016, "concrete", STONE, .45, (22, 8, 3), lambda q: np.clip(q * 1.5, -.5, .5)); pillow(k, (0, h + p * 1.0, 0), (w + p * 2.6, p), .14, "top")
    for s in (-1, 1):
        drift(k, [(s * (w / 2 + p), 0, p * .5), (s * (w / 2 + p * 1.6), 0, 0)], p * 1.8, .3, f"f{s}")


@family("Standing stone", ("adventure", "exploration", "puzzle"), height=(.8, 9.0), lean=(.0, 20.0))
def standing_stone(k, height=2.8, lean=5.0):
    with k.at((0, 0, 0), pitch=lean, yaw=k.rand("yaw", -15, 15)):
        block(k, (0, height / 2 - .55, 0), (height * .42, height + 1.1, height * .19), "stone", 13, 17, .03, "concrete", _shade(STONE, .85), .55, (26, 10, 4))
    drift(k, [(-height * .25, 0, height * .12), (height * .25, 0, height * .12)], height * .5, height * .13, "lee")


@family("Bridge", (*OLD, "exploration", "racing"), style=("rope", "timber"), length=(3.0, 40.0), width=(.7, 6.0))
def bridge(k, style="rope", length=8.0, width=1.2):
    """Along Z, its ends at the level of Y = 0; the rope one sags in the middle."""
    L, W, d = length, width, k.detail; rope = style == "rope"; dip = L * .07 if rope else 0; y = lambda z: -dip * (1 - (2 * z / L) ** 2); pitch = .24 if rope else .20; n = int(L / pitch) if d == 0 else max(4, int(L / 1.2)) if d == 1 else 3
    for i in range(n):
        if rope and d == 0 and 2 < i < n - 3 and k.rand(("gone", i)) < .05:
            continue
        z = (i + .5) * L / n - L / 2; w = L / n * ((.76 if rope else .93) if d == 0 else 1); e = np.degrees(np.arctan2(y(z + .1) - y(z - .1), .2))
        with k.at((0, y(z), z), pitch=-e, roll=k.rand(("r", i), -1.5, 1.5) if rope and d == 0 else 0):
            k.box((k.rand(("x", i), -.03, .03) if d == 0 else 0, -.025, 0), (W, .045, w), "timber", _shade(GREYWOOD, k.rand(("t", i), .75, 1.05)), .6, along="x")
    zs = np.linspace(-L / 2, L / 2, _lod(k, 17, 7, 3))
    if rope:
        for s in (-1, 1):
            for h, r in ((-.05, .028), (1.0, .024)):
                k.pipe([(s * W * (.46 if h < 0 else .54), y(z) + h, z) for z in zs], _lod(k, r, r * 1.3, r * 1.8), "moulded", (.56, .48, .34), .6, _lod(k, 7, 4, 3), caps=False)
            for z in np.linspace(-L / 2, L / 2, int(L / .6) + 1)[1:-1] if d == 0 else ():
                k.pipe([(s * W * .46, y(z) - .05, z), (s * W * .54, y(z) + 1.0, z)], .010, "moulded", (.56, .48, .34), .6, 4, caps=False)
            for z in (-L / 2, L / 2):
                _pole(k, (s * W * .56, -1.1, z), (s * W * .56, 1.25, z), .085, f"{s}{z}", GREYWOOD, sides=(10, 5, 3))
                if d == 0:
                    k.lathe([(.09, .0), (.12, .03), (.12, .13), (.09, .16)], "moulded", (.56, .48, .34), .6, 10, (s * W * .56, .92, z))
    else:
        for s in (-1, 1):
            k.box((s * W * .38, -.20, 0), (.16, .30, L), "timber", GREYWOOD, .55, along="z", cell=_lod(k, 1.6, 9, 99))
            posts = np.linspace(-L / 2 + .1, L / 2 - .1, max(2, int(L / 1.6) + 1))
            for z in posts if d < 2 else posts[[0, -1]]:
                k.box((s * (W / 2 - .05), .45, z), (.09, 1.05, .09), "timber", GREYWOOD, .55, along="y")
            for h in (.5, .95) if d < 2 else (.95,):
                k.box((s * (W / 2 - .05), h, 0), (.06, .09, L), "timber", GREYWOOD, .55, along="z", cell=_lod(k, 1.6, 9, 99))
        for z in np.linspace(-L / 2 + .2, L / 2 - .2, max(2, int(L / 4) + 1)):
            for s in (-1, 1):
                _pole(k, (s * W * .42, -2.4, z), (s * W * .38, -.1, z), .11, f"l{s}{z:.1f}", GREYWOOD, sides=(9, 4, 3))
            if d < 2:
                k.beam((-W * .42, -1.9, z), (W * .38, -.4, z), .05, .13, "timber", GREYWOOD, .55)


@family("Ladder", (*OLD, "settlement"), height=(1.0, 12.0), lean=(.0, 25.0), made_of=("timber", "steel"))
def ladder(k, height=3.0, lean=12.0, made_of="timber"):
    """Leans towards +Z."""
    d = k.detail; w = .44; step = _lod(k, .30, .60, 1.2)
    with k.at((0, 0, 0), pitch=lean):
        for s in (-1, 1):
            if made_of == "timber":
                k.box((s * w / 2, (height - .9) / 2, 0), (.045, height + .9, .085), "timber", WOOD, .5, along="y")
            else:
                k.pipe([(s * w / 2, -.9, 0), (s * w / 2, height, 0)], .024, "metal", GALV, .4, _lod(k, 8, 4, 3))
        for i in range(int(height / step)):
            k.pipe([(-w / 2, (i + .6) * step, 0), (w / 2, (i + .6) * step, 0)], .018, "timber" if made_of == "timber" else "metal", WOOD if made_of == "timber" else GALV, .5, _lod(k, 7, 3, 3))


@family("Timber platform", ("platformer", "adventure", "survival"), length=(1.0, 12.0), width=(1.0, 12.0), height=(.4, 12.0), rail=bool)
def timber_platform(k, length=3.0, width=3.0, height=2.5, rail=False):
    """Deck at `height` on braced posts."""
    L, W, H, d = length, width, height, k.detail; n = max(3, int(W / .16)) if d == 0 else 1
    for i in range(n):
        w = W / n; k.box((k.rand(i, -.02, .02) if d == 0 else 0, H - .025, -W / 2 + (i + .5) * w), (L, .05, w * (.95 if d == 0 else 1)), "timber", _shade(WOOD, k.rand(("t", i), .84, 1.12)), .5, along="x")
    xs, zs = np.linspace(-L / 2 + .1, L / 2 - .1, max(2, int(L / 3) + 1)), (-W / 2 + .1, W / 2 - .1)
    for x in xs:
        k.box((x, H - .15, 0), (.10, .20, W), "timber", GREYWOOD, .5, along="z")
        for z in zs:
            _pole(k, (x, -1.0, z), (x, H - .05, z), .085, f"{x:.1f}{z:.1f}", GREYWOOD, sides=(9, 5, 3))
    if d < 2 and H > .9:
        for z in zs:
            for a, b in zip(xs, xs[1:]):
                k.beam((a, .25, z), (b, H - .3, z), .04, .11, "timber", GREYWOOD, .55); k.beam((b, .25, z + .05), (a, H - .3, z + .05), .04, .11, "timber", GREYWOOD, .55)
        for x in (xs[0], xs[-1]):
            k.beam((x, .25, zs[0]), (x, H - .3, zs[1]), .04, .11, "timber", GREYWOOD, .55)
    if rail:
        k.rail([(-L / 2 + .06, H, -W / 2 + .06), (-L / 2 + .06, H, W / 2 - .06), (L / 2 - .06, H, W / 2 - .06), (L / 2 - .06, H, -W / 2 + .06)], 1.0, 1.2, "timber", GREYWOOD, .5, 2, .035)
    for x in (-L * .2, L * .28):
        pillow(k, (x, H, W * .15), (L * .4, W * .5), .06, f"p{x}")
    for s in (-1, 1):
        k.icicles((-L / 2, H - .05, s * W / 2), (L / 2, H - .05, s * W / 2), .28, f"i{s}", cover=.5)


@family("Chest", OLD, rests=True, width=(.5, 2.0), open=bool, colour=COLOUR)
def chest(k, width=.95, open=False, colour="olive"):
    """Boards and iron bands. Empty when `open`."""
    w, d = width, k.detail; h, z = w * .42, w * .56; b = .04 * w; t = PALETTE[colour]; n = _lod(k, 11, 6, 4); a = np.linspace(0, np.pi, n); lid = w * .22
    if open and d < 2:
        for x, q, sx, sz in ((0, -1, w, b), (0, 1, w, b), (-1, 0, b, z), (1, 0, b, z)):
            k.box((x * (w - b) / 2, h / 2 - .02, q * (z - b) / 2), (sx, h, sz), "painted-boards", t, .5, along="x" if sz == b else "z")
        k.box((0, .04, 0), (w - b, .05, z - b), "timber", (.25, .2, .15), .5, along="x")
    else:
        k.box((0, h / 2 - .02, 0), (w, h, z), "painted-boards", t, .5, along="x")
    def top():
        arc = np.stack([0 * a, np.sin(a) * lid, np.cos(a) * z / 2], 1); g = np.stack([arc + (-w / 2, 0, 0), arc + (w / 2, 0, 0)], 1); k.grid(g, "painted-boards", t, .5, 30, both=open)
        for s in (-1, 1):
            p = arc + (s * w / 2, 0, 0); k.poly(p if s < 0 else p[::-1], "painted-boards", t, .5); k.poly(p[::-1] if s < 0 else p, "painted-boards", t, .5) if open else None
        if d < 2:
            for x in (-.34, .34):                                     # iron bands
                band = arc * (1, 1.03, 1.03) + (x * w, .004, 0); k.grid(np.stack([band - (.05 * w, 0, 0), band + (.05 * w, 0, 0)], 1), "metal", IRON, .6, 30, both=open)
    with k.at((0, h - .02, z / 2 if open else 0), pitch=68 if open else 0), k.at((0, 0, -z / 2 if open else 0)):
        top()
    if d < 2:
        for x in (-.34, .34):
            k.box((x * w, h / 2 - .02, 0), (.10 * w, h * 1.005, z * 1.02), "metal", IRON, .6, skip="+y-y")
        k.box((0, h * .84, -z / 2 - .012), (.14 * w, .18 * w, .03), "metal", (.45, .36, .18), .5)
        for s in (-1, 1) if d == 0 else ():
            k.pipe([(s * w / 2, h * .6, -.1 * w), (s * (w / 2 + .05), h * .52, -.08 * w), (s * (w / 2 + .05), h * .52, .08 * w), (s * w / 2, h * .6, .1 * w)], .011, "metal", IRON, .6, 6)
    if not open:
        pillow(k, (0, h + lid * .88, 0), (w * .8, z * .5), .05, "lid")


@family("Brazier", OLD, height=(.5, 2.0), lit=bool)
def brazier(k, height=1.1, lit=True):
    """Iron basket on three legs. The coals glow when `lit`; flames and light are the game's."""
    H, d = height, k.detail; R = .30 * H ** .5; bowl = H * .68
    for i in range(3):
        a = i * 2 * np.pi / 3 + .5; c, s = np.cos(a), np.sin(a); k.pipe([(c * R * 1.25, -.85, s * R * 1.25), (c * R * 1.2, 0, s * R * 1.2), (c * R * .55, bowl * .6, s * R * .55), (c * R * .8, bowl, s * R * .8)], .018, "metal", IRON, .7, _lod(k, 7, 4, 3))
    k.lathe([(0, bowl * .92), (R * .6, bowl * .94), (R * .85, bowl + .06), (R, H - .03), (R * 1.05, H), (R * .98, H), (R * .8, bowl + .09), (0, bowl + .03)], "metal", IRON, .7, _lod(k, 20, 9, 5), crease=40)
    for i in range(_lod(k, 40, 12, 3)):
        a, q = i * 2.4, (i / _lod(k, 40, 12, 3)) ** .5 * R * .82; s = R * _lod(k, .17, .3, .6); glow = lit and i % 4 != 3; p = (q * np.cos(a), H - .07 + .05 * (1 - q / R) + k.rand(i, -.01, .02), q * np.sin(a))
        k.lathe([(0, -s * .6), (s, 0), (s * .5, s * .5), (0, s * .6)], "glass" if glow else "masonry", (1, k.rand(("g", i), .22, .42), .05) if glow else (.10, .10, .10), k.rand(("w", i), .55, 1) if glow else .6, _lod(k, 6, 4, 3), p, crease=10)


@family("Lever", ("puzzle", "adventure"), thrown=bool, colour=COLOUR)
def lever(k, thrown=False, colour="red"):
    """A switch with a long handle; `thrown` tips it to the other side (-X)."""
    d = k.detail; _ashlar(k, (0, -.38, 0), (.62, 1.1, .46), "foot", (11, 4, 2)); k.box((0, .22, 0), (.40, .12, .22), "metal", IRON, .6)
    for z in (-.08, .08) if d < 2 else ():
        k.prism([(-.13, .27), (.13, .27), (.05, .50), (-.05, .50)], z - .018, z + .018, "metal", IRON, .6)
    with k.at((0, .40, 0), roll=38 if thrown else -38):
        k.pipe([(0, -.05, 0), (0, .78, 0)], .024, "metal", (.42, .41, .40), .5, _lod(k, 9, 4, 3)); k.lathe([(0, .74), (.05, .76), (.062, .82), (.045, .88), (0, .90)], "moulded", PALETTE[colour], .3, _lod(k, 14, 7, 4))
    if d == 0:
        k.cylinder((0, .40, -.13), (0, .40, .13), .03, "metal", RUST, .6, 10)
    pillow(k, (.0, .16, .16), (.5, .1), .03, "s"); drift(k, [(-.4, 0, .2), (.4, 0, .2)], .6, .14, "lee")


@family("Pressure plate", ("puzzle", "adventure"), rests=True, size=(.5, 3.0), pressed=bool, colour=COLOUR)
def pressure_plate(k, size=1.1, pressed=False, colour="teal"):
    s, d = size, k.detail; h = .10; w = .11 * s
    for x, z, sx, sz in ((0, -1, s + 2 * w, w), (0, 1, s + 2 * w, w), (-1, 0, w, s), (1, 0, w, s)):
        _ashlar(k, (x * (s + w) / 2, h / 2 - .03, z * (s + w) / 2), (sx, h, sz), f"{x}{z}", (8, 3, 1)) if d < 2 else k.box((x * (s + w) / 2, h / 2 - .03, z * (s + w) / 2), (sx, h, sz), "concrete", STONE, .4)
    top = .025 if pressed else .115; k.box((0, top / 2 - .02, 0), (s * .97, top + .04, s * .97), "painted-steel", PALETTE[colour], .45)
    if d == 0:
        for i in (-1, 0, 1):
            k.box((i * s * .27, top + .004, 0), (s * .05, .012, s * .8), "metal", GALV, .4)


@family("Pedestal", ("puzzle", "adventure"), height=(.4, 2.0), bowl=bool)
def pedestal(k, height=1.05, bowl=False):
    """Stone stand with a level top, or a shallow bowl to lay something in."""
    H = height; w = .52; _ashlar(k, (0, -.38, 0), (w * 1.5, 1.05, w * 1.5), "foot", (12, 4, 2)); _ashlar(k, (0, H * .5, 0), (w * .86, H * .84, w * .86), "shaft", (14, 5, 2)); _ashlar(k, (0, H - .07, 0), (w * 1.3, .15, w * 1.3), "top", (12, 4, 2))
    if bowl:
        k.lathe([(0, H), (w * .30, H), (w * .56, H + .13), (w * .58, H + .16), (w * .50, H + .16), (w * .28, H + .05), (0, H + .035)], "concrete", _shade(STONE, .8), .4, _lod(k, 26, 10, 5))
    drift(k, [(-.5, 0, .3), (.5, 0, .3)], .7, .2, "lee")


@family("Barred gate", OLD, width=(1.0, 6.0), height=(1.5, 6.0), raised=(.0, 1.0))
def barred_gate(k, width=2.0, height=2.6, raised=.0):
    """Iron bars in a timber frame. `raised` is the share that is drawn up."""
    W, H, d = width, height, k.detail; p = .26
    for s in (-1, 1):
        k.box((s * (W / 2 + p / 2), (H + .3 - .95) / 2, 0), (p, H + 1.25, p * 1.2), "timber", GREYWOOD, .55, along="y")
    k.box((0, H + .28, 0), (W + 3.2 * p, p, p * 1.3), "timber", GREYWOOD, .55, along="x"); pillow(k, (0, H + .28 + p / 2, 0), (W + 3 * p, p * 1.2), .09, "top"); lift = raised * H * .86; r = .028
    for x in np.linspace(-W / 2 + .1, W / 2 - .1, _lod(k, max(4, int(W / .19)), max(3, int(W / .4)), 3)):
        k.pipe([(x, lift + .0, 0), (x, lift + .10, 0), (x, lift + H, 0)], _lod(k, r, r * 1.4, r * 2.5), "metal", IRON, .65, _lod(k, 8, 4, 3)); k.cylinder((x, lift + .01, 0), (x, lift - .09, 0), r, "metal", IRON, .65, 6, top=.004) if d == 0 else None
    for y in np.linspace(.22, H - .2, _lod(k, max(3, int(H / .6)), 3, 2)):
        k.box((0, lift + y, 0), (W - .06, .07, .035), "metal", IRON, .65)


@family("Signpost", ("adventure", "exploration", "settlement", "driving"), arms=(1, 5), height=(1.2, 4.0))
def signpost(k, arms=3, height=2.5):
    """Blank arms; no names."""
    H, d = height, k.detail; _pole(k, (0, -1.0, 0), (0, H, 0), .065, "post", GREYWOOD, sides=(11, 5, 3)); k.lathe([(.07, H - .01), (.085, H + .01), (0, H + .09)], "timber", GREYWOOD, .5, _lod(k, 11, 5, 3))
    for i in range(arms):
        y = H - .2 - i * .27; l = k.rand(("l", i), .65, .95)
        with k.at((0, y, 0), yaw=i * 137.5 + k.rand("turn", 0, 90), roll=k.rand(("r", i), -3, 3)):
            o = [(-.14, -.09), (l - .12, -.09), (l, 0), (l - .12, .09), (-.14, .09)]; k.prism(o, .06, .09, "timber", _shade(WOOD, k.rand(("t", i), .85, 1.15)), .5); pillow(k, (l * .4, .09, .075), (l * .9, .03), .025, f"p{i}")
            if d == 0:
                for x in (-.03, .03):
                    k.cylinder((x, 0, .085), (x, 0, .098), .012, "metal", RUST, .6, 6)
    drift(k, [(-.35, 0, .1), (.35, 0, .05)], .6, .16, "foot")
