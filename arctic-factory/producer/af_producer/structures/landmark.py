"""A head office in the far north with its car park: the paved yard, the building, chargers in three states, fence, gate, lamp and ploughed snow.

The office is an artistic reading of a real one, drawn from written proportions and never from measurements, and it bears no name, number or sign.
Its long front faces -Z to the car park, the white gable stands over the end at +X, and the street with the entrance lies at +Z.
What it looks like stands in definitions/structures/buildings/aguilonius-headquarters.yaml, and how it is made in generators/terrace_office.py.
The foot of the office is Y = 0; the car park falls away from the gate, see `grade`. Plants are in landmark_green.py.
"""
import importlib
import numpy as np
from .houses_snow import FLOWN, SNOW, cut, noise, pillow, smooth
from .design import Defined
from .kit import Part
from .shapes import _spline, block
from .landmark_green import beech, beech_full, hedge, spruce, spruce_old, spruce_small, spruce_broad, spruce_young_narrow

GREY = (.44, .465, .49)                                 # fence and gate
HEADQUARTERS = "aguilonius-headquarters"               # the definition of the office
LOW = -1.4                                              # how deep everything stands in the ground


def headquarters():
    """The office as its definition describes it: dimensions, places and the drive, for whoever must fit in with them."""
    from .generators.terrace_office import Plan
    design = importlib.import_module(f"{__package__}.definitions").resolve(HEADQUARTERS)      # not seen by the cache: Part.reads names it instead
    return Plan(design.parameters, design.components, design.materials)


# ---- the chargers --------------------------------------------------------------------------------------------------------
POST, CAP, H = (.18, .195, .21), (.44, .46, .48), 1.42


def _ring(k, lit, y, size=.15):
    """A rounded square of light round a small dark screen, in the plane z = 0 and facing -Z."""
    n = (20, 12, 8)[k.detail]; t = np.arange(n) * 2 * np.pi / n + np.pi / n; form = np.stack([np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .55, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .55], 1)
    at = lambda q, z: np.concatenate([form * q * size / 2 + (0, y), np.full((n, 1), z)], 1)
    k.grid(np.stack([at(1.0, -.012), at(.80, -.012)]), "glass" if lit else "moulded", (.95, .83, .52) if lit else (.20, .21, .22), lit or .2, close=True, both=True)
    if k.detail < 2:
        k.poly(at(.80, -.008)[::-1], "moulded", (.02, .022, .026), .1)


def _chamfered_post(k, centre, size, surface, tint, wear, bevel=.006):
    """Extruded enclosure with real corner facets; retain the nominal outer dimensions."""
    x, y, z = centre; w, h, depth = (v / 2 for v in size)
    b = min(bevel, w / 2, depth / 2)
    outline = [(-w + b, -depth), (w - b, -depth), (w, -depth + b),
               (w, depth - b), (w - b, depth), (-w + b, depth),
               (-w, depth - b), (-w, -depth + b)]
    with k.at((x, y, z), pitch=-90):
        k.prism(outline, -h, h, surface, tint, wear)


CABLE_TINT = (.025, .025, .028)
CONNECTOR_TINT = (.075, .080, .085)
MOUNT_TINT = (.23, .25, .27)


def _charging_cable_path(top, detail):
    """Single hanging cable: gland to docked handle, with a smooth gravity sag."""
    t = np.linspace(0, 1, (36, 10)[detail])
    return np.stack([-.11 - .075 * t - .075 * np.sin(np.pi * t),
                     top - .52 - .64 * np.sin(np.pi * t),
                     .065 - .130 * t], axis=1)


def _charging_connector(k, top, cable):
    """Side-mounted socket cradle, docked plug and continuous rubber lead."""
    d = k.detail
    with k.using(snow=0.0):
        k.box((-.115, top - .47, -.065), (.035, .12, .085), "moulded", CONNECTOR_TINT, .15)
        if not cable:
            return
        path = _charging_cable_path(top, d)
        k.pipe(path, .013, "moulded", CABLE_TINT, .12, (10, 5)[d])
        a, b = path[0], path[-1]
        k.cylinder(tuple(a + (0, -.025, 0)), tuple(a + (0, .035, 0)), .019,
                   "moulded", CONNECTOR_TINT, .12, (10, 5)[d])
        k.box((-.10, top - .485, .065), (.047, .055, .045), "moulded", CONNECTOR_TINT, .12)
        k.cylinder(tuple(b), tuple(b + (0, .085, 0)), .026,
                   "moulded", CONNECTOR_TINT, .12, (12, 6)[d])
        k.cylinder((-.185, top - .435, -.065), (-.112, top - .435, -.065), .032,
                   "moulded", CONNECTOR_TINT, .12, (12, 6)[d])
        if d == 0:
            # Flexible strain-relief ribs, not exposed electrical contacts.
            for i in range(4):
                y = top - .52 + .008 * i
                k.cylinder((-.185, y, -.065), (-.185, y + .004, -.065), .028,
                           "moulded", CABLE_TINT, .10, 10)


def _post(k, lit=.9, cap=True, top=H, key="c", foot=True, cable=True, snow=1.0):
    d = k.detail
    if foot:
        k.box((0, -.53, 0), (.55, 1.14, .5), "concrete", (.72, .71, .69), .3)
    for centre, size, wear in (((0, top / 2 + .02, 0), (.20, top - .04, .15), .12),
                               ((0, top - .25, -.02), (.25, .50, .20), .15)):
        if d == 0:
            _chamfered_post(k, centre, size, "moulded", POST, wear)
        else:
            k.box(centre, size, "moulded", POST, wear)
    if foot and d < 2:
        k.box((0, .052, 0), (.28, .024, .23), "painted-steel", MOUNT_TINT, .15)
        if d == 0:
            for x in (-.116, .116):
                for z in (-.09, .09):
                    k.cylinder((x, .064, z), (x, .072, z), .012, "metal", (.48, .49, .50), .2, 6)
    with k.at((0, 0, -.121)):
        _ring(k, lit, top - .17)
    if cap:
        with k.at((0, top + .045, .02), pitch=9):
            k.box((0, 0, 0), (.36, .045, .34), "moulded", CAP, .15); pillow(k, (0, .022, 0), (.33, .31), .10 * snow, key)
    if d < 2:
        _charging_connector(k, top, cable)
    if d == 0:
        k.box((.045, .9, -.079), (.05, .09, .008), "moulded", (.78, .80, .80), .1, skip="+z")       # a plate without words


def charger(k):
    """A slim dark post with a slanted cap, a ring of light and a looped cable."""
    _post(k); k.bank([(-.5, 0, .32), (.5, 0, .30)], .5, .16, "foot")


def charger_hit(k):
    """Struck: it leans, the cap sits askew and the light is out."""
    k.box((0, -.53, 0), (.55, 1.14, .5), "concrete", (.72, .71, .69), .3)
    with k.at((.02, 0, 0), yaw=8, roll=-15, pitch=7):
        _post(k, 0, False, key="h", foot=False, snow=.3)
        with k.at((.07, H + .05, .03), yaw=24, roll=-14, pitch=10):
            k.box((0, 0, 0), (.36, .045, .34), "moulded", CAP, .5)
    k.bank([(-.5, 0, .34), (.45, 0, .30)], .5, .12, "foot")
    if k.detail == 0:
        for i in range(9):
            a = k.rand((i, "a"), 0, 6.28); r = k.rand((i, "r"), .25, .8); k.box((r * np.cos(a), .03, r * np.sin(a)), (.05, .02, .03), "moulded", (.08, .08, .09), .2)


def charger_broken(k):
    """Off its foot: a stump with torn edges, the post flat on the snow and its parts round it."""
    d = k.detail; k.box((0, -.53, 0), (.55, 1.14, .5), "concrete", (.72, .71, .69), .3)
    n = 4; torn = [[(x, .02, z) for x, z in ((-.1, -.075), (.1, -.075), (.1, .075), (-.1, .075))], [(x * 1.05, .16 + .1 * k.rand((i, "t")), z * 1.1) for i, (x, z) in enumerate(((-.1, -.075), (.1, -.075), (.1, .075), (-.1, .075)))]]
    k.grid([r[::-1] for r in torn], "moulded", POST, .6, close=True, both=True)
    with k.at((.55, .10, .28), yaw=24), k.at(roll=-88):
        _post(k, 0, False, H - .1, "b", False, False)
    if d < 2:
        t = np.linspace(0, 1, (30, 9)[d]); k.pipe([(.2 + 1.1 * a + .22 * np.sin(a * 11), .035, -.35 + .32 * np.cos(a * 8)) for a in t], .014, "moulded", (.025, .025, .028), .2, (7, 3)[d])
        with k.at((-.75, .05, -.45), yaw=35, roll=6):
            k.box((0, 0, 0), (.36, .045, .34), "moulded", CAP, .5)
        for i in range((26, 6)[d]):
            a, r, s = k.rand((i, "a"), 0, 6.28), k.rand((i, "r"), .2, 1.3), k.rand((i, "s"), .03, .1)
            with k.at((r * np.cos(a), .02, r * np.sin(a)), yaw=k.rand((i, "y"), 0, 360), roll=k.rand((i, "l"), -20, 20)):
                k.box((0, 0, 0), (s, .016, s * .6), "moulded", k.choice((i, "c"), (POST, (.03, .03, .035), (.5, .48, .4))), .3)
        k.bank([(-.5, 0, .34), (.45, 0, .30)], .5, .1, "foot")


# ---- round the car park --------------------------------------------------------------------------------------------------
def _bars(k, length, h=1.62, first=.06, rails=True):
    """Upright bars with spear tips, optionally with their standard horizontal rails."""
    d = k.detail
    if rails:
        for y in (.16, h - .24):
            k.box((length / 2, y, 0), (length, .05, .04), "painted-steel", GREY, .25)
    step = (.135, .27, .54)[d]; n = int(round(length / step))
    for i in range(n):
        x = first + (length - first * 2) * i / max(1, n - 1); wide = (.022, .03, .05)[d]; k.box((x, h / 2 + .02, 0), (wide, h - .10, wide), "painted-steel", GREY, .25, skip="-y" if d == 0 else "-y+y")
        if d == 0:
            k.lathe([(.011, -.07), (.022, -.06), (.022, -.045), (.012, -.03), (.030, .01), (0, .16)], "painted-steel", GREY, .25, 7, (x, h, 0))
    if d == 0:
        for i in range(int(length / .55)):                          # what the wind has left on the upper rail
            if k.rand((i, "on")) < .7:
                pillow(k, (.3 + i * .55, h - .215, 0), (k.rand((i, "w"), .25, .5), .05), k.rand((i, "t"), .03, .08), f"rail{i}")


def _pillar(k, x, h=1.78, half=.06):
    k.box((x, (h + LOW) / 2, 0), (2 * half, h - LOW, 2 * half), "painted-steel", GREY, .25)
    if k.detail < 2:
        s = (14, 6)[k.detail]; r = half * 1.15; a = np.linspace(-.35, 1, (8, 4)[k.detail]) * np.pi / 2
        k.lathe([(half * .8, 0), *[(r * np.cos(q) if q < 1.57 else 0, r * .9 + r * np.sin(q)) for q in a]], "painted-steel", GREY, .2, s, (x, h, 0)); pillow(k, (x, h + r * 1.75, 0), (.11, .11), .07, f"ball{x}")


FENCE_BRACKET = (.37, .39, .41)
GATE_FRAME = (.39, .415, .44)
GATE_TRACK = (.48, .50, .52)
GATE_ROLLER = (.14, .15, .16)


def _fence_connections(k):
    """Rail end shoes secured to the existing square support post."""
    if k.detail == 2:
        return
    with k.using(snow=0.0):
        for y in (.16, 1.62 - .24):
            k.box((.082, y, 0), (.062, .082, .068),
                  "painted-steel", FENCE_BRACKET, .22)
            if k.detail == 0:
                for z in (-.036, .036):
                    k.cylinder((.085, y, z), (.085, y, z * 1.12),
                               .009, "metal", GATE_TRACK, .18, 8)


def _sliding_gate_leaf(k):
    """Six-metre tracked steel leaf, separate from the stationary posts."""
    d = k.detail
    k.box((3, .13, 0), (6, .15, .09), "painted-steel", GATE_FRAME, .24)
    _bars(k, 6.0, 1.7, rails=False)
    for x in (.035, 5.965):
        k.box((x, .825, 0), (.07, 1.44, .07),
              "painted-steel", GATE_FRAME, .24)
    k.box((3, 1.46, 0), (6, .065, .065),
          "painted-steel", GATE_FRAME, .24)
    # Ground track and wheel treads meet at Y=.012. Their geometry is visual,
    # not a traversability or physics change.
    with k.using(snow=0.0):
        k.box((3, .006, 0), (6, .012, .12), "metal", GATE_TRACK, .22)
        if d < 2:
            for x in (.8, 5.2):
                k.cylinder((x, .052, -.032), (x, .052, .032), .04,
                           "metal", GATE_ROLLER, .18, (16, 8)[d])
                if d == 0:
                    for side in (-1, 1):
                        z = side * .048
                        k.box((x, .10, z), (.13, .12, .012),
                              "painted-steel", FENCE_BRACKET, .22)
                        k.cylinder((x, .052, z), (x, .052, z + side * .009),
                                   .016, "metal", GATE_TRACK, .18, 8)


def _sliding_gate_guides(k):
    """Fixed guide pair at one post and a receiver channel at the other."""
    if k.detail == 2:
        return
    d = k.detail
    with k.using(snow=0.0):
        # The guide plate projects from the fixed post and straddles the top rail.
        k.box((.125, 1.54, 0), (.22, .025, .24),
              "painted-steel", FENCE_BRACKET, .22)
        for z in (-.072, .072):
            k.cylinder((.19, 1.43, z), (.19, 1.5275, z), .035,
                       "moulded", GATE_ROLLER, .12, (16, 8)[d])
            if d == 0:
                k.cylinder((.19, 1.5525, z), (.19, 1.56, z), .014,
                           "metal", GATE_TRACK, .18, 8)
        # A U-shaped receiver catches the leading frame without filling the gap.
        k.box((6.115, 1.38, 0), (.025, .22, .12),
              "painted-steel", FENCE_BRACKET, .22)
        for z in (-.053, .053):
            k.box((6.055, 1.38, z), (.12, .22, .014),
                  "painted-steel", FENCE_BRACKET, .22)


def _fence_ground_snow(k):
    """Low, asymmetric deposits with exposed breaks and buried tapered rims."""
    # The porous fence is not a solid snow-retaining wall. Break up the old
    # untapered 4 m ridge; each deposit fades to the surrounding ground.
    k.bank([(.06, 0, .18), (.65, 0, .26), (1.55, 0, .35)],
           .60, .12, "fence-drift-short", taper=True)
    k.bank([(1.83, 0, .31), (2.65, 0, .24), (3.94, 0, .37)],
           .72, .16, "fence-drift-long", taper=True)


def _gate_ground_snow(k):
    """Retain shallow snow beside the posts, not on the moving track."""
    # Keep the entire raised deposit outside the track and wheel envelope.
    # No snow geometry crosses the central opening or touches the mechanism.
    k.bank([(-.18, 0, .54), (.35, 0, .60), (1.12, 0, .65)],
           .52, .11, "gate-receiver-drift", taper=True)
    k.bank([(4.98, 0, .62), (5.75, 0, .54), (6.38, 0, .57)],
           .56, .13, "gate-guide-drift", taper=True)


def fence(k):
    """Four metres of steel fence with one post, at x = 0."""
    _pillar(k, 0); _bars(k, 4.0); _fence_connections(k)
    _fence_ground_snow(k)


def gate(k):
    """A six-metre closed tracked sliding gate between the existing posts."""
    for x in (0, 6.2):
        _pillar(k, x, 1.95, .09)
    with k.at((.1, 0, 0)):
        _sliding_gate_leaf(k)
    _sliding_gate_guides(k)
    _gate_ground_snow(k)


LAMP_HEIGHT = 4.4
LAMP_BODY = (.33, .36, .39)
LAMP_BEZEL = (.19, .21, .23)
LAMP_LENS = (1, .86, .62)
LAMP_SERVICE = (.29, .32, .35)


def _lamp_head(k, h):
    """Flat-glass area luminaire with separate metal housing and optical aperture."""
    d = k.detail
    if d == 0:
        _chamfered_post(k, (0, h + .03, -.28), (.24, .07, .78),
                        "painted-steel", LAMP_BODY, .15, bevel=.018)
    else:
        k.box((0, h + .03, -.28), (.24, .07, .78), "painted-steel", LAMP_BODY, .15)
    with k.using(snow=0.0):
        if d < 2:
            # Rim stands slightly below the recessed glass, without covering it.
            for x in (-.105, .105):
                k.box((x, h - .009, -.41), (.026, .016, .45),
                      "painted-steel", LAMP_BEZEL, .12)
            for z in (-.635, -.185):
                k.box((0, h - .009, z), (.184, .016, .026),
                      "painted-steel", LAMP_BEZEL, .12)
            k.panel((-.092, h - .013, -.622), (.092, h - .013, -.622),
                    (-.092, h - .013, -.198), "glass", LAMP_LENS, 1)
            k.box((0, h - .018, -.025), (.11, .065, .18),
                  "painted-steel", LAMP_BODY, .15)
            if d == 0:
                for x in (-.105, .105):
                    for z in (-.57, -.25):
                        k.cylinder((x, h - .017, z), (x, h - .020, z),
                                   .006, "metal", (.45, .46, .47), .18, 8)
        else:
            k.panel((-.1, h - .009, -.62), (.1, h - .009, -.62),
                    (-.1, h - .009, -.2), "glass", LAMP_LENS, 1)


def yard_lamp(k):
    """Slim square pole, flat optical head and accessible service compartment."""
    d = k.detail; h = LAMP_HEIGHT
    k.box((0, (h + LOW) / 2, 0), (.1, h - LOW, .1),
          "painted-steel", LAMP_BODY, .15)
    _lamp_head(k, h)
    if d < 2:
        with k.using(snow=0.0):
            k.box((0, .48, .052), (.068, .30, .008),
                  "painted-steel", LAMP_SERVICE, .15)
            k.box((0, .025, 0), (.22, .05, .22),
                  "painted-steel", LAMP_BEZEL, .22)
            if d == 0:
                for y in (.35, .61):
                    k.cylinder((0, y, .056), (0, y, .059), .006,
                               "metal", (.43, .44, .45), .2, 8)
                for x in (-.082, .082):
                    for z in (-.082, .082):
                        k.cylinder((x, .05, z), (x, .065, z), .012,
                                   "metal", (.45, .46, .47), .2, 6)
        pillow(k, (0, h + .065, -.28), (.2, .74), .11, "lamp")
        k.bank([(-.45, 0, .1), (.45, 0, .05)], .8, .2, "foot")

def snow_bank(k):
    """Six metres of what the plough has pushed aside: a broken ridge with blocks in it."""
    d = k.detail; m = ((44, 17), (13, 6), (6, 4))[d]; X, Z = np.meshgrid(np.linspace(-3.25, 3.25, m[0]), np.linspace(1.5, -1.5, m[1]))
    a, b, c = noise(k, "a", X / 1.5 + 50, Z / .9 + 50), noise(k, "b", X / .45 + 50, Z / .4 + 50), noise(k, "c", X / .17 + 50, Z / .17 + 50); q = np.clip(1 - (Z / (1.15 + .3 * a)) ** 2, -1.2, 1)
    h = (.55 + .55 * a) * np.sign(q) * np.abs(q) ** .8 + (.42 * (b - .5) + .20 * (c - .5)) * np.clip(q + .4, 0, 1) - .05
    h = np.where(h > 0, h * smooth(3.25, 2.5 - .5 * a, np.abs(X)), h) - .25 * smooth(3.0, 3.25, np.abs(X))      # its ends run out
    h[[0, -1]] = np.minimum(h[[0, -1]], -.95)                            # both sides go on down, for uneven ground
    k.grid(np.stack([X, np.maximum(h, -1.1), Z], -1), SNOW, FLOWN, .15, crease=50)
    for i in range((46, 9, 0)[d]):                                 # clods that rolled off the blade: a few big ones, many small
        x, z, s = k.rand((i, "x"), -3, 3), k.rand((i, "z"), -1.45, 1.45), .05 + .30 * k.rand((i, "s")) ** 2.6; j = (np.abs(Z[:, 0] - z).argmin(), np.abs(X[0] - x).argmin())
        block(k, (x, max(0, h[j]) + s * .16, z), (s * k.rand((i, "a"), .9, 1.7), s * k.rand((i, "b"), .6, 1.0), s * 1.1), f"clod{i}", 7, 30, .07, SNOW, FLOWN, .2, (4 if s > .16 else 3, 2, 2), yaw=k.rand((i, "y"), 0, 360))


PAVED = (-31.0, -25.0, 31.0, 19.0)                           # the yard as x0, z0, x1, z1; its drive runs from the gate at +X between z = -9.5 and -1.5
WHEELS = (((36, -4.3), (20, -4.2), (4, -4.9), (-12, -4.4), (-25, -6.2), (-28, -12), (-25, -18)), ((36, -6.8), (24, -6.7), (17, -7.4), (13.6, -10.5), (13.5, -15)),
          ((36, -5.2), (8, -5.9), (-1, -4.6), (-7, -1.6), (-7.5, 3.6)), ((-25, 15), (-16, 13.5), (-4, 14.6), (10, 13), (20, 6), (24, -2), (36, -5.0)))


# The yard falls from the gate to the far end, as the one in the photographs does. The game has the same numbers (FALL in yard.ts of Charge Rage);
# a test of the scenes compares them. `zero`: where it is as high as the office, which is where the drive to the garage leaves it.
FALL = dict(rise=.05, zero=18.15, end=36.0, wall0=18.9, wall1=22.2, beside=17.0, far0=42.0, far1=88.0, half=2.1, drive=17.5, ease=4.0)
SLAB, LANE, SEAM = (1, .995, .975), (.86, .865, .86), (.46, .46, .45)      # pale concrete, the greyer way in from the gate, and the joints between the slabs


def grade(x, z):
    """How high the yard and the ground round it lie over the foot of the office, in metres."""
    x, z = np.asarray(x, float), np.asarray(z, float); f = FALL
    far = np.maximum(np.abs(x), np.abs(z + 3))
    # Beyond the end of the office, from x = -`beside`, the ground takes ever longer to rise to its level.
    return (f["rise"] * (np.clip(x, -f["end"], f["end"]) - f["zero"]) * smooth(f["wall1"] + np.maximum(0, -x - f["beside"]), f["wall0"], z) * smooth(f["far1"], f["far0"], far)
            * smooth(0, f["ease"], np.maximum(np.abs(x - f["zero"]) - f["half"], f["drive"] - z)))


def _blown(k, X, Z):
    """What lies on the paving, in metres; below zero where the wind has swept it or wheels have run, and the lower the barer."""
    x0, z0, x1, z1 = PAVED; rim = np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Z - z0, z1 - Z))
    lie = .50 * noise(k, "w", X / 6.5 + 50, Z / 3.1 + 50) + .27 * noise(k, "w2", X / 1.9 + 50, Z / 1.0 + 50) + .14 * noise(k, "w3", X / .55 + 50, Z / .42 + 50) + .38 * smooth(3.2, 0, rim) - .47
    for path in WHEELS:
        q = np.array(path, float); t = np.linspace(0, len(q) - 1, 90); c = np.stack([_spline(np.arange(len(q)), q[:, a], t / (len(q) - 1)) for a in (0, 1)], 1)
        a, b = c[:-1], c[1:] - c[:-1]; near = np.full(X.shape, np.inf)
        for u, v in zip(a, b):
            f = np.clip(((X - u[0]) * v[0] + (Z - u[1]) * v[1]) / (v @ v), 0, 1); near = np.minimum(near, np.hypot(X - u[0] - v[0] * f, Z - u[1] - v[1] * f))
        lie = lie - .30 * np.exp(-((near - .78) / .20) ** 2) - .05 * smooth(1.5, 1.0, near) + .07 * np.exp(-((near - 1.25) / .18) ** 2)
    return np.clip(lie, -1, .16)


# Resolve the thin snow film and paint markings on the same metre-scale field.
# The broad transition represents a mixture of compacted snow and exposed
# aggregate, not a second layer of geometry.
PARKING_FILM_STEP = (.36, 1.3, 6.0)


def parking_film(lie):
    """Snow coverage of a paved surface, including the thin compacted fringe."""
    return smooth(-.30, .075, lie)


def _upward(p):
    """Which way the yard faces at these points."""
    e = .2; x, z = p[:, 0], p[:, 2]
    n = np.stack([(grade(x - e, z) - grade(x + e, z)) / (2 * e), np.ones(len(p)), (grade(x, z - e) - grade(x, z + e)) / (2 * e)], 1)
    return n / np.linalg.norm(n, axis=1, keepdims=True)


def _kerb(k, a, b, wide, step):
    """An edge stone from a to b, as (x, z), that goes up and down with the yard."""
    a, b = np.array(a, float), np.array(b, float); long = np.linalg.norm(b - a); way = (b - a) / long; side = np.array([-way[1], way[0]]) * wide / 2
    line = a + np.linspace(0, long, max(2, int(np.ceil(long / step)) + 1))[:, None] * way; y = grade(line[:, 0], line[:, 1])
    corner = lambda s, up: np.stack([line[:, 0] + side[0] * s, y + up, line[:, 1] + side[1] * s], 1)
    k.grid(np.stack([corner(-1, -1.37), corner(-1, .13), corner(1, .13), corner(1, -1.37)]), "concrete", (.58, .58, .57), .3)


def _laid(k, x, z, y, surface, tint, wear=.35):
    """Ground that follows the yard over the lines `x` and `z`, under a film of snow that thins out towards the bare places: its edge is drawn by the shader, not cut."""
    X, Z = np.meshgrid(x, z[::-1]); R, C = X.shape; i = (np.arange(R - 1)[:, None] * C + np.arange(C - 1)).ravel(); p = np.stack([X, grade(X, Z) + y, Z], -1).reshape(-1, 3)
    k.add(p, np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)]), _upward(p), p[:, [0, 2]], surface, tint, wear, snow=parking_film(_blown(k, X, Z)).reshape(-1))


def _apron_axis(lo, hi, step, near_lo, near_hi, fine):
    """Keep broad ground sampling coarse; resolve the excavation locally."""
    coarse = np.linspace(lo, hi, int((hi - lo) / step) + 1)
    near = np.linspace(near_lo, near_hi,
                       int(np.ceil((near_hi - near_lo) / fine)) + 1)
    return np.concatenate([coarse[coarse < near_lo], near, coarse[coarse > near_hi]])


def _parking_apron(k):
    """Snow-covered ground around the paved yard, with a resolved garage cutout."""
    step = (1.1, 3.2, 9.0)[k.detail]
    fine = (.20, .22, .30)[k.detail]
    # The office is 30 m north (+Z) of the parking part. Refine both axes
    # around the entire drive/bay, including the recessed door at its start.
    drive = headquarters().drive
    x = _apron_axis(-95, 95, step, drive.wall - 2,
                    drive.turn + drive.radius + drive.half + 2, fine)
    z = _apron_axis(-75, 105, step, 30 + drive.end - 2,
                    30 + drive.bay[3] + 2, fine)
    X, Z = np.meshgrid(x, z[::-1])
    x0, z0, x1, z1 = PAVED
    out = np.maximum(np.maximum(x0 - X, X - x1), np.maximum(z0 - Z, Z - z1))
    rim = np.minimum(np.minimum(X + 95, 95 - X), np.minimum(105 - Z, Z + 75))
    h = grade(X, Z) - .08 + .17 * smooth(0, 6, out) * (.3 + noise(k, "plain", X / 9 + 50, Z / 9 + 50)) * (rim > step) - 4.2 * (rim < step * .6)
    # A sampled signed-distance cut can bridge a concave corner. The small
    # positive clearance covers half a local cell diagonal plus cut tolerance.
    # Do not use the coarse apron grid size here: that would eat the roadside.
    pit = drive.snow_distance(X, Z - 30)
    cut(k, np.stack([X, h, Z], -1), np.stack([X, h - .05, Z], -1),
        np.minimum(out + .2, pit - (.75 * fine + .03)))


def parking(k):
    """The paved yard, 62 by 44 metres with its middle at the origin, falling from the gate as `grade` says, on a low apron of snow that carries everything round it.

    It is scenery of its own: a game may lay its own snow on it. The gate is at +X, the office stands beyond +Z.
    """
    d = k.detail; (x0, z0, x1, z1), step = PAVED, PARKING_FILM_STEP[d]
    line = lambda a, b, size=step: np.linspace(a, b, max(1, int(round((b - a) / size))) + 1)
    for a, b, tint in ((z0, -9.5, SLAB), (-9.5, -1.5, LANE), (-1.5, z1, SLAB)):                # the way in from the gate is greyer
        _laid(k, line(x0, x1), line(a, b), 0, "concrete-paving", tint, .3)
    if d < 2:
        wide = (.014, .03)[d]                                                                     # joints between large slabs, and no painted bays
        for x in np.linspace(x0, x1, 9)[1:-1]:
            _laid(k, np.array([x - wide, x + wide]), line(z0, z1), .006, "concrete-paving", SEAM, .3)
        for z in (-17.2, -9.5, -1.5, 5.3, 12.1):
            _laid(k, line(x0, x1), np.array([z - wide, z + wide]), .007, "concrete-paving", SEAM, .3)
    for a, b in (((x0, z0 - .08), (x1, z0 - .08)), ((x0 - .15, z1 + .08), (16.15, z1 + .08)), ((20.2, z1 + .08), (x1 + .15, z1 + .08)), ((x0 - .08, z0), (x0 - .08, z1)), ((x1 + .08, z0), (x1 + .08, -9)), ((x1 + .08, -1), (x1 + .08, z1))):
        _kerb(k, a, b, .16, (1.0, 2.0, 4.0)[d])
    _parking_apron(k)
    if d < 2:                                                     # where the wind has laid more than a film; it rises out of the film, so that no edge shows
        step = (.34, .95)[d]; X, Z = np.meshgrid(line(x0, x1, step), line(z0, z1, step)[::-1]); lie = _blown(k, X, Z) - .03
        top = grade(X, Z) + .008 + .68 * np.maximum(lie, 0) ** 1.5; cut(k, np.stack([X, top, Z], -1), np.stack([X, top - .009, Z], -1), lie, round_=0)


PARTS = (
    Part("parking", "Paved car park on a snowy apron", "water", parking, dry=True, reads=(HEADQUARTERS,)),
    Defined("office"),
    Part("charger", "Charging post", "land", charger), Part("charger_hit", "Charging post, struck", "land", charger_hit), Part("charger_broken", "Charging post, broken off", "land", charger_broken),
    Part("fence", "Steel fence with spear tips, four metres", "land", fence), Part("gate", "Sliding gate, six metres", "land", gate),
    Part("hedge", "Laurel hedge under snow, four metres", "land", hedge), Part("yard_lamp", "Lamp of the car park", "land", yard_lamp), Part("snow_bank", "Ploughed snow, six metres", "land", snow_bank),
    Part("spruce", "Tall spruce under snow", "land", spruce), Part("spruce_small", "Young spruce under snow", "land", spruce_small), Part("spruce_broad", "Broad mature spruce under snow", "land", spruce_broad),
    Part("spruce_young_narrow", "Slender young spruce under snow", "land", spruce_young_narrow),
    Part("beech", "Old copper beech in winter", "land", beech), Part("beech_full", "Great copper beech that holds its leaves", "land", beech_full),
    Part("spruce_old", "Very tall old spruce under snow", "land", spruce_old),
)
