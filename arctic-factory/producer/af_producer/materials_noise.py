"""Periodic, seeded noise primitives for the material maps (NumPy only).

Every function takes coordinates in tile units: (u, v) = (0, 0) is the top-left
texel corner of the image, u grows right and v grows down. Everything is
periodic in u and v with period 1, so sampled maps wrap without blending.
Random numbers come from an integer hash, not numpy.random, so streams do not
depend on the NumPy version.
"""
from __future__ import annotations

import numpy as np

_M = np.uint32(0xFFFFFFFF)


def _mix(h: np.ndarray) -> np.ndarray:
    h = h ^ (h >> np.uint32(16))
    h = h * np.uint32(0x85EBCA6B)
    h = h ^ (h >> np.uint32(13))
    h = h * np.uint32(0xC2B2AE35)
    return h ^ (h >> np.uint32(16))


def hash_grid(nx: int, ny: int, seed: int, salt: int) -> np.ndarray:
    """Uniform float32 [0, 1) values on an (ny, nx) lattice."""
    base = np.array([(seed * 0x9E3779B1 + salt * 0x7F4A7C15 + 0x1B873593) & 0xFFFFFFFF], np.uint32)
    ix = np.arange(nx, dtype=np.uint32)[None, :]
    iy = np.arange(ny, dtype=np.uint32)[:, None]
    h = _mix(_mix(_mix(base)[None, :] ^ (ix * np.uint32(0xCC9E2D51))) ^ (iy * np.uint32(0x1B56C4E9)))
    return (h >> np.uint32(8)).astype(np.float32) * np.float32(1.0 / (1 << 24))


def _cell(coord: np.ndarray, n: int):
    c = coord * n
    f = np.floor(c)
    i0 = f.astype(np.int32) % n
    i1 = i0 + 1
    i1[i1 == n] = 0
    return i0, i1, (c - f).astype(np.float32)


def _fade(t: np.ndarray) -> np.ndarray:
    return t * t * t * (t * (t * 6 - 15) + 10)


def gradient(u: np.ndarray, v: np.ndarray, nx: int, ny: int, seed: int, salt: int) -> np.ndarray:
    """Periodic gradient noise, roughly [-1, 1], with nx by ny lattice cells per tile."""
    a = hash_grid(nx, ny, seed, salt) * 2 - 1
    b = hash_grid(nx, ny, seed, salt + 7919) * 2 - 1
    length = np.sqrt(a * a + b * b) + np.float32(1e-6)
    a, b = (a / length).ravel(), (b / length).ravel()
    # Each texel is independent; keep scratch arrays bounded by row count
    # while sharing the same gradient lattice and arithmetic across blocks.
    if u.ndim == 2 and u.shape == v.shape and u.shape[0] > 64:
        result = np.empty(u.shape, np.float32)
        for start in range(0, u.shape[0], 64):
            stop = min(start + 64, u.shape[0])
            result[start:stop] = _gradient_block(u[start:stop], v[start:stop], nx, ny, a, b)
        return result
    return _gradient_block(u, v, nx, ny, a, b)


def _gradient_block(u, v, nx, ny, a, b):
    """Evaluate the original interpolation on independent coordinates."""
    x0, x1, fx = _cell(u, nx)
    y0, y1, fy = _cell(v, ny)
    y0, y1 = y0 * nx, y1 * nx

    def corner(iy, ix, dx, dy):
        k = iy + ix
        return a[k] * dx + b[k] * dy

    sx, sy = _fade(fx), _fade(fy)
    n00 = corner(y0, x0, fx, fy)
    n10 = corner(y0, x1, fx - 1, fy)
    n01 = corner(y1, x0, fx, fy - 1)
    n11 = corner(y1, x1, fx - 1, fy - 1)
    top = n00 + sx * (n10 - n00)
    bottom = n01 + sx * (n11 - n01)
    return (top + sy * (bottom - top)) * np.float32(1.5)


# Integer rotations (a, b): (u, v) -> (a u + b v, a v - b u) keeps period 1.
_ROTATIONS = ((1, 0), (2, 1), (1, 1), (1, 2), (3, 1), (1, 3))


def fbm(u, v, nx, ny, seed, salt, octaves=4, gain=0.5):
    """Fractal sum. Octaves the output grid cannot resolve are skipped.

    Near-isotropic octaves are rotated by different angles to hide the
    axis-aligned lattice that plain gradient noise shows.
    """
    limit = max(u.shape) / 2.5
    total = np.zeros(u.shape, np.float32)
    amplitude, norm = 1.0, 0.0
    for octave in range(octaves):
        fx, fy = nx << octave, ny << octave
        if octave and max(fx, fy) > limit:
            break
        a, b = _ROTATIONS[(octave + salt) % 6] if 2 * min(fx, fy) > max(fx, fy) else (1, 0)
        scale = (a * a + b * b) ** 0.5
        if min(fx, fy) < 1.5 * scale:
            a, b, scale = 1, 0, 1.0
        n = gradient(
            a * u + b * v, a * v - b * u, max(1, round(fx / scale)), max(1, round(fy / scale)), seed, salt + 101 * octave
        )
        total += np.float32(amplitude) * n
        norm += amplitude
        amplitude *= gain
    return total / np.float32(norm)


def cellular(u, v, nx, ny, seed, salt, jitter=0.9):
    """Periodic Worley noise.

    Returns F1, the gap to the nearest cell border (twice the perpendicular
    distance, so it compares with F2 - F1 but has constant width along the
    border), the winning cell's flat index and the offset (dx, dy) from its
    feature point. Lengths are in cell units.
    """
    px = (hash_grid(nx, ny, seed, salt) - 0.5) * np.float32(jitter) + 0.5
    py = (hash_grid(nx, ny, seed, salt + 7919) - 0.5) * np.float32(jitter) + 0.5
    px, py = px.ravel(), py.ravel()
    # Material grids are two-dimensional. Keep the existing path for other
    # shapes (including broadcast coordinates), and share the feature lattice
    # across blocks. Each texel is independent of every other texel.
    if u.ndim == 2 and u.shape == v.shape and u.shape[0] > 64:
        result = None
        for start in range(0, u.shape[0], 64):
            stop = min(start + 64, u.shape[0])
            block = _cellular_block(u[start:stop], v[start:stop], nx, ny, px, py)
            if result is None:
                result = tuple(np.empty(u.shape, dtype=a.dtype) for a in block)
            for target, a in zip(result, block):
                target[start:stop] = a
        return result
    return _cellular_block(u, v, nx, ny, px, py)


def _cellular_block(u, v, nx, ny, px, py):
    """Evaluate the original cell search over one independent coordinate block."""
    x0, _, fx = _cell(u, nx)
    y0, _, fy = _cell(v, ny)
    f1 = np.full(u.shape, 9.0, np.float32)
    f2 = np.full(u.shape, 9.0, np.float32)
    cell = np.zeros(u.shape, np.int32)
    bx = np.zeros(u.shape, np.float32)
    by = np.zeros(u.shape, np.float32)
    cx = np.zeros(u.shape, np.float32)
    cy = np.zeros(u.shape, np.float32)
    for oy in (-1, 0, 1):
        row = ((y0 + oy) % ny) * nx
        for ox in (-1, 0, 1):
            k = row + (x0 + ox) % nx
            dx = fx - ox - px[k]
            dy = fy - oy - py[k]
            d = dx * dx + dy * dy
            near = d < f1
            second = ~near & (d < f2)
            f2 = np.where(near, f1, np.where(second, d, f2))
            cx = np.where(near, bx, np.where(second, dx, cx))
            cy = np.where(near, by, np.where(second, dy, cy))
            f1 = np.where(near, d, f1)
            cell = np.where(near, k, cell)
            bx = np.where(near, dx, bx)
            by = np.where(near, dy, by)
    span = np.sqrt((bx - cx) ** 2 + (by - cy) ** 2) + np.float32(1e-6)
    return np.sqrt(f1), (f2 - f1) / span, cell, bx, by


def per_cell(cell, nx, ny, seed, salt):
    """Uniform [0, 1) value for each cell index returned by cellular()."""
    return hash_grid(nx, ny, seed, salt).ravel()[cell]


def smoothstep(lo, hi, x):
    t = np.clip((x - np.float32(lo)) / np.float32(hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def soften(field: np.ndarray) -> np.ndarray:
    """One wrapping 1-2-1 pass: antialiases height steps."""
    for axis in (0, 1):
        field = 0.5 * field + 0.25 * (np.roll(field, 1, axis) + np.roll(field, -1, axis))
    return field


def blur(field: np.ndarray, sigma_texels: float) -> np.ndarray:
    """Wrapping Gaussian blur (three box passes, exact integer radii)."""
    radius = max(1, int(round(sigma_texels)))
    # The original take/subtract pipeline returned C-contiguous arrays.
    # Retain that layout even for strided or Fortran-ordered inputs.
    out = field.astype(np.float64, order="C")
    for axis in (0, 1):
        n = out.shape[axis]
        r = min(radius, (n - 1) // 2)
        indices = np.arange(-r - 1, n + r) % n
        hi = [slice(None)] * out.ndim
        lo = hi.copy()
        hi[axis] = slice(2 * r + 1, 2 * r + 1 + n)
        lo[axis] = slice(0, n)
        for _ in range(3):
            pad = np.take(out, indices, axis=axis)
            c = np.cumsum(pad, axis=axis)
            del pad
            # The prefix sums are independent of out. Subtract their views
            # into the existing buffer, preserving the original operation order.
            np.subtract(c[tuple(hi)], c[tuple(lo)], out=out)
            out /= 2 * r + 1
            del c
    return out.astype(np.float32)
