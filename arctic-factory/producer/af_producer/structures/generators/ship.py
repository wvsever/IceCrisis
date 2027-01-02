"""Ships and boats: a lofted hull with decks, houses and gear. The definitions are in arctic-factory/definitions/structures/ships.

Places are given as on a drawing of the ship: x in metres from the centre line to starboard, y above the host, and z in metres aft of the
bow. The host of a component is the sea (none), `deck`, `foredeck`, `sheer` (the plate edge), or the top of a house or a deck plate by its ID.
`lines` is the drawing of the hull. `length` and `beam` stretch the ship from it: hull, houses and places move apart, but doors,
windows, rails and gear keep their size. `form` reshapes the drawn lines: more sheer, a raking stem, another stern. What stands on the hull or
hangs at it moves along. `spray` is how much ice has frozen to the ship, and stripes, emblems and bands add colour to hull and houses. Shapes come from ships.py, ships_hull.py and ships_details.py, gear from components/ship_gear.py.
"""
import numpy as np
from .. import ships as s
from ..components.fishing_gear import FISHING, ON_HULL
from ..components.ship_gear import GEAR
from ..design import Choice, Colour, Component, Finish, Flag, Group, List, Material, Number, Point, Settings, Text, Whole, component_type, generator
from ..ships_details import (anchor_wash, bilge_keels, draught_marks, eaves_ice, frosted_rail, hull_ice, hull_text, lettering, load_line, on_plate, patch, propeller, rudder,
                             scuppers, streak)
from ..ships_hull import ANTIFOUL, DECK, GALV, STEEL, WHITE, WOOD, YELLOW, Hull, curve, pick, sheet, smooth

WALLS = ("front", "port-corner", "port", "back", "starboard", "starboard-corner")          # edges of an outline, in the order of ships.outline
BACKWARDS = {"front", "starboard", "starboard-corner"}                                      # these run from starboard to port, or from aft to forward
LINES = ("deck", "foredeck", "sheer", "sea")
camel = lambda name: name.replace("-c", "C")
XY = lambda least=2, **more: List(Point(size=2), least, 24, **more)


def outlined(**more):
    """Plan of a house or a deck plate: half its width, from and to in metres aft of the bow, and the front corners cut by nose (lengthwise) and chamfer (sideways)."""
    return Group(half=Number(.2, 20), start=Number(-5, 300), end=Number(0, 300), nose=Number(0, 20, 0), chamfer=Number(0, 15, 0), **more)


OPENING = Group(wall=Choice("front", "corners", "port", "starboard", "sides", "back", "across", default="front"), kind=Choice("windows", "door", "scuttles", default="windows"),
                count=Whole(1, 30, 1), width=Number(.2, 4, None), height=Number(.2, 3, None), sill=Number(0, 4, 1.0), start=Number(0, 30, .5), end=Number(0, 30, None),
                gap=Number(.02, 1, .16), at=List(Number(0, 60), 0, 20, ()), glazed=Flag(True), paint=Colour(None))
SHELL = dict(line=Choice(*LINES, default="deck"), start=Number(-2, 300, None), end=Number(0, 300, None))
TYPES = [
    component_type("deck", **SHELL, paint=Material("deck"), camber=Number(0, .5, .1), across=Number(.1, 4, 1.5)),
    component_type("bulwark", **SHELL, paint=Material("trim"), cap=Material(None), capSize=Point((.06, .07), 2), stays=Number(0, 5, 0), depth=Number(0, 1, .42)),
    component_type("strake", **SHELL, paint=Material("fender"), radius=Number(.01, .6), follow=Number(0, 1, 1, "share of the height of the line"), offset=Number(-3, 6, 0),
                   rise=Number(0, 3, 0), riseTo=Number(0, 1, .4, "share of the length over which it comes down"), sink=Number(0, 3, .35)),
    component_type("bulkhead", line=Choice(*LINES, default="foredeck"), paint=Material("trim"), openings=List(OPENING, 0, 20, ()), above=Number(0, 1, .12), inset=Number(0, 1, .06), chance=Text(None)),
    component_type("house", outline=outlined(), height=Number(.3, 12), flare=Number(0, 1, 0), paint=Material("house"), frames=Material(None), openings=List(OPENING, 0, 40, ()),
                   lit=Number(0, 1, .12, "share of lit windows"), bridge=Flag(False), ice=Group(**{camel(w): Number(-1, 1, 0, "how high spray froze to the wall; -1 for the ledges of the windows only") for w in WALLS}), corners=Material(None), chance=Text(None),
                   lean=Number(-.35, .6, 0, "how far the front leans aft, or forward if below 0, for each metre of height"), bands=List(Group(start=Number(0, 12), end=Number(.02, 12), paint=Material("trim")), 0, 4, ())),
    component_type("deck-plate", outline=outlined(optional=True), margin=Number(-.5, 3, .5), paint=Material("deck"), edge=Material("house"), thickness=Number(.03, .6, .16), under=Flag(True),
                   rails=Whole(0, 4, 0), openSides=List(Choice(*WALLS), 0, 5, ()), brackets=Number(0, 6, 0), icicles=Number(0, 2, 0), iceCover=Number(0, 1, .7), frost=Number(0, .2, 0),
                   frostAft=Point((1.5, 1.5), 2)),
    component_type("stern-ramp", half=Number(.5, 5), start=Number(1, 300), sill=Number(-.5, 3, .45), bend=Number(1, 3, 1.45), paint=Material("fender"), walls=Material("trim")),
    component_type("stairs", to=Point(), toHost=Text(None), width=Number(.4, 2, .7), both=Flag(False)),
    component_type("windlass", line=Choice(*LINES, default="foredeck"), spread=Number(.2, 4, 1), hawse=Number(0, 50)),
    component_type("bow-anchor", size=Number(.1, 3, 1), wash=Flag(True), plate=Flag(True), side=Choice("both", "starboard", default="both")),
    component_type("fairleads", line=Choice(*LINES, default="deck"), at=List(Number(0, 300), 1, 12)),
    component_type("scuttles", at=List(Number(0, 300), 1, 40), radius=Number(.05, .5, .17)),
    component_type("drains", line=Choice(*LINES, default="sea"), at=List(Number(0, 300), 1, 40), radius=Number(.02, .3, .05), large=Flag(False)),
    component_type("plate", size=Point(size=2), side=Choice("both", "port", "starboard", default="both"), shade=Number(.3, 2, 1.1), paint=Material("hull"), out=Number(.005, .1, .012)),
    component_type("stripe", line=Choice(*LINES, default="sheer"), side=Choice("both", "port", "starboard", default="both"), height=Number(.02, 12, .2), start=Number(-2, 300, None), end=Number(0, 300, None),
                   slant=Number(-3, 3, 0, "metres aft for each metre up"), count=Whole(1, 12, 1), step=Number(0, 50, 1, "metres from stripe to stripe"), paint=Material("trim")),
    component_type("emblem", line=Choice(*LINES, default="sheer"), side=Choice("both", "port", "starboard", default="both"), size=Number(.1, 10, .8), paint=Material("trim"),
                   form=Choice("disc", "ring", "diamond", "star", "cross", "chevron", "wave", default="disc")),
    component_type("planking", end=Number(0, 300), half=Number(.5, 20), paint=Material(None), bars=Number(2, 20, 6.8), crashRail=Number(0, 20, 0), railHeight=Number(.5, 4, 1.75)),
    component_type("propeller", radius=Number(.05, 4), blades=Whole(2, 6, 4), nozzle=Flag(False), shaft=Number(0, 30, 0), both=Flag(False)),
    component_type("rudder", height=Number(.2, 8), chord=Number(.1, 4), both=Flag(False)),
    component_type("bilge-keels", start=Number(0, 300), end=Number(0, 300), depth=Number(.05, 1, .3)),
    component_type("rail-ice", **SHELL, drop=Number(.05, 4, 1), thick=Number(.01, .4, .1), strength=Number(0, 1, .9), side=Choice("port", "starboard"), inside=Number(.05, 1, .35), fade=Number(.05, 1, .35),
                   icicles=Number(0, 2, .5), lid=Material("trim"), under=Material("hull"), chance=Text(None)),
    *GEAR.values(), *FISHING.values()]
STRETCHED = {"deck", "bulwark", "strake"}                                                   # drawn before the rest, because others stand on them


class Ship:
    """The hull with its named lines, and where things are."""
    def __init__(self, k, p, components, m):
        g = p.lines; self.k, self.p, self.m, self.components = k, p, m, components
        self.old = g
        if p.form:
            g = reshaped(g, p.form)
        self.g, self.draught = g, p.form.draught if p.form else 1.0; self.length, self.beam = p.length or g.length, p.beam or g.beam; self.along, self.across = self.length / g.length, self.beam / g.beam
        stretch = lambda points: [(a * self.along, y) for a, y in points]
        more = {n: g[n] for n in ("bow", "entry", "waterline", "flare", "bilge", "forefoot", "cruiser")} | dict(stern_deck=g.sternDeck, stern_water=g.sternWater)
        self.hull = Hull(self.length, self.beam, [(y, a * self.along) for y, a in g.stem], [(y, a * self.along) for y, a in g.stern], stretch(g.keel), stretch(g.deck), stretch(g.sheer),
                         reference=stretch(g.reference) if g.reference else None, thickness=g.thickness, bands=(p.bootTop[0], p.bootTop[1]), **more)
        self.hull.port_tint = m.trim.tint
        if p.rustRuns:
            self.hull.rusty, self.hull.runs = np.array(p.rustRuns.colour), p.rustRuns.size
        self.lines = {"deck": self.hull.deck, "sheer": self.hull.top, "foredeck": curve([(a / g.length, y) for a, y in g.foredeck]) if g.foredeck else self.hull.deck, "sea": None}
        self.kinds = {c.id: c for c in components}; self.tops, self.plans = {}, {}
        self.ramp = next((c for c in components if c.type == "stern-ramp"), None)

    def moved(self, y, aft):
        """A height and place above the sea on the drawn lines, as they come out on the reshaped ones: sides rise with the sheer, and what hangs at the stem follows it."""
        if not self.p.form:
            return y, aft
        old, new = self.old, self.g; ratio = self.draught if y < 0 else float(curve(new.sheer)(aft) / curve(old.sheer)(aft)); up = y * ratio
        stem, now = float(curve(old.stem)(y)), float(curve(new.stem)(up)); near = 1 - float(smooth(.25, 1.5, aft - stem)); return up, aft + (now - stem) * near

    def z(self, aft): return aft * self.along - self.length / 2

    def height(self, host, aft):
        """Level of a host there, above the sea."""
        if host in (None, "sea"):
            return 0.0
        return self.hull.level(self.z(aft), self.lines[host]) if host in self.lines else self.top(host)

    def plan(self, c):
        o = c.outline
        if o:
            return s.outline(o.half * self.across, self.z(o.start), self.z(o.end), o.nose * self.along, o.chamfer * self.across)
        return s.offset(self.plan(self.kinds[c.host]), c.margin)

    def foot(self, c):
        """Height at which a house or plate begins: y above its host, at the after end of its plan."""
        return c.position[1] + self.height(c.host, c.position[2])

    def top(self, name):
        c = self.kinds[name]; return self.foot(c) + (c.height if c.type == "house" else 0)

    def at(self, c, port=False):
        """Frame of a component: (position, yaw, pitch, roll) for Kit.at."""
        x, y, aft = c.position; yaw, pitch, roll = c.rotation; f = -1 if port else 1
        if c.host in (None, "sea"):
            y, aft = self.moved(y, aft)
        return (f * x * self.across, y + self.height(c.host, aft), self.z(aft)), f * yaw, pitch, f * roll

    # ---- walls ---------------------------------------------------------------------------------------------------------
    def openings(self, c, lengths):
        """{edge: openings} as ships.house takes them, from a list that names the walls."""
        names = WALLS if len(lengths) == 6 else ("front", "port", "back", "starboard") if len(lengths) == 4 else ("across",); made = {}
        pairs = {"corners": ("port-corner", "starboard-corner"), "sides": ("port", "starboard")}
        for o in c.openings:
            for wall in pairs.get(o.wall, (o.wall,)):
                if wall not in names:
                    yield None, f"{c.id}: has no wall {o.wall}"; continue
                i = names.index(wall); long = lengths[i]; turned = wall in BACKWARDS; items = made.setdefault(i, [])
                if o.kind == "windows":
                    end = o.start if o.end is None else o.end; lo, hi = (end, o.start) if turned else (o.start, end); room = long - lo - hi
                    w = o.width or (room - o.gap * (o.count - 1)) / o.count; h = o.height or .8
                    if w < .2 or w * o.count > room + 1e-6:
                        yield None, f"{c.id}: {o.count} windows do not fit the wall {wall} of {long:.1f} m"; continue
                    items.append(("row", o.count, w, h, o.sill, lo, hi))
                    top = o.sill + h
                else:
                    half = (o.width or (.75 if o.kind == "door" else .32)) / 2; top = o.sill + half if o.kind == "scuttles" else o.height or 1.85
                    for u in o.at:
                        if not half < u < long - half:
                            yield None, f"{c.id}: a {o.kind.rstrip('s')} at {u:g} m does not fit the wall {wall} of {long:.1f} m"; continue
                        u = long - u if turned else u
                        items.append(s.port(u, o.sill, half) if o.kind == "scuttles" else s.door(u, o.paint or self.m.door.tint, half * 2, top, o.glazed))
                if c.type == "house" and top > c.height:
                    yield None, f"{c.id}: openings on the wall {wall} reach {top:.2f} m, above its height of {c.height:g} m"
        for i, items in made.items():
            yield i, items

    def lengths(self, c):
        p = np.array(self.plan(c)); return np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)

    def bulkhead_half(self, c): return self.hull.at(self.z(c.position[2]), self.height("deck", c.position[2]) + 1.75) - c.inset

    # ---- drawing -------------------------------------------------------------------------------------------------------
    def shell(self):
        k, h, p, m = self.k, self.hull, self.p, self.m; y = lambda a: h.level(self.z(a)); q = p.ports; w = q.width if q else 0
        self.ports = [(self.z(a), self.z(a) + w) for a in q.at] if q else []
        spots = [(a + w / 2, h.level(a) + .05, q.rust + q.rustMore * k.rand(f"port{i}"), q.rustWidth, q.rustLength) for i, (a, _) in enumerate(self.ports)]
        spots += [(self.z(a), up, strong, wide, long) for a, up, strong, wide, long in p.rust]
        self.paint = (m.antifouling.tint, m.boottop.tint, m.hull.tint, (p.bulwark or m.hull).tint); self.hull_wear = m.hull.wear
        fine = [self.z(a) for lo, hi, step in p.fine for a in np.arange(lo, hi, step)]
        h.draw(k, self.paint, p.columns, p.rows, m.hull.surface, self.hull_wear, self.ports, spots, fine=fine, plates=tuple(p.plates) if p.plates else None)

    def deck(self, c):
        a, b = self.ends(c); hole = None
        if self.ramp and c.line == "deck":
            hole = self.ramp.half * self.across, self.z(self.ramp.start)
        self.hull.deck_plate(self.k, c.paint.tint, c.paint.surface, c.paint.wear, self.lines[c.line], a, b, c.camber, c.across, hole)

    def ends(self, c): return (None if c.start is None else self.z(c.start)), (None if c.end is None else self.z(c.end))

    def bulwark(self, c):
        a, b = self.ends(c)
        self.hull.bulwark(self.k, c.paint.tint, None if c.line == "deck" else self.lines[c.line], a, b, c.paint.surface, c.paint.wear, c.cap and c.cap.tint, c.capSize, c.stays, c.depth)

    def strake(self, c):
        line, (a, b) = self.lines[c.line], self.ends(c)
        self.hull.strake(self.k, lambda t: (line(t) * c.follow if line else 0 * t) + c.offset + c.rise * smooth(c.riseTo, 0, t), c.radius, c.paint.tint, c.paint.surface, c.paint.wear, a, b, sink=c.sink)

    def transom(self):
        """Flat stern with its rail cap, and the ramp through it."""
        k, h, r, m = self.k, self.hull, self.ramp, self.m
        half = r.half * self.across if r else 0; h.transom(k, self.paint, m.hull.surface, self.p.transomWear, ramp=(half, r.sill) if r else None)
        if not r:
            return
        top = float(h.top(1.0)); w = float(h.breadth(1.0, top)); z0, z1 = self.z(r.start), h.z(1.0, top) - .05; y = h.level
        for f in (-1, 1):
            k.box((f * (w + half) / 2, top + .03, h.z(1.0, top) - .06), (w - half + .1, .1, .26), STEEL, m.trim.tint, .3)
        s.slipway(k, h, z0, z1, half, r.sill, r.bend, r.paint.tint, np.multiply(r.walls.tint, .42), STEEL, .6)
        for x in (-half - .08, half + .08):
            k.beam((x, y(z0) + .45, z0 - .1), (x, y(z1) + .45, z1 - .1), .16, 1.0, STEEL, r.walls.tint, .2)
            if k.detail == 0:
                k.pipe([(x, y(z0) + 1.0, z0), (x, y(z1) + 1.0, z1 - .05)], .09, s.ALU, GALV, .4, 8)
        if k.detail < 2:
            s.round_(k, (-half + .02, y(z0) + .02, z0), (half - .02, y(z0) + .02, z0), .16, STEEL, GALV, .5, 14)

    def house(self, c):
        k = self.k; plan, y = self.plan(c), self.foot(c); paint = c.paint; items = dict(x for x in self.openings(c, self.lengths(c)) if x[0] is not None)
        ice = {i: v for i, w in enumerate(WALLS if len(plan) == 6 else ()) if (v := c.ice[camel(w)])}
        head = self.leaning(c, plan) if c.lean else None
        s.house(k, plan, y, c.height, items, c.flare, paint.tint, paint.wear, c.frames and c.frames.tint, c.chance or c.id, c.lit, paint.surface, ice, c.bridge, **({"top": head} if c.lean else {}))
        for b in c.bands:                                                                   # boards or paint round the house, clear of its openings
            lo, hi = (s.offset(np.array(plan) + (np.array(s.offset(plan, c.flare) if head is None else head) - plan) * v / c.height, .014) for v in (b.start, b.end))
            for i in range(len(plan)):
                j = (i + 1) % len(plan); q = [(*lo[i], b.start), (*lo[j], b.start), (*hi[j], b.end), (*hi[i], b.end)]
                k.poly([(x, y + v, z) for x, z, v in q], *b.paint)
        if c.corners and k.detail == 0:                                                     # boards over the corners of a timber house
            for (x, z), (u, v) in zip(s.offset(plan, .012), s.offset(plan, .012 + c.flare)):
                k.beam((x, y, z), (u, y + c.height, v), .07, .07, *c.corners)

    def leaning(self, c, plan):
        """Outline at the head of a house whose front leans: only its front moves."""
        p = np.array(s.offset(plan, c.flare) if c.flare else plan, np.float64); front = p[:, 1] < p[:, 1].min() + .05; p[front, 1] += c.lean * c.height; return p

    def deck_plate(self, c):
        k = self.k; plan, y = self.plan(c), self.foot(c); below = self.kinds.get(c.host)
        if c.brackets and below and below.type == "house":
            s.brackets(k, self.plan(below), y - c.thickness, plan, c.brackets, c.edge.tint)
        s.slab(k, plan, y, c.thickness, 0, c.paint.tint, c.edge.tint, c.paint.surface, c.paint.wear, c.under)
        names = WALLS if len(plan) == 6 else ("front", "port", "back", "starboard"); ahead = (5, 0, 1) if len(plan) == 6 else (0,)
        if c.rails:
            s.rails(k, plan, y, gaps=[names.index(n) for n in c.openSides if n in names], bars=c.rails)
        if c.icicles:
            eaves_ice(k, plan, y - c.thickness, (4, 5, 0, 1) if len(plan) == 6 else (0, 3), c.icicles, c.id, c.iceCover)
        if c.frost and c.rails:
            p = s.offset(plan, -.08); run = [(x, y, z) for x, z in p[list(ahead) + [(ahead[-1] + 1) % len(p)]]]; far, near = c.frostAft
            run = [np.add(run[0], (0, 0, far)), *run, np.add(run[-1], (0, 0, near))] if len(plan) == 6 and (far or near) else run
            frosted_rail(k, run, 1.05, c.id, c.frost, (1.0, .66) if c.frost > .04 else (1.0,), .15, c.iceCover)

    def bulkhead(self, c):
        k, aft = self.k, c.position[2]; b, z, y = self.bulkhead_half(c), self.z(aft), self.height("deck", aft)
        items = [q for i, x in self.openings(c, [2 * b]) if i is not None for q in x]
        with s.on_wall(k, (-b, y - .05, z), (b, y - .05, z)) as long:
            s.wall(k, long, self.height(c.line, aft) - y + c.above, items, c.paint.tint, c.paint.wear, key=c.chance or c.id)

    def planking(self, c):
        """Timber over a cargo deck, held by steel bars, with crash rails of pipe along both sides if `crashRail` says how far out they stand."""
        k, h = self.k, self.hull; n = pick(k, 28, 8, 3); aft = np.linspace(c.position[2], c.end, n); half, out = c.half * self.across, c.crashRail * self.across
        z = np.array([self.z(a) for a in aft]); x = np.linspace(-half, half, pick(k, 9, 3, 2)); up = np.array([self.height("deck", a) for a in aft]) + c.position[1]; frame = (.42, .22, .16)
        g = np.stack([np.stack([x, np.full_like(x, a), np.full_like(x, b)], 1) for a, b in zip(up[::-1], z[::-1])]); paint = c.paint or Finish(WOOD, (.60, .53, .45), .5)
        with k.using(snow=.6):
            k.grid(g, *paint, uv=g[..., [2, 0]])
        for f in (-1, 1):
            for a in range(0, n - 1, 3) if k.detail == 0 else ():
                b = min(a + 3, n - 1); k.beam((f * (half + .06), up[a] - .03, z[a]), (f * (half + .06), up[b] - .03, z[b]), .13, .16, STEEL, frame, .5, caps=False)
            if out:
                line = np.linspace(z[0], z[-1] - 2.2, 4); y = np.interp(line, z, up) + c.railHeight - .09; s.bar(k, [(f * out, v, w) for v, w in zip(y, line)], .17, *self.m.gear, 12)
                for w in np.linspace(line[0], line[-1], pick(k, 14, 7, 0)):
                    v = np.interp(w, z, up); k.box((f * out, v + c.railHeight / 2 - .09, w), (.26, c.railHeight, .3), *self.m.gear, skip="-y+y")
        for a in np.arange(c.position[2] + 5.4, c.end, c.bars) if k.detail == 0 else ():
            k.box((0, self.height("deck", a) + .06, self.z(a)), (half * 2, .1, .22), STEEL, frame, .5, skip="-y")

    def fitting(self, c, port):
        """What needs the hull to be drawn."""
        k, h, m = self.k, self.hull, self.m; (x, y, z), yaw, pitch, roll = self.at(c, port); hull = m.hull.tint
        if c.type == "stairs":
            u, v, aft = c.to; s.stairs(k, (x, y, z), ((-1 if port else 1) * u * self.across, v + self.height(c.toHost or c.host, aft), self.z(aft)), c.width)
        elif c.type == "windlass":
            s.windlass(k, h, z, self.lines[c.line], c.spread, self.z(c.hawse))
        elif c.type == "bow-anchor":
            if c.wash:
                anchor_wash(k, h, z, y, c.size, hull)
            s.bow_anchor(k, h, z, y, c.size, c.plate, c.side == "both")
        elif c.type == "fairleads":
            s.fairleads(k, h, [self.z(a) for a in c.at], self.lines[c.line])
        elif c.type == "scuttles":
            s.side_ports(k, h, [self.z(a) for a in c.at], y, c.radius)
        elif c.type == "drains":
            places = [(self.z(a), self.height(c.line, a) + c.position[1]) for a in c.at]
            if c.large:
                s.discharges(k, h, places, hull)
            else:
                scuppers(k, h, places, hull, c.id, c.radius)
        elif c.type == "plate":
            for side in {"both": (-1, 1), "port": (-1,), "starboard": (1,)}[c.side]:
                patch(k, h, side, z, z + c.size[0], y, y + c.size[1], c.out, np.clip(np.multiply(c.paint.tint, c.shade), 0, 1), c.paint.wear)
        elif c.type in ("stripe", "emblem"):
            for side in {"both": (-1, 1), "port": (-1,), "starboard": (1,)}[c.side]:
                (self.stripe if c.type == "stripe" else self.emblem)(c, side)
        elif c.type == "propeller":
            propeller(k, (x, y, z), c.radius, c.blades, hand=-1 if port else 1, nozzle=c.nozzle)
            if c.shaft:
                s.round_(k, (x, y + c.shaft * .055, z - c.shaft), (x, y, z), c.radius * .18, STEEL, m.antifouling.tint, .4, 10)
                k.beam((x, y, z - c.radius), (x, y + c.radius * 1.7, z - c.radius), c.radius * .11, c.radius * .45, STEEL, m.antifouling.tint, .4)
        elif c.type == "rudder":
            rudder(k, (x, y, z), c.height, c.chord, m.antifouling.tint)
        elif c.type == "bilge-keels":
            bilge_keels(k, h, self.z(c.start), self.z(c.end), y, c.depth, m.antifouling.tint)
        elif c.type == "rail-ice":
            hull_ice(k, h, self.z(c.start or 0), self.z(c.end or self.p.lines.length), c.drop, c.thick, c.chance or c.id, c.strength, (1 if c.side == "starboard" else -1,),
                     None if c.line == "deck" else self.lines[c.line], c.inside, fade=c.fade, icicles=c.icicles, under=c.under.tint, lid=c.lid.tint)
        elif c.type == "planking":
            self.planking(c)
        elif c.type in ON_HULL:
            ON_HULL[c.type](self, c, port)
        else:
            return False
        return True

    def on_side(self, c, side, aft, up, paint, out=.011):
        """A sheet on the shell: `aft` from the bow and `up` from the line of the component, both grids in metres; nothing above the edge of the plates."""
        k, h = self.k, self.hull; z = np.array([self.z(0) + a for a in np.ravel(aft)]).reshape(np.shape(aft)); base = np.vectorize(lambda q: h.level(q, self.lines[c.line]) if self.lines[c.line] else 0.0)(z)
        edge = np.vectorize(lambda q: h.level(q, self.lines["sheer"]))(z) - .02; p, n = on_plate(h, side, z, np.minimum(base + up, edge), max(out, h.lift * 1.2) * pick(k, 1, 2, 4))
        sheet(k, p, n, np.stack([z * side, -(base + up)], -1), c.paint.surface if c.paint.surface != "timber" else STEEL, paint, max(c.paint.wear, self.hull_wear * .8))

    def stripe(self, c, side):
        """Along the whole hull, or from `start` to `end`; with a slant they are the slashes of coast guards and pilots, `count` times."""
        k = self.k; whole = self.length; a = 0.0 if c.start is None else c.start * self.along; b = whole if c.end is None else c.end * self.along; y = c.position[1]
        m = pick(k, max(2, int((b - a) / .35)), max(2, int((b - a) / 1.5)), max(2, int((b - a) / 5))); up = np.linspace(y, y + c.height, pick(k, 4, 2, 2)) if abs(c.slant) < .01 else np.linspace(y, y + c.height, pick(k, 12, 5, 3))
        for i in range(c.count):
            u, v = np.meshgrid(np.linspace(a, b, m + 1) + i * c.step, up); self.on_side(c, side, np.clip(u + c.slant * (v - y), .02, whole - .02), v, c.paint.tint)

    def emblem(self, c, side):
        """A painted sign, `size` high, with its middle at the place of the component."""
        k = self.k; aft, y, r = c.position[2] * self.along, c.position[1], c.size / 2; t = np.linspace(0, 2 * np.pi, pick(k, 41, 17, 9)); inner = 0.0
        if c.form in ("disc", "ring"):
            far, inner = np.ones(len(t)), .62 * (c.form == "ring")
        elif c.form == "diamond":
            far = 1 / (np.abs(np.cos(t)) + np.abs(np.sin(t)))
        elif c.form == "star":
            t = np.linspace(0, 2 * np.pi, 11) + np.pi / 2; far = np.where(np.arange(11) % 2, .42, 1.0)
        if c.form in ("disc", "ring", "diamond", "star"):
            f = np.linspace(inner, 1, pick(k, 5, 3, 2))[:, None]; self.on_side(c, side, aft - side * r * f * far * np.cos(t), y + r * f * far * np.sin(t), c.paint.tint); return
        g = np.linspace(-1, 1, pick(k, 25, 9, 5))[None]; w = np.linspace(-.16, .16, 3)[:, None]
        for dy in {"cross": (0,), "chevron": (.35, -.35), "wave": (.5, 0, -.5)}[c.form]:
            bend = {"cross": 0 * g, "chevron": .5 - np.abs(g), "wave": .16 * np.sin(g * 6.28)}[c.form]; u, v = np.broadcast_arrays(g, dy + bend + w); self.on_side(c, side, aft + r * u, y + r * v, c.paint.tint)
        if c.form == "cross":
            u, v = np.meshgrid(w[:, 0], np.linspace(-1, 1, 9)); self.on_side(c, side, aft + r * u, y + r * v, c.paint.tint)

    def marks(self):
        """Registration, draught figures, load line, and the rust that runs from the freeing ports."""
        k, h, p, trim = self.k, self.hull, self.p, (self.p.letters or self.m.trim).tint; n, side = p.name, self.m.hull.tint
        if n:
            up, aft = self.moved(n.height, n.at); hull_text(k, h, n.text, n.size, self.z(aft), up, trim)
            if n.stern and k.detail == 0 and not h.cruiser:
                x, y = n.stern; lean = np.degrees(np.arctan2(h.z(1.0, y + .5) - h.z(1.0, y - .5), 1))
                with k.at((x * self.across, self.moved(y, self.old.length)[0], h.z(1.0, y) + .02), pitch=lean):
                    lettering(k, n.text, n.sternSize, lambda u, v: np.stack([u, v, 0 * u], -1), trim)
            elif n.stern and k.detail < 2:                                                  # follows a round stern
                t = np.linspace(.8, 1, 200); foot = n.stern[1]
                def place(u, v):
                    q = [(foot + b, np.interp(abs(a), h.breadth(t, foot + b)[::-1], t[::-1])) for a, b in zip(u.ravel(), v.ravel())]
                    r = np.array([h.point(t_, y_) + h.normal(t_, y_) * .012 for y_, t_ in q]); r[:, 0] *= np.sign(u.ravel()); return r.reshape(u.shape + (3,))
                lettering(k, n.text, n.sternSize, place, trim, .4)
        if p.draughtMarks:
            draught_marks(k, h, [self.z(a) for a in p.draughtMarks.at], p.draughtMarks.depth, trim, p.draughtMarks.above)
        if p.loadLine:
            load_line(k, h, self.z(p.loadLine[0]), p.loadLine[1], trim)
        for side_ in (-1, 1) if p.ports else ():
            for q in self.ports:
                for e in q:
                    if k.rand(("run", side_, round(e, 1))) < p.ports.runs:
                        streak(k, h, side_, e, h.level(e) + .02, k.rand(("fp", side_, round(e, 1)), .7, 2.4), .2, k.rand(("fs", side_, round(e, 1)), .3, .9), side, "fp")


def reshaped(g, f):
    """The lines of a hull after `form`: factors on what is drawn, and another stern."""
    low = min(y for _, y in g.deck); up = lambda points: points and tuple((a, (low + (y - low) * f.sheer) * f.freeboard) for a, y in points); made = dict(g)
    for name in ("deck", "foredeck", "reference"):
        made[name] = up(g[name])
    rail = curve(g.deck); new = curve(made["deck"]); made["sheer"] = tuple((a, float(new(a)) + (y - float(rail(a)))) for a, y in g.sheer)          # the bulwark keeps its height
    keep = curve(g.sheer)(0) / curve(made["sheer"])(0); made["stem"] = tuple((y * f.draught if y < 0 else y / keep, a * f.rake) for y, a in g.stem)
    last = curve(g.sheer)(g.length) / curve(made["sheer"])(g.length); made["stern"] = tuple((y * f.draught if y < 0 else y / last, a) for y, a in g.stern)
    made["keel"] = tuple((a, y * f.draught) for a, y in g.keel); made["flare"] = g.flare * f.flare
    for name in ("bow", "entry"):
        share, p, q = g[name]; made[name] = (min(.75, share / f.bluff), p, q)
    if f.stern != "drawn":
        made["cruiser"] = {"round": (.3, 2.3, 2), "pointed": (.48, 1.8, 1.4)}.get(f.stern)
        made["sternDeck"], made["sternWater"] = {"narrow": ((.55, .62, 2.0), (.5, .5, 1.8))}.get(f.stern, ((.84, .93, 2.8), (.74, .88, 2.2)))
    return Settings(made)


def fits(p, components, materials):
    """What no single range can catch."""
    if p.form and p.form.stern in ("round", "pointed") and any(c.type == "stern-ramp" for c in components):
        yield "form: a stern with a ramp cannot be round or pointed"; return
    ship = Ship(None, p, components, materials); g = p.lines
    if not .6 <= ship.along <= 1.6 or not .6 <= ship.across <= 1.6:
        yield "length and beam may differ from the lines by 40 to 60 percent; draw other lines for another ship"; return
    if not 2.2 <= ship.length / ship.beam <= 9:
        yield f"{ship.length:g} by {ship.beam:g} m is no ship"
    for c in components:
        if c.type in STRETCHED or c.type == "rail-ice":
            if (c.start or 0) >= (c.end or g.length):
                yield f"{c.id}: start lies aft of end"
        elif c.type not in ("deck-plate", "house") and c.type not in ("bilge-keels", "stripe") and not -3 <= c.position[2] <= g.length + 4:
            yield f"{c.id}: z is metres aft of the bow, and the lines are {g.length:g} m long"
        if c.type == "deck-plate" and not c.outline and not (c.host in ship.kinds and ship.kinds[c.host].type in ("house", "deck-plate")):
            yield f"{c.id}: give an outline, or a house as its host"; continue
        if c.type == "house" or c.type == "deck-plate" and c.outline:
            o = c.outline
            if o.end - o.start - o.nose < .5 or o.chamfer >= o.half or bool(o.nose) != bool(o.chamfer):
                yield f"{c.id}: no such outline; nose and chamfer go together and leave room for the walls"; continue
        if c.type == "house":
            yield from (text for i, text in ship.openings(c, ship.lengths(c)) if i is None)
            for b in c.bands:
                if not b.start < b.end <= c.height:
                    yield f"{c.id}: a band goes from start up to end, within the height of {c.height:g} m"
                clash = [o for o in c.openings if (o.sill if o.kind != "scuttles" else o.sill - (o.width or .32) / 2) < b.end and (o.sill + (o.width or .32) / 2 if o.kind == "scuttles" else o.sill + (o.height or .8) if o.kind == "windows" else 0) > b.start]
                if clash:
                    yield f"{c.id}: the band from {b.start:g} to {b.end:g} m crosses {clash[0].kind}"
            if c.lean * c.height > .6 * (c.outline.end - c.outline.start):
                yield f"{c.id}: leans too far for its length"
        if c.type in ("stripe", "emblem") and (c.type == "stripe" and (c.start or 0) >= (c.end or g.length)):
            yield f"{c.id}: start lies aft of end"
        if c.type == "bulkhead":
            yield from (text for i, text in ship.openings(c, [2 * ship.bulkhead_half(c)]) if i is None)
        if c.type == "stairs" and c.toHost and c.toHost not in ship.lines and c.toHost not in ship.kinds:
            yield f"{c.id}: there is no {c.toHost!r} to climb to"


def iced(components, much):
    """The components with that much of their frozen spray, icicles and snow."""
    if much == 1:
        return components
    made = []
    for c in components:
        if c.type in ("rail-ice", "frozen-spray") and much < .05:
            continue
        if c.type == "rail-ice":
            c = Component({**c, "drop": c.drop * much, "thick": c.thick * (.5 + .5 * much), "strength": min(1, c.strength * (.4 + .6 * much)), "icicles": c.icicles * much})
        elif c.type == "frozen-spray":
            c = Component({**c, "size": tuple(v * (.4 + .6 * much) for v in c.size)})
        elif c.type == "house":
            c = Component({**c, "ice": Settings({n: min(.95, v * much) if v > 0 else v if much >= .5 else 0 for n, v in c.ice.items()})})
        elif c.type == "deck-plate":
            c = Component({**c, "icicles": c.icicles * much, "frost": c.frost * much, "iceCover": min(1, c.iceCover * (.4 + .6 * much))})
        made.append(c)
    return tuple(made)


def _hosts(parameters): return LINES


@generator("ship", kind="water", snow=.5, uses=("boating", "exploration", "adventure"), components=TYPES, hosts=_hosts, check=fits,
           materials=dict(hull=Finish(STEEL, (.09, .235, .215), .1), trim=Finish(STEEL, (.80, .80, .75), .15), antifouling=Finish(STEEL, ANTIFOUL, .2),
                          boottop=Finish(STEEL, (.80, .80, .75), .2), deck=Finish(STEEL, DECK, .25), house=Finish(STEEL, WHITE, .09), door=Finish(STEEL, (.45, .5, .5), .2),
                          gear=Finish(STEEL, YELLOW, .3), fender=Finish(STEEL, (.13, .15, .15), .5)),
           parameters=dict(
               length=Number(4, 200, None), beam=Number(1.5, 40, None), spray=Number(0, 2, 1, "times the frozen spray that is drawn; 0 for a summer without ice"),
               form=Group(optional=True, sheer=Number(0, 2.5, 1, "times the rise of the deck towards the ends"), freeboard=Number(.8, 1.4, 1, "times"), draught=Number(.7, 1.4, 1, "times"),
                          rake=Number(.3, 2.2, 1, "times the overhang of the bow"), bluff=Number(.7, 1.6, 1, "above 1 the bow is fuller, below 1 finer"), flare=Number(.6, 1.8, 1, "times"),
                          stern=Choice("drawn", "broad", "narrow", "round", "pointed", default="drawn")),
               lines=Group(length=Number(4, 200), beam=Number(1.5, 40), stem=XY(), stern=XY(), keel=XY(), deck=XY(), sheer=XY(), foredeck=XY(default=None), reference=XY(default=None),
                           bow=Point((.42, 2.3, 1.75)), entry=Point((.40, 1.8, 1.2)), sternDeck=Point((.8, .9, 2.5)), sternWater=Point((.62, .8, 2.0)), cruiser=Point(None),
                           waterline=Number(.5, 1, .97), flare=Number(.5, 4, 1.7), bilge=Point((2.6, 3.2), 2), forefoot=Number(1, 3, 1.25), thickness=Number(.02, .4, .12)),
               bulwark=Material(None), letters=Material(None),                # silent: in the paint of the hull, and of the trim
               bootTop=Point((.2, .7), 2), columns=Whole(20, 200, 90), rows=List(Whole(1, 20), 3, 3, (6, 8, 5)), plates=Point(None), fine=List(Point(), 0, 8, ()), transomWear=Number(0, 1, .13),
               ports=Group(optional=True, at=List(Number(0, 200), 1, 30), width=Number(.2, 3, 1), rust=Number(0, 1, .5), rustMore=Number(0, 1, 0), rustWidth=Number(.05, 2, .35), rustLength=Number(.1, 4, .9),
                           runs=Number(0, 1, 1, "share of the corners from which rust runs")),
               rust=List(List(Number(-10, 200), 5, 5), 0, 20, ()), rustRuns=Group(optional=True, colour=Colour((.34, .17, .09)), size=Number(.2, 3, 1)),
               name=Group(optional=True, text=Text(pattern="^[A-Z0-9 -]{1,12}$"), size=Number(.1, 3), at=Number(0, 200), height=Number(0, 20), stern=Point(None, 2), sternSize=Number(.1, 2, .3)),
               draughtMarks=Group(optional=True, at=List(Number(0, 200), 1, 4), depth=Number(.5, 15), above=Number(.2, 6, 1.6)), loadLine=Point(None, 2)))
def ship(k, parameters, components, materials):
    components = iced(components, parameters.spray)
    it = Ship(k, parameters, components, materials); it.shell()
    for c in components:
        if c.type in STRETCHED:
            getattr(it, c.type)(c)
    if not it.hull.cruiser:
        it.transom()
    it.marks()
    for c in components:
        if c.type in ("house", "bulkhead"):
            getattr(it, c.type)(c)
        elif c.type == "deck-plate":
            it.deck_plate(c)
        elif c.type not in STRETCHED and c.type != "stern-ramp":
            for port in (False, True) if c.get("both") else (False,):
                if it.fitting(c, port):
                    continue
                t = k.types[c.type]
                if k.detail <= t.coarsest:
                    with k.at(*it.at(c, port)):
                        turned = {"to": (-c.to[0], *c.to[1:])} if port and "to" in c else {}
                        t.draw(k, Component({**c, "port": port or c.position[0] < 0, **turned}), materials)
