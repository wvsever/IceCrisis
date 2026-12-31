"""Wooden houses of Greenland and Norway: nine buildings from one parametric builder.

`block` draws a gabled volume whose ridge runs along local Z. Walls are drawn in their own frame (`face`): +Z points out,
u runs to the right for someone looking at the wall. Walls are named F (-Z), B (+Z), R (+X) and L (-X).
Annexes, dormers and porches are further blocks that run into the main one.
"""
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
import numpy as np
from .kit import Part
from ..mesh import unit

BOARDS, TIMBER, SNOW = "painted-boards", "timber", "snow"
WHITE, CREAM = (.91, .91, .87), (.86, .82, .71)
WOOD, TARRED, GREYWOOD = (.74, .66, .56), (.36, .28, .22), (.66, .64, .60)
FELT, SLATE = (.25, .26, .27), (.31, .33, .36)
STEEL = (.62, .64, .65)
DAY, CURTAIN, WARM = (.075, .10, .13), (.50, .50, .47), (.74, .50, .27)
FLOWN = (.93, .95, .98)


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

    @property
    def t(self):
        return np.tan(np.radians(self.pitch))

    @property
    def ridge(self):                # Y where the outer faces of the walls would meet
        return self.floor + self.eave + self.w / 2 * self.t

    @property
    def run(self):                  # length of a slope from ridge to eaves edge
        return (self.w / 2 + self.over) / np.cos(np.radians(self.pitch))

    def at(self, s, o):
        """(x, y) on the +X slope: s metres down from the ridge, o above the underside; mitred at the ridge."""
        a = np.radians(self.pitch)
        if s == 0:
            return 0.0, self.ridge + o / np.cos(a)
        return s * np.cos(a) + o * np.sin(a), self.ridge - s * np.sin(a) + o * np.cos(a)


# ---- small tools -------------------------------------------------------------------------------------------------------
def noise(k, key, x, y):
    """Smooth value noise in 0..1 with a period of about one unit."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); i0, j0 = i.min(), j.min()
    g = np.array([[k.rand(f"{key}/{p}/{q}") for q in range(j0, j.max() + 2)] for p in range(i0, i.max() + 2)])
    i, j = i - i0, j - j0
    return (g[i, j] * (1 - a) + g[i + 1, j] * a) * (1 - b) + (g[i, j + 1] * (1 - a) + g[i + 1, j + 1] * a) * b


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sheet(k, p, surface=SNOW, tint=FLOWN, wear=.1, keep=None):
    """Smooth grid (rows, columns, 3), outside as in Kit.grid; faces whose corners are all outside `keep` are left out."""
    R, C = p.shape[:2]; i = np.arange(R * C).reshape(R, C)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    if keep is not None:
        q = q[keep.reshape(-1)[q].any(1)]
    v = p.reshape(-1, 3)
    if not len(q):
        return
    fn = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]]); n = np.zeros_like(v)
    for c in range(4):
        np.add.at(n, q[:, c], fn)
    k.add(v, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), unit(n + [0, 1e-9, 0]), v[:, [0, 2]], surface, tint, wear)


def pillow(k, centre, size, thick, key="p"):
    """Rounded snow on a level top. `centre` is the middle of that top, `size` is (x, z)."""
    if k.detail == 2 or (k.detail == 1 and min(size) < .5):
        return
    def axis(half):
        e = ([0, .12, .35, .7] if half > .1 and min(size) > .1 else [0, .3]) if k.detail == 0 else [0, .5]
        r = min(half * .8, thick * 1.6); m = max(1, int(half * 2 / (.3 if k.detail == 0 and min(size) > .1 else .5 if k.detail == 0 else 2)))
        inner = np.linspace(-half + r, half - r, m + 1)
        return np.concatenate([[-half + r * x for x in e], inner, [half - r * x for x in e[::-1]]]), r
    (x, rx), (z, rz) = axis(size[0] / 2), axis(size[1] / 2)
    X, Z = np.meshgrid(x, z[::-1]); f = lambda half, v, r: np.sqrt(np.clip(1 - (1 - np.clip((half - np.abs(v)) / r, 0, 1)) ** 2, 0, 1))
    h = thick * f(size[0] / 2, X, rx) * f(size[1] / 2, Z, rz) * (.75 + .5 * noise(k, key, (X + centre[0]) / .5, (Z + centre[2]) / .5))
    sheet(k, np.stack([X + centre[0], centre[1] + h - .004, Z + centre[2]], -1))


def bar(k, b, s0, s1, o0, o1, z0, z1, surface, tint, wear=.25, faces="tbeFB"):
    """Straight piece on the +X slope between distances s and heights o, from z0 to z1. Faces: top, bottom, eaves end, F and B ends."""
    A, B, C, D = b.at(s0, o0), b.at(s1, o0), b.at(s1, o1), b.at(s0, o1)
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
def wall(k, u0, u1, v0, top, holes, surface, tint, wear):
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
    k._flat(np.array(p), np.array(tri), np.array((0, 0, 1.0)), surface, tint, wear, (1, 0, 0))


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
    for u0, v0, u1, v1 in items:
        k.box(((u0 + u1) / 2, (v0 + v1) / 2, (z0 + z1) / 2), (u1 - u0, v1 - v0, z1 - z0), surface, tint, wear,
              along="x" if u1 - u0 > v1 - v0 else "y", skip=skip)


def opening(k, o, b, depth=.085, key=""):
    """Window or door with casing, reveal, sash and glass in the wall frame."""
    y0 = b.floor; u0, u1, v0, v1 = o.u - o.w / 2, o.u + o.w / 2, y0 + o.y, y0 + o.y + o.h
    trim, wear, door = b.trim, b.wear, isinstance(o, Door)
    wear_at = min(1, wear + k.rand(f"{key}/wear", -.08, .12)); surface = BOARDS if b.skin == BOARDS else TIMBER
    behind = CURTAIN if getattr(o, "curtain", 0) >= 1 else DAY
    lit = 0 if door else o.lit * .7
    if lit:
        behind = WARM
    if k.detail:                                                   # nested plates in front of an uncut wall
        n, step = (3, .025) if k.detail == 1 else (2, .045)
        if b.skin != BOARDS:
            step += .1                                             # clear of the round logs
        rim = outline(o, y0, .12, n); k.poly([(u, v, step) for u, v in rim], surface, trim, wear)
        if k.detail == 1:
            for (a, c), (d, e) in zip(rim, rim[1:] + rim[:1]):
                k.panel((a, c, 0), (d, e, 0), (a, c, step), surface, trim, wear)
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
        k.grid(rows, surface, trim, wear)
        top = [q for q in inner[2:]]; half = len(top) // 2
        k.poly([(u1, v1, 0), *[(*q, 0) for q in top[half::-1]]], b.skin, b.paint, wear, along=(1, 0, 0))      # wall above the arch
        k.poly([(u0, v1, 0), *[(*q, 0) for q in top[:half - 1:-1]]], b.skin, b.paint, wear, along=(1, 0, 0))
    else:
        for q in (((u0, v0, .02), (u0, v0, -r), (u0, v1, .02)), ((u1, v0, -r), (u1, v0, .02), (u1, v1, -r)),
                ((u0, v1, -r), (u1, v1, -r), (u0, v1, .02))):
            k.panel(*q, surface, trim, wear)
        boxes(k, [(u0 - .12, v0, u0, v1), (u1, v0, u1 + .12, v1)], -.02, .026, surface, trim, wear, "-z")
        boxes(k, [(u0 - .15, v1, u1 + .15, v1 + .14)], -.02, .034, surface, trim, wear, "-z")
        boxes(k, [(u0 - .19, v1 + .14, u1 + .19, v1 + .17)], -.02, .075, surface, trim, wear, "-z")          # drip cap
    k.panel((u0, v0, .02), (u1, v0, .02), (u0, v0, -r), surface, trim, wear)
    if door:
        leaf(k, o, u0, u1, v0, v1, r, wear_at)
        return
    boxes(k, [(u0 - .17, v0 - .05, u1 + .17, v0)], -.02, .085, surface, trim, wear)                          # sill and apron
    boxes(k, [(u0 - .12, v0 - .17, u1 + .12, v0 - .05)], -.02, .026, surface, trim, wear)
    if k.rand(f"{key}/sillsnow") < .75:
        pillow(k, (o.u, v0, .038), (o.w + k.rand(f"{key}/ss", .1, .3), .09), k.rand(f"{key}/st", .025, .05), key)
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
        k.grid([[(*i, s0) for i, _ in path], [(*i, s1) for i, _ in path], [(*e, s1) for _, e in path]], surface, trim, wear)
        boxes(k, [(u0, v0, u1, v0 + f)], s0, s1, surface, trim, wear); k.poly(shape(0, s0 + .004), "glass", behind, lit)
    else:
        boxes(k, [(u0, v0, u0 + f, v1), (u1 - f, v0, u1, v1), (u0 + f, v0, u1 - f, v0 + f), (u0 + f, v1 - f, u1 - f, v1)], s0, s1, surface, trim,
            wear)
        z = s0 + .006; c = o.w * o.curtain / 2
        tones = [(u0, u0 + c, CURTAIN), (u0 + c, u1 - c, behind), (u1 - c, u1, CURTAIN)] if 0 < c < o.w / 2 else [(u0, u1, behind)]
        for a, d, tone in tones:
            tone = tuple(x * k.rand(f"{key}/{a:.2f}", .8, 1.2) for x in tone)
            k.panel((a, v0, z), (d, v0, z), (a, v1, z), "glass", tuple(np.minimum(tone, 1)), lit * (.55 if tone[2] > .4 else 1))
    bars = []
    for i in range(1, o.cols):
        c, w = u0 + o.w * i / o.cols, (.035 if 2 * i == o.cols else .014)
        rise = o.arch * (1 - 1.6 * abs(2 * i / o.cols - 1)) if o.arch else 0
        bars.append((c - w, v0 + f, c + w, v1 - o.arch + rise - .03))
    boxes(k, bars, s0, s1 + .004, surface, trim, wear)
    h = o.h - o.arch
    boxes(k, [(u0 + f, v0 + h * i / o.rows - .013, u1 - f, v0 + h * i / o.rows + .013) for i in range(1, o.rows + (1 if o.arch else 0))],
          s0, s1 - .008, surface, trim, wear)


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
    d, L, T = k.detail, b.run, b.thick; wall_s = b.w / 2 / np.cos(np.radians(b.pitch))
    za = -b.l / 2 - (b.gable if "F" in b.ends else 0); zb = b.l / 2 + (b.gable if "B" in b.ends else 0)
    if d == 2:
        for side in b.sides:
            with k.mirror("x") if side < 0 else k.at(), k.using(snow=.55):
                bar(k, b, 0, L, -.02, T, za, zb, "corrugated" if b.cover == "corrugated" else "roofing", b.roof, .3, "t")
                bar(k, b, 0, L, -.02, T, za, zb, b.skin, b.trim, b.wear, "beFB")
        return
    for side in b.sides:
        with k.mirror("x") if side < 0 else k.at():
            under = b.trim if b.skin == BOARDS else b.paint
            bar(k, b, 0, L, -.02, T, za, zb, b.skin, under, b.wear, "be")
            with k.using(snow=.5, cell=.55 if d == 0 else k.cell):
                if b.cover == "slate" and d == 0:                  # courses that lap by a slate's thickness
                    n = int(round(L / .27)); lap = .016
                    for i in range(n):
                        s, e = L * i / n, L * (i + 1) / n + (.05 if i == n - 1 else 0)
                        p, q, r = b.at(s, T), b.at(e, T + lap), b.at(e, T - .01)
                        k.panel((*q, zb), (*q, za), (*p, zb), "roofing", tuple(x * k.rand(f"slate{side}{i}", .9, 1.12) for x in b.roof), .25,
                            along=(0, 0, 1))
                        k.panel((*r, zb), (*r, za), (*q, zb), "roofing", b.roof, .25)
                else:
                    bar(k, b, 0, L + .03, T, T + .006, za - .01, zb + .01, "corrugated" if b.cover == "corrugated" else "roofing", b.roof, .3,
                        "tbeFB" if d == 0 else "t")
            if d == 0:
                capped = "metal" if b.cover == "corrugated" else "roofing"
                bar(k, b, 0, .19, T + .024, T + .034, za, zb, capped, tuple(x * 1.15 for x in b.roof), .3, "tbeFB")
                bar(k, b, L, L + .024, -.07, T - .015, za, zb, b.skin, b.trim, b.wear, "tbeFB")               # fascia
                n = max(2, int(round((b.l - .3) / .8)))
                for i in range(n + 1):                             # rafter tails
                    z = -b.l / 2 + .15 + (b.l - .3) * i / n
                    bar(k, b, wall_s - .12, L - .01, -.13, -.02, z - .032, z + .032, b.skin, under, b.wear, "beFB")
            for e, s in (("F", -1), ("B", 1)):                      # verge: bargeboard, narrower upper board, purlin ends
                if e not in b.ends:
                    continue
                z = za if s < 0 else zb; lo, hi = sorted((z - s * .002, z + s * .03))
                bar(k, b, 0, L + .03, -.11, T + .03, lo, hi, b.skin, b.trim, b.wear)
                if d == 0:
                    lo, hi = sorted((z + s * .028, z + s * .052)); bar(k, b, 0, L + .035, .045, T + .032, lo, hi, b.skin, b.trim, b.wear)
                    lo, hi = sorted((z - s * .09, z + s * .062)); bar(k, b, 0, L + .04, T + .036, T + .06, lo, hi, b.skin, b.trim, b.wear)
                    lo, hi = sorted((s * b.l / 2 - s * .05, z - s * .003))
                    for q in (0, .5, .96):
                        q = max(q * wall_s, .06); bar(k, b, q, q + .11, -.13, -.02, lo, hi, b.skin, under, b.wear, "rbeFB")
            if b.gutter:
                gutter(k, b, za + .03, zb - .03)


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


def roof_snow(k, b):
    """One sheet over both slopes. Where the wind or a slide has cleared the roof it dips below the roofing."""
    T, *covers = b.snow
    if T <= 0:
        return
    d, L, a, ov, lap = k.detail, b.run + .03, np.radians(b.pitch), .07, .05
    za = -b.l / 2 - (b.gable + .06 if "F" in b.ends else -.05); zb = b.l / 2 + (b.gable + .06 if "B" in b.ends else -.05)
    step = (.2 if b.l < 12 else .3, .75, 99)[d]; ring = ([0, .03, .09, .18], [0, .05, .18], [0])[d]
    def axis(lo, hi, parts=1):
        m = max(parts, 2 * int(round((hi - lo - 2 * ring[-1]) / step / 2)))              # even: one row lies on the ridge
        return np.concatenate([[lo + r for r in ring[:-1]], np.linspace(lo + ring[-1], hi - ring[-1], m + 1), [hi - r for r in ring[-2::-1]]])
    patchy = min(covers) < .7; S = axis(-L - ov, L + ov, 10 if patchy else 6); Z = axis(za - ov, zb + ov, 7 if patchy else 3)
    if len(b.sides) == 1:
        S = S[S * b.sides[0] > -.3]
    tuck = d < 2
    s, z = np.meshgrid(S, Z, indexing="ij"); A = np.abs(s)
    key = f"snow/{b.w}/{b.l}/{b.floor}"; n1 = noise(k, key + "a", s / 1.9 + 50, z / 2.3 + 50); n2 = noise(k, key + "b", s / .8 + 50, z / .9 + 50)
    want = np.where(s > 0, covers[0], covers[1]); want = want + (max(covers) - want) * (1 - smooth(0, .8, A)) * .6
    g = want * 1.9 - .85 + (n1 - .5) * 1.3 + (n2 - .5) * .25 + .3 * (A / L - .5)
    for x, zz, r in b.melt:
        g = np.minimum(g, (np.hypot(s * np.cos(a) - x, z - zz) / r - 1) * 1.2)
    edge = np.minimum(L + ov - A, np.minimum(z - za + ov, zb + ov - z))
    full = .28 + .72 * np.sqrt(np.clip(1 - (1 - np.clip(edge / .2, 0, 1)) ** 2, 0, 1))
    lumps = (.35 + .65 * smooth(0, 1.4, A)) * (.55 * (n1 - .5) + .5 * (n2 - .5)); creep = .85 + .4 * smooth(.2, 1, A / L)   # deeper at the eaves
    h = T * (1 + lumps) * creep * full * np.where(g > 0, np.tanh(4 * g), 4 * g)      # crosses the roof surface in a clean line
    h = np.maximum(h, -.7 * b.thick); pull = (1 - smooth(0, .25, g)) * (ov + lap)
    A2 = np.minimum(A, L + ov - pull); z2 = np.clip(z, za - ov + pull, zb + ov - pull)
    if tuck:                                                        # underside of the overhang
        pad = lambda q: np.pad(q, 1, mode="edge")
        h, A2, z2, s, g = map(pad, (h, A2, z2, s, g)); rim = np.ones(h.shape, bool); rim[1:-1, 1:-1] = False
        A2[rim] = np.minimum(A2[rim], L - lap); z2[rim] = np.clip(z2[rim], za + lap, zb - lap); h[rim] = np.minimum(h[rim], -.012)
    top = b.thick + (.026 if d == 0 else .01)
    lean = smooth(0, .45, A2) * a                                    # the ridge of the drift is round
    side = np.where(s < 0, -1, 1)
    x = A2 * np.cos(a) + top * np.sin(a) * smooth(0, .1, A2) + h * np.sin(lean)
    y = b.ridge - A2 * np.sin(a) + top / np.cos(a) - top * (1 / np.cos(a) - np.cos(a)) * smooth(0, .1,
        A2) + h * np.cos(lean) * (1 + .25 * (1 - smooth(0, .4, A2)))
    p = np.stack([x * side, y, z2], -1)
    sheet(k, p.transpose(1, 0, 2)[::-1], keep=(g > 0).T[::-1])


# ---- a complete gabled volume -----------------------------------------------------------------------------------------
def block(k, b, key="main"):
    f, d = b.floor, k.detail; plain = b.skin == BOARDS
    if b.plinth:
        s, tint = b.plinth; top = f + .02
        with k.using(cell=min(k.cell, 1.3) if d == 0 else k.cell):
            k.box((0, (top - 3) / 2, 0), (b.w - .09, top + 3, b.l - .09), s, tint, .35, skip="-y")
    for name in b.walls:
        length = b.w if name in "FB" else b.l; half = length / 2
        top = [(-half, f + b.eave), (0, b.ridge), (half, f + b.eave)] if name in "FB" else [(-half, f + b.eave), (half, f + b.eave)]
        opens = [o for o in b.opens.get(name, ())]
        with face(k, b, name), k.using(shift=(k.rand(f"{key}{name}", 0, 4), 0)):
            holes = [(o.u - o.w / 2, f + o.y, o.u + o.w / 2, f + o.y + o.h) for o in opens] if d == 0 else []
            wall(k, -half, half, f, top, holes, b.skin, b.paint, b.wear)
            for i, o in enumerate(opens):
                opening(k, o, b, key=f"{key}{name}{i}")
            if d == 2:
                if plain:
                    for s in (-1, 1):
                        k.panel((s * half - .11 if s > 0 else -half, f, .04), (half if s > 0 else -half + .11, f, .04),
                            (s * half - .11 if s > 0 else -half, f + b.eave, .04), BOARDS, b.trim, b.wear)
                continue
            e = .027 if name in "FB" else 0                         # corner boards butt against those of the gables
            doors = sorted((o.u - o.w / 2 - .12, o.u + o.w / 2 + .12) for o in opens if o.y < .3)
            edges = [-half - e, *[x for q in doors for x in q], half + e]
            skip = "-z" if d == 0 else "-z-y+y"
            if plain:
                rise = lambda u: f + b.eave + (0 if name in "RL" else (half - abs(u)) * b.t) - .02
                for s in (-1, 1):
                    a, c = sorted((s * (half + e), s * (half - .12)))
                    boxes(k, [(a, f + .1, c, rise(s * half))], -.01, .027, BOARDS, b.trim, b.wear, skip)
                    if d == 0 and name in "FB":                       # frieze under the verge
                        q = np.array([(half - .1, rise(half)), (.0, rise(0) + .0)]); n = np.array((b.t, 1)) / np.hypot(b.t, 1) * .075
                        k.beam((s * (q[0][0] - n[0]), q[0][1] - n[1], .008), (0, q[1][1] - n[1] - .06, .008), .032, .15, BOARDS, b.trim, b.wear,
                            up=(s * b.t, 1, 0), caps=False)
                if name in "RL" and d == 0:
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
    roof(k, b); roof_snow(k, b)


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
        k.beam(a + up * height - along * .05, b + up * height + along * .05, .10, .042, surface, tint, wear, caps=d == 0)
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
                pillow(k, (k.rand(f"tr{i}", -.1, .1), top - i * rise, i * run - run / 2), (width - .16 - k.rand(f"tw{i}", 0, .3), run - .06),
                    k.rand(f"ts{i}", .03, .06), f"tread{i}")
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
        pillow(k, (u + .25 * (1 if stair == "left" else -1), top, depth - .32), (width - .7, .46), .07, "landing")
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


# ---- the houses ---------------------------------------------------------------------------------------------------------
ROUGH = ("masonry", (.60, .58, .55))


def greenland_red(k):
    """Gable to the front, door in it beside a window, a lean-to store along one side."""
    b = Block(6.4, 8.2, 1.25, 2.75, 46, (.50, .115, .085), opens={
        "F": [Door(-1.55, tint=(.72, .72, .68)), Win(1.35, .85, 1.25, 1.25, 2, 2, curtain=.5), Win(0, 3.35, .95, 1.15, 2, 2, lit=.45)],
        "B": [Win(-1.4, .9, 1.0, 1.2, 2, 2), Win(1.4, .9, 1.0, 1.2, 2, 2, curtain=.6), Win(0, 3.35, .95, 1.1, 2, 2)],
        "L": [Win(-2.2, .85, 1.1, 1.2, 2, 2, curtain=.45), Win(1.9, .85, 1.1, 1.2, 2, 2)], "R": [Win(3.0, .9, .8, 1.1, 2, 2)]},
        snow=(.22, .95, .62), melt=((-.9, 1.3, .32),))
    block(k, b); flue(k, -.9, 1.3, b.ridge + 1.0, b.ridge - 1.2, .10)
    with k.at((3.2, 0, 1.5)):                                       # half of this block is inside the house
        a = replace(b, w=4.4, l=4.0, eave=2.0, pitch=24, over=.25, gable=.2, walls="FBR", sides=(1,), snow=(.24, 1, 1), melt=(), cover="felt",
                    opens={"F": [Door(-1.35, .8, 1.85, (.42, .10, .08), light=0)], "R": [Win(0, .8, .7, .7, 2, 1)]})
        block(k, a, "store")
        with face(k, a, "F"):
            entrance(k, -1.35, 1.25, "out", 1.15, .5, "", flight=1.0)
    with face(k, b, "F"):
        entrance(k, -1.55, 1.25, "left", 1.75, 1.35); lamp(k, -.62, 3.15); vents(k, (1.6,), .75); hood(k, -1.55, 3.62, 1.35, .85, b)
    with face(k, b, "L"):
        vents(k, (-2.4, 2.2), .75); dish(k, 3.4, 3.6)


def greenland_blue(k):
    """Eaves to the front, a closed porch in the middle with steps to one side, brick chimney."""
    with k.at(yaw=90):                                              # the R wall is the front
        b = Block(6.2, 8.8, 1.45, 2.65, 44, (.16, .31, .46), roof=(.27, .15, .13), cover="corrugated", opens={
            "R": [Win(-2.9, .85, 1.1, 1.25, 2, 2, curtain=.5), Win(2.9, .85, 1.1, 1.25, 2, 2, lit=.4)],
            "L": [Win(-3.0, .9, 1.05, 1.2, 2, 2), Win(0, 1.15, .65, .8, 1, 1, curtain=1), Win(2.7, .9, 1.05, 1.2, 2, 2, curtain=.5)],
            "F": [Win(-1.5, .85, 1.05, 1.25, 2, 2), Win(1.5, .85, 1.05, 1.25, 2, 2, curtain=.5), Win(0, 3.2, 1.0, 1.1, 2, 2)],
            "B": [Win(0, .85, 1.7, 1.25, 3, 2, curtain=.35), Win(-.75, 3.25, .7, 1.0, 2, 2), Win(.75, 3.25, .7, 1.0, 2, 2, curtain=1)]},
            plinth=ROUGH, snow=(.20, .55, 1.0), melt=((-.55, -1.6, .52),), gutter=True)
        block(k, b); chimney(k, -.55, -1.6, b.ridge + .75, b.ridge - 1.3)
        with face(k, b, "L"):
            oil_tank(k, 1.3); dish(k, -1.6, 3.4)
    with k.at((0, 0, -3.1 - .55)):                                   # porch, its gable to the front
        p = replace(b, w=2.3, l=2.3, eave=2.25, pitch=42, over=.2, gable=.22, walls="FRL", ends="F", snow=(.16, 1, .9), melt=(), gutter=False, opens={
            "L": [Door(-.1, .88, 2.0, (.74, .73, .68))], "F": [Win(0, .95, .85, .95, 2, 2)], "R": [Win(0, 1.0, .6, .9, 1, 2)]})
        block(k, p, "porch")
        with face(k, p, "L"):
            entrance(k, -.1, 1.45, "right", 1.5, 1.4, "v"); lamp(k, .62, 3.4)


def greenland_yellow(k):
    """Storey and a half: a dormer to the front, the door in the gable under a canopy, a shed at the back."""
    with k.at(yaw=90):
        b = Block(6.6, 8.4, 1.1, 3.1, 48, (.80, .62, .20), opens={
            "R": [Win(-2.6, .9, 1.15, 1.3, 2, 3), Win(0, .9, 1.15, 1.3, 2, 3, curtain=.5), Win(2.6, .9, 1.15, 1.3, 2, 3, curtain=.5)],
            "L": [Win(-2.4, .9, 1.0, 1.2, 2, 3)],
            "F": [Door(1.5, tint=(.17, .30, .22)), Win(-1.2, .9, 1.15, 1.3, 2, 3, lit=.5), Win(0, 3.7, 1.0, 1.2, 2, 3)],
            "B": [Win(-1.6, .9, 1.0, 1.3, 2, 3, curtain=.6), Win(1.6, .9, 1.0, 1.3, 2, 3), Win(0, 3.7, 1.0, 1.2, 2, 3, curtain=.5)]},
            snow=(.21, .8, .9), melt=((-.6, 2.0, .5),))
        block(k, b); chimney(k, -.6, 2.0, b.ridge + .7, b.ridge - 1.3, pots=1, surface="concrete", tint=(.70, .69, .66))
        with face(k, b, "F"):
            entrance(k, 1.5, 1.1, "right", 1.7, 1.4, "v"); hood(k, 1.5, 3.42, 1.4, .95, b); lamp(k, .62, 3.0)
        with face(k, b, "R"):
            vents(k, (-1.4, 1.4), .65)
        with k.at((-3.3, 0, -1.7)):                                 # lean-to shed at the back
            s = replace(b, w=3.8, l=3.6, eave=2.1, pitch=22, over=.2, gable=.18, walls="FBL", sides=(-1,), melt=(), snow=(.25, 1, 1),
                        opens={"B": [Door(-1.2, .8, 1.85, (.5, .33, .10), light=0)], "L": [Win(0, .9, .7, .6, 2, 1)]})
            block(k, s, "shed")
            with face(k, s, "B"):
                entrance(k, -1.2, 1.1, "out", 1.1, .5, "", flight=1.0)
    with k.at((.2, 0, -1.55)):                                       # dormer, its floor inside the roof
        d = replace(b, w=2.0, l=3.0, floor=4.35, eave=1.8, pitch=40, over=.18, gable=.2, walls="FRL", ends="F", plinth=None, melt=(),
            snow=(.17, 1, 1),
                    opens={"F": [Win(0, .85, .95, 1.05, 2, 2, curtain=.4)]})
        block(k, d, "dormer")


def greenland_green(k):
    """Gable to the front with a covered veranda across it and a wing at right angles behind."""
    b = Block(6.0, 7.6, 1.35, 2.7, 45, (.17, .34, .235), trim=CREAM, roof=(.24, .25, .26), cover="corrugated", opens={
        "F": [Door(.9, tint=(.56, .15, .10)), Win(-1.35, .8, 1.5, 1.25, 3, 2, curtain=.4), Win(0, 3.3, 1.35, 1.0, 3, 2, curtain=.35)],
        "B": [Win(1.3, .85, 1.0, 1.2, 2, 2)],
        "L": [Win(-1.8, .85, 1.0, 1.2, 2, 2, lit=.35), Win(.9, .85, 1.0, 1.2, 2, 2, curtain=.5)], "R": [Win(2.2, .85, 1.0, 1.2, 2, 2, curtain=.5)]},
        plinth=ROUGH, snow=(.21, 1.0, .75), melt=((.8, .2, .32),))
    block(k, b); flue(k, .8, .2, b.ridge + .9, b.ridge - 1.2, .11)
    with k.at((3.0, 0, 1.1), 90):                                    # wing; its far gable looks to +X
        w = replace(b, w=3.7, l=4.4, eave=2.35, pitch=40, over=.25, walls="RLB", ends="B", melt=(), snow=(.2, .85, 1),
                    opens={"B": [Win(0, .85, 1.0, 1.15, 2, 2, curtain=.5)], "R": [Win(1.0, .85, .8, 1.1, 2, 2)], "L": [Win(-1.0, .95, .7, .9, 1, 2)]})
        block(k, w, "wing")
    y, z0, z1 = 1.33, .06, 1.75
    with face(k, b, "F"):
        deck(k, -3.0, 3.0, z0, z1, y, GREYWOOD, [(x, z) for x in (-2.9, -1.0, 1.0, 2.9) for z in (.25, z1 - .1)])
        fence(k, [(-3.0 + .06, y, .12), (-3.0 + .06, y, z1 - .06), (.25, y, z1 - .06)], .95, "v", CREAM)
        fence(k, [(1.55, y, z1 - .06), (2.94, y, z1 - .06), (2.94, y, .12)], .95, "v", CREAM)
        with k.at((.9, 0, z1)):
            steps(k, 1.2, y, GREYWOOD, "h", CREAM)
        for x in (-2.9, -1.0, .25, 1.55, 2.9):
            k.box((x, y + 1.17, z1 - .08), (.11, 2.34, .11), BOARDS, CREAM, .3, "y", "-y+y")
            if k.detail == 0:
                for s in (-1, 1):
                    if abs(x + s * .3) < 2.95:
                        k.beam((x + s * .04, y + 1.98, z1 - .08), (x + s * .36, y + 2.3, z1 - .08), .05, .08, BOARDS, CREAM, .3)
        k.box((0, y + 2.4, z1 - .08), (6.0, .17, .13), BOARDS, CREAM, .3, "x")
        pillow(k, (-1.6, y, z1 - .5), (2.3, .7), .11, "veranda"); lamp(k, 1.75, 3.2)
        with k.at((0, 0, 0), 90):                                   # shed roof: the slope that looks away from the wall
            v = replace(b, w=2 * z1 - .1, l=5.7, floor=y + 2.4, eave=.06, pitch=14, over=.3, gable=.18, walls="", melt=(), plinth=None, sides=(-1,),
                snow=(.2, 1, 1), thick=.1)
            roof(k, v); roof_snow(k, v)
            if k.detail < 2:
                t = v.ridge - v.floor                               # boarded ends under the shed roof
                for s in (-1, 1):
                    q = [(0, v.floor, s * 2.8), (-z1 + .05, v.floor, s * 2.8), (-z1 + .05, v.floor + .05, s * 2.8), (0, v.floor + t, s * 2.8)]
                    k.poly(q if s < 0 else q[::-1], BOARDS, b.paint, .25)
                    k.poly([(a, c, e - s * .02) for a, c, e in (q[::-1] if s < 0 else q)], BOARDS, b.paint, .25)


def greenland_large(k):
    """Two storeys, long side to the front, a cross gable over the entrance and a steel escape stair at one end."""
    ochre, u = (.67, .44, .17), (-6.7, -5.0, -3.3, 3.3, 5.0, 6.7); lit = {2: .4, 4: .3}
    row = lambda y, key, us, c=None: [Win(x, y, 1.05, 1.45, 2, 3, lit=(c or {}).get(i, 0), curtain=k.choice(f"{key}{i}", (0, .4, .5, 0))) for i,
        x in enumerate(us)]
    with k.at(yaw=90):
        b = Block(9.0, 16.0, 1.15, 5.75, 38, ochre, roof=(.19, .20, .22), over=.5, gable=.45, band=2.92, gutter=True, thick=.18, opens={
            "R": row(.85, "a", u, lit) + row(3.75, "b", u),
            "L": row(.85, "c", (-6.4, -4.2, -2.0, 2.0, 4.2, 6.4)) + row(3.75, "d",
                (-6.4, -4.2, -2.0, 0, 2.0, 4.2, 6.4)) + [Door(0, 1.0, 2.1, (.30, .33, .35))],
            "B": row(.85, "e", (-2.6, 0, 2.6)) + row(3.75, "f", (-2.6, 2.6)) + [Door(0, .95, 2.1, (.30, .33, .35), y=3.12),
                Win(0, 6.75, 1.1, 1.1, 2, 2)],
            "F": row(.85, "g", (-2.8, 0, 2.8)) + row(3.75, "h", (-2.8, 0, 2.8), {1: .35}) + [Win(0, 6.75, 1.1, 1.1, 2, 2)]},
            snow=(.22, .85, .8), melt=((-1.4, -3.4, .66), (-1.0, 4.6, .4)))
        block(k, b); chimney(k, -1.4, -3.4, b.ridge + .8, b.ridge - 2, (.7, 1.0), 2)
        flue(k, -1.0, 4.6, b.ridge + .55, b.ridge - 1.6, .17)
        with face(k, b, "L"):
            entrance(k, 0, 1.15, "left", 1.8, 1.5); hood(k, 0, 3.5, 1.5, 1.0, b); vents(k, (-5.3, -3.1, 3.1, 5.3), .7)
        with face(k, b, "B"):                                       # escape stair along the gable
            y, x0, x1, z0, z1 = b.floor + 3.1, -.75, .75, .15, 1.35; steel = (.60, .62, .62)
            k.box((0, y - .05, (z0 + z1) / 2), (x1 - x0, .1, z1 - z0), "metal", steel, .35)
            k.rail([(x0, y, z0), (x0, y, z1), (x1, y, z1)], 1.05, 1.2, "metal", steel, .3, 3)
            for x in (x0 + .05, x1 - .05):
                k.box((x, (y - 3) / 2, z1 - .05), (.09, y + 3, .09), "painted-steel", (.36, .38, .39), .35, skip="-y+y")
            n = 24; drop = y + .15; run = n * .235
            if k.detail < 2:
                for z in (z0 + .1, z1 - .02):
                    k.beam((x1, y - .1, z), (x1 + run, y - .1 - drop, z), .035, .22, "painted-steel", (.36, .38, .39), .35)
                for i in range(1, n):
                    k.box((x1 + (i - .5) * run / n, y - i * drop / n, (z0 + z1) / 2 + .04), (.26, .035, z1 - z0 - .16), "metal", steel, .35,
                        skip="" if k.detail == 0 else "-z+z-x")
                for z in (z0 + .1, z1 - .02):
                    k.rail([(x1, y, z), (x1 + run * .97, y - drop * .97, z)], 1.0, 1.6, "metal", steel, .3, 2)
            else:
                with k.using(snow=.3):
                    k.beam((x1, y - .1, .75), (x1 + run, y - .1 - drop, .75), 1.1, .2, "metal", steel, .35)
            for i in (.4, .72):
                yy = y - .2 - drop * i
                k.box((x1 + run * i, (yy - 3) / 2, z1 - .03), (.08, yy + 3, .08), "painted-steel", (.36, .38, .39), .35, skip="-y+y")
    with k.at((0, 0, -3.65)):                                        # cross gable, one metre in front of the wall
        c = replace(b, w=4.4, l=3.8, eave=6.0, pitch=44, over=.4, gable=.42, walls="FRL", ends="F", gutter=False, melt=(), snow=(.2, 1, 1), opens={
            "F": [Door(0, 1.7, 2.25, (.16, .27, .33), leaves=2, light=.42), Win(-.95, 3.75, 1.0, 1.45, 2, 3),
                Win(.95, 3.75, 1.0, 1.45, 2, 3, curtain=.4), Win(0, 6.5, .85, 1.0, 2, 2)]})
        block(k, c, "front")
        with face(k, c, "F"):
            top = b.floor; w = 3.2; run = .32; h = top / 6             # broad concrete steps
            for i in range(9 if k.detail < 2 else 0):
                y = top - .02 - i * h; z = 1.5 + i * run
                k.box((0, y - .6, z / 2), (w - i * .001, 1.2, z), "concrete", (.60, .59, .57), .35, skip="-y-z", cell=1.6 if k.detail == 0 else None)
                if 0 < i < 6 and k.detail == 0:
                    for s in (-1, 1):
                        pillow(k, (s * (w / 2 - .32), y, z - run / 2 + .02), (.55, run - .04), .06, f"cs{i}{s}")
            if k.detail == 2:
                k.box((0, top / 2 - 1.5, .75), (w, top + 2.96, 1.5), "concrete", (.60, .59, .57), .35, skip="-y")
                with k.using(snow=.5):
                    k.beam((0, top - .5, 1.3), (0, -.7, 3.7), w, .6, "concrete", (.6, .59, .57), .35)
            k.box((0, -1.4, 1.2), (w - .1, 3.6 if k.detail < 2 else 3, 2.2), "concrete", (.60, .59, .57), .35,
                skip="-y+y-z") if k.detail < 2 else None
            for s in (-1, 1):
                k.rail([(s * 1.5, top - .02, .12), (s * 1.5, top - .02, 1.45), (s * 1.5, 0, 1.45 + 5.9 * run)], 1.0, 1.4, "metal", STEEL, .3, 2)
                lamp(k, s * 1.35, top + 2.25)
            hood(k, 0, top + 2.68, 3.0, 1.25, c)


def norway_farmhouse(k):
    """Symmetrical front with five bays, slate roof and a gabled entrance porch on posts."""
    white, trim, door = (.90, .90, .86), (.94, .94, .91), (.12, .22, .17)
    us = (-4.1, -2.1, 2.1, 4.1); w = lambda x, y, h=1.6, **kw: Win(x, y, 1.0, h, 2, 4, **kw)
    with k.at(yaw=90):
        b = Block(7.8, 11.2, .75, 5.45, 40, white, trim, SLATE, "slate", over=.48, gable=.45, band=2.78, gutter=True,
            plinth=("masonry", (.56, .55, .54)), opens={
            "R": [w(x, .8, curtain=c) for x, c in zip(us, (.5, .5, .5, .5))] + [w(x, 3.45, 1.45, curtain=c) for x,
                c in zip((-4.1, -2.1, 0, 2.1, 4.1), (.5, 0, .5, 0, .5))] + [Door(0, 1.3, 2.35, door, leaves=2, light=.4)],
            "L": [w(-3.9, .8), w(-1.6, .8, lit=.45), w(3.9, .8, curtain=.5), w(-3.9, 3.45, 1.45), w(-1.3, 3.45, 1.45, curtain=.5), w(1.3, 3.45, 1.45),
                w(3.9, 3.45, 1.45), Door(1.4, .95, 2.05, door)],
            "F": [w(-2.0, .8, curtain=.5), w(2.0, .8), w(-2.0, 3.45, 1.45), w(2.0, 3.45, 1.45, curtain=.5), Win(0, 6.2, .9, 1.25, 2, 3)],
            "B": [w(-2.0, .8), w(2.0, .8, curtain=.5), w(-2.0, 3.45, 1.45, curtain=.5), w(2.0, 3.45, 1.45), Win(0, 6.2, .9, 1.25, 2, 3)]},
            snow=(.17, .42, .72), melt=((-.35, -2.6, .55), (-.35, 2.6, .55)), wear=.10, thick=.16)
        block(k, b)
        for z in (-2.6, 2.6):
            chimney(k, -.35, z, b.ridge + .95, b.ridge - 1.4, (.62, .78), 2)
        with face(k, b, "L"):
            entrance(k, 1.4, .75, "out", 1.6, 1.2, "", GREYWOOD, flight=1.4); hood(k, 1.4, 3.05, 1.35, .85, b); lamp(k, .55, 2.6)
        with face(k, b, "R"):
            f = b.floor; s = ("masonry", (.58, .57, .56)); z1 = 1.9
            k.box((0, (f - 3) / 2 - .02, z1 / 2), (3.1, f + 3, z1), *s, .3, skip="-y-z")
            k.box((0, f - .03, z1 / 2 + .02), (3.22, .1, z1 + .08), "concrete", (.62, .61, .59), .3, skip="-z")
            for i in range(1, 6 if k.detail < 2 else 3):
                k.box((0, f - .165 * i - .5, z1 + .16 * i), (2.0 - .002 * i, 1.0, .32 * i + .1), "concrete", (.62, .61, .59), .3, skip="-y-z")
            p = replace(b, w=2.7, l=2.1, floor=f + 2.72, eave=.25, pitch=36, over=.24, gable=.22, plinth=None, walls="", ends="B", melt=(),
                gutter=False, snow=(.15, .95, .8), thick=.11, band=0)
            with k.at((0, 0, .85)):
                roof(k, p); roof_snow(k, p); y = p.floor; e = z1 - .85 - .12
                k.poly([(-1.35, y + .2, e + .03), (1.35, y + .2, e + .03), (1.35, y + .25, e + .03), (0, p.ridge, e + .03),
                    (-1.35, y + .25, e + .03)], BOARDS, white, .16, along=(1, 0, 0))
                k.poly([(-1.35, y + .25, e - .03), (0, p.ridge, e - .03), (1.35, y + .25, e - .03), (1.35, y + .2, e - .03),
                    (-1.35, y + .2, e - .03)], BOARDS, white, .16, along=(1, 0, 0))
                k.box((0, y + .1, e), (2.76, .24, .14), BOARDS, trim, .16, "x"); k.box((0, y - .04, e), (2.86, .05, .2), BOARDS, trim, .16, "x")
                for q in (-1, 1):
                    k.box((q * 1.31, y + .1, e / 2 - .5), (.13, .24, e + .9), BOARDS, trim, .16, "z")
            for q in (-1, 1):
                n = (14, 6, 4)[k.detail]; h = f + 2.66 - (f + .02)
                prof = [(.12, 0), (.12, .55), (.09, .60), (.09, .66), (.075, .70), (.085, 1.2), (.07, h - .28), (.095, h - .24), (.095, h - .2),
                    (.075, h - .17), (.12, h - .05), (.12, h)]
                k.lathe(prof if k.detail == 0 else [(.1, 0), (.08, h)], BOARDS, trim, .16, n, (q * 1.28, f + .02, z1 - .12))
                fence(k, [(q * 1.28, f + .02, .1), (q * 1.28, f + .02, z1 - .18)], .85, "v", trim, wear=.16)
                if k.detail == 0:
                    k.beam((q * 1.2, f + 2.25, z1 - .12), (q * .78, f + 2.66, z1 - .12), .05, .09, BOARDS, trim, .16); lamp(k, q * .98, f + 2.15)
                    pillow(k, (q * 1.0, f + .02, 1.45), (.5, .7), .06, f"porch{q}")


def norway_rorbu(k):
    """Fishing cabin with its gable to the sea on stilts, a deck in front and a gangway to the shore."""
    red, f, L = (.47, .10, .075), 1.55, 8.6
    b = Block(5.6, L, f, 2.65, 42, red, roof=(.23, .24, .25), over=.34, gable=.36, plinth=None, wear=.32, snow=(.2, .7, .95), melt=((.75, 1.2, .32),),
        opens={
        "F": [Door(-1.55, .95, 2.05, (.80, .79, .74)), Win(1.0, .7, 1.9, 1.35, 3, 3, lit=.5, curtain=.25), Win(0, 3.05, .95, 1.15, 2, 3, curtain=.5)],
        "R": [Win(2.4, .85, 1.0, 1.2, 2, 3), Win(-1.6, .85, 1.0, 1.2, 2, 3, curtain=.5)], "L": [Win(-2.4, .85, 1.0, 1.2, 2, 3, curtain=.5),
            Win(.2, .85, 1.0, 1.2, 2, 3)],
        "B": [Door(1.2, .95, 2.05, (.30, .10, .08), light=0, plank=True), Win(-1.2, .9, .9, 1.1, 2, 3), Win(0, 3.05, .9, 1.1, 2, 3)]})
    block(k, b); flue(k, .75, 1.2, b.ridge + .95, b.ridge - 1.1, .11)
    d0, d1, x1 = -L / 2 - 2.9, L / 2 + 1.7, 3.05; piles = GREYWOOD
    # floor frame on piles; the joists also close the underside
    k.box((0, f - .09, 0), (5.55, .16, L - .05), TIMBER, WOOD, .4, "z")
    zs = np.linspace(d0 + .25, L / 2 - .2, 5); xs = (-2.6, 0, 2.6); n = (10, 5, 3)[k.detail]
    for i, z in enumerate(zs):
        k.box((0, f - .30, z), (6.0, .24, .2), TIMBER, WOOD, .5, "x")
        for j, x in enumerate(xs):
            lean = k.rand(f"lean{i}{j}", -.05, .05); r = k.rand(f"pile{i}{j}", .115, .14)
            k.cylinder((x + lean, -4, z + lean), (x, f - .4, z), r * 1.08, TIMBER, piles, .55, n, top=r, caps=False)
        if k.detail < 2 and i in (0, 2, 4):                              # cross bracing
            k.beam((xs[0], -.9, z - .15), (xs[1], f - .5, z - .15), .05, .15, TIMBER, piles, .5)
            k.beam((xs[1], f - .5, z + .15), (xs[2], -.9, z + .15), .05, .15, TIMBER, piles, .5)
    if k.detail < 2:
        for x in (xs[0], xs[2]):
            s = np.sign(x) * .16
            for i in (0, 2):
                k.beam((x + s, -.9, zs[i]), (x + s, f - .5, zs[i + 1]), .05, .15, TIMBER, piles, .5)
        for x in np.linspace(-2.5, 2.5, 7) if k.detail == 0 else ():
            k.box((x, f - .22, 0), (.08, .14, L), TIMBER, WOOD, .5, "z", "+y")
    with face(k, b, "F"):                                            # deck on the sea side; +Z points out to sea here
        q = 2.9; top = f - .03
        deck(k, -x1, x1, .05, q, top, GREYWOOD)
        for s in (-1, 1):
            line = [(s * x1 - s * .06, top, .15), (s * x1 - s * .06, top, q - .06), (s * .75 + .45, top, q - .06)]
            fence(k, line, .98, "h", (.78, .78, .74), wear=.4)
        for x in (.45 - .24, .45 + .24) if k.detail < 2 else ():         # ladder down to the boat
            k.box((x, -.9, q + .06), (.07, 5.4, .07), TIMBER, GREYWOOD, .5, "y")
        for i in range(12 if k.detail == 0 else 0):
            k.cylinder((.21, top - .35 - i * .3, q + .06), (.69, top - .35 - i * .3, q + .06), .022, TIMBER, GREYWOOD, .5, 6)
        if k.detail < 2:
            for x, z, t in ((-2.6, .5, WOOD), (-2.55, 1.15, GREYWOOD)):
                barrel(k, x, top, z, t)
            k.box((1.3, top + .24, .42), (1.7, .06, .4), TIMBER, WOOD, .4, "x")                                # bench
            for x in (.6, 2.0):
                k.box((x, top + .11, .42), (.06, .22, .34), TIMBER, WOOD, .4, "y")
            for i in range(3):                                          # fish crates
                k.box((2.45 - i * .02, top + .15 + i * .29, 2.1 + i * .03), (.78, .27, .5), "moulded" if i == 1 else TIMBER,
                    (.25, .38, .50) if i == 1 else WOOD, .4, "x")
            for i in range(6):                                          # floats hanging on the wall
                a = f"float{i}"
                buoy(k, -2.52 + .07 * (i % 2), f + 2.35 - i * .24, .17, k.rand(a, .10, .15),
                    k.choice(a + "c", ((.78, .33, .12), (.80, .72, .30), (.76, .76, .72))))
            k.pipe([(-2.5, f + 2.5, .02), (-2.5, f + 2.5, .15), (-2.48, f + .95, .16)], .012, "moulded", (.5, .47, .38), .4,
                5 if k.detail == 0 else 3)
            pillow(k, (-1.2, top, q - .55), (2.4, .7), .12, "deck")
        if k.detail == 0:                                              # life buoy
            t = np.linspace(0, 2 * np.pi, 17)[:-1]
            k.pipe([(-.55 + .27 * np.cos(a), f + 1.45 + .27 * np.sin(a), .1) for a in t], .055, "moulded", (.82, .30, .12), .25, 8, closed=True)
        lamp(k, -2.25, f + 2.0) if k.detail == 0 else None
    with face(k, b, "B"):
        top = f - .03
        deck(k, .35, 2.05, .05, 1.5, top, GREYWOOD, [(.45, 1.35), (1.95, 1.35)], -4)
        fence(k, [(.38, top, .1), (.38, top, 1.45)], .98, "h", (.78, .78, .74), wear=.4)
        fence(k, [(2.02, top, .1), (2.02, top, 1.45)], .98, "h", (.78, .78, .74), wear=.4)
        with k.at((1.2, 0, 1.5)):
            steps(k, 1.4, top, GREYWOOD, "h", (.78, .78, .74))


def spire(k, half, y, apex, tint, eave=.32, wear=.3):
    """Square pyramid that flares at its foot, in shingle courses."""
    H = apex - y; prof = lambda t: (half + eave) * (1 - t) ** 1.0 * (1 - .42 * smooth(0, .16, t))
    n = (30, 5, 3)[k.detail]; q = lambda r, yy: [(r, yy, r), (r, yy, -r), (-r, yy, -r), (-r, yy, r)]
    ts = np.linspace(0, 1, n + 1) if k.detail != 2 else np.array((0, .16, .5, 1)); d = k.detail
    for i, (a, b) in enumerate(zip(ts, ts[1:])):
        lap = .02 if d == 0 else 0; r0, r1 = prof(a) + lap, max(prof(b), .03); lo, hi = q(r0, y + H * a), q(r1, y + H * b)
        for j in range(4):
            c, e = lo[j], lo[(j + 1) % 4]; f, g = hi[(j + 1) % 4], hi[j]
            tone = tuple(x * k.rand(f"sh{i}{j}", .9, 1.1) for x in tint)
            with k.using(snow=.4):
                k.poly([c, e, f, g], "roofing", tone, wear, along=np.subtract(e, c))
            if d == 0 and i:                                            # lip of the course
                m = q(r0 - .025, y + H * a); k.poly([m[j], m[(j + 1) % 4], e, c], "roofing", tone, wear)
    r = prof(0); k.poly(q(r + (.02 if d == 0 else 0), y)[::-1], BOARDS, WHITE, .2)
    return r


def church(k):
    """White village church: west tower with a spire, nave and a lower chancel."""
    white, f, slate = (.90, .90, .87), .75, SLATE
    tall = lambda u, **kw: Win(u, 1.15, 1.0, 2.75, 2, 4, arch=.85, **kw)
    base = dict(paint=white, trim=(.94, .94, .91), roof=slate, cover="slate", plinth=("masonry", (.54, .53, .52)), wear=.10)
    nave = Block(7.0, 9.4, f, 4.6, 50, over=.42, gable=.38, snow=(.19, .8, .55), opens={
        "R": [tall(u) for u in (-3.0, 0, 3.0)], "L": [tall(u) for u in (-3.0, 0, 3.0)], "B": [], "F": [Win(-2.55, 1.15, .7, 1.9, 1, 3, arch=.6),
            Win(2.55, 1.15, .7, 1.9, 1, 3, arch=.6)]}, **base)
    with k.at((0, 0, .4)):
        block(k, nave, "nave")
    chancel = Block(4.8, 4.2, f, 3.7, 50, over=.34, gable=.32, walls="RLB", ends="B", snow=(.19, .9, .7), melt=((-1.0, .2, .46),), opens={
        "B": [Win(0, 1.3, 1.1, 2.6, 2, 4, arch=.95)], "R": [Win(-.3, 1.2, .8, 2.0, 2, 3, arch=.65, lit=.4)], "L": [Win(.3, 1.2, .8, 2.0, 2, 3,
            arch=.65)]}, **base)
    with k.at((0, 0, 6.6)):
        block(k, chancel, "chancel"); chimney(k, -1.0, .2, chancel.ridge + .3, chancel.ridge - 2.2, (.55, .55), 1)
    # tower: a square shaft; the walls have no gable, so they are drawn here
    h, H = 1.6, 8.9; z = -5.55; w = Block(2 * h, 2 * h, f, H, 0, white, base["trim"], slate, wear=.17)
    bell = lambda: Win(0, 6.75, 1.05, 1.6, 1, 1, arch=.7, louvre=True); d = k.detail
    opens = {"F": [Door(0, 1.55, 3.0, (.30, .13, .09), leaves=2, light=0, arch=.75), Win(0, 4.15, .8, 1.6, 2, 3, arch=.6), bell()],
             "R": [Win(0, 1.9, .7, 1.7, 1, 3, arch=.55), bell()], "L": [Win(0, 1.9, .7, 1.7, 1, 3, arch=.55), bell()], "B": [bell()]}
    with k.at((0, 0, z)):
        k.box((0, (f - 2.98) / 2, 0), (2 * h - .05, f + 3.02, 2 * h - .05), "masonry", (.54, .53, .52), .3, skip="-y", cell=1.2 if d == 0 else None)
        for name in "FBRL":
            with face(k, w, name), k.using(shift=(k.rand("tower" + name, 0, 4), 0)):
                holes = [(o.u - o.w / 2, f + o.y, o.u + o.w / 2, f + o.y + o.h) for o in opens[name]] if d == 0 else []
                wall(k, -h, h, f, [(-h, f + H), (h, f + H)], holes, BOARDS, white, .17)
                for i, o in enumerate(opens[name]):
                    opening(k, o, w, .1, f"tower{name}{i}")
                e = .03 if name in "FB" else 0; skip = "-z" if d == 0 else "-z-y+y"
                if d == 2:
                    continue
                for s in (-1, 1):
                    a, c = sorted((s * (h + e), s * (h - .16))); boxes(k, [(a, f + .1, c, f + H)], -.01, .03, BOARDS, w.trim, .17, skip)
                boxes(k, [(-h - e, f + 6.0, h + e, f + 6.2)], -.01, .05, BOARDS, w.trim, .17, skip)
                boxes(k, [(-h - e - .06, f + 6.2, h + e + .06, f + 6.26)], -.01, .10, BOARDS, w.trim, .17, "-z")
                boxes(k, [(-h - e, f + H - .28, h + e, f + H)], -.01, .05, BOARDS, w.trim, .17, skip)
                gap = .9 if name == "F" else 0
                for a, c in ([(-h - e, -gap), (gap, h + e)] if gap else [(-h - e, h + e)]):
                    boxes(k, [(a, f - .04, c, f + .17)], -.05, .04, BOARDS, w.trim, .2, "-z")
        apex = 16.3; r = spire(k, h, f + H - .02, apex, slate)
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
                lamp(k, s * 1.2, f + 2.35)
                k.rail([(s * 1.22, f - .03, .15), (s * 1.22, f - .03, 1.2), (s * 1.22, -.12, 1.2 + 5 * .33)], .95, 1.3, "metal", (.22, .22, .23), .3,
                    2)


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
              snow=(.30, 1.0, .95), melt=((.55, .9, .27),), wear=.5, thick=.13)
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
    roof(k, b); roof_snow(k, b); flue(k, .55, .9, b.ridge + .75, b.ridge - .9, .075)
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
    Part("greenland_small_red", "Greenlandic house, red", "land", greenland_red),
    Part("greenland_small_blue", "Greenlandic house, blue", "land", greenland_blue),
    Part("greenland_small_yellow", "Greenlandic house, yellow", "land", greenland_yellow),
    Part("greenland_small_green", "Greenlandic house, green", "land", greenland_green),
    Part("greenland_large", "Greenlandic community house", "land", greenland_large),
    Part("norway_farmhouse", "Norwegian farmhouse", "land", norway_farmhouse),
    Part("norway_rorbu", "Norwegian fishing cabin on stilts", "land", norway_rorbu),
    Part("church", "Nordic village church", "land", church),
    Part("hut", "Trapper's hut", "land", hut),
)
