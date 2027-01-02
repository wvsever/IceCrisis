"""Deterministic NumPy field operations on corner-sampled square grids.

Grids have ``n + 1`` samples per side; dyadic refinement keeps the coarse
samples in place.  Everything is float32 and seeded, no global RNG is used.
"""
import functools

import numpy as np

F = np.float32


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return (t * t * (3 - 2 * t)).astype(F)


def smin(a, b, k):
    """Polynomial smooth minimum with blend width ``k``."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * F(0.25)


def smax(a, b, k):
    return -smin(-a, -b, k)


@functools.lru_cache(256)
def _tables(seed):
    """Shared by every call with this seed, so nobody may write in them."""
    rng = np.random.Generator(np.random.PCG64(int(seed) & 0xFFFFFFFF))
    perm = rng.permutation(1024).astype(np.int32)
    ang = rng.random(1024) * 2 * np.pi
    made = np.concatenate([perm, perm]), np.cos(ang).astype(F), np.sin(ang).astype(F)
    for table in made:
        table.flags.writeable = False
    return made


def perlin(x, z, seed):
    """2D gradient noise, roughly in [-1, 1], unit lattice."""
    perm, gx, gz = _tables(seed)
    x, z = np.broadcast_arrays(np.asarray(x, F), np.asarray(z, F))
    fx, fz = np.floor(x), np.floor(z)
    ix, iz = fx.astype(np.int32) & 1023, fz.astype(np.int32) & 1023
    x, z = x - fx, z - fz
    u, v = x * x * x * (x * (x * 6 - 15) + 10), z * z * z * (z * (z * 6 - 15) + 10)
    a, b = perm[ix], perm[(ix + 1) & 1023]

    def corner(p, dz):
        g = perm[p + ((iz + dz) & 1023)]
        return g
    g = corner(a, 0); n00 = gx[g] * x + gz[g] * z
    g = corner(b, 0); n10 = gx[g] * (x - 1) + gz[g] * z
    g = corner(a, 1); n01 = gx[g] * x + gz[g] * (z - 1)
    g = corner(b, 1); n11 = gx[g] * (x - 1) + gz[g] * (z - 1)
    lo, hi = n00 + u * (n10 - n00), n01 + u * (n11 - n01)
    return ((lo + v * (hi - lo)) * F(1.5)).astype(F)


def facets(x, z, seed, jitter=0.8):
    """Fracture blocks: (offset, tilt, gap) of the nearest jittered cell.

    ``offset`` is one value per block in [-1, 1], ``tilt`` a random plane across
    it and ``gap`` the distance to the joint, 0 on it.  All jump at the joints,
    which is what makes faces read as broken rather than eroded.
    """
    rng = np.random.Generator(np.random.PCG64(int(seed) & 0xFFFFFFFF))
    r = rng.random((5, 4096)).astype(F)
    fx, fz = np.floor(x), np.floor(z)
    ix, iz = fx.astype(np.int32), fz.astype(np.int32)
    ux, uz = (x - fx).astype(F), (z - fz).astype(F)
    best = np.full(ux.shape, 9, F); second = best.copy()
    offset, tilt = np.zeros_like(best), np.zeros_like(best)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            k = ((ix + di) * 73 + (iz + dj) * 1571) & 4095
            dx = ux - di - F(.5) - (r[0][k] - F(.5)) * F(jitter)
            dz = uz - dj - F(.5) - (r[1][k] - F(.5)) * F(jitter)
            d = dx * dx + dz * dz
            near = d < best
            second = np.where(near, best, np.minimum(second, d))
            offset = np.where(near, 2 * r[2][k] - 1, offset)
            tilt = np.where(near, (r[3][k] - F(.5)) * dx + (r[4][k] - F(.5)) * dz, tilt)
            best = np.where(near, d, best)
    return offset, 2 * tilt, np.sqrt(second) - np.sqrt(best)


def joints(u, v, seed):
    """Blocks between two sets of roughly parallel joints: (offset, tilt, gap), like ``facets``.

    Bedrock breaks along such sets; Voronoi cells look like paving.  Bands of uneven width run along v, and every
    band has cross joints of its own, so they end at the long joints.
    """
    r = np.random.Generator(np.random.PCG64(int(seed) & 0xFFFFFFFF)).random((6, 4096)).astype(F)

    def band(x, row, wall):
        i = np.floor(x); f = x - i; i = i.astype(np.int32)
        at = lambda d: d + F(.7) * (wall[(i + d + row) & 4095] - F(.5))
        a, b = at(0), at(1); under, over = f < a, f > b
        lo = np.where(under, at(-1), np.where(over, b, a)); hi = np.where(under, a, np.where(over, at(2), b))
        return i - under + over, f - lo, hi - f
    i, a0, a1 = band(u, 0, r[0]); row = i * 211
    j, b0, b1 = band(v + 7 * r[1][i & 4095], row, r[2]); k = (row + j * 1571) & 4095
    tilt = (r[4][k] - F(.5)) * (a0 - a1) + (r[5][k] - F(.5)) * (b0 - b1)
    return 2 * r[3][k] - 1, tilt, np.minimum(np.minimum(a0, a1), np.minimum(b0, b1))


def fbm(x, z, seed, octaves=4, gain=0.5):
    out, amp, f, tot = 0, 1.0, 1.0, 0.0
    for o in range(octaves):
        out = out + F(amp) * perlin(x * F(f), z * F(f), seed + 101 * o)
        tot += amp; amp *= gain; f *= 2.03
    return (out / F(tot)).astype(F)


def upsample(a):
    """Interpolating cubic dyadic refinement (n+1 -> 2n+1)."""
    def ax(m):
        p = np.concatenate([2 * m[:1] - m[1:2], m, 2 * m[-1:] - m[-2:-1]])
        out = np.empty((2 * m.shape[0] - 1, m.shape[1]), F)
        out[::2] = m
        out[1::2] = (9 * (p[1:-2] + p[2:-1]) - (p[:-3] + p[3:])) / F(16)
        return out
    return ax(ax(a).T).T.copy()


def refine(a, n):
    while a.shape[0] - 1 < n:
        a = upsample(a)
    return a


def blur(a, r, passes=2):
    """Repeated box blur, radius ``r`` cells, edge clamped."""
    r = int(r)
    if r < 1:
        return a
    for _ in range(passes):
        for _axis in range(2):
            p = np.concatenate([np.repeat(a[:1], r + 1, 0), a, np.repeat(a[-1:], r, 0)]).astype(np.float64)
            c = np.cumsum(p, 0)
            a = ((c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)).astype(F).T
    return np.ascontiguousarray(a)


def grad(h, d):
    """(dh/dx, dh/dz); columns are +X, rows are +Z."""
    gx, gz = np.empty_like(h), np.empty_like(h)
    k = F(0.5 / d)
    gx[:, 1:-1] = (h[:, 2:] - h[:, :-2]) * k
    gx[:, 0], gx[:, -1] = (h[:, 1] - h[:, 0]) * 2 * k, (h[:, -1] - h[:, -2]) * 2 * k
    gz[1:-1] = (h[2:] - h[:-2]) * k
    gz[0], gz[-1] = (h[1] - h[0]) * 2 * k, (h[-1] - h[-2]) * 2 * k
    return gx, gz


def shifted(a, dr, dc, fill):
    """``out[r, c] = a[r + dr, c + dc]`` with ``fill`` outside."""
    out = np.full_like(a, fill)
    n, m = a.shape
    out[max(0, -dr):n - max(0, dr), max(0, -dc):m - max(0, dc)] = \
        a[max(0, dr):n - max(0, -dr), max(0, dc):m - max(0, -dc)]
    return out


def sample(a, r, c):
    """Bilinear sample at fractional (row, col)."""
    r = np.clip(r, 0, a.shape[0] - 1); c = np.clip(c, 0, a.shape[1] - 1)
    i = np.minimum(r.astype(np.int64), a.shape[0] - 2); j = np.minimum(c.astype(np.int64), a.shape[1] - 2)
    u, v = r - i, c - j
    return (a[i, j] * (1 - u) * (1 - v) + a[i, j + 1] * (1 - u) * v
            + a[i + 1, j] * u * (1 - v) + a[i + 1, j + 1] * u * v)
