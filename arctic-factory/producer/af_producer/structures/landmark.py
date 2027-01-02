"""A head office in the far north with its car park: the paved yard, the building, chargers in three states, fence, gate, lamp and ploughed snow.

The office is an artistic reading of a real one, drawn from written proportions and never from measurements, and it bears no name, number or sign.
Its long front faces -Z to the car park, the white gable stands over the end at +X, and the street with the entrance lies at +Z.
The car park level is Y = 0. Plants are in landmark_green.py.
"""
import numpy as np
from .houses_snow import FLOWN, SNOW, cut, drifts, noise, pillow, smooth
from .kit import Part
from .shapes import _spline, block
from .landmark_green import beech, hedge, spruce, spruce_small, spruce_broad, spruce_young_narrow

BRICK, PLASTER, WHITE, FRAME = (.19, .195, .21), (.23, .235, .25), (.90, .905, .90), (.74, .75, .745)      # painted brick, the plastered foot, cladding, window frames
JOINT, ROOF, STEEL, GREY = (.62, .63, .64), (.20, .205, .215), (.70, .72, .73), (.44, .465, .49)
DARK, DAY, WARM, BLIND = (.050, .056, .064), (.075, .10, .13), (.50, .34, .20), (.69, .69, .66)
FOOT = 1.02                                                       # where the plaster of the lower wall ends and the brick begins
HALF, BACK, TERRACE, GABLE = 9.0, 8.0, 4.6, 10.0        # brick: half its length and depth, and its top; the white floor reaches out to GABLE
NEAR, FAR, EAVE, RIDGE, HANG = -1.0, 8.2, 7.5, 9.9, 3.7   # the white floor: from NEAR to FAR along z, its heights, and how low its gable hangs
MID = (NEAR + FAR) / 2
RUN = (FAR - NEAR) / 2
LOW = -1.4                                              # how deep everything stands in the ground


def _vertical_blinds(k, u, y, w, h, panes, z):
    """Neutral vertical interior louvers, set behind the aluminium mullions.
    
    Detailed slats are restricted to LOD0; distant windows use the matching tint.
    """
    for pane in range(panes):
        width = w / panes
        left = u - w / 2 + pane * width + .065
        span = width - .13
        count = max(1, int(round(span / .095)))
        pitch = span / count
        for i in range(count):
            x = left + (i + .5) * pitch
            tint = (.55, .57, .57) if (i + pane) % 3 == 0 else (.66, .68, .68)
            k.box((x, y + h / 2, z + .009), (pitch * .82, h - .13, .012), "moulded", tint, .15, skip="-z")


BAND_FRAME = (.86, .865, .855)
BAND_MULLION = .115


def _band_frame(k, u, y, w, h, panes, z):
    """Light aluminium profiles in front of the interior blinds.

    Retain the perimeter and divisions at all LODs, using flat profiles
    instead of extruded boxes at the two more distant levels.
    """
    left, right, top = u - w / 2, u + w / 2, y + h
    f = .075
    depth = .052 if k.detail == 0 else .009
    def profile(x0, y0, x1, y1):
        with k.using(snow=0.0):
            if k.detail == 0:
                k.box(((x0 + x1) / 2, (y0 + y1) / 2, z + depth / 2),
                      (x1 - x0, y1 - y0, depth), "moulded", BAND_FRAME, .02, skip="-z")
            else:
                k.panel((x0, y0, z + depth), (x1, y0, z + depth),
                        (x0, y1, z + depth), "moulded", BAND_FRAME, .02)
    profile(left, y, right, y + f)
    profile(left, top - f, right, top)
    profile(left, y + f, left + f, top - f)
    profile(right - f, y + f, right, top - f)
    for i in range(1, panes):
        x = left + i * w / panes
        profile(x - BAND_MULLION / 2, y + f, x + BAND_MULLION / 2, top - f)


def _window(k, u, y, w, h, panes=2, lit=0.0, blind=0, key="", deep=.14, sill=True, vertical_blinds=False):
    """Aluminium window in the frame of a wall (u to the right, y up, +z outwards) over a hole of the same size. `blind`: panes covered by a shutter."""
    u0, u1, v0, v1 = u - w / 2, u + w / 2, y, y + h; z = -deep
    behind = (.56, .58, .58) if vertical_blinds else tuple(a + (b - a) * lit for a, b in zip(DAY, WARM))
    if vertical_blinds:
        lit = 0.0
    if k.detail == 2:
        k.panel((u0, v0, .004), (u1, v0, .004), (u0, v1, .004), "glass", behind, lit)
        if vertical_blinds:
            _band_frame(k, u, y, w, h, panes, .004)
        return
    for a, b, c in (((u0, v0, 0), (u0, v0, z), (u0, v1, 0)), ((u1, v0, z), (u1, v0, 0), (u1, v1, z)), ((u0, v1, z), (u1, v1, z), (u0, v1, 0)), ((u0, v0, 0), (u1, v0, 0), (u0, v0, z))):
        k.panel(a, b, c, "moulded", FRAME, .1)
    k.panel((u0, v0, z), (u1, v0, z), (u0, v1, z), "glass", behind, lit)
    if vertical_blinds:
        _band_frame(k, u, y, w, h, panes, z)
        if k.detail == 0:
            _vertical_blinds(k, u, y, w, h, panes, z)
            if sill:
                k.box((u, v0 - .035, .05), (w + .16, .07, .24), "concrete", (.72, .72, .70), .2)
                pillow(k, (u, v0, .07), (w + .05, .15), k.rand(key + "s", .04, .09), key)
        return
    if k.detail:
        return
    f = .055; box = lambda a, b, c, d, out: k.box(((a + c) / 2, (b + d) / 2, z + out / 2), (c - a, d - b, out), "moulded", FRAME, .1, skip="-z")
    box(u0, v0, u1, v0 + f, .05); box(u0, v1 - f, u1, v1, .05); box(u0, v0 + f, u0 + f, v1 - f, .05); box(u1 - f, v0 + f, u1, v1 - f, .05)
    for i in range(1, panes):
        c = u0 + w * i / panes; box(c - .035, v0 + f, c + .035, v1 - f, .045)
    for i in range(panes):
        if blind >> i & 1:
            a = u0 + w * i / panes; k.box((a + w / panes / 2, (v0 + v1) / 2, z + .035), (w / panes - .06, h - .1, .05), "moulded", BLIND, .25, skip="-z")
    if sill:
        k.box((u, v0 - .035, .05), (w + .16, .07, .24), "concrete", (.72, .72, .70), .2); pillow(k, (u, v0, .07), (w + .05, .15), k.rand(key + "s", .04, .09), key)


def _strips(k, lines, z=.003, wide=.012, tint=JOINT):
    """Joints between cladding panels: thin dark lines from (u0, v0) to (u1, v1), upright or level."""
    for u0, v0, u1, v1 in lines:
        a, b = (wide / 2, 0) if u0 == u1 else (0, wide / 2); k.panel((u0 - a, v0 - b, z), (u1 + a, v0 - b, z), (u0 - a, v1 + b, z), "moulded", tint, .1)


# Preserve the irregular, staggered arrangement of the reference cladding.
GABLE_VERTICAL = ((.173, 0, None), (.35, 0, None), (.525, .239, None),
                  (.785, 0, .239), (.955, .239, .474), (.695, .474, None),
                  (.865, .71, None))
GABLE_HORIZONTAL = ((0, .173, .287), (.173, .35, .606), (.35, 1, .239),
                    (.35, .525, .839), (.525, 1, .474), (.695, 1, .71))
GABLE_JOINT_WIDTH = (.016, .021, .028)
GABLE_JOINT_TINT = (.51, .53, .55)


def _gable_joint_polygons(detail):
    """Clip the narrow joint polygons to the actual gable outline.

    The same normalized layout survives every LOD. A slightly wider line
    at distance compensates for subpixel loss, without adding mesh relief
    or changing the white wall envelope.
    """
    def u(q):
        return (q - .5) * 2 * RUN

    def v(q):
        return HANG + q * (RIDGE - HANG)

    def roof(x):
        return RIDGE - (RIDGE - EAVE) * abs(x) / RUN

    def clip(poly, distance):
        result = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            da, db = distance(a), distance(b)
            if da >= 0:
                result.append(a)
            if (da < 0 < db) or (db < 0 < da):
                t = da / (da - db)
                result.append(tuple(a[j] + t * (b[j] - a[j]) for j in range(2)))
        return result

    half = GABLE_JOINT_WIDTH[detail] / 2
    lines = [(u(q), v(a), u(q), roof(u(q)) if b is None else v(b))
             for q, a, b in GABLE_VERTICAL]
    lines += [(u(a), v(q), u(b), v(q)) for a, b, q in GABLE_HORIZONTAL]
    slope = (RIDGE - EAVE) / RUN
    boundaries = (lambda a: a[0] + RUN, lambda a: RUN - a[0],
                  lambda a: a[1] - HANG,
                  lambda a: RIDGE - slope * a[0] - a[1],
                  lambda a: RIDGE + slope * a[0] - a[1])
    for x0, y0, x1, y1 in lines:
        if y1 < y0:  # A nominal joint starts above the sloping roof.
            continue
        dx, dy = (half, 0) if x0 == x1 else (0, half)
        poly = [(x0 - dx, y0 - dy), (x1 + dx, y0 - dy),
                (x1 + dx, y1 + dy), (x0 - dx, y1 + dy)]
        for boundary in boundaries:
            if len(poly) < 3:
                break
            poly = clip(poly, boundary)
        if len(poly) >= 3:
            yield [(x, y, .004) for x, y in poly]


def _gable(k):
    """The white end with staggered rectangular cladding joints."""
    k.poly([(-RUN, HANG, 0), (RUN, HANG, 0), (RUN, EAVE, 0),
            (0, RIDGE, 0), (-RUN, EAVE, 0)], "facade-coating", WHITE, .12)
    for polygon in _gable_joint_polygons(k.detail):
        k.poly(polygon, "moulded", GABLE_JOINT_TINT, .1)


SOLAR_COLUMNS, SOLAR_ROWS = 17, 3
SOLAR_MODULE_LENGTH = 1.68


def _solar_modules(k, long, way):
    """Framed photovoltaic modules in the local roof plane.

    Retain the module grid at intermediate distance using flat geometry.
    Only the coarsest level collapses the array into one continuous sheet.
    """
    n, rows = SOLAR_COLUMNS, SOLAR_ROWS
    w, h = (long - .5) / n, SOLAR_MODULE_LENGTH
    x0, z0 = -long / 2 + .25, .12
    if k.detail == 2:
        with k.using(snow=.10):
            k.panel((x0, .075, z0 + rows * h), (x0 + n * w, .075, z0 + rows * h),
                    (x0, .075, z0), "solar", (1, 1, 1), .1)
        return
    if k.detail == 1:
        # A single backing sheet supplies the dark grid without extruded frames.
        k.panel((x0, .073, z0 + rows * h), (x0 + n * w, .073, z0 + rows * h),
                (x0, .073, z0), "painted-steel", DARK, .08)
    for r in range(rows):
        for i in range(n):
            x, z = x0 + w * i, z0 + h * r
            if k.detail == 0:
                k.box((x + w / 2, .095, z + h / 2), (w - .018, .035, h - .018),
                      "painted-steel", DARK, .08, skip="-y")
            # Leave a narrow frame on every side of the photovoltaic glass.
            inset = .027 if k.detail == 0 else .024
            y = .114 if k.detail == 0 else .079
            tone = k.rand(f"cell{way}{r}{i}", .85, 1.15)
            with k.using(snow=.08):
                k.panel((x + inset, y, z + h - inset),
                        (x + w - inset, y, z + h - inset),
                        (x + inset, y, z + inset),
                        "solar", (tone, tone, tone), .1)


def _solar(k):
    """Modules in rows over both slopes, dark frames between them, and the roof edge round them."""
    slope = np.hypot(RUN, RIDGE - EAVE); pitch = np.degrees(np.arctan2(RIDGE - EAVE, RUN)); x0, x1 = -HALF - .12, GABLE + .1
    for way in (1, -1):
        # A frame that lies in the slope: x along the ridge, z down the slope, y out of it.
        with k.at(((x0 + x1) / 2, RIDGE, MID), yaw=0 if way > 0 else 180), k.at(pitch=pitch):
            long = x1 - x0; lower = slope + .22
            k.box((0, -.02, lower / 2), (long, .16, lower), "painted-steel", ROOF, .1)
            if k.detail < 2:
                k.box((0, .02, lower + .05), (long, .14, .12), "painted-steel", DARK, .1)       # gutter
            _solar_modules(k, long, way)
            # The reference roof is almost entirely photovoltaic glass. In the Arctic adaptation,
            # keep the module field legible: residual snow collects near eaves and ridge only.
            m = ((84, 26), (26, 9), (9, 4))[k.detail]; X, Z = np.meshgrid(np.linspace(-long / 2, long / 2, m[0]), np.linspace(lower + .1, 0, m[1]))
            big, mid = noise(k, f"roof{way}", X / 3.3 + 50, Z / 2.6 + 50), noise(k, f"roofs{way}", X / .8 + 50, Z / .7 + 50)
            line = .87 + .08 * (big - .5) * 2; much = np.maximum(smooth(line - .035, line + .07, Z / lower), smooth(.055 + .035 * mid, .015, Z / lower)) * (.06 + .10 * big + .045 * mid)
            edge = np.minimum(np.minimum(X + long / 2, long / 2 - X), np.minimum(Z + 9, lower + .1 - Z)); much = much * np.sqrt(np.clip(edge / .25, 0, 1)) - .03
            base = np.stack([X, 0 * X + .07, Z], -1); cut(k, base + np.stack([0 * X, much + .03, 0 * X], -1), base, much)
            k.icicles((-long / 2, .0, lower + .1), (long / 2, .0, lower + .1), .55, f"ice{way}", .12, .5)
    k.cylinder((x0, RIDGE + .03, MID), (x1, RIDGE + .03, MID), .09, "painted-steel", ROOF, .1, (8, 5, 3)[k.detail])


def _roof_trim(k):
    """Dark flashing and rainwater goods seen in the office reference elevations.

    Keep the gable face blank, and keep the street-side downpipe beyond the
    window bands and arches. These are decorative, not structural geometry.
    """
    d = k.detail
    x0, x1 = -HALF - .10, GABLE + .08
    # Narrow horizontal fascia below the sloping roof and its existing gutter.
    for z, sign in ((NEAR, -1), (FAR, 1)):
        k.box(((x0 + x1) / 2, EAVE - .035, z + sign * .035),
              (x1 - x0, .13, .11), "painted-steel", DARK, .08)
    # The projecting gable has thin dark verge flashing along both slopes.
    for z in (NEAR, FAR):
        k.beam((GABLE + .035, EAVE + .025, z),
               (GABLE + .035, RIDGE + .025, MID),
               .075, .12, "painted-steel", DARK, .08, up=(1, 0, 0))
    if d == 2:
        return
    # Street-side downpipe: offset around the cladding at the storey break.
    x = HALF - .32
    z_top, z_low = FAR + .10, BACK + .11
    path = [(x, EAVE + .035, FAR + .22),
            (x, EAVE - .24, z_top),
            (x, TERRACE + .08, z_top),
            (x, TERRACE - .20, z_low),
            (x, .10, z_low)]
    k.pipe(path, .048, "moulded", DARK, .10, (10, 5)[d])
    if d == 0:
        for y, z, wall in ((6.9, z_top, FAR), (5.0, z_top, FAR),
                           (3.8, z_low, BACK), (1.7, z_low, BACK)):
            # Discrete brackets and pipe collars rather than a painted line.
            k.box((x, y, (z + wall) / 2), (.075, .055, z - wall + .018),
                  "painted-steel", DARK, .1)
            k.cylinder((x, y - .018, z), (x, y + .018, z),
                       .058, "painted-steel", DARK, .1, 10)


ROUND_WINDOWS = ((3.3, 2.0, .8), (6.9, 2.0, .8))
ROUND_TRIM = .11
ROUND_DEPTH = .22
ROUND_FRAME = (.82, .825, .815)


def _round_window(k, u, y, r):
    """Circular opening, light annular frame and one horizontal centre bar.

    The reference's lower semicircle is partly hidden by landscaping.
    The circle and its central bar remain recognizable at every LOD.
    """
    d = k.detail; n = (48, 24, 16)[d]; outer = r + ROUND_TRIM
    theta = np.arange(n) * (2 * np.pi / n)
    cs, sn = np.cos(theta), np.sin(theta)

    def ring(radius, z):
        return np.stack([u + radius * cs, y + radius * sn,
                         np.full(n, z)], axis=1)

    depth = ROUND_DEPTH if d < 2 else -.004
    glass_z = -depth
    if d < 2:
        # Fill the four corners of the square wall cutout, leaving a round
        # aperture. Sampling includes all four exact square corners.
        square = ring(outer / np.maximum(np.abs(cs), np.abs(sn)), 0)
        k.grid(np.stack([square, ring(outer, 0)]), "brick", BRICK, .2, close=True)
        k.grid(np.stack([ring(outer, 0), ring(outer, glass_z)]),
               "brick", BRICK, .2, close=True)
    tint = tuple(a + (b - a) * .08 for a, b in zip(DAY, WARM))
    k.poly(ring(r, glass_z).tolist(), "glass", tint, .08)
    z = glass_z + (.035 if d < 2 else .009)
    if d < 2:
        k.grid(np.stack([ring(outer, glass_z), ring(r + .065, glass_z)]),
               "moulded", DARK, .02, close=True)
    with k.using(snow=0.0):
        if d == 0:
            k.grid(np.stack([ring(r + .065, z - .012), ring(r + .065, z),
                             ring(r, z), ring(r, glass_z)]),
                   "moulded", ROUND_FRAME, .02, close=True)
        else:
            k.grid(np.stack([ring(r + .065, z), ring(r, z)]),
                   "moulded", ROUND_FRAME, .02, close=True)
        # One horizontal transom only; no vertical mullion or straight sill.
        half_h = .045
        half_w = np.sqrt(r * r - half_h * half_h)
        if d == 0:
            k.box((u, y, z), (2 * half_w, 2 * half_h, .045),
                  "moulded", ROUND_FRAME, .02, skip="-z")
        else:
            k.panel((u - half_w, y - half_h, z + .004),
                    (u + half_w, y - half_h, z + .004),
                    (u - half_w, y + half_h, z + .004),
                    "moulded", ROUND_FRAME, .02)


def _stairs(k, x, z, top, wide=1.15):
    """Open steel flight that runs down from the terrace towards -X."""
    n = 24; rise, run = top / n, .245
    for s in (-wide / 2, wide / 2):
        k.beam((x, top - .2, z + s), (x - n * run, -.25, z + s), .06, .26, "painted-steel", GREY, .25)
    for i in range(0, n, (1, 3, 8)[k.detail]):
        c = (x - run * (i + .5), top - rise * (i + 1), z); k.box(c, (run + .03, .045, wide), "metal", STEEL, .3)
        if k.detail == 0:
            pillow(k, (c[0], c[1] + .022, z + k.rand(i, -.2, .2)), (run * .9, wide * k.rand((i, "w"), .45, .8)), k.rand((i, "h"), .03, .09), f"step{i}")
    if k.detail < 2:
        for s in (-wide / 2, wide / 2):
            for b in range((5, 2)[k.detail]):
                h = 1.05 * (b + 1) / (5, 2)[k.detail]; k.pipe([(x, top + h, z + s), (x - n * run, h, z + s)], .019, "metal", STEEL, .2, (6, 3)[k.detail], caps=False)
            for i in range(0, n + 1, (6, 12)[k.detail]):
                k.pipe([(x - run * i, top - rise * i - .1, z + s), (x - run * i, top - rise * i + 1.05, z + s)], .024, "metal", STEEL, .2, (6, 3)[k.detail], caps=False)


FLOOR, HEAD, CELLAR = -1.65, .72, -3.0                     # the cellar: its floor at the garage, the top of its door, and how deep the walls of the office go
GARAGE_U0, GARAGE_U1 = 4.25, 7.55
GARAGE_DEPTH = .14  # estimated decorative reveal, not a surveyed dimension
GARAGE_TINT = (.66, .68, .69)
GARAGE_OPENING = ((GARAGE_U0 + GARAGE_U1) / 2, FLOOR, GARAGE_U1 - GARAGE_U0, HEAD - FLOOR)
LANE = dict(z=-5.95, half=1.95, x=13.2, r=4.95, end=-11.0)   # the drive: its middle and half its width at the door, where it starts to turn, how wide, and where it meets the yard
BAY = (HALF, -4.0, 12.6, -.5)                                 # what is dug out under the canopy, as x0, z0, x1, z1
TURN = LANE["x"] - HALF; LONG = TURN + LANE["r"] * np.pi / 2


def lane(s, w=0.0):
    """Places (x, z) on the drive: `s` metres from the door and `w` metres to its outer side. Straight out, then a quarter turn to the yard."""
    s, w = np.broadcast_arrays(np.asarray(s, float), w); a = np.clip((s - TURN) / LANE["r"], 0, np.pi / 2); r = LANE["r"] + w
    return np.where(s < TURN, HALF + s, LANE["x"] + r * np.sin(a)), np.where(s < TURN, LANE["z"] + w, LANE["z"] - LANE["r"] + r * np.cos(a)) - np.maximum(s - LONG, 0)


def lane_height(s):
    """Level at the door, then up to the yard."""
    return FLOOR * (1 - smooth(3.4, LONG, s))


def dug(x, z):
    """How far a place lies outside all that is dug out for the garage; below zero in it."""
    cz = LANE["z"] - LANE["r"]; straight = np.maximum(np.abs(z - LANE["z"]) - LANE["half"], np.maximum(HALF - x, x - LANE["x"])); bend = np.maximum(np.abs(np.hypot(x - LANE["x"], z - cz) - LANE["r"]) - LANE["half"], np.maximum(LANE["x"] - x, LANE["end"] - z))
    return np.minimum(np.minimum(straight, bend), np.maximum(np.maximum(BAY[0] - x, x - BAY[2]), np.maximum(BAY[1] - z, z - BAY[3])))


def garage_snow_distance(x, z):
    """Visual snow exclusion for the excavation, including behind the recessed door.

    Keep the gameplay drive and the original excavation definition unchanged.
    The extra half metre behind the facade is an invisible mesh keep-out,
    not an extension of the garage or a change to the driveway.
    """
    approach = np.maximum(np.abs(z - LANE["z"]) - LANE["half"],
                          np.maximum(HALF - .5 - x, x - HALF))
    return np.minimum(dug(x, z), approach)


def _garage_door(k):
    """Closed sectional door in a masonry aperture, in local facade coordinates."""
    d = k.detail
    u0, u1 = GARAGE_U0, GARAGE_U1
    z = -GARAGE_DEPTH if d < 2 else .03
    with k.using(snow=0.0):
        if d < 2:
            for a, b, c in (((u0, FLOOR, 0), (u0, FLOOR, z), (u0, HEAD, 0)),
                            ((u1, FLOOR, z), (u1, FLOOR, 0), (u1, HEAD, z)),
                            ((u0, HEAD, z), (u1, HEAD, z), (u0, HEAD, 0)),
                            ((u0, FLOOR, 0), (u1, FLOOR, 0), (u0, FLOOR, z))):
                k.panel(a, b, c, "moulded", PLASTER, .1)
        k.panel((u0, FLOOR, z), (u1, FLOOR, z), (u0, HEAD, z),
                "painted-steel", GARAGE_TINT, .1)
        if d < 2:
            for i in range(1, (11, 4)[d]):
                k.box(((u0 + u1) / 2, FLOOR + (HEAD - FLOOR) * i / (11, 4)[d], z + .005),
                      (u1 - u0, .022, .02), "painted-steel", (.40, .42, .44), .2, skip="-z")
            k.box(((u0 + u1) / 2, HEAD + .05, .05), (u1 - u0 + .2, .1, .1),
                  "moulded", DARK, .1)


def _garage(k):
    """The garage lies in the cellar: a ribbed door at the foot of a sunken drive, low dark walls, and a flat canopy beside it."""
    d = k.detail; wall, top = (.10, .105, .115), .10
    with k.at((HALF, 0, 0), yaw=90):                                     # u is -z
        _garage_door(k)
    x0, z1, x1, z2 = BAY; half = LANE["half"]; s = np.concatenate([np.linspace(0, TURN, (6, 3, 2)[d]), np.linspace(TURN, LONG, (30, 10, 5)[d])[1:], [LONG + .3]])
    strip = lambda lo, hi, y, n=2: np.stack([np.stack([*lane(s, w), 0 * s + y], -1)[:, [0, 2, 1]] for w in np.linspace(hi, lo, n)])
    k.grid(strip(-half, half, lane_height(s) + .012), "concrete", (.95, .95, .93), .35, crease=80)
    k.panel((x0, FLOOR + .012, z2), (x1, FLOOR + .012, z2), (x0, FLOOR + .012, z1), "concrete", (.95, .95, .93), .35)
    def curb(s, w, way):                                          # a low wall along the drive, under snow
        line = lambda o, y: np.stack([lane(s, w + o)[0], 0 * s + y, lane(s, w + o)[1]], -1)
        k.grid(np.stack([line(o, y) for o, y in ((.24 * max(way, 0), CELLAR), (.24 * max(way, 0), top), (.24 * min(way, 0), top), (.24 * min(way, 0), CELLAR))]), "moulded", wall, .2)
        k.panel(line(.24, CELLAR)[-1], line(0, CELLAR)[-1], line(.24, top)[-1], "moulded", wall, .2) if way > 0 else k.panel(line(0, CELLAR)[-1], line(-.24, CELLAR)[-1], line(0, top)[-1], "moulded", wall, .2)
        if d < 2:
            o = np.linspace(-.02, .26, (7, 4)[d]) * way; h = (np.clip(1 - ((np.linspace(-1, 1, len(o)))) ** 2, 0, 1) ** .5)[:, None] * np.clip(np.minimum(s - s[0], s[-1] - s) / .15, 0, 1) * .11 * (.7 + .6 * noise(k, f"curb{way}", s / .5 + 50, 0 * s + 50)); order = slice(None, None, -way)
            g = np.stack([line(v, top) for v in o]); g[..., 1] += h - .004; k.grid(g[order], SNOW, FLOWN, .1, crease=180)
    fine = np.linspace(0, LONG, (44, 14, 7)[d]); curb(fine, -half, -1); curb(fine[fine > x1 - x0 - .2], half, 1)
    for c, size in (((x1 + .12, 0, (z1 + z2) / 2), (.24, 0, z2 - z1)), (((x0 + x1) / 2, 0, z2 + .12), (x1 - x0 + .24, 0, .24))):
        k.box((c[0], (top + CELLAR) / 2, c[2]), (size[0], top - CELLAR, size[2]), "moulded", wall, .2)
    # The canopy covers the corner beside the door.
    k.box(((x0 + x1) / 2 + .1, HEAD + .19, (z1 + z2) / 2 + .12), (x1 - x0 + .3, .16, z2 - z1 + .35), "concrete", (.62, .63, .64), .25); pillow(k, ((x0 + x1) / 2 + .1, HEAD + .27, (z1 + z2) / 2 + .12), (x1 - x0 + .2, z2 - z1 + .25), .26, "canopy")
    if d == 0:
        k.icicles((x0, HEAD + .1, z1 - .05), (x1 + .2, HEAD + .1, z1 - .05), .4, "gar"); k.box((x1 - .05, (HEAD + FLOOR) / 2, z1 + .1), (.1, HEAD - FLOOR, .1), "painted-steel", DARK, .2)
    if d < 2:                                                     # two wheel tracks in the snow that has blown in
        S, W = np.meshgrid(np.linspace(.1, LONG, (74, 18)[d]), np.linspace(half, -half, (24, 7)[d])); X, Z = lane(S, W); base = np.interp(S, s, lane_height(s) + .012); t = np.abs(np.abs(W) - .85)
        lie = .05 + .09 * noise(k, "ramp", X / 1.3 + 50, Z / 1.1 + 50) + .12 * smooth(1.2, 1.9, np.abs(W)) - .16 * smooth(.42, .12, t) - .12 * smooth(3.6, 0, S) - .05 * smooth(LONG - 1.5, LONG, S)
        cut(k, np.stack([X, base + lie + .004, Z], -1), np.stack([X, base, Z], -1), lie)


CELLAR_WINDOWS = tuple((u, .2, 2.05, .56) for u in (-2.9, .9, 4.7))


# Paved landing outside the street-facing glass entrance and its return.
# Coordinates are local to the office, estimated from the reference photos.
ENTRANCE_PAVING = ((-3.7, 13.0, 1.0, 15.6), (1.0, 8.35, 3.2, 15.6))
PAVING_TOP = .065
PAVING_TINT = (.70, .71, .69)
PAVING_JOINT = (.46, .47, .46)


def entrance_paving_drift_limit(x, z):
    """Keep drifting snow below the cleared paving, blending at its edges."""
    cap = np.full(np.broadcast(x, z).shape, np.inf)
    for x0, z0, x1, z1 in ENTRANCE_PAVING:
        distance = np.maximum(np.maximum(x0 - x, x - x1),
                              np.maximum(z0 - z, z - z1))
        cap = np.minimum(cap, np.where(distance >= 1.7, np.inf,
                         .025 + .65 * smooth(.65, 1.7, distance)))
    # The blending apron must not affect the main building footprint.
    return np.where((np.abs(x) <= HALF) & (z <= BACK), np.inf, cap)


def _entrance_paving(k):
    """Low-profile concrete paving and restrained close-up joint detail."""
    with k.using(snow=0.0):
        for x0, z0, x1, z1 in ENTRANCE_PAVING:
            k.box(((x0 + x1) / 2, PAVING_TOP / 2, (z0 + z1) / 2),
                  (x1 - x0, PAVING_TOP, z1 - z0), "concrete", PAVING_TINT, .1,
                  skip="-y")
            if k.detail == 0:
                # The narrow paving joints remain on the landing, not on the
                # surrounding snow or the building footprint.
                y = PAVING_TOP + .002
                for x in np.arange(x0 + .6, x1 - .04, .6):
                    k.panel((x - .004, y, z1), (x + .004, y, z1),
                            (x - .004, y, z0), "concrete", PAVING_JOINT, .1)
                for z in np.arange(z0 + .6, z1 - .04, .6):
                    k.panel((x0, y, z + .004), (x1, y, z + .004),
                            (x0, y, z - .004), "concrete", PAVING_JOINT, .1)


def office_drift_limit(x, z):
    """Keep the low parking-side windows visible above a thin layer of snow.

    Local coordinates: the parking facade faces -Z and window u is -X.
    The limit is deliberately wider than the openings to preserve clearance
    after sampling the drift grid; blend back into the natural snow bank.
    """
    cap = np.full(np.broadcast(x, z).shape, np.inf)
    for u, y, w, _ in CELLAR_WINDOWS:
        distance = np.maximum(np.abs(x + u) - w / 2 - 1.15,
                              np.maximum(-BACK - 1.75 - z, z + BACK - .8))
        local = np.where(distance >= 1.0, np.inf,
                         (y - .12) + .95 * smooth(0, 1.0, distance))
        cap = np.minimum(cap, local)
    return np.minimum(cap, entrance_paving_drift_limit(x, z))


# Street-facing entrance extension: a closed blue-grey exterior blind.
# Dimensions are visual estimates from the April 2026 close-up.
ENTRANCE_SHUTTER = (-3.0, .80, 1.65, 1.45)
SHUTTER_TINT = (.24, .33, .39)
SHUTTER_GUIDE = (.48, .50, .51)
SHUTTER_HEAD = (.76, .77, .75)


def _entrance_shutter(k, u, y, w, h):
    """Closed exterior shutter, guide rails and light head casing.

    Keep the dark rectangular field and light top edge recognizable at
    every LOD. Detailed horizontal slat joints are close-up only.
    """
    left, right, top = u - w / 2, u + w / 2, y + h
    z = -.075 if k.detail < 2 else .004
    if k.detail < 2:
        for a, b, c in (((left, y, 0), (left, y, z), (left, top, 0)),
                        ((right, y, z), (right, y, 0), (right, top, z)),
                        ((left, top, z), (right, top, z), (left, top, 0)),
                        ((left, y, 0), (right, y, 0), (left, y, z))):
            k.panel(a, b, c, "moulded", SHUTTER_GUIDE, .06)
    with k.using(snow=0.0):
        k.panel((left, y, z), (right, y, z), (left, top, z),
                "moulded", SHUTTER_TINT, .035)
        for x in (left + .025, right - .025):
            k.box((x, y + h / 2, z + .018), (.05, h, .036),
                  "moulded", SHUTTER_GUIDE, .04, skip="-z")
        # Pale horizontal casing at the top of the shutter opening.
        k.box((u, top + .045, .045), (w + .09, .09, .13),
              "moulded", SHUTTER_HEAD, .035, skip="-z")
        if k.detail == 0:
            count = int(h / .065)
            for i in range(1, count):
                v = y + h * i / count
                k.panel((left + .05, v - .003, z + .002),
                        (right - .05, v - .003, z + .002),
                        (left + .05, v + .003, z + .002),
                        "moulded", tuple(c * .86 for c in SHUTTER_TINT), .035)


def _entrance_street_wall(k, width, top, tint):
    u, y, w, h = ENTRANCE_SHUTTER
    half = width / 2
    # The long black wall has exactly one opening: the closed shutter.
    # The glazed entrance is on the perpendicular return, not this wall.
    holes = [(half + u - w / 2, y - CELLAR,
              half + u + w / 2, y + h - CELLAR)]
    k.panel((-half, CELLAR, 0), (half, CELLAR, 0), (-half, top, 0),
            "facade-coating", tint, .1, holes if k.detail < 2 else [])
    _entrance_shutter(k, u, y, w, h)


def office(k):
    """Two storeys: dark brick below with a terrace on top, and a white house under solar modules that juts out over it."""
    d = k.detail
    side = {"F": ((0, 0, -BACK), 180), "B": ((0, 0, BACK), 0), "R": ((HALF, 0, 0), 90), "L": ((-HALF, 0, 0), -90)}     # u is -x, x, -z and z
    hole = lambda half, u, y, w, h: (half + u - w / 2, y - CELLAR, half + u + w / 2, y + h - CELLAR)
    def brick(name, half, windows=(), circles=(), doors=()):
        # LOD0/1 use true openings. Circular windows restore the square corners.
        circle_bounds = [(u, y - r - ROUND_TRIM, 2 * (r + ROUND_TRIM), 2 * (r + ROUND_TRIM))
                         for u, y, r in circles]
        holes = [hole(half, *x[:4]) for x in (*windows, *circle_bounds, *doors)] if d < 2 else []
        foot = FOOT - CELLAR; k.panel((-half, CELLAR, 0), (half, CELLAR, 0), (-half, FOOT, 0), "moulded", PLASTER, .16, [h for h in holes if h[3] < foot])
        k.panel((-half, FOOT, 0), (half, FOOT, 0), (-half, TERRACE, 0), "brick", BRICK, .2, [(a, b - foot, c, e - foot) for a, b, c, e in holes if e > foot])
        if d == 2:
            return
        k.box((0, FOOT, .02), (2 * half, .05, .045), "moulded", PLASTER, .16, skip="-z")           # the ledge where the plaster ends
        # Courses that stand out of the wall: one under the terrace, and bricks on end over each window.
        k.box((0, TERRACE - .28, .016), (2 * half, .11, .036), "brick", BRICK, .2, skip="-z")
        for u, y, w, h in (x[:4] for x in windows if x[1] > FOOT):
            k.box((u, y + h + .115, .010), (w + .24, .22, .024), "brick", tuple(t * .96 for t in BRICK), .2, along="y", skip="-z")
        # Blown snow that clings to the foot, in tongues, and a broken line of it on the ledge.
        n = (int(half * 14), int(half * 4))[d]; U, Y = np.meshgrid(np.linspace(-half, half, n), np.linspace(-.15, 1.0, (20, 8)[d])); far = lambda a, b, e: noise(k, f"{name}{e}", U / a + 50, Y / b + 50)
        hold = .10 + .75 * far(1.9, 9, "tongue") ** 1.6 + .34 * (far(.34, .5, "tear") - .5) + .10 * (far(.10, .12, "crumb") - .5) - Y
        for u, y, w, h in (x[:4] for x in windows if x[1] < FOOT):
            hold = np.minimum(hold, 3 * np.maximum(np.abs(U - u) - w / 2 - .05, np.maximum(y - .04 - Y, Y - y - h - .04)))
        # A sunken door has no exposed plinth across its width. Clear the
        # whole vertical snow strip plus a sampling margin at coarse LOD.
        for u, _, w, _ in doors:
            hold = np.minimum(hold, 3 * (np.abs(U - u) - w / 2 - .25))
        cut(k, np.stack([U, Y, .010 + .05 * np.clip(hold, 0, .5) ** .7], -1), np.stack([U, Y, 0 * U - .004], -1), hold)
    front = [(-6.7, 2.3, 1.75, 1.35), (-2.9, 2.3, 1.75, 1.35), (.9, 2.3, 1.75, 1.35), (4.7, 2.3, 1.75, 1.35)]; cellar = CELLAR_WINDOWS
    with k.at(*side["F"]):
        brick("F", HALF, (*front, *cellar))
        for i, (u, y, w, h) in enumerate(front):
            _window(k, u, y, w, h, 2, .3 if i == 1 else 0, (1, 1, 2, 1)[i], f"f{i}")
        for i, (u, y, w, h) in enumerate(cellar):
            _window(k, u, y, w, h, 2, .3 if i == 1 else 0, 0, f"c{i}")
    with k.at(*side["R"]):
        slit = (1.1, 2.15, 1.9, .55); brick("R", BACK, [slit], doors=[GARAGE_OPENING]); _window(k, *slit, 1, .3, 0, "slit")
        if d < 2:
            for u, top in ((-7.1, 3.6), (-4.0, 3.6), (7.8, 4.4)):                                        # rain pipes
                k.pipe([(u, CELLAR, .09), (u, top, .09)], .055, "moulded", DARK, .2, (8, 4)[d])
            for u, top in ((-3.55, 1.25), (-3.2, 2.45), (-2.85, 2.45), (-2.5, 1.3)):                # air pipes of the cellar
                k.cylinder((u, CELLAR, .28), (u, top, .28), .145, "painted-steel", GREY, .2, (14, 6)[d]); pillow(k, (u, top, .28), (.25, .25), .12, f"air{u}")
    _garage(k)
    with k.at(*side["B"]):
        brick("B", HALF, circles=ROUND_WINDOWS)
        for window in ROUND_WINDOWS:
            _round_window(k, *window)
    with k.at(*side["L"]):
        brick("L", BACK, [(3.0, 2.3, 1.6, 1.3)]); _window(k, 3.0, 2.3, 1.6, 1.3, 2, 0, 1, "left")

    # ---- terrace ----
    k.panel((-HALF, TERRACE, NEAR), (HALF, TERRACE, NEAR), (-HALF, TERRACE, -BACK), "concrete", (.7, .7, .7), .2)
    for c, s in (((0, TERRACE + .06, -BACK), (2 * HALF + .16, .16, .24)), ((HALF, TERRACE + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK)), ((-HALF, TERRACE + .06, (NEAR - BACK) / 2), (.24, .16, NEAR + BACK))):
        k.box(c, s, "painted-steel", (.36, .38, .40), .1)
    if d < 2:
        path = [(HALF, TERRACE + .14, NEAR - .1), (HALF, TERRACE + .14, -BACK), (-HALF, TERRACE + .14, -BACK)]
        k.rail(path, 1.1, 1.75, "metal", STEEL, .15, 6, .02)
        X, Z = np.meshgrid(np.linspace(-HALF + .1, HALF - .1, (60, 14)[d]), np.linspace(NEAR, -BACK + .1, (22, 5)[d]))
        lie = .10 + .30 * noise(k, "ter", X / 2.6 + 50, Z / 2.1 + 50) + .05 * noise(k, "ter2", X / .5 + 50, Z / .5 + 50) + .35 * smooth(NEAR - 1.6, NEAR, Z)
        dug_out = np.hypot(np.maximum(np.maximum(-6.0 - X, X - 3.1), 0), np.maximum(np.maximum(-7.2 - Z, Z + 2.6), 0)); lie = .025 + .01 * noise(k, "swept", X / .4 + 50, Z / .4 + 50) + (lie + .22 * np.exp(-((dug_out - .75) / .35) ** 2)) * smooth(.05, .7, dug_out)      # shovelled where somebody cooks, with what came off it round the edge
        k.grid(np.stack([X, TERRACE + lie, Z], -1), SNOW, FLOWN, .1, crease=80)
        k.icicles((-HALF, TERRACE - .02, -BACK - .12), (HALF, TERRACE - .02, -BACK - .12), .42, "eave", .12, .55)
        x, z = TABLE
        for i in range(5):                                               # a work table of planks, in use
            k.box((x, TERRACE + .75, z - .4 + .2 * i), (2.2, .06, .192), "timber", (.50, .38, .27), .4, along="x")
        for i in (-.95, .95):
            k.box((x + i, TERRACE + .68, z), (.06, .08, .86), "timber", (.42, .32, .23), .5, along="z")
            for j in (-.4, .4):
                k.box((x + i, TERRACE + .36, z + j), (.07, .72, .07), "timber", (.42, .32, .23), .5, along="y")
        x, z = CRATES
        for layer in range(2):                                           # two crates; the upper one is open and holds ice
            low = TERRACE + .02 + .38 * layer; k.box((x, low + .02, z), (.78, .03, .58), "timber", (.55, .44, .32), .4, along="x")
            for i in range(3):
                for s in (-1, 1):
                    k.box((x, low + .07 + .115 * i, z + s * .29), (.80, .10, .018), "timber", (.60, .47, .33), .4, along="x"); k.box((x + s * .39, low + .07 + .115 * i, z), (.018, .10, .56), "timber", (.60, .47, .33), .4, along="z")
        k.bank([(x - .3, TERRACE + .60, z), (x + .3, TERRACE + .60, z)], .5, .10, "ice")
    _stairs(k, -HALF, -BACK + .75, TERRACE)
    with k.at((EGG[0], TERRACE, EGG[1])):
        kamado(k)

    # ---- the white floor ----
    wide = GABLE + HALF; centre = (GABLE - HALF) / 2
    with k.at((centre, 0, NEAR), yaw=180):                          # u is centre - x
        y = TERRACE + .22; doors = [(-6.9, y, 2.5, 2.25, 2), (6.6, y, 2.6, 2.25, 2)]; small = [(x, y + 1.15, .5, .85, 1) for x in (-2.6, -.9, .8)]
        k.panel((-wide / 2, HANG, 0), (wide / 2, HANG, 0), (-wide / 2, EAVE + .1, 0), "facade-coating", WHITE, .12, [(wide / 2 + u - w / 2, v - HANG, wide / 2 + u + w / 2, v + h - HANG) for u, v, w, h, _ in doors + small] if d < 2 else [])
        for i, (u, v, w, h, n) in enumerate(doors + small):
            _window(k, u, v, w, h, n, (.25, 0, .3, 0, 0)[i], 0, f"t{i}", sill=i > 1)
        if d < 2:
            _strips(k, [(u, TERRACE, u, EAVE) for u in (-8.3, -5.4, -3.5, -1.7, .2, 2.2, 4.3, 8.3)]); k.pipe([(-8.55, TERRACE, .07), (-8.55, EAVE, .07)], .05, "moulded", DARK, .1, (8, 4)[d])
    with k.at((centre, 0, FAR)):                                   # u is x - centre
        bands = [(4.7, 5.0, 5.6, 1.35, 4, 0), (-4.6, 5.0, 5.2, 1.35, 4, .3)]
        k.panel((-wide / 2, TERRACE, 0), (wide / 2, TERRACE, 0), (-wide / 2, EAVE + .1, 0), "facade-coating", WHITE, .12, [(wide / 2 + u - w / 2, v - TERRACE, wide / 2 + u + w / 2, v + h - TERRACE) for u, v, w, h, *_ in bands] if d < 2 else [])
        for i, (u, v, w, h, n, lit) in enumerate(bands):
            _window(k, u, v, w, h, n, lit, 0, f"b{i}", vertical_blinds=True)
        if d < 2:
            _strips(k, [(u, TERRACE, u, EAVE) for u in (-8.2, -1.3, .9, 8.3)])
        k.panel((HALF - centre, HANG, 0), (wide / 2, HANG, 0), (HALF - centre, TERRACE, 0), "facade-coating", WHITE, .12)
    k.panel((-HALF, TERRACE, BACK), (HALF, TERRACE, BACK), (-HALF, TERRACE, FAR), "facade-coating", WHITE, .1)
    with k.at((GABLE, 0, MID), yaw=90):
        _gable(k)
    k.panel((HALF, HANG, NEAR), (GABLE, HANG, NEAR), (HALF, HANG, FAR), "facade-coating", WHITE, .1)      # the underside that juts out
    k.panel((HALF, HANG, FAR), (HALF, HANG, NEAR), (HALF, TERRACE, FAR), "facade-coating", WHITE, .1)
    with k.at((-HALF, 0, MID), yaw=-90):
        k.poly([(-RUN, TERRACE, 0), (RUN, TERRACE, 0), (RUN, EAVE, 0), (0, RIDGE, 0), (-RUN, EAVE, 0)], "facade-coating", WHITE, .12)
    _solar(k)
    _roof_trim(k)

    # ---- entrance block on the street side ----
    x0, x1, z0, z1, top, black = -11.0, 1.0, BACK, 13.0, 4.1, (.12, .125, .135)
    with k.at(((x0 + x1) / 2, 0, z1)):
        _entrance_street_wall(k, x1 - x0, top, black)
    with k.at((x1, 0, (z0 + z1) / 2), yaw=90):
        k.panel((-2.5, CELLAR, 0), (2.5, CELLAR, 0), (-2.5, top, 0), "facade-coating", black, .1, [(.5, .1 - CELLAR, 4.3, 2.5 - CELLAR)] if d < 2 else [])
        _window(k, -.1, .1, 3.8, 2.4, 4, .16, 0, "door", .35, False)
    with k.at((x0, 0, (z0 + z1) / 2), yaw=-90):
        k.panel((-2.5, CELLAR, 0), (2.5, CELLAR, 0), (-2.5, top, 0), "facade-coating", black, .1)
    k.panel((x0, CELLAR, z0), (-HALF, CELLAR, z0), (x0, top, z0), "facade-coating", black, .1); k.panel((-HALF, CELLAR, z0), (x0, CELLAR, z0), (-HALF, top, z0), "facade-coating", black, .1)
    k.panel((x0, top, z1), (x1, top, z1), (x0, top, z0), "roofing", (.6, .6, .6), .2); k.box(((x0 + x1) / 2, top + .05, z1), (x1 - x0 + .1, .14, .14), "painted-steel", DARK, .1); k.box((x1, top + .05, (z0 + z1) / 2), (.14, .14, z1 - z0), "painted-steel", DARK, .1)
    pillow(k, ((x0 + x1) / 2, top, (z0 + z1) / 2 + .1), (x1 - x0 - .2, z1 - z0 - .3), .42, "hallroof")
    _entrance_paving(k)
    _office_drifts(k)


def _office_drifts(k):
    """Exclude the excavation from both drift surfaces and their hanging skirts."""
    # The drift generator's skirt can extend 1.05 m sideways from its rim.
    # Include the diagonal sampling error and the cut interpolation tolerance,
    # particularly at coarse LODs, rather than hanging snow into the garage.
    step = (.25, .95, 2.4)[k.detail]
    margin = 1.05 + .75 * step + .08
    return drifts(k, [(-HALF, -BACK, HALF, BACK), (-11.0, BACK, 1.0, 13.0)],
                  (.5, .86), .62, 1.5,
                  [([(1.2, 10.4), (6.0, 10.4)], 1.5),
                   ([(-7.4, -BACK - .7), (4.6, -BACK - .7)], .75)],
                  holes=lambda x, z: garage_snow_distance(x, z) - margin,
                  height_limit=office_drift_limit)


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


TABLE, CRATES = (1.6, -4.6), (-5.0, -5.85)                    # on the terrace: where food is prepared, and where the fish is
EGG = (-2.2, -6.55)                                          # where the cooker stands on the terrace, and it is in use


def kamado(k):
    """An egg of green glazed clay to cook on, open and lit: bowl, lid on its hinge at -X, grate with fish, glowing coals and two wooden shelves.

    An unbranded design. Whoever cooks stands at +Z.
    """
    d = k.detail; green, steel, n = (.085, .52, .17), (.30, .31, .32), (28, 14, 8)[d]; rim = .88
    k.lathe([(0, .40), (.15, .40), (.26, .46), (.335, .58), (.365, .72), (.366, rim), (.30, rim), (.285, .70)], "moulded", green, .05, n, crease=50)
    k.cylinder((0, .66, 0), (0, .715, 0), .29, "glass", (1, .30, .05), 1, n)                                                      # coals
    for a in (.55, 2.6, 4.2):
        x, z = .43 * np.cos(a), .43 * np.sin(a); k.pipe([(x, .0, z), (x * .98, .44, z * .98), (x * .80, .58, z * .80)], .016, "painted-steel", steel, .2, (6, 4, 3)[d])
    k.lathe([(.375, .80), (.382, .80), (.382, .85), (.375, .85)], "metal", (.6, .6, .6), .2, n); k.lathe([(.30, .30), (.44, .30), (.44, .325), (.30, .325), (.30, .30)], "painted-steel", steel, .2, n)
    with k.at((-.385, rim + .01, 0), roll=62):                           # the lid stands open
        lid = [(.366, 0), (.368, .08), (.35, .20), (.30, .32), (.21, .41), (.10, .455), (.06, .46)]; at = (.385, 0, 0)
        k.lathe([*lid, (.06, .52), (0, .52)], "moulded", green, .05, n, at, crease=50); k.lathe([(r * .88, h * .93 + .001) for r, h in lid][::-1], "moulded", (.05, .045, .04), .4, n, at); k.lathe([(.32, 0), (.366, 0)][::-1], "moulded", (.12, .2, .13), .1, n, at)
        k.lathe([(.374, .03), (.382, .03), (.382, .08), (.374, .08)], "metal", (.6, .6, .6), .2, n, at); k.cylinder((.385, .50, 0), (.385, .58, 0), .075, "painted-steel", DARK, .2, n)
        if d < 2:
            k.pipe([(.72, .06, -.11), (.83, .07, -.11), (.83, .07, .11), (.72, .06, .11)], .019, "timber", (.55, .40, .26), .2, 6)
    for z in (-.16, .16):
        k.pipe([(-.37, rim - .06, z), (-.43, rim + .01, z), (-.37, rim + .08, z)], .012, "painted-steel", DARK, .2, 4)
    if d < 2:
        for i in range((17, 7)[d]):
            x = -.27 + .54 * i / (16, 6)[d]; half = (.29 ** 2 - x * x) ** .5; k.pipe([(x, rim - .03, -half), (x, rim - .03, half)], .006, "metal", (.5, .5, .5), .5, (5, 3)[d], caps=False)
        for x, turn in ((-.10, 12), (.06, -6), (.19, 9)):                 # three fish, one of them a little too long
            with k.at((x, rim + .0, 0), yaw=turn):
                k.lathe([(0, -.19), (.022, -.16), (.040, -.06), (.042, .02), (.026, .12), (.010, .165), (.030, .215), (0, .217)], "moulded", (.86, .40, .25), .2, (10, 6)[d], axis=(0, 0, 1))
    for s in (-1, 1):
        k.box((s * .60, rim - .10, 0), (.40, .03, .46), "timber", (.62, .46, .30), .25, along="z"); k.pipe([(s * .37, rim - .24, 0), (s * .62, rim - .12, 0)], .012, "painted-steel", steel, .2, 4)
    if d == 0:
        k.cylinder((.66, rim - .085, .10), (.66, rim + .10, .10), .032, "moulded", (.55, .08, .05), .1, 12); k.cylinder((.66, rim + .10, .10), (.66, rim + .15, .10), .014, "moulded", DARK, .1, 8)      # a bottle of sauce
        k.box((.54, rim - .075, -.08), (.16, .018, .24), "timber", (.45, .30, .18), .3)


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
def _bars(k, length, h=1.62, first=.06):
    """Upright bars with spear tips between two rails, from x = 0 to `length`."""
    d = k.detail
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


def fence(k):
    """Four metres of steel fence with one post, at x = 0."""
    _pillar(k, 0); _bars(k, 4.0); k.bank([(0, 0, .25), (2, 0, .18), (4, 0, .25)], 1.1, .34, "foot", taper=False)


def gate(k):
    """A sliding gate of six metres, shut, between two posts."""
    for x in (0, 6.2):
        _pillar(k, x, 1.95, .09)
    with k.at((.1, 0, 0)):
        k.box((3, .09, 0), (6, .15, .09), "painted-steel", GREY, .3); _bars(k, 6.0, 1.7)
    k.bank([(-.2, 0, .5), (6.4, 0, .55)], .9, .14, "gate")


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


def _laid(k, x, z, y, surface, tint):
    """Level ground over the lines `x` and `z`, under a film of snow that thins out towards the bare places: its edge is drawn by the shader, not cut."""
    X, Z = np.meshgrid(x, z[::-1]); R, C = X.shape; i = (np.arange(R - 1)[:, None] * C + np.arange(C - 1)).ravel(); p = np.stack([X, 0 * X + y, Z], -1).reshape(-1, 3)
    k.add(p, np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)]), np.broadcast_to((0, 1.0, 0), p.shape), p[:, [0, 2]], surface, tint, .35, snow=parking_film(_blown(k, X, Z)).reshape(-1))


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
    x = _apron_axis(-95, 95, step, HALF - 2,
                    LANE["x"] + LANE["r"] + LANE["half"] + 2, fine)
    z = _apron_axis(-75, 105, step, 30 + LANE["end"] - 2,
                    30 + BAY[3] + 2, fine)
    X, Z = np.meshgrid(x, z[::-1])
    x0, z0, x1, z1 = PAVED
    out = np.maximum(np.maximum(x0 - X, X - x1), np.maximum(z0 - Z, Z - z1))
    rim = np.minimum(np.minimum(X + 95, 95 - X), np.minimum(105 - Z, Z + 75))
    h = -.08 + .17 * smooth(0, 6, out) * (.3 + noise(k, "plain", X / 9 + 50, Z / 9 + 50)) * (rim > step) - 3.4 * (rim < step * .6)
    # A sampled signed-distance cut can bridge a concave corner. The small
    # positive clearance covers half a local cell diagonal plus cut tolerance.
    # Do not use the coarse apron grid size here: that would eat the roadside.
    pit = garage_snow_distance(X, Z - 30)
    cut(k, np.stack([X, h, Z], -1), np.stack([X, h - .05, Z], -1),
        np.minimum(out + .2, pit - (.75 * fine + .03)))


def parking(k):
    """The paved yard, 62 by 44 metres with its middle at the origin and its top at 0, on a low apron of snow that carries everything round it.

    It is scenery of its own: a game may lay its own snow on it. The gate is at +X, the office stands beyond +Z.
    """
    d = k.detail; (x0, z0, x1, z1), step = PAVED, PARKING_FILM_STEP[d]
    line = lambda a, b, size=step: np.linspace(a, b, max(1, int(round((b - a) / size))) + 1)
    for a, b, tint in ((z0, -9.5, 1.0), (-9.5, -1.5, .84), (-1.5, z1, 1.0)):                    # the drive from the gate is darker
        _laid(k, line(x0, x1), line(a, b), 0, "asphalt", (tint, tint, tint))
    if d < 2:
        for x in range(-27, 28, (3, 9)[d]):
            for a, b in ((-15.2, -10), (-1, 4.2)):
                if abs(x) > 2:
                    _laid(k, np.array([x - .05, x + .05]), line(a, b, step / 2), .006, "moulded", (.80, .80, .78))                 # bays, half worn away
    for c, s in (((0, -.62, z0 - .08), (2 * x1 + .3, 1.5, .16)), ((-7.5, -.62, z1 + .08), (47.3, 1.5, .16)), ((25.7, -.62, z1 + .08), (11.0, 1.5, .16)), ((-x1 - .08, -.62, -3), (.16, 1.5, 44)), ((x1 + .08, -.62, -17), (.16, 1.5, 16)), ((x1 + .08, -.62, 9), (.16, 1.5, 20))):
        k.box(c, s, "concrete", (.58, .58, .57), .3)                                               # kerbs
    _parking_apron(k)
    if d < 2:                                                     # where the wind has laid more than a film; it rises out of the film, so that no edge shows
        step = (.34, .95)[d]; X, Z = np.meshgrid(line(x0, x1, step), line(z0, z1, step)[::-1]); lie = _blown(k, X, Z) - .03
        top = .008 + .68 * np.maximum(lie, 0) ** 1.5; cut(k, np.stack([X, top, Z], -1), np.stack([X, top - .009, Z], -1), lie, round_=0)


PARTS = (
    Part("parking", "Paved car park on a snowy apron", "water", parking, dry=True),
    Part("office", "Head office with terrace, white upper floor and solar roof", "land", office),
    Part("charger", "Charging post", "land", charger), Part("charger_hit", "Charging post, struck", "land", charger_hit), Part("charger_broken", "Charging post, broken off", "land", charger_broken),
    Part("fence", "Steel fence with spear tips, four metres", "land", fence), Part("gate", "Sliding gate, six metres", "land", gate),
    Part("hedge", "Laurel hedge under snow, four metres", "land", hedge), Part("yard_lamp", "Lamp of the car park", "land", yard_lamp), Part("snow_bank", "Ploughed snow, six metres", "land", snow_bank),
    Part("spruce", "Tall spruce under snow", "land", spruce), Part("spruce_small", "Young spruce under snow", "land", spruce_small), Part("spruce_broad", "Broad mature spruce under snow", "land", spruce_broad),
    Part("spruce_young_narrow", "Slender young spruce under snow", "land", spruce_young_narrow),
    Part("beech", "Old copper beech in winter", "land", beech),
)
