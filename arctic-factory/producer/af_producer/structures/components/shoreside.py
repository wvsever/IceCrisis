"""Buildings, cranes and cargo for a quay or any other hard standing, in many shapes and colours.

Each draws in its own frame, standing on Y = 0 round the origin, from the settings of its component and nothing else.
`footprint` says how much ground it takes, so that a generator can keep it on the deck and clear of snow.
"""
import numpy as np
from ..design import Choice, Colour, Flag, Group, List, Number, Whole
from ..harbour import GALV, _lod
from . import shipping_container
from .lighting import GLOW, LAMPS, banner, lamp

WOOD, DARK, GLASS = (.62, .55, .46), (.13, .14, .15), (.10, .13, .15)
CLADDING = {"boards": ("painted-boards", .35), "sheet": ("corrugated", .3), "brick": ("brick", .35), "stone": ("masonry", .4), "plaster": ("facade-coating", .2), "timber": ("timber", .5)}
COVERS = {"felt": ("roofing", .4), "sheet": ("corrugated", .35), "turf": ("foliage", .6), "timber": ("timber", .6)}
FORMS = ("flat", "mono", "gable", "gambrel", "barrel")
TYPES = {}


def item(name, footprint, coarsest=2, **fields):
    """Registers a drawing with its fields; footprint(c) gives half its width and half its length."""
    def register(draw):
        TYPES[name] = (draw, footprint, coarsest, fields); return draw
    return register


# ---- buildings -----------------------------------------------------------------------------------------------------
def roof_line(form, half, eave, pitch, round_steps=10):
    """Points of the top of a roof from its eave at -half to that at +half."""
    up = half * np.tan(np.radians(pitch))
    if form == "flat":
        return [(-half, eave), (half, eave)]
    if form == "mono":
        return [(-half, eave), (half, eave + 2 * up)]
    if form == "gable":
        return [(-half, eave), (0, eave + up), (half, eave)]
    if form == "gambrel":                                              # steep below, flat above
        return [(-half, eave), (-half * .62, eave + up * .85), (0, eave + up * 1.25), (half * .62, eave + up * .85), (half, eave)]
    return [(-half * np.cos(a), eave + up * np.sin(a)) for a in np.linspace(0, np.pi, round_steps + 1)]


def _opening(k, w, h, frame, pane, bars=0):
    """Frame and pane on a wall at z = 0 that faces +Z, its foot at the origin."""
    k.box((0, h / 2, .02), (w, h, .05), *pane)
    if k.detail < 2:
        for x in (-w / 2, w / 2):
            k.box((x, h / 2, .04), (.10, h + .1, .10), *frame)
        for y in (0, h):
            k.box((0, y, .04), (w + .1, .10, .10), *frame)
        for i in range(bars) if k.detail == 0 else ():
            k.box((-w / 2 + w * (i + 1) / (bars + 1), h / 2, .05), (.05, h, .05), *frame)


@item("shed", lambda c: (c.width / 2, c.length / 2), width=Number(2, 16, 6), length=Number(2, 40, 10), height=Number(2, 9, 3.4), cladding=Choice(*CLADDING, default="boards"), paint=Colour((.50, .11, .08)),
      gable_paint=Colour(None), trim=Colour((.84, .85, .84)), foundation=Colour((.60, .60, .58)), roof=Group(form=Choice(*FORMS, default="gable"), pitch=Number(0, 50, 32, "degrees"), cover=Choice(*COVERS, default="felt"), paint=Colour((.24, .25, .26)), overhang=Number(0, 1, .3)),
      door=Group(kind=Choice("sliding", "roller", "double", "open", "none", default="sliding"), side=Choice("end", "starboard", "both", default="end"), count=Whole(1, 8, 1), width=Number(.8, 7, 2.8), paint=Colour((.20, .30, .28))),
      windows=Whole(0, 12, 3), lit=Flag(False), sign=Colour(None))
def shed(k, c):
    """Shed or warehouse along Z. Its `end` faces -Z and its `starboard` side +X."""
    X, Z, H, r, d = c.width / 2, c.length / 2, c.height, c.roof, k.detail; surface, wear = CLADDING[c.cladding]; wall = (surface, c.paint, wear); gable = (surface, c.gable_paint or c.paint, wear); trim = ("painted-boards", c.trim, .3)
    upright = "y" if c.cladding in ("boards", "sheet", "timber") else None; line = roof_line(r.form, X, H, r.pitch, _lod(k, 12, 6, 4)); top = lambda x: float(np.interp(x, *zip(*line)))
    k.box((0, .1, 0), (2 * X + .12, .5, 2 * Z + .12), "concrete", c.foundation, .4)
    for s in (-1, 1):
        with k.at((s * X, 0, 0), yaw=90 * s):
            h = line[0 if s < 0 else -1][1]; k.panel((-Z, .3, 0), (Z, .3, 0), (-Z, h, 0), *wall, along=(0, 1, 0) if upright else None)
        with k.at((0, 0, s * Z), yaw=0 if s > 0 else 180):
            ends = [(s * x, y) for x, y in line][::-s]; k.panel((-X, .3, 0), (X, .3, 0), (-X, H, 0), *wall, along=(0, 1, 0) if upright else None)
            o = [(-X, H), (X, H)] + [(x, y) for x, y in ends[::-1] if y > H + 1e-6]
            if len(o) > 2:
                o = sorted(o[2:], key=lambda q: -q[0]); k.poly([(-X, H, 0), (X, H, 0), *[(x, y, 0) for x, y in o]], *gable, along=(0, 1, 0) if upright else None)
    over, thick = r.overhang, .16; cover = (COVERS[r.cover][0], r.paint, COVERS[r.cover][1]); edge = lambda a, b: np.array(a) + (np.array(a) - b) / np.linalg.norm(np.subtract(a, b)) * over
    pts = [tuple(edge(line[0], line[1])), *line[1:-1], tuple(edge(line[-1], line[-2]))]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):                       # roof in its slopes, with boards along the edges
        n = np.array([y0 - y1, x1 - x0]) / np.hypot(x1 - x0, y1 - y0) * thick; k.prism([(x0, y0), (x1, y1), (x1 + n[0], y1 + n[1]), (x0 + n[0], y0 + n[1])], -Z - over, Z + over, *trim, sides=cover, along=(0, 1, 0) if r.cover == "sheet" and abs(y1 - y0) > .2 else None)
    if d < 2 and c.cladding in ("boards", "sheet", "timber"):
        for sx in (-1, 1):
            for sz in (-1, 1):
                h = line[0 if sx < 0 else -1][1]; k.box((sx * X, (h + .3) / 2, sz * Z), (.18, h - .3, .18), *trim)
    door, n, high = c.door, c.door.count, min(H - .35, 3.6) - .3; pane = ("glass", GLOW if c.lit else GLASS, .8 if c.lit else .05)

    def doors(half):
        for i in range(n):
            u = -half + 2 * half * (i + .5) / n
            with k.at((u, .32, 0)):
                if door.kind == "open":
                    _opening(k, door.width, high, trim, ("moulded", (.03, .03, .035), .2)); continue
                _opening(k, door.width, high, trim, (dict(roller="corrugated", sliding="painted-boards", double="painted-boards")[door.kind], door.paint, .35), 0)
                if d == 0 and door.kind == "sliding":
                    k.beam((-door.width / 2 - .2, high + .14, .12), (door.width * 1.1, high + .14, .12), .06, .1, "metal", GALV, .5)
                    for a, b in ((.12, high - .12), (high - .12, .12)):
                        k.beam((-door.width / 2 + .1, a, .06), (door.width / 2 - .1, b, .06), .12, .04, *trim)
                if d == 0 and door.kind == "double":
                    k.box((0, high / 2, .05), (.05, high, .03), *trim); k.box((.14, high * .48, .07), (.04, .2, .05), "metal", GALV, .4)
    if door.kind != "none":
        if door.side in ("end", "both"):
            with k.at((0, 0, -Z), yaw=180):
                doors(X)
        if door.side in ("starboard", "both"):
            with k.at((X, 0, 0), yaw=90):
                doors(Z)
    for s in (-1, 1) if door.side == "end" or door.kind == "none" else (-1,):
        with k.at((s * X, 0, 0), yaw=90 * s):
            for i in range(c.windows if d < 2 else 0):
                with k.at((-Z + 2 * Z * (i + .5) / c.windows, max(1.2, H * .42), 0)):
                    _opening(k, min(1.1, 1.2 * Z / c.windows), 1.0, trim, pane, 1)
    if c.sign and d < 2:
        with k.at((0, 0, -Z), yaw=180):
            k.box((0, high + .62, .06), (min(2 * X - .6, 4.5), .5, .08), "painted-steel", c.sign, .2)


# ---- cranes --------------------------------------------------------------------------------------------------------
def _lattice(k, a, b, w, finish, panels):
    """Square lattice mast or boom from a to b."""
    a, b = np.asarray(a, float), np.asarray(b, float); f = (b - a) / np.linalg.norm(b - a); r = np.cross(f, (0, 0, 1) if abs(f[2]) < .9 else (1, 0, 0)); r /= np.linalg.norm(r); u = np.cross(r, f); corners = [(r * s + u * t) * w / 2 for s, t in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    if k.detail == 2:
        k.beam(a, b, w * .8, w * .8, *finish); return
    for c in corners:
        k.beam(a + c, b + c, w * .12, w * .12, *finish)
    n = panels if k.detail == 0 else max(2, panels // 2)
    for i in range(n):
        p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        for c, e in zip(corners, corners[1:] + corners[:1]):
            k.beam(p + (c if i % 2 else e), q + (e if i % 2 else c), w * .07, w * .07, *finish, caps=False)


def _hook(k, tip, drop, paint):
    k.pipe([tip, np.subtract(tip, (0, drop, 0))], _lod(k, .02, .03, .05), "metal", DARK, .3, 4, caps=False); k.box(np.subtract(tip, (0, drop + .2, 0)), (.34, .5, .24), "painted-steel", paint, .4)


@item("gantry-crane", lambda c: (c.span / 2 + .5, c.wheelbase / 2 + .5), span=Number(4, 24, 9), wheelbase=Number(3, 16, 6), height=Number(5, 30, 11), reach=Number(0, 30, 9), paint=Colour((.10, .28, .46)), cabin=Colour((.84, .85, .84)), boom=Number(0, 80, 0, "degrees"))
def gantry_crane(k, c):
    """Crane on four legs over the lane, with a boom to +X that can be raised, and its trolley, cab and hook."""
    X, Z, H, steel = c.span / 2, c.wheelbase / 2, c.height, ("painted-steel", c.paint, .35); w = .35 + H * .018
    for x in (-X, X):
        for z in (-Z, Z):
            k.beam((x, .6, z), (x, H, z * .72), w, w, *steel); k.box((x, .35, z), (.5, .5, 1.5), "painted-steel", DARK, .5)
            for e in (-.45, .45) if k.detail == 0 else ():
                k.cylinder((x - .14, .24, z + e), (x + .14, .24, z + e), .24, "metal", (.4, .39, .37), .6, 14)
        k.beam((x, 1.1, -Z), (x, 1.1, Z), w * .8, w * .8, *steel); k.beam((x, H, -Z * .72), (x, H, Z * .72), w, w, *steel)
        if k.detail < 2:
            k.beam((x, 1.1, -Z), (x, H * .96, Z * .72), w * .5, w * .5, *steel)
    a = np.radians(c.boom); hinge = np.array([X + .3, H + .2, 0]); tip = hinge + np.array([np.cos(a), np.sin(a), 0]) * c.reach
    for z in (-.9, .9):
        k.beam((-X - 1.2, H + .2, z), (hinge[0], H + .2, z), w * .8, w * 1.3, *steel)
        if c.reach > 1:
            k.beam(hinge + (0, 0, z), tip + (0, 0, z), w * .7, w * 1.1, *steel)
    if c.reach > 1:
        mast = np.array([X, H + c.reach * .45 + 1.5, 0])
        for z in (-.9, .9):
            k.beam((X, H, z), mast + (0, 0, z * .5), w * .6, w * .6, *steel); k.pipe([mast + (0, 0, z * .5), hinge + (tip - hinge) * .85 + (0, .3, z)], .05, *steel, _lod(k, 6, 4, 3)); k.pipe([mast + (0, 0, z * .5), (-X - .8, H + .5, z)], .05, *steel, _lod(k, 6, 4, 3))
    at = hinge + (tip - hinge) * .55 if c.boom < 20 and c.reach > 1 else np.array([0, H + .2, 0]); k.box(at + (0, -.1, 0), (1.5, .6, 1.5), "painted-steel", DARK, .4); _hook(k, at - (0, .4, 0), H * .45, c.paint)
    with k.at((X - 1.6 if c.reach <= 1 else X - 1.2, H - 1.6, 1.0)):
        k.box((0, 0, 0), (1.5, 1.9, 1.5), "painted-steel", c.cabin, .3); k.box((.1, .15, 0), (1.5, .9, 1.3), "glass", GLASS, .05)
    k.box((-X - .2, H + 1.3, 0), (2.4, 1.5, 2.2), "painted-steel", c.cabin, .35)
    if k.detail == 0:
        with k.at((-X, 0, -Z * .9)):
            k.rail([(-.3, H + .7, .2), (-.3, H + .7, Z * 1.6)], .95, .8, *steel, radius=.02)


@item("derrick", lambda c: (.8, .8), height=Number(4, 20, 9), reach=Number(3, 20, 7.5), luff=Number(10, 75, 42, "degrees"), slew=Number(-360, 360, 0, "degrees"), lattice=Flag(True), paint=Colour((.56, .11, .08)), hook=Colour((.82, .61, .12)))
def derrick(k, c):
    """Mast with a long boom on ropes, as on old quays. `slew` turns the boom from -Z."""
    steel = ("painted-steel", c.paint, .45); H = c.height; w = .28 + H * .025; k.box((0, .15, 0), (1.5, .3, 1.5), "concrete", (.6, .6, .58), .4)
    bar = (lambda a, b, n: _lattice(k, a, b, w, steel, n)) if c.lattice else (lambda a, b, n: k.cylinder(a, b, w * .5, *steel, _lod(k, 14, 7, 4), top=w * .36))
    bar((0, .3, 0), (0, H, 0), max(4, int(H / w / 1.3)))
    with k.at(yaw=c.slew):
        a = np.radians(c.luff); foot = np.array([0, 1.4, -w * .7]); tip = foot + np.array([0, np.sin(a), -np.cos(a)]) * c.reach; bar(foot, tip, max(4, int(c.reach / w / 1.3)))
        for x in (-.1, .1) if k.detail < 2 else (0,):
            k.pipe([(x, H, 0), tip + (x, 0, 0)], _lod(k, .018, .03, .04), "metal", DARK, .3, 4, caps=False)
        _hook(k, tip, max(1.0, tip[1] - 2.2), c.hook); k.box((0, 1.1, .75), (1.1, 1.0, .9), "painted-steel", DARK, .45)
        if k.detail < 2:
            k.cylinder((-.4, 1.25, .2), (.4, 1.25, .2), .28, "metal", (.35, .33, .31), .5, _lod(k, 16, 7))


# ---- marks ---------------------------------------------------------------------------------------------------------
@item("beacon", lambda c: (c.width / 2 + .2, c.width / 2 + .2), height=Number(2, 20, 6), width=Number(.6, 5, 1.6), form=Choice("round", "square", "octagon", "lattice", default="round"), bands=List(Colour(), 1, 8, ((.84, .85, .84), (.56, .11, .08), (.84, .85, .84))),
      light=Colour((.35, .85, .45)), cap=Colour((.56, .11, .08)))
def beacon(k, c):
    """Small light tower in bands of colour, from the foot up."""
    r, H, m = c.width / 2, c.height, len(c.bands); sides = {"round": _lod(k, 24, 12, 7), "square": 4, "octagon": 8, "lattice": 4}[c.form]; turn = 45 if sides == 4 else 22.5; taper = lambda y: r * (1 - .38 * y / H) * (1.18 if sides == 4 else 1)
    k.cylinder((0, -.05, 0), (0, .22, 0), r * 1.3, "concrete", (.62, .62, .60), .4, max(sides, 8))
    for i, paint in enumerate(c.bands):
        y0, y1 = .2 + (H - .2) * i / m, .2 + (H - .2) * (i + 1) / m
        if c.form == "lattice" and k.detail < 2:
            for a in range(4):
                p = lambda y, j: (taper(y) * np.cos(np.pi * (.25 + j / 2)), y, taper(y) * np.sin(np.pi * (.25 + j / 2))); f = ("painted-steel", paint, .35)
                k.beam(p(y0, a), p(y1, a), .11, .11, *f); k.beam(p(y0, a), p(y1, a + 1), .06, .06, *f); k.beam(p(y1, a), p(y1, a + 1), .07, .07, *f)
        else:
            k.lathe([(taper(y0), y0), (taper(y1), y1)], "painted-steel" if c.form != "square" else "painted-boards", paint, .3, sides, turn=turn, crease=35 if c.form == "round" else 10)
    t = taper(H); k.cylinder((0, H, 0), (0, H + .1, 0), t * 1.35, "painted-steel", c.cap, .3, max(sides, 8)); k.cylinder((0, H + .1, 0), (0, H + .1 + t * 1.1, 0), t * .55, "glass", c.light, .9, _lod(k, 16, 8, 6))
    k.lathe([(t * .8, H + .1 + t * 1.1), (t * .5, H + .15 + t * 1.6), (0, H + .2 + t * 1.9)], "painted-steel", c.cap, .3, _lod(k, 16, 8, 6))
    if k.detail == 0:
        n = 12; ring = [(t * 1.25 * np.cos(a), H + .1, t * 1.25 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]; k.rail(ring, .8, .6, "painted-steel", c.cap, .3, radius=.016, closed=True)


@item("lamp", lambda c: (.3, .3), style=Choice(*LAMPS, default="lantern"), height=Number(2, 20, 4), paint=Colour((.06, .06, .065)))
def post_lamp(k, c):
    lamp(k, c.style, c.height, c.id, c.paint)


@item("flag", lambda c: (.3, .3), height=Number(2, 15, 7), colours=List(Colour(), 1, 6, ((.56, .11, .08), (.84, .85, .84), (.09, .22, .42))), kind=Choice("flag", "banner", default="flag"))
def flag(k, c):
    banner(k, c.height, c.colours, c.kind, c.id)


# ---- cargo ---------------------------------------------------------------------------------------------------------
@item("containers", lambda c: (c.rows * 1.28, shipping_container.LENGTH[c.feet] / 2 + .1), feet=Choice(10, 20, 40, default=20), colours=List(Colour(), 1, 24), rows=Whole(1, 5, 2), tiers=Whole(1, 4, 2), gaps=Number(0, 1, 0, "share of the top tier left empty"), wear=Number(0, 1, .32))
def containers(k, c):
    """Block of containers along Z: `rows` beside each other and `tiers` high, taking the colours in turn."""
    n = 0
    for t in range(c.tiers):
        for r in range(c.rows):
            paint = c.colours[n % len(c.colours)]; n += 1
            if t and t == c.tiers - 1 and k.rand(f"{c.id}gap{r}") < c.gaps:
                continue
            with k.at(((r - (c.rows - 1) / 2) * 2.55 + k.rand(f"{c.id}x{n}", -.03, .03), t * 2.60, k.rand(f"{c.id}z{n}", -.08, .08)), yaw=k.rand(f"{c.id}y{n}", -.5, .5) + 180 * (k.rand(f"{c.id}e{n}") > .5)):
                shipping_container.draw(k, paint, f"{c.id}{n}", c.wear, c.feet)


@item("cable-reel", lambda c: (c.radius, c.width / 2 + .1), radius=Number(.4, 2.5, 1), width=Number(.4, 2.5, 1), cable=Colour((.08, .08, .09)), wood=Colour(WOOD))
def cable_reel(k, c):
    """Drum of cable on its rims, rolling along X."""
    r, w, sides = c.radius, c.width / 2, _lod(k, 28, 14, 8); k.cylinder((0, r, -w), (0, r, w), r * .8, "moulded", c.cable, .4, sides)
    for s in (-1, 1):
        k.cylinder((0, r, s * w - .05), (0, r, s * w + .05), r, "timber", c.wood, .5, sides)
        for i in range(8) if k.detail == 0 else ():
            a = i * np.pi / 4; k.cylinder((r * .6 * np.cos(a), r + r * .6 * np.sin(a), s * (w + .05)), (r * .6 * np.cos(a), r + r * .6 * np.sin(a), s * (w + .08)), .035, "metal", GALV, .5, 6)
    k.box((-r * .6, .07, 0), (.25, .14, 2 * w), "timber", c.wood, .6); k.box((r * .6, .07, 0), (.25, .14, 2 * w), "timber", c.wood, .6)


@item("lumber", lambda c: (c.width / 2, c.length / 2), width=Number(.6, 4, 1.3), height=Number(.3, 3, 1.1), length=Number(1, 12, 4.5), logs=Flag(False), wood=Colour((.80, .66, .46)), wrap=Colour(None))
def lumber(k, c):
    """Bundle of sawn boards along Z, or a pile of logs; `wrap` is the colour of a foil round it."""
    w, h, L = c.width, c.height, c.length
    for z in (-L * .32, L * .32):
        k.box((0, .05, z), (w, .1, .12), "timber", WOOD, .6)
    if c.wrap:
        k.box((0, .1 + h / 2, 0), (w, h, L), "moulded", c.wrap, .25)
        for z in (-L * .3, 0, L * .3) if k.detail < 2 else ():
            k.box((0, .1 + h / 2, z), (w + .03, h + .03, .05), "moulded", DARK, .3)
    elif c.logs:
        r = _lod(k, .13, .18, .3); n = max(2, int(w / (2 * r)))
        for j in range(max(1, int(h / (1.75 * r)))):
            for i in range(max(1, n - j)):
                key = f"{c.id}{j}-{i}"; x = (i - (n - j - 1) / 2) * 2 * r; q = r * k.rand(key, .82, 1.0); e = k.rand(key + "z", -.15, .15); k.cylinder((x, .1 + r + j * 1.75 * r, -L / 2 + e), (x, .1 + r + j * 1.75 * r, L / 2 + e), q, "timber", tuple(v * k.rand(key + "t", .55, .8) for v in c.wood), .7, _lod(k, 10, 6, 4))
    else:
        n, m = _lod(k, (max(2, int(w / .16)), max(2, int(h / .07))), (3, 4), (1, 1))
        for j in range(m):
            for i in range(n):
                g = k.rand(f"{c.id}{j}-{i}", .84, 1.08); e = k.rand(f"{c.id}{j}-{i}z", -.05, .05)
                k.beam((-w / 2 + w * (i + .5) / n, .1 + h * (j + .5) / m, -L / 2 + e), (-w / 2 + w * (i + .5) / n, .1 + h * (j + .5) / m, L / 2 + e), w / n * .94, h / m * .88, "timber", tuple(v * g for v in c.wood), .4)


@item("tank", lambda c: (c.radius + .2, c.length / 2 + .2 if c.lying else c.radius + .2), radius=Number(.4, 4, 1.1), length=Number(1, 12, 4), lying=Flag(True), paint=Colour((.84, .85, .84)), band=Colour(None))
def tank(k, c):
    """Fuel or water tank: lying on saddles along Z, or standing."""
    r, L, sides = c.radius, c.length, _lod(k, 28, 14, 8); steel = ("painted-steel", c.paint, .35); dome = [(0, 0), (r * .6, r * .08), (r * .92, r * .2), (r, r * .36), (r, L - r * .36), (r * .92, L - r * .2), (r * .6, L - r * .08), (0, L)]
    if c.lying:
        k.lathe(dome, *steel, sides, (0, r + .35, -L / 2), (0, 0, 1), 40)
        for z in (-L * .28, L * .28):
            k.box((0, (r * .5 + .35) / 2, z), (r * 1.5, r * .5 + .35, .25), "concrete", (.62, .62, .60), .4)
    else:
        k.box((0, .08, 0), (2 * r + .3, .16, 2 * r + .3), "concrete", (.62, .62, .60), .4); k.lathe([(r, 0), (r, L), (r * .6, L + r * .16), (0, L + r * .22)], *steel, sides, (0, .16, 0), crease=30)
    if c.band:
        if c.lying:
            k.lathe([(r + .012, -.25), (r + .012, .25)], "painted-steel", c.band, .3, sides, (0, r + .35, 0), (0, 0, 1))
        else:
            k.lathe([(r + .012, L * .6), (r + .012, L * .6 + .5)], "painted-steel", c.band, .3, sides, (0, .16, 0))
    if k.detail < 2:
        k.cylinder((0, (2 * r if c.lying else L + r * .2) + .25, 0), (0, (2 * r if c.lying else L + r * .2) + .5, 0), .22, *steel, _lod(k, 14, 7)); k.pipe([(r * .5, .5, L * .3 if c.lying else r), (r * .5, .25, (L / 2 if c.lying else r) + .1)], .05, "metal", GALV, .4, 6)
