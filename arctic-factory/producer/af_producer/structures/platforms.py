"""AF-PLATFORM-001: offshore installations. A concrete gravity platform, a jack-up drilling rig and a small wellhead platform.

Thousands of thin members make these objects, so `bars` and `quads` draw whole batches in one call. A material is a
tuple (surface, tint, wear). A `wall frame` has x to the right seen from outside, y up and +z outwards.
"""
from contextlib import contextmanager
import numpy as np
from .kit import Part, _basis, _v

GREY, LIGHT, SLATE, DARK = (.50, .52, .52), (.66, .67, .65), (.33, .39, .43), (.17, .185, .19)
OFF, YELLOW, RED, ORANGE = (.78, .77, .72), (.70, .50, .11), (.56, .185, .11), (.78, .27, .06)
GREEN, SAND, BLUE, BLACK = (.33, .41, .37), (.62, .58, .49), (.20, .29, .36), (.05, .055, .06)
PANE = (.10, .14, .17)


def S(c, wear=.25):
    return "painted-steel", c, wear


def C(c, wear=.14):
    return "corrugated", c, wear


GALV = ("metal", (.62, .64, .64), .3)
GRATE = ("metal", (.40, .42, .42), .35)
SAFE = S(YELLOW, .28)
PIPES = (S(LIGHT), S(GREY), GALV, S(SAND), S(GREEN), S((.58, .22, .13)), GALV, S(LIGHT, .35))
CLADS = (C(LIGHT), C(GREY), S(OFF), C(SLATE), C(SAND), S(GREY), C((.56, .60, .60)), C(GREEN))


# ---- batches -------------------------------------------------------------------------------------------------------
def bars(k, segs, w, m, sides=4, h=None, caps=False, w2=None, cut=None, to=2, up=(0, 1, 0), keep=False):
    """Straight bars from a to b. Four sides: w wide, h high. Other: diameter w. `to`: coarsest level that shows them;
    `keep`: the same shape at every level."""
    s = np.asarray(segs, np.float64).reshape(-1, 2, 3)
    if k.detail > to or not len(s):
        return
    w = np.broadcast_to(np.asarray(w, float), len(s)); h = w if h is None else np.broadcast_to(np.asarray(h, float), len(s))
    ratio = np.ones(len(s)) if w2 is None else np.broadcast_to(np.asarray(w2, float), len(s)) / w
    if k.detail and not keep:
        big = max(w.max(), h.max())
        sides = (4 if big > (.35, .8)[k.detail - 1] else 3) if sides <= 6 else max((6, 5)[k.detail - 1], sides // (2, 3)[k.detail - 1])
        caps = caps and big > (.3, 1)[k.detail - 1]
    if cut and k.detail == 0 and w2 is None:
        n = np.maximum(1, np.ceil(np.linalg.norm(s[:, 1] - s[:, 0], axis=1) / cut)).astype(int)
        i = np.repeat(np.arange(len(s)), n); j = np.concatenate([np.arange(q) for q in n])[:, None]; q = n[i][:, None]
        d = s[i, 1] - s[i, 0]; s = np.stack([s[i, 0] + d * j / q, s[i, 0] + d * (j + 1) / q], 1); w, h, ratio = w[i], h[i], ratio[i]
    f = s[:, 1] - s[:, 0]; L = np.linalg.norm(f, axis=1); ok = L > 1e-4
    s, f, L, w, h, ratio = s[ok], f[ok] / L[ok, None], L[ok], w[ok], h[ok], ratio[ok]
    u0 = np.where(np.abs(f @ _v(up))[:, None] > .97, (0, 0, 1.) if abs(up[2]) < .9 else (0, 1., 0), _v(up))
    r = np.cross(f, u0); r /= np.linalg.norm(r, axis=1, keepdims=True); u = np.cross(r, f)
    if sides == 4:
        q = np.array([(1, -1), (1, 1), (-1, 1), (-1, -1)]) / 2
    else:
        t = (np.arange(sides) + .25) * 2 * np.pi / sides; q = np.stack([np.cos(t), np.sin(t)], 1) * (.6 if sides == 3 else .5)
    c = q[None, :, 0, None] * r[:, None] * w[:, None, None] - q[None, :, 1, None] * u[:, None] * h[:, None, None]
    A, B = s[:, :1] + c, s[:, 1:] + c * ratio[:, None, None]
    n, S_ = len(s), sides; j1 = (np.arange(S_) + 1) % S_
    across = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(c[:, j1] - c, axis=2), 1)], 1) + (s[:, 0].sum(1) % 4)[:, None]
    at = (s[:, 0] * f).sum(1); upright = np.abs(f[:, 1]) > .7; sign = np.where(f[:, 1] > 0, -1, 1)

    def uv(a, l):                                                # streaks run down upright bars and across level ones
        l = np.broadcast_to(l[:, None], a.shape)
        return np.where(upright[:, None, None], np.stack([a, l * sign[:, None]], -1), np.stack([l, a], -1))
    if S_ < 5:
        p = np.stack([A, A[:, j1], B[:, j1], B], 2).reshape(-1, 3)
        nn = np.repeat(np.cross(c[:, j1] - c, f[:, None]), 4, 1).reshape(-1, 3)
        t = np.stack([uv(across[:, :-1], at), uv(across[:, 1:], at), uv(across[:, 1:], at + L), uv(across[:, :-1], at + L)], 2).reshape(-1, 2)
        i = np.arange(n * S_)[:, None] * 4; k.add(p, np.concatenate([i + (0, 1, 2), i + (0, 2, 3)]), nn, t, *m)
    else:
        j = np.arange(S_ + 1) % S_; p = np.stack([A[:, j], B[:, j]], 1).reshape(-1, 3)
        nn = np.stack([c[:, j], c[:, j]], 1).reshape(-1, 3); t = np.stack([uv(across, at), uv(across, at + L)], 1).reshape(-1, 2)
        i = (np.arange(n)[:, None] * 2 * (S_ + 1) + np.arange(S_)).reshape(-1, 1); e = S_ + 1
        k.add(p, np.concatenate([i + (0, 1, e + 1), i + (0, e + 1, e)]), nn, t, *m)
    if caps:
        fan = np.array([(0, i, i + 1) for i in range(1, S_ - 1)]); i = np.arange(n)[:, None, None] * S_
        flat = np.stack([(c * r[:, None]).sum(2), (c * u[:, None]).sum(2)], -1).reshape(-1, 2) + np.repeat(across[:, :1], S_, 0)
        k.add(B.reshape(-1, 3), i + fan, np.repeat(f, S_, 0), flat, *m); k.add(A.reshape(-1, 3), i + fan[:, ::-1], np.repeat(-f, S_, 0), flat, *m)


def boxes(k, items, m, to=2, caps=True):
    """Small boxes (x, y, z, sx, sy, sz) given by their centres."""
    q = np.asarray(items, float).reshape(-1, 6)
    if len(q) and k.detail <= to:
        up = np.zeros((len(q), 3)); up[:, 1] = q[:, 4] / 2
        bars(k, np.stack([q[:, :3] - up, q[:, :3] + up], 1), q[:, 3], m, 4, q[:, 5], caps, keep=True)


def quads(k, points, m, to=2):
    """Flat rectangles, four points each, counter-clockwise seen from outside."""
    p = np.asarray(points, float).reshape(-1, 4, 3)
    if not len(p) or k.detail > to:
        return
    n = np.cross(p[:, 1] - p[:, 0], p[:, 3] - p[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True)
    level = np.abs(n[:, 1]) > .7
    r = np.where(level[:, None], (1., 0, 0), np.cross((0, 1., 0), n)); r /= np.linalg.norm(r, axis=1, keepdims=True)
    v = np.where(level[:, None], (0, 0, 1.), np.cross(r, n)); v = np.where((v[:, 1] > 1e-6)[:, None], -v, v)
    i = np.arange(len(p))[:, None] * 4
    k.add(p.reshape(-1, 3), np.concatenate([i + (0, 1, 2), i + (0, 2, 3)]), np.repeat(n, 4, 0),
          np.stack([(p * r[:, None]).sum(2), (p * v[:, None]).sum(2)], -1).reshape(-1, 2), *m)


def rect(x0, y0, x1, y1, z=0.0):
    return (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)


@contextmanager
def wall(k, x0, x1, y, z0, z1, face):
    """Wall frame on one side of a block; gives the length of the wall."""
    p, yaw, L = {"-z": ((x1, y, z0), 180, x1 - x0), "+z": ((x0, y, z1), 0, x1 - x0),
                 "+x": ((x1, y, z1), 90, z1 - z0), "-x": ((x0, y, z0), -90, z1 - z0)}[face]
    with k.at(p, yaw):
        yield L


def ibeams(k, segs, width, depth, m, cut=None, to=2):
    """I-sections hanging from the given axis (top centre)."""
    s = np.asarray(segs, float).reshape(-1, 2, 3)
    if k.detail:
        return bars(k, s - (0, depth / 2, 0), width * .6, m, 4, depth, to=to)
    t = max(.03, depth * .06)
    bars(k, s - (0, t / 2, 0), width, m, 4, t, cut=cut); bars(k, s - (0, depth - t / 2, 0), width, m, 4, t, cut=cut)
    bars(k, s - (0, depth / 2, 0), t * .7, m, 4, depth - 2 * t, cut=cut)


def lattice(k, a, b, wa, wb, bays, chord, brace, m, n=4, up=(0, 1, 0), cross=True, coarse=(2, 4), levels=None, girts=True):
    """Square (n=4) or triangular (n=3, one chord up) truss from a to b; wa, wb: widths of the faces. Returns its nodes."""
    a, b = _v(a), _v(b); r, u, f = _basis(b - a, up)
    q = np.array([(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]) if n == 4 else np.array([(-.5, -.2887), (.5, -.2887), (0, .5774)])
    bays = max(1, int(np.ceil(bays / (1, *coarse)[k.detail])))
    t = np.linspace(0, 1, bays + 1) if levels is None or k.detail else np.asarray(levels, float); bays = len(t) - 1
    wa, wb = np.broadcast_to(wa, 2), np.broadcast_to(wb, 2)
    w = wa + (wb - wa) * t[:, None]
    P = a + (b - a) * t[:, None, None] + (q[None, :, 0] * w[:, :1])[..., None] * r + (q[None, :, 1] * w[:, 1:])[..., None] * u
    j1 = (np.arange(n) + 1) % n; fat = (1, 1.15, 1.5)[k.detail]
    bars(k, np.stack([P[0], P[-1]], 1), chord * fat, m, 4 if chord < .3 else 8)
    if girts:
        g = P if k.detail < 2 else P[[0, -1]]
        bars(k, np.stack([g, g[:, j1]], 2), brace * fat, m, 4 if brace > .12 else 3)
    even = (np.arange(bays) % 2 == 0)[:, None, None]
    d1, d2 = np.stack([P[:-1], P[1:, j1]], 2), np.stack([P[:-1, j1], P[1:]], 2)
    if cross and k.detail == 0:
        bars(k, np.concatenate([d1, d2]), brace, m, 4 if brace > .12 else 3)
    else:
        bars(k, np.where(even[..., None], d1, d2), brace * fat, m, 4 if brace > .12 else 3)
    return P


# ---- access and small parts ----------------------------------------------------------------------------------------
def rail(k, points, m=SAFE, height=1.1, closed=False, toe=True):
    p = [_v(q) for q in points]; pairs = list(zip(p, p[1:] + (p[:1] if closed else [])))
    if k.detail == 2 or not pairs:
        return
    up = _v((0, 1, 0)); posts = []
    for a, b in pairs:
        n = max(1, int(round(np.linalg.norm(b - a) / (1.7, 4.5)[k.detail])))
        posts += [a + (b - a) * i / n for i in range(n + 1)]
    lift = lambda h: [(a + up * h, b + up * h) for a, b in pairs]
    bars(k, lift(height), (.055, .075)[k.detail], m, (4, 3)[k.detail]); bars(k, lift(height * .52), .042, m, 3)
    bars(k, [(q, q + up * height) for q in posts], .055, m, 3)
    if toe:
        bars(k, lift(.09), .012, m, 4, .15, to=0)


def stairs(k, a, b, width=.9, m=GALV, sides="both"):
    """Straight flight from a (bottom) to b (top)."""
    a, b = _v(a), _v(b); d = b - a; flat = d * (1, 0, 1); r = np.cross(flat / np.linalg.norm(flat), (0, 1, 0)) * width / 2
    if k.detail == 2:
        return bars(k, [(a, b)], width, m, 4, .12)
    n = max(2, int(round(d[1] / .21)))
    bars(k, [(a + r, b + r), (a - r, b - r)], .05, SAFE, 4, .24)
    if k.detail == 0:
        s = [a + d * (i + .5) / n for i in range(n)]; bars(k, [(q - r, q + r) for q in s], .26, m, 4, .035)
    else:
        bars(k, [(a, b)], width, m, 4, .05)
    for q in {"both": (1, -1), "right": (1,), "left": (-1,)}[sides]:
        rail(k, [a + r * q, b + r * q], toe=False)


def stair_tower(k, x, z, y0, y1, storey=3.2, size=(5.2, 2.4), key="tower", m=S(LIGHT, .3)):
    """Open tower with flights to and fro, long side along local x."""
    n = max(1, int(round((y1 - y0) / storey))); h = (y1 - y0) / n; lx, lz = size
    with k.at((x, y0, z)):
        c = [(sx * lx / 2, sz * lz / 2) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        bars(k, [((a, 0, b), (a, n * h + 1.1, b)) for a, b in c], .2, m)
        for i in range(n + 1):
            y = i * h; s = 1 if i % 2 else -1
            bars(k, [((*c[j][:1], y, c[j][1]), (c[j - 1][0], y, c[j - 1][1])) for j in range(4)], .12, m, 4, .2, to=1)
            boxes(k, [(s * (lx / 2 - .6), y, 0, 1.2, .06, lz)], GRATE)
            rail(k, [(s * (lx / 2 - 1.2), y, -lz / 2), (s * lx / 2, y, -lz / 2), (s * lx / 2, y, lz / 2), (s * (lx / 2 - 1.2), y, lz / 2)])
            if i < n:
                stairs(k, (s * (lx / 2 - 1.2), y, -s * lz / 4), (-s * (lx / 2 - 1.2), y + h, -s * lz / 4), lz / 2 - .15)
                bars(k, [((c[0][0], y, c[0][1]), (c[1][0], y + h, c[1][1])), ((c[2][0], y, c[2][1]), (c[3][0], y + h, c[3][1]))], .09, m, 3, to=1)


def ladder(k, height, cage=True, m=SAFE):
    """Ladder in a wall frame at x = 0, standing .22 off the wall."""
    z = .22
    if k.detail == 2 and height > 5:
        bars(k, [((0, 0, z), (0, height + 1, z))], .3, m, 4)
    bars(k, [((s, 0, z), (s, height + 1, z)) for s in (-.23, .23)], (.06, .1, .1)[k.detail], m, 4, to=1)
    bars(k, [((-.23, y, z), (.23, y, z)) for y in np.arange(.3, height, .3)], .03, GALV, 3, to=0)
    bars(k, [((s, y, 0), (s, y, z)) for s in (-.23, .23) for y in np.arange(.5, height, 2.4)], .05, m, 3, to=0)
    if cage and height > 3.5 and k.detail == 0:
        a = np.radians([-20, 35, 90, 145, 200]); arc = np.stack([.38 * np.cos(a), np.zeros(5), z + .1 + .62 * np.sin(a).clip(-.2)], 1)
        ys = np.arange(2.3, height + .9, 1.3)
        bars(k, [(p + (0, y, 0), q + (0, y, 0)) for y in ys for p, q in zip(arc, arc[1:])], .045, m, 3)
        bars(k, [(p + (0, 2.3, 0), p + (0, ys[-1], 0)) for p in arc], .035, m, 3)


def gallery(k, L, y=0.0, depth=1.6, rails=True, ends=(True, True), knee=True, slab=.07, hole=()):
    """Grating walkway along a wall frame, on brackets. `hole`: (x0, x1) stretches without a rail."""
    boxes(k, [(L * (i + .5) / 8, y - slab / 2, depth / 2, L / 8, slab, depth) for i in range(8)] if k.detail == 0 else
          [(L / 2, y - slab / 2, depth / 2, L, slab, depth)], GRATE, caps=True)
    bars(k, [((0, y - .1, depth - .04), (L, y - .1, depth - .04))], .06, SAFE, 4, .2, to=1)
    n = max(1, int(round(L / 3))); xs = [L * i / n for i in range(n + 1)]
    if knee:
        bars(k, [((x, y - .13, 0), (x, y - .13, depth)) for x in xs], .1, S(GREY), 4, .16, to=0)
        bars(k, [((x, y - depth * .8, 0), (x, y - .16, depth - .1)) for x in xs], .09, S(GREY), 4, to=1)
    bars(k, [((0, y - .1, z), (L, y - .1, z)) for z in np.arange(.4, depth - .2, .5)], .03, GALV, 4, .08, to=0)
    if rails:
        z = depth - .05; cuts = [0] + [v for h in hole for v in h] + [L]
        for i in range(0, len(cuts), 2):
            a, b = cuts[i], cuts[i + 1]
            path = [(a, y, z), (b, y, z)]
            if a == 0 and ends[0]:
                path = [(0, y, .1)] + path
            if b == L and ends[1]:
                path += [(L, y, .1)]
            if b - a > .3:
                rail(k, path)


def run(k, points, r, m, key="", flange=8.0, sides=None):
    """Process pipe with bends and, on longer straights, flanges and valves."""
    if r < (0, .085, .3)[k.detail]:
        return
    p = [_v(q) for q in points]; q = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        d, e = a - b, c - b; ld, le = np.linalg.norm(d), np.linalg.norm(e); t = min(3 * r, ld * .45, le * .45)
        if k.detail == 0 and r > .05:
            s, g = b + d / ld * t, b + e / le * t; q += [s, (s + g) / 4 + b / 2, g]
        else:
            q.append(b)
    q.append(p[-1])
    k.pipe(q, r, *m, sides=sides or ((10 if r > .25 else 8 if r > .16 else 6 if r > .09 else 5), 5 if r > .2 else 3, 4)[k.detail], caps=k.detail == 0)
    if k.detail or not flange:
        return
    rings, valves = [], []
    for i, (a, b) in enumerate(zip(p, p[1:])):
        L = np.linalg.norm(b - a); d = (b - a) / L
        for j in range(int(L / flange + .5)):
            c = a + d * L * (j + k.rand(f"fl{key}{i}{j}", .3, .7)) / int(L / flange + .5)
            rings.append((c - d * .07, c + d * .07))
            if r > .08 and k.rand(f"va{key}{i}{j}") < .4:
                valves.append((c + d * .07, c + d * (.07 + 2.6 * r), d))
    bars(k, rings, r * 3.1, m, 8, caps=True)
    if valves:
        bars(k, [v[:2] for v in valves], r * 2.8, S(SLATE), 6, caps=True)
        up = [_v((0, 1, 0)) if abs(v[2][1]) < .5 else _v((0, 0, 1)) for v in valves]
        mid = [(v[0] + v[1]) / 2 for v in valves]
        bars(k, [(c, c + u * (r * 2 + .35)) for c, u in zip(mid, up)], .07, S(SLATE), 3)
        bars(k, [(c + u * (r * 2 + .3), c + u * (r * 2 + .36)) for c, u in zip(mid, up)], r * 2 + .25, S(RED), 8, caps=True)


def tray(k, a, b, w=.5, m=GALV, to=1):
    """Cable tray with side rails, rungs and a bundle of cables."""
    a, b = _v(a), _v(b); r, u, f = _basis(b - a); L = np.linalg.norm(b - a); r = r * w / 2
    if k.detail:
        return bars(k, [(a, b)], w, m, 4, .1, to=to)
    bars(k, [(a + r, b + r), (a - r, b - r)], .03, m, 4, .12)
    n = max(1, int(L / 1.1)); bars(k, [(a + f * L * i / n - r - u * .04, a + f * L * i / n + r - u * .04) for i in range(n + 1)], .05, m, 4, .03)
    bars(k, [(a + r * s, b + r * s) for s in (-.55, .5)], w * .34, ("moulded", BLACK, .2), 4, .07)


def lamp(k, points, out=(0, 0, 1), to=0):
    """Floodlights on short arms at points on a wall."""
    o = _v(out)
    for p in points if k.detail <= to else ():
        p = _v(p); q = p + o * .5 + (0, .15, 0)
        bars(k, [(p, q)], .05, GALV, 3); bars(k, [(q, q + o * .16 - (0, .16, 0))], .42, S(DARK), 4, .3, caps=True)
        c = q + o * .165 - (0, .165, 0); bars(k, [(c, c + o * .02 - (0, .02, 0))], .34, ("glass", (.75, .75, .68), .6), 4, .22, caps=True)


def drift(k, x0, x1, z0, z1, y, h, key, lean=0.0):
    """Modelled snow on a deck: a low lumpy sheet that runs out to nothing. `lean` piles it towards +z (1) or -z (-1)."""
    if k.detail == 2:
        return
    step = (.95, 2.4)[k.detail]; nx, nz = [max(4, int(np.ceil(s / step))) + 1 for s in (x1 - x0, z1 - z0)]
    def top(X, Z):
        u, v = (X - x0) / (x1 - x0), (Z - z0) / (z1 - z0); f = 0
        for i, (l, g) in enumerate(((7.1, .5), (3.3, .3), (1.7, .2))):
            t = k.rand(f"{key}a{i}", 0, 6.28)
            f = f + g * np.sin((X * np.cos(t) + Z * np.sin(t)) * 6.28 / l
                + k.rand(f"{key}b{i}", 0, 6.28)) * np.cos((Z * np.cos(t) - X * np.sin(t)) * 5 / l + t)
        e = np.minimum(np.minimum(u, 1 - u) * (x1 - x0), np.minimum(v, 1 - v) * (z1 - z0) if not lean else
                       (v if lean > 0 else 1 - v) * (z1 - z0) * .8)
        e = np.clip((e + f * 1.1) / 2.2, 0, 1); e = e * e * (3 - 2 * e)
        edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v) if not lean else (v if lean > 0 else 1 - v))
        return y - .04 + h * e * (.75 + .5 * f) * np.clip(edge * 12, 0, 1)
    X, Z = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(z0, z1, nz)); Y = top(X, Z)
    dx, dz = (top(X + .1, Z) - top(X - .1, Z)) / .2, (top(X, Z + .1) - top(X, Z - .1)) / .2
    r, c = [q.ravel() for q in np.mgrid[0:nz - 1, 0:nx - 1]]; i = r * nx + c
    tri = np.concatenate([np.stack([i, i + nx, i + nx + 1], 1), np.stack([i, i + nx + 1, i + 1], 1)])
    flat = Y.ravel()[tri].max(1) < y - .035
    k.add(np.stack([X, Y, Z], -1).reshape(-1, 3), tri[~flat], np.stack([-dx, np.ones_like(dx), -dz], -1).reshape(-1, 3),
          np.stack([X, Z], -1).reshape(-1, 2), "snow", (.93, .95, .97), .1)


# ---- process equipment ---------------------------------------------------------------------------------------------
def vessel(k, c, L, R, m, key, upright=False, inside=False):
    """Pressure vessel with domed ends, bands, nozzles and saddles or a skirt; c is the middle (lying) or the foot."""
    d = k.detail; n = (14 if inside else 20, 10, 6)[d]
    dome = [(0, 0), (R * .55, .1 * R), (R * .87, .3 * R), (R, .6 * R)] if d == 0 else [(0, 0), (R * .75, .16 * R),
        (R, .55 * R)] if d == 1 else [(0, 0), (R, .4 * R)]
    prof = dome + [(q, L - y) for q, y in dome[::-1]]
    if upright:
        with k.at(c):
            k.lathe(prof, *m, sides=n, base=(0, .8, 0), crease=50); bars(k, [((0, 0, 0), (0, 1.1 + R * .4, 0))], R * 1.7, S(DARK), 12, to=1)
            bars(k, [((0, y, 0), (0, y + .12, 0)) for y in np.arange(1.6 + R * .5, L, 2.2)], 2 * R + .06, m, n, to=0)
            run(k, [(0, L + .7, 0), (0, L + 1.4, 0), (R + .4, L + 1.4, 0), (R + .4, .3, 0)], .14, GALV, key)
            if L > 4 and d < 2 and not inside:
                k.lathe([(R + .05, L * .72), (R + 1, L * .72), (R + 1, L * .72 + .08), (R + .05, L * .72 + .08)], *GRATE, sides=(12, 6)[d])
                a = np.arange((12, 6)[d]) * 2 * np.pi / (12, 6)[d]
                rail(k, [((R + .95) * np.cos(t), L * .72 + .08, (R + .95) * np.sin(t)) for t in a], closed=True, toe=False)
                with k.at((0, 0, R), 0):
                    ladder(k, L * .72)
        return
    with k.at(c):
        k.lathe(prof, *m, sides=n, base=(-L / 2, 0, 0), axis=(1, 0, 0), crease=50)
        boxes(k, [(s * L * .29, -R * .95, 0, .35, R * .9, R * 1.7) for s in (-1, 1)], S(DARK), to=1)
        bars(k, [((x, 0, 0), (x + .1, 0, 0)) for x in np.arange(-L / 2 + R, L / 2 - R + .1, max(1.4, L / 6))], 2 * R + .05, m, n, to=0)
        noz = [k.rand(f"{key}n{i}", -.36, .36) * L for i in range(3)]
        bars(k, [((x, R * .8, 0), (x, R + .35, 0)) for x in noz], .3, m, 6, to=0)
        bars(k, [((x, R + .3, 0), (x, R + .42, 0)) for x in noz], .5, m, 10, caps=True, to=0)
        bars(k, [((L / 2 - .02, 0, 0), (L / 2 + .16, 0, 0))], R * .9, S(DARK), 12, caps=True, to=0)


def pump(k, x, z, key, y=0.0):
    """Motor, coupling and pump on a skid."""
    m = k.choice(key + "c", (S(GREEN), S(SLATE), S(BLUE), S(LIGHT)))
    with k.at((x, y, z), 180 * (k.rand(key + "t") < .5)):
        boxes(k, [(0, .12, 0, 2.6, .24, 1.1)], S(DARK)); bars(k, [((-1.1, .75, 0), (.1, .75, 0))], .8, m, 12, caps=True, to=1)
        bars(k, [((x, .75, 0), (x + .04, .75, 0)) for x in np.arange(-.95, .1, .16)], .9, m, 12, to=0, caps=True)
        bars(k, [((.1, .75, 0), (.6, .75, 0))], .3, S(YELLOW), 8, to=0); bars(k, [((.6, .75, 0), (1.1, .75, 0))], .85, S(GREY), 10, caps=True, to=1)
        boxes(k, [(-.5, 1.22, 0, .4, .25, .35)], S(GREY), to=0)
        run(k, [(1.1, .75, 0), (1.5, .75, 0), (1.5, 2.6, 0)], .11, GALV, key); run(k, [(.85, 1.1, 0), (.85, 2.6, 0)], .09, GALV, key + "u", 0)


def cabinets(k, x0, z, n, key, y=0.0):
    w = [k.rand(f"{key}{i}", .8, 1.2) for i in range(n)]; x = x0
    for i, q in enumerate(w):
        h = k.rand(f"{key}h{i}", 1.6, 2.2); m = S(k.choice(f"{key}c{i}", (LIGHT, GREY, OFF, SAND)))
        boxes(k, [(x + q / 2, y + h / 2 + .1, z, q - .05, h, .7)], m, to=1)
        quads(k, [rect(x + .1, y + .2, x + q - .12, y + h, z + .37)], S(tuple(c * .92 for c in m[1]), .3), to=0); x += q


def equip(k, L, H, D, key):
    """Fill an open bay of a wall frame (inside is -z) with machinery, pipes and trays."""
    kind = k.choice(key + "kind", ("lying", "upright", "pumps", "exchanger", "lying", "manifold")); d = k.detail; m = k.choice(key + "m", PIPES)
    if kind == "lying":
        R = min(H * .24, 1.3); vessel(k, (L * .5, R * 1.35, -D * .55), L * .78, R, m, key, inside=True)
        if d < 2:
            vessel(k, (L * .42, R * 2.7 + R * .75, -D * .6), L * .5, R * .6, k.choice(key + "m2", PIPES), key + "2", inside=True)
            cabinets(k, L * .74, -1.2, 2, key + "k")
    elif kind == "upright":
        n = max(2, int(L / 3.2))
        for i in range(n):
            R = k.rand(f"{key}r{i}", .5, 1.0)
            vessel(k, (L * (i + .5) / n, 0, -D * .5), min(H - 2.2, k.rand(f"{key}l{i}", 2.6, 4.5)), R, k.choice(f"{key}u{i}", PIPES), f"{key}v{i}",
                True, True)
    elif kind == "pumps" and d < 2:
        for i in range(max(2, int(L / 3.4))):
            pump(k, 1.7 + i * 3.4, -D * .4, f"{key}p{i}")
        cabinets(k, .5, -D + .6, int(L / 1.3), key + "cab")
    elif kind == "exchanger":
        for i in range(2):
            for j in range(2):
                vessel(k, (L * (.28 + .46 * i), 1.1 + j * 1.55, -D * .5), L * .4, .55, m, f"{key}x{i}{j}", inside=True)
    elif d < 2:                                                  # manifold: headers with a row of risers
        for j, y in enumerate((.8, 1.7, 2.6)):
            run(k, [(.3, y, -D * .35 - j * .5), (L - .3, y, -D * .35 - j * .5)], .22, m, f"{key}h{j}")
        for i in range(int(L / 1.1)):
            run(k, [(.7 + i * 1.1, .2, -D * .35 - (i % 3) * .5), (.7 + i * 1.1, H - .5, -D * .35 - (i % 3) * .5)], .1, k.choice(f"{key}q{i}", PIPES),
                f"{key}w{i}", 2.5)
    for i in range((3, 2, 0)[d]):
        r = k.rand(f"{key}o{i}", .1, .24); y, z = H - .75 - .1 * (i % 2), -.7 - i * .75; drop = k.rand(f"{key}d{i}", .15, .85) * L
        run(k, [(.05, y, z), (drop, y, z), (drop, k.rand(f"{key}e{i}", .4, 1.6), z)] if i % 2 else [(.05, y, z), (L - .05, y, z)], r,
            k.choice(f"{key}pm{i}", PIPES), f"{key}ov{i}", 14)
    tray(k, (0, H - 1.25, -.45), (L, H - 1.25, -.45), .45, to=0)
    bars(k, [((x, H - 1.3, -.45), (x, H - .3, -.45)) for x in np.arange(1, L, 2.4)], .05, GALV, 3, to=0)


# ---- walls and modules ---------------------------------------------------------------------------------------------
def door(k, x, y=0.0, m=S(GREY), w=1.0, h=2.1, light=True):
    """Door with frame, small window, handle and lamp; wall plane at z = 0."""
    if k.detail == 2:
        return
    boxes(k, [(x, y + h / 2, .02, w, h, .06)], m)
    if k.detail == 0:
        boxes(k, [(x - w / 2 - .05, y + h / 2, .05, .1, h + .1, .14), (x + w / 2 + .05, y + h / 2, .05, .1, h + .1, .14),
            (x, y + h + .05, .05, w + .2, .1, .14),
                  (x + w * .34, y + 1.05, .1, .05, .22, .08)], S(DARK))
        quads(k, [rect(x - .16, y + 1.4, x + .16, y + 1.75, .065)], ("glass", PANE, .3))
        if light:
            boxes(k, [(x, y + h + .3, .1, .3, .14, .16)], ("glass", (.8, .78, .7), .8))


def louvre(k, x0, y0, x1, y1, m=S(GREY)):
    """Louvred opening with a projecting frame."""
    quads(k, [rect(x0, y0, x1, y1, .03)], S(DARK, .15))
    boxes(k, [((x0 + x1) / 2, y0 - .05, .1, x1 - x0 + .2, .1, .2), ((x0 + x1) / 2, y1 + .05, .1, x1 - x0 + .2, .1, .2),
              (x0 - .05, (y0 + y1) / 2, .1, .1, y1 - y0, .2), (x1 + .05, (y0 + y1) / 2, .1, .1, y1 - y0, .2)], m, to=1)
    ys = np.arange(y0 + .1, y1, .17) if k.detail == 0 else np.arange(y0 + .35, y1, .7)
    bars(k, [((x0, y, .09), (x1, y, .09)) for y in ys], .12 if k.detail == 0 else .05, m, 4, .045 if k.detail == 0 else .3, to=1)


def clad(k, L, H, key, m, frame, rich=1.0, depth=.3):
    """Clad module wall in a wall frame: recessed sheeting between posts and girts, with ribs, louvres, doors, ducts and pipes."""
    d = k.detail; n = max(1, int(round(L / 5.2))); xs = [L * i / n for i in range(n + 1)]; z = -depth
    if d < 2:
        k.panel((0, 0, z), (L, 0, z), (0, H, z), *m)
        bars(k, [((min(max(x, .15), L - .15), 0, -.15), (min(max(x, .15), L - .15), H, -.15)) for x in xs], .3, frame, 4, .3, cut=2.5)
        bars(k, [((0, y, -.12), (L, y, -.12)) for y in (.16, H - .16)], .27, frame, 4, .34, cut=3)
    else:
        k.panel((0, 0, 0), (L, 0, 0), (0, H, 0), *m)
        return
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        q = f"{key}{i}"; r = k.rand(q); a, b = a + .3, b - .3; w = b - a
        with k.at((0, 0, z)):
            if r < .30 * rich:
                louvre(k, a + w * .1, H * .38, b - w * .1, H * .86, k.choice(q + "l", (S(GREY), S(LIGHT), S(SLATE))))
                if r < .12:
                    door(k, a + w * .3, .34)
            elif r < .5 * rich:                                  # air intake box on the wall
                x, h, t = a + w * .5, H * .4, .55
                boxes(k, [(x, H * .6, t / 2, w * .62, h, t)], S(LIGHT), to=1)
                with k.at((0, 0, t)):
                    louvre(k, x - w * .26, H * .6 - h * .38, x + w * .26, H * .6 + h * .38, S(LIGHT))
                run(k, [(x, H * .4, .3), (x, .35, .3)], .16, GALV, q, 0)
            elif r < .72 * rich:
                door(k, a + w * k.rand(q + "x", .2, .8), .34, S(k.choice(q + "dc", (GREY, SLATE, RED, YELLOW)), .3))
                bars(k, [((a, H * .72, .06), (b, H * .72, .06))], .1, frame, 4, .14, to=0)
                cabinets(k, a + w * .1, .4, 1, q + "c", .34)
            else:
                bars(k, [((x, .3, .04), (x, H - .3, .04)) for x in np.linspace(a, b, 5)[1:-1]], .09, frame, 4, .12, to=0)
                bars(k, [((a, .3, .06), (b, H - .3, .06))], .13, frame, 4, .1, to=0)
            for j in range(int(3 * rich) if d == 0 else 0):      # services climbing the wall
                x = a + w * k.rand(f"{q}s{j}", .02, .98); t = k.rand(f"{q}t{j}", .04, .12); y = H * k.rand(f"{q}y{j}", .5, .95)
                run(k, [(x, .3, t + .06), (x, y, t + .06), (min(b, x + k.rand(f"{q}w{j}", .3, 2.5)), y, t + .06)], t, k.choice(f"{q}p{j}", PIPES),
                    f"{q}r{j}", 0)
    if rich > .4:
        tray(k, (0, H - .75, .22), (L, H - .75, .22), .4, to=0)
        bars(k, [((x, H - .82, -.1), (x, H - .82, .42)) for x in np.arange(.5, L, 2)], .06, GALV, 4, to=0)
        if k.rand(key + "lp") < .8:
            lamp(k, [(x, H - .35, 0) for x in xs[1::2]])
    if k.rand(key + "big") < .6 * rich:                          # one large line along the whole module
        r = k.rand(key + "br", .13, .28); y = H * k.rand(key + "by", .12, .3) + .5
        run(k, [(.1, y, r + .1), (L - .1, y, r + .1)], r, k.choice(key + "bm", PIPES), key + "bl")


def open_bay(k, L, H, D, key, m, frame, brace=True):
    """Open module front: floor, back wall, posts and braces, with machinery behind."""
    n = max(1, int(round(L / 6))); xs = [L * i / n for i in range(n + 1)]
    k.panel((0, 0, -D), (L, 0, -D), (0, H, -D), *C(tuple(c * .75 for c in m[1])), cell=max(3, k.cell))
    k.panel((0, 0, 0), (0, 0, -D), (0, H, 0), *S(GREY), cell=max(3, k.cell))
    k.panel((L, 0, -D), (L, 0, 0), (L, H, -D), *S(GREY), cell=max(3, k.cell))
    bars(k, [((min(max(x, .18), L - .18), 0, -.18), (min(max(x, .18), L - .18), H, -.18)) for x in xs], .36, frame, 4, cut=2.5)
    bars(k, [((0, H - .25, -.18), (L, H - .25, -.18))], .3, frame, 4, .5, cut=3)
    bars(k, [((0, .1, -.12), (L, .1, -.12))], .26, frame, 4, .3, cut=3, to=1)
    bars(k, [((x, H - .2, 0), (x, H - .2, -D)) for x in np.arange(1, L, 1.7)], .14, S(GREY), 4, .36, to=0)
    if brace and n > 1:
        i = int(k.rand(key + "br") * n); a, b = xs[i], xs[i + 1]
        bars(k, [((a, .2, -.2), ((a + b) / 2, H - .4, -.2)), ((b, .2, -.2), ((a + b) / 2, H - .4, -.2))], .24, frame, 4, to=1)
    rail(k, [(0, 0, -.05), (L, 0, -.05)], toe=False)
    with k.at((.3, 0, 0)):
        equip(k, L - .6, H, D, key)


def module(k, x0, x1, y0, y1, z0, z1, key, faces, m=None, top=True):
    """One module. `faces`: {side: 'clad' | 'open' | 'plain'}; sides left out are hidden and not drawn."""
    m = m or k.choice(key + "clad", CLADS); frame = S(k.choice(key + "frame", (GREY, LIGHT, SLATE, GREY)), .3); H = y1 - y0
    for face, kind in faces.items():
        with wall(k, x0, x1, y0, z0, z1, face) as L:
            if kind == "open":
                open_bay(k, L, H, 5.0, key + face, m, frame)
            elif kind == "clad":
                clad(k, L, H, key + face, m, frame)
            else:
                k.panel((0, 0, 0), (L, 0, 0), (0, H, 0), *m, cell=max(4, k.cell))
    if top:
        with k.using(cell=max(3, k.cell)):
            k.box(((x0 + x1) / 2, y1 - .12, (z0 + z1) / 2), (x1 - x0 + .2, .24, z1 - z0 + .2), *S(GREY, .35))


def windows(k, L, H, rects, m, key, wear=0.0):
    """Wall panel with recessed, framed windows (x0, y0, x1, y1)."""
    if k.detail:
        k.panel((0, 0, 0), (L, 0, 0), (0, H, 0), *m)
        if k.detail == 1:
            quads(k, [rect(*r, .03) for r in rects], ("glass", PANE, .15))
        elif rects:
            y0, y1 = rects[0][1], rects[0][3]
            c = (y0 + y1) / 2
            share = sum(r[2] - r[0] for r in rects) / (rects[-1][2] - rects[0][0])
            h = (y1 - y0) * share / 2
            quads(k, [rect(rects[0][0], c - h, rects[-1][2], c + h, .06)], ("glass", PANE, .1))
        return
    k.panel((0, 0, 0), (L, 0, 0), (0, H, 0), *m, holes=rects)
    t = -.14; faces, trim, jamb = [], [], []
    for i, (a, b, c, d) in enumerate(rects):
        lit = k.rand(f"{key}lit{i}")
        quads(k, [rect(a, b, c, d, t)], ("glass", tuple(v * k.rand(f"{key}g{i}", .8, 1.5) for v in PANE), wear * (lit > .82)))
        faces += [((a, b, 0), (c, b, 0), (c, b, t), (a, b, t)), ((a, d, t), (c, d, t), (c, d, 0), (a, d, 0)),
                  ((a, b, 0), (a, b, t), (a, d, t), (a, d, 0)), ((c, b, t), (c, b, 0), (c, d, 0), (c, d, t))]
        trim += [((a + c) / 2, b - .04, .02, c - a + .16, .08, .1), ((a + c) / 2, d + .04, .02, c - a + .16, .08, .08)]
        jamb += [(a - .04, (b + d) / 2, .02, .08, d - b, .08), (c + .04, (b + d) / 2, .02, .08, d - b, .08)]
    quads(k, faces, S(DARK)); boxes(k, trim, S(LIGHT)); boxes(k, jamb, S(LIGHT), caps=False)


def quarters(k, x0, x1, z0, z1, y0, storeys, key, h=3.1, faces=("-z", "+z", "-x", "+x"), blind=0, m=S(OFF, .12), trim=S(SLATE, .25)):
    """Living quarters: storeys with window rows, floor bands, seams, escape doors; flat roof with a kerb.

    The +x face has no windows below storey `blind`."""
    top = y0 + storeys * h
    for face in faces:
        with wall(k, x0, x1, y0, z0, z1, face) as L:
            n = int((L - 1.4) / 2.3); step = L / n
            for s in range(storeys):
                q = f"{key}{face}{s}"; big = s == storeys - 1
                rects = [((i + .5) * step - (.8 if big else .56), .95, (i + .5) * step + (.8 if big else .56), 2.3 if big else 2.15)
                         for i in range(n) if (face != "+x" or s >= blind) and k.rand(f"{q}w{i}") > (.03 if big else .09)]
                with k.at((0, s * h, 0)):
                    windows(k, L, h, rects, m, q, .55)
            if face != "+x" or not blind:
                bars(k, [((-.08, s * h, .04), (L + .08, s * h, .04)) for s in range(storeys + 1)], .16, trim, 4, .2, cut=4,
                     to=1)
            bars(k, [((x, 0, .03), (x, storeys * h, .03))
                 for x in (.06, *(L * i / max(1, round(L / 9)) for i in range(1, max(1, round(L / 9)))), L - .06)], .14, trim, 4, .1, cut=3.1, to=1)
            for j in range(3 if k.detail == 0 else 0):           # drains and conduits
                x = (int(k.rand(f"{key}{face}dr{j}") * n)) * step + step
                run(k, [(x, .1, .16), (x, storeys * h - .3, .16)], .07, m, f"{key}{face}d{j}", 0)
    with k.using(cell=max(3, k.cell)):
        k.box(((x0 + x1) / 2, top + .1, (z0 + z1) / 2), (x1 - x0 + .5, .3, z1 - z0 + .5), *S(GREY))
    return top + .25


def helideck(k, R, key, h=.5):
    """Octagonal deck, top at y = 0, with markings, perimeter net and beams below."""
    d = k.detail
    with k.using(snow=.45):
        k.lathe([(0, -h), (R * .5, -h), (R, -h), (R, 0), (R * .75, 0), (R * .5, 0), (R * .25, 0), (0, 0)], *S((.17, .25, .22), .3), sides=8,
            turn=22.5)
        up = (.04, .05, .15)[d]; n = (56, 24, 12)[d]
        for r, w, c in ((R * .5, .9, YELLOW), (R * .905, .3, (.8, .8, .78))):
            k.lathe([(r + w / 2, up), (r - w / 2, up)], *S(c, .3), sides=n if r < R * .7 else 8, turn=22.5)
        quads(k, [((x0, up, z1), (x1, up, z1), (x1, up, z0), (x0, up, z0)) for x0, z0, x1,
            z1 in ((-1.7, -2.2, -.95, 2.2), (.95, -2.2, 1.7, 2.2), (-.95, -.38, .95, .38))], S((.82, .82, .8), .25))
    a = np.radians(np.arange(8) * 45 + 22.5)
    c = np.stack([np.cos(a), np.zeros(8), np.sin(a)], 1) * R
    e = c * (1 + 1.45 / R) + (0, .22, 0)
    j = (np.arange(8) + 1) % 8
    bars(k, np.stack([e, e[j]], 1), (.09, .12, .2)[d], SAFE, 4)
    if d < 2:
        t = np.linspace(0, 1, (9, 4)[d])[:, None, None]; bars(k, np.stack([c + (c[j] - c) * t - (0, .1, 0), e + (e[j] - e) * t], 2), .07, SAFE, 4)
    if d == 0:                                                   # net
        t = np.linspace(0, 1, 26)[1:-1, None, None]; bars(k, np.stack([c + (c[j] - c) * t, e + (e[j] - e) * t], 2), .022, GALV, 3)
        for s in (.25, .5, .75):
            g = c + (e - c) * s; bars(k, np.stack([g, g[j]], 1), .022, GALV, 3)
        t = (np.arange(5)[:, None] + .5) / 5; g = (c[:, None] + (c[j] - c)[:, None] * t).reshape(-1, 3) * .985
        bars(k, [(q, q + (0, .16, 0)) for q in g], .18, ("glass", (.55, .75, .4), .9), 8, caps=True)
        for z in np.arange(-R * .8, R * .81, R * .16):
            x = min(R * .92, R * 1.31 - abs(z)); ibeams(k, [((-x, -h, z), (x, -h, z))], .2, .34, S(LIGHT), cut=4)
    lim = R * .84
    ibeams(k, [((x, -h - (.34 if d == 0 else 0), -min(lim, R * 1.25 - abs(x))), (x, -h - (.34 if d == 0 else 0), min(lim, R * 1.25 - abs(x))))
        for x in (-R * .6, -R * .2, R * .2, R * .6)], .3, .7, S(LIGHT), cut=4)


# ---- big outfit ----------------------------------------------------------------------------------------------------
def lifeboat(k, key, L=9.6):
    """Enclosed lifeboat along local x, keel at y = 0."""
    d = k.detail
    n, s = ((17, 20), (7, 10), (4, 6))[d]
    t = np.linspace(0, 1, n)
    t = (1 - np.cos(np.pi * t)) / 2
    a = np.arange(s) * 2 * np.pi / s + np.pi / s
    full = lambda p: (1 - np.abs(2 * t - 1) ** p).clip(0) ** .55
    B, up, low = 1.55 * full(3.4).clip(.12), 1.75 * full(4.5).clip(.16), 1.45 * full(5).clip(.25)
    c, q = np.cos(a), np.sin(a); x = np.repeat(((t - .5) * L)[:, None], s, 1)
    y = 1.45 + np.where(q > 0, np.abs(q) ** .85 * up[:, None], -np.abs(q) ** .9 * low[:, None])
    z = np.sign(c) * np.abs(c) ** np.where(q > 0, .62, .8) * B[:, None]
    p = np.stack([x, y, z], -1)[:, ::-1]
    m = ("moulded", k.choice(key, (ORANGE, (.74, .25, .06), (.80, .30, .08))), .22)
    k.grid(p, *m, close=True, crease=60)
    k.poly(p[-1], *m); k.poly(p[0][::-1], *m)
    if d < 2:
        b = [((v - .5) * L, 1.5, w + .02) for v, w in zip(t, B)]; b = b[1:-1]
        for sgn in (1, -1):
            bars(k, [((*u[:2], u[2] * sgn), (*w[:2], w[2] * sgn)) for u, w in zip(b, b[1:])], .1, ("moulded", BLACK, .2), 4, .16)
        boxes(k, [(L * .27, 3.35, 0, 1.5, .75, 1.35)], m)
        boxes(k, [(L * .27, 3.42, 0, 1.54, .36, 1.39)], ("glass", PANE, 0))
        boxes(k, [(L * .27, 3.76, 0, 1.6, .1, 1.45)], m)
    if d == 0:
        boxes(k, [(v, 2.25, sg * 1.47, .5, .28, .1) for v in (-2.6, -1.4, -.2, 1.0) for sg in (1, -1)], ("glass", PANE, 0))
        boxes(k, [(v, 3.25, 0, .3, .5, .16) for v in (-L * .36, L * .4)], S(DARK))
        bars(k, [((-L * .47, .5, 0), (-L * .53, .5, 0))], .9, S(DARK), 12, caps=True)
        bars(k, [((-L * .3, 2.95, sg * .95), (L * .15, 2.95, sg * .95)) for sg in (1, -1)], .05, S(LIGHT), 4)


def davit(k, key, L=9.6, reach=3.1):
    """Lifeboat hung outside a deck edge, in a wall frame at deck level with x centred on the boat."""
    with k.at((0, .55, reach)):
        lifeboat(k, key, L)
    m = S(OFF, .3); r = reach
    for x in (-L * .36, L * .4):
        bars(k, [((x, 0, -.5), (x, 5.2, .1)), ((x, 5.1, 0), (x, 5.8, r + .1)), ((x, 0, -2.2), (x, 5.0, 0)), ((x, 3.8, .05), (x, 5.6, r * .55))],
             (.34, .34, .2, .2), m, 4)
        bars(k, [((x, 5.75, r - .06), (x, 4, r - .06)), ((x, 5.75, r + .1), (x, 4, r + .1))], .05, S(DARK), 3, to=0)
        bars(k, [((x - .15, 5.75, r), (x + .15, 5.75, r))], .5, S(DARK), 10, caps=True, to=0)
        boxes(k, [(x, 1.6, -.1, .5, .9, .6)], S(GREY), to=1)
    bars(k, [((-L * .36, 5.2, .1), (L * .4, 5.2, .1))], .2, m, 4, to=1); boxes(k, [(0, .5, -1.4, 1.6, 1, .9)], S(SLATE), to=1)
    bars(k, [((-.7, .75, -.85), (.7, .75, -.85))], .7, S(DARK), 10, caps=True, to=0)


def crane(k, H, yaw, pitch, L, m=SAFE, key="crane", radius=1.35, lib=1.0):
    """Pedestal crane, foot at the origin. `lib` scales the upper works."""
    d = k.detail; n = (28, 10, 6)[d]; g = min(1.3, radius)
    k.lathe([(0, 0), (radius * 1.25, 0), (radius * 1.05, 1.4), (radius, 2), (radius, H * .5), (radius, H - 1.4), (radius * 1.35, H - .5),
        (radius * 1.35, H)] if d < 2 else [(0, 0), (radius, 0), (radius, H)], *S(LIGHT, .2), sides=n)
    with k.at((0, 0, radius)):
        ladder(k, H - 1)
    if d < 2:
        bars(k, [((0, y, 0), (0, y + .12, 0)) for y in np.arange(4, H - 2, 4)], radius * 2 + .16, S(LIGHT, .2), 28, to=0)
        k.lathe([(radius, H - 1.6), (radius + g, H - 1.6), (radius + g, H - 1.5), (radius, H - 1.5)], *GRATE, sides=(16, 8)[d])
        a = np.arange((16, 8)[d]) * 2 * np.pi / (16, 8)[d]
        rail(k, [((radius + g - .05) * np.cos(t), H - 1.5, (radius + g - .05) * np.sin(t)) for t in a], closed=True)
    with k.at((0, H, 0), yaw, scale=lib):                        # boom towards local -z
        bars(k, [((0, 0, 0), (0, .7, 0))], radius * 2.6 / lib, S(DARK), 24, caps=True)
        k.box((0, 1.0, .9), (3.6, .6, 6.2), *m); k.box((.5, 2.6, 2.3), (2.4, 2.6, 3.0), *m)
        k.box((-1.55, 2.3, -1.2), (1.3, 2.1, 1.9), *S(OFF))
        if d < 2:
            with wall(k, -2.2, -.9, 1.3, -2.15, -.25, "-z") as w:
                quads(k, [rect(.12, .35, w - .12, 1.95, .03)], ("glass", PANE, .1))
            for face in ("-x", "+x"):
                with wall(k, -2.2, -.9, 1.3, -2.15, -.25, face) as w:
                    quads(k, [rect(.12, .8, w - .3, 1.95, .03)], ("glass", PANE, .1))
            with wall(k, -.7, 1.7, 1.3, .8, 3.8, "+x"):
                louvre(k, .4, .6, 2.5, 2.1, m)
            with wall(k, -.7, 1.7, 1.3, .8, 3.8, "+z"):
                louvre(k, .3, .6, 1.2, 2.1, m); door(k, 1.8, .05, m)
            bars(k, [((.5, 3.9, z), (.5, 4.8, z)) for z in (1.5, 2.2)], .25, S(DARK), 8, to=0)
            rail(k, [(-1.75, 1.3, 1), (-1.75, 1.3, 3.95), (1.75, 1.3, 3.95)]); boxes(k, [(.5, 1.6, 4.4, 3, 1.5, .9)], S(DARK))
        apex = _v((0, 7.2, 2.4))
        bars(k, [((s * 1.3, 1.3, z), apex + (s * .5, 0, 0)) for s in (-1, 1) for z in (-1.3, 3.8)], .26, m, 4)
        bars(k, [(apex - (.7, 0, 0), apex + (.7, 0, 0))], .5, S(DARK), 10, caps=True)
        a = np.radians(pitch); f = _v((0, np.sin(a), -np.cos(a))); o = _v((0, 1.5, -1.9)); p1, p2, tip = o + f * L * .16, o + f * L * .78, o + f * L
        w = L * .04 + .35; N = int(L / 1.7)
        lattice(k, o, p1, (1.7, .5), (w, w), max(2, N // 6), .16, .08, m, coarse=(1.5, 3))
        lattice(k, p1, p2, w, w, int(N * .62), .16, .075, m, cross=False, coarse=(2, 5))
        lattice(k, p2, tip, (w, w), (.8, .5), max(2, N // 5), .15, .07, m, coarse=(1.5, 3))
        if d == 0:
            bars(k, [(tip - (.45, 0, 0), tip + (.45, 0, 0))], .9, S(DARK), 14, caps=True); g = p1 + f * .5
            bars(k, [(g + (s * (w / 2 + .25), -w / 2, 0), p2 + (s * (w / 2 + .25), -w / 2, 0)) for s in (-1,)], .4, GRATE, 4, .05)
        bars(k, [(apex + (s * .4, 0, 0), p2 + (f * L * .16) + (s * .3, .3, 0)) for s in (-1, 1)], (.05, .06, .1)[d], S(DARK), 3)
        drop = tip[1] - 1 - L * .28; hook = tip - (0, L * .28 + drop * .1, 0) - _v((0, 0, .45))
        bars(k, [(tip - (s * .2, 0, .45), hook + (s * .2, 0, 0)) for s in (-1, 1)], (.045, .06, .1)[d], S(DARK), 3)
        boxes(k, [(*(hook - (0, .6, 0)), .7, 1.3, .5)], S(RED if m is SAFE else YELLOW), to=1)
        bars(k, [(hook - (0, 1.2, 0), hook - (0, 1.9, 0))], .18, S(DARK), 6, to=0)


def derrick(k, H, base, top, key, m=S(RED, .32), walls=8.0):
    """Drilling derrick standing on a drill floor at y = 0; V-door towards -z."""
    d = k.detail; w = lambda y: base + (top - base) * y / H
    n = 11; lv = np.concatenate([[0], np.cumsum(.93 ** np.arange(n))]); lv /= lv[-1]
    P = lattice(k, (0, 0, 0), (0, H, 0), base, top, n, .42, .2, m, up=(0, 0, -1), levels=lv, coarse=(1.2, 2))
    if d == 0:                                                   # secondary girts and redundant struts
        for a, b in zip(P, P[1:]):
            c = (a + b) / 2
            j = [1, 2, 3, 0]
            bars(k, np.stack([c, c[j]], 1), .11, m, 3)
            g = (a + a[j]) / 2
            bars(k, np.stack([c, g], 1), .1, m, 3)
            bars(k, np.stack([c[j], g], 1), .1, m, 3)
    for y0, y1, faces in ((0, walls, ("-x", "+x", "+z")), (H * .52, H * .52 + 5.5, ("-x", "+x", "+z", "-z"))):   # wind walls
        r = w((y0 + y1) / 2) / 2 + .25
        for f in faces:
            with wall(k, -r, r, y0, -r, r, f) as L:
                c = C((.60, .60, .56), .3)
                k.panel((0, 0, 0), (L, 0, 0), (0, y1 - y0, 0), *c, cell=max(2.5, k.cell))
                k.panel((L, 0, -.06), (0, 0, -.06), (L, y1 - y0, -.06), *c, cell=max(2.5, k.cell))
                bars(k, [((0, y, .05), (L, y, .05)) for y in np.linspace(.1, y1 - y0 - .1, 4)], .1, m, 4, .16, to=0)
                bars(k, [((x, 0, .05), (x, y1 - y0, .05)) for x in (.05, L - .05)], .14, m, 4, to=1)
    # crown, monkey board, travelling gear
    k.box((0, H + .2, 0), (top + 2.2, .3, top + 2.2), *S(GREY)); q = top / 2 + 1.05
    rail(k, [(-q, H + .35, -q), (q, H + .35, -q), (q, H + .35, q), (-q, H + .35, q)], closed=True)
    bars(k, [((-1.1, H + 1.4, z), (1.1, H + 1.4, z)) for z in (-.5, .5)], 1.5, S(DARK), 14, caps=True, to=1)
    boxes(k, [(s * 1.4, H + 1, 0, .25, 1.6, 2) for s in (-1, 1)], m, to=1)
    bars(k, [((sx * 1.5, H + .3, sz * 1.5), (sx * .5, H + 4.6, sz * .5)) for sx in (-1, 1) for sz in (-1, 1)], .2, m, 4)
    boxes(k, [(0, H + 4.7, 0, 1.6, .25, 1.6)], m)
    bars(k, [((0, H + 4.7, 0), (0, H + 7.5, 0))], (.1, .12, .2)[d], GALV, 4)
    boxes(k, [(0, H + 7.5, 0, .25, .35, .25)], ("glass", (.8, .1, .05), .9), to=1)
    yb = H * .52; g = w(yb) / 2
    boxes(k, [(0, yb, s * (g - 1.1), 2 * g, .08, 2) for s in (-1, 1)], GRATE, to=1)
    boxes(k, [(x, yb, -g + 2.4, .12, .12, 2.6) for x in np.arange(-g + .5, g, .45)], SAFE, to=1)
    t = H * .42
    bars(k, [((sx, t + 2.6, sz), (sx, H, sz)) for sx in (-.45, -.15, .15, .45) for sz in (-.3, .3)], .045, S(DARK), 3, to=0)
    if d:
        bars(k, [((0, t + 2.6, 0), (0, H, 0))], .3, S(DARK), 3)
    boxes(k, [(0, t + 1.6, 0, 1.5, 2.2, .9)], SAFE)
    boxes(k, [(0, t - 1.4, 0, 1.2, 3.2, 1.3)], S(BLUE), to=1)
    bars(k, [((0, 0, 0), (0, t - 3, 0))], (.16, .2, .3)[d], S(GREY), 8)
    bars(k, [((s * .9, 0, .9), (s * .9, H - 2, .9)) for s in (-1, 1)], .16, S(GREY), 4, to=1)
    if d < 2:                                                    # pipe racked back in stands
        r = w(0) / 2; nx, nz = ((9, 4), (3, 2))[d]
        bars(k, [((s * (r - 1.2 - i * .3 * 9 / nx), .1, r - 2.0 - j * .3 * 4 / nz),
             (s * (g - .9 - i * .24 * 9 / nx), yb + 1, g - 1.6 - j * .3 * 4 / nz)) for s in (-1, 1) for i in range(nx) for j in range(nz)],
             .17 * 9 / nx, S(GREY, .45), 4 if d else 5)
    pitch = np.degrees(np.arctan2((base - top) / 2, H))
    for x, a, b in ((2.2, 0, yb), (-2.2, yb, H)):
        with k.at((x, a, w(a) / 2 + .35), 0, -pitch):
            ladder(k, b - a)
    if d == 0:
        for i in range(2, 10, 2):
            y = lv[i] * H; r = w(y) / 2; lamp(k, [(s * r, y, z * r) for s in (-1, 1) for z in (-1, 1)], (0, 0, -1))
        run(k, [(1.6, .2, base / 2 - .4), (1.6, H * .5, w(H * .5) / 2 - .4), (.6, H * .5 - 2, .8), (.4, t - 1, .4)], .09, S(DARK), key, 0)


def drill_floor(k, y0, y1, half, key, m=S(RED, .32)):
    """Substructure below a derrick with windwalled drill floor edge, doghouse, stairs and V-door ramp. Origin at sea level."""
    H = y1 - y0; h = half
    lg = [(sx * h * .82, sz * h * .82) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bars(k, [((x, y0, z), (x, y1 - .8, z)) for x, z in lg], .9, m, 4, cut=2); j = [1, 2, 3, 0]
    bars(k, [((*lg[i][:1], y0 + .3, lg[i][1]), (lg[q][0], y1 - 1, lg[q][1])) for i, q in enumerate(j)]
         + [((*lg[q][:1], y0 + .3, lg[q][1]), (lg[i][0], y1 - 1, lg[i][1])) for i, q in enumerate(j)], .4, m, 4)
    bars(k, [((lg[i][0], y0 + H * .5, lg[i][1]), (lg[q][0], y0 + H * .5, lg[q][1])) for i, q in enumerate(j)], .35, m, 4, to=1)
    k.box((0, y1 - .5, 0), (2 * h, 1.0, 2 * h), *S(GREY, .35), cell=max(3, k.cell))
    bars(k, [((x, y1 - 1.2, -h + .3), (x, y1 - 1.2, h - .3)) for x in np.arange(-h + 1, h, 1.7)], .2, S(GREY), 4, .5, to=0)
    q = h - .1; rail(k, [(2.4, y1, -q), (q, y1, -q), (q, y1, q), (-q, y1, q), (-q, y1, -q), (-2.4, y1, -q)])
    with k.at((0, y0, 0)):                                       # blow-out preventer stack and mud pipes
        bars(k, [((0, 0, 0), (0, H - 1, 0))], 1.1, S(GREY), 14)
        boxes(k, [(0, y, 0, 3.4, .8, 1.3) for y in (H * .25, H * .42)], S(BLUE), to=1)
        bars(k, [((0, H * .6, 0), (0, H * .75, 0))], 2, S(YELLOW), 16, caps=True, to=1)
        run(k, [(0, H * .15, 0), (h * .6, H * .15, 0), (h * .6, H - 1.5, h * .5)], .16, GALV, key + "m")
        run(k, [(0, H * .82, 0), (-h * .9, H * .7, 1), (-h * .9, H * .7, h), (-h * .9, .3, h)], .25, S(SAND), key + "f")
    with k.at((h - 2.6, y1, -h + 5)):                            # driller's cabin
        k.box((1.2, 1.5, 0), (3.4, 3, 6), *S(OFF))
        quads(k, [((-.53, .9, z0), (-.53, .9, z0 + 1.5), (-.53, 2.4, z0 + 1.5), (-.53, 2.4, z0)) for z0 in (-2.6, -.75, 1.1)], ("glass", PANE, .4),
            to=1)


def ramp(k, y0, y1, z0, z1, w=3.2, m=S(RED, .32)):
    """Catwalk ramp from (y0, z0) up to (y1, z1)."""
    with k.using(snow=.25):
        k.beam((0, y0, z0), (0, y1, z1), w, .3, *S(GREY, .45))
    boxes(k, [(0, y0, z0 - .8, w, .3, 1.8)], S(GREY, .4))
    bars(k, [((s * w / 2, y0 + .3, z0), (s * w / 2, y1 + .3, z1)) for s in (-1, 1)], .2, m, 4, .7)


def container(k, x, y, z, yaw, key, L=6.05):
    m = k.choice(key, (C(BLUE, .16), C((.50, .18, .12), .18), C(GREY), C(SAND, .16), C(OFF, .16), C(GREEN, .16)))
    with k.at((x, y, z), yaw + k.rand(key + "y", -2.5, 2.5)):
        k.box((0, 1.34, 0), (L - .1, 2.4, 2.34), *m, cell=max(3, k.cell)); f = S(m[1], .35)
        if k.detail < 2:
            boxes(k, [(sx * (L / 2 - .08), 1.3, sz * 1.14, .16, 2.6, .16) for sx in (-1, 1) for sz in (-1, 1)], f)
            boxes(k, [(0, h, sz * 1.16, L, .16, .12) for h in (.1, 2.52) for sz in (-1, 1)], f, to=0)
        if k.detail == 0:
            bars(k, [((L / 2, .2, v), (L / 2, 2.4, v)) for v in (-.75, -.3, .3, .75)], .05, GALV, 4)
            boxes(k, [(L / 2 - .02, h, 0, .1, .14, 2.3) for h in (.1, 2.52)], f)


def basket(k, x, y, z, yaw, key, L=6.0, w=1.9):
    """Open cargo basket with tubulars in it."""
    with k.at((x, y, z), yaw + k.rand(key + "y", -4, 4)):
        m = S(k.choice(key, (YELLOW, RED, GREY)), .4); k.box((0, .15, 0), (L, .16, w), *S(DARK), cell=4)
        c = [(-L / 2, -w / 2), (L / 2, -w / 2), (L / 2, w / 2), (-L / 2, w / 2)]
        bars(k, [((a, 0, b), (a, 1.2, b)) for a, b in c], .12, m, to=1)
        bars(k, [((*c[i - 1][:1], h, c[i - 1][1]), (c[i][0], h, c[i][1])) for i in range(4) for h in (.55, 1.15)], .09, m, to=1)
        n = int(k.rand(key + "n", 3, 7))
        bars(k, [((-L * .46, .33 + .1 * (i % 2), -w * .36 + w * .72 * i / n),
             (L * k.rand(f"{key}{i}", .2, .46), .33 + .1 * (i % 2), -w * .36 + w * .72 * i / n)) for i in range(n)], .2, S(GREY, .5), 6, caps=True,
             to=0)


def pipe_deck(k, x0, x1, z0, z1, y, key):
    """Racks of drill pipe lying along x."""
    n = int((z1 - z0) / .24)
    boxes(k, [(x, y + .15, (z0 + z1) / 2, .3, .3, z1 - z0 + .6) for x in np.linspace(x0 + 1, x1 - 1, 4)], S(YELLOW), to=1)
    boxes(k, [(x, y + .9, z, .16, 1.8, .16) for x in np.linspace(x0 + 1, x1 - 1, 4) for z in (z0 - .1, z1 + .1)], S(YELLOW), to=1)
    if k.detail:
        return k.box(((x0 + x1) / 2, y + .62, (z0 + z1) / 2), (x1 - x0, .6, z1 - z0), *S(GREY, .5), cell=20)
    bars(k, [((x0 + k.rand(f"{key}{i}{j}", 0, .7), y + .4 + j * .21, z0 + .12 + i * .24 + (j % 2) * .12),
         (x1 - k.rand(f"{key}e{i}{j}", 0, .9), y + .4 + j * .21, z0 + .12 + i * .24 + (j % 2) * .12)) for j in range(3) for i in range(n - j % 2)],
         .19, S(GREY, .5), 6, caps=True)


def pipe_rack(k, L, key, tiers=2, w=3.4, h=2.1, step=4.5):
    """Rack along local x from 0 to L, centred on z = 0, with pipes on every tier."""
    m = S(GREY, .3); n = max(1, int(round(L / step))); xs = [L * i / n for i in range(n + 1)]
    bars(k, [((x, 0, s * w / 2), (x, tiers * h + .4, s * w / 2)) for x in xs for s in (-1, 1)], .22, m)
    for t in range(tiers):
        if k.detail == 2:
            boxes(k, [(L / 2, (t + 1) * h + .1, 0, L, .5, w * .85)], GALV); continue
        y = (t + 1) * h
        bars(k, [((x, y - .12, -w / 2), (x, y - .12, w / 2)) for x in xs], .2, m, 4, .24, to=1)
        bars(k, [((0, y - .3, s * w / 2), (L, y - .3, s * w / 2)) for s in (-1, 1)], .14, m, 4, .2, to=1)
        z = -w / 2 + .3; i = 0
        while z < w / 2 - .25:
            r = k.rand(f"{key}{t}{i}", .07, .24); mm = k.choice(f"{key}m{t}{i}", PIPES); z += r
            if z + r > w / 2 - .1:
                break
            a, b = -k.rand(f"{key}a{t}{i}", .1, .8), L + k.rand(f"{key}b{t}{i}", .1, .8); q = f"{key}{t}{i}"
            pts = [(a, y + r, z), (b, y + r, z)]
            if k.rand(q + "j") < .3 and L > 8:                   # expansion loop
                c, g = L * k.rand(q + "c", .25, .6), .9 + r * 2
                pts = [(a, y + r, z), (c, y + r, z), (c, y + r + g, z), (c + 1.6, y + r + g, z), (c + 1.6, y + r, z), (b, y + r, z)]
            run(k, pts, r, mm, q, 7); z += r + k.rand(q + "g", .06, .2); i += 1
    tray(k, (0, tiers * h + .5, 0), (L, tiers * h + .5, 0), .7, to=1)
    if k.detail == 0:
        bars(k, [((xs[i], .1, s * w / 2), (xs[i + 1], h - .4, s * w / 2)) for i in range(0, n, 2) for s in (-1, 1)], .1, m, 3)


def roofkit(k, x0, x1, z0, z1, y, key, n=1.0):
    """Small outfit on a module roof: pipes on sleepers, hatches, goose necks, fans, trays and lamp posts."""
    lx, lz = x1 - x0, z1 - z0; area = lx * lz; R = lambda q, a=0.0, b=1.0: k.rand(key + q, a, b)
    spots = [(x0 + 1 + (lx - 2) * R(f"x{i}"), z0 + lz * R(f"z{i}", .3, .74), R(f"t{i}")) for i in range(int(area / 28 * n))]
    bars(k, [((x, y, z), (x, y + 4.2, z)) for x, z, t in spots if t >= .88], (.12, .14, .2)[k.detail], GALV, 6)
    if k.detail == 2:
        return
    zs = [z0 + lz * R("pz", .1, .25), z1 - lz * R("pw", .08, .2)]
    for j, z in enumerate(zs):
        boxes(k, [(x, y + .12, z, .16, .24, 1.7) for x in np.arange(x0 + .8, x1 - .4, 2.6)], S(GREY), to=0)
        for i in range(int(R(f"np{j}", 2, 5))):
            r = R(f"pr{j}{i}", .06, .19); q = z - .65 + i * .42; a, b = x0 + R(f"pa{j}{i}", .2, lx * .3), x1 - R(f"pb{j}{i}", .2, lx * .35)
            run(k, [(a, y, q), (a, y + .24 + r, q), (b, y + .24 + r, q), (b, y, q)], r, k.choice(f"{key}pm{j}{i}", PIPES), f"{key}{j}{i}")
    for i, (x, z, t) in enumerate(spots):
        m = S(k.choice(f"{key}m{i}", (GREY, LIGHT, OFF, SAND, SLATE)), .3)
        if t < .25:
            boxes(k, [(x, y + .2, z, 1.5, .4, 1.5)], m); boxes(k, [(x, y + .44, z, 1.6, .08, 1.6)], S(YELLOW), to=0)
        elif t < .5:                                             # goose neck
            run(k, [(x, y, z), (x, y + 1.7, z), (x + .7, y + 1.7, z), (x + .7, y + 1.1, z)], .17, m, "", 0)
        elif t < .72:                                            # fan on a plinth
            boxes(k, [(x, y + .55, z, 1.7, 1.1, 1.7)], m); bars(k, [((x, y + 1.1, z), (x, y + 1.5, z))], 1.4, S(DARK), 16, caps=True)
        elif t < .88:
            cabinets(k, x - 1, z, 2, f"{key}c{i}", y)
        else:
            lamp(k, [(x, y + 4.1, z)], (0, 0, 1 if R("ls") < .5 else -1))
    z = z0 + lz * R("tz", .3, .7); tray(k, (x0 + .3, y + .3, z), (x1 - .3, y + .3, z), .45, to=0)


def stack(k, x, z, y0, y1, R, key, m=S(GREY, .35)):
    """Turbine exhaust: transition box, insulated duct with bands and a slanted rain hood."""
    with k.at((x, y0, z)):
        H = y1 - y0
        k.box((0, 1.4, 0), (R * 2.6, 2.8, R * 2.6), *S(LIGHT))
        k.lathe([(R * 1.2, 2.8), (R, 3.8), (R, H * .6), (R, H), (R * .85, H), (R * .85, H - .8), (0, H - .8)], *m, sides=(22, 10, 6)[k.detail])
        bars(k, [((0, y, 0), (0, y + .14, 0)) for y in np.arange(4, H - 1, 1.9)], 2 * R + .12, m, 22, caps=True, to=0)


def boom(k, a, b, wa, wb, key, m=S(GREY, .35), bays=20):
    """Lattice flare or vent boom with pipes, a walkway and a tip platform."""
    a, b = _v(a), _v(b); r, u, f = _basis(b - a); d = k.detail; L = np.linalg.norm(b - a)
    lattice(k, a, b, wa, wb, bays, L * .0042 + .06, L * .0016 + .05, m, n=3, cross=False, coarse=(1.7, 4))
    for i, (s, q) in enumerate(((-.28, .34), (.0, .5), (.24, .24))):
        run(k, [a + r * wa * s * .8 - u * wa * .1, b + r * wb * s * .8 - u * wb * .1 + f * (1.5 if i == 1 else -1)], q * min(1, L / 60 + .25),
            k.choice(f"{key}p{i}", (GALV, S(LIGHT), S(SAND))), f"{key}{i}", 9)
    if d < 2:
        o0, o1 = a - u * (wa * .2887 - .1), b - u * (wb * .2887 - .1) - f; bars(k, [(o0 + r * .1 * wa, o1 + r * .1 * wb)], .8, GRATE, 4, .06)
        rail(k, [o0 + r * (.1 * wa + .4), o1 + r * (.1 * wb + .4)], toe=False); rail(k, [o0 + r * (.1 * wa - .4), o1 + r * (.1 * wb - .4)], toe=False)
    return r, u, f


def underside(k, x0, x1, z0, z1, y, key, grid=(9.5, 9), step=2.3, deep=1.25, m=S(GREY, .38), pipes=14):
    """Deck plate at y with girders, joists, pipes, trays and lamps below, for cameras at sea level."""
    with k.using(cell=max(3.2, k.cell)):
        k.box(((x0 + x1) / 2, y - .06, (z0 + z1) / 2), (x1 - x0, .12, z1 - z0), *S(SLATE, .4)); y -= .12
    nx, nz = max(1, int(round((x1 - x0) / grid[0]))), max(1, int(round((z1 - z0) / grid[1])))
    gx, gz = np.linspace(x0 + .3, x1 - .3, nx + 1), np.linspace(z0 + .3, z1 - .3, nz + 1)
    ibeams(k, [((x, y, z0), (x, y, z1)) for x in gx], .5, deep, m, cut=4)
    ibeams(k, [((x0, y - .02, z), (x1, y - .02, z)) for z in gz], .46, deep - .1, m, cut=4)
    ibeams(k, [((x, y, z0), (x, y, z1)) for x in np.arange(x0 + step, x1 - .5, step) if np.abs(gx - x).min() > .5], .22, .5, m, cut=14, to=0)
    for i in range((pipes, pipes, 0)[k.detail]):
        q = f"{key}u{i}"; r = k.rand(q, .09, .3); h = y - .55 - r - k.rand(q + "h", 0, .5); mm = k.choice(q + "m", PIPES)
        if i % 3:
            z = z0 + (z1 - z0) * (i + k.rand(q + "z", .2, .8)) / pipes
            a, b = x0 + (x1 - x0) * k.rand(q + "a", .02, .4), x0 + (x1 - x0) * k.rand(q + "b", .6, .98)
            z2 = np.clip(z + k.rand(q + "s", -8, 8), z0 + 1, z1 - 1)
            c = a + (b - a) * k.rand(q + "c", .2, .8); run(k, [(a, y, z), (a, h, z), (c, h, z), (c, h, z2), (b, h, z2), (b, y, z2)], r, mm, q)
        else:
            x = x0 + (x1 - x0) * (i + k.rand(q + "x", .2, .8)) / pipes
            h -= .5
            run(k, [(x, y, z0 + 1.5), (x, h, z0 + 1.5), (x, h, z1 - 1.5), (x, y, z1 - 1.5)], r, mm, q)
    for i in range(3 if k.detail < 2 else 0):
        z = z0 + (z1 - z0) * (.22 + .28 * i); tray(k, (x0 + 1, y - 1.0, z), (x1 - 1, y - 1.0, z), .6)
    if k.detail < 2:
        bars(k, [((x, y, z), (x, y - k.rand(f"{key}dr{x:.1f}{z:.1f}", 1.3, 2.6), z)) for x in gx[:-1] + 2.9 for z in gz[:-1] + 3.3], .16, GALV, 6,
             caps=True)
    if k.detail == 0:
        q = [(x, y - deep - .1, z) for x in (gx[1:] + gx[:-1]) / 2 for z in gz[1:-1]]
        boxes(k, [(*p, 1.2, .14, .2) for p in q], ("glass", (.78, .77, .7), .8))


def shaft(k, x, z, profile, key, sides=44):
    """Slip-formed concrete shaft from (radius, y) points, with tide staining and run-off streaks in the vertex colours."""
    d = k.detail; n = (sides, 16, 9)[d]; r, y = np.array(profile, float).T
    ys = y if d == 2 else np.unique(np.concatenate([y, np.arange(5, y[-1], (4, 9)[d]), (-3, -1, 1, 3) if d == 0 else (1, 5)]))
    ys = ys[(ys >= y[0]) & (ys <= y[-1])]; rs = np.interp(ys, y, r); t = np.arange(n + 1) * 2 * np.pi / n
    R, T = np.meshgrid(rs, t, indexing="ij"); Y = np.repeat(ys[:, None], n + 1, 1); slope = np.gradient(rs, ys)[:, None]
    p = np.stack([x + R * np.cos(T), Y, z - R * np.sin(T)], -1); nn = np.stack([np.cos(T), -np.repeat(slope, n + 1, 1), -np.sin(T)], -1)
    streak = np.array([k.rand(f"{key}s{i % n * (sides // n)}", -.06, .06) for i in range(n + 1)])
    light = np.interp(Y, [-8, -1, 1.5, 4, 9], [.38, .40, .52, .80, 1.0]) + streak * np.interp(Y, [0, 6, 25], [.3, 1, 1.3])
    tint = np.array((.66, .65, .61)) * light[..., None]; tint[..., 1] += .035 * np.interp(Y, [-1, 3], [1, 0]); wear = np.interp(Y, [0, 8], [.6, .3])
    i = (np.arange(len(ys) - 1)[:, None] * (n + 1) + np.arange(n)).reshape(-1, 1); e = n + 1
    k.add(p.reshape(-1, 3), np.concatenate([i + (0, 1, e + 1), i + (0, e + 1, e)]), nn.reshape(-1, 3), np.stack([T * r[-1], -Y], -1).reshape(-1, 2),
        "concrete", tint.reshape(-1, 3), wear.reshape(-1))


# ---- the gravity platform ------------------------------------------------------------------------------------------
def gravity(k):
    d = k.detail; X0, X1, Z0, Z1 = -40.0, 40.0, -27.5, 27.5; Y0, Y1, Y2, Y3 = 26.2, 32.6, 39.1, 45.6; msf = S((.46, .48, .48), .24)
    # shafts with transition frames, risers, access platforms
    shafts = [(-22, -13), (22, -13), (-22, 13), (22, 13)]
    for i, (x, z) in enumerate(shafts):
        shaft(k, x, z, [(12.5, -62), (10.2, -46), (8.0, -26), (6.6, -8), (5.9, 4), (5.4, 14), (5.4, 22)], f"sh{i}")
        with k.at((x, 0, z)):
            k.lathe([(5.4, 21.8), (5.8, 21.9), (5.8, 22.6), (5.2, 22.6), (4.6, Y0 - 1.2)], *msf, sides=(44, 16, 9)[d])
            n = (16, 8)[d] if d < 2 else 0; a = np.arange(max(n, 1)) * 2 * np.pi / max(n, 1)
            bars(k, [((5.7 * np.cos(t), 22.3, 5.7 * np.sin(t)), (6.6 * np.cos(t), Y0 - 1.1, 6.6 * np.sin(t))) for t in a[:n]], .28, msf, 4, .5)
            if d < 2:
                for y in (8.0, 17.5):
                    k.lathe([(5.5, y - .1), (7.2, y - .1), (7.2, y), (5.5, y)], *GRATE, sides=(24, 12)[d])
                    b = np.arange((24, 12)[d]) * 2 * np.pi / (24, 12)[d]
                    rail(k, [(7.12 * np.cos(t), y, 7.12 * np.sin(t)) for t in b], closed=True)
                    bars(k, [((5.6 * np.cos(t), y - 1.3, 5.6 * np.sin(t)), (7.0 * np.cos(t), y - .1, 7.0 * np.sin(t))) for t in b[::2]], .12, SAFE, 4,
                         to=0)
            yaw = k.rand(f"ld{i}", 0, 360)
            with k.at((0, 0, 0), yaw):
                with k.at((0, 8, 5.75), 0, 0):
                    ladder(k, 9.6)
                with k.at((0, 0, 6.15), 0, 2.4):
                    ladder(k, 8.1, cage=False)
                bars(k, [((s * 1.1, -5, 6.9), (s * 1.1, 6.5, 6.5)) for s in (-1, 1)], .5, S(YELLOW, .5), 10)          # fenders of the landing
                bars(k, [((s * 1.1, y, 5.4), (s * 1.1, y, 6.7)) for s in (-1, 1) for y in (-2, 2, 5.8)], .25, S(YELLOW, .5), 6, to=1)
            for j in range(5 if i in (1, 2) else 3):              # risers and J-tubes strapped to the shaft
                t = yaw / 57.3 + 1.5 + j * .24; c, s = np.cos(t), np.sin(t); r = k.rand(f"rs{i}{j}", .18, .34); o = r + .25
                run(k, [(c * (10.2 + o), -46, s * (10.2 + o)), (c * (8 + o), -26, s * (8 + o)), (c * (6.6 + o), -8, s * (6.6 + o)),
                    (c * (5.9 + o), 4, s * (5.9 + o)), (c * (5.8 + o), 14, s * (5.8 + o)), (c * (5.8 + o), Y0, s * (5.8 + o))],
                    r, S(k.choice(f"rc{i}{j}", (YELLOW, GREY, LIGHT)), .5), f"ri{i}{j}", 0)
            t = yaw / 57.3 + 1.5 + .4
            boxes(k, [(np.cos(t) * 6.1, y, np.sin(t) * 6.1, 1.6, .3, 1.6) for y in (6, 12, 20)], S(DARK), to=0)
    # underside, seawater caissons and an access way slung between the shafts
    underside(k, X0, X1, Z0, Z1, Y0, "g", pipes=22)
    for i in range(9):
        x, z = k.rand(f"cx{i}", -4, 4) + (0, 10, -9)[i % 3], (-16, 0, 16)[i // 3] + k.rand(f"cz{i}", -6, 6)
        r = k.rand(f"cr{i}", .28, .55)
        x = np.clip(x, -33, 33)
        if abs(z) < 24 and all(np.hypot(x - a, z - b) > 8 for a, b in shafts):
            bars(k, [((x, -14, z), (x, Y0, z))], 2 * r, S(k.choice(f"cc{i}", (YELLOW, GREY, SAND)), .5), 12, cut=10, caps=True)
            bars(k, [((x, y, z), (x, y + .3, z)) for y in (6, 14, 21)], 2 * r + .2, S(DARK), 14, caps=True, to=0)
            bars(k, [((x, 15, z), (x + 3.5, Y0 - 1, z)), ((x, 15, z), (x - 1.5, Y0 - 1, z + 3))], .3, S(YELLOW, .4), 6, to=1)
    for a, b in (((-15.6, -13), (15.6, -13)), ((-15.6, 13), (15.6, 13))):
        with k.at((a[0], 20.5, a[1] - .7)):
            L = b[0] - a[0]
            gallery(k, L, depth=1.5, ends=(False, False), knee=False)
            rail(k, [(0, 0, .05), (L, 0, .05)])
            bars(k, [((x, 0, z), (x, 5, z)) for x in np.linspace(1, L - 1, 6) for z in (0, 1.5)], .1, GALV, 4, to=1)
    # module support frame: trusses all round with utilities behind
    for face in ("-z", "+z", "-x", "+x"):
        with wall(k, X0, X1, Y0, Z0, Z1, face) as L:
            H = Y1 - Y0 - .2; n = int(round(L / 9.2)); xs = np.linspace(.5, L - .5, n + 1)
            bars(k, [((0, y, .1), (L, y, .1)) for y in (.1, H - .35)], .8, msf, 4, .95, cut=3)
            bars(k, [((x, 0, .1), (x, H, .1)) for x in xs], .75, msf, 4, .7, cut=2)
            bars(k, [((a, .4, .1), (b, H - .6, .1)) if i % 2 else ((b, .4, .1), (a, H - .6, .1)) for i, (a, b) in enumerate(zip(xs, xs[1:]))], .55,
                 msf, 4, .55, cut=3)
            boxes(k, [(x, y, .1, 1.7, 1.2, .3) for x in xs[1:-1] for y in (.5, H - .5)], msf, to=0)
            if d < 2:
                for i in range(n // 2):
                    a, b = xs[2 * i], xs[2 * i + 2]
                    with k.at((a, 0, -1.2)):
                        q = f"msf{face}{i}"
                        if k.rand(q) < .62:
                            open_bay(k, b - a, H, 4.5, q, C(SLATE), S(GREY, .3), brace=False)
                        else:
                            clad(k, b - a, H, q, k.choice(q + "c", CLADS), S(GREY, .3))
                if n % 2:
                    with k.at((xs[-2], 0, -1.2)):
                        clad(k, xs[-1] - xs[-2], H, f"msfe{face}", C(GREY), S(GREY, .3))
            else:
                k.panel((0, 0, -1.2), (L, 0, -1.2), (0, H, -1.2), *C((.30, .32, .33)))
            if face in ("-z", "+z"):
                with k.at((0, .55, .5)):
                    gallery(k, L, depth=1.5)
            else:
                run(k, [(1, 1.6, .9), (L - 1, 1.6, .9)], .3, S(SAND, .35), "ed" + face)
                run(k, [(1, 2.5, .8), (L - 1, 2.5, .8)], .18, GALV, "ee" + face)
    with k.using(cell=max(4, k.cell)):
        k.box((0, Y1 - .15, 0), (X1 - X0 + 2, .3, Z1 - Z0 + 2), *S(GREY, .4))
    edge = 28.3
    rail(k, [(-22, Y1, -edge), (40.8, Y1, -edge), (40.8, Y1, edge), (-22, Y1, edge)]); rail(k, [(-40.8, Y1, -edge + 5), (-40.8, Y1, edge - 5)])
    # process modules in three rows
    xs = [(-23.2, -11.0), (-10.2, 2.0), (2.8, 15.6), (16.4, 27.4), (28.2, 39.4)]; rows = [(-26.4, -9.6), (-8.8, 8.8), (9.6, 26.4)]
    tops = [[Y3, Y3, Y2, Y3, Y2], [Y3, Y3, Y3, Y3, Y2], [Y2, Y3, Y3, Y3, Y3]]
    styles = [["open", "clad"], ["clad", "open"], ["open", "clad"], ["clad", "clad"], ["clad", "open"]]
    for j, (z0, z1) in enumerate(rows):
        for i, (x0, x1) in enumerate(xs):
            for s, (y0, y1) in enumerate(((Y1, Y2), (Y2, Y3))):
                if tops[j][i] < y1:
                    continue
                push = k.rand(f"push{j}{i}{s}", -1.1, .5) if j != 1 else 0
                a, b = (z0 + push, z1) if j == 0 else (z0, z1 - push) if j == 2 else (z0, z1)
                f = {"-z": styles[i][s]} if j == 0 else {"+z": styles[i][1 - s]} if j == 2 else {}
                f["+x"] = ("clad" if j != 1 or s == 0 else "open") if i == 4 else "plain"; f["-x"] = "plain"
                if j:
                    f["-z"] = "plain"
                if j < 2:
                    f["+z"] = "plain"
                module(k, x0, x1, y0, y1, a, b, f"m{j}{i}{s}", f)
    for j, z, face in ((0, Z0, "-z"), (2, Z1, "+z")):            # galleries at mid height, stair towers in front
        for i, (x0, x1) in enumerate(xs):
            top = tops[j][i] >= Y3
            with wall(k, x0 - .4, x1 + .4, Y2, -26.9, 26.9, face) as L:
                gallery(k, L, depth=1.7, ends=(i in (0, 4), i in (0, 4)))
            if top:
                with wall(k, x0, x1, Y3, -25.4 if j == 0 else -26.4, 25.4, face) as L:
                    rail(k, [(0, 0, 0), (L, 0, 0)])
    stair_tower(k, 9.2, -30.3, Y0 + .6, Y3, key="st1"); stair_tower(k, -4, 30.3, Y0 + .6, Y3, key="st2")
    with k.at((43.2, 0, -6), 90):
        stair_tower(k, 0, 0, Y0, Y3 - 6.5, key="st3")
    # roof outfit
    for i, x in enumerate((29.8, 33.2, 36.6)):
        stack(k, x - 10.5, 20 + (i % 2), Y3, 61 + i * .8, 1.15, f"ex{i}")
    with k.at((-23, Y3, -5.6)):
        pipe_rack(k, 24, "r1")
    with k.at((-23, Y3, 5.8)):
        pipe_rack(k, 24, "r2", tiers=1, w=4.2)
    with k.at((29, Y2, 0)):
        pipe_rack(k, 10, "r3", tiers=3, w=6)
    with k.at((34, Y3, 24), 90):
        pipe_rack(k, 13, "r4", tiers=1, w=3)
    for i, (x, z, R, H) in enumerate(((-19.5, -20, 1.5, 7), (-15, -18.5, 1.0, 9), (30.5, 13, 1.3, 6), (35.6, 22.5, 1.1, 8), (4.5, 22.5, 1.0, 6),
        (18, -13, 1.2, 7))):
        vessel(k, (x, Y3, z), H, R, k.choice(f"vt{i}", PIPES), f"vt{i}", True)
    vessel(k, (-4, Y3 + 2.1, -20.5), 9.5, 1.5, S(LIGHT), "rv1")
    vessel(k, (-4, Y3 + 1.6, -15), 8, 1.1, S(SAND), "rv2")
    vessel(k, (9, Y2 + 2.2, -21), 9.8, 1.6, S(OFF, .3), "rv3")
    vessel(k, (9, Y2 + 1.7, -15.4), 10, 1.2, S(GREEN, .3), "rv4")
    for i, (x, y, z, yaw) in enumerate(((21, Y3, -23.6, 0), (22.5, Y3, -20.4, 0), (21, Y3 + 2.65, -23.6, 1), (33, Y2, -23.4, 0), (31.8, Y2, -20, 90),
        (-17, Y3, 14, 0), (-8, Y3, 23.4, 0), (-7.5, Y3, 20.4, 0))):
        container(k, x, y, z, yaw, f"ct{i}")
    for i, (x, y, z, yaw) in enumerate(((36, Y2, -14.5, 90), (24.5, Y3, -15.5, 90), (-15.5, Y2, 23.8, 0), (-19, Y2, 20.6, 0), (12, Y3, 13, 0))):
        basket(k, x, y, z, yaw, f"bk{i}")
    module(k, -13.5, -5, Y3, Y3 + 4.2, 11, 17, "hut1", {"-z": "clad", "+z": "clad", "+x": "clad", "-x": "clad"}, S(OFF))
    module(k, 24.6, 27.4, Y3, Y3 + 3.4, -8, 2, "hut2", {"-z": "clad", "+z": "plain", "+x": "clad", "-x": "plain"}, C(SAND))
    for i, (x0, x1, z0, z1, y) in enumerate(((28.4, 39.2, -26, -10, Y2), (3, 15.4, -18.6, -10, Y2), (-23, -11, -26, -9.8, Y3), (-10, 2, -26, -10, Y3),
        (16.6, 27.2, -26, -10, Y3), (-23, -11, 10, 26, Y2),
                                              (-10, 2, 10, 26, Y3), (3, 15.4, 10, 26, Y3), (16.6, 27, 9.8, 18, Y3), (28.4, 39.2, 10, 26, Y3))):
        roofkit(k, x0, x1, z0, z1, y, f"rk{i}")
    # drilling
    with k.at((9.2, 0, 0)):
        drill_floor(k, Y3, 54.6, 7.6, "df")
        with k.at((0, 54.6, 0)):
            derrick(k, 50, 11, 3.6, "dk")
        ramp(k, Y3 + 1.4, 54.8, -17.5, -7.5)
        with k.at((-9.4, 0, 0)):
            stair_tower(k, 0, 4.5, Y3, 54.6, size=(3.6, 2.2), key="dst")
    pipe_deck(k, 16.8, 27, -8.2, 2 - 5.2, Y3, "pd") ; pipe_deck(k, -10, 1.6, -2.6, 2.6, Y3, "pd2")
    # quarters, helideck, mast
    qx0, qx1, qz = -39.6, -25.2, 20.6
    top = quarters(k, qx0, qx1, -qz, qz, Y1, 7, "lq", blind=4)
    hub = _v((-41.5, top + 4.6, -3))
    with k.at(hub):
        helideck(k, 13.2, "hd")
    ry = top + 3.1; m = S(LIGHT, .28)
    for z in (-10.9, -3, 4.9):
        bars(k, [((qx0, top - 6.2, z), (-51.5, ry, z)), ((qx0, top - .3, z), (-46, ry, z)), ((qx0 + .3, top, z), (qx0 + .3, ry, z)),
             ((-31, top, z), (-31, ry, z)), ((-31, top + .2, z), (qx0, ry, z))], .42, m, 6)
        bars(k, [((-52, ry + .1, z), (-30.5, ry + .1, z))], .4, m, 4, .6, cut=4)
    bars(k, [((-51.3, ry, -10.9), (-51.3, ry, 4.9)), ((qx0, top - 6.2, -10.9), (qx0, ry, -3)), ((qx0, ry, -3), (qx0, top - 6.2, 4.9)),
         ((-45.5, ry - 3, -10.9), (-45.5, ry - 3, 4.9))], .3, m, 6)
    stairs(k, (-30, top, 7.6), (-30.0, hub[1], 2.0)) ; boxes(k, [(-29.6, hub[1] - .08, .6, 3.4, .1, 2.8)], GRATE, to=1)
    with k.at((-34, top, 14.5)):                                 # radomes, air plant and mast on the roof
        k.lathe([(0, 1.2), (1.2, 1.35), (1.7, 2.3), (1.7, 3.1), (1.2, 4.1), (0, 4.6)], "moulded", (.82, .82, .8), .15, sides=(20, 10, 6)[d],
            crease=80)
        bars(k, [((0, 0, 0), (0, 1.4, 0))], 1.2, S(GREY), 10)
        lattice(k, (5.5, 0, 3.5), (5.5, 17, 3.5), 1.6, .5, 11, .1, .05, S(RED, .3), n=3, up=(0, 0, 1))
        boxes(k, [(5.5, y, 3.5, 1.8, .12, .5) for y in (9, 12.5, 16)], GALV, to=1)
        bars(k, [((5.5, 17, 3.5), (5.5, 20.5, 3.5))], (.07, .1, .16)[d], GALV, 4)
    for i in range(4):
        x, z = -36.5 + 5.4 * (i % 2), -16.8 + 4.0 * (i // 2)
        k.box((x, top + 1.1, z), (3.4, 2.2, 2.6), *S(LIGHT))
        bars(k, [((x + s, top + 2.2, z), (x + s, top + 2.5, z)) for s in (-.8, .8)], 1.3, S(DARK), 14, caps=True, to=1)
        with wall(k, x - 1.7, x + 1.7, top, z - 1.3, z + 1.3, "-z"):
            louvre(k, .4, .6, 3.0, 1.9)
    q = qz + .1; rail(k, [(qx0, top, -q), (qx1, top, -q), (qx1, top, q), (qx0, top, q)], closed=True)
    stair_tower(k, -27.8, -22.1, Y1, top, 3.1, (4.6, 2.2), key="qs"); stair_tower(k, -36.6, 22.1, Y1, top, 3.1, (4.6, 2.2), key="qs2")
    with wall(k, qx0, qx1, Y1, -qz, qz, "-x") as L:
        for y in (6.2, 12.4):
            with k.at((L * .3, y, 0)):
                gallery(k, L * .4, depth=1.3); door(k, 1, 0, S(RED)); door(k, L * .4 - 1, 0, S(RED))
    # boats, cranes, flare
    for face, n in (("-z", 2), ("+z", 2)):
        with wall(k, -41, -22.5, Y1, -28.6, 28.6, face) as L:
            for i in range(n):
                with k.at((L * (.26 + .52 * i) - (.2 if face == "-z" else -.2), 0, 0)):
                    davit(k, f"lb{face}{i}", 8.6)
    with wall(k, X0 - 1, X1, Y1, 9, 22, "-x") as L:
        with k.at((6.5, 0, 0)):
            davit(k, "lbx", 8.6)
    for x, z, yaw, p, L, H in ((-18.6, -29.2, -58, 38, 44, 21), (31, 29.4, 152, 52, 46, 26)):
        with k.at((x, Y1 - .5, z)):
            crane(k, H, yaw, p, L, S(YELLOW, .3), f"cr{x}", 1.5, 1.15); s = np.sign(z)
            bars(k, [((-1, y, 0), (-1, y, -s * 4)) for y in (.3, 6.5)] + [((1, y, 0), (1, y, -s * 4)) for y in (.3, 6.5)], .5, msf, 4, .7)
            bars(k, [((0, -6, -s * 2), (0, 0, 0))], .9, msf, 8)
    a, b = _v((40, Y2 + 1.2, 14)), _v((91, 87, 20)); r, u, f = boom(k, a, b, 5.2, 1.9, "fl", S((.52, .50, .47), .42), 24)
    bars(k, [((39.5, Y2 - 5.5, z), a + (b - a) * .2 + (0, 0, z - 14)) for z in (11.5, 16.5)]
         + [((39, Y3 + 6, z), a + (b - a) * .27 + (0, 1, 0)) for z in (12.5, 17)], .34, S((.52, .50, .47), .42), 6)
    bars(k, [((38.6, Y3 - .2, z), (39, Y3 + 6, z)) for z in (12.5, 17)], .4, S(GREY, .4), 4)
    with k.at(b):
        k.box((0, -.4, 0), (4.6, .12, 4.2), *GRATE); rail(k, [(-2.3, -.3, -2.1), (2.3, -.3, -2.1), (2.3, -.3, 2.1), (-2.3, -.3, 2.1)], closed=True)
        for i, (x, z, h) in enumerate(((-.9, -.8, 5.6), (.9, -.6, 5.0), (0, .9, 6.4))):
            bars(k, [((x, -.4, z), (x, h, z))], .42, S(DARK, .7), 10, caps=True)
            bars(k, [((x, h - 1.3, z), (x, h + .2, z))], .8, S(DARK, .8), 12, caps=True)
    # snow that people have not cleared
    for i, (x0, x1, z0, z1, y, h, l) in enumerate(((3, 15, -26, -11, Y2, .5, 0), (28.5, 39, -26, -10, Y2, .45, 0), (-23, -11, 10, 26, Y2, .5, 0),
        (-23, -11, -26, -11, Y3, .45, 0), (-10, 2, -26, -11, Y3, .4, 0), (16.5, 27, -26, -11, Y3, .4, 0),
                                                 (17, 39, 10, 26, Y3, .5, 0), (-10, 15, 10, 26, Y3, .5, 0), (28.5, 39, -8.5, 8.5, Y2, .4, 0), (-39,
                                                     -26, 4, 20, top, .5, 0), (-39, -26, -20, -11, top, .4, 0),
                                                     (-40.5, -23.5, -27.8, -23.4, Y1, .5, 0), (-40.5, -23.5, 23.4, 27.8, Y1, .5, 0))):
        drift(k, x0, x1, z0, z1, y, h, f"dr{i}", l)


# ---- the jack-up ---------------------------------------------------------------------------------------------------
def jackup_leg(k, y0, y1, w, m):
    """Triangular lattice leg with toothed rack chords."""
    d = k.detail; n = int(round((y1 - y0) / 5.2))
    P = lattice(k, (0, y0, 0), (0, y1, 0), w, w, n, .55, .3, m, n=3, up=(0, 0, -1), coarse=(1.0, 1.0))
    c = P[0] * (1, 0, 1); inward = -c / np.linalg.norm(c, axis=1, keepdims=True); side = np.stack([-inward[:, 2], np.zeros(3), inward[:, 0]], 1)
    bars(k, np.concatenate([np.stack([c + side * s * .42 + (0, y0, 0), c + side * s * .42 + (0, y1, 0)], 1) for s in (-1, 1)]), .16,
         S((.40, .39, .37), .55), 4, .5, to=1)
    if d == 0:                                                   # rack teeth, inner braces and nodes
        ys = np.arange(max(y0, -4), y1, .62); t = []
        for q, s in zip(c, side):
            for g in (-1, 1):
                t += [(q + s * g * .5 + (0, y, 0), q + s * g * .66 + (0, y, 0)) for y in ys]
        bars(k, t, .3, S((.40, .39, .37), .55), 4, .3, caps=False)
        g = (P + P[:, [1, 2, 0]]) / 2; bars(k, np.stack([g, g[:, [1, 2, 0]]], 2), .16, m, 3)
    return c


def jackup(k):
    d = k.detail; Yb, Yd = 18.0, 26.0; hull, white = S(BLUE, .2), S(OFF, .2); legm = S((.55, .55, .52), .42)
    out = [(-9, -29), (9, -29), (30, 8), (30, 26), (-30, 26), (-30, 8)]                         # x, z; counter-clockwise from below
    legs = [(0, -17.5), (21, 15.5), (-21, 15.5)]; W = 9.5
    with k.using(cell=max(2.6, k.cell)):
        k.poly([(x, Yd, z) for x, z in out[::-1]], *S(GREY, .4), along=(1, 0, 0))
        k.poly([(x, Yb, z) for x, z in out], *S((.42, .20, .15), .45), along=(1, 0, 0))
        for (x0, z0), (x1, z1) in zip(out, out[1:] + out[:1]):
            for a, b, mm in ((Yb, Yb + 1.2, S((.42, .20, .15), .45)), (Yb + 1.2, Yd, hull)):
                k.panel((x1, a, z1), (x0, a, z0), (x1, b, z1), *mm)
    o = np.array(out, float)
    nrm = np.array([(q[1] - p[1], p[0] - q[0]) for p, q in zip(o, np.roll(o, -1, 0))])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    sides = []
    for i, ((x0, z0), (x1, z1)) in enumerate(zip(out, out[1:] + out[:1])):
        L = float(np.hypot(x1 - x0, z1 - z0)); yaw = float(np.degrees(np.arctan2(nrm[i][0], nrm[i][1]))); sides.append(((x1, Yb, z1), yaw, L))
        with k.at((x1, Yb, z1), yaw):                             # wall frame of this hull side
            bars(k, [((0, y, .06), (L, y, .06)) for y in (1.2, 7.9)], .22, hull, 4, .3, cut=4)
            bars(k, [((x, 1.3, .06), (x, 7.8, .06)) for x in np.arange(1.7, L - 1, 1.7)], .09, hull, 4, .24, to=0, cut=2.5)
            bars(k, [((0, 4.6, .1), (L, 4.6, .1))], .26, hull, 4, .3, cut=4)
            bars(k, [((0, 8.15, .02), (L, 8.15, .02))], .3, S(OFF, .3), 4, .34, cut=4)
            bars(k, [((x, 1.3, .1), (x, 7.8, .1)) for x in np.arange(6.8, L - 1, 6.8)], .3, hull, 4, .34, to=1)
            if i != 3:                                           # the cantilever slides over the stern
                rail(k, [(0, 8, -.1), (L, 8, -.1)])
            for j in range(int(L / 9)):
                q = f"hs{i}{j}"; x = L * (j + k.rand(q, .3, .7)) / int(L / 9); r = k.rand(q + "r")
                if r < .4:
                    run(k, [(x, 7.2, .25), (x, -.8, .25)], .16, S(GREY, .5), q, 0)
                    run(k, [(x + .5, 5.2, .22), (x + .5, -.4, .22)], .1, S(GREY, .5), q + "b", 0)
                elif r < .7:
                    boxes(k, [(x, 5.4, .25, 1.6, 1.1, .5)], S(GREY, .4), to=1)
                else:
                    quads(k, [rect(x - .5, 3.6, x + .5, 5.0, .02)], S((.7, .68, .6), .4), to=0)
            if i != 3:                                           # firewater ring, tray and lamps along the hull
                run(k, [(.4, 6.7, .5), (L - .4, 6.7, .5)], .13, S(RED, .35), f"hf{i}", 7); tray(k, (.4, 7.5, .5), (L - .4, 7.5, .5), .45, to=0)
                bars(k, [((x, y, 0), (x, y, .75)) for x in np.arange(1, L, 3) for y in (6.5, 7.4)], .08, GALV, 4, to=0)
                lamp(k, [(x, 8.2, .1) for x in np.arange(3, L, 9)])
            if L > 20 and i != 3:                                # inspection walkway and its ladder
                with k.at((L * .3, 2.6, .1)):
                    gallery(k, L * .34, depth=1.1); ladder(k, 5.6, cage=False)
    # bottom outfit, leg wells
    bars(k, [((x, Yb - .12, -10 if abs(x) < 12 else 4), (x, Yb - .12, 25.5)) for x in (-26, -13, -7, 7, 13, 26)], .5, S((.42, .20, .15), .45), 4, .3,
         cut=4, to=1)
    bars(k, [((-22, Yb - .1, z), (22, Yb - .1, z)) for z in (-1, 6)], .5, S((.42, .20, .15), .45), 4, .26, cut=4, to=1)
    ribs = lambda z: 9 + 21 * min(1.0, (z + 29) / 37) - .6       # half width of the hull bottom at z
    bars(k, [((-ribs(z), Yb - .05, z), (ribs(z), Yb - .05, z)) for z in np.arange(-27.5, 25.5, 2.1)], .1, S((.42, .20, .15), .45), 4, .22, cut=10,
         to=0)
    for i in range((14, 14, 0)[d]):                                # drains, raw water and mud lines below the hull
        q = f"bp{i}"
        z, z2 = k.rand(q + "z", -8, 24), k.rand(q + "w", -4, 24)
        a, b = k.rand(q + "a", -21, -3), k.rand(q + "b", 3, 21)
        r = k.rand(q + "r", .1, .26)
        h = Yb - .5 - r - k.rand(q + "h", 0, .5)
        c = k.rand(q + "c", -6, 6)
        run(k, [(a, Yb, z), (a, h, z), (c, h, z), (c, h, z2), (b, h, z2), (b, Yb, z2)], r, k.choice(q + "m", PIPES), q)
    for z in (1.5, 12, 23):
        tray(k, (-24, Yb - .6, z), (24, Yb - .6, z), .5, to=0)
        bars(k, [((x, Yb, z), (x, Yb - .7, z)) for x in np.arange(-24, 24.1, 4)], .06, GALV, 3, to=0)
    boxes(k, [(x, Yb - .32, z, .25, .16, 1.3) for x in (-16, 0, 16) for z in (-4, 9, 19)], ("glass", (.78, .77, .7), .8), to=0)
    for i in range((9, 9, 0)[d]):
        x, z = k.rand(f"bx{i}", -20, 20), k.rand(f"bz{i}", 0, 24)
        bars(k, [((x, Yb, z), (x, Yb - k.rand(f"bh{i}", .8, 2.6), z))], k.rand(f"br{i}", .3, .9), S(GREY, .5), 10, caps=True)
    for i, (x, z) in enumerate(((-24, 21), (24, 3), (3, 22))):
        bars(k, [((x, -9, z), (x, Yb, z))], .7, S(YELLOW, .5), 12, cut=4, caps=True); boxes(k, [(x, Yb - .4, z, 1.6, .8, 1.6)], S(GREY, .5), to=1)
    for i, (x, z) in enumerate(legs):
        with k.at((x, 0, z), 0 if i == 0 else 180):
            c = jackup_leg(k, -46, (98, 95, 96.5)[i], W, legm)
            r = 1.32; T = [(q[0] * r, q[2] * r) for q in c]
            if (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) < (T[1][1] - T[0][1]) * (T[2][0] - T[0][0]):
                T = T[::-1]
            k.poly([(a, Yb - .05, b) for a, b in T], *S(BLACK, .2))
            bars(k, [((a[0], Yb - .2, a[1]), (b[0], Yb - .2, b[1])) for a, b in zip(T, T[1:] + T[:1])], .5, S((.42, .20, .15), .45), 4, .5)
            bars(k, [((a[0], Yd + .5, a[1]), (b[0], Yd + .5, b[1])) for a, b in zip(T, T[1:] + T[:1])], .4, white, 4, 1.0)
            k.lathe([(0, -46.5), (5.5, -45), (7.5, -44), (5.5, -42.6), (0, -41.8)], *S(DARK, .7), sides=(18, 10, 6)[d])
            for q in c:                                          # jack houses round the chords
                v = q / np.linalg.norm(q); yaw = np.degrees(np.arctan2(v[0], v[2]))
                with k.at((*(q * 1.0)[:1], Yd, q[2]), yaw):
                    for s in (-1, 1):
                        k.box((s * 1.45, 4.6, .1), (1.7, 9.2, 2.3), *white)
                        boxes(k, [(s * 2.42, y, .1, .35, .95, 1.3) for y in (1.6, 3.2, 4.8, 6.4)], S(SLATE, .35), to=1)
                        bars(k, [((s * 2.5, y, .1), (s * 3.1, y, .1)) for y in (1.6, 3.2, 4.8, 6.4)], .62, S(GREY, .35), 10, caps=True, to=0)
                    k.box((0, 9.4, .1), (5.2, .5, 2.9), *S(GREY))
                    k.box((0, 4.6, 1.15), (1.5, 9.0, .3), *white)
                    rail(k, [(-2.5, 9.65, 1.45), (2.5, 9.65, 1.45)], toe=False)
                    boxes(k, [(s * 1.45, y, 1.28, 1.8, .16, .12) for s in (-1, 1) for y in (.9, 2.4, 4.0, 5.6, 7.2, 8.8)], S(SLATE, .3), to=0)
                    bars(k, [((s * 1.45, y, 1.2), (s * 1.45, y, 1.75)) for s in (-1, 1) for y in (1.65, 3.2, 4.8, 6.4, 8.0)], .8, S(SLATE, .35), 12,
                         caps=True, to=1)
                    bars(k, [((s * 1.45, y, 1.75), (s * 1.45, y, 2.2)) for s in (-1, 1) for y in (1.65, 3.2, 4.8, 6.4, 8.0)], .5, S(GREY, .35), 10,
                         caps=True, to=0)
                    bars(k, [((s * .95, .2, 1.36), (s * .95, 9, 1.36)) for s in (-1, 1)], .09, S(RED, .3), 6, to=0)
                    with k.at((0, 0, 1.3)):
                        ladder(k, 9.4)
                    with k.at((0, 4.6, 1.25)):
                        boxes(k, [(0, 0, .9, 5.2, .07, 1.5)], GRATE)
                        bars(k, [((s * 2.4, 0, .1), (s * 2.4, 0, 1.6)) for s in (-1, 1)], .1, S(GREY), 4, .16, to=0)
                        rail(k, [(-2.55, 0, .2), (-2.55, 0, 1.6), (2.55, 0, 1.6), (2.55, 0, .2)])
            T2 = [(a * .93, b * .93) for a, b in T]
            bars(k, [((a[0], Yd + 9.3, a[1]), (b[0], Yd + 9.3, b[1])) for a, b in zip(T2, T2[1:] + T2[:1])], .45, white, 4, .6)
    # accommodation round the bow leg
    qt = quarters(k, -23, -9.4, -8.5, 3.2, Yd, 4, "ja", 3.0); quarters(k, 9.4, 20.5, -6.5, 3.2, Yd, 3, "jb", 3.0)
    module(k, -9.4, 9.4, Yd, Yd + 6.2, -7.6, 1.5, "jc", {"-z": "clad", "+z": "clad"}, white)
    hub = _v((-20.5, qt + 5.2, -19.5))
    with k.at(hub):
        helideck(k, 11.5, "jh")
    m = S(LIGHT, .3); yb = hub[1] - 1.6
    ends = [(-28, -19.5), (-20.5, -27), (-13, -19.5), (-20.5, -12), (-26, -25), (-15, -25)]
    bars(k, [(p, (x, yb, z)) for p, (x, z) in zip([(-19, Yd - 3, -9.5), (-12.5, Yd - 3, -22.5), (-11, Yd - 1, -23.5), (-20, qt, -8),
         (-16.5, Yd - 4.5, -14.8), (-12.5, Yd - 5, -22)], ends)], .5, m, 8)
    bars(k, [((-29, yb + .1, z), (-12, yb + .1, z)) for z in (-24.5, -19.5, -14.5)], .4, m, 4, .6, cut=4)
    bars(k, [((-22, qt, -6), (-22, yb, -9.8)), ((-13, qt, -6), (-14, yb, -10)), ((-22, qt, -6), (-14, yb, -10))], .32, m, 6)
    stairs(k, (-11.4, qt, -5.0), (-11.4, hub[1], -10.4)); boxes(k, [(-12, hub[1] - .08, -11.4, 2.6, .1, 2.2)], GRATE, to=1)
    k.box((-19, qt + 1.5, .3), (5, 3, 4), *white); rail(k, [(-23, qt, -8.4), (-9.5, qt, -8.4), (-9.5, qt, 3.1), (-23, qt, 3.1)], closed=True)
    with k.at((-12.5, qt, .5)):
        lattice(k, (0, 0, 0), (0, 15, 0), 1.4, .5, 10, .1, .05, S(RED, .3), n=3, up=(0, 0, 1))
        bars(k, [((0, 15, 0), (0, 18, 0))], (.07, .1, .16)[d], GALV, 4)
        boxes(k, [(0, y, 0, 1.7, .12, .5) for y in (8, 11, 14)], GALV, to=1)
    with k.at((15.5, Yd + 9.25, -2)):
        k.lathe([(0, 1), (1.1, 1.15), (1.5, 2), (1.5, 2.7), (1.1, 3.5), (0, 3.9)], "moulded", (.82, .82, .8), .15, sides=(18, 10, 6)[d], crease=80)
        bars(k, [((0, 0, 0), (0, 1.2, 0))], 1.1, S(GREY), 10)
        k.box((-3.6, 1.1, 2.4), (3.2, 2.2, 2.4), *S(LIGHT)); rail(k, [(-6, 0, -4.4), (4.9, 0, -4.4), (4.9, 0, 5.1), (-6, 0, 5.1)], closed=True)
    # cantilever with drill floor and derrick
    red = S(RED, .34); zt = 41.0; h0, h1 = Yd + 1.0, Yd + 6.6
    for s in (-1, 1):
        x = s * 8.2
        bars(k, [((x, h0 + .3, 4), (x, h0 + .3, zt)), ((x, h1 - .3, 4), (x, h1 - .3, zt))], 1.2, red, 4, .6, cut=3, caps=True)
        k.box((x, (h0 + h1) / 2, (4 + zt) / 2), (.3, h1 - h0 - .6, zt - 4), *red)
        bars(k, [((x + g * .35, h0 + .5, z), (x + g * .35, h1 - .5, z)) for z in np.arange(5.5, zt, 1.9) for g in (-1, 1)], .5, red, 4, .1, to=0)
        k.box((x, Yd + .5, 23.5), (2.4, 1.0, 4), *S(DARK)); k.box((x, h1 + .6, 21), (2.4, 1.0, 3), *white)
        with wall(k, -8.8, 8.8, h1 - 1.6, 4, zt, "+x" if s > 0 else "-x") as L:
            gallery(k, L, depth=1.4)
            run(k, [(1, .9, .3), (L - 2, .9, .3)], .2, GALV, f"cl{s}")
            run(k, [(1, -1.6, .4), (L - 1, -1.6, .4)], .28, S(SAND), f"cm{s}")
            tray(k, (0, -2.4, .4), (L, -2.4, .4))
    ibeams(k, [((-8, h0 + 1.3, z), (8, h0 + 1.3, z)) for z in np.arange(6, zt, 4.2)] + [((-8, h1, z), (8, h1, z)) for z in np.arange(6, zt, 4.2)], .4,
        1.0, red, cut=4)
    bars(k, [((-8, h0 + .4, z), (8, h0 + .4, z + 4.2)) for z in np.arange(6, zt - 5, 4.2)], .3, red, 4, to=1)
    with k.using(cell=max(2.6, k.cell)):
        k.box((0, h1 + .1, 13.5), (15.6, .2, 18.6), *S(GREY, .4))
    for i in range((5, 5, 0)[d]):
        x = -5 + i * 2.4
        run(k, [(x, h0 + .2, 8), (x, h0 + .2, zt - 3), (x * .4, h0 + .2, zt - 3), (x * .4, h0 - 1.5, zt - 3)], k.rand(f"cp{i}", .12, .26),
            k.choice(f"cq{i}", PIPES), f"cr{i}")
    pipe_deck(k, -7.2, 7.2, 6, 11.5, h1 + .2, "jp"); pipe_deck(k, -7.2, -1, 13, 18, h1 + .2, "jq"); basket(k, 4, h1 + .2, 15.5, 90, "jbk", 5)
    dz = 33.0
    with k.at((0, 0, dz)):
        drill_floor(k, h1, h1 + 7, 7.4, "jdf", white)
        with k.at((0, h1 + 7, 0)):
            derrick(k, 47, 10.4, 3.4, "jdk", S((.62, .61, .57), .36), 7)
        # drive pipe down to the well
        ramp(k, h1 + .5, h1 + 7.1, -16.5, -7.3, m=white)
        bars(k, [((0, -30, 0), (0, h1, 0))], .85, S(YELLOW, .5), 14, cut=5)
        for x, z in ((1.8, 1.2), (-2, 1.4), (1.6, -1.6)):
            bars(k, [((x, Yd - 2, z), (x, h1, z))], .3, GALV, 8, to=1)
        with k.at((9.3, 0, 1), 90):
            stair_tower(k, 0, 0, h1, h1 + 7, size=(4.6, 2.2), key="jst")
    with wall(k, -8.8, 8.8, h0 - .2, 4, zt, "+z") as L:
        gallery(k, L, depth=1.6)
    for i, (x0, x1, z0, z1, y) in enumerate(((-23, -14, -4, 2.8, qt), (9.6, 20, -6.2, 3, Yd + 9.25), (-9, 9, -7.4, 1.2, Yd + 6.2),
        (13, 28, 5.2, 7.4, Yd + 5), (22.5, 29.4, 17, 25.6, Yd), (-29.4, -22.5, 17, 25.6, Yd), (-6, 6, 1.8, 6, Yd))):
        roofkit(k, x0, x1, z0, z1, y, f"jrk{i}", 1.3)
    for s in (-1, 1):                                            # bow: anchor winches, bollards, vents
        with k.at((s * 5.4, Yd, -26.6)):
            boxes(k, [(0, .2, 0, 3.6, .4, 2.6)], S(DARK))
            bars(k, [((-1.2, 1.3, 0), (.8, 1.3, 0))], 1.5, S(GREY, .5), 16, caps=True)
            bars(k, [((x, 1.3, 0), (x + .12, 1.3, 0)) for x in (-1.3, .8)], 2.3, S(GREEN, .3), 20, caps=True, to=1)
            boxes(k, [(1.45, .9, 0, .8, 1.3, 1.2)], S(GREEN, .3))
        bars(k, [((s * x, Yd, -28.3), (s * x, Yd + .8, -28.3)) for x in (1.2, 1.9)], .4, S(BLACK, .4), 10, caps=True, to=1)
        cabinets(k, s * 9.6 - 1.5, -21.5, 3, f"jbw{s}", Yd)
        run(k, [(s * 2.2, Yd, -27), (s * 2.2, Yd + 1.8, -27), (s * 2.2, Yd + 1.8, -27.8), (s * 2.2, Yd + 1.3, -27.8)], .2, S(OFF), "", 0)
        run(k, [(s * 7.2, Yd + .5, -24.4), (s * 13.6, Yd + .5, -12), (s * 13.6, Yd + .5, -9)], .16, S(RED), f"jbf{s}")
    # deck houses, mud plant, cargo
    module(k, 12, 28.5, Yd, Yd + 5, 5, 7.6, "jm1", {"-z": "clad", "+z": "clad", "+x": "clad", "-x": "clad"}, C(LIGHT))
    module(k, -28.5, -12.5, Yd, Yd + 5, 4.6, 7.4, "jm2", {"-z": "clad", "+z": "clad", "+x": "clad", "-x": "clad"}, C(SLATE))
    for i in range(4):
        vessel(k, (-27.6 + 2.7 * i if i < 2 else 27.4 - 2.7 * (i - 2), Yd + (5 if i < 2 else 5), 6), 5.2, 1.15, S(OFF, .3), f"jv{i}", True)
    for i, (x, z, yaw) in enumerate(((11.5, 22.8, 90), (-12, 10.6, 90), (11.8, 11.4, 90))):
        container(k, x, Yd, z, yaw, f"jct{i}", 5.0)
    basket(k, -12.2, Yd, 22, 90, "jb2", 5); basket(k, 24.6, Yd, 2.6, 62, "jb3", 5)
    with k.at((-11.5, Yd, 24)):
        pipe_rack(k, 23, "jr", tiers=1, w=1.8)
    for i, (x, z, yaw, p, L, H) in enumerate(((27.9, 2, 160, 34, 38, 13), (-27.9, 1.6, 172, 30, 38, 13), (10.8, 27.2, 25, 60, 32, 10))):
        with k.at((x, Yd - 1.5 if i < 2 else Yd - 3, z)):
            if i < 2:
                k.lathe([(0, -5.2), (.7, -5.2), (1.62, 0)], *S(LIGHT, .25), sides=(28, 10, 6)[d])
            crane(k, H, yaw, p, L, S(YELLOW if i != 1 else (.68, .48, .12), .32), f"jcr{i}", 1.3); s = np.sign(x)
            k.box((-s * 1.3 if i < 2 else 0, -1.4 if i < 2 else 0, 0 if i < 2 else -1.2), (3.2, 2.8, 2.8), *hull)
    for i in (1, 5):                                             # boats along the raked bow
        p, yaw, L = sides[i]
        with k.at((p[0], Yd, p[2]), yaw):
            for j in range(2 if i == 1 else 1):
                with k.at((L * (.35 + .3 * j) if i == 1 else L * .25, 0, .6)):
                    davit(k, f"jl{i}{j}", 8.4)
    p, yaw, L = sides[4]
    with k.at((p[0], Yb, p[2]), yaw):
        with k.at((L * .8, 0, 0)):
            ladder(k, 8)
    for i, (x0, x1, z0, z1, y, h) in enumerate(((-9, 9, -28.6, -24.5, Yd, .5), (12, 20, 17, 25.6, Yd, .3), (-29.6, -24, 17, 25.6, Yd, .45),
        (24, 29.6, 18, 25.6, Yd, .45), (-23, -14, -8, 3, qt, .45), (9.5, 20.4, -6.3, 3, Yd + 9.25, .4), (-9, 9, -7.4, 1.4, Yd + 6.2, .45),
        (0, 7.5, 12, 21, h1 + .2, .3), (-9, 9, 1.8, 3.9, Yd, .5))):
        drift(k, x0, x1, z0, z1, y, h, f"jd{i}")


# ---- the wellhead platform -----------------------------------------------------------------------------------------
def wellhead(k):
    d = k.detail; yel = S(YELLOW, .38); wet = S((.21, .22, .16), .42); Yc, Ym = 13.0, 20.0; top, foot = 14.0, -47.0
    half = lambda y: 5.6 + (top - y) * .078
    cs = ((-1, -1), (1, -1), (1, 1), (-1, 1)); at = lambda i, y: _v((cs[i % 4][0] * half(y), y, cs[i % 4][1] * half(y)))

    def leg(y0, y1, w, m, sides):
        bars(k, [(at(i, y0), at(i, y1)) for i in range(4)], w, m, sides, cut=3)
    n = 20; leg(2.2, top, 1.25, yel, n); leg(foot, 2.2, 1.27, wet, n)
    lv = [9.5, -6.5, -25.0, -44.5]
    for y in lv:
        bars(k, [(at(i, y), at(i + 1, y)) for i in range(4)], .72, yel if y > 2 else wet, 12, cut=3)
        if y < 0:
            bars(k, [(at(0, y), at(2, y)), (at(1, y), at(3, y))], .5, wet, 10, to=1)
    for y0, y1 in zip(lv[1:], lv):
        for i in range(4):
            for a, b in ((at(i, y0), at(i + 1, y1)), (at(i + 1, y0), at(i, y1))):
                if y1 > 0:                                        # change of colour in the splash zone
                    c = a + (b - a) * (2.2 - a[1]) / (b[1] - a[1]); bars(k, [(c, b)], .62, yel, 12, cut=3); bars(k, [(a, c)], .64, wet, 12, cut=4)
                else:
                    bars(k, [(a, b)], .66, wet, 12, cut=6)
    if d == 0:                                                   # joint cans and anodes
        bars(k, [(at(i, y - .9), at(i, y + .9)) for i in range(4) for y in lv], 1.42, wet, 20, caps=True)
        bars(k, [(at(i, 8.6), at(i, 10.4)) for i in range(4)], 1.44, yel, 20, caps=True)
        bars(k, [(at(i, y - 1), at(i, y + 1)) for i in range(4) for y in (-14, -32)], 1.7, S(LIGHT, .8), 6, caps=True)
        bars(k, [(at(i, 11.8), at(i, 12.0)) for i in range(4)], 1.5, S(DARK), 20, caps=True)
    X, Z = 9.5, 8.0
    # conductors and risers with guide frames
    con = [(x, z) for x in (-2.6, 0, 2.6) for z in (-1.3, 1.3)]
    bars(k, [((x, foot, z), (x, 2.2, z)) for x, z in con], .78, wet, 14, cut=8)
    bars(k, [((x, 2.2, z), (x, Yc + 1, z)) for x, z in con], .76, yel, 14, cut=3)
    for y in (9.5, -6.5, -25):
        m = yel if y > 0 else wet
        r = half(y)
        bars(k, [((-r, y, z), (r, y, z)) for z in (-2.4, 2.4)] + [((x, y, -2.4), (x, y, 2.4)) for x in (-3.9, -1.3, 1.3, 3.9)], .36, m, 8, to=1)
    for i, (sx, sz) in enumerate(((-1, -1), (-1, 1), (1, 1))):
        q = lambda y, o: (sx * (half(y) + .1), y, sz * (half(y) - o)); r = (.22, .28, .18)[i]; o = 1.3
        run(k, [q(foot, o), q(2.2, o)], r + .01, wet, f"wr{i}", 0)
        run(k, [q(2.2, o), (sx * 6.5, Yc - 1.2, sz * 4.2), (sx * 6.5, Yc + 1.5, sz * 4.2), (sx * 3, Yc + 1.5, sz * 4.2)], r, S(YELLOW, .4), f"wq{i}",
            5)
        bars(k, [((sx * (half(y) - .2), y, sz * (half(y) - o)), (sx * (half(y) + .3), y, sz * (half(y) - o))) for y in (5, 9)], .75, S(DARK), 10,
             caps=True, to=0)
    # decks
    underside(k, -X, X, -Z, Z, Yc, "wc", grid=(5.2, 5.2), step=1.2, deep=.7, m=yel, pipes=8)
    with k.using(cell=max(2, k.cell)):
        k.box((0, Ym - .06, 0), (2 * X + 1.6, .12, 2 * Z + 1), *S(GREY, .4))
    ibeams(k, [((x, Ym - .12, -Z - .4), (x, Ym - .12, Z + .4)) for x in (-X - .5, -5.6, 0, 5.6, X + .5)]
        + [((-X - .7, Ym - .13, z), (X + .7, Ym - .13, z)) for z in (-Z - .3, -5.2, 0, 5.2, Z + .3)], .34, .75, yel, cut=3)
    ibeams(k, [((x, Ym - .12, -Z), (x, Ym - .12, Z)) for x in np.arange(-X + .9, X, 1.25)], .14, .32, yel, cut=5, to=0)
    P = [(sx * 5.6, sz * 5.2) for sx, sz in cs]
    bars(k, [((x, Yc - 1, z), (x, Ym - .3, z)) for x, z in P], .7, yel, 14, cut=2); j = [1, 2, 3, 0]
    bars(k, [((P[i][0], Yc + .2, P[i][1]), (P[q][0], Ym - .9, P[q][1])) for i, q in enumerate(j) if i != 0], .34, yel, 10)
    bars(k, [((sx * X, Yc, sz * Z), (sx * X, Ym - .5, sz * Z)) for sx, sz in cs], .26, yel, 4)
    e = .1
    rail(k, [(3.2, Yc, -Z + e), (X - e, Yc, -Z + e), (X - e, Yc, Z - e), (-X + e, Yc, Z - e), (-X + e, Yc, -Z + e), (1.6, Yc, -Z + e)])
    x, z = X + .7, Z + .4
    rail(k, [(-x, Ym, -z), (x, Ym, -z), (x, Ym, z), (-x, Ym, z)], closed=True)
    # wellheads on the cellar deck
    for i, (x, z) in enumerate(con):
        with k.at((x, Yc, z)):
            c = S(k.choice(f"wx{i}", (YELLOW, RED, GREEN)), .3)
            bars(k, [((0, 0, 0), (0, 3.1, 0))], .42, c, 10)
            boxes(k, [(0, y, 0, .75, .5, .75) for y in (.9, 1.7, 2.5)], c, to=1)
            bars(k, [((0, y, 0), (0, y + .12, 0)) for y in (.5, 1.25, 2.05, 2.9, 3.1)], .8, S(DARK), 12, caps=True, to=0)
            s = np.sign(z)
            bars(k, [((0, 2.5, 0), (0, 2.5, s * 1)), ((0, 1.7, 0), (.95, 1.7, 0))], .22, c, 8, to=1)
            bars(k, [((0, 2.5, s * .7), (0, 2.5, s * .74)), ((.8, 1.7, 0), (.84, 1.7, 0))], .6, S(RED), 12, caps=True, to=0)
            run(k, [(0, 2.5, s), (0, 2.5, s * 1.6), (0, 4.3 + .3 * (i % 3), s * 1.6), (6.4 - x, 4.3 + .3 * (i % 3), s * 1.6)], .11,
                k.choice(f"wm{i}", (GALV, S(LIGHT), S(SAND))), f"wt{i}", 3)
    for i in range(3):
        run(k, [(6.6 + .55 * i, Yc + .6, -6), (6.6 + .55 * i, Yc + .6 + .3 * i, 6.4), (6.6 + .55 * i, Yc + 4.6, 6.4), (-4, Yc + 4.6 + .3 * i, 6.4)],
            .2 - .03 * i, k.choice(f"wh{i}", PIPES), f"wh{i}", 3)
    with k.at((-7.4, Yc, 1.2), 90):
        vessel(k, (0, 1.35, 0), 6.0, .8, S(LIGHT), "wv")
    cabinets(k, -5.2, 6.9, 4, "wcab", Yc)
    tray(k, (-X + .5, Ym - 1.1, -3), (X - .5, Ym - 1.1, -3), .45)
    tray(k, (-3.4, Ym - 1.3, -Z + 1), (-3.4, Ym - 1.3, Z - 1), .4)
    lamp(k, [(x, Ym - .8, -Z) for x in (-6, 0, 6)], (0, 0, -1)); lamp(k, [(x, Ym - .8, Z) for x in (-6, 0, 6)])
    roofkit(k, -9, 2.6, -7.8, -1.6, Ym, "wrk", 1.2); roofkit(k, 3.4, 9.6, -3, 7.6, Ym, "wrl", .5)
    module(k, -9.2, -5.9, Yc, Yc + 3.0, -7.6, -3.4, "wcr", {"-z": "clad", "+z": "clad", "-x": "clad", "+x": "clad"}, S(OFF, .2))
    pump(k, 3.6, 6.6, "wpc", Yc)
    cabinets(k, -5.4, -6.9, 3, "wcf", Yc)
    for i in range(6):                                           # test manifold and drain lines below the upper deck
        run(k, [(-5 + 1.6 * i, Yc + .3, -4.6), (-5 + 1.6 * i, Ym - 1.6 - .25 * (i % 2), -4.6), (-5 + 1.6 * i, Ym - 1.6 - .25 * (i % 2), -2.4)], .09,
            k.choice(f"wdm{i}", PIPES), f"wd{i}", 2.5)
    run(k, [(-5.6, Yc + 1.1, -4.6), (4.6, Yc + 1.1, -4.6), (4.6, Yc + 1.1, -6.6), (4.6, Yc, -6.6)], .17, S(SAND), "wdh", 3)
    # main deck: shelter, power, hatches, cargo
    module(k, -9.2, -3.6, Ym, Ym + 3.3, 2.6, 7.6, "wsh", {"-z": "clad", "+z": "clad", "-x": "clad", "+x": "clad"}, S(OFF, .25))
    for i in range(3):
        with k.at((-8.1 + 1.75 * i, Ym + 3.9, 5), 0, -48):
            boxes(k, [(0, 0, 0, 1.6, .06, 2.6)], S(DARK)); boxes(k, [(0, .045, 0, 1.5, .02, 2.5)], ("glass", (.05, .08, .16), 0), to=1)
        bars(k, [((-8.1 + 1.75 * i + s, Ym + 3.2, 4.4), (-8.1 + 1.75 * i + s, Ym + 4.5, 4.4)) for s in (-.5, .5)], .06, GALV, 4, to=1)
    boxes(k, [(x, Ym + .1, z * 1.0, 1.9, .2, 1.9) for x, z in con], S(YELLOW, .35))
    boxes(k, [(x, Ym + .26, z, .5, .1, .12) for x, z in con], S(DARK), to=0)
    vessel(k, (7.6, Ym, 5.6), 3.4, .75, S(OFF, .3), "wt", True)
    pump(k, 3.4, 6.4, "wpp", Ym)
    pump(k, .2, 6.4, "wpq", Ym)
    container(k, -5.6, Ym, -5.6, 0, "wct", 4.5)
    basket(k, 1.6, Ym, -6.6, 0, "wbk", 4, 1.6)
    cabinets(k, 4.8, 3.8, 2, "wc2", Ym)
    with k.at((7.8, Ym, -5.8)):
        crane(k, 4.6, -140, 24, 14, S(YELLOW, .3), "wcr", .6, .5)
    with k.at((X + .4, Ym - .4, 1.5)):
        r, u, f = boom(k, (0, 0, 0), (17, 8.5, 1.5), 1.6, .6, "wv", S(GREY, .35), 14)
        tip = _v((17, 8.5, 1.5))
        bars(k, [((-.4, -4.8, z), (6, 2.6, .5 + z * .4)) for z in (-1, 1)], .2, S(GREY, .35), 6)
        bars(k, [(tip - f, tip + (0, 2.2, 0))], .26, S(DARK, .6), 8, caps=True)
    # navigation lights and mast
    for sx, sz in cs:
        with k.at((sx * (X + .6), Ym, sz * (Z + .3))):
            bars(k, [((0, 0, 0), (0, 2.6, 0))], (.09, .12, .2)[d], S(LIGHT), 6)
            bars(k, [((0, 2.6, 0), (0, 3.0, 0))], .3, ("glass", (.85, .8, .6), .9), 10, caps=True, to=1)
            boxes(k, [(0, 3.05, 0, .36, .08, .36)], S(DARK), to=0)
    with k.at((-8.6, Ym + 3.3, 7)):
        lattice(k, (0, 0, 0), (0, 7.5, 0), .6, .3, 9, .06, .035, GALV, n=3, up=(0, 0, 1))
        bars(k, [((0, 7.5, 0), (0, 9.4, 0))], (.05, .08, .12)[d], GALV, 4)
        k.lathe([(0, 0), (.5, .05), (.55, .5), (0, .6)], "moulded", (.8, .8, .78), .2, sides=(14, 8, 5)[d], base=(0, 5.2, -.5), axis=(0, 0, -1))
    # boat landing, stairs and ladders on the front (-z)
    r = half(2) + .2
    with k.at((0, 0, -r)):
        z = -2.6
        for y in (1.2, 3.4):
            boxes(k, [(0, y, (z - .2) / 2 - .4, 6.6, .08, 1.9)], GRATE)
            bars(k, [((-3.4, y - .1, q), (3.4, y - .1, q)) for q in (-.6, z)], .3, S(YELLOW, .5), 8)
            bars(k, [((x, y - .1, .4), (x, y - .1, z)) for x in (-3.3, -1.1, 1.1, 3.3)], .26, S(YELLOW, .5), 8, to=1)
        xs = np.linspace(-3.4, 3.4, 7)
        bars(k, [((x, -2.2, z - .25), (x, 4.6, z - .25)) for x in xs], .42, S(YELLOW, .5), 10, caps=True)
        bars(k, [((x, -1.6, z - .5), (x, 4.2, z - .5)) for x in xs], .3, ("moulded", BLACK, .5), 8, caps=True, to=1)
        bars(k, [((-3.6, y, z - .1), (3.6, y, z - .1)) for y in (-2, 4.4)], .34, S(YELLOW, .5), 10)
        bars(k, [((x, -2, z), (x, -6.5, r - half(-6.5))) for x in (-3, 3)]
             + [((s * 3.4, 4.4, z), (s * half(8.5), 8.5, r - half(8.5))) for s in (-1, 1)], .34, S(YELLOW, .5), 10)
        rail(k, [(-3.3, 3.44, -.6), (-3.3, 3.44, z + .2)]); stairs(k, (2.6, 1.24, -1.0), (-.6, 3.44, -1.0), .7)
        stairs(k, (-2.4, 3.44, -1.2), (2.4, 8.3, -1.2))
        boxes(k, [(3.2, 8.26, -1.2, 1.8, .08, 2.2)], GRATE)
        rail(k, [(2.4, 8.3, -2.2), (4.1, 8.3, -2.2), (4.1, 8.3, -.1), (2.4, 8.3, -.1)])
        bars(k, [((3.2, 8.2, -1.2), (3.2, 4.4, z)), ((3.2, 8.2, -2), (4.6, Yc - .7, -1.5)), ((4, 8.2, -.2), (4.6, Yc - .7, -.2))], .16, yel, 6, to=1)
        with k.at((2.4, 8.3, -.95), 180):
            ladder(k, Yc - 8.3)
    with wall(k, -X, X, Yc, -Z, Z, "+z"):
        with k.at((2, 0, .2)):
            ladder(k, Ym - Yc)
    with k.at((X + 1.7, 0, 0), 90):                              # stair between the decks, outside the +x edge
        stairs(k, (3.6, Yc, 0), (-3.4, Ym, 0))
        boxes(k, [(4.6, Yc - .05, -.5, 2, .08, 2.4), (-4.4, Ym - .05, -.2, 2, .08, 1.8)], GRATE)
        bars(k, [((q, Yc - .1, -1.6), (q, Yc - .1, .6)) for q in (3.7, 5.5)] + [((q, Ym - .15, -1.6), (q, Ym - .15, .6)) for q in (-3.5, -5.3)], .16,
             yel, 4, .2, to=1)
        rail(k, [(3.7, Yc, .65), (5.6, Yc, .65), (5.6, Yc, -1.6)]); rail(k, [(-3.4, Ym, .65), (-5.4, Ym, .65), (-5.4, Ym, -.8)])
    for i, (x0, x1, z0, z1, y, h) in enumerate(((-9.6, -4, -7.8, 2.4, Ym, .3), (3.6, 10, -4, 3, Ym, .28), (-3.4, 3, 2.4, 8, Ym, .25),
        (-9.1, -3.7, 2.7, 7.5, Ym + 3.3, .25))):
        drift(k, x0, x1, z0, z1, y, h, f"wd{i}")


PARTS = (Part("platform_gravity", "Concrete gravity platform", "water", gravity), Part("platform_jackup", "Jack-up drilling rig", "water", jackup),
         Part("platform_wellhead", "Wellhead platform", "water", wellhead))
