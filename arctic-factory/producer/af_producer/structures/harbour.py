"""Quay-side parts of AF-PROP-001 and the drawing helpers that harbour objects share. props.py lists PARTS after its own."""
from contextlib import contextmanager
import numpy as np
from ..fields import fbm, smoothstep
from .kit import Part, unit
from .surfaces import INDEX, TILE

BLACK, RUST = (.07, .07, .075), (.33, .20, .13)
RED, BLUE, ORANGE, YELLOW = (.52, .13, .09), (.10, .22, .38), (.80, .30, .09), (.80, .58, .12)
GALV, GREYWOOD, TARRED = (.72, .73, .73), (.78, .75, .70), (.42, .35, .29)
CONC, ROPE = (.80, .79, .76), (.60, .51, .36)


# ---- helpers -------------------------------------------------------------------------------------------------------
def _lod(k, *values):
    return values[min(k.detail, len(values) - 1)]


def _bar(k, a, b, r, surface="metal", tint=GALV, wear=.3, sides=(8, 4, 3), caps=False):
    k.pipe([a, b], r, surface, tint, wear, _lod(k, *sides), caps=caps and k.detail == 0)


@contextmanager
def _grain(k, key=""):
    """Timber pipes, lathes and swept bars drawn inside get their grain lengthwise, from within one board of the set.

    The kit unrolls them with U round the section, but boards run along U.
    """
    first, board = len(k.chunks), TILE["timber"] / 26
    yield
    for i in range(first, len(k.chunks)):
        c = list(k.chunks[i])
        if c[4][0] == INDEX["timber"] and np.ptp(c[1], axis=0).max() > 1e-3:           # not the flat ends
            round_, length = (c[2] * TILE["timber"]).T; q = (round_ - round_.min()) / max(np.ptp(round_), 1e-9)
            across = board * (int(k.rand(key + "board") * 26) + .1 + .8 * np.abs(1 - 2 * q))
            c[2] = np.stack([length * .5 + k.rand(key + "along", 0, 4), across], 1) / TILE["timber"]; k.chunks[i] = tuple(c)


def _wave(k, p, key, scale=1.0):
    """Smooth noise of about -1 to 1 at points (..., 3); the same at every level of detail."""
    p, out = np.asarray(p, float) / scale, 0
    for i in range(4):
        d = np.array([k.rand(f"{key}{i}{j}", -1, 1) for j in range(3)]); d /= np.linalg.norm(d) + .05
        out = out + np.sin(p @ d * (3 + 2.3 * i) + k.rand(f"{key}{i}p", 0, 6.28)) / (1 + .6 * i)
    return out / 1.9


def _loft(k, stations, surface, tint, wear=.2, sides=16, power=2.0, crease=50, noise=None, caps=True):
    """Body along +Z from (z, x, y, half width, half height) stations; `power` above 2 squares the section."""
    t = np.arange(sides) * 2 * np.pi / sides; c, s = np.cos(t), np.sin(t)
    ex, ey = np.sign(c) * np.abs(c) ** (2 / power), np.sign(s) * np.abs(s) ** (2 / power)
    g = np.array([np.stack([x + w * ex, y + h * ey, np.full(sides, z)], 1) for z, x, y, w, h in stations], float)
    if noise:
        g += _wave(k, g, noise[0], noise[2])[..., None] * noise[1] * np.stack([ex, ey, 0 * ex], 1)
    k.grid(g, surface, tint, wear, crease, close=True)
    if caps:
        k.poly(g[-1], surface, tint, wear); k.poly(g[0][::-1], surface, tint, wear)


def _ribbon(k, points, width, thick, surface, tint, wear=.2, side=(1, 0, 0), closed=False, crease=35):
    """Flat bar swept along a path; `side` (one or one per point) is square to the path and spans the width."""
    p = np.asarray(points, float); side = np.broadcast_to(np.asarray(side, float), p.shape)
    d = np.roll(p, -1, 0) - p; d /= np.linalg.norm(d, axis=1, keepdims=True)
    a, b = np.roll(d, 1, 0), d
    if not closed:
        a, b = a.copy(), b.copy(); a[0], b[-1] = b[0], a[-1]
    m = a + b; m /= np.linalg.norm(m, axis=1, keepdims=True)
    n = np.cross(m, side); n /= np.linalg.norm(n, axis=1, keepdims=True); n /= np.maximum((a * m).sum(1), .5)[:, None]
    g = np.stack([p + side * u * width / 2 + n * v * thick / 2 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1)
    with _grain(k, f"{p[0].round(1)}"):
        k.grid(np.concatenate([g, g[:1]]) if closed else g, surface, tint, wear, crease, close=True)
    if not closed:
        k.poly(g[-1], surface, tint, wear); k.poly(g[0][::-1], surface, tint, wear)


def _stone(k, centre, size, key, surface="masonry", tint=(.62, .60, .57), wear=.3, fine=None, blocky=.55):
    n, m = fine or _lod(k, (8, 5), (5, 3), (4, 2)); t = np.arange(n) * 2 * np.pi / n
    v = np.linspace(-1, 1, m + 1) * np.pi / 2
    sq = lambda x: np.sign(x) * np.abs(x) ** blocky
    g = np.stack([sq(np.cos(v))[:, None] * sq(np.sin(t)), np.broadcast_to(sq(np.sin(v))[:, None], (m + 1, n)),
                  sq(np.cos(v))[:, None] * sq(np.cos(t))], -1)
    g = g * (1 + .16 * _wave(k, g + np.array(centre), key, 1.2)[..., None])
    k.grid(np.array(centre) + g * np.array(size) / 2, surface, tint, wear, 40, close=True)


def _recess(k, u0, v0, u1, v1, depth, surface, tint, wear=.3, back=None, skip=""):
    """Inside faces of a niche behind a hole in a wall at local z = 0 that faces +Z."""
    q = -depth
    k.panel((u0, v0, q), (u1, v0, q), (u0, v1, q), *(back or (surface, tint, wear)))
    k.panel((u0, v0, 0), (u0, v0, q), (u0, v1, 0), surface, tint, wear)
    k.panel((u1, v0, q), (u1, v0, 0), (u1, v1, q), surface, tint, wear)
    if "b" not in skip:
        k.panel((u0, v0, 0), (u1, v0, 0), (u0, v0, q), surface, tint, wear)
    if "t" not in skip:
        k.panel((u0, v1, q), (u1, v1, q), (u0, v1, 0), surface, tint, wear)


GLYPHS = {
    "0": [[(0, .8), (0, 3.2), (.5, 4), (1.5, 4), (2, 3.2), (2, .8), (1.5, 0), (.5, 0), (0, .8)]],
    "1": [[(.3, 3.3), (1, 4), (1, 0)]], "2": [[(0, 3.2), (.5, 4), (1.5, 4), (2, 3.2), (2, 2.6), (0, 0), (2, 0)]],
    "4": [[(1.5, 0), (1.5, 4), (0, 1.3), (2, 1.3)]], "7": [[(0, 4), (2, 4), (.7, 0)]],
    "A": [[(0, 0), (1, 4), (2, 0)], [(.4, 1.4), (1.6, 1.4)]], "F": [[(0, 0), (0, 4), (2, 4)], [(0, 2.1), (1.6, 2.1)]],
    "C": [[(2, 3.2), (1.5, 4), (.5, 4), (0, 3.2), (0, .8), (.5, 0), (1.5, 0), (2, .8)]],
    "N": [[(0, 0), (0, 4), (2, 0), (2, 4)]], " ": [], "L": [[(0, 4), (0, 0), (2, 0)]],
    "O": [[(0, .8), (0, 3.2), (.5, 4), (1.5, 4), (2, 3.2), (2, .8), (1.5, 0), (.5, 0), (0, .8)]], "I": [[(1, 0), (1, 4)]], "T": [[(0, 4), (2, 4)], [(1, 4), (1, 0)]],
    "S": [[(2, 3.3), (1.5, 4), (.5, 4), (0, 3.4), (0, 2.6), (.5, 2.1), (1.5, 1.9), (2, 1.4), (2, .6), (1.5, 0), (.5, 0), (0, .7)]],
    "R": [[(0, 0), (0, 4), (1.5, 4), (2, 3.4), (2, 2.6), (1.5, 2), (0, 2)], [(1.1, 2), (2, 0)]], "H": [[(0, 0), (0, 4)], [(2, 0), (2, 4)], [(0, 2), (2, 2)]],
    "E": [[(2, 0), (0, 0), (0, 4), (2, 4)], [(0, 2.1), (1.6, 2.1)]], "!": [[(1, 4), (1, 1.3)], [(1, .3), (1, 0)]], "P": [[(0, 0), (0, 4), (1.5, 4),
    (2, 3.4), (2, 2.5), (1.5, 1.9), (0, 1.9)]],
    "3": [[(0, 3.4), (.5, 4), (1.5, 4), (2, 3.3), (2, 2.6), (1.4, 2.1), (2, 1.5), (2, .7), (1.5, 0), (.5, 0), (0, .6)]], "5": [[(2, 4), (0, 4), (0, 2.3), (1.4, 2.3), (2, 1.7), (2, .7), (1.5, 0), (.5, 0), (0, .5)]],
    "6": [[(2, 3.4), (1.5, 4), (.5, 4), (0, 3.2), (0, .8), (.5, 0), (1.5, 0), (2, .7), (2, 1.6), (1.5, 2.2), (0, 2.1)]], "9": [[(0, .6), (.5, 0), (1.5, 0), (2, .8), (2, 3.2), (1.5, 4), (.5, 4), (0, 3.3), (0, 2.4), (.5, 1.8), (2, 1.9)]],
    "8": [[(.6, 2.1), (0, 2.7), (0, 3.4), (.5, 4), (1.5, 4), (2, 3.4), (2, 2.7), (1.4, 2.1), (.6, 2.1), (0, 1.5), (0, .6), (.5, 0), (1.5, 0), (2, .6), (2, 1.5), (1.4, 2.1)]],
    "B": [[(0, 2.1), (1.4, 2.1), (1.9, 2.6), (1.9, 3.5), (1.4, 4), (0, 4), (0, 0), (1.5, 0), (2, .6), (2, 1.5), (1.4, 2.1)]], "D": [[(0, 0), (0, 4), (1.2, 4), (2, 3.1), (2, .9), (1.2, 0), (0, 0)]],
    "G": [[(2, 3.3), (1.5, 4), (.5, 4), (0, 3.2), (0, .8), (.5, 0), (1.5, 0), (2, .7), (2, 1.8), (1.1, 1.8)]], "J": [[(2, 4), (2, .8), (1.5, 0), (.5, 0), (0, .8)]], "K": [[(0, 0), (0, 4)], [(2, 4), (0, 1.6)], [(.7, 2.4), (2, 0)]],
    "M": [[(0, 0), (0, 4), (1, 1.8), (2, 4), (2, 0)]], "Q": [[(0, .8), (0, 3.2), (.5, 4), (1.5, 4), (2, 3.2), (2, .8), (1.5, 0), (.5, 0), (0, .8)], [(1.2, 1), (2.1, -.2)]], "U": [[(0, 4), (0, .8), (.5, 0), (1.5, 0), (2, .8), (2, 4)]],
    "V": [[(0, 4), (1, 0), (2, 4)]], "W": [[(0, 4), (.5, 0), (1, 2.4), (1.5, 0), (2, 4)]], "X": [[(0, 0), (2, 4)], [(0, 4), (2, 0)]], "Y": [[(0, 4), (1, 2), (2, 4)], [(1, 2), (1, 0)]], "Z": [[(0, 4), (2, 4), (0, 0), (2, 0)]]}


def _letters(k, text, x, y, height, tint, z=.016, wear=.25):
    """Painted signs on a wall that faces +Z; x is the left end."""
    s = height / 4; w = height * .075
    for i, ch in enumerate(text):
        for line in GLYPHS[ch]:
            for a, b in zip(line, line[1:]):
                a, b = [np.array([x + (i * 2.9 + q[0]) * s, y + q[1] * s, z]) for q in (a, b)]
                d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0], 0]) * w
                k.panel(a - n - d * w * .45, b - n + d * w * .45, a + n - d * w * .45, "moulded", tint, wear)


def _corrugated(k, width, height, pitch, depth, tint, wear, rows=3, dents=()):
    """Folded sheet facing +Z, centred on x, upwards from y = 0; ribs run along y. Each dent is (x, y, radius, depth)."""
    n = max(2, round(width / pitch)); p = width / n
    x = np.concatenate([-width / 2 + p * (i + np.array([0, .32, .5, .82])) for i in range(n)] + [[width / 2]])
    z = np.concatenate([np.tile([0, 0, -depth, -depth], n), [0]]); y = np.linspace(0, height, _lod(k, rows, 2) + (k.detail == 0))
    # the painted-steel set has welds every 2 x 1.33 m, which folded sheet lacks: stay within one of its plates
    u = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))]) % 3.8; u = .05 + np.minimum(u, 3.8 - u)
    v = 1.29 - 1.25 * y / max(height, 1.25)
    g = np.stack(np.broadcast_arrays(x, y[:, None], z), -1).astype(float)
    for cx, cy, r, deep in dents:                                       # the folds are pressed flat where it was hit
        hit = np.exp(-((x - cx) / r) ** 2 - ((y[:, None] - cy) / r / 1.3) ** 2); g[..., 2] = g[..., 2] * (1 - .7 * hit) - deep * hit
    k.grid(g, "painted-steel", tint, wear, 25, uv=np.stack(np.broadcast_arrays(u, v[:, None]), -1))


def _torus(k, centre, axis, radius, half, tint=BLACK, wear=.35, square=False, sides=(16, 8, 6), surface="moulded"):
    """Tyre or ring; `half` is half the thickness."""
    n = _lod(k, 8, 5, 3); t = np.pi + np.arange(n + 1) * 2 * np.pi / n
    c, s = np.cos(t), np.sin(t)
    if square:
        c, s = np.sign(c) * np.abs(c) ** .6, np.sign(s) * np.abs(s) ** .6
    k.lathe(list(zip(radius + half * c, half * (1.15 if square else 1) * s)), surface, tint, wear, _lod(k, *sides), centre, axis, crease=50)


def _tyre(k, centre, axis, radius=.46, drop=None, key=""):
    """Used vehicle tyre, with bead, sidewalls and recessed circumferential tread grooves.

    Preserve the outer diameter and original axial envelope of the dock fender.
    The mounting ropes stay at their existing attachment height.
    """
    if not np.isfinite(radius) or radius <= .13:
        raise ValueError("invalid fender radius")
    c = np.asarray(centre, float); f = np.asarray(axis, float)
    f = f / np.linalg.norm(f)
    half = .13; axial = half * 1.15; mid = radius - half
    inner = radius - 2 * half
    # Trace the section from the inside bead around the back, tread and front.
    # Grooves are part of the continuous mesh, not floating strips.
    if k.detail == 0:
        profile = [(inner, 0), (inner, -.065), (inner + .035, -.095),
                   (mid - .025, -axial), (mid + .035, -axial),
                   (radius - .025, -.105), (radius, -.075)]
        for offset in (-.045, 0., .045):
            profile.extend([(radius, offset - .007), (radius - .012, offset - .004),
                            (radius - .012, offset + .004), (radius, offset + .007)])
        profile.extend([(radius, .075), (radius - .025, .105),
                        (mid + .035, axial), (mid - .025, axial),
                        (inner + .035, .095), (inner, .065), (inner, 0)])
        tone = k.rand(f"tyre:{key}:tone", .86, 1.15)
        k.lathe(profile, "moulded", tuple(tone * t for t in (.105, .105, .11)),
                .65, 24, c, f, crease=45)
    else:
        _torus(k, c, f, mid, half, (.105, .105, .11), .65, True)
    if drop is not None and k.detail == 0:
        side = np.cross(f, (0, 1, 0))
        side /= np.linalg.norm(side)
        for e in (-1, 1):
            # Two independent ropes run through the inner opening before
            # bearing on its upper bead; keep them attached to the dock.
            q = c + e * side * .13
            grip = c + e * side * .08 + (0, inner - .015, 0)
            k.pipe([grip - f * .065, grip + f * .065,
                    q + (0, radius - .035, 0), (q[0], drop, q[2])],
                   .018, "moulded", ROPE, .55, 6, caps=False)


def _coil(k, centre, radius, turns, r=.022, tint=ROPE, key="coil"):
    """Rope laid in a loose coil on the ground, in layers."""
    if k.detail:
        _torus(k, (centre[0], centre[1] + r * turns * .5, centre[2]), (0, 1, 0), radius * .85, r * turns * .5, tint, .4, sides=(12, 9, 5))
        return
    n, pts = 18, []
    for i in range(turns * n + 1):
        a, layer = i * 2 * np.pi / n, i // n
        rr = radius * (.98 - .13 * (layer % 3)) + .02 * np.sin(a * 2.3 + k.rand(f"{key}{layer}", 0, 6))
        pts.append((centre[0] + rr * np.sin(a), centre[1] + r + r * 1.7 * (layer / 3 + .12 * np.sin(a * 3 + layer)), centre[2] + rr * np.cos(a)))
    a = turns * 2 * np.pi
    pts += [(centre[0] + radius * 1.35 * np.sin(a + .5), centre[1] + r, centre[2] + radius * 1.35 * np.cos(a + .5)),
            (centre[0] + radius * 1.9 * np.sin(a + .7), centre[1] + r, centre[2] + radius * 1.9 * np.cos(a + .7))]
    with k.using(snow=.3):
        k.pipe(pts, r, "moulded", tint, .4, 5)


def _buoy(k, centre, radius, tint, axis=(0, 1, 0)):
    """Inflatable net buoy with a moulded eye."""
    r = radius
    full = [(0, -r), (.55 * r, -.86 * r), (.92 * r, -.42 * r), (r, .05 * r), (.86 * r, .55 * r), (.5 * r, .98 * r), (.2 * r, 1.25 * r),
            (.18 * r, 1.5 * r), (0, 1.52 * r)]
    k.lathe(full if k.detail == 0 else [full[i] for i in _lod(k, 0, (0, 2, 4, 6, 8), (0, 3, 8))], "moulded", tint, .3, _lod(k, 16, 9, 4), centre,
            axis, 60)
    if k.detail == 0:
        a = np.array(axis, float) / np.linalg.norm(axis); side = np.cross(a, (.3, .2, .9)); side /= np.linalg.norm(side)
        k.lathe([(.14 * r, 1.18 * r), (.27 * r, 1.2 * r), (.27 * r, 1.5 * r), (.14 * r, 1.54 * r)], "moulded", (.12, .2, .42), .3, 10, centre, axis)


def _pole(k, a, b, r, key, tint=GREYWOOD, sides=(7, 4, 3), bend=.012):
    """Round timber that is not quite straight."""
    a, b = np.array(a, float), np.array(b, float); n = _lod(k, 3, 1, 1); length = np.linalg.norm(b - a)
    off = np.array([k.rand(key + c, -bend, bend) * length * (abs((b - a)[i]) < .8 * length) for i, c in enumerate("xyz")])
    with _grain(k, key):
        k.pipe([a + (b - a) * i / n + off * 4 * (i / n) * (1 - i / n) for i in range(n + 1)], r * k.rand(key, .88, 1.12), "timber", tint, .5,
               _lod(k, *sides))


def _ladder(k, y0, y1, width=.42, tint=GALV, r=.022, pitch=.3, hoop=.0):
    """Ladder in the plane z = 0; its climber stands at +Z."""
    for x in (-width / 2, width / 2):
        pts = [(x, y0, 0), (x, y1, 0)] + ([(x, y1 + hoop, -.05), (x, y1 + hoop, -.45)] if hoop else [])
        k.pipe(pts, r, "metal", tint, .4, _lod(k, 6, 3, 3), caps=k.detail == 0)
    if k.detail < 2:
        n = int((y1 - y0) / (pitch * _lod(k, 1, 2)))
        for i in range(n):
            y = y0 + (i + .5) * (y1 - y0) / n
            _bar(k, (-width / 2, y, 0), (width / 2, y, 0), r * .8, "metal", tint, .4, (5, 3, 3))


def _barrel(k, centre, tint, surface="moulded", height=.88, radius=.29):
    p, r = height, radius
    if k.detail == 0:
        prof = [(0, .02), (r * .93, .02), (r * .95, 0), (r, .02)]
        for y in (.31, .63):
            prof += [(r, y * p - .03), (r + .016, y * p), (r, y * p + .03)]
        prof += [(r, p - .02), (r * .97, p), (r * .93, p - .02), (0, p - .02)]
    else:
        prof = [(0, 0), (r, 0), (r, p), (0, p)]
    k.lathe(prof, surface, tint, .3, _lod(k, 18, 11, 5), centre)
    if k.detail == 0:
        for x in (-.15, .14):
            k.cylinder((centre[0] + x, centre[1] + p - .02, centre[2]), (centre[0] + x, centre[1] + p + .012, centre[2]), .035, surface, (.2, .2, .2),
                       .2, 8)


def _tub(k, centre, size, tint, key="", fill=None):
    """Open fish box with a turned rim, drawn from its underside."""
    (x, y, z), (w, h, d) = centre, size
    if k.detail == 2:
        k.box((x, y + h / 2, z), (w, h, d), "moulded", tint, .3); return
    with k.at((x, y, z)):
        ring = lambda a, b, yy: [(-a / 2, yy, b / 2), (a / 2, yy, b / 2), (a / 2, yy, -b / 2), (-a / 2, yy, -b / 2)]
        if k.detail:
            g = np.array([ring(w * .94, d * .92, 0), ring(w, d, h), ring(w - .07, d - .07, h), ring(w * .85, d * .85, h * .5)], float)
            k.grid(g, "moulded", tint, .3, 20, close=True); k.poly(g[-1], "moulded", [c * .8 for c in tint], .3); return
        i = .035
        g = [ring(w * .92, d * .9, 0), ring(w * .97, d * .96, h - .07), ring(w, d, h - .07), ring(w, d, h), ring(w - 2 * i, d - 2 * i, h),
             ring(w * .9 - i, d * .88 - i, .04)]
        k.grid(np.array(g, float), "moulded", tint, .3, 20, close=True)
        k.poly(g[-1], "moulded", [c * .8 for c in tint], .3); k.poly(g[0][::-1], "moulded", tint, .3)
        for s in (-1, 1):                                              # hand holds and stiffening ribs
            k.box((s * (w * .475 + .002), h * .62, 0), (.03, .05, d * .34), "moulded", [c * .35 for c in tint], .2)
            for u in (-.3, 0, .3):
                k.beam((u * w, .03, s * d * .455), (u * w, h - .07, s * d * .485), .035, .024, "moulded", tint, .3, up=(0, 0, 1), caps=False)
        if fill:
            k.box((0, h * .4, 0), (w * .88, h * .5, d * .84), "snow", (1, 1, 1), 0)


def _pallet(k, centre, yaw=0.0, key="p"):
    """1.2 x 0.8 m pallet, 14 cm high."""
    with k.at(centre, yaw):
        if k.detail:
            k.box((0, .075, 0), (1.2, .15, .8), "timber", (.72, .62, .48), .4, along="x"); return
        for i in range(6):
            k.box((0, .133, -.355 + i * .142), (1.2, .022, .1), "timber", (.78, .68, .53 + k.rand(f"{key}{i}", -.05, .05)), .45, along="x")
        for x in (-.53, 0, .53):
            k.box((x, .111, 0), (.1, .021, .8), "timber", (.72, .62, .48), .4, along="z")
            k.box((x, .011, 0), (.1, .021, .8), "timber", (.6, .52, .4), .5, along="z")
            for z in (-.35, 0, .35):
                k.box((x, .06, z), (.1, .078, .1), "timber", (.68, .58, .45), .4)


def _curve(points, n):
    """Smooth path through the points, `n` steps between each two (Catmull-Rom)."""
    p = np.asarray(points, float); q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]]); t = np.arange(n)[:, None] / n
    out = [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)
           for a, b, c, d in zip(q, q[1:], q[2:], q[3:])]
    return np.concatenate(out + [p[-1:]])


def _lines(lo, hi, step, extra=()):
    """Positions from lo to hi at most `step` apart that hit every value in `extra` within the range."""
    c = np.unique(np.round([lo, hi] + [e for e in extra if lo < e < hi], 4))
    return np.unique(np.concatenate([np.linspace(a, b, max(1, int(np.ceil((b - a) / step - 1e-6))) + 1) for a, b in zip(c, c[1:])]))


def _sheet(k, origin, U, V, us, vs, surface, tint=(1, 1, 1), wear=.2, lift=None, snow=None, keep=None):
    """Uneven sheet over the lattice `us` x `vs` along the unit vectors U and V, seen from U x V.

    Unlike the kit's surfaces its paint, wear and settled snow vary from vertex to vertex, which is what traffic, stains
    and drifts need. tint, wear, lift and snow are values or functions of (u, v); keep(u, v) picks the cells to draw.
    """
    U, V = np.asarray(U, float), np.asarray(V, float); N = np.cross(U, V); u, v = np.meshgrid(us, vs); nu = len(us)
    value = lambda f, *more: np.broadcast_to(np.asarray(f(u, v) if callable(f) else f, float), (*u.shape, *more)).reshape(-1, *more)
    h = value(0 if lift is None else lift).reshape(u.shape)
    p = np.asarray(origin, float) + u[..., None] * U + v[..., None] * V + h[..., None] * N
    n = N - np.gradient(h, us, axis=1)[..., None] * U - np.gradient(h, vs, axis=0)[..., None] * V
    mu, mv = np.meshgrid((us[1:] + us[:-1]) / 2, (vs[1:] + vs[:-1]) / 2)
    r, c = np.nonzero(np.ones(mu.shape, bool) if keep is None else keep(mu, mv)); i = r * nu + c
    if not len(i):
        return
    tri = np.concatenate([np.stack([i, i + 1, i + nu + 1], 1), np.stack([i, i + nu + 1, i + nu], 1)])
    used, tri = np.unique(tri, return_inverse=True); tri = tri.reshape(-1, 3); a = k.m[:3, :3]; o = np.asarray(origin, float)
    k.chunks.append((p.reshape(-1, 3)[used] @ a.T + k.m[:3, 3], unit(n.reshape(-1, 3)[used] @ np.linalg.inv(a)),
                     (np.stack([u + o @ U, -v - o @ V], -1).reshape(-1, 2)[used] + k.shift) / TILE[surface],
                     np.concatenate([value(tint, 3), value(wear)[:, None]], 1)[used], np.full(len(used), INDEX[surface]),
                     value(1.0 if snow is None else snow)[used] * k.snow, tri[:, ::-1] if k.flip else tri))


@contextmanager
def _settled(k, share, shade=None):
    """Scale the snow on what is drawn inside by share(x, z), and its paint by shade(x, z), both in the frame of the part."""
    first = len(k.chunks)
    yield
    for i in range(first, len(k.chunks)):
        c = list(k.chunks[i]); x, z = c[0][:, 0], c[0][:, 2]; c[5] = c[5] * share(x, z)
        if shade:
            c[3] = c[3].copy(); c[3][:, :3] *= shade(x, z)[:, None]
        k.chunks[i] = tuple(c)


# ---- snow and ice on harbour ground --------------------------------------------------------------------------------
def _bump(x, centre, width):
    return np.exp(-((x - centre) / width) ** 2)


def _cleared(depth, x, z, spots, deep=.25):
    """Dig the snow away round each (x, z, radius), as people and thaw do round whatever they use, by `deep` metres."""
    for cx, cz, r in spots:
        depth = depth - deep * smoothstep(r * 1.35, r * .75, np.hypot(x - cx, z - cz))
    return depth


def _lying(depth):
    """Share of the settled snow on the ground under a snow depth: bare below -6 cm, ragged round zero."""
    return .92 * smoothstep(-.065, .012, depth)


def _snowfield(k, x, z, y, depth, holes=()):
    """Loose snow of depth(x, z) metres over level ground at y, on the lattice x by z; it ends where the depth is negative."""
    if k.detail == 2:
        return
    at = lambda u, v: depth(u, -v)
    def keep(u, v):
        on = np.maximum.reduce([at(u + a, v + b) for a in (-.06, .06) for b in (-.12, .12)]) > -.01
        for x0, z0, x1, z1 in holes:
            on &= ~((u > x0) & (u < x1) & (-v > z0) & (-v < z1))
        return on
    _sheet(k, (0, y, 0), (1, 0, 0), (0, 0, -1), x, np.sort(-z), "snow", (.93, .95, .98), .1, lift=lambda u, v: np.maximum(at(u, v), -.05), keep=keep)


def _clods(k, depth, y, n, area, key, size=(.05, .17)):
    """Lumps that the plough left on the banks, where the snow is deep."""
    x0, z0, x1, z1 = area
    for i in range(0 if k.detail else n):
        x, z = k.rand(f"{key}{i}x", x0, x1), k.rand(f"{key}{i}z", z0, z1); h = float(depth(np.array([[x]]), np.array([[z]]))[0, 0])
        if h > .10:
            s = size[0] + (size[1] - size[0]) * k.rand(f"{key}{i}s") ** 2
            _stone(k, (x, y + h + s * .15, z), (s * k.rand(f"{key}{i}w", 1.1, 1.8), s * .8, s * 1.2), f"{key}{i}", "snow", (.93, .95, .98), .1, fine=(6, 3), blocky=.85)


def _drift(k, points, width, height, key, skirt=1.0):
    """Wind-laid snow along a path on natural ground: a low lumpy ridge that thins out to nothing, so its rim frays on the ground.

    Past the rim it goes on falling, just as unevenly, for ground that lies lower.
    """
    p = np.array(points, float)[:, [0, 2]]; y = points[0][1]; seed = 1200 + int(k.rand(key) * 900); reach = .5 * width + skirt * 1.3
    step = _lod(k, .125, .46, 1.05); lo, hi = p.min(0) - reach, p.max(0) + reach

    def away(x, z):
        """How far off the path, and how near its ends."""
        q = np.stack([x, z], -1); best, share = np.full(x.shape, 9e9), np.zeros(x.shape); run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        for i, (a, b) in enumerate(zip(p[:-1], p[1:])):
            t = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); e = np.linalg.norm(q - a - t[..., None] * (b - a), axis=-1); near = e < best
            best = np.where(near, e, best); share = np.where(near, run[i] + t * (run[i + 1] - run[i]), share)
        return best, np.minimum(share, run[-1] - share)

    def lift(z, x):
        n = lambda c, i: fbm(x / c, z / c, seed + i, 3); e, end = away(x, z)
        half = .56 * width * (1 + .9 * n(.9, 0)) * (.55 + .45 * smoothstep(0, width, end)); t = e / np.maximum(half, .05)
        crest = np.clip(1 - t ** 1.6, 0, 1) ** 1.3 * (.45 + .55 * smoothstep(0, width, end)); over = np.maximum(e - half, 0)
        return .85 * height * crest * (1 + 1.0 * n(.8, 1)) + .11 * n(.42, 2) + .06 * n(.16, 3) - .03 - .62 * over * np.clip(over / .35, .35, 1)
    _sheet(k, (0, y, 0), (0, 0, 1), (1, 0, 0), _lines(lo[1], hi[1], step), _lines(lo[0], hi[0], step), "snow", (.93, .95, .98), .1, lift, 1, lambda z, x: away(x, z)[0] < reach)


def _puddle(k, x, z, y, rx, rz, key):
    """Refrozen melt water: dark and clear in the middle, milky at the rim."""
    if k.detail == 2:
        return
    n = _lod(k, 20, 8); a = np.arange(n) * 2 * np.pi / n
    e = 1 + .22 * np.sin(2 * a + k.rand(key, 0, 6)) + .13 * np.sin(3 * a + k.rand(key + "b", 0, 6)) + .07 * np.sin(7 * a + k.rand(key + "c", 0, 6))
    for r0, r1, tint, wear in ((0, .86, (.30, .36, .41), .10), (.86, 1.0, (.52, .57, .60), .45)):
        k.grid(np.array([[(x + rx * q * f * np.cos(b), y + h, z - rz * q * f * np.sin(b)) for b, f in zip(a, e)]
                         for q, h in ((max(r1, .001), .006 * (r1 < 1)), (max(r0, .001), .006))]), "ice", tint, wear, close=True)


def _ends(u, half, soft=1.2):
    """0 at both ends of a wall, 1 inside: noise faded this way meets the next tile of the wall without a step."""
    return smoothstep(half, half - soft, np.abs(u))


def _collar(k, half, key, base=None, gaps=(), extra=(), reach=1.0, corner=0.0):
    """Growth on the tidal strip of a wall at local z = 0 that faces +Z, and the ice foot that builds up over it.

    `corner` is how far both run on at the ends, to meet those of the next face of a block.
    """
    if k.detail == 2:
        return
    half += corner; seed = 60 + int(k.rand(key) * 900); us = _lines(-half, half, _lod(k, .105, .8), extra); front = base or (lambda u: 0 * u)
    away = lambda u, v: np.all([np.abs(u - g) > w for g, w in gaps], axis=0) if gaps else np.ones(u.shape, bool)
    n = lambda u, v, s, scale: fbm(u / scale, v / scale + 7.3, seed + s, 3) * _ends(u, half)
    vs = np.array([-.85, -.25, .02, .16, .26, .40] if k.detail == 0 else [-.7, 0, .30, .45])
    _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), us, vs, "moulded", lambda u, v: np.stack([.105 + .05 * n(u, v, 1, .5), .11 + .05 * n(u, v, 2, .4),
           .065 + 0 * u], -1), .7, lambda u, v: front(u) + .030 + .03 * n(u, v, 3, .22) - .055 * smoothstep(.12, .40, v + .16 * n(u, 0 * v, 4, .28) + .22 * n(u, 0 * v, 9, 1.6)), .2, lambda u, v: away(u, v) & (v < .36 + .22 * np.abs(n(u, 0 * v, 9, 1.6)) - .12))
    vs = np.array([-.40, -.16, -.05, .02, .06, .10, .14, .18, .22, .27, .32, .38] if k.detail == 0 else [-.4, -.05, .1, .2, .35])

    def ledges(u, v):
        """Thickness of the foot: one thin, broken shelf for each height the tide has stood at."""
        h, some = 0 * v, .10 + .55 * n(u, 0 * v, 5, 2.4)                # whole stretches have broken away
        for j, (y, t) in enumerate(((.07, .040), (.16, .030), (.25, .024))):
            edge = y + .05 * n(u, 0 * v, 20 + j, .35) + .035 * n(u, 0 * v, 23 + j, .13); here = smoothstep(-.10 + .10 * j, .10 + .10 * j, some + .30 * n(u, 0 * v, 26 + j, .6))
            h = h + here * t * reach * (1 + 1.1 * n(u, 0 * v, 29 + j, .4)) * smoothstep(edge + .018, edge - .022, v)
        return h * (1 - .7 * smoothstep(.02, -.3, v)) + (.016 * n(u, v, 10, .16)) * (h > .01)

    def tint(u, v):                                                    # grey with harbour dirt, browner in the seams between the shelves
        t = .66 + .34 * n(u, v, 11, .5) + .12 * smoothstep(.05, .3, v); dirt = np.clip(.45 + 1.3 * n(u, v * 2, 15, .35), 0, 1)
        return t[..., None] * (np.array([.93, .99, 1.02]) - dirt[..., None] * np.array([.16, .20, .27]))
    glassy = lambda u, v: np.clip(.32 + 1.1 * n(u, v * 1.6, 12, .45) + .25 * smoothstep(.0, .25, v), .06, .85)
    _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), us, vs, "ice", tint, glassy, lambda u, v: front(u) - .012 + 1.1 * ledges(u, v), 1, lambda u, v: away(u, v) & (ledges(u, v) > .006) & (np.abs(u) < half - 4 * corner))


def _ringed(k, x, z, r, key, height=.30, grow=True):
    """The same round a pile."""
    if k.detail == 2:
        return
    n = _lod(k, 14, 6); a = np.arange(n) * 2 * np.pi / n; w = lambda s, f: np.sin(f * a + k.rand(f"{key}{s}", 0, 6.28))
    top = .8 * height * (1 + .35 * w("t", 2) + .25 * w("u", 3) + k.rand(key + "h", -.25, .3))
    ring = lambda y, out: np.stack([x + (r + out) * np.sin(a), np.broadcast_to(y, a.shape), z + (r + out) * np.cos(a)], 1)
    if grow:
        k.grid(np.array([ring(y, .016 + .014 * w(f"g{i}", 4)) for i, y in enumerate((-.95, -.5, -.1, .22 + .5 * (top - height)))]), "moulded", (.11, .12, .065), .7,
               60, close=True)
    if k.rand(key + "on") < .18:                                       # a few piles have shed their ice
        return
    fat = r * .22 + .018
    k.grid(np.array([ring(-.30, .0), ring(-.10, fat * (.9 + .25 * w("a", 3))), ring(.06, fat * (1.1 + .3 * w("b", 2))),
                     ring(top * .6, fat * (.75 + .25 * w("c", 3))), ring(top, .03 + .02 * w("d", 5)), ring(top + .08, -.01)]), "ice", (.62, .66, .66), .25, 70, close=True)
    k.grid(np.array([ring(top * .5, fat * (.82 + .25 * w("c", 3)) - .006), ring(top * .8, fat * (.55 + .2 * w("c", 3)) + .012), ring(top + .01, .012 + .02 * w("d", 5))]), "ice", (.76, .79, .79), .75, 70, close=True)


def _icefall(k, x, y0, y1, width, key, z=0.0):
    """Frozen run-off that spreads down a wall at local z = 0 from y0 to y1, in ribs, with icicles where it hangs free."""
    if k.detail == 2:
        return
    count = _lod(k, 13, 4); rings, sides = _lod(k, (11, 7), (4, 3)); v = np.linspace(0, 1, rings)
    for i in range(count):                                             # columns that have grown together at the top and end one by one
        r = lambda c, lo=0.0, hi=1.0: k.rand(f"{key}{i}{c}", lo, hi); u = -1 + 2 * (i + r("u", .2, .8)) / count; mid = 1 - abs(u) ** 1.3
        length = (y0 - y1) * (.35 + .75 * r("l")) * (.55 + .5 * mid) if i % 3 else (y0 - y1) * (.62 + .50 * mid)
        thick = width * (.15 + .10 * mid) * r("t", .7, 1.2) * _lod(k, 1, 1.7); t = np.arange(sides) * 2 * np.pi / sides
        knob = 1 + .07 * np.sin(v * r("f", 9, 17) + r("p", 0, 6)) + .04 * np.sin(v * r("g", 21, 33)); body = thick * (1 - .25 * v) * knob * np.clip((1 - v) / .8, 0, 1) ** .8 + .002
        cx = x + width * (.50 * u + .10 * u * v ** .8) + .018 * np.sin(v * 5 + r("s", 0, 6)); cz = z + .012 + .035 * mid + .03 * v * r("z")
        g = np.stack([cx[:, None] + body[:, None] * np.cos(t), np.broadcast_to((y0 - length * v)[:, None], (rings, sides)), cz[:, None] + .85 * body[:, None] * np.sin(t)], -1)
        rust = r("c") < .28                                            # some of them carry the brown of the pipe
        k.grid(g[::-1, ::-1], "ice", (.66, .56, .44) if rust else (.78, .84, .86), r("w", .12, .34), 75, close=True)
    k.icicles((x - width * .45, y0 - .01, z + .07), (x + width * .45, y0 - .01, z + .07), .45, key + "i", .06, .9, wear=.2)


# ---- quay fittings -------------------------------------------------------------------------------------------------
def _chain(k, a, b, sag=.05, r=.018, link=.15, tint=RUST):
    """Chain with real links near by."""
    if k.detail:
        k.rope(a, b, sag, r * 1.2, "painted-steel", tint, .8, 6, 3); return
    a, b = np.array(a, float), np.array(b, float); n = max(2, round(np.linalg.norm(b - a) / (link - 2.6 * r))); t = (np.arange(n) + .5) / n
    c = a + (b - a) * t[:, None] - np.array([0, 4 * sag, 0]) * (t * (1 - t))[:, None]; d = (b - a) - np.array([0, 4 * sag, 0]) * (1 - 2 * t)[:, None]
    for i, (p, f) in enumerate(zip(c, d)):
        f = f / np.linalg.norm(f); s = np.cross(f, (.23, .31, .92)); s /= np.linalg.norm(s); s = np.cross(f, s) if i % 2 else s; h, w = link / 2 - r, link * .27
        k.pipe([p + f * h * e + s * w * g for e, g in ((.6, 1), (1.05, 0), (.6, -1), (-.6, -1), (-1.05, 0), (-.6, 1))], r, "painted-steel", tint, .85,
               3, closed=True)


def _eye(k, x, y, z=0.0, size=.2):
    """Plate with a ring on a wall that faces +Z."""
    k.box((x, y, z + .012), (size, size, .025), "painted-steel", RUST, .8)
    if k.detail == 0:
        t = np.arange(8) * np.pi / 4; k.pipe([(x, y - .02 + size * .24 * np.cos(q), z + .055 + size * .24 * np.sin(q)) for q in t], .016, "painted-steel", RUST, .8, 4, closed=True)


def _bollard(k, x, y, z, tint=(.13, .13, .14), s=1.0, turns=0, key=""):
    """Cast bollard on a bolted foot. Hawsers keep the waist bare and bright; `turns` of rope lie on it."""
    full = [(.24, .045), (.235, .06), (.15, .085), (.128, .13), (.128, .28), (.15, .33), (.205, .37), (.215, .42), (.165, .47), (0, .49)]
    k.lathe([(r * s, h * s) for r, h in (full if k.detail == 0 else [full[0], full[4], full[7], full[9]] if k.detail == 1 else [(.17, 0), (.17, .45), (0, .45)])],
            "painted-steel", tint, .55, _lod(k, 18, 7, 4), (x, y, z))
    if k.detail < 2:
        k.box((x, y + .022 * s, z), (.56 * s, .045 * s, .56 * s), "painted-steel", (.26, .20, .17), .8)
    if k.detail == 0:
        k.lathe([(.130 * s, .125 * s), (.131 * s, .2 * s), (.130 * s, .29 * s)], "metal", (.46, .40, .35), .5, 18, (x, y, z))
        for a in range(8):
            q = np.array([np.sin(a * np.pi / 4 + .39), 0, np.cos(a * np.pi / 4 + .39)]) * .232 * s
            k.cylinder(np.array([x, y + .04 * s, z]) + q, np.array([x, y + .085 * s, z]) + q, .022 * s, "painted-steel", RUST, .8, 6)
    for i in range(turns if k.detail < 2 else 0):
        t = np.arange(_lod(k, 14, 7)) * 2 * np.pi / _lod(k, 14, 7); r = .128 * s + .028; tilt = k.rand(f"{key}{i}t", -.03, .03)
        k.pipe([(x + r * np.sin(a), y + s * .115 + .03 + i * .047 + tilt * np.sin(a + i), z + r * np.cos(a)) for a in t], .025, "moulded", ROPE, .5, _lod(k, 6, 3), closed=True)


def _hawser(k, points, r=.025, tint=ROPE):
    """Heavy rope through the points. Little snow stays on it."""
    with k.using(snow=.35):
        k.pipe(_curve(points, _lod(k, 6, 2, 1)), r * _lod(k, 1, 1.1, 1.3), "moulded", tint, .5, _lod(k, 7, 3, 3), caps=k.detail == 0)


def _great_tyre(k, x, y, z, r=.62, top=None, key=""):
    """Worn lorry or loader tyre on two chains, flat against a wall at local z = 0 that faces +Z; `top` is the height of its eyes."""
    if k.detail == 2:
        return
    with k.using(snow=.45):
        _torus(k, (x, y, z + .19), (0, 0, 1), r - .17, .17, (.105, .105, .11), .7, True, sides=(22, 9, 6))
        if k.detail == 0:                                              # tread blocks on the outer edge
            for i in range(26):
                with k.at((x, y, z + .19), roll=i * 360 / 26):
                    k.box((0, r - .005, .045 if i % 2 else -.045), (.075, .035, .13), "moulded", (.12, .12, .12), .7, skip="-y")
    if top:
        for s in (-1, 1):
            _eye(k, x + s * .42, top, z, .16); _chain(k, (x + s * .42, top - .06, z + .06), (x + s * .20, y + r - .30, z + .16), .03)


def _panel_fender(k, x, y0, y1, w=1.05, key=""):
    """Steel frame with sliding pads on rubber cones, held up by chains, on a wall at local z = 0 that faces +Z. Stands out 0.42 m."""
    if k.detail == 2:
        return
    h, y = y1 - y0, (y0 + y1) / 2; frame = (.20, .22, .24)
    for v in (y0 + h * .27, y1 - h * .27):
        k.lathe([(.30, 0), (.29, .03), (.15, .14), (.17, .24), (.22, .27)] if k.detail == 0 else [(.28, 0), (.18, .27)], "moulded", (.09, .09, .095), .5, _lod(k, 16, 6),
                (x, v, 0), (0, 0, 1))
    k.box((x, y, .305), (w, h, .07), "painted-steel", frame, .75, cell=.7)
    if k.detail:
        k.box((x, y, .37), (w - .06, h - .06, .06), "moulded", (.13, .13, .135), .6); return
    for i in range(2):
        for j in range(3):
            c = (x + (i - .5) * (w - .06) / 2, y0 + .03 + (j + .5) * (h - .06) / 3); a, b = (w - .06) / 2 - .02, (h - .06) / 3 - .02
            g = .115 + .07 * k.rand(f"{key}pad{i}{j}")                 # rubbed grey by hulls, each pad in its own way
            k.grid(np.array([[(c[0] + u * a / 2 * f, c[1] + v * b / 2 * f, zz) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for zz, f in ((.34, 1), (.385, 1), (.40, .93))]),
                   "moulded", (g, g, g * 1.03), .7, 20, close=True)
            k.poly([(c[0] + u * a / 2 * .93, c[1] + v * b / 2 * .93, .40) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], "moulded", (g * 1.25, g * 1.25, g * 1.25), .8)
            for u in (-.26, .26):
                k.cylinder((c[0] + u * a, c[1], .398), (c[0] + u * a, c[1], .404), .028, "metal", (.35, .31, .28), .6, 6)
    for s in (-1, 1):
        k.box((x + s * (w / 2 + .01), y1 - .12, .30), (.03, .14, .10), "painted-steel", RUST, .8)
        _eye(k, x + s * (w / 2 + .32), y1 + .10, 0, .17); _chain(k, (x + s * (w / 2 + .30), y1 + .07, .06), (x + s * (w / 2 + .02), y1 - .14, .31), .02)
        _eye(k, x + s * (w / 2 + .16), y0 + .38, 0, .17); _chain(k, (x + s * (w / 2 + .15), y0 + .36, .06), (x + s * (w / 2 + .02), y0 + .30, .31), .04)
    k.icicles((x - w / 2, y0 + .02, .33), (x + w / 2, y0 + .02, .33), .22, key + "ic", .09, .6)


def _rod_plate(k, x, y):
    """Anchor plate of a tie rod on a wall at local z = 0."""
    if k.detail == 2:
        return
    k.box((x, y, .02), (.34, .34, .04), "painted-steel", (.24, .17, .13), .85, skip="-z")
    if k.detail == 0:
        k.cylinder((x, y, .04), (x, y, .055), .095, "painted-steel", RUST, .8, 12); k.cylinder((x, y, .055), (x, y, .11), .06, "painted-steel", RUST, .85, 6)
        k.cylinder((x, y, .11), (x, y, .15), .032, "painted-steel", RUST, .85, 8)


def _drain(k, x, y, foot, key):
    """Cast outlet in a wall at local z = 0, with its frozen run-off down to `foot`."""
    if k.detail < 2:
        k.box((x, y, .025), (.36, .24, .05), "painted-steel", (.24, .18, .15), .85); k.box((x, y - .01, .046), (.25, .13, .012), "moulded", (.02, .02, .022), .1)
        _icefall(k, x, y - .05, foot, k.rand(key, .24, .40), key, .03)


def _stained(sites, base, seed, half, top=1.3):
    """Colour of a wall: cast patches, damp under the cope and rust that runs down below each (u, v, strength) site."""
    def tint(u, v):
        t = np.asarray(base) * (1 + .16 * fbm(u / 2.3, v / 1.4, seed, 3) * _ends(u, half) - .10 * smoothstep(top - .7, top, v))[..., None]
        for x, y, s in sites:
            run = s * smoothstep(.17, .02, np.abs(u - x)) * smoothstep(y + .05, y - .05, v) * smoothstep(y - 1.7, y - .2, v)
            t = t * (1 - run[..., None] * np.array([.30, .56, .72]))
        return t
    return tint


def _stain_lines(sites):
    return [x + d for x, _, _ in sites for d in (-.17, -.09, 0, .09, .17)]


def _cope(k, runs, Y, height=.5, depth=.42, key="", finish=("concrete", (.76, .75, .72), .4)):
    """Concrete head beam along a wall at local z = 0 with a steel edge, over the given (u0, u1) runs; chipped and rubbed."""
    for i, (a, b) in enumerate(runs):
        k.box(((a + b) / 2, Y - height / 2, -depth / 2), (b - a, height, depth), *finish, skip="+y" if k.detail < 2 else "", cell=_lod(k, .9, 3, 9))
        if k.detail == 2:
            continue
        n = _lod(k, max(1, round((b - a) / 3)), 1)
        for j in range(n):                                             # steel angle in lengths of about three metres, each knocked a little out of line
            u0, u1 = a + (b - a) * j / n + .008, a + (b - a) * (j + 1) / n - .008; o = k.rand(f"{key}{i}{j}", 0, .012)
            k.beam((u0, Y - .065, .004 + o), (u1, Y - .065, .004 + k.rand(f"{key}{i}{j}b", 0, .012)), .014, .13, "painted-steel", (.30, .23, .19), .75)
        if k.detail == 0:
            k.icicles((a + .05, Y - height + .01, -.03), (b - .05, Y - height + .01, -.03), .30, f"{key}{i}ic", .16, .5)


def _wall_ladder(k, x, y0, Y, depth=.34, width=.72, key=""):
    """Steel ladder in a niche of a quay wall, with yellow grab hoops that stand over the deck."""
    yellow = (.74, .56, .14)
    with k.at((x, 0, 0)):
        _recess(k, -width / 2, y0, width / 2, Y, depth, "concrete", (.46, .45, .42), .45, skip="t")
        with k.at((0, 0, -.12)):
            _ladder(k, y0 + .1, Y - .02, .46, (.60, .46, .20), .026)
        for s in (-1, 1) if k.detail < 2 else ():
            k.box((s * (width / 2 + .05), (y0 + Y) / 2 - .25, -.03), (.10, Y - y0 - .52, .13), "painted-steel", (.24, .19, .16), .8, cell=1.2)   # armour on the corners
            k.pipe([(s * .30, Y - .35, -.05), (s * .30, Y + .62, -.05), (s * .30, Y + .78, -.16), (s * .30, Y + .78, -.72), (s * .30, Y + .62, -.83), (s * .30, Y, -.83)], .024,
                   "painted-steel", yellow, .5, _lod(k, 8, 3))
            if k.detail == 0:
                k.pipe([(s * .30, Y + .40, -.05), (s * .30, Y + .40, -.83)], .018, "painted-steel", yellow, .5, 6, caps=False)
                k.box((s * .30, Y + .012, -.83), (.13, .025, .13), "painted-steel", yellow, .6)
        k.icicles((-.2, .62, -.10), (.2, .62, -.10), .28, key + "li", .07, .9)


def _drain_grating(k, x, y, z, length, width, yaw=0.0, pitch=.15, closed_ends=True):
    """Flush-looking dock drainage cover, along local Z, within the original strip footprint.

    The deck beneath remains intact: the dark inset represents the shadowed channel,
    not a through-hole or a change to the deck's collision surface. LOD1 retains
    the frame and inset without subpixel bars; LOD2 omits this small fitting.
    """
    if not (np.isfinite([x, y, z, length, width, yaw, pitch]).all()
            and length >= .12 and width >= .08 and pitch >= .07):
        raise ValueError("invalid dock drainage dimensions")
    if k.detail == 2:
        return
    rail = min(.028, width * .18)
    inner = width - 2 * rail
    span = length - 2 * rail if closed_ends else length
    top = .012
    with k.at((x, y, z), yaw=yaw):
        # The inset is slightly above the existing concrete, below the grate.
        k.panel((-inner / 2, .003, span / 2), (inner / 2, .003, span / 2),
                (-inner / 2, .003, -span / 2), "metal", (.085, .083, .079), .75, cell=1.6)
        for side in (-1, 1):
            k.box((side * (width - rail) / 2, top / 2, 0), (rail, top, length),
                  "metal", (.33, .32, .30), .65, skip="-y", cell=1.6)
            if closed_ends:
                k.box((0, top / 2, side * (length - rail) / 2), (inner, top, rail),
                      "metal", (.33, .32, .30), .65, skip="-y-x+x")
        if k.detail == 0:
            # Even spacing avoids a sliver at the ends and tiles across quay modules.
            count = max(1, round(span / pitch))
            step = span / count
            bar = min(.036, step * .40)
            for i in range(count):
                pos = -span / 2 + (i + .5) * step
                tone = k.rand(f"drain-bar-{i}", .90, 1.08)
                tint = tuple(c * tone for c in (.37, .36, .34))
                k.box((0, top / 2, pos), (inner, top, bar), "metal", tint, .65,
                      skip="-y-x+x")


def _quay_kerb(k, a, b, stripes=False, finish=("concrete", (.80, .75, .60), .5), pair=((.88, .68, .20), (.24, .235, .23))):
    """Chamfered kerb between two points at deck level, with a rubbed steel nosing; striped where people climb."""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); yaw = np.degrees(np.arctan2(b[0] - a[0], b[2] - a[2]))
    outline = [(-.15, -.01), (.15, -.01), (.15, .17), (.10, .22), (-.10, .22), (-.15, .17)] if k.detail == 0 else [(-.15, -.01), (.15, -.01), (.15, .22), (-.15, .22)]
    n = max(1, round(L / .5)) if stripes and k.detail < 2 else 1
    with k.at(a, yaw=yaw):
        for i in range(n):
            tint = pair[i % 2] if stripes else finish[1]
            k.prism(outline, L * i / n, L * (i + 1) / n, finish[0], tint, finish[2], caps=i in (0, n - 1))


# ---- things that stand on a quay -----------------------------------------------------------------------------------
def _street_lamp(k, x, y, z, yaw=0.0, height=5.2, key=""):
    """Galvanised column on a bolted foot with a flat lantern; its arm reaches along local +X."""
    d = k.detail; H = height
    with k.at((x, y, z), yaw=yaw):
        k.lathe([(.075, .03), (.075, .95), (.062, 1.0), (.045, H), (0, H)] if d == 0 else [(.075, 0), (.045, H), (0, H)], "metal", GALV, .35, _lod(k, 12, 5, 3))
        k.pipe(_curve([(0, H - .1, 0), (.12, H + .12, 0), (.5, H + .26, 0), (1.0, H + .28, 0)], _lod(k, 3, 1, 1)), .032, "metal", GALV, .3, _lod(k, 8, 3, 3))
        body = [(-.36, 0, 0, .07, .035), (-.30, 0, .01, .13, .055), (.12, 0, .02, .15, .07), (.30, 0, .01, .11, .06), (.40, 0, 0, .05, .045)]
        with k.at((1.25, H + .27, 0), yaw=90):
            _loft(k, body if d == 0 else body[1::2], "moulded", (.47, .49, .50), .3, _lod(k, 14, 5, 4), 3)
            k.box((0, -.052, -.06), (.19, .035, .38), "glass", (.80, .76, .66), .85) if d < 2 else None
        if d == 0:
            k.box((0, .015, 0), (.34, .03, .34), "metal", GALV, .5); k.box((0, .55, .072), (.09, .28, .02), "metal", (.62, .63, .63), .3)
            for a in (-.12, .12):
                for b in (-.12, .12):
                    k.cylinder((a, .03, b), (a, .075, b), .018, "metal", GALV, .5, 6)
            k.icicles((1.08, H + .215, 0), (1.42, H + .215, 0), .2, key + "lamp", .06, .9); k.icicles((.3, H + .16, 0), (.9, H + .24, 0), .16, key + "arm", .08, .8)


def _service_post(k, x, y, z, yaw=0.0, key=""):
    """Power and water post for boats: sockets under flaps, a tap, a hose on its hook and a small light. Its front faces +Z."""
    d = k.detail; shell, dark = (.66, .69, .70), (.12, .17, .24)
    with k.at((x, y, z), yaw=yaw):
        k.box((0, .04, 0), (.46, .08, .40), "concrete", CONC, .4)
        if d == 2:
            k.box((0, .62, 0), (.32, 1.1, .24), "moulded", shell, .3); return
        o = [(-.13, .08), (.13, .08), (.13, 1.08), (-.05, 1.24), (-.13, 1.24)]
        with k.at(yaw=-90):
            k.prism(o, -.17, .17, "painted-steel", shell, .35)
        k.box((0, 1.27, .02), (.38, .05, .34), "painted-steel", dark, .4)
        if d:
            return
        for i, (u, v, t) in enumerate(((-.075, .86, BLUE), (.075, .86, BLUE), (-.075, .68, (.60, .12, .09)))):
            k.box((u, v, .137), (.115, .13, .03), "moulded", (.30, .31, .32), .3); k.cylinder((u, v - .01, .15), (u, v - .03, .195), .042, "moulded", t, .3, 12)
        k.box((.075, .70, .135), (.10, .15, .012), "glass", (.05, .06, .07), 0); k.box((0, 1.09, .135), (.24, .06, .012), "glass", (.80, .72, .55), .7)
        k.pipe([(.0, .42, .12), (.0, .42, .22), (.0, .36, .24)], .016, "metal", (.62, .52, .30), .4, 7); _torus(k, (0, .47, .17), (0, 1, 0), .035, .007, RED, .4, sides=(10,))
        for i in range(4):                                             # hose on the hook, with a tail on the ground
            _torus(k, (.215 + .012 * (i % 2), .60 - .012 * i, 0), (1, 0, 0), .19 + .012 * i, .013, (.16, .34, .22), .4, sides=(16,))
        _hawser(k, [(.22, .40, .05), (.24, .14, .10), (.30, .05, .22), (.42, .02, .36), (.36, .02, .60)], .013, (.16, .34, .22))
        k.icicles((-.17, 1.245, .19), (.17, 1.245, .19), .14, key + "post", .05, .8); k.icicles((0, .35, .235), (.02, .35, .235), .3, key + "tap", .02, 1)


def _wheel_bin(k, x, y, z, yaw=0.0, tint=(.13, .22, .17), key=""):
    """Two-wheeled waste bin; its front faces +Z."""
    d = k.detail; ring = lambda w, a, b, h: [(-w, h, b), (w, h, b), (w, h, -a), (-w, h, -a)]
    with k.at((x, y, z), yaw=yaw):
        g = np.array([ring(.22, .22, .20, .06), ring(.27, .30, .28, .92), ring(.29, .33, .31, .92), ring(.29, .33, .31, .97)][:4 if d == 0 else 2], float)
        k.grid(g, "moulded", tint, .4, 20, close=True); k.poly(g[0][::-1], "moulded", tint, .4)
        with k.at((0, .97 if d == 0 else .92, -.33), pitch=k.rand(key + "lid", -2, -9)):
            k.prism([(-.30, 0), (.30, 0), (.27, .07), (-.27, .07)] if d == 0 else [(-.29, 0), (.29, 0), (.29, .06), (-.29, .06)], 0, .67, "moulded", [c * 1.1 for c in tint], .4)
        if d == 0:
            for s in (-1, 1):
                _torus(k, (s * .25, .10, -.27), (1, 0, 0), .075, .026, BLACK, .5, True, sides=(14,)); k.cylinder((s * .235, .1, -.27), (s * .265, .1, -.27), .06, "moulded", (.4, .4, .4), .3, 10)
            k.pipe([(-.22, .93, -.34), (-.22, .95, -.42), (.22, .95, -.42), (.22, .93, -.34)], .017, "moulded", tint, .4, 6)


def _wrapped(k, x, y, z, yaw=0.0, size=(1.16, .95, .78), key="", tint=(.66, .70, .73)):
    """Pallet load under stretched film and two straps."""
    w, h, dd = size
    with k.at((x, y, z), yaw=yaw):
        _pallet(k, (0, 0, 0), 0, key)
        g = [(-dd / 2 * 1.0, 0, 0, w / 2 * .985, h / 2 * .97), (-dd / 2 * .94, 0, 0, w / 2, h / 2), (0, 0, 0, w / 2 * .985, h / 2 * 1.01), (dd / 2 * .94, 0, 0, w / 2, h / 2),
             (dd / 2, 0, 0, w / 2 * .985, h / 2 * .97)]
        with k.at((0, .144 + h / 2, 0)):
            _loft(k, g if k.detail == 0 else g[::4], "moulded", tint, .3, _lod(k, 28, 8, 4), 9, 40, (key + "film", .016, .35) if k.detail == 0 else None)
            for u in (-.3, .3) if k.detail == 0 else ():
                k.pipe([(u, a * (h / 2 + .012), b * (dd / 2 + .012)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .012, "moulded", (.09, .20, .36), .3, 4, closed=True)


def _forklift(k, x, y, z, yaw=0.0, key="fork"):
    """Yellow counterbalance truck of 2.5 t with its forks on the ground; the forks point to local -Z."""
    d = k.detail; steel = "painted-steel"; yellow, dark, grey = (.80, .52, .08), (.13, .13, .14), (.42, .43, .44)
    with k.at((x, y, z), yaw=yaw):
        if d == 2:
            k.box((0, .62, .35), (1.1, .9, 1.9), steel, yellow, .35); k.box((0, 2.08, .25), (1.0, .08, 1.2), steel, dark, .3); k.box((0, 1.1, -.72), (.8, 2.1, .12), steel, dark, .4)
            return
        tail = [(-.35, 0, .64, .54, .34), (.55, 0, .68, .55, .38), (1.05, 0, .66, .54, .37), (1.28, 0, .62, .46, .30)]                  # frame and counterweight
        _loft(k, tail if d == 0 else tail[::3], steel, yellow, .4, _lod(k, 20, 8), 6, 30)
        k.box((0, .42, -.42), (1.0, .34, .5), steel, dark, .5); k.box((0, .74, -.45), (.92, .32, .10), steel, yellow, .4)                # floor and dash
        for s in (-1, 1):
            for zz, r in ((-.52, .34), (.88, .27)):
                _torus(k, (s * .47, r, zz), (1, 0, 0), r - .10, .10, (.10, .10, .105), .6, True, sides=(18, 8)); k.cylinder((s * .40, r, zz), (s * .54, r, zz), r * .52, steel, grey, .4, _lod(k, 14, 6))
            k.beam((s * .43, .98, 1.00), (s * .43, 2.08, .62), .07, .06, steel, dark, .35); k.beam((s * .43, .85, -.44), (s * .43, 2.08, -.18), .06, .06, steel, dark, .35)
            k.box((s * .30, 1.12, -.74), (.07, 2.10, .13), steel, dark, .5)                                                            # mast
            k.box((s * .27, .035, -1.42), (.12, .045, 1.12), steel, (.30, .29, .28), .6); k.box((s * .27, .30, -.89), (.12, .56, .05), steel, (.30, .29, .28), .6)
        k.box((0, 2.11, .22), (.98, .06, .98), steel, dark, .35)
        k.box((0, 1.04, .52), (.50, .12, .48), "moulded", dark, .4); k.box((0, 1.30, .78), (.48, .46, .10), "moulded", dark, .4)
        for yy in (.32, .52):
            k.box((0, yy, -.85), (.98, .07, .05), steel, dark, .5)
        if d == 0:
            for i in range(6):
                k.box((0, 2.155, -.18 + i * .16), (.86, .035, .05), steel, dark, .35)
            for i in range(9):
                k.box((-.44 + i * .11, .98, -.86), (.025, .86, .025), steel, dark, .4)
            k.box((0, 1.41, -.86), (.94, .03, .03), steel, dark, .4); k.box((0, 2.14, -.74), (.66, .07, .12), steel, dark, .4); k.box((0, 1.05, -.70), (.12, 1.8, .10), steel, (.32, .32, .33), .4)
            for u in (-.12, .12):
                _chain(k, (u, 2.05, -.80), (u, .60, -.83), 0, .008, .06, (.2, .18, .16))
            k.pipe([(0, .88, -.38), (0, 1.18, -.12)], .03, "moulded", dark, .3, 8); _torus(k, (0, 1.20, -.10), (0, .87, .5), .17, .016, dark, .3, sides=(18,))
            k.lathe([(0, 0), (.06, 0), (.055, .10), (.03, .13), (0, .135)], "glass", (.85, .42, .05), .25, 10, (.3, 2.14, .55))
            for s in (-1, 1):
                k.cylinder((s * .40, 1.94, -.26), (s * .40, 1.94, -.33), .07, "moulded", dark, .3, 12); k.cylinder((s * .40, 1.94, -.325), (s * .40, 1.94, -.337), .058, "glass", (.8, .8, .76), .1, 12)
                k.box((s * .34, .86, 1.235), (.13, .07, .03), "glass", (.45, .05, .04), .1)
            for i in range(6):                                         # warning stripes on the counterweight
                k.poly([(-.42 + i * .15, .40, 1.293), (-.34 + i * .15, .40, 1.293), (-.26 + i * .15, .54, 1.293), (-.34 + i * .15, .54, 1.293)], "moulded", BLACK, .4)
            k.icicles((-.45, 2.075, -.27), (.45, 2.075, -.27), .16, key + "g", .07, .7)


def _life_ring(k, x, y, z, yaw=0.0, board=True):
    """Ring on a board that faces +Z, with its throwing line."""
    with k.at((x, y, z), yaw=yaw):
        if board:
            k.box((0, 0, .02), (.72, .92, .04), "painted-boards", (.70, .16, .09), .35)
        if k.detail == 2:
            return
        if k.detail == 0:
            for i in range(8):
                a = np.linspace(i, i + 1, 4) * np.pi / 4
                k.pipe([(.25 * np.cos(q), .25 * np.sin(q), .10) for q in a], .058, "moulded", (.80, .22, .08) if i % 2 else (.86, .86, .83), .35, 8)
            _hawser(k, [(.31 * np.cos(a), .31 * np.sin(a) - .02 * (i % 2), .10) for i, a in enumerate(np.linspace(0, 6.28, 13))], .008, (.80, .74, .56))
            for j in range(3):
                _torus(k, (.03, -.02 - .02 * j, .11 + .02 * j), (0, .2, 1), .10 + .008 * j, .010, (.80, .74, .56), .4, sides=(12,))
            if board:
                k.box((0, .47, .10), (.80, .03, .22), "painted-boards", (.70, .16, .09), .35); k.icicles((-.38, .455, .19), (.38, .455, .19), .13, f"ring{x}", .07, .8)
        else:
            _torus(k, (0, 0, .10), (0, 0, 1), .25, .058, (.83, .5, .4), .35, sides=(12, 10))


# ---- new parts -----------------------------------------------------------------------------------------------------
QUAY, BED = 1.8, -7.0                                                   # deck height and foot of the harbour walls


def quay_wall(k):
    """20 m of sheet-pile quay with a concrete head beam and a paved strip of 6 m. Tiles along X: whatever crosses x = +-10 is equal there.

    The water side is z = -3; the land behind joins at z = 3 at deck height.
    """
    d = k.detail; H, Y, F = 10.0, QUAY, 3.0; ladder = 5.2; u_ladder = -ladder; steel = "painted-steel"
    # sheet piles in the frame of the wall: +Z is the water, u = -x
    P = 1.25; wave = np.array([(0, 0), (.34, 0), (.50, 1), (.84, 1), (1.0, 0)]) * (P, -.36)
    profile = lambda u: np.interp(np.mod(u + H, P), wave[:, 0], wave[:, 1], period=P) - .14
    us = np.concatenate([-H + i * P + wave[:4, 0] for i in range(16)] + [[H]]) if d < 2 else np.array([-H, H])
    us = us[(np.abs(us - u_ladder) > .47) | (d == 2)]; us = np.unique(np.concatenate([us, [u_ladder - .46, u_ladder + .46]])) if d < 2 else us
    ys = np.array([BED, -1.5, -.6, -.2, .1, .4, .7, 1.0, 1.32]) if d == 0 else np.array([BED, -.3, .5, 1.32]) if d == 1 else np.array([BED, Y])
    sites = [(-7.4, .92, .9), (-1.0, .92, .7), (3.1, .92, .9), (7.9, .92, .8)]                                                 # drains
    rods = [(-H + P * (i + .5) - .30, .98) for i in range(1, 16, 2)]
    with k.at((0, 0, -F), yaw=180):
        if d < 2:
            pts = np.stack(np.broadcast_arrays(us, ys[:, None], profile(us)), -1); first = len(k.chunks)
            for a, b in ((-np.inf, u_ladder), (u_ladder, np.inf)):
                part = pts[:, (us > a) & (us < b)]; k.grid(part, steel, (.30, .225, .18), .62, 25)
            for i in range(first, len(k.chunks)):                      # bleached above, dark and pitted where it is wet
                c = list(k.chunks[i]); y = c[0][:, 1]; c[3] = c[3].copy(); c[3][:, 3] = .52 + .30 * smoothstep(1.2, .1, y); k.chunks[i] = tuple(c)
            if d == 0:
                for i in range(16):                                    # interlocks
                    for q in (.42, .92):
                        u = -H + (i + q) * P
                        if abs(u - u_ladder) > .5 and u < H:
                            k.pipe([(u, -.9, profile(np.array(u)) + .012), (u, 1.32, profile(np.array(u)) + .012)], .028, steel, (.25, .18, .15), .8, 4, caps=False)
                for a, b in ((-H, u_ladder - .46), (u_ladder + .46, H)):                                                      # waling
                    k.box(((a + b) / 2, .98, -.125), (b - a, .22, .06), steel, (.24, .18, .15), .8, cell=1.6)
                for u, v in rods:
                    if abs(u - u_ladder) > .7 and min(abs(u - x) for x, _, _ in sites) > .3:
                        with k.at((0, 0, -.10)):
                            _rod_plate(k, u, v)
            _collar(k, H, "quay", profile, [(u_ladder, .48)], us)
            for i, (u, v, _) in enumerate(sites):
                _drain(k, u, v, .12, f"qd{i}")
            for i, u in enumerate((-8.6, -3.1, 1.6, 6.4)):
                if i % 2 == 0:
                    _panel_fender(k, u, -.35, 1.35, 1.05, f"qp{i}")
                else:
                    _great_tyre(k, u, .62, 0, .62, 1.52, f"qt{i}")
            _wall_ladder(k, u_ladder, -1.7, Y, key="ql")
        else:
            k.panel((-H, BED, 0), (H, BED, 0), (-H, Y - .5, 0), steel, (.27, .21, .17), .7)
        _cope(k, ((-H, u_ladder - .345), (u_ladder + .345, H)) if d < 2 else ((-H, H),), Y, .5, .5, "qc")
    # paving
    def depth(x, z):
        e = _ends(x, H, 2.0); n = lambda sx, sz, s: fbm(x / sx, z / sz, 500 + s, 4) * e
        lane = smoothstep(1.35, .95, np.abs(z - .95 - .18 * n(3, 3, 1)))                                            # the strip is ploughed along the quay
        h = .055 + .05 * n(1.6, 1.1, 2) - .085 * lane + .24 * _bump(z, -1.62, .42) * (1 + .9 * n(1.9, 1.5, 3)) + .17 * _bump(z, 2.72, .42) * (1 + .9 * n(1.6, 1.2, 4))
        for c in (.28, 1.62):                                                                                            # wheel tracks
            h = h - .10 * _bump(z, c + .10 * n(4, 9, 5), .17) + .025 * _bump(np.abs(z - c), .30, .09) * (1 + n(.5, .3, 6))
        h = h - .13 * smoothstep(.5, .25, np.abs(x - ladder)) * smoothstep(-3.2, -1.6, z) * smoothstep(1.2, -.6, z)    # trodden way to the ladder
        return _cleared(h, x, z, [(ladder, -2.6, .55), (-7.2, -2.2, .45), (0, -2.2, .45), (7.6, -2.2, .40), (-3.4, -1.7, .5)])
    zf, zs = -F + .5, _lines(-F + .5, F, _lod(k, .12, .42, 1.1)); xs = _lines(-H, H, _lod(k, .25, 1.0, 2.5), (ladder - .36, ladder + .36))
    joints = _lod(k, [-5.0, 0.0, 5.0], [], []); xs = np.unique(np.concatenate([xs] + [[j - .05, j - .012, j + .012, j + .05] for j in joints]))
    near = lambda x: np.min([np.abs(x - j) for j in joints], axis=0) if joints else 9 + 0 * x

    def paving(u, v):
        h = depth(u, -v); wet = smoothstep(-.02, -.08, h); t = .70 + .10 * fbm(u / 4, -v / 4, 520, 3) * _ends(u, H) + .04 * np.sin(np.floor(u / 5) * 2.1) * _ends(u, H, .01)
        return (t * (1 - .42 * wet) * (1 - .6 * (near(u) < .02)))[..., None] * np.array([1, .985, .95])
    _sheet(k, (0, Y, 0), (1, 0, 0), (0, 0, -1), xs, np.sort(-zs), "concrete", paving, .4, lambda u, v: -.03 * (near(u) < .02),
           lambda u, v: _lying(depth(u, -v)), (lambda u, v: np.minimum.reduce([depth(u + a, -v + b) for a in (-.15, .15) for b in (-.07, .07)]) < .05) if d < 2 else None)
    k.panel((-H, Y, -F + .5), (H, Y, -F + .5), (-H, Y, -F), "concrete", (.72, .71, .68), .4, holes=[(H + ladder - .36, 0, H + ladder + .36, .5)] if d < 2 else (), cell=_lod(k, .5, 2, 9))
    if d < 2:
        k.panel((ladder - .36, Y, -F + .5), (ladder + .36, Y, -F + .5), (ladder - .36, Y, -F + .34), "concrete", (.72, .71, .68), .4)
        _snowfield(k, xs, zs, Y, depth)
        for s in (-1, 1):                                              # close the snow at the open ends
            x = np.full(len(zs), s * H); top = np.stack([x, Y + np.maximum(depth(x, zs), 0), zs], 1); foot = np.stack([x, 0 * x + Y - .01, zs], 1)
            k.grid(np.array([foot, top])[:, ::-1 if s > 0 else 1], "snow", (.93, .95, .98), .1)
        h = np.maximum(depth(xs, 0 * xs + F), 0); k.grid(np.array([[(x, Y - .01, F) for x in xs], [(x, Y + a, F) for x, a in zip(xs, h)]]), "snow", (.93, .95, .98), .1)
        _clods(k, depth, Y, 120, (-9.4, -2.3, 9.4, 2.95), "qclod")
        for i, (x, z, rx, rz) in enumerate(((-6.1, 1.05, .8, .26), (1.7, .95, .6, .22), (4.1, .30, .9, .14), (-1.9, 1.62, .7, .13))):
            _puddle(k, x, z, Y, rx, rz, f"qpu{i}")
        with _settled(k, lambda x, z: _lying(depth(x, z))):
            _drain_grating(k, 0, Y, -.78, 2 * H, .22, yaw=90, closed_ends=False)
    k.panel((-H, BED, F), (H, BED, F), (-H, Y, F), "concrete", (.5, .49, .47), .5)
    for s in (-1, 1):                                                  # section through the fill, seen only where a row ends
        q = [(-F + .14, BED), (F, BED), (F, Y), (-F, Y), (-F, Y - .48), (-F + .14, Y - .48)]
        with k.at((s * H, 0, 0), yaw=90 * s):
            k.poly([(-z * s, y, 0) for z, y in q][::-1 if s > 0 else 1], "concrete", (.52, .50, .47), .5)
    # kerb, bollards and what is left on the quay
    cuts = (-H, ladder - .62, ladder + .62, H)
    _quay_kerb(k, (-H, Y, -F + .17), (ladder - 1.62 if d < 2 else H, Y, -F + .17))
    if d < 2:
        _quay_kerb(k, (ladder - 1.6, Y, -F + .17), (cuts[1], Y, -F + .17), True); _quay_kerb(k, (cuts[2], Y, -F + .17), (ladder + 1.6, Y, -F + .17), True)
        _quay_kerb(k, (ladder + 1.62, Y, -F + .17), (H, Y, -F + .17))
    for i, x in enumerate((-7.2, 0, 7.6)):
        _bollard(k, x, Y, -2.2, (.60, .46, .12) if i == 1 else (.13, .13, .14), 1.15, (3, 0, 3)[i], f"qb{i}")
    b = Y + .24                                                       # a line made fast on the bollard, over the kerb and down into the water
    _hawser(k, [(-7.36, b, -2.12), (-7.30, b, -2.36), (-6.9, Y + .245, -2.86), (-6.55, 1.62, -3.10), (-6.3, .8, -3.16), (-6.15, .1, -3.24), (-6.0, -.9, -3.5)])
    _hawser(k, [(7.44, b, -2.12), (7.50, b - .02, -2.38), (7.1, Y + .245, -2.84), (6.6, 1.55, -3.12), (5.9 + .35, .95, -3.17), (5.9 + .1, .3, -3.24), (5.9, -.9, -3.5)])
    if d < 2:
        _coil(k, (-6.35, Y, -1.75), .34, 8, .025, ROPE, "qcoil"); _service_post(k, -3.4, Y, -1.75, 0, "qpost")


def _truss(k, a, b, w, h, bays, tint=GALV, side=(0, 0, 1), chord=.026, lace=.012):
    """Aluminium box truss from a to b, w across `side` and h square to it."""
    a, b, side = (np.array(v, float) for v in (a, b, side)); f = (b - a) / np.linalg.norm(b - a); up = np.cross(side, f)
    if k.detail == 2:
        k.beam(a, b, h * .8, w * .8, "metal", tint, .4, up=side); return
    c = [side * w / 2 * p + up * h / 2 * q for p, q in ((1, 1), (-1, 1), (-1, -1), (1, -1))]; n = _lod(k, bays, max(2, bays // 4)); at = lambda i, q: a + (b - a) * i / n + c[q % 4]
    for q in range(4):
        k.pipe([a + c[q], b + c[q]], chord, "metal", tint, .35, _lod(k, 8, 3))
        for i in range(n):
            k.pipe([at(i, q + (i % 2)), at(i + 1, q + 1 - (i % 2))], lace, "metal", tint, .35, _lod(k, 5, 3), caps=False)
            if k.detail == 0 and i % 4 == 0:
                k.pipe([at(i, q), at(i, q + 1)], lace, "metal", tint, .35, 5, caps=False)
    if k.detail == 0:                                                  # bolted joints every other metre or so
        for i in range(0, n + 1, 5):
            for q in range(4):
                k.cylinder(at(i, q) - f * .05, at(i, q) + f * .05, chord * 1.45, "metal", (.55, .56, .57), .45, 8)


def _checker(k, w, h, nx, ny, key, z=0.0):
    """Chequered fabric panel centred on (0, 0), stretched but not quite flat, printed on both sides."""
    us, vs = np.linspace(-w / 2, w / 2, nx + 1), np.linspace(-h / 2, h / 2, ny + 1)
    sag = lambda u, v: z + .035 * np.sin(u * 2.1 + k.rand(key, 0, 6)) * np.cos(v / h * np.pi) + .012 * np.sin(u * 7 + v * 5)
    for odd, tint in ((0, (.86, .86, .84)), (1, (.045, .045, .05))):
        pick = lambda u, v, o=odd: (np.floor((u + w / 2) * nx / w) + np.floor((v + h / 2) * ny / h)) % 2 == o
        _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), us, vs, "moulded", tint, .3, sag, keep=pick)
        _sheet(k, (0, 0, -.006), (-1, 0, 0), (0, 1, 0), us, vs, "moulded", tint, .3, lambda u, v: -sag(-u, v), keep=lambda u, v, p=pick: p(-u, v))


def race_gantry(k):
    """Start and finish gantry hired in for the day: truss towers on ballast, 14 m clear between them and 6 m clear below."""
    d = k.detail; X, H, T = 7.55, 6.05, .42; steel = "painted-steel"; teal, orange = (.05, .28, .34), (.80, .30, .06)
    for s in (-1, 1):
        k.box((s * X, -.45, 0), (1.5, 1.1, 2.2), "concrete", (.50, .49, .47), .6, cell=_lod(k, .6, 2, 9))                     # levelled bed, sunk in the ground
        if d < 2:
            k.box((s * X, .125, 0), (.95, .03, .95), steel, RUST, .7)
        _truss(k, (s * X, .13, 0), (s * X, H + 1.02, 0), T, T, 24, GALV, chord=.027)
        for z in (-1, 1):                                              # outriggers carry the ballast
            c = (s * X, .40, z * .86)
            k.box(c, (1.15, .58, .58), "concrete", (.70, .69, .66), .45, cell=_lod(k, .4, 2, 9))
            if d == 0:
                k.box((s * X, .73, z * .86), (1.0, .09, .40), "concrete", (.70, .69, .66), .5, cell=.4)
                for u in (-.38, .38):
                    _torus(k, (s * X + u, .80, z * .86), (1, 0, 0), .055, .013, RUST, .7, sides=(10,), surface=steel); k.box((s * X + u, .40, z * .86), (.05, .595, .595), "moulded", (.80, .42, .07), .4)
                for i in range(6):                                     # hazard stripes on the face towards the course
                    with k.at((s * (X - .578), .40, z * .86), yaw=-90 * s):
                        k.poly([(-.27 + i * .09, -.10, 0), (-.225 + i * .09, -.10, 0), (-.165 + i * .09, .10, 0), (-.21 + i * .09, .10, 0)], "moulded", BLACK if i % 2 else YELLOW, .4)
            for u in (-.17, .17) if d < 2 else ():
                k.pipe([(s * X + u, .70, z * 1.08), (s * X + u, 2.35, z * .22)], .021, "metal", GALV, .4, _lod(k, 7, 3))
        # printed sleeves on the towers, laced to the chords
        for yaw in (0, 180) if d < 2 else ():
            with k.at((s * X, 3.55, 0), yaw=yaw):
                _sheet(k, (0, 0, T / 2 + .035), (1, 0, 0), (0, 1, 0), np.linspace(-.30, .30, _lod(k, 7, 2)), np.linspace(-1.35, 1.35, _lod(k, 15, 4)), "moulded",
                       teal, .3, lambda u, v: .010 * np.sin(v * 6) * np.cos(u * 5))
                for y in (-.95, -.05, .85):                            # chevrons that point up to the beam
                    for e in (-1, 1):
                        q = [(0, y + .24), (0, y), (e * .285, y - .20), (e * .285, y + .04)]; k.poly([(a, b, T / 2 + .049) for a, b in (q if e > 0 else q[::-1])], "moulded", orange, .3)
                if d == 0:
                    for y in np.linspace(-1.3, 1.3, 9):
                        for u in (-.30, .30):
                            k.pipe([(u, y, T / 2 + .035), (u * .72, y + .04, T / 2)], .006, "moulded", (.8, .8, .78), .3, 4, caps=False)
        if d == 0:                                                     # pallet of cable, power box and generator lead at the foot
            k.box((s * (X + .02), 1.35, -.29), (.34, .46, .16), "moulded", (.62, .63, .62), .3); k.box((s * (X + .02), 1.35, -.375), (.28, .38, .012), "moulded", (.72, .73, .72), .3)
            k.pipe(_curve([(s * X, 1.12, -.30), (s * (X + .02), .7, -.36), (s * (X + .5), .16, -.32), (s * (X + .68), .14, .2), (s * (X + .66), .14, .55)], 4), .017, "moulded", BLACK, .4, 6)
            k.pipe([(s * (X - .16), 1.58, -.24), (s * (X - .16), H + .3, -.24)], .016, "moulded", BLACK, .3, 5)
            for y in np.linspace(1.9, H, 9):
                k.box((s * (X - .16), y, -.24), (.05, .02, .05), "moulded", (.75, .75, .73), .3)
    # beam: truss, chequered panels on both faces with the word between them
    y0 = H + .30; _truss(k, (-X - .35, y0 + .36, 0), (X + .35, y0 + .36, 0), .50, .62, 44, GALV, chord=.027)
    for yaw, word in ((180, "START"), (0, "FINISH")):
        with k.at((0, y0 + .36, 0), yaw=yaw), k.at((0, 0, .32)):
            for s in (-1, 1):
                with k.at((s * 4.70, 0, 0)):
                    _checker(k, 5.0, .92, _lod(k, 22, 22, 6), _lod(k, 4, 4, 2), f"{word}{s}")
            _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), np.linspace(-2.18, 2.18, _lod(k, 31, 4, 2)), np.linspace(-.46, .46, _lod(k, 9, 2, 2)), "moulded", teal, .25, lambda u, v: .02 * np.sin(u * 2) * np.cos(v * 3))
            if d < 2:
                w = (len(word) * 2.9 - .9) * .56 / 4; _letters(k, word, -w / 2, -.28, .56, (.88, .88, .86), .03, .2)
                for v in (-.49, .49):                                  # aluminium edge
                    k.box((0, v, -.005), (14.5, .035, .045), "metal", GALV, .35, cell=2.4)
        if d == 0:                                                     # lamps on short arms light the panels from above
            for x in (-6.2, -3.7, -1.3, 1.3, 3.7, 6.2):
                with k.at((x, y0 + .74, 0), yaw=yaw):
                    k.pipe([(0, 0, .25), (0, .42, .44), (0, .60, .80)], .016, "metal", BLACK, .3, 6)
                    with k.at((0, .58, .85), pitch=140):
                        k.box((0, 0, 0), (.30, .20, .07), "moulded", (.10, .10, .11), .3); k.box((0, 0, .037), (.26, .16, .008), "glass", (.88, .86, .80), .9)
                        for i in range(5):
                            k.box((-.10 + i * .05, 0, -.045), (.012, .18, .03), "moulded", (.10, .10, .11), .3)
            k.icicles((-7.1, y0 - .13, .30), (7.1, y0 - .13, .30), .30, f"gan{yaw}", .13, .6)
    if d < 2:                                                          # start lights and two horns under the beam, still above 6 m
        for x, t in ((-.42, (.75, .04, .03)), (0, (.80, .42, .03)), (.42, (.03, .55, .14))):
            k.box((x, H + .10, 0), (.36, .20, .42), "moulded", BLACK, .3)
            for z in (-1, 1):                                          # coloured lenses in deep hoods; the red one is lit
                c = np.array([x, H + .10, z * .21]); k.cylinder(c, c + (0, 0, z * .012), .078, "glass" if x < 0 else "moulded", t, .9 if x < 0 else .1, _lod(k, 16, 6))
                if d == 0:
                    a = np.linspace(-.5, np.pi + .5, 11); k.grid(np.array([[(c[0] + .088 * np.cos(q), c[1] + .088 * np.sin(q), c[2] + z * e) for q in a] for e in (0, .12)]), "moulded", BLACK, .4, both=True)
        for s in (-1, 1) if d == 0 else ():
            for z in (-1, 1):
                k.lathe([(.05, 0), (.06, .16), (.10, .26), (.17, .34), (.16, .345), (.05, .2), (0, .2)], "moulded", (.70, .71, .70), .3, 14, (s * 5.9, H + 1.10, z * .1), (-s * .35, -.25, z))
            k.box((s * 5.9, H + 1.05, 0), (.12, .12, .3), "metal", GALV, .4)
    b = H + 1.0                                                        # cable along the top chord, and guys to the outer ballast
    if d == 0:
        for i in range(12):
            k.rope((-7.2 + i * 1.2, b + .04, .20), (-6.0 + i * 1.2, b + .04, .20), .035, .014, "moulded", BLACK, .3, 5, 5)
    for s in (-1, 1):
        for z in (-1, 1):
            e = (s * (X + 1.85), .30, z * 2.1); k.pipe([(s * X, H + .9, z * .2), e], _lod(k, .007, .010, .016), "metal", (.45, .46, .47), .4, _lod(k, 4, 3, 3), caps=False)
            k.box((e[0], -.30, e[2]), (.62, 1.16, .62), "concrete", (.66, .65, .62), .5, cell=_lod(k, .35, 2, 9))
            if d == 0:
                p = np.array([s * X, H + .9, z * .2]); q = np.array(e); k.cylinder(q + (p - q) * .012, q + (p - q) * .06, .022, "metal", GALV, .5, 7); k.cylinder(q + (p - q) * .08, q + (p - q) * .30, .022, "moulded", (.80, .30, .06), .3, 7)
                _torus(k, (e[0], .30, e[2]), (0, 0, 1), .05, .012, RUST, .7, sides=(10,), surface=steel)
        _drift(k, [(s * (X + .85), .0, -1.3), (s * (X + .95), 0, .1), (s * (X + .8), 0, 1.35)], .8, .26, f"gb{s}"); _drift(k, [(s * (X - .72), .0, 1.2), (s * (X - .3), 0, 1.4), (s * (X + .7), 0, 1.35)], .6, .20, f"gc{s}")


def pontoon(k):
    """Floating pontoon, 12 m along Z and 2.6 m wide with its deck at 0.72 m, and a gangway up to a landing at 1.8 m at +Z."""
    d = k.detail; Y, X, Z = .72, 1.3, 6.0; plank = (.74, .69, .61); steel = "painted-steel"
    for i in range(4 if d < 2 else 1):                                 # concrete floats with gaps where water shows
        z, l = ((-4.5 + 3 * i, 2.55) if d < 2 else (0, 11.7)); k.box((0, -.29, z), (2.36, 1.50, l), "concrete", (.62, .61, .58), .5, cell=_lod(k, .7, 3, 9))
    for s in (-1, 1):
        k.box((s * (X - .05), Y - .16, 0), (.10, .20, 2 * Z), "metal", GALV, .45, cell=_lod(k, 1.2, 4, 9))
        k.box((s * (X + .02), Y - .10, 0), (.06, .13, 2 * Z - .05), "timber", (.66, .58, .48), .45, along="z") if d < 2 else None
    for s in (-1, 1):
        k.box((0, Y - .16, s * (Z - .05)), (2 * X, .20, .10), "metal", GALV, .45)
    def depth(x, z):
        n = lambda sx, sz, i: fbm(x / sx, z / sz, 900 + i, 4); q = np.abs(x + .22 * n(9, 2.2, 1))
        h = .035 + .05 * n(.9, 1.3, 2) + .02 * n(.3, .3, 3) - .10 * smoothstep(.62, .30, q) * smoothstep(-5.6, -4.4, z) + .09 * _bump(np.abs(x), .92, .22) * (1 + 1.2 * n(.9, 1.6, 4)) + .10 * _bump(z, -5.45, .3)
        rim = np.maximum(np.abs(x) - X + .02 * n(.4, .4, 5), np.abs(z) - Z + .03 * n(.4, .4, 6)); h = h * smoothstep(-.03, -.24, rim) - .10 * smoothstep(-.17, -.05, rim)     # it has slipped off along the edges
        return _cleared(h, x, z, [(0, 5.1, .75)] + [(s * 1.05, c, .2) for s in (-1, 1) for c in (-5.2, -1.8, 1.8, 5.2)])
    with _settled(k, lambda x, z: _lying(depth(x, z) + .012), (lambda x, z: 1 - .2 * smoothstep(-.02, -.07, depth(x, z))) if d == 0 else None):
        n = _lod(k, 82, 0, 0); p = 2 * Z / 82
        for i in range(n):
            fresh = i in (23, 24, 60); g = k.rand(f"p{i}", .84, 1.08)
            k.box((0, Y - .03 + k.rand(f"h{i}", -.004, .004), -Z + (i + .5) * p), (2 * X - .06 + k.rand(f"w{i}", -.02, .03), .045, p - .012), "timber", tuple(c * g for c in ((.96, .82, .60) if fresh else plank)),
                  .25 if fresh else .5, along="x", cell=.45)
        if d:
            k.box((0, Y - .03, 0), (2 * X - .06, .045, 2 * Z), "timber", plank, .5, along="x", cell=_lod(k, 1, .8, 2.2))
    _snowfield(k, _lines(-1.25, 1.25, _lod(k, .11, .4)), _lines(-5.95, 5.95, _lod(k, .16, .8)), Y - .006, depth)
    F = 5.775                                                          # waterline: weed and a skin of ice on the floats, whose ends stand back from the frame
    for s in (-1, 1):
        with k.at((s * 1.18, 0, 0), yaw=90 * s):
            _collar(k, F, f"pc{s}", None, [(q, .24) for q in (-3, 0, 3)], reach=.45, corner=.03)
        with k.at((0, 0, s * F), yaw=0 if s > 0 else 180):
            _collar(k, 1.18, f"pe{s}", reach=.45, corner=.03)
        k.icicles((s * (X + .05), Y - .17, -Z + .1), (s * (X + .05), Y - .17, Z - .1), .22, f"pi{s}", .13, .6)
    for s in (-1, 1):                                                  # cleats and small fenders
        for i, z in enumerate((-5.2, -1.8, 1.8, 5.2)):
            _cleat(k, s * 1.05, Y, z)
            with k.using(snow=.5):
                if d < 2:
                    y = -.02 + k.rand(f"f{s}{i}", -.05, .05); zz = z + .75
                    k.lathe([(0, 0), (.05, .01), (.10, .07), (.11, .16), (.11, .44), (.10, .53), (.05, .59), (.04, .66), (0, .66)] if d == 0 else [(0, 0), (.11, .1), (.11, .5), (0, .66)], "moulded",
                            (.80, .80, .77) if (i + (s > 0)) % 3 else (.12, .22, .42), .45, _lod(k, 14, 5), (s * (X + .165), y, zz))
                    k.pipe(_curve([(s * (X + .165), y + .64, zz), (s * (X + .08), Y + .02, zz - .05), (s * 1.10, Y + .06, zz - .5), (s * 1.05, Y + .08, z + .1)], _lod(k, 4, 1)), .010, "moulded", (.82, .80, .74), .4, _lod(k, 5, 3), caps=False)
    y = Y + .10                                                       # a line coiled down flat, another over the side into the water
    _hawser(k, [(-1.05, y, -5.12), (-1.05, y, -5.3), (-1.25, Y + .03, -5.0), (-1.42, .30, -4.7), (-1.52, -.1, -4.4), (-1.6, -.8, -4.0)], .014)
    if d < 2:
        _coil(k, (.75, Y, -4.55), .24, 6, .014, (.20, .36, .42), "pco"); _service_post(k, -.98, Y, .15, 90, "ppost")
    for s, z in ((1, -4.3), (1, 3.4), (-1, 3.9)):                      # guide piles in roller frames
        x = s * (X + .24); k.lathe([(.15, -6.0), (.15, 2.45), (.17, 2.46), (0, 2.68)] if d == 0 else [(.15, -6), (.15, 2.45), (0, 2.65)], steel, (.27, .22, .19), .6, _lod(k, 16, 6, 4), (x, 0, z))
        _ringed(k, x, z, .15, f"pp{s}{z}", .22)
        if d < 2:
            for e in (-1, 1):
                k.box((x - s * .02, Y - .12, z + e * .23), (.44, .10, .07), "metal", GALV, .5); k.cylinder((x - .16, Y - .10, z + e * .185), (x + .16, Y - .10, z + e * .185), .04, "moulded", BLACK, .4, _lod(k, 8, 3))
            k.box((x + s * .21, Y - .12, z), (.07, .10, .53), "metal", GALV, .5)
    # gangway: hinged on the landing, rolling on the pontoon
    a, b = np.array([0, Y + .16, 4.75]), np.array([0, 1.83, 10.2]); L = np.linalg.norm(b - a)
    with k.at(a, pitch=-np.degrees(np.arctan2(b[1] - a[1], b[2] - a[2]))):
        W = .56
        for s in (-1, 1):
            k.box((s * W, .0, L / 2), (.06, .16, L), "metal", GALV, .4, cell=_lod(k, 1.2, 4, 9))
            k.pipe([(s * W, 1.02, .05), (s * W, 1.02, L - .05)], _lod(k, .024, .026, .03), "metal", GALV, .35, _lod(k, 8, 3, 3))
            n = _lod(k, 7, 3, 0)
            for i in range(n + 1 if n else 0):
                z = .05 + (L - .1) * i / n; k.pipe([(s * W, .06, z), (s * W, 1.02, z)], .02, "metal", GALV, .35, _lod(k, 6, 3), caps=False)
                if i < n:
                    z1 = .05 + (L - .1) * (i + 1) / n; k.pipe([(s * W, .10 if i % 2 else 1.0, z), (s * W, 1.0 if i % 2 else .10, z1)], .014, "metal", GALV, .35, _lod(k, 5, 3), caps=False)
            k.pipe([(s * W, .52, .05), (s * W, .52, L - .05)], .012, "metal", GALV, .35, 5, caps=False) if d == 0 else None
            k.icicles((s * W, -.08, .3), (s * W, -.08, L - .3), .26, f"gg{s}", .12, .6)
            if d == 0:
                _torus(k, (s * .46, -.06, .06), (1, 0, 0), .065, .03, BLACK, .5, True, sides=(14,))
        with _settled(k, lambda x, z: .30 + .75 * smoothstep(.12, .42, np.abs(x + .1 * np.sin(z * 2)))):
            k.box((0, .055, L / 2), (2 * W - .06, .03, L - .06), "metal", (.42, .42, .41), .5, cell=_lod(k, .18, 1, 9))
        for i in range(_lod(k, 17, 0)):                                # treads
            k.box((0, .078, .25 + i * (L - .5) / 16), (2 * W - .10, .022, .035), "timber", (.62, .54, .44), .5, along="x")
    k.box((0, -.62, 10.95), (2.0, 4.84, 1.3), "concrete", (.72, .71, .68), .45, cell=_lod(k, .6, 3, 9))
    if d < 2:
        k.box((0, 1.79, 10.27), (1.30, .07, .10), "metal", GALV, .5)
        for s in (-1, 1):
            k.rail([(s * .92, 1.8, 10.4), (s * .92, 1.8, 11.5)], 1.0, .55, "metal", GALV, .4, radius=.022)
        with k.at((0, 0, 10.30), yaw=180):
            _collar(k, 1.0, "plan")


def _cleat(k, x, y, z, s=1.0):
    if k.detail == 2:
        return
    k.box((x, y + .012, z), (.09 * s, .024, .22 * s), "metal", GALV, .45)
    for q in (-.05, .05):
        k.cylinder((x, y + .02, z + q * s), (x, y + .07, z + q * s), .020 * s, "metal", GALV, .45, _lod(k, 8, 4))
    k.pipe([(x, y + .068, z - .17 * s), (x, y + .078, z - .07 * s), (x, y + .078, z + .07 * s), (x, y + .068, z + .17 * s)], .020 * s, "metal", GALV, .45, _lod(k, 8, 4))


def harbour_light(k):
    """Pier-head light, 6 m: a banded steel column on a concrete drum with gallery, red lantern, ladder, solar panel and battery box."""
    d = k.detail; steel = "painted-steel"; red, white = (.58, .10, .06), (.80, .80, .77); n = _lod(k, 28, 10, 6); H = 4.35
    k.lathe([(1.05, -2.6), (1.05, .30), (.98, .38), (0, .40)] if d < 2 else [(1.05, -2.6), (1.0, .38), (0, .4)], "concrete", CONC, .45, n)
    bands = [.40, 1.55, 2.95, H]; r = lambda y: .46 - .035 * (y - .4)
    for i, (a, b) in enumerate(zip(bands, bands[1:])):
        k.lathe([(r(a), a), (r((a + b) / 2), (a + b) / 2), (r(b), b)] if d == 0 else [(r(a), a), (r(b), b)], steel, (red, white, red)[i], .42, n)
    if d < 2:
        k.lathe([(.46, .40), (.64, .40), (.64, .45), (.47, .47)], steel, red, .6, n)
    k.lathe([(.32, H - .28), (.80, H - .02), (.84, H - .02), (.84, H + .05), (0, H + .06)] if d < 2 else [(.3, H - .2), (.84, H), (0, H + .05)], steel, white, .4, n)
    ring = [(.79 * np.sin(a), H + .05, .79 * np.cos(a)) for a in np.arange(12) * np.pi / 6]; k.rail(ring, .92, .45, steel, white, .45, radius=.018, closed=True)
    if d == 0:
        for i in range(12):
            a = i * np.pi / 6; k.cylinder((.56 * np.sin(a), .44, .56 * np.cos(a)), (.56 * np.sin(a), .50, .56 * np.cos(a)), .028, steel, RUST, .8, 6)
        for y in (1.55, 2.95):                                         # flanges between the bands
            k.lathe([(r(y), y - .035), (r(y) + .05, y - .03), (r(y) + .05, y + .03), (r(y), y + .035)], steel, white, .6, n)
        k.icicles((-.6, H - .03, -.56), (.6, H - .03, -.56), .34, "hl0", .06, .9); k.icicles((-.80, H - .03, .3), (-.80, H - .03, -.3), .30, "hl1", .07, .8); k.icicles((.80, H - .03, -.3), (.80, H - .03, .3), .30, "hl2", .07, .8)
    # lantern: pedestal, lens in a cage, vented cap
    k.lathe([(.26, H + .05), (.26, H + .42), (.31, H + .45), (.31, H + .50), (0, H + .50)] if d < 2 else [(.28, H + .05), (.3, H + .5), (0, H + .5)], steel, white, .4, _lod(k, 20, 7, 4))
    lens = [(0, H + .49), (.17, H + .49)] + [(.17 + .035 * (i % 2), H + .53 + i * .055) for i in range(9)] + [(.15, H + 1.05), (0, H + 1.05)]
    k.lathe(lens if d == 0 else [(0, H + .49), (.2, H + .5), (.2, H + 1.02), (0, H + 1.05)], "glass", (.88, .10, .05), .85, _lod(k, 20, 7, 4))
    for i in range(_lod(k, 6, 3, 0)):
        a = i * 2 * np.pi / _lod(k, 6, 3); k.pipe([(.285 * np.sin(a), H + .48, .285 * np.cos(a)), (.285 * np.sin(a), H + 1.08, .285 * np.cos(a))], .012, steel, white, .4, _lod(k, 5, 3), caps=False)
    k.lathe([(.32, H + 1.07), (.34, H + 1.07), (.34, H + 1.11), (.20, H + 1.24), (.09, H + 1.29), (.09, H + 1.36), (.12, H + 1.38), (0, H + 1.43)] if d == 0 else [(0, H + 1.06), (.34, H + 1.08), (0, H + 1.4)],
            steel, red, .4, _lod(k, 20, 7, 4))
    if d == 0:
        k.pipe([(.10, H + 1.3, .0), (.10, H + 1.75, 0)], .009, "metal", GALV, .4, 5); k.icicles((-.3, H + 1.07, -.15), (.3, H + 1.07, -.15), .16, "hl3", .05, .8)
    # ladder with hoops on the land side, panel to the sun, box and door
    with k.at((0, 0, .66)):
        _ladder(k, .45, H + .95, .42, GALV, .021)
        if d < 2:
            for y in (1.0, 2.3, 3.6):
                for x in (-.21, .21):
                    _bar(k, (x, y, 0), (x * .7, y, -.26), .014)
            t = np.linspace(0, np.pi, _lod(k, 9, 4)); hoops = np.arange(2.5, H + .9, _lod(k, .62, 1.2))
            for y in hoops:
                k.pipe([(-.34 * np.cos(q), y, .02 + .62 * np.sin(q)) for q in t], .013, "metal", GALV, .4, _lod(k, 5, 3), caps=False)
            for q in (.0, np.pi / 4, np.pi / 2, 3 * np.pi / 4, np.pi) if d == 0 else (np.pi / 2,):
                k.pipe([(-.34 * np.cos(q), hoops[0], .02 + .62 * np.sin(q)), (-.34 * np.cos(q), hoops[-1], .02 + .62 * np.sin(q))], .009, "metal", GALV, .4, _lod(k, 4, 3), caps=False)
    with k.at((-.02, 3.25, -.42), yaw=180), k.at((0, .05, .30), pitch=-24):
        k.box((0, 0, 0), (.82, .58, .04), "metal", (.62, .63, .63), .25); k.box((0, 0, .015), (.76, .52, .02), "glass", (.03, .05, .12), 0)
        for i in range(5) if d == 0 else ():
            k.box((-.25 + i * .125, 0, .026), (.006, .52, .003), "metal", (.62, .63, .63), .2)
    if d == 0:
        for x in (-.25, .25):
            _bar(k, (x, 3.12, -.36), (x, 3.12, -.66), .018); _bar(k, (x, 2.85, -.38), (x, 3.08, -.60), .014)
        k.pipe([(.32, 3.0, -.21), (.32, 1.62, -.285), (.22, 1.30, -.40)], .012, "moulded", BLACK, .3, 5)
        k.box((.0, .92, -.44), (.52, .92, .10), steel, (.70, .70, .67), .5); k.box((.19, .92, -.495), (.03, .12, .03), "metal", GALV, .4)
        with k.at((0, 2.12, -.44), yaw=180):
            _letters(k, "2", -.13, -.02, .46, BLACK, .0)
        k.box((.0, .92, -.40), (.62, 1.02, .10), steel, white, .75)                                                        # frame and hinges of the door
        for y in (.62, 1.22):
            k.cylinder((-.27, y - .06, -.50), (-.27, y + .06, -.50), .02, steel, RUST, .7, 8)
    if d < 2:                                                          # battery chest on feet, with a lapped lid, clips and its cable
        k.box((.70, .72, -.10), (.36, .46, .52), "moulded", (.33, .37, .36), .5)
    if d == 0:
        with k.at((.70, 0, -.10), yaw=90):
            k.prism([(-.30, .92), (.30, .92), (.30, .98), (.0, 1.03), (-.30, .98)], -.21, .21, "moulded", (.42, .46, .45), .45)
        for z in (-.27, .07):
            k.box((.70, .44, z), (.40, .09, .07), "metal", GALV, .6); k.box((.888, .90, z), (.02, .12, .05), "metal", GALV, .5)
        with k.at((.881, .68, -.10), yaw=90):
            k.poly([(-.10, -.08, 0), (.10, -.08, 0), (0, .10, 0)], "moulded", (.82, .60, .08), .3)
        k.pipe(_curve([(.66, .62, -.36), (.60, .50, -.44), (.40, .48, -.42), (.30, .62, -.36)], 4), .013, "moulded", BLACK, .3, 5); k.icicles((.54, .92, -.40), (.86, .92, -.40), .16, "hbx", .05, .8)
    _drift(k, [(-.95, 0, -.8), (-1.15, 0, .1), (-.75, 0, .95)], .8, .34, "hb"); _drift(k, [(.3, 0, 1.12), (1.0, 0, .75), (1.2, 0, -.2)], .7, .24, "hb2")


def _sign_disc(k, x, y, r, tint, z=.016, ring=None, hole=None):
    n = _lod(k, 28, 12); a = np.arange(n) * 2 * np.pi / n; k.poly([(x + r * np.cos(q), y + r * np.sin(q), z) for q in a], "moulded", ring or tint, .25)
    if ring:
        k.poly([(x + r * hole * np.cos(q), y + r * hole * np.sin(q), z + .002) for q in a], "moulded", tint, .25)


def harbour_signs(k):
    """Two sign groups on galvanised posts: the plan of the harbour, and warnings above a red box with a boat hook. Fronts to -Z."""
    d = k.detail; white, blue, black = (.86, .86, .84), (.05, .20, .42), (.06, .06, .065)
    def post(x, h, z=.05):
        k.pipe([(x, -1.1, z), (x, h, z)], .038, "metal", GALV, .4, _lod(k, 10, 4, 3)); k.lathe([(.042, h - .03), (.042, h + .012), (0, h + .02)], "moulded", BLACK, .3, 10, (x, 0, z)) if d == 0 else None
        k.box((x, -.45, z), (.42, .98, .42), "concrete", CONC, .5, cell=_lod(k, .3, 2, 9))
        k.box((x, -.03, z), (.36, .16, .36), "concrete", CONC, .5) if d < 2 else None
    def board(x, y, w, h, tint, back=(.62, .63, .63)):                 # folded aluminium with a rim and two rails clamped behind
        k.box((x, y, .0), (w, h, .022), "metal", back, .35)
        if d < 2:
            k.panel((x - w / 2 + .012, y - h / 2 + .012, .0125), (x + w / 2 - .012, y - h / 2 + .012, .0125), (x - w / 2 + .012, y + h / 2 - .012, .0125), "moulded", tint, .3, cell=.4)
    with k.at((-1.9, 0, 0), yaw=180 + 6):                              # the frame of the signs: +Z looks at the reader
        post(-.72, 2.45, -.06); post(.72, 2.45, -.06); board(0, 1.60, 1.72, 1.20, white); board(0, 2.32, 1.72, .22, blue)
        if d < 2:
            shore = [(-.84, 1.02), (.84, 1.02), (.84, 1.30), (.52, 1.36), (.44, 1.52), (.10, 1.50), (.02, 1.38), (-.30, 1.42), (-.42, 1.62), (-.66, 1.70), (-.84, 1.92)]
            k.panel((-.84, 1.02, .0145), (.84, 1.02, .0145), (-.84, 2.18, .0145), "moulded", (.45, .62, .70), .25, cell=.5)
            k.poly([(x, y, .0165) for x, y in shore], "moulded", (.72, .69, .52), .25)
        if d == 0:
            k.poly([(x, y, .0185) for x, y in ((.05, 1.47), (.16, 1.47), (.16, 1.92), (.05, 1.92))], "moulded", (.35, .36, .37), .2)                          # quay and pier in plan
            k.poly([(x, y, .0185) for x, y in ((-.36, 1.60), (-.30, 1.55), (-.05, 1.86), (-.11, 1.91))], "moulded", (.42, .30, .20), .2)
            for x, y, t in ((-.62, 1.30, (.62, .12, .08)), (-.22, 1.22, (.62, .12, .08)), (.36, 1.22, blue), (.66, 1.20, (.62, .12, .08)), (.24, 1.70, (.10, .42, .22))):
                _sign_disc(k, x, y, .045, t, .0195)
            _sign_disc(k, .62, 1.92, .13, white, .019, black, .86); k.poly([(.62, 2.04, .023), (.585, 1.92, .023), (.655, 1.92, .023)], "moulded", (.62, .12, .08), .2)
            for i in range(4):                                         # legend
                _sign_disc(k, -.76, 1.23 - i * .055, .016, ((.62, .12, .08), blue, (.10, .42, .22), black)[i], .0195); k.box((-.62, 1.23 - i * .055, .019), (.18, .016, .002), "moulded", black, .2)
            _letters(k, "PORT PLAN", -.62, 2.262, .12, white, .0150)
    with k.at((1.6, 0, 0), yaw=180 - 9):
        post(0, 2.95, -.055); board(0, 1.52, .72, .46, white)
        if d < 2:
            t = .40; up = lambda f, z: [(-t * f * .866, 2.42 - t * f * .5, z), (t * f * .866, 2.42 - t * f * .5, z), (0, 2.42 + t * f, z)]
            k.prism([(x, y) for x, y, _ in up(1, 0)], -.011, .011, "metal", (.62, .63, .63), .35); k.poly(up(.97, .0125), "moulded", black, .2); k.poly(up(.78, .0145), "moulded", (.86, .62, .06), .25)
            k.box((0, 1.98, -.005), (.44, .012, .022), "metal", GALV, .3)
            for x, tint in ((-.18, blue), (.18, (.62, .10, .07))):
                _sign_disc(k, x, 1.56, .14, tint if x < 0 else white, .0145, None if x < 0 else tint, .80)
            _letters(k, "ICE", -.083, 1.318, .08, black, .0150)
        if d == 0:
            # slipping figure
            _sign_disc(k, .03, 2.52, .036, black, .0165)
            for a, b, w in (((.01, 2.47), (-.05, 2.36), .045), ((-.05, 2.36), (.05, 2.32), .032), ((.05, 2.32), (.12, 2.38), .028), ((-.05, 2.36), (-.10, 2.27), .032), ((0, 2.45), (.10, 2.44), .022), ((-.01, 2.45), (-.11, 2.42), .022),
                            ((-.18, 2.255), (.18, 2.255), .018)):
                _stroke(k, a, b, w, black, .0165)
            _sign_disc(k, -.18, 1.63, .026, white, .0165)              # life-jacket figure
            for a, b, w in (((-.205, 1.59), (-.205, 1.49), .035), ((-.155, 1.59), (-.155, 1.49), .035), ((-.225, 1.53), (-.135, 1.53), .018)):
                _stroke(k, a, b, w, white, .0165)
            _sign_disc(k, .15, 1.60, .022, black, .0180)               # swimmer, barred
            for a, b, w in (((.17, 1.575), (.25, 1.545), .026), ((.10, 1.535), (.26, 1.515), .014), ((.11, 1.505), (.25, 1.49), .014)):
                _stroke(k, a, b, w, black, .0180)
            _stroke(k, (.095, 1.645), (.265, 1.475), .026, (.62, .10, .07), .0195)
            for y in (1.62, 1.42, 2.36, 2.24):                         # clamps
                k.box((0, y, -.045), (.13, .035, .10), "metal", GALV, .5)
            k.icicles((-.34, 1.292, 0), (.34, 1.292, 0), .10, "sg", .05, .7)
    if d == 0:
        with k.at((-1.9, 0, 0), yaw=186):
            k.icicles((-.85, .995, 0), (.85, .995, 0), .16, "sh", .07, .7)
    _drift(k, [(-3.0, 0, .35), (-1.9, 0, .28), (-.9, 0, .40)], .8, .30, "sb"); _drift(k, [(1.1, 0, .25), (1.7, 0, .30), (2.2, 0, .2)], .7, .24, "sb2")


def _stroke(k, a, b, w, tint, z):
    """Painted bar on a sign that faces +Z."""
    a, b = np.array([*a, z]), np.array([*b, z]); e = (b - a) / np.linalg.norm(b - a); n = np.array([-e[1], e[0], 0]) * w / 2
    k.panel(a - n - e * w / 2, b - n + e * w / 2, a + n - e * w / 2, "moulded", tint, .2)


def mooring_set(k):
    """What lies about beside a berth, on 4 x 3 m: a large bollard with a coiled hawser, chain, spare fenders and a life-ring post."""
    d = k.detail
    k.box((0, -.52, 0), (1.3, 1.2, 1.3), "concrete", CONC, .45, cell=_lod(k, .4, 2, 9)); _bollard(k, 0, .08, 0, (.13, .13, .14), 1.35, 4, "ms")
    y = .08 + .26; _hawser(k, [(.02, y, -.20), (.22, y, -.10), (.36, .22, .22), (.62, .10, .50), (.90, .04, .62), (1.05, .035, .85)], .030)
    if d < 2:
        _coil(k, (1.30, 0, .55), .46, 13, .030, ROPE, "msc")
    # chain dropped in a loose heap and dragged out of it
    t = np.linspace(0, 1, 60); a = t * 17; r = .34 * (1 - .75 * t) + .05; heap = np.stack([-1.35 + r * np.cos(a), .035 + .16 * t ** 1.5, -.55 + .8 * r * np.sin(a)], 1)
    line = np.concatenate([[(-.35, .03, -1.45), (-.65, .03, -1.18), (-.86, .03, -1.0), (-.98, .035, -.80)], heap])
    if d == 0:
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); s = np.arange(0, L[-1], .118); p = np.stack([np.interp(s, L, line[:, i]) for i in range(3)], 1)
        with k.using(snow=.25):
            for i in range(len(p) - 1):
                f = p[i + 1] - p[i]; f /= np.linalg.norm(f); up = np.array([0, 1.0, 0]); q = np.cross(f, up); q /= np.linalg.norm(q); q = q if i % 2 else (up * .8 + q * .6)
                q = q - f * (q @ f); q /= np.linalg.norm(q); c = p[i] + (0, .012 * (i % 2 == 0), 0)
                k.pipe([c + f * .065 * e + q * .042 * g for e, g in ((.55, 1), (1, .45), (1, -.45), (.55, -1), (-.55, -1), (-1, -.45), (-1, .45), (-.55, 1))], .017, "painted-steel", RUST, .8, 4, closed=True)
    else:
        k.lathe([(.44, 0), (.30, .12), (0, .20)], "painted-steel", RUST, .8, _lod(k, 1, 7, 4), (-1.35, 0, -.55))
    # spare fenders: a loader tyre lying flat with another leaning on it, two cylinders
    with k.at((-1.15, .19, .82), pitch=-90):
        with k.at((0, 0, -.19)):
            _great_tyre(k, 0, 0, 0, .60) if d < 2 else k.box((0, 0, .17), (1.1, 1.1, .34), "moulded", BLACK, .5)
    if d < 2:
        with k.at((-.62, .56, 1.12), yaw=24, pitch=-22):
            _tyre(k, (0, 0, 0), (0, 0, 1), .52)
        for x, z, yaw, q in ((.75, -.95, 12, .19), (1.18, -.98, 5, .19)):
            with k.at((x, q, z), yaw=yaw):
                k.lathe([(0, -.3), (.07, -.3), (.07, -.55), (q - .02, -.55), (q, -.52), (q, .52), (q - .02, .55), (.07, .55), (.07, .3), (0, .3)] if d == 0 else [(0, -.55), (q, -.55), (q, .55), (0, .55)], "moulded", (.11, .11, .115), .65, _lod(k, 18, 7), (0, 0, 0), (0, 0, 1), 40)
        if d == 0:
            _buoy(k, (1.75, .24, -.30), .24, ORANGE, (.5, .5, .5)); _hawser(k, [(1.70, .10, -.05), (1.55, .02, .02), (1.40, .02, -.15), (1.55, .02, -.38), (1.8, .02, -.62)], .010, (.20, .36, .42))
    # life ring on its post
    k.box((-.02, .55, 1.36), (.10, 3.0, .10), "timber", (.62, .56, .48), .45, along="y"); _life_ring(k, -.02, 1.55, 1.30, 180)
    if d == 0:
        k.lathe([(.075, 2.05), (.075, 2.07), (0, 2.13)], "metal", GALV, .4, 4, (-.02, 0, 1.36), turn=45); k.pipe([(.16, .32, 1.33), (.16, 2.45, 1.33)], .019, "timber", (.80, .66, .46), .35, 7)          # boat hook
        k.pipe([(.16, 2.44, 1.33), (.16, 2.62, 1.33)], .016, "metal", GALV, .4, 6); k.pipe([(.16, 2.52, 1.33), (.235, 2.55, 1.33), (.24, 2.47, 1.33)], .013, "metal", GALV, .4, 5)
        for q in (.75, 1.9):
            k.box((.07, q, 1.33), (.24, .04, .06), "metal", GALV, .4)
    _drift(k, [(-1.7, 0, 1.15), (-.4, 0, 1.45), (1.2, 0, 1.30), (1.9, 0, 1.0)], .7, .28, "mb"); _drift(k, [(-.75, 0, -.5), (-.80, 0, .35)], .4, .14, "mb2")


HARBOUR = (
    Part("quay_wall", "Sheet-pile quay, 20 m, tiles along X", "water", quay_wall),
    Part("pontoon", "Floating pontoon with gangway", "water", pontoon),
    Part("harbour_light", "Pier-head light", "land", harbour_light),
    Part("harbour_signs", "Harbour plan and safety signs", "land", harbour_signs),
    Part("race_gantry", "Start and finish gantry", "land", race_gantry),
    Part("mooring_set", "Bollard, hawser, chain and spare fenders", "land", mooring_set),
)
