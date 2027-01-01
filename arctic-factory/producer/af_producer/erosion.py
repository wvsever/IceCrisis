"""Vectorised drainage, incision, glacial and thermal processes."""
import numpy as np
from .fields import F, shifted, perlin, smoothstep, blur, grad

NB = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]


def fill_depressions(h, base, eps=0.02, passes=40):
    """Planchon-Darboux filling using line sweeps (one numpy op per row)."""
    w = np.where(base, h, F(1e6)).astype(F)
    for _ in range(passes):
        before = w.copy()
        for _t in range(2):
            hh = h
            for rows in (range(1, h.shape[0]), range(h.shape[0] - 2, -1, -1)):
                step = 1 if rows.step == 1 else -1
                for r in rows:
                    p = w[r - step]
                    m = p.copy()
                    np.minimum(m[1:], p[:-1], out=m[1:]); np.minimum(m[:-1], p[1:], out=m[:-1])
                    m += F(eps)
                    np.maximum(m, hh[r], out=m)
                    np.minimum(w[r], m, out=w[r])
            w, h, = w.T, h.T
        if np.array_equal(w, before):
            break
    return np.ascontiguousarray(w)


class Drainage:
    """D8 receivers, topological levels and upstream area."""

    def __init__(self, h, base, d, rng=None):
        n, m = h.shape
        idx = np.arange(n * m, dtype=np.int64).reshape(n, m)
        best, rec = np.zeros_like(h), idx.copy()
        for dr, dc in NB:
            dist = d * (2 ** .5 if dr and dc else 1)
            s = (h - shifted(h, dr, dc, F(1e9))) / F(dist)
            if rng is not None:                   # rho8: no lattice-aligned rivers
                s = s * (F(.55) + F(.9) * rng.random(h.shape, F))
            k = s > best
            best = np.where(k, s, best); rec = np.where(k, idx + dr * m + dc, rec)
        rec = np.where(base, idx, rec).ravel()
        self.rec, self.shape = rec, h.shape
        dd = np.abs(rec - idx.ravel())
        self.dist = np.where((dd == 1) | (dd == m), d, d * 2 ** .5).astype(F)
        depth, p = (rec != idx.ravel()).astype(np.int32), rec
        while True:  # pointer jumping
            nd = depth + depth[p]
            if np.array_equal(nd, depth):
                break
            depth, p = nd, p[p]
        order = np.argsort(depth, kind="stable")
        cuts = np.concatenate([[0], np.cumsum(np.bincount(depth))])
        self.levels = [order[a:b] for a, b in zip(cuts[:-1], cuts[1:])]
        area = np.full(n * m, d * d, np.float64)
        for lv in reversed(self.levels[1:]):
            np.add.at(area, rec[lv], area[lv])
        self.area = area.astype(F)


def stream_power(h, base, d, iters, dt_k, m=0.45, uplift=0.0, smax=1.4, fill_every=1, kmap=None, rng=None):
    """Implicit stream-power incision with a threshold hillslope.

    ``dt_k`` is the erosion number per iteration, ``smax`` the rock-slope limit
    (scalar or field), which yields planar faces that meet in sharp aretes.
    It may also be a function of the cells and the height they stand on, so that
    hard beds hold cliffs and soft beds weather back to benches.
    """
    k = np.full(h.size, dt_k, F) if kmap is None else (kmap * F(dt_k)).ravel()
    if not callable(smax):
        sm = np.broadcast_to(np.asarray(smax, F), h.shape).ravel()
        smax = lambda cells, foot: sm[cells]
    dr = None
    for it in range(iters):
        if it % fill_every == 0:
            h = fill_depressions(h, base)
        dr = Drainage(h, base, d, rng)
        f = k * dr.area ** F(m) / dr.dist
        v = h.ravel().copy(); v[~base.ravel()] += F(uplift)
        for lv in dr.levels[1:]:
            lo = v[dr.rec[lv]]
            fl = f[lv]
            v[lv] = np.minimum((v[lv] + fl * lo) / (1 + fl), lo + smax(lv, lo) * dr.dist[lv])
        h = v.reshape(h.shape)
    return h, dr


def parabolic_carve(h, seed_bed, a, d, reach):
    """min over seeds p of bed(p) + a*|x-p|^2: glacial U cross sections."""
    out = seed_bed
    r = int(reach / d)
    for axis in range(2):
        acc = out.copy()
        for k in range(1, r + 1):
            c = F(a * (k * d) ** 2)
            for s in (-k, k):
                np.minimum(acc, shifted(out, *((s, 0) if axis else (0, s)), F(1e6)) + c, out=acc)
        out = acc
    return np.minimum(h, out)


def cones(apex, tan, d, iters):
    """Union of debris cones: max over sources of apex - tan*distance."""
    steps = NB + [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)]
    s = apex.copy()
    for _ in range(iters):
        prev = s
        s = s.copy()
        for dr, dc in steps:
            np.maximum(s, shifted(prev, dr, dc, F(-1e6)) - F(tan * d * (dr * dr + dc * dc) ** .5), out=s)
        if np.array_equal(s, prev):
            break
    return s


def couloirs(h, d, area, tan=1.5, depth=62.0, start=2.5e3, full=1.6e5, reach=110.0):
    """Metres to remove so that wall drainage runs in branching, V-shaped couloirs between buttresses.

    Beds deepen with the upstream area and stop where the ground is no longer steep; flanks rise at ``tan``
    above the bed and never above the old surface.
    """
    gx, gz = grad(blur(h, 1, 1), d); slope = np.sqrt(gx * gx + gz * gz)
    grow = smoothstep(np.log(start), np.log(full), np.log(area)) * smoothstep(8e6, 1.5e6, area)
    cut = depth * grow * smoothstep(.5, 1.15, blur(slope, 2, 1))
    bed = np.where(cut > 1.5, h - cut, F(1e6)).astype(F)
    return np.maximum(h - np.minimum(h, -cones(-bed, tan, d, int(reach / d))), 0)


def avalanche(h, d, steps, start=.95, stop=.78):
    """Relative amount of snow that slides across each cell: shed by steep ground, gathered by gullies, spent on cones."""
    gx, gz = grad(blur(h, 1, 1), d); slope = np.sqrt(gx * gx + gz * gz)
    drop = [np.maximum(h - shifted(h, r, c, F(1e6)), 0) ** F(1.6) / F((r * r + c * c) ** .8) for r, c in NB]
    total = sum(drop) + F(1e-6)
    drop = [a / total for a in drop]
    keep = F(.72) + F(.28) * smoothstep(stop - .22, stop, slope)      # friction on gentle ground
    move = smoothstep(start, start + .5, slope); out = np.zeros_like(h)
    for _ in range(steps):
        nxt = np.zeros_like(h)
        for (r, c), a in zip(NB, drop):
            nxt += shifted(move * a, -r, -c, F(0))
        move = nxt * keep
        out += move
    return out


def thermal(h, d, tan, iters, mask=1.0):
    """Mass-conserving talus relaxation towards the angle ``tan``."""
    for _ in range(iters):
        delta = np.zeros_like(h)
        for dr, dc in NB:
            dist = d * (2 ** .5 if dr and dc else 1)
            ex = np.maximum(h - shifted(h, dr, dc, F(1e9)) - tan * F(dist), 0) * F(0.11) * mask
            delta -= ex
            delta += shifted(ex, -dr, -dc, F(0))
        h = h + delta
    return h


def gullies(x, z, gx, gz, seed, wavelength, octaves=3, gain=0.5):
    """Branching slope-aligned gullies.

    Sums compact wave packets whose crests follow the local fall line; each
    octave sees the slope already modified by the coarser gullies, so finer
    rills branch from larger ones.  Returns a height field around [-1, 1].
    """
    out = np.zeros_like(gx); amp, L = 1.0, float(wavelength)
    gx, gz = gx.copy(), gz.copy()
    rng = np.random.Generator(np.random.PCG64(seed))
    for o in range(octaves):
        jit = rng.random((4, 64, 64)).astype(F)
        cell = L * 1.4
        px, pz = x / F(cell), z / F(cell)
        ix, iz = np.floor(px), np.floor(pz)
        fx, fz = px - ix, pz - iz
        ix, iz = ix.astype(np.int32), iz.astype(np.int32)
        ln = np.sqrt(gx * gx + gz * gz) + F(1e-4)
        ax, az = -gz / ln, gx / ln  # across-slope unit vector
        num, der, tot = np.zeros_like(gx), np.zeros_like(gx), np.full_like(gx, 1e-3)
        w0 = F(2 * np.pi * cell / L)
        for j in (-1, 0, 1):
            for i in (-1, 0, 1):
                a, b = (iz + j) & 63, (ix + i) & 63
                rx, rz = fx - i - jit[0][a, b], fz - j - jit[1][a, b]
                w = np.maximum(1 - (rx * rx + rz * rz) * F(.6), 0)
                w = w * w * w
                w *= F(.35) + jit[3][a, b]                  # uneven, never corduroy
                ph = (rx * ax + rz * az) * w0 * (F(.6) + F(.75) * jit[2][a, b])
                num += w * np.cos(ph); der -= w * np.sin(ph); tot += w
        num /= tot; der /= tot
        # triangular section: planar flanks that meet in crisp ribs and chutes
        v = np.arcsin(np.clip(num * F(1.2), -1, 1)) * F(2 / np.pi)
        out += F(amp) * v
        k = F(0.9) * ln * der
        gx, gz = gx + ax * k, gz + az * k
        amp *= gain; L *= 0.47
    return out
