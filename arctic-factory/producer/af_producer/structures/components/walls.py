"""Walls in storeys and what is set in them: glazing, rows of windows, doors, entrances, accents, fins. Offices and stations share them.

A `Wall` is flat and upright. In its frame u runs to the right as seen from outside, y up from the ground and +z outwards. `lay` works out
once, before anything is drawn, where every opening goes, so that all levels of detail show the same wall; `draw` cuts the holes and
fills them. Rows of windows and glazing keep clear of whatever stands against the wall: a wing, an entrance, a door.
"""
from dataclasses import dataclass, field
from typing import Any, NamedTuple
import numpy as np
from ..design import Choice, Finish, Flag, List, Material, Number, Whole, component_type
from ..harbour import GALV
from ..houses_snow import pillow
from ..interior_proxy import window_proxy
from . import reveal, shaded, worn
from .openings import sectional_door

DARK = Finish("moulded", (.10, .105, .115), .25)
STEEL = Finish("metal", GALV, .4)

_share = lambda default: Number(0, 1, default, "share")
_where = dict(storeys=List(Whole(1, 20), 1, 20, None), span=List(Number(-1, 1, unit="share of half the wall"), 2, 2, (-1.0, 1.0)))
_light = dict(lit=_share(.25), blinds=_share(.25), recess=Number(.03, .6, .14), ledge=Flag(True), surround=Number(0, .5, 0), shutters=Flag(False))
_shape = dict(shape=Choice("square", "round", default="square"))      # round: a porthole as wide as the window
WALL_TYPES = (
    component_type("glazing", **_where, **_light, margin=Number(0, 10, .5), pane=Number(.5, 3.6, 1.5), rows=Whole(1, 6, 1), sill=Number(0, 2.5, .9), height=Number(.4, 6, None), spandrel=Number(0, 1.5, 0)),
    component_type("windows", **_where, **_light, margin=Number(0, 10, .7), spacing=Number(.8, 12, 2.8), columns=Whole(1, 60, None), sill=Number(.1, 2.5, .9), width=Number(.3, 3.6, 1.3), height=Number(.3, 4, 1.45), panes=Whole(1, 4, 2), **_shape),
    component_type("window", x=Number(-60, 60, 0), storey=Whole(1, 20, 1), **_light, sill=Number(0, 3, .9), width=Number(.3, 12, 1.3), height=Number(.3, 6, 1.45), panes=Whole(1, 12, 2), rows=Whole(1, 6, 1), **_shape),
    component_type("door", x=Number(-60, 60, 0), width=Number(.7, 2.4, 1.0), height=Number(1.8, 3, 2.1), glazed=Flag(True), finish=Material("door"), lamp=Flag(True), stair=Choice("out", "left", "right", default="out")),
    component_type("roller-door", x=Number(-60, 60, 0), width=Number(1.5, 6, 3.2), height=Number(1.8, 5, 2.8), finish=Material("door")),
    component_type("entrance", x=Number(-60, 60, 0), width=Number(1.8, 12, 4.2), depth=Number(.8, 6, 2.2), height=Number(2.2, 6, 2.9), canopy=Number(.1, 3, .9), pane=Number(.6, 2.4, 1.05), finish=Material("frame")),
    component_type("accent", **_where, finish=Material("accent")),
    component_type("fins", **_where, spacing=Number(.3, 6, 1.5), depth=Number(.05, .8, .28), thickness=Number(.02, .3, .06), margin=Number(0, 10, .5), finish=Material("trim")),
    component_type("sign", x=Number(-60, 60, 0), y=Number(0, 60), width=Number(.3, 12, 2.4), height=Number(.2, 3, .6), finish=Material("accent")),
    component_type("rain-pipe", x=Number(-60, 60, 0)),
    component_type("band", span=List(Number(-1, 1, unit="share of half the wall"), 2, 2, (-1.0, 1.0)), y=Number(-2, 60, 1.0), height=Number(.05, 6, .4), finish=Material("accent")),       # a stripe; y is above the first floor
    component_type("mosaic", **_where, width=Number(.3, 6, 1.2), share=_share(.35), rows=Whole(1, 6, 1), seed=Whole(0, 9999, 1), finishes=List(Material(), 1, 8, ("accent",))),     # cladding panels of other colours here and there
    component_type("balcony", x=Number(-60, 60, 0), storey=Whole(2, 20, 2), width=Number(1.2, 30, 3.2), depth=Number(.6, 4, 1.5), rail=Choice("bars", "glass", "solid", default="bars"), posts=Flag(False), finish=Material("trim")),
    component_type("bay", x=Number(-60, 60, 0), storeys=List(Whole(1, 20), 1, 20, None), width=Number(1.2, 12, 2.6), depth=Number(.3, 3, .9), pane=Number(.5, 2.4, 1.0), sill=Number(0, 1.6, .6), lit=_share(.6), finish=Material("accent")),
    component_type("sunshade", **_where, depth=Number(.2, 2, .8), blades=Whole(1, 12, 4), y=Number(1.5, 6, 2.6), margin=Number(0, 10, .4), finish=Material("trim")),
    component_type("louvres", x=Number(-60, 60, 0), storey=Whole(1, 20, 1), sill=Number(0, 4, .9), width=Number(.4, 12, 2.2), height=Number(.3, 4, 1.4), finish=Material("trim")),
)
WALL_MATERIALS = ("facade", "foundation", "frame", "trim", "door", "accent")     # slots every generator with such walls has


class Opening(NamedTuple):
    c: Any                          # its component
    u: float                        # the middle
    y: float                        # the foot
    w: float
    h: float
    key: str

    @property
    def box(self): return self.u - self.w / 2, self.y, self.u + self.w / 2, self.y + self.h


@dataclass
class Wall:
    host: str
    place: tuple                    # (x, z) of its middle in the structure
    yaw: float
    half: float
    floors: tuple                   # (level, height) of each storey, from the first
    low: float                      # where the wall starts, below the ground if it stands on it
    top: float
    plinth: float                   # foundation finish up to here
    covers: list = field(default_factory=list)       # (u0, y0, u1, y1) of what stands against it
    openings: list = field(default_factory=list)
    items: list = field(default_factory=list)        # components that cut no hole

    def frame(self, k):
        return k.at((self.place[0], 0, self.place[1]), yaw=self.yaw)

    def storeys(self, c):
        return [(i, *self.floors[i - 1]) for i in c.storeys or range(1, len(self.floors) + 1) if i <= len(self.floors)]

    def span(self, c, margin=0.0):
        return max(c.span[0] * self.half, -self.half + margin), min(c.span[1] * self.half, self.half - margin)


def free(lo, hi, blocks):
    """What is left of [lo, hi] without the blocks (a, b)."""
    left = [(lo, hi)]
    for a, b in blocks:
        left = [p for x, y in left for p in ((x, min(y, a)), (max(x, b), y)) if p[1] - p[0] > 1e-6]
    return left


def lay(wall, components):
    """Put the components of one wall in place. Yields a sentence for whatever does not fit."""
    fixed = [c for c in components if c.type in ("door", "roller-door", "entrance", "window", "louvres")]
    for c in fixed:
        level, tall = wall.floors[min(c.get("storey", 1), len(wall.floors)) - 1]; y = level + c.get("sill", 0)
        o = Opening(c, c.x, y, c.width, c.height, c.id)
        if abs(c.x) + c.width / 2 > wall.half + 1e-6 or o.y + o.h > (level + tall if "sill" in c else wall.top) + 1e-6 or c.get("storey", 1) > len(wall.floors):
            yield f"{c.id}: {c.type} of {c.width:g} by {c.height:g} m at {c.x:g} does not fit on {wall.host}, which is {2 * wall.half:g} m wide with {len(wall.floors)} storeys"
        for a, b, e, f in wall.covers:
            if o.box[0] < e and a < o.box[2] and o.box[1] < f and b < o.box[3]:
                yield f"{c.id}: something stands against {wall.host} at that place"
        (wall.items if c.type == "entrance" else wall.openings).append(o)
    for c in components:
        if c.type in ("bay", "balcony"):
            last = max(c.get("storeys") or (c.get("storey", len(wall.floors)),))
            if abs(c.x) + c.width / 2 > wall.half + 1e-6 or last > len(wall.floors):
                yield f"{c.id}: a {c.type} {c.width:g} m wide at {c.x:g} does not fit on {wall.host}, which is {2 * wall.half:g} m wide with {len(wall.floors)} storeys"
    bays = [(c.x - c.width / 2 - .1, level, c.x + c.width / 2 + .1, level + tall) for c in components if c.type == "bay" for _, level, tall in wall.storeys(c)]
    for o in wall.openings:
        if any(o.box[0] < e and a < o.box[2] and o.box[1] < f and b < o.box[3] for a, b, e, f in bays):
            yield f"{o.c.id}: there is a bay at that place on {wall.host}"
    blocks = [*wall.covers, *bays, *(o.box for o in wall.openings), *((a - .3, b, e + .3, f + .35) for a, b, e, f in (o.box for o in wall.items if o.c.type == "entrance"))]
    for c in components:
        if c.type not in ("glazing", "windows"):
            if c not in fixed:
                wall.items.append(c)
            continue
        lo, hi = wall.span(c, c.margin)
        for i, level, tall in wall.storeys(c):
            y = level + c.sill; h = c.height or tall - c.sill - .35
            if h < .3 or y + h > level + tall + 1e-6:
                yield f"{c.id}: {c.sill:g} m sill and {h:g} m height do not fit in storey {i} of {tall:g} m"; continue
            against = [(a - .12, e + .12) for a, b, e, f in blocks if y < f and b < y + h]
            if c.type == "glazing":
                made = [Opening(c, (a + b) / 2, y, b - a, h, f"{c.id}/{i}/{n}") for n, (a, b) in enumerate(free(lo, hi, against)) if b - a >= .7 * c.pane]
            else:
                n = c.columns or max(1, int((hi - lo + .01) / c.spacing)); step = (hi - lo) / n
                if step < c.width + .1:
                    yield f"{c.id}: {n} windows of {c.width:g} m do not fit in {hi - lo:g} m"; continue
                spots = [(j, lo + (j + .5) * step) for j in range(n)]
                made = [Opening(c, u, y, c.width, h, f"{c.id}/{i}/{j}") for j, u in spots if not any(u - c.width / 2 < b and a < u + c.width / 2 for a, b in against)]
            for o in made:
                for p in wall.openings:
                    if p.c is not c and o.box[0] < p.box[2] and p.box[0] < o.box[2] and o.box[1] < p.box[3] and p.box[1] < o.box[3]:
                        yield f"{c.id} overlaps {p.c.id} on {wall.host}"; break
            wall.openings += made


# ---- drawing -----------------------------------------------------------------------------------------------------------------
def _cells(k, wall, looks, upper=2):
    """The wall as rectangles (u0, y0, u1, y1, finish): plinth, facade and accents."""
    zones = [(-wall.half, wall.low, wall.half, wall.top, looks["facade"])]
    if looks.get("upper", looks["facade"]) != looks["facade"] and 1 < upper <= len(wall.floors):
        zones.append((-wall.half, wall.floors[upper - 1][0], wall.half, wall.top, looks["upper"]))
    for c in wall.items:
        kind = getattr(c, "type", None)
        if kind == "band":
            a, b = wall.span(c); y = wall.floors[0][0] + c.y; zones.append((a, y, b, y + c.height, c.finish))
        elif kind == "mosaic":
            a, b = wall.span(c); n = max(1, int(round((b - a) / c.width)))
            for i, level, tall in wall.storeys(c):
                for r in range(c.rows):
                    for j in range(n):
                        if k.rand((c.seed, c.id, i, r, j)) < c.share:
                            zones.append((a + (b - a) * j / n, level + tall * r / c.rows, a + (b - a) * (j + 1) / n, level + tall * (r + 1) / c.rows, k.choice((c.seed, c.id, i, r, j, "finish"), c.finishes)))
        if getattr(c, "type", None) == "accent":
            a, b = wall.span(c)
            zones += [(a, level if i > 1 else wall.plinth, b, level + tall if i < len(wall.floors) else wall.top, c.finish) for i, level, tall in wall.storeys(c)]
    if wall.plinth > wall.low:
        zones.append((-wall.half, wall.low, wall.half, wall.plinth, looks["foundation"]))
    us, ys = (sorted({min(max(z[i + j], lo), hi) for z in zones for j in (0, 2)}) for i, lo, hi in ((0, -wall.half, wall.half), (1, wall.low, wall.top)))
    for y0, y1 in zip(ys, ys[1:]):
        row = []
        for u0, u1 in zip(us, us[1:]):
            if u1 - u0 < 1e-6 or y1 - y0 < 1e-6:
                continue
            m, n = (u0 + u1) / 2, (y0 + y1) / 2; finish = [z[4] for z in zones if z[0] < m < z[2] and z[1] < n < z[3]][-1]
            if row and row[-1][4] == finish:
                row[-1] = (row[-1][0], y0, u1, y1, finish)
            else:
                row.append((u0, y0, u1, y1, finish))
        yield from row


def glazed(k, u, y, w, h, looks, columns, rows=1, lit=.25, blinds=.25, deep=.14, key="", spandrel=0.0, ledge=True, edge=.065, bar=.05):
    """Panes between mullions in a hole of the same size. Two neighbouring columns share a room, and so the light in it.

    `looks` has the finishes `frame` and `spandrel`. The grid of the panes stays at every level of detail."""
    d, frame = k.detail, looks["frame"]; u0, v0, v1 = u - w / 2, y, y + h; z = -deep if d < 2 else .014
    if d < 2:
        reveal(k, u0, v0, u0 + w, v1, z, frame)
    ys = [v0 + spandrel + edge] + [v0 + spandrel + (h - spandrel) * i / rows for i in range(1, rows)] + [v1 - edge]; xs = [u0 + edge] + [u0 + w * i / columns for i in range(1, columns)] + [u0 + w - edge]
    if d:
        k.panel((u0, v0, z), (u0 + w, v0, z), (u0, v1, z), *frame)
    else:
        bars = [(u0, v0, u0 + edge, v1), (u0 + w - edge, v0, u0 + w, v1), *((x - bar / 2, v0, x + bar / 2, v1) for x in xs[1:-1])]
        for a, b, c, e in bars:
            k.box(((a + c) / 2, (b + e) / 2, z + .035), (c - a, e - b, .07), *frame, skip="-z")
        for a, b in [(v0 + spandrel, v0 + spandrel + edge), (v1 - edge, v1), *((q - bar / 2, q + bar / 2) for q in ys[1:-1])]:
            k.box((u, (a + b) / 2, z + .03), (w, b - a, .06), *frame, skip="-z")
    off = .012 if d else 0.0
    if spandrel:
        for a, b in zip(xs, xs[1:]):
            k.panel((a + bar / 2, v0, z + off), (b - bar / 2, v0, z + off), (a + bar / 2, v0 + spandrel, z + off), *looks["spandrel"])
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        on = k.rand((key, "room", i // 2)) < lit
        for j, (c, e) in enumerate(zip(ys, ys[1:])):
            p = (a + bar / 2 * (i > 0), c + bar / 2 * (j > 0), b - bar / 2 * (i < columns - 1), e - bar / 2 * (j < rows - 1))
            window_proxy(k, *p, z + off, lit=on, key=(key, i, j))
            if d < 2 and j == rows - 1 and k.rand((key, "blind", i)) < blinds:      # a blind let down behind the pane
                low = p[3] - (p[3] - p[1]) * k.choice((key, "drop", i // 2), (.25, .4, .4, .65, 1.0)); tone = .78 if on else .50
                k.panel((p[0], low, z + off + .004), (p[2], low, z + off + .004), (p[0], p[3], z + off + .004), "glass", (tone, tone * .985, tone * .95), .22 if on else 0)
    if ledge and d == 0:
        k.box((u, v0 - .025, .05), (w + .12, .05, .22), *looks["ledge"]); pillow(k, (u, v0, .07), (w, .15), k.rand((key, "s"), .03, .08), f"{key}s")


def _door(k, o, looks):
    c, d = o.c, k.detail; u, y, w, h = o.u, o.y, o.w, o.h; z = -.10 if d < 2 else .015
    if d < 2:
        reveal(k, u - w / 2, y, u + w / 2, y + h, z, looks["frame"])
    k.panel((u - w / 2, y, z), (u + w / 2, y, z), (u - w / 2, y + h, z), *c.finish)
    if c.glazed:
        window_proxy(k, u - w * .28, y + h * .52, u + w * .28, y + h * .88, z + .012, lit=True, key=(o.key, "door"))
    if d < 2:
        for a, b, p, q in ((-w / 2 + .035, h / 2, .07, h), (w / 2 - .035, h / 2, .07, h), (0, h - .035, w, .07)):
            k.box((u + a, y + b, z + .03), (p, q, .06), *looks["frame"], skip="-z")
        k.box((u, y + h + .22, .32), (w + .5, .06, .68), *looks["trim"]); pillow(k, (u, y + h + .25, .32), (w + .44, .62), .12, f"{o.key}h")
    if d == 0:
        k.box((u, y + .14, z + .012), (w - .16, .24, .012), *STEEL, skip="-z"); k.pipe([(u + w * .34, y + .95, z), (u + w * .34, y + .95, z + .07), (u + w * .34, y + 1.25, z + .07), (u + w * .34, y + 1.25, z)], .013, *STEEL, 6)
        k.icicles((u - w / 2 - .2, y + h + .19, .64), (u + w / 2 + .2, y + h + .19, .64), .2, f"{o.key}i", .09, .5)
        if c.lamp:
            k.box((u - w / 2 - .22, y + h - .1, .06), (.12, .2, .12), *DARK); k.panel((u - w / 2 - .265, y + h - .18, .121), (u - w / 2 - .175, y + h - .18, .121), (u - w / 2 - .265, y + h - .04, .121), "glass", (1, .86, .62), .9)


def entrance(k, o, looks):
    """A glazed porch with a flat canopy on a concrete step, lit inside."""
    c, d = o.c, k.detail; w, h, out, y, u = o.w, o.h, c.depth, o.y, o.u; n = max(2, int(round(w / c.pane))); n += n % 2; frame = {**looks, "frame": c.finish}
    k.box((u, (y - 3) / 2, out / 2 + .35), (w + .5, y + 3, out + .7), *looks["foundation"], skip="-y-z")
    with k.at((u, 0, out)):
        glazed(k, 0, y, w, h, frame, n, 1, 1.0, 0.0, .03, f"{o.key}/f", ledge=False, edge=.09, bar=.07)
        if d == 0:                                                        # the middle pair are the doors
            pane = w / n
            for s in (-1, 1):
                k.pipe([(s * .09, y + .85, 0), (s * .09, y + .85, .09), (s * .09, y + 1.55, .09), (s * .09, y + 1.55, 0)], .016, *STEEL, 7)
                k.box((s * pane / 2, y + .17, .012), (pane - .08, .22, .018), *STEEL, skip="-z")
            k.box((0, y + 2.16, .012), (2 * pane, .06, .05), *c.finish, skip="-z")
    for s in (-1, 1):
        with k.at((u + s * w / 2, 0, out / 2), yaw=90 * s):
            glazed(k, 0, y, out, h, frame, max(1, int(round(out / c.pane))), 1, 1.0, 0.0, .03, f"{o.key}/{s}", ledge=False, edge=.09, bar=.07)
    wide, deep = w + 1.0, out + c.canopy
    k.box((u, y + h + .14, deep / 2), (wide, .28, deep), *looks["trim"], skip="-z")
    if d < 2:
        pillow(k, (u, y + h + .28, deep / 2), (wide - .06, deep - .06), .24, f"{o.key}c")
        for s in (-1, 1):
            k.box((u + s * (wide / 2 - .14), y + h / 2, deep - .14), (.11, h, .11), *c.finish, skip="-y+y")
            k.box((u + s * (wide / 2 - .14), (y - 1) / 2, deep - .14), (.3, y + 1, .3), *looks["foundation"], skip="-y")
    if d == 0:
        k.icicles((u - wide / 2, y + h + .02, deep), (u + wide / 2, y + h + .02, deep), .32, f"{o.key}i", .1, .5)
        for i in range(n // 2):
            x = u - w / 2 + (i + .5) * 2 * w / n; k.box((x, y + h - .012, out + c.canopy / 2), (.16, .03, .16), "glass", (1, .9, .72), .95, skip="+y")


def steps(k, u, out, y, wide, looks, steel=False):
    """Steps straight out from a wall down to the ground, with hand rails from four steps up. Returns how far out they end."""
    n = max(1, int(np.ceil((y - .02) / .17))); run = .30; finish = STEEL if steel else looks["foundation"]
    if k.detail == 2:
        k.beam((u, y - .12, out), (u, -.12, out + run * n), wide, .2, *finish)
        if not steel:
            for q in (-1, 1):
                side = [(u + q * wide / 2, -.8, out), (u + q * wide / 2, -.8, out + run * n), (u + q * wide / 2, 0, out + run * n), (u + q * wide / 2, y - .02, out)]; k.poly(side if q < 0 else side[::-1], *finish)
    for i in range(1, n) if k.detail < 2 else ():
        top = y * (1 - i / n); z = out + run * i
        if steel:
            k.box((u, top - .02, z - run / 2), (wide, .04, run + .02), *finish)
        else:
            k.box((u, (top - .8) / 2, z - run / 2 + .001 * i), (wide - .002 * i, top + .8, run), *finish, skip="-y")
    if n > 3:
        for s in (-1, 1):
            x = u + s * (wide / 2 - .05)
            k.rail([(x, y, out), (x, 0, out + run * n)], 1.0, 1.3)
            if steel:
                k.beam((x, y - .12, out), (x, -.15, out + run * n), .05, .2, *finish)
    return out + run * n


CLADDINGS = ("panels", "smooth", "battens", "planks", "cassettes", "staggered")     # joints every `panels` m and at the floors; none; raised battens; level laps; deep square trays; upright joints that shift by half from course to course


def _clad(k, cladding, wall, cell, near, finish, pitch):
    """What shows of a cladding on one cell of a wall, around its openings."""
    u0, y0, u1, y1 = cell; y0 = max(y0, wall.plinth); d = k.detail; seam = shaded(finish, .6); r = .008 if d == 0 else .014; pitch = pitch or .6
    def upright(step, lo, hi, shift=0.0, wide=None):
        for i in range(int(np.ceil((u0 + wall.half - shift) / step + 1e-6)), int((u1 + wall.half - shift) / step - 1e-6) + 1):
            u = i * step - wall.half + shift
            for a, b in free(lo, hi, [(q[1], q[3]) for q in near if q[0] - .04 < u < q[2] + .04]):
                if wide:
                    k.box((u, (a + b) / 2, .016), (wide, b - a, .032), *shaded(finish, .93), skip="-z" if d else "-z-y+y")
                else:
                    k.panel((u - r, a, .004), (u + r, a, .004), (u - r, b, .004), *seam)
    def level(step, draw):
        for i in range(int(np.ceil((y0 - wall.plinth) / step + 1e-6)), int((y1 - wall.plinth) / step - 1e-6) + 1):
            y = wall.plinth + i * step
            for a, b in free(u0, u1, [(q[0], q[2]) for q in near if q[1] - .03 < y < q[3] + .03]):
                draw(a, b, y)
    line = lambda a, b, y: k.panel((a, y - r, .005), (b, y - r, .005), (a, y + r, .005), *seam)
    if cladding == "battens":
        upright(max(.3, pitch / 2) * (1 if d == 0 else 2), y0, y1, wide=.06)
    elif cladding == "planks":
        level(.3 if d == 0 else .9, line if d else lambda a, b, y: k.panel((a, y - .012, .010), (b, y - .012, .010), (a, y + .022, .003), *shaded(finish, .72)))
    elif cladding == "cassettes":
        upright(pitch, y0, y1); level(pitch, line)
        if d == 0:
            upright(pitch, y0, y1, .025); level(pitch, lambda a, b, y: k.panel((a, y + .02, .003), (b, y + .02, .003), (a, y + .032, .003), *shaded(finish, 1.12)))
    elif cladding == "staggered":
        course = max(.6, pitch * .75); level(course, line)
        for i in range(int((y0 - wall.plinth) / course), int((y1 - wall.plinth) / course - 1e-6) + 1):
            lo, hi = max(y0, wall.plinth + i * course), min(y1, wall.plinth + (i + 1) * course)
            if hi - lo > .02:
                upright(pitch, lo, hi, pitch / 2 * (i % 2))


def porthole(k, u, y, r, frame, lit, key, z=.0):
    """A round window in a heavy ring, set on the wall."""
    n = (24, 12, 8)[k.detail]; a = np.arange(n) * 2 * np.pi / n; rings = (1.0, .8, .45) if k.detail == 0 else (1.0,)      # one pane: a fan with one set of texture coordinates
    q = np.array([(0, 0), *((s * r * np.cos(t), s * r * np.sin(t)) for s in rings[::-1] for t in a)]); m = np.arange(n); tri = [np.stack([0 * m, 1 + m, 1 + (m + 1) % n], -1)]
    for i in range(len(rings) - 1):
        b, c = 1 + i * n, 1 + (i + 1) * n; tri += [np.stack([b + m, c + m, c + (m + 1) % n], -1), np.stack([b + m, c + (m + 1) % n, b + (m + 1) % n], -1)]
    dim = np.array([1.0] + [v for v in (((.97, .85, .6) if k.detail == 0 else (.85,))) for _ in a]) * (1 + .25 * q[:, 1] / r); base = np.array((.66, .55, .40) if lit else (.095, .115, .135))
    k.add(np.column_stack([q + (u, y), np.full(len(q), z + .02)]), np.concatenate(tri), np.broadcast_to((0., 0., 1.), (len(q), 3)), (q + (u, y)) * (1, -1), "glass", np.clip(base * dim[:, None], 0, 1), .42 * dim * bool(lit))
    k.lathe([(r * 1.16 + .03, 0), (r * 1.12 + .03, .05), (r, .055), (r * .97, .015)], *frame, n, (u, y, z), (0, 0, 1))


def _casing(k, o, looks):
    """A raised frame round a window, and shutters beside it."""
    c, d = o.c, k.detail; s = c.get("surround", 0); w, h, u, y = o.w, o.h, o.u, o.y
    if s and c.get("shape") != "round":
        for a, b, p, q in ((-(w + s) / 2, h / 2, s, h + 2 * s), ((w + s) / 2, h / 2, s, h + 2 * s), (0, h + s / 2, w, s), (0, -s / 2, w, s)):
            k.box((u + a, y + b, .02), (p, q, .07), *looks["trim"], skip="-z")
    if c.get("shutters"):
        leaf = min(.55, w * .4)
        for q in (-1, 1):
            x = u + q * (w / 2 + s + leaf / 2 + .02); k.box((x, y + h / 2, .03), (leaf, h, .05), *looks["shutters"], skip="-z")
            for i in range(int(h / .16) if d == 0 else 0):
                k.box((x, y + .1 + i * .16, .062), (leaf - .12, .03, .02), *shaded(looks["shutters"], .8), skip="-z")


def _louvres(k, o):
    c, d = o.c, k.detail; z = -.10 if d < 2 else .012
    if d < 2:
        reveal(k, o.u - o.w / 2, o.y, o.u + o.w / 2, o.y + o.h, z, c.finish)
    k.panel((o.u - o.w / 2, o.y, z), (o.u + o.w / 2, o.y, z), (o.u - o.w / 2, o.y + o.h, z), *(DARK if d < 2 else shaded(c.finish, .6)))
    n = int(o.h / (.11, .3)[d]) if d < 2 else 0
    for i in range(n):
        y = o.y + (i + .5) * o.h / n; k.panel((o.u - o.w / 2, y - .03, .01), (o.u + o.w / 2, y - .03, .01), (o.u - o.w / 2, y + .05, z + .02), *c.finish)


def _sunshade(k, c, a, b, y):
    """Blades on brackets over a row of windows."""
    n = c.blades if k.detail == 0 else min(c.blades, 2) if k.detail == 1 else 1
    for i in range(n):
        z = c.depth * (i + .75) / n if n > 1 else c.depth / 2
        k.box(((a + b) / 2, y, z), (b - a, .04, c.depth / n * .55 if n > 1 else c.depth), *c.finish)
    for u in np.linspace(a + .1, b - .1, max(2, int((b - a) / 2.4) + 1)) if k.detail < 2 else ():
        k.box((u, y - .05, c.depth / 2), (.04, .07, c.depth), *c.finish, skip="-z")
    pillow(k, ((a + b) / 2, y + .02, c.depth / 2), (b - a, c.depth * .9), .05, f"{c.id}{a:.1f}{y:.1f}")


def balcony(k, wall, c, looks):
    d = k.detail; y = wall.floors[c.storey - 1][0]; w, out, u = c.width, c.depth, c.x
    k.box((u, y - .10, out / 2), (w, .20, out), *looks["foundation"], skip="-z"); k.box((u, y - .10, out + .01), (w + .02, .22, .04), *c.finish)
    sides = (((u - w / 2, out), (u + w / 2, out)), ((u - w / 2, 0), (u - w / 2, out)), ((u + w / 2, 0), (u + w / 2, out)))
    if c.rail == "bars":
        k.rail([(u - w / 2 + .04, y, .02), (u - w / 2 + .04, y, out - .04), (u + w / 2 - .04, y, out - .04), (u + w / 2 - .04, y, .02)], 1.05, 1.2)
        for i in range(int(w / .13) if d == 0 else 0):
            x = u - w / 2 + .1 + i * .13; k.box((x, y + .52, out - .04), (.016, 1.0, .016), *c.finish, skip="-y+y")
    for i, (a, b) in enumerate(sides) if c.rail != "bars" else ():
        size = (w, 1.0, .05) if i == 0 else (.05, 1.0, out); at = ((a[0] + b[0]) / 2 + (0, .025, -.025)[i], y + .5, (a[1] + b[1]) / 2 - .025 * (i == 0))
        k.box(at, size, *(("glass", (.30, .38, .40), 0) if c.rail == "glass" else c.finish)); k.box((at[0], y + 1.03, at[2]), (size[0] + .02, .06, size[2] + .02), *c.finish)
    if c.posts:
        for q in (-1, 1):
            k.cylinder((u + q * (w / 2 - .12), min(wall.low, -1.0), out - .12), (u + q * (w / 2 - .12), y - .15, out - .12), .07, *c.finish, (10, 6, 4)[d])
    pillow(k, (u - w * .1, y, out * .45), (w * .7, out * .7), .14, c.id)
    if d == 0:
        k.icicles((u - w / 2, y - .2, out), (u + w / 2, y - .2, out), .3, f"{c.id}i", .1, .4)


def bay(k, wall, c, looks):
    """A box that stands out from the wall over one storey or several, with glass at its front and its sides."""
    d = k.detail; levels = wall.storeys(c)
    if not levels:
        return
    w, out, u = c.width, c.depth, c.x; lo = levels[0][1] - (.25 if levels[0][0] > 1 else 0); hi = levels[-1][1] + levels[-1][2] - .1; n = max(1, int(round(w / c.pane))); low = wall.low if levels[0][0] == 1 and wall.plinth > wall.low else lo
    for (x, z, yaw, wide, m) in ((u, out, 0, w, n), (u - w / 2, out / 2, -90, out, max(1, int(round(out / c.pane)))), (u + w / 2, out / 2, 90, out, max(1, int(round(out / c.pane))))):
        with k.at((x, 0, z), yaw=yaw):
            glass = [(-wide / 2 + .12, y + c.sill, wide - .24, t - c.sill - .4, i) for i, y, t in levels] if wide > .55 else []
            k.panel((-wide / 2, low, 0), (wide / 2, low, 0), (-wide / 2, hi, 0), *c.finish, [(a + wide / 2, y - low, a + wide / 2 + p, y + q - low) for a, y, p, q, _ in glass] if d < 2 else ())
            for a, y, p, q, i in glass:
                glazed(k, a + p / 2, y, p, q, looks, m, 1, c.lit, .1, .06, f"{c.id}/{i}/{yaw}", ledge=False)
    k.panel((u - w / 2, lo, 0), (u + w / 2, lo, 0), (u - w / 2, lo, out), *shaded(c.finish, .7)); k.box((u, hi + .05, out / 2 + .04), (w + .16, .12, out + .08), *looks["trim"], skip="-z"); pillow(k, (u, hi + .11, out / 2), (w, out), .16, c.id)


def draw(k, wall, looks, panels=1.2, cladding="panels", upper=2, band=0.0):
    """One wall with everything on it. `panels` is the distance of the upright joints, 0 for a cladding without any; `cladding` says how it
    is laid (see CLADDINGS), `upper` from which storey on it has the finish of that name, `band` how high the courses at the floors are.

    `looks` has the slots of WALL_MATERIALS and `spandrel` and `ledge`."""
    d = k.detail
    with wall.frame(k):
        boxes = [o.box for o in wall.openings]; solid = {o.box for o in wall.openings if o.c.get("shape") == "round"}
        for u0, y0, u1, y1, finish in _cells(k, wall, looks, upper):
            near = [b for b in boxes if b[0] < u1 and u0 < b[2] and b[1] < y1 and y0 < b[3]]
            k.panel((u0, y0, 0), (u1, y0, 0), (u0, y1, 0), *finish, [(a - u0, b - y0, c - u0, e - y0) for a, b, c, e in near if (a, b, c, e) not in solid] if d < 2 else ())
            if cladding != "panels" and d < 2 and y1 > wall.plinth + 1e-6:
                _clad(k, cladding, wall, (u0, y0, u1, y1), near, finish, panels)
            if cladding != "panels" or d == 2 or not panels or y1 <= wall.plinth + 1e-6:
                continue
            seam, r = shaded(finish, .62), .007 if d == 0 else .012
            for i in range(int(np.ceil((u0 + wall.half) / panels + 1e-6)), int((u1 + wall.half) / panels - 1e-6) + 1):
                u = i * panels - wall.half
                if u < wall.half - .2:
                    for a, b in free(y0, y1, [(q[1], q[3]) for q in near if q[0] - .02 < u < q[2] + .02]):
                        k.panel((u - r, a, .004), (u + r, a, .004), (u - r, b, .004), *seam)
            for level, _ in wall.floors[1:]:
                if y0 + .05 < level <= y1 + 1e-6:
                    for a, b in free(u0, u1, [(q[0], q[2]) for q in near if q[1] - .02 < level < q[3] + .02]):
                        k.panel((a, level - r, .005), (b, level - r, .005), (a, level + r, .005), *seam)
        for level, _ in wall.floors[1:] if band and d < 2 else ():
            for a, b in free(-wall.half, wall.half, [(q[0] - .02, q[2] + .02) for q in (*boxes, *wall.covers) if q[1] < level + band / 2 and level - band / 2 < q[3]]):
                k.box(((a + b) / 2, level, .02), (b - a, band, .08), *looks["trim"], skip="-z")
        for o in wall.openings:
            c = o.c
            if c.get("surround") or c.get("shutters"):
                _casing(k, o, looks)
            if c.get("shape") == "round":
                porthole(k, o.u, o.y + o.h / 2, min(o.w, o.h) / 2, looks["frame"], k.rand((o.key, "room")) < c.lit, o.key); continue
            if c.type == "louvres":
                _louvres(k, o); continue
            if c.type == "door":
                _door(k, o, looks)
            elif c.type == "roller-door":
                sectional_door(k, o.u, o.y, o.w, o.h, {"reveal": looks["frame"], "door": c.finish, "joint": shaded(c.finish, .6), "casing": looks["trim"]})
            else:
                n = max(1, int(round(o.w / c.pane))) if c.type == "glazing" else c.panes
                glazed(k, o.u, o.y, o.w, o.h, looks, n, c.get("rows", 1), c.lit, c.blinds, c.recess, o.key, c.get("spandrel", 0.0), c.ledge)
        for c in wall.items:
            if isinstance(c, Opening):
                entrance(k, c, looks)
            elif c.type == "fins":
                a, b = wall.span(c, c.margin); n = max(1, int(round((b - a) / c.spacing))); levels = wall.storeys(c)
                if levels:
                    lo, hi = levels[0][1], levels[-1][1] + levels[-1][2]
                    for i in range(n + 1):
                        u = a + (b - a) * i / n
                        if not any(p < u < q and y < hi and lo < e for p, y, q, e in wall.covers):
                            k.box((u, (lo + hi) / 2, c.depth / 2), (c.thickness, hi - lo, c.depth), *c.finish, skip="-z")
            elif c.type == "balcony":
                balcony(k, wall, c, looks)
            elif c.type == "bay":
                bay(k, wall, c, looks)
            elif c.type == "sunshade":
                a, b = wall.span(c, c.margin)
                for _, level, _ in wall.storeys(c):
                    for p, q in free(a, b, [(e[0], e[2]) for e in wall.covers if e[1] < level + c.y < e[3]]):
                        if q - p > .5:
                            _sunshade(k, c, p, q, level + c.y)
            elif c.type == "sign":
                k.box((c.x, c.y + c.height / 2, .07), (c.width, c.height, .10), *c.finish)
                if d == 0:
                    pillow(k, (c.x, c.y + c.height, .07), (c.width, .1), .05, c.id)
            elif c.type == "rain-pipe" and d < 2:
                k.pipe([(c.x, max(wall.low, -.2), .10), (c.x, wall.top - .25, .10)], .05, *worn(looks["trim"], .2), (8, 4)[d])
                for y in np.arange(wall.plinth + .6, wall.top - .4, 2.4) if d == 0 else ():
                    k.box((c.x, y, .06), (.14, .05, .12), *STEEL, skip="-z")
