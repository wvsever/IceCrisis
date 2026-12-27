"""Young polar bear: distance-field anatomy, baked coat, fur cards, skinned rig and ten clips."""
import numpy as np

import blender_io as bio
import core
from core import capsule, ellipsoid, fbm, mix, noise, smax, smin, smoothstep
from rig import Pose, align, limit, rx, ry, rz, skin_weights, two_bone

SHIFT = np.array([0, 0, -.12])  # keeps the ground origin under the middle of the body


def at(x, y, z):
    return np.array([x, y, z], float) + SHIFT


SHOULDER, ELBOW, WRIST, FBALL, FTOE = (at(.105, .48, .235), at(.128, .325, .160), at(.120, .085, .212),
                                       at(.120, .022, .290), at(.120, .018, .345))
HIP, KNEE, ANKLE, HBALL, HTOE = (at(.100, .50, -.340), at(.128, .305, -.225), at(.120, .092, -.392),
                                 at(.120, .022, -.265), at(.120, .018, -.210))
TOES = (-.040, -.020, 0, .020, .040)
EYE = at(.0425, .7060, .6400)


def field(p):
    q = np.array(p, np.float32)
    q -= SHIFT.astype(np.float32)
    q[..., 0] = np.abs(q[..., 0])
    s = SHIFT
    d = ellipsoid(q, (0, .545, -.33), (.168, .178, .192))
    d = smin(d, ellipsoid(q, (0, .522, -.11), (.180, .184, .250)), .08)
    d = smin(d, ellipsoid(q, (0, .522, .13), (.162, .190, .200)), .08)
    d = smin(d, ellipsoid(q, (0, .610, .17), (.090, .100, .150)), .08)
    d = smin(d, capsule(q, (0, .555, .23), (0, .672, .52), .128, .082, (1.12, 1, 1)), .07)
    # Head: long flat skull, straight muzzle.
    d = smin(d, ellipsoid(q, (0, .704, .565), (.078, .070, .098)), .035)
    d = smin(d, ellipsoid(q, (.042, .672, .580), (.036, .042, .058)), .03)
    d = smin(d, capsule(q, (0, .690, .610), (0, .668, .724), .053, .036, (1.0, 1, 1)), .03)
    d = smin(d, capsule(q, (0, .646, .595), (0, .638, .708), .038, .025, (.92, 1, 1)), .018)
    d = smin(d, ellipsoid(q, (.036, .724, .622), (.017, .012, .024)), .02)
    d = smin(d, ellipsoid(q, (0, .686, .756), (.0205, .0155, .0125)), .007)
    d = smax(d, -ellipsoid(q, (.0110, .6845, .7695), (.0050, .0044, .007)), .003)
    d = smax(d, -ellipsoid(q, (.0475, .7060, .6470), (.010, .009, .013)), .008)
    ear = smax(ellipsoid(q, (.064, .757, .540), (.027, .031, .0145)),
               -ellipsoid(q, (.066, .763, .556), (.017, .021, .0125)), .006)
    d = smin(d, ear, .014)
    # Fore limb.
    def leg(d, a, b, ra, rb, k):
        return smin(d, capsule(q, a - s, b - s, ra, rb), k)
    d = smin(d, ellipsoid(q, (.098, .505, .205), (.062, .135, .098)), .05)
    d = leg(d, SHOULDER, ELBOW, .086, .067, .045)
    d = leg(d, ELBOW, WRIST, .067, .053, .03)
    d = smin(d, ellipsoid(q, (.120, .047, .252), (.054, .045, .072)), .03)
    # Hind limb.
    d = smin(d, ellipsoid(q, (.100, .455, -.305), (.072, .165, .135)), .05)
    d = leg(d, HIP, KNEE, .102, .076, .05)
    d = leg(d, KNEE, ANKLE, .072, .049, .035)
    d = smin(d, capsule(q, (.120, .050, -.392), (.120, .040, -.290), .040, .044, (.95, 1, 1)), .03)
    for ball, y in ((FBALL, .024), (HBALL, .024)):
        for i, o in enumerate(TOES):
            back = abs(o) * .45
            d = smin(d, ellipsoid(q, (.120 + o, y, ball[2] - s[2] + .026 - back), (.0125, .0205, .026)), .007)
    d = smin(d, capsule(q, (0, .610, -.485), (0, .535, -.545), .036, .017), .025)
    d = d - .0035 * fbm(np.asarray(p) * 9, 2, 5) * smoothstep(.1, .3, q[..., 1])
    return smax(d, -q[..., 1], .008)


def skeleton():
    b = {"root": (np.zeros(3), np.array([0, 0, .2]), None),
         "body": (at(0, .54, -.10), at(0, .54, .02), "root"),
         "pelvis": (at(0, .55, -.12), at(0, .56, -.42), "body"),
         "tail": (at(0, .60, -.49), at(0, .53, -.55), "pelvis"),
         "chest": (at(0, .54, .0), at(0, .56, .25), "body"),
         "neck1": (at(0, .565, .25), at(0, .620, .39), "chest"),
         "neck2": (at(0, .620, .39), at(0, .680, .53), "neck1"),
         "head": (at(0, .680, .53), at(0, .675, .75), "neck2"),
         "jaw": (at(0, .660, .595), at(0, .640, .72), "head")}
    for side, m in (("L", 1), ("R", -1)):
        f = np.array([m, 1, 1])
        b["ear." + side] = (at(.055, .735, .540) * f, at(.066, .785, .545) * f, "head")
        b["scapula." + side] = (at(.075, .635, .150) * f, SHOULDER * f, "chest")
        b["upperarm." + side] = (SHOULDER * f, ELBOW * f, "scapula." + side)
        b["forearm." + side] = (ELBOW * f, WRIST * f, "upperarm." + side)
        b["paw." + side] = (WRIST * f, FBALL * f, "forearm." + side)
        b["fingers." + side] = (FBALL * f, FTOE * f, "paw." + side)
        b["thigh." + side] = (HIP * f, KNEE * f, "pelvis")
        b["shin." + side] = (KNEE * f, ANKLE * f, "thigh." + side)
        b["foot." + side] = (ANKLE * f, HBALL * f, "shin." + side)
        b["toes." + side] = (HBALL * f, HTOE * f, "foot." + side)
    return b


RADII = {"body": .17, "pelvis": .17, "tail": .035, "chest": .16, "neck1": .115, "neck2": .095, "head": .070,
         "jaw": .026, "ear": .022, "scapula": .085, "upperarm": .078, "forearm": .056, "paw": .046,
         "fingers": .034, "thigh": .100, "shin": .058, "foot": .046, "toes": .034}


def side_of(name):
    return {"L": 1, "R": -1}.get(name.rpartition(".")[2], 0) if "." in name else 0


# ---------------------------------------------------------------- coat

def flow(p):
    """Hair lay: back along the body, down the limbs, away from the nose on the head."""
    q = p - SHIFT
    head = smoothstep(.45, .58, q[:, 2]) * smoothstep(.55, .62, q[:, 1])
    limb = smoothstep(.42, .28, q[:, 1])
    f = np.zeros_like(q)
    f[:, 2] = -1
    f[:, 1] = -.35 - .25 * smoothstep(.55, .4, q[:, 1])
    f = f * (1 - limb[:, None]) + np.array([0, -1, .12]) * limb[:, None]
    out = q - np.array([0, .675, .78])
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    f = f * (1 - head[:, None]) + out * head[:, None]
    return f / np.linalg.norm(f, axis=1, keepdims=True)


def bare(q):
    """Hairless skin: nose, eyelids, lips and foot pads."""
    a = np.abs(q[:, 0])
    nose = smoothstep(.746, .751, q[:, 2]) * smoothstep(.667, .672, q[:, 1])
    e = EYE - SHIFT
    eye = smoothstep(.0205, .0145, np.sqrt(((a - e[0]) * .9) ** 2 + ((q[:, 1] - e[1]) * 1.25) ** 2 + (q[:, 2] - e[2]) ** 2))
    line = .6575 - .008 * smoothstep(.74, .67, q[:, 2]) + .006 * smoothstep(.69, .66, q[:, 2])
    lip = smoothstep(.0026, .0010, np.abs(q[:, 1] - line)) * smoothstep(.655, .690, q[:, 2])
    return np.clip(np.maximum(np.maximum(nose, eye), lip), 0, 1)


def coat(p, n):
    """Base colour (sRGB), roughness, occlusion and hair relief at surface points."""
    q = p - SHIFT
    f = flow(p)
    f = f - (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    strand = 0
    for i in range(-5, 6):
        strand = strand + noise((p + f * i * .0028) * 430, 3) * (1 - abs(i) / 7)
    strand = strand / 3.1
    clump = 0
    for i in range(-3, 4):
        clump = clump + noise((p + f * i * .010) * 85, 9) * (1 - abs(i) / 5)
    clump = clump / 2.4
    broad = fbm(p * 7, 3, 21)
    color = np.broadcast_to(np.array([.905, .880, .815], np.float32), p.shape).copy()
    warm = np.clip(.30 + .55 * broad + .45 * smoothstep(.45, .15, q[:, 1]) + .25 * smoothstep(-.2, -.45, q[:, 2]), 0, 1)
    color = mix(color, (.845, .785, .665), warm * .75)
    color *= (1 + .085 * strand + .075 * clump)[:, None]
    muzzle = smoothstep(.65, .73, q[:, 2])
    color = mix(color, (.80, .775, .735), muzzle * .5)
    a = np.abs(q[:, 0])
    inner = smoothstep(.024, .010, np.linalg.norm(np.stack([a - .066, q[:, 1] - .760, (q[:, 2] - .556) * 1.2], 1), axis=1)) * (n[:, 2] > .15)
    color = mix(color, (.50, .43, .40), inner * .7)
    skin = bare(q)
    color = mix(color, (.060, .055, .058), skin)
    pad = smoothstep(-.55, -.85, n[:, 1]) * smoothstep(.016, .006, q[:, 1])
    color = mix(color, (.17, .15, .145), pad)
    occ = 1 - .45 * smoothstep(-.1, -1, n[:, 1]) * smoothstep(.12, .4, q[:, 1]) - .10 * np.clip(-clump, 0, 1)
    occ *= 1 - .35 * smoothstep(.075, .03, a) * smoothstep(.46, .36, q[:, 1])
    rough = .78 + .07 * strand - .42 * skin * smoothstep(.70, .73, q[:, 2]) - .15 * skin
    relief = (.00042 * strand + .0011 * clump) * (1 - skin) * (1 - .6 * muzzle)
    return np.clip(color, 0, 1), np.clip(rough, .2, 1), np.clip(occ, 0, 1), relief


def fur_length(q, n):
    face = smoothstep(.46, .60, q[:, 2]) * smoothstep(.56, .62, q[:, 1])
    ear = smoothstep(.060, .035, np.linalg.norm(np.stack([np.abs(q[:, 0]) - .064, q[:, 1] - .762, q[:, 2] - .54], 1), axis=1))
    low = smoothstep(.16, .05, q[:, 1])
    under = smoothstep(.0, -.8, n[:, 1]) * smoothstep(.30, .42, q[:, 1])
    rear_leg = smoothstep(-.2, -.8, n[:, 2]) * smoothstep(.45, .3, q[:, 1])
    length = .034 + .016 * under + .012 * rear_leg + .006 * smoothstep(.1, .4, q[:, 2])
    return length * (1 - .80 * face) * (1 - .75 * ear) * (1 - .55 * low)


def card_texture(size=512, columns=4):
    """Alpha strands: tapered locks of hair, root at the bottom of the image."""
    rng = np.random.default_rng(77)
    color = np.zeros((size, size, 3), np.float32) + np.array([.90, .865, .79])
    alpha = np.zeros((size, size), np.float32)
    cell = size // columns
    y = 1 - (np.arange(size) + .5) / size
    for c in range(columns):
        for _ in range(26):
            root = rng.uniform(.16, .84)
            tip = .5 + (root - .5) * rng.uniform(.35, 1.1) + rng.uniform(-.1, .1)
            length = rng.uniform(.55, .98)
            t = np.clip(y / length, 0, 1)
            center = (root + (tip - root) * t ** 1.6) * cell
            half = np.where(y < length, rng.uniform(3.2, 5.6) * (1 - t ** 1.7) + .25, 0) * cell / 128
            x = np.arange(cell) + .5
            cover = np.clip(half[:, None] - np.abs(x - center[:, None]) + .5, 0, 1)
            shade = rng.uniform(.90, 1.06) * (.86 + .16 * t)
            block = (slice(None), slice(c * cell, (c + 1) * cell))
            color[block] = color[block] * (1 - cover[..., None]) + np.array([.905, .875, .805]) * shade[:, None, None] * cover[..., None]
            alpha[block] = np.maximum(alpha[block], cover)
    return core.to8(np.concatenate([np.clip(color, 0, 1), alpha[..., None]], -1))


def fur_cards(verts, tri, normals, names, weights, count):
    """Two-segment locks rooted in the skin; they inherit its normals and weights."""
    rng = np.random.default_rng(1207)
    p = verts[tri]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    mid = p.mean(1)
    n = normals[tri].mean(1)
    keep = area * (1 - bare(mid - SHIFT)) * (fur_length(mid - SHIFT, n) > .0125) * ((mid[:, 1] > .035) | (n[:, 1] > .2))
    face = rng.choice(len(tri), count, p=keep / keep.sum())
    r = rng.random((count, 2))
    r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    bary = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
    root = (p[face] * bary[..., None]).sum(1)
    n = (normals[tri[face]] * bary[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    w = (weights[tri[face]] * bary[..., None]).sum(1)
    f = flow(root) + rng.normal(0, .16, (count, 3))
    f -= (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    side = np.cross(n, f)
    length = fur_length(root - SHIFT, n) * rng.uniform(.75, 1.2, count)
    width = np.minimum(.017, length * .55) * rng.uniform(.8, 1.2, count)
    rows = []
    for lift, along, scale in ((-.06, 0, 1), (.13, .5, 1.0), (.16, 1, .75)):
        center = root + n * (lift * length)[:, None] + f * (along * length)[:, None]
        for sgn in (-.5, .5):
            rows.append(center + side * (sgn * scale * width)[:, None])
    v = np.stack(rows, 1).reshape(-1, 3)
    base = np.arange(count)[:, None] * 6
    tris = np.concatenate([base + np.array(t) for t in ((0, 3, 1), (0, 2, 3), (2, 5, 3), (2, 4, 5))], 1).reshape(-1, 3)
    column = rng.integers(0, 4, count)
    u0, u1 = (column + .02) / 4, (column + .98) / 4
    corner = np.stack([np.stack([u, np.full(count, h)], 1) for h in (.01, .5, .99) for u in (u0, u1)], 1).reshape(-1, 2)
    # Shade a lock like the skin beneath it so cards never read as separate planes.
    normal = np.repeat(n + f * .10, 6, 0)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    return v, tris, corner[tris.ravel()], normal, np.repeat(limit(w), 6, 0)


def sphere(center, radius, rings=10, segments=16):
    v, uv = [], []
    for i in range(rings + 1):
        for j in range(segments + 1):
            a, b = np.pi * i / rings, 2 * np.pi * j / segments
            v.append([np.sin(a) * np.cos(b), np.cos(a), np.sin(a) * np.sin(b)])
            uv.append([j / segments, 1 - i / rings])
    v, uv, w = np.array(v), np.array(uv), segments + 1
    t = [x for i in range(rings) for j in range(segments)
         for x in ((i * w + j, i * w + j + 1, (i + 1) * w + j), (i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j))]
    t = bio.drop_flat(np.array(t), v)
    return center + v * radius, t, uv[t.ravel()], v


def claw(base, tip, radius, segments=6):
    axis = (tip - base) / np.linalg.norm(tip - base)
    x = np.array([1., 0, 0])
    y = np.cross(axis, x)
    ring = [np.cos(a) * x + np.sin(a) * y for a in np.linspace(0, 2 * np.pi, segments, endpoint=False)]
    mid = (base + tip) / 2 + np.array([0, .003, 0])
    v = np.array([base + r * radius for r in ring] + [mid + r * radius * .7 for r in ring] + [tip])
    n = np.array(ring + ring + [axis])
    t = []
    for i in range(segments):
        j = (i + 1) % segments
        t += [(i, j, segments + i), (j, segments + j, segments + i), (segments + i, segments + j, 2 * segments)]
    t = np.array(t)
    return v, t, np.stack([n[t.ravel(), 0] * .5 + .5, n[t.ravel(), 1] * .5 + .5], 1), n


# ---------------------------------------------------------------- motion

NEUTRAL = dict(y=0, z=0, pitch=0, roll=0, yaw=0, pelvis=0, chest=0, neck=0, head=0, turn=0, jaw=0, ear=0, tail=0,
               FL=(0, 0, 0), FR=(0, 0, 0), HL=(0, 0, 0), HR=(0, 0, 0))  # paws: forward, up, heel lift


def solve(bones, s):
    """Body parameters to a full pose; paw balls are placed, joints follow."""
    s = {**NEUTRAL, **s}
    p = Pose(bones)
    p.set("root")
    p.set("body", ry(s["yaw"]) @ rz(s["roll"]) @ rx(s["pitch"]), offset=np.array([0, s["y"], s["z"]]))
    p.set("pelvis", local=rx(s["pelvis"]))
    p.set("tail", local=rx(s["tail"]))
    p.set("chest", local=rx(s["chest"]))
    p.set("neck1", local=ry(s["turn"] * .4) @ rx(s["neck"] * .5))
    p.set("neck2", local=ry(s["turn"] * .3) @ rx(s["neck"] * .5))
    p.set("head", local=ry(s["turn"] * .3) @ rx(s["head"]))
    p.set("jaw", local=rx(s["jaw"]))
    for side, m in (("L", 1), ("R", -1)):
        p.set("ear." + side, local=rx(s["ear"]))
        for front, key in ((True, "F" + side), (False, "H" + side)):
            fwd, up, heel = s[key]
            upper, lower, paw, tip = [n + "." + side for n in
                                      (("upperarm", "forearm", "paw", "fingers") if front else ("thigh", "shin", "foot", "toes"))]
            ball = bones[tip][0] + np.array([0, up, fwd])
            rot = rx(heel)
            end = ball + rot @ (bones[paw][0] - bones[tip][0])
            if front:
                swing = np.clip(-fwd * 1.1, -.42, .42)
                p.set("scapula." + side, local=rx(swing))
            p.set(upper)
            a, b = bones[upper][0], bones[lower][0]
            c = bones[paw][0]
            parent = p.rot[bones[upper][2]]
            pole = parent @ np.array([m * (.22 if front else .12), 0, -1 if front else 1])
            mid, end = two_bone(p.pos[upper], end, np.linalg.norm(b - a), np.linalg.norm(c - b), pole)
            p.set(upper, rot=align(parent @ (b - a), mid - p.pos[upper]) @ parent)
            p.set(lower, rot=align(p.rot[upper] @ (c - b), end - mid) @ p.rot[upper])
            p.set(paw, rot=rot)
            # Toes stay flat while the heel peels off, then curl with the lifted paw.
            free = smoothstep(.004, .03, up)
            p.set(tip, rot=rx(heel * float(free) + .25 * float(free)))
    return p.finish()


def step(phase, duty, stride, lift, peel=.55):
    """One paw through stance (constant ground speed) and swing."""
    phase %= 1
    if phase < duty:
        u = phase / duty
        return (stride * (.5 - u), 0.0, peel * float(smoothstep(.72, 1, u)))
    u = (phase - duty) / (1 - duty)
    travel = float(smoothstep(0, 1, u)) * .75 + u * .25
    return (stride * (-.5 + travel), lift * np.sin(np.pi * u) ** 1.1,
            peel * (1 - u) ** .8 + .75 * np.sin(np.pi * min(u * 1.25, 1)) - .10 * np.sin(np.pi * u))


def spline(keys):
    """Catmull-Rom through sparse (time, pose) keys."""
    times = [k[0] for k in keys]
    poses = [{**NEUTRAL, **k[1]} for k in keys]
    flat = np.array([np.concatenate([np.atleast_1d(np.asarray(v, float)) for v in p.values()]) for p in poses])

    def sample(t):
        i = int(np.clip(np.searchsorted(times, t, "right") - 1, 0, len(times) - 2))
        h = times[i + 1] - times[i]
        u = (t - times[i]) / h
        def slope(j):
            if j in (0, len(times) - 1):
                return np.zeros(flat.shape[1])
            return (flat[j + 1] - flat[j - 1]) / (times[j + 1] - times[j - 1])
        a, b, ma, mb = flat[i], flat[i + 1], slope(i) * h, slope(i + 1) * h
        x = (2 * u**3 - 3 * u**2 + 1) * a + (u**3 - 2 * u**2 + u) * ma + (3 * u**2 - 2 * u**3) * b + (u**3 - u**2) * mb
        # A channel that does not change between keys must not drift: planted paws stay planted.
        x = np.where(a == b, a, x)
        out = dict(zip(list(NEUTRAL)[:13], x[:13]))
        for k, name in enumerate(("FL", "FR", "HL", "HR")):
            fwd, up, heel = x[13 + 3 * k:16 + 3 * k]
            out[name] = (fwd, max(up, 0), heel)
        return out
    return sample


def paws(fore, hind, split=0.0):
    f, u, h = fore
    return dict(FL=(f + split, u, h), FR=(f - split, u, h), HL=(hind[0] - split * .7, *hind[1:]), HR=(hind[0] + split * .7, *hind[1:]))


CROUCH = dict(y=-.135, z=-.035, pitch=.045, pelvis=-.10, chest=.07, neck=.42, head=-.42, ear=-.35, tail=.1)
AIR = dict(y=.035, z=.02, pitch=-.10, pelvis=.16, chest=-.10, neck=.10, head=.02, ear=-.45, tail=-.5,
           **paws((.215, .150, .55), (-.215, .140, 1.35), .018))


def clips(bones):
    tau = 2 * np.pi

    def run(frames, fn, loop=False):
        """Looping clips repeat their first pose on the last frame."""
        return [solve(bones, fn(i / (frames - 1))) for i in range(frames)]

    def idle(t):
        breath = np.sin(tau * 2 * t)
        return dict(y=-.012 + .003 * breath, z=.006 * np.sin(tau * t), roll=.012 * np.sin(tau * t), chest=.008 * breath,
                    neck=.10 + .05 * np.sin(tau * t + .6), head=-.08 + .04 * np.sin(tau * t), turn=.20 * np.sin(tau * t),
                    ear=.10 * max(0, np.sin(tau * 2 * t)) ** 6, tail=.05 * np.sin(tau * t))

    def walk(t):
        limbs = {k: step(t + o, .64, .27, .055) for k, o in (("HL", 0), ("FL", .75), ("HR", .5), ("FR", .25))}
        return dict(y=-.034 + .008 * np.cos(tau * 2 * t), roll=.030 * np.sin(tau * t + .3), yaw=.035 * np.sin(tau * t + 1.2),
                    pitch=.012 * np.sin(tau * 2 * t), pelvis=.02 * np.sin(tau * 2 * t + 1), neck=.24 + .045 * np.sin(tau * 2 * t),
                    head=-.18 - .03 * np.sin(tau * 2 * t), turn=-.05 * np.sin(tau * t + 1.2), tail=.06 * np.sin(tau * t), **limbs)

    def gallop(t):
        limbs = {k: step(t + o, .34, .34, .105, .8) for k, o in (("HL", .0), ("HR", .90), ("FL", .48), ("FR", .38))}
        gather = np.sin(tau * t - .5)
        return dict(y=-.040 + .030 * np.sin(tau * t + 2.4), z=.012 * gather, pitch=.085 * np.sin(tau * t + 1.1),
                    pelvis=-.15 * gather, chest=.11 * gather, neck=.30 - .13 * np.sin(tau * t + 1.1),
                    head=-.20 + .06 * np.sin(tau * t + 1.1), ear=-.35, tail=-.2 + .15 * gather, **limbs)

    crouch = spline([(0, dict(y=-.012, neck=.10, head=-.08)), (.7, {**CROUCH, "y": -.142}), (1, CROUCH)])
    launch = spline([
        (0, CROUCH),
        (.3, dict(y=-.07, z=.055, pitch=-.17, pelvis=.03, chest=-.05, neck=.24, head=-.20, ear=-.4, tail=-.1,
                  **paws((.06, .05, .55), (0, 0, .35)))),
        (.6, dict(y=.040, z=.115, pitch=-.24, pelvis=.13, chest=-.10, neck=.12, head=-.06, ear=-.45, tail=-.4,
                  **paws((.17, .16, .75), (0, 0, .95), .008))),
        (1, AIR)])

    def airborne(t):
        s = dict(AIR)
        w = np.sin(tau * t)
        s.update(pitch=-.10 + .02 * w, neck=.10 + .03 * w, tail=-.5 + .08 * np.sin(tau * 2 * t))
        s["FL"], s["FR"] = (.233 + .012 * w, .150 + .010 * w, .55), (.197 - .012 * w, .150 - .010 * w, .55)
        return s

    catch = spline([
        (0, AIR),
        (.28, {**AIR, "neck": .02, "head": -.22, "jaw": .42, "chest": -.14, **paws((.20, .24, .35), (-.20, .15, 1.35), .018)}),
        (.5, {**AIR, "z": .04, "neck": .12, "head": .02, "jaw": .10, "chest": -.05, **paws((.26, .27, .75), (-.22, .15, 1.35), .010)}),
        (.72, {**AIR, "neck": .20, "head": .10, "jaw": .05, **paws((.20, .20, .85), (-.20, .14, 1.30), .014)}),
        (1, AIR)])
    land = spline([
        (0, AIR),
        (.20, dict(y=-.035, z=-.01, pitch=.16, pelvis=.04, chest=-.02, neck=-.02, head=-.14, ear=-.4, tail=-.4,
                   **paws((.09, 0, 0), (-.05, .15, 1.0), .015))),
        (.42, dict(y=-.150, z=.012, pitch=.13, pelvis=-.14, chest=.09, neck=.08, head=-.22, ear=-.3, tail=0,
                   **paws((.09, 0, 0), (.03, .010, .25), .015))),
        (.58, dict(y=-.130, z=.015, pitch=.03, pelvis=-.10, chest=.07, neck=.28, head=-.28, ear=-.2, tail=.1,
                   **paws((.09, 0, 0), (.03, 0, 0), .015))),
        (.80, dict(y=-.035, z=.01, neck=.18, head=-.14, FL=(.04, .022, .3), FR=(.075, 0, 0), HL=(.0195, 0, 0), HR=(.0, .012, .2))),
        (1, dict(y=-.012, neck=.10, head=-.08))])

    def swim(t):
        def paddle(o, reach, depth, base):
            a = tau * (t + o)
            return (base + reach * np.cos(a), depth + .085 * max(np.sin(a), -.75), .55 - .75 * np.sin(a + .5))
        return dict(y=.02 + .010 * np.sin(tau * 2 * t), pitch=-.10, roll=.045 * np.sin(tau * t), pelvis=.10, chest=-.03,
                    neck=-.16 + .03 * np.sin(tau * 2 * t), head=.22, ear=-.2, tail=-.3, yaw=.03 * np.sin(tau * t),
                    FL=paddle(0, .15, .15, .07), FR=paddle(.5, .15, .15, .07),
                    HL=paddle(.55, .075, .11, -.12), HR=paddle(.05, .075, .11, -.12))

    climb = spline([
        (0, dict(y=.02, pitch=-.10, neck=-.16, head=.22, pelvis=.10, chest=-.03, tail=-.3,
                 FL=(.10, .20, .3), FR=(.02, .12, .5), HL=(-.12, .06, .9), HR=(-.10, .10, .9))),
        (.18, dict(y=.06, z=.01, pitch=-.40, neck=.0, head=.16, pelvis=.12, tail=-.3,
                   FL=(.16, .42, .1), FR=(.10, .33, .4), HL=(-.10, .05, .9), HR=(-.08, .08, .9))),
        (.34, dict(y=.09, z=.03, pitch=-.45, neck=.16, head=.08, pelvis=.06, tail=-.2,
                   FL=(.15, .34, 0), FR=(.16, .34, 0), HL=(-.06, .09, .8), HR=(-.09, .05, .9))),
        (.55, dict(y=.10, z=.05, pitch=-.33, neck=.28, head=-.06, pelvis=-.14, chest=.08, tail=0,
                   FL=(.13, .22, 0), FR=(.13, .22, 0), HL=(.08, .17, .45), HR=(-.05, .05, .8))),
        (.75, dict(y=-.04, z=.04, pitch=-.13, neck=.30, head=-.12, pelvis=-.12, chest=.07,
                   FL=(.09, .05, 0), FR=(.09, .05, 0), HL=(.06, .06, .15), HR=(.05, .07, .4))),
        (.88, dict(y=-.055, z=.015, pitch=.0, neck=.24, head=-.16, pelvis=-.04, FL=(.05, .012, .1), FR=(.04, 0, 0),
                   HL=(.03, 0, 0), HR=(.02, .015, .15))),
        (1, dict(y=-.012, neck=.10, head=-.08))])
    return {"idle": run(97, idle), "walk": run(27, walk), "run": run(14, gallop), "crouch": run(15, crouch),
            "launch": run(10, launch), "airborne": run(25, airborne), "catch": run(15, catch), "land": run(21, land),
            "swim": run(33, swim), "climb": run(41, climb)}


def contacts():
    """Only clips whose paws are truly planted in world space may declare contact."""
    names = ["fingers.L", "fingers.R", "toes.L", "toes.R"]
    whole = lambda frames, start=0: [[round(start / bio.FPS, 6), round((frames - 1) / bio.FPS, 6)]]
    return {"idle": [{"joint": n, "intervals": whole(97)} for n in names],
            "crouch": [{"joint": n, "intervals": whole(15)} for n in names]}


def build(texture=2048, cards=9400, step_size=.0085, body_triangles=40500):
    bio.reset()
    verts, quads = core.surface_nets(field, (-.27, -.03, -.72), (.27, .84, .72), step_size)
    verts, quads = core.largest_component(verts, quads)
    verts, tri = bio.decimate(verts, bio.triangles(quads, verts), body_triangles)

    def normal_of(v):
        n = core.gradient(field, v.astype(np.float32), .002).astype(np.float64)
        return n / np.linalg.norm(n, axis=1, keepdims=True)
    verts, tri, uv, normals = bio.surface(verts.astype(np.float64), tri, normal_of)
    bones = skeleton()
    radii = {n: RADII[n.partition(".")[0]] for n in bones if n != "root"}
    names, weights = skin_weights(verts, tri, bones, radii, side_of, 8)
    pos, nrm, mask = bio.bake(verts, tri, uv, normals, texture)
    color, rough, occ, relief = coat(pos[mask].astype(np.float64), nrm[mask].astype(np.float64))
    height = np.zeros(mask.shape, np.float32)
    height[mask] = relief
    normal = core.normal_from_height(height, mask, pos, .8)
    maps = np.zeros((*mask.shape, 6), np.float32)
    maps[mask] = np.concatenate([color, occ[:, None], rough[:, None], np.zeros((len(occ), 1))], 1)
    maps = core.dilate(maps, mask)
    skin = bio.material("bear-coat", core.to8(maps[..., :3]), core.to8(maps[..., 3:]), core.encode_normal(normal))
    body = bio.mesh_object("Bear body", verts, tri, uv, normals)
    body.data.materials.append(skin)

    cv, ct, cuv, cn, cw = fur_cards(verts, tri, normals, names, weights, cards)
    fur = bio.mesh_object("Bear fur cards", cv, ct, cuv, cn)
    fur.data.materials.append(bio.material("bear-fur", card_texture(), roughness=.85, cutout=True, two_sided=True))

    v, t, u, n, w = [], [], [], [], []
    def add(part, bone):
        pv, pt, pu, pn = part
        t.append(pt + sum(len(x) for x in v))
        v.append(pv), u.append(pu), n.append(pn)
        row = np.zeros((len(pv), len(names)))
        row[:, names.index(bone)] = 1
        w.append(row)
    for m in (1, -1):
        add(sphere(EYE * [m, 1, 1], .0125), "head")
    eyes = sum(len(x) for x in t)
    for side, m in (("L", 1), ("R", -1)):
        for ball, bone in ((FBALL, "fingers."), (HBALL, "toes.")):
            for o in TOES:
                base = np.array([m * (.120 + o), .026, ball[2] + .046 - abs(o) * .45])
                add(claw(base, base + [0, -.019, .021], .0052), bone + side)
    detail = bio.mesh_object("Bear eyes and claws", np.concatenate(v), np.concatenate(t), np.concatenate(u), np.concatenate(n),
                             np.arange(sum(len(x) for x in t)) >= eyes)
    detail.data.materials.append(bio.material("bear-eye", (.012, .008, .006), roughness=.08))
    detail.data.materials.append(bio.material("bear-claw", (.030, .026, .024), roughness=.38))

    rig = bio.armature("Bear rig", bones)
    bio.bind(body, rig, names, weights)
    bio.bind(fur, rig, names, cw)
    bio.bind(detail, rig, names, np.concatenate(w))
    bio.animate(rig, clips(bones), contacts())
    lo, hi = verts.min(0), verts.max(0)
    return {"origin": "ground-center",
            "collision": {"type": "capsule", "center": [0, .43, .02], "size": [.36, .62, 1.10]},
            "dimensions": (hi - lo).round(4).tolist()}
