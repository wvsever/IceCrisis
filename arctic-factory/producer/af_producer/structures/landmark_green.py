"""Plants of the car park in winter, as plain geometry: no cut-out textures, so that they stand shadows, distance and both backends."""
import zlib
import numpy as np
from ..mesh import unit
from .houses_snow import FLOWN, SNOW, cut, noise, smooth
from .spruce import spruce_tree, thin

BARK, LAUREL, COPPER = (.62, .56, .51), (.33, .47, .23), (.64, .35, .21)


def _dice(k, key):
    """The same numbers for a key at every level of detail."""
    return np.random.RandomState(zlib.crc32(f"{k.seed}|{k.name}|{key}".encode()))


def blades(k, root, along, out, length, width, tint, sag=0.0, tone=None, surface="foliage"):
    """Leaves or sprigs, seen from both sides: each runs from `root` along `along`, its upper side towards `out`, two triangles wide."""
    root, along = np.asarray(root, float), unit(np.asarray(along, float)).astype(float); m = len(root)
    if not m:
        return
    out = np.asarray(out, float); out = unit(out - along * (out * along).sum(1, keepdims=True) + 1e-9).astype(float); side = np.cross(along, out)
    L, W = np.broadcast_to(length, m)[:, None], np.broadcast_to(width, m)[:, None]; drop = np.array([0, -1.0, 0]) * sag * L
    p = np.stack([root, root + along * L * .42 + side * W / 2 + drop * .25, root + along * L + drop, root + along * L * .42 - side * W / 2 + drop * .25], 1)
    i = np.arange(m)[:, None] * 4; tri = np.concatenate([i + [0, 1, 2], i + [0, 2, 3]])
    c = p.reshape(-1, 3); uv = np.stack([np.zeros((m, 1)) + [0, .42, 1, .42], np.zeros((m, 1)) + [0, .5, 0, -.5]], -1) * np.stack([L, W], -1); uv = (uv + np.arange(m)[:, None, None] * (.37, .61) % 64).reshape(-1, 2)
    back = c - np.repeat(thin(p, out), 4, 0); n = np.repeat(out, 4, 0) + np.stack([0 * side, side, 0 * side, -side], 1).reshape(-1, 3) * .6; tone = np.ones(m) if tone is None else tone
    # One colour a call, so leaves of like brightness go together.
    for lo, hi in ((0, .9), (.9, 1.1), (1.1, 9)):
        pick = (tone >= lo) & (tone < hi)
        if pick.any():
            face = np.concatenate([tri[np.nonzero(pick)[0] + m * q] for q in range(2)]); t = tuple(float(x) for x in np.clip(np.array(tint) * tone[pick].mean(), 0, 1))
            k.add(c, face, n, uv, surface, t, .2); k.add(back, face[:, ::-1], -n, uv, surface, tuple(x * .8 for x in t), .2)


def spruce(k):
    spruce_tree(k, 15.5, 3.35, "tall"); k.bank([(-.9, 0, .1), (.9, 0, -.1)], 2.4, .40, "foot")


def spruce_old(k):
    """The tallest behind the yard: 22 metres, narrow for its height."""
    first = len(k.chunks); k.bank([(-1.0, 0, .1), (1.0, 0, -.1)], 2.8, .42, "foot")
    spruce_tree(k, 22.0, 4.1, "old", reserved_triangles=sum(len(c[6]) for c in k.chunks[first:]))


def spruce_small(k):
    spruce_tree(k, 6.4, 1.75, "small"); k.bank([(-.6, 0, .1), (.6, 0, -.1)], 1.7, .32, "foot")


def spruce_broad(k):
    """Shorter mature spruce with a broader crown relative to its height."""
    first = len(k.chunks)
    k.bank([(-.8, 0, .1), (.8, 0, -.1)], 2.2, .38, "foot")
    reserved = sum(len(c[6]) for c in k.chunks[first:])
    spruce_tree(k, 12.4, 3.0, "broad-mature", reserved_triangles=reserved)


def spruce_young_narrow(k):
    """Young, slender spruce with its own branch and snow-cushion seed."""
    first = len(k.chunks)
    k.bank([(-.45, 0, .1), (.45, 0, -.1)], 1.4, .26, "foot")
    reserved = sum(len(c[6]) for c in k.chunks[first:])
    spruce_tree(k, 5.2, 1.12, "narrow-young", reserved_triangles=reserved)


def beech_full(k):
    """The great copper beech beside the yard: the same kind of tree, with the dark red crown of the real one still on it."""
    beech(k, "beech-full", .97, .8, 40.0, (.74, .25, .19), 1.55)


def beech_trunk_grid(k, key):
    """Asymmetric buttress taper, sampled at the existing five trunk rings.

    Use a separate random stream so the crown's branch and leaf seeds do not
    move. Angular variation fades into the original upper trunk connection.
    """
    height = np.array([-1.2, 0., .7, 1.6, 2.3])
    nominal = np.array([.95, .78, .60, .54, .50])
    amplitude = np.array([.19, .17, .10, .045, 0.])
    phase = _dice(k, key + "|root-flare").uniform(0, 2 * np.pi, 3)
    sides = (18, 9, 5)[k.detail]
    # Same outward winding as Kit.lathe around the positive Y axis.
    angle = np.radians(7.) + np.arange(sides) * 2 * np.pi / sides
    lobe = (.68 * np.cos(3 * angle + phase[0])
            + .32 * np.cos(2 * angle + phase[1]))
    radius = nominal[:, None] * (1 + amplitude[:, None] * lobe[None])
    bow = np.array([0., .035, .045, .025, 0.])
    x = radius * np.cos(angle) + bow[:, None] * np.cos(phase[2])
    z = -radius * np.sin(angle) + bow[:, None] * np.sin(phase[2])
    return np.stack([x, np.broadcast_to(height[:, None], x.shape), z], axis=-1)


def _beech_branch_taper(n, level):
    """Restrained collar swelling at major branch origins, no extra rings."""
    t = np.linspace(0., 1., n + 1)
    taper = 1 - .45 * t
    if level in (1, 2):
        taper += .12 * (1 - t) ** 4
    return taper


def beech(k, key="beech", most=.8, least=.12, high=17.0, copper=COPPER, leaf=1.0):
    """A very large copper beech. It is bare but for the brown leaves that beeches keep low in the crown all winter, and rime lies on every limb.
    `most`, `least`: the share of twigs with leaves low in the crown and at its top, which it reaches about `high` metres up; `leaf`: how large they are."""
    d = k.detail; r = _dice(k, key); ends, grey = [], (.74, .73, .71)
    def limb(a, way, long, thick, level):
        """A bending branch; returns the points along it."""
        full = 6 if level < 3 else 3; p = [np.array(a, float)]; way = np.array(way, float)
        for _ in range(full):
            way = way / np.linalg.norm(way) + np.array([(r.rand() - .5) * .42, .13, (r.rand() - .5) * .42]); way /= np.linalg.norm(way); p.append(p[-1] + way * long / full)
        p = p[::(1, 2, 3)[d]] if level < 3 else p[::(1, 3, 3)[d]]; n = len(p) - 1       # coarser levels skip points of the same limb
        sides = ((12, 8, 6, 4, 3), (7, 5, 3, 3, 3), (5, 3, 3, 3, 3))[d][level]; ring = _beech_branch_taper(n, level)
        if level < (5, 3, 2)[d]:
            up = np.array(p); f = np.gradient(up, axis=0); f = unit(f).astype(float); u = unit(np.cross(f, (.31, .1, .95))).astype(float); v = np.cross(f, u); t = np.arange(sides) * 2 * np.pi / sides
            g = up[:, None] + (np.cos(t)[None, :, None] * u[:, None] + np.sin(t)[None, :, None] * v[:, None]) * (thick * ring)[:, None, None]
            k.grid(g, "foliage", grey if level < 2 else tuple(x * .72 for x in grey), .2, crease=70, close=True)
            if level in (1, 2, 3) and d == 0:                         # snow along the top of it
                m = np.linspace(-1, 1, 4); h = thick * ring; s = unit(np.cross(f, (0, 1, 0))).astype(float); flat = np.clip(1.15 - np.abs(f[:, 1]), 0, 1)
                q = up[:, None] + s[:, None] * (m * .95)[None, :, None] * h[:, None, None]; q[..., 1] += h[:, None] * (.55 + .75 * (1 - m ** 2)) * flat[:, None] + (.03 * flat - .03)[:, None]; k.grid(q.transpose(1, 0, 2)[::-1], SNOW, FLOWN, .1, crease=80)
        return p, way
    def grow(a, way, long, thick, level):
        p, way = limb(a, way, long, thick, level)
        if level == 4:
            ends.append((p[-1], way, level)); return
        kids = (9, 5, 4, 3)[level]
        for i in range(kids):
            s = (.34 + .66 * (i + 1) / kids) if level else (.30 + .70 * (i + 1) / kids); j = min(len(p) - 2, int(s * (len(p) - 1) - 1e-6)); at = p[j] + (p[j + 1] - p[j]) * (s * (len(p) - 1) - j)
            turn = 2.4 * i + r.rand() * 1.2 + level; wide = (1.15, .95, 1.0, 1.1)[level]; q = unit(np.cross(way, (np.cos(turn), .2, np.sin(turn)))).astype(float)
            grow(at, way * (1 - .25 * wide) + q * wide + np.array([0, .12, 0]), long * ((.92, .60, .56, .52)[level]) * (.75 + .45 * r.rand()), thick * (.46, .52, .5, .5)[level] * (.85 + .3 * r.rand()), level + 1)
    k.grid(beech_trunk_grid(k, key), "foliage", grey, .2, crease=35., close=True)
    grow((0, 2.2, 0), (.03, 1, .02), 7.0, .50, 0)
    # Twigs, and the leaves that hold on.
    tip, way = np.array([e[0] for e in ends]), np.array([e[1] for e in ends]); each = (9, 3, 1)[d]; tip, way = np.repeat(tip, each, 0), np.repeat(way, each, 0); z = r.rand(len(tip), 6)
    blades(k, tip - way * z[:, :1] * .5, way + (z[:, 1:4] - .5) * 1.7, (z[:, 3:6] - .5) + (0, .8, 0), (.55, .9, 1.9)[d] * (.6 + .8 * z[:, 4]), (.035, .07, .20)[d], tuple(x * .5 for x in BARK), .05, .8 + .4 * z[:, 5])
    keep = z[:, 0] < np.clip(1.15 - tip[:, 1] / high, least, most); each = (7, 2, 1)[d]; at, go = np.repeat(tip[keep], each, 0), np.repeat(way[keep], each, 0); z = r.rand(len(at), 6)
    blades(k, at + (z[:, :3] - .5) * .8, go * .4 + (z[:, 1:4] - .5) * 1.8 + (0, -.5, 0), z[:, 3:6] - .5 + (0, .55, 0), (.14, .30, .6)[d] * leaf * (.7 + .6 * z[:, 4]), (.085, .20, .42)[d] * leaf, copper, .1, .7 + .6 * z[:, 5])
    k.bank([(-1.6, 0, .2), (0, 0, -.9), (1.6, 0, .1)], 2.0, .5, "foot")


def hedge_snow_coverage(k, x, q):
    """Signed snow coverage across a four-metre hedge crown.

    A sheltered ridge, wind-scoured pockets and thin outer edges expose
    evergreen foliage. At segment ends the pattern converges so adjacent
    hedge sections still meet. q runs from -1 to 1 across the crown.
    """
    inner = smooth(0, .55, 2.0 - np.abs(x))
    broad = (noise(k, "hedge-cover", x / .65 + 50, q / .55 + 50) - .5) * inner
    detail = (noise(k, "hedge-cover-fine", x / .22 + 50, q / .27 + 50) - .5) * inner
    pocket = np.exp(-((x - .45) / .65) ** 2 - ((q + .22) / .8) ** 2) * inner
    return .25 + .60 * broad + .25 * detail - .55 * np.abs(q) ** 2 - .85 * pocket


def hedge_side_offset(k, x, y, side):
    """Metre-scale crown irregularity shared by all LODs, fading at segment seams."""
    x, y, side = np.asarray(x), np.asarray(y), np.asarray(side)
    phase = np.where(side > 0, k.rand("hedge-phase-positive", 0, 6.28),
                     k.rand("hedge-phase-negative", 0, 6.28))
    fade = smooth(0, .45, 2.0 - np.abs(x))
    return fade * (.060 * np.sin(x * 4.1 + y * 3.2 + phase)
                   + .025 * np.sin(x * 9.3 - y * 5.0 + phase))


def hedge_core(k):
    """Recessed, rounded foliage mass; individual leaves conceal this at close range.

    Retain the nominal four-metre segment and buried foundation while
    rounding the top shoulders and varying the sides without seam steps.
    """
    d = k.detail
    x = np.linspace(-1.92, 1.92, (25, 13, 7)[d])
    t = np.arange((24, 12, 8)[d]) * 2 * np.pi / (24, 12, 8)[d]
    c, s = np.cos(t), np.sin(t)
    y = -.025 + 1.225 * np.sign(c) * np.abs(c) ** .55
    z = .35 * np.sign(s) * np.abs(s) ** .55
    X, Y = np.broadcast_arrays(x[:, None], y[None, :])
    Z = z[None, :] + np.sign(s)[None, :] * np.abs(s)[None, :] * hedge_side_offset(
        k, X, Y, np.sign(s)[None, :])
    rings = np.stack([X, Y, Z], -1)
    ends = np.array([[-1.98, -.025, 0], [1.98, -.025, 0]])
    rings = np.concatenate([np.broadcast_to(ends[0], (1, len(t), 3)),
                            rings, np.broadcast_to(ends[1], (1, len(t), 3))])
    with k.using(snow=.05):
        k.grid(rings, "foliage", (.045, .072, .032), .2, crease=80, close=True)


def hedge(k):
    """Clipped laurel with individually modelled leaves and patchy crown snow."""
    d = k.detail; r = _dice(k, "hedge"); L, W, H = 4.0, .95, 1.35
    hedge_core(k)
    n = (5200, 1500, 90)[d]; z = r.rand(n, 8); way = np.where(z[:, 0] < .46, 0, np.where(z[:, 0] < .92, 1, np.where(z[:, 0] < .96, 2, 3)))
    face = np.array([(0, 0, -1), (0, 0, 1), (1, 0, 0), (-1, 0, 0)], float)[way]; u = (z[:, 1] - .5) * np.where(way < 2, L, W); across = np.array([(1, 0, 0), (1, 0, 0), (0, 0, 1), (0, 0, 1)], float)[way]
    half = np.where(way < 2, W, L) / 2; at = face * (half - .10 + .07 * z[:, 2])[:, None] + across * u[:, None]; at[:, 1] = .03 + (H - .16) * z[:, 3]
    # Move side shoots with the same low-frequency shape as their sheltered core.
    at[:, 2] += np.where(way < 2, face[:, 2] * hedge_side_offset(k, at[:, 0], at[:, 1], face[:, 2]), 0)
    with k.using(snow=.15):
        blades(k, at, face * .55 + across * (z[:, 4:5] - .5) * 1.7 + np.stack([0 * u, z[:, 5] * 1.0 - .2, 0 * u], 1), face * .6 + (0, .8, 0), (.13, .22, .7)[d] * (.7 + .6 * z[:, 6]), (.062, .13, .40)[d], LAUREL, .25, .65 + .75 * z[:, 7])
    # The exposed crown needs foliage of its own; previously the solid
    # dark body was completely hidden beneath a continuous snow sheet.
    top_count = (1100, 300, 18)[d]
    top = _dice(k, "hedge-crown").rand(top_count, 7)
    at = np.stack([(top[:, 0] - .5) * (L - .14),
                   H - .055 + .035 * top[:, 1],
                   (top[:, 2] - .5) * (W - .13)], 1)
    angle = top[:, 3] * 2 * np.pi
    along = np.stack([np.cos(angle), .15 + .35 * top[:, 4], np.sin(angle)], 1)
    with k.using(snow=.08):
        blades(k, at, along, np.tile((0, 1, 0), (top_count, 1)),
               (.12, .19, .40)[d] * (.7 + .6 * top[:, 5]),
               (.058, .10, .22)[d], LAUREL, .16, .8 + .5 * top[:, 6])
    # Clip the snow to a signed coverage field. The curved perimeter and
    # short exposed edges show snow depth without a blanket-like silhouette.
    m = ((72, 19), (28, 9), (9, 5))[d]
    X, Q = np.meshgrid(np.linspace(-L / 2, L / 2, m[0]), np.linspace(1, -1, m[1]))
    g = hedge_snow_coverage(k, X, Q)
    inner = smooth(0, .55, L / 2 - np.abs(X))
    rim = (noise(k, "hedge-rim", X / .28 + 50, Q * 2 + 50) - .5) * inner
    Z = Q * (W / 2 + .055) + .05 * rim
    base = np.stack([X, np.full_like(X, H - .07), Z], -1)
    h = H - .045 + .19 * smooth(0, .55, g) + .035 * rim * smooth(0, .3, g)
    cut(k, np.stack([X, h, Z], -1), base, g, round_=.7)
    k.bank([(-L / 2, 0, -W / 2 - .05), (L / 2, 0, -W / 2 - .05)], .8, .28, "f", taper=False); k.bank([(-L / 2, 0, W / 2 + .05), (L / 2, 0, W / 2 + .05)], .8, .3, "b", taper=False)
