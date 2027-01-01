"""The rally car of Bear Left Rally: a small, old and unbranded hatchback on wide arches, with studded winter tyres, four lamps on the nose and a wing.

    python 3d-factory/producer/rally_car.py --out DIR

Needs NumPy only, and the shapes and helpers of vehicle.py. Metres, +Y up, +Z forward, so its left side lies at +X; Y = 0 is the ground under the tyres at
rest. Writes DIR/rally-car.glb and DIR/manifest.json. Same input, same bytes. Every shape is made here; it copies no real car, badge or name.

Nodes: `body`, all parts that do not move; `wheel`, one wheel about its axle along X with its outer side at +X: turn it half round for the right side;
`driver`, the suit, belts and helmet of the bear behind the wheel; and `steering`, the steering wheel with the bear's head and the arms and paws that hold it
(rally_bear.py seats the bear). In `steering` the second number of TEXCOORD_0 says how far a point goes with the wheel, 0 at the head and shoulder to 1 at
the paw: turn it about `STEER` by that share, and the arms bend along. Its _HAIR is the way that hair grows, 1 for `HAIR` metres; 0 on all without hair.
Few materials, because each costs a draw: `paint` (the livery is the game's, by place), `glass`, `lamp` and `tail`, which shine, and `parts` for all else.
COLOR_0 holds the colour (linear) in RGB and, in A, how open a point lies to the sky, 0 to 1; for `paint`, whose colour is the game's, RGB is 1 and falls to 0 in the shut lines. TEXCOORD_0 holds roughness and metalness of `parts`.
Positions, normals and the rest are stored as small integers (KHR_mesh_quantization), which makes the file about half as large.
"""
import argparse, hashlib, json, struct
from pathlib import Path
import numpy as np
from vehicle import AHEAD, ASTERN, Mesh, bow, groove, openness, rot, smooth, unit

NAME, BEAR = "rally-car", Path(__file__).with_name("rally_bear.npz")
FRONT, REAR, SIDE, RADIUS, WIDE = 1.24, -1.30, .78, .32, .20             # axles, half the track, and the tyre: as the rules of the game have them
NOSE, TAIL, WIDTH, LOW = 1.93, -1.88, .82, .235                          # of the body without what its bumpers add, and its lower edge
ARCH, HUB, TURN = .395, RADIUS + .03, .15                                # wheel arch, its middle, and the corners in plan
PARTS = {  # colour (linear), roughness, metalness
    "trim": ((.018, .019, .021), .70, 0), "dark": ((.005, .005, .006), .92, 0), "tyre": ((.016, .016, .017), .86, 0), "rim": ((.68, .69, .70), .36, 0), "steel": ((.030, .031, .034), .46, .3), "metal": ((.56, .57, .58), .36, 1),
    "chrome": ((.80, .81, .82), .12, 1), "red": ((.64, .040, .005), .42, 0), "ink": ((.004, .033, .085), .40, 0), "cloth": ((.030, .031, .034), .82, 0), "cage": ((.52, .54, .55), .42, 0), "amber": ((.75, .20, .01), .22, 0), "white": ((.70, .71, .70), .42, 0),
    "coat": ((1, 1, 1), .90, 0), "eye": ((1, 1, 1), .12, 0), "nail": ((1, 1, 1), .40, 0), "suit": ((.56, .075, .012), .78, 0), "helmet": ((.86, .44, .015), .20, 0),
    "handle": ((.050, .052, .056), .38, .2), "flap": ((.55, .030, .006), .60, 0), "seal": ((.010, .010, .011), .55, 0), "liner": ((.035, .036, .038), .85, 0),
}
OWN = {"paint": ((.80, .82, .83), .32, 0), "glass": ((.02, .03, .034), .04, 0), "lamp": ((.9, .9, .88), .15, .6), "tail": ((.42, .012, .008), .22, 0)}


class Skin(Mesh):
    """`seams` holds, for pieces that have shut lines, how deep each point lies in one, 0 to 1; `goes`, `tints` and `hair` hold more about points of the driver."""

    def __init__(self, fine=True):
        super().__init__(fine); self.seams = {}; self.goes = {}; self.tints = {}; self.hair = {}

    def sheet(self, material, g, way, keep=None, both=False, n=None, seam=None):
        """Smooth sheet of (rows, columns, 3). `way` says for each face, or for all, where the outside is; `keep` leaves faces out."""
        g = np.asarray(g, float); R, C = g.shape[:2]; i = np.arange(R * C).reshape(R, C); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); p = g.reshape(-1, 3)
        f = np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]]); f = f * np.sign(np.einsum("ij,ij->i", f, np.broadcast_to(np.asarray(way, float), (R - 1, C - 1, 3)).reshape(-1, 3)) + 1e-15)[:, None]
        if n is None:
            n = np.zeros_like(p)
            for c in range(4):
                np.add.at(n, q[:, c], f)
        good = np.linalg.norm(f, axis=1) > 1e-11
        if keep is not None:
            good &= np.asarray(keep).reshape(-1)
        q = q[good]; used, back = np.unique(q, return_inverse=True); q = back.reshape(q.shape); first = len(self.parts.get(material, [])); self.add(material, p[used], np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), unit(np.asarray(n, float).reshape(-1, 3)[used]), both)
        if seam is not None:
            self.seams.update({(material, k): np.asarray(seam, float).reshape(-1)[used] for k in range(first, len(self.parts[material]))})


# ---------------------------------------------------------------- the outline from above, and how the body bulges from it

def outline(s, width=WIDTH, front=NOSE, back=TAIL, r0=TURN, r1=TURN):
    """From the middle of the nose (0) over a side (1 to 2 along it) to the middle of the tail (3 and on to 4): place and direction outwards in (x, z). Corners lie at .7 to 1 and 2 to 2.3."""
    s = np.asarray(s, float); x, z, nx, nz = (np.zeros(s.shape) for _ in range(4)); a = s < .6; x[a], z[a], nz[a] = s[a] / .6 * (width - r0), front, 1
    a = (s >= .6) & (s < 1); t = (s[a] - .6) / .4 * np.pi / 2; x[a], z[a], nx[a], nz[a] = width - r0 + r0 * np.sin(t), front - r0 + r0 * np.cos(t), np.sin(t), np.cos(t)
    a = (s >= 1) & (s <= 2); x[a], z[a], nx[a] = width, front - r0 + (s[a] - 1) * (back + r1 - front + r0), 1
    a = (s > 2) & (s <= 2.4); t = (s[a] - 2) / .4 * np.pi / 2; x[a], z[a], nx[a], nz[a] = width - r1 + r1 * np.cos(t), back + r1 - r1 * np.sin(t), np.cos(t), -np.sin(t)
    a = s > 2.4; x[a], z[a], nz[a] = (3 - s[a]) / .6 * (width - r1), back, -1
    return x, z, nx, nz


along = lambda z: 1 + (NOSE - TURN - np.asarray(z, float)) / (NOSE - TAIL - 2 * TURN)   # where on a side z lies
shoulder = lambda z: bow(z, (TAIL, .925), (-1.5, .935), (-.4, .915), (.7, .875), (1.3, .825), (1.7, .775), (NOSE, .735))
DOOR, SILL, GATE = (.60, -.44), .335, (.43, .565)                       # shut lines: z of the door, its foot; half the width of the tailgate at its foot, and its foot


def under(z):
    y = np.full(np.shape(z), LOW)
    for w in (FRONT, REAR):
        d = np.abs(z - w); y = np.where(d < ARCH, np.maximum(y, HUB + np.sqrt(np.maximum(0, ARCH ** 2 - d ** 2))), y)
    return y


def swell(x, z, nx, nz, y):
    """How far the body stands out from the outline."""
    side, nose, tail = nx ** 2, np.maximum(nz, 0) ** 2, np.maximum(-nz, 0) ** 2
    far = np.minimum(np.hypot(z - FRONT, (y - HUB) * .92), np.hypot(z - REAR, (y - HUB) * .92)); flare = .082 * smooth(.600, .440, far)
    door = .012 - .055 * smooth(.42, .22, y) ** 2 - .020 * smooth(.72, .95, y) + .007 * smooth(.685, .697, y) * smooth(.80, .70, y) - .010 * smooth(1.35, 1.9, np.abs(z + .0))
    ahead = .042 * smooth(.478, .462, y) * smooth(.21, .27, y) - .085 * (np.maximum(y, .47) - .47) / .27 - .02 * smooth(.33, .22, y)
    astern = .045 * smooth(.518, .502, y) * smooth(.20, .28, y) - .030 * smooth(.50, .93, y) + .010 * smooth(.865, .88, y) * smooth(.93, .90, y)
    return side * (flare + door * (1 - smooth(.56, .47, far) * .6)) + nose * ahead + tail * astern


def grooves(x, z, nx, nz, y, all_=True, wide=.0020, soft=.0016):
    """How deep a point lies in a shut line, 0 to 1. The joints over the bumpers lie in a fold, so they are only dark (`all_`) and not cut. `wide` and `soft` are half the width of a line and of its edge."""
    side = nx > .9; nose = nz > .5; tail = nz < -.5; cut = np.zeros(np.broadcast(x, y).shape)
    for a in DOOR:
        cut = np.maximum(cut, side * groove(z, a, wide, soft) * smooth(SILL - .002, SILL + .002, y))
    cut = np.maximum(cut, side * groove(y, SILL, wide, soft) * (z < DOOR[0] + .003) * (z > DOOR[1] - .003))
    cut = np.maximum(cut, (groove(y, .479, wide, soft) * nose + groove(y, .519, wide, soft) * tail) * all_)                                  # above the bumpers
    far = np.abs(x)
    return np.maximum(cut, tail * np.maximum.reduce([groove(far, GATE[0], wide, soft) * smooth(GATE[1] - .002, GATE[1] + .002, y) * (y < .861), groove(y, GATE[1], wide, soft) * (far < GATE[0] + .003), groove(y, .858, wide, soft) * (far > GATE[0] - .003) * (nz < -.9)]))


beside = lambda *lines: [a + d for a in lines for d in (-.012, -.0065, -.0036, -.0020, 0, .0020, .0036, .0065, .012)]
HOLES = [(.0, .375, .545, .675), (.405, .655, .535, .685), (.0, .47, .285, .395)]      # in the nose: grille, lamps, intake. x from, x to, y from, y to
REAR_HOLES = [(.465, .700, .690, .825)]                                              # the tail lamps


def skinned(s, y):
    x, z, nx, nz = outline(s); far = swell(x, z, nx, nz, y) - .009 * grooves(x, z, nx, nz, y, False) - .0016 * grooves(x, z, nx, nz, y, False, .0030, .0085); return np.stack([x + nx * far, y, z + nz * far], -1)


def rim_at(s, roll=(.055, .030), a=np.pi / 2):
    """A point on the round edge where the sides turn into bonnet and deck; a = 90 degrees is its inner end."""
    x, z, nx, nz = outline(s); y = shoulder(z); far = swell(x, z, nx, nz, y) - roll[0] * (1 - np.cos(a)); return np.stack([x + nx * far, y + roll[1] * np.sin(a), z + nz * far], -1)


def panel(m, s, y, holes=()):
    """A piece of the sheet round the car, up to and over its shoulder. All pieces lie on one shape and take their normals from it, so that no joint shows."""
    s, y = (np.unique(np.round(np.asarray(v, float), 6)) for v in (s, y)); x, z, nx, nz = outline(s); lo, hi = np.where(nx > .9999, under(z), LOW), shoulder(z); Y = np.clip(y[:, None], lo, hi); S = np.broadcast_to(s, Y.shape); d, e = 3e-4, 6e-4; mid = lambda v: (v[1:] + v[:-1]) / 2
    normal = lambda a, b, out: (lambda n: n * np.sign((n * out).sum(-1, keepdims=True)))(unit(np.cross(a, b))); out = np.stack([nx, np.zeros_like(nx), nz], -1); n = normal(skinned(S + d, Y) - skinned(S - d, Y), skinned(S, Y + e) - skinned(S, Y - e), out); g, seam = skinned(S, Y), grooves(x, z, nx, nz, Y)
    turn = np.linspace(0, np.pi / 2, 6)[1:]; g = np.concatenate([g, [rim_at(s, a=a) for a in turn]]); n = np.concatenate([n, [normal(rim_at(s + d, a=a) - rim_at(s - d, a=a), rim_at(s, a=a + .01) - rim_at(s, a=a - .01), out + [0, .5, 0]) for a in turn]]); seam = np.concatenate([seam, np.zeros((5, len(s)))])
    way = np.broadcast_to(np.stack([mid(nx), np.full(len(s) - 1, .03), mid(nz)], -1), (len(g) - 1, len(s) - 1, 3)).copy(); way[len(y) - 1:, :, 1] = .9; cx, cy = np.abs(mid(x))[None], np.concatenate([mid(y), np.full(5, 9.)])[:, None]; keep = np.ones((len(g) - 1, len(s) - 1), bool)
    for a, b, c, f in holes:
        keep &= ~((cx > a) & (cx < b) & (cy > c) & (cy < f))
    m.sheet("paint", g, way, keep, True, n, seam); return g[-1]


def shell(m):
    """Painted skin: nose, sides and tail on one shape, so that light runs round the corners; then bonnet and deck."""
    flat = np.array([.0, .66]); nose = lambda x: np.asarray(x) / (WIDTH - TURN) * .6; tail = lambda x: 3 - np.asarray(x) / (WIDTH - TURN) * .6; low, high = .945, LOW
    sides = lambda a, b, step: along(np.linspace(a, b, int(round(abs(a - b) / step)) + 1)); cut = lambda w: along(np.array([w - ARCH - .0005, *(w + ARCH * np.cos(np.linspace(0, np.pi, 29))), w + ARCH + .0005])); d0, d1 = DOOR[0] + .02, DOOR[1] - .02
    wing = np.concatenate([np.linspace(high, low, 38)])
    edges = [panel(m, np.concatenate([nose([0, .12, .25, .375, .405, .47, .53, .60, .655]), np.linspace(.6, 1, 9)]), [high, .25, .27, .285, .33, .395, .42, .45, *beside(.479), .50, .535, .545, .59, .64, .675, .685, .71, low], HOLES),
             panel(m, np.concatenate([[1], sides(NOSE - TURN, d0, .034), cut(FRONT)]), wing), panel(m, np.concatenate([sides(d0, d1, .13), along(np.array(beside(*DOOR)))]), [high, .26, .29, *beside(SILL), .36, .42, .50, .60, .67, .685, .691, .697, .715, .74, .77, .80, .84, .88, low]),
             panel(m, np.concatenate([[2], sides(d1, TAIL + TURN, .034), cut(REAR)]), wing), panel(m, np.concatenate([np.linspace(2, 2.4, 9), np.linspace(2.4, 3, 8), tail([.465]), tail(np.array(beside(GATE[0])))]), [high, .26, .29, .34, .42, .47, *beside(.519), .54, *beside(GATE[1]), .60, .65, .690, .73, .78, .825, *beside(.858), .88, .90, .915, low], REAR_HOLES)]
    for a in (1, 2, float(along(d0)), float(along(d1))):                 # a strip under each joint, where the two sides have points at other places
        y = np.linspace(low - .03, high, 40); S, Y = np.meshgrid([a - .004, a + .004], y); x, z, nx, nz = outline(S); up = shoulder(z); m.sheet("paint", skinned(S, np.minimum(Y, up)) - .0012 * np.stack([nx, 0 * nx, nz], -1), np.stack([nx, 0 * nx, nz], -1)[:-1, :-1], both=True)
    edge = np.concatenate(edges); edge = edge[np.concatenate([[True], np.linalg.norm(np.diff(edge, axis=0), axis=1) > 1e-6])]
    # ---- bonnet, and the deck under the rear window ----
    BONNET = .585; u = np.unique(np.concatenate([np.linspace(-1, 1, 21), [e * a for e in (-1, 1) for a in (.36, .40, .44, *(.80 + d for d in (-.014, -.0085, -.005, 0, .005, .0085, .014)))]])); z = edge[:, 2]; ends = [np.flatnonzero(np.abs(z - v) < 1e-5) for v in (z.max(), z.min())]; straight = np.zeros(len(z), bool)
    for k in ends:
        straight[k] = True; straight[k[np.argmax(edge[k, 0])]] = False
    for use, crown in (((z > .80) & ~straight, .030), ((z < -1.60) & ~straight, .012)):
        e = edge[use]; e = e[::max(1, len(e) // 26)] if crown > .02 else e; X = np.where(np.abs(u)[None] <= .8, u[None] / .8 * BONNET, np.sign(u)[None] * (BONNET + (np.abs(u)[None] - .8) / .2 * (e[:, None, 0] - BONNET))); Z = np.broadcast_to(e[:, None, 2], X.shape).copy(); Y = e[:, None, 1] + crown * (1 - u[None] ** 2) * smooth(0, .20, np.abs(Z - (e[:, 2].max() if crown > .02 else e[:, 2].min()))); seam = np.zeros_like(Y)
        if crown > .02:
            seam = groove(np.abs(u), .80, .005, .0035)[None] * (Z < 1.90); Y = Y + .018 * smooth(.44, .36, np.abs(u))[None] * smooth(1.80, 1.45, Z) - .009 * seam
        m.sheet("paint", np.stack([X, Y, Z], -1), (0, 1, 0), seam=seam)
    e = edge[(z < .60) & (z > -1.66)]; foot = cabin_at(along_cabin(e[:, 2]), 0.0) - [.03, 0, 0]; foot[:, 1:] = e[:, 1:]; m.sheet("paint", [e, foot], (0, 1, 0), both=True)          # closes the joint with the cabin
    # the lid of the tank
    a = np.linspace(0, 2 * np.pi, 25)
    def lid(r, out):
        s, y = along(-.66 + r * np.cos(a)), .800 + r * np.sin(a); return skinned(s, y) + [out, 0, 0]
    m.sheet("seal", [lid(.0575, .0006), lid(.0545, .0012)], (1, 0, 0), both=True); return edge


# ---------------------------------------------------------------- the cabin above the shoulders

V0, CORNER = -.10, .085


def cabin_at(s, v, off=0.0):
    """A point of the cabin: s as in `outline`, below 0 and above 3 on the other side; v from its foot (0) to the roof (1)."""
    s, v = np.broadcast_arrays(np.asarray(s, float), np.asarray(v, float)); right = (s < 0) | (s > 3); q = np.where(s < 0, -s, np.where(s > 3, 6 - s, s))
    front, back = .87 - .68 * v - .05 * v * (1 - v), -1.70 + .37 * v; mid, half = (front + back) / 2, (front - back) / 2; x, z, nx, nz = outline(q, 1.0, 1.0, -1.0, CORNER, CORNER)
    z = mid + z * half; foot = .775 - .035 * smooth(-.9, -1.7, z) - .02 * smooth(.4, .9, z); wide = foot + (.600 - foot) * v + .022 * np.sin(np.clip(v, 0, 1) * np.pi); share = x; x = x * wide
    z = z + .075 * (1 - share ** 2) * np.maximum(nz, 0) ** .5 * (nz > 0) - .050 * (1 - share ** 2) * np.maximum(-nz, 0) ** .5 * (nz < 0)
    belt = .935 - .035 * smooth(.35, .95, z); y = belt + (1.345 + .012 * (1 - ((z + .55) / .8) ** 2) - belt) * v
    return np.stack([np.where(right, -x, x), y, z], -1)


def along_cabin(z):
    s = np.linspace(.6, 2.4, 181); return np.interp(-np.asarray(z), -cabin_at(s, 0.0)[:, 2], s)


def cabin_normal(s, v):
    d = 2e-3; n = np.cross(cabin_at(s + d, v) - cabin_at(s - d, v), cabin_at(s, v + d) - cabin_at(s, v - d)); n = unit(n); p = cabin_at(s, v) - np.array([0, .8, -.5]); return n * np.sign((n * p).sum(-1, keepdims=True))


def contour(cell, inset, r, k=5, along_=4):
    """Points round a cell of the cabin: its rectangle when r is 0, else one with round corners, `inset` metres inside it. The same number of points for each."""
    s0, s1, v0, v1 = cell; sc, vc = np.linspace(s0, s1, 21), np.linspace(v0, v1, 9); long = np.linalg.norm(np.diff(cabin_at(sc, (v0 + v1) / 2), axis=0), axis=1).sum(); tall = np.linalg.norm(np.diff(cabin_at((s0 + s1) / 2, vc), axis=0), axis=1).sum()
    l, r_, b, t = inset; w, h = long - l - r_, tall - b - t; pts = []; n = (max(along_, int(long / .11)), max(3, int(tall / .11)))
    for (cx, cy), a0, count, step in (((w, h), 0, n[0], (-1, 0)), ((0, h), 90, n[1], (0, -1)), ((0, 0), 180, n[0], (1, 0)), ((w, 0), 270, n[1], (0, 1))):
        a = np.radians(a0 + np.linspace(0, 90, k + 1)); q = np.array([cx - r if cx else r, cy - r if cy else r]) + r * np.stack([np.cos(a), np.sin(a)], 1); pts.append(q); run = (w if step[0] else h) - 2 * r; pts.append(q[-1] + np.array(step) * run * (np.arange(1, count) / count)[:, None])
    p = np.concatenate(pts); return s0 + (p[:, 0] + l) / long * (s1 - s0), v0 + (p[:, 1] + b) / tall * (v1 - v0)


def window(m, cell, inset, r, frame=0.0, both=False, liner=True):
    """A pane in its rubber, set back in painted metal. `frame`: how far from the pane a shut line runs round it."""
    rows = []; add = lambda c, off: rows.append((*c, off)); grow = lambda e: tuple(i - e for i in inset); add(contour(cell, (0,) * 4, 1e-4), 0)
    if frame:
        for e, off in ((frame + .010, 0), (frame + .006, 0), (frame + .003, -.008), (frame - .003, -.008), (frame - .006, 0), (frame - .010, 0)):
            add(contour(cell, grow(e), r + e), off)
    add(contour(cell, grow(.004), r + .004), 0); add(contour(cell, grow(0), r), -.004)
    def ring(material, rows, flip=1, seam=False):
        S, V, O = (np.array([np.append(np.broadcast_to(x[k], rows[0][0].shape), np.broadcast_to(x[k], rows[0][0].shape)[0]) for x in rows]) for k in range(3)); n = cabin_normal(S, V); p = cabin_at(S, V) + n * O[..., None]; way = n[:-1, :-1] * flip
        m.sheet(material, p, way, both=both, n=None if np.ptp(O) > 1e-6 and (frame or material != "paint") else n * flip, seam=np.maximum(-O / .008, 0) * (O < -.006) if seam else None)
    ring("paint", rows, seam=frame > 0); edge = contour(cell, grow(0), r); within = contour(cell, grow(-.020), max(.008, r - .012)); ring("seal", [(*edge, -.003), (*edge, -.001), (*contour(cell, grow(-.004), r - .003), .001), (*within, -.004), (*within, -.009)])
    (S, V), c = within, (np.mean(within[0]), np.mean(within[1])); ks = [1, .75, .45, .2, 0]; ring("glass", [(c[0] + (S - c[0]) * k, c[1] + (V - c[1]) * k, np.full_like(S, -.007)) for k in ks])
    if liner:
        ring("liner", [(*contour(cell, (0,) * 4, 1e-4), np.full_like(S, -.030)), (*contour(cell, grow(-.006), r), np.full_like(S, -.030)), (*contour(cell, grow(-.006), r), np.full_like(S, -.008))], -1)


def cabin(m):
    a, b, c, d = .56, 1.0, 2.0, 2.44; mid = 1.475                       # where on the outline the pillars stand
    window(m, (-a, a, V0, 1), (.030, .030, .085, .030), .055); window(m, (d, 6 - d, V0, 1), (.028, .028, .095, .075), .060)
    window(m, (b, mid, V0, 1), (.045, .032, .072, .040), .045, frame=.022, both=True); window(m, (mid, c, V0, 1), (.040, .105, .072, .040), .050, both=True)
    for s0, s1 in ((a, b), (c, d)):                                      # pillars at the corners
        S, V = np.meshgrid(np.linspace(s0, s1, 11), np.linspace(V0, 1, 8)); n = cabin_normal(S, V); m.sheet("paint", cabin_at(S, V), n[:-1, :-1], both=True, n=n); m.sheet("liner", (cabin_at(S, V) - n * .030)[:, ::2], -n[:-1, :-1:2], both=True)
    for s0 in (a, b, mid, c, d):                                         # a strip under each joint, where the two sides have points at other places
        S, V = np.meshgrid([s0 - .012, s0 + .012], np.linspace(V0, 1, 8)); n = cabin_normal(S, V); m.sheet("paint", cabin_at(S, V) - n * .0009, n[:-1, :-1], both=True, n=n)
    # Roof: it rolls over from the top of the cabin and is a little round.
    s = np.concatenate([np.linspace(0, .56, 7), np.linspace(.6, 1, 8), np.linspace(1, 2, 15)[1:-1], np.linspace(2, 2.4, 8), np.linspace(2.44, 3, 7)]); s = np.concatenate([s, 6 - s[::-1][1:]]); e = cabin_at(s, 1.0); x, z, nx, nz = outline(np.where(s > 3, 6 - s, s), 1.0, 1.0, -1.0, CORNER, CORNER); nx = np.where(s > 3, -nx, nx); rows = []
    for t in np.linspace(0, np.pi / 2, 6):
        rows.append(e + np.stack([-nx * .060 * (1 - np.cos(t)), np.full_like(nx, .032 * np.sin(t)), -nz * .075 * (1 - np.cos(t))], -1))
    last = rows[-1]; c0 = np.array([0, 0, -.57])
    for k in (.90, .75, .55, .30, .10, 0):
        q = (last - c0) * [k, 1, k] + c0; q[:, 1] = last[:, 1] * k ** .0 + .030 * (1 - k ** 2); q[:, 1] = q[:, 1] * (1 - (1 - k) ** 2) + (last[:, 1].mean() + .030 * (1 - k ** 2)) * (1 - k) ** 2; rows.append(q)
    rows = np.array(rows); m.sheet("paint", rows, (0, 1, 0)); m.sheet("liner", rows[[3, 6, 8, 11]][:, ::3] - [0, .028, 0], (0, -1, 0))
    strip = np.linspace(.50, 2.46, 44); m.tube("seal", cabin_at(strip, .0) + cabin_normal(strip, .0) * .004 + [0, -.002, 0], .0085, 6, True)            # rubber at the foot of the panes
    gutter = np.linspace(.75, 2.3, 30); m.tube("trim", cabin_at(gutter, 1.0) + cabin_normal(gutter, 1.0) * .002 + [0, .004, 0], .005, 5, True)
    return rows


# ---------------------------------------------------------------- what is fixed to it

def bowl(m, c, r, deep, turn, both=False, sides=44, hot=1.0):
    """A lamp: bowl, bulb and rim behind a clear lens, open along the X of `turn`."""
    m.turned("lamp", [(-deep, r * .22), (-deep * .8, r * .55), (-deep * .4, r * .84), (0, r)], c, turn, sides, both, out=False); m.turned("lamp", [(-deep, r * .30), (-deep * .55, r * .28), (-deep * .45, r * .18), (-deep * .42, .0005)], c, turn, 24, both)
    m.turned("steel", [(-.006, r * .985), (.006, r), (.008, r * 1.05), (.002, r * 1.10), (-.012, r * 1.11)], c, turn, sides, both)


def front(m):
    z = NOSE
    m.box("dark", (0, .48, z - .12), (1.34, .44, .02), 0)
    # grille: a thin frame, level bars and a mesh behind them
    for y, h in ((.679, .012), (.541, .012)):
        m.soft("trim", (0, y, z - .036 + .1 * (.61 - y)), (.765, h, .050), .005)
    m.soft("trim", (.379, .610, z - .034), (.012, .140, .050), .005, both=True)
    for k in range(5):
        m.soft("steel", (0, .566 + .0222 * k, z - .050 - .004 * k), (.745, .0065, .030), .003, rot(0, -.25))
    for x in np.linspace(-.3, .3, 7):
        m.box("trim", (x, .610, z - .068), (.006, .13, .012), 0)
    m.soft("red", (0, .610, z - .0335), (.745, .007, .010), .003)
    # lamps of the car: two bowls each side in a dark housing, behind one pane
    for y, h in ((.689, .010), (.531, .010)):
        m.soft("trim", (.530, y, z - .040 + .1 * (.61 - y)), (.264, h, .050), .004, both=True)
    for x in (.400, .660):
        m.soft("trim", (x, .610, z - .036), (.010, .164, .050), .004, both=True)
    m.box("trim", (.530, .610, z - .088), (.25, .15, .01), 0, both=True); bowl(m, (.468, .610, z - .046), .053, .045, AHEAD, True); bowl(m, (.586, .610, z - .046), .053, .045, AHEAD, True); m.box("glass", (.530, .610, z - .0275), (.250, .150, .002), 0, rot(0, -.30), both=True)
    m.soft("amber", (.700, .415, z + .026), (.085, .030, .014), .006, rot(1, .28), both=True)
    # bumper: intake with a mesh, lip, number plate left out; strap to pull it out
    for y, h in ((.399, .012), (.281, .012)):
        m.soft("trim", (0, y, z + .022), (.955, h, .060), .005)
    m.soft("trim", (.474, .340, z + .022), (.012, .125, .060), .005, both=True); m.box("steel", (0, .340, z - .070), (.94, .11, .006), 0)
    for k in range(4):
        m.box("steel", (0, .304 + .024 * k, z - .004), (.935, .0035, .008), 0)
    for k in range(15):
        m.box("steel", (-.434 + .062 * k, .340, z - .004), (.0035, .11, .008), 0)
    lip = np.array([(-.10, -.012), (.045, -.012), (.060, -.004), (.050, .004), (-.10, .010)]); m.sweep("trim", lip, np.linspace(-.80, .80, 25), lambda x: (z + .010 - .24 * smooth(.50, .84, abs(x)), 1, .214))
    m.grid("metal", [[(x, .206 - .055 * u, z - .02 - .55 * u) for u in (0, .3, 1)] for x in np.linspace(-.38, .38, 5)], ("to", (0, -1, .2))); m.tube("red", [(.585, .300, z + .005), (.585, .300, z + .060), (.585, .262, z + .070), (.585, .236, z + .045)], .010, 7)
    # four lamps on a bar before the bonnet
    m.tube("steel", [(-.60, .775, z - .165), (-.585, .800, z - .125), (.585, .800, z - .125), (.60, .775, z - .165)], .013, 8)
    for x in (-.42, -.14, .14, .42):
        c = np.array([x, .885, z - .115]); r = .112; m.turned("trim", [(-.108, .0005), (-.106, .040), (-.085, .078), (-.045, .103), (0, r), (.012, r + .002), (.014, r - .004), (.008, r - .010)], c, AHEAD, 52)
        m.turned("lamp", [(-.070, .020), (-.058, .050), (-.030, .082), (.002, .099)], c, AHEAD, 52, out=False); m.turned("lamp", [(-.072, .030), (-.030, .028), (-.022, .020), (-.020, .0005)], c, AHEAD, 24); m.turned("glass", [(.004, .101), (.010, .070), (.013, .035), (.014, .0005)], c, AHEAD, 52)
        m.box("steel", (x, .800, z - .125), (.040, .018, .050), .003); m.box("steel", (x, .775, z - .135), (.030, .050, .008), .002)
        for k in (-1, 1):
            m.box("seal", (x + .034 * k, .885, c[2] + .014), (.0035, .185, .003), 0)
    # on the bonnet: vents, catches, washers, wipers
    for k in range(5):
        for e in (-1, 1):
            m.box("dark", (e * .43, .894 - .0055 * k, 1.02 + .052 * k), (.215, .012, .030), .002, rot(2, -e * .050) @ rot(0, .5))
    for e in (-1, 1):
        m.turned("metal", [(-.01, .017), (.003, .017), (.005, .013), (.005, .0005)], (e * .55, .790, 1.70), rot(2, np.pi / 2), 12); m.tube("red", [(e * .55, .797, 1.70), (e * .55, .797, 1.655)], .004, 5); m.soft("trim", (e * .28, .906, .965), (.030, .014, .020), .005)
    m.box("dark", (0, .893, .905), (1.20, .012, .100), .004, rot(0, .06))
    for x in (.34, -.28):
        m.turned("steel", [(-.02, .014), (.010, .014), (.013, .009), (.013, .0005)], (x, .905, .925), rot(2, np.pi / 2), 10); on = lambda q, v, off: cabin_at(q * .886, v) + cabin_normal(q * .886, v) * off
        blade = x - .08 + np.linspace(-.25, .25, 9); m.tube("seal", on(blade, .045 + .05 * np.linspace(0, 1, 9), .006), .0045, 5); m.tube("steel", [(x, .918, .925), on(np.array(x - .03), .02, .030), on(np.array(x - .08), .072, .016)], .0055, 5)


def stern(m):
    z = TAIL
    # lamps: a dark housing with red, amber and white fields
    m.box("trim", (.580, .757, z + .060), (.27, .16, .02), 0, both=True)
    for y in (.829, .686):
        m.soft("trim", (.582, y, z + .022), (.250, .010, .050), .004, both=True)
    for x in (.462, .703):
        m.soft("trim", (x, .757, z + .022), (.010, .150, .050), .004, both=True)
    m.soft("tail", (.625, .757, z + .006), (.140, .126, .020), .007, both=True); m.soft("amber", (.5135, .788, z + .006), (.077, .062, .020), .006, both=True); m.soft("white", (.5135, .724, z + .006), (.077, .060, .020), .006, both=True)
    for k in range(7):
        m.box("tail", (.625, .703 + .018 * k, z - .0045), (.130, .004, .004), 0, both=True)
    # tailgate: a field for the plate, a bar over it, lock, wiper, third lamp
    m.soft("trim", (0, .748, z - .004), (.56, .024, .030), .008); m.box("trim", (0, .655, z - .0005), (.545, .135, .008), .003); m.turned("chrome", [(0, .014), (.004, .013), (.005, .0005)], (0, .800, z + .016), ASTERN, 12)
    for x in (-.2, .2):
        m.soft("white", (x, .735, z - .014), (.05, .006, .012), .002)
    m.soft("tail", (0, .922, z + .010), (.26, .014, .016), .005); m.turned("steel", [(-.02, .016), (.012, .016), (.016, .010), (.016, .0005)], (.0, .955, z + .150), ASTERN, 10); m.tube("steel", [(0, .960, z + .135), (.16, 1.015, z + .155)], .006, 5); m.tube("seal", [(-.02, .990, z + .160), (.36, 1.005, z + .175)], .006, 5)
    # bumper, diffuser, pipe and strap
    m.soft("trim", (0, .420, z - .045), (1.24, .030, .022), .009); m.soft("trim", (0, .262, z - .010), (1.20, .060, .080), .016)
    for x in np.linspace(-.42, .42, 6):
        m.soft("trim", (x, .225, z + .09), (.014, .090, .300), .005)
    m.grid("dark", [[(x, .270 - .05 * u, z - .01 + .42 * u) for u in (0, 1)] for x in (-.62, .62)], ("to", (0, -1, -.1)))
    m.turned("metal", [(-.30, .034), (.02, .034), (.024, .038), (.026, .036), (.022, .032), (-.10, .031)], (-.44, .262, z - .060), ASTERN, 18); m.turned("dark", [(-.09, .0005), (-.09, .0315)], (-.44, .262, z - .060), ASTERN, 14, out=False)
    m.tube("red", [(.46, .300, z - .035), (.46, .300, z - .085), (.46, .262, z - .095), (.46, .238, z - .065)], .010, 7); m.soft("amber", (.60, .350, z - .030), (.095, .024, .012), .005, rot(1, -.05), both=True)
    # wing: a true profile between two plates, on two feet
    foil = np.array([(.150, .000), (.140, .012), (.080, .022), (.000, .018), (-.090, .004), (-.140, -.006), (-.142, -.010), (-.080, -.006), (.020, -.004), (.110, -.010)])
    m.sweep("red", foil @ np.array([[np.cos(.16), -np.sin(.16)], [np.sin(.16), np.cos(.16)]]), np.linspace(-.655, .655, 9), lambda x: (-1.735, 1, 1.452)); m.sweep("ink", foil * [.58, .7] @ np.array([[np.cos(.3), -np.sin(.3)], [np.sin(.3), np.cos(.3)]]), np.linspace(-.655, .655, 9), lambda x: (-1.775, 1, 1.322))
    plate = [(.165, .045), (.150, .062), (-.130, .100), (-.160, .088), (-.170, -.105), (-.150, -.130), (.060, -.145), (.085, -.135)]; m.sweep("ink", np.array(plate), [.655, .658, .672, .675], lambda x: (-1.735, 1, 1.375), True)
    for e in (-1, 1):
        m.sweep("steel", [(.060, -.13), (.072, -.13), (-.030, .060), (-.095, .060)], [e * .385, e * .388, e * .402, e * .405], lambda x: (-1.52, 1, 1.395)); m.soft("steel", (e * .395, 1.285, -1.465), (.055, .012, .11), .004, rot(0, -.95))


def flanks(m):
    """Mirrors, handles, skirts, wheel houses and flaps."""
    m.soft("ink", (.925, 1.015, .600), (.185, .110, .085), .034, rot(1, .15), True, 3); m.soft("seal", (.925, 1.015, .562), (.170, .096, .020), .009, rot(1, .15), True); m.box("chrome", (.925, 1.015, .5505), (.152, .080, .003), .001, rot(1, .15), True); m.soft("ink", (.820, .962, .610), (.10, .030, .048), .012, rot(2, .45), True)
    t = np.linspace(0, 2 * np.pi, 25); oval = lambda h, w, x: np.stack([np.full(25, x), .802 + h * np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .7, -.330 + w * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .55], -1)
    m.grid("trim", [oval(.029, .088, .8225), oval(.028, .087, .8260), oval(.025, .084, .8265), oval(.022, .081, .8235)], ("to", (1, 0, 0)), True); m.fan("dark", oval(.022, .081, .8236), (1, 0, 0), True)                        # frame and cup
    k = np.linspace(-1, 1, 13); grip = np.array([[(.8245 + .0155 * (1 - v ** 4) + .0045 * np.cos(q), .804 + .0115 * np.sin(q) * (1 - .25 * v ** 4), -.330 + .078 * v) for q in np.linspace(0, 2 * np.pi, 11)] for v in k]); m.sheet("handle", grip, (grip[:-1, :-1] + grip[1:, 1:]) / 2 - grip.mean(1)[:-1, None], both=True)
    m.turned("chrome", [(0, .009), (.003, .008), (.003, .0005)], (.8235, .768, -.262), rot(1, 0), 16, True)
    skirt = np.array([(.0, -.035), (.030, -.030), (.040, .000), (.030, .032), (.0, .040)]); zs = np.linspace(FRONT - ARCH - .025, REAR + ARCH + .025, 9); g = np.array([[(.800 + a, .232 + b, z) for a, b in skirt] for z in zs]); m.grid("trim", g, ("to", (1, 0, 0)), True)
    for z in (zs[0], zs[-1]):
        m.fan("trim", [(.800 + a, .232 + b, z) for a, b in skirt], (0, 0, np.sign(z - -.03)), True)
    m.box("dark", (0, .262, -.03), (1.60, .05, 1.72), .004); m.box("dark", (0, .30, -1.60), (1.10, .16, .40), .01); m.box("dark", (0, .34, 1.45), (1.00, .24, .60), .01); m.box("dark", (0, .240, 1.74), (1.52, .012, .32), 0)
    for w in (FRONT, REAR):
        a = np.linspace(-.30, np.pi + .30, 25); x0 = lambda q: swell(np.full_like(q, WIDTH), w + ARCH * np.cos(q), 1.0, 0.0, HUB + ARCH * np.maximum(np.sin(q), 0)) + WIDTH
        ring = lambda r, x: np.stack([np.broadcast_to(x, a.shape), HUB + r * np.sin(a), w + r * np.cos(a)], -1)
        m.grid("seal", [ring(ARCH + .004, x0(a) + .001), ring(ARCH + .002, x0(a) + .006), ring(ARCH - .006, x0(a) + .007), ring(ARCH - .012, x0(a) + .002), ring(ARCH - .012, x0(a) - .020)], ("to", (1, 0, 0)), True)          # the folded edge
        m.grid("dark", [ring(ARCH - .010, x0(a) - .015), ring(ARCH - .010, .50)], (0, HUB, w), True); m.parts["dark"][-2:] = [(p, -n, t[:, [0, 2, 1]]) for p, n, t in m.parts["dark"][-2:]]; m.fan("dark", ring(ARCH, .50), (1, 0, 0), True)
        # A flap of soft plastic that bends to the back.
        u, x = np.meshgrid(np.linspace(0, 1, 7), np.linspace(-.5, .5, 4), indexing="ij"); f = np.stack([.795 + x * .245, .375 - .285 * u, w - ARCH + .040 - .055 * u ** 2 - .008 * np.cos(x * 5) * u], -1)
        for e in (1, -1):
            m.sheet("flap", f + [0, 0, e * .0025], (0, 0, e), both=True)
        for k in (-.09, 0, .09):
            m.turned("metal", [(0, .007), (.003, .006), (.004, .0005)], (.795 + k, .350, w - ARCH + .034), ASTERN, 6, True)
    # roof: intake and aerial
    g = np.array([[(x * (.17 - .02 * u), 1.392 + .012 * np.sin(np.pi * u) + (.052 * (1 - u) ** .7 + .004) * (1 - abs(x) ** 5), .10 - .36 * u) for x in np.linspace(-1, 1, 13)] for u in np.linspace(0, 1, 9)]); m.sheet("ink", g, (0, 1, .1)); m.grid("dark", [g[0] * [.93, 1, 1] - [0, .006, .004], g[0] * [.93, 0, 1] + [0, 1.385, -.004]], ("to", (0, 0, 1))); m.soft("trim", (0, 1.392, .09), (.35, .008, .03), .003)
    m.turned("seal", [(0, .018), (.012, .013), (.022, .006), (.024, .0005)], (.30, 1.392, -1.02), rot(2, np.pi / 2), 10); m.tube("seal", [(.30, 1.41, -1.02), (.31, 1.62, -1.16), (.318, 1.80, -1.32)], .0028, 4)


def inside(m):
    """What shows through the panes: floor, dashboard, wheel, two shells with belts and the cage."""
    m.box("dark", (0, .30, -.10), (1.50, .02, 1.68), 0); m.box("cloth", (0, .58, .78), (1.52, .55, .03), 0); m.box("liner", (.752, .62, -.10), (.02, .62, 1.60), 0, both=True); m.box("liner", (.752, .845, -1.25), (.02, .17, .70), 0, both=True); m.box("dark", (0, .56, -.95), (1.42, .50, .02), 0); m.box("dark", (0, .80, -1.46), (1.42, .02, .60), 0)
    m.soft("cloth", (0, .875, .60), (1.44, .11, .34), .045); m.soft("trim", (.34, .945, .52), (.34, .07, .16), .028); m.box("dark", (.34, .943, .438), (.28, .045, .004), 0); m.soft("trim", (-.10, .88, .428), (.26, .11, .02), .008)
    for x in (.26, .34, .42):
        m.turned("white", [(0, .019), (.001, .0005)], (x, .943, .435), ASTERN, 12)
    m.tube("trim", [(.34, .930, .285), (.34, .875, .46)], .020, 7)
    for e in (-1, 1):
        x = e * .34; back = rot(0, .20); m.soft("cloth", (x, .50, -.20), (.44, .14, .48), .05); m.soft("cloth", (x, .78, -.50), (.42, .56, .11), .050, back); m.soft("cloth", (x, 1.10, -.565), (.30, .22, .10), .045, back)
        for s in (-1, 1):
            m.soft("cloth", (x + s * .205, .80, -.43), (.050, .42, .18), .022, back); m.soft("cloth", (x + s * .140, 1.10, -.515), (.040, .18, .14), .018, back)
            if e < 0:                                                    # the driver wears the others
                m.box("red", (x + s * .085, .86, -.418), (.048, .46, .005), 0, back)
    # The cage: main hoop, legs along the windscreen, stays to the back with a cross.
    hoop = [(.68, .32, -.68), (.68, .92, -.68), (.625, 1.10, -.68), (.560, 1.285, -.68), (.49, 1.325, -.68), (-.49, 1.325, -.68), (-.560, 1.285, -.68), (-.625, 1.10, -.68), (-.68, .92, -.68), (-.68, .32, -.68)]; m.tube("cage", hoop, .019, 8)
    for e in (-1, 1):
        m.tube("cage", [(e * .555, 1.290, -.68), (e * .550, 1.305, -.20), (e * .555, 1.290, .09), (e * .66, 1.04, .46), (e * .69, .86, .70)], .018, 8); m.tube("cage", [(e * .52, 1.31, -.68), (e * .52, .82, -1.50)], .018, 8); m.tube("cage", [(e * .52, 1.28, -.70), (-e * .52, .84, -1.47)], .016, 8); m.tube("cage", [(e * .67, .60, -.66), (e * .67, .42, .50)], .016, 7)
    m.tube("cage", [(-.55, 1.295, .07), (.55, 1.295, .07)], .016, 8); m.tube("cage", [(-.66, .98, -.69), (.66, .98, -.69)], .016, 8)
    m.soft("trim", (-.05, 1.276, .128), (.17, .036, .016), .007); m.turned("rim", [(-.095, .17), (-.09, .2), (.09, .2), (.095, .17), (.05, .15), (.05, .0005)], (-.1, .92, -1.36), rot(2, np.pi / 2), 24)                 # the spare wheel
    m.turned("tyre", [(-.095, .205), (-.10, .25), (-.085, .30), (-.06, .315), (.06, .315), (.085, .30), (.10, .25), (.095, .205)], (-.1, .92, -1.36), rot(2, np.pi / 2), 28)


def body():
    m = Skin(True); shell(m); cabin(m); front(m); stern(m); flanks(m); inside(m); return m


def wheel():
    """About its axle, along X; the side with the spokes looks to +X."""
    m = Skin(True); h, R = WIDE / 2, RADIUS; side = [(h - .030, .206), (h - .012, .212), (h - .004, .226), (h, .246), (h - .001, .262), (h - .0045, .264), (h - .004, .282), (h - .012, .297), (h - .026, .3065), (h - .045, .309)]
    m.lathe("tyre", [(-x, r) for x, r in side] + [(x, r) for x, r in side[::-1]], 56)
    for i in range(32):                                                  # two rows of leaning blocks, shoulders between them, and studs
        for e in (-1, 1):
            a = (i + .25 * e) / 32 * 2 * np.pi; r = rot(0, a); m.box("tyre", r @ (e * .026, R - .0105, 0), (.046, .021, .034), .003, r @ rot(1, e * .5)); b = a + .09; q = rot(0, b); m.box("tyre", q @ (e * (h - .029), R - .0125, 0), (.046, .022, .042), .003, q); m.box("tyre", q @ (e * (h - .0055), R - .034, 0), (.011, .034, .034), 0, q @ rot(2, e * .28))
            stud, turn = (r @ (e * .030, R - .001, .004), r) if i % 2 else (q @ (e * (h - .030), R - .002, 0), q); m.turned("metal", [(0, .0042), (.0035, .0036), (.0035, .0005)], stud, turn @ rot(2, np.pi / 2), 5)
    m.lathe("rim", [(h - .012, .212), (h - .010, .207), (h - .016, .203), (h - .034, .199), (h - .050, .186), (-h + .03, .182), (-h + .012, .205)], 44, out=False); m.lathe("rim", [(h - .018, .214), (h - .008, .2125), (h - .006, .2095), (h - .010, .206)], 44)
    m.lathe("metal", [(-.030, .070), (-.030, .142), (-.010, .142), (-.010, .070)], 36); m.fan("metal", [(-.0095, .142 * np.cos(a), .142 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 36, endpoint=False)], (1, 0, 0)); m.fan("dark", [(-h + .02, .19 * np.cos(a), .19 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)], (1, 0, 0)); m.fan("dark", [(-h + .018, .2 * np.cos(a), .2 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)], (-1, 0, 0))
    for i in range(8):                                                   # spokes: flat on top, with sides that go down into the rim
        mid = i / 8 * 2 * np.pi; rs = np.linspace(.040, .200, 8); u = (rs - .04) / .16; x0 = h - .044 + .016 * np.sin(u * np.pi * .75) + .010 * u ** 4; wide = .0200 - .006 * np.sin(u * np.pi) + .010 * u ** 5; g = []
        for c, d in ((-1.25, -.036), (-1.1, -.010), (-.85, -.001), (0, .002), (.85, -.001), (1.1, -.010), (1.25, -.036)):
            a = mid + c * wide / rs; g.append(np.stack([x0 + d, rs * np.cos(a), rs * np.sin(a)], -1))
        g = np.array(g); m.grid("rim", g, g.mean((0, 1)) - [.02, 0, 0])
    m.lathe("rim", [(h - .075, .060), (h - .046, .056), (h - .040, .050), (h - .040, .030)], 28); m.lathe("red", [(h - .042, .031), (h - .024, .029), (h - .018, .022), (h - .016, .0005)], 20)
    for i in range(5):
        q = rot(0, (i + .5) / 5 * 2 * np.pi); m.turned("chrome", [(0, .0085), (.012, .008), (.015, .005), (.015, .0005)], q @ (h - .042, .042, 0), q, 6)
    return m


# ---------------------------------------------------------------- the driver

STEER, LEAN = np.array([.34, .930, .27]), .45                            # middle of the steering wheel, and how far its axis, (0, 0, 1) before, tips down to the front


HELMET, HEAD = np.array([.149, .165, .170]), np.array([0, -.008, .018])   # half the helmet's size, and its middle seen from the joint of the head
TIP, FREE = rot(0, .25), 1.05                                            # the way its opening looks, a little down, and how wide it is, from its middle to its rim
HAIR = .0635                                                             # metres, the longest hair that the file can hold


def limb(m, material, points, radii, sides=12, rows=14):
    """A soft tube along a bent line, thick as `radii` say."""
    p, u = np.asarray(points, float), np.linspace(0, 1, rows); k = np.linspace(0, 1, len(p)); w = (1 - u)[:, None] ** 2 * p[0] + 2 * (u * (1 - u))[:, None] * (2 * p[1] - (p[0] + p[2]) / 2) + u[:, None] ** 2 * p[2]; f = unit(np.gradient(w, axis=0)); x = unit(np.cross(f, (0, 1, .2))); y = np.cross(f, x)
    t = np.linspace(0, 2 * np.pi, sides + 1); r = np.interp(u, k, radii)[:, None, None]; ring = np.cos(t)[None, :, None] * x[:, None] + np.sin(t)[None, :, None] * y[:, None]; m.sheet(material, w[:, None] + ring * r, ring[:-1, :-1] + ring[1:, 1:], n=ring)


def bear():
    """The factory's own polar bear in the seat (rally_bear.py makes the file): its points, and the middle of its helmet."""
    with np.load(BEAR) as f:
        d = {k: f[k] for k in f.files}
    p = d["p"] / 1e4 + [STEER[0], 0, 0]; middle = d["head"][9:] + HEAD + [STEER[0], 0, 0]; hair = d["hair"] / 2e3
    way = (p - middle) / HELMET; deep = np.linalg.norm(way, axis=1); open_ = unit(way) @ TIP @ (0, 0, 1); hair = hair * np.maximum(smooth(1.0, 1.12, deep) * (way[:, 1] < .3), smooth(np.cos(FREE * .80), np.cos(FREE * .40), open_))[:, None]           # no hair under the helmet, short at its edge
    ear = (np.abs(way[:, 0]) > .42) & (way[:, 1] > .25) & (way[:, 2] < .25); tight = (deep > .92) & (way[:, 1] > -.45) & (open_ < np.cos(FREE - .12)) & ~ear; p = np.where(tight[:, None], middle + way * HELMET * (.92 / deep)[:, None], p)       # the helmet presses on its coat
    return {"p": p, "n": unit(d["n"].astype(float)), "t": d["t"].astype(int), "kind": d["kind"], "goes": d["goes"] / 255, "colour": d["colour"] / 255, "hair": hair}, middle


def take(m, b, t, material):
    """Some triangles of the bear as a piece of the model."""
    if not len(t):
        return
    used, back = np.unique(t, return_inverse=True); m.add(material, b["p"][used], back.reshape(-1, 3), b["n"][used]); k = (material, len(m.parts[material]) - 1); m.goes[k] = b["goes"][used]
    if material != "suit":
        m.tints[k], m.hair[k] = b["colour"][used], b["hair"][used]


def farthest(p, t, o, d):
    """How far from `o` along `d` the last of the triangles is met."""
    a, u, v = p[t[:, 0]], p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]; h = np.cross(d, v); det = (u * h).sum(1); safe = np.where(np.abs(det) < 1e-12, 1, det); s = o - a; x = (s * h).sum(1) / safe; q = np.cross(s, u); y = (q @ d) / safe; far = (v * q).sum(1) / safe
    return float(far[(np.abs(det) >= 1e-12) & (x >= -1e-6) & (y >= -1e-6) & (x + y <= 1 + 1e-6) & (far > 0)].max(initial=0))


def driver():
    """What of the bear stays in its place: the race suit, belts over it, and a helmet that leaves the face free and has holes for the ears. Its head and arms are in `steering`."""
    m = Skin(True); x = STEER[0]; b, h = bear(); t = b["t"]; suit = t[b["kind"][t[:, 0]] == 1]; still = b["goes"][suit].max(1) == 0; take(m, b, suit[still], "suit"); solid = t[(b["kind"][t[:, 0]] <= 1) & (b["goes"][t].max(1) < .3) & (b["p"][t][:, :, 1].max(1) < 1.03)]
    for e in (-1, 1):
        limb(m, "suit", [(x + e * .085, .610, -.25), (x + e * .125, .665, .06), (x + e * .125, .44, .42)], (.086, .074, .052), 10, 11)
        # belts: over the shoulder, across the lap; each point lies on the suit, as seen from a line through the chest
        def on(v, a, off=.011):
            o, d = np.array([v, .80, -.34]), np.array([0, np.sin(a), np.cos(a)]); return o + d * (max(farthest(b["p"], solid, o + [w, 0, 0], d) for w in (-.011, 0, .011)) + off)
        turn = np.linspace(-.62, 1.42, 26); mid = x + e * (.030 + .100 * np.linspace(0, 1, 26) ** .8); g = np.array([[on(v + o, a) for v, a in zip(mid, turn)] for o in (-.021, -.0105, 0, .0105, .021)]); m.sheet("seal", g, (g[:-1, :-1] + g[1:, 1:]) / 2 - [x, .80, -.34])
        g = np.array([[on(x + e * (.02 + .17 * u), -.62 + k - .1 * u) for u in np.linspace(0, 1, 7)] for k in (-.10, 0, .10)]); m.sheet("seal", g, (g[:-1, :-1] + g[1:, 1:]) / 2 - [x, .80, -.34])
    at = on(x, -.62, .008); m.turned("metal", [(0, .030), (.010, .029), (.014, .020), (.014, .0005)], at, AHEAD, 12)
    # helmet: a shell with a round opening and a rubber edge, a stripe and a peak
    size, f = HELMET, TIP; put = lambda *v: h + np.array(v, float); rim, t = np.linspace(FREE, np.pi, 20), np.linspace(0, 2 * np.pi, 49)
    d = np.stack([np.sin(rim)[:, None] * np.cos(t), np.sin(rim)[:, None] * np.sin(t), np.repeat(np.cos(rim)[:, None], 49, 1)], -1) @ f.T; n = unit(d / size); way = n[:-1, :-1] + n[1:, 1:]; shape = lambda k: d * size * k + h
    m.sheet("helmet", shape(1), way, n=n); m.sheet("seal", shape(.955)[:8], -way[:7], n=-n[:8]); m.tube("seal", shape(.985)[0], .0065, 6)
    for lo, hi, k in ((-.034, .034, "ink"), (.040, .046, "white"), (-.046, -.040, "white")):
        g = np.array([[put(v, *((size[1:] + .0016) * np.sqrt(1 - (v / size[0]) ** 2) * (np.sin(a), np.cos(a)))) for a in np.linspace(.84, np.pi * 1.10, 22)] for v in np.linspace(lo, hi, 3)]); m.sheet(k, g, (g[:-1, :-1] + g[1:, 1:]) / 2 - h)
    # the peak: a bent plate as thick as a finger is wide at its root, with a round front edge
    arc = np.linspace(-1.0, 1.0, 15); g = []
    for out, up in ((-.004, .012), (.030, .012), (.058, .008), (.065, .002), (.058, -.004), (.030, -.004), (-.004, -.006)):
        g.append([put(*(size * (np.sin(a) * np.cos(.80), np.sin(.80), np.cos(a) * np.cos(.80)) + np.array([.45 * np.sin(a), .10, np.cos(a)]) * out * np.cos(a * 1.15) + [0, up + .006, 0])) for a in arc])
    g = np.array(g); m.sheet("ink", g, (g[:-1, :-1] + g[1:, 1:]) / 2 - g.mean(0)[:-1])
    return m


def steering():
    """The steering wheel, and the bear's head, arms and paws, of which the paws hold it. `goes` says how far each point turns with the wheel; `hair` which way and how long its hair grows."""
    m = Skin(True); lean = rot(0, LEAN); m.ring("cloth", STEER, .165, .015, 2, turn=lean, sides=28, around=6); m.soft("red", STEER + [0, 0, .002], (.060, .060, .016), .006, lean); at = lambda *v: STEER + lean @ np.array(v, float)
    for a in (0, np.pi, -np.pi / 2):
        m.box("steel", at(.085 * np.cos(a), .085 * np.sin(a), .005), (.15, .026, .006), .001, lean @ rot(2, a))
    b, _ = bear(); t = b["t"]; kind = b["kind"][t[:, 0]]; take(m, b, t[(kind == 1) & (b["goes"][t].max(1) > 0)], "suit"); take(m, b, t[kind == 0], "coat"); take(m, b, t[kind == 2], "eye"); take(m, b, t[kind == 3], "nail"); return m


# ---------------------------------------------------------------- file

def whole(v):
    """Whole numbers that are the same under every version of NumPy: halves, which rounding noise would send either way, all go up."""
    return np.floor(v + .5 + 1e-5)


def weld(p, n, c, u, h, t):
    """Points that are the same in all they hold become one."""
    key = np.concatenate([p.astype(np.int64), n.astype(np.int64), c.astype(np.int64), u.astype(np.int64), h.astype(np.int64)], 1); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.ravel()
    order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order)); keep = first[order]; t = rank[back[t]]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
    return p[keep], n[keep], c[keep], u[keep], h[keep], t


def glb(nodes, shade):
    """One buffer, one primitive for each of the few materials, no textures."""
    chunks, views, accessors, meshes, listed, size = [], [], [], [], [], 0; materials = ["paint", "parts", "glass", "lamp", "tail"]; facts = {}
    def put(data, target, kind, component, **more):
        nonlocal size
        raw = data.tobytes(); raw += b"\0" * (-len(raw) % 4); view = {"buffer": 0, "byteOffset": size, "byteLength": len(raw), "target": target}; wide = data.itemsize * (data.shape[1] if data.ndim > 1 else 1)
        if target == 34962:
            view["byteStride"] = wide
        views.append(view); size += len(raw); chunks.append(raw); accessors.append({"bufferView": len(views) - 1, "componentType": component, "count": len(data), "type": kind, **more}); return len(accessors) - 1
    for name, mesh in nodes:
        every = np.concatenate([p for parts in mesh.parts.values() for p, _, _ in parts]); lo = np.round(every.min(0), 4) - .001; span = float(np.round((every.max(0) - lo).max() + .001, 4)); primitives = []; facts[name] = [0, 0]
        for material in materials:
            names = [k for k in mesh.parts if (k if k in OWN else "parts") == material]; P, N, C, U, H, T, base = [], [], [], [], [], [], 0
            for k in names:
                colour, rough, metal = (OWN if k in OWN else PARTS)[k]
                for i, ((p, n, t), o) in enumerate(zip(mesh.parts[k], shade[name][k])):
                    P.append(p); N.append(unit(n)); H.append(mesh.hair.get((k, i), np.zeros(p.shape))); C.append(np.concatenate([mesh.tints[k, i] if (k, i) in mesh.tints else np.broadcast_to(colour, p.shape) if k != "paint" else np.repeat(1 - mesh.seams.get((k, i), np.zeros(len(p)))[:, None], 3, 1), np.clip(o, 0, 1)[:, None]], 1)); U.append(np.stack([np.full(len(p), float(rough)), mesh.goes.get((k, i), np.ones(len(p))) if name == "steering" else np.full(len(p), float(metal))], 1)); T.append(t + base); base += len(p)
            if not P:
                continue
            P, N, C, U, H, T = (np.concatenate(v) for v in (P, N, C, U, H, T)); hq = whole(H / HAIR * 127).astype("i1"); q = whole((P - lo) / span * 65535).astype("<u2"); fine = material in ("paint", "glass"); nq = whole(N * (32767 if fine else 127)).astype("<i2" if fine else "i1"); cq = whole(C * 255).astype("u1"); cq[:, 3] = whole(C[:, 3] * 51) * 5; uq = whole(U * 65535).astype("<u2")
            q, nq, cq, uq, hq, T = weld(q, nq, cq, uq, hq, T); pad = lambda v: np.concatenate([v, np.zeros((len(v), 1), v.dtype)], 1); e = q.astype(float)[T]; T = T[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1]
            a = {"POSITION": put(pad(q), 34962, "VEC3", 5123, normalized=True, min=(q.min(0) / 65535).tolist(), max=(q.max(0) / 65535).tolist()), "NORMAL": put(pad(nq), 34962, "VEC3", 5122 if fine else 5120, normalized=True), "COLOR_0": put(cq, 34962, "VEC4", 5121, normalized=True)}
            if material == "parts":
                a["TEXCOORD_0"] = put(uq, 34962, "VEC2", 5123, normalized=True)
            if name == "steering":
                a["_HAIR"] = put(pad(hq), 34962, "VEC3", 5120, normalized=True)
            facts[name][0] += len(T); facts[name][1] += len(q); primitives.append({"attributes": a, "indices": put(T.astype("<u2" if len(q) < 65536 else "<u4").ravel(), 34963, "SCALAR", 5123 if len(q) < 65536 else 5125), "material": materials.index(material)})
        meshes.append({"name": name, "primitives": primitives}); listed.append({"name": name, "mesh": len(meshes) - 1, "translation": lo.tolist(), "scale": [span] * 3})
    look = lambda name: {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, .35 if name == "glass" else 1], "metallicFactor": OWN[name][2] if name in OWN else 0, "roughnessFactor": OWN[name][1] if name in OWN else .6}, **({"emissiveFactor": [1, .95, .85] if name == "lamp" else [.3, .01, .005]} if name in ("lamp", "tail") else {}), **({"alphaMode": "BLEND"} if name == "glass" else {})}
    doc = {"asset": {"version": "2.0", "generator": "IceCrisis 3D Factory rally_car.py"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0, "scenes": [{"nodes": list(range(len(listed)))}], "nodes": listed, "meshes": meshes, "materials": [look(k) for k in materials], "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": size}]}
    text = json.dumps(doc, separators=(",", ":")).encode(); text += b" " * (-len(text) % 4); binary = b"".join(chunks)
    return struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary, facts


def build():
    nodes = [("body", body()), ("wheel", wheel()), ("driver", driver()), ("steering", steering())]; shade = openness([(name, _solid(mesh)) for name, mesh in nodes[:2]]); shade.update(_seated(nodes[2:]))
    for name, mesh in nodes:
        for k in ("glass",):
            shade[name].setdefault(k, [np.ones(len(p)) for p, _, _ in mesh.parts.get(k, [])])
    data, facts = glb(nodes, shade); every = np.concatenate([p for p, _, _ in sum(nodes[0][1].parts.values(), [])])
    return data, {"id": NAME, "kind": "model", "units": "metres, +Y up, +Z forward, +X its left side, Y = 0 the ground", "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "anchors": {"axleFront": [SIDE, RADIUS, FRONT], "axleRear": [SIDE, RADIUS, REAR], "plate": [0, .655, TAIL - .006], "steering": STEER.tolist()}, "steeringLean": LEAN, "wheel": {"radius": RADIUS, "width": WIDE},
                  "bounds": [every.min(0).round(4).tolist(), every.max(0).round(4).tolist()], "triangles": {k: v[0] for k, v in facts.items()}, "points": {k: v[1] for k, v in facts.items()}, "materials": ["paint", "parts", "glass", "lamp", "tail"], "producer": "3d-factory/producer/rally_car.py", "licence": "Original procedural work of this repository; an unbranded design"}


def _seated(nodes):
    """The shade on what sits in the cabin, between its seats and under its roof."""
    room = Skin(True); inside(room); cabin(room); room = _solid(room); first = {}
    for name, mesh in nodes:
        for k, pieces in mesh.parts.items():
            first[name, k] = len(room.parts.setdefault(k, [])); room.parts[k] = room.parts[k] + pieces
    got = openness([("room", room)])["room"]; return {name: {k: got[k][first[name, k]:first[name, k] + len(pieces)] for k, pieces in mesh.parts.items()} for name, mesh in nodes}


def _solid(mesh):
    """Without the panes, which let light through."""
    m = Mesh(True); m.parts = {k: v for k, v in mesh.parts.items() if k != "glass"}; return m


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--out", required=True, type=Path); out = parser.parse_args().out; out.mkdir(parents=True, exist_ok=True)
    data, manifest = build(); (out / f"{NAME}.glb").write_bytes(data); (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n"); print(json.dumps({k: manifest[k] for k in ("bytes", "sha256", "triangles", "points", "bounds")}))
