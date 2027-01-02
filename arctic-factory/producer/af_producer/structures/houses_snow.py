"""Snow on and round the houses: drawing tools, the sheet on a roof, drifts and trodden paths.

The wind has one direction for a whole house. It strips the ridge on its own side, hangs a lip over the other, digs a
moat along the walls it meets and fills the shelter behind them.
"""
from dataclasses import replace
import numpy as np
from ..mesh import unit

SNOW, FLOWN = "snow", (.93, .95, .98)
RIM = .2                            # a drift dives this far below the ground before its skirt begins


def noise(k, key, x, y):
    """Smooth value noise in 0..1 with a period of about one unit."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); i0, j0 = i.min(), j.min()
    g = np.array([[k.rand(f"{key}/{p}/{q}") for q in range(j0, j.max() + 2)] for p in range(i0, i.max() + 2)])
    i, j = i - i0, j - j0
    return (g[i, j] * (1 - a) + g[i + 1, j] * a) * (1 - b) + (g[i, j + 1] * (1 - a) + g[i + 1, j + 1] * a) * b


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sheet(k, p, surface=SNOW, tint=FLOWN, wear=.1, keep=None):
    """Smooth grid (rows, columns, 3), outside as in Kit.grid; faces whose corners are all outside `keep` are left out."""
    R, C = p.shape[:2]; i = np.arange(R * C).reshape(R, C)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    if keep is not None:
        q = q[keep.reshape(-1)[q].any(1)]
    v = p.reshape(-1, 3)
    if not len(q):
        return
    fn = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]]); n = np.zeros_like(v)
    for c in range(4):
        np.add.at(n, q[:, c], fn)
    k.add(v, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), unit(n + [0, 1e-9, 0]), v[:, [0, 2]], surface, tint, wear)


def cut(k, top, base, g, keep=None, round_=.8):
    """The part of a grid where g > 0, cut along the true line g = 0, with a wall from there down to `base`.

    A sheet that merely dips below its bed ends in the steps of its grid; this one ends in a smooth line and shows its
    thickness. `top` and `base` are (rows, columns, 3); `round_` bends the light over the rim.
    """
    R, C = g.shape; i = np.arange(R * C).reshape(R, C); v, w, e = top.reshape(-1, 3), base.reshape(-1, 3), np.asarray(g, float).reshape(-1)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    if keep is not None:
        q = q[keep.reshape(-1)[q].any(1)]
    q = q[(e[q] > 0).any(1)]
    if not len(q):
        return
    fn = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]]); n = np.zeros_like(v)
    for c in range(4):
        np.add.at(n, q[:, c], fn)
    n = unit(n + [0, 1e-9, 0]); tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); inside = (e[tri] > 0).sum(1)
    out = [tuple(t) for t in tri[inside == 3]]; at, ends, rims = {}, [], []
    def cross(a, b):
        a, b = (a, b) if a < b else (b, a)
        if (a, b) not in at:
            at[a, b] = len(ends); ends.append((a, b, float(np.clip(e[a] / (e[a] - e[b]), .02, .98))))
        return len(v) + at[a, b]
    for t in tri[(inside > 0) & (inside < 3)].tolist():
        poly, on = [], []
        for a, b in zip(t, t[1:] + t[:1]):
            if e[a] > 0:
                poly.append(a)
            if (e[a] > 0) != (e[b] > 0):
                poly.append(cross(a, b)); on.append((poly[-1], e[a] > 0))
        out += [(poly[0], poly[j], poly[j + 1]) for j in range(1, len(poly) - 1)]
        rims.append((on[0][0], on[1][0]) if on[0][1] else (on[1][0], on[0][0]))
    if ends:
        a, b, f = (np.array(x) for x in zip(*ends)); f = f[:, None]; m = len(v)
        t, u, nn = v[a] + (v[b] - v[a]) * f, w[a] + (w[b] - w[a]) * f, n[a] + (n[b] - n[a]) * f
        r = np.array(rims) - m; side = np.zeros_like(t); face = np.cross(u[r[:, 0]] - t[r[:, 0]], u[r[:, 1]] - t[r[:, 0]]) + np.cross(u[r[:, 1]] - t[r[:, 0]], t[r[:, 1]] - t[r[:, 0]])
        for c in range(2):
            np.add.at(side, r[:, c], face)
        side = unit(side); c = len(t); wall = np.concatenate([np.stack([r[:, 0], r[:, 0] + c, r[:, 1] + c], 1), np.stack([r[:, 0], r[:, 1] + c, r[:, 1]], 1)])
        p = np.concatenate([t, u]); k.add(p, wall, unit(np.concatenate([side + nn * round_ * .5, side])), p[:, [0, 2]], SNOW, FLOWN, .1)
        v, n = np.concatenate([v, t]), np.concatenate([n, unit(nn + side * round_)])
    k.add(v, np.array(out), n, v[:, [0, 2]], SNOW, FLOWN, .1)


def pillow(k, centre, size, thick, key="p"):
    """Rounded snow on a level top. `centre` is the middle of that top, `size` is (x, z)."""
    if k.detail == 2 or (k.detail == 1 and min(size) < .5):
        return
    def axis(half):
        e = ([0, .12, .35, .7] if half > .1 and min(size) > .1 else [0, .3]) if k.detail == 0 else [0, .5]
        r = min(half * .8, thick * 1.6); m = max(1, int(half * 2 / (.3 if k.detail == 0 and min(size) > .1 else .5 if k.detail == 0 else 2)))
        inner = np.linspace(-half + r, half - r, m + 1)
        return np.concatenate([[-half + r * x for x in e], inner, [half - r * x for x in e[::-1]]]), r
    (x, rx), (z, rz) = axis(size[0] / 2), axis(size[1] / 2)
    X, Z = np.meshgrid(x, z[::-1]); f = lambda half, v, r: np.sqrt(np.clip(1 - (1 - np.clip((half - np.abs(v)) / r, 0, 1)) ** 2, 0, 1))
    h = thick * f(size[0] / 2, X, rx) * f(size[1] / 2, Z, rz) * (.75 + .5 * noise(k, key, (X + centre[0]) / .5, (Z + centre[2]) / .5))
    sheet(k, np.stack([X + centre[0], centre[1] + h - .004, Z + centre[2]], -1))


# ---- the roof ----------------------------------------------------------------------------------------------------------
def roof_snow(k, b):
    """One sheet over both slopes. Where the wind or a slide has cleared the roof it dips below the roofing.

    Along the eaves the snow creeps out into a sagging lip, of which pieces have broken off; `b.slides` are whole
    sections (side, z0, z1, distance of the crown from the ridge) that have come down.
    """
    T, *covers = b.snow
    if T <= 0:
        return
    if b.form == "hip" and b.ends:                                 # as the roof itself is drawn; wind and sun treat the ends like the slope with less snow
        roof_snow(k, replace(b, ends=""))
        for yaw, s in ((270, 1), (90, -1)):
            with k.at((0, 0, s * (b.l - b.w) / 2), yaw):
                roof_snow(k, replace(b, ends="", l=b.w, sides=(1,), snow=(T, min(covers), min(covers)), melt=(), slides=(), floor=b.floor))
        return
    d, L, a, ov, lap = k.detail, b.run + .03, np.radians(b.pitch), .07, .05
    za = -b.l / 2 - (b.gable + .06 if "F" in b.ends else -.05); zb = b.l / 2 + (b.gable + .06 if "B" in b.ends else -.05)
    if b.form == "hip":
        za, zb = -b.l / 2 - b.over - .03, b.l / 2 + b.over + .03
    fine = min(max((L * len(b.sides) * (zb - za) / 6200) ** .5, .1), .2)
    step = (fine, .75, 99)[d]; ring = ([0, .02, .06, .13], [0, .05, .18], [0])[d]
    def axis(lo, hi, parts=1):
        m = max(parts, 2 * int(round((hi - lo - 2 * ring[-1]) / step / 2)))              # even: one row lies on the ridge
        return np.concatenate([[lo + r for r in ring[:-1]], np.linspace(lo + ring[-1], hi - ring[-1], m + 1), [hi - r for r in ring[-2::-1]]])
    patchy = min(covers) < .7 or b.slides
    S = axis(-L - ov, L + ov, 10 if patchy else 6); Z = axis(za - ov, zb + ov, 7 if patchy else 3)
    if len(b.sides) == 1:
        S = S[S * b.sides[0] > -.3]
    s, z = np.meshgrid(S, Z, indexing="ij"); A = np.abs(s); side = np.where(s < 0, -1, 1)
    big = min(1.0, L / 2.2)                                          # a small canopy has small features
    key = f"snow/{b.w}/{b.l}/{b.floor}"; n = lambda salt, x, y: noise(k, key + salt, x + 50, y + 50)
    n1, n2, n3 = n("a", s / 1.9, z / 2.3), n("b", s / .8, z / .9), n("c", s / .33, z / .42) if d == 0 else .5
    torn = (n("e", s / 1.3, z / .36) - .5) * .5 + (n3 - .5) * .35 if d == 0 else 0      # edges are combed out down the slope
    want = np.where(s > 0, *covers); want = want + (max(covers) - want) * (1 - smooth(0, .8, A)) * .6
    # bare places run down the slope and hang on to the ridge or the eaves; the middle of a slope keeps its snow longest
    g = want * 1.9 - .95 + (n("g", s / 3.4 + side * 5, z / 1.5) - .5) * 1.3 + (n2 - .5) * .3 + torn * .55 + (.75 * np.sin(np.pi * np.clip(A / L, 0, 1)) - .3 if big == 1 else 0)
    windward = np.sign(covers[1] - covers[0])                       # the slope with less snow faces the wind
    if windward and len(b.sides) == 2 and big == 1:
        strip = 2.3 * n("r", z * 0, z / 1.7) - .95                  # width of the bare strip under the ridge
        g = np.where(side == windward, np.minimum(g, (A - strip) * 1.6 + (n2 - .5) * .8 + torn * 1.3), g)
    for x, zz, r in b.melt:                                         # a hollow round the chimney, and the wet track below it
        c = s * np.cos(a) - x; low = np.maximum(0, c * np.sign(x or 1)); w = np.hypot(np.minimum(c * np.sign(x or 1), 0), z - zz)
        g = np.minimum(g, (np.where(low > 0, np.hypot(np.maximum(0, low - r), (z - zz) * (1 + .1 * low)), w) / r - 1) * 1.2 + (n2 - .5) * .5 + torn * .4)
    if b.form == "gambrel":                                        # little holds on the steep part
        g = g - 1.25 * smooth(b.knee - .1, b.knee + .5, A)
    slab = np.full(s.shape, .07)                                     # height of the broken edge; where the wind wore the snow away it thins out
    for which, z0, z1, crown in b.slides:                            # a scar with an arched crown, wavering flanks, wider below
        u = (z - (z0 + z1) / 2) / (z1 - z0) * 2; low = np.maximum(A - crown, 0)
        left, right = ((n(c, A / 1.25, z * 0 + 7) - .5) * .9 for c in "ij"); rough = (n2 - .5) * .3 + torn * .5
        ins = np.minimum(np.minimum(z - z0 + left + .24 * low, z1 - z + right + .13 * low), (A - crown) * .9 - .42 * u * u - (n("k", z * 0, z / .8) - .5) * .7 - (n("h", z * 0, z / .4) - .5) * .4) + rough
        near = (side == which) & (g > -ins * 3); g = np.where(side == which, np.minimum(g, -ins * 3), g); slab = np.where(near, .55 * smooth(-.05, .5, A - crown + .4), slab)
    # the lip: how far the snow stands over the roofing at the eaves and at the verges
    chip = lambda q, salt, size: np.vectorize(lambda j, o: k.rand((key, salt, int(j), int(o))))(np.floor(q / size + .35 * np.sin(q * 2.1)).astype(int), side)
    c1 = chip(z, "chip", .95 * big)
    broken = c1 < .34; lip = np.where(broken, -.04 - .30 * c1 / .34, .03 + .2 * n("l", side * 3.0, z / 1.1)) * (.35 + .65 * big)
    if d == 0:
        lip = lip + (n("m", side * 5.0, z / .21) - .5) * .05
    hang = np.where(z < 0, b.lips[0], b.lips[1]); verge = hang + (n("v", s / .9, np.sign(z) * 9) - .55) * .22 * big + np.where(chip(s, "vc", .8) < .2, -.09, 0)
    A2 = A - smooth(L + ov - 1.0 * big, L + ov, A) * (ov - lip)
    ez = np.minimum(z - za + ov, zb + ov - z) + (9 if b.form == "hip" else 0); z2 = z + np.where(z < 0, 1, -1) * smooth(.8 * big, 0, ez) * (ov - verge)
    ea = L + ov - A; blunt = np.where(broken, .8, .42)
    round_ = lambda e, w, base: base + (1 - base) * np.sqrt(np.clip(1 - (1 - np.clip(e / w, 0, 1)) ** 2, 0, 1))
    full = np.minimum(round_(ea, .13, blunt), round_(ez, .16, .4)) if d < 2 else 1
    # slow creep makes the snow deep and lumpy towards the eaves; on the sheltered side a cornice grows along the ridge
    lumps = (.35 + .65 * smooth(0, 1.4, A)) * (.75 * (n1 - .5) + .6 * (n2 - .5)) + (n3 - .5) * .10; creep = .8 + .55 * smooth(.2, 1, A / L)
    if windward and big == 1:
        creep = creep + np.where(side == windward, -.25, .42 * np.exp(-((A - .22) / .3) ** 2))
        at = L * .55 + (n("t", z * 0, z / 1.6) - .5) * 1.1             # a tension crack across the deeper slope, open for part of its length
        gap = np.exp(-((A - at) / .085) ** 2) * smooth(.42, .6, n("u", z * 0, z / 1.9)) * (side != windward) if d == 0 else 0
        creep = creep * (1 - .75 * gap) + np.where(side != windward, .16 * smooth(-.1, .1, A - at), 0)
    h = T * (1 + lumps) * creep * full * (slab + (1 - slab) * np.tanh(3.5 * np.maximum(g, 0))); pull = (1 - smooth(0, .25, g)) * (ov + lap + .2)
    A2 = np.minimum(A2, L + ov + .2 - pull); z2 = np.clip(z2, za - ov - .2 + pull, zb + ov + .2 - pull)
    if d < 2:                                                        # underside of the overhang
        pad = lambda q: np.pad(q, 1, mode="edge")
        h, A2, z2, s, g, side = map(pad, (h, A2, z2, s, g, side)); rim = np.ones(h.shape, bool); rim[1:-1, 1:-1] = False
        A2[rim] = np.minimum(A2[rim], L - lap); z2[rim] = np.clip(z2[rim], za + lap, zb - lap); h[rim] = np.minimum(h[rim], -.03)
    top = b.thick + b.sod + (.026 if d == 0 else .01)
    lean = smooth(0, .45, A2) * a                                    # the ridge of the drift is round
    out = np.maximum(0, A2 - L); beyond = np.maximum(0, np.maximum(za - z2, z2 - zb))
    knee = b.knee if b.form == "gambrel" else 0; low = np.radians(b.low)
    def lay(h):
        if knee:
            turn = a + (low - a) * smooth(knee - .2, knee + .2, A2); q, e = np.minimum(A2, knee), np.maximum(A2 - knee, 0); tilt = smooth(0, .45, A2) * turn
            x = q * np.cos(a) + e * np.cos(low) + top * np.sin(turn) * smooth(0, .1, A2) + h * np.sin(tilt) - out * .25 * np.cos(low)
            y = b.ridge - q * np.sin(a) - e * np.sin(low) + top / np.cos(a) - top * (1 / np.cos(a) - np.cos(turn)) * smooth(0, .1,
                A2) + h * np.cos(tilt) * (1 + .25 * (1 - smooth(0, .4, A2))) - out * .45 - 1.2 * beyond ** 1.5
            return np.stack([x * side, y, z2], -1).transpose(1, 0, 2)[::-1]
        x = A2 * np.cos(a) + top * np.sin(a) * smooth(0, .1, A2) + h * np.sin(lean) - out * .25 * np.cos(a)
        y = b.ridge - A2 * np.sin(a) + top / np.cos(a) - top * (1 / np.cos(a) - np.cos(a)) * smooth(0, .1,
            A2) + h * np.cos(lean) * (1 + .25 * (1 - smooth(0, .4, A2))) - out * .45 - 1.2 * beyond ** 1.5        # the lip sags
        if b.form == "hip":                                         # the sheets of two slopes meet along the hip
            return np.stack([x * side, y, np.clip(z2 / (zb + ov), -1, 1) * ((b.l - b.w) / 2 + x)], -1).transpose(1, 0, 2)[::-1]
        return np.stack([x * side, y, z2], -1).transpose(1, 0, 2)[::-1]
    cut(k, lay(h), lay(np.minimum(h, -.035)), g.T[::-1])
    icicles(k, b, za, zb)


def icicles(k, b, za, zb):
    """Along the eaves of the slopes that heat from below melts, and few beside a slide."""
    if k.detail or not any(b.ice):
        return
    for cover, sd in zip(b.ice, (1, -1)):
        if cover and sd in b.sides:
            x, y = b.at(b.run + .02, -.03) if not b.gutter else (b.at(b.run, b.thick - .06)[0] + .14, b.at(b.run, b.thick - .06)[1])
            with k.mirror("x") if sd < 0 else k.at():
                k.icicles((x, y, za + .1), (x, y, zb - .1), .62 if b.l > 4 else .28, f"ice{b.floor}/{b.w}/{sd}", .085, cover)


# ---- the ground --------------------------------------------------------------------------------------------------------
def _segments(p, X, Z):
    """Distance from the points of a grid to a polyline of (x, z)."""
    out = np.full(X.shape, 1e9)
    for (x0, z0), (x1, z1) in zip(p, p[1:]):
        dx, dz = x1 - x0, z1 - z0; t = np.clip(((X - x0) * dx + (Z - z0) * dz) / max(dx * dx + dz * dz, 1e-9), 0, 1)
        out = np.minimum(out, np.hypot(X - x0 - t * dx, Z - z0 - t * dz))
    return out


def drifts(k, rects, wind, height=.6, reach=1.5, paths=(), heaps=(), key="drift", holes=None, height_limit=None):
    """Blown snow round a footprint of rectangles (x0, z0, x1, z1), as one height field that ends below the ground.

    `wind` is the direction (x, z) it comes from. `paths` are ([(x, z), ...], half width), shovelled down to trodden snow
    with broken lumps on either side; `holes` tells how far (x, z) lies outside what has to stay free, such as a sunken drive; `heaps` are ([(x, z), ...], radius, height) of snow that fell off a roof. From its
    rim a short ragged skirt runs on outwards and down, buried on level ground, for small dips. Where the ground falls
    away farther the rock fill under the house has to carry the drift.
    An optional height_limit(x, z) caps drift height after path carving for low openings.
    It may return infinity wherever no limit applies.
    Returns the height of the snow as a function of (x, z).
    """
    r = np.array(rects, float); far = reach * 1.35 + .3
    lo, hi = r[:, :2].min(0) - far, r[:, 2:].max(0) + far
    for p, w, *_ in heaps:
        lo, hi = np.minimum(lo, np.min(p, 0) - w - .4), np.maximum(hi, np.max(p, 0) + w + .4)
    for p, w in paths:
        lo, hi = np.minimum(lo, np.min(p, 0) - w - .45), np.maximum(hi, np.max(p, 0) + w + .45)
    step = (min(max((np.prod(hi - lo) / 7500) ** .5, .13), .25), .95, 2.4)[k.detail]; m = np.maximum(2, np.ceil((hi - lo) / step).astype(int))
    X, Z = np.meshgrid(np.linspace(lo[0], hi[0], m[0] + 1), np.linspace(hi[1], lo[1], m[1] + 1))
    sd = np.full(X.shape, 1e9); nx, nz = np.zeros(X.shape), np.zeros(X.shape)
    for x0, z0, x1, z1 in r:
        qx, qz = np.maximum(x0 - X, X - x1), np.maximum(z0 - Z, Z - z1); ox, oz = np.maximum(qx, 0), np.maximum(qz, 0)
        e = np.hypot(ox, oz) + np.minimum(np.maximum(qx, qz), 0); near = e < sd
        ox, oz = np.where(e < 0, qx > qz, ox), np.where(e < 0, qz >= qx, oz); s = np.maximum(np.hypot(ox, oz), 1e-6)
        sd = np.where(near, e, sd); nx = np.where(near, ox / s * np.sign(X - (x0 + x1) / 2), nx); nz = np.where(near, oz / s * np.sign(Z - (z0 + z1) / 2), nz)
    big, mid, wide = (noise(k, key + c, X / p + 50, Z / p + 50) for c, p in (("a", 2.4), ("b", .85), ("c", 3.1)))
    fine = noise(k, key + "d", X / .3 + 50, Z / .3 + 50) if k.detail == 0 else .5
    w = np.array(wind, float) / np.hypot(*wind); lee = smooth(.55, -.55, nx * w[0] + nz * w[1]); d = np.maximum(sd, 0)
    W = reach * (.4 + .75 * wide) * (.8 + .4 * lee); H = height * (.2 + 1.35 * big)
    fill = np.clip(1 - d / W, 0, 1) ** 1.8; moat = .22 + .75 * np.exp(-((d / W - .5) / .24) ** 2)
    h = H * (lee * fill + (1 - lee) * .75 * moat) + .10 * (mid - .5) * smooth(0, .3, d) + .025 * (fine - .5)
    h = h + ((mid - .5) * .34 + (fine - .5) * .16) * smooth(W * .45, W, d)      # a frayed rim
    h = h - .05 - .5 * smooth(W * .75, W * 1.2 + .25, d) - .6 * smooth(reach, reach * 1.35, d)
    edge = np.zeros(X.shape, bool); edge[[0, -1]] = True; edge[:, [0, -1]] = True
    for p, w, top in heaps:                                         # lumps of old roof snow, sharp where they broke
        q = _segments(p, X, Z); lump = .45 + .55 * mid + .5 * np.abs(fine - .5) * 2 * smooth(1, .5, q / w)
        h = np.maximum(h, top * np.clip(1 - (q / w) ** 2, -.8, 1) * lump)
    for p, w in paths:
        ends = [np.array(e, float) for e in p]; ends[0] = ends[0] * 1.6 - ends[1] * .6; e = ends[-1] - ends[-2]
        ends[-1] = ends[-1] + e / np.hypot(*e) * 2.5                   # carved on past its end, so that the ridges stay open there
        q = _segments(ends, X, Z) + (mid - .5) * .16; bed = _segments(p, X, Z) + (mid - .5) * .66
        near = 1 - (bed / (w + .6)) ** 2                                 # what the shovel left on bare rock, and nothing beyond that
        h = np.maximum(h, np.maximum(near, 0) * .13 * (1.7 * mid + .9 * fine - .55) - .03 - .6 * smooth(0, -.8, near))
        h = h + .17 * smooth(.45, .75, .6 * mid + .4 * fine) * np.exp(-((q - w - .3) / .2) ** 2) * smooth(-.05, .2, h); h = np.minimum(h, -.22 + (h + .22) * smooth(w - .1, w + .16, q))
    if height_limit is not None:
        h = np.minimum(h, height_limit(X, Z))
    soft = h                                                         # the skirt follows the broad shape of the rim, not its fraying
    for _ in range((6, 2, 1)[k.detail]):
        e = np.pad(soft, 1, mode="edge"); soft = (e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:] + 2 * soft) / 6
    dz, dx = np.gradient(soft, Z[:, 0], X[0]); s = np.maximum(np.hypot(dx, dz), 1e-6)
    out = .35 + .7 * noise(k, key + "s", X / .6 + 50, Z / .6 + 50)
    free = np.where(edge, -.01, h + RIM)
    cut(k, np.stack([X, h, Z], -1), np.stack([X - dx / s * out, h * 0 - RIM - .45 - .75 * out, Z - dz / s * out], -1), np.minimum(free, holes(X, Z)) if holes else free, sd > -1.6 * step)
    for i, (p, w) in enumerate(paths):
        trail(k, p, w, f"{key}{i}")
    return lambda x, z: float(h[np.abs(Z[:, 0] - z).argmin(), np.abs(X[0] - x).argmin()])


def trail(k, points, half, key):
    """Trodden snow with the prints of boots going both ways."""
    if k.detail:
        return
    p = np.array(points, float); leg = np.linalg.norm(np.diff(p, axis=0), axis=1); far = np.concatenate([[0], np.cumsum(leg)])
    s = np.arange(0, far[-1] + .06, .075); c = np.linspace(-1, 1, 15); mid = np.stack([np.interp(s, far, p[:, i]) for i in range(2)], 1)
    t = np.gradient(mid, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); side = np.stack([-t[:, 1], t[:, 0]], 1)
    S, C = np.meshgrid(s, c * half * 1.15, indexing="ij"); y = .02 + .15 * (noise(k, key + "t", S / .55 + 9, C / .4 + 9) - .5)
    y = y - .22 * smooth(.72, 1.1, np.abs(c))[None] - .2 * smooth(far[-1] - .6, far[-1], S)
    for i in range(int(far[-1] / .27)):
        at, off = .15 + i * .27 + k.rand((key, i), -.07, .07), (.12 if i % 2 else -.12) + k.rand((key, i, "o"), -.1, .1)
        e = ((S - at) / .155) ** 2 + ((C - off) / .06) ** 2; y = y - .05 * np.exp(-e ** 2) + .012 * np.exp(-((e - 2.2) / .9) ** 2)
    q = mid[:, None] + side[:, None] * (c * half * 1.15)[None, :, None]
    sheet(k, np.stack([q[..., 0], y, q[..., 1]], -1).transpose(1, 0, 2)[::-1])


def lumps(k, lie, points, spread, count, key, size=.16):
    """Blocks of packed snow that lie where a slide came to rest; `lie` is what drifts() returned."""
    if k.detail:
        return
    p = np.array(points, float)
    for i in range(count):
        t = k.rand((key, i, "t")) * (len(p) - 1); j = int(t); q = p[j] + (p[j + 1] - p[j]) * (t - j)
        x, z = q + (k.rand((key, i, "x"), -spread, spread), k.rand((key, i, "z"), -spread, spread)); r = size * k.rand((key, i, "r"), .35, 1.2)
        if lie(x, z) < .04:                                       # off the heap: the ground there may be lower
            continue
        with k.at((x, lie(x, z) + r * .2, z), k.rand((key, i, "y"), 0, 360), k.rand((key, i, "p"), -25, 25), scale=(1, .7, k.rand((key, i, "l"), .7, 1.3))):
            k.lathe([(0, -r), (r * .9, -r * .7), (r, r * .3), (r * .7, r * .75), (0, r * .85)], SNOW, FLOWN, .1, 6, crease=28)
