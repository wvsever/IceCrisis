"""Station modules: an insulated cabin with rounded edges on jacking legs, or on a footing, with a door and steps at the front."""
import numpy as np
from ..components.walls import porthole
from ..design import Choice, Finish, Flag, Group, List, Number, Whole, generator
from ..families import PALETTE
from ..harbour import BLACK, GALV, _lod, _loft
from ..houses_snow import cut, noise, pillow, smooth
from ..interior_proxy import window_proxy
from ..shapes import drift
from ..station import BASE, CONC, PALE, STEEL, _shade


@generator("station-module", parameters=dict(
    length=Number(4, 20, 8), width=Number(2.4, 5, 3.2), height=Number(2.5, 4, 2.9), legs=Number(0, 4, 1.6), windows=Whole(0, 6, 3),
    windowSides=List(Choice("left", "right"), 0, 2, ("left", "right")), lit=Flag(True), roofRail=Flag(True), stairs=Flag(True),
    corner=Number(4, 40, 9), windowShape=Choice("square", "round", default="square"), stripe=Group(height=Number(0, 2, 0), y=Number(.1, 3, .5)), porch=Number(0, 3, 0), skids=Flag(False), solar=Flag(False)),
    materials=dict(shell=Finish(STEEL, PALETTE["red"], .25), door=Finish(STEEL, PALE, .3), accent=Finish(STEEL, PALE, .25), ends="shell", frame=Finish("moulded", (.16, .17, .18), .3)), uses=(*BASE, "adventure"))
def module(k, parameters, components, materials):
    """Drawn in its own frame: the cabin lies along Z and its door looks to -Z. A higher `corner` makes the edges sharper, `stripe` runs round it
    at y over its floor in `accent`, `ends` colours its front and back, and `porch` is how deep a wind trap stands before the door."""
    p = parameters; legs, windows, lit, t, skin = p.legs, p.windows, p.lit, materials.shell.tint, materials.shell
    L, d = p.length, k.detail; W, H = p.width, p.height; y0 = legs if legs > .3 else .05; c = y0 + H / 2; n = _lod(k, 40, 16, 8); e = .22; w, h = W / 2, H / 2
    st = [(-L / 2, 0, c, w - e, h - e), (-L / 2 + e * .35, 0, c, w - e * .35, h - e * .35), (-L / 2 + e, 0, c, w, h), (L / 2 - e, 0, c, w, h), (L / 2 - e * .35, 0, c, w - e * .35, h - e * .35), (L / 2, 0, c, w - e, h - e)] if d < 2 else [(-L / 2, 0, c, w, h), (L / 2, 0, c, w, h)]
    _loft(k, st, *skin, n, p.corner, 30)
    f, power = -L / 2 - p.porch, p.corner; ring = lambda a, b, grow, y=c, tall=h: [(a, 0, y, w + grow, tall + grow), (b, 0, y, w + grow, tall + grow)]
    if materials.ends != skin:
        for s in (-1, 1):
            _loft(k, [(s * L / 2 - .02, 0, c, w - e + .02, h - e + .02), (s * L / 2 + .02, 0, c, w - e + .02, h - e + .02)] if d < 2 else ring(s * L / 2 - .02, s * L / 2 + .02, .01), *materials.ends, n, power, 30)
    if p.stripe.height:
        y = y0 + p.stripe.y + p.stripe.height / 2; out = w * (1 - min(.999, abs(y - c) / h) ** power) ** (1 / power)
        for s in (-1, 1):
            k.box((s * out, y, 0), (.04, p.stripe.height, L - 2 * e), *materials.accent, skip="+x" if s < 0 else "-x")
            k.box((0, y, s * (L / 2 + .012)), (2 * (w - e) - .1, p.stripe.height, .03), *materials.accent, skip="+z" if s < 0 else "-z")
    if p.porch:
        _loft(k, [(f, 0, y0 + 1.2, .82, 1.28), (-L / 2 + .1, 0, y0 + 1.2, .82, 1.28)], *materials.ends, n, 12, 30); pillow(k, (0, y0 + 2.47, -L / 2 - p.porch / 2), (1.5, p.porch - .1), .16, "trap")
    if p.skids:                                                             # runners, so that a tractor can move it
        for s in (-1, 1):
            x = s * (w - .5)
            for a, b in (((x, .55, -L / 2 - .7), (x, .12, -L / 2 - .1)), ((x, .12, -L / 2 - .1), (x, .12, L / 2 + .1)), ((x, .12, L / 2 + .1), (x, .55, L / 2 + .7))):
                k.beam(a, b, .5, .12, STEEL, (.30, .32, .34), .45)
    if p.solar:                                                             # a row of modules on each long wall, upright, for the low sun
        for s in (-1, 1) if d < 2 else ():
            m = int((L - 1.4) / 1.1)
            with k.at((s * (w + .06), y0 + .62, 0), yaw=90 * s), k.using(snow=.04):
                for i in range(m):
                    u = (i - (m - 1) / 2) * 1.1; k.box((u, 0, 0), (1.05, .72, .05), "metal", (.5, .51, .52), .2, skip="-z", cell=9); k.panel((u - .5, -.33, .026), (u + .5, -.33, .026), (u - .5, .33, .026), "solar", (1, 1, 1), .15, cell=9)
    if d < 2:
        for z in np.linspace(-L / 2 + 1.2, L / 2 - 1.2, max(2, int(L / 2))) if d == 0 else ():   # seams of the panels
            _loft(k, [(z - .02, 0, c, w + .012, h + .012), (z + .02, 0, c, w + .012, h + .012)], STEEL, _shade(t, .55), .3, n, p.corner, 30)
        for s in (-1, 1):
            for i in range(windows if ("left", "right")[s > 0] in p.windowSides else 0):
                z = (i + .5) * (L - 1.2) / max(windows, 1) - (L - 1.2) / 2
                with k.at((s * (w + .012), c + .25, z), yaw=90 * s):
                    if p.windowShape == "round":
                        porthole(k, 0, 0, .36, materials.frame, k.rand(("port", s, i)) < .6 and lit, ("port", s, i)); continue
                    k.box((0, 0, 0), (1.0, .82, .06), "moulded", (.16, .17, .18), .3)
                    window_proxy(k, -.42, -.33, .42, .33, .034, lit=lit, key=("station", s, i))
                    if d == 0:                                    # a frame that stands out round the pane, a hood over it, and what has settled on its sill
                        for a, b, u, v in ((0, .37, 1.0, .08), (0, -.37, 1.0, .08), (-.46, 0, .08, .66), (.46, 0, .08, .66)):
                            k.box((a, b, .05), (u, v, .07), "moulded", (.20, .21, .22), .3, skip="-z")
                        k.box((0, .45, .08), (1.14, .035, .17), STEEL, _shade(t, .85), .35); k.box((0, -.43, .07), (1.06, .04, .14), "metal", GALV, .4); pillow(k, (0, -.41, .08), (.98, .11), k.rand((s, i, "sill"), .04, .10), f"sill{s}{i}"); pillow(k, (0, .467, .08), (1.1, .15), .05, f"hood{s}{i}")
                        k.icicles((-.52, .435, .16), (.52, .435, .16), .16, f"hood{s}{i}", .08, .5)
        with k.at((0, y0, f - .01), yaw=180):
            k.box((0, 1.12, .03), (1.02, 2.05, .08), "moulded", (.16, .17, .18), .3); k.box((0, 1.12, .07), (.88, 1.9, .05), *materials.door); k.panel((-.16, 1.45, .10), (.16, 1.45, .10), (-.16, 1.80, .10), "glass", (.95, .70, .40) if lit else (.07, .10, .13), .75 if lit else 0); k.box((.34, 1.1, .12), (.05, .26, .04), "metal", GALV, .3)
            k.box((0, 2.42, .30), (1.3, .06, .62), STEEL, _shade(t, .8), .3)
            if p.stairs:
                k.box((0, -.03, .62), (1.5, .06, 1.2), "metal", GALV, .4)
            if y0 > .3 and p.stairs:
                m = max(1, int(y0 / .24))
                for i in range(m):
                    k.box((0, y0 - .03 - (i + 1) * y0 / (m + 1), 1.32 + i * .27), (1.1, .04, .26), "metal", GALV, .4)
                    if d == 0:
                        side = k.rand((i, "side"), .22, .32) * (1 if i % 2 else -1); pillow(k, (side, y0 - .01 - (i + 1) * y0 / (m + 1), 1.33 + i * .27), (.42, .22), k.rand((i, "step"), .03, .08), f"step{i}")
                for s in (-1, 1):
                    k.beam((s * .56, y0 - .05, 1.2), (s * .56, -.1, 1.35 + m * .27), .05, .16, "metal", GALV, .4); k.rail([(s * .7, 0, .1), (s * .7, 0, 1.15)], 1.05); k.pipe([(s * .58, y0 + 1.0, 1.2), (s * .58, .9, 1.35 + m * .27), (s * .58, -.1, 1.35 + m * .27)], .024, "metal", GALV, .4, _lod(k, 7, 3))
    elif y0 > .3 and p.stairs:                                            # the outline of the landing and the steps
        k.beam((0, y0 - .05, f), (0, y0 - .05, f - 1.2), 1.3, .1, "metal", GALV, .4); k.beam((0, y0 - .1, f - 1.2), (0, .0, f - 1.35 - max(1, int(y0 / .24)) * .27), 1.15, .16, "metal", GALV, .4)
    if legs > .3:
        for z in np.linspace(-L / 2 + 1, L / 2 - 1, max(2, int(L / 4) + 1)):
            for s in (-1, 1):
                x = s * (w - .5); k.cylinder((x, -.9, z), (x, y0 + .1, z), .11, "metal", GALV, .4, _lod(k, 12, 6, 4)); k.box((x, -.02, z), (.8, .10, .8), "metal", GALV, .45)
                if d == 0:
                    k.cylinder((x, y0 * .35, z), (x, y0 * .55, z), .15, STEEL, (.80, .58, .12), .3, 12)
            if d < 2 and legs > .9:
                k.pipe([(-w + .5, .15, z), (w - .5, y0 - .1, z)], .03, "metal", GALV, .4, _lod(k, 6, 3))
    else:
        k.box((0, -.45, 0), (W - .5, 1.1, L - .5), "concrete", CONC, .5)
    if d < 2:
        k.cylinder((w - .7, y0 + H - .1, L * .28), (w - .7, y0 + H + .75, L * .28), .07, "metal", GALV, .5, _lod(k, 9, 5)); k.lathe([(.07, 0), (.14, .05), (0, .16)], "metal", GALV, .5, _lod(k, 9, 5), (w - .7, y0 + H + .76, L * .28)); k.box((-.5, y0 + H + .16, L * .1), (.9, .36, .7), STEEL, PALE, .3)
    if d == 0:
        _fittings(k, L, W, H, y0, t, legs, p.roofRail, f)
    # The wind has thinned the snow on its own side of the roof, and piled up what it carried behind the cabin.
    if d < 2:
        X, Z = np.meshgrid(np.linspace(-w + .14, w - .14, (17, 5)[d]), np.linspace(L / 2 - .30, -L / 2 + .30, (int(L * 5), int(L))[d])); edge = np.minimum(w - .14 - np.abs(X), L / 2 - .30 - np.abs(Z)); lie = .02 + .14 * noise(k, "roof", X / 1.3 + 50, Z / 1.9 + 50) + .05 * noise(k, "roof2", X / .35 + 50, Z / .5 + 50) + .10 * X / w - .05
        lie = np.where(lie > 0, lie * smooth(-.02, .30, edge), lie); base = y0 + H - .012 - .20 * np.clip((np.abs(X) - w + .34) / .2, 0, 1) ** 2 * .5; cut(k, np.stack([X, base + lie + .012, Z], -1), np.stack([X, base - .01, Z], -1), lie + .001)
    k.icicles((-w + .05, y0 + .15, -L / 2 + .4), (-w + .05, y0 + .15, L / 2 - .4), .3, "eave", cover=.4); k.icicles((w - .05, y0 + .15, -L / 2 + .4), (w - .05, y0 + .15, L / 2 - .4), .4, "eave2", cover=.55)
    far = .9 + legs * .9; drift(k, [(w + far * .4, 0, -L / 2 + .5), (w + far * .6, 0, 0), (w + far * .4, 0, L / 2 - .2)], 1.5 + legs * .5, .30 + .12 * legs, "lee"); drift(k, [(-w - .2, 0, -L * .3), (-w - .1, 0, L * .35)], 1.1, .20, "wind")


def _fittings(k, L, W, H, y0, t, legs, rail, front):
    """What makes a cabin work: bearers under it, a cable tray, vents, a rail and a hatch on the roof, lamps."""
    w, top = W / 2, y0 + H
    if legs > .3:
        for s in (-1, 1):
            k.box((s * (w - .5), y0 - .09, 0), (.14, .20, L - .5), STEEL, (.30, .32, .34), .45)
        for z in np.arange(-L / 2 + .6, L / 2 - .4, 1.1):
            k.box((0, y0 - .05, z), (W - .9, .12, .08), STEEL, (.30, .32, .34), .45)
    y = y0 + .34; k.box((w + .06, y, .2), (.10, .05, L - 1.3), "metal", GALV, .4)                       # the tray, with cables that leave it for the ground
    for i, c in enumerate((BLACK, (.50, .24, .08), BLACK)):
        k.pipe([(w + .04 + .03 * i, y + .04, -L / 2 + .9), (w + .04 + .03 * i, y + .045, L / 2 - .7 + .05 * i), (w + .07 + .03 * i, y - .1, L / 2 - .5), (w + .10 + .04 * i, .05, L / 2 - .35 + .1 * i), (w + .9, .0, L / 2 + .5 + .1 * i), (w + 2.0, -.06, L / 2 + .9)], .016, "moulded", c, .4, 6)
    for s in (-1, 1):                                                    # lifting eyes at the corners, and a low rail along both edges of the roof
        for z in (-L / 2 + .45, L / 2 - .45):
            k.pipe([(s * (w - .12), top - .14, z - .06), (s * (w - .08), top + .02, z - .06), (s * (w - .08), top + .02, z + .06), (s * (w - .12), top - .14, z + .06)], .016, "metal", GALV, .4, 6)
    if rail:
        k.rail([(-w + .32, top - .03, -L / 2 + .5), (-w + .32, top - .03, L / 2 - .5)], .55, 1.4, bars=1, radius=.018)
    k.box((.35, top + .07, -L * .22), (.75, .20, .75), STEEL, _shade(t, .9), .35); pillow(k, (.35, top + .17, -L * .22), (.72, .72), .12, "hatch")
    for i, z in enumerate((-L * .36, L * .40)):                        # cowls
        k.cylinder((-.5, top - .05, z), (-.5, top + .28, z), .085, "metal", GALV, .45, 12); k.lathe([(.15, .0), (.16, .05), (.10, .13), (0, .16)], "metal", GALV, .45, 14, (-.5, top + .26, z)); pillow(k, (-.5, top + .40, z), (.2, .2), .07, f"cowl{i}")
    k.pipe([(w - .3, top - .05, L / 2 - .5), (w - .3, top + 1.9, L / 2 - .5)], .014, "metal", GALV, .4, 5); k.box((w - .3, top + .35, L / 2 - .5), (.16, .22, .12), "moulded", (.78, .79, .78), .3)
    with k.at((0, y0, front - .01), yaw=180):                           # a lamp by the door, hinges, a grip and a cabinet
        k.box((.74, 2.05, .07), (.14, .20, .12), "moulded", (.18, .19, .20), .3); k.panel((.69, 1.97, .131), (.79, 1.97, .131), (.69, 2.11, .131), "glass", (1, .86, .62), .9); k.pipe([(-.64, .75, .05), (-.64, .75, .13), (-.64, 1.55, .13), (-.64, 1.55, .05)], .016, "metal", GALV, .4, 6)
        for y in (.45, 1.1, 1.75):
            k.box((-.46, y, .11), (.05, .14, .04), "metal", GALV, .4)
        k.box((1.05, 1.15, .09), (.42, .62, .18), "moulded", (.72, .74, .74), .3); k.pipe([(1.05, .84, .09), (1.05, .05, .07)], .02, "metal", GALV, .4, 6); pillow(k, (1.05, 1.46, .09), (.40, .17), .07, "cabinet"); pillow(k, (0, 2.45, .30), (1.26, .58), .14, "porch"); k.icicles((-.64, 2.40, .60), (.64, 2.40, .60), .24, "porch", .08, .6)
