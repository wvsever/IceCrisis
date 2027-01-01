"""Natural shapes that several families share: broken blocks and uneven tubes. The same at every level of detail but for fineness."""
import zlib
from functools import lru_cache
import numpy as np
from ..glacier import noise3
from ..mesh import unit


def dice(k, key):
    """Random numbers for a key, the same at every level of detail."""
    return np.random.RandomState(zlib.crc32(f"{k.seed}|{k.name}|{key}".encode()))


@lru_cache(None)
def ball(n):
    """Directions and triangles of a closed ball of 6 n² squares."""
    t = np.tan(np.linspace(-1, 1, n + 1) * np.pi / 4); a, b = (x.ravel() for x in np.meshgrid(t, t)); one = np.ones_like(a)
    r, c = (x.ravel() for x in np.mgrid[0:n, 0:n]); i = r * (n + 1) + c
    quad = np.concatenate([np.stack([i, i + 1, i + n + 2], 1), np.stack([i, i + n + 2, i + n + 1], 1)])
    p = np.concatenate([np.roll(np.stack([s * one, a * s, b], 1), axis, 1) for axis in range(3) for s in (1, -1)])
    tri = np.concatenate([quad + f * len(a) for f in range(6)])
    _, first, back = np.unique(np.round(p * 1e6).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    p, tri = p[first], back.reshape(-1)[tri]; p = p / np.linalg.norm(p, axis=1, keepdims=True)
    q = p[tri]; turned = np.einsum("ij,ij->i", np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), q.sum(1)) < 0
    tri[turned] = tri[turned][:, ::-1]
    return p, tri


def normals(p, tri):
    c = p[tri]; fn = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n = np.zeros_like(p)
    for j in range(3):
        np.add.at(n, tri[:, j], fn)
    return unit(n).astype(float)


def rough(k, p, key, size, amount):
    """Relief in metres at points in space: broad swellings, ledges and grain."""
    s = int(k.rand(key + "/relief") * 1e6); f = lambda c, i: noise3(p, (c, c * .8, c), s + i).astype(float)
    return amount * (.60 * f(size * .55, 0) + .34 * (1 - 2 * np.abs(f(size * .24, 1))) + .20 * f(size * .10, 2) + .09 * f(size * .045, 3))


def block(k, centre, size, key, planes=11, sharp=22, relief=.06, surface="masonry", tint=(.62, .60, .57), wear=.3, fine=(26, 10, 4), shape=None, top=None, yaw=0.0):
    """A broken block: a ball cut by random planes, then weathered. Closed. `size` is its full width, height and depth.

    `sharp` is how crisp its edges are, `relief` the weathering as a share of its size. `shape(q)` may bend the finished points, which run
    from -0.5 to 0.5, and `top` adds one level cut at that share of the half height.
    """
    d, tri = ball(fine[k.detail]); r = dice(k, key); m = planes
    y = 1 - 2 * (np.arange(m) + .5) / m; a = np.arange(m) * 2.39996 + r.rand() * 6.28; h = np.sqrt(1 - y * y)
    n = unit(np.stack([h * np.cos(a), y, h * np.sin(a)], 1) + (r.rand(m, 3) - .5) * .75).astype(float); far = .74 + .24 * r.rand(m)
    if top is not None:
        n, far = np.concatenate([n, [[0, 1, 0]]]), np.concatenate([far, [top]])
    q = np.maximum(d @ n.T, 0) / far; reach = 1 / np.maximum((q ** sharp).sum(1) ** (1 / sharp), 1 / 1.25)
    p = d * reach[:, None] / 2; p = (shape(p) if shape else p) * np.array(size, float)
    mean = float(np.prod(size)) ** (1 / 3); p = p + d * rough(k, p + np.array(centre, float), key, mean, relief * mean)[:, None]
    with k.at(centre, yaw):
        k.add(p, tri, normals(p, tri), p[:, [0, 2]] + p[:, [1]] * .7, surface, tint, wear)


def tube(k, path, radii, key, relief=.10, surface="masonry", tint=(.62, .60, .57), wear=.3, fine=((64, 30), (24, 12), (9, 6)), flat=1.0):
    """An uneven solid along a path, closed at both ends; `radii` go with the points of the path, `flat` squeezes it along Z."""
    path = np.array(path, float); n, m = fine[k.detail]; s = np.linspace(0, 1, n + 1); u = np.linspace(0, 1, len(path)); radii = np.array(radii, float)
    smooth = lambda v: np.interp(s, u, v) if len(path) < 3 else _spline(u, v, s)
    c = np.stack([smooth(path[:, i]) for i in range(3)], 1); R = smooth(radii)
    f = unit(np.gradient(c, axis=0)).astype(float); side = np.array([0, 0, 1.0]); a = unit(np.cross(side, f)).astype(float); b = np.cross(f, a)
    t = np.arange(m) * 2 * np.pi / m; ring = np.cos(t)[None, :, None] * a[:, None] + np.sin(t)[None, :, None] * b[:, None] * flat
    p = c[:, None] + ring * R[:, None, None]; mean = float(radii.mean())
    p = p + ring * rough(k, p.reshape(-1, 3), key, mean * 2, relief * mean * 2).reshape(n + 1, m)[..., None]
    i = np.arange((n + 1) * m).reshape(n + 1, m); j = np.roll(i, -1, 1); q = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
    v = np.concatenate([p.reshape(-1, 3), p[0].mean(0)[None], p[-1].mean(0)[None]]); lo, hi = len(v) - 2, len(v) - 1
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]], np.stack([np.full(m, lo), j[0], i[0]], 1), np.stack([np.full(m, hi), i[-1], j[-1]], 1)])
    k.add(v, tri, normals(v, tri), v[:, [0, 2]] + v[:, [1]] * .7, surface, tint, wear)


def _spline(u, v, s):
    """Catmull-Rom through equally spaced values."""
    x = s * (len(u) - 1); i = np.minimum(x.astype(int), len(u) - 2); t = x - i; w = np.concatenate([[2 * v[0] - v[1]], v, [2 * v[-1] - v[-2]]]); a, b, c, d = (w[i + j] for j in range(4))
    return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)


def drift(k, points, width=.8, height=.3, key="drift"):
    """Loose snow on the ground along a path, like `Kit.bank`, but a short straight one is a round mound instead of a square patch."""
    a, b = np.array(points[0], float), np.array(points[-1], float); way = b - a; long = float(np.hypot(way[0], way[2]))
    if len(points) > 2 or long > 3 * width:
        k.bank(points, width, height, key); return
    rings, sides = ((7, 28), (3, 12), (2, 6))[k.detail]; q = np.linspace(0, 1, rings); t = np.arange(sides) * 2 * np.pi / sides
    wave = 1 + sum(k.rand((key, i), .03, .11) * np.sin(i * t + k.rand((key, "at", i), 0, 6.28)) for i in (2, 3, 5))
    u = way / long if long > 1e-6 else np.array([1.0, 0, 0]); side = np.array([-u[2], 0, u[0]])
    x, z = q[:, None] * np.cos(t) * wave * (long / 2 + width * .35), q[:, None] * np.sin(t) * wave * width / 2
    g = (a + b) / 2 + x[..., None] * u + z[..., None] * side; g[..., 1] += height * ((1 - q ** 2) ** 1.2 * 1.05 - .12)[:, None]
    k.grid(g, "snow", (.93, .95, .98), .1, crease=80, close=True)
