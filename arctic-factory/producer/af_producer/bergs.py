"""Shapes of icebergs as fields for ``fracture``: metres inside the ice at any point, sea level at Y = 0.

Each kind is what breaks off and what the sea then makes of it: slabs that still float level, slabs that tipped or rolled,
blocks, wedges, horns, docks and arches that the waves cut, and domes that melt has rounded.
"""
import numpy as np
from .fields import F
from .fracture import Breaks, blend, contour, decimate, largest, noise3, numeric, openness, shade, soft
from .mesh import signed_volume

# kind -> (radius at sea level in metres, share of broken against melted faces, share of large pieces lost)
KINDS = {"tabular": (34.0, .8, .45), "pinnacled": (24.0, .85, .3), "tilted": (26.0, .6, .25), "blocky": (19.0, .85, .35), "wedge": (23.0, .7, .2),
         "drydock": (27.0, .45, .38), "arched": (26.0, .55, .47), "dome": (18.0, .0, .0), "castle": (30.0, .85, .5)}
WATER_SHARE = .87                                        # of the volume: ice 0.90, less for bubbles and crevasses
PLATEAU = ("tabular", "tilted", "wedge")                     # a level snow field formed their top; it breaks at the brink only


def _sides(rng, k, size, lean, squash=1.0, turn=0.0):
    """Planes around a block: (normals, distances)."""
    a = (np.arange(k) + rng.uniform(-.38, .38, k)) * 2 * np.pi / k; y = rng.uniform(*lean, k)
    n = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1)
    return n, size * rng.uniform(.70, 1, k) * np.sqrt(np.cos(a - turn) ** 2 + (squash * np.sin(a - turn)) ** 2)


def _plane(n, d):
    n = np.array([n], float); return n / np.linalg.norm(n), np.array([d], float)


def _body(*planes, at=(0, 0, 0)):
    n = np.concatenate([p[0] for p in planes]).astype(F); d = np.concatenate([p[1] for p in planes]) + n @ np.array(at, float)
    d = d.astype(F)
    def f(p):
        v = np.full(len(p), 1e9, F)
        for a, b in zip(n, d):
            np.minimum(v, b - p @ a, out=v)
        return v
    return f


def _join(a, b, k):
    """Union with a fillet of about ``k`` metres."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * F(.25)


def _tilt(x, z):
    cx, sx, cz, sz = np.cos(x), np.sin(x), np.cos(z), np.sin(z)
    return (np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])).astype(F)


def shape(kind, R, rng):
    """(field of the whole berg, direction that was up when its layers formed, height of its top)."""
    deep = _plane((0, -1, 0), 1.1 * R); up = np.array([0, 1, 0], F); u = rng.uniform
    horn = lambda x, z, half, tall, lean, k=6, top=.1: _body(_sides(rng, k, half, lean), _plane((u(-.5, .5), 1, u(-.5, .5)), tall), _plane((u(-1, 1), .9, u(-1, 1)), tall * (.82 + top)), deep, at=(x, 0, z))
    if kind == "tabular":
        tall = .42 * R; a = _body(_sides(rng, 9, .96 * R, (-.03, .10), .66, .4), _plane((.02, 1, -.03), tall), deep)
        b = _body(_sides(rng, 7, .45 * R, (-.02, .14)), _plane((-.10, 1, .06), .55 * tall), deep, at=(-.62 * R, 0, .22 * R))
        return (lambda p: np.maximum(a(p), b(p))), up, tall
    if kind in ("tilted", "wedge"):
        m = _tilt(.20, -.12) if kind == "tilted" else _tilt(.06, -.44); tall = (.40 if kind == "tilted" else .46) * R
        a = _body(_sides(rng, 8, .92 * R, (-.06, .12), .7), _plane((0, 1, 0), tall if kind == "tilted" else .30 * R), _plane((0, -1, 0), R))
        b = _body(_sides(rng, 6, .5 * R, (.0, .25)), _plane((.1, 1, .1), .55 * tall), deep, at=(.35 * R, 0, -.3 * R))
        return (lambda p: np.maximum(a(p @ m), b(p))), m[:, 1], tall * 1.4
    if kind == "blocky":
        a = _body(_sides(rng, 6, .95 * R, (-.05, .07), .8), _plane((.14, 1, .09), .74 * R), _plane((-.6, .8, .3), .78 * R), deep)
        return a, _tilt(.15, .1)[:, 1], .8 * R
    if kind == "castle":
        base = _body(_sides(rng, 10, .95 * R, (-.02, .16), .7), _plane((.03, 1, .05), .20 * R), deep); parts = [base]
        for x, z, half, tall in ((-.45, .05, .26, .78), (-.05, -.15, .22, .60), (.28, .10, .24, .92), (.60, -.05, .18, .48), (.02, .26, .17, .44)):
            parts.append(horn(x * R, z * R, half * R, tall * R, (.02, .16), 5))
        return (lambda p: np.max([f(p) for f in parts], axis=0)), up, .95 * R
    if kind == "drydock":
        base = _body(_sides(rng, 10, .95 * R, (-.02, .2), .72), _plane((.0, 1, .04), .09 * R), deep)
        left, right = horn(-.50 * R, .0, .36 * R, .82 * R, (.08, .34), 7), horn(.55 * R, .05 * R, .30 * R, .55 * R, (.05, .34), 6); ridge = horn(-.36 * R, .38 * R, .24 * R, .42 * R, (.1, .4), 6)
        def f(p):
            v = _join(_join(_join(base(p), left(p), 5), right(p), 5), ridge(p), 4)
            trough = np.sqrt(((p[:, 0] - .07 * R + .12 * p[:, 2]) / (.24 * R)) ** 2 + ((p[:, 1] - .20 * R) / (.22 * R)) ** 2)
            return np.minimum(v, (trough - 1) * .2 * R)
        return f, _tilt(.12, .1)[:, 1], .85 * R
    if kind == "arched":
        wall = _body(_sides(rng, 9, .95 * R, (.02, .2), .42, .1), _plane((.22, 1, .05), .62 * R), _plane((-.45, .9, 0), .66 * R), deep)
        foot = _body(_sides(rng, 9, .8 * R, (.0, .2), .7), _plane((0, 1, .05), .07 * R), deep); tower = horn(-.58 * R, 0, .27 * R, .9 * R, (.06, .22), 7)
        def f(p):
            v = _join(_join(wall(p), foot(p), 3), tower(p), 4); x, y = p[:, 0] - .24 * R, p[:, 1]
            hole = np.sqrt((x / (.25 * R + .10 * np.abs(p[:, 2]))) ** 2 + (np.maximum(y, -.3 * R) / (.37 * R + .06 * np.abs(p[:, 2]))) ** 2)
            return np.minimum(v, np.where(y > -.12 * R, (hole - 1) * .28 * R, 99))
        return f, _tilt(.1, -.16)[:, 1], .95 * R
    if kind == "dome":
        c = np.array([1, 1.75, 1.25], F)
        def f(p):
            p = p.copy(); p[:, 1] = np.where(p[:, 1] < 0, .3 * p[:, 1], p[:, 1]); q = p * c; r = np.sqrt((q * q).sum(1)); s = np.sqrt((((p - np.array([.45 * R, 0, .1 * R], F)) * np.array([1.9, 2.5, 1.6], F)) ** 2).sum(1))
            return _join((.93 * R - r) * .7, (.9 * R - s) * .5, 6)
        return f, _tilt(1.1, .7)[:, 1], .6 * R
    parts = [_body(_sides(rng, 10, .9 * R, (-.02, .25), .74, .2), _plane((.26, 1, .2), .16 * R), deep)]                       # pinnacled
    # two heavy spires, each ending in one slanted break, and the stump of a third
    for x, z, half, tall, k, lean, cut in ((-.24, -.03, .50, 1.02, 7, (.05, .20), (.62, 1, .22)), (.30, .04, .42, .66, 6, (.04, .18), (-.38, 1, .30)), (-.60, .16, .30, .36, 6, (.03, .2), (.10, 1, -.2))):
        parts.append(_body(_sides(rng, k, half * R, lean, .8), _plane(cut, tall * R / np.linalg.norm(cut)), _plane((-.9 * cut[0], 1, .5 * cut[2]), 1.02 * tall * R), deep, at=(x * R, 0, z * R)))
    def f(p):
        v = parts[0](p)
        for g in parts[1:]:
            v = _join(v, g(p), 2.5)
        return v
    return f, _tilt(.13, -.11)[:, 1], 1.15 * R


def submerged(p, tri):
    """Share of a closed solid's volume below Y = 0."""
    dry = p.copy(); dry[:, 1] = np.maximum(dry[:, 1], 0)
    return 1 - signed_volume(dry, tri) / signed_volume(p, tri)


def afloat(p, tri, foot):
    """Heights with the part below ``foot`` metres of water drawn out until it carries the rest."""
    lo, hi = .1, 9.0; deepen = lambda k: np.where(p[:, 1] < -foot, -foot + (p[:, 1] + foot) * k, p[:, 1])
    for _ in range(20):
        k = (lo + hi) / 2; lo, hi = (k, hi) if submerged(np.stack([p[:, 0], deepen(k), p[:, 2]], 1), tri) < WATER_SHARE else (lo, k)
    return deepen(k)


def berg(kind, seed, step, tolerances, radius=None):
    """[(points, normals, masks 0-1, triangles)] per level, closed by position. Each level comes from the one before."""
    R, broken, lost = KINDS[kind]; R = R if radius is None else radius; rng = np.random.Generator(np.random.PCG64([int(seed), 5])); whole, up, top = shape(kind, R, rng)
    d = R / 26; s = min(1.0, (R / 14) ** .75)                    # detail shrinks with the piece; so does what the waves do to it
    lines = (.10 * R, .165 * R, .235 * R) if kind in ("tilted", "pinnacled", "drydock", "arched", "dome") else (.07 * R,)
    crown = {"tabular": .42, "tilted": .40, "wedge": .30}.get(kind, 0) * R
    big, mid, small = Breaks((.30 * R, .42 * R, .27 * R), seed + 1), Breaks((3.3 * d, 6.2 * d, 2.9 * d), seed + 2), Breaks((1.5 * s, 1.7 * s, 1.4 * s), seed + 3)
    e1, e2 = rng.uniform(0, 6.28, 2)

    def below(p):
        """0 on the old snow field of a slab, 1 down its cliffs."""
        return soft(.2 * s, 1.8 * s, .97 * crown - p @ up) if kind in PLATEAU else F(1)

    def envelope(p):
        v = whole(p) + d * (1.1 * noise3(p, (13 * d,) * 3, seed + 10) + .45 * noise3(p, (5 * d,) * 3, seed + 11)) * F(1.15 - .8 * broken)
        y = p[:, 1]; dry = soft(-.5 * s, 2.5 * s, y)
        if broken < .9:                                          # melt water runs down and cuts channels
            x = p[:, 0] + 1.8 * d * noise3(p, (9 * d,) * 3, seed + 12); z = p[:, 2] + 1.8 * d * noise3(p, (9 * d,) * 3, seed + 13)
            q = np.stack([x, y * F(.12), z], -1).astype(F); deep = np.abs(noise3(q, (6.5 * d,) * 3, seed + 14)); fine = np.abs(noise3(q, (2.3 * d, 4 * d, 2.3 * d), seed + 15))
            v = v - dry * d * (1 - broken) * (2.6 * np.clip(1 - 3 * deep, 0, 1) ** 1.5 + .8 * np.clip(1 - 2.6 * fine, 0, 1))
        level = p @ up + .6 * s * noise3(p, (10 * d,) * 3, seed + 16); kept = soft(-.3, .4, noise3(p, (15 * d,) * 3, seed + 17))
        for h in lines:                                          # where the sea stood before it rolled or rose
            v = v - .75 * s * (1 - .5 * broken) * kept * dry * np.exp(-((level - h) / (.6 * s)) ** 2)
        swell = .5 + .5 * noise3(p, (11, 30, 11), seed + 18).clip(-1, 1)
        v = v - s * (.5 + 1.2 * swell) * np.exp(-((y / s - .35) / (.55 + .5 * swell)) ** 2) + 1.5 * s * np.exp(-((y / s + 2.4) / 1.5) ** 2)     # the sea undercuts it and leaves a foot
        return v.astype(F)

    def first(p):
        e = numeric(envelope, p); g = big.field(p, lambda q: envelope(q) > .035 * R * (1 + 1.5 * np.sin(q[:, 0] + e1)))
        return blend(e, g, F(lost) * soft(-3 * s, 1 * s, p[:, 1]) * below(p), .09 * R)

    def second(p):
        f = first(p); share = broken * soft(-.55, .35, noise3(p, (12 * d, 15 * d, 12 * d), seed + 20) + .5 * (broken - .5)) * soft(-.5 * s, 1.5 * s, p[:, 1]) * below(p)
        return blend(f, mid.field(p, lambda q: first(q)[0] > .45 * d * (1 + np.sin(3 * q[:, 2] + e2))), .9 * share, 2.2 * d)

    def field(p):
        f = second(p); share = (.25 + .6 * broken) * soft(.0, .55, noise3(p, (7 * d, 9 * d, 7 * d), seed + 21)) * soft(.2 * s, 1.5 * s, p[:, 1]) * (.15 + .85 * below(p))
        v, g = blend(f, small.field(p, lambda q: second(q)[0] > .25 * s), .9 * share, 1.0 * s)
        return v, g

    low, high = np.array([-1.45 * R, -1.15 * R, -1.45 * R]), np.array([1.45 * R, top + .15 * R + 2 * s, 1.45 * R])
    def grid(x, y, z):
        a = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(F); v = np.empty(len(a), F)
        for s in range(0, len(a), 1 << 20):
            v[s:s + (1 << 20)] = whole(a[s:s + (1 << 20)])
        return v.reshape(np.broadcast_shapes(x.shape, y.shape, z.shape))
    p, tri, inside = contour(grid, field, low, high, step, .09 * R + 1.2 * d + 4.1 * s)
    p, tri = largest(p, tri, max(40, len(tri) // 50)); look = openness(inside, low, step, (2.2 * s, 7.0 * s)); out = []
    p *= R / np.hypot(p[:, 0], p[:, 2]).max() * np.array([1, 0, 1]) + np.array([0, 1, 0]); p[:, 1] = afloat(p, tri, 2.5 * s)
    for tol in tolerances:
        wet = p[:, 1] < -1.5 * s
        p, tri, _ = decimate(p, tri, np.where(wet, 4 * tol + .1, tol), np.where(wet, .5 * R, max(s * 2.2, .12 * R) + 8 * tol))
        src, nrm, t = shade(p, tri); q = p[src]; near, wide = look(q, nrm); y = q[:, 1]
        fine = q.astype(F); stuff = noise3(fine, (6 * d,) * 3, seed + 30)
        cleft = soft(.55, .12, wide); scar = soft(.25, .5, noise3(fine, (11 * d, 14 * d, 11 * d), seed + 31)) * broken
        snow = soft(.62, .90, nrm[:, 1] + .10 * stuff) * (.35 if kind == "dome" else 1.0) * (.4 + .6 * soft(.15, .4, wide)) * (y > .9 * s)
        ao = np.clip(.30 + .55 * soft(.05, .5, near) + .25 * soft(.05, .45, wide), .25, 1)
        thick = np.clip(.37 + .05 * stuff + .20 * scar + .28 * cleft + (.30 if kind == "dome" else 0) + .35 * soft(1.2 * s, -.5 * s, y), .35, 1)
        out.append((q, nrm, np.clip(np.stack([snow, ao, soft(1.3 * s, .2 * s, y), thick], 1), 0, 1), t))
    return out
