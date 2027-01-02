"""Original fictional cutaway interiors, using the existing declarative structure kit.

Floor level is Y=0, front (-Z) and right (+X) are open for inspection.
The ceiling strip supports a visible emissive fixture, not a scene light.
"""
from .. import design as d


@d.component("interior-desk", width=d.Number(.9, 2.4, 1.4),
             depth=d.Number(.5, 1.0, .7), height=d.Number(.65, .85, .74),
             top=d.Material("wood"), frame=d.Material("frame"))
def desk(k, c, materials):
    w, h, z = c.width, c.height, c.depth
    k.box((0, h - .02, 0), (w, .04, z), *c.top, along="x")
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
    k.box((0, seat, 0), (w, .07, z), *c.upholstery)
    for x in (-w / 2 + .045, w / 2 - .045):
        for p in (-z / 2 + .045, z / 2 - .045):
            k.box((x, (seat - .035) / 2, p), (.032, seat - .035, .032), *c.frame)
        k.box((x, (h + seat) / 2, z / 2 - .04), (.032, h - seat, .032), *c.frame)
    k.box((0, h - .13, z / 2 - .04), (w, .26, .075), *c.upholstery)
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
             frame=d.Material("frame"))
def light(k, c, materials):
    k.box((0, -.035, 0), (c.width, .07, c.depth), *c.frame)
    # Downward-facing diffuser, just below the housing; no actual light source.
    w, z = c.width / 2 - .025, c.depth / 2 - .02
    k.panel((-w, -.071, -z), (w, -.071, -z), (-w, -.071, z),
            "glass", (.86, .82, .72) if c.lit else (.60, .60, .58), .65 if c.lit else 0)


def fits(p, components, materials):
    for c in components:
        if c.type not in ("interior-desk", "interior-chair", "interior-shelf", "interior-ceiling-light"):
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
                             height=d.Number(2.3, 3.5, 2.6), ceiling_depth=d.Number(.9, 2.0, 1.5)),
             materials=dict(floor=d.Finish("timber", (.65, .56, .44), .05),
                            foundation=d.Finish("masonry", (.54, .53, .50), .05),
                            wall=d.Finish("moulded", (.81, .80, .76), .04),
                            wood=d.Finish("timber", (.70, .62, .51), .04),
                            frame=d.Finish("moulded", (.23, .25, .26), .04),
                            upholstery=d.Finish("moulded", (.28, .34, .39), .05)),
             components=("interior-desk", "interior-chair", "interior-shelf", "interior-ceiling-light"),
             check=fits, rests=True, snow=0, uses=("adventure", "settlement", "exploration"))
def cutaway(k, parameters, components, materials):
    w, z, h = parameters.width, parameters.depth, parameters.height
    with k.using(snow=0):
        # Ground-supported standalone cutaway: buried footing keeps uneven terrain from exposing a gap.
        k.box((0, -.56, 0), (w, .88, z), *materials.foundation)
        k.box((0, -.06, 0), (w, .12, z), *materials.floor, along="x")
        k.box((0, h / 2, z / 2 - .06), (w, h, .12), *materials.wall)
        k.box((-w / 2 + .06, h / 2, -.06), (.12, h, z - .12), *materials.wall)
        cd = parameters.ceiling_depth
        k.box((0, h + .05, z / 2 - cd / 2), (w, .10, cd), *materials.wall)
        if k.detail < 2:
            k.box((0, .055, z / 2 - .135), (w - .12, .11, .03), *materials.wood)
            k.box((-w / 2 + .135, .055, -.06), (.03, .11, z - .24), *materials.wood)
        d.place(k, components, materials)
