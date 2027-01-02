"""Fictional indoor technical equipment for the declarative cutaway generator.

All components stand on Y=0, face -Z, and have bounded dimensions.
Displays are visual emissive surfaces, not simulated electronics.
"""
from .. import design as d


@d.component("interior-lab-bench", width=d.Number(1.2, 2.4, 1.8),
             depth=d.Number(.65, .95, .75), height=d.Number(1.25, 1.65, 1.45),
             frame=d.Material("frame"), top=d.Material("wood"),
             instrument=d.Flag(True))
def lab_bench(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    work = .91
    k.box((0, work - .025, 0), (w, .05, z), *c.top)
    for x in (-w / 2 + .07, w / 2 - .07):
        for p in (-z / 2 + .07, z / 2 - .07):
            k.box((x, (work - .05) / 2, p), (.05, work - .05, .05), *c.frame)
        k.box((x, (h + work) / 2, z / 2 - .07), (.045, h - work, .045), *c.frame)
    k.box((0, h - .025, z / 2 - .14), (w, .05, .28), *c.top)
    if k.detail < 2:
        k.box((0, .20, z / 2 - .07), (w - .14, .06, .04), *c.frame)
    if c.instrument:
        x = -w * .25
        k.box((x, work + .105, 0), (.36, .21, .29), "moulded", (.72, .74, .73), .03)
        if k.detail < 2:
            k.box((x, work + .13, -.15), (.24, .085, .01), "glass", (.14, .32, .32), .25)
        if k.detail == 0:
            for offset in (-.10, .10):
                k.box((x + offset, work + .055, -.16), (.035, .025, .02), *c.frame)
            for i in range(3):
                k.box((w * .12 + i * .10, work + .06, .04), (.07, .12, .07),
                      "moulded", (.63, .73, .76), .02)


@d.component("interior-equipment-rack", width=d.Number(.60, .90, .68),
             depth=d.Number(.65, 1.0, .8), height=d.Number(1.5, 2.2, 2.0),
             units=d.Whole(3, 8, 6), frame=d.Material("frame"),
             active=d.Flag(True))
def equipment_rack(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    for x in (-w / 2 + .025, w / 2 - .025):
        for p in (-z / 2 + .025, z / 2 - .025):
            k.box((x, h / 2, p), (.05, h, .05), *c.frame)
    k.box((0, .04, 0), (w, .08, z), *c.frame)
    k.box((0, h - .04, 0), (w, .08, z), *c.frame)
    k.box((0, h / 2, z / 2 - .025), (w - .10, h - .16, .05), *c.frame)
    span = (h - .20) / c.units
    for i in range(c.units):
        y = .10 + (i + .5) * span
        k.box((0, y, -.015), (w - .11, span - .018, z - .12),
              "painted-steel", (.24, .26, .27), .03)
        if k.detail < 2:
            k.box((0, y + span * .20, -z / 2 + .035), (w - .19, .035, .02), *c.frame)
        if k.detail == 0:
            for j in range(3):
                k.box((-w * .26 + j * .045, y, -z / 2 + .022), (.018, .013, .008),
                      "glass", (.25, .66, .32) if c.active else (.12, .15, .12),
                      .35 if c.active else 0)


@d.component("interior-lockers", width=d.Number(.65, 1.8, 1.2),
             depth=d.Number(.4, .65, .48), height=d.Number(1.6, 2.1, 1.85),
             doors=d.Whole(2, 4, 3), finish=d.Material("frame"))
def lockers(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    k.box((0, .05, 0), (w - .08, .10, z - .05), *c.finish)
    k.box((0, (h + .10) / 2, .018), (w, h - .10, z - .036), *c.finish)
    span = w / c.doors
    for i in range(c.doors):
        x = -w / 2 + (i + .5) * span
        k.box((x, (h + .12) / 2, -z / 2 + .018), (span - .012, h - .14, .036),
              "painted-steel", (.48, .55, .55), .04)
        if k.detail < 2:
            k.box((x + span * .30, h * .53, -z / 2 - .014), (.035, .12, .028), *c.finish)
        if k.detail == 0:
            for j in range(4):
                k.box((x, h - .16 - .035 * j, -z / 2 - .006),
                      (span * .58, .012, .012), *c.finish)


@d.component("interior-workbench", width=d.Number(1.2, 2.4, 1.8),
             depth=d.Number(.65, .95, .8), height=d.Number(1.35, 1.85, 1.6),
             frame=d.Material("frame"), top=d.Material("wood"),
             tools=d.Flag(True))
def workbench(k, c, materials):
    w, z, h = c.width, c.depth, c.height
    work = .90
    k.box((0, work - .035, 0), (w, .07, z), *c.top)
    for x in (-w / 2 + .08, w / 2 - .08):
        for p in (-z / 2 + .08, z / 2 - .08):
            k.box((x, (work - .07) / 2, p), (.065, work - .07, .065), *c.frame)
    k.box((0, .24, 0), (w - .16, .045, z - .16), *c.top)
    k.box((0, (work + h) / 2, z / 2 - .035), (w, h - work, .07), *c.frame)
    if c.tools and k.detail < 2:
        # Simple mounted hand-tool silhouettes, not operational mechanisms.
        for i in range(5):
            x = (i - 2) * w / 7
            y = work + (h - work) * .54
            k.box((x, y, z / 2 - .09), (.035, .22, .04), "metal", (.45, .45, .44), .08)
            if k.detail == 0:
                k.box((x, y + .09, z / 2 - .09), (.10, .045, .045),
                      "metal", (.45, .45, .44), .08)
        if k.detail == 0:
            k.box((-w * .31, work + .055, -.15), (.26, .11, .20), *c.frame)
            k.box((-w * .31, work + .13, -.15), (.20, .04, .13),
                  "metal", (.55, .55, .54), .06)


TECHNICAL_TYPES = ("interior-lab-bench", "interior-equipment-rack",
                   "interior-lockers", "interior-workbench")
