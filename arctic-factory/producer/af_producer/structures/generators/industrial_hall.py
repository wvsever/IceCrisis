"""Steel-framed industrial hall: clad walls on a concrete plinth, a pitched, single-pitch or flat roof, and what is let into them.

The ridge runs along X, the front faces -Z. Openings and fittings are components with host `front`, `back`, `left` or `right` and a place
(x from the middle of that wall, to the right seen from outside, y above the floor), or host `roof` and a place in plan, (x, 0, z).
"""
import numpy as np
from ..components import enclosures, plant, process, winter  # noqa: F401  they register their components
from ..design import Choice, Colour, Finish, Flag, Group, Material, Number, Settings, Text, Whole, component_type, generator
from ..harbour import BLACK, CONC, GALV, GLYPHS, _drift, _letters, _lod
from ..platforms import DARK, GREY, LIGHT, S, bars, boxes, door, drift, louvre, quads, rail, rect, wall

WALLS = {"front": "-z", "back": "+z", "left": "-x", "right": "+x"}
OPENINGS = ("roller-door", "window-band", "service-door")
GLASS = (.10, .14, .17)


def _size(c):
    return (c.width, c.height)


def _rise(p):
    """Height of the roof over the eaves at its highest line."""
    return 0 if p.roof.type == "flat" else np.tan(np.radians(p.roof.pitch)) * p.width / (2 if p.roof.type == "gable" else 1)


def _roof_height(p, z):
    """Top of the roof over the floor at a place in plan."""
    t = np.tan(np.radians(p.roof.pitch)); w = p.width / 2
    return p.eaves + .22 + (0 if p.roof.type == "flat" else t * (w - abs(z)) if p.roof.type == "gable" else t * (z + w))


# ---- what is let into the walls: drawn with the wall plane at z = 0 and its own foot at the origin --------------------
def _reveal(k, w, h, deep, finish, sill=True):
    """The four sides of an opening from the wall plane inwards."""
    a = w / 2
    quads(k, [((-a, 0, 0), (-a, 0, -deep), (-a, h, -deep), (-a, h, 0)), ((a, 0, -deep), (a, 0, 0), (a, h, 0), (a, h, -deep)), ((-a, h, -deep), (a, h, -deep), (a, h, 0), (-a, h, 0))]
          + ([((-a, 0, 0), (a, 0, 0), (a, 0, -deep), (-a, 0, -deep))] if sill else []), finish)


def _roller_door(k, c, materials):
    w, h, d = c.width, c.height, k.detail; a = w / 2; steel = S(DARK, .3); shut = h * (1 - c.open)
    if d < 2:
        _reveal(k, w, h, .18, steel)
    y0 = h - shut
    if shut > .05:                                             # slats: the folds of the sheet lie level
        k.panel((-a, y0, -.16 if d < 2 else .01), (a, y0, -.16 if d < 2 else .01), (-a, h, -.16 if d < 2 else .01), "corrugated", *c.finish[1:], along=(0, 1, 0))
        boxes(k, [(0, y0 + .08, -.13, w - .04, .16, .08)], steel, to=1)
        if d == 0:
            boxes(k, [(x, y0 + .08, -.08, .5, .13, .03) for x in np.linspace(-a + .5, a - .5, max(2, int(w)))], ("moulded", (.72, .55, .08), .3))
            if c.windows:
                n = max(2, int(w / 1.1)); quads(k, [rect(x - .3, y0 + 1.5, x + .3, y0 + 1.85, -.145) for x in np.linspace(-a + .7, a - .7, n)], ("glass", GLASS, .5))
    if c.open > 0 and d < 2:                                   # a dim hall behind it
        deep = 5.0; dim = ("painted-steel", (.10, .10, .10), .4)
        quads(k, [((-a, 0, -.16), (-a, 0, -deep), (-a, h, -deep), (-a, h, -.16)), ((a, 0, -deep), (a, 0, -.16), (a, h, -.16), (a, h, -deep)), ((-a, h, -deep), (a, h, -deep), (a, h, -.16), (-a, h, -.16)),
                  ((-a, 0, -deep), (a, 0, -deep), (a, h, -deep), (-a, h, -deep))], dim)
        quads(k, [((-a, .01, -.16), (a, .01, -.16), (a, .01, -deep), (-a, .01, -deep))], ("concrete", (.34, .33, .31), .5))
    boxes(k, [(s * (a + .09), h / 2, .05, .18, h, .14) for s in (-1, 1)] + [(0, h + .17, .11, w + .36, .34, .26)], S(c.trim), to=1)
    if d == 0:
        bars(k, [((s * (a + .55), -.6, .75), (s * (a + .55), 1.05, .75)) for s in (-1, 1)], .17, S((.74, .55, .08), .4), 12, caps=True)        # crash posts
        boxes(k, [(a + .42, 1.35, .05, .2, .32, .1)], S(LIGHT)); boxes(k, [(0, h + .52, .16, .42, .16, .2)], ("glass", (.8, .78, .7), .8))


def _window_band(k, c, materials):
    w, h, d = c.width, c.height, k.detail; a = w / 2; frame = S(c.trim, .2)
    if d == 2:
        return quads(k, [rect(-a, 0, a, h, .01)], ("glass", GLASS, .1))
    _reveal(k, w, h, .14, frame); n = max(1, round(w / c.pane)); xs = np.linspace(-a, a, n + 1)
    quads(k, [rect(x0, 0, x1, h, -.12) for x0, x1 in zip(xs, xs[1:])], ("glass", GLASS, c.lit))
    boxes(k, [(x, h / 2, -.09, .07, h, .09) for x in xs] + [(0, y, -.09, w, .07, .09) for y in (.035, h - .035)], frame, to=1)
    if h > 1.5:
        boxes(k, [(0, h * .68, -.09, w, .05, .08)], frame, to=0)
    boxes(k, [(0, -.03, .05, w + .16, .05, .14), (0, h + .04, .03, w + .16, .07, .1)], frame, to=1)


def _service_door(k, c, materials):
    door(k, 0, 0, c.finish, c.width, c.height)
    if k.detail < 2 and c.hood:
        boxes(k, [(0, c.height + .5, .55, c.width + .7, .07, 1.1)], S(DARK)); bars(k, [((s * (c.width / 2 + .2), c.height + .5, 1.0), (s * (c.width / 2 + .2), c.height + 1.0, .02)) for s in (-1, 1)], .03, S(DARK), 4, to=0)


def _vent(k, c, materials):
    louvre(k, -c.width / 2, 0, c.width / 2, c.height, c.finish)


def _dock(k, c, materials):
    """Loading dock in front of a door: raised slab, rubber bumpers and steps; its top is the level of the floor."""
    w, l, h = c.width, c.depth, c.drop
    k.box((0, (-h - 2.4) / 2, l / 2), (w, 2.4 + h, l), "concrete", CONC, .35)
    if k.detail < 2:
        boxes(k, [(x, -.32, l + .07, .28, .5, .14) for x in np.linspace(-w / 2 + .5, w / 2 - .5, max(2, int(w / 1.6)))], ("moulded", BLACK, .4))
        boxes(k, [(0, -.05, l + .01, w, .1, .05)], S((.74, .55, .08), .4), to=0)
        rail(k, [(-w / 2 + .08, 0, .1), (-w / 2 + .08, 0, l - .1)], toe=False)
        n = max(1, round(h / .19)); boxes(k, [(w / 2 + .17 + .3 * i, -h * (i + 1) / (n + 1) - .6, l * .5, .34, 1.2, min(1.3, l * .6)) for i in range(n)], ("concrete", CONC, .35))


def _canopy(k, c, materials):
    """Roof on tie rods over a door or a ramp."""
    w, l = c.width, c.depth
    k.beam((0, 0, -.02), (0, -.12 * l / 3, l), w, .12, *c.finish)
    boxes(k, [(0, -.12 * l / 3, l, w + .06, .24, .06), *((s * w / 2, -.06 * l / 3, l / 2, .06, .2, l) for s in (-1, 1))], S(GREY, .25), to=1)
    bars(k, [((x, .02, l * .85), (x, l * .45, .03)) for x in np.linspace(-w / 2 + .3, w / 2 - .3, max(2, round(w / 3.5) + 1))], (.045, .06, .1)[k.detail], S(DARK), 6)
    if k.detail == 0:
        drift(k, -w / 2 + .05, w / 2 - .05, .1, l - .08, .03, .16, c.id)


def _sign(k, c, materials):
    if k.detail == 0:
        s = c.height; long = (len(c.text) * 2.9 - .9) * s / 4; boxes(k, [(0, 0, .04, long + s, s * 1.8, .08)], S(c.board, .2)); _letters(k, c.text, -long / 2, -s / 2, s, c.paint, z=.1)


def _roof_vent(k, c, materials):
    """Ventilator with a hood on an upstand that reaches into the roof."""
    r = c.radius; k.box((0, -.05, 0), (r * 2.5, .9, r * 2.5), *S(GREY, .25)); k.lathe([(r, .4), (r, 1.0), (r * 1.55, 1.0), (r * 1.45, 1.25), (0, 1.6)], *c.finish, _lod(k, 20, 9, 5))


def _rooflight(k, c, materials):
    """Translucent barrel along the roof line, x by z."""
    if k.detail == 2:
        return
    w, l = c.width, c.depth; k.box((0, .02, 0), (w, .36, l), *S(LIGHT, .2)); a = np.linspace(0, np.pi, _lod(k, 9, 5)); n = max(1, round(w / 1.2))
    k.grid(np.stack([np.stack([np.full(len(a), x), .2 + .32 * np.sin(a), l / 2 * .94 * np.cos(a)], 1) for x in (-w / 2 + .05, w / 2 - .05)]).transpose(1, 0, 2), "moulded", (.72, .78, .80), .1)
    bars(k, [((x, .2, -l / 2 * .96), (x, .54, 0)) for x in np.linspace(-w / 2 + .05, w / 2 - .05, n + 1)] + [((x, .2, l / 2 * .96), (x, .54, 0)) for x in np.linspace(-w / 2 + .05, w / 2 - .05, n + 1)], .05, S(LIGHT), 4, to=0)


def _flue(k, c, materials):
    h, r = c.height, c.radius; k.box((0, -.1, 0), (r * 3, 1.0, r * 3), *S(GREY, .25))
    k.lathe([(r, .3), (r, h), (r * .8, h), (r * .8, h - .5), (0, h - .5)], *c.finish, _lod(k, 18, 9, 5)); bars(k, [((0, y, 0), (0, y + .08, 0)) for y in np.arange(1.2, h, 1.5)], 2 * r + .07, c.finish, 18, caps=True, to=0)
    bars(k, [((0, h * .7, 0), (r * 9 * np.cos(t), .1, r * 9 * np.sin(t))) for t in (.6, 2.6, 4.7)], .02, GALV_, 3, to=0)


GALV_ = ("metal", GALV, .3)
LABEL = "^[" + "".join(GLYPHS).replace("!", "") + "]{1,24}$"
TYPES = (component_type("roller-door", _roller_door, width=Number(1.5, 12, 4), height=Number(2, 12, 4.5), open=Number(0, 1, 0, "share"), finish=Material("doors"), trim=Colour((.17, .185, .19)), windows=Flag(False)),
         component_type("window-band", _window_band, width=Number(.5, 60, 4), height=Number(.4, 5, 1.2), pane=Number(.5, 3, 1.3), lit=Number(0, 1, .25, "share"), trim=Colour((.17, .185, .19))),
         component_type("service-door", _service_door, width=Number(.8, 2.4, 1), height=Number(2, 3, 2.1), finish=Material("doors"), hood=Flag(True)),
         component_type("wall-vent", _vent, width=Number(.4, 8, 1.6), height=Number(.3, 5, 1), finish=Material("steel")),
         component_type("loading-dock", _dock, width=Number(2, 40, 6), depth=Number(1, 8, 2.5), drop=Number(.2, 1.6, 1.1)),
         component_type("canopy", _canopy, width=Number(1, 60, 5), depth=Number(.6, 6, 2), finish=Material("roof")),
         component_type("sign", _sign, text=Text(pattern=LABEL), height=Number(.2, 2, .6), board=Colour((.80, .80, .78)), paint=Colour((.10, .16, .24))),
         component_type("roof-vent", _roof_vent, radius=Number(.15, 1.5, .4), finish=Material("galvanised")),
         component_type("rooflight", _rooflight, width=Number(1, 40, 4), depth=Number(.6, 3, 1.2)),
         component_type("flue", _flue, height=Number(1, 20, 4), radius=Number(.08, 1.2, .25), finish=Material("galvanised")))
ON_ROOF = ("roof-vent", "rooflight", "flue", "dry-cooler", "pipe-run", "drum-antenna", "snow-sheet")
ON_WALL = tuple(t.name for t in TYPES if t.name not in ON_ROOF) + ("pipe-run", "caged-ladder", "cabinets", "icicle-row")


def _extent(p, side):
    return p.length if side in ("front", "back") else p.width


def _holes(p, components, side):
    """Openings in the wall: (x0, y0, x1, y1) from its left end, seen from outside, above the floor."""
    half = _extent(p, side) / 2
    return [(c, (half + c.position[0] - c.width / 2, c.position[1], half + c.position[0] + c.width / 2, c.position[1] + c.height)) for c in components if c.host == side and c.type in OPENINGS]


def _fits(p, components, materials):
    if p.length < p.width * .5:
        yield "the ridge runs along the length; it is less than half the width"
    if p.roof.type == "single" and p.roof.pitch > 15:
        yield f"a single pitch of {p.roof.pitch} degrees is too steep; 15 is the limit"
    for c in components:
        if c.host in WALLS and c.type not in ON_WALL or c.host == "roof" and c.type not in ON_ROOF:
            yield f"{c.id}: a {c.type} does not go on the {c.host}"
        if c.type in OPENINGS and c.host not in WALLS:
            yield f"{c.id}: a {c.type} needs a wall as its host"
        if c.host == "roof" and (abs(c.position[0]) > p.length / 2 or abs(c.position[2]) > p.width / 2):
            yield f"{c.id} lies beside the roof"
    for side in WALLS:
        holes = _holes(p, components, side); wide = _extent(p, side)
        for i, (c, (x0, y0, x1, y1)) in enumerate(holes):
            if 0 < y0 < p.plinth:
                yield f"{c.id} starts inside the plinth; put it on the floor or above {p.plinth} m"
            if x0 < .35 or x1 > wide - .35 or y0 < 0 or y1 > p.eaves - .3:
                yield f"{c.id} does not fit in the {side} wall of {wide:.1f} by {p.eaves:.1f} m"
            for other, (u0, v0, u1, v1) in holes[:i]:
                if x0 < u1 + .2 and u0 < x1 + .2 and y0 < v1 + .1 and v0 < y1 + .1:
                    yield f"{c.id} overlaps {other.id}"


@generator("industrial-hall", check=_fits, hosts=(*WALLS, "roof"),
           parameters=dict(
               length=Number(6, 120), width=Number(5, 60), eaves=Number(3, 25), roof=Group(type=Choice("gable", "single", "flat", default="gable"), pitch=Number(2, 45, 8, "degrees"), overhang=Number(0, 1.2, .25), snow=Number(0, .6, .2)),
               plinth=Number(.1, 2, .5, "metres of concrete above the floor"), floor=Number(0, 1.8, .15, "metres above the ground"), bay=Number(3, 10, 6), ribs=Choice("none", "posts", "joints", default="posts"),
               gutters=Flag(True), drifts=Number(0, 1.5, .5, "metres")),
           materials=dict(cladding=Finish("corrugated", (.44, .47, .48), .16), gable=Finish("corrugated", (.44, .47, .48), .16), roof=Finish("corrugated", (.30, .32, .34), .2), trim=Finish("painted-steel", (.22, .25, .28), .25),
                          plinth=Finish("concrete", CONC, .32), doors=Finish("corrugated", (.62, .64, .63), .2), **{n: f for n, f in plant.MATERIALS.items()}),
           components=(*TYPES, *process.EVERYTHING, *plant.EVERYTHING, "equipment-cabin", "mesh-fence", "snow-bank", "snow-sheet", "icicle-row"))
def industrial_hall(k, p, components, materials):
    d = k.detail; X, Z, E = p.length / 2, p.width / 2, p.eaves; m = Settings(materials)
    k.box((0, -1.5, 0), (2 * X + .1, 3, 2 * Z + .1), *m.plinth)
    with k.at((0, p.floor, 0)):
        for side, face in WALLS.items():
            with wall(k, -X, X, 0, -Z, Z, face) as L:
                _wall(k, p, side, L, E, [h for _, h in _holes(p, components, side)], m)
        _roof(k, p, m)
        ground = []
        for c in components:
            if c.host in WALLS:
                with wall(k, -X, X, 0, -Z, Z, WALLS[c.host]) as L, k.at((L / 2, 0, 0)):
                    _place(k, c, m)
            elif c.host == "roof":
                with k.at((0, _roof_height(p, c.position[2]), 0)):
                    _place(k, c, m)
            else:
                ground.append(c)
    for c in ground:
        _place(k, c, m)
    if p.drifts:
        _snowbanks(k, p, components)


def _place(k, c, materials):
    t = k.types[c.type]
    if k.detail <= t.coarsest:
        with k.at(c.position, *c.rotation):
            t.draw(k, c, materials)


def _wall(k, p, side, L, E, holes, m):
    d = k.detail; sheet = m.cladding if side in ("front", "back") else m.gable; base = p.plinth
    low = [(x0, 0, x1, y1) for x0, y0, x1, y1 in holes if y0 < base]; out = .06
    with k.at((0, -p.floor, out)):                             # plinth, standing out a little, down into the ground
        k.panel((-.06, -3, 0), (L + .06, -3, 0), (-.06, base + p.floor, 0), *m.plinth, holes=[(x0 + .06, 3 + p.floor, x1 + .06, 99) for x0, _, x1, _ in low])
    xs = sorted({0, L, *(v for x0, _, x1, _ in low for v in (x0, x1))})
    quads(k, [((a, base, out), (b, base, out), (b, base, -.02), (a, base, -.02)) for a, b in zip(xs, xs[1:]) if not any(x0 - .01 <= (a + b) / 2 <= x1 + .01 for x0, _, x1, _ in low)], m.plinth, to=1)
    quads(k, [q for x0, _, x1, _ in low for q in (((x0, -.1, out), (x0, -.1, -.18), (x0, base, -.18), (x0, base, out)), ((x1, -.1, -.18), (x1, -.1, out), (x1, base, out), (x1, base, -.18)))], m.plinth, to=1)
    with k.using(shift=(k.rand(side + "u", 0, 4), 0), cell=max(k.cell, 2.5)):
        k.panel((0, base, 0), (L, base, 0), (0, E, 0), *sheet, holes=[(x0, max(0, y0 - base), x1, y1 - base) for x0, y0, x1, y1 in holes], along=(1, 0, 0))
    r = _rise(p)
    if side in ("left", "right") and r:
        if p.roof.type == "gable":
            top = [(0, E, 0), (L, E, 0), (L / 2, E + r, 0)]
        else:                                                  # the high side is the back, which is where the left wall ends and the right one starts
            top = [(0, E, 0), (L, E, 0), (L if side == "left" else 0, E + r, 0)]
        k.poly(top, *sheet, along=(1, 0, 0))
    elif side == "back" and p.roof.type == "single":
        k.panel((0, E, 0), (L, E, 0), (0, E + r, 0), *sheet, along=(1, 0, 0))
    if d == 2:
        return
    high = E + (r if side == "back" and p.roof.type == "single" else 0)
    bars(k, [((x, base, .03), (x, high, .03)) for x in (.07, L - .07)], .16, m.trim, 4, .1, cut=3)                     # corner flashings
    bars(k, [((0, base + .04, .04), (L, base + .04, .04))] if not low else [((a, base + .04, .04), (b, base + .04, .04)) for a, b in zip(xs, xs[1:]) if not any(x0 - .01 <= (a + b) / 2 <= x1 + .01 for x0, _, x1, _ in low)],
         .1, m.trim, 4, .1, cut=3, to=0)
    n = max(1, round(L / p.bay)); clear = lambda x: all(not x0 - .2 < x < x1 + .2 for x0, _, x1, _ in holes)
    if p.ribs == "posts":
        bars(k, [((L * i / n, base, .03), (L * i / n, high, .03)) for i in range(1, n) if clear(L * i / n)], .14, m.trim, 4, .08, cut=3)
    elif p.ribs == "joints" and d == 0:                        # sandwich panels, a metre high
        for y in np.arange(base + 1, E - .2, 1.0):
            inside = sorted([(x0, x1) for x0, y0, x1, y1 in holes if y0 < y < y1]); a = 0
            for x0, x1 in (*inside, (L, L)):
                if x0 - a > .1:
                    boxes(k, [((a + x0) / 2, y, .003, x0 - a, .022, .012)], S((.10, .11, .12), .1), caps=False)
                a = x1


def _roof(k, p, m):
    d = k.detail; X, Z, E = p.length / 2, p.width / 2, p.eaves; o = p.roof.overhang; t = np.tan(np.radians(p.roof.pitch)); th = .22
    if p.roof.type == "flat":
        with k.using(cell=max(3, k.cell)):
            k.box((0, E + .1, 0), (2 * X - .3, .24, 2 * Z - .3), *m.roof)
        par = .55                                              # parapet with its capping
        for a, b in (((-X, -Z), (X, -Z)), ((X, -Z), (X, Z)), ((X, Z), (-X, Z)), ((-X, Z), (-X, -Z))):
            a, b = np.array([a[0], E + par / 2 - .05, a[1]]), np.array([b[0], E + par / 2 - .05, b[1]]); v = (b - a) / np.linalg.norm(b - a); c = np.array([-v[2], 0, v[0]]) * .12
            k.beam(a + c, b + c, .24, par + .1, *m.cladding); k.beam(a + c + (0, par / 2 + .07, 0) - v * .05, b + c + (0, par / 2 + .07, 0) + v * .05, .34, .07, *m.trim)
        if p.roof.snow and d < 2:
            drift(k, -X + .3, X - .3, -Z + .3, Z - .3, E + .22, p.roof.snow, "roof")
        return
    slopes = ((-1, Z), (1, Z)) if p.roof.type == "gable" else ((-1, 2 * Z),)
    for s, run_ in slopes:                                     # each slope in a frame with its eaves at z = 0, rising towards -z * s
        long = (run_ + o) / np.cos(np.radians(p.roof.pitch)) + (0 if p.roof.type == "gable" else o)
        with k.at((0, E - o * t, s * (Z + o)), 0 if s > 0 else 180, p.roof.pitch):
            with k.using(cell=max(k.cell, 2.5), shift=(k.rand(f"roof{s}", 0, 4), 0)):
                k.box((0, th / 2, -long / 2), (2 * X + 2 * o, th, long), *m.roof, along="x")
            if d < 2:
                boxes(k, [(q * (X + o + .02), th / 2, -long / 2, .05, th + .1, long) for q in (-1, 1)], m.trim)
                if p.gutters:
                    boxes(k, [(0, th * .55, .1, 2 * X + 2 * o, .17, .18)], m.trim)
                if p.roof.snow:
                    drift(k, -X - o + .1, X + o - .1, -long + .15, -.05, th, p.roof.snow, f"roof{s}", 0)
            if p.gutters and d == 0:
                k.icicles((-X, th * .45, .18), (X, th * .45, .18), .45, f"eaves{s}", .13, .4)
        if p.gutters and d < 2:                                # downpipes at every second frame
            n = max(1, round(2 * X / p.bay / 2)); z = s * (Z + .12)
            for i in range(n + 1):
                x = -X + .35 + (2 * X - .7) * i / n
                k.pipe([(x, E - o * t, s * (Z + o + .08)), (x, E - o * t - .3, z), (x, .1 - p.floor, z)], .055, *m.trim, _lod(k, 7, 3), caps=False)
    if d < 2 and p.roof.type == "gable":
        y = E + Z * t + th / np.cos(np.radians(p.roof.pitch)) + .03; quads(k, [((s * -(X + o), y, 0), (s * (X + o), y, 0), (s * (X + o), y - .3 * t, -.3 * s), (s * -(X + o), y - .3 * t, -.3 * s)) for s in (1, -1)], m.trim)


def _snowbanks(k, p, components):
    """What the wind laid against the walls, with the ways to the doors kept open."""
    X, Z, h = p.length / 2 + .25, p.width / 2 + .25, p.drifts; w = h * 2.6
    for side, a, b in (("front", (-X, -Z), (X, -Z)), ("right", (X, -Z), (X, Z)), ("back", (X, Z), (-X, Z)), ("left", (-X, Z), (-X, -Z))):
        long = _extent(p, side); ways = sorted((long / 2 - c.position[0] - c.width / 2 - .9, long / 2 - c.position[0] + c.width / 2 + .9) for c in components
                                               if c.host == side and c.type in ("roller-door", "service-door", "loading-dock"))
        a, b = np.array([a[0], 0, a[1]]), np.array([b[0], 0, b[1]]); v = (b - a) / np.linalg.norm(b - a); q = .6
        for u0, u1 in (*ways, (long - .6, long)):
            if u0 - q > 2.2:
                n = max(2, int((u0 - q) / 4)); share = h * (.6 if side == "front" else 1)
                _drift(k, [a + v * (q + (u0 - q) * i / n) for i in range(n + 1)], w * (.7 if side == "front" else 1), share, f"bank{side}{q:.1f}")
            q = max(q, u1)
