"""Things that stand about on a terrace."""
import numpy as np

DARK = (.050, .056, .064)


SHELF_TIMBER = (.62, .46, .30)
HINGE_STEEL = (.19, .21, .22)
VENT_STEEL = (.46, .48, .49)


def _kamado_shelf(k, side, rim, steel):
    """Slatted shelf and its support, retaining the original footprint."""
    d = k.detail
    if d == 2:
        k.box((side * .60, rim - .10, 0), (.40, .03, .46),
              "timber", SHELF_TIMBER, .25, along="z")
    else:
        for i in range(4):
            x = side * (.45 + .10 * i)
            tint = tuple(c * k.rand(("shelf-board", side, i), .94, 1.04)
                         for c in SHELF_TIMBER)
            k.box((x, rim - .10, 0), (.094, .03, .46),
                  "timber", tint, .25, along="z")
        for z in (-.16, .16):
            k.box((side * .60, rim - .126, z), (.40, .022, .035),
                  "painted-steel", steel, .2)
            if d == 0:
                for i in range(4):
                    x = side * (.45 + .10 * i)
                    k.cylinder((x, rim - .085, z), (x, rim - .082, z),
                               .0045, "metal", VENT_STEEL, .2, 8)
    k.pipe([(side * .37, rim - .24, 0), (side * .62, rim - .12, 0)],
           .012, "painted-steel", steel, .2, 4)


def _kamado_hardware(k, rim):
    """External lid hinge and lower draft control; visual, not functional."""
    d = k.detail
    if d == 2:
        return
    for z in (-.16, .16):
        k.box((-.383, rim - .055, z), (.045, .095, .065),
              "painted-steel", HINGE_STEEL, .18)
        k.cylinder((-.43, rim + .01, z - .032),
                   (-.43, rim + .01, z + .032), .022,
                   "metal", VENT_STEEL, .2, (12, 6)[d])
    # The lower bowl reaches about .335 m radius at this height.
    k.box((0, .58, .331), (.15, .076, .028), "metal", VENT_STEEL, .24)
    k.box((0, .58, .347), (.102, .042, .006), "moulded", DARK, .15)
    k.box((-.035, .58, .352), (.056, .054, .009), "metal", VENT_STEEL, .22)
    if d == 0:
        k.box((-.035, .58, .364), (.024, .022, .016), "painted-steel", HINGE_STEEL, .2)


def kamado(k):
    """An active cooker: suppress settled snow on the entire hot/handled assembly."""
    with k.using(snow=0.0):
        _kamado(k)


def _kamado(k):
    """An egg of green glazed clay to cook on, open and lit: bowl, lid on its hinge at -X, grate with fish, glowing coals and two wooden shelves.

    An unbranded design. Whoever cooks stands at +Z.
    """
    d = k.detail; green, steel, n = (.085, .52, .17), (.30, .31, .32), (28, 14, 8)[d]; rim = .88
    k.lathe([(0, .40), (.15, .40), (.26, .46), (.335, .58), (.365, .72), (.366, rim), (.30, rim), (.285, .70)], "moulded", green, .05, n, crease=50)
    k.cylinder((0, .66, 0), (0, .715, 0), .29, "glass", (1, .30, .05), 1, n)                                                      # coals
    for a in (.55, 2.6, 4.2):
        x, z = .43 * np.cos(a), .43 * np.sin(a); k.pipe([(x, .0, z), (x * .98, .44, z * .98), (x * .80, .58, z * .80)], .016, "painted-steel", steel, .2, (6, 4, 3)[d])
    k.lathe([(.375, .80), (.382, .80), (.382, .85), (.375, .85)], "metal", (.6, .6, .6), .2, n); k.lathe([(.30, .30), (.44, .30), (.44, .325), (.30, .325), (.30, .30)], "painted-steel", steel, .2, n)
    with k.at((-.385, rim + .01, 0), roll=62):                           # the lid stands open
        lid = [(.366, 0), (.368, .08), (.35, .20), (.30, .32), (.21, .41), (.10, .455), (.06, .46)]; at = (.385, 0, 0)
        k.lathe([*lid, (.06, .52), (0, .52)], "moulded", green, .05, n, at, crease=50); k.lathe([(r * .88, h * .93 + .001) for r, h in lid][::-1], "moulded", (.05, .045, .04), .4, n, at); k.lathe([(.32, 0), (.366, 0)][::-1], "moulded", (.12, .2, .13), .1, n, at)
        k.lathe([(.374, .03), (.382, .03), (.382, .08), (.374, .08)], "metal", (.6, .6, .6), .2, n, at); k.cylinder((.385, .50, 0), (.385, .58, 0), .075, "painted-steel", DARK, .2, n)
        if d < 2:
            k.pipe([(.72, .06, -.11), (.83, .07, -.11), (.83, .07, .11), (.72, .06, .11)], .019, "timber", (.55, .40, .26), .2, 6)
    for z in (-.16, .16):
        k.pipe([(-.37, rim - .06, z), (-.43, rim + .01, z), (-.37, rim + .08, z)], .012, "painted-steel", DARK, .2, 4)
    if d < 2:
        for i in range((17, 7)[d]):
            x = -.27 + .54 * i / (16, 6)[d]; half = (.29 ** 2 - x * x) ** .5; k.pipe([(x, rim - .03, -half), (x, rim - .03, half)], .006, "metal", (.5, .5, .5), .5, (5, 3)[d], caps=False)
        for x, turn in ((-.10, 12), (.06, -6), (.19, 9)):                 # three fish, one of them a little too long
            with k.at((x, rim + .0, 0), yaw=turn):
                k.lathe([(0, -.19), (.022, -.16), (.040, -.06), (.042, .02), (.026, .12), (.010, .165), (.030, .215), (0, .217)], "moulded", (.86, .40, .25), .2, (10, 6)[d], axis=(0, 0, 1))
    _kamado_hardware(k, rim)
    for s in (-1, 1):
        _kamado_shelf(k, s, rim, steel)
    if d == 0:
        k.cylinder((.66, rim - .085, .10), (.66, rim + .10, .10), .032, "moulded", (.55, .08, .05), .1, 12); k.cylinder((.66, rim + .10, .10), (.66, rim + .15, .10), .014, "moulded", DARK, .1, 8)      # a bottle of sauce
        k.box((.54, rim - .075, -.08), (.16, .018, .24), "timber", (.45, .30, .18), .3)


def work_table(k, x, y, z):
    """A work table of planks, in use, on a floor at `y`. Close views only."""
    if k.detail == 2:
        return
    for i in range(5):
        k.box((x, y + .75, z - .4 + .2 * i), (2.2, .06, .192), "timber", (.50, .38, .27), .4, along="x")
    for i in (-.95, .95):
        k.box((x + i, y + .68, z), (.06, .08, .86), "timber", (.42, .32, .23), .5, along="z")
        for j in (-.4, .4):
            k.box((x + i, y + .36, z + j), (.07, .72, .07), "timber", (.42, .32, .23), .5, along="y")


def fish_crates(k, x, y, z):
    """Two crates on a floor at `y`; the upper one is open and holds ice. Close views only."""
    if k.detail == 2:
        return
    for layer in range(2):
        low = y + .02 + .38 * layer; k.box((x, low + .02, z), (.78, .03, .58), "timber", (.55, .44, .32), .4, along="x")
        for i in range(3):
            for s in (-1, 1):
                k.box((x, low + .07 + .115 * i, z + s * .29), (.80, .10, .018), "timber", (.60, .47, .33), .4, along="x"); k.box((x + s * .39, low + .07 + .115 * i, z), (.018, .10, .56), "timber", (.60, .47, .33), .4, along="z")
    k.bank([(x - .3, y + .60, z), (x + .3, y + .60, z)], .5, .10, "ice")
