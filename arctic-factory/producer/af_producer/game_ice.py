"""The iceberg and the five drifting floes that the games load as single GLB files, made with the tools for broken ice.

    blender --background --factory-startup --python game_ice.py -- --out DIR [--only ice-floe-a,iceberg] [--texture 2048]

The floes keep the numbers that the rules of Arctic Leap were measured on: EDGE is the waterline in 32 directions, LOW and HIGH
are the bounds, TOP is the height of the snow, WALK is where a bear can stand
and REACH the farthest that any ice may lie from the middle. Only the look is free. The iceberg keeps the size of the one it replaces.
Unwrapping, baking and the pinned GLB export are those of the 3D Factory's ``blender_io``, so the files have the form that the
games already read: one mesh, one material, colour, normal and occlusion-roughness pictures, tangents.
"""
import argparse
import json
from pathlib import Path
import sys
import time

import numpy as np

if __package__:
    from .fields import F
    from .fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft
    from .structures.broken import chip, rotation, union
else:                                                        # run by Blender
    sys.path[:0] = [str(Path(__file__).resolve().parents[1]), str(Path(__file__).resolve().parents[3] / "3d-factory" / "producer")]
    from af_producer.fields import F
    from af_producer.fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft
    from af_producer.structures.broken import chip, rotation, union

FLOES = {
    "ice-floe-a": dict(seed=11, top=.262, low=(-2.915, -1.2832, -2.5982), high=(2.7325, .3115, 2.6332), triangles=23800,
                       edge=(2.6, 2.63, 2.64, 2.41, 2.42, 2.4, 2.42, 2.45, 2.32, 2.4, 2.38, 2.39, 2.43, 2.56, 2.75, 2.72, 2.64, 2.6, 2.52, 2.59, 2.57, 2.4, 2.28, 2.33, 2.39, 2.51, 2.44, 2.59, 2.74, 2.65, 2.64, 2.67),
                       reach=3.08, walk=((2.394, 1.118), (1.043, 2.318), (-.926, 2.318), (-2.576, 1.218), (-2.576, -.834), (-.576, -2.284), (1.444, -2.284), (2.394, -1.284)),
                       # Where the floe cracked and froze together again: heading, offset, start and end along the line.
                       cracks=((.55, .62, -9, 9), (2.05, -.75, .30, 9))),
    "ice-floe-b": dict(seed=43, top=.249, low=(-2.4606, -1.2379, -3.0497), high=(2.2895, .2989, 2.8548), triangles=23800,
                       edge=(2.1, 2.07, 2.13, 2.2, 2.4, 2.55, 2.41, 2.47, 2.61, 2.68, 2.89, 2.47, 2.27, 2.13, 2.02, 2.14, 2.2, 2.15, 2.13, 2.15, 2.4, 2.47, 2.54, 2.62, 2.81, 2.72, 2.63, 2.38, 2.18, 2.2, 2.16, 2.18),
                       reach=3.08, walk=((2.006, 1.051), (.656, 2.501), (-1.276, 2.501), (-2.176, .401), (-2.176, -.595), (-.526, -2.695), (.956, -2.695), (2.006, -1.045)),
                       cracks=((2.35, -.35, -9, .75),)),
    "ice-floe-c": dict(seed=71, top=.258, low=(-1.8178, -1.16, -3.1065), high=(1.722, .3077, 3.1226), triangles=17900,
                       edge=(1.55, 1.51, 1.47, 1.56, 1.87, 2.31, 2.52, 2.68, 2.97, 2.93, 2.97, 2.97, 2.12, 1.81, 1.67, 1.6, 1.51, 1.5, 1.52, 1.65, 1.86, 2.44, 2.63, 2.79, 2.96, 2.9, 2.79, 2.66, 2.29, 1.83, 1.57, 1.51),
                       reach=3.18, walk=((1.51, -1.137), (1.211, 2.167), (.344, 2.749), (-.963, 2.749), (-1.565, 2.557), (-1.29, -2.142), (-.577, -2.733), (.924, -2.733), (1.51, -1.984)),
                       cracks=((1.36, 1.02, -9, 9), (1.78, -1.18, -9, 9))),
    "ice-floe-d": dict(seed=97, top=.255, low=(-2.4131, -1.3238, -2.5579), high=(2.7025, .4678, 2.5638), triangles=18800,
                       edge=(2.55, 2.47, 2.33, 2.21, 2.25, 2.27, 2.19, 2.19, 2.28, 2.3, 2.21, 2.18, 2.33, 2.31, 2.27, 2.12, 2.15, 2.3, 2.25, 2.25, 2.2, 2.26, 2.32, 2.45, 2.28, 2.08, 2.16, 2.11, 2.14, 2.27, 2.31, 2.4),
                       reach=2.73, walk=((2.349, .079), (2.101, .879), (.519, 1.9), (-.92, 1.718), (-2.051, .498), (-2.102, -.55), (-1.023, -1.972), (-.032, -2.198), (1.784, -1.264)),
                       cracks=((1.05, .60, -9, 9),), rubble=(2.0, 1.25, 24)),           # blocks pressed up along one side: middle, spread, how many
    "ice-floe-e": dict(seed=59, top=.246, low=(-3.1565, -1.2091, -2.6506), high=(2.9051, .2957, 2.8517), triangles=17800,
                       edge=(2.63, 2.79, 2.85, 2.65, 2.51, 2.42, 2.48, 2.69, 2.74, 2.73, 2.85, 2.65, 2.58, 2.55, 2.68, 2.96, 2.92, 2.58, 2.49, 2.51, 2.62, 2.85, 2.63, 2.5, 2.33, 2.41, 2.49, 2.76, 3.21, 2.85, 2.68, 2.6),
                       reach=3.33, walk=((2.256, -2.197), (2.541, -.629), (2.541, 1.221), (.602, 2.522), (-1.21, 2.522), (-2.793, .723), (-2.793, -.049), (-1.615, -2.32), (.437, -2.32)),
                       cracks=((.38, .41, -.6, 9), (1.62, .36, -9, .5), (2.60, 2.2, -9, .9))),
}
BERG = dict(seed=5, low=(-13.1474, 0.0, -5.5042), high=(9.8358, 9.9805, 5.0725), triangles=30900)
SNOW, FIRN, ICE, CLEFT, DEEP = (np.array(c, F) for c in ((.93, .95, .967), (.82, .885, .925), (.66, .80, .865), (.30, .585, .72), (.11, .33, .44)))


def mixed(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[:, None]


class Outline:
    """Metres inside a closed line around the middle, given by its corners or by its distance in evenly spread directions from +X towards +Z."""

    def __init__(self, edge, turned=True, step=.01, reach=3.9):
        a = np.arange(len(edge)) * 2 * np.pi / len(edge); self.edge = np.array(edge); q = np.stack([np.cos(a), np.sin(a)], 1) * self.edge[:, None] if turned else self.edge; r = np.roll(q, -1, 0)
        x = np.arange(-reach, reach + step, step); g = np.stack(np.meshgrid(x, x, indexing="ij"), -1).reshape(-1, 2); d = np.full(len(g), 99.0); inside = np.zeros(len(g), bool)
        for u, v in zip(q, r):
            w = v - u; t = np.clip(((g - u) @ w) / (w @ w), 0, 1); d = np.minimum(d, np.linalg.norm(g - u - t[:, None] * w, axis=1))
            crosses = (u[1] > g[:, 1]) != (v[1] > g[:, 1]); inside ^= crosses & (g[:, 0] < (g[:, 1] - u[1]) * (v[0] - u[0]) / np.where(crosses, v[1] - u[1], 1) + u[0])
        self.map = np.where(inside, d, -d).reshape(len(x), len(x)).astype(F); self.step, self.reach = step, reach

    def __call__(self, x, z):
        u, v = ((np.clip(k, -self.reach, self.reach - 2 * self.step) + self.reach) / self.step for k in (x, z)); i, j = u.astype(int), v.astype(int); u, v, m = (u - i).astype(F), (v - j).astype(F), self.map
        return (m[i, j] * (1 - u) + m[i + 1, j] * u) * (1 - v) + (m[i, j + 1] * (1 - u) + m[i + 1, j + 1] * u) * v


class Floe:
    """A broken plate of sea ice under wind-packed snow."""

    def __init__(self, seed, top, low, high, triangles, edge, walk, reach, cracks, rubble=None):
        self.seed, self.top, self.low, self.high, self.triangles, self.cracks = seed, top, np.array(low), np.array(high), triangles, cracks; self.edge = Outline(edge); self.reach = reach; self.walk = Outline(walk, turned=False); self.blocks = self.pile(*rubble) if rubble else None
        self.coarse, self.fine = Breaks((.50, .62, .44), seed + 1), Breaks((.20, .13, .18), seed + 2)

    def pile(self, middle, spread, count):
        """Blocks along the rim, outside the place where a bear walks."""
        r = np.random.Generator(np.random.PCG64(self.seed + 3)); out = []
        for _ in range(count):
            aside = r.uniform(-1, 1); a = middle + spread * aside; much = (1 - .6 * aside ** 2) * r.uniform(.5, 1.1); far = np.interp(a % (2 * np.pi), np.arange(33) * np.pi / 16, [*self.edge.edge, self.edge.edge[0]]) - r.uniform(.02, .14)
            out.append(chip(r, np.array((.62, .15, .46)) * (much, much ** .5, much), (np.cos(a) * far, self.top + r.uniform(-.03, .04) * much, np.sin(a) * far), rotation(r.uniform(0, 360), r.uniform(-28, 28), r.uniform(-16, 16)), 5))
        return union(*out)

    def crack(self, p):
        """Metres to the nearest place where the floe had cracked."""
        best = np.full(len(p), 9, F)
        for i, (angle, offset, start, end) in enumerate(self.cracks):
            c, s = np.cos(angle), np.sin(angle); along = p[:, 0] * s - p[:, 2] * c; line = np.stack([along, np.full_like(along, 7.3 * i), 0 * along], -1)
            bent = .16 * noise3(line, (1.5, 1, 1), self.seed + 4) + .05 * noise3(line, (.37, 1, 1), self.seed + 5)
            best = np.minimum(best, np.abs(p[:, 0] * c + p[:, 2] * s - offset - bent) + .2 * soft(start + .4, start, along) + .2 * soft(end - .4, end, along))
        return best

    def snow(self, p, e):
        """Height of the snow."""
        flat = p * np.array([1, 0, 1], F); c, s = np.cos(self.seed), np.sin(self.seed); wind = np.stack([flat[:, 0] * c + flat[:, 2] * s, 0 * e, flat[:, 2] * c - flat[:, 0] * s], -1).astype(F)
        ridged = 1 - np.abs(noise3(wind, (1.5, 1, .42), self.seed + 6)); drift = .026 * noise3(flat, (1.9, 1, 1.9), self.seed + 7) + .034 * (ridged - .6) + .007 * noise3(wind, (.5, 1, .15), self.seed + 8)
        calm = .3 + .7 * soft(.35, 1.0, e)                      # a bear climbs out over the rim
        return self.top + .014 + (drift - .045 * soft(.10, .0, self.crack(p))) * calm - .05 * soft(.10, .0, e) ** 2 - .032 * soft(.50, .0, self.walk(p[:, 0], p[:, 2]))

    def brink(self, p):
        """Metres inside the edge; above the water the ice also reaches as far as a bear may stand."""
        x, z = p[:, 0], p[:, 2]; return np.maximum(self.edge(x, z), self.walk(x, z) - .12 + .20 * soft(.05, .16, p[:, 1]))

    def whole(self, p):
        """Ice and snow before anything has broken off."""
        y, e = p[:, 1], self.brink(p); flat = p * np.array([1, .3, 1], F); rough = noise3(flat, (.9, .9, .9), self.seed + 9)
        wall = e + .05 * rough * soft(.06, .2, y) - .06 * np.exp(-((y - .035) / .05) ** 2); foot = soft(-.04, -.30, y) * (.17 + .09 * rough); keel = .80 * soft(-.30, -1.45, y) ** 1.4
        under = y + 1.12 + .16 * noise3(flat, (1.3, 1, 1.3), self.seed + 10) + .06 * noise3(flat, (.45, 1, .45), self.seed + 11)
        return np.minimum(np.minimum(wall + foot - keel, self.snow(p, e) - y), under)

    def field(self, p):
        y = p[:, 1]; f = numeric(self.whole, p, .012); x, z = p[:, 0], p[:, 2]; rim = soft(.24, .12, self.edge(x, z)) * np.where(y > .1, soft(.01, -.06, self.walk(x, z)), 1)
        f = blend(f, self.coarse.field(p, lambda q: self.whole(q) > .07), rim * .9, F(.045) + np.where(y > 0, F(.07) * soft(.04, .10, y), F(.11) * soft(-.06, -.2, y)))
        f = blend(f, self.fine.field(p, lambda q: self.whole(q) > .03), rim * soft(-.35, .3, noise3(p, (.8, .8, .8), self.seed + 13)) * .85, F(.02) + F(.035) * soft(.03, .09, np.abs(y)))
        if self.blocks:
            w, h = numeric(lambda q: np.minimum(self.blocks(q), np.maximum(.07 - self.walk(q[:, 0], q[:, 2]), self.top + .03 - q[:, 1])), p, .012); k = w > f[0]; f = np.where(k, w, f[0]), np.where(k[:, None], h, f[1])
        return f

    def surface(self, step=.026):
        low, high = self.low - .25, self.high + (.25, .22, .25)
        def grid(x, y, z):
            a = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F); v = np.empty(len(a), F)
            for s in range(0, len(a), 1 << 19):
                q = a[s:s + (1 << 19)]; v[s:s + (1 << 19)] = np.maximum(self.whole(q), self.blocks(q)) if self.blocks else self.whole(q)
            return v.reshape(np.broadcast_shapes(x.shape, y.shape, z.shape))
        p, tri, inside = contour(grid, self.field, low, high, step, .20 + step); p, tri = largest(p, tri, len(tri) // 3)
        return p, tri, openness(inside, low, step, (.12, .40))

    def fitted(self, p, tri):
        """Points moved so that the waterline and the bounds are exactly those of the rules."""
        n = len(self.edge.edge); way = np.arange(4 * n) * np.pi / 2 / n; want = np.interp(way, [*way[::4], 2 * np.pi], [*self.edge.edge, self.edge.edge[0]]); c, s = np.cos(way), np.sin(way); p = p.copy()
        far = np.linspace(1, 3.6, 521); stand = np.array([far[self.walk(a * far, b * far) > 0].max() for a, b in zip(c, s)]); least = np.maximum(want - .03, stand - .12)            # nobody stands over open water
        for _ in range(4):
            found = waterline(p, tri, way); push = np.maximum(1, least / found); push[::4] = (want / found)[::4]; p[:, [0, 2]] *= np.interp(np.arctan2(p[:, 2], p[:, 0]) % (2 * np.pi), [*way, 2 * np.pi], [*push, push[0]])[:, None]
        for _ in range(4):
            push = (want / waterline(p, tri, way))[::4]; p[:, [0, 2]] *= np.interp(np.arctan2(p[:, 2], p[:, 0]) % (2 * np.pi), [*way[::4], 2 * np.pi], [*push, push[0]])[:, None]
        y = p[:, 1]; deep = y < -.2; p[:, 1] = np.where(deep, -.2 + (y + .2) * (self.low[1] + .2) / (y.min() + .2), y); above = y > self.top; p[above, 1] = self.top + (y[above] - self.top) * (self.high[1] - self.top) / (y.max() - self.top)
        for _ in range(6):                                   # the foot under water reaches out to the bounds
            for k in (0, 2):
                for side, far in ((-1, self.low[k]), (1, self.high[k])):
                    out = p[:, k] * side; w = np.clip(out / abs(far) * 2 - 1, 0, 1) ** 2 * soft(-.06, -.28, p[:, 1]); first = np.argmax(np.where(w > .5, out, -9)); p[:, k] += side * (abs(far) - out[first]) * w / w[first]
            p[:, [0, 2]] *= np.minimum(1, self.reach / np.hypot(p[:, 0], p[:, 2]))[:, None]
        for k in (0, 2):
            p[:, k] = np.clip(p[:, k], self.low[k], self.high[k])
        return p

    def colours(self, p, n, look):
        y = p[:, 1]; near, wide = look(p, n); e = self.edge(p[:, 0], p[:, 2]); grain, broad = noise3(p, (.045,) * 3, self.seed + 20), noise3(p, (.7, .5, .7), self.seed + 21); fine = noise3(p, (.013,) * 3, self.seed + 22)
        bed = np.stack([p[:, 0] * .25, y + .02 * broad, p[:, 2] * .25], -1).astype(F); layers = noise3(bed, (.5, .035, .5), self.seed + 23)
        lies = y - self.top + .085 + .02 * noise3(p, (.35, 9, .35), self.seed + 25) + .006 * grain
        snow = np.maximum(soft(-.006, .008, lies), .9 * soft(.62, .86, n[:, 1] + .12 * grain) * soft(.05, .10, y)) * soft(.04, .07, y)
        gap = self.crack(p); vein = soft(.07, .0, np.abs(noise3(p, (.34, .22, .34), self.seed + 24))) * soft(-.1, .5, broad)
        c = mixed(ICE, FIRN, .45 + .45 * soft(.0, .2, y) + .25 * broad + .18 * layers + .12 * grain); c = mixed(c, CLEFT, .75 * soft(.50, .12, wide) * (1 - .5 * soft(.05, .25, y)) + .25 * soft(.06, .0, y)); c = mixed(c, FIRN, .35 * vein)
        c = mixed(c, DEEP, .9 * soft(.0, -.65, y) + .12 * broad * (y < 0)); c = mixed(c, mixed(FIRN, SNOW, .8 + .35 * broad + .12 * grain), snow); c = mixed(c, CLEFT * .6 + FIRN * .4, .45 * soft(.022, .0, gap) * snow * (e > .1))
        rough = .46 + .10 * grain + .10 * layers; rough = rough + (.90 + .04 * fine - rough) * snow; rough = rough + (.16 - rough) * .8 * soft(.07, .0, y)
        ao = np.clip(.42 + .40 * soft(.05, .46, near) + .22 * soft(.08, .45, wide), .3, 1)
        relief = snow * (.0016 * grain + .0003 * fine) + (1 - snow) * (.0045 * grain + .0035 * layers + .0010 * fine - .003 * vein)
        return c, rough, ao, relief


class Berg:
    """A weathered fragment of a glacier: what is left of its level top leans, a tower stands at one end, and every face is a break."""

    def __init__(self, seed, low, high, triangles):
        self.seed, self.low, self.high, self.triangles = seed, np.array(low), np.array(high), triangles; r = np.random.Generator(np.random.PCG64(seed))
        def body(at, half, tall, lean, top, sides=8):
            a = (np.arange(sides) + r.uniform(-.34, .34, sides)) * 2 * np.pi / sides; y = r.uniform(*lean, sides); n = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1)
            d = r.uniform(.80, 1, sides) * np.hypot(half[0] * np.cos(a), half[1] * np.sin(a)); planes = [(n[i], d[i]) for i in range(sides)] + [(np.array(t[:3]) / np.linalg.norm(t[:3]), t[3] * tall / np.linalg.norm(t[:3])) for t in top]
            return [(k.astype(F), F(v + k @ np.array((at[0], 0, at[1])))) for k, v in planes]
        self.bodies = [body((-1.6, -.2), (5.0, 4.6), 9.6, (.03, .15), ((.30, 1, .10, 1.0), (-.75, 1, -.25, 1.08))), body((4.4, .1), (5.4, 4.5), 5.4, (.02, .16), ((.16, 1, -.12, 1.0), (.5, .9, .5, 1.25))),
                       body((-8.3, .2), (4.9, 4.2), 4.3, (.03, .2), ((-.20, 1, .14, 1.0),)), body((1.6, 1.9), (3.1, 3.2), 7.0, (.03, .2), ((.1, 1, .45, 1.0),), 7)]
        self.sizes = Breaks((3.1, 4.3, 2.6), seed + 1), Breaks((1.25, 2.1, 1.1), seed + 2), Breaks((.55, .62, .5), seed + 3)

    def whole(self, p):
        v = np.full(len(p), -99, F)
        for planes in self.bodies:
            e = np.full(len(p), 99, F)
            for n, d in planes:
                np.minimum(e, d - p @ n, out=e)
            h = np.maximum(.8 - np.abs(v - e), 0) / F(.8); v = np.maximum(v, e) + h * h * F(.2)
        v = v + .30 * noise3(p, (4.5, 6, 4.5), self.seed + 4) + .12 * noise3(p, (1.6, 2.2, 1.6), self.seed + 5); y = p[:, 1]
        return v - .34 * np.exp(-((y - .55) / .42) ** 2)

    def field(self, p):
        y = p[:, 1]; f = numeric(self.whole, p, .05); share = soft(-.5, .2, noise3(p, (5, 6, 5), self.seed + 6))
        f = blend(f, self.sizes[0].field(p, lambda q: self.whole(q) > .55), .85 * share, .95)
        f = blend(f, self.sizes[1].field(p, lambda q: self.whole(q) > .30), .9 * soft(-.1, .45, noise3(p, (3.6, 4.4, 3.6), self.seed + 7)), .50)
        v, g = blend(f, self.sizes[2].field(p, lambda q: self.whole(q) > .13), .85 * soft(.25, .6, noise3(p, (2.2, 2.6, 2.2), self.seed + 8)), .20)
        k = y < v; return np.where(k, y, v), np.where(k[:, None], np.array([0, 1, 0], F), g)

    def surface(self, step=.11):
        low, high = self.low - (1.6, .33, 1.6), self.high + (1.6, 1.6, 1.6)
        def grid(x, y, z):
            a = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F); v = np.empty(len(a), F)
            for s in range(0, len(a), 1 << 19):
                q = a[s:s + (1 << 19)]; v[s:s + (1 << 19)] = np.minimum(self.whole(q), q[:, 1])
            return v.reshape(np.broadcast_shapes(x.shape, y.shape, z.shape))
        p, tri, inside = contour(grid, self.field, low, high, step, 1.5); p, tri = largest(p, tri, len(tri) // 3)
        return p, tri, openness(inside, low, step, (.55, 1.9))

    def fitted(self, p, tri):
        return self.low + (p - p.min(0)) / (p.max(0) - p.min(0)) * (self.high - self.low)

    def colours(self, p, n, look):
        y = p[:, 1]; near, wide = look(p, n); grain, broad = noise3(p, (.16,) * 3, self.seed + 20), noise3(p, (2.6, 2.2, 2.6), self.seed + 21); fine = noise3(p, (.055,) * 3, self.seed + 22)
        tilt = np.stack([p[:, 0] * .2, y - .22 * p[:, 0] + .15 * broad, p[:, 2] * .2], -1).astype(F); layers = noise3(tilt, (1, .32, 1), self.seed + 23); scar = soft(.25, .55, noise3(p, (3.4, 4.5, 3.4), self.seed + 24))
        snow = soft(.50, .74, n[:, 1] + .10 * grain) * soft(.35, .9, y) * (.35 + .65 * soft(.1, .35, wide))
        c = mixed(ICE, FIRN, .62 + .34 * broad + .20 * layers + .10 * grain - .55 * scar); c = mixed(c, CLEFT, soft(.56, .18, wide) + .25 * scar); c = mixed(c, SNOW, snow); c = mixed(c, CLEFT * .75, .7 * soft(.75, .1, y + .12 * grain))
        rough = .58 + .10 * grain + .08 * layers - .14 * scar; rough = rough + (.90 - rough) * snow; rough = rough + (.2 - rough) * .8 * soft(.7, .15, y)
        ao = np.clip(.40 + .42 * soft(.05, .46, near) + .22 * soft(.08, .45, wide), .3, 1)
        return c, rough, ao, (1 - .6 * snow) * (.007 * grain * soft(-.2, .8, broad) + .004 * fine) + .016 * layers * (1 - snow)


def waterline(p, tri, way):
    """Distance from the middle to the farthest ice at Y = 0 in each direction."""
    t = p[tri]; t = t[(t[..., 1].min(1) < 0) & (t[..., 1].max(1) >= 0)]; cuts = []
    for k in range(3):
        a, b = t[:, k], t[:, (k + 1) % 3]; d = a[:, 1] - b[:, 1]; cuts.append(np.where(((a[:, 1] < 0) != (b[:, 1] < 0))[:, None], a + (b - a) * (a[:, 1] / np.where(d == 0, 1, d))[:, None], np.nan))
    cuts = np.stack(cuts, 1); seg = np.array([c[~np.isnan(c[:, 0])][:2] for c in cuts])[:, :, [0, 2]]; out = np.zeros(len(way))
    for i, w in enumerate(way):
        c, s = np.cos(w), np.sin(w); side = seg[..., 1] * c - seg[..., 0] * s; hit = (side[:, 0] < 0) != (side[:, 1] < 0); a, b = seg[hit, 0], seg[hit, 1]; f = (side[hit, 0] / (side[hit, 0] - side[hit, 1]))[:, None]; q = a + (b - a) * f; out[i] = (q[:, 0] * c + q[:, 1] * s).max()
    return out


def budget(p, tri, most, size):
    """The coarsest-needed surface: the tolerance at which at most ``most`` triangles are left."""
    move = .0002 * size
    while True:
        p, tri, _ = decimate(p, tri, move, .09 * size)
        if len(tri) <= most:
            return p, tri, move
        move *= 1.05 if len(tri) < 1.35 * most else 1.18


def make(name, texture):
    """Mesh, pictures and facts of one piece."""
    spec = BERG if name == "iceberg" else FLOES[name]; piece = (Berg if name == "iceberg" else Floe)(**spec); size = float((piece.high - piece.low).max())
    p, tri, look = piece.surface(); rows = len(tri); p, tri, move = budget(p, tri, piece.triangles, size)
    e1, e2 = p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]; tri = tri[np.linalg.norm(np.cross(e1, e2), axis=1) > 2e-7 * size * size]
    fit = piece.fitted(p, tri); return piece, look, p, fit, tri, dict(contoured=rows, triangles=len(tri), moved=round(move, 4))


PIECES = {                                                   # name: (seed, half width, thickness, triangles): broken ice on a shore, about 1 across; growlers have radius 1
    "slab-thin": (12, .50, .24, 48), "slab": (27, .50, .36, 42), "block": (41, .50, .52, 54), "chunk": (14, .46, .74, 80), "growler-a": (3, 1.0, 1.55, 720), "growler-b": (8, 1.0, 1.45, 720)}


def piece(name):
    """Points and triangles of one of PIECES. Small pieces are bare breaks; what floats has lost more, and the sea has cut a notch into it."""
    seed, wide, thick, most = PIECES[name]; afloat = name.startswith("growler"); r = np.random.Generator(np.random.PCG64(seed)); k = 7 if afloat else 6; a = (np.arange(k) + r.uniform(-.36, .36, k)) * 2 * np.pi / k
    n = [(np.cos(q), r.uniform(-.28, .34), np.sin(q)) for q in a] + [(r.uniform(-.32, .32), 1, r.uniform(-.3, .3)), (r.uniform(-.7, .7), 1, r.uniform(-.7, .7)), (r.uniform(-.12, .12), -1, r.uniform(-.12, .12))]
    d = [*(wide * r.uniform(.80, 1, k)), thick * .5, thick * .56, thick * .5]; n = np.array(n); length = np.linalg.norm(n, axis=1); n, d = (n / length[:, None]).astype(F), (d / length).astype(F)
    def whole(p):
        v = (d - p @ n.T).min(1) + F(.05 * wide) * noise3(p, (.7 * wide,) * 3, seed + 1)
        return v - F(.07) * np.exp(-((p[:, 1] + .02) / .10) ** 2) if afloat else v
    big, small = Breaks((.62 * wide, .5 * min(thick, wide), .55 * wide), seed + 2), Breaks((.30 * wide, .32 * wide, .27 * wide), seed + 3)
    def field(p):
        f = blend(numeric(whole, p, .01), big.field(p, lambda q: whole(q) > .13 * wide), (.6 if afloat else .9) * soft(-.5, .1, noise3(p, (1.1 * wide,) * 3, seed + 4)), (.18 if afloat else .26) * wide)
        return blend(f, small.field(p, lambda q: whole(q) > .05 * wide), .8 * soft(.1, .5, noise3(p, (.8 * wide,) * 3, seed + 5)), .06 * wide) if afloat else f
    reach = np.array([1.35 * wide, .75 * thick, 1.35 * wide]); grid = lambda x, y, z: (lambda q, size: whole(q).reshape(size))(np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F), np.broadcast_shapes(x.shape, y.shape, z.shape))
    p, tri = contour(grid, field, -reach, reach, wide / 30, .5 * wide)[:2]; p, tri = largest(p, tri, len(tri) // 2); move = .002 * wide
    while len(tri) > most:
        p, tri, _ = decimate(p, tri, move, 9); move *= 1.12
    across = np.hypot(p[:, 0], p[:, 2]).max() if afloat else (p.max(0) - p.min(0))[[0, 2]].max(); p = p / across
    if afloat:
        p[:, 1] += .80 - p[:, 1].max(); p[:, [0, 2]] *= .93 / waterline(p, tri, np.arange(32) * np.pi / 16).mean()
    return p, tri


def write_pieces(path):
    """The small pieces as a TypeScript module: 16-bit corners in 1/16384 and lists of triangles."""
    from base64 import b64encode
    rows = []
    for name in PIECES:
        p, tri = piece(name); used, t = np.unique(tri, return_inverse=True); at = np.round(p[used] * 16384).astype("<i2"); rows.append(f"  '{name}': ['{b64encode(at.tobytes()).decode()}', '{b64encode(t.reshape(-1).astype('<u2').tobytes()).decode()}'],"); print("PIECE", name, len(tri), np.round(p.min(0), 2), np.round(p.max(0), 2), flush=True)
    path.write_text("/** Broken ice, calculated once by the repository's tool for ice (`--pieces` of game_ice.py). Corners in 1/16384 and triangles, both 16 bits. Do not edit. */\nexport const PIECES = {\n" + "\n".join(rows) + "\n} as const;\n")


FAR = {                                                      # name: (kind in bergs.py, seed): icebergs on the horizon, at most FAR_TRIANGLES each
    "table-a": ("tabular", 4), "table-b": ("tabular", 11), "peaks-a": ("pinnacled", 5), "peaks-b": ("pinnacled", 23),
    "wedge-a": ("tilted", 7), "wedge-b": ("wedge", 9), "dome-a": ("blocky", 3), "dome-b": ("drydock", 6)}
FAR_TRIANGLES = 1500


def far(name):
    """Points, how open to the sky each of them is (0-1) and triangles. The longest side lies along X and reaches 1, as does the shorter side along Z; the top is at 1, the water at 0."""
    from .bergs import KINDS, berg
    kind, seed = FAR[name]; R = KINDS[kind][0]; p, _, mask, tri = berg(kind, seed, R / 46, (.012 * R,))[0]
    at, back = np.unique(np.round(p, 4), axis=0, return_inverse=True); back = back.reshape(-1); share = np.bincount(back, mask[:, 1]) / np.bincount(back); p, tri = at, back[tri]
    dry = (p[tri, 1] > -.10 * R).any(1); p, tri, (share,) = trimmed(p, tri[dry], share); p[:, 1] = np.maximum(p[:, 1], -.16 * R); move = .004 * R
    while len(tri) > FAR_TRIANGLES:
        before = p; p, tri, _ = decimate(p, tri, move, .5 * R); move *= 1.12
        near = np.concatenate([((before - q) ** 2).sum(1).argmin(keepdims=True) for q in p]); share = share[near]; p, tri, (share,) = trimmed(p, tri, share)
    top = p[:, [0, 2]][p[:, 1] > 0]; top = top - top.mean(0); way = np.linalg.eigh(top.T @ top)[1][:, 1]; x, z = p[:, 0] * way[0] + p[:, 2] * way[1], p[:, 2] * way[0] - p[:, 0] * way[1]
    fit = lambda v: (v - (v.max() + v.min()) / 2) / ((v.max() - v.min()) / 2)
    return np.stack([fit(x), p[:, 1] / p[:, 1].max(), fit(z)], 1), share, tri


def trimmed(p, tri, *more):
    used, t = np.unique(tri, return_inverse=True); return p[used], t.reshape(-1, 3), [m[used] for m in more]


def write_far(path):
    """The far icebergs as a TypeScript module: 16-bit corners in 1/16384, 8 bits of open sky and lists of triangles."""
    from base64 import b64encode
    text = lambda a: b64encode(a.tobytes()).decode(); rows = []
    for name in FAR:
        p, share, tri = far(name); rows.append(f"  '{name}': ['{text(np.round(p * 16384).astype('<i2'))}', '{text(np.round(share * 255).astype('u1'))}', '{text(tri.reshape(-1).astype('<u2'))}'],"); print("FAR", name, len(p), len(tri), np.round(p.min(0), 2), round(float(share.min()), 2), flush=True)
    path.write_text("/** Icebergs on the horizon, calculated once by the repository's tool for ice (`--far` of game_ice.py): corners in 1/16384 (16 bits), how open each is to the sky (8 bits) and triangles (16 bits). Do not edit. */\nexport const FAR_ICE = {\n" + "\n".join(rows) + "\n} as const;\n")


def build(name, out, texture, quality):
    """Run inside Blender: unwrap, bake and export."""
    import blender_io as bio
    import bpy
    import core
    start = time.time(); piece, look, free, p, tri, facts = make(name, texture); bio.reset()
    uv = bio.unwrap(p, tri, 62, .0015); src, nrm, t = shade(p, tri, 40); corners = np.arange(len(tri) * 3).reshape(-1, 3)
    data, mask = core.rasterize(uv, corners, np.concatenate([free[tri].reshape(-1, 3), nrm[t].reshape(-1, 3), p[tri].reshape(-1, 3)], 1).astype(np.float32), corners, texture)
    at, n, real = data[mask][:, :3], data[mask][:, 3:6], data[..., 6:]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6); parts = [piece.colours(at[i:i + 400000], n[i:i + 400000], look) for i in range(0, len(at), 400000)]; color, rough, ao, relief = (np.concatenate(k) for k in zip(*parts))
    height = np.zeros(mask.shape, np.float32); height[mask] = relief; normal = core.normal_from_height(height, mask, real); maps = np.zeros((*mask.shape, 6), np.float32); maps[mask] = np.concatenate([color, ao[:, None], rough[:, None], np.zeros((len(ao), 1))], 1); maps = core.dilate(np.clip(maps, 0, 1), mask)
    obj = bio.mesh_object(name, p, tri, uv); obj.data.normals_split_custom_set((nrm[t].reshape(-1, 3) @ bio.AXES.T).tolist())
    obj.data.materials.append(bio.material(name, core.to8(maps[..., :3]), core.to8(maps[..., 3:]), core.encode_normal(normal), quality=quality))
    bio.export(out / (name + ".glb")); facts.update(bytes=(out / (name + ".glb")).stat().st_size, filled=round(float(mask.mean()), 3), seconds=round(time.time() - start, 1)); print("MADE", name, json.dumps(facts), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", type=Path); parser.add_argument("--pieces", type=Path, help="write the small pieces to this TypeScript file instead"); parser.add_argument("--far", type=Path, help="write the icebergs on the horizon to this TypeScript file instead"); parser.add_argument("--only"); parser.add_argument("--texture", type=int, default=2048); parser.add_argument("--quality", type=int, default=77)
    a = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if a.pieces:
        return write_pieces(a.pieces)
    if a.far:
        return write_far(a.far)
    a.out.mkdir(parents=True, exist_ok=True)
    for name in a.only.split(",") if a.only else [*FLOES, "iceberg"]:
        build(name, a.out, a.texture, a.quality)


if __name__ == "__main__":
    main()
