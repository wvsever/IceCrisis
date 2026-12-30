"""Tidewater glacier (AF-GLACIER-001): calving front, crevasses, seracs, tongue.

One parametric sheet runs from below the waterline up the calving face, over
the crest and up-fjord, so the front and the surface cannot separate and the
terrain LOD machinery applies unchanged.
"""
import numpy as np
from .fields import F, smoothstep, perlin, fbm, blur, grad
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
    d1, w1 = _joint(p1, sp1, seed, 11, (3.0, 10.5), u)
    i1 = np.floor(p1 + .5)
    w1 = w1 * np.where(i1 % 2 == 0, 1, smoothstep(330, 170, l)) * smoothstep(1500, 700, l)
    d2, w2 = _joint(p2, sp2, seed, 12, (2.5, 8.5), l)
    w2 = w2 * smoothstep(210, 60, l + 60 * perlin(u / 130, l / 130, seed + 13))
    # block identity, tilt and collapse: seracs
    bi, bj = np.floor(p1), np.floor(p2)
    r1, r2, r3, r4 = (_rand(bi, bj, seed, q) for q in (21, 22, 23, 24))
    chaos = np.exp(-l / 105) * (1 - .3 * np.abs(s)) + .10 * smoothstep(900, 300, l)
    fu, fl = p2 - bj - .5, p1 - bi - .5
    block = (r1 - .55) * 15 - 13 * (r4 > .86) + (r2 - .5) * 22 * fu + (r3 - .5) * 20 * fl
    block = block - 5.5 * (np.abs(fu * 2) ** 3 + np.abs(fl * 2) ** 3)
    y = y + block * chaos * detail
    def cleft(d, w, depth):
        t = np.clip(1 - d / np.maximum(w * .5 + .8, .1), 0, 1) ** F(.55)
        return t * depth * smoothstep(.8, 3.0, w)
    dep1 = 17 + 21 * _rand(i1, np.zeros_like(i1), seed, 31)
    c = np.maximum(cleft(d1, w1, dep1), cleft(d2, w2, 14 + 17 * r2)) * detail
    y = y - c
    y = y + (1.3 * perlin(u / 9, l / 9, seed + 14) + 2.0 * perlin(u / 21, l / 21, seed + 15)) * detail * (.35 + chaos)
    # medial moraines: debris bands carried from the confluences up-glacier
    mor = np.zeros_like(u)
    for c0, wd, amp in ((-.24, 24, 1.0), (.36, 15, .9)):
        path = c0 * (1 - .25 * l / 4000) + .035 * perlin(l / 900, np.full_like(l, c0 + 2), seed + 16)
        off = (s - path) * .5 * (ext[0] + ext[1])[:, None].astype(F)
        width = wd * (1 + .5 * perlin(u / 60, l / 45, seed + 17)) + l * .004
        mor = np.maximum(mor, amp * smoothstep(1.25, .55, np.abs(off) / width))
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
    fw, fh = 19.0, 30.0
    pu = fu0 / fw + .35 * perlin(fu0 / 40, fy / 40, seed + 43); pv = fy / fh + .3 * perlin(fu0 / 30, fy / 50, seed + 44)
    best = np.full(fy.shape, 1e9, F); setb = np.zeros_like(best); sec = best.copy()
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ci, cj = np.floor(pu) + di, np.floor(pv) + dj
            ju, jv = _rand(ci, cj, seed, 51), _rand(ci, cj, seed, 52)
            du, dv = pu - ci - ju, pv - cj - jv
            dd = du * du + dv * dv
            plane = 11 * _rand(ci, cj, seed, 53) + (_rand(ci, cj, seed, 54) - .5) * 15 * du + (_rand(ci, cj, seed, 55) - .35) * 11 * dv
            sec = np.where(dd < best, best, np.minimum(sec, dd))
            setb = np.where(dd < best, plane, setb); best = np.minimum(best, dd)
    face_c = c[0][None] * smoothstep(-6, 18, fy)            # clefts cut through the face
    ycr = (fy - 3) / 1.0
    undercut = 7.5 * np.exp(-((fy - .5) / 3.6) ** 2) * (.45 + .75 * smoothstep(-.4, .5, perlin(fu0 / 38, c0[None] + .2, seed + 45)))
    layer = 1.1 * perlin(fu0 / 160, (fy + .03 * fu0) / 3.4, seed + 46) + .8 * perlin(fu0 / 7, fy / 9, seed + 47)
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
    snow = snow * (.72 + .28 * smoothstep(-.3, .3, pad(perlin(u / 60, l / 60, seed + 60), fy * 0)))
    rough = blur(yall, 3 if rows > 200 else 1) - yall
    ao = 1 - .75 * smoothstep(1, 26, cl) - .28 * smoothstep(0, 7, rough) * pad(np.ones_like(y), fy * 0)
    ao = ao * (1 - .35 * pad(y * 0, smoothstep(.12, 0, np.sqrt(sec) - np.sqrt(best))))
    ao = ao * (1 - .55 * np.maximum(morf, .7 * pad(lateral, fy * 0)))
    wet = smoothstep(7, 1, yall)
    thick = np.clip((yall + 60) / 100, .15, 1) * (1 - .55 * np.maximum(morf, .7 * pad(lateral, fy * 0)))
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
