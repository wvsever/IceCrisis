"""Tidewater glacier (AF-GLACIER-001): calving front, crevasses, seracs, tongue.

One parametric sheet runs from below the waterline up the calving face, over
the crest and up-fjord, so the front and the surface cannot separate and the
terrain LOD machinery applies unchanged.
"""
import numpy as np
from .fields import F, smoothstep, perlin, fbm, facets, blur, grad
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


def build_glacier(terrain, profile, seed=SEED):
    """Return ``(positions, masks, info)`` for the parametric sheet."""
    rows, cols = profile.glacier
    seed = seed + 700
    nf = rows // 6                                        # face rows
    fine = (rows - nf) * 5 // 8
    step0 = 2.2 * 384 / rows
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
    u = np.where(a[None] < 0, a[None] * ext[0][:, None], a[None] * ext[1][:, None])   # metres from axis
    s = np.broadcast_to(a[None], u.shape).astype(F)
    u = u.astype(F); l = np.broadcast_to(l1[:, None], u.shape).astype(F)

    # -- upper surface -------------------------------------------------------
    coarse = np.broadcast_to(rowstep[:, None], u.shape).astype(F)
    detail = smoothstep(16, 4, coarse) if rows > 200 else np.full_like(u, .5)
    y = surface_height(l).astype(F)
    y = y + 11 * perlin(u / 210, l / 160, seed + 1) * smoothstep(0, 60, l) + 14 * perlin(u / 520, l / 700, seed + 2)
    y = y - 20 * np.abs(s) ** 3
    front_var = 11 * perlin(u / 240, np.full_like(u, .3), seed + 3) + 5 * perlin(u / 75, np.full_like(u, .8), seed + 4)
    y = y + front_var * np.exp(-l / 120)
    # flow-banded swells (ogives) higher up
    y = y + 4.5 * np.sin(l / 46 + 2.6 * s * s + perlin(u / 300, l / 500, seed + 5)) * smoothstep(500, 1100, l) * np.exp(-s * s * 2)

    wa = 13 * perlin(u / 95, l / 95, seed + 6) + 5 * perlin(u / 36, l / 36, seed + 7)
    wb = 12 * perlin(u / 90, l / 120, seed + 8) + 4 * perlin(u / 33, l / 33, seed + 9)
    splay = 190 * np.abs(s) ** 2.2                         # crevasses sweep up-glacier at the margins
    big = 1 + 2.2 * smoothstep(200, 1500, l)
    sp1, sp2 = 27.0, 31.0
    p1 = (l - splay + wa + 40) / sp1; p2 = (u * (1 + .0003 * l) + wb + .35 * s * l) / sp2
    # up-glacier the spacing grows: keep every second / fourth fracture only
    # Fractures open at uneven intervals and rows do not line up, so no two seracs share a size.
    p1, size1 = _uneven(p1, seed + 90)
    p2, size2 = _uneven(p2 + 7.3 * _rand(np.floor(p1), np.zeros_like(p1), seed, 91), seed + 92)
    d1, w1 = _joint(p1, sp1 * size1, seed, 11, (1.5, 10.5), u)
    i1 = np.floor(p1 + .5)
    w1 = w1 * np.where(i1 % 2 == 0, 1, smoothstep(330, 170, l)) * smoothstep(1500, 700, l)
    d2, w2 = _joint(p2, sp2 * size2, seed, 12, (1.0, 9.0), l)
    w2 = w2 * smoothstep(210, 60, l + 60 * perlin(u / 130, l / 130, seed + 13))
    # block identity, tilt and collapse: seracs
    bi, bj = np.floor(p1), np.floor(p2)
    r1, r2, r3, r4 = (_rand(bi, bj, seed, q) for q in (21, 22, 23, 24))
    chaos = np.exp(-l / 105) * (1 - .3 * np.abs(s)) + .10 * smoothstep(900, 300, l)
    fu, fl = p2 - bj - .5, p1 - bi - .5
    r5, r6 = _rand(bi, bj, seed, 25), _rand(bi, bj, seed, 26)
    fallen = smoothstep(.74, .78, r4)                      # collapsed blocks: lower, steeply tipped
    block = (r1 - .55) * 17 - (8 + 14 * r5) * fallen
    block = block + (r2 - .5) * (26 + 30 * fallen) * fu * np.minimum(size2, 1.3) + (r3 - .5) * (24 + 30 * fallen) * fl * np.minimum(size1, 1.3)
    # some tops are blades and pyramids left between two fractures
    cut = fu * (r6 - .5) + fl * (r5 - .5)
    block = block - 26 * np.abs(cut + .12 * (r1 - .5)) * smoothstep(.35, .6, r6)
    o_, t_, gap = facets(u / 10.5, l / 10.5, seed + 93)     # chipped edges and secondary breaks
    block = block + 2.4 * o_ + 5 * t_ - 1.5 * smoothstep(.12, 0, gap)
    y = y + block * chaos * detail
    def cleft(d, w, depth):
        t = np.clip(1 - d / np.maximum(w * .5 + .8, .1), 0, 1) ** F(.42)
        return t * depth * smoothstep(.8, 3.0, w)
    dep1 = 17 + 21 * _rand(i1, np.zeros_like(i1), seed, 31)
    c = np.maximum(cleft(d1, w1, dep1), cleft(d2, w2, 14 + 17 * r2)) * detail
    y = y - c
    y = y + (.7 * perlin(u / 9, l / 9, seed + 14) + 1.6 * perlin(u / 21, l / 21, seed + 15)) * detail * (.35 + chaos)
    # towers lean sideways about the floor of the fractures around them
    lean_x = (_rand(bi, bj, seed, 27) - .5) * (.34 + .3 * fallen) * np.maximum(24 - c, 0) * chaos * detail
    # medial moraines: debris bands carried from the confluences up-glacier
    mor = np.zeros_like(u)
    for c0, wd, amp in ((-.24, 24, 1.0), (.36, 15, .9)):
        path = c0 * (1 - .25 * l / 4000) + .035 * perlin(l / 900, np.full_like(l, c0 + 2), seed + 16)
        off = (s - path) * .5 * (ext[0] + ext[1])[:, None].astype(F)
        width = wd * (1 + .5 * perlin(u / 60, l / 45, seed + 17)) + l * .004
        # debris melts out as separate ribbons along the flow, densest in the middle, with fraying ends
        ribbon = perlin(off / 11 + 1.2 * perlin(l / 70, u / 70, seed + 63), l / 260, seed + 64) + .6 * perlin(off / 6.3, l / 120, seed + 65)
        reach = np.abs(off) / width
        core = smoothstep(2.3, .2, reach + .55 * perlin(u / 17, l / 23, seed + 62) + .5 * perlin(u / 41, l / 90, seed + 66))
        mor = np.maximum(mor, amp * smoothstep(.18, .72, core * (1 + .9 * ribbon)))
    edge = np.minimum(1 - np.abs(s), 1) * .5 * (ext[0] + ext[1])[:, None].astype(F)
    lateral = smoothstep(95, 45, edge + 22 * perlin(u / 50, l / 70, seed + 18))
    y = y + 3.2 * mor * smoothstep(20, 200, l)
    # margins dive below the rock so no gap can open
    y = np.maximum(y - 9 * smoothstep(85, 30, edge), 34 + 5 * perlin(u / 14, l / 14, seed + 19))
    dive = smoothstep(26, 0, edge)
    gx = centreline(z)[:, None] + u
    ground = np.min([terrain.height_at(gx, np.broadcast_to(np.maximum(z + o, Z0)[:, None], u.shape)) for o in (-60, 0, 60)], axis=0)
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
    v = np.linspace(0, 1, nf + 1)[:-1, None].astype(F) ** F(.95)
    fy = FACE_BOTTOM + (crest[None] - FACE_BOTTOM) * v
    fu0 = np.broadcast_to(u0[None], fy.shape)
    # planar fracture facets: nearest of jittered slab centres
    fw, fh = 23.0, 37.0
    pu = fu0 / fw + .35 * perlin(fu0 / 40, fy / 40, seed + 43); pv = fy / fh + .3 * perlin(fu0 / 30, fy / 50, seed + 44)
    best = np.full(fy.shape, 1e9, F); setb = np.zeros_like(best); setb_id = np.zeros_like(best); sec = best.copy()
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ci, cj = np.floor(pu) + di, np.floor(pv) + dj
            ju, jv = _rand(ci, cj, seed, 51), _rand(ci, cj, seed, 52)
            du, dv = pu - ci - ju, pv - cj - jv
            dd = du * du + dv * dv
            plane = 11 * _rand(ci, cj, seed, 53) + (_rand(ci, cj, seed, 54) - .5) * 15 * du + (_rand(ci, cj, seed, 55) - .35) * 11 * dv
            sec = np.where(dd < best, best, np.minimum(sec, dd))
            setb_id = np.where(dd < best, _rand(ci, cj, seed, 57), setb_id)
            setb = np.where(dd < best, plane, setb); best = np.minimum(best, dd)
    face_c = c[0][None] * smoothstep(-6, 18, fy)            # clefts cut through the face
    ycr = (fy - 3) / 1.0
    undercut = 7.5 * np.exp(-((fy - .5) / 3.6) ** 2) * (.45 + .75 * smoothstep(-.4, .5, perlin(fu0 / 38, c0[None] + .2, seed + 45)))
    layer = 1.1 * perlin(fu0 / 160, (fy + .03 * fu0) / 3.4, seed + 46) + .8 * perlin(fu0 / 7, fy / 9, seed + 47)
    # melt runs and calving leave vertical flutes: sharp ribs, wandering slightly, stronger on some slabs than others
    wander = fu0 + 3.5 * perlin(fu0 / 30, fy / 26, seed + 49)
    flute = 4.2 * np.abs(perlin(wander / 8.5, fy / 150, seed + 50)) + 2.2 * np.abs(perlin(wander / 4.3, fy / 90, seed + 51))
    o2, t2, g2 = facets(fu0 / 8.0, fy / 13.0, seed + 94)
    layer = layer - flute * (.35 + .9 * perlin(fu0 / 70, fy / 45, seed + 52).clip(0, 1)) + 1.6 * o2 + 3.4 * t2 + 1.2 * smoothstep(.1, 0, g2)
    lean = .10 * np.maximum(ycr, 0) + .004 * np.maximum(ycr, 0) ** 2
    back = lean + setb * smoothstep(-30, -2, fy) + undercut + layer + .55 * face_c
    top_back = (lean[-1] + setb[-1] + layer[-1] + .55 * face_c[-1])
    fz = TERMINUS_Z + line[None] - back

    decay = np.exp(-l / 38)
    zt = TERMINUS_Z - l + line[None] * smoothstep(900, 0, l) - top_back[None] * decay
    # rows must stay ordered: never let the crest offset fold the sheet
    zt = np.minimum.accumulate(np.maximum(zt, F(Z0)), axis=0)
    zall = np.concatenate([fz, zt]).astype(F)
    zall[-1] = F(Z0)
    # strictly monotone near the domain edge
    uall = np.concatenate([fu0, u]); yall = np.concatenate([fy, y]).astype(F)
    jx = 1.0 * perlin(uall / 11, yall / 11, seed + 48) * np.concatenate([smoothstep(-20, 5, fy), detail * chaos])
    jx = jx + np.concatenate([lean_x[0][None] * v * v, lean_x])
    axis = centreline(np.concatenate([np.full(nf, TERMINUS_Z), z]))[:, None].astype(F)
    p = np.stack([axis + uall + jx, yall, zall], -1).astype(F)

    # -- masks -----------------------------------------------------------------
    e1 = np.gradient(p, axis=0); e2 = np.gradient(p, axis=1)
    nrm = np.cross(e2, e1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True) + 1e-9
    up = np.abs(nrm[..., 1])
    pad = lambda f, fill: np.concatenate([fill, f]).astype(F)
    cl = pad(c, face_c); morf = pad(mor, np.broadcast_to(mor[0][None], fy.shape) * smoothstep(5, 60, fy) * .55)
    snow = smoothstep(.52, .82, up) * (1 - smoothstep(2, 9, cl)) * pad(np.ones_like(y), np.zeros_like(fy))
    snow = snow * (1 - np.maximum(morf, pad(lateral, fy * 0)))
    # a tower that broke recently has shed its snow
    snow = snow * pad(1 - .85 * smoothstep(.45, .6, r3) * smoothstep(.25, .6, chaos), fy * 0)
    snow = snow * (.72 + .28 * smoothstep(-.3, .3, pad(perlin(u / 60, l / 60, seed + 60), fy * 0)))
    rough = blur(yall, 3 if rows > 200 else 1) - yall
    ao = 1 - .75 * smoothstep(1, 26, cl) - .28 * smoothstep(0, 7, rough) * pad(np.ones_like(y), fy * 0)
    ao = ao * (1 - .35 * pad(y * 0, smoothstep(.12, 0, np.sqrt(sec) - np.sqrt(best))))
    ao = ao * (1 - .55 * np.maximum(morf, .7 * pad(lateral, fy * 0)))
    wet = smoothstep(7, 1, yall)
    # Light path in ice rather than plain depth: short in weathered crust, long in fresh breaks and deep fractures.
    fresh = smoothstep(.76, .84, setb_id) * smoothstep(-.35, .25, perlin(fu0 / 46, fy / 30, seed + 61))
    thick = pad(.40 + .06 * r1, .40 + .42 * fresh + .12 * smoothstep(9, 2, fy)) + .5 * smoothstep(7, 24, cl)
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
    w = 1 + 2.5 * smoothstep(250, 1600, l) + 3 * smoothstep(1600, 4000, l)
    return np.where(p[..., 1] < -6, 4, w).astype(F)
