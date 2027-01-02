"""Round huts of moulded shells on a ring of legs, as field parties put them up by hand: smooth, or in facets like a folded dome."""
import numpy as np
from ..components import shaded, walls as w
from ..components.access import steel_stairs
from ..design import Choice, Finish, Flag, Group, Number, Whole, generator
from ..houses_snow import pillow
from ..shapes import drift


def check(p, components, materials):
    if p.windows * (p.window * 2 + .3) > 2 * np.pi * p.radius - 2.2:
        yield f"parameters.windows: {p.windows} windows of {p.window:g} m radius and a door do not fit round a hut of {p.radius:g} m radius"
    if p.radius * p.squash * (1 + p.tuck) < 2.3:
        yield "parameters.radius: nobody can stand up in there; make radius or squash larger"


@generator("round-hut", parameters=dict(
    radius=Number(1.4, 9, 1.9), squash=Number(.5, 1.6, .85), tuck=Number(.1, .9, .55), sides=Whole(6, 48, 32), facets=Flag(False), legs=Number(0, 4, .9), legCount=Whole(3, 16, 6),
    windows=Whole(0, 16, 5), window=Number(.15, .8, .27), lit=Number(0, 1, .6, "share"), stripe=Group(height=Number(0, 2, 0), y=Number(-2, 4, 0)), porch=Number(0, 3, 0), hatch=Choice("none", "dome", "vent", default="vent"),
    seams=Whole(0, 24, 8), drifts=Number(0, 1.5, .45)),
    materials=dict(shell=Finish("moulded", (.62, .10, .05), .2), accent=Finish("moulded", (.84, .85, .84), .15), crown="shell", door=Finish("moulded", (.84, .85, .84), .2), frame=Finish("moulded", (.13, .14, .15), .2),
                   leg=Finish("metal", (.62, .64, .65), .35), foundation=Finish("concrete", (.58, .58, .57), .3)), check=check, uses=("exploration", "survival", "adventure"))
def round_hut(k, parameters, components, materials):
    """The shell is an ellipsoid cut off below: `radius` across, `squash` its height over its width, `tuck` how far it goes in under its middle.
    `crown` colours the cap, `stripe` a belt at y from the widest line. The door looks to -Z."""
    p, m, d = parameters, materials, k.detail; R, H = p.radius, p.radius * p.squash; low = p.tuck * H; y0 = p.legs if p.legs > .1 else .05; mid = y0 + low
    n = p.sides if p.facets else (40, 20, 10)[d]; rings = 5 if p.facets else (14, 8, 4)[d]; crease = 5 if p.facets else 40; wide = lambda y: R * np.sqrt(max(0.0, 1 - (y / H) ** 2))
    cuts = sorted({*(H * np.sin(a) for a in np.linspace(-np.arcsin(p.tuck), np.pi / 2, rings + 1))}); cap = H * .8; belt = (p.stripe.y - p.stripe.height / 2, p.stripe.y + p.stripe.height / 2) if p.stripe.height else ()
    def zone(a, b, finish, grow=0.0):
        ys = [a, *(y for y in cuts if a + .02 < y < b - .02), b]; prof = [((wide(y) + grow) if y < H - 1e-6 else 0, mid + y) for y in ys]; k.lathe(prof, *finish, n, crease=crease, turn=180 / n)
    marks = [-low, *(y for y in belt if -low < y < cap), cap, H]
    for a, b in zip(marks, marks[1:]):
        zone(a, b, m.crown if a >= cap - 1e-6 else m.accent if belt and belt[0] - 1e-6 <= a < belt[1] - 1e-6 else m.shell)
    k.lathe([(0, mid - low), (wide(-low), mid - low)], *shaded(m.shell, .7), n, turn=180 / n)
    for i in range(p.seams if d == 0 and not p.facets else 0):              # the flanges by which the shells are bolted together
        a = (i + .5) * 2 * np.pi / p.seams; ys = H * np.sin(np.linspace(-np.arcsin(p.tuck), 1.3, 12)); k.pipe([((wide(y) + .01) * np.cos(a), mid + y, (wide(y) + .01) * np.sin(a)) for y in ys], .022, *shaded(m.shell, .8), 5)
    near = np.cos(np.pi / n) if p.facets else 1.0
    def on(turn, y):                                                        # frame on the shell at a heading, tilted with it
        r = wide(y) * near; slope = np.degrees(np.arctan2(y / H ** 2, max(r, .1) / R ** 2)); a = np.radians(turn); return k.at((np.sin(a) * r, mid + y, np.cos(a) * r), yaw=turn, pitch=-slope)
    gap = np.degrees(1.1 / R) if p.windows else 0
    for i in range(p.windows):
        turn = 180 + gap + (360 - 2 * gap) * (i + .5) / p.windows; y = min(H * .22, 1.5 - low)
        with on(turn, y):
            lift = .02 + (R * (1 - near) + .06 if p.facets else 0)          # on facets the ring stands on a collar, clear of their edges
            if p.facets:
                k.cylinder((0, 0, -.25), (0, 0, lift + .01), p.window * 1.16 + .02, *m.frame, (24, 12, 8)[d], caps=False)
            w.porthole(k, 0, 0, p.window, m.frame, k.rand(("lit", i)) < p.lit, ("pane", i), lift)
    out = R * near + .05 + p.porch; floor = y0 + .12                        # the door stands upright in a frame that reaches back into the shell
    with k.at((0, floor, -out), yaw=180):
        deep = p.porch + R * (1 - np.sqrt(max(0, 1 - (2.0 / (H + low)) ** 2)) * .6); body = m.accent if p.porch else m.shell
        k.box((0, 1.04, -deep / 2), (1.14, 2.2, deep), *body, skip="-z"); k.box((0, 1.02, .01), (.92, 2.0, .05), *m.frame); k.box((0, 1.02, .035), (.80, 1.88, .05), *m.door); w.porthole(k, 0, 1.5, .17, m.frame, True, "door", .06)
        k.box((0, 2.2, -deep / 2 + .1), (1.26, .06, deep + .2), *shaded(body, .8)); pillow(k, (0, 2.23, -deep / 2 + .1), (1.2, deep + .1), .14, "porch"); k.box((.32, 1.0, .08), (.04, .2, .05), *m.leg)
        if floor > .45:
            k.box((0, -.04, .55), (1.3, .07, 1.1), *m.leg)
            for s in (-1, 1):
                k.rail([(s * .6, 0, .05), (s * .6, 0, 1.08)], 1.0); k.cylinder((s * .55, -floor - .6, 1.0), (s * .55, -.06, 1.0), .04, *m.leg, (8, 4, 3)[d])
            steps = max(2, int(np.ceil(floor / .2)))
            with k.at((0, -floor, 1.1), yaw=90):
                steel_stairs(k, 0, 0, floor, {"string": m.leg, "tread": m.leg}, 1.0, steps)
                if d:
                    k.beam((0, floor - .16, 0), (-steps * .245, -.16, 0), .9, .05, *m.leg)
        else:
            k.box((0, -.2, .4), (1.3, .36, .8), *m.foundation)
    ring = max(wide(-low) * .82, .8)
    for i in range(p.legCount if p.legs > .1 else 0):
        a = (i + .5) * 2 * np.pi / p.legCount; x, z = np.cos(a), np.sin(a); far = ring + .25 * p.legs
        k.cylinder((x * far, .05, z * far), (x * ring, y0 + .25, z * ring), .05, *m.leg, (10, 5, 4)[d]); k.box((x * far, 0, z * far), (.42, .12, .42), *m.leg); k.cylinder((x * far, -.9, z * far), (x * far, 0, z * far), .08, *m.leg, (8, 5, 3)[d])
        if d < 2 and p.legs > .6:
            b = a + 2 * np.pi / p.legCount; k.pipe([(x * far, .15, z * far), (np.cos(b) * ring, y0 + .05, np.sin(b) * ring)], .014, *m.leg, (5, 3)[d])
    if p.legs <= .1:
        k.cylinder((0, -1.0, 0), (0, y0 + .02, 0), wide(-low) + .15, *m.foundation, n)
    if p.hatch == "dome":                                                   # a clear cap to look at the sky
        r = min(.7, R * .3); k.lathe([(r * 1.1, 0), (r * 1.1, .12), (r, .13)], *m.frame, (20, 10, 6)[d], (0, mid + H - .5 * r * r / R * p.squash - .05, 0)); k.lathe([(r * np.cos(t), r * .75 * np.sin(t)) for t in np.linspace(0, np.pi / 2, (7, 4, 3)[d])], "glass", (.22, .28, .32), .1, (20, 10, 6)[d], (0, mid + H + .06, 0))
    elif p.hatch == "vent":
        k.cylinder((0, mid + H - .1, 0), (0, mid + H + .35, 0), .09, *m.leg, (10, 6, 4)[d]); k.lathe([(.18, 0), (.18, .05), (0, .14)], *m.leg, (12, 6, 4)[d], (0, mid + H + .36, 0))
    if p.drifts:
        q = R + .5 + .4 * p.legs; drift(k, [(q * .5, 0, q * .9), (q, 0, q * .3), (q * 1.05, 0, -q * .4)], 1.3 + .4 * p.legs, p.drifts, "lee")
