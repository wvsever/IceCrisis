"""Guyed lattice mast of three legs with antennas; cabins, fences and banks of snow are components round its foot."""
import numpy as np
from ..components import enclosures, winter  # noqa: F401  they register their components
from ..design import Colour, Finish, Flag, Group, List, Number, Whole, component_type, generator, place
from ..harbour import BLACK, CONC, GALV, _bar, _lod

STEEL = "painted-steel"


def _bridge(k, c, materials):
    """Covered cable run from the mast to a cabin, on two posts."""
    if k.detail < 2:
        k.box((0, 2.62, 0), (c.length, .05, .32), "metal", GALV, .3)
        for x in (.116 * c.length, .342 * c.length):
            _bar(k, (x, -.4, -.12), (x, 2.6, -.12), .03, sides=(6, 3))


def _stands(p, components, materials):
    for name in ("guys", "dishes", "panels", "whips"):
        for x in getattr(p, name):
            if x.height > p.height:
                yield f"{name}: {x.height} m is above the top of the mast at {p.height} m"
    highest = max((g.height for g in p.guys), default=0)
    if p.height - highest > max(9, .45 * p.height):
        yield f"the mast stands free for {p.height - highest:.0f} m above its highest guys"


@generator("guyed-mast", check=_stands,
           parameters=dict(
               height=Number(6, 120), face=Number(.2, 1.2, .40, "metres; from the middle to a leg"), bands=Whole(1, 15, 7), legs=Whole(3, 4, 3), colours=List(Colour(), 1, 5, ((.62, .13, .08), (.82, .82, .80))),
               anchor=Number(3, 60, 9.9), guys=List(Group(height=Number(2, 118), reach=Number(2, 62)), 1, 6),
               dishes=List(Group(height=Number(1, 118), yaw=Number(0, 360, 0, "degrees"), radius=Number(.2, 2, .6)), most=8, default=()),
               panels=List(Group(height=Number(2, 118), yaw=Number(0, 360, 0, "degrees")), most=12, default=()),
               whips=List(Group(height=Number(2, 120), out=Number(-3, 3, 0), length=Number(.5, 8, 2.5)), most=8, default=()), cables=Flag(True), lights=List(Number(2, 120), most=6, default=())),
           materials=dict(cabin=Finish("corrugated", (.42, .48, .47), .25), dish=Finish("moulded", (.78, .79, .78), .22)),
           components=("equipment-cabin", "mesh-fence", "snow-bank", "icicle-row", component_type("cable-bridge", _bridge, length=Number(.5, 8, 1.9))))
def guyed_mast(k, p, components, materials):
    d, H, r = k.detail, p.height, p.face; bands = p.bands; y0 = .35; at = lambda y: np.array([0, y, 0.])
    tint = lambda y: p.colours[int(min(y / H, .999) * bands) % len(p.colours)]
    leg = [np.array([r * np.sin(a), 0, r * np.cos(a)]) for a in np.radians([0, 120, 240] if p.legs == 3 else [0, 90, 180, 270])]; around = (60, 180, 300) if p.legs == 3 else (45, 135, 225, 315)
    k.box((0, -1.32, 0), (1.1 + r, 3.3, 1.1 + r), "concrete", CONC, .3)
    for b in range(bands):
        lo, hi = max(H * b / bands, y0), H * (b + 1) / bands
        for q in leg:
            k.pipe([q + at(lo), q + at(hi)], _lod(k, .032, .034, .06) * max(1, r / .4), STEEL, tint((lo + hi) / 2), .28, _lod(k, 7, 3, 3), caps=False)
    n = _lod(k, max(3, round(H * .56 / r)), max(2, round(H * .56 / r / 3)), 0)
    for i in range(n):
        lo, hi = y0 + (H - y0) * i / n, y0 + (H - y0) * (i + 1) / n; t = tint((lo + hi) / 2)
        for j in range(p.legs):
            a, b = leg[j], leg[(j + 1) % p.legs]; a, b = (a, b) if (i + j) % 2 else (b, a)
            k.pipe([a + at(lo), b + at(hi)], .015, STEEL, t, .28, _lod(k, 4, 3), caps=False)
            if d == 0:
                k.pipe([a + at(hi), b + at(hi)], .014, STEEL, t, .28, 4, caps=False)
    if d == 0 and p.cables:                                    # cable run and rungs inside one face
        in_ = -r * .325
        for x in (-.05, 0, .05):
            k.pipe([(x, 2.6, in_), (x, H * 23 / 30 + 40 * x, in_)], .018, "moulded", BLACK, .2, 5)
        for i in range(int((H - 6.9) / .85)):
            k.box((0, 2.7 + i * .85, in_), (.36, .03, .03), "metal", GALV, .3)
    for g in p.guys:
        for a in around:
            u = np.array([np.sin(np.radians(a)), 0, np.cos(np.radians(a))]); s, q = u * r * .5 + at(g.height), u * g.reach + at(.75)
            m = _lod(k, 7, 2, 1); t = np.linspace(0, 1, m + 1)[:, None]
            k.pipe(s + (q - s) * t - at(1) * 4 * t * (1 - t) * .28, _lod(k, .012, .014, .02), "metal", (.55, .56, .56), .35, _lod(k, 4, 3, 3), caps=False)
            if d == 0:
                v = (q - s) / np.linalg.norm(q - s); k.cylinder(q - v * .9, q - v * .35, .03, "metal", GALV, .4, 6)
                k.cylinder(s + v * 1.2, s + v * 1.45, .045, "moulded", (.30, .16, .10), .2, 8)
    for a in around:
        with k.at(yaw=a):
            k.box((0, -1.1, p.anchor), (.9, 2.9, 1.3), "concrete", CONC, .35)
            if d < 2:
                k.beam((0, .3, p.anchor + .2), (0, .85, p.anchor - .3), .05, .2, STEEL, (.4, .4, .4), .5)
    for x in p.dishes:
        _dish(k, x, r, materials.dish)
    for x in p.panels:                                         # sector antennas
        with k.at((0, x.height, 0), yaw=x.yaw):
            k.box((0, 0, r + .42), (.28, 1.9, .13), "moulded", (.80, .81, .80), .2)
            if d < 2:
                k.pipe([(0, -1.05, r + .28), (0, 1.05, r + .28)], .035, "metal", GALV, .3, _lod(k, 7, 3))
            if d == 0:
                for q in (-.6, .6):
                    k.beam((0, q, 0), (0, q, r + .28), .05, .05, "metal", GALV, .3)
                k.box((0, -1.5, r + .3), (.26, .4, .16), "moulded", (.66, .67, .66), .2)
    for w in p.whips:
        x, y, L = w.out, w.height, w.length
        if d < 2 or x == 0:
            k.pipe([(x, y, 0), (x, y + L, 0)], _lod(k, .02, .025, .03), "moulded", (.78, .78, .76), .2, _lod(k, 6, 3, 3), caps=d == 0)
        if x and d == 0:
            for q in (.1, .7):
                k.beam((0, y + q, 0), (x, y + q, 0), .04, .04, "metal", GALV, .3)
    if d < 2:
        for y in p.lights:
            k.lathe([(0, 0), (.09, 0), (.09, .1), (.075, .28), (0, .32)], "glass", (.42, .04, .03), .35, _lod(k, 12, 5), (.25, y, .2))
        red = p.colours[0]; k.poly([q + at(H) for q in leg], STEEL, red, .3); k.poly([q + at(H - .02) for q in leg[::-1]], STEEL, red, .3)
    place(k, components, materials)


def _dish(k, x, r, finish):
    """Shrouded microwave dish on a pole beside one leg."""
    d, R, z = k.detail, x.radius, r + .42
    with k.at((0, x.height, 0), yaw=x.yaw):
        k.lathe([(0, z - .05), (R * .55, z), (R, z + R * .32), (R + .02, z + R * .32), (R + .02, z + R * .32 + .18), (R * .7, z + R * .32 + .25), (0, z + R * .32 + .28)] if d == 0 else
                [(0, z), (R, z + R * .3), (R, z + R * .5), (0, z + R * .6)] if d == 1 else [(0, z), (R, z + R * .5), (0, z + R * .5)],
                *finish, _lod(k, 24, 9, 6), (0, 0, 0), (0, 0, 1))
        if d < 2:
            k.pipe([(0, -.7, z - .16), (0, .7, z - .16)], .05, "metal", GALV, .3, _lod(k, 8, 3))
        if d == 0:
            for q in (-.5, .5):
                k.beam((0, q, .1), (0, q, z - .16), .06, .06, "metal", GALV, .3)
            k.box((0, .02, z - .1), (.22, .3, .16), "moulded", (.7, .71, .70), .2)
