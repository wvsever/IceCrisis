"""AF-PROP-001: harbour, storage and settlement objects. Quay-side parts and the shared helpers are in harbour.py."""
import numpy as np
from ..fields import fbm, smoothstep
from .ground import PARTS as GROUND
from .harbour import (BED, BLACK, CONC, GALV, HARBOUR, ORANGE, QUAY, ROPE, RUST, TARRED, YELLOW, _bar, _barrel, _bollard, _bump, _buoy, _chain,
                      _cleared, _clods, _coil, _collar, _cope, _corrugated, _curve, _drain, _drift, _eye, _forklift, _grain, _great_tyre, _hawser,
                      _ladder, _letters, _life_ring, _lines, _lod, _loft, _lying, _pallet, _panel_fender, _pole, _puddle, _quay_kerb, _recess, _ribbon,
                      _ringed, _rod_plate, _service_post, _settled, _sheet, _snowfield, _stain_lines, _stained, _stone, _street_lamp, _torus, _tub,
                      _tyre, _wall_ladder, _wave, _wheel_bin, _wrapped)
from .kit import Part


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
        k.pipe([(0, 4.17, -z - .45), (.02, 3.1, -z - .47), (.05, 1.9, -z - .46)], .013, "moulded", ROPE, .4, 5, caps=False)       # hoisting tackle
        k.cylinder((-.05, 3.95, -z - .45), (.05, 3.95, -z - .45), .09, "timber", (.5, .42, .32), .5, 12); k.cylinder((-.035, 1.82, -z - .46), (.095, 1.82, -z - .46), .08, "timber", (.5, .42, .32), .5, 12)
        for s in (-1, 1):
            k.icicles((s * (ex + .03), ey - .02, -ez + .1), (s * (ex + .03), ey - .02, ez - .1), .55, f"eave{s}", .085, .8)
        with k.at((-x, 0, .4), yaw=-90):                               # the lee wall keeps the ladder and the spars
            for y in (1.15, 2.0):
                k.box((0, y, .10), (.07, .07, .22), "timber", (.5, .45, .4), .5); k.box((2.2, y, .10), (.07, .07, .22), "timber", (.5, .45, .4), .5)
            for y in (1.24, 2.09):
                for q in (0, .34) if y < 2 else (0,):
                    _pole(k, (-.7, y, .10 + q * .3), (3.1, y + .02, .12 + q * .3), .035, f"spar{y}{q}", (.80, .70, .55))
    _drift(k, [(x + .35, .0, -3.6), (x + .45, 0, -.8), (x + .35, 0, 2.6), (x + .2, 0, 4.4), (.6, 0, z + .55), (-1.9, 0, z + .5)], 1.0, .50, "bh1")
    _drift(k, [(-x - .4, 0, 3.9), (-x - .45, 0, 1.0), (-x - .35, 0, -2.4)], .85, .36, "bh2"); _drift(k, [(-2.7, 0, -z - .5), (-1.7, 0, -z - .55)], .7, .26, "bh3")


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
                    _corrugated_side(k, L - .24, H, tint, wear, f"{key}{sx}")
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


def _corrugated_side(k, length, H, tint, wear, key):
    """Long side with the knocks of a working life."""
    dents = [(k.rand(f"{key}x{i}", -.42, .42) * length, k.rand(f"{key}y{i}", .25, 1.9), k.rand(f"{key}r{i}", .22, .5), k.rand(f"{key}d{i}", .025, .07)) for i in range(4)]
    with k.at((0, .19, 0)):
        _corrugated(k, length, H - .27, .275, .036, tint, wear, 9, dents if k.detail == 0 else ())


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


def _landed(k, key):
    """Snow and ice round a container that has stood for a while: drifts along two sides, icicles under the roof rails."""
    _drift(k, [(1.42, 0, -2.7), (1.38, 0, 0), (1.45, 0, 2.4), (1.1, 0, 3.2), (-.6, 0, 3.28)], .75, .34, key); _drift(k, [(-1.36, 0, .4), (-1.36, 0, 2.7)], .5, .20, key + "b")
    for s in (-1, 1):
        k.icicles((s * 1.215, 2.50, -2.85), (s * 1.215, 2.50, 2.85), .26, f"{key}{s}", .13, .55)


def container_red(k): _container(k, CONTAINER_RED, "red", .36); _landed(k, "lr")


def container_blue(k): _container(k, CONTAINER_BLUE, "blue", .32); _landed(k, "lb")


def container_white(k): _container(k, CONTAINER_WHITE, "white", .36); _landed(k, "lw")


def container_stack(k):
    """Two layers of two, set down by hand and not quite square."""
    for x, y, z, yaw, tint, key in ((-1.32, 0, .05, .5, (.16, .29, .24), "a"), (1.30, 0, -.10, -.4, CONTAINER_RED, "b"),
                                    (-1.25, 2.6, -.14, -.9, (.70, .34, .10), "c"), (1.36, 2.6, .16, 181.1, CONTAINER_BLUE, "d")):
        with k.at((x, y, z), yaw=yaw):
            _container(k, tint, key, .28 + .14 * k.rand(key + "w"))
            if y and k.detail == 0:
                for s in (-1, 1):
                    k.icicles((s * 1.215, 2.50, -2.85), (s * 1.215, 2.50, 2.85), .26, f"{key}{s}", .13, .55)
    if k.detail < 2:                                                   # crossed lashing rods with turnbuckles at the door end
        for x in (-1.28, 1.32):
            for s in (-1, 1):
                a, b = np.array([x + s * 1.12, .10, -3.22]), np.array([x - s * 1.06, 2.70, -3.24]); m = a + (b - a) * .30
                k.pipe([a, b], .014, "metal", GALV, .5, _lod(k, 6, 3), caps=False); k.pipe([a + (b - a) * .06, m], .030, "painted-steel", RUST, .7, _lod(k, 7, 3))
    _drift(k, [(2.75, 0, -2.6), (2.72, 0, .3), (2.8, 0, 2.6), (2.2, 0, 3.4), (.2, 0, 3.35)], .8, .36, "stackbank")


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
    if d == 0:
        for i, x in enumerate((-6.0, 6.0)):                            # ice under the arms, straps, a number plate
            k.icicles((x, H - .51, -.82), (x, H - .51, .82), .24, f"arm{i}", .08, .8)
            for y in (.5, .62):
                k.lathe([(.146, y), (.156, y), (.156, y + .035), (.146, y + .035)], "metal", GALV, .6, 14, (x - .012 * y, 0, 0))
        k.icicles((-6.0, 6.52, -1.25), (-6.0, 6.50, -2.3), .20, "head", .06, .8); k.icicles((-6.0, 6.1, -.5), (-6.0, 6.5, -1.2), .12, "bow", .07, .7)
        _hawser(k, [(-5.93, 6.9, .10), (-5.9, 5.0, .16), (-5.88, 3.0, .17), (-5.87, 1.9, .165)], .012, BLACK)                    # service cable to the fuse box
        k.box((-5.87, 1.62, .20), (.26, .42, .15), "painted-steel", (.50, .53, .52), .5); k.box((-5.87, 1.85, .21), (.30, .03, .20), "painted-steel", (.50, .53, .52), .5)
        k.pipe([(-5.87, 1.41, .19), (-5.87, -.2, .19)], .025, "metal", GALV, .5, 6)
        for q in (.5, 1.2):
            k.box((-5.87, q, .175), (.12, .03, .07), "metal", GALV, .5)
    _drift(k, [(-6.5, 0, .25), (-6.0, 0, .32), (-5.5, 0, .1)], .7, .30, "lpa"); _drift(k, [(5.6, 0, .3), (6.1, 0, .25), (6.5, 0, -.1)], .7, .26, "lpb")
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
    if d == 0:
        for j, z in enumerate((-Z + .1, 0, Z - .1)):                    # ice on the cross poles, tails of the lashings
            k.icicles((-X, y2 - .03, z), (X, y2 - .03, z), .24, f"r1{j}", .12, .6); k.icicles((-X, y1 - .03, z), (X, y1 - .03, z), .20, f"r2{j}", .16, .5)
        for i in range(5):
            x = -X + i * X / 2
            for j, z in enumerate((-Z, Z)):
                k.pipe(_curve([(x + .09, y1 - .10, z), (x + .13 + k.rand(f"ta{i}{j}", 0, .06), y1 - .32, z + .03), (x + .10, y1 - .55 - k.rand(f"tl{i}{j}", 0, .3), z + k.rand(f"tz{i}{j}", -.06, .06))], 3), .008,
                       "moulded", (.22, .38, .46), .4, 4)
        for i, (x, z) in enumerate(((-3.4, -2.6), (-1.2, .2), (2.6, 2.6))):                                        # spare line hung up in hanks
            for q in range(3):
                _torus(k, (x + .02 * q, y1 - .33, z), (.3, 0, 1), .25 + .012 * q, .009, (.24, .42, .50), .4, sides=(14,))
    for i, x in enumerate((-X, -X / 2, X / 2, X)):                      # drifts at the feet
        _drift(k, [(x - .55, 0, -Z - .1), (x, 0, -Z - .22), (x + .6, 0, -Z - .05)], .6, .22, f"dr{i}"); _drift(k, [(x - .5, 0, Z + .1), (x, 0, Z + .2), (x + .5, 0, Z)], .6, .20, f"ds{i}")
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
    if d == 0:                                                         # lashing over the pallet load, frost on the rims
        _hawser(k, [(-1.98, .10, .72), (-1.94, .66, .74), (-1.90, 1.24, .80), (-1.36, 1.30, .84), (-.83, 1.02, .80), (-.80, .50, .74), (-.78, .10, .72)], .010, (.80, .42, .10))
        k.icicles((-1.36, .855, .52), (-.84, .855, .52), .12, "cr1", .06, .8); k.icicles((-1.88, 1.04, .54), (-1.38, 1.04, .54), .12, "cr2", .06, .8); k.icicles((-.30, 1.13, .53), (.26, 1.13, .53), .14, "cr3", .06, .8)
    _drift(k, [(-2.05, 0, 1.25), (-.6, 0, 1.52), (.9, 0, 1.55), (1.9, 0, 1.40)], .7, .30, "crb"); _drift(k, [(2.02, 0, 1.0), (2.05, 0, .0)], .5, .20, "crc")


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
def jetty_timber(k):
    """Timber pier, 24 m from the shore (+Z) to a T-head; deck at 1.8 m."""
    d = k.detail; Y, W = 1.8, 4.0; pile, plank = (.46, .40, .34), (.74, .70, .64); steel = "painted-steel"
    rows = [(z, (-1.65, 1.65)) for z in (11.2, 8.2, 5.2, 2.2, -.8, -3.8, -6.8)] + [(z, (-5.5, -1.9, 1.9, 5.5)) for z in (-8.35, -11.55)]
    for i, (z, xs) in enumerate(rows):
        for j, x in enumerate(xs):
            lx, lz = k.rand(f"l{i}{j}", -.10, .10), k.rand(f"m{i}{j}", -.1, .1); r = .15 * k.rand(f"r{i}{j}", .92, 1.1)
            with _grain(k, f"{i}{j}"):
                k.pipe([(x + lx, -6.2, z + lz), (x, Y - .52, z)], r, "timber", pile, .55, _lod(k, 12, 6, 4), caps=d == 0)
            q = (Y - .52) / (Y - .52 + 6.2); _ringed(k, x + lx * q, z + lz * q, r, f"ring{i}{j}", .26)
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
                    for y in (Y - .46, Y - .59):
                        k.cylinder((x + .05 * (y < Y - .5), y, z + s * .25), (x + .05 * (y < Y - .5), y, z + s * .262), .045, steel, RUST, .8, 8)
                        k.cylinder((x + .05 * (y < Y - .5), y, z + s * .26), (x + .05 * (y < Y - .5), y, z + s * .30), .026, steel, RUST, .8, 6)
            for a, b in zip(xs, xs[1:]):                               # through bolts where the braces cross and end
                for x, y, s in (((a + b) / 2, (Y - 1.65) / 2, 1), ((a + b) / 2, (Y - 1.65) / 2, -1), (a + .08, Y - .80, 1), (b - .08, Y - .80, -1)):
                    k.cylinder((x, y, z + s * .235), (x, y, z + s * .26), .045, steel, RUST, .8, 8); k.cylinder((x, y, z + s * .26), (x, y, z + s * .29), .024, steel, RUST, .8, 6)
            k.icicles((-wide, Y - .66, z - .22), (wide, Y - .66, z - .22), .34, f"cap{i}", .10, .7)
    if d < 2:
        for s in (-1, 1):
            for i in range(0, 6, 1):
                z0, z1 = 11.2 - 3 * i, 8.2 - 3 * i; a, b = (-1.0, Y - .8) if i % 2 else (Y - .8, -1.0)
                k.beam((s * 1.86, a, z0), (s * 1.86, b, z1), .07, .16, "timber", pile, .55)
                if d == 0:
                    top = z0 if a > b else z1; k.cylinder((s * 1.90, Y - .84, top + .06 * (1 if top == z1 else -1)), (s * 1.93, Y - .84, top + .06 * (1 if top == z1 else -1)), .042, steel, RUST, .8, 8)
    for x in _lod(k, (-1.7, -.6, .6, 1.7), (-1.7, 1.7), (-1.7, 1.7)):   # stringers
        k.box((x, Y - .23, 2.1), (.14, .30, 19.9), "timber", (.52, .46, .40), .5, along="z")
        k.icicles((x * 1.03, Y - .385, 11.9), (x * 1.03, Y - .385, -7.6), .42, f"str{x}", .13, .6) if abs(x) > 1 else None
    for z in _lod(k, (-8.35, -9.4, -10.5, -11.55), (-8.35, -11.55), (-8.35, -11.55)):
        k.box((0, Y - .23, z), (11.9, .30, .14), "timber", (.52, .46, .40), .5, along="x")
        k.icicles((-5.9, Y - .385, z - .04), (5.9, Y - .385, z - .04), .40, f"head{z}", .12, .65)

    # one trodden path down the middle that spreads to the bollards and the ladder of the head; drifts lie along the toe rails
    def depth(x, z):
        n = lambda sx, sz, i: fbm(x / sx, z / sz, 800 + i, 4); head = smoothstep(-6.6, -8.8, z)
        q = np.abs(x - .25 * n(9, 4, 1) - .12 * n(9, 1.1, 2) - .1); across = np.hypot((x + .3) / 4.4, (z + 9.75 + .3 * n(1.6, 1, 3)) / .85)
        way = np.maximum(smoothstep(.72, .30, q) * smoothstep(-11.4, -10.6, z), head * smoothstep(1.15, .75, across))
        h = .045 + .06 * n(1.1, 1.5, 4) + .03 * n(.35, .4, 5) - .115 * way * (1 + .6 * n(.6, .5, 6))
        h = h + .15 * _bump(np.abs(x), 1.72, .32) * (1 + 1.2 * n(1.5, 2.2, 7)) * (1 - head) + .16 * _bump(z, -11.7, .40) * (1 + 1.2 * n(1.8, 1, 8)) * head
        h = h + .14 * _bump(np.abs(x), 5.7, .35) * head * (1 + n(1, 1, 9)); step = np.hypot((np.mod(x * 3.1 + 40, 1) - .5), (np.mod(z * 1.45 + .5 * np.floor(x * 3.1) + 40, 1) - .5))
        h = h - .035 * smoothstep(.34, .12, step) * smoothstep(1.25, .55, q) * smoothstep(-.02, .03, h)                    # single footprints beside it
        return _cleared(h, x, z, [(s * 1.5, zz, .34) for s in (-1, 1) for zz in (4, -4)] + [(x0, -11.35, .36) for x0 in (-5.4, 0, 5.4)] + [(1.9, -5.3, .5), (1.85, -11.8, .55), (4.9, -8.6, .4)])
    bare = lambda x, z: _lying(depth(x, z) + .012)
    # deck
    new = (.98, .84, .62)
    if d == 0:
        p = .205; n = int((12 + 7.85) / p)
        with _settled(k, bare, lambda x, z: 1 - .22 * smoothstep(-.02, -.07, depth(x, z))):
            for i in range(n):
                key = f"p{i}"; g = k.rand(key + "g", .80, 1.08); h = k.rand(key + "h", -.008, .008); fresh = i in (17, 18, 41, 70); z = 12 - (i + .5) * p
                k.box((k.rand(key, -.04, .04), Y - .035 + h, z), (W + k.rand(key + "w", -.07, .10), .06, p - k.rand(key + "gap", .012, .026)), "timber",
                      tuple(c * (1 if fresh else g) for c in (new if fresh else plank)), .25 if fresh else .55, along="x", cell=.42)
            n = int(12.1 / p)
            for i in range(n):
                key = f"t{i}"; g = k.rand(key + "g", .80, 1.08); fresh = i in (9, 36, 37)
                k.box((-6.05 + (i + .5) * p, Y - .035 + k.rand(key + "h", -.008, .008), -9.95), (p - k.rand(key + "gap", .012, .026), .06, 4.1 + k.rand(key + "w", -.05, .08)),
                      "timber", tuple(c * (1 if fresh else g) for c in (new if fresh else plank)), .25 if fresh else .55, along="z", cell=.42)
        for i in range(96):                                            # spike heads over the outer stringers, in the trodden part only
            z = 12 - (i + .5) * p
            for x in (-.6, .6):
                if float(depth(np.array([[x]]), np.array([[z]]))[0, 0]) < -.03:
                    k.cylinder((x + k.rand(f"sp{i}{x}", -.02, .02), Y - .006, z), (x, Y + .004, z), .013, steel, RUST, .8, 5)
    else:
        with _settled(k, bare):
            k.box((0, Y - .035, 2.08), (W, .06, 19.84), "timber", plank, .5, along="x", cell=_lod(k, 1, .8, 2.2)); k.box((0, Y - .035, -9.95), (12.1, .06, 4.1), "timber", plank, .5, along="z", cell=_lod(k, 1, .8, 2.2))
    _snowfield(k, _lines(-1.86, 1.86, _lod(k, .11, .45)), _lines(-7.9, 11.95, _lod(k, .16, .8)), Y - .004, depth)
    _snowfield(k, _lines(-5.88, 5.88, _lod(k, .16, .7)), _lines(-11.88, -7.9, _lod(k, .13, .6)), Y - .004, depth)
    # toe rails on blocks
    edges = [((s * 1.9, 11.9), (s * 1.9, -7.8)) for s in (-1, 1)] + [((s * 2.1, -7.95), (s * 5.95, -7.95)) for s in (-1, 1)] + [((s * 5.95, -8.1),
            (s * 5.95, -11.9)) for s in (-1, 1)] + [((-5.8, -11.93), (5.8, -11.93))]
    for e, ((x0, a), (x1, b)) in enumerate(edges):
        L = np.hypot(x1 - x0, b - a); m = int(L / 1.6); parts = max(1, round(L / 5)) if d == 0 else 1
        for i in range(parts):                                         # scarfed lengths, one of them renewed
            p0, p1 = ((x0 + (x1 - x0) * t, Y + .17, a + (b - a) * t) for t in (i / parts + .001, (i + 1) / parts - .001)); fresh = (e, i) == (1, 2)
            k.beam(p0, p1, .14, .14, "timber", new if fresh else (.62, .57, .50), .3 if fresh else .5)
            if d == 0:                                                 # edges chafed pale by ropes and boots
                o = np.array([(b - a) / L, 0, -(x1 - x0) / L]) * .062
                for q in (-1, 1):
                    k.beam(np.array(p0) + q * o + (0, .060, 0), np.array(p1) + q * o + (0, .060, 0), .030, .030, "timber", (.92, .84, .72), .35, up=(q * o[0], .062, q * o[2]))
        for i in range(m + 1 if d == 0 else 0):
            t = (.2 + i * (L - .4) / m) / L; x, z = x0 + (x1 - x0) * t, a + (b - a) * t
            k.box((x, Y + .045, z), (.14, .11, .3) if x0 == x1 else (.3, .11, .14), "timber", (.55, .5, .44), .5)
            k.cylinder((x, Y + .235, z), (x, Y + .258, z), .030, steel, RUST, .8, 6)
        k.icicles((x0, Y - .07, a), (x1, Y - .07, b), .24, f"rail{e}", .16, .5)
    ropes = {(-1.5, -4.0): 3, (1.5, 4): 3, (5.4, -11.35): 3, (-5.4, -11.35): 2}
    for i, (x, z) in enumerate(((-1.5, 4), (1.5, 4), (-1.5, -4.0), (1.5, -4.0), (-5.4, -11.35), (0, -11.35), (5.4, -11.35))):
        _bollard(k, x, Y, z, (.13, .13, .14), 1, ropes.get((x, z), 0), f"b{i}")
    y = Y + .22                                                       # lines over the toe rail and down into the water
    _hawser(k, [(-1.40, y, -4.15), (-1.63, y, -4.12), (-1.93, Y + .265, -3.7), (-2.12, 1.45, -3.45), (-2.30, .75, -3.1), (-2.45, .1, -2.8), (-2.55, -.9, -2.5)])
    _hawser(k, [(1.40, y, 4.15), (1.63, y, 4.12), (1.93, Y + .265, 4.6), (2.12, 1.45, 4.9), (2.32, .75, 5.3), (2.45, .1, 5.7), (2.55, -.9, 6.1)])
    _hawser(k, [(5.26, y, -11.25), (5.28, y, -11.5), (4.6, Y + .265, -11.95), (4.1, 1.55, -12.4), (3.7, .8, -12.52), (3.55, .1, -12.55), (3.5, -.9, -12.6)])
    # fenders and ladders
    with k.using(snow=.5):
        for i, x in enumerate((-4.7, -2.8, -.95, .95, 2.8, 4.7)):
            _tyre(k, (x, .82 + k.rand(f"ty{i}", -.08, .08), -12.18), (0, 0, 1), .47, Y - .02) if d < 2 else None
        for s in (-1, 1):
            for z in (-9.2, -10.9):
                _tyre(k, (s * 6.24, .85, z), (1, 0, 0), .47, Y - .02) if d < 2 else None
        for i, x in enumerate((-3.75, 0, 3.75) if d < 2 else ()):         # rubbing timbers with a steel strap
            k.box((x, .1, -12.12), (.24, 3.2, .2), "timber", (.50, .44, .38), .6, along="y"); k.box((x, 1.35, -12.13), (.27, .07, .215), steel, RUST, .8)
            _ringed(k, x, -12.10, .15, f"rub{i}", .20, False)
    for x, z, yaw in ((2.06, -5.3, 90), (1.85, -12.12, 180)):
        with k.at((x, 0, z), yaw=yaw):
            with k.at((0, 0, .06)):
                _ladder(k, -1.6, Y + .05, .45, (.55, .54, .52), .026, hoop=.95 if d < 2 else 0)
                k.icicles((-.2, .62, 0), (.2, .62, 0), .25, f"lad{z}", .06, .8); k.icicles((-.2, 1.23, 0), (.2, 1.23, 0), .2, f"lae{z}", .06, .7)
    # lamp at the head: an enamelled shade on a bracket
    k.box((4.9, Y + .06, -8.6), (.36, .12, .36), "concrete", CONC, .3) if d < 2 else None
    green = (.13, .22, .19)
    k.lathe([(.085, .12), (.085, .9), (.06, .95), (.045, 3.95), (0, 3.97)] if d == 0 else [(.07, 0), (.05, 3.95), (0, 3.95)], steel, green, .4, _lod(k, 12, 5, 3), (4.9, Y, -8.6))
    k.pipe(_curve([(4.9, Y + 3.55, -8.6), (4.9, Y + 4.05, -8.72), (4.9, Y + 4.12, -9.1), (4.9, Y + 3.98, -9.34)], _lod(k, 5, 2, 1)), .024, steel, green, .4, _lod(k, 8, 3, 3))
    with k.at((4.9, Y + 3.98, -9.36)):
        k.lathe([(.27, -.21), (.285, -.22), (.27, -.19), (.17, -.10), (.075, -.05), (.07, .03), (0, .05)] if d == 0 else [(.28, -.21), (.07, -.05), (0, .05)], steel, green, .4, _lod(k, 22, 8, 4))
        k.lathe([(0, -.27), (.06, -.25), (.085, -.18), (.06, -.10)], "glass", (.85, .80, .66), .95, _lod(k, 12, 6, 4))
        if d == 0:
            for a in range(6):                                         # wire guard
                k.pipe(_curve([(.10 * np.cos(a * np.pi / 3), -.10, .10 * np.sin(a * np.pi / 3)), (.11 * np.cos(a * np.pi / 3), -.21, .11 * np.sin(a * np.pi / 3)), (0, -.30, 0)], 3), .005, "metal", GALV, .4, 3)
            k.icicles((-.22, -.215, -.12), (.22, -.215, -.12), .14, "lamp", .05, .8)
    # gear left on the deck
    if d < 2:
        _coil(k, (-4.7, Y, -10.9), .36, 9, .024, ROPE); _coil(k, (.62, Y, -10.95), .26, 6, .02, (.20, .36, .42), "j2"); _coil(k, (-1.35, Y, 6.4), .30, 7, .022, ROPE, "j3")
        _buoy(k, (-5.35, Y + .2, -9.3), .2, ORANGE, (.5, .6, .4)); _buoy(k, (-5.2, Y + .17, -9.72), .17, (.74, .20, .12), (-.3, .5, .8))
        _pallet(k, (3.35, Y, -8.75), 7, "jp")
    if d == 0:
        with k.at((-4.5, Y, -8.75), yaw=6):
            for i in range(3):
                _tub(k, (0, i * .278, 0), (.84, .29, .56), ((.13, .30, .47), (.60, .63, .64), (.13, .30, .47))[i])
        with k.at((-3.5, Y, -8.75), yaw=-12):
            _tub(k, (0, 0, 0), (.84, .29, .56), (.74, .56, .16), fill=True)
        with k.at((3.35, Y + .144, -8.75), yaw=9):                     # lobster creels lashed to a pallet
            for x, y in ((-.28, 0), (.28, 0), (.02, .40)):
                _creel(k, x, y)
            _hawser(k, [(-.62, .0, -.1), (-.60, .42, -.1), (-.2, .80, -.08), (.25, .80, -.08), (.62, .40, -.1), (.63, .0, -.1)], .009, (.18, .38, .50))
        _life_ring(k, 4.9, Y + 1.25, -8.72, 180)


def _creel(k, x, y):
    """Netted crab pot, 0.75 m long on Z, with half-round hoops."""
    t = np.linspace(0, np.pi, 9); arch = lambda z, r=.0: [(x + (.25 + r) * np.cos(a), y + .05 + (.34 + r) * np.sin(a), z) for a in t]
    k.box((x, y + .025, 0), (.52, .04, .76), "timber", (.62, .54, .44), .5, along="z")
    for z in (-.36, 0, .36):
        k.pipe(arch(z), .014, "moulded", (.24, .24, .23), .5, 5)
    net = (.12, .30, .28)
    for i in range(9):                                                 # slack netting between the hoops
        k.pipe([(x + .25 * np.cos(t[i]), y + .05 + .34 * np.sin(t[i]), z) for z in (-.36, .36)], .006, "moulded", net, .5, 3, caps=False)
    for z in np.linspace(-.30, .30, 7):
        k.pipe(arch(z, -.012), .006, "moulded", net, .5, 3, caps=False)
    for z in (-.36, .36):
        for q in (-.12, 0, .12):
            k.pipe([(x + q, y + .05, z), (x + q, y + .05 + .34 * np.sqrt(1 - (q / .25) ** 2), z)], .006, "moulded", net, .5, 3, caps=False)
        k.pipe([(x - .22, y + .20, z), (x + .22, y + .20, z)], .006, "moulded", net, .5, 3, caps=False)


def jetty_concrete(k):
    """Concrete quay, 30 m along Z and 9 m wide, solid to the sea bed; deck at 1.8 m."""
    d = k.detail; Y, X, Z, B = QUAY, 4.5, 15.0, BED; face = (.72, .71, .68)
    # what hangs where on the two long sides, by z
    ladders = {-1: (-6.0, 6.0), 1: (-12.0, 0.0)}
    panels = {-1: (-12.6, -2.7, 2.5, 12.2), 1: (-8.7, -3.6, 4.4, 12.2)}; tyres = {-1: (-9.2, .0, 8.9), 1: (-5.95, 2.1, 8.6)}
    drains = {-1: (-10.9, -4.3, 10.4), 1: (-6.95, 6.3, 10.3)}; rods = [-13.6 + 1.7 * i for i in range(17)]
    if d < 2:
        for s in (-1, 1):
            u = lambda z: -s * z                                       # along the wall in its own frame, whose +Z is the water
            niche = [u(z) for z in ladders[s]]; sites = [(u(z), .92, 1.0) for z in drains[s]]
            taken = [*ladders[s], *panels[s], *drains[s]]; plates = [u(z) for z in rods if min(abs(z - q) for q in taken) > .75]
            joints = [-9.0, -3.0, 3.0, 9.0]; marks = [(q, .82, .55) for q in plates]
            with k.at((s * X, 0, 0), yaw=90 * s):
                lines = [q + e for q in niche for e in (-.36, .36)] + [j + e for j in joints for e in (-.05, -.018, .018, .05)] + (_stain_lines(sites + marks) if d == 0 else [])
                us = _lines(-Z, Z, _lod(k, .45, 1.5), lines); vs = np.array([B, -1.9, -.7, -.3, 0, .3, .6, .82, .92, 1.15, Y - .48] if d == 0 else [B, -1.9, .2, Y - .48])
                gap = lambda q: np.min([np.abs(q - j) for j in joints], axis=0)
                stained = _stained(sites + marks, face, 40 + s, 99)
                with k.at((0, 0, -.08)):
                    _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), us, vs, "concrete", lambda q, v: stained(q, v) * (1 - .5 * (gap(q) < .03))[..., None], .4,
                           lambda q, v: -.05 * (gap(q) < .03), None, lambda q, v: ~((np.min([np.abs(q - n) for n in niche], axis=0) < .36) & (v > -1.9)))
                    _collar(k, Z, f"jc{s}", None, [(n, .47) for n in niche])
                    for q in plates if d == 0 else ():
                        _rod_plate(k, q, .82)
                    for i, (q, v, _) in enumerate(sites):
                        _drain(k, q, v, .12, f"jd{s}{i}")
                _cope(k, list(zip([-Z] + [n + .345 for n in sorted(niche)], [n - .345 for n in sorted(niche)] + [Z])), Y, .5, .42, f"jc{s}")
                for i, n in enumerate(niche):
                    _wall_ladder(k, n, -1.9, Y, key=f"jl{s}{i}")
                for i, z in enumerate(panels[s]):
                    _panel_fender(k, u(z), -.45, 1.30, 1.05, f"jp{s}{i}")
                for i, z in enumerate(tyres[s]):
                    _great_tyre(k, u(z), .62 + k.rand(f"jt{s}{i}", -.06, .08), -.08, .64, 1.54, f"jt{s}{i}")
        for s in (-1, 1):                                              # sea end and shore end
            with k.at((0, 0, s * Z), yaw=0 if s > 0 else 180):
                us = _lines(-X, X, _lod(k, .45, 1.5)); vs = np.array([B, -1.0, -.3, .3, .8, Y - .48] if d == 0 else [B, .3, Y - .48])
                _sheet(k, (0, 0, -.02), (1, 0, 0), (0, 1, 0), us, vs, "concrete", _stained([], face, 50 + s, 99), .4)
                _cope(k, ((-X, X),), Y, .5, .42, f"je{s}")
                with k.at((0, 0, -.02)):
                    _collar(k, X, f"je{s}")
                if s < 0:
                    for i, x in enumerate((-3.0, 0, 3.0)):             # long rubber cylinders slung on chains through the bore
                        k.lathe([(0, .3), (.08, .3), (.08, 0), (.22, .02), (.24, .05), (.24, 1.65), (.22, 1.68), (.08, 1.70), (.08, 1.4), (0, 1.4)] if d == 0 else [(0, 0), (.24, 0), (.24, 1.7), (0, 1.7)], "moulded",
                                (.105, .105, .11), .65, _lod(k, 18, 6), (x - .85, .72, .25), (1, 0, 0), 40)
                        for e in (-1, 1):
                            _eye(k, x + e * 1.15, 1.52, 0, .17); _chain(k, (x + e * 1.13, 1.48, .05), (x + e * .84, .74, .25), .04)
    else:
        k.box((0, (Y + B) / 2, 0), (2 * X, Y - B, 2 * Z), "concrete", (.55, .54, .51), .35, cell=11, skip="+y")

    # deck: a lane ploughed from the shore to the crane and round it, wheel tracks, banks along both kerbs
    lane = lambda z: np.interp(z, [-14, -11.5, -8, -5, 1, 15], [.2, -.6, -1.05, -.7, .35, .5])
    digs = [(s * 3.75, z, .36) for s in (-1, 1) for z in (-13.2, -7.4 + s * .8, -.6, 5.6 + s, 11.8)] + [(-3.95, z, .85) for z in ladders[-1]] + [(3.95, z, .85) for z in ladders[1]]
    digs += [(-3.35, 5.2, .55), (1.9, -8.6, 1.15), (1.35, -7.2, .7), (2.95, 1.15, .75), (-3.2, 4.45, .45), (.1, -13.3, .9)]

    def depth(x, z):
        n = lambda sx, sz, i: fbm(x / sx, z / sz, 700 + i, 4); q = x - lane(z) - .22 * n(5, 4, 1); side = np.abs(q)
        way = smoothstep(1.85, 1.45, side) * smoothstep(-14.2, -12.6, z + .8 * n(2, 9, 2)); near = np.abs(x)
        h = .07 + .075 * n(1.3, 1.9, 3) + .03 * n(.4, .5, 4) - .100 * way
        h = h + .30 * _bump(near, 3.55, .55) * (1 + 1.1 * n(1.7, 1.6, 5)) * (1 - way) + .10 * _bump(side, 1.95, .22) * (1 + 1.2 * n(.8, .9, 6)) * smoothstep(-13, -12, z)
        for c, w in ((-.80, .19), (.80, .19), (-.42, .13), (1.12, .13)):                                            # lorry and forklift
            m = c + .16 * n(7, 9, 7 + int(c * 5)); h = h - .12 * _bump(q, m, w) + .030 * _bump(np.abs(q - m), w * 1.75, .07) * (1 + n(.4, .5, 9))
        for cx, cz, r in ((-4.0, -9.4, 3.1), (-4.0, -9.4, 2.15), (4.2, 5.2, 3.6), (4.2, 5.2, 2.65)):               # turning in and out of the store and the fish tubs
            h = h - .11 * _bump(np.hypot(x - cx, z - cz), r, .15) * smoothstep(3.4, 2.6, near)
        h = h + .16 * _bump(np.hypot(x - 1.9, z + 8.6), 1.55, .30) * (1 + n(.8, .8, 10)) * (1 - way)                # thrown out from the foot of the crane
        h = np.where(z > 14.2, h * smoothstep(15.0, 14.2, z) - .03 * smoothstep(14.4, 15, z), h)
        return _cleared(h, x, z, digs)
    holes = [(s * X - .36 * (s > 0), z - .36, s * X + .36 * (s < 0), z + .36) for s in (-1, 1) for z in ladders[s]] if d < 2 else []
    hatches = ((.55, 7.9), (-.75, -3.2)); slabs = [-9.0, -3.0, 3.0, 9.0]
    xs = _lines(-X, X, _lod(k, .125, .45, 1.3), [q for h in holes for q in (h[0], h[2])]); zs = _lines(-Z, Z, _lod(k, .25, .95, 2.6), [q for h in holes for q in (h[1], h[3])] +
                                                                                             ([j + e for j in slabs for e in (-.05, -.012, .012, .05)] if d == 0 else []))
    seam = lambda v: (np.min([np.abs(v + j) for j in slabs], axis=0) < .02) & (d == 0)

    def paint(u, v):
        h = depth(u, -v); wet = smoothstep(-.02, -.075, h); t = .72 + .12 * fbm(u / 3, -v / 3, 720, 3) + .035 * np.sin(np.floor((v + 15) / 6) * 2.3)
        t = t * (1 - .42 * wet) * (1 - .22 * smoothstep(.1, .5, fbm(u / .9 + 9, -v / .9, 721, 3)) * wet) * (1 - .6 * seam(v))
        return t[..., None] * np.array([1, .985, .95])

    def open_(u, v):
        on = np.minimum.reduce([depth(u + a, -v + b) for a in (-.07, .07) for b in (-.14, .14)]) < .05 if d < 2 else np.ones(u.shape, bool)
        for x0, z0, x1, z1 in holes:
            on &= ~((u > x0) & (u < x1) & (-v > z0) & (-v < z1))
        return on
    _sheet(k, (0, Y, 0), (1, 0, 0), (0, 0, -1), xs, np.sort(-zs), "concrete", paint, .4, lambda u, v: -.03 * seam(v), lambda u, v: _lying(depth(u, -v)), open_)
    _snowfield(k, xs, zs, Y, depth, holes); _clods(k, depth, Y, 260, (-4.1, -14.6, 4.1, 14), "clod")
    share = lambda x, z: _lying(depth(x, z))
    if d < 2:
        with _settled(k, share):
            for x, z in hatches:                                       # chequer plate over the valve pits, flush in a frame
                k.box((x, Y + .004, z), (1.1, .02, 1.1), "metal", (.34, .33, .32), .7, skip="-y", cell=.3)
                if d == 0:
                    for a, b, w, l in ((0, -.55, 1.18, .05), (0, .55, 1.18, .05), (-.55, 0, .05, 1.18), (.55, 0, .05, 1.18)):
                        k.box((x + a, Y + .008, z + b), (w, .02, l), "painted-steel", RUST, .8, skip="-y", cell=.3)
            k.box((-2.35, Y + .006, 1.0), (.36, .018, 26), "metal", (.40, .40, .39), .6, skip="-y", cell=_lod(k, .5, 2))
        for i, (x, z, rx, rz) in enumerate(((1.25, 11.0, .24, 1.1), (-.35, 5.4, .22, .8), (-1.6, -7.9, .35, .8), (-.5, -10.9, .8, .4), (.4, -1.2, .26, .6), (2.95, .95, .5, .3))):
            _puddle(k, x, z, Y, rx, rz, f"jpu{i}")

    # kerbs with gaps at the ladders, striped beside them
    for s in (-1, 1):
        x, a = s * (X - .17), -Z
        for z in ladders[s] if d < 2 else ():
            _quay_kerb(k, (x, Y, a), (x, Y, z - 1.62)); _quay_kerb(k, (x, Y, z - 1.6), (x, Y, z - .6), True); _quay_kerb(k, (x, Y, z + .6), (x, Y, z + 1.6), True); a = z + 1.62
        _quay_kerb(k, (x, Y, a), (x, Y, Z))
    _quay_kerb(k, (-X + .33, Y, -Z + .17), (X - .33, Y, -Z + .17))
    moored = {(-1, 1): 3, (-1, 3): 3, (1, 0): 3, (1, 2): 3, (1, 4): 2}
    for s in (-1, 1):
        for i, z in enumerate((-13.2, -7.4 + s * .8, -.6, 5.6 + s, 11.8)):
            _bollard(k, s * (X - .75), Y, z, (.60, .46, .12) if i in (0, 3) else (.13, .13, .14), 1.15, moored.get((s, i), 0), f"jb{s}{i}")
    # lines made fast on the bollards: over the kerb, down the face and away under water, or along to the next bollard
    for s, z, run in ((-1, -8.2, 1.9), (-1, 4.6, -1.7), (1, -13.2, 1.8), (1, -.6, 1.5), (1, 11.8, -2.2)):
        g = np.sign(run); x = s * (X - .75); y = Y + .25; c = s * X
        _hawser(k, [(x - s * .1, y, z - g * .16), (x + s * .13, y, z - g * .12), (c - s * .17, Y + .245, z + run * .22), (c + s * .06, 1.55, z + run * .36), (c + s * .13, .85, z + run * .58),
                    (c + s * .22, .2, z + run * .74), (c + s * .5, -.9, z + run)])
    with k.at((1.9, Y, -8.6)):
        _harbour_crane(k)
    # lamps, posts, stores
    for i, z in enumerate((-12.6, 3.4)):
        _street_lamp(k, -3.35, Y, z, 0, 5.2, f"jl{i}")
    k.box((-3.35, Y + .6, 5.2), (.5, 1.2, .36), "painted-steel", (.24, .36, .34), .4)
    if d < 2:
        _service_post(k, 3.25, Y, 1.35, -90, "jsp0"); _service_post(k, -3.35, Y, -4.9, 90, "jsp1")
        _wheel_bin(k, -3.4, Y, 6.1, 90, (.12, .23, .17), "b0"); _wheel_bin(k, -3.42, Y, 6.78, 84, (.30, .31, .32), "b1")
        _coil(k, (2.95, Y, -11.9), .40, 10, .026, ROPE); _coil(k, (-3.0, Y, 9.9), .34, 7, .024, (.20, .36, .42), "q2")
        for i in range(5):
            _pallet(k, (-2.95, Y + .144 * i, -3.45), 90 + k.rand(f"qp{i}", -4, 4), f"qp{i}")
        _wrapped(k, 3.05, Y, 8.35, 4, key="w0"); _wrapped(k, 2.95, Y, 9.55, -3, (1.14, 1.25, .78), "w1", (.13, .15, .17))
        for i, (x, z, yaw, n, t) in enumerate(((3.1, 3.55, 3, 3, (.13, .30, .47)), (3.15, 4.62, -4, 2, (.60, .63, .64)))):     # insulated fish tubs
            for j in range(n):
                with k.at((x + k.rand(f"ft{i}{j}", -.03, .03), Y + .60 * j, z), yaw=yaw + k.rand(f"fy{i}{j}", -2, 2)):
                    _tub(k, (0, .08, 0), (1.15, .52, .92), t if j < 2 else (.74, .56, .16), fill=j == n - 1)
                    for e in (-.42, 0, .42) if d == 0 else ():
                        k.box((e, .04, 0), (.14, .10, .86), "moulded", [c * .8 for c in t], .4)
        _forklift(k, 1.35, Y, 5.35, 58)
        for i, (x, z) in enumerate(((-2.75, -6.35), (-3.05, -5.75))):
            _barrel(k, (x, Y, z), ((.10, .24, .44), (.42, .14, .09))[i], ("moulded", "painted-steel")[i])
    else:
        k.box((3.1, Y + .8, 4.0), (1.15, 1.6, 2.0), "moulded", (.13, .30, .47), .4); k.box((3.0, Y + .6, 8.95), (1.1, 1.2, 1.95), "moulded", (.55, .58, .60), .4)
        with k.at((1.35, Y, 5.35)):
            _forklift(k, 0, 0, 0, 58)
    if d == 0:
        k.box((-3.35, Y + 1.22, 5.2), (.58, .05, .44), "painted-steel", (.24, .36, .34), .4); k.box((-3.09, Y + .62, 5.2), (.02, .95, .28), "painted-steel", (.28, .42, .40), .4)
        k.icicles((-3.09, Y + 1.195, 5.0), (-3.09, Y + 1.195, 5.4), .14, "cab", .05, .8)
        with k.at((-3.8, Y, 1.9), yaw=90):                             # life ring on its own post at the west side
            k.box((0, .75, 0), (.09, 1.5, .09), "metal", GALV, .4); _life_ring(k, 0, 1.25, .05)


def _harbour_crane(k):
    """Pedestal crane with a stiff box boom, about 7 m of reach over the west side."""
    d = k.detail; steel = "painted-steel"; yellow, dark = (.74, .49, .10), (.20, .21, .22); worn = (.70, .45, .10); hose = (.07, .07, .075)
    k.box((0, .12, 0), (1.9, .24, 1.9), "concrete", CONC, .4) if d < 2 else None
    k.lathe([(.74, .24), (.74, .30), (.50, .33), (.46, 1.28), (.475, 1.29), (.475, 1.33), (.455, 1.34), (.44, 2.26), (.62, 2.38), (.66, 2.40), (.66, 2.52), (0, 2.56)] if d == 0
            else [(.5, 0), (.46, 2.3), (.62, 2.5), (0, 2.5)], steel, yellow, .38, _lod(k, 28, 9, 6))
    if d == 0:
        for i in range(12):
            a = i * np.pi / 6; c, s = np.cos(a), np.sin(a); k.cylinder((.63 * c, .30, .63 * s), (.63 * c, .37, .63 * s), .032, "painted-steel", RUST, .7, 6)
            with k.at((0, 0, 0), yaw=i * 30 + 15):                     # gussets of the foot
                k.prism([(.47, .30), (.70, .30), (.70, .34), (.47, .62)], -.012, .012, steel, worn, .6)
        with k.at((0, 0, .60)):
            _ladder(k, .3, 2.5, .4, yellow)
            for y in (.7, 1.5, 2.3):
                for x in (-.2, .2):
                    _bar(k, (x, y, 0), (x, y, -.16), .018, steel, yellow, .5, (5, 3, 3))
        for i in range(20):                                            # hazard band round the pedestal, sheared like the real tape
            a0, a1 = (i + np.array([0, .5])) * 2 * np.pi / 20; r = .468
            p = lambda a, y, t: (r * np.sin(a + t), y, r * np.cos(a + t))
            k.poly([p(a0, .95, 0), p(a1, .95, 0), p(a1, 1.19, .10), p(a0, 1.19, .10)], "moulded", BLACK, .5)
        k.box((.0, 1.65, .47), (.24, .32, .05), "moulded", (.78, .78, .74), .4); k.box((0, 1.65, .498), (.18, .10, .006), "moulded", (.62, .12, .08), .4)
        k.pipe([(.36, .24, .36), (.36, 2.4, .32)], .022, "moulded", hose, .3, 6)
        k.icicles((-.45, 2.40, .47), (.45, 2.40, .47), .24, "cr0", .08, .8); k.icicles((.47, 2.40, -.45), (.47, 2.40, .45), .24, "cr1", .08, .8)
    with k.at((0, 2.56, 0), yaw=48):                                   # slewing part; the boom points to -Z here
        k.box((0, .08, .1), (1.3, .16, 2.1), steel, yellow, .38, cell=_lod(k, .7, 3))
        for s in (-1, 1):
            with k.at((s * .26, 0, 0), yaw=90):
                k.prism([(-.60, .16), (.62, .16), (.30, 1.45), (.05, 1.55), (-.22, 1.35)], -.03, .03, steel, yellow, .38)
                if d == 0:                                             # rubbed flanges, pins
                    for a, b in (((-.60, .18), (-.22, 1.35)), ((.62, .18), (.30, 1.45)), ((.30, 1.45), (.05, 1.55)), ((.05, 1.55), (-.22, 1.35))):
                        k.beam((*a, 0), (*b, 0), .09, .022, steel, worn, .72, up=(0, 0, 1))
                    k.cylinder((-.06, 1.38, -.075), (-.06, 1.38, .075), .085, "metal", (.45, .43, .40), .5, 14); k.cylinder((.62, .30, -.07), (.62, .30, .07), .07, "metal", (.45, .43, .40), .5, 12)
        k.box((0, .55, .92), (1.2, .85, .55), steel, dark, .42, cell=_lod(k, .7, 3))    # machinery and counterweight
        if d == 0:
            for i in range(7):                                         # louvres and doors of the machinery
                k.box((-.30, .36 + i * .07, 1.20), (.44, .022, .03), steel, (.12, .125, .13), .5)
            k.box((.28, .55, 1.198), (.48, .68, .012), steel, (.24, .25, .26), .45); k.box((.46, .55, 1.215), (.03, .14, .03), "metal", GALV, .4)
            for i in range(8):
                k.poly([(-.58 + i * .15, 0, 1.152), (-.51 + i * .15, 0, 1.152), (-.44 + i * .15, .16, 1.152), (-.51 + i * .15, .16, 1.152)], "moulded", BLACK, .5)
            k.pipe([(.45, .97, .85), (.45, 1.30, .85), (.45, 1.36, .93)], .04, steel, RUST, .8, 9); k.rail([(.62, .16, 1.1), (.62, .16, -.55)], .95, .8, steel, yellow, .5, radius=.018)
            # winch drum with its rope behind the boom foot
            k.lathe([(0, -.17), (.19, -.17), (.19, -.15), (.115, -.15)] + [(.115 + .012 * (i % 2), -.14 + i * .0187) for i in range(16)] + [(.115, .15), (.19, .15), (.19, .17), (0, .17)], "metal",
                    (.30, .29, .28), .5, 16, (0, 1.10, .42), (1, 0, 0))
        with k.at((-.98, .2, -.35)):                                   # cab
            k.box((0, .72, 0), (.86, 1.44, 1.15), steel, yellow, .35, cell=_lod(k, .75, 3))
            if d < 2:
                for p, yaw, w, h, y in (((0, 0, -.575), 180, .74, .96, .88), ((-.43, 0, .12), 270, .70, .74, 1.0), ((.43, 0, .0), 90, .92, .74, 1.0), ((0, 0, .575), 0, .50, .40, 1.15)):
                    with k.at((p[0], y, p[2]), yaw=yaw):
                        k.box((0, 0, .008), (w - .06, h - .06, .02), "glass", (.13, .17, .19), .02)
                        for s in (-1, 1) if d == 0 else ():            # rubber frame round the pane
                            k.box((s * (w / 2 - .02), 0, .012), (.04, h, .04), "moulded", BLACK, .3); k.box((0, s * (h / 2 - .02), .012), (w, .04, .04), "moulded", BLACK, .3)
                        if d == 0 and yaw in (180, 90):                # wiper, bars before the lower pane
                            k.beam((.05, -h / 2 + .06, .05), (-.16, h / 2 - .22, .035), .014, .012, "moulded", BLACK, .3, up=(0, 0, 1))
                k.box((0, 1.47, -.05), (.98, .06, 1.35), steel, yellow, .4)
            if d == 0:
                k.box((-.44, .58, -.02), (.02, .03, .14), "metal", GALV, .4); k.box((0, 1.52, .15), (.42, .10, .34), "moulded", (.70, .71, .70), .4)
                for x in (-.32, .32):                                  # work lamps under the roof edge
                    with k.at((x, 1.36, -.72), pitch=18):
                        k.box((0, 0, 0), (.16, .11, .08), "moulded", BLACK, .3); k.box((0, 0, -.043), (.13, .085, .01), "glass", (.82, .80, .72), .5)
                k.icicles((-.48, 1.44, -.715), (.48, 1.44, -.715), .20, "cab0", .07, .8); k.icicles((-.48, 1.44, -.7), (-.48, 1.44, .6), .16, "cab1", .08, .7)
                k.pipe([(-.43, 1.05, -.62), (-.56, 1.10, -.78)], .009, "moulded", BLACK, .3, 5); k.box((-.58, 1.10, -.80), (.14, .20, .03), "moulded", BLACK, .3)
        with k.at((0, 1.38, -.12), pitch=34):                          # boom, drawn along its own axis
            R = 7.2; box = ((1, -1), (1, 1), (-1, 1), (-1, -1))
            sec = [(-R, .10, .10), (-R * .55, .14, .17), (-R * .5, .15, .20), (0, .16, .20)]
            g = np.array([[(w * a, h * b, z) for a, b in box] for z, w, h in sec])
            k.grid(g, steel, yellow, .36, 25, close=True); k.poly(g[-1], steel, yellow, .3); k.poly(g[0][::-1], steel, yellow, .3)
            tip_ = np.array([[(w * a * 1.02, h * b * 1.02, z) for a, b in box] for z, w, h in ((-R + .15, .102, .105), (-R + 1.25, .115, .126))])
            if d < 2:                                                  # red and white head, so that crews see it swing
                for i in range(4):
                    k.grid(tip_[0] + (tip_[1] - tip_[0]) * np.array([i / 4, (i + 1) / 4])[:, None, None], steel, ((.62, .11, .07), (.80, .79, .75))[i % 2], .35, 25, close=True)
            if d == 0:
                k.cylinder((-.05, .0, -R + .02), (.05, .0, -R + .02), .17, steel, dark, .5, 18)
                for s in (-1, 1):
                    k.cylinder((s * .06, 0, -R + .02), (s * .13, 0, -R + .02), .10, steel, worn, .6, 12)
                    for (z0, w0, h0), (z1, w1, h1) in zip(sec, sec[1:]):     # paint gone from the lower flange edges
                        k.beam((s * w0, -h0, z0), (s * w1, -h1, z1), .024, .03, steel, worn, .8)
                for q, w, h in ((-.5, .16, .20), (-2.0, .155, .20), (-3.6, .15, .20), (-4.9, .13, .15), (-6.1, .115, .125)):   # weld collars and hose clips
                    k.box((0, 0, q), (2 * w + .035, 2 * h + .035, .055), steel, worn, .6)
                    k.box((w + .035, .03, q), (.05, .16, .07), "metal", GALV, .5)
                for i in range(3):                                     # hoses to the head
                    k.pipe(_curve([(.20, .08 - .05 * i, z) if j % 2 == 0 else (.205, .055 - .05 * i, z) for j, z in enumerate((-.3, -1.25, -2.0, -2.8, -3.6, -4.3, -4.9, -5.5, -6.1))], 2), .016, "moulded",
                           hose, .3, 5)
                k.pipe([(0, .31, .30), (0, .27, -R * .5), (0, .17, -R + .02)], .010, "metal", dark, .3, 4, caps=False)              # hoist rope along the boom, on rollers
                for z, h in ((-1.8, .27), (-3.6, .25), (-5.4, .20)):
                    k.cylinder((-.05, h - .03, z), (.05, h - .03, z), .025, "metal", GALV, .4, 8)
        c, s = np.cos(np.radians(34)), np.sin(np.radians(34)); tip = np.array([0, 1.38 + 7.2 * s, -.12 - 7.2 * c])
        mid = np.array([0, 1.38 + 2.9 * s - .17 * c, -.12 - 2.9 * c])
        below = lambda q: (0, 1.38 + q * s - .19 * c, -.12 - q * c - .19 * s); k.icicles(below(3.2), below(6.0), .24, "boom", .12, .65)
        foot = np.array([0, .30, -.62]); h = foot + (mid - foot) * .55
        k.pipe([foot, h], .10, steel, yellow, .38, _lod(k, 14, 5, 3))
        k.pipe([h, mid], .06, "metal", (.80, .81, .81), .1, _lod(k, 12, 4, 3), caps=False)
        if d == 0:
            v = (mid - foot) / np.linalg.norm(mid - foot)
            k.cylinder(h - v * .07, h + v * .02, .118, steel, worn, .7, 14)
            for x, e in ((-.045, .15), (.045, .50)):                   # feed hoses that swing with the cylinder
                a = foot + (h - foot) * e + (x, .10, 0); k.pipe(_curve([a, a + (x, .16, .04), (x * 2, .75, -.42), (x * 3, .62, .10), (x * 3, .40, .55)], 5), .018, "moulded", hose, .3, 6)
        drop = 3.6; r = _lod(k, .011, .016, .03)
        for x in (-.07, .07) if d == 0 else (0,):
            k.pipe([tip + (x, -.05, -.12), tip + (x * .7, -drop, -.12)], r, "metal", dark, .3, _lod(k, 5, 3, 3), caps=False)
        with k.at(tip + (0, -drop, -.12)):
            if d == 0:                                                 # hook block: two cheeks over a sheave, swivel, safety hook
                with k.at(yaw=90):
                    for x in (-.075, .075):
                        k.prism([(-.10, -.32), (.10, -.32), (.15, -.12), (.12, .04), (-.12, .04), (-.15, -.12)], x - .015, x + .015, steel, (.70, .12, .08), .45)
                k.cylinder((-.05, -.10, 0), (.05, -.10, 0), .13, "metal", (.30, .29, .28), .5, 16); k.cylinder((-.10, -.10, 0), (.10, -.10, 0), .035, "metal", GALV, .5, 8)
                k.box((0, -.27, 0), (.13, .10, .12), steel, dark, .5)
            else:
                k.box((0, -.14, 0), (.16, .34, .24), steel, (.70, .12, .08), .3)
            if d < 2:
                k.pipe(_curve([(0, -.3, 0), (0, -.45, 0), (0, -.52, .09), (0, -.65, .11), (0, -.75, .02), (0, -.72, -.09), (0, -.63, -.12)], 2) if d == 0 else [(0, -.3, 0), (0, -.72, 0)], .03, steel,
                       dark, .5, _lod(k, 9, 3))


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
        if d < 2:                                                      # weed and shells below, the ice of the last gale above
            m = _lod(k, 48, 16); a = np.arange(m) * 2 * np.pi / m; w = lambda s_, f: np.sin(f * a + k.rand(f"by{s_}", 0, 6.28))
            ring = lambda y, r: np.stack([r * np.sin(a), np.broadcast_to(y, a.shape), r * np.cos(a)], 1)
            k.grid(np.array([ring(-.60, 1.30), ring(-.2, 1.35 + .03 * w(1, 9)), ring(.05, 1.35 + .03 * w(2, 11)), ring(.18 + .05 * w(3, 7), 1.29)]), "moulded", (.12, .13, .07), .7, 60, close=True)
            top = .29 + .08 * w(4, 2) + .05 * w(5, 5) + .035 * w(6, 13)
            k.grid(np.array([ring(.02, 1.30), ring(.10, 1.40 + .035 * w(7, 6)), ring(.19, 1.42 + .04 * w(8, 5)), ring(top, 1.405 + .02 * w(9, 9)), ring(top + .05, 1.29)]), "ice", (.62, .70, .74), .4, 70, close=True)
            k.grid(np.array([ring(top - .05 + .035 * w(10, 8), 1.40 + .035 * w(8, 5)), ring(top, 1.414 + .02 * w(9, 9)), ring(top + .055, 1.28)]), "snow", (.9, .93, .96), .1, 70, close=True)
        for q in range(8 if d == 0 else 0):
            c = [np.array([.555 * np.sin(np.radians(45 * j)), 3.25, .555 * np.cos(np.radians(45 * j))]) for j in (q, q + 1)]; k.icicles(c[0], c[1], .30, f"byi{q}", .06, .85)
            c = [np.array([1.41 * np.sin(np.radians(45 * j)), .32, 1.41 * np.cos(np.radians(45 * j))]) for j in (q, q + 1)]; k.icicles(c[0], c[1], .14, f"byr{q}", .09, .7)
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
        k.lathe([(0, .19), (.105, .19)] + [(.105 + .022 * (i % 2), .215 + i * .026) for i in range(8)] + [(.09, .42), (0, .44)] if d == 0 else [(0, .19), (.12, .2), (.12, .42), (0, .45)], "glass", (.80, .80, .74),
                .8, _lod(k, 18, 7), (0, y1 + .05, 0)) if d < 2 else None
        if d == 0:
            k.lathe([(0, .435), (.135, .435), (.13, .46), (.05, .50), (0, .505)], steel, black, .3, 16, (0, y1 + .05, 0))
            for a in range(9):                                         # spikes keep the gulls off
                k.cylinder((.09 * np.sin(a * .7), y1 + .52, .09 * np.cos(a * .7)), (.17 * np.sin(a * .7), y1 + .68, .17 * np.cos(a * .7)), .004, "metal", GALV, .3, 3, caps=False)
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
    *HARBOUR,
)
