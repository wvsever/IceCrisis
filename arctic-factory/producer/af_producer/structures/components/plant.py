"""Heavy parts of plants on land: slabs, silos, chimneys, conveyors, coolers, transformers, switchyard gantries, stockpiles.

Like the process equipment they stand on the level of their place, and foundations go down into the ground from there.
"""
import numpy as np
from ..design import Choice, Colour, Finish, Flag, Group, List, Material, Number, Point, Settings, Text, Whole, component
from ..harbour import CONC, GLYPHS, _letters, _lod, _wave
from ..platforms import DARK, GALV, GRATE, GREY, LIGHT, RED, S, SAFE, bars, boxes, door, ladder, lattice, louvre, quads, rail, rect, run, stairs

LABEL = "^[" + "".join(GLYPHS).replace("!", "") + "]{0,12}$"    # what _letters can paint
CERAMIC = ("moulded", (.30, .15, .09), .2)


@component("slab", size=Point(size=2), top=Number(0, 3, .15), finish=Material("concrete"), kerb=Flag(False))
def slab(k, c, materials):
    """Foundation slab of `size` x, z whose top is `top` above its place; 3 m deep for uneven ground."""
    (w, l), t = c.size, c.top; edge = tuple(min(1, x * 1.05) for x in c.finish.tint)
    k.box((0, (t - 3) / 2, 0), (w, t + 3, l), *c.finish)
    if c.kerb and k.detail < 2:                                 # holds back what leaks
        for s in (-1, 1):
            k.box((0, t + .1, s * (l / 2 - .1)), (w, .2, .2), c.finish.surface, edge, c.finish.wear, skip="-y")
            k.box((s * (w / 2 - .1), t + .1, 0), (.2, .2, l - .4), c.finish.surface, edge, c.finish.wear, skip="-y-z+z")


def _ringed(k, R, y0, y1, finish, every=1.2):
    """Flanges or bolted joints round a shell. Close views only."""
    bars(k, [((0, y, 0), (0, y + .07, 0)) for y in np.arange(y0 + every, y1 - .3, every)], 2 * R + .07, finish, 28, caps=True, to=0)


BANDS = List(Group(low=Number(0, 1, unit="share of the height"), high=Number(0, 1, unit="share of the height"), finish=Material()), most=8, default=())


def banded(k, bands, radius, y0, y1, n):
    """Painted bands round an upright shell between y0 and y1; `radius` is a number, or the radius at a height."""
    at = radius if callable(radius) else lambda y: radius
    for b in bands:
        lo, hi = y0 + (y1 - y0) * b.low, y0 + (y1 - y0) * b.high
        if hi > lo:
            k.lathe([(at(lo) + .018, lo), (at(hi) + .018, hi)], *b.finish, n)


@component("silo", radius=Number(.8, 8, 2), height=Number(4, 40, 14), foot=Choice("skirt", "legs", default="skirt"), clear=Number(1.5, 9, 4, "metres under the shell, on legs"),
           roof=Number(.1, 6, .7), cap=Choice("cone", "dome", "flat", default="cone"), finish=Material("silo"), cover=Material(None), band=Material(None), bands=BANDS, ribs=Whole(0, 48, 0), legs=Whole(4, 10, 6),
           filter=Flag(True), climb=Flag(True), label=Text("", LABEL))
def silo(k, c, materials):
    """Steel silo, `height` to its eaves. On legs it ends in a hopper, `clear` above the ground at its rim. The ladder is at +Z."""
    d, R, H = k.detail, c.radius, c.height; m = c.finish; n = _lod(k, int(min(64, max(24, 14 * R))), 14, 8); lo = .25
    k.cylinder((0, -3, 0), (0, .25, 0), R + .35, "concrete", CONC, .3, n)
    if c.foot == "legs":
        lo = c.clear; tip = max(.9, lo - R * 1.25)
        k.lathe([(0, tip), (.28, tip), (R, lo), (R, H)], *m, n, crease=30)
        a = np.arange(c.legs) * 2 * np.pi / c.legs + np.pi / 6; r = R * .96
        feet = [(r * np.cos(t), .25, r * np.sin(t)) for t in a]; heads = [(x, lo + .5, z) for x, _, z in feet]
        bars(k, list(zip(feet, heads)), .3, S(GREY, .3), 4); j = [(i + 1) % c.legs for i in range(c.legs)]
        bars(k, [(feet[i], (heads[q][0], lo - .2, heads[q][2])) for i, q in enumerate(j)], .11, S(GREY, .3), 4, to=1)
        bars(k, [((heads[i][0], lo - .15, heads[i][2]), (heads[q][0], lo - .15, heads[q][2])) for i, q in enumerate(j)], .2, S(GREY, .3), 4, .28, to=1)
        bars(k, [((0, tip - .35, 0), (0, tip + .05, 0))], .7, S(DARK), 14, caps=True, to=1); boxes(k, [(.55, tip - .1, 0, .6, .35, .4)], SAFE, to=0)
    else:
        k.lathe([(R, lo), (R, H)], *m, n)
        with k.at((0, .25, -R), 180):
            door(k, 0, 0, S(GREY, .3))
    cap = {"cone": [(R * .18, H + c.roof), (0, H + c.roof)], "flat": [(0, H + .12)], "dome": [(R * np.cos(t), H + .02 + c.roof * np.sin(t)) for t in np.linspace(0, np.pi / 2, _lod(k, 8, 5, 3))[1:-1]] + [(0, H + .02 + c.roof)]}[c.cap]
    k.lathe([(R + .06, H - .08), (R + .06, H + .02), *cap], *(c.cover or m), n); banded(k, c.bands, R, lo, H, n)
    if c.ribs:                                                 # stiffeners up the shell
        t = np.arange(c.ribs) * 2 * np.pi / c.ribs + .03; bars(k, [((R * np.cos(q), lo, R * np.sin(q)), (R * np.cos(q), H - .1, R * np.sin(q))) for q in t], .1, m, 4, .1, to=1)
    _ringed(k, R, lo, H, m)
    if c.band:
        k.lathe([(R + .02, H * .78), (R + .02, H * .78 + min(1.4, H * .09))], *c.band, n)
    if d < 2:
        rim = [((R - .08) * np.cos(t), H + .04, (R - .08) * np.sin(t)) for t in np.linspace(.5 * np.pi + .45 / R, 2.5 * np.pi - .45 / R, _lod(k, 18, 9))]; rail(k, rim, toe=False)
    if c.climb:
        with k.at((0, lo if c.foot == "skirt" else .25, R)):
            ladder(k, H - (lo if c.foot == "skirt" else .25))
    if c.filter:                                               # dust filter and the pipe that fills it from a truck
        top = H + c.roof * .5
        boxes(k, [(R * .3, top + .8, -R * .2, 1.1, 1.7, 1.1)], S(LIGHT)); boxes(k, [(R * .3, top + 1.72, -R * .2, 1.3, .1, 1.3)], S(GREY), to=0)
        t = np.radians(35); x, z = (R + .16) * np.cos(t), (R + .16) * np.sin(t)
        run(k, [(x + .35, 1.1, z + .2), (x, 1.1, z), (x, H + .55, z), (x * .4, H + .55 + c.roof * .6, z * .4)], .09, GALV, c.id + "fill", 0)
    if d == 0 and c.label:
        h = min(1.1, R * .5); width = (len(c.label) * 2.9 - .9) * h / 4
        with k.at((0, H * .6, -R), 180):                       # letter by letter round the shell
            for i, ch in enumerate(c.label):
                x = -width / 2 + i * 2.9 * h / 4 + h / 4; turn = np.degrees(x / R)
                with k.at((R * np.sin(np.radians(turn)), 0, R * np.cos(np.radians(turn)) - R), turn):
                    _letters(k, ch, -h / 4, 0, h, (.14, .17, .20), z=.05 if c.ribs == 0 else .09)


@component("chimney", height=Number(6, 150, 30), radius=Number(.2, 6, 1.0), top=Number(.15, 5, None, "metres; radius at the top"), finish=Material("chimney"),
           form=Choice("round", "square", default="round"), flues=Whole(1, 4, 1), bands=Flag(False), colours=Colour("red"), second=Colour((.84, .84, .82)), stripes=Whole(2, 24, 5), share=Number(.05, 1, .33, "share of the height that is striped, from the top"), climb=Flag(True), lights=Flag(True))
def chimney(k, c, materials):
    """Free-standing stack on a plinth, with a gallery below its mouth; `bands` are the warning bands of its upper third."""
    d, R, H = k.detail, c.radius, c.height; r1 = min(c.top or R * .8, R); n = _lod(k, int(min(48, max(16, 18 * R))), 12, 7); rad = lambda y: R + (r1 - R) * y / H
    square = c.form == "square"; low = round(1 - c.share, 9); steady = k.lathe
    def turned(profile, surface, tint, wear, sides=n, **more):   # a square stack is one of four sides, as wide as the round one
        steady([(r * 2 ** .5, y) for r, y in profile] if square else profile, surface, tint, wear, 4 if square else sides, **({"turn": 45.0} if square else {}), **more)
    side = max(1.8, R * 2.9); k.box((0, -1.2, 0), (side, 3.6, side), "concrete", CONC, .3)
    lip = min(.25, r1 * .25); steel = c.finish.surface != "brick" and c.finish.surface != "concrete"
    cuts = np.linspace(.6, H * low, _lod(k, max(2, int(H / 6)), 3, 2)) if c.bands else np.linspace(.6, H, _lod(k, max(2, int(H / 5)), 3, 2))
    turned([(rad(y), y) for y in cuts] + ([] if c.bands else [(r1 - lip, H), (r1 - lip, H - 2 * r1), (0, H - 2 * r1)]), *c.finish, n)
    if c.bands:
        ys = np.linspace(H * low, H, c.stripes + 1)
        for i, (a, b) in enumerate(zip(ys, ys[1:])):
            turned([(rad(a), a), (rad(b), b)] + ([(r1 - lip, H), (r1 - lip, H - 2 * r1), (0, H - 2 * r1)] if i == c.stripes - 1 else []), c.finish.surface, c.colours if i % 2 == 0 else c.second, .28, n)
    turned([(rad(H), H - .35), (r1 + .09, H - .3), (r1 + .09, H - .02), (r1, H)], "painted-steel", DARK, .4, n)
    if c.flues > 1:                                            # inner pipes that stand out of the mouth
        t = np.arange(c.flues) * 2 * np.pi / c.flues + .4; q = r1 * (.42 if c.flues == 2 else .38)
        for a in t:
            k.lathe([(q, H - .5), (q, H + 1.6 * r1), (q * .85, H + 1.6 * r1), (q * .85, H + r1), (0, H + r1)], *S(GREY, .35), _lod(k, 16, 8, 5), (r1 * .5 * np.cos(a), 0, r1 * .5 * np.sin(a)))
    if steel and not square:
        k.lathe([(R, .6), (R + .22, .6), (R + .22, .7), (R, .7)], *c.finish, n)
        bars(k, [((0, y, 0), (0, y + .08, 0)) for y in np.arange(6, H - 3, 6)], 2 * rad(H / 2) + .22, S(GREY, .3), 24, caps=True, to=0)
    y = H - max(2.5, .07 * H); out = rad(y) + .95
    if d < 2:
        m = 4 if square else _lod(k, 16, 8); out *= 2 ** .5 if square else 1; k.lathe([(rad(y) - .05, y - .08), (out, y - .08), (out, y), (rad(y) - .05, y)], *GRATE, sides=m, turn=45.0 if square else 0.0)
        t = np.arange(m) * 2 * np.pi / m + (np.pi / 4 if square else 0); rail(k, [((out - .05) * np.cos(q), y, (out - .05) * np.sin(q)) for q in t], closed=True)
        if c.lights:
            bars(k, [((s * (out - .1), y + 1.1, 0), (s * (out - .1), y + 1.5, 0)) for s in (-1, 1)], .28, ("glass", (.75, .06, .04), .9), 10, caps=True)
    if c.climb:
        lean = np.degrees(np.arctan2(R - r1, H))
        with k.at((0, .6, rad(.6)), 0, -lean):
            ladder(k, y - .6)
    with k.at((0, .6, -R - .02), 180):
        door(k, 0, 0, S(DARK), .8, 1.2, light=False)


@component("sphere-tank", radius=Number(1.5, 12, 5), clear=Number(.5, 6, 1.6, "metres under the sphere"), legs=Whole(5, 16, 8), finish=Material("silo"), steel=Material("steel"), bands=BANDS, equator=Material(None), crown=Flag(True), stair=Flag(True), label=Text("", LABEL), detailed=Flag(False))
def sphere_tank(k, c, materials):
    """Gas sphere on legs that meet it at its equator, with a stair to the platform on its crown. `bands` count from its foot to its crown."""
    R, d = c.radius, k.detail; y = c.clear + R; n = _lod(k, int(min(64, max(28, 9 * R))), 18, 10); arc = lambda a, b, m, out=0: [((R + out) * np.cos(t), y + (R + out) * np.sin(t)) for t in np.linspace(a, b, m)]
    whole = arc(-np.pi / 2, np.pi / 2, _lod(k, 24, 10, 7)); whole[0], whole[-1] = (0, whole[0][1]), (0, whole[-1][1]); k.lathe(whole, *c.finish, n, crease=60)
    for b in (*c.bands, *([Settings(dict(low=.44, high=.56, finish=c.equator))] if c.equator else ())):
        lo, hi = (float(np.arcsin(np.clip(2 * q - 1, -.995, .995))) for q in (b.low, b.high))
        if hi > lo:
            k.lathe(arc(lo, hi, _lod(k, 8, 4, 3), (.02, .03, .07)[d]), *b.finish, n, crease=60)
    t = np.arange(c.legs) * 2 * np.pi / c.legs + np.pi / c.legs; r = R * .99; feet = [np.array([r * np.cos(q), .1, r * np.sin(q)]) for q in t]; w = max(.28, R * .09)
    for f in feet:
        k.box((f[0], -1.2, f[2]), (w * 2.6, 3.0, w * 2.6), "concrete", CONC, .3)
    bars(k, [(f, f + (0, y - .1 + R * .1, 0)) for f in feet], w, c.steel, 12, caps=True)
    bars(k, [(feet[i] + (0, h0, 0), feet[(i + 1) % c.legs] + (0, h1, 0)) for i in range(c.legs) for h0, h1 in ((.5, y * .82), (y * .82, .5))], .07, c.steel, 4, to=1)
    if c.detailed and d < 2:
        # The column bears through a steel base plate into the existing concrete pedestal.
        # Keep the fittings within the existing pedestal footprint and tank envelope.
        plates = [(f[0], .33, f[2], 2.0 * w, .06, 2.0 * w) for f in feet]
        boxes(k, plates, GALV, to=1)
        bars(k, [((f[0], y - .35 * w, f[2]), (f[0], y + .20 * w, f[2]))
                 for f in feet], 1.18 * w, c.steel, 12, caps=True, to=1)
        # Connection plates at the ends of the existing diagonal braces.
        for f in feet:
            radial = np.array([f[0], 0, f[2]]) / r
            tangent = np.array([-radial[2], 0, radial[0]])
            for height in (.6, .1 + y * .82):
                centre = np.array([f[0], height, f[2]])
                bars(k, [(centre - tangent * .65 * w, centre + tangent * .65 * w)],
                     .22 * w, c.steel, 4, .58 * w, to=1)
            if d == 0:
                # Small exposed anchor nuts and stiffeners; no extra foundation mass.
                bolts = [(f[0] + sx * .72 * w, f[2] + sz * .72 * w)
                         for sx in (-1, 1) for sz in (-1, 1)]
                bars(k, [((x, .36, z), (x, .36 + .12 * w, z)) for x, z in bolts],
                     .17 * w, GALV, 6, caps=True, to=0)
                for direction in (radial, -radial, tangent, -tangent):
                    foot = np.array([f[0], .36, f[2]]) + direction * .85 * w
                    head = np.array([f[0], .36 + .85 * w, f[2]]) + direction * .44 * w
                    bars(k, [(foot, head)], .14 * w, c.steel, 4, to=0)
    if c.crown:
        e = max(.9, R * .24); top = y + R + .12; k.box((0, top, 0), (2 * e, .08, 2 * e), *GRATE); rail(k, [(-e, top, -e), (e, top, -e), (e, top, e), (-e, top, e)], closed=True); bars(k, [((0, top - .5, 0), (0, top + .9, 0))], .5, GALV, 12, caps=True, to=1)
    if c.stair:                                                # winds from the ground over the shoulder to the crown
        m = _lod(k, 42, 14, 7); q = np.linspace(0, 1, m + 1); h = .2 + (y + R) * q; out = np.where(h < y, R + .55, np.sqrt(np.maximum((R + .55) ** 2 - np.maximum(h - y, 0) ** 2, (max(.9, R * .24)) ** 2))); a = np.pi * (-.1 + 1.25 * q)
        p = [np.array([o * np.cos(x), z, o * np.sin(x)]) for o, x, z in zip(out, a, h)]; bars(k, list(zip(p, p[1:])), .75, GRATE, 4, .1, keep=True)
        if d < 2:
            bars(k, [(a_ + (0, 1.05, 0), b_ + (0, 1.05, 0)) for a_, b_ in zip(p, p[1:])], .06, SAFE, 4); bars(k, [(a_, a_ + (0, 1.05, 0)) for a_ in p[::2]], .05, SAFE, 3, to=0)
    if d == 0 and c.label:
        h = min(1.6, R * .32); width = (len(c.label) * 2.9 - .9) * h / 4
        for i, ch in enumerate(c.label):
            turn = np.degrees((-width / 2 + i * 2.9 * h / 4 + h / 4) / R)
            with k.at((0, y - h / 2, 0), 180 + turn), k.at((0, 0, R + .12)):
                _letters(k, ch, -h / 4, 0, h, (.14, .17, .20), z=.0)


@component("conveyor", to=Point(), width=Number(.8, 4, 1.8), enclosed=Flag(True), finish=Material("conveyor"), trestle=Number(4, 30, 11, "metres between trestles"))
def conveyor(k, c, materials):
    """Belt in a lattice gallery from its place to `to`, on trestles that reach the ground below its place."""
    a, b = np.zeros(3), np.array(c.to); way = b - a; L = float(np.linalg.norm(way)); flat = float(np.hypot(way[0], way[2])); d = k.detail; w, h = c.width, c.width * 1.15; steel = S(GREY, .3)
    yaw, climb = float(np.degrees(np.arctan2(way[0], way[2]))), float(np.degrees(np.arctan2(way[1], flat)))
    with k.at((0, 0, 0), yaw, -climb):                          # along its local +Z
        lattice(k, (0, 0, 0), (0, 0, L), (w, h), (w, h), max(2, round(L / 1.9)), .13, .075, steel, cross=False, coarse=(2, 4))
        if c.enclosed:
            s, t, e = c.finish; z = .35
            k.panel((-w / 2 - .1, -h * .42, 0), (-w / 2 - .1, -h * .42, L), (-w / 2 - .1, h * .42, 0), s, t, e); k.panel((w / 2 + .1, -h * .42, L), (w / 2 + .1, -h * .42, 0), (w / 2 + .1, h * .42, L), s, t, e)
            k.prism([(-w / 2 - .2, h * .42), (w / 2 + .2, h * .42), (w / 2 + .2, h * .47), (0, h * .47 + z), (-w / 2 - .2, h * .47)], 0, L, s, t, e)
            k.panel((-w / 2, -h * .43, 0), (w / 2, -h * .43, 0), (-w / 2, -h * .43, L), *steel)
            quads(k, [((sx, -h * .05, z1), (sx, -h * .05, z0), (sx, h * .25, z0), (sx, h * .25, z1)) if sx > 0 else ((sx, -h * .05, z0), (sx, -h * .05, z1), (sx, h * .25, z1), (sx, h * .25, z0))
                      for z0 in np.arange(1.5, L - 2, 4.5) for z1 in (z0 + 1.2,) for sx in (-w / 2 - .13, w / 2 + .13)], ("glass", (.10, .14, .17), .35), to=1)
        else:
            boxes(k, [(0, -h * .2, z + .5, w * .62, .05, 1.0) for z in np.arange(0, L - .9, 1.0)] if d == 0 else [(0, -h * .2, L / 2, w * .62, .05, L)], ("moulded", (.05, .05, .055), .3))
            bars(k, [((-w * .38, -h * .2 - .12, z), (w * .38, -h * .2 - .12, z)) for z in np.arange(.4, L, 1.2)], .12, GALV, 8, to=0)
            boxes(k, [(-w / 2 - .45, -h * .5, L / 2, .8, .05, L)], GRATE, to=1); rail(k, [(-w / 2 - .82, -h * .5, 0), (-w / 2 - .82, -h * .5, L)], toe=False)
        k.box((0, 0, L - .5), (w * 1.35, h * 1.35, 1.5), *S(LIGHT)); k.box((0, -.1, .4), (w * 1.2, h * 1.1, 1.1), *S(LIGHT))      # head and tail
    u = np.array([way[0], 0, way[2]]) / max(flat, 1e-6); side = np.array([u[2], 0, -u[0]])
    for i in range(1, max(1, int(flat / c.trestle)) + 1):
        q = way * min(1, i * c.trestle / flat) if i * c.trestle < flat - 2 else None
        if q is None or q[1] < 1.5:
            continue
        top = q - (0, h / 2, 0); feet = [np.array([q[0], -1.5, q[2]]) + side * s * (w * .5 + q[1] * .10) for s in (-1, 1)]; heads = [top + side * s * w * .5 for s in (-1, 1)]
        bars(k, list(zip(feet, heads)), .24, steel, 4, cut=3); m = max(1, int(q[1] / 3.5)); at = lambda s, t: feet[s] + (heads[s] - feet[s]) * t
        ts = np.linspace(1.5 / (q[1] + 1.5), 1, m + 1)
        bars(k, [(at(0, t), at(1, t)) for t in ts] + [(at(j % 2, a_), at(1 - j % 2, b_)) for j, (a_, b_) in enumerate(zip(ts, ts[1:]))], .12, steel, 4, to=1)
        for f in feet:
            k.box((f[0], -1.3, f[2]), (.9, 3.1, .9), "concrete", CONC, .3)


@component("dry-cooler", length=Number(2, 30, 8), width=Number(1.5, 5, 2.4), finish=Material("steel"))
def dry_cooler(k, c, materials):
    """Fans that draw air up through finned coils; on legs, along X."""
    L, W = c.length, c.width; n = max(1, round(L / (W * .95))); xs = [(i + .5) * L / n - L / 2 for i in range(n)]
    k.box((0, 1.75, 0), (L, 1.1, W), *c.finish); boxes(k, [(x, .6, s * (W / 2 - .15), .14, 1.2, .14) for x in np.linspace(-L / 2 + .2, L / 2 - .2, n + 1) for s in (-1, 1)], S(GREY))
    for s, yaw in ((-1, 180), (1, 0)):
        with k.at((0, 0, s * W / 2), yaw):
            quads(k, [rect(x - L / n / 2 + .12, 1.3, x + L / n / 2 - .12, 2.2, .02) for x in xs], GALV, to=1)
            bars(k, [((u, 1.3, .03), (u, 2.2, .03)) for x in xs for u in np.arange(x - L / n / 2 + .2, x + L / n / 2 - .12, .12)], .02, S(DARK), 3, to=0)
    bars(k, [((x, 2.25, 0), (x, 2.62, 0)) for x in xs], W * .78, S(DARK), 24, caps=True)
    bars(k, [((x, 2.62, 0), (x, 2.64, 0)) for x in xs], W * .80, GALV, 24, caps=True, to=0)
    bars(k, [((x - W * .36, 2.66, 0), (x + W * .36, 2.66, 0)) for x in xs] + [((x, 2.66, -W * .36), (x, 2.66, W * .36)) for x in xs], .05, S(DARK), 4, to=0)
    run(k, [(-L / 2 - .2, 1.5, W * .2), (-L / 2 - .5, 1.5, W * .2), (-L / 2 - .5, -.8, W * .2)], .11, GALV, c.id + "a", 0)
    run(k, [(-L / 2 - .2, 2.0, -W * .2), (-L / 2 - .5, 2.0, -W * .2), (-L / 2 - .5, -.8, -W * .2)], .11, GALV, c.id + "b", 0)


@component("transformer", scale=Number(.5, 2, 1, "times"), finish=Material("steel"), walls=Flag(True))
def transformer(k, c, materials):
    """Oil-filled power transformer on rails in its pit, high-voltage bushings on top; fire walls left and right."""
    m, d = c.finish, k.detail; dark = S(DARK)
    with k.at(scale=c.scale):
        k.box((0, -1.35, 0), (6.4, 3.3, 5.0), "concrete", CONC, .3)
        boxes(k, [(0, .36, s * .8, 4.4, .16, .12) for s in (-1, 1)], dark, to=1)
        k.box((0, 1.95, 0), (3.5, 2.9, 1.7), *m); boxes(k, [(0, 3.42, 0, 3.7, .12, 1.9), (0, .55, 0, 3.7, .14, 1.9)], m)
        bars(k, [((x, .6, s * .87), (x, 3.4, s * .87)) for x in np.arange(-1.5, 1.6, .6) for s in (-1, 1)], .1, m, 4, to=0)
        for s in (-1, 1):                                       # radiators at both ends
            boxes(k, [(s * 2.05, 2.0, z, .7, 2.3, .07) for z in np.arange(-.85, .9, _lod(k, .17, .42, 1.7))] if d < 2 else [(s * 2.05, 2.0, 0, .7, 2.3, 1.8)], m)
            bars(k, [((s * 2.05, y, -.95), (s * 2.05, y, .95)) for y in (.95, 3.05)], .16, m, 8, to=1)
        bars(k, [((-1.3, 4.5, .7), (1.3, 4.5, .7))], .75, m, 16, caps=True); bars(k, [((x, 3.4, .7), (x, 4.2, .7)) for x in (-.8, .8)], .12, m, 6, to=1)
        for x in (-1.1, 0, 1.1):
            _bushing(k, (x, 3.45, -.45), 1.5, .17, 12)
        for x in (-.9, -.5, -.1, .3):
            _bushing(k, (x, 3.45, .1), .5, .09, 6)
        boxes(k, [(1.0, 1.6, -1.05, .8, 1.3, .4)], S(LIGHT)); run(k, [(1.0, .95, -1.05), (1.0, .2, -1.05), (1.0, .2, -2.2), (1.0, -.5, -2.2)], .06, GALV, c.id, 0)
        if c.walls:
            for s in (-1, 1):
                k.box((s * 3.35, 1.2, 0), (.3, 8.0, 5.4), "concrete", CONC, .32)


def _bushing(k, foot, height, radius, sheds):
    """Ribbed ceramic insulator, upright, with a metal cap."""
    x, y, z = foot; r = radius; n = _lod(k, 12, 6, 4)
    if k.detail:
        k.lathe([(r, 0), (r * .8, height), (0, height)], *CERAMIC, n, foot)
    else:
        step = height / sheds; k.lathe([p for i in range(sheds) for p in ((r * .55, i * step), (r * (1 - .25 * i / sheds), i * step + step * .25), (r * .55, i * step + step * .6))] + [(r * .5, height), (0, height)],
                                       *CERAMIC, n, foot, crease=50)
    bars(k, [((x, y + height, z), (x, y + height + .22, z))], radius * .7, GALV, 8, caps=True, to=1)


@component("switch-gantry", width=Number(4, 20, 9), height=Number(5, 20, 8.5), to=Point(None), finish=Material("galvanised"))
def switch_gantry(k, c, materials):
    """Portal of a switchyard with three strings of insulators; `to` is where its lines go, measured from its place."""
    w, h, m = c.width, c.height, c.finish
    for s in (-1, 1):
        k.box((s * w / 2, -1.2, 0), (1.3, 3.0, 1.3), "concrete", CONC, .3); lattice(k, (s * w / 2, .3, 0), (s * w / 2, h, 0), .85, .5, max(4, round(h / .9)), .09, .045, m, cross=False, coarse=(1, 2))
        bars(k, [((s * w / 2, h, 0), (s * w / 2, h + 1.8, 0))], .06, m, 4, to=1)
    lattice(k, (-w / 2, h - .3, 0), (w / 2, h - .3, 0), .6, .6, max(4, round(w / .8)), .08, .04, m, cross=False, coarse=(1, 2))
    for x in (-w / 3.2, 0, w / 3.2):
        foot = np.array([x, h - .75, 0]); end = foot - (0, 1.5, 0)
        if k.detail == 0:
            bars(k, [(foot - (0, q, 0), foot - (0, q + .05, 0)) for q in np.arange(.15, 1.35, .13)], .27, CERAMIC, 10, caps=True)
        bars(k, [(foot, end)], .07, GALV if k.detail == 0 else CERAMIC, 4, to=1)
        if c.to is not None:
            k.rope(end, np.array(c.to) + (x * .45, 0, 0), .04 * float(np.linalg.norm(c.to)), .018, "metal", (.45, .46, .46), .3)


@component("stockpile", radius=Number(1.5, 30, 6), height=Number(.8, 18, 3.6), long=Number(0, 80, 0, "metres; of its ridge, along X"), snow=Number(0, 1, .3, "share of the snow that stays on it while it is worked"), finish=Material("bulk"))
def stockpile(k, c, materials):
    """Heap of bulk material at its angle of repose, rough with lumps and rills."""
    rings, sides = _lod(k, (22, 72), (9, 28), (4, 12)); q = np.linspace(0, 1, rings) ** .8; t = -np.arange(sides) * 2 * np.pi / sides
    x = q[:, None] * np.cos(t) * c.radius; z = q[:, None] * np.sin(t) * c.radius; x = x + np.clip(np.cos(t) * 3, -1, 1) * c.long / 2    # the innermost ring is the ridge
    p = np.stack([x, 0 * x, z], -1); bump = _wave(k, p, c.id, c.radius * .5); fine = _wave(k, p, c.id + "f", 1.1)
    y = c.height * (1 - q[:, None]) * (1 + .10 * bump) + .05 * c.height ** .5 * fine * (q[:, None] > .02) - .35 * (q[:, None] >= .999) - 1.2 * (q[:, None] >= .999)
    p[..., 1] = y; p[0, :, 1] = c.height * .97
    with k.using(snow=c.snow):
        k.grid(p[::-1], *c.finish, crease=70, close=True)


@component("steel-platform", size=Point(size=2), height=Number(1, 20, 3), bay=Number(2, 8, 4), stair=Flag(True), finish=Material("steel"))
def steel_platform(k, c, materials):
    """Grating deck on braced columns with rails round it, and a flight of stairs at its left (-X) end."""
    (w, l), h, m = c.size, c.height, c.finish; nx, nz = max(1, round(w / c.bay)), max(1, round(l / c.bay)); xs, zs = np.linspace(-w / 2 + .15, w / 2 - .15, nx + 1), np.linspace(-l / 2 + .15, l / 2 - .15, nz + 1)
    bars(k, [((x, -1, z), (x, h - .1, z)) for x in xs for z in zs], .22, m, 4); boxes(k, [(x, -1.0, z, .7, 2.4, .7) for x in xs for z in zs], ("concrete", CONC, .3), to=1)
    bars(k, [((xs[0], h - .2, z), (xs[-1], h - .2, z)) for z in zs] + [((x, h - .2, zs[0]), (x, h - .2, zs[-1])) for x in xs], .16, m, 4, .28)
    boxes(k, [(0, h - .03, 0, w, .06, l)], GRATE)
    bars(k, [((xs[i], .2, z), (xs[i + 1], h - .4, z)) for z in (zs[0], zs[-1]) for i in range(0, nx, 2)] + [((xs[i + 1], .2, z), (xs[i], h - .4, z)) for z in (zs[0], zs[-1]) for i in range(0, nx, 2)], .08, m, 3, to=1)
    a, b, e = w / 2 - .05, l / 2 - .05, min(.9, l / 2)
    rail(k, [(-a, h, -b), (a, h, -b), (a, h, b), (-a, h, b), (-a, h, -b + e + .1)] if c.stair else [(-a, h, -b), (a, h, -b), (a, h, b), (-a, h, b)], closed=not c.stair)
    if c.stair:
        stairs(k, (-w / 2 - h * 1.15, 0, -b + e / 2), (-w / 2, h, -b + e / 2), e - .1)


EVERYTHING = ("slab", "silo", "sphere-tank", "chimney", "conveyor", "dry-cooler", "transformer", "switch-gantry", "stockpile", "steel-platform")
MATERIALS = dict(steel=Finish("painted-steel", GREY, .25), silo=Finish("painted-steel", (.74, .75, .73), .22), chimney=Finish("concrete", (.72, .71, .68), .3),
                 conveyor=Finish("corrugated", (.58, .60, .60), .18), concrete=Finish("concrete", CONC, .3), galvanised=Finish(*GALV), bulk=Finish("asphalt", (.9, .88, .84), .4),
                 cabin=Finish("corrugated", (.42, .48, .47), .25))
