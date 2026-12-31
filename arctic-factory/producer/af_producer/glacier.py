"""Tidewater glacier (AF-GLACIER-001): calving front, crevasses, seracs, tongue.

One parametric sheet runs from below the waterline up the calving face, over
the crest and up-fjord, so the front and the surface cannot separate and the
terrain LOD machinery applies unchanged.  The sheet is evaluated twice: samples
crowd onto the walls found by the first pass, which a regular grid would cross
in one step.  Breaks smaller than a serac are solid 3D fields pushed along the
normal, so they look alike on tops, walls and the face and never streak down.
"""
import numpy as np
from .fields import F, smoothstep, perlin, blur
from .mesh import vertex_normals
from .terrain import centreline, half_width, TERMINUS_Z, Z0, SEED

FACE_BOTTOM = -42.0


def surface_height(l):
    """Mean ice surface above water at distance ``l`` behind the front."""
    l = np.maximum(np.asarray(l, np.float64), 0)
    return 70 + 560 * (l / 4000) ** .82 + 18 * (1 - np.exp(-l / 150))


def _rand(ix, iz, seed, k):
    rng = np.random.Generator(np.random.PCG64(seed + 977 * k))
    t = rng.random(4096).astype(F)
    return t[(ix.astype(np.int64) * 73 + iz.astype(np.int64) * 1571 + k * 31) & 4095]


def _uneven(phase, seed):
    """Remap a fracture phase so blocks between whole numbers vary in width; returns (phase, relative width)."""
    rng = np.random.Generator(np.random.PCG64(seed))
    w = rng.choice(np.array([.38, .6, .85, 1.15, 1.6, 2.4]), 1024) * rng.uniform(.8, 1.2, 1024)
    edge = np.concatenate([[0], np.cumsum(w / w.mean())]) - 512
    p = np.interp(phase, edge, np.arange(1025.0) - 512)
    return p.astype(F), (w / w.mean())[np.clip(np.floor(p).astype(int) + 512, 0, 1023)].astype(F)


def _joint(phase, spacing, seed, k, width, along):
    """Distance to the nearest fracture of a set and that fracture's opening."""
    i = np.floor(phase + .5)
    dist = np.abs(phase - i) * spacing
    r = _rand(i, np.zeros_like(i), seed, k)
    lens = smoothstep(-.42, .12, perlin(along / 85 + 13 * r, i * .37 + .5, seed + k))
    return dist, (width[0] + (width[1] - width[0]) * r) * lens


def _solid(q, seed, k):
    """k random numbers per integer cell of ``q`` (3 arrays)."""
    t = np.random.Generator(np.random.PCG64(seed)).random((k, 8192)).astype(F)
    i = (q[0] * 73 + q[1] * 1571 + q[2] * 3907) & 8191
    return [a[i] for a in t]


def noise3(p, size, seed):
    """Value noise in space, roughly in [-1, 1]; ``size`` is the wavelength per axis in metres."""
    q = [p[..., a] / F(b) for a, b in enumerate(size)]
    i = [np.floor(v).astype(np.int32) for v in q]
    f = [v - k for v, k in zip(q, i)]; f = [(v * v * (3 - 2 * v)).astype(F) for v in f]
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            w = (f[0] if dx else 1 - f[0]) * (f[1] if dy else 1 - f[1])
            a, b = (_solid((i[0] + dx, i[1] + dy, i[2] + dz), seed, 1)[0] for dz in (0, 1))
            out = out + w * (a + (b - a) * f[2])
    return 2.6 * out - F(1.3)


def shells3(p, size, seed):
    """Conchoidal break in space: (height, distance to the arete, random value of the shell) per sample.

    The lowest of many tilted, slightly hollow bowls. Unlike a displacement per cell it is continuous: neighbouring
    breaks meet in a sharp edge at a real angle and never in a step, which a sheet could only draw as a flap.
    """
    q = [p[..., a] / F(b) for a, b in enumerate(size)]
    i = [np.floor(v).astype(np.int32) for v in q]
    best = np.full(q[0].shape, 9, F); second = best.copy(); tone = np.zeros_like(best)
    for k in range(27):
        c = [a + k // 3 ** s % 3 - 1 for s, a in enumerate(i)]
        r = _solid(c, seed, 7)
        d = [v - a - j for v, a, j in zip(q, c, r)]
        h = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
        # a bowl ends before its cell leaves the 27 looked at, which would leave a step
        rim = np.maximum(np.maximum(np.maximum(np.abs(d[0]), np.abs(d[1])), np.abs(d[2])) - F(.7), 0)
        h = F(.55) * h + F(12) * rim * rim + F(1.1) * sum((a - F(.5)) * b for a, b in zip(r[4:], d)) + F(.3) * r[3]
        near = h < best
        second = np.where(near, best, np.minimum(second, h))
        tone = np.where(near, r[3], tone); best = np.where(near, h, best)
    return best - F(.20), second - best, tone


def _normal(p):
    """Outward unit normals of the sheet."""
    n = np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))
    return (n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)).astype(F)


def _sag(p, nf, times, reach):
    """Relax the spots where steps cross: thin sheets would hang over there like torn paper."""
    soft = lambda r: np.stack([blur(p[..., k], r) for k in range(3)], -1)
    for _ in range(times):
        n = _normal(p)
        torn = (n * _normal(soft(3))).sum(-1) < .05
        torn[nf:] |= n[nf:, :, 1] < -.15
        p = p + (soft(reach) - p) * np.minimum(3 * blur(torn.astype(F), 1), 1)[..., None]
    return p


def _weather(p, share, nf, seed, full):
    """Break and melt the sheet along its normal where ``share`` is above 0.

    Returns the new positions, how enclosed each sample is at two reaches (metres below its surroundings) and how
    recently its face broke (0-1). Old faces melt into rounded, crumbly crust; fresh ones keep planes and edges.
    """
    soft = lambda q, r: np.stack([blur(q[..., k], r) for k in range(3)], -1)
    fresh = np.zeros(p.shape[:2], F)
    if full:
        share = share.astype(F); q = p
        big, joint, tone = shells3(q, (9.5, 17, 9.5), seed + 80)
        fresh = smoothstep(.62, .66, tone) * smoothstep(-.35, .15, noise3(q, (60, 50, 60), seed + 81)) * share
        old = 1 - fresh
        busy = smoothstep(-.6, .7, noise3(q, (19, 23, 19), seed + 84))    # smooth panels between shattered ones
        n = _normal(soft(p, 2)); steep = 1 - smoothstep(.55, .9, np.abs(n[..., 1]))
        p = p + (soft(p, 1) - p) * (.25 * old * (1 - .6 * busy) * share)[..., None]
        tight = ((soft(q, 9) - q) * n).sum(-1)             # opposite walls of a narrow cleft must not grow into each other
        room = share * (1 - .6 * smoothstep(1.5, 6, tight))
        d = 9 * big * (.35 + .65 * steep) + .4 * noise3(q, (6, 5, 6), seed + 85)
        p = _sag(p + n * (d * room)[..., None], nf, 4, 1)
        n = _normal(soft(p, 1)); steep = 1 - smoothstep(.55, .9, np.abs(n[..., 1])); q0 = p
        chip = shells3(q0, (4.2, 6.5, 4.2), seed + 82)[0]; flake = shells3(q0, (2.0, 2.7, 2.0), seed + 83)[0]
        d = 5 * chip * (.55 + .45 * busy) * (1 - .6 * fresh) + 2.0 * flake * (.25 + .75 * busy) * old
        p = _sag(p + n * (d * (.45 + .55 * steep) * room)[..., None], nf, 2, 1)
        p[0], p[-1] = q[0], q[-1]; p[:, 0], p[:, -1] = q[:, 0], q[:, -1]
    n = _normal(soft(p, 1))
    enclosed = [((soft(p, r) - p) * n).sum(-1) for r in ((2, 9) if full else (1, 2))]
    return p.astype(F), enclosed, fresh


def _crowd(y, step, most):
    """Fractional row indices that gather samples where ``y`` changes fast along axis 0, without drifting."""
    n = y.shape[0]
    w = 1 + most * smoothstep(.5, 3.5, np.abs(np.gradient(y, axis=0)) / step)
    w = blur(w, 1); w = w / blur(w, 14)                      # density relative to the neighbourhood
    at = np.cumsum(w, 0) - w[:1] - np.arange(n, dtype=F)[:, None]
    at = at - blur(at, 20) + np.arange(n, dtype=F)[:, None]
    at = np.maximum.accumulate(at, axis=0) + 1e-3 * np.arange(n)[:, None]
    at = (at - at[:1]) / (at[-1:] - at[:1]) * (n - 1)
    return np.stack([np.interp(np.arange(n), at[:, j], np.arange(n)) for j in range(y.shape[1])], 1).astype(F)


def _surface(u, s, l, wide, seed, full):
    """Upper surface at any samples: height, cleft depth, debris and serac identity. Without ``wide`` height only."""
    # samples are fine enough for seracs near the front only
    detail = smoothstep(1700, 900, l) if full else np.full_like(u, .5)
    y = surface_height(l).astype(F)
    y = y + 11 * perlin(u / 210, l / 160, seed + 1) * smoothstep(0, 60, l) + 14 * perlin(u / 520, l / 700, seed + 2)
    y = y - 20 * np.abs(s) ** 3
    front_var = 11 * perlin(u / 240, np.full_like(u, .3), seed + 3) + 5 * perlin(u / 75, np.full_like(u, .8), seed + 4)
    y = y + front_var * np.exp(-l / 120)
    # flow-banded swells (ogives) higher up
    y = y + 4.5 * np.sin(l / 46 + 2.6 * s * s + perlin(u / 300, l / 500, seed + 5)) * smoothstep(500, 1100, l) * np.exp(-s * s * 2)

    wa = 13 * perlin(u / 95, l / 95, seed + 6) + 5 * perlin(u / 36, l / 36, seed + 7) + 1.6 * perlin(u / 11, l / 11, seed + 67)
    wb = 12 * perlin(u / 90, l / 120, seed + 8) + 4 * perlin(u / 33, l / 33, seed + 9) + 1.6 * perlin(u / 10, l / 10, seed + 68)
    splay = 190 * np.abs(s) ** 2.2                         # crevasses sweep up-glacier at the margins
    sp1, sp2 = 27.0, 31.0
    a1 = l - splay + wa + 40; a2 = u * (1 + .0003 * l) + wb + .35 * s * l
    # Fractures open at uneven intervals and rows do not line up, so no two seracs share a size.
    p1, size1 = _uneven(a1 / sp1, seed + 90)
    p2, size2 = _uneven(a2 / sp2 + 7.3 * _rand(np.floor(p1), np.zeros_like(p1), seed, 91), seed + 92)
    d1, w1 = _joint(p1, sp1 * size1, seed, 11, (1.5, 10.5), u)
    i1 = np.floor(p1 + .5)
    w1 = w1 * np.where(i1 % 2 == 0, 1, smoothstep(330, 170, l)) * smoothstep(1500, 700, l)
    d2, w2 = _joint(p2, sp2 * size2, seed, 12, (1.5, 10.5), l)
    w2 = w2 * smoothstep(210, 60, l + 60 * perlin(u / 130, l / 130, seed + 13))
    # block identity, tilt and collapse: seracs
    bi, bj = np.floor(p1), np.floor(p2)
    r1, r2, r3, r4 = (_rand(bi, bj, seed, q) for q in (21, 22, 23, 24))
    chaos = np.exp(-l / 105) * (1 - .3 * np.abs(s)) + .10 * smoothstep(900, 300, l)
    fu, fl = p2 - bj - .5, p1 - bi - .5
    r5, r6 = _rand(bi, bj, seed, 25), _rand(bi, bj, seed, 26)
    fallen = smoothstep(.74, .78, r4)                      # collapsed blocks: lower, steeply tipped
    block = (r1 - .55) * 17 - (8 + 14 * r5) * fallen
    block = block + (r2 - .5) * (17 + 34 * fallen) * fu * np.minimum(size2, 1.3) + (r3 - .5) * (15 + 34 * fallen) * fl * np.minimum(size1, 1.3)
    # some tops are blades and pyramids left between two fractures
    cut = fu * (r6 - .5) + fl * (r5 - .5)
    block = block - 26 * np.abs(cut + .12 * (r1 - .5)) * smoothstep(.35, .6, r6)
    # Secondary cracks split every serac into pillars and slabs that have settled by different amounts.
    q1, z1 = _uneven((a1 + .5 * a2 + 3 * perlin(u / 14, l / 14, seed + 69)) / 9.5, seed + 95)
    q2, z2 = _uneven((a2 - .3 * a1) / 11.0 + 5.7 * _rand(np.floor(q1), bi, seed, 96), seed + 97)
    d3, w3 = _joint(q1, 9.5 * z1, seed, 13, (.2, 3.6), a2); d4, w4 = _joint(q2, 11.0 * z2, seed, 14, (.2, 3.2), a1)
    piece = _rand(np.floor(q1) + 5 * bi, np.floor(q2) + 3 * bj, seed, 28)
    block = block + 5.5 * (piece - .5) * smoothstep(.1, .7, _rand(bi, bj, seed, 29))
    y = y + block * chaos * detail
    def cleft(d, w, depth, least=.8):
        t = np.clip(1 - d / np.maximum(w * .5 + least, .1), 0, 1) ** F(.42)
        return t * depth * smoothstep(least, 3.75 * least, w)
    # Floors rise and fall: wedged blocks and snow fill the cracks in places.
    fill = 1 - .5 * smoothstep(.05, .5, perlin(u / 27, l / 27, seed + 70)) * smoothstep(20, 110, l)
    dep1 = (20 + 22 * _rand(i1, np.zeros_like(i1), seed, 31)) * fill
    small = np.maximum(cleft(d3, w3, 5 + 10 * r5, .3), cleft(d4, w4, 4 + 9 * r6, .3)) * np.clip(1.6 * chaos, 0, 1)
    c = np.maximum(np.maximum(cleft(d1, w1, dep1), cleft(d2, w2, (14 + 17 * r2) * fill)), small) * detail
    y = y - c
    y = y + (.7 * perlin(u / 9, l / 9, seed + 14) + 1.6 * perlin(u / 21, l / 21, seed + 15)) * detail * (.35 + chaos)
    if wide is None:
        return {"y": y}
    # towers lean sideways about the floor of the fractures around them
    lean_x = (_rand(bi, bj, seed, 27) - .5) * (.20 + .2 * fallen) * np.maximum(24 - c, 0) * chaos * detail
    # medial moraines: debris bands carried from the confluences up-glacier
    mor = np.zeros_like(u)
    for c0, wd, amp in ((-.24, 24, 1.0), (.36, 15, .9)):
        path = c0 * (1 - .25 * l / 4000) + .035 * perlin(l / 900, np.full_like(l, c0 + 2), seed + 16)
        off = (s - path) * wide
        width = wd * (1 + .5 * perlin(u / 60, l / 45, seed + 17)) + l * .004
        # debris melts out as separate ribbons along the flow, densest in the middle, with fraying ends
        ribbon = perlin(off / 11 + 1.2 * perlin(l / 70, u / 70, seed + 63), l / 260, seed + 64) + .6 * perlin(off / 6.3, l / 120, seed + 65)
        reach = np.abs(off) / width
        core = smoothstep(2.3, .2, reach + .55 * perlin(u / 17, l / 23, seed + 62) + .5 * perlin(u / 41, l / 90, seed + 66))
        mor = np.maximum(mor, amp * smoothstep(.18, .72, core * (1 + .9 * ribbon)))
    # near the front the seracs have toppled and shed most of it into the fractures
    mor = mor * (1 - .75 * smoothstep(110, 20, l) * smoothstep(.25, .5, piece))
    edge = (1 - np.abs(s)) * wide
    lateral = smoothstep(95, 45, edge + 22 * perlin(u / 50, l / 70, seed + 18))
    y = y + 3.2 * mor * smoothstep(20, 200, l)
    return dict(y=y, c=c, mor=mor, lateral=lateral, edge=edge, chaos=chaos, r1=r1, r3=r3, lean_x=lean_x, detail=detail)


def build_glacier(terrain, profile, seed=SEED):
    """Return ``(positions, masks, uv, info)`` for the parametric sheet."""
    rows, cols = profile.glacier
    seed = seed + 700
    full = rows > 200
    nf = rows // 6                                        # face rows
    fine = (rows - nf) * 5 // 8
    step0 = .95 * 768 / rows
    far = 4000.0 - fine * step0
    m = rows - nf - fine
    g = 1.0
    for _ in range(60):                                   # geometric growth to the domain edge
        g = (1 + far * (g - 1) / step0) ** (1 / m) if g > 1.0001 else 1.05
    steps = np.concatenate([np.full(fine, step0), step0 * g ** np.arange(1, m + 1)])
    l1 = np.concatenate([[0], np.cumsum(steps)]); l1 *= 4000.0 / l1[-1]
    rowstep = np.gradient(l1)

    # lateral reach: past the point where rock rises above the ice
    z = TERMINUS_Z - l1
    ext = []
    k = np.arange(0, 1500, 12.0)
    for side in (0, 1):
        s = -1 if side == 0 else 1
        x = centreline(z)[:, None] + s * k[None]
        over = terrain.height_at(x, np.broadcast_to(np.maximum(z, Z0)[:, None], x.shape)) > (surface_height(l1) + 22)[:, None]
        over &= k[None] > 330
        hit = np.where(over.any(1), k[over.argmax(1)], half_width(z, side) + 380) + 26
        p = np.pad(hit, 6, mode="edge")
        hit = np.max([p[i:i + len(hit)] for i in range(13)], axis=0)
        ker = np.pad(hit, 8, mode="edge")
        ext.append(np.mean([ker[i:i + len(hit)] for i in range(17)], axis=0))
    a = np.linspace(-1, 1, cols + 1)
    def grid(ri, ci):
        """(metres from the axis, share of the width, distance behind the front) at fractional rows and columns."""
        k = np.arange(rows - nf + 1); s = np.interp(ci, np.arange(cols + 1), a)
        reach = np.where(s < 0, np.interp(ri, k, ext[0]), np.interp(ri, k, ext[1]))
        return (s * reach).astype(F), s.astype(F), np.interp(ri, k, l1).astype(F)

    ri, ci = (v.astype(F) for v in np.meshgrid(np.arange(rows - nf + 1), np.arange(cols + 1), indexing="ij"))
    if full:
        first = _surface(*grid(ri, ci), None, seed, True)
        gather = smoothstep(700, 250, l1)[:, None] * 1.6
        near = _crowd(first["y"], rowstep[:, None].astype(F), gather)
        side = _crowd(first["y"].T, F(1.7), gather.T).T
        ri, ci = near, side
    u, s, l = grid(ri, ci)
    z = TERMINUS_Z - l
    wide = np.interp(l, l1, ext[0] + ext[1]).astype(F) * F(.5)
    top = _surface(u, s, l, wide, seed, full)
    if full:
        # a step narrower than the samples turns into a row of teeth; spread it over two of them
        for k in ("y", "lean_x", "c"):
            top[k] = np.concatenate([top[k][:1], blur(top[k], 1)[1:-1], top[k][-1:]])
    y, c, mor, lateral, edge = (top[k] for k in ("y", "c", "mor", "lateral", "edge"))
    chaos, r1, r3, lean_x, detail = (top[k] for k in ("chaos", "r1", "r3", "lean_x", "detail"))
    # margins dive below the rock so no gap can open
    y = np.maximum(y - 9 * smoothstep(85, 30, edge), 34 + 5 * perlin(u / 14, l / 14, seed + 19))
    dive = smoothstep(26, 0, edge)
    gx = centreline(z) + u
    ground = np.min([terrain.height_at(gx, np.maximum(z + o, Z0)) for o in (-60, 0, 60)], axis=0)
    y = y + (np.minimum(y - 20, ground.astype(F) - 15) - y) * dive

    # -- calving front line and face -----------------------------------------
    u0 = u[0]; s0 = s[0]; c0 = np.zeros_like(u0)
    line = 85 * (1 - s0 ** 2) - 40 + 46 * perlin(u0 / 330, c0 + .4, seed + 40) + 20 * perlin(u0 / 120, c0 + .9, seed + 41)
    notch = 0
    rng = np.random.Generator(np.random.PCG64(seed + 42))
    for _ in range(5):                                      # calving bays
        at, wd, dp = rng.uniform(-.8, .8), rng.uniform(26, 62), rng.uniform(18, 46)
        t = np.clip(1 - ((u0 - at * 560) / wd) ** 2, 0, 1)
        notch = notch + dp * np.sqrt(t)
    line = (line - notch).astype(F)
    crest = np.maximum(y[0], FACE_BOTTOM + 8)
    # a few rows reach down to the bed, the rest cover what stands above the water
    sunk = nf // 9
    fy = np.concatenate([np.linspace(FACE_BOTTOM, -3, sunk + 1)[:-1, None] * np.ones_like(u0)[None],
                         -3 + (crest[None] + 3) * np.linspace(0, 1, nf - sunk + 1)[:-1, None]]).astype(F)
    v = (fy - FACE_BOTTOM) / (crest[None] - FACE_BOTTOM)
    fu0 = np.broadcast_to(u0[None], fy.shape)
    # planar fracture facets: nearest of jittered slab centres
    fw, fh = 23.0, 37.0
    pu = fu0 / fw + .35 * perlin(fu0 / 40, fy / 40, seed + 43); pv = fy / fh + .3 * perlin(fu0 / 30, fy / 50, seed + 44)
    best = np.full(fy.shape, 1e9, F); setb = np.zeros_like(best)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ci, cj = np.floor(pu) + di, np.floor(pv) + dj
            ju, jv = _rand(ci, cj, seed, 51), _rand(ci, cj, seed, 52)
            du, dv = pu - ci - ju, pv - cj - jv
            dd = du * du + dv * dv
            plane = 9 * _rand(ci, cj, seed, 53) + (_rand(ci, cj, seed, 54) - .5) * 15 * du + (_rand(ci, cj, seed, 55) - .35) * 11 * dv
            setb = np.where(dd < best, plane, setb); best = np.minimum(best, dd)
    setb = blur(setb, 1 if full else 0, 1)                  # a step takes a few columns, not one
    face_c = c[0][None] * smoothstep(-6, 18, fy)            # clefts cut through the face
    ycr = (fy - 3) / 1.0
    undercut = 7.5 * np.exp(-((fy - .5) / 3.6) ** 2) * (.45 + .75 * smoothstep(-.4, .5, perlin(fu0 / 38, c0[None] + .2, seed + 45)))
    layer = 1.1 * perlin(fu0 / 160, (fy + .03 * fu0) / 3.4, seed + 46) + .8 * perlin(fu0 / 7, fy / 9, seed + 47)
    # melt runs and calving leave vertical flutes on some slabs: ribs that wander, branch and die out
    wander = fu0 + 6 * perlin(fu0 / 26, fy / 19, seed + 49) + 1.5 * perlin(fu0 / 8, fy / 8, seed + 71)
    flute = 3.0 * np.abs(perlin(wander / 9.5, fy / 60, seed + 50)) + 1.8 * np.abs(perlin(wander / 4.3, fy / 26, seed + 51))
    layer = layer - flute * (.25 + 1.1 * perlin(fu0 / 70, fy / 45, seed + 52).clip(0, 1))
    lean = .07 * np.maximum(ycr, 0) + .0012 * np.maximum(ycr, 0) ** 2      # steep to the brink, or the crest rounds off
    back = lean + setb * smoothstep(-30, -2, fy) + undercut + layer + .8 * face_c
    top_back = (lean[-1] + setb[-1] + layer[-1] + .8 * face_c[-1])
    fz = TERMINUS_Z + line[None] - back

    decay = np.exp(-l / 85)                               # longer than the crest leans back, or its rows bunch up into a curtain
    # Slabs of the face stand metres apart. Only their corners carry that step on to the top; passed on further, it
    # would shear the seracs behind into flaps.
    even = blur(np.repeat(top_back[None], 2, 0), cols // 100)[0]
    zt = TERMINUS_Z - l + line[None] * smoothstep(900, 0, l) - even[None] * decay - (top_back - even)[None] * np.exp(-l / 7)
    # rows must stay ordered: never let the crest offset fold the sheet
    zt = np.minimum.accumulate(np.maximum(zt, F(Z0)), axis=0)
    zall = np.concatenate([fz, zt]).astype(F)
    zall[-1] = F(Z0)
    # strictly monotone near the domain edge
    uall = np.concatenate([fu0, u]); yall = np.concatenate([fy, y]).astype(F)
    jx = 1.0 * perlin(uall / 11, yall / 11, seed + 48) * np.concatenate([smoothstep(-20, 5, fy), detail * chaos])
    jx = jx + np.concatenate([lean_x[0][None] * v * v, lean_x])
    axis = centreline(np.concatenate([np.full(fy.shape, TERMINUS_Z), z])).astype(F)
    p = np.stack([axis + uall + jx, yall, zall], -1).astype(F)
    pad = lambda f, fill: np.concatenate([fill, f]).astype(F)
    p, open_, fresh = _weather(p, pad(detail * smoothstep(1100, 300, l) * smoothstep(8, 40, edge), smoothstep(-8, 0, fy)), nf, seed, full)
    yall = p[..., 1]

    # Snow survives in hollows and on level tops, thinner towards the front where seracs keep moving. It is laid on as
    # a body: it levels what lies under it and stands proud of the ice around it.
    soft = lambda q, r: np.stack([blur(q[..., k], r) for k in range(3)], -1)
    up = _normal(soft(p, 1))[..., 1]
    hollow = smoothstep(0, 2.5, open_[1]) - .8 * smoothstep(0, -2.5, open_[1])
    top_only = pad(np.ones_like(y), np.zeros_like(fy))
    cl = pad(c, face_c); morf = pad(mor, np.broadcast_to(mor[0][None], fy.shape) * smoothstep(5, 60, fy) * .4)
    # broken ice collects between the seracs, too coarse for the snow to bury
    _, joint, size = shells3(p, (3.1, 3.1, 3.1), seed + 87)
    rubble = smoothstep(.1, 2.2, open_[1]) * smoothstep(.35, .7, up) * smoothstep(0, .35, noise3(p, (17, 17, 17), seed + 88)) * pad(np.exp(-l / 220), fy * 0)
    if full:
        p[..., 1] += rubble * size * 2.6 * smoothstep(0, .3, joint)
    lie = up - .70 - pad(.13 * np.exp(-l / 160), fy * 0) + .10 * hollow + .10 * perlin(p[..., 0] / 31, p[..., 2] / 23, seed + 60)
    snow = smoothstep(-.15, .15, lie) * (1 - .8 * rubble) * (1 - smoothstep(6, 16, cl)) * top_only * (1 - np.maximum(morf, pad(lateral, fy * 0)))
    # a tower that broke recently has shed its snow
    snow = snow * pad(1 - .85 * smoothstep(.45, .6, r3) * smoothstep(.25, .6, chaos), fy * 0)
    if full:
        body = (blur(snow, 1) * smoothstep(900, 300, TERMINUS_Z - p[..., 2]))[..., None]
        p = p + (soft(p, 3) - p) * .85 * body
        p[..., 1] += .55 * smoothstep(.2, .8, body[..., 0])
        yall = p[..., 1]

    # -- masks -----------------------------------------------------------------
    # Occlusion from what the shape really encloses, at the reach of a chip and of a serac, plus the clefts' depth.
    ao = 1 - .70 * smoothstep(1, 26, cl) - .30 * smoothstep(.1, 1.3, open_[0]) - .35 * smoothstep(.5, 6, open_[1])
    ao = ao * (1 - .55 * np.maximum(morf, .7 * pad(lateral, fy * 0)))
    wet = smoothstep(7, 1, yall)
    # Light path in ice rather than plain depth: short in weathered crust, long in fresh breaks and deep fractures.
    thick = pad(.38 + .06 * r1, .38 + .10 * smoothstep(9, 2, fy)) + .40 * fresh + .5 * smoothstep(7, 24, cl) + .22 * smoothstep(.3, 1.6, open_[0])
    dirt = np.maximum(morf, pad(lateral, .8 * smoothstep(110, 50, edge[0])[None] * np.ones_like(fy)))
    thick = np.clip(thick, .34, 1) * (1 - .8 * smoothstep(.12, .7, dirt))
    masks = (np.clip(np.stack([snow, np.clip(ao, .08, 1), wet, thick], -1), 0, 1) * 255 + .5).astype(np.uint8)
    # texture space: metres across, metres along the sheet
    arc = np.concatenate([[np.zeros(cols + 1)], np.cumsum(np.linalg.norm(np.diff(p.astype(np.float64), axis=0), axis=-1), 0)])
    arc = np.repeat(np.median(arc, axis=1)[:, None], cols + 1, 1)
    uv = np.stack([uall, arc], -1).astype(F)
    mid = np.abs(s0) < .8
    info = {"terminusZ": TERMINUS_Z, "crestHeightMetres": {
                "min": float(crest[mid].min()), "mean": float(crest[mid].mean()), "max": float(crest[mid].max())},
            "frontZ": {"min": float(fz[:, mid].min()), "max": float(fz[:, mid].max())},
            "maxCrevasseDepthMetres": float(c.max()), "faceRows": nf,
            "crevasseFractionNearFront": float((c[l < 300] > 5).mean())}
    return p, masks, uv, info


def local_weight(p, masks, nf):
    """LOD threshold multiplier: finest at the front, relaxed up-glacier."""
    l = np.maximum(TERMINUS_Z - p[..., 2], 0)
    w = .46 + .84 * smoothstep(90, 420, l) + 2.5 * smoothstep(420, 1600, l) + 3 * smoothstep(1600, 4000, l)
    return np.where(p[..., 1] < -6, 4, w).astype(F)


def _clip(polygons, n, h):
    """Cut a convex solid, given as outward polygons, with the half space n.x <= h."""
    out, rim = [], []
    for q in polygons:
        d = q @ n - h; keep = d <= 0
        if keep.all():
            out.append(q); continue
        new = []
        for i in range(len(q)):
            j = (i + 1) % len(q)
            if keep[i]:
                new.append(q[i])
            if keep[i] != keep[j]:
                x = q[i] + (q[j] - q[i]) * (d[i] / (d[i] - d[j])); new.append(x); rim.append(x)
        if len(new) > 2:
            out.append(np.array(new))
    if len(rim) > 2:
        c = np.array(rim); o = c.mean(0)
        e = np.cross(n, [.31, .87, -.38]); e /= np.linalg.norm(e); g = np.cross(n, e)
        c = c[np.argsort(np.arctan2((c - o) @ g, (c - o) @ e), kind="stable")]
        c = c[np.linalg.norm(c - np.roll(c, 1, 0), axis=1) > 1e-6]            # every corner comes from two edges
        if len(c) > 2:
            out.append(c)
    return out


def _block(rng, size, cuts, breaks):
    """Outward polygons of a block of ice split along joints. ``size`` are half extents; the origin is its middle."""
    x, y, z = size
    v = np.array([[i, j, k] for i in (-x, x) for j in (-y, y) for k in (-z, z)])
    q = [v[f] for f in ([0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3])]
    ridge = rng.uniform(0, 2 * np.pi)
    for k in range(cuts + breaks):
        if k < cuts:                                     # one or two slopes on top: slabs, wedges and knife edges
            a = ridge + np.pi * k + rng.normal() * .4; t = rng.uniform(.35, 1.15)
            n = np.array([np.sin(t) * np.cos(a), np.cos(t), np.sin(t) * np.sin(a)]); h = y * n[1] + x * rng.uniform(-.25, .35)
        else:                                            # steep breaks take off corners
            a = rng.uniform(0, 2 * np.pi); t = .10 + rng.normal() * .28
            n = np.array([np.cos(t) * np.cos(a), np.sin(t), np.cos(t) * np.sin(a)]); h = np.abs(n[[0, 2]] * [x, z]).sum() * rng.uniform(.55, .95) + y * np.abs(n[1]) * .4
        q = _clip(q, n, h)
    grid = .1 * z; out = []                                  # corners this close become one, in every face alike
    for f in q:
        f = np.round(f / grid) * grid; f = f[np.abs(f - np.roll(f, 1, 0)).max(1) > 1e-9]
        if len(f) > 2:
            out.append(f)
    return out


def _faces(polygons, times):
    """Triangles fine enough to break; each face keeps its own vertices, so edges stay sharp. (points, triangles, face)."""
    P, T, G = [], [], []; off = 0
    for g, q in enumerate(polygons):
        tri = np.stack([np.tile(q.mean(0), (len(q), 1)), q, np.roll(q, -1, 0)], 1)
        for _ in range(times):
            a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]; ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
            tri = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
        v, i = np.unique(np.round(tri.reshape(-1, 3), 5), axis=0, return_inverse=True)
        P.append(v); T.append(i.reshape(-1, 3) + off); G.append(np.full(len(v), g)); off += len(v)
    return np.concatenate(P), np.concatenate(T), np.concatenate(G)


def seracs(p, masks, nf, counts, seed=SEED):
    """Separate blocks that a single sheet cannot hold: towers with undercut sides, toppled slabs and rubble.

    ``p`` and ``masks`` come from ``build_glacier``. Returns dicts with the grid sample a block stands on and a fine and
    a coarse closed shell; small rubble has no coarse one.
    """
    seed = seed + 800; rng = np.random.Generator(np.random.PCG64(seed)); out = []
    if not sum(counts):
        return out
    n = _normal(p); l = TERMINUS_Z - p[..., 2]
    proud = ((p - np.stack([blur(p[..., k], 9) for k in range(3)], -1)) * n).sum(-1)       # above or below the surroundings
    row = np.arange(p.shape[0])[:, None]
    ice = (masks[..., 3] > 80) & (row > nf + 2) & (np.abs(np.linspace(-1, 1, p.shape[1]))[None] < .86) & (p[..., 1] > 20)
    patch = perlin(p[..., 0] / 55, p[..., 2] / 40, seed + 1)
    flat = _normal(np.stack([blur(p[..., k], 3) for k in range(3)], -1))[..., 1]
    brink = np.exp(-np.maximum(l, 0) / 70)
    for count, tower in zip(counts, (True, False)):
        if tower:
            w = ice * smoothstep(-1.5, 1.5, proud) * smoothstep(-.35, .3, patch) * (row > nf + 4) * (flat > .55) * brink ** 2
        else:
            w = ice * (.08 + smoothstep(0, -3, proud)) * smoothstep(-.4, .4, -patch) * (row < nf + 230) * (flat > .6) * (.25 + brink)
        w = (w * np.linalg.norm(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1)), axis=-1)).astype(np.float64).ravel()   # per square metre
        taken = []
        for at in rng.choice(len(w), count * 4, replace=False, p=w / w.sum()):
            i, j = divmod(int(at), p.shape[1]); base = p[i, j].astype(np.float64)
            if tower:
                half = 1.5 + 3.3 * rng.random() ** 1.6; size = np.array([half, half * rng.uniform(1.5, 3.2), half * rng.uniform(.45, 1.0)])
            else:
                half = min(.55 * (1 - rng.random()) ** (-1 / 1.7), 3.2); size = half * np.array([1, rng.uniform(.5, .9), rng.uniform(.5, 1)])
            if any((base[0] - x) ** 2 + (base[2] - z) ** 2 < (.8 * (half + r)) ** 2 for x, z, r in taken):
                continue
            taken.append((base[0], base[2], half))
            toppled = tower and rng.random() < .25
            yaw = rng.normal() * .45 + (np.pi / 2) * rng.integers(4); tip = rng.normal() * .10 + (rng.uniform(.7, 1.3) if toppled else 0) if tower else rng.uniform(0, 1.2)
            ca, sa, cb, sb = np.cos(yaw), np.sin(yaw), np.cos(tip), np.sin(tip)
            turn = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]]) @ np.array([[1, 0, 0], [0, cb, -sb], [0, sb, cb]])
            polygons = _block(rng, size, int(rng.integers(1, 3)), 8 if tower else 4)
            # deep enough to stand in the ice, whatever the slope
            lift = size[1] * rng.uniform(-.55, .05) if tower and not toppled else half * (rng.uniform(-.7, -.1) if tower else rng.uniform(-.3, .2))
            new = rng.random(len(polygons)) < (.35 if tower else .2); snowy = rng.random() < .45 and not toppled
            shells = []
            for times in ((3 if half > 4.4 else 2 if half > 2 else 1) if tower else (1 if half > 1.5 else 0), 0 if tower else None):
                if times is None:
                    shells.append(None); continue
                v, tri, face = _faces(polygons, times)
                v = v @ turn.T + base + [0, lift, 0]
                if times:                                # same points on both sides of an edge move alike, so the shell stays closed
                    c = v - base - [0, lift, 0]; c /= np.linalg.norm(c, axis=1, keepdims=True) + 1e-9
                    d = .5 * half * shells3(v[None].astype(F), (half, 1.6 * half, half), seed + 2)[0][0] + .22 * half * shells3(v[None].astype(F), (.4 * half,) * 3, seed + 4)[0][0]
                    v = v + c * (d + .03 * half * noise3(v.astype(F), (.5 * half,) * 3, seed + 3))[:, None]
                v = v.astype(F); m = vertex_normals(v, tri)
                fresh = new[face].astype(F)
                snow = smoothstep(.72, .9, m[:, 1]) * snowy * .9
                sky = .52 + .46 * smoothstep(-.4, 1.0, (v[:, 1] - base[1]) / max(.5 * size[1], 1)) * (.8 + .2 * m[:, 1])
                mask = np.stack([snow, sky, smoothstep(7, 1, v[:, 1]), .38 + .42 * fresh], 1)
                shells.append((v, m, (np.clip(mask, 0, 1) * 255 + .5).astype(np.uint8), tri))
            if any(s and np.linalg.norm(np.cross(s[0][s[3][:, 1]] - s[0][s[3][:, 0]], s[0][s[3][:, 2]] - s[0][s[3][:, 0]]), axis=1).min() < 1e-4 for s in shells):
                taken.pop(); continue                    # a sliver of a face: take the next spot
            out.append({"sample": (i, j), "fine": shells[0], "coarse": shells[1]})
            if len(taken) == count:
                break
    return out


def add_blocks(meshes, blocks, tile, rows, tile_metres):
    """Append blocks to the meshes of one level, each to the tile of the sample it stands on; ``rows`` grid rows run back to front.

    Returns the outermost points of the blocks per tile, for measuring levels that lack them.
    """
    names = {m.name.split("/")[1]: m for m in meshes}; by = {}
    for b, shell in blocks:
        i, j = b["sample"]; by.setdefault((j // tile, (rows - i) // tile), []).append(shell)
    for (ix, iz), shells in sorted(by.items()):
        m = names[f"tile_{ix:02d}_{iz:02d}"]; off = len(m.positions) + np.cumsum([0] + [len(s[0]) for s in shells])
        m.positions = np.concatenate([m.positions] + [s[0] for s in shells]); m.normals = np.concatenate([m.normals] + [s[1] for s in shells])
        m.uvs = np.concatenate([m.uvs] + [(s[0][:, [0, 2]] / F(tile_metres)).astype(F) for s in shells])
        m.colors = np.concatenate([m.colors] + [s[2] for s in shells])
        m.indices = np.concatenate([m.indices] + [s[3] + o for s, o in zip(shells, off)]).astype(np.uint32)
    ends = lambda v: v[np.concatenate([v.argmin(0), v.argmax(0)])]
    return {f"tile_{k[0]:02d}_{k[1]:02d}": np.concatenate([ends(s[0]) for s in v]) for k, v in by.items()}
