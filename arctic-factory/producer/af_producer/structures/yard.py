"""AF-TERRAIN-002: a low rock islet with a level yard, on which single objects are reviewed. Not part of any landscape."""
import numpy as np
from ..build import _bounds, _emit, _tile_table
from ..fields import fbm, smoothstep
from ..materials_data import MATERIALS
from ..mesh import Mesh, vertex_normals

HALF_X, HALF_Z, LEVEL = 75.0, 32.0, 2.5         # the yard is level within this rectangle; water starts about 14 m outside it


def height(x, z, seed):
    d = np.hypot(np.maximum(np.abs(x) - HALF_X, 0), np.maximum(np.abs(z) - HALF_Z, 0))
    rough = fbm(x / 9, z / 9, seed + 1, 5, .55)
    shore = smoothstep(0, 26, d + 5 * fbm(x / 21, z / 21, seed + 2, 3) * smoothstep(0, 8, d))
    return LEVEL + .07 * rough + 1.2 * rough * smoothstep(1, 10, d) - 9 * shore - .35 * np.maximum(d - 26, 0)


def build_yard(out, asset, seed):
    levels, steps = [], (.8, 1.6, 3.2)
    for k, step in enumerate(steps):
        x, z = np.arange(-128, 128.01, step), np.arange(-89.6, 89.61, step)
        gx, gz = np.meshgrid(x, z); y = height(gx, gz, seed)
        p = np.stack([gx, y, gz], -1).reshape(-1, 3); w = len(x)
        r, c = [a.ravel() for a in np.mgrid[0:len(z) - 1, 0:w - 1]]; i = r * w + c
        tri = np.concatenate([np.stack([i, i + w, i + w + 1], 1), np.stack([i, i + w + 1, i + 1], 1)])
        snow = np.clip(.52 + .9 * fbm(gx / 14, gz / 14, seed + 5, 4), 0, 1) * smoothstep(1.2, 2.1, y)
        mask = np.stack([snow, np.ones_like(y), smoothstep(1.1, .1, y), np.zeros_like(y)], -1).reshape(-1, 4)
        m = Mesh(p, vertex_normals(p.astype(np.float32), tri), np.stack([gx, gz], -1).reshape(-1, 2) / MATERIALS["af-rock"]["tileMetres"],
                 tri, "af-rock", (mask * 255 + .5).astype(np.uint8), f"{asset}/islet/lod{k}")
        levels.append([m])
    fine = levels[0][0].positions.astype(np.float64)
    for k, (m,) in enumerate(levels):                             # vertical distance at the LOD0 vertices bounds the true distance
        step = steps[k]; g = m.positions[:, 1].reshape(-1, int(round(256 / step)) + 1).astype(np.float64)
        c, r = (fine[:, 0] + 128) / step, (fine[:, 2] + 89.6) / step
        j, i = np.minimum(c.astype(int), g.shape[1] - 2), np.minimum(r.astype(int), g.shape[0] - 2); u, v = c - j, r - i
        a, b, d, e = g[i, j], g[i, j + 1], g[i + 1, j], g[i + 1, j + 1]
        y = np.where(v >= u, a + v * (d - a) + u * (e - d), a + u * (b - a) + v * (e - b))
        m.extras = {"geometricErrorMetres": round(float(np.abs(y - fine[:, 1]).max()), 4) if k else 0.0}
    return {"provenance": "Original synthetic review ground; not a place.", "files": _emit(out, asset, "terrain", levels),
            "bounds": _bounds(levels), "parts": _tile_table(levels), "anchors": [{"id": "yard", "position": [0, LEVEL, 0], "note": "level yard"}],
            "yard": {"halfX": HALF_X, "halfZ": HALF_Z, "y": LEVEL}}
