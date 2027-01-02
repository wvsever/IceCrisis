"""Ways in and out: outside stairs, paving, and a drive that goes down to a cellar garage."""
import numpy as np
from ..houses_snow import FLOWN, SNOW, cut, noise, pillow, smooth
from . import worn


def steel_stairs(k, x, z, top, looks, wide=1.15, steps=24, going=.245):
    """Open steel flight that runs down from (x, top, z) towards -X. `looks` has `string` and `tread`, and an optional separate `rail`."""
    n = steps; rise, run = top / n, going; tread = looks["tread"]; rail = worn(looks.get("rail", tread), .2)
    for s in (-wide / 2, wide / 2):
        k.beam((x, top - .2, z + s), (x - n * run, -.25, z + s), .06, .26, *looks["string"])
    for i in range(0, n, (1, 3, 8)[k.detail]):
        c = (x - run * (i + .5), top - rise * (i + 1), z); k.box(c, (run + .03, .045, wide), *tread)
        if k.detail == 0:
            pillow(k, (c[0], c[1] + .022, z + k.rand(i, -.2, .2)), (run * .9, wide * k.rand((i, "w"), .45, .8)), k.rand((i, "h"), .03, .09), f"step{i}")
    if k.detail < 2:
        for s in (-wide / 2, wide / 2):
            for b in range((5, 2)[k.detail]):
                h = 1.05 * (b + 1) / (5, 2)[k.detail]; k.pipe([(x, top + h, z + s), (x - n * run, h, z + s)], .019, *rail, (6, 3)[k.detail], caps=False)
            for i in range(0, n + 1, (6, 12)[k.detail]):
                k.pipe([(x - run * i, top - rise * i - .1, z + s), (x - run * i, top - rise * i + 1.05, z + s)], .024, *rail, (6, 3)[k.detail], caps=False)


def continuous_steel_stairs(k, x, z, top, looks, wide=1.15, steps=24, going=.245):
    """Open steel flight that runs down from (x, top, z) towards -X. `looks` has `string` and `tread`, and an optional separate `rail`."""
    n = steps; rise, run = top / n, going; tread = looks["tread"]; rail = worn(looks.get("rail", tread), .2)
    for s in (-wide / 2, wide / 2):
        k.beam((x, top - .2, z + s), (x - n * run, -.25, z + s), .06, .26, *looks["string"])
    # Each step is a structural silhouette feature. Reduce face subdivision,
    # not the number of treads: skipping steps creates metre-scale holes.
    for i in range(n):
        c = (x - run * (i + .5), top - rise * (i + 1), z)
        if k.detail == 0:
            k.box(c, (run + .03, .045, wide), *tread)
            pillow(k, (c[0], c[1] + .022, z + k.rand(i, -.2, .2)), (run * .9, wide * k.rand((i, "w"), .45, .8)), k.rand((i, "h"), .03, .09), f"step{i}")
        else:
            # One quad per face at distance. The two end faces are concealed
            # by the stringers, but retain top, bottom and both open edges.
            k.box(c, (run + .03, .045, wide), *tread,
                  cell=max(wide, run + .03), skip="+z-z")
    # Keep the handrail silhouette even at LOD2, using fewer bars and
    # low-sided tubes. Always include a terminal post for arbitrary counts.
    bars = (5, 2, 1)[k.detail]
    sides = (6, 3, 3)[k.detail]
    posts = sorted(set(range(0, n + 1, (6, 12, 24)[k.detail])) | {n})
    for s in (-wide / 2, wide / 2):
        for b in range(bars):
            h = 1.05 * (b + 1) / bars
            k.pipe([(x, top + h, z + s), (x - n * run, h, z + s)],
                   .019, *rail, sides, caps=False)
        for i in posts:
            k.pipe([(x - run * i, top - rise * i - .1, z + s),
                    (x - run * i, top - rise * i + 1.05, z + s)],
                   .024, *rail, sides, caps=False)


def continuous_railing(k, points, height, spacing, finish, bars=2, radius=.024):
    """Open architectural railing retaining its top silhouette at every LOD.

    Reuse the established Kit railing at LOD0/1 unchanged. At LOD2 keep a
    continuous triangular-section handrail and posts at corners, ends and
    sparse intervals. Do not change global Kit.rail behaviour for other assets.
    """
    if k.detail < 2:
        k.rail(points, height, spacing, *finish, bars, radius)
        return
    p = np.asarray(points, dtype=float)
    up = np.array((0., height, 0.))
    k.pipe(p + up, radius, *finish, 3, caps=False)
    for a, b in zip(p[:-1], p[1:]):
        m = max(1, int(np.ceil(np.linalg.norm(b - a) / (spacing * 4))))
        for i in range(m):
            q = a + (b - a) * (i / m)
            k.pipe([q, q + up], radius, *finish, 3, caps=False)
    k.pipe([p[-1], p[-1] + up], radius, *finish, 3, caps=False)


def paving(k, rects, top, slab, joint, pitch=.6):
    """Low landings (x0, z0, x1, z1) of slabs, swept; the joints show at LOD0 only."""
    with k.using(snow=0.0):
        for x0, z0, x1, z1 in rects:
            k.box(((x0 + x1) / 2, top / 2, (z0 + z1) / 2), (x1 - x0, top, z1 - z0), *slab, skip="-y")
            if k.detail == 0:
                y = top + .002
                for x in np.arange(x0 + pitch, x1 - .04, pitch):
                    k.panel((x - .004, y, z1), (x + .004, y, z1), (x - .004, y, z0), *joint)
                for z in np.arange(z0 + pitch, z1 - .04, pitch):
                    k.panel((x0, y, z + .004), (x1, y, z + .004), (x0, y, z - .004), *joint)


class SunkenDrive:
    """The shape of a drive that leaves a door in the wall x = `wall` straight out, turns a quarter towards -Z and climbs to the yard, with a dug-out bay beside the door.

    `z` and `half` are its middle and half its width at the door, `turn` is where it starts to turn, `radius` how wide,
    `end` the z where it meets the yard, `floor` its level at the door, and `bay` is (x0, z0, x1, z1).
    """
    def __init__(self, wall, floor, z, half, turn, radius, end, bay):
        self.wall, self.floor, self.z, self.half, self.turn, self.radius, self.end, self.bay = wall, floor, z, half, turn, radius, end, tuple(bay)
        self.straight = turn - wall
        self.long = self.straight + radius * np.pi / 2

    def at(self, s, w=0.0):
        """Places (x, z) on the drive: `s` metres from the door and `w` metres to its outer side."""
        s, w = np.broadcast_arrays(np.asarray(s, float), w); a = np.clip((s - self.straight) / self.radius, 0, np.pi / 2); r = self.radius + w
        return (np.where(s < self.straight, self.wall + s, self.turn + r * np.sin(a)),
                np.where(s < self.straight, self.z + w, self.z - self.radius + r * np.cos(a)) - np.maximum(s - self.long, 0))

    def height(self, s):
        """Level at the door, then up to the yard."""
        return self.floor * (1 - smooth(3.4, self.long, s))

    def outside(self, x, z):
        """How far a place lies outside all that is dug out; below zero in it."""
        cz = self.z - self.radius; bay = self.bay
        straight = np.maximum(np.abs(z - self.z) - self.half, np.maximum(self.wall - x, x - self.turn))
        bend = np.maximum(np.abs(np.hypot(x - self.turn, z - cz) - self.radius) - self.half, np.maximum(self.turn - x, self.end - z))
        return np.minimum(np.minimum(straight, bend), np.maximum(np.maximum(bay[0] - x, x - bay[2]), np.maximum(bay[1] - z, z - bay[3])))

    def snow_distance(self, x, z):
        """As `outside`, and also keeps snow out of half a metre behind the recessed door. Only for meshes of snow; the drive itself is not longer."""
        approach = np.maximum(np.abs(z - self.z) - self.half, np.maximum(self.wall - .5 - x, x - self.wall))
        return np.minimum(self.outside(x, z), approach)


    def plinth_snow_distance(self, u):
        """Signed facade distance to the continuous sunken lane and canopy bay; u is -world z."""
        lo = min(self.bay[1], self.z - self.half)
        hi = max(self.bay[3], self.z + self.half)
        z = -np.asarray(u, dtype=float)
        return np.maximum(lo - z, z - hi)


RETAINING_WALL_WIDTH = .24
RETAINING_SNOW_SHOULDER = .65
RETAINING_SNOW_BURIAL = .24


def retaining_snow_profile(k, drive, s, w, way, top):
    """Continuous snow cap with a supported crown and an outward apron shoulder.

    The inner edge never overhangs the excavation. Across the masonry crown
    the snow stays above the coping, even at the ends. The outer shoulder
    descends into the neighbouring snow apron to bridge its cutout margin.
    All dimensions are visual finishing offsets, not surveyed wall dimensions.
    """
    s = np.asarray(s, dtype=float)
    offsets = np.array((0, .025, .07, .12, .19, .24, .31, .38, .50, RETAINING_SNOW_SHOULDER)
                       if k.detail == 0 else (0, .07, .16, .24, .38, .50, RETAINING_SNOW_SHOULDER))
    # Keep the coping covered at every sample; fade variation, not coverage,
    # near the ends. The former zero-thickness edges intersected the coping.
    taper = .35 + .65 * smooth(0, .25, np.minimum(s - s[0], s[-1] - s))
    variation = taper * (.7 + .6 * noise(k, f"curb{way}", s / .5 + 50, 0 * s + 50))
    crown = np.interp(offsets, (0, .025, .07, .12, .19, .24, .31, .38),
                      (.012, .032, .075, .095, .075, .035, 0, 0))
    # The independent apron has a cutout margin and can be below nominal
    # grade. A thin lip ending at top-.11 can remain above it. Bury the
    # outer edge below grade and extend outward enough to overlap the apron.
    # This is snow-only geometry, never a change to the retaining wall.
    shoulder = smooth(RETAINING_WALL_WIDTH, RETAINING_SNOW_SHOULDER, offsets)
    heights = top + crown[:, None] * variation[None, :] - RETAINING_SNOW_BURIAL * shoulder[:, None]
    X, Z = drive.at(s[None, :], w + way * offsets[:, None])
    upper = np.stack([X, heights, Z], -1)
    # Downturned inner and outer lips connect the surface to its support.
    inner = upper[0].copy(); inner[:, 1] = top - .025
    outer = upper[-1].copy(); outer[:, 1] -= .04
    profile = np.concatenate([inner[None, ...], upper, outer[None, ...]])
    return profile[::-way]


def draw_sunken_drive(k, drive, low, head, looks, top=.10):
    """The drive between low dark walls, and a flat canopy over the bay. `low` is the foot of the walls, `head` the top of the door.

    `looks` has `floor`, `wall`, `canopy` and `post`.
    """
    d = k.detail; floor, wall, half, LONG, TURN, lane, lane_height = drive.floor, looks["wall"], drive.half, drive.long, drive.straight, drive.at, drive.height
    x0, z1, x1, z2 = drive.bay; s = np.concatenate([np.linspace(0, TURN, (6, 3, 2)[d]), np.linspace(TURN, LONG, (30, 10, 5)[d])[1:], [LONG + .3]])
    strip = lambda lo, hi, y, n=2: np.stack([np.stack([*lane(s, w), 0 * s + y], -1)[:, [0, 2, 1]] for w in np.linspace(hi, lo, n)])
    k.grid(strip(-half, half, lane_height(s) + .012), *looks["floor"], crease=80)
    k.panel((x0, floor + .012, z2), (x1, floor + .012, z2), (x0, floor + .012, z1), *looks["floor"])

    def curb(s, w, way):                                          # a low wall along the drive, under snow
        line = lambda o, y: np.stack([lane(s, w + o)[0], 0 * s + y, lane(s, w + o)[1]], -1)
        width = RETAINING_WALL_WIDTH
        k.grid(np.stack([line(o, y) for o, y in ((width * max(way, 0), low), (width * max(way, 0), top), (width * min(way, 0), top), (width * min(way, 0), low))]), *wall)
        k.panel(line(width, low)[-1], line(0, low)[-1], line(width, top)[-1], *wall) if way > 0 else k.panel(line(0, low)[-1], line(-width, low)[-1], line(0, top)[-1], *wall)
        if d < 2:
            k.grid(retaining_snow_profile(k, drive, s, w, way, top),
                   SNOW, FLOWN, .1, crease=80)
    # Include the exact tangent transition in both the wall and its cap.
    fine = np.unique(np.r_[np.linspace(0, LONG, (44, 14, 7)[d]), TURN])
    curb(fine, -half, -1); curb(fine[fine > x1 - x0 - .2], half, 1)
    for c, size in (((x1 + .12, 0, (z1 + z2) / 2), (.24, 0, z2 - z1)), (((x0 + x1) / 2, 0, z2 + .12), (x1 - x0 + .24, 0, .24))):
        k.box((c[0], (top + low) / 2, c[2]), (size[0], top - low, size[2]), *wall)
    # The canopy covers the corner beside the door.
    k.box(((x0 + x1) / 2 + .1, head + .19, (z1 + z2) / 2 + .12), (x1 - x0 + .3, .16, z2 - z1 + .35), *looks["canopy"]); pillow(k, ((x0 + x1) / 2 + .1, head + .27, (z1 + z2) / 2 + .12), (x1 - x0 + .2, z2 - z1 + .25), .26, "canopy")
    if d == 0:
        k.icicles((x0, head + .1, z1 - .05), (x1 + .2, head + .1, z1 - .05), .4, "gar"); k.box((x1 - .05, (head + floor) / 2, z1 + .1), (.1, head - floor, .1), *looks["post"])
    if d < 2:                                                     # two wheel tracks in the snow that has blown in
        S, W = np.meshgrid(np.linspace(.1, LONG, (74, 18)[d]), np.linspace(half, -half, (24, 7)[d])); X, Z = lane(S, W); base = np.interp(S, s, lane_height(s) + .012); t = np.abs(np.abs(W) - .85)
        lie = .05 + .09 * noise(k, "ramp", X / 1.3 + 50, Z / 1.1 + 50) + .12 * smooth(1.2, 1.9, np.abs(W)) - .16 * smooth(.42, .12, t) - .12 * smooth(3.6, 0, S) - .05 * smooth(LONG - 1.5, LONG, S)
        cut(k, np.stack([X, base + lie + .004, Z], -1), np.stack([X, base, Z], -1), lie)
