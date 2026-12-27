"""Young polar bear: distance-field anatomy, baked coat, fur data and locks, skinned to its rig."""
import numpy as np

import blender_io as bio
import core
from core import capsule, ellipsoid, fbm, mix, noise, smax, smin, smoothstep
from bear_motion import clips
from bear_rig import ATTACHED, EYE, EYE_R, FBALL, HBALL, HIP, KNEE, ANKLE, SHIFT, SHOULDER, ELBOW, WRIST, RADII, TOES, at, side_of, skeleton
from rig import limit, skin_weights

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


def hair(p, n):
    """From the root of a hair to its tip, in metres: the direction, length and stand of the coat at each point of the skin."""
    f = flow(p)
    f -= (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    f = f + n * .45
    return f / np.linalg.norm(f, axis=1, keepdims=True) * (fur_length(p - SHIFT, n) * (1 - bare(p - SHIFT)))[:, None]


def clumping(p):
    """How far hairs gather into pointed locks: 0 is even fur, 1 is separate locks."""
    q = p - SHIFT
    return np.clip(.35 + .35 * smoothstep(.40, .12, q[:, 1]) - .30 * smoothstep(.45, .55, q[:, 2]), 0, 1)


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
    radii = {n: RADII[n.partition(".")[0]] for n in bones if n.partition(".")[0] not in ATTACHED}
    names, weights = skin_weights(verts, tri, bones, radii, side_of, 8)
    # Every joint is exported, so soft parts always find the ones they hang from.
    names = names + [n for n in bones if n not in names]
    weights = np.concatenate([weights, np.zeros((len(verts), len(names) - weights.shape[1]))], 1)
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
    tip = hair(verts, normals)
    bio.extra(body, tri, np.concatenate([tip, clumping(verts)[:, None]], 1))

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
