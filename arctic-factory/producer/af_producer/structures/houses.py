"""What wooden houses of Greenland and Norway are made of, the village church and the trapper's hut.

The other houses are YAML in definitions/structures/buildings/houses; generators/house.py draws them with the functions below.

`block` draws a gabled volume whose ridge runs along local Z. Walls are drawn in their own frame (`face`): +Z points out,
u runs to the right for someone looking at the wall. Walls are named F (-Z), B (+Z), R (+X) and L (-X).
Annexes, dormers and porches are further blocks that run into the main one.
"""
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
import numpy as np
from . import houses_things as things
from .design import Defined
from .houses_snow import FLOWN, SNOW, cut, drifts, lumps, noise, pillow, roof_snow, sheet, smooth
from .kit import Part
from .interior_proxy import window_proxy

BOARDS, TIMBER = "painted-boards", "timber"
WHITE, CREAM = (.84, .835, .79), (.80, .76, .65)          # aged oil paint is never pure white
WOOD, TARRED, GREYWOOD = (.74, .66, .56), (.36, .28, .22), (.66, .64, .60)
FELT, SLATE = (.44, .445, .45), (.44, .45, .47)
STEEL = (.62, .64, .65)
DAY, WARM = (.075, .10, .13), (.50, .34, .20)
CURTAINS = ((.50, .50, .47), (.52, .46, .36), (.34, .40, .47), (.48, .33, .29), (.50, .50, .47))
CURTAIN = CURTAINS[0]


@dataclass(frozen=True)
class Win:
    u: float                        # centre, to the right seen from outside
    y: float                        # lower edge above the floor
    w: float
    h: float
    cols: int = 2
    rows: int = 3
    lit: float = 0.0
    curtain: float = 0.0            # share of the width behind curtains
    arch: float = 0.0               # height of the pointed top
    louvre: bool = False
    shutters: bool = False


@dataclass(frozen=True)
class Door:
    u: float
    w: float = .95
    h: float = 2.05
    tint: tuple = (.30, .20, .13)
    y: float = .03
    leaves: int = 1
    light: float = .35              # height share of the glazed upper part
    arch: float = 0.0
    plank: bool = False


@dataclass(frozen=True)
class Block:
    w: float                        # across the ridge
    l: float                        # along the ridge
    floor: float                    # Y of the lower edge of the walls
    eave: float                     # height of the walls above the floor
    pitch: float
    paint: tuple
    trim: tuple = WHITE
    roof: tuple = FELT
    cover: str = "felt"             # felt, slate or corrugated
    over: float = .38               # eaves
    gable: float = .34              # verge
    opens: dict = field(default_factory=dict)
    walls: str = "FBRL"
    sides: tuple = (1, -1)          # roof slopes that are drawn
    plinth: tuple = ("concrete", (.60, .59, .57))
    snow: tuple = (.20, 1.0, 1.0)   # thickness, cover of the +X and of the -X slope
    melt: tuple = ()                # (x, z, radius) of bare spots round chimneys
    wear: float = .25
    skin: str = BOARDS
    gutter: bool = False
    thick: float = .15
    band: float = 0.0               # height of a trim board between the storeys
    ends: str = "FB"                # gables with a verge; an end inside another block needs none
    weather: str = ""               # walls that face wind and rain: their paint is bleached and flaked
    lips: tuple = (.02, .12)        # how far the snow stands over the F and the B verge
    slides: tuple = ()              # sections of roof snow that came down: (side, z0, z1, crown)
    ice: tuple = (0, 0)             # share of the +X and of the -X eaves with icicles
    lived: bool = True              # plants, candles and curtains behind the windows
    form: str = "gable"             # gable, gambrel or hip; the walls of a hip roof all end at the eaves
    low: float = 0.0                # gambrel: pitch of the lower slopes
    brk: float = 0.0                # gambrel: share of the half width under the upper slopes
    cladding: str = "horizontal"    # horizontal or vertical boards, or logs
    gable_cladding: str = ""        # above the eaves; the same as below when empty
    upper: tuple = ()               # paint above the band
    peak: tuple = ()                # paint of the gables above the eaves
    casing: tuple = ()              # paint of window and door casings, otherwise that of the trim
    shutter: tuple = (.17, .34, .235)
    frames: str = "plain"           # casings: plain, slim or crowned with a small gable
    corner: float = .12             # width of the corner boards; 0 for none
    ornament: str = ""              # finial, truss or carved: what hangs in the gables

    @property
    def t(self):
        return np.tan(np.radians(self.pitch))

    @property
    def ridge(self):                # Y where the outer faces of the walls would meet
        return self.floor + self.eave + (self.w / 2 * self.t if self.form != "gambrel" else self.rise(0))

    @property
    def t_low(self):                # slope at the eaves
        return np.tan(np.radians(self.low)) if self.form == "gambrel" else self.t

    @property
    def knee(self):                 # distance from the ridge, down the slope, at which a gambrel roof breaks
        return self.w / 2 * self.brk / np.cos(np.radians(self.pitch)) if self.form == "gambrel" else np.inf

    @property
    def sod(self):                  # what lies on the boards besides roofing
        return .13 if self.cover == "turf" else 0

    def rise(self, u):
        """Height of a gable above the eaves, u metres from its middle."""
        d = self.w / 2 - abs(u)
        if self.form == "hip":
            return 0.0
        if self.form != "gambrel":
            return d * self.t
        steep = self.w / 2 * (1 - self.brk); return min(d, steep) * self.t_low + max(d - steep, 0) * self.t

    def inward(self, h):
        """How far inside the wall the roof reaches h metres above the eaves."""
        if self.form != "gambrel":
            return h / self.t
        steep = self.w / 2 * (1 - self.brk) * self.t_low; return min(h, steep) / self.t_low + max(h - steep, 0) / self.t

    def profile(self):
        """Line of a gable as (u, height above the eaves), from left to right."""
        h = self.w / 2
        if self.form == "hip":
            return [(-h, 0.0), (h, 0.0)]
        k = [h * self.brk] if self.form == "gambrel" else []
        return [(u, self.rise(u)) for u in (-h, *(-x for x in k), 0.0, *k, h)]

    @property
    def run(self):                  # length of a slope from ridge to eaves edge
        if self.form == "gambrel":
            return self.knee + (self.w / 2 * (1 - self.brk) + self.over) / np.cos(np.radians(self.low))
        return (self.w / 2 + self.over) / np.cos(np.radians(self.pitch))

    @property
    def wall_s(self):               # distance from the ridge to the plane of the wall
        return self.run - self.over / np.cos(np.radians(self.low)) if self.form == "gambrel" else self.w / 2 / np.cos(np.radians(self.pitch))

    def at(self, s, o):
        """(x, y) on the +X slope: s metres down from the ridge, o above the underside; mitred at the ridge."""
        a = np.radians(self.pitch)
        if s == 0:
            return 0.0, self.ridge + o / np.cos(a)
        if s < self.knee - 1e-6:
            return s * np.cos(a) + o * np.sin(a), self.ridge - s * np.sin(a) + o * np.cos(a)
        e = np.radians(self.low); q = self.knee; x, y = q * np.cos(a), self.ridge - q * np.sin(a)
        if s < q + 1e-6:                                           # mitred where the slope breaks
            n = np.array((np.sin(a) + np.sin(e), np.cos(a) + np.cos(e))) / (1 + np.cos(e - a)); return x + o * n[0], y + o * n[1]
        return x + (s - q) * np.cos(e) + o * np.sin(e), y - (s - q) * np.sin(e) + o * np.cos(e)


# ---- small tools -------------------------------------------------------------------------------------------------------
def bar(k, b, s0, s1, o0, o1, z0, z1, surface, tint, wear=.25, faces="tbeFB"):
    """Straight piece on the +X slope between distances s and heights o, from z0 to z1. Faces: top, bottom, eaves end, F and B ends."""
    if s0 < b.knee - 1e-6 and s1 > b.knee + 1e-6:                   # one piece above and one below the break
        bar(k, b, s0, b.knee, o0, o1, z0, z1, surface, tint, wear, faces.replace("e", "")); bar(k, b, b.knee, s1, o0, o1, z0, z1, surface, tint, wear, faces.replace("r", ""))
        return
    A, B, C, D = b.at(s0, o0), b.at(s1, o0), b.at(s1, o1), b.at(s0, o1)
    if b.form == "hip":                                            # its ends follow the hips
        end = lambda p, z: float(np.clip(z, -(b.l - b.w) / 2 - p[0], (b.l - b.w) / 2 + p[0]))
        for f, p, q in (("b", A, B), ("e", B, C), ("t", C, D)):
            if f in faces:
                points = [(*p, end(p, z1)), (*p, end(p, z0)), (*q, end(q, z0)), (*q, end(q, z1))]
                if points[0][2] - points[1][2] < 1e-4:
                    points = points[1:]
                elif points[3][2] - points[2][2] < 1e-4:
                    points = points[:3]
                k.poly(points, surface, tint, wear, along=(0, 0, 1) if z1 - z0 > s1 - s0 else (B[0] - A[0], B[1] - A[1], 0))
        return
    long = (0, 0, 1) if z1 - z0 > s1 - s0 else (B[0] - A[0], B[1] - A[1], 0)
    for f, p, q in (("b", A, B), ("e", B, C), ("t", C, D), ("r", D, A)):
        if f in faces:
            k.panel((*p, z1), (*p, z0), (*q, z1), surface, tint, wear, along=long)
    if "B" in faces:
        k.poly([(*p, z1) for p in (A, B, C, D)], surface, tint, wear, along=(B[0] - A[0], B[1] - A[1], 0))
    if "F" in faces:
        k.poly([(*p, z0) for p in (D, C, B, A)], surface, tint, wear, along=(B[0] - A[0], B[1] - A[1], 0))


@contextmanager
def face(k, b, name):
    p, yaw = {"F": ((0, 0, -b.l / 2), 180), "B": ((0, 0, b.l / 2), 0), "R": ((b.w / 2, 0, 0), 90), "L": ((-b.w / 2, 0, 0), 270)}[name]
    with k.at(p, yaw):
        yield k


# ---- walls and openings ------------------------------------------------------------------------------------------------
def wall(k, u0, u1, v0, top, holes, surface, tint, wear, upright=False):
    """Wall in the plane z = 0 under the line `top` [(u, y), ...], without T-junctions round the holes."""
    cell = (1.1, 4.0, 1e9)[k.detail]; tu, ty = zip(*top)
    def cuts(vals, lo, hi):
        c = sorted({round(min(max(v, lo), hi), 5) for v in (*vals, lo, hi)}); out = c[:1]
        for s, e in zip(c, c[1:]):
            m = max(1, int(np.ceil((e - s) / cell - 1e-6))); out += [s + (e - s) * i / m for i in range(1, m + 1)]
        return out
    cu = cuts([*tu, *(h[0] for h in holes), *(h[2] for h in holes)], u0, u1)
    near = [min(ty) - .35] if k.detail == 0 else []              # a row under the eaves for their shadow
    cv = cuts([*ty, *near, *(h[1] for h in holes), *(h[3] for h in holes)], v0, max(ty))
    p, ids, tri = [], {}, []
    def point(u, v):
        q = (round(u, 5), round(v, 5))
        if q not in ids:
            ids[q] = len(p); p.append((u, v, 0.0))
        return ids[q]
    for a, b in zip(cu, cu[1:]):
        ta, tb = np.interp((a, b), tu, ty)
        for lo, hi in zip(cv, cv[1:]):
            mu, mv = (a + b) / 2, (lo + hi) / 2
            if any(h[0] < mu < h[2] and h[1] < mv < h[3] for h in holes) or max(ta, tb) <= lo + 1e-6:
                continue
            q = [(a, lo, ta - lo), (b, lo, tb - lo), (b, hi, tb - hi), (a, hi, ta - hi)]; out = []
            for s, e in zip(q, q[1:] + q[:1]):
                if s[2] >= -1e-6:
                    out.append(s[:2])
                if s[2] * e[2] < -1e-12 and min(abs(s[2]), abs(e[2])) > 1e-6:
                    f = s[2] / (s[2] - e[2]); out.append((s[0] + (e[0] - s[0]) * f, s[1] + (e[1] - s[1]) * f))
            i = [point(*x) for x in out]
            tri += [(i[0], i[j], i[j + 1]) for j in range(1, len(i) - 1)]
    p, tri = np.array(p), np.array(tri); c = p[tri][..., :2]; e, f = c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]
    used, i = np.unique(tri[np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]) > 4e-6], return_inverse=True); p = p[used]
    # splashing and drifts wear the foot of a wall, the eaves shelter its top
    y = p[:, 1] - v0; worn = np.clip(wear + .11 * smooth(1.1, .1, y) - .07 * smooth(min(ty) - v0 - 1.0, min(ty) - v0, y), 0, 1) if surface == BOARDS else wear
    k.add(p, i.reshape(-1, 3), np.broadcast_to((0, 0, 1.0), p.shape), np.stack([p[:, 1], p[:, 0]] if upright else [p[:, 0], -p[:, 1]], 1), surface, tint, worn)


def repairs(k, b, name, half, opens, key):
    """Boards that were replaced: newer or older paint, and one that was only primed. They follow the courses of the texture."""
    course = 4 / 28; top = b.floor + b.eave; n = max(2, int(half * b.eave / 6))
    for i in range(n + (2 if name in b.weather else 0)):
        q = lambda s, lo=0.0, hi=1.0: k.rand((key, "mend", i, s), lo, hi)
        row = int(np.ceil((b.floor + .2) / course)) + int(q("row") ** 1.5 * (b.eave - .6) / course); y0 = row * course
        w = q("w", .7, 2.4); u0 = q("u", -half + .16, half - .16 - w); u1 = u0 + w; tall = course * (2 if q("t") < .25 else 1)
        if u1 > half - .15 or y0 + tall > top - .2:
            continue
        for o in opens:                                              # up to the casing, never across a window
            if y0 < b.floor + o.y + o.h + .3 and y0 + tall > b.floor + o.y - .2:
                a, c = o.u - o.w / 2 - .13, o.u + o.w / 2 + .13
                if a < u1 and c > u0:
                    u0, u1 = (u0, a) if a - u0 > u1 - c else (c, u1)
        if u1 - u0 < .4:
            continue
        kind = q("kind"); p = np.array(b.paint)
        tint, wear = (p * .82, .08) if kind < .4 else (p * .75 + np.array((.5, .5, .48)) * .3, .30) if kind < .75 else ((.60, .59, .55), .45)
        with k.using(shift=(q("s", 0, 4), 0)):
            k.panel((u0, y0, .003), (u1, y0, .003), (u0, y0 + tall, .003), BOARDS, tuple(np.clip(tint, 0, 1)), wear)


def outline(o, y0, grow=0.0, n=6):
    """Closed (u, y) outline of an opening, counter-clockwise from the lower left; the pointed top has n steps a side."""
    a, b, v0, v1 = o.u - o.w / 2 - grow, o.u + o.w / 2 + grow, y0 + o.y, y0 + o.y + o.h + grow * 1.25
    if not o.arch:
        return [(a, v0), (b, v0), (b, v1), (a, v1)]
    vs = y0 + o.y + o.h - o.arch; t = np.arange(n + 1) / n
    side = [(np.cos(x * np.pi / 2 * .72), np.sin(x * np.pi / 2 * .72)) for x in t]; c1, s1 = side[-1]
    right = [(o.u + (b - o.u) * (c - c1) / (1 - c1), vs + (v1 - vs) * s / s1) for c, s in side]
    return [(a, v0), (b, v0), *right, *[(2 * o.u - u, v) for u, v in right[-2::-1]]]


def boxes(k, items, z0, z1, surface, tint, wear, skip="-z"):
    """Boards in a wall frame; every board has aged a little differently."""
    for u0, v0, u1, v1 in items:
        f = k.rand(f"{u0:.2f}/{v0:.2f}/{u1:.2f}", .93, 1.04); tone = tuple(x * f for x in tint)
        k.box(((u0 + u1) / 2, (v0 + v1) / 2, (z0 + z1) / 2), (u1 - u0, v1 - v0, z1 - z0), surface, tone, wear,
              along="x" if u1 - u0 > v1 - v0 else "y", skip=skip)


def opening(k, o, b, depth=.10, key="", weather=False):
    """Window or door with casing, reveal, sash and glass in the wall frame."""
    y0 = b.floor; u0, u1, v0, v1 = o.u - o.w / 2, o.u + o.w / 2, y0 + o.y, y0 + o.y + o.h
    trim, wear, door = b.casing or b.trim, b.wear, isinstance(o, Door); slim, crowned = b.frames == "slim", b.frames == "crowned"
    wear_at = min(1, wear + k.rand(f"{key}/wear", -.08, .12)); surface = BOARDS if b.skin == BOARDS else TIMBER
    cloth = k.choice(f"{key}/cloth", CURTAINS) if b.lived else CURTAIN; behind = cloth if getattr(o, "curtain", 0) >= 1 else DAY
    lit = 0 if door else o.lit * .7
    if lit:
        behind = WARM
    if k.detail:                                                   # nested plates in front of an uncut wall
        n, step = (3, .025) if k.detail == 1 else (2, .045)
        if b.skin != BOARDS:
            step += .1                                             # clear of the round logs
        rim = outline(o, y0, .07 if slim else .12, n); k.poly([(u, v, step) for u, v in rim], surface, trim, wear)
        if k.detail == 1:
            for (a, c), (d, e) in zip(rim, rim[1:] + rim[:1]):
                k.panel((a, c, 0), (d, e, 0), (a, c, step), surface, trim, wear)
        if crowned and not o.arch and k.detail == 1:
            k.prism([(u0 - .2, v1 + .14), (u1 + .2, v1 + .14), (o.u, v1 + .2 + .16 * o.w)], 0, step + .02, surface, trim, wear)
        inner = [(u, v, step * 1.8) for u, v in outline(o, y0, -.04 if not o.arch else 0, n)]
        if door:
            k.poly(inner, TIMBER if o.plank else BOARDS, o.tint, wear)
            if o.light and k.detail == 1:
                for i in range(o.leaves):
                    w = o.w / o.leaves; c = u0 + w * (i + .5)
                    k.panel((c - w * .28, v0 + o.h * (.9 - o.light), step * 2.6), (c + w * .28, v0 + o.h * (.9 - o.light), step * 2.6),
                            (c - w * .28, v0 + o.h * .88, step * 2.6), "glass", DAY, 0)
        elif o.louvre:
            k.poly(inner, BOARDS, tuple(x * .45 for x in b.paint), wear)
        else:
            k.poly(inner, "glass", tuple(np.array(behind) * (1 - o.curtain * .6) + np.array(CURTAIN) * o.curtain * .6) if not lit else behind, lit)
            if k.detail == 1:
                z = step * 2.6
                for i in range(1, o.cols):
                    c = u0 + o.w * i / o.cols; k.panel((c - .025, v0, z), (c + .025, v0, z), (c - .025, v1 - o.arch * .5, z), surface, trim, wear)
                if o.rows > 1:
                    c = v0 + o.h * .62 - o.arch * .3
                    k.panel((u0, c - .02, z - .002), (u1, c - .02, z - .002), (u0, c + .02, z - .002), surface, trim, wear)
        return
    r = depth
    # reveal and casing: one section swept round the opening
    inner = outline(o, y0)
    if o.arch:
        rim = outline(o, y0, .12); path = list(zip(inner[1:], rim[1:])) + [(inner[0], rim[0])]      # lower right, over the top, lower left
        rows = [[(*i, -r) for i, _ in path], [(*i, .03) for i, _ in path], [(*e, .03) for _, e in path], [(*e, -.005) for _, e in path]]
        k.grid([r[::-1] for r in rows], surface, trim, wear)
        top = [q for q in inner[2:]]; half = len(top) // 2
        k.poly([(u1, v1, 0), *[(*q, 0) for q in top[half::-1]]], b.skin, b.paint, wear, along=(1, 0, 0))      # wall above the arch
        k.poly([(u0, v1, 0), *[(*q, 0) for q in top[:half - 1:-1]]], b.skin, b.paint, wear, along=(1, 0, 0))
    else:
        for q in (((u0, v0, .02), (u0, v0, -r), (u0, v1, .02)), ((u1, v0, -r), (u1, v0, .02), (u1, v1, -r)),
                ((u0, v1, -r), (u1, v1, -r), (u0, v1, .02))):
            k.panel(*q, surface, trim, wear)
        g = .07 if slim else .12
        boxes(k, [(u0 - g, v0, u0, v1), (u1, v0, u1 + g, v1)], -.02, .026, surface, trim, wear, "-z")
        boxes(k, [(u0 - (.10 if slim else .15), v1, u1 + (.10 if slim else .15), v1 + (.08 if slim else .14))], -.02, .034, surface, trim, wear, "-z")
        if not slim:
            boxes(k, [(u0 - .19, v1 + .14, u1 + .19, v1 + .17)], -.02, .075, surface, trim, wear, "-z")          # drip cap
        if crowned:                                                 # a small gable over the cap
            e = .17 * o.w; line = [(u0 - .17, v1 + .17), (u1 + .17, v1 + .17), (o.u, v1 + .2 + e)]
            k.prism(line, -.01, .035, surface, trim, wear)
            for s in (-1, 1):
                k.beam((o.u + s * (o.w / 2 + .22), v1 + .18, .04), (o.u, v1 + .235 + e, .04), .10, .035, surface, trim, wear, up=(0, 1, 0))
    k.panel((u0, v0, .02), (u1, v0, .02), (u0, v0, -r), surface, trim, wear)
    if door:
        leaf(k, o, u0, u1, v0, v1, r, wear_at)
        return
    boxes(k, [(u0 - .17, v0 - .05, u1 + .17, v0)], -.02, .085, surface, trim, wear)                          # sill and apron
    boxes(k, [(u0 - .12, v0 - .17, u1 + .12, v0 - .05)], -.02, .026, surface, trim, wear)
    if k.rand(f"{key}/sillsnow") < (.95 if weather else .7):
        w = o.w + k.rand(f"{key}/ss", -.25, .3); pillow(k, (o.u + (o.w + .3 - w) * k.rand(f"{key}/so", -.4, .4), v0, .035), (w, .10), k.rand(f"{key}/st", .035, .075), key)
    if not o.arch and not slim and not crowned:
        pillow(k, (o.u, v1 + .17, .035), (o.w + .3, .07), k.rand(f"{key}/ct", .02, .045), key + "c")
    shape = lambda grow, z: [(u, v, z) for u, v in outline(o, y0, grow)]
    if o.louvre:
        k.poly(shape(0, -r), BOARDS, tuple(x * .3 for x in b.paint), wear)
        for i in range(int(o.h / .13)):
            y = v0 + .08 + i * .13; f = max(0, (y + .06 - (v1 - o.arch)) / o.arch) if o.arch else 0
            w = o.w / 2 * np.sqrt(max(0, 1 - f ** 1.5))
            if w > .06:
                k.beam((o.u - w, y, -.03), (o.u + w, y, -.03), .11, .015, BOARDS, tuple(x * .8 for x in b.paint), wear, up=(0, .75, .66))
        return
    # sash, glazing bars and glass; the pane colour stands for what is behind it
    s0, s1 = -r, -.028; f = .05
    if o.arch:
        n = outline(o, y0, -f); path = list(zip(n[1:], inner[1:])) + [(n[0], inner[0])]
        path = [((a[0], max(a[1], v0 + f)), c) for a, c in path]
        k.grid([[(*i, s0) for i, _ in path[::-1]], [(*i, s1) for i, _ in path[::-1]], [(*e, s1) for _, e in path[::-1]]], surface, trim, wear)
        boxes(k, [(u0, v0, u1, v0 + f)], s0, s1, surface, trim, wear); k.poly(shape(0, s0 + .004), "glass", behind, lit)
    else:
        boxes(k, [(u0, v0, u0 + f, v1), (u1 - f, v0, u1, v1), (u0 + f, v0, u1 - f, v0 + f), (u0 + f, v1 - f, u1 - f, v1)], s0, s1, surface, trim,
            wear)
        room(k, o, u0, u1, v0, v1, s0 + .006, behind, lit, cloth, key, b.lived)
        for s in (-1, 1) if surface == BOARDS else ():               # hinges of the casements
            for q in (.16, .84):
                k.box((o.u + s * (o.w / 2 - .012), v0 + o.h * q, s1), (.024, .075, .016), "metal", (.34, .33, .31), .6, skip="-z")
        if weather:                                                  # snow packed into the lower corners of the panes
            for i in range(o.cols):
                a, w = u0 + o.w * i / o.cols + .03, o.w / o.cols - .06; q, e = k.rand(f"{key}/pk{i}", .3, 1) * w, k.rand(f"{key}/ph{i}", .03, .13)
                p = [(0, 0, .034), (q, 0, .034), (q * .5, e * .22, .022), (q * .2, e * .55, .014), (0, e, .010)]; m = 1 if k.rand(f"{key}/ps") < .5 else -1
                p = [(a + (x if m > 0 else w - x), v0 + f + y, s0 + z) for x, y, z in p]; k.poly(p[::m], SNOW, FLOWN, .1)
    bars = []
    for i in range(1, o.cols):
        c, w = u0 + o.w * i / o.cols, (.035 if 2 * i == o.cols else .014)
        rise = o.arch * (1 - 1.6 * abs(2 * i / o.cols - 1)) if o.arch else 0
        bars.append((c - w, v0 + f, c + w, v1 - o.arch + rise - .03))
    boxes(k, bars, s0, s1 + .004, surface, trim, wear)
    h = o.h - o.arch
    boxes(k, [(u0 + f, v0 + h * i / o.rows - .013, u1 - f, v0 + h * i / o.rows + .013) for i in range(1, o.rows + (1 if o.arch else 0))],
          s0, s1 - .008, surface, trim, wear)


def room(k, o, u0, u1, v0, v1, z, behind, lit, cloth, key, lived):
    """The pane with what stands behind it, in layers a few millimetres apart: glass is opaque to the renderer."""
    w, h = u1 - u0, v1 - v0; pick = k.rand(f"{key}/show")
    f = k.rand(f"{key}/tone", .8, 1.2)
    if lived and o.curtain < 1:
        # Keep the existing pane outline and all foreground decorations.
        # This is a fictional projected interior, not transparent glazing.
        window_proxy(k, u0, v0, u1, v1, z, lit=lit, key=key,
                     palette=np.array(behind) * f, grid=5)
    else:
        n = 5 if lit else 1
        g = np.linspace(0, 1, n); U, V = np.meshgrid(g, g) if lit else np.meshgrid((0, 1), (0, 1)); m = U.shape[0]
        p = np.stack([u0 + w * U, v0 + h * V, np.full(U.shape, z)], -1).reshape(-1, 3); i = np.arange(m * m).reshape(m, m)
        q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
        glow = np.exp(-(((U - k.rand(f"{key}/lu", .3, .7)) / .5) ** 2 + ((V - .72) / .55) ** 2)).ravel()[:, None] if lit else 0       # a lamp under the ceiling
        tone = np.array(behind) * f * (.45 + .75 * glow) if lit else np.broadcast_to(np.array(behind) * f, p.shape)
        k.add(p, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.broadcast_to((0, 0, 1.0), p.shape), p[:, :2] * (1, -1), "glass", np.clip(tone, 0, 1),
            lit * (.25 + .9 * glow[:, 0]) if lit else 0)
    flat = lambda pts, tint, glow=0.0, dz=.004: k.poly([(x, y, z + dz) for x, y in pts], "glass", tint, glow)
    solid = lambda pts, tint, dz: k.poly([(x, y, z + dz) for x, y in pts], "moulded", tuple(x * .75 for x in tint), .2)      # glass would grow frost on a leaf
    if 0 < o.curtain < 1 and h > .6:                                 # pleated, drawn aside towards the sill
        c = w * o.curtain / 2; tied = k.rand(f"{key}/tied", .55, 1); m = 5
        for s, e in ((u0, 1), (u1, -1)):
            for j in range(m):
                a, d = s + e * c * j / m, s + e * c * (j + 1) / m; a2, d2 = s + e * c * tied * j / m, s + e * c * tied * (j + 1) / m
                t = tuple(x * f * (.78, 1.08, .92, 1.15, .84)[j] for x in cloth); line = [(a2, v0), (d2, v0), (d, v1), (a, v1)]; flat(line[::e], t, lit * .4)
        if k.rand(f"{key}/val") < .5:
            m = 9
            for j in range(m):
                a = u0 + w * j / m; flat([(a, v1 - h * .15), (a + w / m, v1 - h * (.15 + .02 * (j % 2))), (a + w / m, v1), (a, v1)],
                    tuple(x * f * (.8 if j % 2 else 1.05) for x in cloth), lit * .5, .008)
    if not lived or w < .65 or o.curtain >= 1:
        return
    y = v0 + .055
    if lit and pick < .55:                                           # candle arch
        c = o.u + k.rand(f"{key}/cx", -.1, .1) * w; r = min(.24, w * .3); solid([(c - r, y), (c + r, y), (c + r, y + .03), (c - r, y + .03)], (.30, .17, .09), .010)
        for j in range(7):
            x = c + r * .92 * (j - 3) / 3; e = y + .05 + .15 * (1 - ((j - 3) / 3.6) ** 2)
            flat([(x - .009, y + .03), (x + .009, y + .03), (x + .009, e), (x - .009, e)], (.50, .44, .34), .1, .010)
            flat([(x - .012, e), (x, e - .008), (x + .012, e), (x, e + .042)], (1, .80, .5), 1, .012)
    elif lit and pick < .8:                                          # paper star
        c, e = o.u, v0 + h * .66; r = min(.21, w * .22); a = np.arange(14) * np.pi / 7
        for j in range(0, 14, 2):
            t = a[j] + np.pi / 2; q = [(c, e), (c + r * .45 * np.cos(t - np.pi / 7), e + r * .45 * np.sin(t - np.pi / 7)), (c + r * np.cos(t), e + r * np.sin(t)),
                (c + r * .45 * np.cos(t + np.pi / 7), e + r * .45 * np.sin(t + np.pi / 7))]
            flat(q, (.86, .30 + .06 * (j % 4 == 0), .12), .55, .010)
    elif pick < .85 and not lit and pick > .35:                      # pot plants
        for i in range(1 + (pick > .6)):
            c = o.u + (k.rand(f"{key}/px{i}", .10, .3) * (1 if i else -1)) * w; t = k.choice(f"{key}/pot{i}", ((.34, .17, .10), (.42, .42, .40), (.14, .24, .34)))
            solid([(c - .05, y), (c + .05, y), (c + .065, y + .11), (c - .065, y + .11)], t, .010); r = k.rand(f"{key}/pr{i}", .14, .3)
            for j in range(9):
                a = np.pi * (.1 + .8 * j / 8) + k.rand(f"{key}/pa{i}{j}", -.12, .12); l = r * k.rand(f"{key}/pl{i}{j}", .6, 1.15); d = np.array((np.cos(a), np.sin(a))); e = np.array((-d[1], d[0]))
                at = np.array((c, y + .09)); q = [at, at + d * l * .55 - e * l * .13, at + d * l, at + d * l * .55 + e * l * .13]
                g = k.rand(f"{key}/pg{i}{j}", .7, 1.3); solid([tuple(x) for x in q], (.14 * g, .26 * g, .10 * g), .012 + .0004 * j)


def leaf(k, o, u0, u1, v0, v1, r, wear):
    """Panelled or plank door leaves, handle and threshold; an arched top becomes a fixed light above them."""
    head = v1 - o.arch - (.06 if o.arch else 0)
    if o.arch:
        k.poly([(u, v, -r + .006) for u, v in outline(o, v0 - o.y)], "glass", DAY, 0)
        boxes(k, [(u0, head, u1, head + .1)], -r, .0, BOARDS, WHITE, wear)
        boxes(k, [(o.u - .02, head + .1, o.u + .02, v1 - .06)], -r, -.03, BOARDS, WHITE, wear)
    w = (u1 - u0) / o.leaves; light = tuple(min(1, x * 1.12) for x in o.tint); z = -r + .012
    for i in range(o.leaves):
        a, b = u0 + w * i + .012, u0 + w * (i + 1) - .012; s = .11 if w > .7 else .085
        k.panel((u0 + w * i, v0, z), (u0 + w * (i + 1), v0, z), (u0 + w * i, head, z), BOARDS, tuple(x * .8 for x in o.tint), wear, along=(0, 1, 0))
        if o.plank:
            m = 6
            boxes(k, [(a + (b - a) * j / m + .004, v0 + .02, a + (b - a) * (j + 1) / m - .004, head - .015) for j in range(m)], z, z + .02, TIMBER,
                o.tint, wear)
            boxes(k, [(a + .03, v0 + q, b - .03, v0 + q + .13) for q in (.25, o.h * .78)], z + .02, z + .045, TIMBER, o.tint, wear)
        else:
            g = v0 + (head - v0) * (1 - o.light) if o.light else head - s
            levels = [v0 + .2, v0 + .2 + (g - s - v0 - .2) * .48, g - s] if o.light else \
                [v0 + .2, v0 + .2 + (g - v0 - .2) * .42, g]
            boxes(k, [(a, v0 + .015, a + s, head - .01), (b - s, v0 + .015, b, head - .01)], z, z + .036, BOARDS, o.tint, wear)
            rails = [(v0 + .015, levels[0]), (levels[1] - .05, levels[1] + .05), (levels[2], levels[2] + s), (head - s, head - .01)]
            boxes(k, [(a + s, p, b - s, q) for p, q in rails[:3 if not o.light else 4]], z, z + .034, BOARDS, o.tint, wear)
            for p, q in ((levels[0], levels[1] - .05), (levels[1] + .05, levels[2])):
                boxes(k, [(a + s + .035, p + .035, b - s - .035, q - .035)], z, z + .02, BOARDS, light, wear)
            if o.light:
                k.panel((a + s, g, z + .006), (b - s, g, z + .006), (a + s, head - s, z + .006), "glass", DAY, 0)
                boxes(k, [((a + b) / 2 - .012, g, (a + b) / 2 + .012, head - s)], z, z + .026, BOARDS, o.tint, wear)
        hx = b - s / 2 if i == 0 else a + s / 2
        k.box((hx, v0 + 1.02, z + .042), (.045, .2, .012), "metal", (.35, .33, .30), .3)
        k.pipe([(hx, v0 + 1.05, z + .04), (hx, v0 + 1.05, z + .095), (hx + (-.11 if i == 0 else .11), v0 + 1.05, z + .095)], .011, "metal",
            (.55, .53, .5), .3, 6)
    k.box((o.u, v0 - .015, -.01), (u1 - u0 + .24, .045, .2), TIMBER, WOOD, .4)


# ---- roof --------------------------------------------------------------------------------------------------------------
def roof(k, b):
    if b.form == "hip" and b.ends:                                 # two long slopes, and at each end one like those of a square house
        roof(k, replace(b, ends=""))
        for yaw, s in ((270, 1), (90, -1)):
            with k.at((0, 0, s * (b.l - b.w) / 2), yaw):
                roof(k, replace(b, ends="", l=b.w, sides=(1,), gutter=False))
        if k.detail < 2:                                            # caps over hips and ridge
            (x, y), e = b.at(b.run - .02, b.thick + .02), (b.l - b.w) / 2; top = b.at(0, b.thick + .02)[1]
            for s in (-1, 1):
                for q in (-1, 1):
                    k.beam((0, top, s * e), (q * x, y, s * (e + x)), .2, .05, "roofing" if b.cover != "corrugated" else "metal", tuple(c * 1.12 for c in b.roof), .3, up=(0, 1, 0))
        return
    d, L, T = k.detail, b.run, b.thick; wall_s = b.wall_s; sheet = "corrugated" if b.cover in ("corrugated", "tiles") else "foliage" if b.cover == "turf" else "roofing"
    za = -b.l / 2 - (b.gable if "F" in b.ends else 0); zb = b.l / 2 + (b.gable if "B" in b.ends else 0)
    if b.form == "hip":
        za, zb = -b.l / 2 - b.over - .2, b.l / 2 + b.over + .2
    if d == 2:
        for side in b.sides:
            with k.mirror("x") if side < 0 else k.at(), k.using(snow=.55):
                bar(k, b, 0, L, -.02, T + b.sod, za, zb, sheet, b.roof, .3, "t")
                bar(k, b, 0, L, -.02, T, za, zb, b.skin, b.trim, b.wear, "beFB")
        return
    for side in b.sides:
        with k.mirror("x") if side < 0 else k.at():
            under = b.trim if b.skin == BOARDS else b.paint
            bar(k, b, 0, L, -.02, T, za, zb, b.skin, under, b.wear, "be")
            with k.using(snow=.54, cell=.55 if d == 0 else k.cell):
                if b.cover in ("slate", "tiles") and d == 0:       # courses that lap by a slate's or a tile's thickness
                    tiles = b.cover == "tiles"; n = int(round(L / (.34 if tiles else .27))); lap = .034 if tiles else .016; lines = [L * i / n for i in range(n + 1)]
                    if b.knee < L:
                        lines[int(np.argmin([abs(x - b.knee) for x in lines]))] = b.knee
                    for i in range(n):
                        s, e = lines[i], lines[i + 1] + (.05 if i == n - 1 else 0)
                        if tiles or b.form == "hip":
                            tone = tuple(x * k.rand(f"slate{side}{i}", .9, 1.12) for x in b.roof); bar(k, b, s, e, T - .01, T + lap * .6, za, zb, sheet, tone, .25, "te")
                            continue
                        p, q, r = b.at(s, T), b.at(e, T + lap), b.at(e, T - .01)
                        k.panel((*q, zb), (*q, za), (*p, zb), "roofing", tuple(x * k.rand(f"slate{side}{i}", .9, 1.12) for x in b.roof), .25,
                            along=(0, 0, 1))
                        k.panel((*r, zb), (*r, za), (*q, zb), "roofing", b.roof, .25)
                else:
                    low = 0 if b.cover != "turf" else .05
                    bar(k, b, 0, L + .03 - low, T, T + .006 + b.sod, za - .01 + low, zb + .01 - low, sheet, b.roof, .3,
                        "tbeFB" if d == 0 or b.sod else "t")
            if d == 0:
                capped = "metal" if b.cover == "corrugated" else "moulded" if b.cover == "tiles" else "roofing"
                if not b.sod:
                    bar(k, b, 0, .19, T + .024 + (.02 if b.cover == "tiles" else 0), T + .034 + (.03 if b.cover == "tiles" else 0), za, zb, capped, tuple(x * 1.15 for x in b.roof), .3, "tbeFB")
                else:                                              # the log that holds the turf, on pegs
                    q = b.at(L - .05, T + .09); k.cylinder((*q, za + .04), (*q, zb - .04), .085, TIMBER, (.52, .46, .39), .5, 9)
                bar(k, b, L, L + .024, -.07, T - .015, za, zb, b.skin, b.trim, b.wear, "tbeFB")               # fascia
                n = max(2, int(round((b.l - .3) / .8)))
                for i in range(n + 1):                             # rafter tails
                    z = -b.l / 2 + .15 + (b.l - .3) * i / n
                    bar(k, b, wall_s - .12, L - .01, -.13, -.02, z - .032, z + .032, b.skin, under, b.wear, "beFB")
            for e, s in (("F", -1), ("B", 1)):                      # verge: bargeboard, narrower upper board, purlin ends
                if e not in b.ends:
                    continue
                z = za if s < 0 else zb; lo, hi = sorted((z - s * .002, z + s * .03))
                bar(k, b, 0, L + .03, -.11, T + .03 + b.sod, lo, hi, b.skin, b.trim, b.wear)
                if b.ornament:
                    gable_ornament(k, b, z + s * .035, s, side)
                if d == 0:
                    lo, hi = sorted((z + s * .028, z + s * .052)); bar(k, b, 0, L + .035, .045, T + .032 + b.sod, lo, hi, b.skin, b.trim, b.wear)
                    lo, hi = sorted((z - s * .09, z + s * .062)); bar(k, b, 0, L + .04, T + .036 + b.sod, T + .06 + b.sod, lo, hi, b.skin, b.trim, b.wear)
                    lo, hi = sorted((s * b.l / 2 - s * .05, z - s * .003))
                    for q in (0, .5, .96):
                        q = max(q * wall_s, .06); bar(k, b, q, q + .11, -.13, -.02, lo, hi, b.skin, under, b.wear, "rbeFB")
            if b.gutter:
                e = .2 if b.form == "hip" else 0; gutter(k, b, za + .03 + e, zb - .03 - e)


def gable_ornament(k, b, z, s, side):
    """What the Swiss style hung in a gable, on the slope that is being drawn: a tie with braces, teeth along the bargeboard, a spike."""
    top = b.at(0, b.thick)[1]; w = min(b.w * .26, 1.5); tie = b.ridge - w * b.t; at = lambda x, y: (x, y, z)
    if side == b.sides[0] and len(b.sides) == 2:                    # once for both slopes
        k.box((0, top + .22, z), (.09, 1.1, .07), b.skin, b.trim, b.wear, "y")
        k.lathe([(.0, 0), (.055, .03), (.07, .09), (.03, .16), (.045, .2), (0, .42)], b.skin, b.trim, b.wear, 8 if k.detail == 0 else 4, (0, top + .76, z))
        if b.ornament != "finial":
            k.box((0, (tie + top) / 2 - .12, z), (.09, top - tie + .24, .06), b.skin, b.trim, b.wear, "y")
    if b.ornament == "finial":
        return
    k.beam(at(-.02, tie + .03), at(w + .02, tie + .03), .06, .11, b.skin, b.trim, b.wear)
    k.beam(at(.03, tie + .08), at(w * .46, b.ridge - w * .46 * b.t - .08), .05, .08, b.skin, b.trim, b.wear)
    if b.ornament == "carved" and k.detail == 0:
        n = int(b.run / .17)
        for i in range(1, n):
            q = b.at(b.run * i / n, -.11); e = b.at(b.run * (i + .8) / n, -.11); m = b.at(b.run * (i + .4) / n, -.215)
            line = [e, q, m]; area = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(line, line[1:] + line[:1])); line = line if area > 0 else line[::-1]
            k.prism(line, *sorted((z - s * .036, z - s * .008)), b.skin, b.trim, b.wear)


def gutter(k, b, za, zb):
    x, y = b.at(b.run, b.thick - .06); x += .075
    n = 7 if k.detail == 0 else 3; a = np.pi + np.pi * np.arange(n) / (n - 1)
    k.grid([[(x + .062 * np.cos(q), y + .062 * np.sin(q), z) for z in (za, zb)] for q in a[::-1]], "metal", STEEL, .3, both=True)
    if k.detail == 0:
        for z in (za, zb):                                         # stop ends
            p = [(x + .062 * np.cos(q), y + .062 * np.sin(q), z) for q in a]; k.poly(p, "metal", STEEL, .3); k.poly(p[::-1], "metal", STEEL, .3)
    z = b.l / 2 - .22; w = b.w / 2 + .07; f = b.floor
    k.pipe([(x, y - .05, z), (x, y - .16, z), (w, y - .34 - (x - w) * .4, z), (w, f - .25, z), (w + .16, f - .36, z)], .037, "metal", STEEL, .3,
        8 if k.detail == 0 else 3)
    if k.detail == 0:
        for q in (.25, .75):
            k.cylinder((w, f + b.eave * q, z), (w, f + b.eave * q + .03, z), .046, "metal", STEEL, .4, 8)
            k.box((w - .045, f + b.eave * q + .015, z), (.07, .02, .02), "metal", STEEL)


# ---- a complete gabled volume -----------------------------------------------------------------------------------------
def block(k, b, key="main"):
    f, d = b.floor, k.detail; plain = b.skin == BOARDS and b.cladding != "logs"; house = b
    if b.plinth:
        s, tint = b.plinth; top = f + .02
        with k.using(cell=min(k.cell, 1.3) if d == 0 else k.cell):
            k.box((0, (top - 3) / 2, 0), (b.w - .09, top + 3, b.l - .09), s, tint, .35, skip="-y")
    for name in b.walls:
        length = b.w if name in "FB" else b.l; half = length / 2
        top = [(u, f + b.eave + y) for u, y in b.profile()] if name in "FB" else [(-half, f + b.eave), (half, f + b.eave)]
        opens = [o for o in b.opens.get(name, ())]
        if house.weather:                                            # bleached and flaked on one side, sound on the other
            hit = name in house.weather; grey = np.array((.62, .61, .58)); fade = .10 if hit else 0
            b = replace(house, wear=max(.03, house.wear + (.11 if hit else -.07)), paint=tuple(np.array(house.paint) * (1 - fade) * (1 if hit else .95) + grey * fade),
                trim=tuple(np.array(house.trim) * (1 if hit else .97)), casing=tuple(np.array(house.casing) * (1 if hit else .97)) if house.casing else ())
            aged = lambda paint: tuple(np.array(paint) * (1 - fade) * (1 if hit else .95) + grey * fade)
        else:
            aged = tuple
        with face(k, b, name), k.using(shift=(k.rand(f"{key}{name}", 0, 4), 0)):
            holes = [(o.u - o.w / 2, f + o.y, o.u + o.w / 2, f + o.y + o.h) for o in opens] if d == 0 else []
            fields = [(f, f + b.eave, b.cladding, b.paint)]           # (from, to, cladding, paint); the last one goes up to the roof
            if b.upper and b.band:
                fields = [(f, f + b.band + .08, b.cladding, b.paint), (f + b.band + .08, f + b.eave, b.cladding, aged(b.upper))]
            if name in "FB" and b.form != "hip" and (b.peak or b.gable_cladding not in ("", b.cladding)):
                fields.append((f + b.eave, b.ridge, b.gable_cladding or b.cladding, aged(b.peak) if b.peak else fields[-1][3]))
            if len(fields) == 1 and b.cladding == "horizontal":
                wall(k, -half, half, f, top, holes, b.skin, b.paint, b.wear)
            else:
                for i, (y0, y1, cladding, paint) in enumerate(fields):
                    clad(k, b, half, y0, top if i == len(fields) - 1 else [(-half, y1), (half, y1)], holes, cladding, paint, name in "FB")
            if len(fields) > 1 and name in "FB" and fields[-1][0] == f + b.eave and d < 2:       # a board where the gable begins
                boxes(k, [(-half - .02, f + b.eave - .07, half + .02, f + b.eave + .07)], -.01, .05, b.skin, b.trim, b.wear, "-z")
            for i, o in enumerate(opens):
                behind = next(q for q in reversed(fields) if f + o.y + .01 >= q[0]); own = b if behind[3] is b.paint else replace(b, paint=behind[3])
                with k.at((0, 0, .1)) if behind[2] == "logs" and d == 0 else k.at():
                    opening(k, o, own, **dict(depth=.2) if behind[2] == "logs" and d == 0 else {}, key=f"{key}{name}{i}", weather=name in house.weather)
                    if getattr(o, "shutters", False):
                        shutters(k, o, b, 0 if behind[2] != "logs" or d == 0 else .1)
            if d == 0 and plain and len(fields) == 1 and b.cladding == "horizontal":
                repairs(k, b, name, half, opens, f"{key}{name}")
            if d == 2:
                if plain:
                    for s in (-1, 1):
                        if not b.corner:
                            continue
                        k.panel((s * half - .11 if s > 0 else -half, f, .04), (half if s > 0 else -half + .11, f, .04),
                            (s * half - .11 if s > 0 else -half, f + b.eave, .04), BOARDS, b.trim, b.wear)
                continue
            e = .027 if name in "FB" else 0                         # corner boards butt against those of the gables
            doors = sorted((o.u - o.w / 2 - .12, o.u + o.w / 2 + .12) for o in opens if o.y < .3)
            edges = [-half - e, *[x for q in doors for x in q], half + e]
            skip = "-z" if d == 0 else "-z-y+y"
            if plain:
                rise = lambda u: f + b.eave + (0 if name in "RL" else b.rise(u)) - .02
                for s in (-1, 1):
                    a, c = sorted((s * (half + e), s * (half - b.corner)))
                    if b.corner:
                        boxes(k, [(a, f + .1, c, rise(s * half))], -.01, .027, BOARDS, b.trim, b.wear, skip)
                    if d == 0 and name in "FB" and b.form == "gambrel":
                        line = [(u * s, f + b.eave + y - .10) for u, y in b.profile()[3 - 1:]]
                        for (u0, y0), (u1, y1) in zip(line, line[1:]):
                            k.beam((u1, y1, .008), (u0, y0, .008), .032, .15, BOARDS, b.trim, b.wear, up=(s * b.t, 1, 0), caps=False)
                    elif d == 0 and name in "FB" and b.form == "gable":   # frieze under the verge
                        q = np.array([(half - .1, rise(half)), (.0, rise(0) + .0)]); n = np.array((b.t, 1)) / np.hypot(b.t, 1) * .075
                        k.beam((s * (q[0][0] - n[0]), q[0][1] - n[1], .008), (0, q[1][1] - n[1] - .06, .008), .032, .15, BOARDS, b.trim, b.wear,
                            up=(s * b.t, 1, 0), caps=False)
                if (name in "RL" or b.form == "hip") and d == 0:
                    boxes(k, [(-half + .12, f + b.eave - .17, half - .12, f + b.eave - .02)], -.01, .022, BOARDS, b.trim, b.wear)
                if b.band:
                    gaps = sorted((o.u - o.w / 2 - .19, o.u + o.w / 2 + .19) for o in opens if f + o.y - .2 < f + b.band + .12 and f + o.y + o.h + .2 > f + b.band - .1)
                    ee = [-half + .12, *[x for q in gaps for x in q], half - .12]
                    boxes(k, [(p, f + b.band, q, f + b.band + .16) for p, q in zip(ee[::2], ee[1::2])], -.01, .024, BOARDS, b.trim, b.wear, skip)
                    if d == 0:
                        boxes(k, [(p, f + b.band + .16, q, f + b.band + .19) for p, q in zip(ee[::2], ee[1::2])], -.01, .06, BOARDS, b.trim, b.wear,
                            skip)
                boxes(k, [(p, f - .04, q, f + .15) for p, q in zip(edges[::2], edges[1::2]) if q - p > .02], -.06, .034, BOARDS,
                    b.trim if d else tuple(x * .95 for x in b.trim), b.wear + .1, "-z")
                if d == 0:                                             # sloping drip board of the water table
                    for p, q in zip(edges[::2], edges[1::2]):
                        if q - p > .02:
                            k.panel((p, f + .148, .058), (q, f + .148, .058), (p, f + .185, -.002), BOARDS, b.trim, b.wear + .15)
                            k.panel((p, f + .12, .058), (q, f + .12, .058), (p, f + .148, .058), BOARDS, b.trim, b.wear + .15)
                            k.panel((p, f + .12, .03), (q, f + .12, .03), (p, f + .12, .058), BOARDS, b.trim, b.wear)
    roof(k, house); roof_snow(k, house)


def clad(k, b, half, y0, top, holes, cladding, paint, gable):
    """One field of a wall, from y0 up to the line `top`, in boards that lie or stand or in round logs."""
    d = k.detail; y1 = min(y for _, y in top); flat = y1 == max(y for _, y in top); k0 = tuple(x * .55 for x in paint)
    if cladding == "logs":                                          # as far as the courses are level; boards close what is above them
        wall(k, -half + .02, half - .02, y0, top, holes, TIMBER, k0 if d < 2 else paint, .6)
        n = max(1, int(round((y1 - y0) / .22)))
        if d < 2:
            logwall(k, half, y0, n, (y1 - y0) / n, holes, paint, gable)
        if not flat:
            line = lambda u: float(np.interp(u, *zip(*top))) - .01
            m = max(3, int(half * 2 / .2)) if d == 0 else 1; w = 2 * half / m
            for i in range(m) if d == 0 else ():
                u0, u1 = -half + w * i + .006, -half + w * (i + 1) - .006
                if any(a < u1 and c > u0 and hi > y1 for a, lo, c, hi in holes):
                    continue
                inner = [(u, line(u)) for u, _ in top[1:-1] if u0 < u < u1]; lo = y1 - .04 - k.rand(f"gb{gable}{i}", 0, .05)
                tone = tuple(t * k.rand(f"gt{gable}{i}", .85, 1.15) for t in paint)
                points = [(u0, lo), (u1, lo), (u1, max(line(u1), lo + .01)), *inner[::-1], (u0, max(line(u0), lo + .01))]
                k.prism(points, .01, .07 + .012 * (i % 2), TIMBER, tone, .5)
        return
    wall(k, -half, half, y0, top, holes, b.skin, paint, b.wear, upright=cladding == "vertical")
    if cladding == "vertical" and d == 0:                           # battens over the joints, broken off at openings
        n = max(2, int(round(half * 2 / .26)))
        for i in range(1, n):
            u = -half + 2 * half * i / n; cut = sorted((lo - .18, hi + .18) for a, lo, c, hi in holes if a - .13 < u < c + .13); y = y0 + .15 * (y0 == b.floor)
            for lo, hi in [*cut, (1e9, 1e9)]:
                end = min(lo, float(np.interp(u, *zip(*top))) - .03)
                if end - y > .1:
                    k.box((u, (y + end) / 2, .012), (.045, end - y, .028), b.skin, tuple(x * k.rand(f"batten{i}", .94, 1.05) for x in paint), b.wear, along="y", skip="-z-y+y")
                y = max(y, hi)


def shutters(k, o, b, z=0):
    """A pair of ledged shutters, hooked open beside a window."""
    w, g = o.w * .46, .07 if b.frames == "slim" else .12; v0, v1 = b.floor + o.y, b.floor + o.y + o.h
    for s in (-1, 1):
        a = o.u + s * (o.w / 2 + g + .02 + w / 2)
        if k.detail == 2:
            k.panel((a - w / 2, v0, z + .05), (a + w / 2, v0, z + .05), (a - w / 2, v1, z + .05), b.skin, b.shutter, b.wear); continue
        k.box((a, (v0 + v1) / 2, z + .03), (w, o.h, .03), b.skin, b.shutter, b.wear, "y", "-z")
        if k.detail == 0:
            for q in (.16, .84):
                k.box((a, v0 + o.h * q, z + .055), (w - .06, .09, .022), b.skin, tuple(x * .92 for x in b.shutter), b.wear, "x", "-z")
                k.box((a - s * (w / 2 - .09), v0 + o.h * q, z + .07), (.2, .028, .008), "metal", (.2, .2, .2), .5, skip="-z")
            for j in range(1, 4):
                k.box((a - w / 2 + w * j / 4, (v0 + v1) / 2, z + .0455), (.006, o.h - .02, .002), b.skin, tuple(x * .5 for x in b.shutter), b.wear, "y", "-z")


def chimney(k, x, z, top, base, size=(.62, .62), pots=2, surface="concrete", tint=(.60, .33, .25)):
    """Brick stack from `base` inside the roof to `top`."""
    w, l = size
    k.box((x, (top + base) / 2, z), (w, top - base, l), surface, tint, .35, skip="-y" + ("+y" if k.detail == 2 else ""),
        cell=.7 if k.detail == 0 else None)
    if k.detail == 2:
        k.box((x, top, z), (w + .12, .16, l + .12), "concrete", (.5, .49, .47), .4)
        return
    k.box((x, top - .22, z), (w + .1, .09, l + .1), surface, tint, .35)
    k.box((x, top + .04, z), (w + .16, .1, l + .16), "concrete", (.56, .55, .53), .4)
    for i in range(pots):
        q = z + (i - (pots - 1) / 2) * .28
        k.lathe([(.10, 0), (.115, .03), (.085, .1), (.08, .3), (.1, .32), (.1, .36), (.07, .36), (.065, .2), (0, .2)] if k.detail == 0 else [(.1, 0),
            (.09, .36), (0, .36)],
                "moulded", (.50, .30, .22), .4, 10 if k.detail == 0 else 5, (x, top + .08, q))
    if k.detail == 0:
        for s in (-1, 1):
            pillow(k, (x + s * (w / 2 - .02), top + .09, z), (.17, l + .1), .05, f"chimney{s}")


def flue(k, x, z, top, base, radius=.09):
    """Steel stove pipe with a collar and a cowl."""
    n = (12, 6, 3)[k.detail]
    k.cylinder((x, base, z), (x, top, z), radius, "metal", (.5, .5, .5), .5, n, caps=k.detail > 0)
    if k.detail == 2:
        return
    k.lathe([(0, top + .10), (radius * 2.1, top + .08), (radius * 2.1, top + .10), (0, top + .24)], "metal", (.45, .45, .45), .5, n, (x, 0, z))
    if k.detail == 0:
        for q in np.arange(base + .5, top, .75):
            k.cylinder((x, q, z), (x, q + .05, z), radius + .012, "metal", (.5, .5, .5), .4, n)
        for i in range(3):
            t = i * 2.094; k.box((x + np.cos(t) * radius, top + .04, z + np.sin(t) * radius), (.018, .14, .018), "metal", (.4, .4, .4), .5)


# ---- stairs, decks and rails --------------------------------------------------------------------------------------------
def fence(k, points, height=.95, style="h", tint=WHITE, surface=BOARDS, wear=.35, spacing=1.5, foot=.12):
    """Wooden rail along deck level points: 'h' has two boards, 'v' has balusters."""
    d = k.detail; p = [np.array(q, float) for q in points]; up = np.array((0, 1.0, 0))
    if d == 2:
        for a, b in zip(p, p[1:]):
            k.beam(a + up * height, b + up * height, .07, .09, surface, tint, wear, caps=False)
            k.beam(a + up * height * .45, b + up * height * .45, .03, .15, surface, tint, wear, caps=False)
        return
    posts = []
    for a, b in zip(p, p[1:]):
        along = (b - a) / np.linalg.norm(b - a); n = max(1, int(np.ceil(np.linalg.norm(b - a) / spacing - .01)))
        posts += [a + (b - a) * i / n for i in range(n)]
        k.beam(a + up * height - along * .05, b + up * height + along * .05, .10, .042, surface, tint, min(1, wear + .3), caps=d == 0)       # hands wear it bare
        if d == 0 and abs(along[1]) < .01 and max(abs(along)) > .999:
            m = int(np.linalg.norm(b - a) / .55) + 1                                    # what the last hands left on the rail
            for i in range(m):
                w = np.linalg.norm(b - a) / m; c = a + along * w * (i + .5) + up * (height + .021); s = w * k.rand(f"rail{c[0]:.2f}{c[2]:.2f}", .3, 1.05)
                if k.rand(f"railsnow{c[0]:.2f}{c[2]:.2f}") < .7:
                    pillow(k, c, (s, .075) if abs(along[0]) > .5 else (.075, s), k.rand(f"rt{c[0]:.2f}", .025, .07), "rail")
        if style == "h" or d == 1:
            for h in (.32, .64) if d == 0 else (.48,):
                k.beam(a + up * height * h, b + up * height * h, .026, .12, surface, tint, wear, caps=False)
        else:
            k.beam(a + up * .1, b + up * .1, .045, .06, surface, tint, wear, caps=False); m = int(np.linalg.norm(b - a) / .135)
            for i in range(1, m):
                q = a + (b - a) * i / m; k.box(q + up * (height / 2 + .03), (.03, height - .1, .03), surface, tint, wear, "y", "-y+y")
    for q in posts + [p[-1]]:
        k.box(q + up * (height + .04 - foot) / 2, (.075, height - .04 + foot, .075), surface, tint, wear, "y", "-y+y" if d else "-y")


def steps(k, width, top, tint=WOOD, rail="h", railtint=WHITE, low=-.35, rise=.18, run=.27, sides=(-1, 1)):
    """Wooden flight from the origin edge (at height `top`) down towards +Z into the ground."""
    n = int(np.ceil((top - low) / rise)); h, l = n * rise, n * run
    if k.detail == 2:
        with k.using(snow=.4):                                      # a ramp would turn white; treads do not
            k.beam((0, top - .12, 0), (0, top - h - .12, l), width, .16, TIMBER, tint, .4)
    else:
        for i in range(1, n):
            k.box((0, top - i * rise - .02, i * run - run / 2 + .02), (width - .06, .042, run + .04), TIMBER, tint, .45, "x",
                "" if k.detail == 0 else "-x+x")
            if k.detail == 0 and top - i * rise > .05:
                for s in (-1, 1):                                     # trodden bare in the middle
                    w = (width - .1) * k.rand(f"tw{i}{s}", .16, .34); z = i * run - run / 2 + .02
                    pillow(k, (s * (width / 2 - .05 - w / 2), top - i * rise, z), (w, run - .02), k.rand(f"ts{i}{s}", .05, .10), f"tread{i}{s}")
                pillow(k, (0, top - i * rise, i * run - run + .07), (width * .6, .07), .03, f"tread{i}")
        for s in (-1, 1):
            k.beam((s * (width / 2 - .025), top - .14, -.02), (s * (width / 2 - .025), top - h - .14, l), .05, .26, TIMBER, tint, .45,
                caps=k.detail == 0)
    if rail:
        e = (top + .05) / rise * run
        for s in sides:
            fence(k, [(s * (width / 2 + .02), top - .08, .02), (s * (width / 2 + .02), -.12, e)], .98, "h", railtint, foot=.2)


def deck(k, x0, x1, z0, z1, top, tint=WOOD, posts=(), depth=-3.0, post=.13, plank=.145):
    """Planked platform on beams and posts [(x, z), ...]."""
    w, l, cx, cz = x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2
    if k.detail:
        k.box((cx, top - .12, cz), (w, .24, l), TIMBER, tint, .4, "x")
    else:
        n = max(1, int(round(l / plank)))
        for i in range(n):
            g = k.rand(f"plank{i}", 0, .025)
            k.box((cx + g - .012, top - .02 - g * .15, z0 + l * (i + .5) / n), (w + .05, .04, l / n - .011), TIMBER,
                tuple(t * k.rand(f"tone{i}", .85, 1.08) for t in tint), .45, "x", "-y", cell=9)
        boxes3 = [((cx, top - .14, z), (w, .2, .06)) for z in (z0 + .05, z1 - .05)] + [((x, top - .14, cz),
            (.06, .2, l - .16)) for x in np.linspace(x0 + .04, x1 - .04, max(2, int(w / .8) + 1))]
        for c, s in boxes3:
            k.box(c, s, TIMBER, tint, .45, "x" if s[0] > s[2] else "z")
    for x, z in posts:
        k.box((x, (top - .1 + depth) / 2, z), (post, top - .1 - depth, post), TIMBER, tint, .45, "y", "-y+y")


def entrance(k, u, floor, stair="left", width=1.7, depth=1.35, rail="h", railtint=WHITE, tint=WOOD, flight=1.05):
    """Landing at a door and a flight of steps, in a wall frame."""
    a, b, top = u - width / 2, u + width / 2, floor - .02; p = .07
    deck(k, a, b, .06, depth, top, tint, [(a + p, depth - p), (b - p, depth - p), (a + p, .2), (b - p, .2)])
    if k.detail < 2:
        s = 1 if stair == "left" else -1
        pillow(k, (u + s * (width / 2 - .24), top, depth * .5 + .1), (.34, depth - .35), .11, "landing")      # swept into the corner
        pillow(k, (u + s * .1, top, depth - .16), (width - .55, .2), .07, "landing2")
    ends = {"left": ((a, depth / 2 + .05), 270, [(a, depth), (b, depth), (b, .1)]),
        "right": ((b, depth / 2 + .05), 90, [(b, depth), (a, depth), (a, .1)]),
            "out": ((u, depth), 0, None)}
    (x, z), yaw, line = ends[stair]
    w = depth - .16 if stair != "out" else flight
    y = lambda q: (q[0], top, q[1])
    if line:
        fence(k, [y(q) for q in line], .98, rail, railtint)
    else:
        for s in (-1, 1):
            side = u + s * width / 2; pts = [(side, .1), (side, depth)] + ([(u + s * flight / 2, depth)] if width - flight > .3 else [])
            fence(k, [y(q) for q in pts], .98, rail, railtint)
    with k.at((x, 0, z), yaw):
        steps(k, w, top, tint, rail, railtint)


# ---- things round the house ---------------------------------------------------------------------------------------------
def lamp(k, u, y, lit=.55):
    """Outdoor light in a wall frame."""
    if k.detail:
        return
    k.box((u, y, .02), (.09, .16, .035), "metal", (.18, .18, .18), .2)
    k.pipe([(u, y + .02, .03), (u, y + .06, .12), (u, y + .02, .16)], .012, "metal", (.18, .18, .18), .2, 6)
    k.lathe([(0, .0), (.04, .01), (.055, .05), (.045, .12), (.09, .125), (.03, .19), (0, .2)], "metal", (.18, .18, .18), .2, 10, (u, y - .15, .16))
    k.lathe([(.047, .012), (.062, .05), (.05, .118)], "glass", WARM, lit, 10, (u, y - .15, .16))


def oil_tank(k, u, y=0.0, length=1.5, tint=(.42, .50, .46)):
    """Heating oil tank on a timber stand beside a wall; the stand reaches down into the rock."""
    r, z, h = .42, .62, 1.05; n = (16, 8, 5)[k.detail]
    dome = [(0, 0), (r * .6, .03), (r * .92, .10), (r, .2)] if k.detail == 0 else [(0, 0), (r, .12)]
    k.lathe(dome + [(q, length - t) for q, t in dome[::-1]], "painted-steel", tint, .35, n, (u - length / 2, y + h + r, z), (1, 0, 0))
    for s in (-1, 1):
        x = u + s * length * .3; k.box((x, y + h, z), (.14, .16, .9), TIMBER, GREYWOOD, .5)
        for q in (-1, 1):
            k.box((x, (y + h - 3) / 2, z + q * .34), (.12, y + h + 3, .12), TIMBER, GREYWOOD, .5, "y", "-y+y")
    if k.detail == 0:
        k.cylinder((u, y + h + 2 * r - .02, z), (u, y + h + 2 * r + .1, z), .07, "metal", STEEL, .3, 10)
        k.pipe([(u + .5, y + h + 2 * r - .05, z), (u + .5, y + h + 2 * r + .35, z), (u + .5, y + h + 2 * r + .35, z + .14),
            (u + .5, y + h + 2 * r + .26, z + .14)], .02, "metal", STEEL, .3, 6)
        k.pipe([(u - .55, y + h + .06, z), (u - .55, y + h - .15, z), (u - .55, y + h - .15, -.05)], .014, "metal", (.6, .42, .3), .3, 6)
        pillow(k, (u - .15, y + h + 2 * r - .06, z), (length - .55, .5), .13, "tank")


def dish(k, u, y):
    if k.detail == 2:
        return
    a = np.array((.35, .22, .9)); a /= np.linalg.norm(a); c = np.array((u, y, .34)); n = 18 if k.detail == 0 else 7
    prof = [(0, 0), (.2, .025), (.38, .09), (.385, .095), (.37, .095), (.2, .037), (0, .012)] if k.detail == 0 else [(0, 0), (.38, .09), (0, .012)]
    k.lathe(prof, "moulded", (.72, .73, .72), .25, n, c, a)
    k.pipe([(u, y - .3, 0), (u, y - .3, .24), c], .02, "metal", STEEL, .3, 6 if k.detail == 0 else 3)
    if k.detail == 0:
        k.pipe([c + (0, -.36, .1), c + a * .42 + (0, -.06, 0)], .011, "metal", STEEL, .3, 5)
        k.cylinder(c + a * .38, c + a * .47, .03, "moulded", (.3, .3, .3), .2, 8)


def firewood(k, x0, x1, z, base, height, length=.42, radius=.062):
    """Stacked split logs, their ends facing +Z, between two stakes."""
    if k.detail:
        c = ((x0 + x1) / 2, base + height * .47, z); k.box(c, (x1 - x0, height * .94, length), TIMBER, (.50, .39, .28), .4, "x", "-y")
    else:
        rows = int(height / (radius * 1.74)); n = int((x1 - x0) / (radius * 2))
        for r in range(rows):
            for i in range(n - r % 2):
                q = f"log{r}/{i}"; x = x0 + radius * (2 * i + 1 + r % 2) + k.rand(q + "x", -.006, .006); y = base + radius * (1 + 1.74 * r)
                e = k.rand(q + "z", -.04, .04)
                kind = k.rand(q + "k"); t = np.arange(7) / 7 * 2 * np.pi + k.rand(q + "t", 0, 6.28); R = radius * k.rand(q + "r", .93, 1.12)
                if kind < .6:                                          # split billets are wedges
                    t = np.array((0, .5, 1.0, 1.5, 2.1, 3.4, 4.9)) + k.rand(q + "t", 0, 6.28)
                rim = np.stack([np.cos(t) * R, np.sin(t) * R], 1) * (1 if kind >= .6 else 1.04)
                s = k.rand(q + "c", .8, 1.12); end = (.88 * s, .70 * s, .50 * s)
                bark = (.42 * s, .35 * s, .29 * s) if kind > .35 else (.74 * s, .58 * s, .42 * s)
                front = [(x + a, y + b, z + length / 2 + e) for a, b in rim]; k.poly(front, TIMBER, end, .2, along=(1, .3, 0))
                back = [(x + a, y + b, z - length / 2) for a, b in rim]
                if i in (0, n - 1 - r % 2) or r == rows - 1:            # only outer logs show their sides
                    k.grid([front + front[:1], back + back[:1]][::1], TIMBER, bark, .5, 50)
                else:
                    k.grid([front + front[:1], [(a, b, c - .14) for a, b, c in front + front[:1]]], TIMBER, bark, .5, 50)
        k.panel((x0, base, z + .02), (x1, base, z + .02), (x0, base + height * .9, z + .02), TIMBER, (.16, .12, .09), .5)     # dark between the logs
        pillow(k, ((x0 + x1) / 2, base + rows * radius * 1.74 + radius * .15, z), (x1 - x0 + .04, length + .1), .13, "wood")
        k.box(((x0 + x1) / 2, base - .04, z), (x1 - x0 + .2, .08, length * .8), TIMBER, GREYWOOD, .5, "x")
    for x in (x0 - .04, x1 + .04):
        k.box((x, base + (height - .5) / 2, z), (.07, height + .7, .07), TIMBER, GREYWOOD, .5, "y", "-y")


def barrel(k, x, y, z, tint=WOOD, h=.82, r=.28):
    n = (14, 7, 4)[k.detail]
    k.lathe([(r * .84, 0), (r * .95, h * .25), (r, h * .5), (r * .95, h * .75), (r * .84, h), (r * .78, h), (r * .78, h - .04),
        (0, h - .04)] if k.detail == 0 else [(r * .86, 0), (r, h / 2), (r * .86, h), (0, h)],
            TIMBER, tint, .4, n, (x, y, z))
    if k.detail == 0:
        for q in (.1, .3, .7, .9):
            w = r * (.84 + .16 * (1 - (2 * q - 1) ** 2)) + .004
            k.cylinder((x, y + h * q - .02, z), (x, y + h * q + .02, z), w, "metal", (.4, .36, .33), .6, n, caps=False)


def buoy(k, x, y, z, r=.15, tint=(.80, .34, .12)):
    n = (12, 6, 3)[k.detail]; t = np.linspace(0, np.pi, (9, 5, 3)[k.detail])
    k.lathe([(r * np.sin(q) if 0 < i < len(t) - 1 else 0, -r * np.cos(q)) for i, q in enumerate(t)], "moulded", tint, .3, n, (x, y, z), crease=60)


def hood(k, u, y, width=1.5, out=.9, b=None, posts=0.0):
    """Small gabled canopy over a door on two brackets, in a wall frame; `posts` is the deck level when it stands on posts."""
    h = Block(width, out + .3, y, 0, 32, b.paint, b.trim, b.roof, "felt", .16, .10, walls="", plinth=None, snow=(.14, 1, 1), thick=.08, ends="B",
        wear=b.wear)
    with k.at((u, 0, out / 2 - .15)):
        roof(k, h); roof_snow(k, h)
        if k.detail < 2:
            k.poly([(-width / 2, y + .02, h.l / 2 - .03), (width / 2, y + .02, h.l / 2 - .03), (0, h.ridge, h.l / 2 - .03)], BOARDS, b.paint, b.wear,
                along=(1, 0, 0))
            k.box((0, y - .02, h.l / 2 - .06), (width + .1, .12, .1), BOARDS, b.trim, b.wear)
    for s in (-1, 1):
        x = u + s * (width / 2 - .06)
        k.box((x, y - .02, out / 2 - .05), (.08, .1, out - .1), BOARDS, b.trim, b.wear, "z")
        if posts:
            k.box((x, (posts + y) / 2, out - .1), (.12, y - posts, .12), BOARDS, b.trim, b.wear, "y")
            if k.detail == 0:
                for q, t in ((posts + .12, .24), (y - .13, .07)):
                    k.box((x, q, out - .1), (.17, t, .17), BOARDS, b.trim, b.wear)
                k.beam((x - s * .04, y - .42, out - .1), (x - s * .42, y - .06, out - .1), .05, .09, BOARDS, b.trim, b.wear)
        elif k.detail == 0:
            k.box((x, y - .38, .035), (.08, .8, .07), BOARDS, b.trim, b.wear, "y")
            k.beam((x, y - .7, .05), (x, y - .08, out - .2), .06, .08, BOARDS, b.trim, b.wear)


def vents(k, spots, y):
    """Grilles in the plinth, in a wall frame."""
    if k.detail == 0:
        for u in spots:
            k.box((u, y, -.035), (.42, .26, .03), "metal", (.35, .36, .37), .4, skip="-z")
            for i in range(4):
                k.box((u, y - .08 + i * .055, -.015), (.36, .02, .02), "metal", (.5, .5, .5), .4, skip="-z")


# ---- the church and the hut; the other houses are definitions, drawn by generators/house.py --------------------------------
def spire(k, half, y, apex, tint, eave=.32, wear=.3, wind=(1, 0)):
    """Square pyramid that flares at its foot, in shingle courses, with lead rolls on the hips and what snow can cling to it."""
    H = apex - y; prof = lambda t: (half + eave) * (1 - t) * (1 - .42 * smooth(0, .16, t)); d = k.detail
    n = (34, 5, 3)[d]; q = lambda r, yy: [np.array(c) for c in ((r, yy, r), (r, yy, -r), (-r, yy, -r), (-r, yy, r))]
    ts = np.linspace(0, 1, n + 1) if d != 2 else np.array((0, .16, .5, 1))
    for i, (a, b) in enumerate(zip(ts, ts[1:])):
        lap = .02 if d == 0 else 0; r0, r1 = prof(a) + lap, max(prof(b), .03); lo, hi = q(r0, y + H * a), q(r1, y + H * b); under = q(r0 - .03, y + H * a)
        for j in range(4):
            c, e, f, g = lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]; m = max(1, int(2 * r0 / .34)) if d == 0 else 1
            seam = [0, *[(x + k.rand(f"cut{i}{j}{x}", -.3, .3)) / m for x in range(1, m)], 1]
            for x, (u, v) in enumerate(zip(seam, seam[1:])):
                tone = tuple(t * k.rand(f"sh{i}{j}{x}", .78, 1.18) for t in tint); drop = np.array((0, k.rand(f"sd{i}{j}{x}", -.028, .008) if d == 0 and i else 0, 0))
                p0, p1 = c + (e - c) * u + drop, c + (e - c) * v + drop
                with k.using(snow=.35):
                    k.poly([p0, p1, g + (f - g) * v, g + (f - g) * u], "roofing", tone, wear, along=e - c)
                if d == 0 and i:                                        # butt of the shingle
                    s0, s1 = under[j], under[(j + 1) % 4]; k.poly([s0 + (s1 - s0) * u + drop, s0 + (s1 - s0) * v + drop, p1, p0], "roofing", tone, wear)
    r = prof(0); k.poly(q(r + (.02 if d == 0 else 0), y)[::-1], BOARDS, WHITE, .2)
    hips = (.13, .17, .22, .5, .985)
    for c in range(4 if d == 0 else 0):
        k.pipe([q(prof(t) + .02, y + H * t + .01)[c] for t in hips], .026, "metal", (.58, .59, .60), .5, 6)
    out = ((1, 0, 0), (0, 0, -1), (-1, 0, 0), (0, 0, 1)); w = np.array((wind[0], 0, wind[1])) / np.hypot(*wind)
    # the steep faces shed everything; only the flared foot holds snow, thinning out to nothing where it steepens
    T, U = np.meshgrid(np.linspace(-.004, .19, 34) if d == 0 else (-.004, .02, .06, .11, .16) if d == 1 else (-.004, .05, .14), np.linspace(0, 1, (41, 7, 3)[d]), indexing="ij")
    rr = np.interp(np.maximum(T, 0), ts, [prof(t) for t in ts]) + .035
    for j, o in enumerate(out):
        face_, lee = np.array(o, float), -float(np.dot(o, w)); ragged = noise(k, f"sp{j}", U * 3.2, T * 0) - .5, noise(k, f"sq{j}", U * 11, T * 18) - .5
        g = (.088 + .022 * lee + .06 * ragged[0] + (.035 * ragged[1] if d == 0 else 0) - T) * 12
        h = (.13 - .6 * np.clip(T, 0, .16)) * smooth(-.05, .95, g) * (.7 + .6 * noise(k, f"sr{j}", T * 20, U * 4)) + .008; h = np.where(T < 0, -.03, h)
        a, b = (np.array([q(1, 0)[(j + x) % 4] * (1, 0, 1) for x in (0, 1)]))
        def lay(h):
            p = (a + (b - a) * U[..., None]) * rr[..., None] + face_ * (h * .5)[..., None]; p[..., 1] += y + H * np.maximum(T, 0) + .02 + h * .9; return p
        cut(k, lay(h), lay(h * 0 - .06), g)
    if d:
        return
    for (x0, z0), (x1, z1) in (((r, r), (r, -r)), ((r, -r), (-r, -r)), ((-r, -r), (-r, r))):
        k.icicles((x0, y + .01, z0), (x1, y + .01, z1), .45, f"spire{x0:.1f}{z0:.1f}", .09, .45)


def lucarne(k, r, y, w=.46, h=.62, white=WHITE, slate=SLATE):
    """Small gabled louvre high on a spire, looking to -Z; `r` is the half width of the spire at its sill."""
    if k.detail == 2:
        return
    z0, z1, t = -r - .10, -r + .55, .42; a = w / 2
    k.prism([(-a, y), (a, y), (a, y + h), (0, y + h + t), (-a, y + h)], z0, z1, BOARDS, white, .3)
    for s in (-1, 1):
        k.beam((s * (a + .10), y + h - .13, (z0 + z1) / 2 - .05), (0, y + h + t + .03, (z0 + z1) / 2 - .05), z1 - z0 + .1, .045, "roofing", slate, .3, up=(s * t, a, 0), caps=k.detail == 0)
    if k.detail == 0:
        # snow on its little roof, heaped against the face of the spire behind it
        X, Z = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(1, 0, 8)); X, Z = X * (a + .07), Z * (z1 - z0 - .12) + z0 - .06
        th = np.sqrt(np.clip(1 - (X / (a + .07)) ** 4, 0, 1)) * (.035 + .16 * smooth(z0 + .25, z1 - .3, Z)) * smooth(z0 - .08, z0 + .05, Z) * (.7 + .6 * noise(k, f"lu{r:.2f}", X * 5 + 9, Z * 4 + 90))
        sheet(k, np.stack([X, y + h + t + .055 - np.sqrt(X * X + .0015) * t / a + th - .02, Z], -1))
        k.panel((a - .09, y + .08, z0 - .004), (-a + .09, y + .08, z0 - .004), (a - .09, y + h, z0 - .004), BOARDS, (.16, .16, .16), .3)
        for i in range(5):
            k.box((0, y + .13 + i * .10, z0 - .015), (w - .17, .03, .05), BOARDS, tuple(x * .8 for x in white), .35)
        k.box((0, y - .02, z0 - .03), (w + .1, .05, .14), BOARDS, white, .3); pillow(k, (0, y + .005, z0 - .05), (w + .04, .09), .06, f"luc{r:.2f}")


def church(k):
    """White village church: west tower with a spire, nave and a lower chancel."""
    white, f, slate = (.87, .865, .835), .75, SLATE
    tall = lambda u, **kw: Win(u, 1.15, 1.0, 2.75, 2, 4, arch=.85, **kw)
    base = dict(paint=white, trim=(.90, .895, .87), roof=slate, cover="slate", plinth=("masonry", (.54, .53, .52)), wear=.16, weather="LF", lived=False, band=.76)
    nave = Block(7.0, 9.4, f, 4.6, 50, over=.42, gable=.38, snow=(.23, 1.0, .6), gutter=True, slides=((1, .9, 3.3, 2.9),), ice=(.45, .3), opens={
        "R": [tall(u) for u in (-3.0, 0, 3.0)], "L": [tall(u) for u in (-3.0, 0, 3.0)], "B": [], "F": [Win(-2.55, 1.15, .7, 1.9, 1, 3, arch=.6),
            Win(2.55, 1.15, .7, 1.9, 1, 3, arch=.6)]}, **base)
    d = k.detail
    with k.at((0, 0, .4)):
        block(k, nave, "nave")
        for name in "RL":                                            # pilaster boards between the windows
            with face(k, nave, name):
                if d < 2:
                    boxes(k, [(u - .075, f + .95, u + .075, f + nave.eave - .17) for u in (-1.5, 1.5)], -.01, .026, BOARDS, nave.trim, .2, "-z-y+y")
                vents(k, (-3.0, 0, 3.0), .42)
    chancel = Block(4.8, 4.2, f, 3.7, 50, over=.34, gable=.32, walls="RLB", ends="B", ice=(.4, .3), snow=(.22, 1.0, .65), melt=((-1.0, .2, .46),), opens={
        "B": [Win(0, 1.3, 1.1, 2.6, 2, 4, arch=.95)], "R": [Win(-.3, 1.2, .8, 2.0, 2, 3, arch=.65, lit=.4)], "L": [Win(1.0, 1.2, .8, 2.0, 2, 3, arch=.65),
            Door(-.75, .85, 2.0, (.30, .13, .09), light=0)]}, **base)
    with k.at((0, 0, 6.6)):
        block(k, chancel, "chancel"); chimney(k, -1.0, .2, chancel.ridge + .3, chancel.ridge - 2.2, (.55, .55), 1); things.roof_ladder(k, chancel, -1, .95)
        with face(k, chancel, "L"):
            entrance(k, -.75, f, "out", 1.4, .95, "", GREYWOOD, flight=1.2); lamp(k, -.05, f + 2.0); things.shovel(k, -1.72, .08)
        with face(k, chancel, "B"):
            things.meter(k, -1.75, 2.0, f + 3.7, .4); things.hatch(k, 1.45, .36, .75, .42)
    # tower: a square shaft; the walls have no gable, so they are drawn here
    h, H = 1.6, 8.9; z = -5.55; w = Block(2 * h, 2 * h, f, H, 0, white, base["trim"], slate, wear=.22, lived=False)
    bell = lambda: Win(0, 6.75, 1.05, 1.6, 1, 1, arch=.7, louvre=True)
    opens = {"F": [Door(0, 1.55, 3.0, (.30, .13, .09), leaves=2, light=0, arch=.75), Win(0, 4.58, .74, 1.25, 2, 2, arch=.55), bell()],
             "R": [Win(0, 1.9, .7, 1.7, 1, 3, arch=.55), bell()], "L": [Win(0, 1.9, .7, 1.7, 1, 3, arch=.55), bell()], "B": [bell()]}
    with k.at((0, 0, z)):
        k.box((0, (f - 2.98) / 2, 0), (2 * h - .05, f + 3.02, 2 * h - .05), "masonry", (.54, .53, .52), .3, skip="-y", cell=1.2 if d == 0 else None)
        for name in "FBRL":
            with face(k, w, name), k.using(shift=(k.rand("tower" + name, 0, 4), 0)):
                holes = [(o.u - o.w / 2, f + o.y, o.u + o.w / 2, f + o.y + o.h) for o in opens[name]] if d == 0 else []
                wall(k, -h, h, f, [(-h, f + H), (h, f + H)], holes, BOARDS, white, .27 if name in "LF" else .13)
                for i, o in enumerate(opens[name]):
                    opening(k, o, w, .12, f"tower{name}{i}", name in "LF")
                e = .03 if name in "FB" else 0; skip = "-z" if d == 0 else "-z-y+y"
                if d == 2:
                    continue
                for s in (-1, 1):
                    a, c = sorted((s * (h + e), s * (h - .16))); boxes(k, [(a, f + .1, c, f + H)], -.01, .03, BOARDS, w.trim, .17, skip)
                boxes(k, [(-h - e, f + 6.0, h + e, f + 6.2)], -.01, .05, BOARDS, w.trim, .17, skip)
                boxes(k, [(-h - e - .06, f + 6.2, h + e + .06, f + 6.26)], -.01, .10, BOARDS, w.trim, .17, "-z")
                for i in range(4 if d == 0 else 0):                    # snow left along the string course
                    if k.rand(f"ledge{name}{i}") < .75:
                        pillow(k, (-h + 2 * h * (i + .5) / 4, f + 6.26, .05), (k.rand(f"lw{name}{i}", .35, .85), .10), k.rand(f"lt{name}{i}", .03, .08), f"ledge{name}{i}")
                boxes(k, [(-h - e, f + H - .28, h + e, f + H)], -.01, .05, BOARDS, w.trim, .17, skip)
                gap = .9 if name == "F" else 0
                for a, c in ([(-h - e, -gap), (gap, h + e)] if gap else [(-h - e, h + e)]):
                    boxes(k, [(a, f - .04, c, f + .17)], -.05, .04, BOARDS, w.trim, .2, "-z")
        apex = 16.3; spire(k, h, f + H - .02, apex, slate, wind=(-1, -.3)); foot = f + H - .02; up = .30
        for yaw in (0, 90, 180, 270):
            with k.at(yaw=yaw):
                lucarne(k, (h + .32) * (1 - up) * .58, foot + (apex - foot) * up, white=w.trim, slate=slate)
        if d < 2:
            for s in (-1, 1):                                         # cornice blocks under the spire's foot
                for t in np.linspace(-h + .15, h - .15, 7) if d == 0 else ():
                    k.box((t, f + H - .12, s * (h + .15)), (.09, .16, .26), BOARDS, w.trim, .17)
                    k.box((s * (h + .15), f + H - .12, t), (.26, .16, .09), BOARDS, w.trim, .17)
        dark = (.24, .23, .20); n = (12, 6, 3)[d]
        k.cylinder((0, apex - .5, 0), (0, apex + .12, 0), .10, "metal", dark, .4, n, top=.05)
        if d < 2:
            buoy(k, 0, apex + .16, 0, .13, (.62, .50, .22))
        k.box((0, apex + .72, 0), (.075, 1.2, .06), "metal", dark, .3, "y"); k.box((0, apex + .88, 0), (.62, .075, .06), "metal", dark, .3)
        with face(k, w, "F"):
            for i in range(6 if d < 2 else 2):                         # stone steps
                y = f - .03 - i * .165; zz = 1.25 + i * .33
                k.box((0, y - .55, zz / 2), (2.6 + i * .3, 1.1, zz), "masonry" if i > 5 else "concrete", (.60, .59, .58), .35, skip="-y-z")
                if d == 0 and i < 5:
                    for s in (-1, 1):
                        pillow(k, (s * (1.0 + i * .14), y, zz - .17 if i else .7), (.55, .28 if i else .9), .06, f"st{i}{s}")
            for s in (-1, 1):
                lamp(k, s * 1.38, f + 2.5)
                k.rail([(s * 1.22, f - .03, .15), (s * 1.22, f - .03, 1.2), (s * 1.22, -.12, 1.2 + 5 * .33)], .95, 1.3, "metal", (.22, .22, .23), .3,
                    2)
            hood(k, 0, f + 3.32, 2.3, 1.15, replace(w, paint=white, snow=(.2, 1, 1), ice=(.3, .3))); things.scraper(k, -.95, f - .03, 1.05)
        with face(k, w, "R"):
            things.sign(k, 1.0, f + 1.35, .62, .85)
    lie = drifts(k, [(-3.5, -4.3, 3.5, 5.1), (-2.4, 4.9, 2.4, 8.7), (-1.6, -7.15, 1.6, -4)], (-1, -.35), .95, 1.6,
        [([(0, -8.7), (.1, -9.5), (.4, -10.7)], .9), ([(-4.2, 5.85), (-4.8, 6.3), (-5.2, 7.4)], .5)], [([(4.15, 1.7), (4.15, 3.3)], .85, .75)])
    lumps(k, lie, [(4.3, 1.5), (4.3, 3.6)], .5, 11, "fall", .18)


def logwall(k, half, y0, rows, step, holes, tint, odd, over=.24):
    """Notched round logs along a wall; courses stop at the openings."""
    r = step * .56; n = 9 if k.detail == 0 else 5
    for i in range(rows):
        y = y0 + step * (i + (.5 if odd else 1.0)); cut = sorted((a - .13, c + .13) for a, lo, c, hi in holes if lo - .16 < y < hi + .16)
        ends = [-half - over + k.rand(f"le{odd}{i}{y0:.2f}", -.05, .05), *[u for c in cut for u in c],
            half + over + k.rand(f"re{odd}{i}{y0:.2f}", -.05, .05)]
        tone = tuple(t * k.rand(f"lt{odd}{i}", .82, 1.15) for t in tint); t = np.arange(n) * 2 * np.pi / n + .3
        q = r * k.rand(f"lr{odd}{i}", .95, 1.05); ring = [(np.sin(a) * q, np.cos(a) * q * .92) for a in t]
        for a, c in zip(ends[::2], ends[1::2]):
            if c - a > .03:
                cols = [a, c] if k.detail else list(np.linspace(a, c, max(2, int((c - a) / 1.2) + 1)))
                k.grid([[(u, y + s * 1, z - .015) for u in cols] for s, z in ((g, h) for h, g in (ring + ring[:1])[::-1])], TIMBER, tone, .5, 50)
                for u, d in ((a, -1), (c, 1)):
                    p = [(u, y + g, h - .015) for h, g in ring]; k.poly(p[::d] if d > 0 else p[::-1], TIMBER, (.52, .42, .33), .4, along=(0, 1, .2))


def hut(k):
    """Trapper's hut of tarred round logs with boarded gables, a stove pipe and a stack of firewood."""
    f, E = .38, 1.98; step = .22; rows = 9
    opens = {"F": [Door(-.62, .8, 1.62, (.40, .31, .24), light=0, plank=True), Win(.85, .72, .62, .62, 2, 2, lit=.55)],
        "R": [Win(-.7, .75, .6, .6, 2, 2)], "L": [], "B": []}
    b = Block(3.4, 4.4, f, E, 34, TARRED, (.50, .42, .34), (.17, .17, .17), over=.42, gable=.48, walls="", opens=opens, plinth=None, skin=TIMBER,
              snow=(.32, 1.0, .72), melt=((.55, .9, .25),), wear=.5, thick=.13, ice=(.45, .3))
    k.box((0, (f - 3) / 2, 0), (3.36, f + 3, 4.36), "masonry", (.52, .51, .50), .4, skip="-y", cell=1 if k.detail == 0 else None)
    if k.detail == 0:                                                  # rough footing stones
        for name, half in (("F", 1.75), ("B", 1.75), ("R", 2.25), ("L", 2.25)):
            with face(k, b, name):
                u = -half; i = 0
                while u < half:
                    w = k.rand(f"st{name}{i}", .28, .6); h = k.rand(f"sh{name}{i}", .26, .40); s = k.rand(f"sg{name}{i}", .85, 1.05)
                    with k.at((u + w / 2, .02, .0), k.rand(f"sy{name}{i}", -9, 9), 0, k.rand(f"sr{name}{i}", -5, 5)):
                        prof = [(0, -.5), (w * .5, -.45), (w * .53, h * .35), (w * .44, h * .8), (w * .26, h * .97), (0, h)]
                        with k.at(scale=(1, 1, .62)):
                            k.lathe(prof, "masonry", (.52 * s, .51 * s, .50 * s), .4, 8, turn=k.rand(f"su{name}{i}", 0, 45), crease=50)
                    u += w * .97; i += 1
    d = k.detail
    for name in "FBRL":
        half = (3.4 if name in "FB" else 4.4) / 2; odd = name in "FB"
        with face(k, b, name):
            holes = [(o.u - o.w / 2, f + o.y, o.u + o.w / 2, f + o.y + o.h) for o in opens[name]]
            wall(k, -half + .02, half - .02, f, [(-half + .02, f + E + .02), (half - .02, f + E + .02)], holes if d == 0 else [], TIMBER,
                tuple(x * .55 for x in TARRED), .6)
            if d < 2:
                logwall(k, half, f, rows, step, holes, TARRED, odd)
            with k.at((0, 0, .11)):
                for i, o in enumerate(opens[name]):
                    if d == 0:
                        opening(k, o, b, .16, f"hut{name}{i}")
            if d:
                for i, o in enumerate(opens[name]):
                    opening(k, o, b, .16, f"hut{name}{i}")
            if odd:                                                    # boards standing on the top log close the gable
                g = lambda u: b.ridge - abs(u) * b.t - .01
                y0 = f + E - .08; wide = half + .0
                wall(k, -wide, wide, y0, [(-wide, max(g(wide), y0 + .02)), (0, g(0)), (wide, max(g(wide), y0 + .02))], [], TIMBER,
                    tuple(x * .7 for x in TARRED), .5)
                if d == 0:
                    n = 19; w = 2 * wide / n
                    for i in range(n):
                        u0, u1 = -wide + w * i + .006, -wide + w * (i + 1) - .006; h = .028 + .012 * (i % 2)
                        lo = y0 + .02 - k.rand(f"gb{name}{i}", 0, .05)
                        p = [(u0, lo), (u1, lo), (u1, g(u1))] + ([(0, g(0))] if u0 < 0 < u1 else []) + [(u0, g(u0))]
                        tone = tuple(t * k.rand(f"gt{name}{i}", .85, 1.2) for t in TARRED)
                        k.prism(p, .01, .06 + h, TIMBER, tone, .5, caps=False); k.poly([(*q, .06 + h) for q in p], TIMBER, tone, .5, along=(0, 1, 0))
    roof(k, b); roof_snow(k, b); flue(k, .55, .9, b.ridge + .75, b.ridge - .9, .075); things.stay(k, .55, .9, b.ridge + .75, b)
    with face(k, b, "F"), k.at((0, 0, .12)):
        things.antlers(k, .1, 2.62, .85); things.shovel(k, .28, .1, .1, (.42, .40, .36)); things.coil(k, 1.42, 1.65, .13)
    lie = drifts(k, [(-1.7, -2.2, 1.7, 2.2)], (-1, .3), .8, 1.3, [([(.62, -2.6), (.85, -3.9), (.4, -5.0)], .55)])
    things.sled(k, -3.1, max(lie(-3.1, .3), 0) + .05, .3, 84)
    with face(k, b, "R"):
        firewood(k, .05, 2.0, .46, .16, 1.15)
    with face(k, b, "F"):
        k.box((-.62, .12, .62), (1.15, .5, .62), "masonry", (.5, .49, .48), .4, skip="-y"); pillow(k, (-.42, .37, .72), (.55, .36), .05, "stone")
        if d < 2:                                                      # skis against the wall, chopping block with an axe
            for i, x in enumerate((1.42, 1.56)):
                pts = [(x + i * .03, .05, .55), (x, 1.75, .27), (x, 1.88, .27), (x, 1.98, .33)]
                for p, q in zip(pts, pts[1:]):
                    k.beam(p, q, .085, .018, TIMBER, (.70, .52, .34), .3, up=(0, .1, 1))
        n = (12, 6, 4)[d]; k.lathe([(.21, -.3), (.2, .3), (.185, .36), (0, .36)], TIMBER, (.70, .56, .42), .4, n, (2.55, 0, .9))
        if d == 0:
            k.beam((2.55, .40, .92), (2.9, .82, 1.05), .032, .045, TIMBER, (.72, .55, .36), .3)
            k.box((2.52, .40, .91), (.05, .16, .13), "metal", (.42, .42, .43), .4)
            pillow(k, (2.62, .355, .82), (.2, .2), .04, "block")


PARTS = (
    Defined("greenland_small_red"),
    Defined("greenland_small_blue"),
    Defined("greenland_small_yellow"),
    Defined("greenland_small_green"),
    Defined("greenland_large"),
    Defined("norway_farmhouse"),
    Defined("norway_rorbu"),
    Part("church", "Nordic village church", "land", church),
    Part("hut", "Trapper's hut", "land", hut),
)
