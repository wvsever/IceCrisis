"""Families for courses and play: what marks, blocks and crowns a track on land, ice or water."""
import numpy as np
from .families import COLOUR, PALETTE, family
from .harbour import BLACK, GALV, GREYWOOD, _letters, _lod, _sheet, _torus, _truss, _wave
from .houses_snow import FLOWN, SNOW, pillow
from .shapes import drift

RACE = ("racing", "driving", "sports")
PALE, STEEL = (.86, .86, .84), "painted-steel"


def _shade(tint, f):
    return tuple(min(1, c * f) for c in tint)


@family("Course barrier", RACE, rests=True, style=("concrete", "plastic", "timber"), length=(1.0, 8.0), height=(.5, 1.4), colour=COLOUR)
def barrier(k, style="concrete", length=3.0, height=.85, colour="red"):
    """Along X. Set the next one a length further on."""
    L, H, d = length, height, k.detail; t = PALETTE[colour]
    if style == "timber":
        for x in np.linspace(-L / 2 + .15, L / 2 - .15, max(2, int(L / 1.5) + 1)):
            k.box((x, H / 2 - .02, 0), (.12, H, .12), "timber", GREYWOOD, .5, along="y"); k.beam((x, .02, .55), (x, H * .8, .05), .08, .08, "timber", GREYWOOD, .5)
        for i, y in enumerate((.30, .78)):
            n = (max(2, int(L / .5)), max(2, int(L)), 1)[d]
            for j in range(n):
                k.box((-L / 2 + (j + .5) * L / n, H * y, -.08), (L / n, H * .30, .04), "painted-boards", t if (i + j) % 2 == 0 else PALE, .35, along="x")
        drift(k, [(-L / 2, 0, .2), (L / 2, 0, .2)], .7, .2, "lee"); return
    w = H * .36; o = [(-w, 0), (-w, .10 * H), (-w * .52, .36 * H), (-w * .30, H), (w * .30, H), (w * .52, .36 * H), (w, .10 * H), (w, 0)]
    plastic = style == "plastic"; surface, tint = ("moulded", t) if plastic else ("concrete", (.72, .71, .68))
    with k.at((0, -.02, 0), yaw=90):
        k.prism(o[::-1], -L / 2, L / 2, surface, tint, .35)
        if d == 0:
            for s in (-1, 1):                                       # lifting slots at the foot, and the coupling at each end
                for z in (-.25, .25):
                    k.box((s * (w - .012), .05 * H, z * L), (.03, .07 * H, .3), "moulded", BLACK, .5)
                k.pipe([(0, H * .3, s * (L / 2)), (0, H * .3, s * (L / 2 + .07)), (0, H * .7, s * (L / 2 + .07)), (0, H * .7, s * (L / 2))], .014, "metal", GALV, .5, 6)
    if not plastic and d < 2:                                       # painted stripes on the upper face
        n = max(2, int(L / .5))
        for s in (-1, 1):
            a = np.array([0, .40 * H, s * w * .49]); b = np.array([0, .96 * H, s * w * .315]); nrm = np.array([0, .03, s]) * .004
            for j in range(0, n, 2):
                x0, x1 = -L / 2 + j * L / n, -L / 2 + (j + 1) * L / n; q = [a + nrm + (x0, 0, 0), a + nrm + (x1, 0, 0), b + nrm + (x1, 0, 0), b + nrm + (x0, 0, 0)]; k.poly(q if s > 0 else q[::-1], "moulded", t, .5)
    if plastic and d == 0:
        for x in (-.3, .3):
            k.cylinder((x * L, H - .03, 0), (x * L, H + .02, 0), .05, "moulded", BLACK, .3, 10)
    pillow(k, (0, H - .02, 0), (L * .97, w * .56), .05, "top"); drift(k, [(-L / 2, 0, w), (L / 2, 0, w)], .5, .16, "lee")


@family("Traffic cone", RACE, rests=True, height=(.3, 1.2), colour=COLOUR)
def cone(k, height=.75, colour="orange"):
    H, d = height, k.detail; t = PALETTE[colour]; b = H * .27; r0, r1 = H * .19, H * .035; at = lambda q: r0 + (r1 - r0) * q
    k.box((0, .018 * H - .01, 0), (2 * b, .05 * H, 2 * b), "moulded", BLACK if d == 0 else t, .4)
    edges = [.0, .36, .56, .66, .80, 1.0] if d == 0 else [0, .36, .80, 1.0] if d == 1 else [0, 1.0]
    for i, (a, c) in enumerate(zip(edges, edges[1:])):
        white = (i in (1, 3)) if d == 0 else i == 1; k.lathe([(at(a) + .002 * white, a * H * .96 + .04 * H), (at(c) + .002 * white, c * H * .96 + .04 * H)], "moulded", PALE if white else t, .3, _lod(k, 24, 9, 5))
    k.lathe([(r1, H), (r1 * .7, H + .004), (0, H + .002)] if d == 0 else [(r1, H), (0, H)], "moulded", _shade(t, .8), .3, _lod(k, 24, 9, 5))


@family("Stack of tyres", RACE, rests=True, rows=(1, 8), high=(1, 5), colour=COLOUR)
def tyre_stack(k, rows=3, high=3, colour="white"):
    """Stacks side by side along X, every other one painted, strapped together."""
    r, h = .32, .205; d = k.detail
    for i in range(rows):
        x = (i - (rows - 1) / 2) * 2 * r * 1.01
        for j in range(high):
            tint = PALETTE[colour] if (i + j) % 2 == 0 else (.085, .085, .09); c = (x + k.rand((i, j), -.02, .02), (j + .5) * h - .02, k.rand((i, j, "z"), -.02, .02))
            if d == 2:
                k.cylinder((c[0], c[1] - h / 2, c[2]), (c[0], c[1] + h / 2, c[2]), r, "moulded", tint, .5, 6)
            else:
                _torus(k, c, (0, 1, 0), r - .085, .088, tint, .5, True, sides=(22, 9)); k.lathe([(r - .006, -h * .34), (r + .006, -h * .3), (r + .006, h * .3), (r - .006, h * .34)], "moulded", _shade(tint, .8), .6, _lod(k, 22, 9), c)
        pillow(k, (x, high * h - .05, 0), (r * 1.3, r * 1.3), .05, f"s{i}")
    if d == 0:
        for s in (-1, 1):
            k.box((0, high * h * .5, s * (r + .012)), (rows * 2 * r, .05, .008), "moulded", (.75, .45, .08), .4)
    drift(k, [(-rows * r, 0, r), (rows * r, 0, r)], .5, .17, "lee")


@family("Arrow board", RACE, turn=("left", "right"), panels=(1, 6), colour=COLOUR)
def arrow_board(k, turn="right", panels=3, colour="red"):
    """Chevrons that point the way as seen by someone who comes from -Z."""
    w, h, y, d = .62, .72, .75, k.detail; W = panels * w; s = -1 if turn == "right" else 1; t = PALETTE[colour]
    for x in np.linspace(-W / 2 + .2, W / 2 - .2, 2 if panels < 4 else 3) if panels > 1 else (0,):
        k.box((x, (y + h - .95) / 2, .05), (.08, y + h + .95, .07), "metal" if d == 0 else "timber", GALV, .4, along="y")
    k.box((0, y + h / 2, 0), (W, h, .025), "moulded", PALE, .25, cell=9)
    if d < 2:
        for i in range(panels):
            c = -W / 2 + (i + .5) * w
            for v in (-1, 1):                                       # two slanting bars meet in the point
                q = [(c + s * w * .36, y + h / 2), (c + s * w * .02, y + h / 2 + v * h * .46), (c - s * w * .36, y + h / 2 + v * h * .46), (c - s * w * .02, y + h / 2)]; p = np.array([(a, b, -.016) for a, b in q]); n = np.cross(p[1] - p[0], p[2] - p[0])[2]
                k.poly(p if n < 0 else p[::-1], "moulded", t, .25)
        for v in (0, 1):
            k.box((0, y + v * h, -.002), (W + .03, .03, .045), "metal", GALV, .4, cell=9)
    pillow(k, (0, y + h, 0), (W * .97, .04), .03, "top"); drift(k, [(-W / 2, 0, .1), (W / 2, 0, .1)], .6, .2, "foot")


@family("Gate over a course", (*RACE, "boating"), style=("inflatable", "truss"), width=(3.0, 25.0), height=(2.5, 10.0), colour=COLOUR, word=("", "START", "FINISH"))
def arch_gate(k, style="inflatable", width=8.0, height=4.5, colour="orange", word=""):
    """`width` and `height` are the clear opening. The word is read by whoever comes from -Z."""
    W, H, d = width / 2, height, k.detail; t = PALETTE[colour]; r = .055 * (width + height) * .8
    if style == "inflatable":
        x, y = W + r, H + r; cut = min(W, H) * .42; p = [(-x, -.9, 0), (-x, y - cut, 0), (-x + cut, y, 0), (x - cut, y, 0), (x, y - cut, 0), (x, -.9, 0)]
        k.pipe(p, r, "moulded", t, .25, _lod(k, 24, 9, 5))
        if d < 2:
            for a, b in zip(p, p[1:]):                              # a pale band and a seam at every bend
                a, b = np.array(a), np.array(b); f = (b - a) / np.linalg.norm(b - a)
                for q in ((a + b) / 2,):
                    k.cylinder(q - f * r * .5, q + f * r * .5, r * 1.012, "moulded", PALE, .25, _lod(k, 24, 9), caps=False)
                if d == 0:
                    for q in (a + f * r * .45, b - f * r * .45):      # clear of the mitre
                        _torus(k, q, f, r * .995, .012, _shade(t, .6), .3, sides=(24, 8))
            for s in (-1, 1):
                for z in (-1, 1):
                    k.pipe([(s * x, H * .78, z * r), (s * (x + H * .25), -.05, z * H * .42)], _lod(k, .009, .016), "moulded", (.75, .75, .72), .3, _lod(k, 5, 3), caps=False); k.box((s * (x + H * .25), .08, z * H * .42), (.45, .32, .32), "moulded", BLACK, .4)
        z = -r - .02; size = min(r * 1.0, W * 2 / (max(len(word), 1) * .9)); yy = H + r - size / 2
    else:
        T = .32 + .01 * width
        for s in (-1, 1):
            k.box((s * (W + T / 2), -.4, 0), (T * 2.2, 1.0, T * 3), "concrete", (.66, .65, .62), .5); _truss(k, (s * (W + T / 2), .1, 0), (s * (W + T / 2), H + T * 2, 0), T, T, max(6, int(H / .35)))
        _truss(k, (-W - T, H + T * 1.2, 0), (W + T, H + T * 1.2, 0), T, T, max(8, int(width / .35)))
        h = T * 2.1; us, vs = np.linspace(-W * .96, W * .96, _lod(k, 41, 9, 2)), np.linspace(-h / 2, h / 2, _lod(k, 7, 3, 2)); wave = lambda u, v: .025 * np.sin(u * 2.3) * np.cos(v / h * np.pi)
        for yaw in (0, 180):
            with k.at((0, H + T * 1.2, 0), yaw=yaw):
                _sheet(k, (0, 0, T / 2 + .05), (1, 0, 0), (0, 1, 0), us, vs, "moulded", t, .3, wave)
        z = -T / 2 - .09; size = h * .55; yy = H + T * 1.2 - size / 2
    if word and d < 2:
        w = (len(word) * 2.9 - .9) * size / 4
        with k.at((0, yy, z), yaw=180):
            k.box((0, size / 2, .0), (w + size * .6, size * 1.5, .03), "moulded", (.07, .08, .10), .2, cell=9); _letters(k, word, -w / 2, 0, size, PALE, .022, .2)
    for s in (-1, 1):
        drift(k, [(s * (W + r), 0, -r * 1.6), (s * (W + 2.2 * r), 0, r), (s * (W + r), 0, r * 1.6)], .8, .22, f"f{s}")


@family("Ramp", (*RACE, "platformer"), rests=True, style=("snow", "timber"), length=(1.5, 20.0), width=(1.0, 12.0), height=(.3, 6.0))
def ramp(k, style="snow", length=5.0, width=3.0, height=1.2):
    """Rises from -Z to its lip at +Z, steeper towards the end."""
    L, W, H, d = length, width, height, k.detail; rise = lambda v: H * (.45 * v + .55 * v * v)
    if style == "snow":
        n, m = _lod(k, 45, 13, 5), _lod(k, 31, 9, 5); v = np.linspace(-.06, 1, n); u = np.linspace(-1, 1, m); V, U = np.meshgrid(v, u, indexing="ij"); y = np.where(V < 0, V * 2, rise(np.maximum(V, 0)))
        g = np.stack([U * W / 2, y, (V - .5) * L], -1); g[..., 1] += .022 * _wave(k, g, "snow", .7) * np.clip(V * 4, 0, 1)
        if d == 0:                                                   # combed by the groomer
            g[..., 1] += .012 * np.sin(U * W / 2 * 42) * (np.abs(U) < .9)
        slope = .32; foot = lambda row, s: np.stack([row[:, 0] + s * (np.maximum(row[:, 1], 0) + .4) * slope, 0 * row[:, 1] - .4, row[:, 2]], 1)
        k.grid(g[::-1], SNOW, FLOWN, .1, 60)
        for s in (-1, 1):
            row = g[:, -1 if s > 0 else 0]; q = np.stack([foot(row, s), row]); k.grid(q[:, ::-1] if s > 0 else q, SNOW, (.90, .93, .97), .15, 60)
        row = g[-1]; low = np.stack([row[:, 0] * (1 + 0 * H), 0 * row[:, 1] - .4, row[:, 2] + (H + .4) * .22], 1); low[0, 0] -= (H + .4) * slope; low[-1, 0] += (H + .4) * slope; k.grid(np.stack([low, row]), SNOW, (.90, .93, .97), .15, 60); return
    n = _lod(k, max(8, int(L / .16)), 10, 4); v = np.linspace(0, 1, n + 1)
    for a, b in zip(v, v[1:]):
        p, q = np.array([0, rise(a), (a - .5) * L]), np.array([0, rise(b), (b - .5) * L]); gap = .07 if d == 0 else 0; c = (p + q) / 2; e = np.degrees(np.arctan2(q[1] - p[1], q[2] - p[2])); long = np.linalg.norm(q - p)
        with k.at(c, pitch=-e):
            k.box((0, -.02, 0), (W + (k.rand(round(a, 3), -.03, .03) if d == 0 else 0), .045, long * (1 - gap)), "timber", _shade((.80, .70, .54), k.rand(("t", round(a, 3)), .85, 1.08)), .45, along="x")
    for s in (-1, 1) if d == 2 else (-1, 0, 1):
        for a, b in zip(v[::_lod(k, 2, 3, 2)], v[::_lod(k, 2, 3, 2)][1:]):
            k.beam((s * W * .46, rise(a) - .12, (a - .5) * L), (s * W * .46, rise(b) - .12, (b - .5) * L), .06, .16, "timber", GREYWOOD, .5, caps=False)
    for i in range(1, _lod(k, max(3, int(L / 1.1)), 4, 2) + 1):
        w = i / _lod(k, max(3, int(L / 1.1)), 4, 2) * .985; y, z = rise(w) - .1, (w - .5) * L
        for s in (-1, 1):
            k.box((s * W * .46, (y - .95) / 2, z), (.11, y + .95, .11), "timber", GREYWOOD, .5, along="y")
        if d < 2 and y > .5:
            k.beam((-W * .46, .1, z), (W * .46, y - .1, z), .04, .10, "timber", GREYWOOD, .5)
    drift(k, [(-W / 2, 0, L * .2), (-W / 2, 0, L / 2)], .6, .2, "a"); drift(k, [(W / 2, 0, L * .2), (W / 2, 0, L / 2)], .6, .2, "b")


@family("Slalom gate", ("sports", "racing"), width=(1.0, 10.0), height=(1.0, 3.0), colour=COLOUR)
def slalom_gate(k, width=4.0, height=1.8, colour="blue"):
    t = PALETTE[colour]
    for s in (-1, 1):
        for q in (-.45, .45) if width > 2.2 else (0,):
            x = s * width / 2 + s * (q + .45); k.pipe([(x, -.9, 0), (x, height, 0)], .016, "moulded", t, .3, _lod(k, 9, 4, 3)); k.lathe([(.03, -.03), (.034, .05), (.018, .1)], "moulded", BLACK, .3, _lod(k, 9, 4, 3), (x, 0, 0))
        if width > 2.2:
            x0 = s * width / 2; n = _lod(k, 11, 4, 2); u, v = np.meshgrid(np.linspace(0, .9, n), np.linspace(.60, .94, _lod(k, 5, 2, 2))); g = np.stack([s * u + x0, v * height, .03 * np.sin(u * 8) * np.sin(u / .9 * np.pi)], -1); k.grid(g if s > 0 else g[:, ::-1], "moulded", t, .3, 60, both=True)
        drift(k, [(s * width / 2 - .2, 0, 0), (s * width / 2 + .2, 0, 0)], .4, .07, f"f{s}")


@family("Safety net", RACE, length=(2.0, 20.0), height=(.8, 4.0), colour=COLOUR)
def safety_net(k, length=6.0, height=2.0, colour="orange"):
    L, H, d = length, height, k.detail; n = max(2, int(round(L / 2)) + 1); t = PALETTE[colour]; sag = lambda x: -.05 * H * np.abs(np.sin((x / L + .5) * (n - 1) * np.pi))
    for i, x in enumerate(np.linspace(-L / 2, L / 2, n)):
        k.pipe([(x, -.9, 0), (x, H, 0), (x, H + .25, -.16)], .03, "moulded", PALE, .4, _lod(k, 8, 4, 3))
    step = _lod(k, .16, .5, 2.0); w = _lod(k, .006, .014, .035); xs = np.linspace(-L / 2, L / 2, _lod(k, 6, 2, 1) * (n - 1) + 1)
    for y in np.linspace(.08, H, max(2, int(H / step) + 1)):
        k.pipe([(x, y + sag(x) * y / H, .03 * np.sin(x * 1.7)) for x in xs], w if y < H - .01 else w * 2, "moulded", t, .3, 3, caps=False)
    for x in np.linspace(-L / 2, L / 2, max(2, int(L / step) + 1)):
        k.pipe([(x, .08, .03 * np.sin(x * 1.7)), (x, H + sag(x), .03 * np.sin(x * 1.7))], w, "moulded", t, .3, 3, caps=False)
    drift(k, [(-L / 2, 0, .1), (L / 2, 0, .1)], .7, .2, "foot")


@family("Grandstand", (*RACE, "settlement"), length=(3.0, 30.0), rows=(2, 12), colour=COLOUR)
def grandstand(k, length=8.0, rows=5, colour="blue"):
    """Benches that look towards -Z, on a steel frame."""
    L, d = length, k.detail; up, back = .38, .78; t = PALETTE[colour]; n = max(2, int(round(L / 2)) + 1); xs = np.linspace(-L / 2 + .06, L / 2 - .06, n if d < 2 else 2); z0 = -rows * back / 2
    for i in range(rows):
        y, z = .30 + i * up, z0 + i * back; k.box((0, y, z + .25), (L, .05, .50), "metal", GALV, .4, cell=_lod(k, 1.6, 9, 99)); k.box((0, y + .42, z + .55), (L, .05, .28), "painted-boards", t, .35, along="x", cell=_lod(k, 1.6, 9, 99)); pillow(k, (0, y + .445, z + .55), (L * .96, .24), .045, f"s{i}")
        for x in xs if d < 2 else ():
            k.box((x, y + .21, z + .55), (.05, .38, .05), "metal", GALV, .4)
    for x in xs:
        k.beam((x, .18, z0), (x, .18 + rows * up, z0 + rows * back), .06, .12, "metal", GALV, .4)
        for i in range(rows + 1) if d == 0 else (0, rows) if d == 1 else (rows,):
            z, y = z0 + i * back, .15 + i * up; k.box((x, (y - .95) / 2, z), (.07, y + .95, .07), "metal", GALV, .45)
    top = z0 + rows * back; y = .30 + (rows - 1) * up
    if d < 2:
        k.rail([(-L / 2, y, top - .8), (-L / 2, y, top), (L / 2, y, top), (L / 2, y, top - .8)], 1.15)
        for a, b in zip(xs, xs[1:]):
            k.pipe([(a, .1, top), (b, y, top)], .02, "metal", GALV, .4, _lod(k, 6, 3))
        for s in (-1, 1):
            k.rail([(s * L / 2, .30, z0 + .1), (s * L / 2, y, top - .8)], 1.0)
    drift(k, [(-L / 2, 0, top), (L / 2, 0, top)], .9, .3, "lee")


@family("Podium", ("sports", "racing"), rests=True, colour=COLOUR)
def podium(k, colour="blue"):
    t = PALETTE[colour]
    for x, h, number in ((0, .75, "1"), (1.02, .50, "2"), (-1.02, .32, "")):
        k.box((x, h / 2 - .02, 0), (1.0, h, .9), "painted-boards", t, .25, along="x")
        if k.detail < 2:
            k.box((x, h, 0), (1.02, .035, .94), "moulded", PALE, .3)
        if number and k.detail == 0:
            with k.at((x, h * .25, -.452), yaw=180):
                _letters(k, number, -.07, 0, h * .5, PALE, .004)
        pillow(k, (x, h + .017, 0), (.97, .88), .035, f"p{x}")
    drift(k, [(-1.5, 0, .5), (1.5, 0, .5)], .6, .2, "lee")


@family("Start lights", RACE, lamps=(2, 7), lit=(0, 7), colour=COLOUR)
def start_lights(k, lamps=5, lit=3, colour="red"):
    """A row of lamps on a mast, seen from -Z; the first `lit` of them burn."""
    d = k.detail; W = lamps * .36; y = 2.7; k.pipe([(0, -.9, .1), (0, y + .2, .1)], .05, "metal", GALV, .4, _lod(k, 10, 5, 3)); k.box((0, y, 0), (W + .1, .42, .16), "moulded", BLACK, .3, cell=9); t = PALETTE[colour]
    for i in range(lamps):
        x = W / 2 - (i + .5) * .36; on = i < lit; k.cylinder((x, y, -.08), (x, y, -.10), .125, "glass" if on else "moulded", tuple(min(1, c * 1.7) for c in t) if on else _shade(t, .25), .95 if on else .1, _lod(k, 20, 8, 5))
        if d == 0:
            a = np.linspace(-.3, np.pi + .3, 13); k.grid(np.array([[(x + .14 * np.cos(q), y + .14 * np.sin(q), -.08 - e) for q in a] for e in (0, .16)]), "moulded", BLACK, .4, both=True)
    k.box((0, .02, .1), (.8, .12, .8), "concrete", (.66, .65, .62), .5); pillow(k, (0, y + .21, 0), (W, .15), .05, "top"); drift(k, [(-.5, 0, .3), (.5, 0, .3)], .8, .2, "foot")


@family("Hoop", ("platformer", "sports", "boating"), radius=(.5, 5.0), height=(.5, 12.0), colour=COLOUR)
def hoop(k, radius=1.3, height=2.6, colour="yellow"):
    """A striped ring to pass through along Z; `height` is that of its middle above the ground."""
    R = radius; r = .05 + .04 * R; y = max(height, R + .3); d = k.detail; n = 12; t = PALETTE[colour]
    for i in range(n if d < 2 else 4):
        m = n if d < 2 else 4; a = np.linspace(i, i + 1, _lod(k, 6, 3, 3)) * 2 * np.pi / m; k.pipe([(R * 1.03 * np.cos(q), y + R * 1.03 * np.sin(q), 0) for q in a], r, "moulded", t if i % 2 == 0 else PALE, .25, _lod(k, 14, 6, 4), caps=False)
    k.pipe([(0, -.95, 0), (0, y - R - r * .5, 0)], r * .7, "metal", GALV, .4, _lod(k, 12, 5, 3)); k.lathe([(0, -.1), (R * .45, -.1), (R * .45, .05), (r, .12)], "concrete", (.66, .65, .62), .5, _lod(k, 16, 7, 4)); drift(k, [(-R * .4, 0, .2), (R * .4, 0, .2)], .8, .18, "foot")


@family("Course buoy", ("boating", "racing", "sports"), kind="water", shape=("ball", "cone", "pillar", "cube"), size=(.5, 4.0), colour=COLOUR)
def course_buoy(k, shape="ball", size=1.4, colour="orange"):
    """Inflated mark for a course on the water."""
    s, d = size, k.detail; t = PALETTE[colour]; n = _lod(k, 26, 10, 5); m = _lod(k, 15, 5, 3); low = min(-.95, -.4 * s)
    if shape == "ball":
        a = np.linspace(-np.pi / 2, np.pi / 2, m); k.lathe([(s / 2 * np.cos(q) if 0 < i < m - 1 else 0, s * .36 + s / 2 * np.sin(q)) for i, q in enumerate(a)], "moulded", t, .3, n, crease=70)
    elif shape == "cone":
        k.lathe([(0, -.14 * s), (s * .40, -.14 * s), (s * .46, -.04 * s), (s * .45, .08 * s), (s * .06, 1.05 * s), (0, 1.08 * s)], "moulded", t, .3, n, crease=50)
    elif shape == "pillar":
        k.lathe([(0, -.16 * s), (s * .28, -.16 * s), (s * .31, -.08 * s), (s * .31, 1.35 * s), (s * .28, 1.43 * s), (0, 1.43 * s)], "moulded", t, .3, n, crease=50)
    else:
        g = np.linspace(-1, 1, _lod(k, 9, 4, 2)); puff = lambda u, v: .10 * (1 - u ** 4) * (1 - v ** 4) if d < 2 else 0 * u
        for yaw in (0, 90, 180, 270):
            with k.at((0, .36 * s, 0), yaw=yaw):
                u, v = np.meshgrid(g, g); k.grid(np.stack([u * s / 2, v * s / 2, s / 2 + puff(u, v) * s], -1), "moulded", t, .3, 60)
        for p in (-90, 90):
            with k.at((0, .36 * s, 0), pitch=p):
                u, v = np.meshgrid(g, g); k.grid(np.stack([u * s / 2, v * s / 2, s / 2 + puff(u, v) * s], -1), "moulded", t, .3, 60)
    if d < 2:                                                         # a pale band, handles and the line to its anchor
        y = {"ball": .36, "cone": .42, "pillar": .8, "cube": .36}[shape] * s; r = {"ball": .503, "cone": .31, "pillar": .313, "cube": 0}[shape] * s
        if r:
            slope = .40 if shape == "cone" else 0; k.lathe([(r + slope * .1 * s * .98 + .003, y - .1 * s), (r + .004, y), (r - slope * .1 * s * .98 + .003, y + .1 * s)] if shape != "ball" else [(s * .497, y - .07 * s), (s * .505, y), (s * .497, y + .07 * s)], "moulded", PALE, .3, n)
    k.pipe([(0, -.1 * s, 0), (0, low - .6, 0)], .02, "moulded", (.3, .3, .28), .5, _lod(k, 5, 3, 3))


@family("Floating platform", ("platformer", "boating", "puzzle"), kind="water", length=(1.0, 15.0), width=(1.0, 10.0), colour=COLOUR)
def float_platform(k, length=4.0, width=3.0, colour="blue"):
    """Planks on barrels, half a metre above the water."""
    L, W, d = length, width, k.detail; n = max(4, int(W / .17)) if d == 0 else 1
    for i in range(n):
        w = W / n; k.box((k.rand(i, -.02, .02) if d == 0 else 0, .47, -W / 2 + (i + .5) * w), (L, .05, w * (.93 if d == 0 else 1)), "timber", _shade((.80, .72, .60), k.rand(("t", i), .84, 1.08)), .5, along="x")
    for x in np.linspace(-L / 2 + .15, L / 2 - .15, max(2, int(L / 1.2) + 1)):
        k.box((x, .385, 0), (.10, .12, W), "timber", GREYWOOD, .5, along="z")
    for z in (-1, 1) if W > 1.4 else (0,):
        for x in np.linspace(-L / 2 + .55, L / 2 - .55, max(1, int(L / 1.15))) if L > 1.6 else (0,):
            k.cylinder((x - .44, .04, z * (W / 2 - .36)), (x + .44, .04, z * (W / 2 - .36)), .29, "moulded", PALETTE[colour], .4, _lod(k, 16, 8, 5))
            if d == 0:
                for q in (-.2, .2):
                    _torus(k, (x + q, .04, z * (W / 2 - .36)), (1, 0, 0), .288, .014, PALETTE[colour], .4, sides=(16,))
    for x in (-1, 1) if d < 2 else ():
        for z in (-1, 1):
            k.pipe([(x * (L / 2 - .1), .2, z * (W / 2 - .1)), (x * (L / 2 - .1), .95, z * (W / 2 - .1))], .035, "timber", GREYWOOD, .5, _lod(k, 8, 4))
    k.pipe([(0, .35, 0), (.3, -1.2, .2)], .02, "metal", (.4, .36, .32), .6, _lod(k, 5, 3, 3))
