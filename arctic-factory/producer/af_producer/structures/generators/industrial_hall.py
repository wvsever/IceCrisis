"""Steel-framed industrial hall: clad walls on a concrete plinth, a pitched, single-pitch or flat roof, and what is let into them.

The ridge runs along X, the front faces -Z. Openings and fittings are components with host `front`, `back`, `left` or `right` and a place
(x from the middle of that wall, to the right seen from outside, y above the floor), or host `roof` and a place in plan, (x, 0, z).
"""
from functools import lru_cache
import numpy as np
from ..components import enclosures, plant, process, winter  # noqa: F401  they register their components
from ..design import Choice, Colour, Finish, Flag, Group, List, Material, Number, Settings, Text, Whole, component_type, generator
from ..harbour import BLACK, CONC, GALV, GLYPHS, _drift, _letters, _lod
from ..platforms import DARK, GREY, LIGHT, S, bars, boxes, door, drift, louvre, quads, rail, rect, wall

WALLS = {"front": "-z", "back": "+z", "left": "-x", "right": "+x"}
OPENINGS = ("roller-door", "window-band", "service-door")
GLASS = (.10, .14, .17)


def _size(c):
    return (c.width, c.height)


def _rise(p):
    """Height of the roof over the eaves at its highest line."""
    return max(y for _, y in _profile(p))


@lru_cache(64)
def _section(form, width, pitch, ridge, teeth):
    w, t = width / 2, np.tan(np.radians(pitch)); steep = np.tan(np.radians(58))
    if form == "flat":
        return (-w, 0), (w, 0)
    if form == "mono":
        return (-w, 0), (w, 2 * w * t)
    if form == "gambrel":                                      # steep below, the pitch above
        q = .62 * w; h = (w - q) * steep; return (-w, 0), (-q, h), (0, h + q * t), (q, h), (w, 0)
    if form == "barrel":                                       # an arc that leaves the walls at twice the pitch
        a = np.radians(min(2 * pitch, 88)); R = w / np.sin(a); return tuple((R * np.sin(x), R * (np.cos(x) - np.cos(a))) for x in np.linspace(-a, a, 15))
    if form == "sawtooth":                                     # each tooth has its glazed side to the front
        b = width / teeth; return tuple(q for i in range(teeth) for q in ((-w + i * b, 0), (-w + i * b, b * t), (-w + (i + 1) * b, 0)))
    if form == "monitor":                                      # a raised strip along the ridge, glazed on both sides
        q = .24 * w; h = (w - q) * t; up = max(1.1, .09 * width); return (-w, 0), (-q, h), (-q, h + up), (0, h + up + q * t), (q, h + up), (q, h), (w, 0)
    return (-w, 0), (ridge * w, w * t), (w, 0)                 # gable, hip


def _profile(p):
    """Roof line across the hall, from front to back: (z, height over the eaves). Where it is upright it is glazed."""
    return _section(p.roof.form, p.width, p.roof.pitch, p.roof.ridge, p.roof.teeth)


def _roof_height(p, z, x=0.0):
    """Top of the roof over the floor at a place in plan."""
    q = np.array(_profile(p)); y = np.interp(z, q[:, 0] + 1e-6 * np.arange(len(q)), q[:, 1])
    if p.roof.form == "hip":
        y = min(y, (p.length / 2 - abs(x)) * np.tan(np.radians(p.roof.pitch)))
    return p.eaves + .22 + y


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
        back = -.16 if d < 2 else .01
        k.panel((-a, y0, back), (a, y0, back), (-a, h, back), "corrugated" if c.style == "slats" else c.finish.surface if c.style == "boards" else "painted-steel", *c.finish[1:], along=(0, 1, 0))
        if c.style == "sections":                              # wide insulated leaves, one above the other
            n = max(2, round(shut / .6)); boxes(k, [(0, y0 + shut * i / n, back + .01, w - .04, .035, .03) for i in range(1, n)], S(tuple(.55 * q for q in c.finish.tint), .3), to=1, caps=False)
        elif c.style == "boards":                              # two leaves with braces
            e = S(c.trim); boxes(k, [(0, y0 + shut / 2, back + .03, .07, shut, .06)] + [(s * a / 2, y0 + q, back + .03, a - .1, .16, .05) for s in (-1, 1) for q in (.3, shut - .3)], e, to=1)
            bars(k, [((s * .12, y0 + .4, back + .04), (s * (a - .12), y0 + shut - .4, back + .04)) for s in (-1, 1)], .05, e, 4, .16, to=1)
        if c.stripe:
            boxes(k, [(0, y0 + shut * .5, back + .02, w - .04, min(.5, shut * .16), .02)], c.stripe, to=1, caps=False)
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
        if c.posts:                                            # against trucks
            bars(k, [((s * (a + .55), -.6, .75), (s * (a + .55), 1.05, .75)) for s in (-1, 1)], .17, S((.74, .55, .08), .4), 12, caps=True)
        boxes(k, [(a + .42, 1.35, .05, .2, .32, .1)], S(LIGHT)); boxes(k, [(0, h + .52, .16, .42, .16, .2)], ("glass", (.8, .78, .7), .8))


def _window_band(k, c, materials):
    w, h, d = c.width, c.height, k.detail; a = w / 2; frame = S(c.trim, .2)
    if d == 2:
        return quads(k, [rect(-a, 0, a, h, .01)], ("glass", c.glass, .1))
    _reveal(k, w, h, .14, frame); n = max(1, round(w / c.pane)); xs = np.linspace(-a, a, n + 1)
    quads(k, [rect(x0, 0, x1, h, -.12) for x0, x1 in zip(xs, xs[1:])], ("glass", c.glass, c.lit))
    boxes(k, [(x, h / 2, -.09, .07, h, .09) for x in xs] + [(0, y, -.09, w, .07, .09) for y in (.035, h - .035)], frame, to=1)
    if c.rows > 1:                                             # small panes of an old works window
        boxes(k, [(0, h * i / c.rows, -.1, w, .045, .07) for i in range(1, c.rows)], frame, to=1, caps=False)
    elif h > 1.5:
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


def _annex(k, c, materials):
    """Lower wing or higher tower against a wall: `inset` metres of it stand inside the hall."""
    w, l, h, d = c.width, c.depth, c.height, k.detail; a = w / 2; drop = 0 if c.form == "flat" else (l + c.inset) * np.tan(np.radians(c.pitch)); z0, z1 = -c.inset, l; lo = h - drop
    k.box((0, -1.35, (z0 + z1) / 2), (w + .1, 3.3, z1 - z0 + .1), *materials.foundation)
    n = c.windows; wide = min(c.pane, (w - 1.0) / max(1, n + c.door) - .5); step = (w - .8) / max(1, n + c.door); sill = min(1.1, lo * .35); tall = min(c.glazing, lo - sill - .5)
    floors = max(1, int((lo + .3) / 3.2)) if c.storeys else 1; at = [(-a + .4 + step * (i + .5), f) for f in range(floors) for i in range(n + c.door) if not (c.door and i == 0 and f == 0)]
    for (p, q, r_, s), long in ((((-a, 0, z1), (a, 0, z1), (-a, lo, z1), None), w), (((a, 0, z1), (a, 0, z0), (a, lo, z1), 1), l), (((-a, 0, z0), (-a, 0, z1), (-a, lo, z0), -1), l)):
        k.panel(p, q, r_, *c.finish, along=(1, 0, 0) if s is None else (0, 0, 1))
        if s and drop:
            k.poly([(s * a, lo, z1), (s * a, lo, z0), (s * a, h, z0)] if s > 0 else [(s * a, lo, z0), (s * a, lo, z1), (s * a, h, z0)], *c.finish, along=(0, 0, 1))
    if c.inset or h > 3:
        k.panel((a, 0, z0), (-a, 0, z0), (a, h, z0), *c.finish, along=(1, 0, 0))
    for x, f in at if n else ():
        y = sill + 3.2 * f
        with k.at((x, y, z1)):
            quads(k, [rect(-wide / 2, 0, wide / 2, tall, .012)], ("glass", GLASS, c.lit))
            boxes(k, [(s * wide / 2, tall / 2, .03, .08, tall + .08, .07) for s in (-1, 1)] + [(0, q, .03, wide + .16, .08, .07) for q in (0, tall)], materials.trim, to=1)
    if c.door:
        with k.at((-a + .4 + step / 2, 0, z1)):
            door(k, 0, 0, materials.door)
    o = .18; cover = c.cover
    if c.form == "flat":
        k.box((0, h + .12, (z0 + z1) / 2), (w + .2, .34, z1 - z0 + .2), *cover); boxes(k, [(0, h + .31, (z0 + z1) / 2, w + .3, .07, z1 - z0 + .3)], materials.trim, to=1)
        if c.snow:
            drift(k, -a + .1, a - .1, z0 + .1, z1 - .1, h + .33, c.snow, c.id)
    else:
        long = np.hypot(l + c.inset, drop) + o
        with k.at((0, lo - o * np.sin(np.radians(c.pitch)), z1 + o), 0, c.pitch):
            k.box((0, .09, -long / 2), (w + 2 * o, .18, long), *cover, along="x"); boxes(k, [(s * (a + o + .02), .09, -long / 2, .05, .26, long) for s in (-1, 1)] + [(0, .1, .04, w + 2 * o, .2, .08)], materials.trim, to=1)
            if c.snow:
                drift(k, -a, a, -long + .1, -.05, .18, c.snow, c.id)
    bars(k, [((s * a, 0, z1), (s * a, lo, z1)) for s in (-1, 1)], .14, materials.trim, 4, to=1)


GALV_ = ("metal", GALV, .3)
LABEL = "^[" + "".join(GLYPHS).replace("!", "") + "]{1,24}$"
TYPES = (component_type("roller-door", _roller_door, width=Number(1.5, 12, 4), height=Number(2, 12, 4.5), open=Number(0, 1, 0, "share"), finish=Material("door"), trim=Colour((.17, .185, .19)), windows=Flag(False), style=Choice("slats", "sections", "boards", default="slats"), stripe=Material(None), posts=Flag(True)),
         component_type("window-band", _window_band, width=Number(.5, 60, 4), height=Number(.4, 5, 1.2), pane=Number(.5, 3, 1.3), lit=Number(0, 1, .25, "share"), trim=Colour((.17, .185, .19)), rows=Whole(1, 10, 1), glass=Colour(GLASS)),
         component_type("service-door", _service_door, width=Number(.8, 2.4, 1), height=Number(2, 3, 2.1), finish=Material("door"), hood=Flag(True)),
         component_type("wall-vent", _vent, width=Number(.4, 8, 1.6), height=Number(.3, 5, 1), finish=Material("steel")),
         component_type("loading-dock", _dock, width=Number(2, 40, 6), depth=Number(1, 8, 2.5), drop=Number(.2, 1.6, 1.1)),
         component_type("canopy", _canopy, width=Number(1, 60, 5), depth=Number(.6, 6, 2), finish=Material("roof")),
         component_type("sign", _sign, text=Text(pattern=LABEL), height=Number(.2, 2, .6), board=Colour((.80, .80, .78)), paint=Colour((.10, .16, .24))),
         component_type("roof-vent", _roof_vent, radius=Number(.15, 1.5, .4), finish=Material("galvanised")),
         component_type("rooflight", _rooflight, width=Number(1, 40, 4), depth=Number(.6, 3, 1.2)),
         component_type("annex", _annex, width=Number(1.5, 60, 8), depth=Number(.5, 30, 4), height=Number(2.2, 40, 3.4), inset=Number(0, 20, 0, "metres of it inside the hall"), form=Choice("mono", "flat", default="mono"), pitch=Number(2, 40, 10, "degrees"),
                        finish=Material("facade"), cover=Material("roof"), windows=Whole(0, 20, 3), pane=Number(.5, 6, 1.4, "metres wide"), glazing=Number(.4, 4, 1.2, "metres high"), storeys=Flag(True), door=Flag(False), lit=Number(0, 1, .35, "share"), snow=Number(0, .6, .18)),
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
    if p.roof.form == "mono" and p.roof.pitch > 15:
        yield f"a single pitch of {p.roof.pitch} degrees is too steep; 15 is the limit"
    for c in components:
        if c.host in WALLS and c.type not in ON_WALL or c.host == "roof" and c.type not in ON_ROOF:
            yield f"{c.id}: a {c.type} does not go on the {c.host}"
        if c.type in OPENINGS and c.host not in WALLS:
            yield f"{c.id}: a {c.type} needs a wall as its host"
        if c.host == "roof" and (abs(c.position[0]) > p.length / 2 or abs(c.position[2]) > p.width / 2):
            yield f"{c.id} lies beside the roof"
    if p.roof.form == "barrel" and p.roof.pitch < 5:
        yield f"a barrel of {p.roof.pitch} degrees is flat; 5 is the least"
    if p.roof.form == "hip" and p.length < p.width:
        yield "a hipped roof needs a hall longer than it is wide"
    for b in p.bands:
        if b.low >= b.high:
            yield f"a band ends at {b.high} m, below its foot at {b.low} m"
    for side in WALLS:
        holes = _holes(p, components, side); wide = _extent(p, side)
        for c in components:
            if c.type == "annex" and c.host == side:
                lo, hi = wide / 2 + c.position[0] - c.width / 2, wide / 2 + c.position[0] + c.width / 2
                if lo < -.01 or hi > wide + .01:
                    yield f"{c.id} is wider than the {side} wall"
                if c.form == "mono" and c.height - (c.depth + c.inset) * np.tan(np.radians(c.pitch)) < 2:
                    yield f"{c.id}: its roof comes down to less than 2 m"
                if c.form == "mono" and c.height > p.eaves and not c.inset:
                    yield f"{c.id} is higher than the eaves; let it stand in the hall with `inset`"
                for o, (x0, y0, x1, y1) in holes:
                    if x0 < hi and lo < x1 and y0 < c.height:
                        yield f"{c.id} covers {o.id}"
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
               length=Number(6, 120), width=Number(5, 60), eaves=Number(3, 25), roof=Group(form=Choice("gable", "mono", "flat", "hip", "gambrel", "barrel", "sawtooth", "monitor", default="gable"), pitch=Number(2, 45, 8, "degrees"), overhang=Number(0, 1.2, .25),
                                                                                                           snow=Number(0, .6, .2), ridge=Number(-.8, .8, 0, "share of half the width by which the ridge of a gable lies further back"), teeth=Whole(2, 8, 3), parapet=Number(.2, 2, .55), lit=Number(0, 1, .3, "share; light behind the glass of a sawtooth or monitor")),
               plinth=Number(.1, 2, .5, "metres of concrete above the floor"), floor=Number(0, 1.8, .15, "metres above the ground"), bay=Number(3, 10, 6), ribs=Choice("none", "posts", "joints", "frames", default="posts"), lay=Choice("upright", "level", default="upright"),
               bands=List(Group(low=Number(0, 25), high=Number(.2, 30), finish=Material("accent")), most=6, default=()), bays=Group(optional=True, every=Whole(2, 6, 2), first=Whole(0, 5, 0), finish=Material("accent")),
               mix=Number(0, 1, 0, "share of the sheets in the accent, by chance"),
               gutters=Flag(True), drifts=Number(0, 1.5, .5, "metres")),
           materials=dict(facade=Finish("corrugated", (.44, .47, .48), .16), gable="facade", roof=Finish("corrugated", (.30, .32, .34), .2), trim=Finish("painted-steel", (.22, .25, .28), .25), accent=Finish("corrugated", (.25, .30, .34), .16),
                          foundation=Finish("concrete", CONC, .32), door=Finish("corrugated", (.62, .64, .63), .2), **{n: f for n, f in plant.MATERIALS.items()}),
           components=(*TYPES, *process.EVERYTHING, *plant.EVERYTHING, "equipment-cabin", "mesh-fence", "snow-bank", "snow-sheet", "icicle-row"))
def industrial_hall(k, p, components, materials):
    d = k.detail; X, Z, E = p.length / 2, p.width / 2, p.eaves; m = Settings(materials)
    k.box((0, -1.5, 0), (2 * X + .1, 3, 2 * Z + .1), *m.foundation)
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
                with k.at((0, _roof_height(p, c.position[2], c.position[0]), 0)):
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
    d = k.detail; sheet = m.facade if side in ("front", "back") else m.gable; base = p.plinth
    low = [(x0, 0, x1, y1) for x0, y0, x1, y1 in holes if y0 < base]; out = .06
    with k.at((0, -p.floor, out)):                             # plinth, standing out a little, down into the ground
        k.panel((-.06, -3, 0), (L + .06, -3, 0), (-.06, base + p.floor, 0), *m.foundation, holes=[(x0 + .06, 3 + p.floor, x1 + .06, 99) for x0, _, x1, _ in low])
    xs = sorted({0, L, *(v for x0, _, x1, _ in low for v in (x0, x1))})
    quads(k, [((a, base, out), (b, base, out), (b, base, -.02), (a, base, -.02)) for a, b in zip(xs, xs[1:]) if not any(x0 - .01 <= (a + b) / 2 <= x1 + .01 for x0, _, x1, _ in low)], m.foundation, to=1)
    quads(k, [q for x0, _, x1, _ in low for q in (((x0, -.1, out), (x0, -.1, -.18), (x0, base, -.18), (x0, base, out)), ((x1, -.1, -.18), (x1, -.1, out), (x1, base, out), (x1, base, -.18)))], m.foundation, to=1)
    with k.using(shift=(k.rand(side + "u", 0, 4), 0), cell=max(k.cell, 2.5)):
        _clad(k, p, side, L, base, E, sheet, holes, m)
    way = (1, 0, 0) if p.lay == "upright" else (0, 1, 0); line = _profile(p); r = _rise(p); high = E + (r if side == "back" and p.roof.form == "mono" else 0)
    over = next((b.finish for b in p.bands if b.high > E), sheet)   # a band that goes on above the eaves
    if side in ("left", "right") and r and p.roof.form != "hip":
        u = [(z + L / 2 if side == "left" else L / 2 - z, y) for z, y in line]     # the left wall runs from front to back, seen from outside
        if p.roof.form in ("gable", "mono"):
            k.poly([(0, E, 0), (L, E, 0), next((x, E + y, 0) for x, y in u if y)] if p.roof.form == "gable" else [(0, E, 0), (L, E, 0), (L if side == "left" else 0, E + r, 0)], *over, along=way)
        else:
            for (a, ya), (b, yb) in zip(u, u[1:]) if side == "left" else zip(u[1:], u):
                if b - a > 1e-6:
                    k.poly([(a, E, 0), (b, E, 0), *([(b, E + yb, 0)] if yb > 1e-6 else []), *([(a, E + ya, 0)] if ya > 1e-6 else [])], *over, along=way)
    elif side == "back" and p.roof.form == "mono":
        k.panel((0, E, 0), (L, E, 0), (0, E + r, 0), *over, along=way)
    if d == 2:
        return
    bars(k, [((x, base, .03), (x, high, .03)) for x in (.07, L - .07)], .16, m.trim, 4, .1, cut=3)                     # corner flashings
    bars(k, [((0, base + .04, .04), (L, base + .04, .04))] if not low else [((a, base + .04, .04), (b, base + .04, .04)) for a, b in zip(xs, xs[1:]) if not any(x0 - .01 <= (a + b) / 2 <= x1 + .01 for x0, _, x1, _ in low)],
         .1, m.trim, 4, .1, cut=3, to=0)
    n = max(1, round(L / p.bay)); clear = lambda x: all(not x0 - .2 < x < x1 + .2 for x0, _, x1, _ in holes)
    if p.ribs == "posts":
        bars(k, [((L * i / n, base, .03), (L * i / n, high, .03)) for i in range(1, n) if clear(L * i / n)], .14, m.trim, 4, .08, cut=3)
    elif p.ribs == "frames":                                   # portal frames that stand outside the sheet
        bars(k, [((L * i / n, -p.floor - .8, .16), (L * i / n, high - .05, .16)) for i in range(n + 1) if clear(L * i / n)], .26, m.trim, 4, .32)
    elif p.ribs == "joints" and d == 0:                        # sandwich panels, a metre high
        for y in np.arange(base + 1, E - .2, 1.0):
            inside = sorted([(x0, x1) for x0, y0, x1, y1 in holes if y0 < y < y1]); a = 0
            for x0, x1 in (*inside, (L, L)):
                if x0 - a > .1:
                    boxes(k, [((a + x0) / 2, y, .003, x0 - a, .022, .012)], S((.10, .11, .12), .1), caps=False)
                a = x1


def _clad(k, p, side, L, base, E, sheet, holes, m):
    """Sheet of one wall: plain, or in fields of bands, bays and chance. The fields are the same at every level of detail."""
    way = (1, 0, 0) if p.lay == "upright" else (0, 1, 0); cut = lambda x0, y0, x1, y1: [(max(a, x0) - x0, max(b, y0) - y0, min(c, x1) - x0, min(e, y1) - y0) for a, b, c, e in holes if a < x1 and c > x0 and b < y1 and e > y0]
    n = max(1, round(L / p.bay)); xs = np.linspace(0, L, n + 1) if p.bays or p.mix else np.array([0, L]); marks = {base, E} | {min(max(v, base), E) for b in p.bands for v in (b.low, b.high)}
    if p.mix:                                                  # sheets a third of a bay wide
        xs = np.linspace(0, L, 3 * n + 1); marks |= set(np.linspace(base, E, max(2, round((E - base) / 2.2)) + 1))
    ys = sorted(marks); ys = [y for i, y in enumerate(ys) if not i or y - ys[i - 1] > 1e-6]
    for j, (y0, y1) in enumerate(zip(ys, ys[1:])):
        row = []
        for i, (x0, x1) in enumerate(zip(xs, xs[1:])):
            f = sheet; bay = int((x0 + x1) / 2 / L * n); band = next((b for b in p.bands if b.low <= (y0 + y1) / 2 <= b.high), None)
            if p.mix and k.rand(f"{side}{i}-{j}") < p.mix:
                f = m.accent
            if p.bays and bay % p.bays.every == p.bays.first % p.bays.every:
                f = p.bays.finish
            f = band.finish if band else f
            if row and row[-1][2] == f:
                row[-1][1] = x1
            else:
                row.append([x0, x1, f])
        for x0, x1, f in row:
            k.panel((x0, y0, 0), (x1, y0, 0), (x0, y1, 0), *f, holes=cut(x0, y0, x1, y1), along=way)


def _roof(k, p, m):
    d = k.detail; X, Z, E = p.length / 2, p.width / 2, p.eaves; o = p.roof.overhang; t = np.tan(np.radians(p.roof.pitch)); th = .22
    if p.roof.form == "flat":
        with k.using(cell=max(3, k.cell)):
            k.box((0, E + .1, 0), (2 * X - .3, .24, 2 * Z - .3), *m.roof)
        par = p.roof.parapet                                              # parapet with its capping
        for a, b in (((-X, -Z), (X, -Z)), ((X, -Z), (X, Z)), ((X, Z), (-X, Z)), ((-X, Z), (-X, -Z))):
            a, b = np.array([a[0], E + par / 2 - .05, a[1]]), np.array([b[0], E + par / 2 - .05, b[1]]); v = (b - a) / np.linalg.norm(b - a); c = np.array([-v[2], 0, v[0]]) * .12
            k.beam(a + c, b + c, .24, par + .1, *m.facade); k.beam(a + c + (0, par / 2 + .07, 0) - v * .05, b + c + (0, par / 2 + .07, 0) + v * .05, .34, .07, *m.trim)
        if p.roof.snow and d < 2:
            drift(k, -X + .3, X - .3, -Z + .3, Z - .3, E + .22, p.roof.snow, "roof")
        return
    if p.roof.form not in ("gable", "mono") or p.roof.ridge:
        return _shaped_roof(k, p, m)
    slopes = ((-1, Z), (1, Z)) if p.roof.form == "gable" else ((-1, 2 * Z),)
    for s, run_ in slopes:                                     # each slope in a frame with its eaves at z = 0, rising towards -z * s
        long = (run_ + o) / np.cos(np.radians(p.roof.pitch)) + (0 if p.roof.form == "gable" else o)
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
    if d < 2 and p.roof.form == "gable":
        y = E + Z * t + th / np.cos(np.radians(p.roof.pitch)) + .03; quads(k, [((s * -(X + o), y, 0), (s * (X + o), y, 0), (s * (X + o), y - .3 * t, -.3 * s), (s * -(X + o), y - .3 * t, -.3 * s)) for s in (1, -1)], m.trim)


def _shaped_roof(k, p, m):
    """Every roof that follows a line across the hall, and the hipped one."""
    d = k.detail; X, E, W = p.length / 2, p.eaves, p.width / 2; o = p.roof.overhang; th = .22; line = [np.array(q, float) for q in _profile(p)]; t = np.tan(np.radians(p.roof.pitch)); form = p.roof.form
    if form == "hip":
        lo, a, b, top = E - o * t, X + o, W + o, E + W * t; q = X - W; ridge = ((-q, top + .05, 0), (q, top + .05, 0))
        for s in (1, -1):
            k.poly([(-s * a, lo + .05, s * b), (s * a, lo + .05, s * b), (s * q, top + .05, 0), (-s * q, top + .05, 0)] if q > .01 else [(-s * a, lo + .05, s * b), (s * a, lo + .05, s * b), (0, top + .05, 0)], *m.roof, along=(1, 0, 0))
            k.poly([(s * a, lo + .05, s * b), (s * a, lo + .05, -s * b), (s * q, top + .05, 0)], *m.roof, along=(0, 0, 1))
            k.box((0, lo - .07, s * (b - .06)), (2 * a, .25, .12), *m.trim); k.box((s * (a - .06), lo - .07, 0), (.12, .25, 2 * b - .24), *m.trim)
        k.panel((-a, lo - .05, -b), (a, lo - .05, -b), (-a, lo - .05, b), *m.trim)
        bars(k, [ridge] * (q > .01) + [((s * q, top + .05, 0), (s * a, lo + .06, u * b)) for s in (-1, 1) for u in (-1, 1)], .22, m.trim, 4, .1, to=1)
        if p.roof.snow:
            for s, yaw in ((1, 0), (-1, 180)):
                with k.at((0, lo + .05, s * b), yaw, p.roof.pitch):
                    drift(k, -q - .4, q + .4, -b / np.cos(np.radians(p.roof.pitch)) + .2, -.1, .0, p.roof.snow, f"roof{s}", 0)
        return _downpipes(k, p, m, lo)
    runs = [(a, b) for a, b in zip(line, line[1:]) if abs(b[0] - a[0]) > 1e-6]
    if form == "barrel":
        q = np.array(line)[::_lod(k, 1, 2, 7)]; n = np.stack([-np.gradient(q[:, 1]), np.gradient(q[:, 0])], 1); n /= np.linalg.norm(n, axis=1, keepdims=True); q = q + n * th; q[0] -= (q[1] - q[0]) * .03 + (0, .15); q[-1] -= (q[-2] - q[-1]) * .03 + (0, .15)
        xs = np.linspace(X + o, -X - o, max(2, int(2 * X / max(k.cell, 2.5)) + 1)); g = np.stack([np.broadcast_to(xs, (len(q), len(xs))), np.broadcast_to(E + q[:, 1:], (len(q), len(xs))), np.broadcast_to(q[:, :1], (len(q), len(xs)))], -1)
        along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); k.grid(g, *m.roof, uv=np.stack(np.broadcast_arrays(xs, along[:, None]), -1))
        ends = [(s * (X + o), E + y - th * .6, z) for s in (-1, 1) for z, y in q]; h = len(q); bars(k, [(ends[i], ends[i + 1]) for e in (0, h) for i in range(e, e + h - 1)], .07, m.trim, 4, th * 1.5, keep=True)
        if p.roof.snow and d < 2:                              # what stays on the crown
            a = np.array(line)[4:11]; rows = np.concatenate([[a[0] * (1, 1) + (0, th - .05)], a + (0, 1) * np.array([.25, .7, 1, 1, 1, .7, .25])[:, None] * p.roof.snow + (0, th), [a[-1] + (0, th - .05)]]); xs = np.linspace(X + o - .15, -X - o + .15, max(6, int(X)))
            wob = np.array([[k.rand(f"barrel{i}-{j}", -.35, .35) for j in range(len(xs))] for i in range(len(rows))]); g = np.stack([np.broadcast_to(xs, wob.shape), E + rows[:, 1:] + 0 * wob, rows[:, :1] + wob * 0], -1); g[1:-1, :, 1] += wob[1:-1] * p.roof.snow * .3
            g[:, 0, 1] = g[:, -1, 1] = E + rows[:, 1] - p.roof.snow; k.grid(g, "snow", (1, 1, 1), .2, 60)
        return _downpipes(k, p, m, E)
    for i, (a, b) in enumerate(runs):                          # each slope in a frame with its foot at z = 0, rising towards -z
        up = b[1] >= a[1]; foot, head = (a, b) if up else (b, a); dz, dy = abs(b[0] - a[0]), abs(b[1] - a[1]); pitch = float(np.degrees(np.arctan2(dy, dz))); c = np.cos(np.radians(pitch))
        below = o / c if abs(abs(foot[0]) - W) < 1e-6 and foot[1] < 1e-6 and not (form == "sawtooth" and i < len(runs) - 1) else .02; free = form in ("sawtooth", "monitor") and (form == "sawtooth" or i in (0, 3)) ; above = .12 if form == "sawtooth" else -.02 if free else th * np.tan(np.radians(pitch)) * .5
        long = np.hypot(dz, dy) + below + above
        if form == "monitor" and i in (1, 2):
            below = .25; long = np.hypot(dz, dy) + below + above
        with k.at((0, E + foot[1] - below * np.sin(np.radians(pitch)), foot[0] + (-1 if up else 1) * below * c), 180 if up else 0, pitch):
            with k.using(cell=max(k.cell, 2.5), shift=(k.rand(f"roof{i}", 0, 4), 0)):
                k.box((0, th / 2, -long / 2), (2 * X + 2 * o, th, long), *m.roof, along="x")
            if d < 2:
                boxes(k, [(q * (X + o + .02), th / 2, -long / 2, .05, th + .1, long) for q in (-1, 1)], m.trim)
                if p.roof.snow and pitch < 42:
                    drift(k, -X - o + .1, X + o - .1, -long + .15, -.05, th, p.roof.snow, f"roof{i}", 0)
    for a, b in zip(line, line[1:]):                           # upright: a strip of glass
        if abs(b[0] - a[0]) > 1e-6 or abs(b[1] - a[1]) < 1e-6:
            continue
        s = 1 if b[1] > a[1] else -1; lo, hi = sorted((a[1], b[1])); n = max(1, round(2 * X / 2.2)); z = a[0]
        with k.at((0, E + lo, z), 180 if s > 0 else 0):
            quads(k, [rect(-X, 0, X, hi - lo, .02)], ("glass", GLASS, p.roof.lit)); f = .22
            boxes(k, [(0, .1, .03, 2 * X, .3, .1), (0, hi - lo - .08, .03, 2 * X, .2, .1)], m.trim); bars(k, [((x, 0, .05), (x, hi - lo, .05)) for x in np.linspace(-X + .04, X - .04, n + 1)], .09, m.trim, 4, to=1)
    if d < 2 and form in ("gable", "gambrel", "monitor"):
        z, y = max(line, key=lambda q: q[1]); q = th * 1.05; bars(k, [((-X - o, E + y + q, z), (X + o, E + y + q, z))], .4, m.trim, 4, .1)
    _downpipes(k, p, m, E)


def _downpipes(k, p, m, y):
    """Gutter and pipes along the front and the back."""
    if not p.gutters or k.detail == 2:
        return
    X, Z, o = p.length / 2, p.width / 2, p.roof.overhang; n = max(1, round(2 * X / p.bay / 2)); drop = o * np.tan(np.radians(min(58, {"gambrel": 58, "barrel": 2 * p.roof.pitch}.get(p.roof.form, p.roof.pitch)))) if p.roof.form not in ("hip", "barrel") else 0
    for s in (-1, 1):
        if p.roof.form == "sawtooth" and s < 0:
            continue
        g = y - drop + .1; boxes(k, [(0, g, s * (Z + o + .1), 2 * X + 2 * o, .17, .18)], m.trim)
        for i in range(n + 1):
            x = -X + .35 + (2 * X - .7) * i / n; k.pipe([(x, g, s * (Z + o + .08)), (x, g - .4, s * (Z + .12)), (x, .1 - p.floor, s * (Z + .12))], .055, *m.trim, _lod(k, 7, 3), caps=False)


def _snowbanks(k, p, components):
    """What the wind laid against the walls, with the ways to the doors kept open."""
    X, Z, h = p.length / 2 + .25, p.width / 2 + .25, p.drifts; w = h * 2.6
    for side, a, b in (("front", (-X, -Z), (X, -Z)), ("right", (X, -Z), (X, Z)), ("back", (X, Z), (-X, Z)), ("left", (-X, Z), (-X, -Z))):
        long = _extent(p, side); ways = sorted((long / 2 - c.position[0] - c.width / 2 - .9, long / 2 - c.position[0] + c.width / 2 + .9) for c in components
                                               if c.host == side and c.type in ("roller-door", "service-door", "loading-dock", "annex"))
        a, b = np.array([a[0], 0, a[1]]), np.array([b[0], 0, b[1]]); v = (b - a) / np.linalg.norm(b - a); q = .6
        for u0, u1 in (*ways, (long - .6, long)):
            if u0 - q > 2.2:
                n = max(2, int((u0 - q) / 4)); share = h * (.6 if side == "front" else 1)
                _drift(k, [a + v * (q + (u0 - q) * i / n) for i in range(n + 1)], w * (.7 if side == "front" else 1), share, f"bank{side}{q:.1f}")
            q = max(q, u1)
