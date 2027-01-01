"""Plants of the car park in winter, as plain geometry: no cut-out textures, so that they stand shadows, distance and both backends."""
import zlib
import numpy as np
from ..mesh import unit
from .houses_snow import FLOWN, SNOW, noise, smooth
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


def spruce_small(k):
    spruce_tree(k, 6.4, 1.75, "small"); k.bank([(-.6, 0, .1), (.6, 0, -.1)], 1.7, .32, "foot")


def beech(k):
    """A very large copper beech. It is bare but for the brown leaves that beeches keep low in the crown all winter, and rime lies on every limb."""
    d = k.detail; r = _dice(k, "beech"); ends, grey = [], (.74, .73, .71)
    def limb(a, way, long, thick, level):
        """A bending branch; returns the points along it."""
        full = 6 if level < 3 else 3; p = [np.array(a, float)]; way = np.array(way, float)
        for _ in range(full):
            way = way / np.linalg.norm(way) + np.array([(r.rand() - .5) * .42, .13, (r.rand() - .5) * .42]); way /= np.linalg.norm(way); p.append(p[-1] + way * long / full)
        p = p[::(1, 2, 3)[d]] if level < 3 else p[::(1, 3, 3)[d]]; n = len(p) - 1       # coarser levels skip points of the same limb
        sides = ((12, 8, 6, 4, 3), (7, 5, 3, 3, 3), (5, 3, 3, 3, 3))[d][level]; ring = np.linspace(1, .55, n + 1)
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
    k.lathe([(.95, -1.2), (.78, 0), (.60, .7), (.54, 1.6), (.50, 2.3)], "foliage", grey, .2, (18, 9, 5)[d], turn=7)
    grow((0, 2.2, 0), (.03, 1, .02), 7.0, .50, 0)
    # Twigs, and the leaves that hold on.
    tip, way = np.array([e[0] for e in ends]), np.array([e[1] for e in ends]); each = (9, 3, 1)[d]; tip, way = np.repeat(tip, each, 0), np.repeat(way, each, 0); z = r.rand(len(tip), 6)
    blades(k, tip - way * z[:, :1] * .5, way + (z[:, 1:4] - .5) * 1.7, (z[:, 3:6] - .5) + (0, .8, 0), (.55, .9, 1.9)[d] * (.6 + .8 * z[:, 4]), (.035, .07, .20)[d], tuple(x * .5 for x in BARK), .05, .8 + .4 * z[:, 5])
    keep = z[:, 0] < np.clip(1.15 - tip[:, 1] / 17, .12, .8); each = (7, 2, 1)[d]; at, go = np.repeat(tip[keep], each, 0), np.repeat(way[keep], each, 0); z = r.rand(len(at), 6)
    blades(k, at + (z[:, :3] - .5) * .8, go * .4 + (z[:, 1:4] - .5) * 1.8 + (0, -.5, 0), z[:, 3:6] - .5 + (0, .55, 0), (.14, .30, .6)[d] * (.7 + .6 * z[:, 4]), (.085, .20, .42)[d], COPPER, .1, .7 + .6 * z[:, 5])
    k.bank([(-1.6, 0, .2), (0, 0, -.9), (1.6, 0, .1)], 2.0, .5, "foot")


def hedge(k):
    """Clipped laurel: a dark body, leaves all over it and a thick cap of snow."""
    d = k.detail; r = _dice(k, "hedge"); L, W, H = 4.0, .95, 1.35
    k.box((0, (H - 1.3) / 2, 0), (L - .16, H + 1.3 - .1, W - .18), "foliage", (.03, .06, .025), .2)
    n = (5200, 1500, 90)[d]; z = r.rand(n, 8); way = np.where(z[:, 0] < .46, 0, np.where(z[:, 0] < .92, 1, np.where(z[:, 0] < .96, 2, 3)))
    face = np.array([(0, 0, -1), (0, 0, 1), (1, 0, 0), (-1, 0, 0)], float)[way]; u = (z[:, 1] - .5) * np.where(way < 2, L, W); across = np.array([(1, 0, 0), (1, 0, 0), (0, 0, 1), (0, 0, 1)], float)[way]
    half = np.where(way < 2, W, L) / 2; at = face * (half - .10 + .07 * z[:, 2])[:, None] + across * u[:, None]; at[:, 1] = .03 + (H - .16) * z[:, 3]
    with k.using(snow=.15):
        blades(k, at, face * .55 + across * (z[:, 4:5] - .5) * 1.7 + np.stack([0 * u, z[:, 5] * 1.0 - .2, 0 * u], 1), face * .6 + (0, .8, 0), (.13, .22, .7)[d] * (.7 + .6 * z[:, 6]), (.062, .13, .40)[d], LAUREL, .25, .65 + .75 * z[:, 7])
    # The cap: thick and thin by turns, its rims sagging over the leaves in lobes. Both ends are alike, so that lengths join.
    m = ((64, 15), (24, 7), (5, 3))[d]; x = np.linspace(-L / 2, L / 2, m[0]); q = np.linspace(1, -1, m[1]); X, Q = np.meshgrid(x, q); inner = smooth(0, .55, L / 2 - np.abs(X)); side = np.sign(Q)
    f = lambda key, a, b=.9: (noise(k, key, X / a + 50, side * 7 + Q * W / b + 50) - .5) * inner
    sag = np.clip(np.abs(Q) * 1.30 - .30, 0, 1) ** 2; Z = Q * (W / 2 + .13) + side * sag * (.10 * f("rim", .5) + .05 * f("rim2", .17)); h = H - .10 + (.27 + .30 * f("cap", 1.1) + .09 * f("cap2", .33)) * (1 - np.abs(Q) ** 3.5) - sag * (.09 + .34 * f("lobe", .42) + .12 * f("lobe2", .15))
    k.grid(np.stack([X, h, Z], -1), SNOW, FLOWN, .1, crease=180)
    k.bank([(-L / 2, 0, -W / 2 - .05), (L / 2, 0, -W / 2 - .05)], .8, .28, "f", taper=False); k.bank([(-L / 2, 0, W / 2 + .05), (L / 2, 0, W / 2 + .05)], .8, .3, "b", taper=False)
