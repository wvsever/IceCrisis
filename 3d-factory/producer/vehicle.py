"""An unbranded heavy pickup for the games: an open cab without a roof, a bed, chunky studded winter tyres, a bar of lamps and steel bumpers.

    python 3d-factory/producer/vehicle.py --out DIR

Needs NumPy only. Metres, +Y up, +Z forward, so its left side lies at +X; Y = 0 is the ground under the tyres at rest. Writes DIR/arctic-pickup.glb
and DIR/manifest.json with the anchors. Same input, same bytes. An original design: no badge, name, grille or line of any make.

Nodes: `body` (one mesh per material, all parts that do not move), `wheel` (one wheel about its axle along X, to be drawn four times), `steering` and
`body-lod1`, `wheel-lod1` (about a tenth of the triangles). Materials: `paint` and `accent` take the colours of a livery, `trim`, `dark`, `metal`, `tyre`,
`screen`, `lamp`, `tail`.
"""
import argparse, hashlib, json, struct
from pathlib import Path
import numpy as np

NAME = "arctic-pickup"
FRONT, REAR, SIDE, RADIUS, WIDE = 1.62, -1.78, .87, .43, .31          # axles, half the track, and the tyre
NOSE, TAIL, LOW = 2.44, -2.72, .56                                    # of the body without its bumpers, and its lower edge
ARCH, RAIL, FLOOR, COWL, SCREEN = .545, 1.24, .84, 1.27, 1.80             # wheel arch, top of the bed, its floor, foot of the windscreen, its top
CAB0, CAB1 = .86, -.98                                              # the cab at its foot: front and back
WHEEL = (.40, 1.44, .37)                                            # the middle of the steering wheel
BED0, BED1 = -1.06, -2.66                                           # inside the bed
ANCHORS = {"bed": [0, FLOOR, -1.86], "driver": [.40, .84, -.52], "steering": [.40, 1.44, .37], "axleFront": [SIDE, RADIUS, FRONT], "axleRear": [SIDE, RADIUS, REAR], "lampLeft": [.74, 1.0, 2.44], "lampRight": [-.74, 1.0, 2.44]}
MATERIALS = {  # base colour (linear), metallic, roughness, emissive
    "paint": ((.55, .03, .015), 0, .32, 0), "accent": ((.86, .87, .86), 0, .35, 0), "trim": ((.022, .023, .025), 0, .72, 0), "dark": ((.006, .006, .007), 0, .9, 0),
    "metal": ((.62, .63, .64), 1, .38, 0), "tyre": ((.018, .018, .019), 0, .88, 0), "screen": ((.03, .045, .05, .22), 0, .04, 0), "lamp": ((.95, .95, .92), 0, .18, 1), "tail": ((.42, .012, .008), 0, .28, .25),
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


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bow(x, *points):
    """Smooth line through (x, y) points."""
    xs, ys = zip(*points); x = np.asarray(x, float); i = np.clip(np.searchsorted(xs, x, "right") - 1, 0, len(xs) - 2); xs, ys = np.array(xs), np.array(ys); return ys[i] + (ys[i + 1] - ys[i]) * smooth(0, 1, (x - xs[i]) / (xs[i + 1] - xs[i]))


def body(fine):
    m = Mesh(fine); n = lambda a, b: a if fine else b
    half = lambda z: bow(z, (TAIL, .90), (-2.5, .935), (-1.0, .935), (.8, .935), (2.0, .92), (NOSE, .80)); top = lambda z: bow(z, (TAIL, RAIL), (-1.02, RAIL), (-.9, COWL - .02), (.9, COWL - .03), (1.7, 1.215), (NOSE, 1.11))
    def under(z):
        y = np.full(np.shape(z), LOW)
        for w in (FRONT, REAR):
            d = np.abs(z - w); y = np.where(d < ARCH, np.maximum(y, RADIUS + .04 + np.sqrt(np.maximum(0, ARCH ** 2 - d ** 2))), y)
        return y
    # ---- sides: one skin from tail to nose with a crease under the windows, open over the wheels ----
    z = np.unique(np.concatenate([np.linspace(TAIL, NOSE, n(110, 26)), *[w + ARCH * np.cos(np.linspace(0, np.pi, n(26, 9))) for w in (FRONT, REAR)]])); t = np.linspace(0, 1, n(13, 4)); lo, hi = under(z), top(z)
    y = lo + (hi - lo) * t[:, None]; rel = (y - LOW) / (RAIL - LOW); near = np.minimum(np.abs(z - FRONT), np.abs(z - REAR)); flare = .035 * smooth(.9, .5, near)
    x = half(z) + flare * smooth(1.05, .5, rel) - .055 * smooth(.35, 0, rel) + .018 * np.exp(-((rel - .80) / .07) ** 2) - .05 * smooth(.84, 1.02, rel); m.grid("paint", np.stack([x, y, np.broadcast_to(z, x.shape)], -1), ("to", (1, 0, 0)), True)
    edge = lambda w, grow, out, depth: np.array([(float(half(w + grow * np.cos(a))) + out, RADIUS + .04 + grow * np.sin(a), w + grow * np.cos(a)) for a in np.linspace(-.12, np.pi + .12, n(30, 9))])
    for w in (FRONT, REAR):                                              # arches: a broad black lip, and the dark house behind it
        g = [edge(w, ARCH + .085, .005, 0), edge(w, ARCH + .07, .055, 0), edge(w, ARCH + .01, .082, 0), edge(w, ARCH - .03, .075, 0), edge(w, ARCH - .03, -.02, 0)]; m.grid("trim", np.stack(g), (0, RADIUS + .04, w), True)
        inner = edge(w, ARCH - .03, 0, 0); deep = inner.copy(); deep[:, 0] = .42; m.grid("dark", np.stack([inner, deep]), ("to", (0, -1, 0)), True); m.fan("dark", deep, (1, 0, 0), True)
        if fine:
            for a in np.linspace(.15, np.pi - .15, 7):                     # bolts
                c = np.array([float(half(w + (ARCH + .03) * np.cos(a))) + .078, RADIUS + .04 + (ARCH + .03) * np.sin(a), w + (ARCH + .03) * np.cos(a)]); m.box("metal", c, (.012, .022, .022), .004, both=True)
    m.box("dark", (0, .60, -.1), (1.5, .30, 4.9), .02); m.tube("trim", [(.96, .47, .98), (1.03, .44, .9), (1.03, .44, -1.0), (.96, .47, -1.08)], .048, both=True)      # chassis, and steps to get in
    # ---- bonnet ----
    zs, u = np.linspace(.80, NOSE, n(30, 7)), np.linspace(-1, 1, n(25, 7)); X = (half(zs) - .05 + .0)[None] * u[:, None]; rise = .055 * (1 - np.abs(u) ** 3)[:, None] * smooth(NOSE + .03, 2.1, zs) + .03 * (smooth(.62, .5, np.abs(u)) - smooth(.28, .16, np.abs(u)))[:, None] * smooth(2.38, 2.1, zs); m.grid("paint", np.stack([X, top(zs)[None] + rise + .0 * X, np.broadcast_to(zs, X.shape)], -1), ("to", (0, 1, 0)))
    m.box("dark", (0, 1.262, 1.36), (.56, .05, .42), .02, rot(0, .04)); m.box("trim", (0, 1.287, 1.36), (.62, .03, .46), .015, rot(0, .04)) if fine else None
    for k in range(n(4, 0)):
        m.box("dark", (0, 1.305, 1.24 + k * .08), (.5, .012, .032), .004, rot(0, .5))
    # ---- face: a deep frame with upright slots, square lamps in the corners ----
    m.box("trim", (0, .955, NOSE + .005), (1.62, .36, .10), .035); m.box("paint", (0, 1.115, NOSE - .01), (1.58, .07, .14), .03)
    for k in range(n(9, 5)):
        m.box("dark", (-.44 + .88 * k / n(8, 4), .955, NOSE + .052), (.062, .255, .03), .01); m.box("metal", (-.44 + .88 * k / n(8, 4) + .049, .955, NOSE + .056), (.014, .27, .03), .005) if fine and k < 8 else None
    for y0 in (1.025, .895):
        m.box("lamp", (.665, y0, NOSE + .05), (.235, .085, .03), .018, both=True)
    m.box("tail", (.665, .96, NOSE + .05), (.235, .02, .025), .005, both=True) if fine else None
    # ---- bumpers ----
    m.box("trim", (0, .66, NOSE + .10), (1.66, .20, .18), .05); m.box("trim", (.87, .67, NOSE - .02), (.20, .19, .32), .05, rot(1, -.5), True); m.box("metal", (0, .535, NOSE + .06), (1.0, .05, .22), .015, rot(0, .35))
    m.tube("trim", [(.46, .74, NOSE + .15), (.44, .96, NOSE + .19), (.36, 1.06, NOSE + .18), (-.36, 1.06, NOSE + .18), (-.44, .96, NOSE + .19), (-.46, .74, NOSE + .15)], .034)
    if fine:
        for s in (-1, 1):
            m.tube("tail", [(s * .58 + .035 * np.cos(a), .655 + .055 * np.sin(a), NOSE + .20) for a in np.linspace(0, 2 * np.pi, 13)], .012, 6)        # tow eyes
        m.box("lamp", (.28, .665, NOSE + .19), (.16, .06, .02), .015, both=True); m.box("dark", (0, .665, NOSE + .19), (.3, .09, .02), .01)
    m.box("trim", (0, .66, TAIL - .05), (1.72, .17, .18), .045); m.box("dark", (0, .745, TAIL - .07), (1.1, .01, .12), .004)
    # ---- the open cab: no roof, a windscreen in a frame, seats, a dashboard and a hoop behind ----
    foot, head = (.85, COWL - .03, CAB0), (.74, SCREEN, .40); glass = np.array([[(w * u, y, z + .07 * (1 - u * u)) for u in np.linspace(-1, 1, n(13, 5))] for w, y, z in (np.array(foot) + (np.array(head) - foot) * q for q in np.linspace(0, 1, n(5, 2)))])
    for way in (1, -1):
        m.grid("screen", glass, ("to", (0, .6 * way, way)))
    m.tube("paint", np.linspace(foot, head, 4) + np.array([.01, 0, 0]), .036, both=True); m.tube("paint", glass[-1] + np.array([0, .012, 0]), .032); m.grid("paint", np.array([[(s * .90, COWL - .03 + up, z + .07 * (1 - s * s)) for s in np.linspace(-1, 1, n(13, 5))] for z, up in ((CAB0 + .10, -.01), (CAB0 - .02, .006))]), ("to", (0, 1, 0)))
    m.box("trim", (.84, 1.0, -.06), (.07, .52, 1.86), .02, both=True); m.box("trim", (.885, COWL - .035, -.06), (.13, .035, 1.90), .015, both=True)           # the doors from inside, and their upper edge
    m.box("paint", (0, 1.0, CAB1 - .06), (1.80, .52, .05), .02); m.box("trim", (0, 1.0, CAB1 - .025), (1.66, .5, .02), .005); m.box("dark", (0, .755, -.06), (1.62, .03, 1.84), .005)
    m.box("trim", (0, 1.13, .68), (1.62, .24, .34), .07); m.box("dark", (.40, 1.265, .60), (.44, .07, .22), .03); m.box("dark", (0, 1.13, .505), (.34, .16, .012), .01); m.box("trim", (0, .88, .0), (.20, .22, 1.0), .05)
    if fine:
        m.tube("metal", [(0, .98, .22), (.01, 1.20, .17)], .012, 8); m.box("dark", (.01, 1.22, .165), (.05, .06, .05), .02); m.box("lamp", (.40, 1.262, .487), (.30, .035, .006), .003); m.tube("trim", [(.40, 1.18, .58), (.40, WHEEL[1], WHEEL[2] + .02)], .03, 8)
        for k in (-.58, -.34, .68):
            m.tube("metal", [(k + .05 * np.cos(a), 1.16 + .05 * np.sin(a), .505) for a in np.linspace(0, 2 * np.pi, 13)], .008, 5)                 # vents
    for s in (-1, 1):                                                        # seats; the one behind the wheel is low, for a driver of some size
        low = .05 if s > 0 else 0; m.box("trim", (s * .41, .86 - low, -.44), (.60, .18, .62), .07); m.box("accent", (s * .41, .955 - low, -.44), (.34, .012, .5), .005); m.box("trim", (s * .41, 1.20 - low, -.87), (.58, .60, .15), .065, rot(0, .12)); m.box("accent", (s * .41, 1.20 - low, -.792), (.32, .48, .012), .005, rot(0, .12))
    if fine:
        for a, b in (((.9, COWL - .09, .80), (.9, .62, .78)), ((.9, COWL - .09, -.93), (.9, .98, -.97))):   # seams of the doors
            m.box("dark", ((.958), (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), (.012, a[1] - b[1], .010), .002, both=True)
        m.box("trim", (.975, 1.10, -.74), (.035, .035, .17), .012, both=True)
        for s in (-1, 1):
            m.tube("dark", [(s * .28, COWL + .0, CAB0 + .09), (s * .05 + .1, COWL + .19, CAB0 - .02)], .010, 5)                                    # wipers
    m.box("trim", (1.045, 1.37, .66), (.17, .21, .085), .035, rot(1, .18), True); m.tube("trim", [(.87, 1.24, .68), (1.0, 1.32, .67)], .022, 6, True)          # mirrors
    m.box("trim", (0, SCREEN + .075, .44), (1.24, .075, .075), .02); m.box("trim", (.5, SCREEN + .03, .43), (.04, .06, .05), .01, both=True)           # a bar of lamps on the frame
    for k in range(n(8, 4)):
        m.box("lamp", (-.54 + 1.08 * k / n(7, 3), SCREEN + .075, .482), (n(.12, .24), .05, .012), .01)
    m.tube("trim", [(.82, RAIL - .02, -1.14), (.79, 1.50, -1.12), (.70, 1.60, -1.115), (-.70, 1.60, -1.115), (-.79, 1.50, -1.12), (-.82, RAIL - .02, -1.14)], .038)
    # ---- the open bed: floor with ribs, walls, rails and a tailgate ----
    w = .78; m.box("trim", (0, FLOOR - .03, (BED0 + BED1) / 2), (2 * w, .06, BED0 - BED1), .005)
    for k in range(n(11, 0)):
        m.box("trim", (-.68 + k * .136, FLOOR + .008, (BED0 + BED1) / 2), (.07, .018, BED0 - BED1 - .03), .006)
    m.box("trim", (w + .02, (FLOOR + RAIL) / 2, (BED0 + BED1) / 2), (.04, RAIL - FLOOR, BED0 - BED1), .01, both=True); m.box("trim", (0, (FLOOR + RAIL) / 2, BED0 + .02), (2 * w, RAIL - FLOOR, .04), .01)
    m.box("trim", (.855, RAIL + .008, (BED0 + BED1) / 2 - .01), (.17, .04, BED0 - BED1 + .12), .015, both=True)
    for zz in (REAR,):                                                       # boxes over the wheels
        m.box("trim", (w - .09, FLOOR + .13, zz), (.20, .26, .95), .06, both=True)
    m.box("paint", (0, (FLOOR + RAIL) / 2 - .05, TAIL + .03), (1.74, RAIL - FLOOR + .12, .07), .02); m.box("accent", (0, 1.03, TAIL - .008), (1.20, .20, .012), .005); m.box("trim", (0, 1.19, TAIL - .012), (.30, .055, .02), .008)
    m.box("tail", (.845, 1.04, TAIL + .005), (.12, .30, .06), .02, both=True)
    # ---- stripes of the livery, on the skin ----
    for lo2, hi2, a, b in ((.68, .735, -1.16, .98), (.755, .775, -1.16, .98)):
        zz = np.linspace(a, b, n(18, 4)); yy = np.array([lo2, hi2]); rr = (yy - LOW) / (RAIL - LOW); xx = half(zz)[None] - .055 * smooth(.35, 0, rr)[:, None] + .035 * smooth(.9, .5, np.minimum(np.abs(zz - FRONT), np.abs(zz - REAR)))[None] + .005; m.grid("accent", np.stack([xx, np.broadcast_to(yy[:, None], xx.shape), np.broadcast_to(zz, xx.shape)], -1), ("to", (1, 0, 0)), True)
    if fine:
        m.tube("metal", [(-.55, .50, -2.2), (-.72, .50, -2.55), (-.80, .50, -2.84)], .042, 12); m.tube("trim", [(.60, 1.28, .95), (.60, 2.2, .78)], .006, 4)           # exhaust and aerial
    return m


def wheel(fine):
    """About its axle, along X. The outer side looks to +X and to -X alike, so one mesh serves all four."""
    m = Mesh(fine); s = 48 if fine else 14; h = WIDE / 2; R = RADIUS
    m.lathe("tyre", [(-h + .05, .235), (-h + .012, .27), (-h, .32), (-h + .006, R - .055), (-h + .035, R - .022), (-h + .07, R - .016), (h - .07, R - .016), (h - .035, R - .022), (h - .006, R - .055), (h, .32), (h - .012, .27), (h - .05, .235)], s)
    if fine:
        for i in range(30):                                                # lugs in two rows that do not meet, with studs of steel
            for side in (-1, 1):
                a = (i + .25 * side) / 30 * 2 * np.pi; r = rot(0, a); m.box("tyre", r @ (side * .068, R - .006, 0), (.105, .024, .050), .006, r @ rot(1, side * .42)); m.box("tyre", r @ (side * (h - .018), R - .032, 0), (.040, .060, .046), .008, r)
                if i % 2:
                    m.box("metal", r @ (side * .085, R + .007, .005), (.010, .007, .010), 0, r)
    for side in (-1, 1):
        m.lathe("metal", [(side * (h - .05), .238), (side * (h - .03), .245), (side * (h - .022), .232), (side * (h - .07), .215)], s, out=side < 0); m.lathe("dark", [(side * (h - .075), .225), (side * (h - .085), .0)], s, out=side < 0)
        for i in range(6):
            r = rot(0, i / 6 * 2 * np.pi); m.box("accent", r @ (side * (h - .055), .135, 0), (.05, .18, .062), .012, r @ rot(2, side * .10))
            if fine:
                q = rot(0, (i + .5) / 6 * 2 * np.pi); m.box("metal", q @ (side * (h - .036), .072, 0), (.022, .018, .018), .004, q)
        m.lathe("trim", [(side * (h - .06), .095), (side * (h - .035), .088), (side * (h - .018), .05), (side * (h - .016), .001)], 24 if fine else 8, out=side < 0)
    return m


def steering(fine):
    """The steering wheel about its own axis, which is Z; the driver sits at -Z. Lean it back by 0.5 rad at the anchor."""
    m = Mesh(fine); k = 33 if fine else 11; m.tube("trim", [(.225 * np.cos(a), .225 * np.sin(a), 0) for a in np.linspace(0, 2 * np.pi, k)], .02, 8); m.box("trim", (0, 0, .015), (.13, .11, .05), .03); m.box("accent", (0, .225, -.001), (.05, .044, .044), .008)
    for a in (0, np.pi, -np.pi / 2):
        m.box("metal", (.13 * np.cos(a), .13 * np.sin(a), .012), (.19, .035, .012), .004, rot(2, a))
    return m


def glb(nodes):
    """Smallest form of glTF that holds them: one buffer, one primitive a material, no textures."""
    chunks, views, accessors, meshes, listed = [], [], [], [], []; order = list(MATERIALS); size = 0
    def put(data, target, kind, component, bounds=False):
        nonlocal size
        raw = data.tobytes(); raw += b"\0" * (-len(raw) % 4); views.append({"buffer": 0, "byteOffset": size, "byteLength": len(data.tobytes()), "target": target}); size += len(raw); chunks.append(raw)
        a = {"bufferView": len(views) - 1, "componentType": component, "count": len(data) if kind != "SCALAR" else data.size, "type": kind}
        if bounds:
            a["min"], a["max"] = data.min(0).tolist(), data.max(0).tolist()
        accessors.append(a); return len(accessors) - 1
    for name, mesh in nodes:
        primitives = []
        for material in order:
            if material not in mesh.parts:
                continue
            base, P, N, T = 0, [], [], []
            for p, n, t in mesh.parts[material]:
                P.append(p); N.append(unit(n)); T.append(t + base); base += len(p)
            P, N, T = np.concatenate(P).astype("<f4"), np.concatenate(N).astype("<f4"), np.concatenate(T)
            e = P.astype(float)[T]; T = T[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-9]
            primitives.append({"attributes": {"POSITION": put(P, 34962, "VEC3", 5126, True), "NORMAL": put(N, 34962, "VEC3", 5126)}, "indices": put(T.astype("<u4").ravel(), 34963, "SCALAR", 5125), "material": order.index(material)})
        meshes.append({"name": name, "primitives": primitives}); listed.append({"name": name, "mesh": len(meshes) - 1})
    look = lambda name, c, metal, rough, glow: {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*c, 1][:4], "metallicFactor": metal, "roughnessFactor": rough}, **({"emissiveFactor": [min(1, x * glow) for x in c[:3]]} if glow else {}), **({"alphaMode": "BLEND"} if len(c) > 3 else {})}
    doc = {"asset": {"version": "2.0", "generator": "IceCrisis 3D Factory vehicle.py"}, "scene": 0, "scenes": [{"nodes": list(range(len(listed)))}], "nodes": listed, "meshes": meshes, "materials": [look(k, *v) for k, v in MATERIALS.items()], "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": size}]}
    text = json.dumps(doc, separators=(",", ":")).encode(); text += b" " * (-len(text) % 4); binary = b"".join(chunks)
    return struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary


def build():
    nodes = [("body", body(True)), ("wheel", wheel(True)), ("steering", steering(True)), ("body-lod1", body(False)), ("wheel-lod1", wheel(False))]; data = glb(nodes)
    every = np.concatenate([p for p, _, _ in sum(nodes[0][1].parts.values(), [])])
    return data, {"id": NAME, "kind": "model", "units": "metres, +Y up, +Z forward, +X its left side, Y = 0 the ground", "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "anchors": ANCHORS, "wheel": {"radius": RADIUS, "width": WIDE},
                  "bounds": [every.min(0).round(4).tolist(), every.max(0).round(4).tolist()], "triangles": {name: int(sum(len(t) for parts in mesh.parts.values() for _, _, t in parts)) for name, mesh in nodes}, "materials": list(MATERIALS),
                  "producer": "3d-factory/producer/vehicle.py", "licence": "Original procedural work of this repository; an unbranded design"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", required=True, type=Path); out = parser.parse_args().out; out.mkdir(parents=True, exist_ok=True)
    data, manifest = build(); (out / f"{NAME}.glb").write_bytes(data); (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n"); print(json.dumps({k: manifest[k] for k in ("bytes", "sha256", "triangles", "bounds")}))
