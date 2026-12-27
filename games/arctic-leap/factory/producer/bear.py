"""Young polar bear: distance-field anatomy, baked coat, fur cards, skinned rig and ten clips."""
import numpy as np

import blender_io as bio
import core
from core import capsule, ellipsoid, fbm, mix, noise, smax, smin, smoothstep
from rig import Pose, align, limit, rx, ry, rz, skin_weights, two_bone

SHIFT = np.array([0, 0, -.10])  # keeps the ground origin under the middle of the body


def at(x, y, z):
    return np.array([x, y, z], float) + SHIFT


SHOULDER, ELBOW, WRIST, FBALL, FTOE = (at(.103, .455, .175), at(.128, .295, .105), at(.118, .088, .150),
                                       at(.118, .026, .228), at(.118, .020, .290))
HIP, KNEE, ANKLE, HBALL, HTOE = (at(.098, .450, -.255), at(.128, .282, -.155), at(.118, .092, -.305),
                                 at(.118, .026, -.185), at(.118, .020, -.123))
TOES = (-.048, -.025, 0, .025, .048)
EYE, EYE_R = at(.0590, .6975, .4995), .0152


def mouth(z):
    """Height of the lip line: level under the nose, lifting a little at the corners."""
    return .6235 - .003 * smoothstep(.595, .555, z) + .008 * smoothstep(.540, .495, z)


def field(p):
    q = np.array(p, np.float32)
    q -= SHIFT.astype(np.float32)
    q[..., 0] = np.abs(q[..., 0])
    s = SHIFT
    d = ellipsoid(q, (0, .470, -.215), (.164, .165, .172))
    d = smin(d, ellipsoid(q, (0, .465, -.035), (.180, .186, .215)), .08)
    d = smin(d, ellipsoid(q, (0, .490, .125), (.160, .182, .165)), .08)
    d = smin(d, ellipsoid(q, (0, .570, .135), (.090, .090, .130)), .08)
    d = smin(d, capsule(q, (0, .530, .170), (0, .635, .335), .138, .112, (1.06, 1, 1)), .07)
    # Head: round cranium, full cheeks, short muzzle with a clear stop.
    d = smin(d, ellipsoid(q, (0, .687, .405), (.126, .106, .116)), .05)
    d = smin(d, ellipsoid(q, (.064, .643, .435), (.060, .057, .064)), .035)
    d = smin(d, capsule(q, (0, .652, .470), (0, .646, .562), .064, .045, (.98, 1.04, 1)), .030)
    d = smin(d, capsule(q, (0, .613, .465), (0, .611, .548), .045, .032, (.95, 1, 1)), .018)
    d = smin(d, ellipsoid(q, (.048, .714, .484), (.026, .013, .026)), .022)
    d = smin(d, ellipsoid(q, (0, .667, .599), (.0235, .0165, .0140)), .008)
    d = smax(d, -ellipsoid(q, (.0125, .6650, .6135), (.0055, .0046, .008)), .003)
    ear = smax(ellipsoid(q, (.088, .773, .390), (.036, .037, .0195)),
               -ellipsoid(q, (.091, .780, .410), (.022, .025, .0150)), .008)
    d = smin(d, ear, .018)
    # Fore limb.
    def leg(d, a, b, ra, rb, k):
        return smin(d, capsule(q, a - s, b - s, ra, rb), k)
    d = smin(d, ellipsoid(q, (.095, .470, .165), (.066, .125, .095)), .05)
    d = leg(d, SHOULDER, ELBOW, .088, .072, .045)
    d = leg(d, ELBOW, WRIST, .072, .062, .03)
    d = smin(d, ellipsoid(q, (.118, .048, .198), (.066, .047, .078)), .03)
    # Hind limb.
    d = smin(d, ellipsoid(q, (.095, .420, -.220), (.074, .140, .120)), .05)
    d = leg(d, HIP, KNEE, .098, .080, .05)
    d = leg(d, KNEE, ANKLE, .078, .057, .035)
    d = smin(d, capsule(q, (.118, .052, -.302), (.118, .044, -.205), .046, .050, (.85, 1, 1)), .03)
    for ball in (FBALL, HBALL):
        for o in TOES:
            back = abs(o) * .40
            d = smin(d, ellipsoid(q, (.118 + o, .025, ball[2] - s[2] + .030 - back), (.0150, .0220, .030)), .009)
    d = smin(d, capsule(q, (0, .530, -.355), (0, .475, -.395), .036, .022), .03)
    d = d - .0035 * fbm(np.asarray(p) * 9, 2, 5) * smoothstep(.1, .3, q[..., 1])
    return smax(d, -q[..., 1], .008)


def skeleton():
    b = {"root": (np.zeros(3), np.array([0, 0, .2]), None),
         "body": (at(0, .49, -.07), at(0, .49, .05), "root"),
         "pelvis": (at(0, .50, -.08), at(0, .50, -.30), "body"),
         "tail": (at(0, .525, -.355), at(0, .475, -.40), "pelvis"),
         "chest": (at(0, .49, .02), at(0, .51, .20), "body"),
         "neck1": (at(0, .530, .20), at(0, .585, .275), "chest"),
         "neck2": (at(0, .585, .275), at(0, .645, .355), "neck1"),
         "head": (at(0, .645, .355), at(0, .650, .59), "neck2"),
         "jaw": (at(0, .630, .445), at(0, .608, .555), "head")}
    for side, m in (("L", 1), ("R", -1)):
        f = np.array([m, 1, 1])
        b["ear." + side] = (at(.074, .740, .390) * f, at(.086, .800, .393) * f, "head")
        b["scapula." + side] = (at(.075, .580, .130) * f, SHOULDER * f, "chest")
        b["upperarm." + side] = (SHOULDER * f, ELBOW * f, "scapula." + side)
        b["forearm." + side] = (ELBOW * f, WRIST * f, "upperarm." + side)
        b["paw." + side] = (WRIST * f, FBALL * f, "forearm." + side)
        b["fingers." + side] = (FBALL * f, FTOE * f, "paw." + side)
        b["thigh." + side] = (HIP * f, KNEE * f, "pelvis")
        b["shin." + side] = (KNEE * f, ANKLE * f, "thigh." + side)
        b["foot." + side] = (ANKLE * f, HBALL * f, "shin." + side)
        b["toes." + side] = (HBALL * f, HTOE * f, "foot." + side)
    return b


RADII = {"body": .16, "pelvis": .16, "tail": .035, "chest": .155, "neck1": .115, "neck2": .110, "head": .100,
         "jaw": .026, "ear": .024, "scapula": .085, "upperarm": .080, "forearm": .062, "paw": .054,
         "fingers": .040, "thigh": .095, "shin": .064, "foot": .054, "toes": .040}


def side_of(name):
    return {"L": 1, "R": -1}.get(name.rpartition(".")[2], 0) if "." in name else 0


# ---------------------------------------------------------------- coat

def flow(p):
    """Hair lay: back along the body, down the limbs, away from the nose on the head."""
    q = p - SHIFT
    head = smoothstep(.27, .39, q[:, 2]) * smoothstep(.49, .59, q[:, 1])
    limb = smoothstep(.40, .26, q[:, 1])
    f = np.zeros_like(q)
    f[:, 2] = -1
    f[:, 1] = -.35 - .35 * smoothstep(.52, .36, q[:, 1])
    f = f * (1 - limb[:, None]) + np.array([0, -1, -.12]) * limb[:, None]
    out = q - np.array([0, .655, .645])
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    f = f * (1 - head[:, None]) + out * head[:, None]
    # Broad wandering keeps the coat from falling into rows.
    wander = np.stack([fbm(p * 11, 2, seed) for seed in (31, 32, 33)], 1)
    f = f + wander * (.55 - .40 * head[:, None])
    return f / np.linalg.norm(f, axis=1, keepdims=True)


def bare(q):
    """Hairless skin: nose, eyelids, lips and foot pads."""
    a = np.abs(q[:, 0])
    nose = smoothstep(.592, .597, q[:, 2]) * smoothstep(.6520, .6560, q[:, 1])
    e = EYE - SHIFT
    eye = smoothstep(.0180, .0150, np.linalg.norm((np.stack([a, q[:, 1], q[:, 2]], 1) - e) * [.9, 1.1, 1], axis=1))
    lip = smoothstep(.0030, .0008, np.abs(q[:, 1] - mouth(q[:, 2]))) * smoothstep(.488, .535, q[:, 2])
    philtrum = .7 * smoothstep(.0026, .0004, a) * smoothstep(.57, .58, q[:, 2]) * (q[:, 1] > .623) * (q[:, 1] < .658)
    return np.clip(np.max([nose, eye, lip, philtrum], 0), 0, 1)


def coat(p, n):
    """Base colour (sRGB), roughness, occlusion and hair relief at surface points."""
    q = p - SHIFT
    f = flow(p)
    f = f - (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    strand = 0
    for i in range(-5, 6):
        strand = strand + noise((p + f * i * .0042) * 260, 3) * (1 - abs(i) / 7)
    strand = strand / 3.1
    clump = 0
    for i in range(-3, 4):
        clump = clump + noise((p + f * i * .012) * 60, 9) * (1 - abs(i) / 5)
    clump = clump / 2.4
    broad = fbm(p * 7, 3, 21)
    color = np.broadcast_to(np.array([.920, .900, .850], np.float32), p.shape).copy()
    warm = np.clip(.22 + .45 * broad + .40 * smoothstep(.40, .12, q[:, 1]) + .20 * smoothstep(-.15, -.40, q[:, 2]), 0, 1)
    color = mix(color, (.870, .815, .705), warm * .75)
    color *= (1 + .060 * strand + .075 * clump)[:, None]
    muzzle = smoothstep(.49, .56, q[:, 2])
    color = mix(color, (.845, .820, .780), muzzle * .5)
    a = np.abs(q[:, 0])
    inner = smoothstep(.028, .012, np.linalg.norm(np.stack([a - .091, q[:, 1] - .779, (q[:, 2] - .403) * 1.2], 1), axis=1)) * (n[:, 2] > .15)
    color = mix(color, (.56, .47, .43), inner * .7)
    skin = bare(q)
    color = mix(color, (.060, .055, .058), skin)
    pad = smoothstep(-.55, -.85, n[:, 1]) * smoothstep(.016, .006, q[:, 1])
    color = mix(color, (.17, .15, .145), pad)
    occ = 1 - .45 * smoothstep(-.1, -1, n[:, 1]) * smoothstep(.12, .4, q[:, 1]) - .10 * np.clip(-clump, 0, 1)
    occ *= 1 - .35 * smoothstep(.075, .03, a) * smoothstep(.40, .30, q[:, 1])
    rough = .78 + .07 * strand - .42 * skin * smoothstep(.55, .58, q[:, 2]) - .15 * skin
    relief = (.00060 * strand + .0014 * clump) * (1 - skin) * (1 - .4 * muzzle)
    return np.clip(color, 0, 1), np.clip(rough, .2, 1), np.clip(occ, 0, 1), relief


def fur_length(q, n):
    a = np.abs(q[:, 0])
    face = smoothstep(.32, .48, q[:, 2]) * smoothstep(.53, .60, q[:, 1])
    muzzle = smoothstep(.47, .54, q[:, 2])
    ear = smoothstep(.065, .040, np.linalg.norm(np.stack([a - .084, q[:, 1] - .774, q[:, 2] - .390], 1), axis=1))
    low = smoothstep(.16, .05, q[:, 1])
    under = smoothstep(.0, -.8, n[:, 1]) * smoothstep(.25, .36, q[:, 1])
    rear_leg = smoothstep(-.2, -.8, n[:, 2]) * smoothstep(.40, .25, q[:, 1])
    length = .048 + .012 * under + .010 * rear_leg
    return length * (1 - .58 * face) * (1 - .75 * muzzle) * (1 - .55 * ear) * (1 - .50 * low)


def card_texture(size=512, columns=4):
    """Alpha strands: tapered locks of hair, root at the bottom of the image."""
    rng = np.random.default_rng(77)
    color = np.zeros((size, size, 3), np.float32) + np.array([.90, .87, .81])
    alpha = np.zeros((size, size), np.float32)
    cell = size // columns
    y = 1 - (np.arange(size) + .5) / size
    for c in range(columns):
        for _ in range(38):
            root = rng.uniform(.16, .84)
            tip = .5 + (root - .5) * rng.uniform(.35, 1.1) + rng.uniform(-.1, .1)
            length = rng.uniform(.45, .98)
            t = np.clip(y / length, 0, 1)
            start = rng.uniform(0, .30)
            center = (root + (tip - root) * t ** 1.6) * cell
            half = np.where((y < length) & (y > start), rng.uniform(1.8, 3.4) * (1 - t ** 2) * smoothstep(start, start + .2, y) + .3, 0) * cell / 128
            x = np.arange(cell) + .5
            cover = np.clip(half[:, None] - np.abs(x - center[:, None]) + .5, 0, 1)
            shade = rng.uniform(.92, 1.05) * (.93 + .08 * t)
            block = (slice(None), slice(c * cell, (c + 1) * cell))
            color[block] = color[block] * (1 - cover[..., None]) + np.array([.905, .878, .820]) * shade[:, None, None] * cover[..., None]
            alpha[block] = np.maximum(alpha[block], cover)
    return core.to8(np.concatenate([np.clip(color, 0, 1), alpha[..., None]], -1))


def fur_cards(verts, tri, normals, names, weights, count):
    """Flat locks rooted in the skin; they inherit its normals and weights."""
    rng = np.random.default_rng(1207)
    p = verts[tri]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    mid = p.mean(1)
    n = normals[tri].mean(1)
    size = fur_length(mid - SHIFT, n)
    mirrored = np.abs(mid * [1, 0, 0]) + mid * [0, 1, 1]
    # Shorter fur needs more locks for the same cover.
    keep = area / size ** 1.5 * (bare(mid - SHIFT) < .05) * (size > .008) * ((mid[:, 1] > .035) | (n[:, 1] > .2))
    for center, radius in ((EYE, .032), (at(.091, .779, .408), .027)):  # clear of the eyes and ear cups
        keep *= np.linalg.norm(mirrored - center, axis=1) > radius
    face = rng.choice(len(tri), count, p=keep / keep.sum())
    r = rng.random((count, 2))
    r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    bary = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
    root = (p[face] * bary[..., None]).sum(1)
    n = (normals[tri[face]] * bary[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    w = (weights[tri[face]] * bary[..., None]).sum(1)
    f = flow(root) + rng.normal(0, .13, (count, 3))
    f -= (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    side = np.cross(n, f)
    length = fur_length(root - SHIFT, n) * rng.uniform(.75, 1.2, count)
    width = np.minimum(.026, length * .55) * rng.uniform(.8, 1.2, count)
    # The tip follows the body's curve, so a lock neither stands off a bulge nor dives into a fold.
    tip = root + f * length[:, None]
    lean = core.gradient(field, tip.astype(np.float32), .002)
    lean /= np.linalg.norm(lean, axis=1, keepdims=True)
    tip = tip + lean * (.12 * length - field(tip))[:, None]
    rows = []
    for center, scale in ((root - n * (.03 * length)[:, None], 1), (tip, .85)):
        for sgn in (-.5, .5):
            rows.append(center + side * (sgn * scale * width)[:, None])
    v = np.stack(rows, 1).reshape(-1, 3)
    base = np.arange(count)[:, None] * 4
    tris = np.concatenate([base + np.array(t) for t in ((0, 3, 1), (0, 2, 3))], 1).reshape(-1, 3)
    column = rng.integers(0, 4, count)
    u0, u1 = (column + .02) / 4, (column + .98) / 4
    corner = np.stack([np.stack([u, np.full(count, h)], 1) for h in (.01, .99) for u in (u0, u1)], 1).reshape(-1, 2)
    # Shade a lock like the skin beneath it so cards never read as separate planes.
    normal = np.repeat(n, 4, 0)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    return v, tris, corner[tris.ravel()], normal, np.repeat(limit(w), 4, 0)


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


def cut_mouth(verts, tri, corner=.505):
    """Split the surface along the lip line and part it by a hair, so the jaw can open."""
    q = verts - SHIFT
    lip = q[:, 1] - mouth(q[:, 2])
    near = (np.abs(lip) < .002) & (q[:, 2] > corner - .02)
    verts, lip = verts - np.outer(lip * near, [0, 1, 0]), np.where(near, 0, lip)
    e = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1), axis=0)
    e = e[(lip[e[:, 0]] * lip[e[:, 1]] < 0) & (q[e, 2].min(1) > corner - .02)]
    t = (lip[e[:, 0]] / (lip[e[:, 0]] - lip[e[:, 1]]))[:, None]
    split = {tuple(x): len(verts) + i for i, x in enumerate(e.tolist())}
    verts = np.concatenate([verts, verts[e[:, 0]] * (1 - t) + verts[e[:, 1]] * t])
    lip = np.concatenate([lip, np.zeros(len(e))])
    out = []
    for face in tri.tolist():
        ring = []
        for a, b in zip(face, face[1:] + face[:1]):
            ring += [a] + ([split[min(a, b), max(a, b)]] if (min(a, b), max(a, b)) in split else [])
        if len(ring) == 5:
            # Start at the corner between the two cuts, leaving a triangle and a quad.
            k = next(i for i in range(5) if ring[i - 1] >= len(q) and ring[(i + 1) % 5] >= len(q))
            a, b, c, d, f = ring[k:] + ring[:k]
            out += [[a, b, f], [b, c, d], [b, d, f]]
        elif len(ring) == 4:
            k = next(i for i in range(4) if ring[i] >= len(q))
            a, b, c, d = ring[k:] + ring[:k]
            out += [[a, b, c], [a, c, d]]
        else:
            out.append(ring)
    tri = np.array(out)
    seam = np.nonzero((lip == 0) & (verts[:, 2] - SHIFT[2] > corner))[0]
    copy = np.arange(len(verts))
    copy[seam] = len(verts) + np.arange(len(seam))
    below = lip[tri].min(1) < 0
    tri[below] = copy[tri[below]]
    verts[seam, 1] = mouth(verts[seam, 2] - SHIFT[2])
    part = np.array([0, .0003, 0])
    verts = np.concatenate([verts, verts[seam] - part])
    verts[seam] += part
    return verts, tri


def mouth_lining(verts, tri):
    """Dark pocket from both lips to a shared fold inside, shaded as if facing down; also how far each vertex follows the jaw."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    used, count = np.unique(np.sort(e, 1), axis=0, return_counts=True)
    rim = {tuple(x) for x in used[count == 1].tolist()}
    e = np.array([x for x in e.tolist() if (min(x), max(x)) in rim])
    index, e = np.unique(e, return_inverse=True)
    lip, e = verts[index], e.reshape(-1, 2)
    z = lip[:, 2] - SHIFT[2]
    fold = lip * [.45, 1, 1]
    fold[:, 1:] = np.stack([mouth(z), .490 + (z - .490) * .55 + SHIFT[2]], 1)
    a, b, n = e[:, 0], e[:, 1], len(lip)
    t = np.concatenate([np.stack([b, a, a + n], 1), np.stack([b, a + n, b + n], 1)])
    uv = np.concatenate([lip, fold])[:, [0, 2]] * 4 + .5
    jaw = np.where(lip[:, 1] > mouth(z), 0, smoothstep(.480, .525, z))
    return (np.concatenate([lip, fold]), t, uv[t.ravel()], np.tile([0., -1, 0], (2 * n, 1))), np.concatenate([jaw, jaw * 0 + .5 * smoothstep(.480, .525, z)])


# ---------------------------------------------------------------- motion

NEUTRAL = dict(x=0, y=0, z=0, pitch=0, roll=0, yaw=0, pelvis=0, chest=0, hips=0, ribs=0, neck=0, head=0, turn=0, jaw=0, ear=0, tail=0, wide=0,
               FL=(0, 0, 0), FR=(0, 0, 0), HL=(0, 0, 0), HR=(0, 0, 0))  # paws: forward, up, heel lift


def solve(bones, s):
    """Body parameters to a full pose; paw balls are placed, joints follow. wide lets hind paws pass outside the fore paws."""
    s = {**NEUTRAL, **s}
    p = Pose(bones)
    p.set("root")
    p.set("body", ry(s["yaw"]) @ rz(s["roll"]) @ rx(s["pitch"]), offset=np.array([s["x"], s["y"], s["z"]]))
    p.set("pelvis", local=ry(s["hips"]) @ rx(s["pelvis"]))
    p.set("tail", local=rx(s["tail"]))
    p.set("chest", local=ry(s["ribs"]) @ rx(s["chest"]))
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
            ball = bones[tip][0] + np.array([m * s["wide"] * (-.6 if front else 1), up, fwd])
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
            free = float(smoothstep(0, .065, up))
            p.set(tip, rot=rx((heel + .25) * free))
    return p.finish()


def step(phase, duty, stride, lift, peel=.55, center=0):
    """One paw through stance (constant ground speed) and swing."""
    phase %= 1
    if phase < duty:
        u = phase / duty
        return (center + stride * (.5 - u), 0.0, peel * float(smoothstep(.72, 1, u)))
    u = (phase - duty) / (1 - duty)
    # Leaving and meeting the ground at about its own speed avoids a jerk at either end.
    ground = -.5 * min((1 - duty) / duty, 1)
    travel = float(smoothstep(0, 1, u)) + ground * (2 * u**3 - 3 * u**2 + u)
    return (center + stride * (-.5 + travel), lift * np.sin(np.pi * u ** .85) ** 1.5,
            peel * float(smoothstep(.75, .15, u)) + .45 * np.sin(np.pi * min(u / .7, 1)) ** 2
            - .14 * np.sin(np.pi * max(u - .7, 0) / .3) ** 2)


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
        out = dict(zip(NEUTRAL, x[:-12]))
        for name, (fwd, up, heel) in zip(("FL", "FR", "HL", "HR"), x[-12:].reshape(4, 3)):
            out[name] = (fwd, max(up, 0), heel)
        return out
    return sample


def paws(fore, hind, split=0.0):
    f, u, h = fore
    return dict(FL=(f + split, u, h), FR=(f - split, u, h), HL=(hind[0] - split * .7, *hind[1:]), HR=(hind[0] + split * .7, *hind[1:]))


STAND = dict(y=-.012, neck=.10, head=-.08)
CROUCH = dict(y=-.118, z=-.035, pitch=.040, pelvis=-.08, chest=.06, neck=.36, head=-.38, ear=-.35, tail=.1)
AIR = dict(y=.035, z=.02, pitch=-.10, pelvis=.16, chest=-.10, neck=.10, head=.02, ear=-.45, tail=-.5,
           **paws((.215, .150, .55), (-.235, .150, 1.35), .018))


def clips(bones):
    tau = 2 * np.pi

    def run(frames, fn, loop=False):
        """Looping clips repeat their first pose on the last frame."""
        return [solve(bones, fn(i / (frames - 1))) for i in range(frames)]

    def idle(t):
        breath = np.sin(tau * 2 * t)
        return dict(x=.007 * np.sin(tau * t), y=-.012 + .003 * breath, z=.004 * np.sin(tau * t), roll=.012 * np.sin(tau * t),
                    chest=.008 * breath, neck=.10 + .05 * (np.sin(tau * t + .6) - np.sin(.6)),
                    head=-.08 + .04 * np.sin(tau * t), turn=.20 * np.sin(tau * t),
                    ear=.10 * max(0, np.sin(tau * 2 * t)) ** 6, tail=.05 * np.sin(tau * t))

    def walk(t):
        limbs = {k: step(t + o, .64, .27, .055) for k, o in (("HL", 0), ("FL", .75), ("HR", .5), ("FR", .25))}
        # Weight rolls over the supporting side while each girdle turns with its leading paw.
        left, hips, ribs = np.cos(tau * (t - .42)), -.065 * np.cos(tau * t), -.055 * np.cos(tau * (t - .25))
        return dict(wide=.015, x=.014 * left, y=-.030 + .008 * np.cos(tau * 2 * (t - .07)), roll=.040 * left, hips=hips, ribs=ribs,
                    pitch=.012 * np.sin(tau * 2 * t), pelvis=.02 * np.sin(tau * 2 * t + 1), neck=.22 + .045 * np.sin(tau * 2 * t),
                    head=-.17 - .03 * np.sin(tau * 2 * t), turn=-ribs, tail=.06 * np.sin(tau * t), **limbs)

    def gallop(t):
        limbs = {k: step(t + o, .34, .34, lift, .8, center) for k, o, lift, center in
                 (("HL", .0, .070, -.02), ("HR", .90, .070, -.02), ("FL", .48, .095, -.03), ("FR", .38, .095, -.03))}
        # Folded as the hind paws reach in, stretched as they push off; highest in the two suspensions.
        gather = np.cos(tau * (t + .02))
        return dict(wide=.045, y=-.034 + .008 * np.cos(tau * (t + .03)) + .008 * np.cos(tau * 2 * (t - .48)), z=.012 * gather,
                    pitch=.060 * np.sin(tau * t + 1.1),
                    pelvis=-.15 * gather, chest=.11 * gather, neck=.30 - .13 * np.sin(tau * t + 1.1),
                    head=-.20 + .06 * np.sin(tau * t + 1.1), ear=-.35, tail=-.2 + .15 * gather, **limbs)

    crouch = spline([(0, STAND), (.7, {**CROUCH, "y": -.125}), (1, CROUCH)])
    launch = spline([
        (0, CROUCH),
        (.3, dict(y=-.07, z=.055, pitch=-.17, pelvis=.03, chest=-.05, neck=.24, head=-.20, ear=-.4, tail=-.1,
                  **paws((.06, .05, .55), (0, 0, .35)))),
        (.6, dict(y=.040, z=.115, pitch=-.24, pelvis=.13, chest=-.10, neck=.12, head=-.06, ear=-.45, tail=-.4,
                  **paws((.17, .16, .75), (-.03, .022, 1.0), .008))),
        (1, AIR)])

    def airborne(t):
        s = dict(AIR)
        w = np.sin(tau * t)
        s.update(pitch=-.10 + .02 * w, neck=.10 + .03 * w, tail=-.5 + .08 * np.sin(tau * 2 * t))
        s["FL"], s["FR"] = (.233 + .012 * w, .150 + .010 * w, .55), (.197 - .012 * w, .150 - .010 * w, .55)
        return s

    catch = spline([
        (0, AIR),
        (.28, {**AIR, "neck": .02, "head": -.22, "jaw": .42, "chest": -.14, **paws((.20, .24, .35), (-.23, .16, 1.35), .018)}),
        (.5, {**AIR, "z": .04, "neck": .12, "head": .02, "jaw": .10, "chest": -.05, **paws((.26, .27, .75), (-.24, .16, 1.35), .010)}),
        (.72, {**AIR, "neck": .20, "head": .10, "jaw": .05, **paws((.20, .20, .85), (-.225, .15, 1.30), .014)}),
        (1, AIR)])
    land = spline([
        (0, AIR),
        (.20, dict(y=-.035, z=-.01, pitch=.16, pelvis=.04, chest=-.02, neck=-.02, head=-.14, ear=-.4, tail=-.4,
                   **paws((.09, 0, 0), (-.09, .115, 1.0), .015))),
        (.42, dict(y=-.125, z=.012, pitch=.11, pelvis=-.08, chest=.09, neck=.08, head=-.22, ear=-.3, tail=0,
                   **paws((.09, 0, 0), (.02, .008, .25), .015))),
        (.58, dict(y=-.112, z=.015, pitch=.03, pelvis=-.07, chest=.07, neck=.28, head=-.28, ear=-.2, tail=.1,
                   **paws((.09, 0, 0), (.03, 0, 0), .015))),
        (.80, dict(y=-.035, z=.01, neck=.18, head=-.14, FL=(.04, .022, .3), FR=(.075, 0, 0), HL=(.0195, 0, 0), HR=(.0, .012, .2))),
        (1, STAND)])

    def swim(t):
        def paddle(o, reach, depth, base):
            a = tau * (t + o)
            return (base + reach * np.cos(a), depth + .085 * max(np.sin(a), -.75), .55 - .75 * np.sin(a + .5))
        return dict(y=.02 + .010 * np.sin(tau * 2 * t), pitch=-.10, roll=.045 * np.sin(tau * t), pelvis=.10, chest=-.03,
                    neck=-.16 + .03 * np.sin(tau * 2 * t), head=.22, ear=-.2, tail=-.3, yaw=.03 * np.sin(tau * t),
                    FL=paddle(0, .14, .12, .08), FR=paddle(.5, .14, .12, .08),
                    HL=paddle(.55, .075, .11, -.12), HR=paddle(.05, .075, .11, -.12))

    climb = spline([
        (0, swim(0)),
        (.18, dict(y=.09, z=.01, pitch=-.40, neck=.0, head=.16, pelvis=.12, tail=-.3,
                   FL=(.16, .42, .1), FR=(.10, .33, .4), HL=(-.10, .05, .9), HR=(-.08, .08, .9))),
        (.34, dict(y=.13, z=.03, pitch=-.45, neck=.16, head=.08, pelvis=.06, tail=-.2,
                   FL=(.15, .34, 0), FR=(.16, .34, 0), HL=(-.06, .09, .8), HR=(-.09, .05, .9))),
        (.55, dict(y=.10, z=.05, pitch=-.33, neck=.28, head=-.06, pelvis=-.14, chest=.08, tail=0,
                   FL=(.13, .22, 0), FR=(.13, .22, 0), HL=(.08, .17, .45), HR=(-.05, .05, .8))),
        (.75, dict(y=-.04, z=.04, pitch=-.13, neck=.30, head=-.12, pelvis=-.12, chest=.07,
                   FL=(.09, .05, 0), FR=(.09, .05, 0), HL=(.06, .06, .15), HR=(.05, .07, .4))),
        (.88, dict(y=-.055, z=.015, pitch=.0, neck=.24, head=-.16, pelvis=-.04, FL=(.05, .012, .1), FR=(.04, 0, 0),
                   HL=(.03, 0, 0), HR=(.02, .015, .15))),
        (1, STAND)])
    return {"idle": run(97, idle), "walk": run(27, walk), "run": run(14, gallop), "crouch": run(15, crouch),
            "launch": run(10, launch), "airborne": run(25, airborne), "catch": run(15, catch), "land": run(21, land),
            "swim": run(33, swim), "climb": run(41, climb)}


def build(texture=1024, cards=4500, step_size=.0085, body_triangles=26000):
    bio.reset()
    verts, quads = core.surface_nets(field, (-.27, -.03, -.72), (.27, .84, .72), step_size)
    verts, quads = core.largest_component(verts, quads)
    verts, tri = bio.decimate(verts, bio.triangles(quads, verts), body_triangles)
    verts, tri = cut_mouth(verts, tri)

    def normal_of(v):
        n = core.gradient(field, v.astype(np.float32), .002).astype(np.float64)
        return n / np.linalg.norm(n, axis=1, keepdims=True)
    verts, tri, uv, normals = bio.surface(verts.astype(np.float64), tri, normal_of)
    bones = skeleton()
    radii = {n: RADII[n.partition(".")[0]] for n in bones if n != "root"}
    names, weights = skin_weights(verts, tri, bones, radii, side_of, 8)
    # The lower lip belongs to the jaw outright, so the mouth opens along the cut.
    q = verts - SHIFT
    upper = q[:, 1] > mouth(q[:, 2])
    for bone, pull in (("head", upper * smoothstep(.465, .500, q[:, 2])), ("jaw", ~upper * smoothstep(.480, .525, q[:, 2]))):
        weights = weights * (1 - pull[:, None]) + np.eye(len(names))[names.index(bone)] * pull[:, None]
    weights = limit(weights)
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
    fur.data.materials.append(bio.material("bear-fur", card_texture(), roughness=.85, cutout=True))

    v, t, u, n, w = [], [], [], [], []
    def add(part, bone, jaw=0):
        pv, pt, pu, pn = part
        t.append(pt + sum(len(x) for x in v))
        v.append(pv), u.append(pu), n.append(pn)
        row = np.zeros((len(pv), len(names)))
        row[:, names.index(bone)] = 1 - jaw
        row[:, names.index("jaw")] += jaw
        w.append(row)
    for m in (1, -1):
        add(sphere(EYE * [m, 1, 1], EYE_R), "head")
    eyes = sum(len(x) for x in t)
    for side, m in (("L", 1), ("R", -1)):
        for ball, bone in ((FBALL, "fingers."), (HBALL, "toes.")):
            for o in TOES:
                base = np.array([m * (.118 + o), .027, ball[2] + .054 - abs(o) * .40])
                add(claw(base, base + [0, -.017, .018], .0052), bone + side)
    add(mouth_lining(verts, tri)[0], "head", mouth_lining(verts, tri)[1])
    detail = bio.mesh_object("Bear eyes and claws", np.concatenate(v), np.concatenate(t), np.concatenate(u), np.concatenate(n),
                             np.arange(sum(len(x) for x in t)) >= eyes)
    detail.data.materials.append(bio.material("bear-eye", (.020, .011, .007), roughness=.06))
    detail.data.materials.append(bio.material("bear-claw", (.030, .026, .024), roughness=.38))

    rig = bio.armature("Bear rig", bones)
    bio.bind(body, rig, names, weights)
    bio.bind(fur, rig, names, cw)
    bio.bind(detail, rig, names, np.concatenate(w))
    bio.animate(rig, clips(bones))
    lo, hi = verts.min(0), verts.max(0)
    return {"origin": "ground-center",
            "collision": {"type": "capsule", "center": [0, .40, 0], "size": [.36, .60, 1.05]},
            "dimensions": (hi - lo).round(4).tolist()}
