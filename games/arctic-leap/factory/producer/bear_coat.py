"""Coat of the young polar bear: where hair grows, how it lies, its colour and the loose locks."""
import numpy as np

import core
from bear_face import LIP_CORNER, mouth, nostril
from bear_rig import ANKLE, EYE, FORE_OUT, HIND_OUT, SHIFT, WRIST
from core import fbm, mix, noise, smoothstep
from rig import rx, ry, rz


def towards(q, x, y, z):
    """Unit directions from a point, for hair that fans out from it."""
    d = q - np.array([x, y, z])
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)


def regions(q):
    """Soft masks of body parts at points in author space."""
    a, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    head = smoothstep(.29, .37, z + .35 * (y - .66)) * smoothstep(.52, .58, y)
    return dict(
        head=head,
        muzzle=smoothstep(.465, .550, z) * head,
        limb=smoothstep(.40, .27, y),
        paw=smoothstep(.105, .055, y),
        ear=smoothstep(.052, .030, np.linalg.norm(np.stack([a - .083, y - .748, (z - .352) * 1.2], 1), axis=1)))


def flow(p):
    """Hair lay: from the nose back over the skull, down and back over neck and flanks, down the legs, forward over the toes."""
    q = p - SHIFT
    r = regions(q)
    y, z = q[:, 1], q[:, 2]
    side = np.sign(q[:, 0]) * smoothstep(0, .06, np.abs(q[:, 0]))
    f = np.zeros_like(q)
    f[:, 2] = -1
    f[:, 1] = -.25 - .75 * smoothstep(.62, .36, y) - .5 * smoothstep(-.26, -.38, z)

    def blend(weight, direction):
        nonlocal f
        f = f * (1 - weight[:, None]) + np.asarray(direction) * weight[:, None]
    blend(r["limb"], [0, -1, -.30])
    blend(r["paw"], np.array([0, -.35, 1]))
    blend(r["head"], towards(q, 0, .650, .640) * [1, 1, 1.15])
    # The fur of the upper lip hangs over its edge.
    above = y - mouth(z)
    blend(.75 * smoothstep(-.001, .003, above) * smoothstep(.022, .010, above) * smoothstep(.500, .530, z), np.stack([.25 * side, 0 * y - 1, 0 * y - .5], 1))
    blend(r["ear"], np.stack([side * .55, np.ones(len(q)), -.25 * np.ones(len(q))], 1))
    wander = np.stack([fbm(p * 9, 2, seed) for seed in (31, 32, 33)], 1)
    f = f + wander * (.45 * (1 - .8 * r["head"]) * (1 - .5 * r["paw"]))[:, None]
    return f / np.linalg.norm(f, axis=1, keepdims=True)


# Whorls: author position on the left side, reach, turn at the middle.
WHORLS = ((.120, .52, .15, .07, 1.1), (.105, .47, -.33, .08, -1.0), (.060, .44, .27, .06, .9), (.14, .47, -.10, .10, .45))


def lay(p, n):
    """Unit hair direction along the skin."""
    f = flow(p)
    f -= (f * n).sum(1, keepdims=True) * n
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)
    q, turn = p - SHIFT, 0
    for x, y, z, reach, angle in WHORLS:
        for m in (1, -1):
            # The two sides differ a little, as on a real animal.
            d = q - [m * x, y + .012 * m, z - .02 * m]
            turn = turn + m * angle * np.exp(-(d ** 2).sum(1) / reach ** 2)
    turn = turn[:, None]
    return f * np.cos(turn) + np.cross(n, f) * np.sin(turn)


def bare(q, dark=False):
    """Skin without hair around the eyes, along the lips and beside the nose; or how dark it is."""
    m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1)
    eye = smoothstep(.0150, .0136, np.linalg.norm(m - (EYE - SHIFT), axis=1))
    lip = smoothstep(.0026, .0010, np.abs(q[:, 1] - mouth(q[:, 2]) + .0010)) * smoothstep(LIP_CORNER + .004, LIP_CORNER + .024, q[:, 2])
    nose = smoothstep(1.10, .98, np.linalg.norm((m - [0, .667, .612]) / [.0225, .0165, .0165], axis=1))
    philtrum = (.42 if dark else 0) * smoothstep(.0019, .0004, m[:, 0]) * (np.abs(q[:, 1] - .641) < .016) * smoothstep(.595, .605, q[:, 2])
    return np.max([eye, lip, nose, philtrum], 0)


# Irregular, deliberately different patterns on the two muzzle sides.
# Anderson et al. (2007), Journal of Zoology, doi:10.1111/j.1469-7998.2007.00340.x:
# individual polar bears can be distinguished by whisker spot patterns.
# Positions and radii below are authored metres, not measured juvenile anatomy.
# (height, forward position, spot radius); the fur parts around a small dark root.
FOLLICLES = (
    ((.650, .570, .0018), (.653, .581, .0016), (.650, .593, .0014),
     (.640, .566, .0015), (.641, .578, .0020), (.641, .589, .0016),
     (.633, .576, .0014), (.633, .587, .0017)),
    ((.650, .568, .0016), (.653, .580, .0019), (.649, .591, .0015),
     (.641, .564, .0017), (.639, .575, .0014), (.642, .586, .0018),
     (.633, .573, .0015), (.635, .585, .0016), (.638, .596, .0013)),
)


def follicle_mask(q, n):
    """Small, soft, lateral muzzle spots; exclude the nose, lips and midline."""
    x, y, z = q.T
    side = np.sign(x)
    out = np.zeros(len(q))
    for sign, spots in zip((1, -1), FOLLICLES):
        for cy, cz, radius in spots:
            distance = np.hypot((y - cy) / radius, (z - cz) / (radius * 1.18))
            out = np.maximum(out, smoothstep(1.25, .38, distance) * (side == sign))
    lateral = smoothstep(.010, .025, np.abs(x)) * smoothstep(.15, .55, n[:, 0] * side)
    above_lip = smoothstep(.002, .006, y - mouth(z))
    return out * lateral * above_lip


def ear_recess(q, n):
    """Dark, short fur within the forward-facing ear bowl, leaving a pale rim."""
    x, y, z = q.T
    distance = np.hypot((np.abs(x) - .086) / .010, (y - .745) / .013)
    return smoothstep(1.12, .40, distance) * smoothstep(.353, .360, z) * smoothstep(.05, .70, n[:, 2])


def toe_front(q):
    """1 over the front half of the paws, where the hair is short enough to show the toes."""
    m = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1)
    out = 0
    for pivot, angle, near, far in ((WRIST, FORE_OUT, .045, .085), (ANKLE, HIND_OUT, .085, .125)):
        d = m - (pivot - SHIFT)
        out = np.maximum(out, smoothstep(near, far, np.sin(angle) * d[:, 0] + np.cos(angle) * d[:, 2]) * (d[:, 2] < .22))
    return out * smoothstep(.085, .065, q[:, 1]) * smoothstep(.006, .014, q[:, 1])


def fur_length(q, n):
    r = regions(q)
    a, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    under = smoothstep(.1, -.7, n[:, 1])
    behind = smoothstep(-.1, -.8, n[:, 2])
    trunk = .047 + .013 * smoothstep(.62, .50, y)
    trunk = mix(trunk, .062, np.maximum(smoothstep(-.20, -.32, z), smoothstep(.17, .26, z)))
    limb = .034 + .012 * smoothstep(.15, .30, y) + .034 * behind * smoothstep(.10, .17, y)
    length = mix(mix(trunk, limb, r["limb"]), .076, under * smoothstep(.18, .25, y) * smoothstep(.15, .11, a) * smoothstep(-.27, -.20, z))  # the belly hangs lowest
    length = mix(length, .021 - .011 * smoothstep(-.3, -.8, n[:, 1]), r["paw"])
    length = length * (1 - .62 * toe_front(q))
    face = mix(.034, .015, smoothstep(.36, .47, z) * smoothstep(.62, .70, y))
    face = mix(face, .0145, smoothstep(.45, .50, z))
    face = mix(face, .0145 - .002 * smoothstep(.57, .61, z), r["muzzle"])
    # Shorter towards the eyes, so none hangs into them.
    # Most of all in front of them: the hair is combed back, so there it would lie across the ball.
    d = np.stack([a, y, z], 1) - (EYE - SHIFT)
    eye = np.linalg.norm(d, axis=1)
    length = mix(length, face * (1 - (.30 + .38 * smoothstep(-.004, .008, d[:, 2])) * smoothstep(.034, .017, eye)), r["head"])
    return mix(length, .019, r["ear"]) * (1 + .10 * fbm(q * 14, 2, 71))


def stand(q, n):
    """Rise of a hair over its length along the skin."""
    r = regions(q)
    s = .40 + .12 * smoothstep(0, -.8, n[:, 1]) + .06 * smoothstep(-.22, -.34, q[:, 2]) - .06 * r["limb"]
    s = mix(s, .38 + .12 * toe_front(q), r["paw"])
    return mix(s, .42 - .04 * r["muzzle"], r["head"])


def hair(p, n):
    """From the root of a hair to its tip, in metres: the direction, length and stand of the coat at each point of the skin."""
    q = p - SHIFT
    s = stand(q, n)[:, None]
    f = lay(p, n) * np.sqrt(1 - s ** 2) + n * s
    # Retain short hair over the roots, and substantially shorter hair in
    # the ear bowl. Neither mask changes the global grooming/UV contract.
    detail = (1 - .25 * follicle_mask(q, n)) * (1 - .58 * ear_recess(q, n))
    return f * (fur_length(q, n) * (1 - bare(q)) * detail)[:, None]


def clumping(p):
    """How far hairs gather into pointed locks: 0 is even fur, 1 is separate locks."""
    q = p - SHIFT
    r = regions(q)
    c = .42 + .25 * smoothstep(.45, .20, q[:, 1]) + .12 * smoothstep(-.20, -.35, q[:, 2]) + .12 * fbm(p * 8, 2, 41)
    return np.clip(mix(c, .28 - .18 * r["muzzle"], r["head"]), 0, 1)


# ---------------------------------------------------------------- texture

FUR, NOSE, PAD = 0, 1, 2  # kinds of skin
TILT = rx(.7) @ ry(.6) @ rz(.5)  # keeps the lattice of the noise off the axes of the body


def tint(p):
    """Colour of the coat (sRGB): cream on back and legs, yellower on rump, flanks and paws, palest on the face."""
    q = p - SHIFT
    r = regions(q)
    y, z = q[:, 1], q[:, 2]
    patch = .65 * fbm(p * 6, 2, 21) + .35 * fbm(p * 17, 2, 23)
    warm = np.max([.75 * smoothstep(-.18, -.36, z), .60 * smoothstep(.50, .33, y), .85 * smoothstep(.16, .05, y)], 0)
    warm = np.clip(warm * (1 - r["head"]) + .38 * patch, 0, 1)
    color = mix((.905, .878, .812), (.850, .800, .700), warm)
    color = mix(color, (.700, .650, .575), .8 * smoothstep(.030, .012, y))  # the soles are never clean
    return mix(color, (.915, .890, .832), r["head"] * (1 - .3 * r["muzzle"]))


def coat(p, n, kind):
    """Base colour (sRGB), roughness, occlusion and relief (metres) at points of the skin."""
    q = p - SHIFT
    f = lay(p, n)
    strand = clump = 0
    # Closer together than the grain of the noise, or its cells show as ripples across the hair.
    for i in range(-5, 6):
        strand = strand + noise((p + f * i * .0030) @ TILT * 270, 3) * (1 - abs(i) / 7)
    for i in range(-3, 4):
        clump = clump + noise((p + f * i * .010) @ TILT * 62, 9) * (1 - abs(i) / 5)
    strand, clump = strand / 3.1, clump / 2.4
    skin = bare(q, dark=True)
    color = tint(p) * (1 + .055 * strand + .055 * clump)[:, None]
    color = mix(color, (.085, .072, .070), skin * .92)
    rough = .80 + .06 * strand - .22 * skin
    relief = (.00050 * strand + .0011 * clump) * (1 - skin) * (1 - .5 * regions(q)["muzzle"])
    follicles = follicle_mask(q, n)
    recess = ear_recess(q, n)
    color = mix(color, (.22, .18, .16), .72 * follicles)
    color = mix(color, (.32, .27, .23), .58 * recess)
    rough = rough - .08 * follicles
    relief = relief * (1 - .65 * follicles) * (1 - .42 * recess)
    # Pebbled skin: rounded grains with narrow furrows between them.
    grain, fine = noise(p * 620, 51), noise(p * 1500, 52)
    pebble = np.sqrt(np.abs(grain)) * .8 + .2 * fine
    blotch = fbm(p * 90, 2, 53)
    m = kind == NOSE
    color = mix(color, np.array([.200, .182, .182]) * ((1 + .30 * pebble + .25 * blotch) * (1 - .94 * smoothstep(.0010, -.0002, nostril(q))))[:, None], m)
    rough, relief = np.where(m, .60 - .16 * pebble, rough), np.where(m, .00016 * pebble, relief)
    m = kind == PAD
    color = mix(color, np.array([.290, .252, .228]) * (1 + .30 * pebble + .22 * blotch)[:, None], m)
    rough, relief = np.where(m, .88 - .10 * pebble, rough), np.where(m, .00055 * pebble, relief)
    under = np.where(kind == FUR, smoothstep(-.2, -1, n[:, 1]) * smoothstep(.15, .35, q[:, 1]), 0)
    return np.clip(color, 0, 1), np.clip(rough, .2, 1), 1 - .22 * under, relief


# ---------------------------------------------------------------- locks

def lock_texture(size=512, columns=4):
    """Wisps of a few thin hairs with soft edges, root at the bottom of the image."""
    rng = np.random.default_rng(77)
    base = np.array([.880, .845, .770])
    color = np.zeros((size, size, 3), np.float32) + base
    alpha = np.zeros((size, size), np.float32)
    cell = size // columns
    y = 1 - (np.arange(size) + .5) / size
    x = np.arange(cell) + .5
    for c in range(columns):
        block = (slice(None), slice(c * cell, (c + 1) * cell))
        bow = rng.uniform(-.10, .10)
        for k in range(11):
            root = .14 + .72 * (k + rng.uniform(.1, .9)) / 11
            goal = .5 + (root - .5) * rng.uniform(.15, .75) + bow + rng.normal(0, .05)
            length = rng.uniform(.55, .98)
            t = np.clip(y / length, 0, 1)
            center = (root + (goal - root) * t ** 1.5 + rng.uniform(-.04, .04) * np.sin(np.pi * t)) * cell
            half = rng.uniform(1.5, 2.6) * (1 - .75 * t) * cell / 128
            cover = np.clip((half[:, None] - np.abs(x - center[:, None])) / 1.6 + .5, 0, 1) * np.clip((length - y) * 12, 0, 1)[:, None]
            shade = rng.uniform(.90, 1.06) * (.95 + .06 * t)
            color[block] = color[block] * (1 - cover[..., None]) + base * shade[:, None, None] * cover[..., None]
            alpha[block] = np.maximum(alpha[block], cover)
    return core.to8(np.concatenate([np.clip(color, 0, 1), alpha[..., None]], -1))


def lock_roots(p, keep, count, rng, cell=.012):
    """Weighted, spatially stratified roots, without replacement.

    The first pass visits distinct 12 mm author-space cells before allowing a
    second root in any cell. Within each pass the exponential race preserves
    the anatomical preference weights. Sparse cells are not given additional
    candidates, and the original exact card budget is retained.
    """
    if not np.isfinite(cell) or cell <= 0 or count < 0:
        raise ValueError("invalid fur lock sampling budget")
    eligible = np.flatnonzero(np.isfinite(keep) & (keep > 0) & np.isfinite(p).all(axis=1))
    if len(eligible) < count:
        raise ValueError("not enough eligible fur lock roots")
    if count == 0:
        return eligible[:0]
    cells = np.floor(p[eligible] / cell).astype(np.int64)
    _, group = np.unique(cells, axis=0, return_inverse=True)
    # A weighted random order, with stable tie-breaking by original index.
    priority = -np.log(np.maximum(rng.random(len(eligible)), np.finfo(float).tiny)) / keep[eligible]
    ordered = np.lexsort((eligible, priority, group))
    grouped = group[ordered]
    starts = np.maximum.accumulate(np.where(np.r_[True, grouped[1:] != grouped[:-1]], np.arange(len(ordered)), 0))
    rank = np.empty(len(eligible), dtype=np.int64)
    rank[ordered] = np.arange(len(ordered)) - starts
    return eligible[np.lexsort((eligible, priority, rank))[:count]]


def locks(p, n, t, w, count, segments=3):
    """Loose curved wisps for the outline, at candidate roots (point, normal, hair vector, joint weights) of the skin.

    Only where the coat hangs or stands off: belly, rump, throat and breast, elbows and the backs of the legs.
    """
    rng = np.random.default_rng(1207)
    q, length = p - SHIFT, np.linalg.norm(t, axis=1)
    under = smoothstep(-.1, -.7, n[:, 1]) * smoothstep(.24, .30, q[:, 1])
    behind = smoothstep(-.35, -.85, n[:, 2]) * smoothstep(.13, .20, q[:, 1])
    inner = smoothstep(-.2, -.7, n[:, 0] * np.sign(q[:, 0])) * smoothstep(.36, .30, q[:, 1])
    keep = smoothstep(.030, .05, length) * np.maximum(under * smoothstep(.27, .20, q[:, 2]), behind) * (1 - inner)
    # A zero tangential vector cannot define the orientation of a card.
    tangent = t - (t * n).sum(1, keepdims=True) * n
    keep = np.where(np.linalg.norm(tangent, axis=1) > 1e-6, keep, 0.)
    pick = lock_roots(p, keep, count, rng)
    p, n, t, w, length = p[pick], n[pick], t[pick], w[pick], length[pick, None]
    f = t - (t * n).sum(1, keepdims=True) * n
    f /= np.linalg.norm(f, axis=1, keepdims=True)
    side = np.cross(n, f)
    turn, roll = rng.normal(0, .20, (count, 1)), rng.uniform(-1.1, 1.1, (count, 1))
    f, side = f * np.cos(turn) + side * np.sin(turn), side * np.cos(turn) - f * np.sin(turn)
    # Turned about its own axis, so that some locks face sideways and show at the outline.
    side = side * np.cos(roll) + n * np.sin(roll)
    rise = np.minimum((t * n).sum(1, keepdims=True) / length * rng.uniform(.90, 1.20, (count, 1)), .75)
    length = length * rng.uniform(.85, 1.10, (count, 1))
    width = length * .30 * rng.uniform(.7, 1.2, (count, 1))
    rows = []
    for s in np.linspace(0, 1, segments + 1):
        middle = p + length * (f * s * np.sqrt(1 - rise ** 2) + n * (rise * (1.5 * s - .5 * s ** 2) - .06)) - [0, 1, 0] * length * .04 * s ** 2
        for m in (-.5, .5):
            rows.append(middle + side * width * m * (1 - .35 * s))
    v = np.stack(rows, 1).reshape(-1, 3)
    i = np.arange(count)[:, None] * len(rows)
    tri = np.concatenate([i + 2 * k + np.array(x) for k in range(segments) for x in ((0, 1, 3), (0, 3, 2))], 1).reshape(-1, 3)
    u = np.linspace(.01, .99, segments + 1)
    column = rng.integers(0, 4, count)
    uv = np.stack([np.stack([(column + e) / 4, np.full(count, h)], 1) for h in u for e in (.02, .98)], 1).reshape(-1, 2)
    # Shaded like the coat around it, so a lock never reads as a plane of its own.
    return v, tri, uv[tri.ravel()], np.repeat(n, len(rows), 0), np.repeat(w, len(rows), 0)
