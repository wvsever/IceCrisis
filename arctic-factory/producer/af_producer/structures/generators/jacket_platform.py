"""Small offshore platform: a battered four-legged steel jacket, wells through its middle, a cellar deck and a main deck.

Parameters give the steelwork; what stands on the decks is components, with host `cellar` or `main` for a height above that deck.
"""
import numpy as np
from ..components import process, winter  # noqa: F401  they register their components
from ..design import COMPONENTS, Choice, Finish, Group, List, Material, Number, Whole, component_type, generator, place
from ..kit import _v
from ..platforms import (BLACK, DARK, GALV, GRATE, GREEN, GREY, LIGHT, PIPES, RED, S, SAND, YELLOW, bars, boxes, ibeams, ladder, rail, run, stairs, underside)

CORNERS = ((-1, -1), (1, -1), (1, 1), (-1, 1))


def _half(p):
    """Half the width of the jacket at a height."""
    return lambda y: p.jacket.half + (p.jacket.top - y) * p.jacket.batter


def _wells(p):
    w = p.wells; return [((i - (w.columns - 1) / 2) * w.spacing, (j - (w.rows - 1) / 2) * w.spacing) for i in range(w.columns) for j in range(w.rows)]


# ---- components that only this platform has ------------------------------------------------------------------------
def _drains(k, c, p):
    """Drain lines from the cellar deck to below the main deck, side by side along X."""
    height, key = p.main - p.cellar, c.key or c.id
    for i in range(c.count):
        x = c.step * i; y = height - 1.6 - .25 * (i % 2)
        run(k, [(x, .3, 0), (x, y, 0), (x, y, 2.2)], .09, k.choice(f"{key}m{i}", PIPES), f"{key}{i}", 2.5)


def _deck_stair(k, c, p):
    """Stair from the cellar deck up to the main deck outside the right edge, with its landings."""
    up, yel = p.main - p.cellar, p.steel; a, b = up / 2 + .1, .1 - up / 2
    stairs(k, (a, 0, 0), (b, up, 0))
    boxes(k, [(a + 1, -.05, -.5, 2, .08, 2.4), (b - 1, up - .05, -.2, 2, .08, 1.8)], GRATE)
    bars(k, [((q, -.1, -1.6), (q, -.1, .6)) for q in (a + .1, a + 1.9)] + [((q, up - .15, -1.6), (q, up - .15, .6)) for q in (b - .1, b - 1.9)], .16, yel, 4, .2, to=1)
    rail(k, [(a + .1, 0, .65), (a + 2, 0, .65), (a + 2, 0, -1.6)]); rail(k, [(b, up, .65), (b - 2, up, .65), (b - 2, up, -.8)])


def _landing(k, c, p):
    """Boat landing on the front of the jacket, at sea level, with fenders, two decks, stairs and a ladder to the cellar deck."""
    half, Yc = _half(p), p.cellar; fend = c.finish; yel = p.steel; r = half(2) + .2; top = Yc - 4.7
    with k.at((0, 0, -r)):
        z = -2.6
        for y in (1.2, 3.4):
            boxes(k, [(0, y, (z - .2) / 2 - .4, 6.6, .08, 1.9)], GRATE)
            bars(k, [((-3.4, y - .1, q), (3.4, y - .1, q)) for q in (-.6, z)], .3, fend, 8)
            bars(k, [((x, y - .1, .4), (x, y - .1, z)) for x in (-3.3, -1.1, 1.1, 3.3)], .26, fend, 8, to=1)
        xs = np.linspace(-3.4, 3.4, 7)
        bars(k, [((x, -2.2, z - .25), (x, 4.6, z - .25)) for x in xs], .42, fend, 10, caps=True)
        bars(k, [((x, -1.6, z - .5), (x, 4.2, z - .5)) for x in xs], .3, ("moulded", BLACK, .5), 8, caps=True, to=1)
        bars(k, [((-3.6, y, z - .1), (3.6, y, z - .1)) for y in (-2, 4.4)], .34, fend, 10)
        bars(k, [((x, -2, z), (x, -6.5, r - half(-6.5))) for x in (-3, 3)] + [((s * 3.4, 4.4, z), (s * half(8.5), 8.5, r - half(8.5))) for s in (-1, 1)], .34, fend, 10)
        rail(k, [(-3.3, 3.44, -.6), (-3.3, 3.44, z + .2)]); stairs(k, (2.6, 1.24, -1.0), (-.6, 3.44, -1.0), .7)
        stairs(k, (-2.4, 3.44, -1.2), (2.4, top, -1.2)); boxes(k, [(3.2, top - .04, -1.2, 1.8, .08, 2.2)], GRATE)
        rail(k, [(2.4, top, -2.2), (4.1, top, -2.2), (4.1, top, -.1), (2.4, top, -.1)])
        bars(k, [((3.2, top - .1, -1.2), (3.2, 4.4, z)), ((3.2, top - .1, -2), (4.6, Yc - .7, -1.5)), ((4, top - .1, -.2), (4.6, Yc - .7, -.2))], .16, yel, 6, to=1)
        with k.at((2.4, top, -.95), 180):
            ladder(k, Yc - top)


OWN = {"drain-lines": _drains, "deck-stair": _deck_stair, "boat-landing": _landing}


def _fits(p, components, materials):
    j = p.jacket; X, Z = p.deck
    if not p.cellar < p.main - 3.5:
        yield f"main deck at {p.main} m leaves no headroom over the cellar deck at {p.cellar} m"
    if not j.foot < 2.2 < j.top or not p.cellar - 3 < j.top < p.main:
        yield "jacket: foot, sea level, cellar deck and top do not follow each other"
    if min(X, Z) < j.half + 1:
        yield f"deck of {X} by {Z} m (half) does not cover the jacket, {j.half} m"
    if any(a <= b for a, b in zip(j.frames, j.frames[1:])) or j.frames[0] >= p.cellar or j.frames[-1] < j.foot:
        yield "jacket.frames go from the top down, between cellar deck and foot"
    wells = _wells(p)
    if wells and (max(abs(x) for x, _ in wells) > j.half - 1.2 or max(abs(z) for _, z in wells) > j.half - 1.2):
        yield f"{len(wells)} wells at {p.wells.spacing} m do not fit between the legs"
    for c in components:
        if c.type == "boat-landing" and p.cellar < 11:
            yield "a boat landing needs the cellar deck at 11 m or higher"
        if c.host in ("cellar", "main") and (abs(c.position[0]) > X + 2.5 or abs(c.position[2]) > Z + 2.5):
            yield f"{c.id} stands beside the {c.host} deck"


@generator("jacket-platform", kind="water", check=_fits, hosts=("cellar", "main"),
           parameters=dict(
               cellar=Number(8, 40, 13), main=Number(12, 50, 20), deck=List(Number(5, 30), 2, 2, (9.5, 8.0)),
               jacket=Group(half=Number(3, 15, 5.6), top=Number(6, 40, 14), foot=Number(-150, -5, -47), batter=Number(0, .15, .078, "metres for every metre down"),
                            frames=List(Number(-148, 38), 2, 10, (9.5, -6.5, -25.0, -44.5)), leg=Number(.5, 3, 1.25)),
               wells=Group(columns=Whole(0, 6, 3), rows=Whole(1, 4, 2), spacing=Number(1.8, 4, 2.6)),
               risers=List(Group(x=Choice(-1, 1), z=Choice(-1, 1), radius=Number(.1, .6)), most=4, default=())),
           materials=dict(steel=Finish("painted-steel", YELLOW, .38), submerged=Finish("painted-steel", (.21, .22, .16), .42), deck=Finish("painted-steel", GREY, .4)),
           components=(*process.EVERYTHING, "snow-sheet", "icicle-row",
                       component_type("drain-lines", count=Whole(1, 12, 6), step=Number(.5, 4, 1.6), key=winter.KEY), component_type("deck-stair"),
                       component_type("boat-landing", finish=Material("steel"))))
def jacket_platform(k, p, components, materials):
    own = _Steel(p, materials)
    _jacket(k, own); _decks(k, own); _wellheads(k, own)
    for c in components:
        y = {"cellar": p.cellar, "main": p.main}.get(c.host, 0)
        with k.at((0, y, 0)):
            if c.type in OWN:
                with k.at(c.position, *c.rotation):
                    OWN[c.type](k, c, own)
            else:
                place(k, (c,), materials, COMPONENTS)


class _Steel:
    """The parameters together with the finishes of the steelwork."""
    def __init__(self, p, materials): self.p, self.steel, self.wet, self.plate = p, materials.steel, materials.submerged, materials.deck
    def __getattr__(self, name): return getattr(self.p, name)


def _jacket(k, p):
    d = k.detail; yel, wet = p.steel, p.wet; J = p.jacket; top, foot = J.top, J.foot; half = _half(p)
    at = lambda i, y: _v((CORNERS[i % 4][0] * half(y), y, CORNERS[i % 4][1] * half(y)))

    def leg(y0, y1, w, m, sides):
        bars(k, [(at(i, y0), at(i, y1)) for i in range(4)], w, m, sides, cut=3)
    n = 20; leg(2.2, top, J.leg, yel, n); leg(foot, 2.2, J.leg + .02, wet, n)
    lv = J.frames
    for y in lv:
        bars(k, [(at(i, y), at(i + 1, y)) for i in range(4)], .72, yel if y > 2 else wet, 12, cut=3)
        if y < 0:
            bars(k, [(at(0, y), at(2, y)), (at(1, y), at(3, y))], .5, wet, 10, to=1)
    for y0, y1 in zip(lv[1:], lv):
        for i in range(4):
            for a, b in ((at(i, y0), at(i + 1, y1)), (at(i + 1, y0), at(i, y1))):
                if y1 > 2.2 > y0:                              # change of colour in the splash zone
                    c = a + (b - a) * (2.2 - a[1]) / (b[1] - a[1]); bars(k, [(c, b)], .62, yel, 12, cut=3); bars(k, [(a, c)], .64, wet, 12, cut=4)
                else:
                    bars(k, [(a, b)], .66, yel if y0 > 2 else wet, 12, cut=6)
    if d == 0:                                                 # joint cans and anodes
        bars(k, [(at(i, y - .9), at(i, y + .9)) for i in range(4) for y in lv], J.leg + .17, wet, 20, caps=True)
        bars(k, [(at(i, lv[0] - .9), at(i, lv[0] + .9)) for i in range(4)], J.leg + .19, yel, 20, caps=True)
        bars(k, [(at(i, y - 1), at(i, y + 1)) for i in range(4) for y in (-14, -32) if y > foot + 2], 1.7, S(LIGHT, .8), 6, caps=True)
        bars(k, [(at(i, top - 2.2), at(i, top - 2.0)) for i in range(4)], J.leg + .25, S(DARK), 20, caps=True)
    con, Yc = _wells(p), p.cellar                              # conductors and risers with guide frames
    if con:
        bars(k, [((x, foot, z), (x, 2.2, z)) for x, z in con], .78, wet, 14, cut=8)
        bars(k, [((x, 2.2, z), (x, Yc + 1, z)) for x, z in con], .76, yel, 14, cut=3)
        s = p.wells.spacing; wide, deep = (p.wells.columns - 1) / 2 * s, (p.wells.rows - 1) / 2 * s + 1.1
        for y in lv[:-1]:
            r = half(y)
            bars(k, [((-r, y, z), (r, y, z)) for z in (-deep, deep)] + [((x, y, -deep), (x, y, deep)) for x in np.arange(-wide - s / 2, wide + s, s)], .36, yel if y > 0 else wet, 8, to=1)
    for i, riser in enumerate(p.risers):
        sx, sz, r, o = riser.x, riser.z, riser.radius, 1.3; q = lambda y: (sx * (half(y) + .1), y, sz * (half(y) - o))
        run(k, [q(foot), q(2.2)], r + .01, wet, f"wr{i}", 0)
        run(k, [q(2.2), (sx * 6.5, Yc - 1.2, sz * 4.2), (sx * 6.5, Yc + 1.5, sz * 4.2), (sx * 3, Yc + 1.5, sz * 4.2)], r, S(YELLOW, .4), f"wq{i}", 5)
        bars(k, [((sx * (half(y) - .2), y, sz * (half(y) - o)), (sx * (half(y) + .3), y, sz * (half(y) - o))) for y in (5, 9)], .75, S(DARK), 10, caps=True, to=0)


def _decks(k, p):
    yel, (X, Z), Yc, Ym = p.steel, p.deck, p.cellar, p.main; h = p.jacket.half
    underside(k, -X, X, -Z, Z, Yc, "wc", grid=(5.2, 5.2), step=1.2, deep=.7, m=yel, pipes=8)
    with k.using(cell=max(2, k.cell)):
        k.box((0, Ym - .06, 0), (2 * X + 1.6, .12, 2 * Z + 1), *p.plate)
    lx, lz = sorted({-X - .5, -h, 0, h, X + .5}), (-Z - .3, .4 - h, 0, h - .4, Z + .3)
    ibeams(k, [((x, Ym - .12, -Z - .4), (x, Ym - .12, Z + .4)) for x in lx] + [((-X - .7, Ym - .13, z), (X + .7, Ym - .13, z)) for z in lz], .34, .75, yel, cut=3)
    ibeams(k, [((x, Ym - .12, -Z), (x, Ym - .12, Z)) for x in np.arange(-X + .9, X, 1.25)], .14, .32, yel, cut=5, to=0)
    P = [(sx * h, sz * (h - .4)) for sx, sz in CORNERS]; j = [1, 2, 3, 0]
    bars(k, [((x, Yc - 1, z), (x, Ym - .3, z)) for x, z in P], .7, yel, 14, cut=2)
    bars(k, [((P[i][0], Yc + .2, P[i][1]), (P[q][0], Ym - .9, P[q][1])) for i, q in enumerate(j) if i != 0], .34, yel, 10)
    bars(k, [((sx * X, Yc, sz * Z), (sx * X, Ym - .5, sz * Z)) for sx, sz in CORNERS], .26, yel, 4)
    e = .1                                                     # the gap in the front rail is where the ladder from the sea arrives
    rail(k, [(3.2, Yc, -Z + e), (X - e, Yc, -Z + e), (X - e, Yc, Z - e), (-X + e, Yc, Z - e), (-X + e, Yc, -Z + e), (1.6, Yc, -Z + e)])
    x, z = X + .7, Z + .4; rail(k, [(-x, Ym, -z), (x, Ym, -z), (x, Ym, z), (-x, Ym, z)], closed=True)


def _wellheads(k, p):
    Yc, side = p.cellar, p.deck[0] - 3.1
    for i, (x, z) in enumerate(_wells(p)):
        with k.at((x, Yc, z)):
            c = S(k.choice(f"wx{i}", (YELLOW, RED, GREEN)), .3)
            bars(k, [((0, 0, 0), (0, 3.1, 0))], .42, c, 10)
            boxes(k, [(0, y, 0, .75, .5, .75) for y in (.9, 1.7, 2.5)], c, to=1)
            bars(k, [((0, y, 0), (0, y + .12, 0)) for y in (.5, 1.25, 2.05, 2.9, 3.1)], .8, S(DARK), 12, caps=True, to=0)
            s = np.sign(z) or 1
            bars(k, [((0, 2.5, 0), (0, 2.5, s * 1)), ((0, 1.7, 0), (.95, 1.7, 0))], .22, c, 8, to=1)
            bars(k, [((0, 2.5, s * .7), (0, 2.5, s * .74)), ((.8, 1.7, 0), (.84, 1.7, 0))], .6, S(RED), 12, caps=True, to=0)
            run(k, [(0, 2.5, s), (0, 2.5, s * 1.6), (0, 4.3 + .3 * (i % 3), s * 1.6), (side - x, 4.3 + .3 * (i % 3), s * 1.6)], .11,
                k.choice(f"wm{i}", (GALV, S(LIGHT), S(SAND))), f"wt{i}", 3)
    if _wells(p):                                              # hatches over them
        boxes(k, [(x, p.main + .1, z * 1.0, 1.9, .2, 1.9) for x, z in _wells(p)], S(YELLOW, .35))
        boxes(k, [(x, p.main + .26, z, .5, .1, .12) for x, z in _wells(p)], S(DARK), to=0)
