"""Wooden houses: a definition says which volumes, openings and fittings a house has, this module how they are drawn.

The parameters describe the main volume, the components everything else, in drawing order. Sides are those of the building, whatever
way its ridge runs: front looks to -Z, right to +X, back to +Z, left to -X. On a wall `x` runs to the right for somebody who looks at
it, from its middle; `at` gives the same place as a share of the half length, from -1 to 1, so that it moves along when the size
changes; `door` and `offset` put a thing beside a door. `y` is metres above the ground, `rise` above the floor, `sill` above the floor
of a storey. What a definition leaves out is derived from the rest: snow from the wind, drifts and paths from footprint and stairs.
"""
from contextlib import contextmanager
from dataclasses import dataclass, field
import numpy as np
from .. import houses as h
from .. import houses_things as things
from ..components import house_assemblies as built
from ..design import Choice, Finish, Flag, Group, List, Material, Number, Point, Text, Whole, component_type, generator
from ..houses_snow import drifts, lumps, pillow
from ..kit import Kit

SIDES = ("front", "right", "back", "left")
OUT = {"front": (0, -1), "right": (1, 0), "back": (0, 1), "left": (-1, 0)}
LETTERS = {0: "FRBL", 90: "RBLF", 180: "BLFR", 270: "LFRB"}            # wall of a volume turned by so many degrees, in the order of SIDES
WALLS = ("main", *(f"main.{s}" for s in SIDES))

# The wear of the facade is that of the whole house, unless parameters.wear gives it; of trim, door and roof only the colour counts, and whether the roof is roofing or corrugated.
MATERIALS = {"facade": Finish(h.BOARDS, (.50, .115, .085), .25), "trim": Finish(h.BOARDS, h.WHITE, .25), "roof": Finish("roofing", h.FELT, .3),
             "foundation": Finish("concrete", (.60, .59, .57), .35), "door": Finish(h.BOARDS, (.30, .20, .13), .25)}
# Without a colour of their own these follow the facade (upper: above the band; gable: above the eaves) or the trim (windows: casings; shutters: the door).
MATERIALS |= {slot: Finish(h.BOARDS, None, .25) for slot in ("upper", "gable", "windows", "shutters")}
CLADDING = ("horizontal", "vertical", "logs")


class Misbuilt(ValueError):
    """What cannot be built, in words for whoever writes the definition."""


class Tint(Material):
    """The colour of a thing whose material is given: a finish, a slot such as trim, or an sRGB triple."""
    def schema(self):
        return {"anyOf": [*super().schema()["anyOf"], {"type": "array", "minItems": 3, "maxItems": 3, "items": {"type": "number", "minimum": 0, "maximum": 1}}]}

    def read(self, value, finish):
        return tuple(float(x) for x in value) if isinstance(value, (list, tuple)) else finish(value).tint


# ---- what a definition may say; None as a default means derived from the rest, or absent ------------------------------------
AUTO = None
sides = lambda: List(Choice(*SIDES), 0, 4, AUTO)
numbers = lambda n, default=AUTO: List(Number(-100, 100), n, n, default)
points = lambda n, default=AUTO: List(List(Number(-100, 100), n, n), 0, 50, default)
degrees = lambda low, high, default: Number(low, high, default, "degrees")
share = lambda default=AUTO, low=0: Number(low, 1, default, "share")


def roof(pitch, eaves, verge, thickness):
    return Group(pitch=degrees(8, 60, pitch), eaves=Number(.05, 1.0, eaves), verge=Number(.05, 1.0, verge), thickness=Number(.06, .3, thickness), gutter=Flag(False), slopes=List(Whole(-1, 1), 1, 2, (1, -1)),
        form=Choice("gable", "gambrel", "hip", default="gable"), lowerPitch=degrees(40, 80, 66), breakAt=Number(.3, .9, .62, "share"))


def roof_with_cover(pitch, *sizes):
    made = roof(pitch, *sizes); return Group(**made.fields, cover=Choice("felt", "slate", "tiles", "turf", default="felt"))      # how roofing lies; a sheet roof is a matter of the finish


# bare: (x, z, radius) round a chimney; slides: (slope, z0, z1, crown); ice and cover: the share on the two slopes
SNOW = Group(depth=Number(0, .6, AUTO), cover=numbers(2), ice=numbers(2), bare=points(3), slides=points(4))
PARAMETERS = {
    "ridge": Choice("front-back", "left-right", default="front-back"), "width": Number(2.5, 24, 6.4), "depth": Number(2.5, 30, 8.2), "floors": Whole(1, 3, 1), "floorHeight": Number(2.2, 3.4, 2.7),
    "kneeWall": Number(0, 1.6, 0), "foundation": Number(.2, 2.5, 1.2), "foundationType": Choice("solid", "open", default="solid"), "band": Number(0, 6, 0), "weathered": sides(), "wear": share(),
    "wind": numbers(2, (-1.0, .35)), "roof": roof_with_cover(45, .38, .34, .15), "snow": SNOW,
    "cladding": Choice(*CLADDING, default="horizontal"), "gableCladding": Choice(*CLADDING, default=AUTO), "casing": Choice("plain", "slim", "crowned", default="plain"), "cornerBoards": Number(0, .3, .12),
    "gableOrnament": Choice("none", "finial", "truss", "carved", default="none"),
}
place = lambda **more: dict(x=Number(-15, 15, AUTO), at=share(low=-1), door=Text(AUTO), offset=Number(-6, 6, 0), **more)
high = lambda **more: place(y=Number(-2, 14, AUTO), rise=Number(-2, 10, AUTO), **more)
panes = dict(columns=Whole(1, 5, 2), rows=Whole(1, 5, 2))
_types, HOST = {}, {}


def thing(name, host, hosts=(), **fields):
    """A component of a house, and the wall or volume it belongs to when the definition names none."""
    _types[name], HOST[name] = component_type(name, hosts=hosts, **fields), host


thing("annex", "main", SIDES, form=Choice("gable", "lean-to", "dormer", "free", default="gable"), side=Choice(*SIDES, default=AUTO), at=share(0, -1), along=Number(-15, 15, AUTO), out=Number(.3, 12, AUTO),
      width=Number(.8, 16, 2.4), length=Number(.8, 16, AUTO), floor=Number(0, 12, AUTO), wallHeight=Number(.5, 9, AUTO), foundation=Flag(True), walls=sides(), gables=sides(), facade=Tint(AUTO),
      weathered=sides(), band=Number(0, 6, 0), roof=roof(42, .2, .2, AUTO), snow=SNOW, cladding=Choice(*CLADDING, default=AUTO), ornament=Flag(False))
thing("window", "main.front", x=Number(-15, 15, AUTO), at=share(low=-1), sill=Number(0, 9, .9), storey=Whole(1, 3, 1), gable=Flag(False), width=Number(.4, 3.5, 1.1), height=Number(.4, 3, 1.25),
      lit=share(0), curtain=share(0), arch=Number(0, 1.2, 0), shutters=Flag(False), **panes)
thing("windows", "main.front", storeys=List(Whole(1, 3), 1, 3, AUTO), spacing=Number(1.2, 6, 2.6), sill=Number(.3, 2, .9), width=Number(.4, 3, 1.1), height=Number(.4, 2.2, 1.25), lit=share(.2), arch=Number(0, 1.2, 0), shutters=Flag(False), **panes)
thing("gable-windows", "main", width=Number(.4, 2, .95), height=Number(.4, 2, 1.15), arch=Number(0, 1.2, 0), **panes)
thing("door", "main.front", x=Number(-15, 15, AUTO), at=share(low=-1), sill=Number(0, 9, .03), width=Number(.6, 2.4, .95), height=Number(1.5, 3, 2.05), colour=Tint("door"), leaves=Whole(1, 2, 1),
      glazing=Number(0, .8, .35, "share"), planks=Flag(False))
thing("chimney", "main", across=Number(-10, 10, 0), along=Number(-15, 15, 0), above=Number(.2, 2.5, .75), below=Number(.3, 4, 1.3), size=numbers(2, (.62, .62)), pots=Whole(0, 3, 2),
      surface=Choice("concrete", "brick", "masonry", default="concrete"), colour=Tint((.60, .33, .25)))
thing("flue", "main", across=Number(-10, 10, 0), along=Number(-15, 15, 0), above=Number(.2, 2.5, .95), below=Number(.3, 4, 1.2), radius=Number(.05, .3, .10), stays=Flag(True))
thing("roof-ladder", "main", slope=Whole(-1, 1, 1), along=Number(-15, 15, 0))
thing("entrance", AUTO, **place(), stair=Choice("left", "right", "out", default="left"), floor=Number(.1, 3, AUTO), width=Number(.9, 4, 1.7), depth=Number(.5, 3, 1.35), rail=Choice("h", "v", "none", default="h"),
      railing=Tint(h.WHITE), planks=Tint(h.WOOD), flight=Number(.7, 3, 1.05))
thing("hood", AUTO, **high(width=Number(.8, 4, 1.4), depth=Number(.4, 2, .9)))
thing("veranda", AUTO, **place(), depth=Number(1.2, 3.5, 1.75), railing=Tint("trim"), posts=List(Number(-15, 15), 0, 20, ()), feet=List(Number(-15, 15), 0, 20, ()))
thing("veranda-roof", "main.front", depth=Number(1.2, 3.5, 1.75), pitch=degrees(8, 25, 14))
thing("portico", "main.front", width=Number(2.2, 5, 3.1), depth=Number(1.4, 3, 1.9), height=Number(2.5, 3.4, 2.72))
thing("broad-steps", "main.front", width=Number(1.8, 5, 3.2))
thing("balcony", "main.front", **place(), storey=Whole(2, 3, 2), width=Number(1.2, 12, 3), depth=Number(.6, 2.5, 1.2), rail=Choice("h", "v", default="v"), railing=Tint("trim"), brackets=Flag(True))
thing("escape-stair", "main.right", level=Number(2.4, 6.5, 3.1))
thing("piles", "main", quay=Number(0, 6, 2.9))
thing("quay", "main.front", depth=Number(1.8, 5, 2.9), ladder=Number(-3, 3, .45), gear=Flag(True))
thing("shore-stair", "main.back", **place(), width=Number(1.1, 3, 1.7), depth=Number(1, 3, 1.5))
for _name, _host in dict(lamp=AUTO, lifebuoy=AUTO, grille="main.back", dish="main.left", **{"heat-pump": "main.back"}).items():
    thing(_name, _host, **high())
thing("vents", "main.front", places=List(Number(-15, 15), 0, 20, AUTO), y=Number(-1, 2.5, AUTO))
thing("meter", "main.left", **high(top=Number(1, 12, AUTO), foot=Number(0, 4, AUTO)))
thing("hatch", "main.back", **high(width=Number(.4, 1.4, .85), height=Number(.3, 1, .62), colour=Tint((.40, .36, .32))))
thing("antlers", "main.back", **high(size=Number(.4, 1.6, 1.0)))
thing("coil", "main.left", **high(radius=Number(.1, .3, .19), colour=Tint((.60, .52, .34))))
thing("sign", "main.front", **high(width=Number(.3, 1.5, .6), height=Number(.3, 1.5, .8)))
thing("stockfish", "main.right", **{"from": Number(-10, 10, -1), "to": Number(-10, 10, 1)}, y=Number(-2, 14, AUTO), rise=Number(-2, 10, AUTO))
thing("oil-tank", "main.back", **place(y=Number(-2, 2, 0), length=Number(.8, 3, 1.5), colour=Tint((.42, .50, .46))))
thing("firewood", "main.back", **place(y=Number(-1, 4, .08), length=Number(.6, 6, 1.4), height=Number(.3, 2, .95), out=Number(.2, 1.5, .32)), **{"from": Number(-15, 15, AUTO), "to": Number(-15, 15, AUTO)})
thing("gas", "main.back", **place(y=Number(-1, 2, .05)))
thing("shovel", AUTO, **place(y=Number(-1, 4, .05), out=Number(.02, .5, .05), colour=Tint((.16, .24, .36))))
thing("skis", AUTO, **place(y=Number(-1, 4, .05), colour=Tint((.62, .30, .16))))
thing("ladder", "main.back", **place(y=Number(-2, 4, 0), top=Number(1, 9, 3.6), lean=Number(.3, 2, .75)))
thing("scraper", AUTO, **high(out=Number(.1, 3, .95)))
thing("snow-heap", AUTO, **place(y=Number(-1, 12, 0), out=Number(0, 4, .5), size=numbers(2, (1, .5)), depth=Number(.01, .6, .12), key=Text("p")))
thing("icicles", AUTO, **{"from": numbers(3, (-1, 0, 0)), "to": numbers(3, (1, 0, 0))}, length=Number(.05, 1.2, .4), spacing=Number(.05, .4, .11), cover=share(.5), key=Text("ice"))
thing("drifts", AUTO, footprints=points(4), wind=numbers(2), height=Number(0, 2, .8), reach=Number(.3, 3, 1.1), lumps=points(2), spread=Number(.1, 1, .45), count=Whole(0, 30, 9), size=Number(.05, .4, .16),
      paths=List(Group(line=points(2, ()), half=Number(.2, 3, .55)), 0, 20, AUTO), heaps=List(Group(line=points(2, ()), radius=Number(.2, 3, .72), height=Number(.05, 2, .6)), 0, 20, AUTO))
thing("sled", AUTO, length=Number(1, 4, 2.2))                       # the one thing with a position of its own


@dataclass
class Volume:
    id: str
    b: h.Block
    centre: tuple                   # (x, z) in the building
    turn: int                       # 0, 90, 180 or 270 degrees; a ridge runs front to back at 0
    form: str = "main"
    against: str = ""               # the side of its host on which it stands
    slots: list = field(default_factory=list)        # (order, letter, id, Win or Door)

    def letter(self, side):
        return LETTERS[self.turn][SIDES.index(side)]

    def side(self, letter):
        return SIDES[LETTERS[self.turn].index(letter)]

    def half(self, side):           # half the length of a wall
        return (self.b.w if self.letter(side) in "FB" else self.b.l) / 2

    def extent(self):               # half sizes along X and Z of the building
        return (self.b.w / 2, self.b.l / 2) if self.turn % 180 == 0 else (self.b.l / 2, self.b.w / 2)

    def rect(self):
        (x, z), (a, c) = self.centre, self.extent(); return x - a, z - c, x + a, z + c

    def spot(self, side, u, out):
        """(x, z) in the building of a place `out` metres before a wall."""
        (nx, nz), (a, c) = OUT[side], self.extent(); far = (a if nx else c) + out
        return self.centre[0] + nx * far + nz * u, self.centre[1] + nz * far - nx * u

    def inside(self, x, z):
        """(x, z) in the building of a place in the frame of this volume."""
        a = np.radians(self.turn); c, s = round(np.cos(a)), round(np.sin(a))
        return self.centre[0] + c * x + s * z, self.centre[1] - s * x + c * z

    def across(self, other, side):
        """What `other` covers of a wall of this volume, as (u0, u1), or None."""
        nx, nz = OUT[side]; x0, z0, x1, z1 = other.rect(); px, pz = self.spot(side, 0, 0)
        plane, lo, hi = (px, x0, x1) if nx else (pz, z0, z1)
        if not lo - .05 < plane < hi + .05:
            return None
        u = [(x - self.centre[0]) * nz - (z - self.centre[1]) * nx for x, z in ((x0, z0), (x1, z1))]
        return (min(u), max(u)) if max(u) > -self.half(side) and min(u) < self.half(side) else None


class House:
    """Everything that follows from a definition, before anything is drawn."""

    def __init__(self, k, parameters, components, materials):
        self.k, self.p, self.m = k, parameters, materials
        self.parts, self.volumes, self.doors, self.hung = [(c.id, c.type, {**c, "host": c.host or HOST[c.type]}) for c in components if c.type in _types], {}, {}, []
        for name, kind, c in self.parts:
            if kind not in ("sled", "annex") and (any(c["position"]) or any(c["rotation"])) or any(c["rotation"][1:]) or c["position"][1]:
                raise Misbuilt(f"{name}: a {kind} is placed by its wall, not by position or rotation")
        self.volumes["main"] = self.main()
        for name, kind, c in self.parts:
            if kind == "annex":
                self.volumes[name] = self.annex(name, c)
        self.openings()
        for v in self.volumes.values():
            opens = {}
            for _, letter, _, o in sorted(v.slots, key=lambda s: s[0]):
                opens.setdefault(letter, []).append(o)
            v.b = h.replace(v.b, opens=opens)
        for name, v in self.volumes.items():
            v.b = h.replace(v.b, **self.snow(v, self.p["snow"] if name == "main" else dict(self.parts_by_id[name])["snow"]))

    @property
    def parts_by_id(self):
        return {n: c for n, _, c in self.parts}

    def rand(self, key, lo=0.0, hi=1.0):
        return self.k.rand(f"house/{key}", lo, hi)

    # ---- volumes -------------------------------------------------------------------------------------------------------
    def letters(self, turn, sides):
        return "".join(LETTERS[turn][SIDES.index(s)] for s in sides)

    def facing(self, wind, turn, least=.5):
        w = np.array(wind, float) / max(np.hypot(*wind), 1e-9); return self.letters(turn, [s for s in SIDES if np.dot(OUT[s], w) > least])

    def main(self):
        p, r = self.p, self.p["roof"]; turn = 0 if p["ridge"] == "front-back" else 90
        w, l = (p["width"], p["depth"]) if turn == 0 else (p["depth"], p["width"])
        solid = (self.m.foundation.surface, self.m.foundation.tint) if p["foundationType"] == "solid" else None
        weather = self.letters(turn, p["weathered"]) if p["weathered"] is not None else self.facing(p["wind"], turn)
        other = lambda finish: finish.tint if finish.tint and finish.tint != self.m.facade.tint else ()
        return Volume("main", h.Block(w, l, p["foundation"], p["floors"] * p["floorHeight"] + p["kneeWall"], r["pitch"], self.m.facade.tint, self.m.trim.tint, self.m.roof.tint, "corrugated" if self.m.roof.surface == "corrugated" and r["cover"] not in ("tiles", "turf") else r["cover"],
            r["eaves"], r["verge"], sides=tuple(r["slopes"]), plinth=solid, wear=p["wear"] if p["wear"] is not None else self.m.facade.wear, skin=self.m.facade.surface, gutter=r["gutter"], thick=r["thickness"], band=p["band"], weather=weather,
            form=r["form"], low=r["lowerPitch"], brk=r["breakAt"], cladding=p["cladding"], gable_cladding=p["gableCladding"] or "", upper=other(self.m.upper), peak=other(self.m.gable), casing=self.m.windows.tint or (),
            shutter=self.m.shutters.tint or self.m.door.tint, frames=p["casing"], corner=p["cornerBoards"], ornament="" if p["gableOrnament"] == "none" else p["gableOrnament"]), (0, 0), turn)

    def annex(self, name, c):
        if c["host"] not in self.volumes:
            raise Misbuilt(f"{name}: its host {c['host']!r} must be main or an annex before it")
        host = self.volumes[c["host"]]; b, form, side, r = host.b, c["form"], c["side"], c["roof"]; w = c["width"]
        if (form == "free") == (side is not None) or (form != "free" and (any(c["position"]) or any(c["rotation"]))) or c["rotation"][0] not in LETTERS:
            raise Misbuilt(f"{name}: a free annex has a position and a yaw of 0, 90, 180 or 270 degrees, any other a side of its host")
        floor = c["floor"] if c["floor"] is not None else b.floor; eave = c["wallHeight"]; long = c["length"]; t = np.tan(np.radians(r["pitch"])); slopes = tuple(r["slopes"])
        if form == "free":
            turn = int(c["rotation"][0]); centre = (c["position"][0], c["position"][2])
        else:
            turn = 0 if (side in ("front", "back")) != (form == "lean-to") else 90; outer = LETTERS[turn][SIDES.index(side)]; u = c["along"] if c["along"] is not None else c["at"] * max(0, host.half(side) - w / 2 - .3)
            if form == "dormer":                                    # its front stands a little behind the wall, its back ends inside the roof
                if host.letter(side) in "FB":
                    raise Misbuilt(f"{name}: a dormer stands on a slope, and {side} is a gable")
                back = .25; floor = b.floor + b.eave + back * b.t_low - .13; eave = eave or 1.7
                long = long or min(b.inward(floor + eave + w / 2 * t - b.floor - b.eave) + .35, b.w / 2 + back) ; out = -back
            elif form == "lean-to":
                out = c["out"] or w / 2; eave = eave or min(2.2, b.eave - .15 - w / 2 * t); long = long or 3.6; slopes = (1,) if outer == "R" else (-1,)
                u = c["along"] if c["along"] is not None else c["at"] * max(0, host.half(side) - long / 2 - .1)
            else:
                out = c["out"] or 1.6; eave = eave or 2.2; long = long or out + .6
            centre = host.spot(side, u, out - (w if form == "lean-to" else long) / 2)
        if c["walls"] is not None:
            walls = self.letters(turn, c["walls"])
        else:
            hidden = LETTERS[turn][(SIDES.index(side) + 2) % 4] if side else ""; walls = "FBRL".replace(hidden, "") if hidden else "FBRL"
        ends = self.letters(turn, c["gables"]) if c["gables"] is not None else "FB" if form in ("lean-to", "free") else outer
        weather = self.letters(turn, c["weathered"]) if c["weathered"] is not None else "".join(x for x in self.facing(self.p["wind"], turn) if x in walls)
        return Volume(name, h.replace(b, w=w, l=long, floor=floor, eave=eave, pitch=r["pitch"], over=r["eaves"], gable=r["verge"], thick=r["thickness"] or b.thick, gutter=r["gutter"], walls=walls, ends=ends, sides=slopes,
            plinth=b.plinth if c["foundation"] and form != "dormer" else None, paint=c["facade"] if c["facade"] else b.paint, weather=weather, band=c["band"],
            form=r["form"], low=r["lowerPitch"], brk=r["breakAt"], cladding=c["cladding"] or b.cladding, ornament=b.ornament if c["ornament"] else "", peak=() if c["facade"] else b.peak), centre, turn, form, side or "")

    # ---- openings ------------------------------------------------------------------------------------------------------
    def wall(self, host, name):
        volume, _, side = (host or "main.front").partition(".")
        if volume not in self.volumes or side not in SIDES:
            raise Misbuilt(f"{name}: no wall {host!r}; write a volume and a side, such as main.front")
        return self.volumes[volume], side

    def place(self, c, name):
        """(volume, side, u) of a fitting: on its wall, or beside its door."""
        door = c.get("door")
        if door is not None and door not in self.doors:
            raise Misbuilt(f"{name}: no door {door!r}")
        v, side = self.wall(c["host"] or (self.doors[door][0] if door else None), name); u = self.doors[door][1].u if door else 0.0
        if c["x"] is not None:
            u = c["x"]
        elif c["at"] is not None:
            u = c["at"] * (v.half(side) - .5)
        return v, side, u + c["offset"] if c["offset"] else u

    def fit(self, name, kind, c, u, y, v, side):
        """The nearest free place on a wall for a fitting that says `at`, so that it never hangs before a window; None where there is no room."""
        wide, low, high, standing = ROOM[kind]; wide = max(wide, c.get("length", 0) / 2); letter = v.letter(side); half = v.half(side) - wide - .15
        taken = [(o.u - o.w / 2 - .2, o.u + o.w / 2 + .2) for _, l, _, o in v.slots if l == letter and v.b.floor + o.y - .2 < y + high and y + low < v.b.floor + o.y + o.h + .2]
        taken += [(a, e) for w, l, a, e, lo, hi in self.hung if w == (v.id, side) and lo < y + high and y + low < hi]
        taken += [span for span in (v.across(o, side) for o in self.volumes.values() if o is not v and o.form != "dormer" and o.b.floor - 1 < y + high and y + low < o.b.ridge) if span]
        if standing:                                                # behind no stair
            for n, _, p in (x for x in self.parts if x[1] in ("entrance", "veranda", "portico", "broad-steps", "quay", "shore-stair")):
                w, s, d = self.place(p, n) if "x" in p else (*self.wall(p["host"], n), 0.0)
                if w is v and s == side:
                    reach = (p["width"] if "width" in p else 99) / 2; run = (v.b.floor + .4) * 1.5; stair = p.get("stair")
                    taken.append((d - reach - (run if stair == "left" else 0), d + reach + (run if stair == "right" else 0)))
        free = [x for i in range(int(2 * v.half(side) / .1) + 1) for x in (u + .1 * i, u - .1 * i) if abs(x) <= half and all(x + wide <= a or x - wide >= e for a, e in taken)]
        if free:
            self.hung.append(((v.id, side), name, free[0] - wide, free[0] + wide, y + low, y + high))
        return free[0] if free else None

    @staticmethod
    def attic(v, u, width, height):
        """How high a window in a gable can be under the slopes, at most `height`; 0 if there is no room for one."""
        tall = min(height, v.b.rise(abs(u) + width / 2 + .2) - .55); return tall if tall >= .6 else 0

    def openings(self):
        rows = []
        for i, (name, kind, c) in enumerate(self.parts):
            if kind == "gable-windows":                             # one in every gable of a volume, whatever way its ridge runs
                if c["host"] not in self.volumes:
                    raise Misbuilt(f"{name}: no volume {c['host']!r}")
                v = self.volumes[c["host"]]; tall = self.attic(v, 0, c["width"], c["height"])
                for letter in v.b.ends if tall else "":
                    v.slots.append(((i, 0), letter, name, h.Win(0, v.b.eave + .35, c["width"], tall, c["columns"], c["rows"], 0, self.k.choice(f"house/{name}/{letter}", (0, .4, .5)), min(c["arch"], tall / 2))))
            if kind not in ("window", "door", "windows"):
                continue
            v, side = self.wall(c["host"], name); letter = v.letter(side)
            if kind == "windows":
                rows.append((i, name, c, v, side)); continue
            u = c["x"] if c["x"] is not None else (c["at"] or 0) * (v.half(side) - c["width"] / 2 - .35); y = c["sill"]; tall = c["height"]
            if kind == "door":
                o = h.Door(u, c["width"], tall, c["colour"], y, c["leaves"], c["glazing"], plank=c["planks"]); self.doors[name] = (c["host"], o)
            else:
                y += (c["storey"] - 1) * self.p["floorHeight"] if c["storey"] > 1 else 0
                if c["gable"]:                                      # as high as the gable leaves room for, and none in a low one
                    y = v.b.eave + .35; tall = self.attic(v, u, c["width"], tall)
                    if letter not in "FB":
                        raise Misbuilt(f"{name}: {side} is no gable")
                    if not tall:
                        continue
                o = h.Win(u, y, c["width"], tall, c["columns"], c["rows"], c["lit"], c["curtain"], min(c["arch"], tall / 2), shutters=c["shutters"])
            v.slots.append(((i, 0), letter, name, o))
        for i, name, c, v, side in rows:                            # evenly in what doors, other windows and annexes leave free
            half, letter, w, n = v.half(side), v.letter(side), c["width"], 0; wing = w + .3 if c["shutters"] else 0
            for s in c["storeys"] or range(1, int(self.p["floors"]) + 1):
                y = (s - 1) * self.p["floorHeight"] + c["sill"]; taken = [(-half - 1, -half + .25), (half - .25, half + 1)]
                taken += [(o.u - o.w / 2 - .3, o.u + o.w / 2 + .3) for _, l, _, o in v.slots if l == letter and o.y < y + c["height"] + .3 and y < o.y + o.h + .3]
                for other in self.volumes.values():
                    span = v.across(other, side) if other is not v and other.form != "dormer" else None
                    if span and other.b.floor < v.b.floor + y + c["height"] and v.b.floor + y - .5 < other.b.ridge + .2:
                        taken.append((span[0] - .3, span[1] + .3))
                taken.sort(); end = taken[0][1]
                for a, e in taken[1:]:
                    if a - end >= w + wing + .3:
                        m = max(1, int(round((a - end) / c["spacing"])))
                        while m > 1 and (a - end) / m < w + wing + .45:
                            m -= 1
                        for j in range(m):
                            n += 1; key = f"{name}/{n}"
                            lit = .45 if self.rand(key + "/lit") < c["lit"] else 0; curtain = self.k.choice(f"house/{key}/curtain", (0, .35, .5, .5, .6)) if not lit else 0
                            v.slots.append(((i, n), letter, f"{name}/{n}", h.Win(end + (a - end) * (j + .5) / m, y, w, c["height"], c["columns"], c["rows"], lit, curtain, min(c["arch"], c["height"] / 2), shutters=c["shutters"])))
                    end = max(end, e)

    # ---- what the weather did ------------------------------------------------------------------------------------------
    def busy(self, v, side):
        """Stretches (z0, z1) in the frame of a volume where no slab of roof snow may come down: annexes, dormers, doors, pipes."""
        out = []; sign = {"front": -1, "back": 1}
        for other in self.volumes.values():
            span = v.across(other, side) if other is not v and other.form != "dormer" else None
            if other.form == "dormer" and other.against == side:
                u = [(x - v.centre[0]) * OUT[side][1] - (z - v.centre[1]) * OUT[side][0] for x, z in (other.rect()[:2], other.rect()[2:])]; span = min(u), max(u)
            if span:
                out.append((span[0] - .5, span[1] + .5))
        out += [(o.u - 1.6, o.u + 1.6) for _, l, _, o in v.slots if l == v.letter(side) and isinstance(o, h.Door)]
        flip = -1 if v.letter(side) == "R" else 1                    # on the R wall u runs against Z
        return sorted(tuple(sorted((a * flip, e * flip))) for a, e in out)

    def snow(self, v, s):
        b = v.b; melt = s["bare"]; cover = s["cover"]; slides = s["slides"]; w = np.array(self.p["wind"], float); w /= max(np.hypot(*w), 1e-9); big = b.l > 5 and v.form == "main" and b.form == "gable"
        pipes = [(c["across"], c["along"], max(c["size"]) * .8 if kind == "chimney" else .3) for _, kind, c in self.parts if kind in ("chimney", "flue") and c["host"] == v.id]
        if melt is None:
            melt = pipes
        if cover is None:
            cover = [1 - .38 * max(0, float(np.dot(OUT[v.side(l)], w))) for l in "RL"]
        if slides is None:
            slides = []
            for sign, letter in (1, "R"), (-1, "L"):
                if not big or sign not in b.sides or self.rand(f"{v.id}/slide{sign}") > .6:
                    continue
                taken = [(-99, -b.l / 2 + .3), *self.busy(v, v.side(letter)), *[(z - .8, z + .8) for x, z, _ in pipes if x * sign >= 0], (b.l / 2 - .3, 99)]; taken.sort()
                free, end = [], taken[0][1]
                for a, e in taken[1:]:
                    free.append((a - end, end, a)); end = max(end, e)
                room, a, e = max(free)
                if room > 1.5:
                    long = min(room, self.rand(f"{v.id}/long{sign}", 1.5, 2.4)); z = a + (room - long) * self.rand(f"{v.id}/where{sign}"); slides.append((sign, z, z + long, b.run * self.rand(f"{v.id}/crown{sign}", .42, .6)))
        depth = s["depth"] if s["depth"] is not None else .22 if v.form == "main" else .18
        ice = s["ice"] if s["ice"] is not None else [self.rand(f"{v.id}/ice{x}", .2, .6) for x in "ab"]
        return {"snow": (depth, *cover), "melt": tuple(tuple(m) for m in melt), "slides": tuple((int(q[0]), *q[1:]) for q in slides), "ice": tuple(ice)}

    def paths(self):
        """Trodden ways from the foot of every stair, in the building."""
        out = []
        for name, kind, c in self.parts:
            if kind not in ("entrance", "veranda", "portico", "broad-steps", "shore-stair"):
                continue
            v, side, u = self.place(c, name) if "x" in c else (*self.wall(c["host"], name), 0); way = "out"; far = (v.b.floor + .03) * 1.5
            if kind == "entrance":
                far = ((c["floor"] or v.b.floor) + .03) * 1.5; way = c["stair"]
            if kind == "portico" or kind == "broad-steps":
                far = v.b.floor * 2 + (0 if kind == "portico" else 1)
            bend = self.rand(name + "/bend", -.5, .5); z = c["depth"] if "depth" in c else 1.4; half = .55 if kind not in ("portico", "broad-steps") else .8
            line = [(u, z + far - .2), (u + bend * .2, z + far + .7), (u + bend, z + far + 1.7)]
            if way != "out":
                s = -1 if way == "left" else 1; q = z / 2 + .05; a = u + s * (c["width"] / 2 + far); line = [(a - s * .2, q), (a + s * .6, q + .2), (a + s * .8, q + 1.0)]
            out.append(([v.spot(side, *p) for p in line], half))
        return out

    def falls(self):
        """Heaps of the snow that slid off the main roof, in the building."""
        v = self.volumes["main"]; b = v.b
        return [([v.inside(s * (b.w / 2 + b.over + .2), z0 + .25), v.inside(s * (b.w / 2 + b.over + .25), z1 - .25)], .72, .6) for s, z0, z1, _ in b.slides]

    def ground(self):
        """Footprints that stop the drifts."""
        v = self.volumes["main"]
        if self.p["foundationType"] == "open":                      # snow gathers under the shore end only: the other piles may stand in the sea
            x, z = v.extent(); return [(-x + .5, z - 1.7, x - .5, z + .2)]
        return [v.rect(), *(a.rect() for a in self.volumes.values() if a.form not in ("main", "dormer") and abs(a.b.floor - v.b.floor) < .6)]

    def misfits(self):
        for v in self.volumes.values():
            b = v.b
            for letter in "FBRL":
                there = [(n, o) for _, l, n, o in v.slots if l == letter]
                if there and letter not in b.walls:
                    yield f"{there[0][0]}: {v.id} has no wall on its {v.side(letter)} side"
                half = (b.w if letter in "FB" else b.l) / 2
                for i, (n, o) in enumerate(there):
                    lo, hi, top = o.u - o.w / 2, o.u + o.w / 2, o.y + o.h
                    line = b.eave - .05 if letter in "RL" or b.form == "hip" else b.eave + b.rise(max(abs(lo), abs(hi))) - .1
                    if max(-lo, hi) > half - .1 or o.y < 0 or top > line:
                        yield f"{n}: {o.w:g} by {o.h:g} m at {o.u:.2f}, {o.y:.2f} does not fit the {v.side(letter)} wall of {v.id}, {2 * half:g} m wide with {line:.2f} m of height there"
                    for m, q in there[:i]:
                        if lo < q.u + q.w / 2 and q.u - q.w / 2 < hi and o.y < q.y + q.h and q.y < top:
                            yield f"{n} and {m} overlap on the {v.side(letter)} wall of {v.id}"
            if b.form == "hip" and (b.l < b.w or len(b.sides) < 2 or b.ends != "FB"):
                yield f"{v.id}: a hip roof needs a free volume whose ridge runs along its longer side"
            if b.form == "gambrel" and b.low <= b.pitch:
                yield f"{v.id}: the lower pitch of a gambrel roof is the steeper one"
            if v.form in ("lean-to", "gable", "dormer"):
                host = self.volumes[next(c for n, _, c in self.parts if n == v.id)["host"]].b; limit = host.ridge - .1
                if b.ridge > limit:
                    yield f"{v.id}: its ridge at {b.ridge:.2f} m stands above that of its host, {limit:.2f} m"
        for name, kind, c in self.parts:
            if kind in ON_ROOF:
                if c["host"] not in self.volumes:
                    raise Misbuilt(f"{name}: no volume {c['host']!r}")
                b = self.volumes[c["host"]].b
                if abs(c.get("across", 0)) > b.w / 2 - .2 or abs(c.get("along", 0)) > b.l / 2 - .3 or b.form == "hip" and abs(c.get("along", 0)) + abs(c.get("across", 0)) > b.l / 2:
                    yield f"{name}: stands outside {c['host']}"
            elif kind not in ("annex", "window", "windows", "gable-windows", "door", "drifts", "sled"):
                v, side, u = self.place(c, name) if "x" in c else (*self.wall(c["host"], name), 0.0)
                if abs(u) > v.half(side):
                    yield f"{name}: {u:.2f} m from the middle is beyond the {side} wall of {v.id}"


def fits(parameters, components, materials):
    """What the numbers alone do not show: openings that leave their wall or cut each other, and things that hang on nothing."""
    if materials.facade.surface not in (h.BOARDS, h.TIMBER):
        yield f"materials.facade: walls are {h.BOARDS} or {h.TIMBER}, not {materials.facade.surface}"
    if materials.roof.surface not in (("foliage",) if parameters.roof["cover"] == "turf" else ("roofing", "corrugated")):
        yield f"materials.roof: {materials.roof.surface} does not go with the cover {parameters.roof['cover']}; turf is foliage, any other roof roofing or corrugated"
    try:
        H = House(Kit(0, 0, "check"), parameters, components, materials); yield from H.misfits()
    except Misbuilt as error:
        yield str(error)


# ---- drawing -------------------------------------------------------------------------------------------------------------
@contextmanager
def inside(k, v):
    with k.at((v.centre[0], 0, v.centre[1]), v.turn) if v.turn or any(v.centre) else k.at():
        yield v.b


@generator("house", parameters=PARAMETERS, materials=MATERIALS, components=tuple(_types.values()), hosts=WALLS, check=fits)
def house(k, parameters, components, materials):
    H = House(k, parameters, components, materials); main = H.volumes["main"]; lie = lambda x, z: 0.0
    with inside(k, main) as b:
        h.block(k, b)
    for name, kind, c in H.parts:
        if kind in ("window", "windows", "gable-windows", "door"):
            continue
        if kind == "annex":
            with inside(k, H.volumes[name]) as b:
                h.block(k, b, name)
        elif kind in ("drifts", "sled"):
            lie = ground(k, H, c) if kind == "drifts" else lie
            if kind == "sled":
                x, _, z = c["position"]; things.sled(k, x, max(lie(x, z), 0) + .05, z, c["rotation"][0], c["length"])
        elif kind in ON_ROOF:
            if c["host"] not in H.volumes:
                raise Misbuilt(f"{name}: no volume {c['host']!r}")
            with inside(k, H.volumes[c["host"]]) as b:
                ON_ROOF[kind](k, H, b, c)
        else:
            v, side, u = H.place(c, name) if "x" in c else (*H.wall(c["host"], name), 0.0)
            door = H.doors[c["door"]][1] if c.get("door") else None
            with inside(k, v) as b, h.face(k, b, v.letter(side)):
                high = c["y"] if c.get("y") is not None else b.floor + (c["rise"] if c.get("rise") is not None else HIGH.get(kind, 1.5))
                if kind == "hood" and door and c["y"] is None and c["rise"] is None:
                    high = b.floor + door.y + door.h + .30
                    if v.letter(side) in "RL" and high + c["width"] / 2 * .63 > b.floor + b.eave - b.over * b.t_low:
                        continue                                    # under low eaves the roof itself shelters the door
                if c.get("at") is not None and kind in ROOM:
                    u = H.fit(name, kind, c, u, high if "rise" in c else c["y"], v, side)
                    if u is None:
                        continue
                ON_WALL[kind](k, H, b, c, u, high, v.half(side))


def ground(k, H, c):
    """Drifts, paths and fallen snow, in the building or in the frame of a volume."""
    def draw():
        heaps = [(line, r, t) for line, r, t in (q.values() for q in c["heaps"])] if c["heaps"] is not None else H.falls()
        lie = drifts(k, c["footprints"] if c["footprints"] is not None else H.ground(), c["wind"] or H.p["wind"], c["height"], c["reach"],
            [tuple(q.values()) for q in c["paths"]] if c["paths"] is not None else H.paths(), heaps)
        spots = [c["lumps"]] if c["lumps"] else [] if c["lumps"] is not None else [line for line, _, _ in heaps]
        for i, line in enumerate(spots):
            lumps(k, lie, line, c["spread"], c["count"], "fall" + (str(i) if i else ""), c["size"])
        return lie
    if c["host"] is None:
        return draw()
    with inside(k, H.volumes[c["host"]]):
        return draw()


HIGH = {"lamp": 1.9, "hood": 2.38, "lifebuoy": 1.45, "meter": 1.35, "hatch": -.5, "grille": 2.2, "dish": 2.3, "antlers": 2.6, "coil": 1.45, "sign": 1.5, "heat-pump": .6, "stockfish": 2.32, "scraper": -.02}


# What a fitting takes up on its wall: half the width, from where to where about its `y`, and whether it stands on the ground
ROOM = {"meter": (.35, -.8, .7, False), "grille": (.2, -.2, .2, False), "dish": (.45, -.45, .45, False), "antlers": (.5, -.2, .8, False), "coil": (.25, -.3, .3, False), "sign": (.4, -.5, .6, False),
        "lamp": (.12, -.2, .2, False), "hatch": (.55, -.4, .4, False), "heat-pump": (.6, -.5, .5, True), "oil-tank": (.5, 0, 2.3, True), "firewood": (.3, 0, 1.3, True), "gas": (.5, 0, 1.6, True),
        "shovel": (.3, 0, 1.5, True), "skis": (.4, 0, 2.1, True), "ladder": (.35, 0, 3, True)}


def _chimney(k, H, b, c):
    h.chimney(k, c["across"], c["along"], b.ridge + c["above"], b.ridge - c["below"], tuple(c["size"]), c["pots"], c["surface"], c["colour"])


def _flue(k, H, b, c):
    top = b.ridge + c["above"]; h.flue(k, c["across"], c["along"], top, b.ridge - c["below"], c["radius"])
    if c["stays"]:
        things.stay(k, c["across"], c["along"], top, b)


ON_ROOF = {"chimney": _chimney, "flue": _flue, "roof-ladder": lambda k, H, b, c: things.roof_ladder(k, b, 1 if c["slope"] > 0 else -1, c["along"]), "piles": lambda k, H, b, c: built.piles(k, b, c["quay"])}


def _entrance(k, H, b, c, u, y, half):
    h.entrance(k, u, c["floor"] if c["floor"] is not None else b.floor, c["stair"], c["width"], c["depth"], "" if c["rail"] == "none" else c["rail"], c["railing"], c["planks"], c["flight"])


def _vents(k, H, b, c, u, y, half):
    h.vents(k, c["places"] if c["places"] is not None else (-half * .6, half * .6), c["y"] if c["y"] is not None else b.floor - .5)


def _wood(k, H, b, c, u, y, half):
    a, e = (c["from"], c["to"]) if c["from"] is not None else (u - c["length"] / 2, u + c["length"] / 2); h.firewood(k, a, e, c["out"], c["y"], c["height"])


def _meter(k, H, b, c, u, y, half):
    things.meter(k, u, y, c["top"] if c["top"] is not None else b.floor + b.eave, c["foot"] if c["foot"] is not None else max(.3, b.floor - .55))


ON_WALL = {                                                          # (kit, house, block, settings, u, y, half the wall)
    "entrance": _entrance, "vents": _vents, "firewood": _wood, "meter": _meter,
    "hood": lambda k, H, b, c, u, y, _: h.hood(k, u, y, c["width"], c["depth"], b),
    "veranda": lambda k, H, b, c, u, y, _: built.veranda(k, b, u, c["depth"], c["railing"], c["posts"], c["feet"]),
    "veranda-roof": lambda k, H, b, c, u, y, _: built.veranda_roof(k, b, c["depth"], c["pitch"]),
    "portico": lambda k, H, b, c, u, y, _: built.portico(k, b, c["width"], c["depth"], c["height"]),
    "broad-steps": lambda k, H, b, c, u, y, _: built.broad_steps(k, b, c["width"]),
    "balcony": lambda k, H, b, c, u, y, _: built.balcony(k, b, u, b.floor + (c["storey"] - 1) * H.p["floorHeight"], c["width"], c["depth"], c["rail"], c["railing"], c["brackets"]),
    "escape-stair": lambda k, H, b, c, u, y, _: built.escape_stair(k, b, c["level"]),
    "quay": lambda k, H, b, c, u, y, _: built.quay(k, b, c["depth"], c["ladder"], c["gear"]),
    "shore-stair": lambda k, H, b, c, u, y, _: built.shore_stair(k, b, u, c["width"], c["depth"]),
    "lamp": lambda k, H, b, c, u, y, _: h.lamp(k, u, y), "lifebuoy": lambda k, H, b, c, u, y, _: built.lifebuoy(k, b, u, y),
    "hatch": lambda k, H, b, c, u, y, _: things.hatch(k, u, y, c["width"], c["height"], c["colour"]),
    "grille": lambda k, H, b, c, u, y, _: things.grille(k, u, y), "dish": lambda k, H, b, c, u, y, _: h.dish(k, u, y),
    "antlers": lambda k, H, b, c, u, y, _: things.antlers(k, u, y, c["size"]), "coil": lambda k, H, b, c, u, y, _: things.coil(k, u, y, c["radius"], c["colour"]),
    "sign": lambda k, H, b, c, u, y, _: things.sign(k, u, y, c["width"], c["height"]), "heat-pump": lambda k, H, b, c, u, y, _: things.heatpump(k, u, y),
    "stockfish": lambda k, H, b, c, u, y, _: things.stockfish(k, c["from"], c["to"], y),
    "oil-tank": lambda k, H, b, c, u, y, _: h.oil_tank(k, u, c["y"], c["length"], c["colour"]),
    "gas": lambda k, H, b, c, u, y, _: things.gas(k, u, y), "shovel": lambda k, H, b, c, u, y, _: things.shovel(k, u, y, c["out"], c["colour"]),
    "skis": lambda k, H, b, c, u, y, _: things.skis(k, u, y, tint=(c["colour"])), "ladder": lambda k, H, b, c, u, y, _: things.ladder(k, u, y, c["top"], c["lean"]),
    "scraper": lambda k, H, b, c, u, y, _: things.scraper(k, u, y, c["out"]),
    "snow-heap": lambda k, H, b, c, u, y, _: pillow(k, (u, y, c["out"]), c["size"], c["depth"], c["key"]),
    "icicles": lambda k, H, b, c, u, y, _: k.icicles(c["from"], c["to"], c["length"], c["key"], c["spacing"], c["cover"]),
}
