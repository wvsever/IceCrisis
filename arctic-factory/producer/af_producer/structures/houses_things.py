"""What people leave, hang and bolt on to a house. Unless said otherwise u, y are in a wall frame whose +Z points out."""
import numpy as np
from .houses_snow import pillow

TIMBER, BOARDS = "timber", "painted-boards"
STEEL, DARK, RUBBER = (.62, .64, .65), (.20, .20, .21), (.07, .07, .075)


def _tube(k, points, r, tint=STEEL, surface="metal", wear=.35, sides=6):
    k.pipe(points, r, surface, tint, wear, sides if k.detail == 0 else 3, caps=k.detail == 0)


def meter(k, u, y, eave, foot):
    """Meter cabinet with its conduit from the insulators under the eaves; a slack service cable ends at them."""
    if k.detail == 2:
        return
    k.box((u, y, .085), (.36, .52, .17), "moulded", (.58, .60, .59), .35, skip="-z")
    if k.detail:
        return
    k.box((u, y, .174), (.32, .48, .012), "moulded", (.64, .66, .65), .3, skip="-z"); k.box((u, y + .275, .10), (.42, .025, .22), "metal", STEEL, .4, skip="-z")
    k.box((u, y + .1, .182), (.15, .11, .008), "glass", (.06, .07, .08), 0, skip="-z"); k.box((u + .12, y - .06, .185), (.02, .06, .02), "metal", DARK, .3, skip="-z")
    top = eave - .42; _tube(k, [(u + .08, y + .28, .05), (u + .08, top, .05), (u + .08, top + .08, .12), (u + .08, top + .02, .17)], .021)
    _tube(k, [(u - .08, y - .26, .05), (u - .08, foot, .05)], .021)
    for q in np.arange(y + .7, top, .8):
        k.box((u + .08, q, .03), (.09, .025, .06), "metal", STEEL, .4, skip="-z")
    k.box((u - .22, top + .12, .06), (.05, .3, .05), "metal", DARK, .5); _tube(k, [(u - .22, top + .2, .05), (u - .22, top + .2, .26)], .012, DARK)
    k.lathe([(0, 0), (.032, .01), (.038, .03), (.022, .045), (.034, .06), (.03, .085), (0, .1)], "moulded", (.80, .78, .72), .2, 8, (u - .22, top + .2, .24))
    k.rope((u - .22, top + .24, .25), (u + .08, top + .03, .17), .10, .009, "moulded", RUBBER, .3, 7, 5)


def stay(k, x, z, top, b):
    """Two rods that hold a stove pipe against the wind, down to the roof."""
    if k.detail == 2:
        return
    s = np.sign(x) or 1
    for dz in (-1.0, 1.0):
        q = max(abs(x) - .1, .3); y = b.ridge - q * b.t + b.thick
        _tube(k, [(x, top - .35, z), (s * q, y, z + dz)], .009, wear=.6, sides=4)
    k.cylinder((x, top - .39, z), (x, top - .33, z), .125, "metal", STEEL, .6, 10 if k.detail == 0 else 5, caps=False)


def roof_ladder(k, b, side, z, low=0.0, lift=.17):
    """Sweep's ladder that lies on a slope and hooks over the ridge, half drowned in snow. In the frame of the block."""
    if k.detail == 2:
        return
    with k.mirror("x") if side < 0 else k.at():
        a, c = b.at(.12, b.thick + lift), b.at(b.run - low, b.thick + lift); n = int((b.run - low) / .33)
        for s in (-.19, .19):
            k.beam((*a, z + s), (*c, z + s), .035, .07, TIMBER, (.60, .55, .48), .55, up=(b.t, 1, 0), caps=k.detail == 0)
        for i in range(n if k.detail == 0 else 0):
            q = b.at(.25 + i * .33, b.thick + lift + .02); k.beam((*q, z - .19), (*q, z + .19), .04, .025, TIMBER, (.56, .51, .45), .55, caps=False)
        if k.detail == 0:
            for s in (-.19, .19):
                p = b.at(0, b.thick + lift + .05); _tube(k, [(*a, z + s), (0, p[1], z + s), (-.18, p[1] - .22 * b.t - .08, z + s)], .014, DARK, wear=.7)


def ladder(k, u, y0, y1, lean=.75, width=.42, tint=(.62, .58, .52)):
    """Ladder standing against a wall from y0 up to y1."""
    if k.detail == 2:
        return
    n = int((y1 - y0) / .3); at = lambda t: np.array((u, y0 + (y1 - y0) * t, .06 + lean * (1 - t)))
    for s in (-1, 1):
        k.beam(at(0) + (s * width / 2, 0, 0), at(1) + (s * width / 2, 0, 0), .035, .075, TIMBER, tint, .5, up=(0, 0, 1), caps=k.detail == 0)
    for i in range(1, n if k.detail == 0 else 0):
        k.cylinder(at(i / n) - (width / 2, 0, 0), at(i / n) + (width / 2, 0, 0), .016, TIMBER, tint, .5, 6, caps=False)


def shovel(k, u, y=0.0, z=.05, tint=(.16, .24, .36), tilt=4):
    """Snow shovel leaning on the wall, its blade on the ground."""
    if k.detail == 2:
        return
    with k.at((u, y, z), pitch=-9 if tilt else 0, roll=tilt), k.at((0, 0, .22)):
        g = [[(q * .23, v * .42, .06 * (1 - v) ** 2 - .035 * (1 - q * q)) for q in ((-1, -.5, 0, .5, 1) if k.detail == 0 else (-1, 1))] for v in (0, .5, 1)]
        k.grid(g, "moulded", tint, .45, both=True); k.cylinder((0, .3, -.02), (0, 1.32, 0), .016, TIMBER, (.66, .56, .42), .4, 7 if k.detail == 0 else 3)
        if k.detail == 0:
            _tube(k, [(0, 1.3, 0), (-.07, 1.36, 0), (-.07, 1.44, 0), (.07, 1.44, 0), (.07, 1.36, 0), (0, 1.3, 0)], .012, tint, "moulded")


def skis(k, u, y=0.0, z=.05, tint=(.62, .30, .16), poles=True):
    """A pair of skis and poles against the wall."""
    if k.detail == 2:
        return
    for i, x in enumerate((u, u + .11)):
        with k.at((x, y, z), pitch=-7, roll=-2 + 5 * i), k.at((0, 0, .24)):
            pts = [(0, 0, .02), (0, .9, -.015), (0, 1.78, 0), (0, 1.88, .02), (0, 1.97, .075)] if k.detail == 0 else [(0, 0, 0), (0, 1.95, 0)]
            for p, q in zip(pts, pts[1:]):
                k.beam(p, q, .075 if q[1] < 1.95 else .055, .014, "moulded", tint, .35, up=(0, 0, 1), caps=k.detail == 0)
            if k.detail == 0:
                k.box((0, .92, .015), (.07, .26, .03), "metal", DARK, .4)
    for i in range(2 if poles and k.detail == 0 else 0):
        x = u + .24 + i * .06; _tube(k, [(x, y, z + .2), (x + .05, y + 1.25, z)], .008, (.7, .7, .72)); k.cylinder((x + .004, y + .1, z + .19), (x + .004, y + .108, z + .19), .045, "moulded", DARK, .2, 8)


def sled(k, x, y, z, turn=0.0, length=2.2):
    """Dog sled standing on the snow at (x, y, z), its curved runners towards the turned +X; not in a wall frame."""
    if k.detail == 2:
        return
    wood = (.74, .60, .43); bar = lambda a, b, w, h, up=(0, 1, 0): k.beam(a, b, w, h, TIMBER, wood, .45, up=up, caps=k.detail == 0)
    with k.at((x, y - .02, z), -turn):
        l = length / 2
        for s in (-1, 1):
            line = [(-l, .07, s * .3), (l - .45, .07, s * .3), (l - .15, .12, s * .3), (l, .24, s * .3), (l - .05, .34, s * .3)]
            for p, q in zip(line, line[1:]) if k.detail == 0 else ((line[0], line[2]), (line[2], line[3])):
                bar(p, q, .04, .12)
            bar((-l + .35, .1, s * .28), (-l + .02, .98, s * .24), .035, .05, (1, 0, 0))            # the uprights one steers by
            if k.detail == 0:
                bar((-l + .06, .86, s * .245), (-l + .8, .20, s * .28), .03, .035)
        bar((-l + .02, .97, -.29), (-l + .02, .97, .29), .04, .04)
        if k.detail:
            k.box((-.1, .19, 0), (length - .75, .03, .68), TIMBER, wood, .45, "z"); return
        for i in range(9):
            q = -l + .22 + i * (length - .72) / 8; k.box((q, .19, 0), (.13, .025, .70), TIMBER, tuple(c * k.rand(("sl", i), .85, 1.1) for c in wood), .45, "z")
        k.pipe([(-.55, .26, -.2), (.35, .26, -.17), (.42, .27, .18), (-.5, .27, .21)], .10, "moulded", (.23, .31, .36), .5, 8, closed=True)      # rolled hides and tarpaulin
        for q in (-.3, .15):
            k.rope((q, .2, -.36), (q, .2, .36), -.21, .011, "moulded", (.60, .52, .34), .5, 8, 5)
        pillow(k, (-.1, .335, 0), (.75, .42), .07, "sled")


def hatch(k, u, y, w=.85, h=.62, tint=(.40, .36, .32), out=-.045):
    """Boarded hatch to the crawl space in the plinth."""
    if k.detail == 2:
        return
    k.box((u, y, out + .015), (w + .14, h + .14, .05), TIMBER, tuple(c * 1.25 for c in tint), .5, "x", "-z")
    m = 5 if k.detail == 0 else 0
    for i in range(m):
        k.box((u - w / 2 + w * (i + .5) / m, y, out + .05), (w / m - .008, h, .03), TIMBER, tuple(c * k.rand((u, y, i), .85, 1.12) for c in tint), .5, "y", "-z")
    if m:
        for s in (-1, 1):
            k.box((u, y + s * h * .3, out + .072), (w * .92, .05, .012), "metal", DARK, .7, skip="-z")
        k.box((u + w * .42, y, out + .08), (.03, .13, .03), "metal", DARK, .6, skip="-z")


def grille(k, u, y, r=.085):
    """Round cowl of a wall ventilator with the drip stain's board left to the paint."""
    if k.detail:
        return
    k.cylinder((u, y, 0), (u, y, .035), r, "metal", STEEL, .4, 14); k.lathe([(r * 1.25, 0), (r * 1.1, .05), (r * .7, .085), (0, .09)], "metal", STEEL, .4, 14, (u, y + .012, .03), (0, -.35, 1))


def gas(k, u, y=0.0, z=.24, tint=(.55, .16, .12)):
    """Two gas bottles on a slab, coupled to a pipe through the wall."""
    if k.detail == 2:
        return
    n = 14 if k.detail == 0 else 6; k.box((u, y + .01, z), (.85, .14, .45), "concrete", (.55, .54, .52), .4)
    for i, s in enumerate((-.2, .2)):
        prof = [(0, 0), (.13, 0), (.15, .04), (.15, .42), (.12, .50), (.05, .53), (0, .54)] if k.detail == 0 else [(0, 0), (.15, 0), (.15, .44), (0, .53)]
        k.lathe(prof, "painted-steel", tint if i else (.60, .60, .57), .4, n, (u + s, y + .08, z))
        if k.detail == 0:
            k.lathe([(.075, 0), (.08, .11), (.074, .11), (.069, 0)], "painted-steel", tint if i else (.60, .60, .57), .4, 12, (u + s, y + .58, z))
            k.cylinder((u + s, y + .6, z), (u + s, y + .69, z), .02, "metal", (.62, .52, .28), .3, 8)
            _tube(k, [(u + s, y + .67, z), (u + s, y + .72, z - .08), (u + s * .4, y + .9, .05), (u, y + .95, .04)], .008, RUBBER, "moulded", sides=5)
    if k.detail == 0:
        k.box((u, y + .98, .03), (.09, .09, .06), "metal", STEEL, .3); _tube(k, [(u, y + 1.0, .03), (u, y + 1.5, .03), (u, y + 1.5, -.05)], .009, (.6, .42, .3))
        pillow(k, (u - .2, y + .69, z), (.2, .2), .05, "gas")


def scraper(k, u, y, z):
    """Iron boot scraper with a brush of frozen snow."""
    if k.detail:
        return
    for s in (-.16, .16):
        k.box((u + s, y + .07, z), (.012, .14, .03), "metal", DARK, .7)
    k.box((u, y + .12, z), (.33, .035, .006), "metal", DARK, .7)


def antlers(k, u, y, s=1.0):
    """Shed reindeer antlers on a board."""
    if k.detail:
        return
    k.box((u, y, .02), (.16 * s, .22 * s, .03), TIMBER, (.36, .25, .17), .3, skip="-z"); bone = (.70, .64, .52)
    for m in (-1, 1):
        q = lambda x, v, z: (u + m * x * s, y + v * s, .04 + z * s)
        k.pipe([q(.03, .05, 0), q(.16, .12, .10), (q(.31, .30, .15)), q(.34, .52, .12), q(.27, .74, .10)], .017 * s, "moulded", bone, .5, 6)
        for a, c in ((q(.10, .09, .06), q(.06, .20, .26)), (q(.25, .22, .13), q(.38, .28, .25)), (q(.34, .50, .12), q(.45, .62, .16)), (q(.30, .66, .11), q(.40, .78, .12))):
            k.cylinder(a, c, .012 * s, "moulded", bone, .5, 5, top=.005 * s)


def heatpump(k, u, y):
    """Outdoor unit of a heat pump on wall brackets under its little roof."""
    if k.detail == 2:
        return
    k.box((u, y, .30), (.82, .56, .30), "moulded", (.78, .78, .75), .25)
    if k.detail:
        return
    k.lathe([(.235, 0), (.235, .012), (.215, .012), (.215, .002), (0, .002)], "moulded", (.12, .12, .13), .2, 24, (u - .12, y, .45), (0, 0, 1))
    for i in range(6):
        k.lathe([(.04 + i * .034, 0), (.044 + i * .034, .012), (.048 + i * .034, 0)], "metal", (.4, .4, .4), .3, 20, (u - .12, y, .455), (0, 0, 1))
    for s in (-.3, .3):
        k.box((u + s, y - .3, .24), (.04, .04, .46), "metal", STEEL, .4); k.box((u + s, y - .42, .02), (.04, .26, .04), "metal", STEEL, .4)
    k.beam((u, y + .40, .0), (u, y + .33, .56), 1.0, .022, "metal", STEEL, .35); _tube(k, [(u + .43, y - .1, .3), (u + .5, y - .1, .22), (u + .5, y + .3, .04), (u + .5, y + .5, -.04)], .025, (.75, .74, .7), "moulded")
    pillow(k, (u, y + .385, .3), (.96, .46), .10, "pump")
    k.icicles((u - .3, y - .28, .4), (u + .25, y - .28, .4), .3, "pumpice", .07, .9)


def coil(k, u, y, r=.19, tint=(.60, .52, .34)):
    """Coil of rope on a peg."""
    if k.detail:
        return
    _tube(k, [(u, y + r + .02, 0), (u, y + r + .02, .14)], .014, DARK, wear=.6)
    for i in range(4):
        q = r * (1 + .06 * i); t = np.linspace(0, 2 * np.pi, 15)[:-1]
        k.pipe([(u + q * .72 * np.cos(a) + .01 * i, y - (q - r) + q * (np.sin(a) - .12 * np.cos(2 * a)), .04 + .022 * i + .01 * np.sin(3 * a + i)) for a in t], .013, "moulded", tint, .5, 5, closed=True)


def sign(k, u, y, w=.6, h=.8, tint=(.23, .16, .11)):
    """Glazed notice case with sheets of paper."""
    if k.detail == 2:
        return
    k.box((u, y, .05), (w, h, .1), BOARDS, tint, .3, skip="-z")
    if k.detail:
        return
    k.beam((u, y + h / 2 + .05, 0), (u, y + h / 2 + .015, .17), w + .12, .02, BOARDS, tint, .3); k.box((u, y, .102), (w - .1, h - .1, .006), "moulded", (.42, .40, .34), .3, skip="-z")
    for i, (a, c, s, q) in enumerate(((-.12, .15, .19, .26), (.13, .13, .16, .22), (-.1, -.17, .21, .15), (.13, -.16, .15, .21))):
        with k.at((u + a * w / .6, y + c * h / .8, .108), roll=k.rand(("note", i), -3, 3)):
            k.panel((-s / 2, -q / 2, 0), (s / 2, -q / 2, 0), (-s / 2, q / 2, 0), "moulded", ((.80, .78, .70), (.72, .74, .74), (.78, .68, .45), (.80, .79, .75))[i], .2)


def stockfish(k, u0, u1, y, out=.30):
    """Split cod hung in pairs over a pole under the eaves."""
    if k.detail == 2:
        return
    for u in (u0 - .1, u1 + .1):
        k.beam((u, y, 0), (u, y, out + .06), .04, .06, TIMBER, (.52, .47, .40), .5)
    k.cylinder((u0 - .2, y + .05, out), (u1 + .2, y + .05, out), .022, TIMBER, (.60, .54, .45), .5, 7 if k.detail == 0 else 3)
    if k.detail:
        return
    n = int((u1 - u0) / .17)
    for i in range(n):
        u = u0 + (i + .5) * (u1 - u0) / n + k.rand(("cod", i), -.03, .03); h = k.rand(("cod", i, "h"), .42, .62); g = k.rand(("cod", i, "g"), .8, 1.15)
        if k.rand(("cod", i, "s")) < .14:                              # someone has eaten this one
            continue
        for s in (-1, 1):
            with k.at((u, y + .07, out + s * .03), k.rand(("cod", i, s), -30, 30), s * -4):
                rows = [(0, .008, .006), (.10, .02, .014), (.45, .055, .026), (.78, .075, .03), (1, .035, .012)]
                k.lathe([(r, -h * t) for t, r, _ in rows[::-1]], "moulded", (.62 * g, .53 * g, .38 * g), .6, 6)
