"""Terrace offices: a dark masonry storey, a clad upper floor set back on it behind a terrace, a solar roof, a low entrance block and a sunken garage.

How such a building is made. What one looks like, down to every opening, stands in its definition; the Aguilonius
headquarters is definitions/structures/buildings/aguilonius-headquarters.yaml.
"""
from types import SimpleNamespace
import numpy as np
from ..components import worn
from ..components.access import SunkenDrive, draw_sunken_drive, paving, continuous_steel_stairs, continuous_railing
from ..components.facades import clad_wall, gable_outline, joints, masonry_wall, staggered_joints
from ..components.fittings import fish_crates, kamado, work_table
from ..components.openings import roller_shutter, round_window, sectional_door, continuous_window, window_band
from ..components.roofs import downpipe, fascia_and_verge, solar_roof
from ..design import Choice, Finish, Flag, Group, List, Number, Point, Text, Whole, component_type, generator
from ..houses_snow import FLOWN, SNOW, drifts, noise, pillow, smooth
from ..weathering import WeatheringProfile

OPENINGS = ("window", "window-band", "round-window", "garage-door", "roller-shutter")

# Fictional comparison conditions, not a reconstruction of actual ageing.
# Painted steel responds to the existing paint-loss and runoff masks.
_EXPOSURE = {
    "new": {region: WeatheringProfile(0) for region in ("roof", "runoff", "contact")},
    "maintained": {
        "roof": WeatheringProfile(12, exposure=.75, maintenance=.85, salt=.05, contact=.05),
        "runoff": WeatheringProfile(12, exposure=.95, maintenance=.75, salt=.10, contact=.10),
        "contact": WeatheringProfile(12, exposure=.85, maintenance=.70, salt=.15, contact=.65),
    },
    "aged": {
        "roof": WeatheringProfile(28, exposure=.8, maintenance=.45, salt=.05, contact=.05),
        "runoff": WeatheringProfile(28, exposure=1., maintenance=.40, salt=.10, contact=.10),
        "contact": WeatheringProfile(28, exposure=.9, maintenance=.35, salt=.15, contact=.65),
    },
}


class Plan:
    """A resolved definition with the dimensions that follow from it. Nothing in here draws; the car park and the tests read it too."""

    def __init__(self, parameters, components, materials):
        p = parameters; m, u, e = p.masonry, p.upperFloor, p.entrance
        self.half, self.back, self.low, self.foot, self.terrace = m.length / 2, m.depth / 2, m.foundation, m.plinthTop, m.top
        self.near, self.far, self.hang, self.eave, self.ridge = u.near, u.far, u.underside, u.eave, u.ridge
        self.gable, self.middle, self.run = self.half + u.overhang, (self.near + self.far) / 2, (self.far - self.near) / 2
        self.roof, self.rail, self.swept, self.paving, self.drifts = p.roof, p.terrace.railHeight, p.terrace.swept, p.paving, p.drifts
        self.entrance = SimpleNamespace(x0=e.start, x1=e.end, z0=self.back, z1=self.back + e.depth, top=e.top)
        self.finishes, self.components = materials, {c.id: c for c in components}
        self.condition = getattr(p, "ageing", "reference")
        self.door = next((c for c in components if c.type == "garage-door"), None)
        lane = p.garage.lane
        self.drive = SunkenDrive(self.half, self.door.position[1], lane.z, lane.half, lane.turn, lane.radius, lane.end, p.garage.bay) if self.door else None

    def exposed_finish(self, k, slot, region, local_wear=None):
        """Keep the original finish for reference; change only paint wear in comparison conditions."""
        finish = self.finishes[slot]
        if local_wear is not None:
            finish = worn(finish, local_wear)
        if self.condition == "reference" or finish.surface != "painted-steel":
            return finish
        profile = _EXPOSURE[self.condition][region]
        return worn(finish, profile.wear_for(finish.surface, finish.wear,
                                            k.rand(f"office-ageing:{slot}:{region}")))

    def film_finish(self, k, slot, region):
        """Optional age-related reflectance change; retain authored wear and geometry."""
        finish = self.finishes[slot]
        if self.condition == "reference":
            return finish
        profile = _EXPOSURE[self.condition][region]
        return finish._replace(tint=profile.film_tint(
            finish.surface, finish.tint, finish.wear, k.rand(f"office-film:{slot}:{region}")))

    def on(self, host, *types):
        return [c for c in self.components.values() if c.host == host and (not types or c.type in types)]

    def openings(self, host):
        """(u, y, width, height) of the holes in a wall."""
        return [(*c.position[:2], c.width, c.height) for c in self.on(host, *OPENINGS) if c.type != "round-window"]

    def paving_drift_limit(self, x, z):
        """Keeps drifting snow below the swept paving, and blends at its edges."""
        cap = np.full(np.broadcast(x, z).shape, np.inf)
        for x0, z0, x1, z1 in self.paving.areas:
            distance = np.maximum(np.maximum(x0 - x, x - x1), np.maximum(z0 - z, z - z1))
            cap = np.minimum(cap, np.where(distance >= 1.7, np.inf, .025 + .65 * smooth(.65, 1.7, distance)))
        return np.where((np.abs(x) <= self.half) & (z <= self.back), np.inf, cap)      # the blend stays off the building

    def drift_limit(self, x, z):
        """Keeps the low windows of the front visible above a thin layer of snow, and the paving clear.

        The front faces -Z and its u is -x. The limit is wider than the openings, which leaves them clear after the drift
        grid is sampled, and blends back into the natural bank.
        """
        cap = np.full(np.broadcast(x, z).shape, np.inf)
        for u, y, w, _ in (o for o in self.openings("parking-front") if o[1] < self.foot):
            distance = np.maximum(np.abs(x + u) - w / 2 - 1.15, np.maximum(-self.back - 1.75 - z, z + self.back - .8))
            cap = np.minimum(cap, np.where(distance >= 1.0, np.inf, (y - .12) + .95 * smooth(0, 1.0, distance)))
        return np.minimum(cap, self.paving_drift_limit(x, z))


WALLS = ("parking-front", "street-front", "gable-end", "stair-end", "terrace-front", "upper-street-front", "entrance-front", "entrance-return")
ON_WALL = {"window", "window-band", "round-window", "garage-door", "roller-shutter", "rain-pipe", "vent-pipe", "panel-joints"}


def walls(p):
    """{host: (half its width, foot, top)} of every wall that takes openings."""
    e = p.entrance; wide = (p.gable + p.half) / 2
    long, short = (p.half, p.low, p.terrace), (p.back, p.low, p.terrace)
    return dict(zip(WALLS, (long, long, short, short, (wide, p.hang, p.eave), (wide, p.terrace, p.eave),
                            ((e.x1 - e.x0) / 2, p.low, e.top), ((e.z1 - e.z0) / 2, p.low, e.top))))


def check(parameters, components, materials):
    """What fits no building: openings that leave their wall or overlap, and heights in the wrong order."""
    p = Plan(parameters, components, materials)
    if not p.low < 0 < p.foot < p.terrace < p.eave < p.ridge or not p.hang < p.terrace:
        yield "heights must rise from foundation, ground, plinthTop and top to eave and ridge, with underside below the top"
    if not -p.back < p.near < p.far:
        yield "the upper floor must leave a terrace at the front"
    if sum(c.type == "garage-door" and c.host == "gable-end" for c in components) != 1 or sum(c.type == "garage-door" for c in components) != 1:
        yield "the drive needs one garage-door, on the gable-end"
    allowed = {**dict.fromkeys(walls(p), ON_WALL), "terrace": {"steel-stairs", "kamado", "work-table", "fish-crates"}, "gable": {"staggered-joints"}, "roof": {"downpipe"}}
    for c in components:
        if c.host is None or c.type not in allowed[c.host]:
            yield f"{c.id}: no {c.type} on {c.host or 'nothing; give a host'}"
        if any(c.rotation) or c.position[1 if c.host == "terrace" else 2]:
            yield f"{c.id}: it lies flat on its host; position is [u, y, 0] on a wall and [x, 0, z] on the terrace, without rotation"
    for host, (half, low, top) in walls(p).items():
        taken = []
        for c in p.on(host, *OPENINGS):
            u, y = c.position[:2]
            w, h = (c.width, c.height) if c.type != "round-window" else (2 * (c.radius + c.trim),) * 2
            y = y - h / 2 if c.type == "round-window" else y
            box = (u - w / 2, y, u + w / 2, y + h)
            if box[0] < -half or box[2] > half or box[1] < low or box[3] > top:
                yield f"{c.id}: an opening of {w:g} by {h:g} m at {u:g}, {y:g} does not fit in {host}, which is {2 * half:g} m wide from {low:g} to {top:g}"
            for name, b in taken:
                if box[0] < b[2] and b[0] < box[2] and box[1] < b[3] and b[1] < box[3]:
                    yield f"{c.id} overlaps {name} on {host}"
            taken.append((c.id, box))


def fixture(k, p, c):
    """One component in the frame of its wall."""
    f, kind, d = p.finishes, c.type, k.detail
    if kind == "rain-pipe":
        if d < 2:
            upper = c.host == "terrace-front"; low, off = (p.terrace, .07) if upper else (p.low, .09)
            k.pipe([(c.position[0], low, off), (c.position[0], c.top, off)], .05 if upper else .055, *(f["rain-pipe"] if upper else worn(f["rain-pipe"], .2)), (8, 4)[d])
        return
    if kind == "vent-pipe":
        if d < 2:
            u, top = c.position[0], c.top
            k.cylinder((u, p.low, .28), (u, top, .28), .145, *p.exposed_finish(k, "vent-pipe", "runoff"), (14, 6)[d]); pillow(k, (u, top, .28), (.25, .25), .12, f"air{u}")
        return
    if kind == "panel-joints":
        if d < 2:
            joints(k, c.offsets, p.terrace, p.eave, p.film_finish(k, "cladding-joint", "runoff"))
        return
    u, y = c.position[:2]
    if kind == "round-window":
        round_window(k, u, y, c.radius, {"wall": f["brick"], "frame": f["round-frame"], "gap": Finish("moulded", f["flashing"].tint, .02), "dark": f["glass-dark"].tint, "lit": f["glass-lit"].tint},
                     c.trim, c.recess)
        return
    w, h, key = c.width, c.height, c.get("snowKey") or c.id
    if kind == "window":
        continuous_window(k, u, y, w, h, {"frame": f["window-frame"], "sill": p.film_finish(k, "window-sill", "runoff"), "shutter": f["window-shutter"], "dark": f["glass-dark"].tint, "lit": f["glass-lit"].tint},
               c.panes, c.lit, c.closedPanes, key, c.recess, c.sill)
    elif kind == "window-band":
        window_band(k, u, y, w, h, {"reveal": f["window-frame"], "frame": f["band-frame"], "sill": p.film_finish(k, "window-sill", "runoff"), "glass": f["band-glass"].tint,
                                    "blinds": (f["blind-dark"].tint, f["blind-light"].tint, f["blind-light"].tint)}, c.panes, key, mullion=c.mullion)
    elif kind == "garage-door":
        sectional_door(k, u, y, w, h, {"reveal": worn(f["plaster"], .1), "door": p.exposed_finish(k, "garage-door", "contact"), "joint": p.exposed_finish(k, "garage-joint", "contact"), "casing": f["rain-pipe"]}, c.recess)
    elif kind == "roller-shutter":
        roller_shutter(k, u, y, w, h, {"curtain": f["shutter"], "guide": f["shutter-guide"], "casing": f["shutter-casing"]}, c.recess)
    else:
        raise ValueError(f"{c['id']}: no {kind} on a wall")


def draw_fixtures(k, p, host, skip=()):
    for c in p.on(host):
        if c.type not in skip:
            fixture(k, p, c)


def masonry(k, p, host, name):
    """One brick wall of the lower storey; `name` is the key of the snow on it."""
    half = p.half if host in ("parking-front", "street-front") else p.back
    rounds = [(*c.position[:2], c.radius + c.trim) for c in p.on(host, "round-window")]
    holes = lambda *types: [(*c.position[:2], c.width, c.height) for c in p.on(host, *types)]
    masonry_wall(k, name, half, p.low, p.foot, p.terrace, p.finishes["brick"], p.film_finish(k, "plaster", "contact"), holes("window"),
                 [(u, y - r, 2 * r, 2 * r) for u, y, r in rounds], holes("garage-door"),
                 plinth_snow_distance=p.drive.plinth_snow_distance if host == "gable-end" and p.drive else None,
                 exposed_brick=p.film_finish(k, "brick", "runoff"))


def garage(k, p):
    with k.at((p.half, 0, 0), yaw=90):                               # u is -z
        fixture(k, p, p.door)
    f = p.finishes
    draw_sunken_drive(k, p.drive, p.low, p.door["position"][1] + p.door["height"],
                      {"floor": p.film_finish(k, "drive", "contact"), "wall": p.film_finish(k, "garage-wall", "runoff"), "canopy": p.film_finish(k, "canopy", "runoff"), "post": p.exposed_finish(k, "flashing", "runoff", .2)})


def terrace(k, p):
    d, f = k.detail, p.finishes; T, HALF, BACK, NEAR = p.terrace, p.half, p.back, p.near
    k.panel((-HALF, T, NEAR), (HALF, T, NEAR), (-HALF, T, -BACK), *p.film_finish(k, "terrace-floor", "contact"))
    for c, s in (((0, T + .06, -BACK), (2 * HALF + .16, .16, .24)), ((HALF, T + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK)), ((-HALF, T + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK))):
        k.box(c, s, *p.exposed_finish(k, "terrace-edge", "runoff"))
    steel = worn(f["railing"], .15)
    continuous_railing(k, [(HALF, T + .14, NEAR - .1), (HALF, T + .14, -BACK),
                            (-HALF, T + .14, -BACK)], p.rail, 1.75, steel, 6, .02)
    if d < 2:
        X, Z = np.meshgrid(np.linspace(-HALF + .1, HALF - .1, (60, 14)[d]), np.linspace(NEAR, -BACK + .1, (22, 5)[d]))
        lie = .10 + .30 * noise(k, "ter", X / 2.6 + 50, Z / 2.1 + 50) + .05 * noise(k, "ter2", X / .5 + 50, Z / .5 + 50) + .35 * smooth(NEAR - 1.6, NEAR, Z)
        x0, z0, x1, z1 = p.swept                                     # with what came off it round the edge
        away = np.hypot(np.maximum(np.maximum(x0 - X, X - x1), 0), np.maximum(np.maximum(z0 - Z, Z - z1), 0)); lie = .025 + .01 * noise(k, "swept", X / .4 + 50, Z / .4 + 50) + (lie + .22 * np.exp(-((away - .75) / .35) ** 2)) * smooth(.05, .7, away)
        k.grid(np.stack([X, T + lie, Z], -1), SNOW, FLOWN, .1, crease=80)
        k.icicles((-HALF, T - .02, -BACK - .12), (HALF, T - .02, -BACK - .12), .42, "eave", .12, .55)
    for c in p.on("terrace"):
        x, _, z = c.position
        if c.type == "steel-stairs":
            continuous_steel_stairs(k, x, z, T, {"string": p.exposed_finish(k, "stair-string", "contact"), "tread": f["steel"], "rail": f["railing"]}, c.width, c.steps)
        elif c.type == "kamado":
            with k.at((x, T, z)):
                kamado(k)
        else:
            {"work-table": work_table, "fish-crates": fish_crates}[c.type](k, x, T, z)


def gable(k, p):
    """The white end with its staggered rectangles, in its own frame."""
    k.poly(gable_outline(p.run, p.hang, p.eave, p.ridge), *p.film_finish(k, "cladding", "roof"))
    for c in p.on("gable", "staggered-joints"):
        for polygon in staggered_joints(p.run, p.hang, p.eave, p.ridge, c.upright, c.level, c.widths[k.detail]):
            k.poly(polygon, *p.film_finish(k, "gable-joint", "runoff"))


def roof_trim(k, p):
    fascia_and_verge(k, -p.half - .10, p.gable + .08, p.gable, p.near, p.far, p.eave, p.ridge, p.exposed_finish(k, "flashing", "roof"))
    for c in p.on("roof", "downpipe"):                               # on the street side, bent round the storey break
        x = c.position[0]; high, low = p.far + .10, p.back + .11
        path = [(x, p.eave + .035, p.far + .22), (x, p.eave - .24, high), (x, p.terrace + .08, high), (x, p.terrace - .20, low), (x, .10, low)]
        downpipe(k, path, .048, p.finishes["rain-pipe"], p.exposed_finish(k, "flashing", "runoff", .1),
                 ((x, p.eave - .6, high, p.far), (x, p.terrace + .4, high, p.far), (x, p.terrace - .8, low, p.back), (x, 1.7, low, p.back)))


def upper_floor(k, p):
    f = p.finishes; white = f["cladding"]; HALF, GABLE, T = p.half, p.gable, p.terrace
    wide = GABLE + HALF; centre = (GABLE - HALF) / 2
    with k.at((centre, 0, p.near), yaw=180):                         # u is centre - x
        clad_wall(k, wide / 2, p.hang, p.eave + .1, p.film_finish(k, "cladding", "roof"), p.openings("terrace-front")); draw_fixtures(k, p, "terrace-front")
    with k.at((centre, 0, p.far)):                                   # u is x - centre
        clad_wall(k, wide / 2, T, p.eave + .1, p.film_finish(k, "cladding", "roof"), p.openings("upper-street-front")); draw_fixtures(k, p, "upper-street-front")
        k.panel((HALF - centre, p.hang, 0), (wide / 2, p.hang, 0), (HALF - centre, T, 0), *white)
    k.panel((-HALF, T, p.back), (HALF, T, p.back), (-HALF, T, p.far), *worn(white, .1))
    with k.at((GABLE, 0, p.middle), yaw=90):
        gable(k, p)
    k.panel((HALF, p.hang, p.near), (GABLE, p.hang, p.near), (HALF, p.hang, p.far), *worn(white, .1))      # the underside that juts out
    k.panel((HALF, p.hang, p.far), (HALF, p.hang, p.near), (HALF, T, p.far), *worn(white, .1))
    with k.at((-HALF, 0, p.middle), yaw=-90):
        k.poly(gable_outline(p.run, T, p.eave, p.ridge), *white)
    r = p.roof
    solar_roof(k, -HALF - .12, GABLE + .1, p.middle, p.run, p.eave, p.ridge, r.columns, r.rows, r.moduleLength, p.exposed_finish(k, "roof", "roof"), p.exposed_finish(k, "flashing", "roof"), r.snowLine, r.icicles)
    roof_trim(k, p)


def entrance_front(k, p):
    """The long wall of the entrance block, in its own frame."""
    e = p.entrance
    clad_wall(k, (e.x1 - e.x0) / 2, p.low, e.top, p.finishes["entrance-wall"], p.openings("entrance-front")); draw_fixtures(k, p, "entrance-front")


def entrance_paving(k, p):
    paving(k, p.paving.areas, p.paving.top, p.film_finish(k, "paving", "contact"), p.film_finish(k, "paving-joint", "contact"))


def entrance(k, p):
    e, f = p.entrance, p.finishes; black, dark = f["entrance-wall"], worn(f["flashing"], .1); x0, x1, z0, z1, top, low = e.x0, e.x1, e.z0, e.z1, e.top, p.low; half = (z1 - z0) / 2
    with k.at(((x0 + x1) / 2, 0, z1)):
        entrance_front(k, p)
    with k.at((x1, 0, (z0 + z1) / 2), yaw=90):
        clad_wall(k, half, low, top, black, p.openings("entrance-return")); draw_fixtures(k, p, "entrance-return")
    with k.at((x0, 0, (z0 + z1) / 2), yaw=-90):
        clad_wall(k, half, low, top, black)
    for a, b in ((x0, -p.half), (-p.half, x0)):
        k.panel((a, low, z0), (b, low, z0), (a, top, z0), *black)
    k.panel((x0, top, z1), (x1, top, z1), (x0, top, z0), *f["entrance-roof"]); k.box(((x0 + x1) / 2, top + .05, z1), (x1 - x0 + .1, .14, .14), *dark); k.box((x1, top + .05, (z0 + z1) / 2), (.14, .14, z1 - z0), *dark)
    pillow(k, ((x0 + x1) / 2, top, (z0 + z1) / 2 + .1), (x1 - x0 - .2, z1 - z0 - .3), .42, "hallroof")
    entrance_paving(k, p)


def office_drifts(k, p):
    """Blown snow round the footprint, which stays out of the sunken drive with its skirts too."""
    # A skirt can reach 1.05 m sideways from its rim. Add the error of sampling on a diagonal and of the cut, which
    # matter most at the coarse levels, or snow hangs into the garage.
    step = (.25, .95, 2.4)[k.detail]; margin = 1.05 + .75 * step + .08; e, s = p.entrance, p.drifts
    return drifts(k, [(-p.half, -p.back, p.half, p.back), (e.x0, e.z0, e.x1, e.z1)], s.wind, s.height, s.reach,
                  [(path.points, path.half) for path in s.paths],
                  holes=lambda x, z: p.drive.snow_distance(x, z) - margin, height_limit=p.drift_limit)


def draw(k, p):
    with k.at((0, 0, -p.back), yaw=180):                             # u is -x
        masonry(k, p, "parking-front", "F"); draw_fixtures(k, p, "parking-front")
    with k.at((p.half, 0, 0), yaw=90):                               # u is -z
        masonry(k, p, "gable-end", "R"); draw_fixtures(k, p, "gable-end", ("garage-door",))
    garage(k, p)
    with k.at((0, 0, p.back)):                                       # u is x
        masonry(k, p, "street-front", "B"); draw_fixtures(k, p, "street-front")
    with k.at((-p.half, 0, 0), yaw=-90):                             # u is z
        masonry(k, p, "stair-end", "L"); draw_fixtures(k, p, "stair-end")
    terrace(k, p)
    upper_floor(k, p)
    entrance(k, p)
    office_drifts(k, p)


SLOTS = {"brick": "brick",
         "moulded": "plaster cladding cladding-joint gable-joint entrance-wall rain-pipe window-shutter blind-dark blind-light garage-wall shutter shutter-guide shutter-casing",
         "roofing": "entrance-roof",
         "painted-steel": "roof flashing vent-pipe garage-door garage-joint terrace-edge stair-string",
         "concrete": "window-sill drive canopy",
         "concrete-paving": "terrace-floor paving paving-joint",
         "glass": "glass-dark glass-lit band-glass",
         "metal": "steel",
         "coated-aluminium": "window-frame band-frame round-frame",
         "brushed-stainless": "railing"}
_HOLE = dict(width=Number(.2, 12), height=Number(.2, 5))
_SHARE = Number(0, 1, unit="share")
COMPONENTS = (
    component_type("window", **_HOLE, panes=Whole(1, 12, 2), closedPanes=List(Whole(0, 11), default=()), lit=Number(0, 1, 0, "share"), recess=Number(.02, 1, .14), sill=Flag(True), snowKey=Text("")),
    component_type("window-band", **_HOLE, panes=Whole(1, 16, 4), mullion=Number(.03, .4, .115), snowKey=Text("")),
    component_type("round-window", radius=Number(.2, 2), trim=Number(.07, .5, .11), recess=Number(.05, 1, .22)),
    component_type("garage-door", **_HOLE, recess=Number(.02, 1, .14)),
    component_type("roller-shutter", **_HOLE, recess=Number(.04, .5, .075)),
    component_type("rain-pipe", top=Number(0, 30)), component_type("vent-pipe", top=Number(0, 30)), component_type("downpipe"),
    component_type("panel-joints", offsets=List(Number(-60, 60))),
    component_type("staggered-joints", upright=List(List(_SHARE, 2, 3)), level=List(List(_SHARE, 3, 3)), widths=List(Number(.002, .2), 3, 3)),
    component_type("steel-stairs", width=Number(.6, 4, 1.15), steps=Whole(3, 60, 24)), component_type("kamado"), component_type("work-table"), component_type("fish-crates"),
)


@generator("terrace-office", parameters=dict(
    ageing=Choice("reference", "new", "maintained", "aged", default="reference"),
    masonry=Group(length=Number(8, 60), depth=Number(6, 40), foundation=Number(-8, -1), plinthTop=Number(.2, 3), top=Number(2.4, 12)),
    upperFloor=Group(near=Number(-20, 20), far=Number(-20, 24), overhang=Number(.2, 6), underside=Number(1, 12), eave=Number(4, 20), ridge=Number(5, 30)),
    roof=Group(columns=Whole(1, 60, 17), rows=Whole(1, 12, 3), moduleLength=Number(.5, 3, 1.68), snowLine=Number(.3, 1, .87, "share of the slope"), icicles=Number(0, 2, .55)),
    entrance=Group(start=Number(-60, 60), end=Number(-60, 60), depth=Number(1, 20), top=Number(2, 10)),
    garage=Group(lane=Group(z=Number(-40, 40), half=Number(1, 5), turn=Number(5, 60), radius=Number(2.5, 20), end=Number(-60, 40)), bay=Point(size=4)),
    terrace=Group(railHeight=Number(.8, 2, 1.1), swept=Point(size=4)),
    paving=Group(top=Number(.01, .3, .065), areas=List(Point(size=4), default=())),
    drifts=Group(wind=Point(size=2), height=Number(0, 3, .6), reach=Number(.3, 5, 1.5), paths=List(Group(points=List(Point(size=2), 2), half=Number(.2, 5)), default=()))),
    materials={slot: Finish(surface) for surface, slots in SLOTS.items() for slot in slots.split()},
    components=COMPONENTS, hosts=(*WALLS, "terrace", "gable", "roof"), check=check)
def terrace_office(k, parameters, components, materials):
    draw(k, Plan(parameters, components, materials))
