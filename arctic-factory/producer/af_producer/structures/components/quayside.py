"""What a quay carries: fenders and ladders on its walls, bollards, lamps, a crane and cargo on its deck.

Each function draws one fitting from typed settings. Those of a wall draw in the frame of that wall: local z = 0 is its
face, +Z the water, x runs along it. Those of the deck draw at the origin, standing on Y = 0. `key` seeds their chance.
"""
from contextlib import contextmanager
import numpy as np
from ..harbour import (BLACK, CONC, GALV, ROPE, RUST, _bar, _barrel, _bollard, _chain, _coil, _curve, _drain, _drain_grating, _eye, _forklift, _great_tyre, _hawser,
                       _ladder, _life_ring, _lod, _pallet, _panel_fender, _service_post, _street_lamp, _tub, _wall_ladder, _wheel_bin, _wrapped)


# ---- on the walls --------------------------------------------------------------------------------------------------
def below(deck, drop):
    """Height `drop` metres under the deck, free of the noise in the last digits, which would show in the files."""
    return round(deck - drop, 9)


def panel_fender(k, x, deck, key, height=1.75, width=1.05):
    """Steel frame with sliding pads; its top hangs half a metre below the deck."""
    _panel_fender(k, x, below(deck, .5 + height), below(deck, .5), width, key)


def tyre_fender(k, x, deck, key, radius=.64):
    """Worn loader tyre on two chains."""
    _great_tyre(k, x, below(deck, 1.18) + k.rand(key, -.06, .08), -.08, radius, below(deck, .26), key)


def roller_fender(k, x, deck, key, length=1.7):
    """Long rubber cylinder slung on chains through its bore."""
    d, L, y = k.detail, length, below(deck, 1.08)
    k.lathe([(0, .3), (.08, .3), (.08, 0), (.22, .02), (.24, .05), (.24, L - .05), (.22, L - .02), (.08, L), (.08, L - .3), (0, L - .3)] if d == 0 else [(0, 0), (.24, 0), (.24, L), (0, L)], "moulded",
            (.105, .105, .11), .65, _lod(k, 18, 6), (x - L / 2, y, .25), (1, 0, 0), 40)
    for e in (-1, 1):
        _eye(k, x + e * (L / 2 + .3), below(deck, .28), 0, .17); _chain(k, (x + e * (L / 2 + .28), below(deck, .32), .05), (x + e * (L / 2 - .01), y + .02, .25), .04)


def drain(k, x, deck, key):
    """Cast outlet with its frozen run-off down to the tide."""
    _drain(k, x, below(deck, .88), .12, key)


def wall_ladder(k, x, deck, key):
    """Steel ladder in a niche, with grab hoops over the deck. The wall leaves `LADDER` metres open on both sides of x."""
    _wall_ladder(k, x, -1.9, deck, key=key)


LADDER = .36


# ---- on the deck ---------------------------------------------------------------------------------------------------
# These take the place `p` of their foot and a `yaw`, because flat faces get their texture from where they are drawn.
def bollard(k, p, key, paint=(.13, .13, .14), turns=0, size=1.15):
    _bollard(k, *p, paint, size, turns, key)


def mooring_line(k, side, x, z, deck, edge, run):
    """Rope from a bollard at (x, z) over the kerb of the wall at `edge`, down the face and away under water, `run` metres along the quay."""
    s, g, y = side, np.sign(run), deck + .25; c = s * edge
    _hawser(k, [(x - s * .1, y, z - g * .16), (x + s * .13, y, z - g * .12), (c - s * .17, deck + .245, z + run * .22), (c + s * .06, below(deck, .25), z + run * .36), (c + s * .13, below(deck, .95), z + run * .58),
                (c + s * .22, .2, z + run * .74), (c + s * .5, -.9, z + run)])


def street_lamp(k, p, yaw, key, height=5.2):
    _street_lamp(k, *p, yaw, height, key)


@contextmanager
def _turned(k, p, yaw):
    """Where to draw something that has no front of its own: at its place, or round the origin of a turned frame."""
    if yaw:
        with k.at(p, yaw):
            yield (0, 0, 0)
    else:
        yield p


def cabinet(k, p, yaw, paint=(.24, .36, .34)):
    """Electrical cabinet; its doors face +X."""
    with _turned(k, p, yaw) as (x, y, z):
        k.box((x, y + .6, z), (.5, 1.2, .36), "painted-steel", paint, .4)


def cabinet_finish(k, p, yaw, paint=(.24, .36, .34)):
    with _turned(k, p, yaw) as (x, y, z):
        k.box((x, y + 1.22, z), (.58, .05, .44), "painted-steel", paint, .4)
        k.box((x + .26, y + .62, z), (.02, .95, .28), "painted-steel", tuple(v * f for v, f in zip(paint, (.28 / .24, .42 / .36, .40 / .34))), .4)
        k.icicles((x + .26, y + 1.195, z - .2), (x + .26, y + 1.195, z + .2), .14, "cab", .05, .8)


def service_post(k, p, yaw, key):
    _service_post(k, *p, yaw, key)


def wheel_bin(k, p, yaw, key, paint=(.12, .23, .17)):
    _wheel_bin(k, *p, yaw, paint, key)


def rope_coil(k, p, yaw, key, radius=.4, turns=10, thick=.026, paint=ROPE):
    with _turned(k, p, yaw) as q:
        _coil(k, q, radius, turns, thick, paint, key)


def pallet_stack(k, p, yaw, key, count=5):
    for i in range(count):
        _pallet(k, (p[0], p[1] + .144 * i, p[2]), yaw + k.rand(f"{key}{i}", -4, 4), f"{key}{i}")


def wrapped_pallet(k, p, yaw, key, size=(1.16, .95, .78), paint=(.66, .70, .73)):
    _wrapped(k, *p, yaw, size, key, paint)


def fish_tubs(k, p, yaw, key, count=3, paint=(.13, .30, .47), top=(.74, .56, .16)):
    """Insulated fish tubs on each other; from the third on they have the paint `top`, and the last is full of ice."""
    for j in range(count):
        with k.at((p[0] + k.rand(f"ft{key}{j}", -.03, .03), p[1] + .60 * j, p[2]), yaw=yaw + k.rand(f"fy{key}{j}", -2, 2)):
            _tub(k, (0, .08, 0), (1.15, .52, .92), paint if j < 2 else top, fill=j == count - 1)
            for e in (-.42, 0, .42) if k.detail == 0 else ():
                k.box((e, .04, 0), (.14, .10, .86), "moulded", [c * .8 for c in paint], .4)


def forklift(k, p, yaw):
    _forklift(k, *p, yaw)


def barrel(k, p, yaw, paint=(.10, .24, .44), steel=False):
    with _turned(k, p, yaw) as q:
        _barrel(k, q, paint, "painted-steel" if steel else "moulded")


def life_ring_post(k, p, yaw):
    """Life ring on its own post; it faces +Z."""
    with k.at(p, yaw):
        k.box((0, .75, 0), (.09, 1.5, .09), "metal", GALV, .4); _life_ring(k, 0, 1.25, .05)


def cargo_block(k, p, yaw, size=(1.1, 1.2, 1.9), paint=(.55, .58, .60)):
    """Plain block that stands for small cargo seen from afar."""
    with _turned(k, p, yaw) as (x, y, z):
        k.box((x, y + size[1] / 2, z), size, "moulded", paint, .4)


def crane(k, p, yaw, **settings):
    with k.at(p, yaw):
        pedestal_crane(k, **settings)


# A pressed, alternating diamond pattern on a steel valve cover.
HATCH_TREAD_GRID = 8
HATCH_TREAD_HALF_LENGTH = .045
HATCH_TREAD_HALF_WIDTH = .012
HATCH_TREAD_RISE = .003


def _hatch_tread(k, x, y, z):
    """Raised diamond ridges fused visually to the plate; no gameplay relief."""
    a, b, rise = HATCH_TREAD_HALF_LENGTH, HATCH_TREAD_HALF_WIDTH, HATCH_TREAD_RISE
    for i in range(HATCH_TREAD_GRID):
        for j in range(HATCH_TREAD_GRID):
            cx, cz = x + (i - 3.5) * .12, z + (j - 3.5) * .12
            dx, dz = (a, b) if (i + j) % 2 == 0 else (b, a)
            corners = [(cx - dx, y, cz), (cx, y, cz + dz),
                       (cx + dx, y, cz), (cx, y, cz - dz)]
            tip = (cx, y + rise, cz)
            # Facets face up and out. Their base is on the existing cover.
            for u, v in zip(corners, corners[1:] + corners[:1]):
                k.poly([u, v, tip], "metal", (.39, .38, .36), .65)


def hatch(k, p, yaw):
    """Chequer plate over a valve pit, flush in a frame."""
    with _turned(k, p, yaw) as (x, y, z):
        k.box((x, y + .004, z), (1.1, .02, 1.1), "metal", (.34, .33, .32), .7, skip="-y", cell=.3)
        if k.detail == 0:
            _hatch_tread(k, x, y + .014, z)
            for a, b, w, l in ((0, -.55, 1.18, .05), (0, .55, 1.18, .05), (-.55, 0, .05, 1.18), (.55, 0, .05, 1.18)):
                k.box((x + a, y + .008, z + b), (w, .02, l), "painted-steel", RUST, .8, skip="-y", cell=.3)


def channel(k, p, yaw, length=26.0):
    """Grating over a drain that runs along the quay."""
    with _turned(k, p, yaw) as (x, y, z):
        _drain_grating(k, x, y, z, length, .36)


def pedestal_crane(k, paint=(.74, .49, .10), slew=48.0, luff=34.0, drop=3.6):
    """Pedestal crane with a stiff box boom of 7.2 m. `slew` turns the boom from -Z, `luff` raises it, and the hook hangs `drop` metres below its tip."""
    d = k.detail; steel = "painted-steel"; yellow, dark = paint, (.20, .21, .22); worn = tuple(v * f for v, f in zip(paint, (.70 / .74, .45 / .49, 1))); hose = (.07, .07, .075)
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
    with k.at((0, 2.56, 0), yaw=slew):                                   # slewing part; the boom points to -Z here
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
        with k.at((0, 1.38, -.12), pitch=luff):                          # boom, drawn along its own axis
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
        c, s = np.cos(np.radians(luff)), np.sin(np.radians(luff)); tip = np.array([0, 1.38 + 7.2 * s, -.12 - 7.2 * c])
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
        r = _lod(k, .011, .016, .03)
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
