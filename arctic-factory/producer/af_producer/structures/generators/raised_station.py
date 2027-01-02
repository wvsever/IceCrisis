"""Raised research stations: long halls with bevelled edges and narrowing ends on adjustable legs, so that the snow blows through below.

The parameters describe the main hall, which lies along X, a `hall` another one and a `link` the corridor between two of them. Every hall
has the hosts front (-Z), back, left, right and roof, in its own frame. On a wall `x` runs from its middle to the right as seen from
outside; on a roof `position` is [x, height above it, z]. The first floor lies at clearance + underBevel.rise. `round` bends a bevel; with
a wide inset the hull becomes a tube or a barrel. `leg.base` is how far the
piers under the feet go down: a scene sets the station on the highest point of rough rock, and from 2 m they are of concrete.
"""
from types import SimpleNamespace
import numpy as np
from ..components import shaded, walls as w
from ..components.access import steel_stairs
from ..components.rooftop import ROOF_TYPES, flat_snow
from ..design import Choice, Finish, Flag, Group, List, Number, Point, Text, Whole, component_type, generator
from ..harbour import _loft
from ..houses_snow import pillow
from ..shapes import drift

SIDES = {"front": (180, 0, -1), "right": (90, 1, 0), "back": (0, 0, 1), "left": (-90, -1, 0)}
HALL = dict(length=Number(6, 90, 24), width=Number(4, 20, 8), storeys=Whole(1, 4, 1), nose=Number(0, 8, 1.6), taper=Number(.5, 1, .8, "share"), legs=Whole(2, 14, 4), roofRail=Flag(True))
ON_WALL = ("glazing", "windows", "window", "door", "accent", "sign", "fins", "band", "mosaic", "bay", "sunshade", "louvres")
STAIR = .19


class Hall:
    def __init__(self, name, v, p, centre=(0.0, 0.0), yaw=0.0, shell=None):
        self.id, self.v, self.centre, self.yaw, self.shell = name, v, centre, yaw, shell
        under, over = p.underBevel, p.topBevel
        self.y0 = p.clearance; self.low = self.y0 + under.rise; self.floors = tuple((self.low + i * p.storeyHeight, p.storeyHeight) for i in range(v.storeys))
        self.top = self.low + v.storeys * p.storeyHeight; self.y1 = self.top + over.rise
        self.h, self.b = v.length / 2, v.width / 2; self.flat = self.h - v.nose; self.under, self.over = under, over
        self.section = [(self.b - under.inset, self.y0), (self.b, self.low), (self.b, self.top), (self.b - over.inset, self.y1)]
        s, m = v.taper, (self.y0 + self.y1) / 2; self.small = lambda y: m + (y - m) * s
        self.end = [(z * s, self.small(y)) for z, y in self.section]
        q = np.radians(np.linspace(0, 90, 7)); self.belly = [(self.b - under.inset * (1 - np.sin(t)), self.y0 + under.rise * (1 - np.cos(t))) for t in q] if under.round else self.section[:2]
        self.crown = [(self.b - over.inset * (1 - np.sin(t)), self.y1 - over.rise * (1 - np.cos(t))) for t in q[::-1]] if over.round else self.section[2:]       # both from below
        self.walls = {}
        for side, (turn, nx, nz) in SIDES.items():
            if nz:
                floors, half, low, top = self.floors, self.flat, self.low, self.top
            else:
                floors, half, low, top = tuple((self.small(y), q * s) for y, q in self.floors), self.b * s, self.small(self.low), self.small(self.top)
            self.walls[side] = w.Wall(f"{name}.{side}", (nx * self.h, nz * self.b), turn, half, floors, low, top, low)

    def world(self, x, z):
        a = np.radians(self.yaw); return self.centre[0] + x * np.cos(a) + z * np.sin(a), self.centre[1] - x * np.sin(a) + z * np.cos(a)

    def frame(self, k):
        return k.at((self.centre[0], 0, self.centre[1]), yaw=self.yaw)

    def corners(self):
        return np.array([self.world(x, z) for x, z in ((-self.h, -self.b), (self.h, -self.b), (self.h, self.b), (-self.h, self.b))])


def apart(a, b):
    """Whether two rectangles on the ground leave each other free."""
    a, b = a.corners(), b.corners()
    for q in (a, b):
        for i in range(2):
            n = q[i + 1] - q[i]; n = n / np.linalg.norm(n); u, v = a @ n, b @ n
            if u.max() <= v.min() + .05 or v.max() <= u.min() + .05:
                return True
    return False


def plan(parameters, components):
    """Halls, links and walls with their openings, and what is wrong with them."""
    p, problems = parameters, []; halls = {"main": Hall("main", p, p)}
    for c in components:
        if c.type == "hall":
            halls[c.id] = Hall(c.id, c, p, (c.position[0], c.position[2]), c.rotation[0], c.finish)
            if c.position[1] or any(c.rotation[1:]):
                problems.append(f"{c.id}: a hall turns about the vertical only, and its height is that of the station")
    for h in halls.values():
        if h.flat < 2 or min(h.b - h.under.inset, h.b - h.over.inset) < (.3 if h.under.round or h.over.round else 1) or h.v.taper < 1 and h.v.nose < .2:
            problems.append(f"{h.id}: too short or too narrow for its nose, its taper and its bevels")
    for a in halls.values():
        problems += [f"{a.id} and {b.id} run into each other" for b in halls.values() if a.id < b.id and not apart(a, b)]
    walls = {wall.host: wall for h in halls.values() for wall in h.walls.values()}; on = {name: [] for name in (*walls, *(f"{h}.roof" for h in halls))}; links = []
    for c in components:
        if c.type == "hall":
            continue
        if c.type == "link":
            ends = []
            for name in (c["from"], c["to"]):
                hall, _, side = name.rpartition(".")
                if hall not in halls or side not in SIDES:
                    problems.append(f"{c.id}: {name} is not a wall of a hall"); break
                h, wall = halls[hall], walls[name]; x, z = wall.place; ends.append((*h.world(x, z), wall.floors[0][0]))
                wall.covers.append((-c.width / 2 - .15, wall.low - 1, c.width / 2 + .15, wall.floors[0][0] + c.height + .15))
            if len(ends) == 2:
                long = float(np.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1])); links.append((c, *ends))
                if not .8 <= long <= 40:
                    problems.append(f"{c.id}: {long:.1f} m between {c['from']} and {c['to']}; a link is from 0.8 to 40 m long")
            continue
        if c.host not in on or c.host in walls and c.type not in ON_WALL or c.host not in walls and c.type in {t.name for t in w.WALL_TYPES}:
            problems.append(f"{c.id}: there is no place for a {c.type} on {c.host or 'nothing; give a host'}"); continue
        if c.host in walls and (any(c.position) or any(c.rotation)):
            problems.append(f"{c.id}: on a wall x and storey say where it is, not position or rotation")
        if c.type == "door" and c.host.rpartition(".")[2] not in ("front", "back"):
            problems.append(f"{c.id}: a door with its stairs belongs on the front or the back of a hall")
        if c.host not in walls:
            h = halls[c.host[:-5]]
            if abs(c.position[0]) > h.flat or abs(c.position[2]) > h.b - h.over.inset:
                problems.append(f"{c.id}: it stands beyond the edge of {c.host}")
        on[c.host].append(c)
    for name, wall in walls.items():
        problems += w.lay(wall, on[name])
    return SimpleNamespace(halls=halls, walls=walls, on=on, links=links, problems=problems)


def check(parameters, components, materials):
    return plan(parameters, components).problems


def _face(k, points, out, finish):
    """A flat face, turned so that it looks along `out`."""
    q = np.array(points, float); n = np.cross(q - q[0], np.roll(q, -1, 0) - q[0]).sum(0)
    if np.linalg.norm(n) > 1e-6:
        k.poly(points if n @ np.array(out, float) > 0 else points[::-1], *finish)


def rounded(k, h, looks):
    """Belly, crown and ends of a hull whose bevels are bent: smooth sheets along the hall, and over its nose."""
    small = lambda line: [(z * h.v.taper, h.small(y)) for z, y in line]; flat, nose = h.flat, h.v.nose > .01
    for line, name in ((h.belly, "belly"), (h.crown, "crown"), (h.section[1:3], "nose")):
        for s in (-1, 1):                                                   # rows run up, columns to the right as seen from outside
            rows = lambda e, far: [[(e * x, y, s * z) for x, (z, y) in ((flat, a), (far, b))] for a, b in zip(line, small(line))]
            if name != "nose":
                k.grid(np.array([[(-s * flat * q, y, s * z) for q in (1, -1)] for z, y in line]), *looks[name], crease=40)
            for e in (-1, 1) if nose else ():
                g = np.array(rows(e, h.h)); k.grid(g[:, ::-1] if e * s < 0 else g, *looks[name], crease=40)
    for line, name, level in ((h.belly, "belly", 0), (h.crown, "roof", -1)):  # what closes it below and above, over the nose too
        (z0, y0), (z1, y1) = line[level], small(line)[level]
        for e in (-1, 1) if nose else ():
            q = [(e * flat, y0, -z0), (e * flat, y0, z0), (e * h.h, y1, z1), (e * h.h, y1, -z1)]; _face(k, q, (0, -1 if level == 0 else 1, 0), looks[name])


def shell(k, s, h, p, looks):
    """The outside of one hall in its own frame: walls, bevels, ends and roof."""
    d = k.detail; r = .007 if d == 0 else .012; bent = h.under.round or h.over.round
    bevels = ((h.y0, -h.under.inset, h.low, 0, looks["belly"]), (h.top, 0, h.y1, -h.over.inset, looks["crown"]))
    for side, (turn, nx, nz) in SIDES.items():
        wall = h.walls[side]; w.draw(k, wall, looks, p.panels, p.cladding, p.upperFrom, p.band)
        with wall.frame(k):
            if nz:
                for a, za, b, zb, finish in () if bent else bevels:
                    k.panel((-wall.half, a, za), (wall.half, a, za), (-wall.half, b, zb), *finish)
                    for i in range(1, int(2 * wall.half / p.panels - .1) + 1) if d < 2 and p.panels else ():
                        u = i * p.panels - wall.half; o = np.array([0, -(zb - za), b - a]); o = o / np.linalg.norm(o) * .004
                        k.panel((u - r, a + o[1], za + o[2]), (u + r, a + o[1], za + o[2]), (u - r, b + o[1], zb + o[2]), *shaded(finish, .62))
            else:
                if bent:
                    for line, name in ((h.belly, "belly"), (h.crown, "crown")):
                        q = [(z * h.v.taper, h.small(y)) for z, y in line]; k.poly([*((-z, y, 0) for z, y in (q if name == "crown" else q[::-1])), *((z, y, 0) for z, y in (q[::-1] if name == "crown" else q))][::-1 if name == "crown" else 1], *looks[name])
                    continue
                (z0, y0), (z1, y1), (z2, y2), (z3, y3) = h.end
                k.poly([(-z0, y0, 0), (z0, y0, 0), (z1, y1, 0), (-z1, y1, 0)], *looks["belly"]); k.poly([(-z2, y2, 0), (z2, y2, 0), (z3, y3, 0), (-z3, y3, 0)], *looks["crown"])
    (b0, y0), *_, (b1, y1) = h.section
    k.panel((-h.flat, y0, -b0), (h.flat, y0, -b0), (-h.flat, y0, b0), *looks["belly"]); k.panel((-h.flat, y1, b1), (h.flat, y1, b1), (-h.flat, y1, -b1), *looks["roof"])
    if bent:
        rounded(k, h, looks)
    elif h.v.nose > .01:
        full, small = ([*q, *((-z, y) for z, y in q[::-1])] for q in (h.section, h.end)); parts = ("belly", "nose", "crown", "roof", "crown", "nose", "belly", "belly"); middle = np.array([0, (h.y0 + h.y1) / 2, 0])
        for e in (-1, 1):
            for i, name in enumerate(parts):
                j = (i + 1) % len(full); quad = [(e * h.flat, full[i][1], full[i][0]), (e * h.h, small[i][1], small[i][0]), (e * h.h, small[j][1], small[j][0]), (e * h.flat, full[j][1], full[j][0])]
                _face(k, quad, (np.mean(quad, 0) - middle) * (.01, 1, 1) + (e * .01, 0, 0), looks[name])
    if p.snow.roof:
        flat_snow(k, -h.flat, -b1, h.flat, b1, y1, p.wind, p.snow.roof, f"{h.id}roof", walled=False)
    if h.v.roofRail:
        a, b = h.flat - .15, b1 - .12; k.rail([(-a, y1, -b), (a, y1, -b), (a, y1, b), (-a, y1, b)], 1.0, 2.0, closed=True)
    if d == 0:
        for s_ in (-1, 1):
            with k.at((0, 0, s_ * h.b), yaw=0 if s_ > 0 else 180):
                k.icicles((-h.flat, h.low - .01, .0), (h.flat, h.low - .01, .0), .22, f"{h.id}ice{s_}", .12, .25)


def legs(k, h, p, looks):
    """Pairs of legs that can be jacked up as the snow rises: a sleeve, the piston in it, a collar in signal yellow and a broad foot."""
    d = k.detail; n = (16, 8, 4)[d]; y0, r = h.y0, p.leg.radius; z0 = h.b - h.under.inset - .35; far = h.flat - .9
    if p.leg.style != "piston":
        other_legs(k, h, p, looks, far, z0); return
    for x in np.linspace(-far, far, h.v.legs):
        for s in (-1, 1):
            top, foot = np.array([x, y0 + .15, s * z0]), np.array([x, .10, s * (z0 + p.leg.splay)]); mid = foot + (top - foot) * .52
            k.cylinder(mid, top, r * 1.3, *looks["leg"], n); k.cylinder(foot - (0, .05, 0), mid, r, *w.STEEL, n, caps=False)
            k.box((foot[0], .0, foot[2]), (r * 8, .26, r * 8), *looks["leg"])
            k.cylinder((foot[0], -p.leg.base, foot[2]), (foot[0], 0, foot[2]), r * 1.6, *looks["leg"], n)
            if p.leg.base > 2:                                              # cast in concrete as wide as the foot: it stands free where the rock falls away
                k.box((foot[0], -p.leg.base / 2 - .06, foot[2]), (r * 8, p.leg.base - .12, r * 8), *looks["foundation"], skip="+y-y")
            if d < 2:
                way = (top - foot) / np.linalg.norm(top - foot); k.cylinder(mid - way * .16, mid + way * .16, r * 1.55, *looks["collar"], n)
                k.cylinder((x, y0 - .10, s * z0), (x, y0, s * z0), r * 2.2, *looks["leg"], n); pillow(k, (foot[0], .13, foot[2]), (r * 7, r * 7), .10, f"foot{x:.1f}{s}")
        if d < 2 and p.clearance > 1.4:
            k.pipe([(x, y0 - .15, -z0), (x, .9, z0 + p.leg.splay * .3)], .035, *w.STEEL, (6, 3)[d]); k.box((x, y0 - .10, 0), (.22, .20, 2 * z0), *looks["leg"], skip="+y")
    if d == 0:                                                              # lagged pipes, a cable tray and lamps under the floor
        for z, q in ((-.45, .15), (.0, .11)):
            k.pipe([(-far, y0 - .38, z), (far, y0 - .38, z)], q, "moulded", (.62, .63, .63), .3, 10)
        k.box((0, y0 - .32, .55), (2 * far, .06, .34), *w.STEEL)
        for x in np.arange(-far + 2, far - 1, 5.0):
            k.box((x, y0 - .06, z0 * .7), (.5, .08, .16), "glass", (1, .92, .76), .9, skip="+y")


def other_legs(k, h, p, looks, far, z0):
    """Columns set in the ground, pairs of struts that lean together to a V, or legs on long skis that can be towed."""
    d, style, y0, r = k.detail, p.leg.style, h.y0, p.leg.radius; n = (16, 8, 4)[d]; xs = np.linspace(-far, far, h.v.legs); base = p.leg.base
    for s in (-1, 1):
        foot = s * (z0 + p.leg.splay)
        for x in xs:
            if style == "columns":
                k.cylinder((x, -base, foot), (x, y0 + .15, s * z0), r * 1.2, *looks["leg"], n); k.cylinder((x, y0 - .12, s * z0), (x, y0 + .02, s * z0), r * 2.2, *looks["leg"], n)
            elif style == "v":
                spread = min(1.6, .42 * 2 * far / max(1, h.v.legs - 1), y0 * .6)
                for q in (-1, 1):
                    k.cylinder((x, .15, foot), (x + q * spread, y0 + .12, s * z0), r * .85, *looks["leg"], n)
                k.box((x, .0, foot), (r * 8, .34, r * 8), *looks["foundation"]); k.box((x, -base / 2 - .1, foot), (r * 7, base - .1, r * 7), *looks["foundation"], skip="+y-y"); k.cylinder((x, .17, foot), (x, .42, foot), r * 1.5, *looks["collar"], n)
            else:
                k.cylinder((x, .2, foot), (x, y0 + .15, s * z0), r * 1.1, *looks["leg"], n); k.cylinder((x, y0 * .42, s * (z0 + p.leg.splay * .58)), (x, y0 * .42 + .3, s * (z0 + p.leg.splay * .58)), r * 1.5, *looks["collar"], n)
                if d < 2:
                    k.pipe([(x - .9, .25, foot), (x, y0 * .6, s * (z0 + p.leg.splay * .4)), (x + .9, .25, foot)], r * .4, *looks["leg"], (8, 4)[d])
        if style == "skis":                                                 # turned up at both ends, and sunk a little into the snow
            half = far + .9; wide = max(.9, r * 6); line = [(-half - .9, .75), (-half - .35, .28), (-half, .10), (half, .10), (half + .35, .28), (half + .9, .75)]
            for (a, ya), (b, yb) in zip(line, line[1:]):
                k.beam((a, ya, foot), (b, yb, foot), wide, .14, *looks["collar"])
            k.box((0, .25, foot), (2 * half, .2, wide * .35), *looks["leg"], skip="-y"); k.box((0, -.15, foot), (2 * half, .34, wide * .8), "snow", (1, 1, 1), 0, skip="-y+y")
    for x in xs if d < 2 else ():
        k.box((x, y0 - .10, 0), (.22, .20, 2 * z0), *looks["leg"], skip="+y")


def flight(k, x, z, top, looks, wide, steps):
    steel_stairs(k, x, z, top, looks, wide, steps)
    if k.detail:                                                            # most of the treads are gone there; this keeps the flight closed
        k.beam((x, top - .16, z), (x - steps * .245, -.16, z), wide - .1, .05, *looks["tread"])


def stairs(k, o, looks, base=1.0):
    """A grating landing before a door and a steel flight down, in the frame of the wall."""
    y, wide, out, d = o.y, 1.15, 1.45, k.detail; side = o.w / 2 + .45; n = max(3, int(np.ceil(y / STAIR))); finish = {"string": looks["leg"], "tread": w.STEEL}
    k.box((o.u, y - .05, out / 2), (2 * side, .09, out), *w.STEEL)
    for q in (-1, 1):
        k.cylinder((o.u + q * (side - .07), -base, out - .08), (o.u + q * (side - .07), y - .08, out - .08), .055, *looks["leg"], (10, 5, 3)[d])
        if d < 2:
            k.pipe([(o.u + q * (side - .07), y - 1.0, out - .08), (o.u + q * (side - .07), y - .1, .05)], .03, *looks["leg"], (6, 3)[d])
    way = o.c.stair; z = out - wide / 2 - .04
    if way == "out":
        k.rail([(o.u - side, y, .05), (o.u - side, y, out)], 1.05); k.rail([(o.u + side, y, .05), (o.u + side, y, out)], 1.05)
        with k.at((o.u, 0, out), yaw=90):
            flight(k, 0, 0, y, finish, wide, n)
        return out + n * .245
    s = -1 if way == "left" else 1
    k.rail([(o.u - s * side, y, .05), (o.u - s * side, y, out), (o.u + s * side, y, out)], 1.05)
    with k.at((o.u, 0, 0)):
        if s < 0:
            flight(k, -side, z, y, finish, wide, n)
        else:
            with k.mirror("x"):
                flight(k, -side, z, y, finish, wide, n)
    return out


def link(k, c, a, b, looks):
    """A closed corridor with folding joints at both ends, on its own legs if it is long."""
    d = k.detail; a, b = (np.array([q[0], q[2], q[1]]) for q in (a, b)); long = float(np.hypot(*(b - a)[[0, 2]])); yaw = float(np.degrees(np.arctan2(b[0] - a[0], b[2] - a[2]))); rise = float(b[1] - a[1])
    W, H, n = c.width / 2, c.height / 2, (28, 12, 8)[d]
    with k.at(tuple(a), yaw=yaw):
        y = lambda z: H - .06 + rise * z / long
        _loft(k, [(-.25, 0, y(0), W, H), (long + .25, 0, y(long), W, H)], *c.finish, n, 7, 30)
        fold = min(.9, long * .3)
        for z0 in ((.02, long - fold - .02) if d < 2 else ()):              # bellows
            m = (7, 3)[d]
            for i in range(m):
                z = z0 + fold * (i + .5) / m; _loft(k, [(z - fold / m * .32, 0, y(z), W + .09, H + .09), (z + fold / m * .32, 0, y(z), W + .09, H + .09)], *w.DARK, n, 7, 30)
        if d < 2 and long > 3.4:
            m = max(1, int((long - 2 * fold) / 2.6))
            for i in range(m):
                z = fold + (i + .5) * (long - 2 * fold) / m
                for s in (-1, 1):
                    with k.at((s * (W + .005), y(z) + .15, z), yaw=90 * s):
                        k.box((0, 0, 0), (.86, .66, .06), *looks["frame"]); w.window_proxy(k, -.36, -.26, .36, .26, .034, lit=k.rand((c.id, i)) < .5, key=(c.id, s, i))
        pillow(k, (0, y(long / 2) + H - .03, long / 2), (1.3 * W, long - .4), .16, f"{c.id}snow") if abs(rise) < .1 else None
        m = int(long / 7)
        for i in range(m):
            z = (i + 1) * long / (m + 1)
            for s in (-1, 1):
                k.cylinder((s * W * .7, -a[1] - 1, z), (s * W * .7, y(z) - H + .1, z), .09, *looks["leg"], (10, 6, 4)[d])


@generator("raised-station", parameters=dict(
    **HALL, storeyHeight=Number(2.5, 4, 3.0), clearance=Number(1, 8, 3.0), underBevel=Group(inset=Number(.05, 9, 1.1), rise=Number(.1, 4, .8), round=Flag(False)), topBevel=Group(inset=Number(.05, 9, .7), rise=Number(.1, 4, .5), round=Flag(False)),
    cladding=Choice(*w.CLADDINGS, default="panels"), upperFrom=Whole(2, 4, 2), band=Number(0, 1, 0),
    leg=Group(style=Choice("piston", "columns", "v", "skis", default="piston"), radius=Number(.1, .6, .2), splay=Number(0, 2, .35), base=Number(.3, 8, 1.3)), panels=Number(0, 6, 1.5), wind=Point((-.6, -.8), 2), snow=Group(roof=Number(0, .6, .12), drifts=Number(0, 2.5, .7))),
    materials=dict(facade=Finish("facade-coating", (.56, .10, .07), .15), belly=Finish("painted-steel", (.30, .32, .34), .25), crown=Finish("facade-coating", (.80, .81, .81), .15), foundation=Finish("concrete", (.58, .58, .57), .3),
                   frame=Finish("moulded", (.13, .14, .15), .15), trim=Finish("painted-steel", (.16, .17, .18), .15), door=Finish("painted-steel", (.82, .83, .82), .2), accent=Finish("facade-coating", (.84, .845, .84), .12),
                   spandrel=Finish("moulded", (.12, .14, .16), .1), ledge=Finish("painted-steel", (.34, .35, .36), .15), roof=Finish("painted-steel", (.46, .48, .49), .25), plant=Finish("painted-steel", (.70, .72, .73), .2),
                   dome=Finish("moulded", (.88, .89, .89), .2), leg=Finish("painted-steel", (.28, .30, .32), .35), collar=Finish("painted-steel", (.80, .58, .12), .3),
                   upper="facade", nose="facade", shutters="trim"),               # the storeys from upperFrom on, the narrowing ends
    components=(component_type("hall", hosts=(*SIDES, "roof"), **HALL, finish=w.Material("facade")), component_type("link", **{"from": Text(), "to": Text()}, width=Number(1.4, 5, 2.2), height=Number(2, 4, 2.5), finish=w.Material("belly")),
                *(t for t in w.WALL_TYPES if t.name in ON_WALL), *ROOF_TYPES),
    hosts=tuple(f"main.{s}" for s in (*SIDES, "roof")), check=check, uses=("exploration", "survival", "adventure"))
def raised_station(k, parameters, components, materials):
    p, s = parameters, plan(parameters, components)
    for name, h in s.halls.items():
        own = h.shell and h.shell != materials.facade; looks = {**materials, **(dict(facade=h.shell, upper=h.shell, nose=h.shell) if own else {})}
        with h.frame(k):
            shell(k, s, h, p, looks); legs(k, h, p, looks)
            for c in s.on[f"{name}.roof"]:
                with k.at((c.position[0], h.y1 + c.position[1], c.position[2]), *c.rotation):
                    k.types[c.type].draw(k, c, materials)
            for wall in h.walls.values():
                for o in wall.openings:
                    if o.c.type == "door":
                        with wall.frame(k):
                            stairs(k, o, looks, p.leg.base if p.leg.base > 2 else 1.0)
        if p.snow.drifts:                                                   # what the wind drops behind the legs, along the sheltered side
            n = np.array(h.world(0, 1)) - np.array(h.world(0, 0)); lee = -1 if n @ np.array(p.wind) > 0 else 1; away = h.b + .4 + .5 * p.clearance
            line = [(*h.world(x * h.h, lee * (away + q)),) for x, q in ((-.9, .9), (-.3, 0), (.35, .5), (.95, 1.3))]
            drift(k, [(x, 0, z) for x, z in line], 2.4 + .6 * p.clearance, p.snow.drifts, f"{name}lee")
    for c, a, b in s.links:
        link(k, c, a, b, materials)
