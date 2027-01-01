"""Original synthetic, glacially carved fjord terrain (AF-TERRAIN-001).

The relief is process based rather than summed noise: fluvial incision of a
tilted basalt plateau lays out the drainage, valley glaciers widen the
tributaries into U shapes and bite cirques, the trunk glacier then cuts a deep
trough across them (truncated spurs, hanging valleys), and finally cliffs shed
gullies, ledges and debris cones.  Artistic source, not surveyed geography.
"""
from dataclasses import dataclass
import numpy as np
from .fields import (F, smoothstep, smin, smax, perlin, fbm, facets, upsample, refine, blur, grad, joints,
                     shifted, sample)
from . import erosion as er

X0, X1, Z0, Z1 = -6000.0, 6000.0, -11000.0, 1000.0
SIZE = 12000.0
TILES = 12
TERMINUS_Z = -7000.0
SEED = 20260


@dataclass(frozen=True)
class Profile:
    name: str
    n: int            # cells per side of the working grid
    fluvial: tuple    # iterations at the three drainage stages
    lod_errors: tuple  # near-channel vertex error thresholds, metres
    glacier: tuple    # glacier parameter grid (rows, cols) cells
    floe_detail: int
    shore: tuple      # edge length near landings (m), boulders per landing, boulders along the channel


PROFILES = {
    "full": Profile("full", 3072, (50, 14, 5), (1.85, 6.3, 11.5), (768, 1536), 3, (1.9, 700, 900)),
    "fixture": Profile("fixture", 384, (12, 5, 2), (8.0, 20.0, 50.0), (96, 192), 1, (24.0, 6, 20)),
}


def centreline(z):
    """x of the fjord axis: a gentle S so the glacier stays visible from the mouth."""
    z = np.asarray(z, np.float64)
    t = -z / 1000.0
    return 330 * np.sin(t * 0.62) + 120 * np.sin(t * 1.31 + 0.5) - 120 * np.sin(0.5) - 25 * t


def half_width(z, side, seed=SEED):
    """Water-level half width before spurs, gullies and talus are added."""
    z = np.asarray(z, F)
    w = 560 + 95 * perlin(z / 2300, np.full_like(z, 3.3 + 9 * side), seed + 5) \
        + 60 * perlin(z / 820, np.full_like(z, 7.1 + 9 * side), seed + 6)
    w = w + 900 * smoothstep(-900, 1000, z) ** F(1.6)       # flared mouth
    return w + 240 * smoothstep(-8200, -10800, z)           # accumulation basin


class Terrain:
    """Working grid fields.  Use :func:`build_terrain`."""

    def __init__(self, n, h, disp, masks):
        self.n, self.d, self.h, self.disp, self.masks = n, SIZE / n, h, disp, masks

    def positions(self):
        c = np.arange(self.n + 1) * self.d
        p = np.empty((self.n + 1, self.n + 1, 3), F)
        p[..., 0] = (c + X0)[None] + self.disp[0]
        p[..., 1] = self.h
        p[..., 2] = (c + Z0)[:, None] + self.disp[1]
        return p

    def height_at(self, x, z):
        """Surface height; undoes the horizontal cliff relief by fixed point iteration."""
        x, z = np.broadcast_arrays(np.asarray(x, np.float64), np.asarray(z, np.float64))
        u, v = x, z
        for _ in range(5):
            r, c = (v - Z0) / self.d, (u - X0) / self.d
            u, v = x - sample(self.disp[0], r, c), z - sample(self.disp[1], r, c)
        out = sample(self.h, (v - Z0) / self.d, (u - X0) / self.d)
        return float(out) if out.ndim == 0 else out

    heightAt = height_at


def _axes(n):
    c = np.arange(n + 1, dtype=np.float64) * (SIZE / n)
    return (c + X0).astype(F)[None, :], (c + Z0).astype(F)[:, None]


def _bed_table(seed, lo, hi, tmin, tmax, contrast):
    """Random bedded sequence: monotone elevation remap with hard and soft beds."""
    rng = np.random.Generator(np.random.PCG64(seed))
    s, g, hard = [lo], [lo], []
    while s[-1] < hi:
        a, b = rng.uniform(tmin, tmax, 2)
        a *= rng.choice([.25, .5, 1, 1.9, 4.2]); b *= rng.choice([.4, .8, 1.7])   # never an even layer cake
        lohi = contrast * rng.uniform(.4, 1.25)
        lohi = min(lohi, .88)
        slope_soft = 1 - lohi
        slope_hard = (a + b * (1 - slope_soft)) / a     # each couplet preserves thickness
        for t, k in ((a, slope_hard), (b, slope_soft)):
            s.append(s[-1] + t); g.append(g[-1] + t * k); hard.append(k)
    return np.array(s), np.array(g)


def trough(x, z, seed):
    """Signed shore distance and the trunk-glacier envelope."""
    cx = centreline(z).astype(F)
    d = x - cx
    out = None
    warp = 70 * perlin(x / 900, z / 900, seed + 11) + 26 * perlin(x / 310, z / 310, seed + 12)
    for side in (0, 1):
        s = -1 if side == 0 else 1
        w = half_width(z, side, seed)
        q = s * d - w + warp
        # wall steepness, height of the steep part and the shoulder above it
        t1 = perlin(z / 1500, np.full_like(z, 20 + 7 * side), seed + 13)
        steep = (2.45 if side == 0 else 1.95) + .55 * t1
        hi = (900 if side == 0 else 700) + 260 * perlin(z / 1900, np.full_like(z, 41 + 7 * side), seed + 14)
        shoulder = .62 if side == 0 else .85
        qs = hi / steep
        wall = np.where(q < qs, steep * q, hi + (q - qs) * shoulder)
        wall = wall - 40 * np.exp(-((q - qs) / 130) ** 2)
        depth = 230 + 60 * smoothstep(0, -6000, z) - 150 * smoothstep(-8000, -11000, z)
        u = np.clip(1 + q / w, 0, 1)
        bed = -depth * (1 - u ** F(3.4))
        # the trough head climbs into a headwall with an ice-filled saddle
        head = smoothstep(-9500, -10900, z)
        col = 1 - .8 * np.exp(-((d - 160) / 330) ** 2) + .25 * perlin(x / 420, z / 700, seed + 15)
        bed = bed + head * (150 + 1650 * col)
        wall = np.maximum(wall, bed)
        e = np.where(q < 0, bed, wall)
        out = (q, e) if out is None else (np.where(d < 0, out[0], q), np.where(d < 0, out[1], e))
    return out[0].astype(F), out[1].astype(F), d.astype(F)


def build_terrain(profile="full", seed=SEED, clock=None):
    p = PROFILES[profile] if isinstance(profile, str) else profile
    tick = clock or (lambda name: None)
    return _carve(p, seed, tick, *_landform(p, seed, tick))


def _landform(p, seed, tick):
    """Steps 1 to 6 on grids of up to 768 cells: height, relief to add above the foreshore, and what later steps need."""
    n = p.n
    s1, s2, s3, s4 = max(96, min(192, n // 4)), min(384, max(192, n // 2)), min(768, n), min(1536, n)

    # -- 1. preglacial plateau and fluvial network ----------------------------
    x, z = _axes(s1)
    q, _, dax = trough(x, z, seed)
    west = smoothstep(500, -900, dax)                       # layered plateau side
    plate = 1210 + 130 * fbm(x / 5200, z / 5200, seed + 20, 3) + 150 * west \
        + 110 * smoothstep(-3000, -9500, z) * (1 - .4 * west)
    plate = plate + (1 - west) * (270 + 260 * fbm(x / 2100, z / 2100, seed + 21, 3))
    plate = plate - 420 * smoothstep(-1500, 900, z) ** F(1.5)
    h = plate + 0.03 * np.minimum(q, 6000) + 30 * fbm(x / 420, z / 420, seed + 22, 3)

    def base_level(z):
        # Tributaries graded well above the fjord become hanging valleys.
        b = 250 + 270 * perlin(z / 1150, 5.5 + 2.2 * np.ones_like(z), seed + 23)
        return np.clip(b, 45, 480) * (1 - .75 * smoothstep(-900, 700, z))

    def outlet(n_):
        xx, zz = _axes(n_)
        qq, ee, dd = trough(xx, zz, seed)
        coast = 520 + 260 * fbm(xx / 1500, np.full_like(xx, .7), seed + 24, 3)
        return xx, zz, qq, ee, dd, ((qq < -290) & (zz > -9900)) | (zz > coast), coast

    for i, (n_, dtk) in enumerate(((s1, 3.0), (s2, .9))):
        d = SIZE / n_
        xx, zz, qq, ee, dd, base, coast = outlet(n_)
        if i:
            h = refine(h, n_)
        h = np.where(base, np.broadcast_to(base_level(zz), h.shape), h).astype(F)
        ws = smoothstep(500, -900, dd)
        kmap = (1.12 - .42 * ws) * np.exp(.55 * fbm(xx / 1300, zz / 1300, seed + 25, 2))
        lim = 1.32 + .2 * ws + .25 * perlin(xx / 800, zz / 800, seed + 26)
        h, dr = er.stream_power(h, base, d, p.fluvial[i], dtk / p.fluvial[i], uplift=0,
                                smax=lim, fill_every=1 if i == 0 else 4, kmap=kmap.astype(F),
                                rng=np.random.Generator(np.random.PCG64(seed + 27 + i)))
    tick("terrain.fluvial")

    # -- 2. valley glaciers: U-shaped tributaries, cirques -------------------
    area = dr.area.reshape(h.shape) / F(1e6)
    big = F(1e6)
    inland = (qq > 60) & ~base
    bed = np.where((area > 2.2) & inland, h, big)
    u1 = er.parabolic_carve(h, bed, .0027, d, 560)
    bed = np.where((area > .5) & (area <= 2.2) & inland, h, big)
    u2 = er.parabolic_carve(h, bed, .0052, d, 380)
    head = (area > .13) & (area <= .5) & inland & (h > 620)
    bed = np.where(head, h - 60 * smoothstep(620, 900, h), big)
    u3 = er.parabolic_carve(h, bed, .0095, d, 260)
    h = smin(smin(u1, u2, 30), u3, 24)
    tick("terrain.glacial_valleys")

    # -- 3. trunk trough, coast, wall drainage --------------------------------
    d = SIZE / s3
    h = refine(h, s3)
    # bend the lattice-aligned reaches a D8 network leaves behind
    xx, zz = _axes(s3)
    wx = 95 * perlin(xx / 760, zz / 760, seed + 28) + 34 * perlin(xx / 250, zz / 250, seed + 29)
    wz = 95 * perlin(xx / 760, zz / 760, seed + 128) + 34 * perlin(xx / 250, zz / 250, seed + 129)
    h = sample(h, (zz + wz - F(Z0)) / F(d), (xx + wx - F(X0)) / F(d)).astype(F)
    x, z, q, env, dax, _, coast = outlet(s3)
    west = smoothstep(500, -900, dax)
    h = h + 26 * fbm(x / 300, z / 300, seed + 30, 3) * smoothstep(0, 500, q)
    h = smin(h, env, 34)
    zc = coast - z + 60 * perlin(x / 420, z / 420, seed + 31)
    cenv = np.where(zc < 0, zc * F(.45), zc * (.75 + .5 * smoothstep(-.3, .5, perlin(x / 900, z / 900, seed + 32))))
    h = smin(h, cenv.astype(F), 60)
    sea = h < 0
    if not sea.any():
        raise RuntimeError("no fjord")
    land_k = np.exp(1.0 * fbm(x / 260, z / 260, seed + 33, 3))
    h0 = h
    h, dr = er.stream_power(h, sea, d, p.fluvial[2], .3 / p.fluvial[2], smax=2.9, fill_every=5, kmap=land_k.astype(F),
                            rng=np.random.Generator(np.random.PCG64(seed + 37)))
    h = np.maximum(h, h0 - 85)
    area3 = dr.area.reshape(h.shape)
    tick("terrain.trough")

    # -- 4. thermal relaxation and debris cones -------------------------------
    gx, gz = grad(h, d); slope = np.sqrt(gx * gx + gz * gz)
    rock = np.clip(1.25 + .5 * west + .5 * fbm(x / 500, z / 500, seed + 34, 2), .9, 2.4)
    h = er.thermal(h, d, np.maximum(rock, .9) + 9 * smoothstep(260, 0, np.abs(q)), 6)
    steep_near = blur(smoothstep(1.0, 1.7, slope), 2, 1)
    outlet_f = smoothstep(2.5e3, 3.5e4, area3) * smoothstep(3e6, 4e5, area3)
    pick = smoothstep(.02, .42, perlin(x / 520, z / 520, seed + 35))
    src = (h > 4) & (h < 135) & (steep_near > .35) & (outlet_f > .02) & (z > -7600) & (q > -40) & (q < 420)
    thick = (8 + 34 * outlet_f) * pick
    apex = np.where(src & (thick > 5), h + thick, F(-1e6)).astype(F)
    s = er.cones(apex, .76, d, int(1100 / d))
    # valley-floor scree away from the fjord
    src2 = (h > 330) & (h < 950) & (steep_near > .5) & (outlet_f > .15) & (q > 420)
    s2_ = er.cones(np.where(src2, h + 14 * pick, F(-1e6)).astype(F), .74, d, int(700 / d))
    s2_ = np.minimum(s2_, h + 85)                            # a drape, never a new cliff
    s = np.maximum(s, s2_)
    # outwash fans where the larger tributaries reach the sea: the walkable shores
    mouth = (area3 > 1.1e6) & (h > 1) & (h < 45) & (np.abs(q) < 160) & (z > -6500) & (z < -300)
    fan = er.cones(np.where(mouth, 15 + 5 * perlin(x / 300, z / 300, seed + 38), F(-1e6)).astype(F), .11, d, int(520 / d))
    fan = fan + 1.6 * perlin(x / 110, z / 110, seed + 39)
    s = np.maximum(s, np.where(fan > 0, fan, fan * 7)).astype(F)
    s = np.where(s > -1e5, s + 6 * smoothstep(20, 60, s) * perlin(x / 90, z / 90, seed + 36), s)
    deposit = np.maximum(s - h, 0)
    h = np.where(s > -1e5, smax(h, s, 9), h).astype(F)
    gx, gz = grad(h, d)
    talus = smoothstep(1.0, 9.0, deposit) * smoothstep(1.3, .95, np.sqrt(gx * gx + gz * gz))
    tick("terrain.talus")

    # -- 5. navigable channel --------------------------------------------------
    ax = np.abs(dax)
    limit = np.where(ax < 390, -6 - 90 * smoothstep(390, 150, ax), (ax - 390) * F(1.1) - 6)
    guard = z > -7350
    h = np.where(guard, smin(h, limit.astype(F), 5), h).astype(F)

    # -- 6. plateau ice cap ------------------------------------------------------
    hb = blur(h, max(1, int(110 / d)))
    gx, gz = grad(hb, d)
    flat = (np.sqrt(gx * gx + gz * gz) < .24) & (hb > 960 + 120 * (1 - west)) & (h > hb - 25)
    dist = np.where(flat, big, F(0))
    for _ in range(int(1700 / d)):                         # chamfer distance to the ice margin
        prev = dist
        for dr_, dc_ in er.NB:
            dist = np.minimum(dist, shifted(prev, dr_, dc_, big) + F(d * (dr_ * dr_ + dc_ * dc_) ** .5))
        if np.array_equal(prev, dist):
            break
    ice = 2.6 * np.sqrt(np.maximum(blur(dist, 1, 1) - 15, 0))   # plastic ice-cap profile
    ice = np.minimum(ice, 105) * smoothstep(60, 220, blur(dist, 2, 1))
    top = blur(h, max(1, int(60 / d)))
    h = np.where(ice > .5, h + (np.maximum(top, h - 6) - h) * smoothstep(0, 30, ice) + ice, h).astype(F)
    tick("terrain.icecap")

    # -- 6b. high ground only: headwall massif, blunted horns, couloirs. Added in step 7, after everything that spreads
    # sideways, and it fades out above the foreshore, so shores, landings and what stands on them keep their heights.
    relief = _high_relief(h, x, z, d, ice, seed)
    tick("terrain.couloirs")
    return h, relief, talus, ice, west, q


def _carve(p, seed, tick, h, relief, talus, ice, west, q):
    """Steps 7 and 8 on the fine grids: cliffs, gullies, beds, blocks, ledges, then masks and snow."""
    n, s3, s4 = p.n, min(768, p.n), min(1536, p.n)
    h, scree, free = _cliffs(h, talus, ice, west, q, s3, s4, seed)
    tick("terrain.cliffs")
    # -- 7. gullies and bedding -------------------------------------------------
    n4 = s4
    talus, (ice, west, q) = scree, (refine(a.astype(F), n4) for a in (ice, west, q))
    ice = np.maximum(ice, 0)
    d = SIZE / n4; x, z = _axes(n4)
    hs = blur(h, max(1, int(40 / d)))
    gx, gz = grad(hs, d); slope = np.sqrt(gx * gx + gz * gz)
    bare = (1 - smoothstep(4, 25, ice))
    rockm = smoothstep(.55, 1.25, slope) * (1 - talus) * bare
    g = er.gullies(x, z, gx, gz, seed + 40, 210, 3 if n > 400 else 1, .52)
    var = .55 + .6 * smoothstep(-.4, .5, perlin(x / 900, z / 900, seed + 41))
    above = smoothstep(-25, 12, h)
    h = h + g * ((24 - 21 * free) * rockm * var + 4.5 * talus * bare + 7 * bare * smoothstep(.2, .55, slope) * (1 - rockm)) * above
    rill = g
    # a few chutes cut right through the ledges and feed the debris cones
    chute = er.gullies(x, z, gx, gz, seed + 140, 430, 2 if n > 400 else 1, .45)
    chute = smoothstep(.30, .85, -chute) * smoothstep(-.25, .3, perlin(x / 700, z / 700, seed + 141))
    h = h - (34 - 30 * free) * chute * rockm * above
    tick("terrain.gullies")
    h, talus, ice, west, slope, chute, free = (refine(a.astype(F), n) for a in (h, talus, ice, west, slope, chute, free))
    free = np.where(free < .01, 0, np.clip(free, 0, 1)).astype(F)
    h = np.maximum(h + refine(relief, n) * smoothstep(130, 330, h), np.minimum(h, 130)); rill = refine(rill, n)
    talus = np.clip(talus, 0, 1); ice = np.maximum(ice, 0)
    d = SIZE / n; x, z = _axes(n)
    bare = 1 - smoothstep(4, 25, ice)
    rockm = (smoothstep(.6, 1.3, slope) * (1 - free) + smoothstep(.45, .95, slope) * free) * (1 - talus) * bare * smoothstep(-20, 6, h)
    # strata dip gently, fold broadly and fade laterally where jointing dominates
    s = (h + _dip(n, s3, seed)).astype(F)
    lat = refine(np.clip(.74 + 1.25 * fbm(*[a / 420 for a in _axes(s3)], seed + 51, 3), .10, 1), n)
    t1, g1 = _bed_table(seed + 52, -900, 2600, 24, 74, .84)
    t2, g2 = _bed_table(seed + 53, -900, 2600, 7, 17, .6)
    j = refine(perlin(*[a / 46 for a in _axes(s4)], seed + 54), n)
    # rock-only work happens on a compact list of samples
    k = np.flatnonzero(rockm > .02)
    X, Z = np.broadcast_to(x, h.shape).ravel()[k], np.broadcast_to(z, h.shape).ravel()[k]
    sk, rk, lk, wk = s.ravel()[k], rockm.ravel()[k], lat.ravel()[k], west.ravel()[k]
    # small faults throw the beds up or down by a few metres to tens of metres, so no ledge runs the whole wall
    throw, _, _ = facets(X / 520 + F(.35) * perlin(X / 210, Z / 210, seed + 59), Z / 330, seed + 60)
    sk = sk + 26 * throw
    fk = free.ravel()[k]; lk = np.maximum(lk, F(.5) * fk * smoothstep(150, -150, Z))
    lk = lk * (1 - F(.85) * np.clip(chute.ravel()[k], 0, 1))
    off = (np.interp(sk, t1, g1).astype(F) - sk) * F(1.25)
    phase = np.interp(sk, t2, g2 - t2).astype(F)
    off += phase * F(.7)
    # each bed swells, thins and pinches out along strike
    unit_ = np.searchsorted(t1[::2], sk).astype(F)
    own = perlin(X / 640 + unit_ * F(1.73), Z / 640 + unit_ * F(4.31), seed + 58)
    dh = off * (1 - F(.3) * (1 - wk) * (1 - fk * smoothstep(150, -150, Z))) * lk * np.clip(F(.74) + own * F(2.4), 0, 1.15)
    block = np.zeros_like(sk)
    if n > 400:
        # masonry: every bed breaks along its own joints, so blocks step at bedding planes
        b1, b2 = (np.searchsorted(t, sk).astype(F) for t in (t1[::2], t2[::2]))
        bend = F(9) * perlin(X / 130, Z / 130, seed + 88)
        U, V = F(.91) * X + F(.41) * Z + bend, F(.91) * Z - F(.41) * X - bend
        o1, t1_, g1_ = joints(U / 62 + b1 * F(.37), V / 44 + b1 * F(.71), seed + 55)
        o2, t2_, g2_ = joints(U / 23 + b2 * F(.43), V / 17 + b2 * F(.13), seed + 56)
        fresh = 11 * o1 + 9 * t1_ + 5.5 * o2 + 5 * t2_ - 4.0 * smoothstep(.07, 0, g1_) - 2 * smoothstep(.1, 0, g2_)
        old = np.flatnonzero(fk < 1)      # shores in use keep the blocks they were built on
        o1, t1_, g1_ = facets(X[old] / 46 + b1[old] * F(3.37), Z[old] / 46 + b1[old] * F(5.71), seed + 55)
        o2, t2_, g2_ = facets(X[old] / 19 + b2[old] * F(2.93), Z[old] / 19 + b2[old] * F(7.13), seed + 56)
        was = 6.5 * o1 + 11 * t1_ + 3.0 * o2 + 5 * t2_ \
            - 4.0 * smoothstep(.16, 0, g1_) * smoothstep(-.3, .5, o2) - 1.6 * smoothstep(.22, 0, g2_)
        block = fresh
        block[old] += (was - block[old]) * (1 - fk[old])
        dh = dh + (4.5 * j.ravel()[k]) * (F(.5) + F(.5) * lk)
    h.ravel()[k] += dh * rk
    if n > 400:
        j2 = refine(perlin(*[a / 19 for a in _axes(s4)], seed + 57), n)
        g3 = above_n(h)
        h = h + ((.7 * j2 + 1.4 * j) * talus + .5 * j * (1 - rockm)) * bare * g3
        # fallen blocks: many stones of a few metres, some of house size, thickest at the foot of the slope
        apron = np.maximum(talus, .8 * smoothstep(150, 12, h) * smoothstep(1.7, .9, slope)) * bare * g3
        k2 = np.flatnonzero((apron > .05) & (np.abs(refine(q, n)) < 1500))
        X2, Z2 = np.broadcast_to(x, h.shape).ravel()[k2], np.broadcast_to(z, h.shape).ravel()[k2]
        add = np.zeros_like(X2)
        for size, high, few, sd in ((34, 8.5, .35, 62), (15, 4.2, -.1, 63)):
            o, t_, gap = facets(X2 / size, Z2 / size, seed + sd, 1.0)
            add += high * np.maximum((o - F(few)) / F(1 - few), 0) * smoothstep(0, .30, gap) * (1 + F(1.6) * t_)
        h.ravel()[k2] += add * apron.ravel()[k2]
    if n > 400:                                              # a block on a narrow summit must not stand there as a needle
        h = h - free * _needles(h, (3, 6, 10, 18), .42 * d)
    h = h.astype(F)
    tick("terrain.strata")

    # -- 8. overhanging ledges: horizontal, bedding-controlled relief -----------
    gx, gz = grad(blur(h, max(1, int(8 / d)), 1), d)
    sl = np.sqrt(gx * gx + gz * gz)
    out = np.clip(phase, -5, 5) * F(.95) * lk + block
    out = out * rk * smoothstep(.8, 1.7, sl.ravel()[k]) * smoothstep(3, 20, h.ravel()[k])
    dx, dz = np.zeros_like(h), np.zeros_like(h)
    dx.ravel()[k] = out                                      # one-cell filter keeps ledges from folding over
    out = -(F(.75) * out + F(.25) * blur(dx, 1, 1).ravel()[k]) / (sl.ravel()[k] + F(1e-3))
    dx[:] = 0
    dx.ravel()[k], dz.ravel()[k] = gx.ravel()[k] * out, gz.ravel()[k] * out
    rim = np.clip(np.minimum(np.arange(n + 1), np.arange(n, -1, -1)) / F(max(6, 60 / d)), 0, 1).astype(F)
    for a in (dx, dz):                                       # the outer edge stays exactly square
        a *= rim[None] * rim[:, None]
    t = Terrain(n, h, (dx.astype(F), dz.astype(F)), None)
    del phase, block, out, s, off, dh
    t.masks = _masks(t, x, z, sl, talus, ice, s3, seed)
    t.talus = talus
    t.snow, t.ground = snow_map(t, x, z, talus, ice, rill, seed)
    tick("terrain.masks")
    return t


def _needles(h, reach, rise):
    """Metres by which single points stand above both neighbours in all four directions, beyond ``rise`` per cell of reach."""
    new = h
    for r in reach:
        p = np.pad(new, r, mode="reflect"); m, k = new.shape      # the land goes on beyond the edge of the grid
        at = lambda a, b: p[r + a * r:r + a * r + m, r + b * r:r + b * r + k]
        tip = np.min([new - F(.5) * (at(a, b) + at(-a, -b)) for a, b in ((0, 1), (1, 0), (1, 1), (1, -1))], axis=0)
        new = new - np.maximum(tip - F(rise * r), 0)
    return h - new


def _high_relief(h, x, z, d, ice, seed):
    """Height change of the upper walls and summits, metres. The caller fades it out towards the foreshore."""
    # the valley head ends in one broad, broken massif; two ice streams had left a pair of pyramids there
    reach = np.sqrt((x + 640) ** 2 + (F(.9) * (z - F(Z0))) ** 2)
    massif = 1010 + 420 * fbm(x / 430, z / 430, seed + 70, 4) - F(1.35) * np.maximum(reach - 330 - 260 * perlin(x / 330, z / 330, seed + 71), 0)
    new = smax(h, massif.astype(F), 70)
    # A horn stands above its surroundings in every direction, an arete only across: take the tip off the first.
    for r in (4, 8):
        new = new - F(.75) * _needles(new, (r,), 2.2)
    dr = er.Drainage(er.fill_depressions(new, new < 2), new < 2, d, np.random.Generator(np.random.PCG64(seed + 72)))
    vary = F(.55) + F(.9) * smoothstep(-.45, .45, perlin(x / 680, z / 680, seed + 73))
    new = new - er.couloirs(new, d, dr.area.reshape(h.shape)) * vary
    return ((new - h) * (1 - smoothstep(4, 25, ice))).astype(F)


def _dip(n, coarse, seed):
    """Metres to add to the height for the position in the bedded sequence: a gentle dip and broad folds."""
    x, z = _axes(n)
    return .06 * x + .035 * z + refine(75 * fbm(*[a / 2600 for a in _axes(coarse)], seed + 50, 3), n)


def _cliffs(h, talus, ice, west, q, s3, s4, seed):
    """Fine incision of the walls on the s4 grid: branching chutes between buttresses, hard beds as cliffs, soft beds as
    benches, and fresh debris cones below.  Gentle shores, where people land and build, keep their exact heights."""
    d3 = SIZE / s3
    gx, gz = grad(blur(h, max(1, int(40 / d3))), d3)
    gentle = (np.sqrt(gx * gx + gz * gz) < .62) & (h < 75) & (h > -12) & (np.abs(q) < 400) & (_axes(s3)[1] > TERMINUS_Z)
    near = blur(gentle.astype(F), max(1, int(150 / d3)), 1)
    free = smoothstep(.06, 0, near)
    ice = 1 - smoothstep(2, 20, ice)
    h, talus, west, free, ice = (refine(a.astype(F), s4) for a in (h, talus, west, free, ice))
    free = np.where(free < .01, 0, np.clip(free, 0, 1)).astype(F); d = SIZE / s4; x, z = _axes(s4)
    # the walls beside the water: not the benches of the outer coast, nor the rock the glacier lies against
    inner = free * smoothstep(150, -150, z) * smoothstep(TERMINUS_Z + 50, TERMINUS_Z + 350, z)
    # coves and headlands: the lower wall steps back and forth along the shore, in broad bays cut by narrow clefts
    side = np.sign(x - centreline(z).astype(F)); bay = perlin(x / 420, z / 210, seed + 94) + side * F(.1)
    cleft = smoothstep(.16, 0, np.abs(perlin(x / 300 + F(4.7) * side, z / 105, seed + 95)))
    back = F(20) + 62 * bay + 34 * cleft + 20 * perlin(x / 60, z / 48, seed + 96)
    back = np.clip(back, -22, 95) * smoothstep(.35, 1, inner) * smoothstep(430, 130, h) * smoothstep(-60, -5, h)
    h, talus = (sample(a, (z - F(Z0)) / F(d), (x - side * back - F(X0)) / F(d)).astype(F) for a in (h, talus))
    # scree gathers below the chutes; between them the wall itself comes down to the sea instead of a smooth apron all along it
    heap = smoothstep(.22, .42, perlin(x / 190, z / 190, seed + 91) + F(.5) * perlin(x / 70, z / 70, seed + 92))
    talus = np.clip(talus, 0, 1) * (1 - inner * (1 - heap) * smoothstep(260, 140, h))
    gx, gz = grad(blur(h, max(1, int(24 / d))), d); wall = smoothstep(.42, .85, np.sqrt(gx * gx + gz * gz)) * ice * (1 - np.clip(talus, 0, 1)) * smoothstep(-30, 4, h)
    dip = _dip(s4, s3, seed).astype(F).ravel()
    edges, _ = _bed_table(seed + 52, -900, 2600, 24, 74, .84)
    joint, _, _ = facets(x / 90 + F(.3) * perlin(x / 60, z / 60, seed + 80), z / 70, seed + 81)
    dip = dip + 9 * joint.ravel()                              # blocks slip along joints, so no ledge runs on for ever
    hard = (2.7 + .9 * west + .4 * inner * (1 - west) + 1.0 * joint + .6 * perlin(x / 240, z / 240, seed + 82)).astype(F).ravel()
    soft = (1.15 - .4 * west - .25 * inner * (1 - west) + .3 * perlin(x / 300, z / 300, seed + 83)).astype(F).ravel()

    def limit(cells, foot):
        bed = np.searchsorted(edges, foot + dip[cells]) & 1     # odd: inside a hard bed
        return np.where(bed, hard[cells], soft[cells])
    rough = h + wall * free * ((26 + 14 * inner * (1 - west)) * perlin(x / 230, z / 230, seed + 87) + 16 * fbm(x / 80, z / 80, seed + 84, 3) + 6 * joint)
    k = np.exp(.9 * fbm(x / 180, z / 180, seed + 85, 2)).astype(F)
    new, dr = er.stream_power(rough, h < 2, d, 4, .07, smax=limit, fill_every=2, kmap=k,
                              rng=np.random.Generator(np.random.PCG64(seed + 86)))
    cut = np.maximum(h - new, -20); most = 35 + 65 * smoothstep(60, 420, h)
    cut = np.where(cut > 0, most * (1 - np.exp(-cut / most)), cut) * free * wall
    h = (h - cut).astype(F)
    h = h - free * _needles(h, (2, 4, 7), .6 * d)            # chutes on all sides would leave single pillars
    # a chute that leaves the wall low down ends in a cone of its own, steepest at the top and clean against the cliffs
    area = dr.area.reshape(h.shape); dax = np.abs(x - centreline(z).astype(F))
    apex = (area > 2.5e4) & (area < 2e6) & (h > 14) & (h < 72) & (free > .5) & (wall > .5) & (z > -7300)
    top = h + (6 + 16 * smoothstep(2.5e4, 3e5, area)) * smoothstep(-.1, .3, perlin(x / 330, z / 330, seed + 89))
    cone = er.cones(np.where(apex, top, F(-1e6)).astype(F), .78, d, int(140 / d))
    cone = np.minimum(cone, np.where(dax < 390, F(-9), (dax - 390) * F(.8) - 9))
    scree = smoothstep(.5, 5, cone - h) * free
    return (h + (smax(h, cone.astype(F), 2) - h) * free).astype(F), np.maximum(scree, talus).astype(F), free


def above_n(h):
    return smoothstep(-10, 6, h)


def _occlusion(h, d):
    """Sky visibility from horizon angles in eight directions."""
    occ = np.zeros_like(h)
    for dr, dc in er.NB:
        hor = np.zeros_like(h)
        for k in (1, 2, 4, 8, 16):
            dist = d * k * (dr * dr + dc * dc) ** .5
            hor = np.maximum(hor, (shifted(h, dr * k, dc * k, F(-1e4)) - h) / F(dist))
        occ += hor * hor / (1 + hor * hor)                    # sin^2 of the horizon
    return 1 - occ / 8


def _masks(t, x, z, sl, talus, ice, coarse, seed):
    """R snow, G ambient occlusion, B wetness, A relative light path in ice: 0 rock, 0.4 the crusted ice cap."""
    h, d, n = t.h, t.d, t.n
    step = n // coarse
    ao = refine(_occlusion(h[::step, ::step], d * step), n)
    fine = np.clip((blur(h, max(1, round(12 / d)), 1) - h) / F(9), -1, 1)
    ao = np.clip(ao * (1 - .35 * np.maximum(fine, 0)) + .05 * np.maximum(-fine, 0), .12, 1)
    gx, gz = grad(h, d)
    slope = .5 * (np.sqrt(gx * gx + gz * gz) + sl)
    nse = refine(fbm(*[a / 260 for a in _axes(coarse)], seed + 60, 4), n)
    shade = -gz / np.sqrt(1 + slope * slope)                  # + faces north (-Z)
    lim = 0.92 + .22 * smoothstep(100, 1100, h) + .2 * shade + .22 * nse + .35 * np.maximum(fine, 0) \
        - .22 * np.maximum(-fine, 0) + .34 * talus
    lim = lim + refine(.13 * perlin(*[a / 34 for a in _axes(min(2 * coarse, n))], seed + 61), n)
    snow = smoothstep(lim + .1, lim - .1, slope)
    # thin, wind-scoured cover near the sea; scree shows through
    low = smoothstep(4, 420, h + 150 * nse)
    snow = snow * (.38 + .62 * low) * (1 - .3 * talus * (1 - low))
    snow = snow * smoothstep(3.0, 11, h + 5 * nse)
    snow = np.maximum(snow, smoothstep(2, 12, ice))
    wet = smoothstep(7.5, 1.0, h + 2.5 * nse)
    m = np.stack([snow, ao, wet, F(.4) * smoothstep(1, 8, ice)], -1)
    return (np.clip(m, 0, 1) * 255 + .5).astype(np.uint8)


def snow_map(t, x, z, talus, ice, rill, seed):
    """Snow as one field for the whole terrain: .5 is the edge of the cover, the slope across it sets how ragged it is.

    A level of detail moves vertices, never this field. Snow stays on ledges and gentle ground, slides off steep
    faces, runs together in gullies and couloirs and comes to rest on cones below them; wind from -X scours crests and
    windward faces and fills the hollows behind them.  Also returns the ground height on every second texel: a coarse
    level lies some metres beside the true surface, and the runtime looks up the snow where the line of sight meets this.
    """
    h, d, n = t.h, t.d, t.n
    k = max(1, n // 1536); hc = blur(h, 1, 1)[::k, ::k]; dc = d * k; m = n // k
    fill = lambda a: refine(a.astype(F), n)
    flow = er.avalanche(hc, dc, max(8, int(520 / dc)))
    broad = np.zeros_like(hc)                                 # hollows (+) and ribs (-) from couloirs down to rills
    for r, w in ((12, .5), (28, .6), (70, .5)):
        broad += F(w) * np.clip((blur(hc, max(1, round(r / dc)), 2) - hc) / F(.35 * r), -1, 1)
    shelter = np.zeros_like(hc) - 9
    for q in (2, 4, 8, 16, 32):                               # horizon angle against the wind
        for side in (-1, 0, 1):
            dist = dc * q * (1 + side * side / 9) ** .5
            shelter = np.maximum(shelter, (shifted(hc, round(side * q / 3), -q, F(-1e4)) - hc) / F(dist))
    gx, gz = grad(h, d); fine = np.sqrt(gx * gx + gz * gz)
    gx, gz = grad(blur(h, max(1, round(14 / d)), 1), d); wide = np.sqrt(gx * gx + gz * gz)
    slope = F(.55) * fine + F(.45) * wide
    patch = refine(fbm(*[a / 330 for a in _axes(m)], seed + 74, 4), n)
    grain = refine(perlin(*[a / 23 for a in _axes(m)], seed + 75), n)
    shade = -gz / np.sqrt(1 + wide * wide)
    high = smoothstep(60, 900, h + 220 * patch)
    torn = refine(fbm(*[a / 74 for a in _axes(m)], seed + 90, 3, .6), n)       # no smooth outline to any field
    p = F(.72) + F(.34) * high + F(.20) * shade + F(.26) * patch + F(.07) * grain + F(.34) * torn - slope
    p += F(.42) * smoothstep(1.15, .6, wide)                   # gentle ground keeps what falls on it
    p += F(.62) * smoothstep(1.45, .7, fine) * smoothstep(.8, 1.5, wide) * (F(.3) + high)      # single ledges on a face
    p += fill(np.where(broad < 0, F(.22), F(.50)) * broad) + F(.26) * np.clip(fill(shelter) - F(.05), -.5, .9)
    foot = smoothstep(330, 90, h + 90 * patch) * smoothstep(.7, 1.0, wide)                 # what slid to the foot melts first: thin, patchy, never one sharp tongue
    p += (F(.42) - F(.2) * foot) * np.clip(fill(np.log1p(flow)) - F(1.05), 0, 2.4) * smoothstep(3.4, 1.6, wide)
    step = np.clip((blur(h, max(1, round(9 / d)), 1) - h) / F(4), -1, 1)       # the inner corner of a step fills, its edge is blown clean
    p += F(.55) * step * smoothstep(.85, 1.3, wide) * (1 - F(.35) * foot)
    p += F(.35) * foot * refine(fbm(*[a / 26 for a in _axes(m)], seed + 93, 3, .65), n)
    p += F(.30) * np.clip((blur(h, 2, 1) - h) / F(3.5), -1, 1) * smoothstep(.6, 1.2, wide)      # rock ribs stand clear
    p -= F(.26) * rill * smoothstep(.7, 1.3, wide)             # thin streaks where rills run down a face
    low = smoothstep(420, 120, h + 200 * patch + 30 * grain)
    p -= low * (F(.85) + F(.2) * talus)                        # thin near the sea, where scree shows through
    p = np.minimum(p, F(.12) * (h + 5 * patch - 6))            # the tide keeps the shore bare
    p = np.maximum(p, smoothstep(2, 12, ice) * 2 - 1)
    out = np.clip(F(.5) + F(.5) * p / F(.75), 0, 1)
    # Stored by world position; ledges are shifted sideways, so look up where each texel's ground came from.
    r, c = np.meshgrid(np.arange(n, dtype=F) + F(.5), np.arange(n, dtype=F) + F(.5), indexing="ij")
    u, v = c, r
    for _ in range(3):
        u, v = c - sample(t.disp[0], v, u).astype(F) / F(d), r - sample(t.disp[1], v, u).astype(F) / F(d)
    return (sample(out, v, u) * 255 + F(.5)).astype(np.uint8), sample(h, v, u).astype(F).reshape(n // 2, 2, n // 2, 2).mean((1, 3))
