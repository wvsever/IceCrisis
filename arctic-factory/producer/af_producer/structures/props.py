"""AF-PROP-001: harbour, storage and settlement objects."""
from contextlib import contextmanager
import numpy as np
from .ground import PARTS as GROUND
from .kit import Part
from .surfaces import INDEX, TILE

WHITE, BLACK, RUST = (.80, .80, .77), (.07, .07, .075), (.33, .20, .13)
RED, BLUE, ORANGE, YELLOW, GREEN = (.52, .13, .09), (.10, .22, .38), (.80, .30, .09), (.80, .58, .12), (.17, .31, .24)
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


def _stone(k, centre, size, key, surface="masonry", tint=(.62, .60, .57), wear=.3):
    n, m = _lod(k, (8, 5), (5, 3), (4, 2)); t = np.arange(n) * 2 * np.pi / n
    v = np.linspace(-1, 1, m + 1) * np.pi / 2
    sq = lambda x: np.sign(x) * np.abs(x) ** .55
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
    "N": [[(0, 0), (0, 4), (2, 0), (2, 4)]], " ": []}


def _letters(k, text, x, y, height, tint, z=.016, wear=.25):
    """Painted signs on a wall that faces +Z; x is the left end."""
    s = height / 4; w = height * .075
    for i, ch in enumerate(text):
        for line in GLYPHS[ch]:
            for a, b in zip(line, line[1:]):
                a, b = [np.array([x + (i * 2.9 + q[0]) * s, y + q[1] * s, z]) for q in (a, b)]
                d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0], 0]) * w
                k.panel(a - n - d * w, b - n + d * w, a + n - d * w, "moulded", tint, wear)


def _corrugated(k, width, height, pitch, depth, tint, wear, rows=3):
    """Folded sheet facing +Z, centred on x, upwards from y = 0; ribs run along y."""
    n = max(2, round(width / pitch)); p = width / n
    x = np.concatenate([-width / 2 + p * (i + np.array([0, .32, .5, .82])) for i in range(n)] + [[width / 2]])
    z = np.concatenate([np.tile([0, 0, -depth, -depth], n), [0]]); y = np.linspace(0, height, _lod(k, rows, 2) + (k.detail == 0))
    # the painted-steel set has welds every 2 x 1.33 m, which folded sheet lacks: stay within one of its plates
    u = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))]) % 3.8; u = .05 + np.minimum(u, 3.8 - u)
    v = 1.29 - 1.25 * y / max(height, 1.25)
    k.grid(np.stack(np.broadcast_arrays(x, y[:, None], z), -1), "painted-steel", tint, wear, 25, uv=np.stack(np.broadcast_arrays(u, v[:, None]), -1))


def _torus(k, centre, axis, radius, half, tint=BLACK, wear=.35, square=False, sides=(16, 8, 6), surface="moulded"):
    """Tyre or ring; `half` is half the thickness."""
    n = _lod(k, 8, 5, 3); t = np.pi + np.arange(n + 1) * 2 * np.pi / n
    c, s = np.cos(t), np.sin(t)
    if square:
        c, s = np.sign(c) * np.abs(c) ** .6, np.sign(s) * np.abs(s) ** .6
    k.lathe(list(zip(radius + half * c, half * (1.15 if square else 1) * s)), surface, tint, wear, _lod(k, *sides), centre, axis, crease=50)


def _tyre(k, centre, axis, radius=.46, drop=None):
    """Tyre fender on ropes; `drop` is the height where the ropes are fixed."""
    _torus(k, centre, axis, radius - .13, .13, (.09, .09, .095), .5, True)
    if drop and k.detail == 0:
        c = np.array(centre, float); s = np.cross(axis, (0, 1, 0)) * .13
        for e in (-1, 1):
            q = c + e * s; k.pipe([c + e * s * .6 + (0, radius - .16, 0), (q[0], drop, q[2])], .018, "moulded", ROPE, .4, 5, caps=False)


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


# ---- boats ---------------------------------------------------------------------------------------------------------
def _boat_section(s, q, half=.80, rise=.56):
    """Point (x, y) of the hull skin at station s (-1 bow, 1 stern) and girth q (0 keel, 1 sheer)."""
    a = np.abs(s); beam = half * np.maximum(1 - a ** 2.3, 0) ** .85 + .012
    keel, sheer = .16 * a ** 5, rise + .30 * a ** 2.2
    return beam * q ** (.62 + .3 * a), keel + (sheer - keel) * q ** (1.75 - .5 * a)


def _rowboat(k, hull, strake, inside, length=5.0):
    """Clinker-built open boat, pointed at both ends, keel at y = 0, bow to -Z."""
    n, m = _lod(k, (20, 5), (8, 3), (4, 2)); s = np.sin(np.linspace(1, -1, n + 1) * np.pi / 2) ** 1.0
    lap = .02 if k.detail == 0 else 0

    def skin(q, out):
        x, y = _boat_section(s, q)
        return np.stack([np.maximum(x + out, .006), y - out * (.4 if out > -.01 else .8), s * length / 2 * (1 - .05 * (1 - q) ** 2 * np.abs(s) ** 8)],
                        1)
    for half in (False, True):
        with k.mirror("x") if half else k.at():
            for j in range(m):                                          # every strake laps over the one below it
                a, b = j / m, (j + 1) / m
                rows = [skin(a, -.004), skin(a, lap), skin(b, 0)] if k.detail == 0 and j else [skin(a, 0), skin(b, 0)]
                k.grid(np.array(rows), "painted-boards" if k.detail < 2 else "timber", strake if j == m - 1 else hull, .38, 30)
            if k.detail < 2:
                k.grid(np.array([skin(j / m, _lod(k, -.022, -.06))[::-1] for j in range(m + 1)]), "timber", inside, .45, 50)
            edge = skin(1, .006 if k.detail == 0 else -.012)
            _ribbon(k, edge, _lod(k, .064, .10), .045, "timber", (.72, .58, .42), .35, side=(1, 0, 0)) if k.detail < 2 else None
    z = length / 2
    path = [(0, y - .02, zz) for y, zz in ((.97, -z - .03), (.6, -z), (.33, -z + .05), (.17, -z + .13), (.07, -z + .42), (.015, -z + .95), (0, 0))]
    path = path if k.detail == 0 else path[::2]
    path = path + [(0, y, -zz) for _, y, zz in path[-2::-1]]
    _ribbon(k, path[::-1], .045, .07, "timber", (.70, .56, .42), .4, side=(1, 0, 0))
    if k.detail == 0:
        for i, zz in enumerate((-1.25, -.05, 1.15)):                    # thwarts and ribs
            x, y = _boat_section(np.array(zz / z), .72); k.box((0, y, zz), (2 * x - .12, .028, .24), "timber", inside, .4, along="x")
        for zz in np.linspace(-1.9, 1.9, 8):
            q = np.linspace(-1, 1, 9); x, y = _boat_section(np.full(9, zz / z), np.abs(q))
            k.pipe(np.stack([np.sign(q) * np.maximum(x - .05, 0), y + .035, np.full(9, zz)], 1), .017, "timber", inside, .4, 4, caps=False)


def _oar(k, a, b, tint=(.78, .64, .45)):
    a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); side = np.cross(d, (0, 1, 0)); side /= np.linalg.norm(side)
    if k.detail == 2:
        k.pipe([a, b], .04, "timber", tint, .3, 3); return
    with _grain(k):
        k.pipe([a, a + (b - a) * .74], .024, "timber", tint, .35, _lod(k, 7, 3))
    c = a + (b - a) * .72
    q = np.linspace(0, 1, _lod(k, 6, 2)); w = np.interp(q, [0, .25, .8, 1], [.045, .10, .14, .12])
    n = np.cross(d, side)
    g = np.array([[c + (b - c) * t + side * sx * ww / 2 + n * sy * .012 for sx, sy in ((-1, 0), (0, -1.4), (1, 0), (0, 1.4))] for t, ww in zip(q, w)])
    k.grid(g[:, ::-1] if np.dot(np.cross(g[0, 1] - g[0, 0], g[0, 2] - g[0, 1]), d) < 0 else g, "painted-boards", (.74, .75, .72), .35, 60, close=True)
    k.poly(g[-1] if np.dot(np.cross(g[0, 1] - g[0, 0], g[0, 2] - g[0, 1]), d) > 0 else g[-1][::-1], "painted-boards", (.74, .75, .72), .35)


# ---- boathouse -----------------------------------------------------------------------------------------------------
def boathouse(k):
    """Weathered red naust with its doors to the sea (-Z)."""
    d0 = k.detail == 0; paint, trim, inner = (.46, .12, .08), (.70, .69, .65), (.34, .29, .25)
    f, eave, ridge, x, z, dh, dw = .32, 2.55, 5.25, 2.5, 4.0, 2.62, 1.45; pitch = (ridge - eave) / x
    up = (0, 1, 0); wall = ("painted-boards", paint, .42)
    # stone footing: a core with single stones standing proud of it
    k.box((0, -1.36, 0), (2 * x - .06, 3.3, 2 * z - .06), "masonry", (.56, .54, .51), .3)
    if k.detail < 2:
        for side, n, L in (("e", 13, 2 * z), ("w", 13, 2 * z), ("n", 8, 2 * x), ("s", 8, 2 * x)):
            for row in range(_lod(k, 3, 1)):
                for i in range(n):
                    if side == "n" and row == 0 and abs((i + .5) / n - .5) * L < dw:
                        continue
                    key = f"{side}{row}{i}"; w = L / n; u = -L / 2 + w * (i + .5) + (row % 2) * w * .3 - .1; g = k.rand(key, .42, .58)
                    h = .30 - .42 * row; size = (w * k.rand(key + "w", .95, 1.2), .46, k.rand(key + "d", .3, .42)); t = k.rand(key + "t", .42, .66)
                    c = {"e": (x - .06, h - .2, u), "w": (-x + .06, h - .2, u), "n": (u, h - .2, -z + .06), "s": (u, h - .2, z - .06)}[side]
                    _stone(k, c, size if side in "ns" else size[::-1], key, tint=(t, t * .98, t * .94))
    # walls
    hole = [(3.2, .95, 4.1, 1.75)]
    for s in (1, -1):
        with k.at((s * x, f, 0), yaw=90 * s):
            k.panel((-z, 0, 0), (z, 0, 0), (-z, eave - f, 0), *wall, holes=hole if s > 0 else (), along=up)
            if s > 0:
                with k.at((-z, 0, 0)):
                    _recess(k, *hole[0], .1, "painted-boards", trim, .4, back=("glass", (.05, .07, .09), 0))
                    _window_trim(k, *hole[0], trim)
    gable = [(x, eave), (0, ridge), (-x, eave)]
    with k.at((0, 0, z)):
        k.poly([(-x, f, 0), (x, f, 0)] + [(a, b, 0) for a, b in gable], *wall, along=up)
        if d0:
            k.box((0, 3.75, .03), (.62, .72, .06), *wall, along="y"); [k.box(c, s, "painted-boards", trim, .4) for c, s in
                (((0, 4.15, .05), (.8, .09, .1)), ((0, 3.36, .05), (.8, .09, .1)), ((-.36, 3.75, .05), (.09, .72, .1)),
                 ((.36, 3.75, .05), (.09, .72, .1)))]
    with k.at((0, 0, -z), yaw=180):
        k.poly([(px, py, 0) for px, py in [(-x, f), (-dw, f), (-dw, f + dh), (dw, f + dh), (dw, f), (x, f)] + gable], *wall, along=up)
        for s in (-1, 1):
            k.box((s * (dw + .05), f + dh / 2, -.03), (.12, dh, .19), "painted-boards", trim, .4, along="y")
        k.box((0, f + dh + .07, -.03), (2 * dw + .36, .15, .21), "painted-boards", trim, .4, along="x")
        for s, angle in ((1, 68), (-1, 0)):                            # the leaf at world -X stands open
            with k.at((0, f + .03, .01)), (k.mirror("x") if s > 0 else k.at()), k.at((-dw + .01, 0, 0), yaw=-angle):
                _door_leaf(k, dw - .025, dh - .05)
        if d0:                                                         # pulley beam above the doors
            k.beam((0, 4.35, -.3), (0, 4.35, .55), .12, .14, "timber", TARRED, .4)
            _torus(k, (0, 4.2, .45), (1, 0, 0), .06, .022, RUST, .6, sides=(10,), surface="painted-steel")
    # inside, seen through the open door
    if k.detail == 2:
        with k.at((0, f, -z + .12), yaw=180):
            k.panel((-dw, 0, 0), (dw, 0, 0), (-dw, dh, 0), "timber", (.10, .09, .08), .5)
    if k.detail < 2:
        i = .1
        for s in (1, -1):
            with k.at((s * (x - i), f, 0), yaw=-90 * s):
                k.panel((-z, 0, 0), (z, 0, 0), (-z, eave + i * pitch - f, 0), "timber", inner, .5, along=up)
        with k.at((0, 0, z - i), yaw=180):
            k.poly([(-x, f, 0), (x, f, 0)] + [(a, b, 0) for a, b in gable], "timber", inner, .5, along=up)
        k.panel((-x, f + .02, z), (x, f + .02, z), (-x, f + .02, -z), "timber", (.4, .36, .32), .5)
    if d0:
        with k.at((0, f + .16, -.4)):
            _rowboat(k, (.68, .68, .64), (.12, .26, .38), (.62, .5, .38))
    # roof
    ov, ez = .34, z + .38; ex = x + ov; ey = eave - ov * pitch
    for lift, t, surf, tint, w, e in ((.0, .11, "timber", (.52, .47, .42), .5, 0), (.11, .035, "corrugated", (.30, .27, .25), .45, .05)):
        X, Y, R = ex + e, ey - e * pitch + lift, ridge + lift
        k.prism([(-X, Y), (0, R), (X, Y), (X, Y + t), (0, R + t), (-X, Y + t)], -ez - e, ez + e, surf, tint, w)
    for s in (-1, 1):
        for q in (-1, 1):                                              # barge boards
            k.beam((s * (ex + .02), ey + .03, q * (ez + .02)), (0, ridge + .05, q * (ez + .02)), .035, .2, "painted-boards", trim, .4,
                   up=(s * pitch, 1, 0))
        if k.detail < 2:
            k.box((s * (x - .02), (eave + f) / 2, -z + .02), (.13, eave - f, .13), "painted-boards", trim, .4, along="y")
            k.box((s * (x - .02), (eave + f) / 2, z - .02), (.13, eave - f, .13), "painted-boards", trim, .4, along="y")
        if d0:
            for i in range(9):
                zz = -z + .3 + i * (2 * z - .6) / 8
                k.beam((s * 2.3, eave + .02, zz), (s * (ex - .04), ey - .06, zz), .07, .12, "timber", (.5, .45, .4), .5)
    if k.detail < 2:
        k.prism([(-.2, ridge + .02 - .2 * pitch + .1), (.2, ridge + .02 - .2 * pitch + .1), (.2, ridge + .165 - .2 * pitch), (0, ridge + .185),
                 (-.2, ridge + .165 - .2 * pitch)],
                -ez - .07, ez + .07, "metal", (.55, .54, .52), .4)
    # slipway: rails on sleepers, from the floor to the sea bed
    b = np.array([0, -2.0, -z - 9.5]); on = np.array([0, f + .03, -z - .2])
    for s in (-1, 1):
        o = np.array([s * .55, 0, 0])
        k.beam(on + o, b + o, .14, .16, "timber", (.55, .50, .44), .5)
        if k.detail < 2:
            k.beam(on + o + (0, .095, 0), b + o + (0, .095, 0), .06, .035, "painted-steel", RUST, .7)
    n = _lod(k, 11, 6, 0)
    for i in range(n):
        c = on + (b - on) * (i + .4) / n
        k.beam(c - (.95 + k.rand(f"s{i}", 0, .12), .13, 0), c + (.95 + k.rand(f"r{i}", 0, .12), -.13, 0), .18, .14, "timber", (.5, .46, .4), .6)
        if d0 and i % 2 == 0:
            for s in (-1, 1):
                _stone(k, c + (s * .6, -.42, 0), (.5, .5, .5), f"slip{i}{s}")
    if d0:                                                             # fishing gear on the lee wall
        with k.at((x, 0, -1.9), yaw=90):
            k.beam((-.9, 2.05, .05), (.9, 2.05, .05), .1, .05, "timber", (.5, .45, .4), .5)
            for i, (u, r, t) in enumerate(((-.7, .15, ORANGE), (-.32, .19, (.72, .20, .10)), (.12, .14, (.75, .72, .60)))):
                _buoy(k, (u, 1.62 - r * .3, .06 + r), r, t); k.pipe([(u, 1.62 + r, .06 + r), (u, 2.06, .1)], .01, "moulded", ROPE, .3, 4)
            for j in range(4):
                _torus(k, (.62, 1.55 + j * .012, .09 + .03 * j), (0, .1, 1), .24 + .015 * (j % 2), .017, ROPE, .4, sides=(16,))


def _window_trim(k, u0, v0, u1, v1, tint):
    """Casing, sill and glazing bars of a window in a wall that faces +Z."""
    if k.detail == 2:
        return
    w, u, v = .1, (u0 + u1) / 2, (v0 + v1) / 2
    for s in (-1, 1):
        k.box((u + s * ((u1 - u0) / 2 + w / 2 - .01), v, .02), (w, v1 - v0, .06), "painted-boards", tint, .4, along="y")
    k.box((u, v1 + w / 2 - .01, .025), (u1 - u0 + 2.4 * w, w, .08), "painted-boards", tint, .4)
    k.box((u, v0 - .03, .045), (u1 - u0 + 2.6 * w, .06, .13), "painted-boards", tint, .4)
    if k.detail == 0:
        k.box((u, v, -.075), (.035, v1 - v0, .035), "painted-boards", tint, .4)
        k.box((u, v, -.075), (u1 - u0, .035, .03), "painted-boards", tint, .4)


def _door_leaf(k, w, h):
    """Ledged and braced plank door from the hinge at x = 0; the outside faces +Z."""
    grey = (.60, .56, .50)
    k.box((w / 2, h / 2, 0), (w, h, .055), "timber", grey, .5, along="y")
    if k.detail == 2:
        return
    for y in (.32, h / 2, h - .32):
        k.box((w / 2, y, .045), (w - .06, .16, .035), "timber", (.52, .48, .43), .5, along="x")
    if k.detail:
        return
    for y0, y1 in ((.41, h / 2 - .09), (h / 2 + .09, h - .41)):
        k.beam((.12, y0, .044), (w - .12, y1, .044), .13, .032, "timber", (.52, .48, .43), .5, up=(0, 0, 1))
    for y in (.32, h - .32):                                           # strap hinges
        k.box((.38, y, .07), (.8, .055, .015), "painted-steel", RUST, .7)
        k.cylinder((.0, y - .07, .06), (.0, y + .07, .06), .022, "painted-steel", RUST, .7, 8)
    k.pipe([(w - .1, h * .42, .06), (w - .1, h * .42, .12), (w - .1, h * .42 + .2, .12), (w - .1, h * .42 + .2, .06)], .012, "painted-steel", RUST,
           .7, 5)


# ---- containers ----------------------------------------------------------------------------------------------------
def _container(k, tint, key, wear=.24):
    """20 ft container on the ground, long side along Z, doors at -Z."""
    L, W, H, d = 6.058, 2.438, 2.591, k.detail; dark = tuple(c * .85 for c in tint); steel = "painted-steel"; low = min(wear + .15, .7)
    if d == 2:
        k.box((0, H / 2, 0), (W - .05, H - .04, L - .06), steel, tint, wear, cell=9)
        for s in (-1, 1):
            k.box((s * (W / 2 - .05), .09, 0), (.1, .16, L), steel, dark, low, skip="-y", cell=9)
        for x in (-.75, -.3, .3, .75):
            k.pipe([(x, .15, -L / 2), (x, H - .12, -L / 2)], .025, "metal", GALV, .3, 3, caps=False)
        return
    with k.using(cell=2.2):
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.box((sx * (W / 2 - .06), H / 2, sz * (L / 2 - .07)), (.1, H - .23, .12), steel, tint, wear, along="y")
                for y in (.059, H - .059):
                    _casting(k, sx, y, sz, L, W, dark, low)
            with k.at((sx * (W / 2 - .01), 0, 0), yaw=90 * sx):       # long side: floor beam, sheet, roof rail
                with k.at((0, 0, -.02)):
                    _corrugated_side(k, L - .24, H, tint, wear)
                pockets = [(q - .18, .025, q + .18, .14) for q in (-1.03 + L / 2 - .12, 1.03 + L / 2 - .12)] if d == 0 else ()
                e = L / 2 - .12
                k.panel((-e, .03, 0), (e, .03, 0), (-e, .195, 0), steel, dark, low, holes=pockets)
                k.panel((-e, .195, 0), (e, .195, 0), (-e, .195, -.08), steel, dark, low)
                with k.at((-e, .03, 0)):
                    for h in pockets:
                        _recess(k, *h, .5, steel, tuple(c * .3 for c in tint), .5)
                k.box((0, H - .045, -.04), (L - .3, .075, .06), steel, tint, wear)
        k.panel((-W / 2 + .02, .02, -L / 2 + .02), (W / 2 - .02, .02, -L / 2 + .02), (-W / 2 + .02, .02, L / 2 - .02), steel, (.12, .11, .10), .5)
        with k.at((0, H - .025, 0), yaw=90, pitch=-90), k.at((0, -W / 2 + .05, 0)):
            _corrugated(k, L - .12, W - .1, .33, .022, tint, wear, 2)
        for z in (-1, 1):
            k.box((0, H - .05, z * (L / 2 - .05)), (W - .3, .1, .09), steel, tint, wear)
            k.box((0, .09, z * (L / 2 - .05)), (W - .3, .15, .09), steel, dark, low)
        with k.at((0, .165, L / 2 - .032)):
            _corrugated(k, W - .22, H - .265, .275, .04, tint, wear, 3)
        with k.at((0, 0, -L / 2), yaw=180):
            k.panel((-W / 2 + .06, .1, -.08), (W / 2 - .06, .1, -.08), (-W / 2 + .06, H - .05, -.08), "moulded", BLACK, .3)
            for s in (-1, 1):
                with k.at((s * .558, .175, -.045)), k.using(shift=(1.0, 1.49)):      # welds fall between the door fields
                    _container_leaf(k, s, 1.09, H - .285, tint, wear, key)


def _corrugated_side(k, length, H, tint, wear):
    with k.at((0, .19, 0)):
        _corrugated(k, length, H - .27, .275, .036, tint, wear, 3)


def _casting(k, sx, y, sz, L, W, tint, wear):
    a, b, c = .162, .118, .178; surf = "painted-steel"
    k.box((sx * (W / 2 - a / 2), y, sz * (L / 2 - c / 2)), (a, b, c), surf, tint, wear, 
          skip=("+x" if sx > 0 else "-x") + ("+z" if sz > 0 else "-z") if k.detail == 0 else "")
    if k.detail:
        return
    for pos, yaw, w in (((sx * W / 2, y, sz * (L / 2 - c / 2)), 90 * sx, c), ((sx * (W / 2 - a / 2), y, sz * L / 2), 0 if sz > 0 else 180, a)):
        with k.at(pos, yaw=yaw):
            k.panel((-w / 2, -b / 2, 0), (w / 2, -b / 2, 0), (-w / 2, b / 2, 0), surf, tint, wear, holes=[(w / 2 - .04, .027, w / 2 + .04, b - .027)])
            _recess(k, -.04, -b / 2 + .027, .04, b / 2 - .027, .028, surf, (.05, .05, .05), .4)


def _container_leaf(k, s, w, h, tint, wear, key):
    """Door leaf centred on x = 0 from y = 0; the hinges are on the side `s`."""
    surf, d = "painted-steel", k.detail
    rows = [(.1, .72), (.86, 1.42)] if s < 0 else [(.1, .72), (.86, 1.42), (1.56, 2.18)]     # one field stays plain for the number
    holes = [(.09, a, w - .09, b) for a, b in rows] if d == 0 else ()
    k.panel((-w / 2, 0, 0), (w / 2, 0, 0), (-w / 2, h, 0), surf, tint, wear, holes=holes)
    with k.at((-w / 2, 0, 0)):
        for f in holes:
            _recess(k, *f, .028, surf, tint, wear)
    for x in (-.24, .24):
        k.pipe([(x, -.1, .065), (x, h + .06, .065)], .019, "metal", GALV, .35, _lod(k, 7, 3), caps=d == 0)
        if d == 0:
            for y in (.35, 1.05, 1.75):
                k.box((x, y, .04), (.12, .06, .075), surf, tint, wear)
            for y in (-.07, h + .03):                                  # cam and keeper
                k.box((x, y, .06), (.075, .06, .06), "metal", GALV, .45)
            q = 1 if x > 0 else -1; hx = x - q * .30 if x * s < 0 else x + (-.3 if x > 0 else .3)
            k.beam((x, .86, .09), (hx, .82, .10), .018, .045, "metal", GALV, .4); k.box((hx, .82, .055), (.07, .11, .06), "metal", GALV, .4)
    if d:
        return
    e = s * w / 2
    for y in (.12, .75, 1.5, h - .12):
        k.box((e + s * .0, y, .02), (.15, .11, .03), surf, tint, wear)
        k.cylinder((e + s * .035, y - .09, .045), (e + s * .035, y + .09, .045), .018, surf, tint, .4, 7)
    k.box((e * -1 + s * .004, h / 2, .006), (.022, h, .03), "moulded", BLACK, .3)
    for y in (-.004, h + .004):
        k.box((0, y, .004), (w, .018, .02), "moulded", BLACK, .3)
    if s < 0:                                                          # invented number, no owner's mark
        number = f"{int(k.rand(key + 'no') * 4)}"; sign = (.86, .86, .83) if sum(tint) < 1.8 else (.12, .13, .15)
        _letters(k, "AFC " + ["204171", "417024", "720142", "102747"][int(number)], -w / 2 + .1, h - .33, .1, sign)
        _letters(k, "20F1", -w / 2 + .1, h - .53, .1, sign)
    else:
        k.box((.0, 1.23, -.013), (.2, .14, .012), "metal", (.8, .8, .78), .3)


CONTAINER_RED, CONTAINER_BLUE, CONTAINER_WHITE = (.45, .12, .08), (.09, .21, .36), (.74, .75, .73)


def container_red(k): _container(k, CONTAINER_RED, "red", .30)


def container_blue(k): _container(k, CONTAINER_BLUE, "blue", .26)


def container_white(k): _container(k, CONTAINER_WHITE, "white", .28)


def container_stack(k):
    """Two layers of two, set down by hand and not quite square."""
    for x, y, z, yaw, tint, key in ((-1.32, 0, .05, .5, (.16, .29, .24), "a"), (1.30, 0, -.10, -.4, CONTAINER_RED, "b"),
                                    (-1.25, 2.6, -.14, -.9, (.70, .34, .10), "c"), (1.36, 2.6, .16, 181.1, CONTAINER_BLUE, "d")):
        with k.at((x, y, z), yaw=yaw):
            _container(k, tint, key, .24 + .12 * k.rand(key + "w"))


# ---- fuel ----------------------------------------------------------------------------------------------------------
def _valve(k, centre, axis=(0, 0, 1), r=.1, wheel=(.55, .10, .08)):
    """Flanged gate valve with a hand wheel on top."""
    if k.detail:
        return
    c, a = np.array(centre, float), np.array(axis, float)
    k.cylinder(c - a * r * 1.6, c + a * r * 1.6, r * 1.35, "painted-steel", (.35, .37, .38), .35, 12)
    for s in (-1, 1):
        k.cylinder(c + a * s * r * 1.6, c + a * s * r * 2.1, r * 1.9, "painted-steel", (.35, .37, .38), .35, 12)
    k.cylinder(c, c + (0, r * 4, 0), r * .55, "painted-steel", (.35, .37, .38), .35, 8)
    _torus(k, c + (0, r * 4, 0), (0, 1, 0), r * 1.7, r * .16, wheel, .35, sides=(14,), surface="painted-steel")
    for q in ((1, 0, 0), (0, 0, 1)):
        q = np.array(q) * r * 1.7; k.pipe([c + (0, r * 4, 0) - q, c + (0, r * 4, 0) + q], r * .13, "painted-steel", wheel, .35, 4, caps=False)


def _flange(k, centre, axis, r, tint):
    if k.detail == 0:
        c, a = np.array(centre, float), np.array(axis, float) * .025; k.cylinder(c - a, c + a, r, "painted-steel", tint, .35, 14)


def fuel_tank_large(k):
    """White storage tank, 9 m across and 8 m high, in a concrete bund."""
    d = k.detail; R, H, y0 = 4.5, 8.0, .30; tint = (.80, .81, .78); n = _lod(k, 72, 24, 14); steel = "painted-steel"
    B = 6.9                                                            # half the bund
    k.box((0, -1.42, 0), (2 * B - .1, 3.0, 2 * B - .1), "concrete", (.70, .69, .66), .35)
    with k.at():
        for yaw in (0, 90, 180, 270):
            with k.at(yaw=yaw):
                k.box((0, -1.05, B - .12), (2 * B, 3.9, .24), "concrete", CONC, .3, skip="-y+x" if d == 0 else "-y")
                if d == 0:                                             # coping
                    k.box((0, .93, B - .12), (2 * B + .06, .08, .32), "concrete", (.84, .83, .80), .25)
    k.lathe([(R + .32, -.1), (R + .30, y0), (0, y0)], "concrete", CONC, .3, n)
    rows = np.linspace(y0, H, _lod(k, 7, 3, 2))
    k.lathe([(R + .05, y0), (R + .05, y0 + .03), (R, y0 + .03)] + [(R, y) for y in rows[1:]] if d == 0 else [(R, y) for y in rows], steel, tint, .24,
            n)
    k.lathe([(R + .02, H), (R * .55, H + .32), (0, H + .62)], steel, tint, .28, n)
    if d < 2:
        for y, w in ((H - .06, .1), (H - 1.15, .09)):                  # top angle and wind girder
            k.lathe([(R - .01, y - .05), (R + w, y - .05), (R + w, y + .05), (R - .01, y + .06)], steel, tint, .3, n)
    k.lathe([(R + .017, 5.75), (R + .017, 6.25)], steel, (.16, .30, .42), .28, n)
    # stair round the shell
    steps, a0, a1 = 34, 96.0, 222.0; ri, ro = R + .12, R + .86
    on = lambda a, r, y: (r * np.sin(np.radians(a)), y, r * np.cos(np.radians(a)))
    m = _lod(k, 34, 8, 5); q = np.linspace(a0, a1, m + 1); ys = np.interp(q, [a0, a1], [.18, H - .02])
    if d < 2:
        for r in (ri, ro):
            _ribbon(k, [on(a, r, y) for a, y in zip(q, ys)], .03, .22, steel, tint, .3, side=[on(a, 1, 0) for a in q])
        for h in ((1.0, .52) if d == 0 else (1.0,)):
            k.pipe([on(a, ro, y + h) for a, y in zip(q, ys)], .022, "metal", GALV, .3, _lod(k, 6, 3), caps=d == 0)
    else:
        _ribbon(k, [on(a, (ri + ro) / 2, y) for a, y in zip(q, ys)], ro - ri, .12, steel, tint, .3, side=[on(a, 1, 0) for a in q])
    for i in range(_lod(k, steps, 0, 0)):
        a = a0 + (a1 - a0) * (i + .5) / steps; y = .18 + (H - .2) * (i + .5) / steps
        with k.at((0, y, 0), yaw=a):
            k.box((0, .02, (ri + ro) / 2), (.27, .035, ro - ri - .03), "metal", (.62, .63, .63), .35, along="z")
        if i % 3 == 1:
            k.pipe([on(a, ro, y), on(a, ro, y + 1.0)], .02, "metal", GALV, .3, 5, caps=False)
        if i % 6 == 4:
            k.pipe([on(a, R - .02, y - .75), on(a, ro - .02, y - .1)], .03, steel, tint, .35, 5, caps=False)
            k.pipe([on(a, R - .02, y - .1), on(a, ro - .02, y - .1)], .03, steel, tint, .35, 5, caps=False)
    if d < 2:                                                          # landing at the rim
        q = np.linspace(a1, a1 + 14, 4)
        _ribbon(k, [on(a, R + .42, H + .01) for a in q], .94, .05, "metal", (.62, .63, .63), .35, side=[on(a, 1, 0) for a in q])
        k.rail([on(a, R + .88, H + .03) for a in q] + [on(a1 + 14, R, H + .03)])
        rim = np.arange(a1 + 15, a1 + 356, 360 / _lod(k, 30, 16)); k.rail([on(a, R - .1, H + .02) for a in rim], spacing=1.0 if d == 0 else 1.6)
    # roof fittings
    if d < 2:
        for a, r, s in ((250, 3.4, .32), (30, 2.8, .26), (140, 1.6, .2)):
            c = on(a, r, H + .62 - r / R * .55)
            k.lathe([(s, -.2), (s, .3), (s + .05, .3), (s + .05, .36), (0, .4)], steel, tint, .3, _lod(k, 16, 6), c)
        k.lathe([(.1, 0), (.1, .5), (.28, .5), (.24, .68), (0, .74)], steel, tint, .3, _lod(k, 14, 6), (0, H + .55, 0))
    # manhole, pipes over the bund, level gauge
    pipe = (.52, .54, .54)
    if d == 0:
        for a in (150, 330):
            with k.at((0, 0, 0), yaw=a):
                k.cylinder((0, 1.15, R - .1), (0, 1.15, R + .22), .36, steel, tint, .3, 20)
                k.cylinder((0, 1.15, R + .22), (0, 1.15, R + .28), .46, steel, tint, .35, 20)
                for i in range(12):
                    b = i * np.pi / 6
                    k.cylinder((.41 * np.cos(b), 1.15 + .41 * np.sin(b), R + .28), (.41 * np.cos(b), 1.15 + .41 * np.sin(b), R + .31), .022, "metal",
                               GALV, .5, 6)
                k.pipe([(-.12, 1.2, R + .28), (-.12, 1.2, R + .36), (.12, 1.2, R + .36), (.12, 1.2, R + .28)], .012, "metal", GALV, .4, 5)
    for i, x in enumerate((-.9, -.2, .5)):
        r = (.11, .11, .07)[i]; z = -np.sqrt(R * R - x * x)
        pts = [(x, .75, z + .1), (x, .75, -B + .75), (x, 1.3, -B + .4), (x, 1.3, -B - .45), (x, .55, -B - .45), (x, -1.0, -B - .45)]
        k.pipe(pts if d < 2 else pts[2:5], r, steel, (pipe, (.55, .42, .12), pipe)[i], .35, _lod(k, 12, 4, 3), caps=False)
        for zz in (z - .22, -B + .85):
            _flange(k, (x, .75, zz), (0, 0, 1), r * 1.9, pipe)
        _valve(k, (x, .75, z - .75), r=r)
        if d == 0:
            k.box((x, .42, -B + 1.05), (.14, .5, .1), "metal", GALV, .4); k.box((x, 1.09, -B - .0), (.2, .2, .16), "concrete", CONC, .3)
    if d == 0:
        with k.at(yaw=300):
            k.pipe([(0, .6, R + .09), (0, H - .3, R + .09), (0, H + .35, R - .2)], .035, "metal", GALV, .3, 6)
            for y in np.arange(1.2, H - .5, 1.3):
                k.box((0, y, R + .04), (.12, .05, .1), steel, tint, .3)
        for a in (20, 70, 200, 285):                                   # hold-down brackets
            with k.at(yaw=a):
                k.box((0, y0 + .12, R + .1), (.18, .24, .18), steel, tint, .4)
        with k.at((3.6, 0, -B - .01), yaw=180):                       # step over the bund wall, dressed on both sides
            for s in (0, 1):
                with k.at((0, 0, -.24 * s), yaw=180 * s):
                    for i in range(3):
                        k.box((0, .16 + .27 * i, .66 - .25 * i), (.8, .035, .24), "metal", GALV, .35)
                    for x in (-.41, .41):
                        k.beam((x, -.15, .85), (x, .94, .02), .03, .16, "metal", GALV, .35)
                        k.pipe([(x, .1, .72), (x, 1.05, .72), (x, 1.95, .0)], .02, "metal", GALV, .3, 5)
    if d == 1:
        for x in (3.19, 4.01):
            k.beam((x, 0, -B - .8), (x, 1.9, -B - .03), .04, .14, "metal", GALV, .35)
    if d == 0:
        k.box((-4.4, .55, -B - .035), (.9, .6, .03), "painted-steel", (.78, .60, .12), .2)
        with k.at((-4.4, 0, -B - .05), yaw=180):
            _letters(k, "FA 02", -.36, .42, .26, BLACK)


def fuel_tanks_small(k):
    """Two lying tanks on concrete saddles, piped together."""
    d = k.detail; steel = "painted-steel"; R, L, y = 1.05, 2.75, 1.62; n = _lod(k, 32, 14, 8)
    k.box((0, -1.42, 0), (6.6, 3.1, 6.9), "concrete", CONC, .3)
    for x, tint in ((-1.55, (.74, .75, .72)), (1.55, (.21, .34, .28))):
        dome = [(R * np.cos(a), .42 * np.sin(a)) for a in np.linspace(0, np.pi / 2, _lod(k, 6, 3, 2))]; dome[-1] = (0, .42)
        body = [(r, -L - h) for r, h in dome[::-1]] + ([(R, z) for z in np.linspace(-L, L, 5)[1:-1]] if d == 0 else []) + [(r, L + h) for r,
                h in dome]
        k.lathe(body, steel, tint, .27, n, (x, y, 0), (0, 0, 1), crease=40)
        for z in (-1.75, 1.75):
            arc = [(x + (R + .02) * np.sin(a), y - (R + .02) * np.cos(a)) for a in np.linspace(-1.0, 1.0, _lod(k, 9, 4, 2))]
            k.prism([(x - 1.0, .05), (x + 1.0, .05)] + arc[::-1], z - .17, z + .17, "concrete", (.74, .73, .70), .3)
            if d < 2:
                k.lathe([(R - .01, -.05), (R + .015, -.05), (R + .015, .05), (R - .01, .05)], steel, RUST, .5, n, (x, y, z), (0, 0, 1))
        if d < 2:
            k.lathe([(.36, 0), (.36, .3), (.44, .3), (.44, .38), (0, .38)], steel, tint, .3, _lod(k, 18, 7), (x, y + R - .06, .6))
            k.pipe([(x, y + R - .05, -1.3), (x, 3.75, -1.3), (x, 3.95, -1.38), (x, 3.92, -1.55), (x, 3.75, -1.6)], .035, "metal", GALV, .3,
                   _lod(k, 8, 3))
        if d == 0:
            for i in range(10):
                a = i * np.pi / 5
                k.cylinder((x + .4 * np.cos(a), y + R + .32, .6 + .4 * np.sin(a)), (x + .4 * np.cos(a), y + R + .345, .6 + .4 * np.sin(a)), .02,
                           "metal", GALV, .5, 6)
        z = -L - .3
        k.pipe([(x, y - .62, z + .1), (x, y - .62, z - .22), (x, .42, z - .22), (x * .2, .42, z - .22)], .055, steel, (.55, .42, .12), .35,
               _lod(k, 10, 4, 3))
        _valve(k, (x * .62, .42, z - .22), (1, 0, 0), .055)
        _flange(k, (x, y - .62, z - .06), (0, 0, 1), .11, (.5, .5, .48))
        if d == 0:
            k.box((x, y + .15, -L - .43), (.62, .3, .03), steel, (.78, .60, .12), .2)
            with k.at((x, y, -L - .445), yaw=180):
                _letters(k, "0" + ("1" if x < 0 else "2"), -.13, .04, .2, BLACK)
    # catwalk with a ladder at the back
    yc = y + R + .1
    if d < 2:
        k.box((0, yc, .6), (2.35, .05, .62), "metal", (.62, .63, .63), .35, along="x")
        for x in (-.75, .75):
            for z in (.35, .85):
                _bar(k, (x, .1, z), (x, yc, z), .035, "metal", GALV, .35, (6, 3))
        k.rail([(-1.1, yc + .02, .32), (1.1, yc + .02, .32)])
        with k.at((0, 0, .98)):
            _ladder(k, .1, yc + 1.0)
    else:
        k.box((0, yc, .6), (2.3, .08, .6), "metal", GALV, .35)
    # dispenser cabinet on the front of the slab
    k.box((0, .85, -3.12), (.75, 1.45, .34), steel, (.62, .62, .58), .3)
    if d == 0:
        k.box((0, 1.62, -3.12), (.85, .08, .46), steel, (.45, .12, .08), .3); k.box((0, 1.2, -3.3), (.5, .34, .03), "glass", (.05, .06, .07), .1)
        k.box((0, .6, -3.3), (.6, .6, .025), steel, (.52, .52, .49), .35)
        k.pipe([(.38, 1.0, -3.15), (.52, .95, -3.2), (.58, .5, -3.25), (.5, .25, -3.28), (.42, .5, -3.3), (.41, 1.1, -3.26), (.38, 1.2, -3.2)], .02,
               "moulded", BLACK, .2, 6)
        for s in (-1, 1):
            k.cylinder((s * .75, .1, -3.25), (s * .75, 1.0, -3.25), .055, steel, YELLOW, .35, 10)
    k.rail([(-3.2, .13, 3.35), (3.2, .13, 3.35)], 1.0)


# ---- masts and poles -----------------------------------------------------------------------------------------------
def radio_mast(k):
    """Guyed triangular lattice mast, 30 m, with an equipment cabin inside a fence."""
    d = k.detail; H, r = 30.0, .40; steel = "painted-steel"; bands = 7; red, white = (.62, .13, .08), (.82, .82, .80)
    tint = lambda y: red if int(min(y / H, .999) * bands) % 2 == 0 else white
    leg = [np.array([r * np.sin(a), 0, r * np.cos(a)]) for a in np.radians([0, 120, 240])]; y0 = .35; at = lambda y: np.array([0, y, 0.])
    k.box((0, -1.32, 0), (1.5, 3.3, 1.5), "concrete", CONC, .3)
    for b in range(bands):
        lo, hi = max(H * b / bands, y0), H * (b + 1) / bands
        for q in leg:
            k.pipe([q + at(lo), q + at(hi)], _lod(k, .032, .034, .06), steel, tint((lo + hi) / 2), .28, _lod(k, 7, 3, 3), caps=False)
    n = _lod(k, 42, 14, 0)
    for i in range(n):
        lo, hi = y0 + (H - y0) * i / n, y0 + (H - y0) * (i + 1) / n; t = tint((lo + hi) / 2)
        for j in range(3):
            a, b = leg[j], leg[(j + 1) % 3]; a, b = (a, b) if (i + j) % 2 else (b, a)
            k.pipe([a + at(lo), b + at(hi)], .015, steel, t, .28, _lod(k, 4, 3), caps=False)
            if d == 0:
                k.pipe([a + at(hi), b + at(hi)], .014, steel, t, .28, 4, caps=False)
    if d == 0:                                                         # cable run and rungs inside one face
        for x in (-.05, 0, .05):
            k.pipe([(x, 2.6, -.13), (x, 23 + 40 * x, -.13)], .018, "moulded", BLACK, .2, 5)
        for i in range(27):
            k.box((0, 2.7 + i * .85, -.13), (.36, .03, .03), "metal", GALV, .3)
    # guys
    for level, reach, s in ((9.6, 9.5, 0), (19.2, 9.8, .18), (27.9, 10.1, .36)):
        for a in (60, 180, 300):
            u = np.array([np.sin(np.radians(a)), 0, np.cos(np.radians(a))]); p, q = u * r * .5 + at(level), u * reach + at(.75)
            m = _lod(k, 7, 2, 1); t = np.linspace(0, 1, m + 1)[:, None]
            k.pipe(p + (q - p) * t - at(1) * 4 * t * (1 - t) * .28, _lod(k, .012, .014, .02), "metal", (.55, .56, .56), .35, _lod(k, 4, 3, 3),
                   caps=False)
            if d == 0:
                v = (q - p) / np.linalg.norm(q - p); k.cylinder(q - v * .9, q - v * .35, .03, "metal", GALV, .4, 6)
                k.cylinder(p + v * 1.2, p + v * 1.45, .045, "moulded", (.30, .16, .10), .2, 8)
    for a in (60, 180, 300):
        with k.at(yaw=a):
            k.box((0, -1.1, 9.9), (.9, 2.9, 1.3), "concrete", CONC, .35)
            if d < 2:
                k.beam((0, .3, 10.1), (0, .85, 9.6), .05, .2, steel, (.4, .4, .4), .5)
    # antennas
    dish = (.78, .79, .78)
    for y, yaw, R in ((22.4, 150, .75), (17.6, 255, .60), (14.2, 40, .45)):
        with k.at((0, y, 0), yaw=yaw):
            z = r + .42
            k.lathe([(0, z - .05), (R * .55, z), (R, z + R * .32), (R + .02, z + R * .32), (R + .02, z + R * .32 + .18), (R * .7, z + R * .32 + .25),
                     (0, z + R * .32 + .28)] if d == 0 else
                                 [(0, z), (R, z + R * .3), (R, z + R * .5), (0, z + R * .6)] if d == 1 else [(0, z), (R, z + R * .5),
                                         (0, z + R * .5)],
                                 "moulded", dish, .22, _lod(k, 24, 9, 6), (0, 0, 0), (0, 0, 1))
            if d < 2:
                k.pipe([(0, -.7, z - .16), (0, .7, z - .16)], .05, "metal", GALV, .3, _lod(k, 8, 3))
            if d == 0:
                for q in (-.5, .5):
                    k.beam((0, q, .1), (0, q, z - .16), .06, .06, "metal", GALV, .3)
                k.box((0, .02, z - .1), (.22, .3, .16), "moulded", (.7, .71, .70), .2)
    for yaw in (30, 150, 270):                                         # sector panels
        with k.at((0, 26.1, 0), yaw=yaw):
            k.box((0, 0, r + .42), (.28, 1.9, .13), "moulded", (.80, .81, .80), .2)
            if d < 2:
                k.pipe([(0, -1.05, r + .28), (0, 1.05, r + .28)], .035, "metal", GALV, .3, _lod(k, 7, 3))
            if d == 0:
                for q in (-.6, .6):
                    k.beam((0, q, 0), (0, q, r + .28), .05, .05, "metal", GALV, .3)
                k.box((0, -1.5, r + .3), (.26, .4, .16), "moulded", (.66, .67, .66), .2)
    for x, y, L in ((.0, H, 2.6), (.85, 28.6, 3.2), (-.85, 24.2, 2.4)):
        if d < 2 or x == 0:
            k.pipe([(x, y, 0), (x, y + L, 0)], _lod(k, .02, .025, .03), "moulded", (.78, .78, .76), .2, _lod(k, 6, 3, 3), caps=d == 0)
        if x and d == 0:
            for q in (.1, .7):
                k.beam((0, y + q, 0), (x, y + q, 0), .04, .04, "metal", GALV, .3)
    if d < 2:
        for y in (H + .02, 15.0):
            k.lathe([(0, 0), (.09, 0), (.09, .1), (.075, .28), (0, .32)], "glass", (.42, .04, .03), .35, _lod(k, 12, 5), (.25, y, .2))
        k.poly([p + at(H) for p in leg], steel, red, .3); k.poly([p + at(H - .02) for p in leg[::-1]], steel, red, .3)
    # cabin
    cx, cz = 2.35, .9; W, D, h = 2.4, 3.0, 2.55; base = .28
    k.box((cx, -1.3, cz), (W + .3, 3.1, D + .3), "concrete", CONC, .3)
    k.box((cx, base + h / 2, cz), (W, h, D), "corrugated", (.42, .48, .47), .25)
    k.box((cx, base + h + .06, cz), (W + .24, .13, D + .24), steel, (.70, .71, .69), .25)
    if d < 2:
        with k.at((cx, base, cz - D / 2), yaw=180):
            k.box((-.35, 1.02, .02), (.98, 2.1, .07), steel, (.70, .71, .69), .3)
            k.box((-.35, 1.0, .05), (.84, 1.95, .05), steel, (.24, .30, .32), .3)
            if d == 0:
                k.pipe([(-.05, 1.0, .07), (-.05, 1.0, .13), (-.18, 1.0, .13)], .012, "metal", GALV, .2, 5)
                k.box((-.35, 1.6, .085), (.3, .2, .012), steel, (.78, .60, .12), .2)
                k.box((-.35, 2.2, .14), (1.2, .05, .32), steel, (.70, .71, .69), .3); k.box((-.35, -.06, .3), (1.1, .16, .5), "concrete", CONC, .3)
                k.box((.72, 1.9, .06), (.16, .16, .13), "glass", (.5, .45, .3), .5)
        with k.at((cx + W / 2, base, cz), yaw=90):
            for u in (-.7, .5):
                k.box((u, 1.75, .17), (.85, .62, .34), "moulded", (.72, .73, .71), .25)
                if d == 0:
                    k.cylinder((u - .13, 1.75, .33), (u - .13, 1.75, .365), .24, "moulded", (.14, .14, .15), .2, 16)
                    k.box((u, 1.4, .17), (.8, .05, .3), "metal", GALV, .3)
        k.box((cx - W / 2 - .75, 2.62, 0), (1.9, .05, .32), "metal", GALV, .3)
        for x in (.62, 1.05):
            _bar(k, (x, -.4, -.12), (x, 2.6, -.12), .03, sides=(6, 3))
    # fence
    x0, x1, z0, z1, fh = -2.2, 4.4, -2.6, 3.4, 2.1
    corner = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    for e, ((ax, az), (bx, bz)) in enumerate(zip(corner, corner[1:] + corner[:1])):
        a, b = np.array([ax, 0, az]), np.array([bx, 0, bz]); L = np.linalg.norm(b - a); v = (b - a) / L; m = round(L / 2.2)
        for i in range(m):
            c = a + v * L * i / m
            k.pipe([c + at(-1.2), c + at(fh + .05)], _lod(k, .035, .035, .05), "metal", GALV, .35, _lod(k, 7, 3, 3), caps=d == 0)
        for y in _lod(k, (.12, .75, 1.4, fh), (.12, fh), (fh,)):
            k.pipe([a + at(y), b + at(y)], _lod(k, .018 if y in (.12, fh) else .009, .018, .03), "metal", GALV, .35, _lod(k, 5, 3, 3), caps=False)
        for i in range(_lod(k, int(L / .11), int(L / .8), 0)):
            c = a + v * (.055 + i * L / _lod(k, int(L / .11), int(L / .8), 1))
            k.pipe([c + at(.1), c + at(fh + .04)], _lod(k, .0055, .008), "metal", GALV, .35, 3, caps=False)
    if d == 0:
        k.box((-.2, 1.35, z0 - .05), (.45, .32, .02), steel, (.78, .60, .12), .2)


def lamp_post(k):
    """Two timber poles with a street lamp and two sagging wires; the span runs along X."""
    d = k.detail; H = 7.4
    for i, (x, lean) in enumerate(((-6.0, .8), (6.0, -1.3))):
        with k.at((x, 0, 0), roll=lean, pitch=.7 - i):
            with _grain(k, str(i)):
                k.lathe([(0, -2.2), (.15, -2.2), (.145, 0), (.125, H * .5), (.105, H - .04), (.06, H + .03),
                         (0, H + .04)] if d == 0 else [(.15, -2.2), (.105, H), (0, H)],
                        "timber", TARRED, .4, _lod(k, 14, 7, 4))
            k.beam((0, H - .45, -.85), (0, H - .45, .85), .09, .11, "timber", (.48, .42, .36), .45)
            if d == 0:
                for s in (-1, 1):
                    k.pipe([(.05, H - .95, s * .1), (.05, H - .5, s * .6)], .014, "metal", GALV, .4, 5)
                for z in (-.72, .72):
                    k.cylinder((0, H - .4, z), (0, H - .3, z), .012, "metal", GALV, .4, 6)
                    k.lathe([(.02, -.32), (.05, -.3), (.05, -.27), (.032, -.25), (.055, -.23), (.05, -.2), (.03, -.18), (.04, -.15), (0, -.12)],
                            "moulded", (.72, .72, .68), .1, 10, (0, H, z))
                k.box((0, 2.0, -.14), (.18, .13, .02), "painted-steel", (.78, .60, .12), .2)
                for j in range(9):                                     # climbing irons
                    s = 1 if j % 2 else -1
                    k.pipe([(s * .1, 2.6 + j * .42, 0), (s * .26, 2.6 + j * .42, 0), (s * .26, 2.66 + j * .42, 0)], .011, "painted-steel", RUST, .6,
                           5)
                k.lathe([(.112, 0), (.122, 0), (.122, .05), (.112, .05)], "metal", GALV, .4, 14, (0, H - .95, 0))
            if i == 0:                                                 # the lamp
                t = np.linspace(0, 1, _lod(k, 8, 4, 2)); arm = [(0, 5.55 + 1.05 * np.sin(q * np.pi / 2), -.1 - 1.75 * q) for q in t]
                k.pipe(arm, .032, "metal", GALV, .3, _lod(k, 8, 4, 3), caps=False)
                with k.at((0, 6.6, -1.8), pitch=-6):
                    m = _lod(k, 14, 6, 4)
                    body = [(-.68, 0, .02, .05, .025), (-.6, 0, .02, .13, .055), (-.3, 0, .03, .16, .085), (0, 0, .03, .12, .08),
                            (.16, 0, .02, .06, .055)]
                    _loft(k, body if d < 2 else body[1::2], "moulded", (.55, .57, .57), .25, m, 2.6)
                    if d < 2:
                        _loft(k, [(-.58, 0, -.035, .07, .02), (-.35, 0, -.05, .125, .045), (-.1, 0, -.04, .08, .025)], "glass", (.72, .64, .46), .75,
                              m, 2.4)
                if d == 0:
                    k.pipe([(.0, 4.4, -.12), (.0, 5.4, -.115)], .018, "moulded", BLACK, .2, 6)
                    k.box((0, 4.15, -.17), (.24, .36, .15), "painted-steel", (.55, .57, .56), .3)
                    k.box((0, 5.6, -.11), (.1, .3, .05), "metal", GALV, .4); k.pipe([(0, 6.62, -.1), (0, 6.15, -.75)], .012, "metal", GALV, .4, 5)
    tops = []
    for x, roll, pitch, i in ((-6, .8, .7, 0), (6, -1.3, -.3, 1)):     # wire ends follow the leaning poles
        for z in (-.72, .72):
            y = H - .16; tops.append(np.array([x - y * np.sin(np.radians(roll)), y, z + y * np.sin(np.radians(pitch))]))
    for a, b in zip(tops[:2], tops[2:]):
        t = np.linspace(0, 1, _lod(k, 17, 6, 3))[:, None]
        k.pipe(a + (b - a) * t - np.array([0, 1, 0]) * 4 * t * (1 - t) * .62, _lod(k, .013, .014, .02), "moulded", BLACK, .2, _lod(k, 5, 3, 3),
               caps=False)
    a, b = np.array([6.12, 6.5, 0]), np.array([9.0, .25, 0])           # stay
    k.pipe([a, b], _lod(k, .01, .012, .016), "metal", GALV, .4, _lod(k, 5, 3, 3), caps=False)
    k.box((9.05, -.55, 0), (.4, 1.7, .4), "concrete", CONC, .4)
    if d == 0:
        k.cylinder(b + (a - b) * .03, b + (a - b) * .09, .025, "metal", GALV, .4, 6)
        k.cylinder(b + (a - b) * .12, b + (a - b) * .42, .03, "moulded", YELLOW, .3, 8)


def flagpole(k):
    """White 8 m pole on a hinged foot."""
    d = k.detail; n = _lod(k, 20, 7, 4); w = (.86, .87, .86)
    k.box((0, -1.34, 0), (.7, 2.9, .7), "concrete", CONC, .3)
    k.lathe([(.062, .18), (.060, 2.8), (.050, 5.4), (.034, 8.0), (0, 8.0)] if d == 0 else [(.062, .1), (.034, 8.0), (0, 8.0)], "moulded", w, .12, n)
    if d == 2:
        return
    k.lathe([(.02, 7.99), (.07, 8.02), (.085, 8.08), (.07, 8.15), (0, 8.18)] if d == 0 else [(.03, 7.99), (.085, 8.08), (0, 8.18)], "metal",
            (.78, .62, .26), .15, n)
    k.box((0, .14, 0), (.36, .04, .36), "metal", GALV, .35)
    for s in (-1, 1):
        k.box((s * .078, .45, 0), (.016, .6, .13), "metal", GALV, .35)
    if d == 0:
        for x in (-.14, .14):
            for z in (-.14, .14):
                k.cylinder((x, .16, z), (x, .2, z), .02, "metal", GALV, .5, 6)
        for y in (.3, .66):
            k.cylinder((-.11, y, 0), (.11, y, 0), .016, "metal", GALV, .5, 8)
        k.pipe([(-.05, .18, -.07), (0, .4, -.07), (.05, .18, -.07)], .012, "metal", GALV, .4, 5)
        k.lathe([(.034, -.03), (.05, -.03), (.05, .03), (.034, .03)], "moulded", w, .15, 12, (0, 7.86, 0))
        _torus(k, (0, 7.86, -.075), (1, 0, 0), .022, .009, GALV, .3, sides=(10,), surface="metal")
        t = np.linspace(0, 1, 9)                                       # halyard, bowed a little by the wind
        for s in (-1, 1):
            k.pipe([(s * .018 + .05 * np.sin(q * np.pi) * (s > 0), 1.12 + q * 6.72, -.078 - .03 * np.sin(q * np.pi) - .02 * (1 - q)) for q in t],
                   .0055, "moulded", (.82, .80, .74), .2, 4, caps=False)
        k.box((0, 1.1, -.075), (.025, .05, .03), "metal", GALV, .3); k.box((0, 1.1, -.1), (.03, .2, .025), "metal", GALV, .3)
        for j in range(3):
            k.pipe([(-.03, 1.03 + .02 * j, -.1), (0, 1.02 + .02 * j, -.122), (.03, 1.17 - .02 * j, -.1), (0, 1.18 - .02 * j, -.12)], .0065, "moulded",
                   (.82, .80, .74), .2, 4, closed=True)


# ---- shore objects -------------------------------------------------------------------------------------------------
def _fish_pair(k, x, y, z, key, tier):
    """Two dried cod tied at the tails and slung over a pole that runs along Z."""
    tint = k.choice(key + "c", ((.80, .71, .54), (.71, .64, .51), (.84, .76, .60), (.68, .65, .58), (.76, .62, .43)))
    if k.detail == 1:
        w = .11; k.grid(np.array([[(x - w, y - .62, z), (x, y - .62, z - .1), (x + w, y - .62, z), (x, y - .62, z + .1)][::-1],
                                  [(x - .03, y + .02, z), (x, y + .02, z - .03), (x + .03, y + .02, z), (x, y + .02, z + .03)][::-1]]), "moulded",
                                  tint, .4, 60, close=True)
        return
    for s in (-1, 1):
        L = k.rand(f"{key}{s}", .52, .74); twist = k.rand(f"{key}{s}t", -.9, .9); f = L / .62
        # y, half width, half thickness, x of the centre: tail fin, wrist, back, belly flap, open collar
        rows = [(-L, .064 * f, .040 * f, .085), (-L * .77, .092 * f, .048 * f, .085), (-L * .42, .056 * f, .034 * f, .075),
                (-L * .27, .054 * f, .018 * f, .07), (-.08, .014, .011, .045), (.07, .072 * f, .002, .012)]
        c, q = np.cos(twist), np.sin(twist)
        g = [[(x + s * cx + a * q * w + b * c * t, y + yy + (.035 * (a > 0) if i == 0 else 0), z + a * c * w - b * q * t) for a,
              b in ((1, 0), (0, 1), (-1, 0), (0, -1))] for i, (yy, w, t, cx) in enumerate(rows)]
        g = np.array(g); up = np.cross(g[1, 1] - g[1, 0], g[1, 2] - g[1, 1])[1] > 0; g = g if up else g[:, ::-1]
        shade = k.rand(f"{key}{s}s", .85, 1.1); t = tuple(v * shade for v in tint)
        k.grid(g, "moulded", t, .45, 70, close=True); k.poly(g[0][::-1], "moulded", (.40, .27, .18), .5)


def drying_rack(k):
    """Fish rack of round poles, 12 m along X and 6 m deep, about half full of cod."""
    d = k.detail; X, Z = 5.8, 2.75; y1, y2 = 2.95, 4.25
    for i in range(5):                                                 # frames
        x = -X + i * X / 2
        for j, z in enumerate((-Z, 0, Z)):
            _pole(k, (x + k.rand(f"a{i}{j}", -.05, .05), -1.4, z * 1.06), (x, y2 + (.12 if j == 1 else .3), z * .97), .075, f"post{i}{j}")
        for y in (y1, y2):
            _pole(k, (x + .1, y - .08, -Z - .35), (x + .1, y - .08, Z + .35), .062, f"cross{i}{y}")
        if i % 2 == 0:
            _pole(k, (x - .1, .2, -Z), (x - .1, y1 + .2, 0), .045, f"b1{i}"); _pole(k, (x - .1, .2, Z), (x - .1, y1 + .2, 0), .045, f"b2{i}")
        if d == 0:                                                     # lashings
            for j, z in enumerate((-Z, 0, Z)):
                for y in (y1, y2):
                    for q in (-.03, 0, .03):
                        k.lathe([(.06, -.013), (.093, 0), (.06, .013)], "moulded", (.30, .33, .36), .4, 8,
                                (x + .012, y - .08 + q, z * (.985 if y == y2 else 1.0)))
    for y in (y1, y2):
        for j, z in enumerate((-Z + .1, 0, Z - .1)):
            _pole(k, (-X - .35, y + .035, z), (.1, y + .035, z), .055, f"l{y}{j}")
            _pole(k, (-.1, y + .035, z + .1), (X + .35, y + .035, z + .1), .055, f"m{y}{j}")
    for s in (-1, 1):
        for i in range(4):
            a, b = -X + i * X / 2, -X + (i + 1) * X / 2; a, b = (a, b) if (i + (s > 0)) % 2 else (b, a)
            _pole(k, (a, .3, s * (Z * 1.04 + .1)), (b, y2 - .2, s * (Z + .1)), .042, f"x{s}{i}")
    # loose poles that carry the fish
    n = 24
    for t, y in enumerate((y2, y1)):
        for i in range(n):
            key = f"h{t}{i}"; x = -X + .12 + i * (2 * X - .1) / (n - 1) + k.rand(key, -.06, .06)
            load = i < 11 if t == 0 else 8 < i < 13
            if t == 1 and not load and i % 3:
                continue
            _pole(k, (x, y + .125, -Z - .4 + k.rand(key + "a", -.1, .1)),
                  (x + k.rand(key + "b", -.05, .05), y + .125, Z + .4 + k.rand(key + "c", -.1, .1)), .032, key, sides=(6, 3, 3), bend=.006)
            if not load:
                continue
            m = 16; half = i == (9 if t else 10)
            if d == 2:
                zz = (-1.3, 2.3) if half else (0, 4.7); k.box((x, y - .22, zz[0]), (.2, .6, zz[1]), "moulded", (.60, .51, .38), .4, cell=9); continue
            for j in range(m // 2 if half else m):
                z = -Z + .22 + j * (2 * Z - .44) / (m - 1) + k.rand(f"{key}{j}z", -.04, .04)
                if k.rand(f"{key}{j}gap") > .06 and min(abs(z - q) for q in (-Z, 0, Z)) > .09:
                    _fish_pair(k, x, y + .125, z, f"{key}{j}", t)


def boat_ashore(k):
    """Small clinker boat, keel up, on two trestles with its oars beside it."""
    d = k.detail; top = .60
    for z in (-1.15, 1.15):
        if d == 2:
            k.box((0, top / 2, z), (1.5, top, .1), "timber", (.6, .56, .5), .5); continue
        k.beam((-.95, top - .06, z), (.95, top - .06, z), .1, .12, "timber", (.62, .57, .50), .5)
        for x in (-.72, .72):
            for s in (-1, 1):
                k.beam((x, top - .1, z + s * .03), (x * 1.08, -.6, z + s * .42), .08, .05, "timber", (.58, .53, .46), .5, up=(1, 0, 0))
            if d == 0:
                k.beam((x * 1.04, .2, z - .3), (x * 1.04, .2, z + .3), .03, .09, "timber", (.58, .53, .46), .5)
        if d == 0:
            k.beam((-.74, .24, z + .02), (.74, .24, z + .02), .03, .09, "timber", (.58, .53, .46), .5)
    with k.at((0, top + .665, 0), yaw=2, roll=178.5):
        _rowboat(k, (.70, .71, .67), (.11, .27, .40), (.66, .52, .38))
    _oar(k, (-1.25, .05, 1.9), (-.86, .98, -1.35)); _oar(k, (-1.42, .05, 1.65), (-.98, .82, -1.6))
    _coil(k, (1.45, .0, .55), .30, 6, .018, (.20, .36, .42))
    if d == 1:
        k.cylinder((1.35, 0, -.75), (1.35, .28, -.75), .13, "metal", (.66, .67, .67), .4, 7, .16)
    if d == 0:
        k.lathe([(0, .02), (.12, .02), (.125, 0), (.155, .27), (.165, .27), (.165, .285), (.145, .285), (.118, .04), (0, .04)], "metal",
                (.66, .67, .67), .4, 16, (1.35, 0, -.75))
        t = np.linspace(0, np.pi, 9)
        k.pipe([(1.35 + .155 * np.cos(a), .27 - .10 * np.sin(a), -.75 + .13 * np.sin(a)) for a in t], .005, "metal", GALV, .4, 4)
        with k.using(snow=.3):                                         # painter hanging down to the coil
            k.pipe([(1.46, .02, .28), (1.40, .02, .12), (1.27, .025, .0), (1.12, .06, -.10), (1.0, .17, -.18), (.91, .36, -.26), (.85, .62, -.33)],
                   .018, "moulded", (.20, .36, .42), .4, 6)
    _buoy(k, (1.35, .21, -1.35), .2, ORANGE, (.4, .5, .8))


def crates_pile(k):
    """Harbour clutter: fish boxes, pallets, rope, buoys, a net and barrels on 4 x 3 m."""
    d = k.detail; grey, blue, yellow = (.60, .63, .64), (.13, .30, .47), (.74, .56, .16)
    for i in range(4):
        _pallet(k, (-1.35 + k.rand(f"px{i}", -.03, .03), .144 * i, .72), k.rand(f"py{i}", -4, 4), f"p{i}")
    stack = [(-1.63, .576, .95, 2, 3, grey, 0), (-1.10, .576, .93, -3, 2, blue, 1), (-.02, 0, .95, 4, 5, blue, 0), (.60, 0, .98, -2, 3, grey, 1),
             (.03, 0, .12, 87, 2, yellow, 0)]
    for s, (x, y, z, yaw, n, tint, fill) in enumerate(stack):
        w, h, e = (.50, .24, .80) if s < 2 else (.56, .29, .84)
        with k.at((x, y, z)):
            for i in range(n):
                with k.at((k.rand(f"cx{s}{i}", -.015, .015), i * (h - .012), k.rand(f"cz{s}{i}", -.015, .015)), yaw + k.rand(f"cy{s}{i}", -2, 2)):
                    _tub(k, (0, 0, 0), (w, h, e), tint if k.rand(f"ct{s}{i}") < .8 else grey, fill=fill and i == n - 1)
    with k.at((.72, .30, -.02), yaw=24, roll=-52):                     # one box fallen against the stack
        _tub(k, (0, 0, 0), (.56, .29, .84), ORANGE)
    _barrel(k, (1.42, 0, .98), (.10, .24, .44)); _barrel(k, (1.72, 0, .38), (.46, .15, .10), "painted-steel")
    with k.at((1.35, .29, -.62), yaw=62, pitch=90):
        _barrel(k, (0, -.44, 0), (.12, .26, .43))
    # net heap
    n, m = _lod(k, (44, 9), (12, 4), (7, 2)); a = np.arange(n) * 2 * np.pi / n; q = np.linspace(1, 0, m + 1); c = np.array([-.95, 0, -.62])

    def heap(a, q, lift=0.0):
        a, q = np.broadcast_arrays(np.asarray(a, float), np.asarray(q, float)); x, z = .98 * q * np.sin(a), .72 * q * np.cos(a)
        h = .58 * np.sqrt(np.maximum(1 - q ** 2.4, 0)); w = _wave(k, np.stack([x, 0 * x, z], -1), "net", .42)
        fold = (.055 * np.sin(9 * a + 2.5 * np.sin(2 * a)) + .035 * np.sin(17 * a + 4 * q)) * q * q       # hangs in pleats at the foot
        return c + np.stack([x * (1 + .1 * w + fold), h * (1 + .30 * w + .5 * fold) + lift - .01, z * (1 + .1 * w + fold)], -1)
    with k.using(snow=.45):
        k.grid(heap(a[None], q[:, None]), "moulded", (.09, .17, .145), .6, 70, close=True)
        for i in range(_lod(k, 30, 0)):                                # the meshes: two families of twine crossing at a slant
            for s in (-1, 1):
                t = np.linspace(1.0, .16, 10)
                k.pipe(heap(i * 2 * np.pi / 30 + s * (1 - t) * 1.5, t, .010), .0075, "moulded", (.22, .40, .33), .5, 3, caps=False)
    if d == 0:
        for i in range(9):                                             # loose folds of rope over the heap
            t = np.linspace(0, 1, 15); s = k.rand(f"ta{i}", 0, 6.28); u = k.rand(f"tb{i}", -.8, .8)
            p = np.stack([np.cos(s) * u - np.sin(s) * (2 * t - 1) * np.sqrt(1 - u * u), np.sin(s) * u + np.cos(s) * (2 * t - 1) * np.sqrt(1 - u * u)],
                         1)
            p += .07 * np.stack([np.sin(t * 9 + i), np.cos(t * 7 + 2 * i)], 1); rr = np.minimum(np.hypot(p[:, 0], p[:, 1]), 1)
            k.pipe(heap(np.arctan2(p[:, 0], p[:, 1]), rr, .012), k.rand(f"tr{i}", .009, .017), "moulded",
                   k.choice(f"tc{i}", ((.16, .33, .27), (.10, .20, .18), (.20, .38, .30), (.26, .36, .34))), .5, 4, caps=False)
        t = np.linspace(-.3, 4.6, 34); line = heap(t, .72 + .12 * np.sin(t * 2.6), .035)
        k.pipe(line, .013, "moulded", (.62, .60, .50), .4, 5)
        for i in range(1, 33, 2):                                      # cork line
            v = line[i + 1] - line[i - 1]; v /= np.linalg.norm(v)
            k.cylinder(line[i] - v * .06, line[i] + v * .06, .043, "moulded", (.80, .44, .14) if i % 4 == 1 else (.76, .70, .52), .3, 8)
    for i, (x, y, z, r, t, ax) in enumerate(((.42, .24, -1.02, .24, ORANGE, (.8, .5, -.2)), (.02, .18, -1.32, .18, (.74, .20, .12), (-.5, .7, -.4)),
                                             (-.12, .16, -.78, .16, (.80, .74, .60), (.2, .9, .3)))):
        _buoy(k, (x, y, z), r, t, ax)
    _coil(k, (.95, .0, -1.22), .27, 9, .020, ROPE, "c1")
    if d < 2:
        with k.at((-1.62, 1.29, .95), yaw=2):
            _coil(k, (0, .0, 0), .19, 5, .014, (.18, .38, .50), "c2")


def snowmobile_sled(k):
    """Parked snowmobile with a loaded qamutik on a tow bar; the nose points to -Z."""
    d = k.detail
    with k.at((0, 0, -1.95)):
        _snowmobile(k)
        _qamutik(k)
        k.pipe([(-.33, .46, 2.42), (0, .40, 1.75), (.33, .46, 2.42)], _lod(k, .022, .024, .035), "metal", (.45, .46, .46), .4, _lod(k, 8, 3, 3))
        _bar(k, (0, .40, 1.78), (0, .40, 1.44), .024, "metal", (.45, .46, .46), .4)


def _snowmobile(k):
    d = k.detail; paint, black, plate = (.62, .12, .07), (.075, .075, .08), (.30, .31, .32); n = _lod(k, 20, 12, 5)
    # track: a rubber belt round two rows of wheels
    belt = [(-.40, .36), (-.42, .27), (-.33, .16), (-.12, .045), (.15, .025), (1.05, .025), (1.22, .06), (1.33, .16), (1.33, .27), (1.24, .36),
            (1.08, .40), (-.25, .43)]
    path = np.array([(0, y, z) for z, y in (belt if d == 0 else belt[1::2])])
    _ribbon(k, path, .40, .03, "moulded", black, .35, closed=True)
    if d == 0:
        ring = np.concatenate([path, path[:1]]); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        for i in range(44):
            u = (i + .5) * s[-1] / 44; p = np.array([np.interp(u, s, ring[:, j]) for j in range(3)])
            e = np.array([np.interp(u + .02, s, ring[:, j]) for j in range(3)]) - p
            e /= np.linalg.norm(e); o = np.cross(e, (1, 0, 0))
            o = o if (p + o * .01 - (0, .22, .45))[1:] @ (p - (0, .22, .45))[1:] > (p - (0, .22, .45))[1:] @ (p - (0, .22, .45))[1:] else -o
            k.beam(p + o * .012, p + o * .05, .37, .022, "moulded", (.09, .09, .095), .4, up=e) if p[1] < .39 else None
        for x in (-.17, .17):
            for z, y, r in ((1.17, .215, .15), (.75, .13, .085), (.4, .13, .085), (.05, .15, .085), (-.2, .26, .1)):
                k.cylinder((x - .02, y, z), (x + .02, y, z), r, "moulded", (.16, .16, .17), .3, 14)
                k.cylinder((x - .028, y, z), (x + .028, y, z), r * .35, "metal", GALV, .3, 8)
            k.beam((x * .6, .10, 1.1), (x * .6, .10, -.15), .03, .06, "metal", (.5, .5, .5), .3)
            k.beam((x * .8, .14, .1), (x * .8, .43, .55), .035, .035, "painted-steel", (.45, .12, .08), .2)
    # tunnel, running boards, seat
    k.box((0, .47, .55), (.47, .05, 1.75), "metal", plate, .25)
    for s in (-1, 1):
        k.box((s * .235, .39, .5), (.02, .15, 1.6), "metal", plate, .25)
        k.box((s * .37, .315, .35), (.27, .03, 1.25), "metal", plate, .3) if d < 2 else None
        if d == 0:
            k.pipe([(s * .5, .325, -.3), (s * .51, .335, .9), (s * .25, .36, 1.02)], .016, "metal", plate, .3, 6)
            for i in range(8):
                k.box((s * .37, .333, -.18 + i * .15), (.22, .012, .025), "metal", GALV, .3)
    seat = [(-.12, 0, .62, .13, .10), (.0, 0, .64, .17, .135), (.3, 0, .63, .185, .13), (.62, 0, .65, .19, .15), (.72, 0, .70, .185, .20),
            (1.05, 0, .71, .18, .205), (1.17, 0, .67, .16, .16)]
    _loft(k, seat if d < 2 else seat[::3], "moulded", (.10, .10, .11), .3, n, 3.2, 65)
    if d == 0:
        _loft(k, [(.66, 0, .60, .197, .035), (1.15, 0, .60, .185, .035)], "moulded", paint, .25, 12, 5)
    # engine cover: belly pan, painted hood, side vents
    pan = [(-1.22, 0, .43, .15, .06), (-1.1, 0, .42, .28, .10), (-.8, 0, .42, .37, .13), (-.35, 0, .43, .36, .13), (-.05, 0, .45, .27, .10)]
    hood = [(-1.27, 0, .53, .11, .045), (-1.18, 0, .555, .24, .085), (-1.0, 0, .59, .335, .135), (-.75, 0, .64, .385, .195),
            (-.48, 0, .695, .375, .25), (-.22, 0, .73, .30, .26), (.0, 0, .73, .20, .19)]
    _loft(k, pan if d == 0 else pan[::2], "moulded", black, .3, n, 2.8); _loft(k, hood if d < 2 else hood[::2], "moulded", paint, .22, n, 2.5, 60)
    if d == 0:
        for s in (-1, 1):
            with k.at((s * .372, .60, -.56), yaw=90 * s, pitch=-6):
                k.box((0, .02, -.01), (.34, .15, .05), "moulded", black, .3)
                for i in range(4):
                    k.box((0, -.03 + i * .035, .018), (.30, .012, .02), "moulded", (.20, .20, .21), .3)
            k.beam((s * .33, .80, -.62), (s * .22, .70, -1.10), .05, .012, "moulded", (.80, .80, .78), .2, up=(s * .5, 1, 0))
            with k.at((s * .135, .60, -1.205), yaw=180 + 16 * -s, pitch=-14):
                k.box((0, 0, 0), (.19, .085, .06), "moulded", black, .2); k.box((0, 0, .026), (.16, .06, .03), "glass", (.55, .57, .55), .12)
        k.box((0, .505, -1.25), (.34, .035, .09), "moulded", black, .3)
        k.pipe([(-.22, .42, -1.18), (-.2, .44, -1.36), (.2, .44, -1.36), (.22, .42, -1.18)], .02, "moulded", black, .3, 7)
    # windscreen
    if d < 2:
        a = np.linspace(-1.15, 1.15, _lod(k, 11, 5)); v = np.linspace(0, 1, _lod(k, 5, 2))[:, None]
        g = np.stack([-np.broadcast_to((.33 - .07 * v) * np.sin(a), (len(v), len(a))), .84 + .34 * v * (1 - .22 * np.abs(a) ** 2),
                      -.60 + .28 * v + (1 - np.cos(a)) * .22], -1)
        k.grid(g, "glass", (.10, .13, .15), 0, 80, both=True)
        k.pipe(g[-1] + (0, .004, 0), .009, "moulded", black, .2, _lod(k, 5, 3), caps=False)
    # steering
    k.pipe([(0, .85, -.28), (0, 1.03, -.12)], .035, "moulded", black, .2, _lod(k, 8, 3, 3))
    bar = [(-.38, 1.05, .02), (-.2, 1.06, -.08), (.2, 1.06, -.08), (.38, 1.05, .02)]
    k.pipe(bar, _lod(k, .013, .02, .03), "metal", black, .2, _lod(k, 7, 3, 3))
    if d == 0:
        k.box((0, 1.06, -.1), (.16, .07, .1), "moulded", black, .2)
        for s in (-1, 1):
            k.pipe([(s * .25, 1.058, -.053), (s * .385, 1.05, .022)], .021, "moulded", black, .3, 8)
            k.pipe([(s * .22, 1.045, -.09), (s * .36, 1.03, -.055)], .007, "metal", GALV, .2, 5)
            k.pipe([(s * .16, .98, -.22), (s * .34, 1.10, -.25)], .012, "moulded", black, .2, 5)
            with k.at((s * .40, 1.12, -.26), yaw=-14 * s):
                k.box((0, 0, 0), (.13, .085, .03), "moulded", black, .2)
        k.box((0, .98, -.27), (.2, .1, .06), "moulded", black, .2)
    # skis
    for s in (-1, 1):
        x = s * .50; ski = [(x, .23, -1.66), (x, .17, -1.60), (x, .10, -1.50), (x, .05, -1.36), (x, .03, -1.18), (x, .03, -.62), (x, .06, -.52)]
        _ribbon(k, ski if d == 0 else ski[::3], .15, .025, "moulded", black, .3)
        k.pipe([(x, .05, -.98), (x * .92, .40, -.86)], .028, "painted-steel", plate, .3, _lod(k, 8, 3, 3))
        if d == 0:
            k.pipe([(x, .05, -1.48), (x, .13, -1.36), (x, .22, -1.58)], .013, "moulded", paint, .2, 6)
            k.box((x, .07, -.98), (.08, .08, .18), "metal", plate, .3)
            k.box((x, .012, -.95), (.02, .02, .6), "metal", GALV, .4)
            for y, z0 in ((.27, -.98), (.40, -.90)):
                for z1 in (-1.0, -.55):
                    k.pipe([(x * .94, y - .02, -.92), (s * .2, y + .05, z1)], .014, "painted-steel", paint, .2, 6, caps=False)
            k.cylinder((x * .86, .30, -.88), (s * .27, .56, -.80), .026, "metal", GALV, .2, 8)
            k.lathe([(.042, .08), (.05, .1), (.042, .12), (.05, .14), (.042, .16), (.05, .18), (.042, .2), (.05, .22), (.042, .24)], "painted-steel",
                    (.70, .60, .12), .2, 10, (x * .86, .30, -.88), (s * .27 - x * .86, .26, .08))
    # tail
    if d < 2:
        k.box((0, .22, 1.49), (.40, .40, .016), "moulded", black, .4)
        for pts in ([(-.21, .5, .95), (-.21, .62, 1.02), (-.21, .62, 1.44), (.21, .62, 1.44), (.21, .62, 1.02), (.21, .5, .95)],
                    [(-.21, .5, 1.4), (-.21, .62, 1.44)], [(.21, .5, 1.4), (.21, .62, 1.44)]):
            k.pipe(pts, .014, "metal", black, .3, _lod(k, 6, 3))
    if d == 0:
        for x in (-.1, 0, .1):
            k.pipe([(x, .62, 1.2), (x, .62, 1.44)], .01, "metal", black, .3, 5)
        k.box((0, .55, 1.44), (.26, .06, .04), "glass", (.42, .04, .03), .1); k.box((0, .41, 1.44), (.1, .06, .12), "metal", plate, .3)
        with k.at((.0, .635, 1.31), yaw=90):                           # fuel can on the rack
            _jerrycan(k, (.62, .12, .08))


def _jerrycan(k, tint):
    if k.detail:
        k.box((0, .19, 0), (.17, .38, .30), "moulded", tint, .3); return
    with k.at((0, .0, 0), pitch=-90):
        _loft(k, [(0, 0, 0, .075, .14), (.02, 0, 0, .085, .15), (.32, 0, 0, .085, .15), (.36, 0, .01, .07, .125)], "moulded", tint, .3, 16, 6, 30)
    k.pipe([(0, .35, -.09), (0, .42, -.07), (0, .42, .05), (0, .35, .07)], .014, "moulded", tint, .3, 6)
    k.cylinder((0, .34, .10), (0, .40, .13), .03, "moulded", BLACK, .2, 10)


def _qamutik(k):
    d = k.detail; wood = (.80, .70, .54); z0, z1 = 2.32, 5.5; line = (.22, .38, .46)
    run = [(.62, z0), (.50, z0 + .05), (.36, z0 + .14), (.23, z0 + .28), (.14, z0 + .48), (.10, z0 + .75), (.10, z1)]
    for s in (-1, 1):
        x = s * .40
        _ribbon(k, [(x, y, z) for y, z in (run if d == 0 else run[::3])], .05, .19, "timber", wood, .4)
        if d == 0:
            k.box((x, .004, (z0 + .8 + z1) / 2), (.055, .02, z1 - z0 - .8), "moulded", (.75, .75, .72), .3)
    n = _lod(k, 15, 0, 0); zz = np.linspace(z0 + .62, z1 - .1, max(n, 2))
    if d:
        k.box((0, .215, (z0 + .55 + z1) / 2), (.98, .035, z1 - z0 - .55), "timber", wood, .45, along="x")
    for i in range(n):
        k.box((k.rand(f"q{i}", -.012, .012), .213, zz[i]), (.98 + k.rand(f"w{i}", -.03, .03), .028, .125), "timber",
              tuple(c * k.rand(f"t{i}", .85, 1.05) for c in wood), .45, along="x")
        for s in (-1, 1):                                              # lashing through the runner
            x = s * .40
            k.pipe([(x - .05, .235, zz[i]), (x + .05, .235, zz[i]), (x + .036, .10, zz[i]), (x - .036, .10, zz[i])], .008, "moulded", line, .3, 4,
                   closed=True)
    if d < 2:                                                          # handles at the back
        for s in (-1, 1):
            k.beam((s * .38, .2, z1 - .22), (s * .36, 1.02, z1 - .02), .045, .06, "timber", wood, .4, up=(1, 0, 0))
        k.box((0, 1.0, z1 - .025), (.86, .07, .04), "timber", wood, .4, along="x")
        k.box((0, .62, z1 - .115), (.74, .08, .028), "timber", wood, .4, along="x")
    # load: canvas bundle under a lashing, box, fuel can
    canvas = [(3.25, .0, .40, .30, .13), (3.33, .0, .44, .38, .20), (3.7, .01, .48, .40, .25), (4.15, -.01, .50, .405, .27), (4.5, .0, .46, .39, .23),
              (4.6, 0, .42, .31, .14)]
    _loft(k, canvas if d == 0 else canvas[::2] + canvas[-1:], "moulded", (.36, .38, .29), .45, _lod(k, 26, 9, 6), 3.6, 60,
          ("canvas", .028, .55) if d == 0 else None)
    if d == 0:
        t = np.arange(20) * 2 * np.pi / 20; ex = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .555; ey = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .555
        for a, b in ((3.5, 3.95), (3.95, 3.5), (4.0, 4.4), (4.4, 4.0)):
            q = [(a + (b - a) * (c + 1) / 2) for c in np.cos(t)]; w = np.interp(q, [c[0] for c in canvas], [c[3] for c in canvas])
            h = np.interp(q, [c[0] for c in canvas], [c[4] for c in canvas]); y = np.interp(q, [c[0] for c in canvas], [c[2] for c in canvas])
            p = np.stack([w * ex, y + h * ey, np.array(q)], 1); o = np.stack([ex, ey, 0 * ex], 1)
            p += o * (_wave(k, p, "canvas", .55)[:, None] * .028 + .008)
            k.pipe(p, .009, "moulded", line, .3, 5, closed=True)
    k.box((-.18, .40, 4.93), (.46, .34, .44), "timber", (.70, .58, .42), .4, along="x")
    if d == 0:
        for y in (.28, .52):
            for s in (-1, 1):
                k.box((-.18, y, 4.93 + s * .228), (.50, .05, .022), "timber", (.62, .50, .36), .4, along="x")
        k.box((-.18, .585, 4.93), (.50, .03, .49), "timber", (.62, .50, .36), .4, along="x")
    with k.at((.24, .228, 4.92)):
        _jerrycan(k, (.16, .28, .20)) if d < 2 else None
    if d == 0:
        k.pipe([(.12, .30, 3.02), (.30, .27, 2.98), (.34, .26, 3.1), (.1, .27, 3.16), (-.2, .26, 3.05), (-.28, .28, 3.14), (.0, .29, 3.2)], .012,
               "moulded", ORANGE, .3, 5)


# ---- water ---------------------------------------------------------------------------------------------------------
def _bollard(k, x, y, z, tint=(.13, .13, .14), s=1.0):
    full = [(.24, 0), (.24, .04), (.13, .07), (.115, .28), (.19, .36), (.20, .42), (.15, .47), (0, .49)]
    k.lathe([(r * s, h * s) for r, h in (full if k.detail == 0 else [full[0], full[3], full[5], full[7]] if k.detail == 1 else [(.17, 0), (.17, .45),
            (0, .45)])],
            "painted-steel", tint, .5, _lod(k, 16, 7, 4), (x, y, z))


def jetty_timber(k):
    """Timber pier, 24 m from the shore (+Z) to a T-head; deck at 1.8 m."""
    d = k.detail; Y, W = 1.8, 4.0; pile, plank = (.46, .40, .34), (.74, .70, .64)
    rows = [(z, (-1.65, 1.65)) for z in (11.2, 8.2, 5.2, 2.2, -.8, -3.8, -6.8)] + [(z, (-5.5, -1.9, 1.9, 5.5)) for z in (-8.35, -11.55)]
    for i, (z, xs) in enumerate(rows):
        for j, x in enumerate(xs):
            lx = k.rand(f"l{i}{j}", -.10, .10)
            with _grain(k, f"{i}{j}"):
                k.pipe([(x + lx, -6.2, z + k.rand(f"m{i}{j}", -.1, .1)), (x, Y - .52, z)], .15 * k.rand(f"r{i}{j}", .92, 1.1), "timber", pile, .55,
                       _lod(k, 12, 6, 4), caps=d == 0)
        wide = xs[-1] + .3
        for s in ((-.19, .19) if d == 0 else (0,)):                     # pair of cap beams bolted to the piles
            k.box((0, Y - .52, z + s), (2 * wide, .28, .13 if d == 0 else .4), "timber", pile, .5, along="x")
        if d < 2:
            for a, b in zip(xs, xs[1:]):
                k.beam((a, -.9, z - .2), (b, Y - .75, z - .2), .07, .17, "timber", pile, .55)
                k.beam((a, Y - .75, z + .2), (b, -.9, z + .2), .07, .17, "timber", pile, .55)
        if d == 0:
            for x in xs:
                for s in (-1, 1):
                    k.cylinder((x, Y - .52, z + s * .25), (x, Y - .52, z + s * .285), .028, "painted-steel", RUST, .7, 6)
    if d < 2:
        for s in (-1, 1):
            for i in range(0, 6, 1):
                z0, z1 = 11.2 - 3 * i, 8.2 - 3 * i; a, b = (-1.0, Y - .8) if i % 2 else (Y - .8, -1.0)
                k.beam((s * 1.86, a, z0), (s * 1.86, b, z1), .07, .16, "timber", pile, .55)
    for x in _lod(k, (-1.7, -.6, .6, 1.7), (-1.7, 1.7), (-1.7, 1.7)):   # stringers
        k.box((x, Y - .23, 2.1), (.14, .30, 19.9), "timber", (.52, .46, .40), .5, along="z")
    for z in _lod(k, (-8.35, -9.4, -10.5, -11.55), (-8.35, -11.55), (-8.35, -11.55)):
        k.box((0, Y - .23, z), (11.9, .30, .14), "timber", (.52, .46, .40), .5, along="x")
    # deck
    if d == 0:
        p = .205; n = int((12 + 7.85) / p)
        for i in range(n):
            key = f"p{i}"; g = k.rand(key + "g", .86, 1.08); h = k.rand(key + "h", -.006, .006)
            k.box((k.rand(key, -.03, .03), Y - .035 + h, 12 - (i + .5) * p), (W + k.rand(key + "w", -.05, .08), .06, p - .018), "timber",
                  tuple(c * g for c in plank), .5, along="x", cell=2.1)
        n = int(12.1 / p)
        for i in range(n):
            key = f"t{i}"; g = k.rand(key + "g", .86, 1.08)
            k.box((-6.05 + (i + .5) * p, Y - .035 + k.rand(key + "h", -.006, .006), -9.95), (p - .018, .06, 4.1 + k.rand(key + "w", -.04, .06)),
                  "timber", tuple(c * g for c in plank), .5, along="z", cell=2.1)
    else:
        k.box((0, Y - .035, 2.08), (W, .06, 19.84), "timber", plank, .5, along="x")
        k.box((0, Y - .035, -9.95), (12.1, .06, 4.1), "timber", plank, .5, along="z")
    # toe rails on blocks
    edges = [((s * 1.9, 11.9), (s * 1.9, -7.8)) for s in (-1, 1)] + [((s * 2.1, -7.95), (s * 5.95, -7.95)) for s in (-1, 1)] + [((s * 5.95, -8.1),
            (s * 5.95, -11.9)) for s in (-1, 1)] + [((-5.8, -11.93), (5.8, -11.93))]
    for (x0, a), (x1, b) in edges:
        k.beam((x0, Y + .17, a), (x1, Y + .17, b), .14, .14, "timber", (.62, .57, .50), .5)
        L = np.hypot(x1 - x0, b - a); m = int(L / 1.6)
        for i in range(m + 1 if d == 0 else 0):
            t = (.2 + i * (L - .4) / m) / L
            k.box((x0 + (x1 - x0) * t, Y + .045, a + (b - a) * t), (.14, .11, .3) if x0 == x1 else (.3, .11, .14), "timber", (.55, .5, .44), .5)
    for x, z in ((-1.5, 4), (1.5, 4), (-1.5, -4.0), (1.5, -4.0), (-5.4, -11.35), (0, -11.35), (5.4, -11.35)):
        _bollard(k, x, Y, z)
    # fenders and ladders
    with k.using(snow=.5):
        for i, x in enumerate((-4.7, -2.8, -.95, .95, 2.8, 4.7)):
            _tyre(k, (x, .82 + k.rand(f"ty{i}", -.08, .08), -12.18), (0, 0, 1), .47, Y - .02) if d < 2 else None
        for s in (-1, 1):
            for z in (-9.2, -10.9):
                _tyre(k, (s * 6.24, .85, z), (1, 0, 0), .47, Y - .02) if d < 2 else None
        for x in (-3.75, 0, 3.75) if d < 2 else ():                      # rubbing timbers
            k.box((x, .1, -12.12), (.24, 3.2, .2), "timber", (.42, .37, .32), .6, along="y")
    for x, z, yaw in ((2.06, -5.3, 90), (1.85, -12.12, 180)):
        with k.at((x, 0, z), yaw=yaw):
            with k.at((0, 0, .06)):
                _ladder(k, -1.6, Y + .05, .45, (.55, .54, .52), .026, hoop=.95 if d < 2 else 0)
    # lamp at the head
    k.box((4.9, Y + .06, -8.6), (.36, .12, .36), "concrete", CONC, .3) if d < 2 else None
    k.lathe([(.07, 0), (.05, 3.4), (.05, 3.7), (0, 3.7)], "painted-steel", (.16, .24, .22), .35, _lod(k, 10, 5, 3), (4.9, Y, -8.6))
    k.lathe([(0, 3.62), (.07, 3.62), (.13, 3.95), (0, 3.95)], "glass", (.70, .62, .44), .6, _lod(k, 12, 6, 4), (4.9, Y, -8.6))
    k.lathe([(0, 3.94), (.24, 3.94), (.2, 4.0), (.06, 4.12), (0, 4.14)] if d == 0 else [(0, 3.94), (.24, 3.94), (0, 4.14)], "painted-steel",
            (.16, .24, .22), .35, _lod(k, 16, 7, 4), (4.9, Y, -8.6))
    # gear left on the deck
    if d < 2:
        _coil(k, (-4.7, Y, -10.9), .33, 9, .024, ROPE); _coil(k, (.55, Y, -11.0), .24, 6, .02, (.20, .36, .42), "j2")
        _buoy(k, (-5.35, Y + .2, -9.3), .2, ORANGE, (.5, .6, .4))
    if d == 0:
        with k.at((-4.5, Y, -8.75), yaw=6):
            for i in range(3):
                _tub(k, (0, i * .278, 0), (.84, .29, .56), ((.13, .30, .47), (.60, .63, .64), (.13, .30, .47))[i])
        with k.at((-3.5, Y, -8.75), yaw=-12):
            _tub(k, (0, 0, 0), (.84, .29, .56), (.74, .56, .16), fill=True)
        with k.at((4.9, Y + 1.25, -8.72), yaw=180):                   # life ring
            k.box((0, 0, .02), (.6, .75, .04), "painted-boards", (.80, .80, .77), .3)
            for i in range(8):
                a = np.linspace(i, i + 1, 4) * np.pi / 4
                k.pipe([(.24 * np.cos(q), .24 * np.sin(q), .1) for q in a], .055, "moulded", (.80, .20, .08) if i % 2 else (.86, .86, .83), .25, 8)


def jetty_concrete(k):
    """Concrete quay, 30 m along Z and 9 m wide, solid to the sea bed; deck at 1.8 m."""
    d = k.detail; Y, X, Z, B = 1.8, 4.5, 15.0, -7.0; m = 5; L = 2 * Z / m; face = (.72, .71, .68); slot = (-.36, .36, -1.9, .42)
    if d < 2:
        k.box((0, (Y - .12 + B) / 2, 0), (2 * X - 1.0, Y - .12 - B, 2 * Z - 1.0), "concrete", (.42, .41, .39), .5, cell=9)
        for i in range(m):                                             # cast sections with open joints
            zc = -Z + L * (i + .5); half = L / 2 - .02
            for s in (-1, 1):
                ladder = (i in (1, 3) and s < 0) or (i in (0, 2) and s > 0)
                with k.at((s * X, B, zc), yaw=90 * s):
                    hole = [(half + slot[0], slot[2] - B, half + slot[1], Y - B)] if ladder else ()
                    k.panel((-half, 0, 0), (half, 0, 0), (-half, Y - B, 0), "concrete", face, .35, holes=hole)
                    for e in (-1, 1):                                  # cheeks of the joint
                        if abs(zc - s * e * half) > Z - .1:
                            continue
                        with k.at((e * half, 0, 0), yaw=90 * e):
                            k.panel((0, 0, 0), (.5, 0, 0), (0, Y - B, 0), "concrete", (.5, .49, .47), .4) if e > 0 else k.panel((-.5, 0, 0),
                                    (0, 0, 0), (-.5, Y - B, 0), "concrete", (.5, .49, .47), .4)
                    if ladder:
                        with k.at((0, -B, 0)):
                            _recess(k, slot[0], slot[2], slot[1], Y, slot[3], "concrete", (.5, .49, .46), .45, skip="t")
                            with k.at((0, 0, -.10)):
                                _ladder(k, slot[2] + .1, Y - .06, .46, (.62, .56, .30), .026)
            holes = [(0 if s < 0 else 2 * X - slot[3], half + slot[0], slot[3] if s < 0 else 2 * X, half + slot[1]) for s,
                     on in ((-1, i in (1, 3)), (1, i in (0, 2))) if on]
            k.panel((-X, Y, zc + half), (X, Y, zc + half), (-X, Y, zc - half), "concrete", CONC, .3, holes=holes)
        for s in (-1, 1):
            with k.at((0, B, s * (Z - .02)), yaw=0 if s > 0 else 180):
                k.panel((-X, 0, 0), (X, 0, 0), (-X, Y - B, 0), "concrete", face, .35)
        k.panel((-X, B, -Z), (X, B, -Z), (-X, B, Z), "concrete", face, .4, cell=9)
    else:
        k.box((0, (Y + B) / 2, 0), (2 * X, Y - B, 2 * Z), "concrete", face, .35, cell=11)
    # kerbs with gaps at the ladders, painted at the sea end
    gaps = {-1: (-Z + 1.5 * L, -Z + 3.5 * L), 1: (-Z + .5 * L, -Z + 2.5 * L)}
    for s in (-1, 1):
        cuts = [-Z + .0] + [q for g in gaps[s] for q in (g - .6, g + .6)] + [Z] if d < 2 else [-Z, Z]
        for a, b in zip(cuts[::2], cuts[1::2]):
            _kerb(k, (s * (X - .16), Y, a), (s * (X - .16), Y, b))
    _kerb(k, (-X + .34, Y, -Z + .16), (X - .34, Y, -Z + .16))
    for s in (-1, 1):
        for i, z in enumerate((-13.2, -7.4 + s * .8, -.6, 5.6 + s, 11.8)):
            _bollard(k, s * (X - .75), Y, z, (.62, .50, .14) if i == 0 else (.14, .14, .15), 1.15)
    # fenders: timber posts with rubber cylinders on chains, tyres at the end
    for s in (-1, 1):
        for i in range(_lod(k, 5, 5, 0)):
            for e in (-1.9, 1.9):
                z = -Z + L * (i + .5) + e; k.box((s * (X + .09), .05, z), (.2, 3.3, .3), "timber", (.40, .35, .30), .6, along="y")
                if d == 0:
                    for y in (1.25, -.6):
                        k.box((s * (X + .195), y, z), (.03, .09, .36), "painted-steel", RUST, .7)
        for i in range(_lod(k, 5, 5, 0)):
            z = -Z + L * (i + .5) + .95 * (1 if i % 2 else -1)
            with k.using(snow=.4):
                _tyre(k, (s * (X + .17), .72, z), (1, 0, 0), .5, Y - .05)
    if d < 2:
        for x in (-3.2, -1.1, 1.1, 3.2):
            k.pipe([(x - .75, .75, -Z - .22), (x + .75, .75, -Z - .22)], .2, "moulded", (.09, .09, .095), .45, _lod(k, 14, 6))
            if d == 0:
                for e in (-1, 1):
                    k.pipe([(x + e * .75, .75, -Z - .22), (x + e * .95, 1.45, -Z + .0)], .022, "painted-steel", RUST, .7, 5)
    with k.at((1.9, Y, -8.6)):
        _harbour_crane(k)
    # lamps, cabinet, cargo
    for z in (-12.6, 3.4):
        with k.at((-3.35, Y, z)):
            k.lathe([(.16, 0), (.16, .03), (.075, .04), (.05, 5.2), (0, 5.2)] if d == 0 else [(.075, 0), (.05, 5.2), (0, 5.2)], "metal", GALV, .3,
                    _lod(k, 10, 5, 3))
            k.pipe([(0, 5.15, 0), (.4, 5.35, 0), (.95, 5.4, 0)], .035, "metal", GALV, .3, _lod(k, 7, 3, 3))
            k.box((1.15, 5.38, 0), (.6, .09, .26), "moulded", (.5, .52, .52), .3)
            if d < 2:
                k.box((1.18, 5.325, 0), (.46, .04, .2), "glass", (.72, .66, .5), .6)
    if d < 2:                                                          # cable trench and hatches in the deck
        k.box((-2.35, Y + .012, .6), (.42, .03, 27.4), "metal", (.42, .42, .41), .5, cell=3)
        for z in (-3.0, 7.6):
            k.box((.9, Y + .014, z), (1.1, .035, 1.1), "metal", (.46, .46, .45), .55)
    k.box((-3.35, Y + .6, 5.2), (.5, 1.2, .36), "painted-steel", (.24, .36, .34), .3)
    if d < 2:
        _coil(k, (3.0, Y, -12.4), .36, 9, .026, ROPE); _coil(k, (-3.0, Y, 9.9), .32, 7, .024, (.20, .36, .42), "q2")
        for i in range(3):
            _pallet(k, (-2.7, Y + .144 * i, -4.6), k.rand(f"qp{i}", -4, 4), f"qp{i}")
    if d == 0:
        k.box((-3.35, Y + 1.22, 5.2), (.58, .05, .44), "painted-steel", (.24, .36, .34), .3)
        k.box((-3.09, Y + .62, 5.2), (.02, .95, .28), "painted-steel", (.28, .42, .40), .3)
        with k.at((-2.62, Y + .43, -4.6), yaw=3):
            for x in (-.29, .29):
                for i in range(3 if x < 0 else 2):
                    _tub(k, (x, i * .278, 0), (.54, .29, .78), ((.60, .63, .64), (.13, .30, .47), (.60, .63, .64))[i], fill=i == (2 if x < 0 else 1))
        for x, z in ((-2.0, -6.2), (-1.5, -5.7)):
            _barrel(k, (x, Y, z), (.10, .24, .44))


def _kerb(k, a, b):
    """Chamfered concrete kerb between two points at deck level."""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); yaw = np.degrees(np.arctan2(b[0] - a[0], b[2] - a[2]))
    with k.at(a, yaw=yaw):
        k.prism([(-.15, -.01), (.15, -.01), (.15, .17), (.10, .22), (-.10, .22), (-.15, .17)] if k.detail == 0 else [(-.15, -.01), (.15, -.01),
                (.15, .22), (-.15, .22)], 0, L, "concrete", (.82, .78, .62), .4)


def _harbour_crane(k):
    """Pedestal crane with a knuckle-free box boom, about 7 m of reach over the west side."""
    d = k.detail; steel = "painted-steel"; yellow, dark = (.76, .52, .11), (.20, .21, .22)
    k.box((0, .12, 0), (1.9, .24, 1.9), "concrete", CONC, .3) if d < 2 else None
    k.lathe([(.72, .24), (.72, .30), (.50, .33), (.44, 2.3), (.62, 2.42), (.62, 2.56), (0, 2.56)] if d == 0 else [(.5, 0), (.46, 2.3), (.62, 2.5),
            (0, 2.5)], steel, yellow, .32, _lod(k, 24, 9, 6))
    if d == 0:
        for i in range(12):
            a = i * np.pi / 6; k.cylinder((.63 * np.cos(a), .30, .63 * np.sin(a)), (.63 * np.cos(a), .36, .63 * np.sin(a)), .03, "metal", GALV, .5, 6)
        with k.at((0, 0, .56)):
            _ladder(k, .3, 2.5, .4, yellow)
    with k.at((0, 2.56, 0), yaw=48):                                   # slewing part; the boom points to -Z here
        k.box((0, .08, .1), (1.3, .16, 2.1), steel, yellow, .32)
        for s in (-1, 1):
            with k.at((s * .26, 0, 0), yaw=90):
                k.prism([(-.60, .16), (.62, .16), (.30, 1.45), (.05, 1.55), (-.22, 1.35)], -.03, .03, steel, yellow, .32)
        k.box((0, .55, .92), (1.2, .85, .55), steel, dark, .35)         # machinery and counterweight
        # cab
        with k.at((-.98, .2, -.35)):
            k.box((0, .72, 0), (.86, 1.44, 1.15), steel, yellow, .28)
            if d < 2:
                for p, yaw, w in (((0, .92, -.575), 180, .70), ((-.43, .92, 0), 270, .92), ((.43, .92, .0), 90, .92)):
                    with k.at(p, yaw=yaw):
                        k.box((0, 0, .0), (w, .82, .03), "moulded", BLACK, .2); k.box((0, 0, .013), (w - .08, .74, .03), "glass", (.10, .14, .16), 0)
                k.box((0, 1.47, -.05), (.98, .06, 1.35), steel, yellow, .3)
        # boom, drawn along its own axis
        with k.at((0, 1.38, -.12), pitch=34):
            R = 7.2
            sec = [(-R, 0, 0, .10, .10), (-R * .55, 0, 0, .14, .17), (-R * .5, 0, 0, .15, .20), (0, 0, 0, .16, .20)]
            g = np.array([[(x + w * a, y + h * b, z) for a, b in ((1, -1), (1, 1), (-1, 1), (-1, -1))] for z, x, y, w, h in sec])
            k.grid(g, steel, yellow, .3, 25, close=True); k.poly(g[-1], steel, yellow, .3); k.poly(g[0][::-1], steel, yellow, .3)
            if d == 0:
                k.cylinder((-.13, -.02, -R + .02), (.13, -.02, -R + .02), .15, steel, dark, .4, 16)
                for q in (-.5, -2.4, -4.4, -6.5):
                    k.box((0, .22, q), (.16, .05, .1), steel, yellow, .3)
                k.pipe([(.17, .06, -.3), (.18, .06, -3.0), (.15, .03, -6.6)], .022, "moulded", BLACK, .2, 6)
        c, s = np.cos(np.radians(34)), np.sin(np.radians(34)); tip = np.array([0, 1.38 + 7.2 * s, -.12 - 7.2 * c])
        mid = np.array([0, 1.38 + 2.9 * s - .17 * c, -.12 - 2.9 * c])
        foot = np.array([0, .30, -.62]); h = foot + (mid - foot) * .55
        k.pipe([foot, h], .10, steel, yellow, .3, _lod(k, 14, 5, 3))
        k.pipe([h, mid], .06, "metal", (.80, .81, .81), .1, _lod(k, 12, 4, 3), caps=False)
        drop = 3.6; r = _lod(k, .012, .016, .03)
        for x in (-.07, .07) if d == 0 else (0,):
            k.pipe([tip + (x, -.05, -.12), tip + (x * .7, -drop, -.12)], r, "metal", dark, .3, _lod(k, 5, 3, 3), caps=False)
        with k.at(tip + (0, -drop, -.12)):
            k.box((0, -.14, 0), (.16, .34, .24), steel, (.72, .12, .08), .3)
            if d < 2:
                k.pipe([(0, -.3, 0), (0, -.45, 0), (0, -.52, .09), (0, -.65, .11), (0, -.75, .02), (0, -.72, -.09),
                        (0, -.63, -.12)] if d == 0 else [(0, -.3, 0), (0, -.72, 0)], .03, steel, dark, .3, _lod(k, 8, 3))


def buoy_navigation(k):
    """Floating north cardinal buoy: yellow body, black lattice top, two cones; about 5 m above the water."""
    d = k.detail; steel = "painted-steel"; yellow, black = (.80, .57, .08), (.10, .10, .105); n = _lod(k, 36, 14, 8)
    with k.at((0, 0, 0), roll=-2.2, pitch=1.5):
        under = (.16, .15, .11)
        k.lathe([(0, -1.0), (.95, -1.0), (1.28, -.72), (1.30, -.02)] if d < 2 else [(0, -1.0), (1.2, -.9), (1.30, -.02)], steel, under, .7, n)
        k.lathe([(1.30, -.02), (1.30, .16)], steel, (.27, .28, .13), .6, n)                     # weed at the waterline
        k.lathe([(1.30, .16), (1.30, .30), (1.40, .32), (1.40, .46), (1.30, .48), (1.30, .74), (1.22, .82), (.5, .90),
                 (0, .92)] if d == 0 else [(1.30, .16), (1.32, .74), (1.22, .82), (0, .92)] if d == 1
                else [(1.30, .16), (1.24, .82), (0, .92)], steel, yellow, .32, n)
        k.lathe([(0, -3.0), (.42, -3.0), (.42, -2.6), (.2, -2.5), (.2, -.95)] if d < 2 else [(0, -3.0), (.4, -3.0), (.2, -.95)], steel, under, .7,
                _lod(k, 14, 6, 4))
        k.pipe([(0, -2.9, 0), (.1, -3.6, .1), (.5, -5.0, .3)], .05, steel, RUST, .8, _lod(k, 6, 3, 3))
        if d == 0:
            for a in (45, 225):                                        # lifting eyes, bitts, hatch
                with k.at((1.0 * np.sin(np.radians(a)), .83, 1.0 * np.cos(np.radians(a))), yaw=a):
                    _torus(k, (0, .13, 0), (0, 0, 1), .10, .028, yellow, .5, sides=(14,), surface=steel)
                    k.box((0, .02, 0), (.3, .05, .12), steel, yellow, .5)
            k.lathe([(.27, .82), (.27, .95), (.31, .95), (.31, .99), (0, 1.0)], steel, yellow, .4, 20, (0, .0, .0))
            for i in range(10):
                a = i * np.pi / 5
                k.cylinder((.28 * np.cos(a), .99, .28 * np.sin(a)), (.28 * np.cos(a), 1.02, .28 * np.sin(a)), .018, "metal", GALV, .5, 6)
        # tower
        y0, y1, r0, r1 = .84, 3.25, .92, .36
        leg = lambda i, y: np.array([(q := np.interp(y, [y0, y1], [r0, r1])) * np.sin(np.radians(45 + 90 * i)), y,
                                     q * np.cos(np.radians(45 + 90 * i))])
        split = 2.0; tone = lambda y: yellow if y < split else black
        for i in range(4):
            for a, b in ((y0, split), (split, y1)):
                k.pipe([leg(i, a), leg(i, b)], _lod(k, .04, .04, .06), steel, tone((a + b) / 2), .35, _lod(k, 9, 4, 3), caps=False)
            for a, b in zip(ys := _lod(k, (y0, 1.45, 2.0, 2.6, y1), (y0, 2.0, y1), ()), ys[1:]):
                k.pipe([leg(i, a), leg(i + 1, b)], .018, steel, tone((a + b) / 2), .35, _lod(k, 6, 3), caps=False)
                if d == 0:
                    k.pipe([leg(i + 1, a), leg(i, b)], .018, steel, tone((a + b) / 2), .35, 6, caps=False)
                k.pipe([leg(i, b), leg(i + 1, b)], .024, steel, tone(b + .01), .35, _lod(k, 6, 3), caps=False)
        # radar reflector inside the lattice, solar panels, platform
        for a in (0, 45, 90, 135) if d == 0 else (0, 90):
            with k.at((0, 2.62, 0), yaw=a):
                k.box((0, 0, 0), (.62, .82, .012), "metal", (.60, .61, .61), .3)
        if d == 0:
            for y in (2.36, 2.88):
                k.cylinder((0, y - .006, 0), (0, y + .006, 0), .30, "metal", (.60, .61, .61), .3, 16)
        k.cylinder((0, y1, 0), (0, y1 + .05, 0), .56, steel, black, .35, _lod(k, 24, 8, 5))
        if d < 2:
            for yaw in (0, 120, 240):
                with k.at((0, y1 - .25, 0), yaw=yaw), k.at((0, 0, .60), pitch=-28):
                    k.box((0, 0, 0), (.50, .40, .03), "metal", (.62, .63, .63), .2); k.box((0, 0, .013), (.45, .35, .02), "glass", (.03, .05, .12), 0)
            k.rail([(.52 * np.sin(a), y1 + .05, .52 * np.cos(a)) for a in np.arange(12) * np.pi / 6], .42, .5, steel, black, .3, bars=1, radius=.014,
                   closed=True)
        # lantern and top mark
        k.lathe([(.15, 0), (.15, .10), (.10, .12), (.10, .2), (0, .2)], steel, black, .25, _lod(k, 16, 6, 4), (0, y1 + .05, 0)) if d < 2 else None
        k.lathe([(0, .19), (.115, .19), (.125, .26), (.125, .36), (.10, .43), (0, .47)], "glass", (.72, .74, .70), .35, _lod(k, 18, 7, 4),
                (0, y1 + .05, 0)) if d < 2 else None
        k.pipe([(-.40, y1, .0), (-.40, 5.35, .0)], _lod(k, .024, .026, .04), steel, black, .3, _lod(k, 8, 4, 3))
        for y in (4.02, 4.68):
            k.lathe([(0, y), (.29, y), (.30, y + .02), (.02, y + .56), (0, y + .56)] if d < 2 else [(0, y), (.30, y), (0, y + .56)], steel, black, .3,
                    _lod(k, 24, 9, 5), (-.40, 0, 0))
        if d == 0:
            for yaw in (150, 330):
                for ch, turn in (("N", -9), ("4", 9)):
                    with k.at((0, .55, 0), yaw=yaw + turn):
                        _letters(k, ch, -.08, .0, .19, black, 1.312)


PARTS = (*GROUND,
    Part("boathouse", "Boathouse with slipway", "land", boathouse),
    Part("container_red", "Shipping container, red", "land", container_red),
    Part("container_blue", "Shipping container, blue", "land", container_blue),
    Part("container_white", "Shipping container, white", "land", container_white),
    Part("container_stack", "Stack of four shipping containers", "land", container_stack),
    Part("fuel_tank_large", "Storage tank with spiral stair", "land", fuel_tank_large),
    Part("fuel_tanks_small", "Two horizontal fuel tanks", "land", fuel_tanks_small),
    Part("radio_mast", "Guyed radio mast with cabin", "land", radio_mast),
    Part("drying_rack", "Fish drying rack", "land", drying_rack),
    Part("boat_ashore", "Rowing boat on trestles", "land", boat_ashore),
    Part("crates_pile", "Fish boxes, net and rope", "land", crates_pile),
    Part("snowmobile_sled", "Snowmobile with cargo sledge", "land", snowmobile_sled),
    Part("lamp_post", "Street lamp on timber poles", "land", lamp_post),
    Part("flagpole", "Flagpole without a flag", "land", flagpole),
    Part("jetty_timber", "Timber pier with T-head", "water", jetty_timber),
    Part("jetty_concrete", "Concrete quay with crane", "water", jetty_concrete),
    Part("buoy_navigation", "Navigation buoy", "water", buoy_navigation, .45),
)
