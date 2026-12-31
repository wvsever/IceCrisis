"""Deterministic numpy building blocks: noise, distance fields, meshing, baking, PNG/WAV.

Author space is the canonical model space: metres, Y up, +Z forward, +X the animal's left.
"""
import struct
import zlib

import numpy as np


def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263
         + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 16)) * 1103515245) & 0xffffffff
    return ((h ^ (h >> 15)) & 0xffff).astype(np.float32) / 32767.5 - 1


def noise(p, seed=0):
    """Value noise in [-1, 1] at points p (..., 3)."""
    p = np.asarray(p, np.float32)
    base = np.floor(p)
    f = p - base
    f = f * f * (3 - 2 * f)
    i = base.astype(np.int32)
    out = 0
    for cx in (0, 1):
        wx = f[..., 0] if cx else 1 - f[..., 0]
        for cy in (0, 1):
            wy = f[..., 1] if cy else 1 - f[..., 1]
            for cz in (0, 1):
                wz = f[..., 2] if cz else 1 - f[..., 2]
                out = out + wx * wy * wz * _hash(i[..., 0] + cx, i[..., 1] + cy, i[..., 2] + cz, seed)
    return out


def fbm(p, octaves=4, seed=0, gain=.5, lacunarity=2.03):
    p = np.asarray(p, np.float32)
    total, amp, norm = 0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * noise(p, seed + 17 * o)
        norm += amp
        amp *= gain
        p = p * lacunarity + 11.3
    return total / norm


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Blend scalars, or RGB colours, by a per-element factor."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    t = np.asarray(t, np.float32)
    if a.shape[-1:] == (3,) or b.shape[-1:] == (3,):
        t = t[..., None]
    return a * (1 - t) + b * t


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def capsule(p, a, b, ra, rb, squash=(1, 1, 1)):
    """Tapered capsule; squash > 1 narrows the shape along that axis."""
    s = np.asarray(squash, np.float32)
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
    d = (p - a - t[..., None] * ab) * s
    return np.linalg.norm(d, axis=-1) - (ra + (rb - ra) * t)


def ellipsoid(p, c, r):
    r = np.asarray(r, np.float32)
    q = (p - np.asarray(c, np.float32)) / r
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / r, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def curve(table, samples=1024):
    """Smooth curves through the rows (position, value, ...) of a table: returns (first position, spacing, values, slopes)."""
    t = np.asarray(table, np.float64)
    x, y = t[:, 0], t[:, 1:]
    slope = np.gradient(y, x, axis=0)
    at = np.linspace(x[0], x[-1], samples)
    i = np.clip(np.searchsorted(x, at, "right") - 1, 0, len(x) - 2)
    h = (x[i + 1] - x[i])[:, None]
    u = (at - x[i])[:, None] / h
    v = ((2 * u**3 - 3 * u**2 + 1) * y[i] + (u**3 - 2 * u**2 + u) * h * slope[i]
         + (3 * u**2 - 2 * u**3) * y[i + 1] + (u**3 - u**2) * h * slope[i + 1])
    return at[0], at[1] - at[0], v.astype(np.float32), np.gradient(v, at, axis=0).astype(np.float32)


def loft(p, made, egg=0.0, power=2.0):
    """Body along +Z from curves of top, bottom and half width. egg narrows its upper half, power above 2 squares it."""
    start, step, value, slope = made
    s = (p[..., 2] - start) / step
    i = np.clip(np.rint(s), 0, len(value) - 1).astype(np.int32)
    (top, low, wide), (dtop, dlow, dwide) = np.moveaxis(value[i], -1, 0), np.moveaxis(slope[i], -1, 0)
    c, h = (top + low) / 2, (top - low) / 2
    v = (p[..., 1] - c) / h
    wide = wide * (1 - egg * np.clip(v, -1, 1))
    u = np.abs(p[..., 0]) / wide
    k = (u ** power + np.abs(v) ** power) ** (1 / power)
    # Distance to the outline in this slice, corrected for how steeply the outline changes along the body.
    r = np.hypot(p[..., 0], p[..., 1] - c)
    radius = np.where(k > 1e-3, r / np.maximum(k, 1e-3), h)
    lean = (u ** 2 * dwide + v ** 2 * (dtop - dlow) / 2 + v * (dtop + dlow) / 2) / np.maximum(k, 1e-3) ** 2
    d = (r - radius) / np.sqrt(1 + np.minimum(lean ** 2, 6))
    beyond = np.maximum(-s, s - (len(value) - 1)) * step
    return np.where(beyond > 0, np.hypot(np.maximum(d, 0), beyond), np.maximum(d, beyond))


def surface_nets(field, lo, hi, step, project=3):
    """Mesh field(p) == 0 as outward quads, then pull vertices onto the true surface."""
    axes = [np.arange(l, h + step, step, dtype=np.float32) for l, h in zip(lo, hi)]
    shape = [len(a) for a in axes]
    values = np.empty(shape, np.float32)
    gy, gz = np.meshgrid(axes[1], axes[2], indexing="ij")
    for i, x in enumerate(axes[0]):
        values[i] = field(np.stack([np.full_like(gy, x), gy, gz], -1))
    if min(values[0].min(), values[-1].min(), values[:, 0].min(), values[:, -1].min(),
           values[:, :, 0].min(), values[:, :, -1].min()) <= 0:
        raise ValueError("Surface touches the meshing bounds")
    inside = values < 0
    corners = [(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)]
    n = [s - 1 for s in shape]
    count = sum(inside[x:x + n[0], y:y + n[1], z:z + n[2]].astype(np.int8) for x, y, z in corners)
    cells = np.argwhere((count > 0) & (count < 8))
    index = np.full(n, -1, np.int64)
    index[tuple(cells.T)] = np.arange(len(cells))
    acc, hits = np.zeros((len(cells), 3), np.float32), np.zeros(len(cells), np.float32)
    for a in corners:
        for axis in range(3):
            if a[axis]:
                continue
            b = list(a)
            b[axis] = 1
            va = values[tuple((cells + a).T)]
            vb = values[tuple((cells + b).T)]
            cross = (va < 0) != (vb < 0)
            t = np.where(cross, va / np.where(cross, va - vb, 1), 0)
            q = np.repeat(np.asarray(a, np.float32)[None], len(cells), 0)
            q[:, axis] = t
            acc += q * cross[:, None]
            hits += cross
    verts = (cells + acc / hits[:, None]) * step + np.asarray(lo, np.float32)
    quads = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        low, high = [slice(None)] * 3, [slice(None)] * 3
        low[axis], high[axis] = slice(None, -1), slice(1, None)
        sa, sb = inside[tuple(low)], inside[tuple(high)]
        edges = np.argwhere(sa != sb)
        edges = edges[(edges[:, u] > 0) & (edges[:, v] > 0)]
        flip = ~sa[tuple(edges.T)]
        ring = []
        for du, dv in ((1, 1), (0, 1), (0, 0), (1, 0)):
            c = edges.copy()
            c[:, u] -= du
            c[:, v] -= dv
            ring.append(index[tuple(c.T)])
        q = np.stack(ring, 1)
        q[flip] = q[flip][:, ::-1]
        quads.append(q)
    quads = np.concatenate(quads)
    for _ in range(project):
        g = gradient(field, verts, step * .3)
        length = np.maximum(np.linalg.norm(g, axis=1), .2)
        shift = field(verts) / length
        verts = verts - np.clip(shift, -step * .6, step * .6)[:, None] * g / length[:, None]
    return verts, quads


def gradient(field, p, e):
    out = np.empty_like(p)
    for k in range(3):
        d = np.zeros(3, np.float32)
        d[k] = e
        out[:, k] = (field(p + d) - field(p - d)) / (2 * e)
    return out


def largest_component(verts, quads):
    """Drop disconnected crumbs so only the authored body remains."""
    label = np.arange(len(verts))
    while True:
        new = label.copy()
        np.minimum.at(new, quads.ravel(), np.repeat(label[quads].min(1), 4))
        new = new[new]
        if (new == label).all():
            break
        label = new
    keep = label == np.bincount(label).argmax()
    remap = np.cumsum(keep) - 1
    return verts[keep], remap[quads[keep[quads].all(1)]]


def rasterize(uv, uv_index, attributes, vertex_index, size, *, max_batch_pixels=3_000_000):
    """Interpolate per-vertex attributes over UV triangles into a size x size texture.

    uv has its origin bottom left; returned rows run top to bottom.
    max_batch_pixels limits the expanded bounding-box work per batch, except
    that an individual larger triangle is processed whole. Triangle order,
    interpolation and overlap writes are unchanged.
    """
    if max_batch_pixels < 1:
        raise ValueError("max_batch_pixels must be positive")
    out = np.zeros((size, size, attributes.shape[1]), np.float32)
    mask = np.zeros((size, size), bool)
    t = uv[uv_index] * size
    t[..., 1] = size - t[..., 1]
    lo = np.clip(np.floor(t.min(1) - 1), 0, size - 1).astype(int)
    hi = np.maximum(np.clip(np.ceil(t.max(1) + 1), 1, size).astype(int), lo + 1)
    dims = hi - lo
    area = dims[:, 0] * dims[:, 1]
    total, start = np.cumsum(area), 0
    while start < len(t):
        base = total[start - 1] if start else 0
        end = max(start + 1, int(np.searchsorted(total, base + max_batch_pixels)))
        sel = np.arange(start, end)
        rep = np.repeat(sel, area[sel])
        local = np.arange(len(rep)) - np.repeat(np.cumsum(area[sel]) - area[sel], area[sel])
        px = lo[rep, 0] + local % dims[rep, 0]
        py = lo[rep, 1] + local // dims[rep, 0]
        a, b, c = t[rep, 0], t[rep, 1], t[rep, 2]
        x, y = px + .5 - a[:, 0], py + .5 - a[:, 1]
        ab, ac = b - a, c - a
        det = ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0]
        ok = np.abs(det) > 1e-9
        det = np.where(ok, det, 1)
        w1 = (x * ac[:, 1] - y * ac[:, 0]) / det
        w2 = (ab[:, 0] * y - ab[:, 1] * x) / det
        w = np.stack([1 - w1 - w2, w1, w2], 1)
        hit = ok & (w >= -.001).all(1)
        idx = vertex_index[rep[hit]]
        out[py[hit], px[hit]] = (attributes[idx] * w[hit][..., None]).sum(1)
        mask[py[hit], px[hit]] = True
        start = end
    return out, mask


def dilate(image, mask, passes=12):
    """Pad islands so filtering and mip levels never reach empty texels."""
    image, mask = image.copy(), mask.copy()
    fill = image[mask].mean(0)
    for _ in range(passes):
        acc = np.zeros_like(image)
        count = np.zeros(mask.shape, np.float32)
        for shift in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            m = np.roll(mask, shift, (0, 1))
            acc += np.roll(image, shift, (0, 1)) * m[..., None]
            count += m
        new = ~mask & (count > 0)
        image[new] = acc[new] / count[new][:, None]
        mask |= new
    image[~mask] = fill
    return image


def normal_from_height(height, mask, position, strength=1.0):
    """Tangent-space (OpenGL, +Y up) normals from metric height over a baked position map."""
    def slope(axis):
        before, after = np.roll(mask, 1, axis), np.roll(mask, -1, axis)
        run = np.linalg.norm(np.roll(position, -1, axis) - np.roll(position, 1, axis), axis=-1)
        ok = mask & before & after & (run > 1e-7)
        rise = np.roll(height, -1, axis) - np.roll(height, 1, axis)
        return np.clip(np.where(ok, rise / np.where(ok, run, 1), 0) * strength, -1.5, 1.5)
    n = np.stack([-slope(1), slope(0), np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def tile_normal(height, texel, strength=1.0):
    """Seamless normals for a tileable metric height map."""
    sx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * texel) * strength
    sy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * texel) * strength
    n = np.stack([-sx, sy, np.ones_like(sx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def to8(x):
    return np.clip(np.round(np.asarray(x) * 255), 0, 255).astype(np.uint8)


def encode_normal(n):
    return to8(n * .5 + .5)


def _filtered(a):
    """All five PNG filters of every row, as (filter, row, bytes)."""
    h, w, c = a.shape
    flat = a.reshape(h, w * c).astype(np.int16)
    up = np.vstack([np.zeros((1, w * c), np.int16), flat[:-1]])
    left = np.hstack([np.zeros((h, c), np.int16), flat[:, :-c]])
    corner = np.hstack([np.zeros((h, c), np.int16), up[:, :-c]])
    pa, pb, pc = np.abs(up - corner), np.abs(left - corner), np.abs(left + up - 2 * corner)
    paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, corner))
    return np.stack([(flat - o).astype(np.uint8) for o in (np.int16(0), left, up, (left + up) // 2, paeth)])


def png_bytes(a):
    """8-bit noninterlaced PNG for (H,W), (H,W,3) or (H,W,4) uint8 arrays.

    Several filter plans are deflated and the smallest is kept; pixels never change.
    """
    a = np.ascontiguousarray(a)
    if a.dtype != np.uint8:
        raise ValueError("PNG input must be uint8")
    if a.ndim == 2:
        a = a[..., None]
    h, w, c = a.shape
    kind = {1: 0, 3: 2, 4: 6}[c]
    coded = np.concatenate([_filtered(a[max(y - 1, 0):y + 256])[:, min(y, 1):] for y in range(0, h, 256)], 1)
    cost = np.abs(coded.view(np.int8).astype(np.int16)).sum(2, dtype=np.int64)

    def rows(plan):
        return np.hstack([plan[:, None].astype(np.uint8), coded[plan, np.arange(h)]]).tobytes()

    def deflate(data, level, strategy=zlib.Z_DEFAULT_STRATEGY, memory=9):
        z = zlib.compressobj(level, zlib.DEFLATED, 15, memory, strategy)
        return z.compress(data) + z.flush()
    trials = [rows(p) for p in [cost.argmin(0), cost[:4].argmin(0)] + [np.full(h, f) for f in (0, 1, 2, 4)]]
    trials.sort(key=lambda t: len(deflate(t, 4)))
    level = 9 if a.nbytes <= 2 ** 22 else 6  # masters: level 9 costs seconds and saves under 2%
    data = min((deflate(trials[i], level, s, m) for i, s, m in ((0, zlib.Z_DEFAULT_STRATEGY, 8), (0, zlib.Z_FILTERED, 9),
                                                         (1, zlib.Z_FILTERED, 9))), key=len)

    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, kind, 0, 0, 0))
            + chunk(b"IDAT", data) + chunk(b"IEND", b""))


def wav_bytes(samples, rate=48000):
    """16-bit PCM WAV; samples in [-1, 1], shape (frames,) or (frames, channels)."""
    s = np.asarray(samples)
    if s.ndim == 1:
        s = s[:, None]
    pcm = np.clip(np.round(s * 32767), -32767, 32767).astype("<i2").tobytes()
    ch = s.shape[1]
    return (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt "
            + struct.pack("<IHHIIHH", 16, 1, ch, rate, rate * ch * 2, ch * 2, 16)
            + b"data" + struct.pack("<I", len(pcm)) + pcm)


def halve(a):
    """Box-filter a master down to its runtime resolution."""
    a = np.asarray(a, np.float32)
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
