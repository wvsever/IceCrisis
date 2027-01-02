"""Original fictional cutaway interiors, using the existing declarative structure kit.

Floor level is Y=0, front (-Z) and right (+X) are open for inspection.
The ceiling strip supports a visible diffuser and optional photographic light settings.
"""
from .. import design as d
from .interior_technical import TECHNICAL_TYPES
from .interior_finishing import floor, soft_box


@d.component("interior-desk", width=d.Number(.9, 2.4, 1.4),
             depth=d.Number(.5, 1.0, .7), height=d.Number(.65, .85, .74),
             top=d.Material("wood"), frame=d.Material("frame"))
def desk(k, c, materials):
    w, h, z = c.width, c.height, c.depth
    soft_box(k, (0, h - .02, 0), (w, .04, z), c.top, radius=.006, along="x")
    for x in (-w / 2 + .08, w / 2 - .08):
        for p in (-z / 2 + .07, z / 2 - .07):
            k.box((x, (h - .04) / 2, p), (.045, h - .04, .045), *c.frame)
    if k.detail < 2:
        k.box((0, h - .10, z / 2 - .07), (w - .12, .09, .04), *c.frame)
    if k.detail == 0:
        k.box((w * .25, h - .125, 0), (w * .35, .16, z - .12), *c.top)
        k.box((w * .25, h - .125, -z / 2 + .045), (.15, .022, .025), *c.frame)


@d.component("interior-chair", width=d.Number(.42, .65, .48),
             depth=d.Number(.42, .65, .48), height=d.Number(.76, 1.05, .86),
             upholstery=d.Material("upholstery"), frame=d.Material("frame"))
def chair(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    seat = .45
    soft_box(k, (0, seat, 0), (w, .07, z), c.upholstery)
    for x in (-w / 2 + .045, w / 2 - .045):
        for p in (-z / 2 + .045, z / 2 - .045):
            k.box((x, (seat - .035) / 2, p), (.032, seat - .035, .032), *c.frame)
        k.box((x, (h + seat) / 2, z / 2 - .04), (.032, h - seat, .032), *c.frame)
    soft_box(k, (0, h - .13, z / 2 - .04), (w, .26, .075), c.upholstery)
    if k.detail == 0:
        for x in (-w / 2 + .045, w / 2 - .045):
            k.box((x, .20, 0), (.027, .027, z - .09), *c.frame)


@d.component("interior-shelf", width=d.Number(.6, 1.8, 1.0),
             depth=d.Number(.26, .55, .35), height=d.Number(1.0, 2.1, 1.8),
             boards=d.Material("wood"), contents=d.Flag(True))
def shelf(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    for x in (-w / 2 + .02, w / 2 - .02):
        k.box((x, h / 2, 0), (.04, h, z), *c.boards)
    k.box((0, h / 2, z / 2 - .015), (w - .08, h, .03), *c.boards)
    for i in range(5):
        y = .02 + (h - .04) * i / 4
        k.box((0, y, 0), (w - .08, .04, z), *c.boards, along="x")
        if c.contents and k.detail == 0 and i in (1, 2, 3):
            for j in range(5):
                x = (j - 2) * (w - .12) / 6
                tall = min((h - .04) / 4 - .06, k.rand((c.id, i, j), .14, .28))
                tone = k.choice((c.id, i, j, "colour"), ((.28, .36, .40), (.48, .38, .28), (.58, .57, .51)))
                k.box((x, y + .02 + tall / 2, 0), ((w - .12) / 7, tall, z * .68), "moulded", tone, .05)


@d.component("interior-ceiling-light", width=d.Number(.4, 1.5, .9),
             depth=d.Number(.12, .35, .22), lit=d.Flag(True),
             candela=d.Number(0, 1000, 180, "candela"),
             light_colour=d.Colour((1., .86, .73)),
             beam=d.Number(20, 75, 58, "half-angle degrees"),
             reach=d.Number(1, 10, 5, "metres"),
             frame=d.Material("frame"))
def light(k, c, materials):
    k.box((0, -.035, 0), (c.width, .07, c.depth), *c.frame)
    # Downward-facing diffuser; the review composer can attach a separate spotlight.
    w, z = c.width / 2 - .025, c.depth / 2 - .02
    k.panel((-w, -.071, -z), (w, -.071, -z), (-w, -.071, z),
            "glass", (.86, .82, .72) if c.lit else (.60, .60, .58), .65 if c.lit else 0)


@d.component("interior-bed", width=d.Number(.85, 1.8, 1.4),
             depth=d.Number(1.9, 2.2, 2.05), height=d.Number(.8, 1.15, .95),
             frame=d.Material("wood"), bedding=d.Material("upholstery"))
def bed(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    k.box((0, .23, 0), (w, .26, z), *c.frame)
    for x in (-w / 2 + .09, w / 2 - .09):
        for p in (-z / 2 + .10, z / 2 - .10):
            k.box((x, .05, p), (.09, .10, .09), *c.frame)
    k.box((0, .46, 0), (w - .06, .20, z - .08), "moulded", (.86, .84, .78), .03)
    k.box((0, h / 2, z / 2 - .04), (w, h, .08), *c.frame)
    soft_box(k, (0, .585, -.20), (w - .09, .05, z - .53), c.bedding, radius=.018)
    if k.detail < 2:
        for x in (-w * .24, w * .24):
            k.box((x, .61, z / 2 - .30), (w * .43, .10, .34), "moulded", (.91, .89, .84), .03)
    if k.detail == 0:
        k.box((0, .616, -z / 2 + .22), (w - .10, .012, .16), *c.bedding)


@d.component("interior-sofa", width=d.Number(1.4, 2.8, 1.9),
             depth=d.Number(.75, 1.05, .88), height=d.Number(.72, 1.0, .82),
             upholstery=d.Material("upholstery"), frame=d.Material("wood"))
def sofa(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    k.box((0, .23, 0), (w, .32, z), *c.upholstery)
    for x in (-w / 2 + .11, w / 2 - .11):
        for p in (-z / 2 + .10, z / 2 - .10):
            k.box((x, .035, p), (.07, .07, .07), *c.frame)
    k.box((0, (.39 + h) / 2, z / 2 - .10), (w, h - .39, .20), *c.upholstery)
    for x in (-w / 2 + .075, w / 2 - .075):
        k.box((x, .51, -.07), (.15, .24, z - .14), *c.upholstery)
    n = 2 if w < 2.2 else 3
    for i in range(n):
        span = (w - .30) / n
        x = -w / 2 + .15 + (i + .5) * span
        soft_box(k, (x, .44, -.09), (span - .012, .10, z - .22), c.upholstery, radius=.035)
        if k.detail < 2:
            soft_box(k, (x, h - .16, z / 2 - .22), (span - .025, .28, .12), c.upholstery, radius=.035)
    if k.detail == 0:
        k.box((-w * .25, .65, .12), (.30, .30, .10), "moulded", (.59, .47, .36), .04)


@d.component("interior-table", width=d.Number(.8, 2.0, 1.2),
             depth=d.Number(.65, 1.0, .8), height=d.Number(.68, .85, .75),
             top=d.Material("wood"), frame=d.Material("frame"))
def table(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    soft_box(k, (0, h - .025, 0), (w, .05, z), c.top, radius=.008, along="x")
    for x in (-w / 2 + .09, w / 2 - .09):
        for p in (-z / 2 + .09, z / 2 - .09):
            k.box((x, (h - .05) / 2, p), (.055, h - .05, .055), *c.frame)
    if k.detail < 2:
        for p in (-z / 2 + .09, z / 2 - .09):
            k.box((0, h - .10, p), (w - .18, .10, .035), *c.frame)


@d.component("interior-cabinet", width=d.Number(.6, 2.4, 1.2),
             depth=d.Number(.45, .70, .6), height=d.Number(.8, 1.1, .9),
             doors=d.Whole(2, 4, 2), finish=d.Material("wood"),
             counter=d.Material("frame"))
def cabinet(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    k.box((0, .05, .025), (w - .10, .10, z - .10), *c.finish)
    k.box((0, (.10 + h - .04) / 2, .015), (w, h - .14, z - .03), *c.finish)
    soft_box(k, (0, h - .02, 0), (w, .04, z), c.counter, radius=.006)
    span = w / c.doors
    for i in range(c.doors):
        x = -w / 2 + (i + .5) * span
        k.box((x, (.10 + h - .04) / 2, -z / 2 + .012), (span - .008, h - .15, .024), *c.finish)
        if k.detail == 0:
            k.box((x, h - .16, -z / 2 - .015), (.12, .018, .03), *materials.hardware)


@d.component("interior-partition", width=d.Number(.9, 3.0, 1.8),
             depth=d.Number(.10, .20, .12), height=d.Number(2.1, 2.6, 2.3),
             opening=d.Flag(True), wall=d.Material("wall"), trim=d.Material("wood"))
def partition(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    if not c.opening:
        k.box((0, h / 2, 0), (w, h, z), *c.wall)
        return
    door = min(.85, w - .20)
    jamb = (w - door) / 2
    for x in (-w / 2 + jamb / 2, w / 2 - jamb / 2):
        k.box((x, h / 2, 0), (jamb, h, z), *c.wall)
    head = 2.0
    k.box((0, (h + head) / 2, 0), (door, h - head, z), *c.wall)
    if k.detail < 2:
        for x in (-door / 2 + .025, door / 2 - .025):
            k.box((x, head / 2, 0), (.05, head, z), *c.trim)
        k.box((0, head - .025, 0), (door - .10, .05, z), *c.trim)
    # The doorway is intentionally open; no collision or door interaction is generated.


FLOOR_TYPES = ("interior-desk", "interior-chair", "interior-shelf", "interior-bed",
               "interior-sofa", "interior-table", "interior-cabinet", "interior-partition",
               *TECHNICAL_TYPES)


def fits(p, components, materials):
    if 0 < p.board_width < .12:
        yield "board_width must be zero or at least .12 metres"
    for c in components:
        if c.type not in (*FLOOR_TYPES, "interior-ceiling-light"):
            continue
        x, y, z = c.position
        yaw, pitch, roll = c.rotation
        # A conservative enclosing radius for rotated furniture.
        r = (c.width ** 2 + c.depth ** 2) ** .5 / 2
        if pitch or roll:
            yield f"{c.id}: only upright furniture is supported"
        if abs(x) + r > p.width / 2 - .12 or abs(z) + r > p.depth / 2 - .12:
            yield f"{c.id}: outside the usable room footprint"
        if c.type == "interior-ceiling-light":
            if abs(y - p.height) > .001 or z - r < p.depth / 2 - p.ceiling_depth:
                yield f"{c.id}: fixture must be under the ceiling strip"
        elif abs(y) > .001 or c.height > p.height:
            yield f"{c.id}: furniture must stand on the floor and fit below the ceiling"


@d.generator("interior-cutaway",
             parameters=dict(width=d.Number(3, 8, 4.8), depth=d.Number(3, 8, 4.2),
                             height=d.Number(2.3, 3.5, 2.6), ceiling_depth=d.Number(.9, 2.0, 1.5),
                             board_width=d.Number(0, .32, .19)),
             materials=dict(floor=d.Finish("timber", (.65, .56, .44), .05),
                            foundation=d.Finish("masonry", (.54, .53, .50), .05),
                            wall=d.Finish("facade-coating", (.81, .80, .76), .02),
                            hardware=d.Finish("brushed-stainless", (.68, .69, .69), .02),
                            wood=d.Finish("timber", (.70, .62, .51), .04),
                            frame=d.Finish("moulded", (.23, .25, .26), .04),
                            upholstery=d.Finish("moulded", (.28, .34, .39), .05)),
             components=(*FLOOR_TYPES, "interior-ceiling-light"),
             check=fits, version=3, rests=True, snow=0, uses=("adventure", "settlement", "exploration"))
def cutaway(k, parameters, components, materials):
    w, z, h = parameters.width, parameters.depth, parameters.height
    with k.using(snow=0):
        # Ground-supported standalone cutaway: buried footing keeps uneven terrain from exposing a gap.
        k.box((0, -.56, 0), (w, .88, z), *materials.foundation)
        floor(k, w, z, materials.floor, parameters.board_width)
        k.box((0, h / 2, z / 2 - .06), (w, h, .12), *materials.wall)
        k.box((-w / 2 + .06, h / 2, -.06), (.12, h, z - .12), *materials.wall)
        cd = parameters.ceiling_depth
        k.box((0, h + .05, z / 2 - cd / 2), (w, .10, cd), *materials.wall)
        if k.detail < 2:
            k.box((0, .055, z / 2 - .135), (w - .12, .11, .03), *materials.wood)
            k.box((-w / 2 + .135, .055, -.06), (.03, .11, z - .24), *materials.wood)
        d.place(k, components, materials)
