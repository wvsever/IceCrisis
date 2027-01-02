"""Terrace offices: a dark masonry storey, a clad upper floor set back on it behind a terrace, a solar roof, a low entrance block and a sunken garage.

How such a building is made. What one looks like, down to every opening, stands in its definition; the Aguilonius
headquarters is definitions/structures/buildings/aguilonius-headquarters.yaml.
"""
from functools import lru_cache
from types import SimpleNamespace
import numpy as np
from ._shim import resolve
from .components import Finish
from .components.access import SunkenDrive, draw_sunken_drive, paving, steel_stairs
from .components.facades import clad_wall, gable_outline, joints, masonry_wall, staggered_joints
from .components.fittings import fish_crates, kamado, work_table
from .components.openings import roller_shutter, round_window, sectional_door, window, window_band
from .components.roofs import downpipe, fascia_and_verge, solar_roof
from .houses_snow import FLOWN, SNOW, drifts, noise, pillow, smooth

OPENINGS = ("window", "window-band", "round-window", "garage-door", "roller-shutter")


class Plan:
    """A resolved definition with the dimensions that follow from it. Nothing in here draws; the car park and the tests read it too."""

    def __init__(self, parameters, components, materials):
        p = parameters; m, u, r, e, g = p["masonry"], p["upperFloor"], p["roof"], p["entrance"], p["garage"]
        self.half, self.back, self.low, self.foot, self.terrace = m["length"] / 2, m["depth"] / 2, m["foundation"], m["plinthTop"], m["top"]
        self.near, self.far, self.hang, self.eave, self.ridge = u["near"], u["far"], u["underside"], u["eave"], u["ridge"]
        self.gable, self.middle, self.run = self.half + u["overhang"], (self.near + self.far) / 2, (self.far - self.near) / 2
        self.roof, self.rail, self.swept, self.paving, self.drifts = r, p["terrace"]["railHeight"], p["terrace"]["swept"], p["paving"], p["drifts"]
        self.entrance = SimpleNamespace(x0=e["from"], x1=e["to"], z0=self.back, z1=self.back + e["depth"], top=e["top"])
        self.finishes = {name: Finish(x["surface"], tuple(x["colour"]), x["wear"]) for name, x in materials.items()}
        self.components = {c["id"]: c for c in components}
        self.door = next(c for c in components if c["type"] == "garage-door")
        lane = g["lane"]
        self.drive = SunkenDrive(self.half, self.door["position"][1], lane["z"], lane["half"], lane["turn"], lane["radius"], lane["end"], g["bay"])

    def on(self, host, *types):
        return [c for c in self.components.values() if c["host"] == host and (not types or c["type"] in types)]

    def openings(self, host):
        """(u, y, width, height) of the holes in a wall."""
        return [(*c["position"], c["width"], c["height"]) for c in self.on(host, *OPENINGS) if c["type"] != "round-window"]

    def paving_drift_limit(self, x, z):
        """Keeps drifting snow below the swept paving, and blends at its edges."""
        cap = np.full(np.broadcast(x, z).shape, np.inf)
        for x0, z0, x1, z1 in self.paving["areas"]:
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


# What each wall is as wide and as high as, and what may hang on it.
ON_WALL = {"window", "window-band", "round-window", "garage-door", "roller-shutter", "rain-pipe", "vent-pipe", "panel-joints"}


def walls(p):
    """{host: (half its width, foot, top)} of every wall that takes openings."""
    e = p.entrance; wide = (p.gable + p.half) / 2
    return {"parking-front": (p.half, p.low, p.terrace), "street-front": (p.half, p.low, p.terrace), "gable-end": (p.back, p.low, p.terrace), "stair-end": (p.back, p.low, p.terrace),
            "terrace-front": (wide, p.hang, p.eave), "upper-street-front": (wide, p.terrace, p.eave),
            "entrance-front": ((e.x1 - e.x0) / 2, p.low, e.top), "entrance-return": ((e.z1 - e.z0) / 2, p.low, e.top)}


def check_plan(p):
    """Refuses what fits no building: openings that leave their wall or overlap, and parts in the wrong order of height."""
    if not p.low < 0 < p.foot < p.terrace < p.eave < p.ridge or not p.hang < p.terrace:
        raise ValueError("heights must rise from foundation, ground, plinthTop and top to eave and ridge, with underside below the top")
    if not -p.back < p.near < p.far or not p.half < p.gable:
        raise ValueError("the upper floor must leave a terrace at the front and jut out over the end")
    hosts = walls(p)
    for host, (half, low, top) in hosts.items():
        taken = []
        for c in p.on(host):
            if c["type"] not in ON_WALL:
                raise ValueError(f"{c['id']}: no {c['type']} on a wall")
            if c["type"] not in OPENINGS:
                continue
            (u, y), w, h = c["position"], c.get("width"), c.get("height")
            if c["type"] == "round-window":
                r = c["radius"] + c["trim"]; y, w, h = y - r, 2 * r, 2 * r
            box = (u - w / 2, y, u + w / 2, y + h)
            if w <= 0 or h <= 0 or box[0] < -half or box[2] > half or box[1] < low or box[3] > top:
                raise ValueError(f"{c['id']}: an opening of {w:g} by {h:g} m at {u:g}, {y:g} does not fit in {host}, which is {2 * half:g} m wide from {low:g} to {top:g}")
            for name, b in taken:
                if box[0] < b[2] and b[0] < box[2] and box[1] < b[3] and b[1] < box[3]:
                    raise ValueError(f"{c['id']} overlaps {name} in {host}")
            taken.append((c["id"], box))
    for c in p.components.values():
        if c["host"] not in {*hosts, "terrace", "gable", "roof"}:
            raise ValueError(f"{c['id']}: no host {c['host']!r}; there are {', '.join(hosts)}, terrace, gable and roof")


@lru_cache(None)
def plan(definition):
    d = resolve(definition)
    return Plan(d["parameters"], d["components"], d["materials"])


def fixture(k, p, c):
    """One component in the frame of its wall."""
    f, kind, d = p.finishes, c["type"], k.detail
    if kind == "rain-pipe":
        if d < 2:
            upper = c["host"] == "terrace-front"; low, off = (p.terrace, .07) if upper else (p.low, .09)
            k.pipe([(c["position"], low, off), (c["position"], c["top"], off)], .05 if upper else .055, *(f["rain-pipe"] if upper else f["rain-pipe"].worn(.2)), (8, 4)[d])
        return
    if kind == "vent-pipe":
        if d < 2:
            u, top = c["position"], c["top"]
            k.cylinder((u, p.low, .28), (u, top, .28), .145, *f["vent-pipe"], (14, 6)[d]); pillow(k, (u, top, .28), (.25, .25), .12, f"air{u}")
        return
    if kind == "panel-joints":
        if d < 2:
            joints(k, c["positions"], p.terrace, p.eave, f["cladding-joint"])
        return
    u, y = c["position"]
    if kind == "round-window":
        round_window(k, u, y, c["radius"], {"wall": f["brick"], "frame": f["round-frame"], "gap": Finish("moulded", f["flashing"].tint, .02), "dark": f["glass-dark"].tint, "lit": f["glass-lit"].tint},
                     c["trim"], c["recess"])
        return
    w, h, key = c["width"], c["height"], c.get("snowKey", c["id"])
    if kind == "window":
        window(k, u, y, w, h, {"frame": f["window-frame"], "sill": f["window-sill"], "shutter": f["window-shutter"], "dark": f["glass-dark"].tint, "lit": f["glass-lit"].tint},
               c["panes"], c.get("lit", 0), c.get("closedPanes", ()), key, c.get("recess", .14), c.get("sill", True))
    elif kind == "window-band":
        window_band(k, u, y, w, h, {"reveal": f["window-frame"], "frame": f["band-frame"], "sill": f["window-sill"], "glass": f["band-glass"].tint,
                                    "blinds": (f["blind-dark"].tint, f["blind-light"].tint, f["blind-light"].tint)}, c["panes"], key, mullion=c["mullion"])
    elif kind == "garage-door":
        sectional_door(k, u, y, w, h, {"reveal": f["plaster"].worn(.1), "door": f["garage-door"], "joint": f["garage-joint"], "casing": f["rain-pipe"]}, c["recess"])
    elif kind == "roller-shutter":
        roller_shutter(k, u, y, w, h, {"curtain": f["shutter"], "guide": f["shutter-guide"], "casing": f["shutter-casing"]}, c["recess"])
    else:
        raise ValueError(f"{c['id']}: no {kind} on a wall")


def draw_fixtures(k, p, host, skip=()):
    for c in p.on(host):
        if c["type"] not in skip:
            fixture(k, p, c)


def masonry(k, p, host, name):
    """One brick wall of the lower storey; `name` is the key of the snow on it."""
    half = p.half if host in ("parking-front", "street-front") else p.back
    rounds = [(*c["position"], c["radius"] + c["trim"]) for c in p.on(host, "round-window")]
    holes = lambda *types: [(*c["position"], c["width"], c["height"]) for c in p.on(host, *types)]
    masonry_wall(k, name, half, p.low, p.foot, p.terrace, p.finishes["brick"], p.finishes["plaster"], holes("window"),
                 [(u, y - r, 2 * r, 2 * r) for u, y, r in rounds], holes("garage-door"))


def garage(k, p):
    with k.at((p.half, 0, 0), yaw=90):                               # u is -z
        fixture(k, p, p.door)
    f = p.finishes
    draw_sunken_drive(k, p.drive, p.low, p.door["position"][1] + p.door["height"],
                      {"floor": f["drive"], "wall": f["garage-wall"], "canopy": f["canopy"], "post": f["flashing"].worn(.2)})


def terrace(k, p):
    d, f = k.detail, p.finishes; T, HALF, BACK, NEAR = p.terrace, p.half, p.back, p.near
    k.panel((-HALF, T, NEAR), (HALF, T, NEAR), (-HALF, T, -BACK), *f["terrace-floor"])
    for c, s in (((0, T + .06, -BACK), (2 * HALF + .16, .16, .24)), ((HALF, T + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK)), ((-HALF, T + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK))):
        k.box(c, s, *f["terrace-edge"])
    if d < 2:
        steel = f["steel"].worn(.15)
        k.rail([(HALF, T + .14, NEAR - .1), (HALF, T + .14, -BACK), (-HALF, T + .14, -BACK)], p.rail, 1.75, *steel, 6, .02)
        X, Z = np.meshgrid(np.linspace(-HALF + .1, HALF - .1, (60, 14)[d]), np.linspace(NEAR, -BACK + .1, (22, 5)[d]))
        lie = .10 + .30 * noise(k, "ter", X / 2.6 + 50, Z / 2.1 + 50) + .05 * noise(k, "ter2", X / .5 + 50, Z / .5 + 50) + .35 * smooth(NEAR - 1.6, NEAR, Z)
        x0, z0, x1, z1 = p.swept                                     # with what came off it round the edge
        away = np.hypot(np.maximum(np.maximum(x0 - X, X - x1), 0), np.maximum(np.maximum(z0 - Z, Z - z1), 0)); lie = .025 + .01 * noise(k, "swept", X / .4 + 50, Z / .4 + 50) + (lie + .22 * np.exp(-((away - .75) / .35) ** 2)) * smooth(.05, .7, away)
        k.grid(np.stack([X, T + lie, Z], -1), SNOW, FLOWN, .1, crease=80)
        k.icicles((-HALF, T - .02, -BACK - .12), (HALF, T - .02, -BACK - .12), .42, "eave", .12, .55)
    for c in p.on("terrace"):
        x, z = c["position"]
        if c["type"] == "steel-stairs":
            steel_stairs(k, x, z, T, {"string": f["stair-string"], "tread": f["steel"]}, c["width"], c["steps"])
        elif c["type"] == "kamado":
            with k.at((x, T, z)):
                kamado(k)
        else:
            {"work-table": work_table, "fish-crates": fish_crates}[c["type"]](k, x, T, z)


def gable(k, p):
    """The white end with its staggered rectangles, in its own frame."""
    k.poly(gable_outline(p.run, p.hang, p.eave, p.ridge), *p.finishes["cladding"])
    for c in p.on("gable", "staggered-joints"):
        for polygon in staggered_joints(p.run, p.hang, p.eave, p.ridge, c["upright"], c["level"], c["widths"][k.detail]):
            k.poly(polygon, *p.finishes["gable-joint"])


def roof_trim(k, p):
    fascia_and_verge(k, -p.half - .10, p.gable + .08, p.gable, p.near, p.far, p.eave, p.ridge, p.finishes["flashing"])
    for c in p.on("roof", "downpipe"):                               # on the street side, bent round the storey break
        x = c["position"]; high, low = p.far + .10, p.back + .11
        path = [(x, p.eave + .035, p.far + .22), (x, p.eave - .24, high), (x, p.terrace + .08, high), (x, p.terrace - .20, low), (x, .10, low)]
        downpipe(k, path, .048, p.finishes["rain-pipe"], p.finishes["flashing"].worn(.1),
                 ((x, p.eave - .6, high, p.far), (x, p.terrace + .4, high, p.far), (x, p.terrace - .8, low, p.back), (x, 1.7, low, p.back)))


def upper_floor(k, p):
    f = p.finishes; white = f["cladding"]; HALF, GABLE, T = p.half, p.gable, p.terrace
    wide = GABLE + HALF; centre = (GABLE - HALF) / 2
    with k.at((centre, 0, p.near), yaw=180):                         # u is centre - x
        clad_wall(k, wide / 2, p.hang, p.eave + .1, white, p.openings("terrace-front")); draw_fixtures(k, p, "terrace-front")
    with k.at((centre, 0, p.far)):                                   # u is x - centre
        clad_wall(k, wide / 2, T, p.eave + .1, white, p.openings("upper-street-front")); draw_fixtures(k, p, "upper-street-front")
        k.panel((HALF - centre, p.hang, 0), (wide / 2, p.hang, 0), (HALF - centre, T, 0), *white)
    k.panel((-HALF, T, p.back), (HALF, T, p.back), (-HALF, T, p.far), *white.worn(.1))
    with k.at((GABLE, 0, p.middle), yaw=90):
        gable(k, p)
    k.panel((HALF, p.hang, p.near), (GABLE, p.hang, p.near), (HALF, p.hang, p.far), *white.worn(.1))      # the underside that juts out
    k.panel((HALF, p.hang, p.far), (HALF, p.hang, p.near), (HALF, T, p.far), *white.worn(.1))
    with k.at((-HALF, 0, p.middle), yaw=-90):
        k.poly(gable_outline(p.run, T, p.eave, p.ridge), *white)
    r = p.roof
    solar_roof(k, -HALF - .12, GABLE + .1, p.middle, p.run, p.eave, p.ridge, r["columns"], r["rows"], r["moduleLength"], f["roof"], f["flashing"], r["snowLine"], r["icicles"])
    roof_trim(k, p)


def entrance_front(k, p):
    """The long wall of the entrance block, in its own frame."""
    e = p.entrance
    clad_wall(k, (e.x1 - e.x0) / 2, p.low, e.top, p.finishes["entrance-wall"], p.openings("entrance-front")); draw_fixtures(k, p, "entrance-front")


def entrance_paving(k, p):
    paving(k, p.paving["areas"], p.paving["top"], p.finishes["paving"], p.finishes["paving-joint"])


def entrance(k, p):
    e, f = p.entrance, p.finishes; black, dark = f["entrance-wall"], f["flashing"].worn(.1); x0, x1, z0, z1, top, low = e.x0, e.x1, e.z0, e.z1, e.top, p.low; half = (z1 - z0) / 2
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
    return drifts(k, [(-p.half, -p.back, p.half, p.back), (e.x0, e.z0, e.x1, e.z1)], tuple(s["wind"]), s["height"], s["reach"],
                  [([tuple(q) for q in path["points"]], path["half"]) for path in s["paths"]],
                  holes=lambda x, z: p.drive.snow_distance(x, z) - margin, height_limit=p.drift_limit)


def terrace_office(k, p):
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
