"""Broken ice as a solid: fracture fields, sharp contouring and decimation. Used for the glacier front and for icebergs.

Ice does not erode into its shape, it breaks. ``Breaks`` divides space into irregular blocks and drops every block whose
middle lies outside a given envelope, so what is left ends in the flat, sharp-edged faces along which real ice parts. Fields
return ``(value, gradient)``: metres inside the surface and the direction in which that grows. ``contour`` turns one into a
closed mesh whose vertices sit on edges and corners (dual contouring), ``decimate`` merges what lies flat, and ``shade`` splits
normals at the edges that are left.
"""
import functools
import multiprocessing
import os

import numpy as np
from .fields import F
from .lod import point_triangle_distance

_work = []                        # inherited by forked workers: fields are closures, which do not survive pickling


@functools.lru_cache(256)
def _table(seed, k):
    """Shared by every call with this seed, so nobody may write in it."""
    made = np.random.Generator(np.random.PCG64(int(seed))).random((k, 8192)).astype(F); made.flags.writeable = False
    return made


def _hash(i, j, k):
    return (i * 73 + j * 1571 + k * 3907 + (i ^ (j * 5)) * 211) & 8191


def _solid(q, seed, k):
    """k random numbers per integer cell of ``q`` (3 arrays)."""
    t = _table(seed, k)
    i = (q[0] * 73 + q[1] * 1571 + q[2] * 3907) & 8191
    return [a[i] for a in t]


def noise3(p, size, seed):
    """Value noise in space, roughly in [-1, 1]; ``size`` is the wavelength per axis in metres."""
    q = [p[..., a] / F(b) for a, b in enumerate(size)]
    i = [np.floor(v).astype(np.int32) for v in q]
    f = [v - k for v, k in zip(q, i)]; f = [(v * v * (3 - 2 * v)).astype(F) for v in f]
    out = 0; table = _table(seed, 1)[0]; own = i[0] * 73 + i[1] * 1571 + i[2] * 3907             # the numbers of ``_solid``, one sum for all corners
    for dx in (0, 1):
        for dy in (0, 1):
            w = (f[0] if dx else 1 - f[0]) * (f[1] if dy else 1 - f[1])
            a, b = (table[(own + (dx * 73 + dy * 1571 + dz * 3907)) & 8191] for dz in (0, 1))
            out = out + w * (a + (b - a) * f[2])
    return 2.6 * out - F(1.3)


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lowest(*fields):
    """Intersection of fields."""
    v, g = fields[0]
    for w, h in fields[1:]:
        k = w < v; v = np.where(k, w, v); g = np.where(k[:, None], h, g)
    return v, g


def blend(a, b, share, most):
    """Field ``a`` moved towards ``b`` by ``share``, nowhere further than ``most`` metres."""
    d = b[0] - a[0]; near = np.abs(d) < most
    return a[0] + np.clip(d, -most, most) * share, a[1] + (b[1] - a[1]) * (share * near)[:, None]


def numeric(f, p, h=.15):
    """Value and gradient of a plain function of points."""
    v = f(p); g = np.empty((len(p), 3), F)
    for k in range(3):
        q = p.copy(); q[:, k] += F(h); g[:, k] = (f(q) - v) / F(h)
    return v.astype(F), g


class Breaks:
    """Irregular blocks of about ``size`` metres (x, y, z); ``keep(points)`` says which of their middles are ice."""

    def __init__(self, size, seed, jitter=.92):
        self.size, self.jitter = np.array(size, F), F(jitter); self.t = _table(seed, 3)

    def middles(self, i, j, k):
        h = _hash(i, j, k)
        return np.stack([(a + F(.5) + (t[h] - F(.5)) * self.jitter) * s for a, t, s in zip((i, j, k), self.t, self.size)], -1).astype(F)

    def field(self, p, keep):
        if not len(p):
            return np.zeros(0, F), np.zeros((0, 3), F)
        cell = np.floor(p / self.size).astype(np.int32); low = cell.min(0) - 1; shape = cell.max(0) - low + 2
        at = cell - low; flat = (at[:, 0] * shape[1] + at[:, 1]) * shape[2] + at[:, 2]
        steps = [(a, b, c) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1)]
        need = np.zeros(int(np.prod(shape)), bool); own = np.unique(flat); off = [(a * shape[1] + b) * shape[2] + c for a, b, c in steps]
        for o in off:
            need[own + o] = True
        idx = np.flatnonzero(need); where = np.full(len(need), -1, np.int32); where[idx] = np.arange(len(idx), dtype=np.int32)
        ijk = np.stack(np.unravel_index(idx, shape), -1).astype(np.int32) + low
        mid = self.middles(ijk[:, 0], ijk[:, 1], ijk[:, 2]); ice = keep(mid); m2 = (mid / self.size).astype(F)
        value, slope = np.empty(len(p), F), np.empty((len(p), 3), F)
        for s in range(0, len(p), 400000):
            part = slice(s, s + 400000); q = p[part] / self.size; base = flat[part]; n = len(q)
            best = [np.full(n, 99, F), np.full(n, 99, F)]; who = [np.zeros(n, np.int32), np.zeros(n, np.int32)]
            own = [q[:, a].copy() for a in range(3)]; columns = [m2[:, a].copy() for a in range(3)]
            for o in off:
                c = where[base + o]; x, y, z = (a - b[c] for a, b in zip(own, columns)); d = x * x + y * y + z * z; i = ice[c]
                for side in (0, 1):
                    k = (d < best[side]) & (i if side else ~i); best[side][k] = d[k]; who[side][k] = c[k]
            g = (m2[who[1]] - m2[who[0]]) / self.size; w = np.sqrt((g * g).sum(1)) + F(1e-6)
            v = (best[0] - best[1]) / (2 * w); far = F(.5) * self.size.min()
            none, whole = best[1] > 90, best[0] > 90                          # no ice near, or nothing but ice
            value[part] = np.where(none, -far, np.where(whole, far, v)); slope[part] = np.where((none | whole)[:, None], 0, g / w[:, None])
        return value, slope


def _close_pinches(inside):
    """Fill corners until no square of the lattice has ice on one diagonal only: two sheets would share an edge there."""
    todo = None
    for _ in range(60):
        fill = []
        for a, b in ((0, 1), (1, 2), (0, 2)):
            s = lambda i, j: tuple(slice(i, inside.shape[k] - 1 + i) if k == a else slice(j, inside.shape[k] - 1 + j) if k == b else slice(None) for k in range(3))
            if todo is None:
                p, q, r, t = inside[s(0, 0)], inside[s(1, 1)], inside[s(1, 0)], inside[s(0, 1)]
                bad = np.argwhere((p == q) & (r == t) & (p != r))
            else:
                c = np.unique(np.concatenate([todo - np.eye(3, dtype=int)[a] * i - np.eye(3, dtype=int)[b] * j for i in (0, 1) for j in (0, 1)]), axis=0)
                top = np.array(inside.shape) - 1 - (np.arange(3) == a) - (np.arange(3) == b); c = c[((c >= 0) & (c <= top)).all(1)]
                e, f = np.eye(3, dtype=int)[a], np.eye(3, dtype=int)[b]; g = lambda v: inside[tuple(v.T)]
                p, q, r, t = g(c), g(c + e + f), g(c + e), g(c + f); bad = c[(p == q) & (r == t) & (p != r)]
            if len(bad):
                first = inside[tuple(bad.T)]; fill.append(np.where(first[:, None], bad + np.eye(3, dtype=int)[a], bad))
        if not fill:
            return
        todo = np.unique(np.concatenate(fill), axis=0); edge = ((todo == 0) | (todo == np.array(inside.shape) - 1)).any(1)
        inside[tuple(todo.T)] = True
        if edge.any():                                     # the outermost layer stays empty: take away instead
            c = todo[edge]; inside[tuple(c.T)] = False
            for ax in range(3):
                for d in (-1, 1):
                    q = c.copy(); q[:, ax] = np.clip(q[:, ax] + d, 0, inside.shape[ax] - 1); inside[tuple(q.T)] = False
            inside[[0, -1]] = False; inside[:, [0, -1]] = False; inside[:, :, [0, -1]] = False; todo = None


def contour(envelope, field, low, high, step, band):
    """Closed mesh of ``field`` > 0 in a box, and the lattice of what is ice: (points, triangles, inside).

    ``envelope(x, y, z)`` is a cheap field on open grids; ``field`` is asked only where that is within ``band`` metres of 0.
    """
    low = np.asarray(low, np.float64); n = np.maximum(np.ceil((np.asarray(high) - low) / step).astype(int) + 1, 4)
    axes = [(low[k] + np.arange(n[k]) * step).astype(F) for k in range(3)]
    e = envelope(axes[0][:, None, None], axes[1][None, :, None], axes[2][None, None, :])
    near = np.abs(e) < band; inside = e > 0; del e
    i = np.flatnonzero(near); del near
    c = np.stack(np.unravel_index(i, n), -1); p = np.stack([axes[k][c[:, k]] for k in range(3)], -1)
    value = np.zeros(int(np.prod(n)), F); value[i] = field(p)[0]; inside.reshape(-1)[i] = value[i] > 0; del c, p
    inside[[0, -1]] = False; inside[:, [0, -1]] = False; inside[:, :, [0, -1]] = False
    _close_pinches(inside)
    value = value.reshape(n); cells = tuple(n - 1); edges, points, slopes = [], [], []
    for ax in range(3):
        a = [slice(None)] * 3; b = list(a); a[ax], b[ax] = slice(0, -1), slice(1, None)
        at = np.argwhere(inside[tuple(a)] != inside[tuple(b)]); to = at + np.eye(3, dtype=int)[ax]
        va, vb = value[tuple(at.T)], value[tuple(to.T)]; ok = (va > 0) != (vb > 0)
        t = np.where(ok, np.clip(va / np.where(va == vb, 1, va - vb), .02, .98), .5).astype(F)
        q = np.stack([axes[k][at[:, k]] for k in range(3)], -1); q[:, ax] += t * F(step)
        edges.append((at, inside[tuple(at.T)])); points.append(q)
    v, g = field(np.concatenate(points)); g = -g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-6)
    cut = np.cumsum([0] + [len(q) for q in points]); slopes = [g[cut[k]:cut[k + 1]] for k in range(3)]; del value
    # one vertex per cell, where the planes of its crossings meet
    index, normal, point = [], [], []
    for ax, (at, _) in enumerate(edges):
        o, q = [k for k in range(3) if k != ax]
        for i in (0, 1):
            for j in (0, 1):
                index.append(np.ravel_multi_index((at - np.eye(3, dtype=int)[o] * i - np.eye(3, dtype=int)[q] * j).T, cells)); normal.append(slopes[ax]); point.append(points[ax])
    used, who = np.unique(np.concatenate(index), return_inverse=True); m = len(used); who = who.reshape(-1)
    nn, pp = np.concatenate(normal).astype(np.float64), np.concatenate(point).astype(np.float64); count = np.bincount(who, minlength=m)
    mass = np.stack([np.bincount(who, pp[:, k], m) for k in range(3)], -1) / count[:, None]
    r = ((pp - mass[who]) * nn).sum(1); A = np.zeros((m, 3, 3))
    for a in range(3):
        for b in range(a, 3):
            A[:, a, b] = A[:, b, a] = np.bincount(who, nn[:, a] * nn[:, b], m)
    b = np.stack([np.bincount(who, nn[:, k] * r, m) for k in range(3)], -1); A += np.eye(3) * (.06 * count)[:, None, None]
    x = mass + np.linalg.solve(A, b[..., None])[..., 0]
    corner = low + np.stack(np.unravel_index(used, cells), -1) * step; x = np.clip(x, corner + .03 * step, corner + .97 * step)
    tri, base = [], 0; size = [len(at) for at, _ in edges]
    for ax, (at, first) in enumerate(edges):
        k = size[ax]; quad = [who[base + s * k:base + (s + 1) * k] for s in (3, 1, 0, 2)]; base += 4 * k                 # (1,1) (0,1) (0,0) (1,0)
        a, b, c, d = quad; flip = first == (ax == 1); b, d = np.where(flip, d, b), np.where(flip, b, d)
        # the diagonal that bends the surface least
        bend = lambda i, j, k2, l: (lambda u, w: (u * w).sum(1) / (np.linalg.norm(u, axis=1) * np.linalg.norm(w, axis=1) + 1e-12))(np.cross(x[j] - x[i], x[k2] - x[i]), np.cross(x[k2] - x[i], x[l] - x[i]))
        s = (bend(a, b, c, d) >= bend(b, c, d, a))[:, None]
        tri += [np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))]
    return x, np.concatenate(tri), inside


def part_fans(p, tri):
    """Give every fan of triangles a vertex of its own where two sheets touch in one point."""
    tri = tri.astype(np.int64); T = len(tri); corner = np.arange(3 * T).reshape(T, 3); label = corner.ravel().copy(); N = len(p)
    a, b = tri[:, [0, 1, 2]].T.ravel(), tri[:, [1, 2, 0]].T.ravel(); ca, cb = corner[:, [0, 1, 2]].T.ravel(), corner[:, [1, 2, 0]].T.ravel()
    x, y = np.argsort(a * N + b, kind="stable"), np.argsort(b * N + a, kind="stable")         # an edge and the same edge from the other side
    one, two = np.concatenate([ca[x], cb[x]]), np.concatenate([cb[y], ca[y]])
    while True:
        m = np.minimum(label[one], label[two]); new = label.copy(); np.minimum.at(new, one, m); np.minimum.at(new, two, m); new = new[new]
        if (new == label).all():
            break
        label = new
    fans, inv = np.unique(label, return_inverse=True)
    return p[tri.ravel()[fans]], inv.reshape(-1, 3)


def largest(p, tri, least):
    """Drop loose pieces of fewer than ``least`` triangles."""
    label = np.arange(len(p))
    while True:
        m = label[tri].min(1); new = label.copy()
        for k in range(3):
            np.minimum.at(new, tri[:, k], m)
        new = new[new]
        if (new == label).all():
            break
        label = new
    size = np.bincount(label[tri[:, 0]], minlength=len(p)); tri = tri[size[label[tri[:, 0]]] >= least]
    return part_fans(*compact(p, tri))


def compact(p, tri):
    used, inv = np.unique(tri, return_inverse=True)
    return p[used], inv.reshape(-1, 3)


def decimate(p, tri, tolerance, longest, passes=60, extra=None):
    """Merge edges while the surface moves less than ``tolerance`` metres (a number or one per point). Stays closed and manifold.

    ``longest`` limits the edges that result; ``extra`` are values per point, scaled to metres, whose steps count as well.
    """
    # Keys below multiply two counts, and NumPy 1 counts in 32 bits on Windows unless told otherwise.
    p = p.astype(np.float64).copy(); tri = tri.astype(np.int64); N = len(p)
    tol = np.broadcast_to(np.asarray(tolerance, np.float64), (N,)) ** 2; long2 = np.broadcast_to(np.asarray(longest, np.float64), (N,)) ** 2
    def faces(t):
        n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); return n
    n = faces(tri); area = np.linalg.norm(n, axis=1); u = n / (area[:, None] + 1e-15); d = -(u * p[tri[:, 0]]).sum(1)
    plane = np.concatenate([u, d[:, None]], 1); pairs = [(a, b) for a in range(4) for b in range(a, 4)]
    w = area + 1e-9; Q = np.zeros((N, 10)); W = np.zeros(N)
    for k in range(3):
        for j, (a, b) in enumerate(pairs):
            Q[:, j] += np.bincount(tri[:, k], plane[:, a] * plane[:, b] * w, N)
        W += np.bincount(tri[:, k], w, N)
    banned = np.zeros(N, np.int8); lot = np.random.Generator(np.random.PCG64(7))
    for step in range(passes):
        e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e = e[e[:, 0] < e[:, 1]]
        a, b = e[:, 0], e[:, 1]; L = ((p[a] - p[b]) ** 2).sum(1); k = (L < np.minimum(long2[a], long2[b])) & (banned[a] + banned[b] == 0); a, b, L = a[k], b[k], L[k]
        xx, xy, xz, xw, yy, yz, yw, zz, zw, ww = (Q[a] + Q[b]).T; mx, my, mz = ((p[a] + p[b]) / 2).T
        rx, ry, rz = (-(i * mx + j * my + k * mz + w) for i, j, k, w in ((xx, xy, xz, xw), (xy, yy, yz, yw), (xz, yz, zz, zw)))
        lift = .003 * (xx + yy + zz) + 1e-12; A, B, C = xx + lift, yy + lift, zz + lift                            # where the planes meet, near the middle if they are parallel
        c0, c1, c2 = B * C - yz * yz, xz * yz - xy * C, xy * yz - xz * B; det = 1 / (A * c0 + xy * c1 + xz * c2)
        dx = (c0 * rx + c1 * ry + c2 * rz) * det; dy = (c1 * rx + (A * C - xz * xz) * ry + (xy * xz - A * yz) * rz) * det; dz = (c2 * rx + (xy * xz - A * yz) * ry + (A * B - xy * xy) * rz) * det
        k = dx * dx + dy * dy + dz * dz <= L; x, y, z = mx + dx * k, my + dy * k, mz + dz * k
        cost = (x * (xx * x + 2 * (xy * y + xz * z + xw)) + y * (yy * y + 2 * (yz * z + yw)) + z * (zz * z + 2 * zw) + ww) / (W[a] + W[b]); x = np.stack([x, y, z], 1)
        if extra is not None:
            cost = cost + ((extra[a] - extra[b]) ** 2).sum(1)
        k = cost < np.minimum(tol[a], tol[b]); a, b, x, cost, L = a[k], b[k], x[k], cost[k], L[k]
        if len(a) < 3e-3 * len(tri) + 1:
            break
        # cheap ones first, in coarse steps; within a step by lot, or long slopes of rising cost would let few through at a time
        order = np.ceil(np.log(np.maximum(cost / np.minimum(tol[a], tol[b]), 1e-4)) / 1.6); rank = np.empty(len(a)); rank[np.lexsort((lot.random(len(a)), order))] = np.arange(len(a))
        m = np.full(N, np.inf); np.minimum.at(m, a, rank); np.minimum.at(m, b, rank); t = m[tri].min(1); m2 = m.copy()
        for j in range(3):
            np.minimum.at(m2, tri[:, j], t)
        pick = (m2[a] == rank) & (m2[b] == rank); a, b, x = a[pick], b[pick], x[pick]; C = len(a)
        if not C:
            break
        who = np.full(N, -1, np.int64); who[a] = np.arange(C); who[b] = np.arange(C); own = who[tri]; c = own.max(1); near = np.flatnonzero(c >= 0); T = tri[near]; c = c[near]; hit = own[near] >= 0
        # a and b may share exactly two neighbours
        src, dst = np.concatenate([T[:, [0, 1, 2]].ravel(), T[:, [1, 2, 0]].ravel()]), np.concatenate([T[:, [1, 2, 0]].ravel(), T[:, [0, 1, 2]].ravel()])
        k = (who[src] >= 0) & (who[dst] != who[src]); key = np.unique(src[k] * N + dst[k]); s, o = key // N, key % N
        _, first, many = np.unique(who[s] * N + o, return_index=True, return_counts=True); shared = np.bincount(who[s[first]], many == 2, C); bad = shared != 2
        gone = hit.sum(1) == 2; rest = ~gone; old = faces(T[rest]); q = p[T[rest]].copy(); hr = hit[rest]; q[hr] = x[np.broadcast_to(c[rest][:, None], hr.shape)[hr]]
        new = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); ln, lo = np.linalg.norm(new, axis=1), np.linalg.norm(old, axis=1)
        reach = np.maximum(np.maximum(((q[:, 1] - q[:, 0]) ** 2).sum(1), ((q[:, 2] - q[:, 1]) ** 2).sum(1)), ((q[:, 0] - q[:, 2]) ** 2).sum(1))
        wrong = ((new * old).sum(1) < .35 * ln * lo) & (lo > 1e-4 * reach) | (ln < .04 * reach) | (reach > 2.6 * long2[T[rest][:, 0]])
        bad |= np.bincount(c[rest], wrong, C) > 0
        banned = np.maximum(banned - 1, 0); banned[a[bad]] = 3; good = ~bad; a, b, x = a[good], b[good], x[good]
        p[a] = x; Q[a] += Q[b]; W[a] += W[b]; to = np.arange(N, dtype=np.int64); to[b] = a; tri = to[tri]
        tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])]
    used, inv = np.unique(tri, return_inverse=True)
    return p[used], inv.reshape(-1, 3), used


def shade(p, tri, crease=38.0):
    """Corner normals that stay sharp at edges: (source vertex, normal) per new vertex and the triangles of those."""
    T = len(tri); fn = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); area = np.linalg.norm(fn, axis=1); u = fn / (area[:, None] + 1e-15)
    v = tri.ravel().astype(np.int64); face = np.repeat(np.arange(T), 3); order = np.argsort(v, kind="stable"); v, face = v[order], face[order]
    start = np.searchsorted(v, v, "left"); count = np.searchsorted(v, v, "right") - start; cos = np.cos(np.radians(crease)); total = np.zeros((len(v), 3))
    for k in range(int(count.max())):
        on = np.flatnonzero(k < count); other = face[start[on] + k]; same = (u[face[on]] * u[other]).sum(1) > cos
        total[on] += fn[other] * same[:, None]
    nrm = total / (np.linalg.norm(total, axis=1, keepdims=True) + 1e-15); q = np.round(nrm * 24).astype(np.int64) + 32
    key = ((v * 64 + q[:, 0]) * 64 + q[:, 1]) * 64 + q[:, 2]; _, first, inv = np.unique(key, return_index=True, return_inverse=True)
    out = np.empty(3 * T, np.int64); out[order] = inv.reshape(-1)
    return v[first], nrm[first], out.reshape(-1, 3)


def openness(inside, low, step, reaches):
    """Function of points and normals: share of open space in front of a surface at each reach in metres, 0 to 1."""
    n = [(k // 2) * 2 for k in inside.shape]; a = inside[:n[0], :n[1], :n[2]].reshape(n[0] // 2, 2, n[1] // 2, 2, n[2] // 2, 2).mean((1, 3, 5), dtype=np.float32); h = 2 * step
    maps = []
    for reach in reaches:
        r = max(1, int(round(reach * .62 / h))); b = a
        for _ in range(2):
            for ax in range(3):
                b = np.moveaxis(b, ax, 0); pad = np.concatenate([np.repeat(b[:1], r + 1, 0), b, np.repeat(b[-1:], r, 0)]); c = np.cumsum(pad, 0, dtype=np.float64)
                b = np.moveaxis(((c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)).astype(F), 0, ax)
        maps.append(b)

    def look(p, n):
        out = []
        for b, reach in zip(maps, reaches):
            q = (p + n * reach * .55 - np.asarray(low)) / h - .25; q = np.clip(q, 0, np.array(b.shape) - 1.001); i = q.astype(int); f = q - i; s = 0
            for dx in (0, 1):
                for dy in (0, 1):
                    for dz in (0, 1):
                        s = s + b[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz] * abs(1 - dx - f[:, 0]) * abs(1 - dy - f[:, 1]) * abs(1 - dz - f[:, 2])
            out.append(np.clip(1 - s, 0, 1))
        return out
    return look


def reach(p, tri, cell=2.0):
    """Upper limit of the distance from each point to a surface of triangles (T, 3, 3): that to samples laid over it."""
    low, high = p.min(0) - 8 * cell, p.max(0) + 8 * cell; tri = tri[((tri.max(1) > low) & (tri.min(1) < high)).all(1)].astype(np.float64)
    longest = np.sqrt(np.stack([((tri[:, a] - tri[:, b]) ** 2).sum(1) for a, b in ((0, 1), (1, 2), (2, 0))]).max(0)); split = np.clip(np.ceil(longest / cell), 1, 40).astype(int)
    n = np.ceil((high - low) / cell).astype(int) + 3; grid = np.full((int(np.prod(n)), 3), np.nan, F)          # one sample per cell
    for m in np.unique(split):
        t = tri[split == m]; m = int(m)
        for i in range(m + 1):
            for j in range(m + 1 - i):
                q = t[:, 0] + (t[:, 1] - t[:, 0]) * (i / m) + (t[:, 2] - t[:, 0]) * (j / m); q = q[((q > low) & (q < high)).all(1)]
                grid[np.ravel_multi_index((((q - low) / cell).astype(int) + 1).T, n)] = q
    best = np.full(len(p), 1e6)
    for size in (cell, 4 * cell, 16 * cell):
        todo = np.flatnonzero(best > size)
        if not len(todo):
            break
        if size > cell:
            found = grid[~np.isnan(grid[:, 0])]; n = np.ceil((high - low) / size).astype(int) + 3; grid = np.full((int(np.prod(n)), 3), np.nan, F)
            grid[np.ravel_multi_index((((found - low) / size).astype(int) + 1).T, n)] = found
        q = p[todo]; c = ((q - low) / size).astype(int) + 1
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for d in (-1, 0, 1):
                    best[todo] = np.fmin(best[todo], np.linalg.norm(grid[np.ravel_multi_index((c + [a, b, d]).T, n)] - q, axis=1))
    return best + 1e-4


def farthest(p, tri):
    """Largest distance from the points to a surface of triangles (T, 3, 3), exact: candidates in order of their upper limits."""
    limit = reach(p, tri); low, high, best = tri.min(1), tri.max(1), 0.0; order = np.argsort(-limit, kind="stable")
    for s in range(0, len(order), 8):
        k = order[s:s + 8]; k = k[limit[k] > best]
        if not len(k):
            break
        for i in k:
            near = ((low <= p[i] + limit[i]) & (high >= p[i] - limit[i])).all(1); best = max(best, float(point_triangle_distance(p[i:i + 1], tri[near]).min()))
    return best


def _one(k):
    f, jobs = _work[-1]; return f(jobs[k])


def spread(f, jobs, workers=None):
    """``[f(job) for job in jobs]`` on up to four processes. Their number does not change the result."""
    workers = min(4, os.cpu_count() or 1, len(jobs)) if workers is None else workers
    if workers < 2 or multiprocessing.current_process().daemon:
        return [f(job) for job in jobs]
    _work.append((f, jobs))
    try:
        with multiprocessing.get_context("fork").Pool(workers) as pool:
            return pool.map(_one, range(len(jobs)), chunksize=1)
    finally:
        _work.pop()
