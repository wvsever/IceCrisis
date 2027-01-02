"""Larger things that are built on to a house: veranda, portico, pile foundation, quay deck, stairs. Each takes its sizes from the
volume it belongs to, so that it still fits when a definition changes the house.

`b` is the Block of that volume. Unless said otherwise the frame is that of a wall (`houses.face`): +Z points out.
"""
from dataclasses import replace
import numpy as np
from .. import houses_things as things
from ..houses import (BOARDS, CREAM, GREYWOOD, STEEL, TIMBER, WOOD, barrel, buoy, deck, fence, hood, lamp, roof, steps)
from ..houses_snow import drifts, pillow, roof_snow  # noqa: F401

LIGHT, CONCRETE = (.78, .78, .74), (.60, .59, .57)


# ---- veranda -----------------------------------------------------------------------------------------------------------
def veranda(k, b, door, depth=1.75, trim=CREAM, posts=(), feet=(), gate=.65, height=2.4):
    """Planked deck across a whole wall with posts, balustrade and a flight of steps before the door at u = `door`."""
    y, z0, z1, h = b.floor - .02, .06, depth, b.w / 2; left, right = door - gate, door + gate
    if not posts:                                                   # at the corners, beside the steps and halfway along what remains
        posts = [-h + .1, *([(left - h + .1) / 2] if left + h > 2.4 else []), left, right, *([(right + h - .1) / 2] if h - right > 2.4 else []), h - .1]
    feet = feet or [x for x in np.linspace(-h + .1, h - .1, max(2, int(round(b.w / 2)) + 1))]
    deck(k, -h, h, z0, z1, y, GREYWOOD, [(x, z) for x in feet for z in (.25, z1 - .1)])
    if left + h > .35:
        fence(k, [(-h + .06, y, .12), (-h + .06, y, z1 - .06), (left, y, z1 - .06)], .95, "v", trim)
    if h - right > .35:
        fence(k, [(right, y, z1 - .06), (h - .06, y, z1 - .06), (h - .06, y, .12)], .95, "v", trim)
    with k.at((door, 0, z1)):
        steps(k, 2 * gate - .1, y, GREYWOOD, "h", trim)
    for x in posts:
        k.box((x, y + (height - .06) / 2, z1 - .08), (.11, height - .06, .11), BOARDS, trim, .3, "y", "-y+y")
        if k.detail == 0:
            for s in (-1, 1):
                if abs(x + s * .3) < h - .05:
                    k.beam((x + s * .04, y + height - .42, z1 - .08), (x + s * .36, y + height - .1, z1 - .08), .05, .08, BOARDS, trim, .3)
    k.box((0, y + height, z1 - .08), (b.w, .17, .13), BOARDS, trim, .3, "x")


def veranda_roof(k, b, depth=1.75, pitch=14, height=2.4):
    """Shed roof over the veranda: the slope that looks away from the wall."""
    y, z1, e = b.floor - .02, depth, b.w / 2 - .2
    with k.at((0, 0, 0), 90):
        v = replace(b, form="gable", ornament="", w=2 * z1 - .1, l=b.w - .3, floor=y + height, eave=.06, pitch=pitch, over=.3, gable=.18, walls="", melt=(), plinth=None, sides=(-1,),
            slides=(), ice=(0, 0), weather="", snow=(.2, 1, 1), thick=.1)
        roof(k, v); roof_snow(k, v)
        if k.detail < 2:
            t = v.ridge - v.floor                                   # boarded ends under the shed roof
            for s in (-1, 1):
                q = [(0, v.floor, s * e), (-z1 + .05, v.floor, s * e), (-z1 + .05, v.floor + .05, s * e), (0, v.floor + t, s * e)]
                k.poly(q if s < 0 else q[::-1], BOARDS, b.paint, .25)
                k.poly([(a, c, z - s * .02) for a, c, z in (q[::-1] if s < 0 else q)], BOARDS, b.paint, .25)


def balcony(k, b, u, y, width=3.0, depth=1.2, rail="v", tint=CREAM, brackets=True):
    """Planked balcony at the height `y` on a wall, on joists and braces that stand against it."""
    h = width / 2; y -= .02
    deck(k, u - h, u + h, .04, depth, y, GREYWOOD)
    fence(k, [(u - h + .05, y, .08), (u - h + .05, y, depth - .05), (u + h - .05, y, depth - .05), (u + h - .05, y, .08)], .95, rail, tint)
    if k.detail < 2 and brackets:
        for x in np.linspace(u - h + .15, u + h - .15, max(2, int(round(width / 1.6)) + 1)):
            k.box((x, y - .55, .07), (.1, .9, .1), b.skin, tint, .3, "y"); k.beam((x, y - .95, .10), (x, y - .16, depth - .18), .08, .1, b.skin, tint, .3)
    if k.detail == 0:
        pillow(k, (u + h * .35, y, depth * .45), (h * 1.1, depth * .6), .10, "balcony")


# ---- entrances of larger houses ----------------------------------------------------------------------------------------
def portico(k, b, width=3.1, depth=1.9, height=2.72, stone=("masonry", (.58, .57, .56))):
    """Stone platform with steps and a gabled porch on turned posts."""
    f, z1, white, trim = b.floor, depth, b.paint, b.trim; w = width - .4; side = width / 2 - .27
    k.box((0, (f - 3) / 2 - .02, z1 / 2), (width, f + 3, z1), *stone, .3, skip="-y-z")
    k.box((0, f - .03, z1 / 2 + .02), (width + .12, .1, z1 + .08), "concrete", (.62, .61, .59), .3, skip="-z")
    for i in range(1, max(2, int(np.ceil((f + .15) / .165))) if k.detail < 2 else 3):
        k.box((0, f - .165 * i - .5, z1 + .16 * i), (2.0 - .002 * i, 1.0, .32 * i + .1), "concrete", (.62, .61, .59), .3, skip="-y-z")
    p = replace(b, form="gable", ornament="", w=w, l=z1 + .2, floor=f + height, eave=.25, pitch=36, over=.24, gable=.22, plinth=None, walls="", ends="B", melt=(),
        gutter=False, snow=(.17, .95, .9), thick=.11, band=0, weather="", ice=(.4, .3), slides=())
    with k.at((0, 0, z1 / 2 - .1)):
        roof(k, p); roof_snow(k, p); y = p.floor; e = z1 - (z1 / 2 - .1) - .12; h = w / 2
        k.poly([(-h, y + .2, e + .03), (h, y + .2, e + .03), (h, y + .25, e + .03), (0, p.ridge, e + .03), (-h, y + .25, e + .03)], BOARDS, white, .16, along=(1, 0, 0))
        k.poly([(-h, y + .25, e - .03), (0, p.ridge, e - .03), (h, y + .25, e - .03), (h, y + .2, e - .03), (-h, y + .2, e - .03)], BOARDS, white, .16, along=(1, 0, 0))
        k.box((0, y + .1, e), (w + .06, .24, .14), BOARDS, trim, .16, "x"); k.box((0, y - .04, e), (w + .16, .05, .2), BOARDS, trim, .16, "x")
        for q in (-1, 1):
            k.box((q * (h - .04), y + .1, e / 2 - .5), (.13, .24, e + .9), BOARDS, trim, .16, "z")
    for q in (-1, 1):
        n = (14, 6, 4)[k.detail]; h = f + height - .06 - (f + .02)
        prof = [(.12, 0), (.12, .55), (.09, .60), (.09, .66), (.075, .70), (.085, 1.2), (.07, h - .28), (.095, h - .24), (.095, h - .2), (.075, h - .17), (.12, h - .05), (.12, h)]
        k.lathe(prof if k.detail == 0 else [(.1, 0), (.08, h)], BOARDS, trim, .16, n, (q * side, f + .02, z1 - .12))
        fence(k, [(q * side, f + .02, .1), (q * side, f + .02, z1 - .18)], .85, "v", trim, wear=.16)
        if k.detail == 0:
            k.beam((q * (side - .08), f + height - .47, z1 - .12), (q * (side - .5), f + height - .06, z1 - .12), .05, .09, BOARDS, trim, .16); lamp(k, q * (side - .3), f + 2.15)
            pillow(k, (q * 1.0, f + .02, z1 - .45), (.5, .7), .09, f"porch{q}")


def broad_steps(k, b, width=3.2, rails=2.95):
    """Broad concrete steps before a public door, with a lamp and a hand rail on both sides."""
    top, w, run = b.floor, width, .32; h = top / 6
    for i in range(9 if k.detail < 2 else 0):
        y = top - .02 - i * h; z = 1.5 + i * run
        k.box((0, y - .6, z / 2), (w - i * .001, 1.2, z), "concrete", CONCRETE, .35, skip="-y-z", cell=1.6 if k.detail == 0 else None)
        if 0 < i < 6 and k.detail == 0:
            for s in (-1, 1):
                pillow(k, (s * (w / 2 - .32), y, z - run / 2 + .02), (.55, run - .04), .06, f"cs{i}{s}")
    if k.detail == 2:
        k.box((0, top / 2 - 1.5, .75), (w, top + 2.96, 1.5), "concrete", CONCRETE, .35, skip="-y")
        with k.using(snow=.5):
            k.beam((0, top - .5, 1.3), (0, -.7, 3.7), w, .6, "concrete", (.6, .59, .57), .35)
    k.box((0, -1.4, 1.2), (w - .1, 3.6 if k.detail < 2 else 3, 2.2), "concrete", CONCRETE, .35, skip="-y+y-z") if k.detail < 2 else None
    for s in (-1, 1):
        x = s * (w / 2 - .1)
        k.rail([(x, top - .02, .12), (x, top - .02, 1.45), (x, 0, 1.45 + 5.9 * run)], 1.0, 1.4, "metal", STEEL, .3, 2)
        lamp(k, s * (w / 2 - .25), top + 2.25)


def escape_stair(k, b, level=3.1, steel=(.60, .62, .62), dark=(.36, .38, .39)):
    """Steel escape stair along a gable, from a door `level` metres above the floor."""
    y, x0, x1, z0, z1 = b.floor + level, -.75, .75, .15, 1.35
    k.box((0, y - .05, (z0 + z1) / 2), (x1 - x0, .1, z1 - z0), "metal", steel, .35)
    k.rail([(x0, y, z0), (x0, y, z1), (x1, y, z1)], 1.05, 1.2, "metal", steel, .3, 3)
    for x in (x0 + .05, x1 - .05):
        k.box((x, (y - 3) / 2, z1 - .05), (.09, y + 3, .09), "painted-steel", dark, .35, skip="-y+y")
    drop = y + .15; n = int(round(drop / .18335)); run = n * .235
    if k.detail < 2:
        for z in (z0 + .1, z1 - .02):
            k.beam((x1, y - .1, z), (x1 + run, y - .1 - drop, z), .035, .22, "painted-steel", dark, .35)
        for i in range(1, n):
            k.box((x1 + (i - .5) * run / n, y - i * drop / n, (z0 + z1) / 2 + .04), (.26, .035, z1 - z0 - .16), "metal", steel, .35, skip="" if k.detail == 0 else "-z+z-x")
        for z in (z0 + .1, z1 - .02):
            k.rail([(x1, y, z), (x1 + run * .97, y - drop * .97, z)], 1.0, 1.6, "metal", steel, .3, 2)
    else:
        with k.using(snow=.3):
            k.beam((x1, y - .1, .75), (x1 + run, y - .1 - drop, .75), 1.1, .2, "metal", steel, .35)
    for i in (.4, .72):
        yy = y - .2 - drop * i; k.box((x1 + run * i, (yy - 3) / 2, z1 - .03), (.08, yy + 3, .08), "painted-steel", dark, .35, skip="-y+y")


# ---- a cabin over the water --------------------------------------------------------------------------------------------
def piles(k, b, sea=2.9, tint=GREYWOOD):
    """Floor frame on leaning piles, in the frame of the volume; the piles run on `sea` metres before the F gable, under the quay."""
    f, L, w, h = b.floor, b.l, b.w, b.w / 2; d0 = -L / 2 - sea
    k.box((0, f - .09, 0), (w - .05, .16, L - .05), TIMBER, WOOD, .4, "z")
    rows = max(3, int(round((L + sea) / 2.9)) + 1); rows += 1 - rows % 2
    zs = np.linspace(d0 + .25, L / 2 - .2, rows); xs = (-h + .2, 0, h - .2); n = (10, 5, 3)[k.detail]
    for i, z in enumerate(zs):
        k.box((0, f - .30, z), (w + .4, .24, .2), TIMBER, WOOD, .5, "x")
        for j, x in enumerate(xs):
            lean = k.rand(f"lean{i}{j}", -.05, .05); r = k.rand(f"pile{i}{j}", .115, .14)
            k.cylinder((x + lean, -4, z + lean), (x, f - .4, z), r * 1.08, TIMBER, tint, .55, n, top=r, caps=False)
        if k.detail < 2 and i % 2 == 0:                                  # cross bracing
            k.beam((xs[0], -.9, z - .15), (xs[1], f - .5, z - .15), .05, .15, TIMBER, tint, .5)
            k.beam((xs[1], f - .5, z + .15), (xs[2], -.9, z + .15), .05, .15, TIMBER, tint, .5)
    if k.detail < 2:
        for x in (xs[0], xs[2]):
            s = np.sign(x) * .16
            for i in range(0, rows - 1, 2):
                k.beam((x + s, -.9, zs[i]), (x + s, f - .5, zs[i + 1]), .05, .15, TIMBER, tint, .5)
        for x in np.linspace(-h + .3, h - .3, 7) if k.detail == 0 else ():
            k.box((x, f - .22, 0), (.08, .14, L), TIMBER, WOOD, .5, "z", "+y")


def quay(k, b, depth=2.9, ladder=.45, clutter=True):
    """Deck on the sea side of a cabin with rails, a ladder down to the boat and the gear of a fisherman."""
    f, h, q = b.floor, b.w / 2, depth; x1, top, floats = h + .25, f - .03, -h + .28
    deck(k, -x1, x1, .05, q, top, GREYWOOD)
    for s in (-1, 1):
        fence(k, [(s * x1 - s * .06, top, .15), (s * x1 - s * .06, top, q - .06), (s * .75 + ladder, top, q - .06)], .98, "h", LIGHT, wear=.4)
    for x in (ladder - .24, ladder + .24) if k.detail < 2 else ():
        k.box((x, -.9, q + .06), (.07, 5.4, .07), TIMBER, GREYWOOD, .5, "y")
    for i in range(12 if k.detail == 0 else 0):
        k.cylinder((ladder - .24, top - .35 - i * .3, q + .06), (ladder + .24, top - .35 - i * .3, q + .06), .022, TIMBER, GREYWOOD, .5, 6)
    if k.detail == 2 or not clutter:
        return
    for x, z, t in ((-h + .2, .5, WOOD), (-h + .25, 1.15, GREYWOOD)):
        barrel(k, x, top, z, t)
    bench = h - 1.5; k.box((bench, top + .24, .42), (1.7, .06, .4), TIMBER, WOOD, .4, "x")
    for x in (bench - .7, bench + .7):
        k.box((x, top + .11, .42), (.06, .22, .34), TIMBER, WOOD, .4, "y")
    for i in range(3):                                                  # fish crates
        k.box((h - .35 - i * .02, top + .15 + i * .29, q - .8 + i * .03), (.78, .27, .5), "moulded" if i == 1 else TIMBER, (.25, .38, .50) if i == 1 else WOOD, .4, "x")
    for i in range(6):                                                  # floats hanging on the wall
        a = f"float{i}"; buoy(k, floats + .07 * (i % 2), f + 2.35 - i * .24, .17, k.rand(a, .10, .15), k.choice(a + "c", ((.78, .33, .12), (.80, .72, .30), (.76, .76, .72))))
    k.pipe([(floats + .02, f + 2.5, .02), (floats + .02, f + 2.5, .15), (floats + .04, f + .95, .16)], .012, "moulded", (.5, .47, .38), .4, 5 if k.detail == 0 else 3)
    pillow(k, (-h + 1.6, top, q - .5), (2.5, .8), .16, "deck"); pillow(k, (bench - .1, top + .27, .42), (1.5, .3), .09, "bench")
    pillow(k, (h - .38, top + .865, q - .74), (.7, .42), .12, "crates"); pillow(k, (h - .2, top, .7), (.5, .9), .15, "deck2")


def lifebuoy(k, b, u, y):
    if k.detail == 0:
        t = np.linspace(0, 2 * np.pi, 17)[:-1]
        k.pipe([(u + .27 * np.cos(a), y + .27 * np.sin(a), .1) for a in t], .055, "moulded", (.82, .30, .12), .25, 8, closed=True)


def shore_stair(k, b, u, width=1.7, depth=1.5):
    """Landing behind a cabin on piles and the steps to the shore."""
    top, a, c = b.floor - .03, u - width / 2, u + width / 2
    deck(k, a, c, .05, depth, top, GREYWOOD, [(a + .1, depth - .15), (c - .1, depth - .15)], -4)
    for x in (a + .03, c - .03):
        fence(k, [(x, top, .1), (x, top, depth - .05)], .98, "h", LIGHT, wear=.4)
    with k.at((u, 0, depth)):
        steps(k, width - .3, top, GREYWOOD, "h", LIGHT)
