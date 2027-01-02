"""Small buildings and fences round technical installations."""
import numpy as np
from ..design import Flag, List, Material, Number, Point, component
from ..harbour import CONC, GALV, _lod

SIGN, STEEL = (.78, .60, .12), "painted-steel"
TRIM = (.70, .71, .69)


@component("equipment-cabin", hosts=("roof",), width=Number(1.8, 6, 2.4), depth=Number(2, 9, 3), height=Number(2.2, 4, 2.55), finish=Material("cabin"), coolers=Flag(True))
def equipment_cabin(k, c, materials):
    """Clad cabin on a slab: door in the front (-Z), two cooling units on the right (+X)."""
    d = k.detail; W, D, h = c.width, c.depth, c.height; base = .28
    k.box((0, -1.3, 0), (W + .3, 3.1, D + .3), "concrete", CONC, .3)
    k.box((0, base + h / 2, 0), (W, h, D), *c.finish)
    k.box((0, base + h + .06, 0), (W + .24, .13, D + .24), STEEL, TRIM, .25)
    if d == 2:
        return
    with k.at((0, base, -D / 2), yaw=180):
        k.box((-.35, 1.02, .02), (.98, 2.1, .07), STEEL, TRIM, .3)
        k.box((-.35, 1.0, .05), (.84, 1.95, .05), STEEL, (.24, .30, .32), .3)
        if d == 0:
            k.pipe([(-.05, 1.0, .07), (-.05, 1.0, .13), (-.18, 1.0, .13)], .012, "metal", GALV, .2, 5)
            k.box((-.35, 1.6, .085), (.3, .2, .012), STEEL, SIGN, .2)
            k.box((-.35, 2.2, .14), (1.2, .05, .32), STEEL, TRIM, .3); k.box((-.35, -.06, .3), (1.1, .16, .5), "concrete", CONC, .3)
            k.box((.72, 1.9, .06), (.16, .16, .13), "glass", (.5, .45, .3), .5)
    if c.coolers:
        with k.at((W / 2, base, 0), yaw=90):
            for u in (-.7, .5):
                k.box((u, 1.75, .17), (.85, .62, .34), "moulded", (.72, .73, .71), .25)
                if d == 0:
                    k.cylinder((u - .13, 1.75, .33), (u - .13, 1.75, .365), .24, "moulded", (.14, .14, .15), .2, 16)
                    k.box((u, 1.4, .17), (.8, .05, .3), "metal", GALV, .3)


@component("mesh-fence", corners=List(Point(size=2), 3, 12), height=Number(1, 4, 2.1), sign=Number(0, 50, None, "metres from the first corner along the first side"))
def mesh_fence(k, c, materials):
    """Welded mesh on posts round a closed plot; `corners` are (x, z)."""
    fh, at = c.height, lambda y: np.array([0, y, 0.])
    for e, ((ax, az), (bx, bz)) in enumerate(zip(c.corners, c.corners[1:] + c.corners[:1])):
        a, b = np.array([ax, 0, az]), np.array([bx, 0, bz]); L = np.linalg.norm(b - a); v = (b - a) / L; m = max(1, round(L / 2.2))
        for i in range(m):
            p = a + v * L * i / m
            k.pipe([p + at(-1.2), p + at(fh + .05)], _lod(k, .035, .035, .05), "metal", GALV, .35, _lod(k, 7, 3, 3), caps=k.detail == 0)
        for y in _lod(k, (.12, .75, 1.4, fh), (.12, fh), (fh,)):
            k.pipe([a + at(y), b + at(y)], _lod(k, .018 if y in (.12, fh) else .009, .018, .03), "metal", GALV, .35, _lod(k, 5, 3, 3), caps=False)
        for i in range(_lod(k, int(L / .11), int(L / .8), 0)):
            p = a + v * (.055 + i * L / _lod(k, int(L / .11), int(L / .8), 1))
            k.pipe([p + at(.1), p + at(fh + .04)], _lod(k, .0055, .008), "metal", GALV, .35, 3, caps=False)
    if k.detail == 0 and c.sign is not None:
        (ax, az), (bx, bz) = c.corners[:2]; v = np.array([bx - ax, 0, bz - az]); v = v / np.linalg.norm(v)
        with k.at(np.array([ax, 1.35, az]) + v * c.sign, yaw=float(np.degrees(np.arctan2(-v[2], v[0])))):
            k.box((0, 0, -.05), (.45, .32, .02), STEEL, SIGN, .2)
