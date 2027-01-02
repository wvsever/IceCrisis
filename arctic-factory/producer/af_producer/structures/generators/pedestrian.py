"""Timber settlement walkways and stairs, built from local route points."""
import math
from ..design import Finish, Flag, List, Number, Point, generator


def fits(p, components, materials):
    if p.points[0] != (0.0, 0.0, 0.0):
        yield "the first route point must be the local origin"
    for a, b in zip(p.points, p.points[1:]):
        length = math.hypot(b[0] - a[0], b[2] - a[2])
        rise = abs(b[1] - a[1])
        if not .5 <= length <= 5:
            yield "each pedestrian segment must run between 0.5 and 5 metres"
        elif rise / length > .65:
            yield "pedestrian segment grade exceeds 0.65"
        elif rise / length > p.walkGrade and rise > .18 * max(1, math.floor(length / .25)):
            yield "segment is too steep for the selected tread and riser dimensions"


@generator("settlement-pedestrian", check=fits, snow=.18,
           parameters=dict(points=List(Point(reach=500), 2, 128),
                           width=Number(1.0, 2.5, 1.6),
                           lift=Number(.1, .6, .25),
                           supportDepth=Number(.4, 3, 1.2),
                           walkGrade=Number(.05, .2, .15, "rise/run"),
                           railing=Flag(True)),
           materials=dict(deck=Finish("timber", (.62, .55, .46), .45),
                          framing=Finish("timber", (.42, .38, .32), .6),
                          rail=Finish("timber", (.54, .49, .42), .4),
                          fasteners=Finish("metal", (.44, .45, .46), .55)))
def pedestrian(k, p, components, materials):
    """Visual-only construction, anchored at the first ground sample.

    Local +X follows each segment; y is up. At bends, a square timber
    landing bridges the neighbouring segment ends. Supports are deliberately
    overlong; terrain intersection and stair transitions need scene review.
    """
    w = p.width
    for i, (a, b) in enumerate(zip(p.points, p.points[1:])):
        dx, dz, rise = b[0] - a[0], b[2] - a[2], b[1] - a[1]
        run = math.hypot(dx, dz)
        yaw = -math.degrees(math.atan2(dz, dx))
        stairs = abs(rise) / run > p.walkGrade
        with k.at((a[0], a[1] + p.lift, a[2]), yaw=yaw):
            if stairs:
                n = max(1, math.ceil(abs(rise) / .18))
                tread = run / n
                for j in range(n):
                    h = rise * (j + (1 if rise < 0 else 0)) / n
                    k.box(((j + .5) * tread, h - .045, 0),
                          (tread - .006, .09, w), *materials.deck, along="z")
                    # Closed risers keep gaps from showing at distant LODs.
                    k.box(((j + (1 if rise > 0 else 0)) * tread, h + abs(rise) / n / 2 - .045, 0),
                          (.035, abs(rise) / n, w - .04), *materials.framing)
            else:
                slope = math.degrees(math.atan2(rise, run))
                length = math.hypot(run, rise)
                with k.at(roll=slope):
                    if k.detail == 0:
                        n = math.ceil(length / .145)
                        for j in range(n):
                            tint = tuple(min(1, c * k.rand(("board", i, j), .91, 1.07)) for c in materials.deck.tint)
                            k.box(((j + .5) * length / n, -.04, 0),
                                  (length / n - .004, .08, w), materials.deck.surface, tint,
                                  materials.deck.wear, along="z")
                    else:
                        k.box((length / 2, -.04, 0), (length, .08, w), *materials.deck, along="z",
                              cell=1.0 if k.detail == 1 else None)
            for side in (-1, 1):
                z = side * (w / 2 - .12)
                k.beam((0, -.16, z), (run, rise - .16, z), .12, .20, *materials.framing)
                for f in (.2, .8):
                    h = rise * f
                    k.box((run * f, h - p.supportDepth / 2, z), (.13, p.supportDepth, .13),
                          *materials.framing, along="y")
                    if p.railing and run >= 1.5:
                        k.box((run * f, h + .45, z), (.09, .90, .09), *materials.rail, along="y")
                        if k.detail == 0:
                            k.box((run * f, h + .14, z - side * .05), (.045, .045, .025), *materials.fasteners)
                if p.railing and run >= 1.5:
                    k.beam((run * .2, rise * .2 + .9, z), (run * .8, rise * .8 + .9, z),
                           .075, .085, *materials.rail)
        if i and i < len(p.points) - 1:
            prev = p.points[i - 1]
            if abs((a[0] - prev[0]) * dz - (a[2] - prev[2]) * dx) > 1e-6:
                k.box((a[0], a[1] + p.lift - .05, a[2]), (w, .10, w), *materials.deck, along="z")
