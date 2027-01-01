"""Single pieces of broken ice and rock for the kit: a shape as metres inside it, from which ``fracture`` breaks blocks along planes.

All levels of a piece come from one surface, so a coarser one never shows another shape.
"""
from functools import lru_cache
import zlib
import numpy as np
from ..fields import F
from ..fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, shade, soft

LEVELS = ((.0045, .17), (.016, .45), (.05, 1.1))             # how far the surface may move and the longest edge, as shares of the size
_ways = {}


def planes(n, d, at=(0, 0, 0)):
    """Convex body of half-spaces n @ p < d about `at`, in metres inside it."""
    n = np.asarray(n, float); n = n / np.linalg.norm(n, axis=1, keepdims=True); d = (np.asarray(d, float) + n @ np.array(at, float)).astype(F); n = n.astype(F)
    def f(p):
        v = np.full(len(p), 99, F)
        for a, b in zip(n, d):
            np.minimum(v, b - p @ a, out=v)
        return v
    return f


def chip(r, size, at=(0, 0, 0), turn=None, sides=6, wedge=.35):
    """A block as it breaks off a sheet: two nearly level faces and a few uneven sides. `turn` is a 3x3 rotation."""
    w, h, d = np.array(size, float) / 2; a = (np.arange(sides) + r.uniform(-.35, .35, sides)) * 2 * np.pi / sides; c, s = np.cos(a), np.sin(a)
    n = np.concatenate([np.stack([c / w, r.uniform(-.18, .18, sides) / max(w, d), s / d], 1), [[r.uniform(-.1, .1) * wedge, 1, r.uniform(-.1, .1) * wedge], [r.uniform(-.1, .1), -1, r.uniform(-.1, .1)]]])
    far = np.concatenate([r.uniform(.78, 1.0, sides), [h, h]]); L = np.linalg.norm(n, axis=1); n, far = n / L[:, None], far / L
    body = planes(n if turn is None else n @ np.asarray(turn).T, far, at); body.ball = np.array(at, F), F(1.25 * np.sqrt(w * w + h * h + d * d) + .4 * min(w, h, d) + .15)
    return body


def rotation(yaw, pitch, roll=0.0):
    (cy, sy), (cp, sp), (cr, sr) = ((np.cos(v), np.sin(v)) for v in np.radians([yaw, pitch, roll]))
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])


def union(*fields):
    def f(p):
        v = np.full(len(p), -9, F)
        for g in fields:
            if hasattr(g, "ball"):                           # a chip matters near itself only
                at, reach = g.ball; k = np.flatnonzero((np.abs(p - at) < reach).all(1))
                if len(k):
                    v[k] = np.maximum(v[k], g(p[k]))
            else:
                np.maximum(v, g(p), out=v)
        return v
    return f


@lru_cache(16)                                               # a group of rocks asks for this many at each level
def _surface(key):
    whole, low, high, size, seed, lost, cells, calm, levels, grain = _ways[key]; span = np.array(high, float) - low; step = max(size / 28, float(np.prod(span)) ** (1 / 3) / 110)
    big, small = Breaks(np.array((.30, .22, .27)) * size * cells, seed + 1), Breaks(np.array((.105, .12, .10)) * size * cells, seed + 2); q = F(size)

    def rough(p):
        return whole(p) + q * F(.018 * grain) * noise3(p, (.42 * size,) * 3, seed + 3) + q * F(.008 * grain) * noise3(p, (.13 * size,) * 3, seed + 4)
    def first(p):
        share = lost * soft(-.45, .25, noise3(p, (.8 * size,) * 3, seed + 5)) * calm(p)
        return blend(numeric(rough, p, step * .5), big.field(p, lambda c: rough(c) > q * F(.055)), share, .13 * q)
    def field(p):
        share = lost * soft(-.1, .45, noise3(p, (.5 * size,) * 3, seed + 6)) * calm(p)
        return blend(first(p), small.field(p, lambda c: first(c)[0] > q * F(.018)), .9 * share, .05 * q)
    def grid(x, y, z):
        a = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F)
        return np.concatenate([whole(a[i:i + 400000]) for i in range(0, len(a), 400000)]).reshape(np.broadcast_shapes(x.shape, y.shape, z.shape))
    p, tri = contour(grid, field, low, high, step, .17 * size + 2 * step)[:2]; p, tri = largest(p, tri, max(40, len(tri) // 40)); out = []
    for move, edge in levels:
        p, tri, _ = decimate(p, tri, move * size, edge * size); e1, e2 = p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]
        src, nrm, t = shade(p, tri[np.linalg.norm(np.cross(e1, e2), axis=1) > 4e-6]); points = p[src]; fine = points.astype(F)
        fresh = soft(.02, .09, (whole(fine) / q)) + .35 * soft(.0, .5, noise3(fine, (.6 * size,) * 3, seed + 7)); out.append((points, nrm, t, np.clip(fresh, 0, 1)))
    return out


def solid(k, key, whole, low, high, size, options=(), wear=.55, lost=.8, cells=1.0, calm=lambda p: F(1), levels=LEVELS, grain=1.0):
    """Draw the ice where `whole(p)` > 0 in the box `low` to `high`. `size` is that of a typical lump, which sets how large the blocks are.

    `lost` is how much has broken off; `calm(p)`, 0 to 1, lowers that where a game needs the surface as given. `options` name
    everything that `whole` depends on besides the seed and the name of the part; `levels` go in place of LEVELS and
    `grain` multiplies the unevenness of whole faces. Fresh breaks let more light in than `wear`.
    """
    seed = zlib.crc32(f"{k.seed}|{k.name}|{key}".encode()) & 0xFFFFFF; name = (k.seed, k.name, key, tuple(options), tuple(low), tuple(high), size, lost, cells, levels, grain)
    _ways[name] = (whole, low, high, size, seed, F(lost), cells, calm, levels, grain)
    try:
        p, n, t, fresh = _surface(name)[k.detail]
    finally:
        del _ways[name]
    k.add(p, t, n, p[:, [0, 2]] + p[:, [1]] * .7, "masonry", (.62, .60, .57), np.clip(wear + .38 * fresh, 0, 1))
