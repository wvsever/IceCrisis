"""AF-TERRAIN-003: the skerries of the Atlantic road near Storseisundet, from Kartverket's height model, with the bed of the road."""
import numpy as np
from .. import survey
from ..emit import LEVELS, _bounds, _emit, _tile_table, grid_level
from ..fields import F, blur, fbm, smoothstep
from ..lod import GridLod

CELL, TILE, ROWS, COLUMNS = 2.0, 128, 14, 3       # metres; cells along a tile; tiles along z and x
BED, SHOULDER, UNDER = 4.6, 9.0, .3                 # metres from the middle of the road: level up to here, the surveyed ground from there; how far its bed lies below the asphalt
THRESHOLDS = {"full": (.12, .5, 1.6), "fixture": (.6, 1.5, 4.0)}


def _cubic(a, r, c):
    """Catmull-Rom between the surveyed points, so that no cell of 4 m shows."""
    def along(a, t, axis):
        t = np.clip(t, 0, a.shape[axis] - 1.0); i = np.minimum(t.astype(int), a.shape[axis] - 2); u = (t - i).reshape((-1, 1) if axis == 0 else (1, -1))
        p, q, v, w = (np.take(a, np.clip(i + k, 0, a.shape[axis] - 1), axis) for k in (-1, 0, 1, 2)); return q + .5 * u * (v - p + u * (2 * p - 5 * q + 4 * v - w + u * (3 * (q - v) + w - p)))
    return along(along(a, r, 0), c, 1)


def road_distance(x, z):
    """Metres to the middle of the road and its height there, for a grid of places; only right within 30 m, farther away it is at least 30."""
    s = np.arange(0, survey.data()["road"]["step"] * (len(survey.data()["road"]["stations"]) - 1) + .1, 2.0); p = survey.road(s); far = np.full((len(z), len(x)), 1e3); level = np.zeros_like(far)
    on = np.zeros(len(s), bool)
    for n in range(len(survey.BRIDGES)):
        a, b = survey.bridge(n); on |= (s > a) & (s < b)
    for q in p[~on]:
        i, j = np.searchsorted(x, [q[0] - 30, q[0] + 30]), np.searchsorted(z, [q[2] - 30, q[2] + 30]); box = np.s_[j[0]:j[1], i[0]:i[1]]
        d = np.hypot(x[i[0]:i[1]][None] - q[0], z[j[0]:j[1]][:, None] - q[2]); k = d < far[box]; far[box][k] = d[k]; level[box][k] = q[1]
    return far, level


def relief(seed):
    """x, z, heights and masks on the working grid."""
    h, x0, z0, step = survey.ground(); x, z = ((np.arange(n * TILE + 1) - n * TILE / 2) * CELL for n in (COLUMNS, ROWS))
    # Under water nothing was surveyed: the shore goes on down, steeper than it came, to a bed 14 m deep.
    land = (h > 0).astype(float); wide = sum(blur(land.astype(F), r, 2) for r in (1, 3, 8)) / 3; h = np.where(h > 0, h, -14 * (1 - np.clip(wide * 2, 0, 1)) ** 1.5 - .6)
    y = _cubic(h, (z - z0) / step, (x - x0) / step); gx, gz = np.meshgrid(x, z); far, level = road_distance(x, z); away = smoothstep(BED, SHOULDER, far)
    steep = np.hypot(*np.gradient(y, CELL)); rough = fbm(gx / 7, gz / 7, seed + 1, 4, .55)
    bank = survey.banked(far, level, y, steep)                                                       # broken stone lies there, as parts of AF-ROAD-001
    # What is finer than four metres is invented: rock that the ice has rounded and polished, with long cracks along the coast and some across it.
    y = y + away * (1 - .8 * bank) * rough * np.where(y > -.5, .09 + .2 * np.clip(steep, 0, 1), .2); split = np.zeros_like(y)
    for turn, long, apart, n in ((1.25, 95, 15, 21), (-.35, 60, 34, 31)):
        u, v = np.cos(turn) * gx + np.sin(turn) * gz, np.cos(turn) * gz - np.sin(turn) * gx; f = fbm(u / long, v / apart, seed + n, 2); near = np.abs(f) / np.maximum(np.hypot(*np.gradient(f, CELL)), 1e-4)
        split = np.maximum(split, np.exp(-(near / 1.7) ** 2) * smoothstep(-.1, .25, fbm(gx / 45, gz / 45, seed + n + 1, 2)))
    split = split * away * (1 - bank) * smoothstep(.1, 1, y); y = y - 1.0 * split
    y = np.where(far < SHOULDER, level - UNDER + (y - level + UNDER) * away, y)
    # Snow covers them almost whole. The sea keeps a band at the shore bare, and the wind some knolls and steep sides.
    shore = 1.5 + 1.5 * np.clip(.5 + fbm(gx / 28, gz / 28, seed + 5, 3), 0, 1); snow = np.clip(1.05 + .55 * np.minimum(fbm(gx / 15, gz / 15, seed + 6, 4) + .12, 0) - 1.3 * np.clip(steep - .55, 0, 1), 0, 1) * smoothstep(shore, shore + 1.1, y); snow = np.where(far < BED, 1, snow)
    hollow = np.clip((y - blur(y.astype(F), 3, 2)) * .22, -.45, 0) + 1
    return x, z, y, np.where(y < -3, 8, np.where(far < SHOULDER, .25, 1)), (np.stack([snow, hollow, smoothstep(1.6, .1, y), 0 * y], -1) * 255 + .5).astype(np.uint8)


def build_skerries(out, asset, seed, profile="full"):
    x, z, y, weight, masks = relief(seed); gx, gz = np.meshgrid(x, z); g = GridLod(np.stack([gx, y, gz], -1).astype(F), TILE); w = len(x)
    g.build(THRESHOLDS[profile], weight.astype(F), masks[..., :1].astype(F) * F(.3 / 255)); normals = g.normals()
    uv = lambda v: np.stack([(v % w) * F(CELL), (v // w) * F(CELL)], 1).astype(F)
    levels = [grid_level(g, k, asset, lambda c, r: f"tile_{c:02d}_{r:02d}", "af-rock", masks, uv, normals, g.tile_errors(k)) for k in range(LEVELS)]
    points = [{"id": f"bridge-{n.replace('_', '-')}", "position": [round(float(v), 2) for v in survey.road(np.mean(survey.bridge(i)))], "note": "middle of the deck"} for i, n in enumerate(survey.BRIDGES)]
    return {"provenance": "Height data: © Kartverket, CC BY 4.0. Changed: turned, reduced to 4 m and smoothed; finer relief, snow and the sea bed are invented.", "files": _emit(out, asset, "terrain", levels),
            "bounds": _bounds(levels), "parts": _tile_table(levels), "anchors": points, "road": {"levelWithinMetres": BED, "surveyedFromMetres": SHOULDER}}
