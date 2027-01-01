"""An unbranded desert pickup for the games: a wide open cab without a roof, a short bed, broad black arches, studded winter tyres and steel bumpers.

    python 3d-factory/producer/vehicle.py --out DIR

Needs NumPy only. Metres, +Y up, +Z forward, so its left side lies at +X; Y = 0 is the ground under the tyres at rest. Writes DIR/arctic-pickup.glb
and DIR/manifest.json with the anchors. Same input, same bytes. Its stance follows fast off-road pickups such as
the Ford Raptor, as the owner asked; every shape is made here, and it has no badge, name or lettering.

Nodes: `body` (one mesh per material, all parts that do not move), `wheel` (one wheel about its axle along X, to be drawn four times), `steering` and
`body-lod1`, `wheel-lod1` (about a tenth of the triangles). Materials: `paint` and `accent` take the colours of a livery, the others are in MATERIALS.
COLOR_0 holds how open each point lies to the sky and the land around it, 0 to 1: a picture multiplies the light from all sides by it.
"""
import argparse, hashlib, json, struct
from pathlib import Path
import numpy as np

NAME = "arctic-pickup"
FRONT, REAR, SIDE, RADIUS, WIDE = 1.62, -1.78, .87, .43, .31          # axles, half the track, and the tyre
NOSE, TAIL, LOW = 2.44, -2.72, .60                                    # of the body without its bumpers, and its lower edge
ARCH, RAIL, FLOOR, COWL, SCREEN = .545, 1.34, .88, 1.36, 1.86             # wheel arch, top of the bed, its floor, foot of the windscreen, its top
CAB0, CAB1 = .86, -1.38                                             # the cab at its foot: front and back
WHEEL = (.40, 1.44, .37)                                            # the middle of the steering wheel
BED0, BED1 = -1.46, -2.66                                           # inside the bed
ANCHORS = {"bed": [0, FLOOR, -2.06], "driver": [.40, .84, -.52], "steering": [.40, 1.44, .37], "axleFront": [SIDE, RADIUS, FRONT], "axleRear": [SIDE, RADIUS, REAR], "lampLeft": [.78, 1.09, 2.44], "lampRight": [-.78, 1.09, 2.44]}
MATERIALS = {  # base colour (linear), metallic, roughness, emissive
    "paint": ((.55, .03, .015), 0, .32, 0), "accent": ((.86, .87, .86), 0, .35, 0), "trim": ((.022, .023, .025), 0, .72, 0), "dark": ((.006, .006, .007), 0, .9, 0),
    "metal": ((.62, .63, .64), 1, .38, 0), "tyre": ((.018, .018, .019), 0, .88, 0), "screen": ((.03, .045, .05, .22), 0, .04, 0), "lamp": ((.95, .95, .92), 0, .18, 1), "tail": ((.42, .012, .008), 0, .28, .25), "amber": ((.9, .30, .02), 0, .3, .8),
    "chrome": ((.80, .81, .82), 1, .10, 0), "steel": ((.030, .031, .034), .35, .46, 0), "rim": ((.075, .077, .082), .9, .34, 0), "leather": ((.030, .027, .025), 0, .52, 0), "lens": ((.16, .006, .004), 0, .10, 0), "hook": ((.50, .018, .010), 0, .42, 0), "display": ((.004, .006, .008), 0, .08, 0), "plate": ((.72, .73, .71), 0, .48, 0),
}


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def rot(axis, a):
    c, s = np.cos(a), np.sin(a); i, j = [(1, 2), (2, 0), (0, 1)][axis]; m = np.eye(3); m[i, i] = m[j, j] = c; m[i, j], m[j, i] = -s, s
    return m


class Mesh:
    """Triangles by material. Shapes are mirrored with `both`, so a side is made once."""

    def __init__(self, fine):
        self.fine, self.parts = fine, {}

    def add(self, material, p, tri, n, both=False):
        p, n, tri = np.asarray(p, float), np.asarray(n, float), np.asarray(tri, int)
        flip = np.einsum("ij,ij->i", np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]), n[tri].mean(1)) < 0
        tri = np.where(flip[:, None], tri[:, [0, 2, 1]], tri); self.parts.setdefault(material, []).append((p, n, tri))
        if both:
            m = np.array([-1, 1, 1]); self.parts[material].append((p * m, n * m, tri[:, [0, 2, 1]]))

    def grid(self, material, g, out, both=False, close=False):
        """Smooth sheet of (rows, columns, 3). `out` is a point inside or, as a tuple ('to', vector), a direction that the outside faces."""
        g = np.asarray(g, float)
        if close:
            g = np.concatenate([g, g[:, :1]], 1)
        R, C = g.shape[:2]; i = np.arange(R * C).reshape(R, C); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); p = g.reshape(-1, 3)
        f = np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]]); mid = p[q].mean(1); way = np.asarray(out[1], float) if out[0] == "to" else mid - np.asarray(out, float)
        f = f * np.sign(np.einsum("ij,ij->i", f, np.broadcast_to(way, f.shape)) + 1e-15)[:, None]; n = np.zeros_like(p)
        for c in range(4):
            np.add.at(n, q[:, c], f)
        if close:
            n = n.reshape(R, C, 3); n[:, 0] = n[:, -1] = n[:, 0] + n[:, -1]; n = n.reshape(-1, 3)
        good = np.linalg.norm(f, axis=1) > 1e-10; q = q[good]
        self.add(material, p, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), unit(n), both)

    def box(self, material, c, size, bevel=.02, turn=None, both=False):
        """A box with broken edges, which is what makes light run along them."""
        h = np.asarray(size, float) / 2; b = min(bevel, h.min() * .9) if self.fine else 0; s = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
        p, n = [], []
        for a in range(3):
            o = h - b; o[a] = h[a]; p.append(s * o); v = np.zeros_like(s); v[:, a] = s[:, a]; n.append(v)
        p, n = np.concatenate(p), np.concatenate(n); tri = []; at = lambda a, x, y, z: a * 8 + (x > 0) * 4 + (y > 0) * 2 + (z > 0)
        for a in range(3):
            for e in (-1, 1):
                k = [at(a, *np.roll([e, u, v], a)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; tri += [k[:3], [k[0], k[2], k[3]]]
        if b > 0:
            for a in range(3):                                          # edges along axis a, between the faces of the other two
                f, g = (a + 1) % 3, (a + 2) % 3
                for u in (-1, 1):
                    for v in (-1, 1):
                        w = [0, 0, 0]; w[f], w[g] = u, v; lo, hi = [*w], [*w]; lo[a], hi[a] = -1, 1; k = [at(f, *lo), at(f, *hi), at(g, *hi), at(g, *lo)]; tri += [k[:3], [k[0], k[2], k[3]]]
            tri += [[at(0, *c), at(1, *c), at(2, *c)] for c in s]
        m = np.eye(3) if turn is None else turn; self.add(material, p @ m.T + c, tri, n @ m.T, both)

    def tube(self, material, points, r, sides=10, both=False):
        p = np.asarray(points, float); f = unit(np.gradient(p, axis=0)); u = unit(np.cross(f, (.13, .2, .97) if abs(f[0, 2]) < .8 else (1, .1, .1))); v = np.cross(f, u); t = np.arange(sides if self.fine else 5) * 2 * np.pi / (sides if self.fine else 5)
        ring = np.cos(t)[None, :, None] * u[:, None] + np.sin(t)[None, :, None] * v[:, None]; g = p[:, None] + ring * r; i = np.arange(g.size // 3).reshape(g.shape[:2]); j = np.roll(i, -1, 1)
        q = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4); self.add(material, g.reshape(-1, 3), np.concatenate([q[:, :3], q[:, [0, 2, 3]]]), ring.reshape(-1, 3), both)
        for k, way in ((0, -1), (-1, 1)):
            self.fan(material, g[k], f[k] * way, both)

    def fan(self, material, ring, n, both=False):
        ring = np.asarray(ring, float); m = len(ring); self.add(material, np.concatenate([ring, ring.mean(0)[None]]), [[a, (a + 1) % m, m] for a in range(m)], np.repeat(np.asarray(n, float)[None], m + 1, 0), both)

    def lathe(self, material, profile, sides, both=False, out=True):
        """Profile of (x, radius) turned about the axle."""
        t = np.arange(sides) * 2 * np.pi / sides; g = np.array([[(x, r * np.cos(a), r * np.sin(a)) for a in t] for x, r in profile]); pr = np.array(profile, float); d = np.gradient(pr, axis=0); nr = np.stack([-d[:, 1], d[:, 0]], 1); nr = unit(nr) * (1 if out else -1)
        n = np.array([[(nx, ny * np.cos(a), ny * np.sin(a)) for a in t] for nx, ny in nr]); i = np.arange(len(profile) * sides).reshape(-1, sides); j = np.roll(i, -1, 1); q = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
        self.add(material, g.reshape(-1, 3), np.concatenate([q[:, :3], q[:, [0, 2, 3]]]), n.reshape(-1, 3), both)

    def soft(self, material, c, size, r=.03, turn=None, both=False, k=2):
        """A box with round edges and corners: cushions, bumpers, housings."""
        h = np.asarray(size, float) / 2; r = min(r, h.min() * .999)
        if not self.fine or np.sort(h)[1] < .012:
            return self.box(material, c, size, r, turn, both)
        k = 1 if r < .021 or np.sort(h)[2] < .06 else k
        t = np.tan(np.linspace(0, np.pi / 4, k + 1)); u = np.concatenate([-t[::-1], t]); s = np.concatenate([-np.ones(k + 1), np.ones(k + 1)]); m = np.eye(3) if turn is None else turn; N = len(u)
        i = np.arange(N * N).reshape(N, N); q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); tri = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
        for a in range(3):
            for e in (-1, 1):
                d = np.zeros((N, N, 3)); f, g = (a + 1) % 3, (a + 2) % 3; d[..., a] = e; d[..., f] = u[:, None]; d[..., g] = u[None]; n = unit(d); core = np.zeros_like(d); core[..., a] = e; core[..., f] = s[:, None]; core[..., g] = s[None]
                self.add(material, ((core * (h - r) + n * r).reshape(-1, 3)) @ m.T + c, tri, n.reshape(-1, 3) @ m.T, both)

    def sweep(self, material, profile, xs, shape, both=False, ends=True):
        """A closed (z, y) outline drawn along X. `shape(x)` gives how far it is moved back, and its scale and shift in height."""
        pr = np.asarray(profile, float); g = []
        for x in xs:
            back, tall, lift = shape(x); g.append(np.stack([np.full(len(pr), x), pr[:, 1] * tall + lift, pr[:, 0] + back], 1))
        g = np.array(g); mid = g.mean(1); i = np.concatenate([g, g[:, :1]], 1); R, C = i.shape[:2]; a = np.gradient(i, axis=0); b = np.empty_like(i); b[:, 1:-1] = i[:, 2:] - i[:, :-2]; b[:, 0] = b[:, -1] = i[:, 1] - i[:, -2]
        n = np.cross(a, b); n = unit(n * np.sign((n * (i - mid[:, None])).sum(-1, keepdims=True) + 1e-12)); j = np.arange(R * C).reshape(R, C); q = np.stack([j[:-1, :-1], j[:-1, 1:], j[1:, 1:], j[1:, :-1]], -1).reshape(-1, 4)
        self.add(material, i.reshape(-1, 3), np.concatenate([q[:, :3], q[:, [0, 2, 3]]]), n.reshape(-1, 3), both)
        if ends:
            self.fan(material, g[0], (-np.sign(xs[-1] - xs[0]), 0, 0), both); self.fan(material, g[-1], (np.sign(xs[-1] - xs[0]), 0, 0), both)

    def turned(self, material, profile, c, turn=None, sides=24, both=False, out=True):
        """A lathe shape whose axis, along X before `turn`, goes through `c`."""
        part = Mesh(self.fine); part.lathe(material, profile, sides if self.fine else 6, out=out); self.join(part, c, turn, both)

    def join(self, other, c=(0, 0, 0), turn=None, both=False):
        m = np.eye(3) if turn is None else turn
        for material, pieces in other.parts.items():
            for p, n, t in pieces:
                self.add(material, p @ m.T + c, t, n @ m.T, both)

    def ring(self, material, c, r, thick, axis=2, both=False, turn=None, sides=20, around=6):
        t = np.linspace(0, 2 * np.pi, sides + 1); p = np.zeros((sides + 1, 3)); p[:, (axis + 1) % 3], p[:, (axis + 2) % 3] = r * np.cos(t), r * np.sin(t); m = np.eye(3) if turn is None else turn
        g = p[:, None] * (1 + thick / r * np.cos(np.linspace(0, 2 * np.pi, around + 1)))[None, :, None]; g[..., axis] = thick * np.sin(np.linspace(0, 2 * np.pi, around + 1))[None]; n = unit(g - p[:, None]); i = np.arange(g.size // 3).reshape(g.shape[:2]); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
        self.add(material, g.reshape(-1, 3) @ m.T + c, np.concatenate([q[:, :3], q[:, [0, 2, 3]]]), n.reshape(-1, 3) @ m.T, both)

    def refine(self, longest):
        """Cuts the long edges of large faces, and of what crosses nose or tail, so that the bend there and the shade per point have points to work on."""
        for pieces in self.parts.values():
            for i, (p, n, t) in enumerate(pieces):
                e = p[t]; area = np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1).max() / 2; z = p[:, 2].mean()
                if area > .02 or ((z > 2.1 or z < -2.5) and np.ptp(e[..., 0], axis=1).max() > longest):
                    pieces[i] = cut(p, n, t, longest)


def cut(p, n, t, longest):
    for _ in range(6):
        e = np.stack([t, np.roll(t, -1, 1)], -1); long = np.linalg.norm(p[e[..., 0]] - p[e[..., 1]], axis=-1) > longest
        if not long.any():
            break
        key = np.sort(e, -1); flat = key[long]; pairs, back = np.unique(flat, axis=0, return_inverse=True); mid = np.full(t.shape, -1); mid[long] = len(p) + back.ravel(); p = np.concatenate([p, p[pairs].mean(1)]); n = np.concatenate([n, unit(n[pairs].sum(1))]); count = long.sum(1); out = [t[count == 0]]
        for k in range(3):                                              # turn each triangle so that its cut edges come first
            a, b, c = (np.roll(t, -k, 1)[:, i] for i in range(3)); x, y, z = (np.roll(mid, -k, 1)[:, i] for i in range(3))
            one = (count == 1) & (x >= 0); out += [np.stack([a, x, c], 1)[one], np.stack([x, b, c], 1)[one]]
            two = (count == 2) & (x >= 0) & (y >= 0); out += [np.stack([x, b, y], 1)[two], np.stack([a, x, y], 1)[two], np.stack([a, y, c], 1)[two]]
        full = count == 3; a, b, c = t[full].T; x, y, z = mid[full].T; out += [np.stack(v, 1) for v in ((a, x, z), (x, b, y), (z, y, c), (x, y, z))]; t = np.concatenate(out)
    return p, n, t


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bow(x, *points):
    """Smooth line through (x, y) points."""
    xs, ys = zip(*points); x = np.asarray(x, float); i = np.clip(np.searchsorted(xs, x, "right") - 1, 0, len(xs) - 2); xs, ys = np.array(xs), np.array(ys); return ys[i] + (ys[i + 1] - ys[i]) * smooth(0, 1, (x - xs[i]) / (xs[i + 1] - xs[i]))


def groove(x, at, wide=.0045, soft=.0025):
    """1 in a narrow slit, 0 beside it."""
    return smooth(wide + soft, wide, np.abs(np.asarray(x, float) - at))


def beside(*lines):
    """Where a sheet needs points for a slit: in it, on its edges and just outside."""
    return [a + d for a in lines for d in (-.014, -.0075, -.0045, 0, .0045, .0075, .014)]


def rounded(w, h, r, k=4):
    """Outline of a rectangle with round corners, about the origin."""
    a = np.linspace(0, np.pi / 2, k + 1); return np.array([(sx * (w / 2 - r) + r * np.cos(b + q), sy * (h / 2 - r) + r * np.sin(b + q)) for q, sx, sy in ((0, 1, 1), (np.pi / 2, -1, 1), (np.pi, -1, -1), (3 * np.pi / 2, 1, -1)) for b in a])


DOORS, SILL, HOOD = (.78, -.30, -1.33), .665, .872                       # shut lines: z of three, y of the lowest, and half the width of the bonnet
half = lambda z: bow(z, (TAIL, .90), (-2.5, .935), (-1.0, .935), (.8, .935), (2.1, .935), (NOSE, .885))
top = lambda z: bow(z, (TAIL, RAIL), (-1.42, RAIL), (-1.3, COWL - .02), (.9, COWL - .02), (1.7, 1.325), (2.25, 1.29), (NOSE, 1.245))


def under(z):
    y = np.full(np.shape(z), LOW)
    for w in (FRONT, REAR):
        d = np.abs(z - w); y = np.where(d < ARCH, np.maximum(y, RADIUS + .04 + np.sqrt(np.maximum(0, ARCH ** 2 - d ** 2))), y)
    return np.maximum(y, LOW + .26 * smooth(FRONT + ARCH - .02, FRONT + ARCH + .03, z))


def flank(y, z):
    """Half the width of the body: a belt that catches the light, a hollow under it that catches the snow's, and full shoulders over the wheels."""
    rel = (y - LOW) / (RAIL - LOW); near = np.minimum(np.abs(z - FRONT), np.abs(z - REAR))
    return half(z) + .035 * smooth(.9, .5, near) * smooth(1.05, .5, rel) - .055 * smooth(.35, 0, rel) + .022 * np.exp(-((rel - .80) / .055) ** 2) - .016 * np.exp(-((rel - .52) / .16) ** 2) * smooth(.45, .75, near) - .05 * smooth(.84, 1.02, rel)


def curved(m):
    """Nose and tail are bent in plan: the corners lie further back than the middle. Everything that is fixed there goes along."""
    for pieces in m.parts.values():
        for i, (p, n, t) in enumerate(pieces):
            p, n = p.copy(), n.copy(); ax = np.abs(p[:, 0])
            for a, b, much in ((2.08, 2.44, -.105), (-2.50, -2.70, .050)):
                w = smooth(a, b, p[:, 2]); p[:, 2] += much * w * (ax / .9) ** 3; n[:, 0] -= n[:, 2] * much * w * 3 * (ax / .9) ** 2 / .9 * np.sign(p[:, 0])
            pieces[i] = (p, unit(n), t)


def bowl(m, c, r, deep, turn, both=False, lit=True):
    """A lamp: a bright bowl with a rim and a bulb behind its lens, open along the X of `turn`."""
    m.turned("chrome", [(-deep, r * .25), (-deep * .8, r * .55), (-deep * .4, r * .82), (0, r)], c, turn, 20, both, out=False); m.turned("steel", [(-.004, r), (.004, r * 1.02), (.004, r * 1.14), (-.01, r * 1.16)], c, turn, 20, both)
    m.turned("lamp" if lit else "chrome", [(-deep, r * .36), (-deep * .62, r * .34), (-deep * .5, r * .2), (-deep * .47, .0005)], c, turn, 12, both)


AHEAD, ASTERN = rot(1, -np.pi / 2), rot(1, np.pi / 2)                       # turn +X to +Z, and to -Z


def shell(m, n, fine):
    """Painted skin: flanks, bonnet, tailgate, arches."""
    z = [np.linspace(TAIL, NOSE, n(96, 26)), *[w + ARCH * np.cos(np.linspace(0, np.pi, n(36, 9))) for w in (FRONT, REAR)]]; y = [np.linspace(LOW, RAIL, n(20, 4))]
    if fine:
        z.append(beside(*DOORS)); y.append(beside(SILL))
    z = np.unique(np.concatenate(z)); t = (np.unique(np.concatenate(y)) - LOW) / (RAIL - LOW); lo, hi = under(z), top(z); Y = lo + (hi - lo) * t[:, None]; Z = np.broadcast_to(z, Y.shape); X = flank(Y, Z)
    if fine:
        slit = np.max([groove(Z, a) * smooth(SILL - .002, SILL + .002, Y) for a in DOORS[:2]] + [groove(Z, DOORS[2]) * smooth(1.06, 1.08, Y), groove(Y, SILL) * (Z < DOORS[0] + .004) * (Z > -1.10)], 0); X = X - .014 * slit
    m.grid("paint", np.stack([X, Y, Z], -1), ("to", (1, 0, 0)), True)
    edge = lambda w, grow, out, square: np.array([(float(half(w + g * np.cos(a))) + out, RADIUS + .04 + g * np.sin(a), w + g * np.cos(a)) for a in np.linspace(-.12, np.pi + .12, n(48, 9)) for g in (grow * (1 + square * np.sin(2 * a) ** 2),)])
    for w in (FRONT, REAR):                                              # a broad black lip with a round edge, and the dark house behind it
        g = [(.128, .0, .10), (.124, .050, .10), (.112, .074, .10), (.085, .104, .08), (.045, .117, .05), (.012, .118, .02), (-.010, .112, .01), (-.030, .092, 0), (-.030, -.02, 0)] if fine else [(.125, 0, .10), (.11, .07, .10), (.01, .115, .02), (-.03, .10, 0), (-.03, -.02, 0)]
        m.grid("trim", np.stack([edge(w, ARCH + a, b, c) for a, b, c in g]), (0, RADIUS + .04, w), True); inner = edge(w, ARCH - .03, 0, 0); deep = inner.copy(); deep[:, 0] = .42; m.grid("dark", np.stack([inner, deep]), ("to", (0, -1, 0)), True); m.fan("dark", deep, (1, 0, 0), True)
        if fine:
            for a in np.linspace(.2, np.pi - .2, 9):
                r = ARCH + .066; m.turned("steel", [(-.004, .0115), (.005, .0115), (.008, .009), (.008, .0005)], (float(half(w + r * np.cos(a))) + .111, RADIUS + .04 + r * np.sin(a), w + r * np.cos(a)), sides=8, both=True)
    # ---- bonnet: a raised middle with sharp shoulders, and a slit all round ----
    zs = np.unique(np.concatenate([np.linspace(.80, NOSE, n(40, 7)), beside(.845) if fine else []])); u = np.linspace(-1, 1, n(25, 7)); xs = np.unique(np.concatenate([u * (HOOD + .013), np.array([s * (HOOD - .018 + d) for s in (-1, 1) for d in (-.0075, -.0045, 0, .0045, .0075)]) if fine else [], np.array([s * a for s in (-1, 1) for a in (.40, .43, .46, .49, .52)]) if fine else []]))
    U = xs[:, None] / .885; rise = .03 * (1 - np.abs(U) ** 4) * smooth(NOSE + .03, 2.2, zs) + .040 * smooth(.57, .50, np.abs(U)) * smooth(NOSE, 2.10, zs) * smooth(.78, 1.05, zs); Y = top(zs)[None] + rise - .035 * smooth(NOSE - .07, NOSE, zs) ** 2; X = np.broadcast_to(xs[:, None], Y.shape) * (half(zs) - .05)[None] / .885
    if fine:
        Y = Y - .012 * np.maximum(groove(np.abs(xs), HOOD - .018)[:, None] * (zs < NOSE - .06), groove(zs, .845)[None])
    m.grid("paint", np.stack([X, Y, np.broadcast_to(zs, X.shape)], -1), ("to", (0, 1, 0)))
    m.soft("trim", (0, 1.398, 1.44), (.60, .030, .50), .012, rot(0, .06)); m.soft("trim", (.60, 1.352, 1.56), (.14, .024, .42), .010, rot(0, .07) @ rot(1, -.05), True)
    for k in range(n(8, 0)):
        m.box("dark", (0, 1.414 - .0035 * k, 1.235 + k * .058), (.52, .010, .034), .002, rot(0, .55))
    for k in range(n(7, 0)):
        m.box("dark", (.60, 1.367 - .0035 * k, 1.40 + k * .052), (.105, .008, .030), .002, rot(0, .55), True)
    if fine:                                                             # catches that hold the bonnet down
        for s in (-1, 1):
            m.turned("steel", [(-.01, .020), (.004, .020), (.006, .016), (.006, .0005)], (s * .735, 1.302, 2.28), rot(2, np.pi / 2), 14)


def face(m, n, fine):
    """Upright and wide: a grille with one heavy bar and a mesh, and lamps with bowls behind clear lenses."""
    z0 = NOSE + .01
    if not fine:
        m.box("trim", (0, 1.05, z0 - .02), (1.74, .42, .10)); m.box("dark", (0, 1.05, z0 + .032), (1.22, .33, .02)); m.box("trim", (0, 1.05, z0 + .058), (1.26, .115, .05)); m.box("lamp", (.775, 1.055, z0 + .048), (.20, .25, .022), both=True); m.box("trim", (0, .735, NOSE + .10), (1.9, .22, .22)); m.box("lamp", (0, .745, NOSE + .215), (.68, .045, .02)); return
    m.box("dark", (0, 1.05, z0 - .075), (1.76, .44, .02), .002); m.soft("paint", (0, 1.236, NOSE - .035), (1.72, .045, .14), .020); m.soft("trim", (0, .855, z0 - .03), (1.74, .07, .12), .025); m.box("trim", (.882, 1.05, NOSE - .07), (.02, .40, .16), .008, both=True)
    for y0, h in ((1.214, .036), (.890, .040)):
        m.soft("trim", (0, y0, z0 + .030), (1.30, h, .085), .014)
    m.soft("trim", (.640, 1.052, z0 + .030), (.040, .35, .085), .014, both=True); m.soft("steel", (0, 1.052, z0 + .045), (1.25, .105, .060), .016)
    for k in range(4):
        m.soft("trim", (-.45 + .30 * k, 1.052, z0 + .076), (.25, .056, .010), .004)                  # plain fields in the bar: no name
    s = .038                                                             # a mesh of six-sided holes
    for a0, a1 in ((.910, .999), (1.105, 1.197)):
        for row in range(3):
            y0 = a0 + .004 + row * s * .87
            if y0 > a1:
                break
            for k in range(33):
                x = -.60 + (k + .5 * (row % 2)) * s
                if abs(x) < .61:
                    m.box("steel", (x + s / 2, y0 + s * .145, z0 + .020), (.0045, s * .58, .018), 0); m.box("steel", (x + s / 4, y0 + s * .51, z0 + .020), (s * .58, .0045, .018), 0, rot(2, .52)); m.box("steel", (x + s * .75, y0 + s * .51, z0 + .020), (s * .58, .0045, .018), 0, rot(2, -.52))
    for x in (-.16, 0, .16):
        m.soft("amber", (x, 1.220, z0 + .071), (.075, .012, .012), .004)
    # ---- lamps: two bowls one above the other, a bracket of light round them, all behind one lens ----
    m.box("steel", (.765, 1.055, z0 - .045), (.215, .275, .012), .002, both=True)
    for y0, size in ((1.190, (.235, .020, .090)), (.920, (.235, .020, .090))):
        m.soft("trim", (.765, y0, z0 + .004), size, .007, both=True)
    m.soft("trim", (.657, 1.055, z0 + .004), (.018, .27, .090), .007, both=True); m.soft("trim", (.877, 1.055, z0 + .004), (.018, .27, .090), .007, both=True)
    for y0 in (1.112, .998):
        bowl(m, (.748, y0, z0 + .018), .046, .055, AHEAD, True)
    for c, size in (((.765, 1.169, z0 + .026), (.190, .013, .014)), ((.765, .941, z0 + .026), (.190, .013, .014)), ((.857, 1.055, z0 + .026), (.014, .228, .014))):
        m.soft("lamp", c, size, .005, both=True)
    for k in range(5):
        m.box("steel", (.820, .985 + .035 * k, z0 + .006), (.030, .003, .030), 0, both=True)
    m.soft("amber", (.8215, 1.055, z0 + .024), (.020, .150, .010), .004, both=True); m.soft("screen", (.765, 1.055, z0 + .043), (.202, .250, .006), .003, both=True); m.soft("amber", (.907, 1.00, NOSE - .25), (.016, .035, .11), .007, both=True)
    # ---- bumper: folded steel that turns back before the tyres, with lamps let into it ----
    out = [(-.10, -.105), (.10, -.105), (.135, -.075), (.155, -.02), (.155, .045), (.125, .088), (.02, .098), (-.10, .098)]; back = lambda x: (NOSE + .065 - .20 * smooth(.60, 1.0, abs(x)), 1 - .28 * smooth(.62, .96, abs(x)), .745 + .030 * smooth(.62, .96, abs(x)))
    m.sweep("steel", np.array(out), np.concatenate([[-.990, -.975], np.linspace(-.95, .95, 41), [.975, .990]]), back); m.soft("trim", (0, .846, NOSE + .06), (1.24, .016, .17), .006)
    m.box("dark", (0, .752, NOSE + .218), (.72, .078, .012), .004)
    for k in range(6):
        bowl(m, (-.29 + .116 * k, .752, NOSE + .232), .030, .020, AHEAD)
    m.soft("trim", (0, .796, NOSE + .228), (.74, .010, .030), .004); m.soft("trim", (0, .708, NOSE + .228), (.74, .010, .030), .004); m.soft("screen", (0, .752, NOSE + .240), (.70, .070, .004), .002)
    for w in (.735,):                                                    # round lamps in the wings
        m.turned("dark", [(-.03, .060), (.012, .060), (.014, .052)], (w, .765, NOSE + .184), AHEAD @ rot(1, .0), 20, True); bowl(m, (w, .765, NOSE + .196), .044, .030, AHEAD, True)
    for s in (-1, 1):                                                    # shackles to pull it out
        m.soft("steel", (s * .50, .690, NOSE + .235), (.030, .075, .060), .006); m.ring("hook", (s * .50, .655, NOSE + .272), .034, .0105, 0, turn=rot(0, .25)); m.turned("hook", [(-.034, .0005), (-.034, .013), (.034, .013), (.034, .0005)], (s * .50, .690, NOSE + .256), sides=12)
    for x in np.linspace(-.40, .40, 6):
        m.turned("metal", [(0, .011), (.006, .011), (.008, .008), (.008, .0005)], (x, .822, NOSE + .206), AHEAD, 8)
    plate_ = np.array([[(x * (1 - .18 * u), .645 - .215 * u, NOSE + .165 - .30 * u ** .8) for u in np.linspace(0, 1, 6)] for x in np.linspace(-.56, .56, 9)]); m.grid("metal", plate_, ("to", (0, -.6, 1)))
    for k in range(8):
        m.turned("dark", [(0, .020), (.002, .018), (.002, .0005)], (-.385 + .11 * k, .588, NOSE + .1035), AHEAD @ rot(2, -.95), 12)
    m.tube("steel", [(.47, .83, NOSE + .15), (.455, .925, NOSE + .205), (.40, .955, NOSE + .215), (-.40, .955, NOSE + .215), (-.455, .925, NOSE + .205), (-.47, .83, NOSE + .15)], .024, 12)


def stern(m, n, fine):
    """Tailgate with a pressed field, upright lamps, a bumper to step on, tow hitch and pipes."""
    if not fine:
        m.box("paint", (0, 1.07, TAIL + .03), (1.72, .56, .07)); m.box("trim", (0, .70, TAIL - .06), (1.78, .19, .20)); m.box("tail", (.855, 1.11, TAIL - .012), (.09, .34, .03), both=True); return
    xs = np.unique(np.concatenate([np.linspace(-.772, .772, 33), *[[s * a for a in (.772, .768, .760, .69, .675, .66, .64, .17, .16, .15, .14)] for s in (-1, 1)]])); ys = np.unique(np.concatenate([np.linspace(.795, RAIL + .004, 15), [.797, .806, .90, .912, .924, .94, 1.10, 1.115, 1.13, 1.235, 1.247, 1.258, 1.325, 1.337]])); X, Y = np.meshgrid(xs, ys)
    field = smooth(.685, .655, np.abs(X)) * smooth(.900, .930, Y) * smooth(1.135, 1.105, Y); hand = smooth(.165, .145, np.abs(X)) * smooth(1.232, 1.250, Y) * smooth(1.315, 1.298, Y); rim = smooth(.772, .758, np.abs(X)) * smooth(.795, .808, Y) * smooth(RAIL + .004, 1.326, Y); edge = .012 * np.exp(-((Y - 1.185) / .020) ** 2)
    m.grid("paint", np.stack([X, Y, TAIL - .004 - .014 * rim + .012 * field + .022 * hand - edge], -1), ("to", (0, 0, -1))); m.box("paint", (0, 1.066, TAIL + .045), (1.54, .53, .05), .006); m.box("dark", (0, 1.06, TAIL + .065), (1.66, .56, .04), .004)
    m.soft("trim", (0, RAIL + .004, TAIL + .03), (1.56, .030, .085), .012); m.soft("trim", (0, 1.272, TAIL - .002), (.26, .036, .018), .008); m.turned("display", [(0, .010), (.006, .009), (.007, .0005)], (.105, 1.272, TAIL - .010), ASTERN, 12)
    m.box("paint", (.862, 1.00, TAIL + .03), (.075, .68, .06), .012, both=True)
    # lamps
    m.soft("steel", (.855, 1.11, TAIL - .002), (.118, .385, .050), .012, both=True)
    for c, size in (((.855, 1.283, TAIL - .030), (.096, .020, .016)), ((.855, .937, TAIL - .030), (.096, .020, .016)), ((.894, 1.11, TAIL - .030), (.018, .366, .016))):
        m.soft("tail", c, size, .006, both=True)
    m.soft("lens", (.846, 1.175, TAIL - .027), (.070, .175, .012), .004, both=True); m.soft("plate", (.846, 1.040, TAIL - .027), (.070, .060, .012), .004, both=True); m.soft("amber", (.846, .980, TAIL - .027), (.070, .045, .012), .004, both=True)
    for k in range(6):
        m.box("lens", (.846, 1.103 + .028 * k, TAIL - .034), (.064, .004, .006), .001, both=True)
    m.soft("tail", (0, 1.655, -1.545), (.26, .018, .014), .006)                  # the third brake light, on the hoop
    # bumper
    out = [(.10, -.090), (-.07, -.090), (-.105, -.060), (-.115, 0), (-.110, .052), (-.085, .078), (.10, .078)]; m.sweep("steel", np.array(out), np.concatenate([[-.960, -.945], np.linspace(-.92, .92, 31), [.945, .960]]), lambda x: (TAIL - .075 + .09 * smooth(.72, .96, abs(x)), 1 - .16 * smooth(.74, .96, abs(x)), .695))
    for x, w in ((0, .62), (.66, .44), (-.66, .44)):
        m.soft("trim", (x, .776, TAIL - .085), (w, .010, .135), .004)
        for k in range(5):
            m.box("dark", (x, .782, TAIL - .135 + .025 * k), (w - .04, .004, .008), .001)
    m.box("dark", (0, .690, TAIL - .188), (.56, .135, .010), .003); m.soft("plate", (0, .690, TAIL - .196), (.500, .105, .006), .003)
    for x in (-.29, .29):
        m.turned("metal", [(0, .009), (.004, .008), (.005, .0005)], (x * .75, .730, TAIL - .199), ASTERN, 8); m.soft("plate", (x, .715, TAIL - .194), (.030, .030, .014), .005)
    m.box("steel", (0, .560, TAIL - .09), (.085, .085, .26), .008); m.box("dark", (0, .560, TAIL - .221), (.055, .055, .004), .001); m.ring("steel", (.095, .575, TAIL - .17), .022, .007, 0, True)
    for s in (-1, 1):
        m.soft("steel", (s * .42, .600, TAIL - .17), (.026, .060, .070), .006); m.ring("hook", (s * .42, .570, TAIL - .212), .032, .010, 0)
        path = [(s * .50, .50, -1.9), (s * .50, .50, -2.25), (s * .60, .52, -2.52), (s * .64, .53, -2.70)]; m.tube("metal", path, .038, 14)
        m.turned("chrome", [(-.16, .040), (-.14, .052), (.0, .054), (.006, .051), (0, .046)], (s * .655, .535, TAIL - .175), ASTERN, 20); m.turned("dark", [(0, .046), (-.10, .044), (-.10, .0005)], (s * .655, .535, TAIL - .175), ASTERN, 20, out=False)


def below(m, n, fine):
    """Frame, axles, dampers, steps and mud flaps: what shows under the doors and behind the wheels."""
    m.box("dark", (0, .68, -.1), (1.5, .16, 4.7), .02)
    if not fine:
        m.box("trim", (.97, .50, -.08), (.17, .06, 1.96), both=True); return
    m.box("steel", (.44, .565, -.08), (.085, .13, 4.9), .012, both=True)
    for z in (1.0, .1, -.9, -2.3):
        m.tube("steel", [(-.44, .56, z), (.44, .56, z)], .035, 10)
    for z in (FRONT, REAR):
        m.tube("steel", [(-.70, RADIUS, z), (.70, RADIUS, z)], .045, 12); m.turned("steel", [(-.16, .05), (-.09, .12), (0, .145), (.09, .12), (.16, .05)], (.12, RADIUS, z), sides=18)
        m.tube("metal", [(.60, .46, z - .10), (.56, .88, z - .16)], .019, 10, True); m.tube("steel", [(.592, .56, z - .114), (.56, .88, z - .16)], .030, 12, True)
        a = np.linspace(0, 2 * np.pi * 6, 73); m.tube("hook", np.stack([.60 + .052 * np.cos(a) - .02 * a / a[-1], .50 + .34 * a / a[-1], z + .03 + .052 * np.sin(a)], 1), .0085, 6, True)
    m.tube("steel", [(.10, .50, 1.4), (.08, .52, -1.7)], .034, 10); m.soft("dark", (-.28, .56, -.55), (.24, .16, .95), .05)
    # step
    m.soft("steel", (.985, .492, -.08), (.155, .050, 1.98), .022, both=True)
    for z in (.42, -.72):
        m.soft("trim", (.990, .519, z), (.125, .010, .62), .004, both=True)
        for k in range(12):
            m.box("dark", (.990, .5255, z - .275 + .05 * k), (.105, .004, .016), .001, both=True)
    for z in (.72, -.08, -.88):
        m.tube("steel", [(.50, .60, z), (.94, .50, z)], .020, 8, True)
    m.soft("trim", (.902, .625, -.08), (.040, .075, 2.02), .016, both=True)        # sill guard
    for z, d in ((FRONT - ARCH - .010, -.03), (REAR - ARCH - .010, -.03)):
        flap = np.array([[(x, .53 - .29 * t, z + d * t ** 2) for t in np.linspace(0, 1, 5)] for x in (.80, 1.03)]); m.grid("tyre", flap, ("to", (0, 0, 1)), True); m.grid("tyre", flap - [0, 0, .007], ("to", (0, 0, -1)), True)


def cab(m, n, fine):
    """Open cab: a windscreen in a frame, seats, a dashboard, a console and doors with pockets."""
    foot, head = (.85, COWL - .03, CAB0), (.74, SCREEN, .40); pane = lambda us, qs, off=0.0: np.array([[((foot[0] + (head[0] - foot[0]) * q) * u, foot[1] + (head[1] - foot[1]) * q + off * .6, foot[2] + (head[2] - foot[2]) * q + .07 * (1 - u * u) + off * .8) for u in us] for q in qs]); glass = pane(np.linspace(-1, 1, n(17, 5)), np.linspace(0, 1, n(5, 2)))
    for way in (1, -1):
        m.grid("screen", glass, ("to", (0, .6 * way, way)))
    m.tube("paint", np.linspace(foot, head, 4) + np.array([.01, 0, 0]), .036, 14, True); m.tube("paint", glass[-1] + np.array([0, .012, 0]), .032, 14); m.grid("paint", np.array([[(s * .90, COWL - .03 + up, z + .07 * (1 - s * s)) for s in np.linspace(-1, 1, n(13, 5))] for z, up in ((CAB0 + .10, -.01), (CAB0 - .02, .006))]), ("to", (0, 1, 0)))
    m.box("paint", (0, 1.05, CAB1 - .05), (1.80, .56, .05), .02); m.box("trim", (0, 1.05, CAB1 - .015), (1.66, .54, .02), .005); m.box("dark", (0, .755, -.26), (1.62, .03, 2.24), .005)
    low = lambda s: .05 if s > 0 else 0                                     # the seat behind the wheel is low, for a driver of some size
    m.soft("trim", (0, .84, -1.06), (1.42, .18, .40), .06); m.soft("leather", (0, 1.13, -1.28), (1.42, .48, .12), .05)
    if not fine:
        m.box("trim", (.84, 1.05, -.26), (.07, .56, 2.24), both=True); m.box("trim", (0, 1.16, .68), (1.62, .30, .34)); m.box("trim", (1.06, 1.47, .66), (.21, .19, .075), both=True); m.box("trim", (0, SCREEN + .075, .44), (1.24, .075, .075)); m.box("lamp", (0, SCREEN + .075, .482), (1.1, .05, .012))
        m.tube("trim", [(.82, RAIL - .02, -1.52), (.70, 1.68, -1.495), (-.70, 1.68, -1.495), (-.82, RAIL - .02, -1.52)], .042)
        for s in (-1, 1):
            m.box("trim", (s * .41, .86 - low(s), -.44), (.60, .18, .62)); m.box("trim", (s * .41, 1.20 - low(s), -.87), (.58, .60, .15))
        return
    edge = np.linspace(-1, 1, 17); m.grid("dark", pane(edge, (0, .05), .003), ("to", (0, .6, 1))); m.grid("dark", pane(edge, (.95, 1), .003), ("to", (0, .6, 1)))
    for a, b in ((-1, -.965), (.965, 1)):
        m.grid("dark", pane((a, b), np.linspace(0, 1, 5), .003), ("to", (0, .6, 1)))
    for s in (-1, 1):                                                    # wipers: arm, blade and spindle
        m.tube("steel", [(s * .30, COWL + .012, CAB0 + .11), (s * .16 + .10, COWL + .085, CAB0 + .04)], .008, 8); m.tube("dark", [(s * .16 + .10 - .24, COWL + .060, CAB0 + .063), (s * .16 + .10, COWL + .088, CAB0 + .042), (s * .16 + .10 + .22, COWL + .060, CAB0 + .063)], .007, 6); m.turned("steel", [(-.02, .018), (.008, .018), (.012, .012), (.012, .0005)], (s * .30, COWL + .002, CAB0 + .11), rot(2, np.pi / 2), 12)
    for k in range(18):
        m.box("dark", (-.68 + .08 * k, COWL - .008, CAB0 + .066 + .05 * (1 - (k / 8.5 - 1) ** 2)), (.055, .006, .016), .001)
    # doors from inside
    m.box("trim", (.862, 1.05, -.26), (.035, .56, 2.24), .01, both=True); m.soft("trim", (.885, COWL - .032, -.26), (.125, .040, 2.28), .018, both=True)
    for z in (.22, -.82):
        m.soft("leather", (.832, 1.19, z), (.040, .15, .86), .018, both=True); m.soft("leather", (.800, 1.095, z - .05), (.090, .050, .52), .022, both=True); m.soft("trim", (.828, .90, z), (.050, .16, .80), .020, both=True); m.soft("chrome", (.806, 1.215, z + .25), (.012, .020, .11), .005, both=True)
        m.turned("steel", [(-.008, .0005), (-.010, .060), (-.004, .066), (.006, .068)], (.806, .905, z + .24), None, 20, True, out=False); m.box("dark", (.845, 1.11, z - .44), (.05, .50, .012), .002, both=True)
    # dashboard
    m.soft("trim", (0, 1.262, .665), (1.64, .105, .42), .045); m.soft("leather", (0, 1.165, .665), (1.62, .105, .36), .040); m.soft("trim", (0, 1.055, .70), (1.62, .15, .28), .05); m.soft("chrome", (0, 1.214, .476), (1.50, .008, .010), .003)
    m.soft("trim", (.40, 1.345, .600), (.46, .085, .26), .035); m.box("display", (.40, 1.338, .466), (.36, .062, .006), .002)
    for x in (.29, .51):
        m.ring("chrome", (x, 1.338, .464), .026, .0022, 2); m.box("hook", (x + .007, 1.345, .461), (.003, .024, .002), 0, rot(2, -.6))
    m.soft("trim", (0, 1.235, .462), (.36, .215, .030), .012); m.box("display", (0, 1.255, .444), (.325, .150, .004), .001); m.box("accent", (-.06, 1.262, .4415), (.10, .003, .001), 0); m.box("accent", (-.085, 1.245, .4415), (.05, .003, .001), 0); m.box("amber", (.10, 1.232, .4415), (.05, .014, .001), 0)
    for k in range(5):
        m.turned("steel" if k % 4 else "chrome", [(0, .014), (.018, .013), (.020, .010), (.020, .0005)], (-.12 + .06 * k, 1.150, .480), ASTERN, 14)
    for x in (-.70, -.27, .70):
        m.ring("chrome", (x, 1.170, .484), .048, .005, 2); m.turned("dark", [(0, .046), (-.004, .0005)], (x, 1.170, .486), ASTERN, 18)
        for k in range(4):
            m.box("steel", (x, 1.143 + .018 * k, .482), (.085 - .012 * abs(k - 1.5), .003, .014), 0, rot(0, .4))
    m.box("dark", (-.50, 1.085, .556), (.44, .006, .012), .001); m.tube("trim", [(.40, 1.18, .58), (.40, WHEEL[1], WHEEL[2] + .02)], .034, 12)
    for s in (-1, 1):
        m.tube("steel", [(.40, 1.20, .47), (.40 + s * .15, 1.245, .44)], .007, 6)
    for x, w in ((.30, .05), (.46, .09)):
        m.soft("metal", (x, .90, .60), (w, .075, .012), .004, rot(0, -.5)); m.tube("steel", [(x, .92, .61), (x, 1.03, .68)], .009, 6)
    # console, lever, mirror
    m.soft("trim", (0, .90, .02), (.21, .26, 1.02), .035); m.soft("leather", (0, 1.040, -.33), (.215, .050, .34), .022); m.box("dark", (0, 1.031, .07), (.15, .004, .24), .001); m.turned("steel", [(-.05, .038), (.003, .040), (.006, .036)], (.035, 1.030, -.07), rot(2, np.pi / 2), 18); m.turned("steel", [(-.05, .038), (.003, .040), (.006, .036)], (-.045, 1.030, .01), rot(2, np.pi / 2), 18)
    m.turned("leather", [(-.02, .050), (.03, .030), (.07, .014)], (.02, 1.045, .22), rot(2, np.pi / 2), 14); m.tube("chrome", [(.02, 1.08, .22), (.022, 1.17, .195)], .009, 10); m.soft("leather", (.022, 1.195, .188), (.042, .060, .046), .019)
    m.soft("trim", (0, SCREEN - .075, .455), (.24, .065, .030), .012); m.box("chrome", (0, SCREEN - .075, .4385), (.215, .048, .002), .001); m.tube("trim", [(0, SCREEN - .06, .46), (0, SCREEN - .005, .47)], .010, 8)
    for s in (-1, 1):                                                     # seats: middle, sides and back, with seams
        x, d = s * .41, low(s); m.soft("leather", (x, .860 - d, -.44), (.40, .165, .60), .050); m.soft("trim", (x, .775 - d, -.46), (.50, .08, .56), .02); lean = rot(0, .12)
        for e in (-1, 1):
            m.soft("leather", (x + e * .235, .882 - d, -.44), (.115, .185, .60), .050); m.soft("leather", (x + e * .220, 1.190 - d, -.850), (.120, .56, .165), .055, lean); m.tube("accent", [(x + e * .178, .945 - d, -.20), (x + e * .178, .948 - d, -.44), (x + e * .178, .945 - d, -.68)], .0025, 5); m.tube("accent", [(x + e * .158, 1.02 - d, -.766), (x + e * .158, 1.38 - d, -.809)], .0025, 5)
        m.soft("leather", (x, 1.200 - d, -.875), (.36, .60, .140), .050, lean)
        for k in range(4):
            m.box("accent" if k == 3 else "dark", (x, .944 - d, -.28 - .09 * k), (.30, .004, .006), .001); m.box("dark", (x, 1.06 + .09 * k - d, -.7905 - .0108 * k), (.29, .006, .006), .001, lean)
        m.soft("hook", (x - s * .30, .955 - d, -.60), (.022, .045, .035), .007)
    m.soft("leather", (-.41, 1.478, -.915), (.26, .125, .105), .045, rot(0, .10)); m.tube("chrome", [(-.47, 1.44, -.90), (-.47, 1.47, -.91)], .008, 8); m.tube("chrome", [(-.35, 1.44, -.90), (-.35, 1.47, -.91)], .008, 8)
    for x in (-.36, .36):
        m.soft("leather", (x, 1.155, -1.255), (.56, .42, .11), .045); m.soft("leather", (x, .905, -1.04), (.60, .080, .38), .035)
    for x in (-.41, .41):
        m.soft("tyre", (x, .776, .12), (.52, .012, .62), .005)
        for k in range(9):
            m.box("tyre", (x - .20 + .05 * k, .784, .12), (.016, .006, .54), .002)
    # slot with ribs behind each front wheel, handles, mirrors
    m.soft("trim", (.938, 1.14, .868), (.022, .27, .085), .010, rot(0, .12), True)
    for k in range(6):
        m.box("dark", (.948, 1.045 + .038 * k, .868), (.010, .014, .060), .003, both=True)
    for z in (-.19, -1.21):
        m.soft("dark", (.932, 1.196, z), (.012, .052, .175), .005, both=True); m.soft("trim", (.958, 1.200, z), (.022, .030, .190), .010, both=True); m.turned("chrome", [(0, .009), (.003, .008), (.003, .0005)], (.944, 1.196, z + .115), None, 10, True)
    m.soft("trim", (1.065, 1.470, .665), (.205, .185, .075), .032, rot(1, .18), True); m.soft("paint", (1.068, 1.478, .700), (.212, .170, .060), .028, rot(1, .18), True); m.box("chrome", (1.058, 1.468, .6255), (.170, .150, .004), .002, rot(1, .18), True); m.soft("trim", (.945, 1.395, .675), (.150, .040, .060), .016, rot(2, .35), True); m.soft("amber", (1.155, 1.47, .715), (.014, .014, .050), .004, both=True)
    # a bar of lamps on the frame
    m.soft("steel", (0, SCREEN + .078, .435), (1.24, .078, .070), .016); m.soft("steel", (.50, SCREEN + .030, .425), (.030, .070, .045), .008, both=True)
    for k in range(10):
        bowl(m, (-.54 + .12 * k, SCREEN + .078, .474), .032, .020, AHEAD)
    m.soft("screen", (0, SCREEN + .078, .482), (1.20, .068, .004), .002)
    for k in range(40):
        m.box("steel", (-.585 + .03 * k, SCREEN + .078, .394), (.004, .062, .020), 0)
    m.tube("steel", [(.82, RAIL - .02, -1.52), (.81, 1.50, -1.512), (.775, 1.62, -1.505), (.70, 1.675, -1.50), (.5, 1.68, -1.50), (-.5, 1.68, -1.50), (-.70, 1.675, -1.50), (-.775, 1.62, -1.505), (-.81, 1.50, -1.512), (-.82, RAIL - .02, -1.52)], .038, 16); m.tube("steel", [(.76, 1.63, -1.51), (.80, RAIL + .01, -2.18)], .030, 14, True); m.tube("steel", [(-.70, 1.40, -1.505), (.70, 1.40, -1.505)], .024, 12)
    for c in ((.82, RAIL + .032, -1.52), (.80, RAIL + .032, -2.18)):
        m.soft("steel", c, (.13, .012, .13), .005, both=True)
        for a, b in ((-.045, -.045), (.045, -.045), (-.045, .045), (.045, .045)):
            m.turned("metal", [(0, .009), (.007, .009), (.008, .0005)], (c[0] + a, c[1] + .005, c[2] + b), rot(2, np.pi / 2), 6, True)
    m.tube("dark", [(.66, 1.36, .98), (.66, 1.42, .97)], .014, 8); m.tube("trim", [(.66, 1.36, .98), (.66, 2.25, .80)], .0045, 5)


def bed(m, n, fine):
    w = .78; long, mid = BED0 - BED1, (BED0 + BED1) / 2; m.box("trim", (0, FLOOR - .03, mid), (2 * w, .06, long), .005); m.box("trim", (w + .02, (FLOOR + RAIL) / 2, mid), (.04, RAIL - FLOOR, long), .01, both=True); m.box("trim", (0, (FLOOR + RAIL) / 2, BED0 + .02), (2 * w, RAIL - FLOOR, .04), .01); m.soft("trim", (.858, RAIL + .008, mid - .01), (.165, .040, long + .12), .016, both=True); m.soft("trim", (w - .09, FLOOR + .13, REAR), (.20, .26, .95), .06, both=True)
    if fine:
        for k in range(13):
            m.soft("trim", (-.66 + k * .11, FLOOR + .004, mid), (.062, .022, long - .05), .009)
        for z in np.linspace(BED1 + .12, BED0 - .12, 7):
            m.soft("trim", (w - .002, FLOOR + .33, z), (.016, .18, .075), .007, both=True)
        for k in range(7):
            m.soft("trim", (-.60 + .20 * k, FLOOR + .24, BED0 - .004), (.085, .34, .016), .007)
        for z in (BED1 + .16, BED0 - .16):                                     # rings to tie a load to
            m.soft("steel", (w - .012, FLOOR + .10 + .32 * (z > mid), z), (.014, .060, .060), .005, both=True); m.ring("metal", (w - .036, FLOOR + .085 + .32 * (z > mid), z), .026, .0055, 0, True)
        for z in (-1.72, -2.45):
            m.soft("dark", (.858, RAIL + .0275, z), (.060, .004, .090), .001, both=True)
        m.box("trim", (0, 1.10, TAIL + .088), (1.50, .44, .012), .004)
        for k in range(5):
            m.soft("trim", (-.56 + .28 * k, 1.10, TAIL + .096), (.18, .36, .014), .006)


def livery(m, n):
    """On the skin: slanting bars over the rear wheel that get thinner to the front, and a line along the sills."""
    def skin(lo2, hi2, a, b, lean=0.0):
        zz = np.linspace(a, b, n(max(3, int(abs(b - a) * 12)), 2)); yy = np.linspace(lo2, hi2, n(7, 2)); Z = zz[None] + lean * (yy - lo2)[:, None]; m.grid("accent", np.stack([flank(yy[:, None], Z) + .0025, np.broadcast_to(yy[:, None], Z.shape), Z], -1), ("to", (1, 0, 0)), True)
    for k in range(5):
        skin(1.165, 1.31, -2.42 + .215 * k, -2.42 + .215 * k + .155 - .024 * k, .55)
    for a, b in ((-1.02, DOORS[1] - .012), (DOORS[1] + .012, DOORS[0] - .012)):
        skin(.700, .722, a, b)


def body(fine):
    m = Mesh(fine); n = lambda a, b: a if fine else b
    for part in (shell, face, stern, below, cab, bed):
        part(m, n, fine)
    livery(m, n); m.refine(.30 if fine else .8); curved(m); return m


def wheel(fine):
    """About its axle, along X. The outer side looks to +X and to -X alike, so one mesh serves all four."""
    m = Mesh(fine); s = 72 if fine else 16; h = WIDE / 2; R = RADIUS
    if not fine:
        m.lathe("tyre", [(-h + .05, .235), (-h, .32), (-h + .035, R - .01), (h - .035, R - .01), (h, .32), (h - .05, .235)], s)
        for side in (-1, 1):
            m.lathe("rim", [(side * (h - .03), .24), (side * (h - .06), .20), (side * (h - .05), .001)], s, out=side < 0)
        return m
    side_ = [(h - .052, .226), (h - .030, .232), (h - .016, .246), (h - .008, .268), (h - .0035, .285), (h, .288), (h, .296), (h - .0035, .299), (h - .002, .330), (h - .003, .352), (h - .010, .376), (h - .022, .394), (h - .040, .404), (h - .066, .407)]
    m.lathe("tyre", [(-x, r) for x, r in side_] + [(x, r) for x, r in side_[::-1]], s)
    for i in range(26):                                                  # two rows of blocks that lean away from each other, shoulders between them, studs in every other
        for side in (-1, 1):
            a = (i + .25 * side) / 26 * 2 * np.pi; r = rot(0, a); m.box("tyre", r @ (side * .040, R - .013, .004), (.070, .028, .044), .004, r @ rot(1, side * .55)); m.box("tyre", r @ (side * .022, R - .014, .044), (.034, .025, .030), .004, r @ rot(1, -side * .35))
            b = a + .06; q = rot(0, b); long = .062 + .016 * (i % 2); m.box("tyre", q @ (side * (h - .050), R - .014, 0), (.060, .029, .058), .005, q); m.box("tyre", q @ (side * (h - .010), R - .022 - long / 2, 0), (.018, long, .050), .005, q @ rot(2, side * .16)); m.box("tyre", q @ (side * (h + .0005), .345, .050), (.008, .030, .022), .002, q)
            if i % 2:
                m.turned("metal", [(0, .0045), (.0055, .0040), (.0055, .0005)], r @ (side * .045, R + .001, .004), r @ rot(2, np.pi / 2), 6)
            else:
                m.turned("metal", [(0, .0045), (.0055, .0040), (.0055, .0005)], q @ (side * (h - .052), R + .0005, 0), q @ rot(2, np.pi / 2), 6)
    m.lathe("dark", [(-h + .05, .214), (h - .05, .214)], 36, out=False); m.lathe("metal", [(-.012, .150), (-.012, .176), (.012, .176), (.012, .150)], 48)
    for x in (-.0125, .0125):
        m.fan("metal", [(x, .176 * np.cos(a), .176 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 48, endpoint=False)], (np.sign(x), 0, 0))
    for side in (-1, 1):
        face_ = lambda points: [(side * x, r) for x, r in points]
        m.lathe("rim", face_([(h - .100, .208), (h - .052, .212), (h - .036, .220), (h - .030, .230), (h - .022, .236)]), 60, out=side < 0); m.lathe("steel", face_([(h - .026, .218), (h - .012, .221), (h - .008, .227), (h - .009, .243), (h - .020, .250)]), 60, out=side < 0)      # the ring that holds the tyre
        m.lathe("rim", face_([(h - .085, .085), (h - .060, .080), (h - .050, .070), (h - .050, .040)]), 36, out=side < 0); m.lathe("steel", face_([(h - .050, .040), (h - .030, .038), (h - .024, .030), (h - .022, .0005)]), 24, out=side < 0)
        for i in range(24):
            q = rot(0, i / 24 * 2 * np.pi); m.turned("metal", [(0, .0068), (.005, .0068), (.007, .005), (.007, .0005)], q @ (side * (h - .0095), .2345, 0), q @ (np.eye(3) if side > 0 else rot(1, np.pi)), 6)
        for i in range(6):
            q = rot(0, (i + .5) / 6 * 2 * np.pi); m.turned("chrome", [(0, .011), (.016, .010), (.020, .007), (.020, .0005)], q @ (side * (h - .052), .058, 0), q @ (np.eye(3) if side > 0 else rot(1, np.pi)), 6)
            for lean in (-1, 1):                                         # six pairs of spokes that open towards the rim
                mid = i / 6 * 2 * np.pi; rs = np.linspace(.070, .216, 7); u = (rs - .07) / .146; ang = mid + lean * (.10 + .155 * u); wide = (.0165 - .0035 * u) ; x0 = h - .050 + .014 * np.sin(u * np.pi * .8); g = []
                for c, dx in ((-1, -.038), (-1, -.006), (-.72, 0), (.72, 0), (1, -.006), (1, -.038)):
                    a = ang + c * wide / rs; g.append(np.stack([side * (x0 + dx), rs * np.cos(a), rs * np.sin(a)], -1))
                g = np.array(g); m.grid("rim", g, g.mean((0, 1)) - [side * .02, 0, 0])
    return m


def steering(fine):
    """The steering wheel about its own axis, which is Z; the driver sits at -Z. Lean it back by 0.5 rad at the anchor."""
    m = Mesh(fine)
    if not fine:
        m.tube("trim", [(.225 * np.cos(a), .225 * np.sin(a), 0) for a in np.linspace(0, 2 * np.pi, 11)], .02, 8); m.box("trim", (0, 0, .015), (.13, .11, .05)); return m
    m.ring("leather", (0, 0, 0), .225, .0185, 2, sides=56, around=12)
    m.soft("trim", (0, 0, .012), (.155, .125, .055), .024); m.soft("leather", (0, .004, -.016), (.120, .085, .012), .005); m.soft("accent", (0, .225, 0), (.030, .0385, .0385), .012)
    for a in (0, np.pi, -np.pi / 2):
        m.soft("steel", (.135 * np.cos(a), .135 * np.sin(a), .010), (.165, .044, .014), .006, rot(2, a))
        if a != -np.pi / 2:
            for k in (-.011, .011):
                m.soft("trim", (.105 * np.cos(a), .105 * np.sin(a) + k, .000), (.032, .015, .008), .003)
    for k in range(40):                                                 # stitches on the inside of the rim
        a = k / 40 * 2 * np.pi; m.box("accent", (.2065 * np.cos(a), .2065 * np.sin(a), 0), (.0015, .002, .007), 0, rot(2, a))
    return m


def openness(nodes, rays=40, cell=.02, far=.62):
    """For every point, how much of what it faces is free of other parts of the same thing, over half a metre. Rays walk through a grid of small cells."""
    out = {}
    for name, mesh in nodes:
        pieces = [x for material, parts in mesh.parts.items() if material != "screen" for x in parts]; lo = np.min([p.min(0) for p, _, _ in pieces], 0) - far - cell * 3; hi = np.max([p.max(0) for p, _, _ in pieces], 0) + far + cell * 3; size = np.ceil((hi - lo) / cell).astype(int); solid = np.zeros(size, bool)
        for p, _, t in pieces:                                          # marks the cells that a triangle passes through
            a, b, c = (p[t[:, i]] for i in range(3)); steps = np.ceil(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - a, axis=1)) / (cell * .6)).astype(int) + 1
            for k in np.unique(steps):
                s = steps == k; u, v = np.meshgrid(np.linspace(0, 1, k + 1), np.linspace(0, 1, k + 1)); ok = u + v <= 1 + 1e-9; u, v = u[ok], v[ok]; q = a[s, None] + (b - a)[s, None] * u[None, :, None] + (c - a)[s, None] * v[None, :, None]; i = ((q.reshape(-1, 3) - lo) / cell).astype(int); solid[i[:, 0], i[:, 1], i[:, 2]] = True
        y = 1 - (2 * np.arange(rays) + 1) / rays; r = np.sqrt(1 - y * y); a = np.arange(rays) * 2.39996; ways = np.stack([r * np.cos(a), y, r * np.sin(a)], 1); shade = {}
        for material, parts in mesh.parts.items():
            made = []
            for p, nr, t in parts:
                sky, total = np.zeros(len(p)), np.zeros(len(p)); start = p + nr * cell * 1.8
                for w in ways:
                    facing = nr @ w; use = facing > .1
                    if not use.any():
                        continue
                    free, q = np.ones(use.sum()), start[use]; open_ = np.ones(use.sum(), bool)
                    for d in np.arange(cell, far, cell * 1.25):
                        i = ((q + w * d - lo) / cell).astype(int); hit = open_ & solid[i[:, 0], i[:, 1], i[:, 2]]; free[hit] = (d / far) ** .8 * .75; open_ &= ~hit
                    sky[use] += facing[use] * free; total[use] += facing[use]
                made.append(np.where(total > 0, sky / np.maximum(total, 1e-9), 1))
            shade[material] = made
        out[name] = shade
    return out


def glb(nodes, shade):
    """Smallest form of glTF that holds them: one buffer, one primitive a material, no textures."""
    chunks, views, accessors, meshes, listed = [], [], [], [], []; order = list(MATERIALS); size = 0
    def put(data, target, kind, component, bounds=False, norm=False):
        nonlocal size
        raw = data.tobytes(); raw += b"\0" * (-len(raw) % 4); views.append({"buffer": 0, "byteOffset": size, "byteLength": len(data.tobytes()), "target": target}); size += len(raw); chunks.append(raw)
        a = {"bufferView": len(views) - 1, "componentType": component, "count": len(data) if kind != "SCALAR" else data.size, "type": kind}
        if bounds:
            a["min"], a["max"] = data.min(0).tolist(), data.max(0).tolist()
        if norm:
            a["normalized"] = True
        accessors.append(a); return len(accessors) - 1
    for name, mesh in nodes:
        primitives = []
        for material in order:
            if material not in mesh.parts:
                continue
            base, P, N, T, O = 0, [], [], [], []
            for (p, n, t), o in zip(mesh.parts[material], shade[name][material]):
                O.append(o); P.append(p); N.append(unit(n)); T.append(t + base); base += len(p)
            P, N, T = np.concatenate(P).astype("<f4"), np.concatenate(N).astype("<f4"), np.concatenate(T)
            for v in (P, N):
                v[np.abs(v) < 1e-9] = 0  # rounding noise, which differs between versions of NumPy; also turns -0 into 0
            O = np.rint(np.clip(np.concatenate(O), 0, 1) * 255).astype("u1"); O = np.stack([O, O, O, np.full_like(O, 255)], 1); e = P.astype(float)[T]; T = T[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-9]
            primitives.append({"attributes": {"POSITION": put(P, 34962, "VEC3", 5126, True), "NORMAL": put(N, 34962, "VEC3", 5126), "COLOR_0": put(O, 34962, "VEC4", 5121, norm=True)}, "indices": put(T.astype("<u2" if len(P) < 65536 else "<u4").ravel(), 34963, "SCALAR", 5123 if len(P) < 65536 else 5125), "material": order.index(material)})
        meshes.append({"name": name, "primitives": primitives}); listed.append({"name": name, "mesh": len(meshes) - 1})
    look = lambda name, c, metal, rough, glow: {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*c, 1][:4], "metallicFactor": metal, "roughnessFactor": rough}, **({"emissiveFactor": [min(1, x * glow) for x in c[:3]]} if glow else {}), **({"alphaMode": "BLEND"} if len(c) > 3 else {})}
    doc = {"asset": {"version": "2.0", "generator": "IceCrisis 3D Factory vehicle.py"}, "scene": 0, "scenes": [{"nodes": list(range(len(listed)))}], "nodes": listed, "meshes": meshes, "materials": [look(k, *v) for k, v in MATERIALS.items()], "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": size}]}
    text = json.dumps(doc, separators=(",", ":")).encode(); text += b" " * (-len(text) % 4); binary = b"".join(chunks)
    return struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary


def build():
    nodes = [("body", body(True)), ("wheel", wheel(True)), ("steering", steering(True)), ("body-lod1", body(False)), ("wheel-lod1", wheel(False))]; data = glb(nodes, openness(nodes))
    every = np.concatenate([p for p, _, _ in sum(nodes[0][1].parts.values(), [])])
    return data, {"id": NAME, "kind": "model", "units": "metres, +Y up, +Z forward, +X its left side, Y = 0 the ground", "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "anchors": ANCHORS, "wheel": {"radius": RADIUS, "width": WIDE},
                  "bounds": [every.min(0).round(4).tolist(), every.max(0).round(4).tolist()], "triangles": {name: int(sum(len(t) for parts in mesh.parts.values() for _, _, t in parts)) for name, mesh in nodes}, "materials": list(MATERIALS),
                  "producer": "3d-factory/producer/vehicle.py", "licence": "Original procedural work of this repository; an unbranded design"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", required=True, type=Path); out = parser.parse_args().out; out.mkdir(parents=True, exist_ok=True)
    data, manifest = build(); (out / f"{NAME}.glb").write_bytes(data); (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n"); print(json.dumps({k: manifest[k] for k in ("bytes", "sha256", "triangles", "bounds")}))
