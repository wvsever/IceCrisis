"""Office blocks: one or more rectangular volumes in storeys under a flat, gabled or single-pitch roof, on a solid foundation or on piles over permafrost.

The parameters describe the main volume, a `wing` another one against it. Every volume has the hosts front (-Z), right (+X), back, left and
roof; on a wall `x` runs from its middle to the right as seen from outside, on a roof `position` is [x, height above it, z] from its middle.
A wing with `raise` starts that far up: it juts out over the one below, bridges a gap on columns, or sits on a roof as a storey set back.
Where two volumes meet, and behind an entrance or a door, rows of windows leave out what would not be seen.
"""
from dataclasses import dataclass
from types import SimpleNamespace
import numpy as np
from ..components import walls as w
from ..components.rooftop import FORMS, ROOF_TYPES, flat_roof, low_roof, rise, shaped_roof
from ..design import Choice, Finish, Flag, Group, Material, Number, Point, Whole, component_type, generator
from ..houses_snow import drifts

SIDES = {"front": (180, 0, -1), "right": (90, 1, 0), "back": (0, 0, 1), "left": (-90, -1, 0)}          # yaw and the way a wall looks
ROOF = Group(form=Choice(*FORMS, default="flat"), pitch=Number(3, 80, 9, "degrees"), overhang=Number(.05, 1.5, .45), parapet=Number(.15, 1.6, .55), ridge=Choice("along", "across", default="along"),
             cover=Choice("smooth", "seamed", default="smooth"), height=Number(1, 8, 2.6), rail=Flag(False))         # height: of the steep sides of a mansard; rail: round a flat roof
VOLUME = dict(width=Number(5, 80, 24), depth=Number(5, 40, 12), storeys=Whole(1, 10, 3), groundHeight=Number(2.6, 6, 3.6), storeyHeight=Number(2.6, 5, 3.3), roof=ROOF)


@dataclass
class Volume:
    id: str
    centre: tuple
    a: float                        # half its width
    c: float                        # half its depth
    floors: tuple
    eave: float                     # where its walls end and, if it is flat, its roof lies
    roof: object
    base: float = 0.0               # how far over the ground floor it starts
    finish: object = None

    @property
    def rect(self): return self.centre[0] - self.a, self.centre[1] - self.c, self.centre[0] + self.a, self.centre[1] + self.c

    @property
    def top(self): return self.eave + (self.roof.parapet if self.roof.form == "flat" else 0)


def volume(name, v, floor, centre):
    base = v.get("raise", 0); floors, y = [], floor + base
    for i in range(v.storeys):
        h = v.groundHeight if i == 0 else v.storeyHeight; floors.append((y, h)); y += h
    return Volume(name, centre, v.width / 2, v.depth / 2, tuple(floors), y, v.roof, base, v.get("finish"))


def v_apart(a, b):
    """Whether one volume ends below where the other begins."""
    return min(a.top, b.top) < max(a.floors[0][0] if a.base else 0, b.floors[0][0] if b.base else 0) - .6


def plan(parameters, components):
    """Volumes, walls with their openings, and what is wrong with them. Nothing in here draws."""
    p = parameters; piles = p.foundation.type == "piles"; low = p.floor - .45 if piles else -3.0; problems = []
    volumes = {"main": volume("main", p, p.floor, (0.0, 0.0))}
    for c in components:
        if c.type == "wing":
            volumes[c.id] = volume(c.id, c, p.floor, (c.position[0], c.position[2]))
            if c.position[1] or any(c.rotation):
                problems.append(f"{c.id}: a wing stands on the ground, parallel to the main volume")
    walls = {}
    for v in volumes.values():
        for side, (yaw, nx, nz) in SIDES.items():
            half = v.a if nz else v.c; place = (v.centre[0] + nx * v.a, v.centre[1] + nz * v.c)
            under = v.floors[0][0] - .35; wall = w.Wall(f"{v.id}.{side}", place, yaw, half, v.floors, under if v.base else low, v.top, under if v.base else p.floor)
            for other in volumes.values():
                if other is v:
                    continue
                x0, z0, x1, z1 = other.rect; plane, lo, hi = (place[0], x0, x1) if nx else (place[1], z0, z1)
                if lo - .05 < plane < hi + .05:
                    u = [(x - place[0]) * nz - (z - place[1]) * nx for x, z in ((x0, z0), (x1, z1))]
                    if min(u) < half - .01 and max(u) > -half + .01:
                        wall.covers.append((min(u), other.floors[0][0] - .55 if other.base else low, max(u), other.top + .2))
            walls[wall.host] = wall
    for a in volumes.values():
        for b in volumes.values():
            if a.id < b.id:
                over = [min(a.rect[i + 2], b.rect[i + 2]) - max(a.rect[i], b.rect[i]) for i in (0, 1)]
                if min(over) < -.05:
                    if "main" in (a.id, b.id) and len(volumes) == 2:
                        problems.append(f"{a.id} and {b.id} do not touch")
                elif min(over) > .05 and not v_apart(a, b) and a.top == b.top and a.roof.form == b.roof.form == "flat":
                    problems.append(f"{a.id} and {b.id} reach into each other at the same height; let them touch, or make one higher")
    roofs = {f"{v.id}.roof": v for v in volumes.values()}; on = {name: [] for name in (*walls, *roofs)}; known = {t.name for t in w.WALL_TYPES}
    for c in components:
        if c.type == "wing":
            continue
        if c.host not in on or (c.host in walls) != (c.type in known):
            problems.append(f"{c.id}: a {c.type} belongs on {'a wall, such as main.front' if c.type in known else 'a roof, such as main.roof'}"); continue
        if c.type in known and (any(c.position) or any(c.rotation)):
            problems.append(f"{c.id}: on a wall x and storey say where it is, not position or rotation")
        if c.host in roofs:
            v = roofs[c.host]
            if v.roof.form not in ("flat", "mansard") and c.type not in ("vent-stack", "antenna-mast", "chimney", "flagpole"):
                problems.append(f"{c.id}: a {c.type} needs a flat roof")
            if abs(c.position[0]) > v.a - .3 or abs(c.position[2]) > v.c - .3:
                problems.append(f"{c.id}: it stands beyond the edge of {c.host}")
        on[c.host].append(c)
    for v in volumes.values():
        r = v.roof; lo, hi = {"mansard": (40, 80), "gambrel": (35, 70), "barrel": (8, 80), "flat": (0, 90), "mono": (3, 22)}.get(r.form, (3, 50))
        if not lo <= r.pitch <= hi:
            problems.append(f"{v.id}: a {r.form} roof has a pitch between {lo} and {hi} degrees, not {r.pitch:g}")
        if v.base and any(c.type in ("door", "roller-door", "entrance") and (c.host or "").startswith(f"{v.id}.") for c in components):
            problems.append(f"{v.id}: it hangs {v.base:g} m up, so nobody can walk in there")
    for name, wall in walls.items():
        problems += w.lay(wall, on[name])
    return SimpleNamespace(volumes=volumes, walls=walls, roofs=roofs, on=on, low=low, piles=piles, problems=problems)


def check(parameters, components, materials):
    return plan(parameters, components).problems


def roof_height(v, x, z):
    """Top of the roof at (x, z) from the middle of a volume."""
    r = v.roof; a, c, x, z = (v.a, v.c, x, z) if r.ridge == "along" else (v.c, v.a, -z, x)
    return v.eave if r.form == "flat" else v.eave + .26 + rise(r.form, a, c, r.pitch, r.height, x, z)


def hang(k, v, s, looks, columns):
    """The underside of a volume that starts above the ground, and columns where nothing else carries it."""
    x0, z0, x1, z1 = v.rect; y, d = v.floors[0][0] - .35, k.detail; k.panel((x0, y, z0), (x1, y, z0), (x0, y, z1), *w.shaded(looks["facade"], .75))
    for x in np.linspace(x0 + .45, x1 - .45, max(2, int((x1 - x0) / 6) + 1)) if columns else ():
        for z in np.linspace(z0 + .45, z1 - .45, max(2, int((z1 - z0) / 6) + 1)):
            if not any(o is not v and o.rect[0] < x < o.rect[2] and o.rect[1] < z < o.rect[3] and o.floors[0][0] < y for o in s.volumes.values()):
                k.cylinder((x, -3, z), (x, y, z), .17, *looks["pile"], (14, 8, 5)[d], caps=False)


def piles(k, v, floor, looks):
    """Columns on a grid, beams across and a bridged floor: the wind blows through, and the ground stays frozen."""
    x0, z0, x1, z1 = v.rect; d = k.detail; under = floor - .45
    k.panel((x0, under, z0), (x1, under, z0), (x0, under, z1), "moulded", (.34, .35, .36), .35)
    xs, zs = (np.linspace(a + .5, b - .5, max(2, int(round((b - a) / s)) + 1)) for a, b, s in ((x0, x1, 4.2), (z0, z1, 3.8)))
    for z in zs:
        k.box(((x0 + x1) / 2, under - .17, z), (x1 - x0 - .3, .34, .22), *looks["pile"], skip="+y")
    for i, x in enumerate(xs):
        for j, z in enumerate(zs):
            if d < 2 or i in (0, len(xs) - 1) or j in (0, len(zs) - 1):
                k.cylinder((x, -3, z), (x, under - .3, z), .15, *looks["pile"], (12, 6, 4)[d], caps=False)
                if d == 0:
                    k.cylinder((x, under - .42, z), (x, under - .34, z), .24, *looks["pile"], 12)
    if d == 0:                                                           # lagged pipes under the floor
        for s, r in ((-.5, .16), (.05, .12)):
            k.pipe([(x0 + .6, under - .55, (z0 + z1) / 2 + s), (x1 - .6, under - .55, (z0 + z1) / 2 + s)], r, "moulded", (.62, .63, .63), .3, 10)


def ways_in(s):
    """(wall, opening, how far its step stands out) of everything one can walk or drive through at ground level."""
    for wall in s.walls.values():
        for o in (*wall.items, *wall.openings):
            if isinstance(o, w.Opening) and o.c.type in ("door", "roller-door", "entrance"):
                yield wall, o, {"door": 1.3, "roller-door": .05, "entrance": o.c.get("depth", 0) + .7}[o.c.type]


@generator("office-block", parameters=dict(
    **VOLUME, cladding=Choice(*w.CLADDINGS, default="panels"), upperFrom=Whole(2, 10, 2), band=Number(0, 1, 0), floor=Number(.1, 3, .45), foundation=Group(type=Choice("solid", "piles", default="solid")), panels=Number(0, 6, 1.2), wind=Point((-.8, .6), 2),
    snow=Group(roof=Number(0, .6, .16), drifts=Number(0, 2, .6), reach=Number(.3, 4, 1.6)), cornerTrim=Flag(False)),
    materials=dict(facade=Finish("facade-coating", (.70, .71, .70), .15), foundation=Finish("concrete", (.58, .58, .57), .3), frame=Finish("moulded", (.13, .14, .15), .15), trim=Finish("painted-steel", (.16, .17, .18), .15),
                   door=Finish("painted-steel", (.22, .24, .26), .2), accent=Finish("facade-coating", (.56, .16, .09), .15), spandrel=Finish("moulded", (.12, .14, .16), .1), ledge=Finish("painted-steel", (.34, .35, .36), .15),
                   roof=Finish("roofing", (.42, .43, .44), .3), plant=Finish("painted-steel", (.66, .68, .69), .25), dome=Finish("moulded", (.88, .89, .89), .2), pile=Finish("painted-steel", (.30, .31, .32), .45),
                   upper="facade", gable="upper", shutters="trim"),               # the storeys from upperFrom on, the triangles under a roof, shutters
    components=(component_type("wing", hosts=(*SIDES, "roof"), **VOLUME, **{"raise": Number(0, 30, 0)}, columns=Flag(True), finish=Material("facade")), *w.WALL_TYPES, *ROOF_TYPES), hosts=tuple(f"main.{s}" for s in (*SIDES, "roof")), check=check)
def office_block(k, parameters, components, materials):
    p, s, d = parameters, plan(parameters, components), k.detail
    def dress(v):                                                           # a wing with a finish of its own has it on all its storeys and its gables
        own = v.finish and v.finish != materials.facade; return {**materials, **(dict(facade=v.finish, upper=v.finish, gable=v.finish) if own else {})}
    for wall in s.walls.values():
        w.draw(k, wall, dress(s.volumes[wall.host.rpartition(".")[0]]), p.panels, p.cladding, p.upperFrom, p.band)
    for name, v in s.volumes.items():
        x0, z0, x1, z1 = v.rect; r = v.roof; looks = dress(v)
        if r.form == "flat":
            flat_roof(k, v.rect, v.eave, r.parapet, looks, p.wind, p.snow.roof, f"{name}roof")
            if r.rail:
                k.rail([(x0 + .2, v.top, z0 + .2), (x1 - .2, v.top, z0 + .2), (x1 - .2, v.top, z1 - .2), (x0 + .2, v.top, z1 - .2)], .9, 2.0, closed=True)
        elif r.ridge == "along" and r.form in ("gable", "mono"):
            low_roof(k, v.rect, v.eave, r.form, r.pitch, r.overhang, looks, p.wind, p.snow.roof, f"{name}roof", r.cover)
        else:                                                               # in a frame whose X runs along the ridge
            turned = r.ridge == "across"; a, c = (v.c, v.a) if turned else (v.a, v.c); wind = (-p.wind[1], p.wind[0]) if turned else p.wind
            with k.at((v.centre[0], 0, v.centre[1]), yaw=90 if turned else 0):
                if r.form in ("gable", "mono"):
                    low_roof(k, (-a, -c, a, c), v.eave, r.form, r.pitch, r.overhang, looks, wind, p.snow.roof, f"{name}roof", r.cover)
                else:
                    shaped_roof(k, a, c, v.eave, r.form, r.pitch, r.overhang, r.height, looks, wind, p.snow.roof, f"{name}roof", r.cover)
        if p.cornerTrim and d < 2:
            for x in (x0, x1):
                for z in (z0, z1):
                    foot = p.floor + v.base; k.box((x, (foot + v.top) / 2, z), (.16, v.top - foot, .16), *materials.trim, skip="-y+y")
        if v.base:
            hang(k, v, s, looks, next(c.columns for c in components if c.id == name))
        elif s.piles:
            piles(k, v, p.floor, materials)
        for c in s.on[f"{name}.roof"]:
            t = k.types[c.type]
            with k.at((v.centre[0] + c.position[0], roof_height(v, c.position[0], c.position[2]) + c.position[1], v.centre[1] + c.position[2]), *c.rotation):
                t.draw(k, c, looks)
    paths = []
    for wall, o, out in ways_in(s):
        with wall.frame(k):
            if o.c.type == "door":                                          # a landing before it
                steel = s.piles; y = o.y
                k.box((o.u, y - .04, out / 2), (o.w + .7, .08, out), *(w.STEEL if steel else materials.foundation)) if steel else k.box((o.u, (y - 1) / 2, out / 2), (o.w + .7, y + 1, out), *materials.foundation, skip="-y-z")
                if steel:
                    for q in (-1, 1):
                        k.cylinder((o.u + q * (o.w / 2 + .25), -1, out - .1), (o.u + q * (o.w / 2 + .25), y - .05, out - .1), .05, *w.STEEL, (8, 4, 3)[d])
                if y > .6:
                    for q in (-1, 1):
                        k.rail([(o.u + q * (o.w / 2 + .3), y, .05), (o.u + q * (o.w / 2 + .3), y, out)], 1.0)
            end = w.steps(k, o.u, out, o.y, o.w + (.5 if o.c.type == "entrance" else .6), materials, s.piles and o.c.type == "door") if o.c.type != "roller-door" else out
            if o.c.type == "roller-door" and o.y > .12:                     # a ramp up to it
                long = o.y * 5; h = o.w / 2 + .3
                k.panel((o.u - h, 0, long), (o.u + h, 0, long), (o.u - h, o.y, 0), *materials.foundation)
                for q in (-1, 1):
                    tri = [(o.u + q * h, -.6, 0), (o.u + q * h, -.6, long), (o.u + q * h, 0, long), (o.u + q * h, o.y, 0)]; k.poly(tri[::-1] if q > 0 else tri, *materials.foundation)
                end = long
        a = np.radians(wall.yaw); cos, sin = np.cos(a), np.sin(a); go = lambda u, z: (wall.place[0] + u * cos + z * sin, wall.place[1] - u * sin + z * cos)
        paths.append(([go(o.u, max(0, out - 1)), go(o.u, end + 1.8)], o.w / 2 + .25))
    if p.snow.drifts:
        rects = [v.rect for v in s.volumes.values() if not v.base]
        drifts(k, rects, p.wind, p.snow.drifts * (.55 if s.piles else 1), p.snow.reach, paths, height_limit=(lambda x, z: np.full(np.broadcast(x, z).shape, p.floor - .1)) if s.piles else None)
