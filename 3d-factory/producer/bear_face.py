"""Bare parts of the young polar bear: nose, eyes, lids, lips, mouth, pads and claws."""
import numpy as np

import blender_io as bio
import core
from bear_distal import claw_path, pad_profile
from bear_rig import ANKLE, EYE, EYE_R, FORE_OUT, HIND_OUT, LID_CLOSED, LIDLOW_CLOSED, SHIFT, WRIST, at
from core import capsule, ellipsoid, fbm, mix, noise, smax, smin, smoothstep
from rig import rx

LIP_CORNER = .503  # author z where the lips end


def mouth(z):
    """Height of the lip line: level under the nose, sagging with the upper lip beside the canines, rising again to the corners."""
    return .6265 - .0042 * smoothstep(.616, .588, z) - .0072 * smoothstep(.594, .552, z) + .0052 * smoothstep(.548, .506, z)


def lip_shown(z):
    """How much dark skin of the lips shows: little in front and beside the canines, where the upper lip hangs over, more in the corner."""
    return .66 - .18 * smoothstep(.606, .586, z) + .40 * smoothstep(.535, .512, z)


def overhang(z):
    """Metres that the edge of the upper lip stands out over the lower one: a fold with its own shadow, which closes in the corners."""
    return .0042 * smoothstep(LIP_CORNER + .006, LIP_CORNER + .040, z)


# ---------------------------------------------------------------- mesh helpers

def smooth_normals(v, t):
    """Normals shared by all vertices at the same place, so texture seams do not show in the shading."""
    _, same = np.unique(np.round(v, 6), axis=0, return_inverse=True)
    same = same.ravel()
    face = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(n, same[t[:, k]], face)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def reverse(part):
    """The same part seen from its other side."""
    v, t, uv, n = part
    return v, t[:, ::-1], uv.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2), -n


def mirror(part, m):
    v, t, uv, n = part
    f = np.array([m, 1, 1])
    v, t, uv, n = v * f, t, uv, n * f
    return (v, t, uv, n) if m > 0 else (v, t[:, ::-1], uv.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2), n)


def sheet(points, uv, inside):
    """Grid of points to a part (vertices, triangles, corner uv, normals) that faces away from the points inside it."""
    rows, columns = points.shape[:2]
    v, uv = points.reshape(-1, 3).astype(float), np.asarray(uv, float).reshape(-1, 2)
    i = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)).ravel()
    t = np.concatenate([np.stack([i, i + 1, i + columns], 1), np.stack([i + 1, i + columns + 1, i + columns], 1)])
    t = bio.drop_flat(t, v)
    n = smooth_normals(v, t)
    part = v, t, uv[t.ravel()], n
    return part if (n * (points - inside).reshape(-1, 3)).sum() > 0 else reverse(part)


def tube(path, radii, uv_of, sides=8, up=(0, 1, 0), flat=1.0):
    """Tube along a path; flat scales it along its second axis."""
    path = np.asarray(path, float)
    tangent = np.gradient(path, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    side = np.cross(tangent, up)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    top = np.cross(side, tangent)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    r = np.asarray(radii, float)[:, None, None]
    ring = path[:, None] + r * (np.cos(a)[None, :, None] * side[:, None] + flat * np.sin(a)[None, :, None] * top[:, None])
    uv = np.stack(np.broadcast_arrays(np.linspace(0, 1, len(path))[:, None], np.linspace(0, 1, sides + 1)), -1)
    return sheet(ring, uv_of(uv), path[:, None])


# ---------------------------------------------------------------- texture of the wet and dark parts

PATCHES = ("lining", "gum", "tooth", "tongue", "lid", "lip")  # cells of the atlas, three in a row


def patch(name):
    """Map (0..1, 0..1) into this cell of the atlas, well clear of its neighbours."""
    row, column = divmod(PATCHES.index(name), 3)
    return lambda uv: (np.clip(uv, 0, 1) * .76 + .12 + [column, row]) / [3, 2]


def atlas(size=512):
    # Sample texel centres and use the same local coordinates as patch().
    # The former epsilon-based indexing could leave unassigned border texels.
    y, x = (np.mgrid[0:size, 0:size].astype(np.float32) + .5) / size
    column, row = np.floor(x * 3).astype(int), np.floor((1 - y) * 2).astype(int)
    cell = row * 3 + column
    u = np.clip((x * 3 - column - .12) / .76, 0, 1)
    v = np.clip(((1 - y) * 2 - row - .12) / .76, 0, 1)
    grain = fbm(np.stack([x * 60, y * 60, x * 0], -1), 3, 5)
    blotch = fbm(np.stack([x * 14, y * 14, x * 0 + 3], -1), 2, 8)
    color, rough = np.zeros((size, size, 3), np.float32), np.zeros((size, size), np.float32)
    looks = dict(
        lining=(.52, [(0, (.12, .085, .080)), (.30, (.52, .30, .26)), (.65, (.42, .20, .165)), (1, (.07, .028, .022))]),
        gum=(.34, [(0, (.56, .35, .31)), (.5, (.44, .27, .245)), (1, (.56, .35, .31))]),
        tooth=(.30, [(0, (.70, .60, .44)), (.35, (.86, .80, .68)), (1, (.93, .90, .82))]),
        tongue=(.46, [(0, (.60, .35, .32)), (.5, (.70, .43, .39)), (1, (.60, .35, .32))]),
        lid=(.55, [(0, (.035, .030, .032)), (.22, (.060, .052, .052)), (.45, (.078, .067, .064)), (.66, (.088, .075, .071)), (1, (.120, .100, .092))]),
        lip=(.42, [(0, (.075, .062, .064)), (.5, (.050, .042, .044)), (1, (.075, .062, .064))]))
    for name, (r, stops) in looks.items():
        m = cell == PATCHES.index(name)
        color[m] = np.stack([np.interp(v[m], [s for s, _ in stops], [c[i] for _, c in stops]) for i in range(3)], 1)
        rough[m] = r
    color *= (1 + .10 * grain + .12 * blotch)[..., None]
    # Narrow damp mucocutaneous margin, strongest at the medial canthus.
    # This is material detail only; no new tear duct, emission or baked shine.
    lid_cell = cell == PATCHES.index("lid")
    margin = smoothstep(.34, .06, v) * lid_cell
    medial = smoothstep(.30, .04, u)
    moisture = margin * (.38 + .62 * medial)
    color = mix(color, (.044, .030, .027), .30 * margin * medial)
    rough = np.clip(rough + .10 * grain - .22 * moisture, .2, 1)
    return core.to8(np.clip(color, 0, 1)), core.to8(np.stack([np.ones_like(rough), rough, rough * 0], -1))


def eye_texture(size=256):
    """Unlit iris and pupil albedo; no baked catchlight or directional illumination."""
    y, x = (np.mgrid[0:size, 0:size].astype(np.float32) + .5) / size * 2 - 1
    r, a = np.hypot(x, y) * 90, np.arctan2(y, x)  # degrees from the middle of the pupil
    rays = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * .04], -1), 3, 4)
    # Dark brown iris and round pupil, rather than a high-contrast human eye.
    # Species reference (not juvenile measurements or copied photographic pixels):
    # https://seaworld.org/animals/all-about/polar-bears/characteristics/
    # https://pmc.ncbi.nlm.nih.gov/articles/PMC8997068/
    crypts = fbm(np.stack([np.cos(a) * 17, np.sin(a) * 17, r * .12], -1), 2, 41)
    collarette = np.exp(-((r - 23) / 3.8) ** 2)
    # Fine, irregular radial fibres over a restrained dark-brown base.
    # This is original procedural albedo, not a reconstruction of an animal's iris.
    fibres = fbm(np.stack([np.cos(a) * 32, np.sin(a) * 32, r * .065], -1), 2, 67)
    iris = np.array([.150, .086, .052]) * (1 + .36 * rays + .18 * crypts
                                          + .11 * fibres + .16 * collarette)[..., None]
    color = mix(iris, (.008, .006, .005), smoothstep(16, 13, r))
    color = mix(color, (.019, .012, .009), smoothstep(33, 39, r))
    sclera = np.array([.085, .062, .054]) * (1 + .20 * fbm(np.stack([x * 14, y * 14, x * 0], -1), 3, 9))[..., None]
    color = mix(color, sclera, smoothstep(43, 53, r))
    # Lighting must provide the catchlight. The pupil stays dark when a light
    # moves; no highlight is locked to the texture or mirrored between eyes.
    return core.to8(np.clip(color, 0, 1))


def claw_texture(size=64):
    """Along u from the root to the tip."""
    y, x = (np.mgrid[0:size, 0:size].astype(np.float32) + .5) / size
    streak = noise(np.stack([x * 3, y * 26, x * 0], -1), 3)
    color = mix((.20, .165, .135), (.105, .088, .076), smoothstep(.1, .55, x))
    color = mix(color, (.27, .23, .19), smoothstep(.72, 1, x))
    return core.to8(np.clip(color * (1 + .22 * streak)[..., None], 0, 1))


# ---------------------------------------------------------------- eyes

YAW, PITCH = .52, .05  # the left eye looks this far outwards and up
GAZE = np.array([np.sin(YAW) * np.cos(PITCH), np.sin(PITCH), np.cos(YAW) * np.cos(PITCH)])
OUT = np.array([np.cos(YAW), 0, -np.sin(YAW)])
UP = np.cross(GAZE, OUT)


def on_eye(az, el):
    """Unit direction at angles, in degrees, outwards and up from the gaze."""
    az, el = np.radians(az)[..., None], np.radians(el)[..., None]
    return np.cos(el) * (np.cos(az) * GAZE + np.sin(az) * OUT) + np.sin(el) * UP


def opening(a):
    """Almond outline between the lids as angles around the gaze; the inner corner is drawn out and lower."""
    c, s = np.cos(a), np.sin(a)
    az = np.where(c > 0, 38, 44) * np.sign(c) * np.abs(c) ** .92
    el = np.where(s > 0, 25 * np.abs(s) ** 1.0, -19 * np.abs(s) ** 1.15)
    return az, el + 5 * c - 4 * np.clip(-c, 0, 1) ** 2


def seam(az):
    """Where closed lids meet."""
    return -5 + 5 * az / 42 - 4 * np.clip(-az / 45, 0, 1.3) ** 2 + 4 * np.clip(az / 39, 0, 1.6) ** 2


def cornea_radius(angle):
    """Radial envelope in metres, with angle in radians from the optical axis."""
    return EYE_R * (1 + .045 * smoothstep(.70, 0, angle))


def eye(rings=16, segments=27):
    # 27 * (2 * 16 - 3) = 783 nondegenerate triangles, within the per-eye budget.
    r = np.radians(np.linspace(0, 112, rings))[:, None]
    a = np.linspace(0, 2 * np.pi, segments + 1)[None]
    d = np.cos(r)[..., None] * GAZE + (np.sin(r) * np.cos(a))[..., None] * OUT + (np.sin(r) * np.sin(a))[..., None] * UP
    # The cornea stands out a little from the ball. Refine the tessellation
    # without changing its envelope, optical axis or eyelid attachment.
    uv = .5 + (r / np.pi)[..., None] * np.stack([np.cos(a), np.sin(a)], -1)
    return sheet(EYE + d * cornea_radius(r)[..., None], np.clip(uv, .01, .99), EYE)


def around_eye(d):
    """Where a direction from the eye lies in the gap that the flesh of the lids leaves open: 0 in the middle, 1 at its edge."""
    d = d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9)
    az, el = (np.degrees(np.arcsin(np.clip(d @ axis, -1, 1))) for axis in (OUT, UP))
    return np.where(d @ GAZE >= 0, np.hypot(az / 56, (el - 3) / 35), 9)


def lid_u(az):
    """Common atlas coordinate: medial canthus at 0, lateral at 1."""
    return np.clip((np.asarray(az) + 44) / 82, 0, 1)


def eye_rim(segments=32):
    """Dark skin around the opening, from its rounded edge out to below the coat."""
    a = np.linspace(0, 2 * np.pi, segments + 1)
    az, el = opening(a)
    grow, rise, shade = np.array([(1.02, -.0004, 0), (1, .0008, .05), (1.05, .0014, .20), (1.13, .0019, .50),
                                  (1.28, .0026, .95), (1.55, .0022, 1), (2.1, -.0030, 1)]).T[..., None]
    points = EYE + on_eye(az * np.minimum(grow, 1.85), el * grow) * (EYE_R + rise)[..., None]
    uv = np.stack(np.broadcast_arrays(lid_u(az), shade), -1)
    return sheet(points, patch("lid")(uv), EYE)


def lid(upper, columns=13, rows=6):
    """Lid sliding between ball and rim. Built shut, then turned open."""
    az = np.linspace(-62, 66, columns)
    s = np.linspace(0, 1, rows)[:, None] ** 1.3
    el = seam(az) + ((46 if upper else -58) - seam(az)) * s
    # The lid rotates about the eye centre. Allow for the corneal bulge
    # throughout the blink, not just the spherical part of the eyeball.
    # Extra margin accounts for the chord error of the triangulated lid.
    radius = cornea_radius(0) + np.where(s < .02, .0005, .0007)
    points = on_eye(np.broadcast_to(az, el.shape), el) * radius[..., None]
    turn = rx(-(LID_CLOSED if upper else LIDLOW_CLOSED))
    uv = np.stack(np.broadcast_arrays(lid_u(az), .10 + .85 * np.minimum(3 * s, 1)), -1)
    return sheet(EYE + points @ turn.T, patch("lid")(uv), EYE)


# ---------------------------------------------------------------- nose

def nostril(q):
    """Comma-shaped opening: a round hole beside the septum that runs out to the side as a slit."""
    a = np.abs(q[..., :1])
    q = np.concatenate([a, q[..., 1:]], -1)
    return np.minimum(capsule(q, (.0100, .6645, .6280), (.0110, .6640, .6070), .0064, .0050),
                      np.minimum(capsule(q, (.0120, .6625, .6240), (.0185, .6605, .6190), .0036, .0024),
                                 capsule(q, (.0185, .6605, .6190), (.0238, .6640, .6110), .0024, .0010)))


def nose_field(p):
    q = np.array(p, np.float32) - SHIFT.astype(np.float32)
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, .6695, .6080), (.0235, .0155, .0185))
    d = smin(d, ellipsoid(q, (.0125, .6630, .6090), (.0115, .0110, .0150)), .006)
    d = smin(d, ellipsoid(q, (0, .6560, .6110), (.0085, .0110, .0135)), .007)
    # Blunt in front, leaning back towards the top.
    d = smax(d, (q[..., 2] - .6215) + .22 * (q[..., 1] - .664), .006)
    return smax(smax(d, -nostril(q), .0014), -capsule(q, (0, .6460, .6245), (0, .6660, .6245), .0012, .0007), .0014)


def nose(triangles=1500):
    v, q = core.surface_nets(nose_field, at(-.028, .640, .586), at(.028, .690, .632), .0011)
    v, q = core.largest_component(v, q)
    return bio.decimate(v, bio.triangles(q, v), triangles)


# ---------------------------------------------------------------- mouth

def lip_path(field, count=41):
    """Points on the skin along the lip line, from the right corner round the front to the left one."""
    angle = np.linspace(-1, 1, count) * np.arctan2(.055, LIP_CORNER - .530)
    direction = np.stack([np.sin(angle), 0 * angle, np.cos(angle)], 1)
    near, far = np.full(count, .02), np.full(count, .12)
    for _ in range(24):
        half = (near + far) / 2
        p = np.array([0, 0, .530]) + direction * half[:, None]
        p[:, 1] = mouth(p[:, 2])
        out = field(p + SHIFT) > 0
        near, far = np.where(out, near, half), np.where(out, half, far)
    return p + SHIFT


def lips(path, full=1.0):
    """Two dark soft rolls along the slit, upper and lower; they meet in a rounded corner. `full` makes them thicker."""
    s = np.linspace(-1, 1, len(path))
    full = full * np.sqrt(np.clip(1 - np.abs(s) ** 9, 0, 1))
    middle = np.exp(-(s / .16) ** 2)
    inward = (np.array([0, 0, .53]) + SHIFT - path) * [1, 0, 1]
    inward /= np.linalg.norm(inward, axis=1, keepdims=True)
    made = []
    for sign, radius in ((1, .0008 - .0002 * middle), (-1, .0013 + .0002 * middle)):
        r = np.maximum(radius * full * (.35 + .65 * np.minimum(lip_shown(path[:, 2] - SHIFT[2]), 1)), .0004)
        stand = sign * (.55 if sign > 0 else .45) * overhang(path[:, 2] - SHIFT[2])
        made.append(tube(path + np.array([0, sign, 0]) * (r * .86)[:, None] + inward * (.0010 - stand)[:, None], r, patch("lip")))
    return made


def arch(theta, wide, long, back):
    return np.stack([wide * np.sin(theta), 0 * theta, back + SHIFT[2] + long * np.cos(theta)], -1)


def tooth(base, tip, radius, bend):
    """Cone that curves towards bend."""
    s = np.linspace(0, 1, 5)[:, None]
    path = base + (tip - base) * s + bend * s * (1 - s) * 4
    return tube(path, radius * np.array([1, .95, .75, .42, .06]), patch("tooth"), 5, up=(0, 0, 1))


def tongue():
    """Flat, with a furrow, lying in the lower jaw."""
    s, a = np.linspace(0, 1, 13)[:, None], np.linspace(0, 2 * np.pi, 13)
    c, h = np.cos(a), np.sin(a)
    wide = .0195 * (.85 + .15 * s) * np.sqrt(np.clip(1 - (np.maximum(s - .55, 0) / .4505) ** 2.6, 0, 1))
    thick = .0062 * np.sqrt(np.clip(1 - (np.maximum(s - .65, 0) / .3505) ** 2, 0, 1))
    x = wide * np.sign(c) * np.abs(c) ** .8
    y = .6205 + .0035 * smoothstep(.1, .6, s) - .008 * smoothstep(.55, 1, s) + .004 * np.sin(np.pi * s) + thick * h
    y = y - .0018 * np.exp(-(x / .0035) ** 2) * (h > 0) * (thick > .003)
    points = np.stack(np.broadcast_arrays(x, y, .492 + .098 * s), -1) + SHIFT
    uv = np.stack(np.broadcast_arrays(s, np.linspace(0, 1, 13)), -1)
    return sheet(points, patch("tongue")(uv), points.mean(1, keepdims=True))


def jaws():
    """Gums, teeth and tongue as (part, joint)."""
    parts = [(tongue(), "tongue")]
    # Per tooth: angle along the arch, length, radius. Three incisors, the canine and four cheek teeth on each side.
    cheek = [(.80, .0045, .0024), (.95, .0060, .0032), (1.10, .0068, .0038), (1.26, .0055, .0040)]
    upper = [(.055, .0060, .0021), (.165, .0060, .0021), (.275, .0064, .0023), (.47, .0135, .0036)] + cheek
    lower = [(.050, .0054, .0020), (.150, .0054, .0020), (.250, .0056, .0021), (.38, .0125, .0035)] + cheek
    for joint, sign, size, teeth in (("head", 1, (.0290, .0770, .522), upper), ("jaw", -1, (.0215, .0660, .522), lower)):
        level = np.array([0, .6215 + (.0105 if sign > 0 else -.0092), 0])
        parts.append((tube(arch(np.linspace(-1.42, 1.42, 25), *size) + level, np.full(25, .0056), patch("gum"), 6), joint))
        for angle, length, radius in teeth:
            for m in (1, -1):
                base = arch(np.array(angle * m), *size) + level - [0, sign * .0030, 0]
                lean = np.array([m * np.sin(angle), 0, np.cos(angle)]) * (.0030 if length > .01 else .0010)
                parts.append((tooth(base, base + lean - [0, sign * length, 0], radius, lean * .6), joint))
    return parts


def jaw_share(z):
    """How far lower lip and mouth floor follow the jaw: not at all in the corner, so it stays closed and round."""
    return smoothstep(LIP_CORNER - .002, LIP_CORNER + .042, z)


def close_corners(points, share):
    """Points at the same spot get the same share, the smallest: roof and floor that touch in the corner may not part there."""
    same = (np.abs(points[:, None] - points[None]) < 2e-5).all(2)
    return np.where(same, share, np.inf).min(1)


def lining(verts, tri, field):
    """Roof, floor and throat of the mouth, growing inwards from the cut edges of the skin; and its share of the jaw."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    used, count = np.unique(np.sort(e, 1), axis=0, return_counts=True)
    rim = {tuple(x) for x in used[count == 1].tolist()}
    e = np.array([x for x in e.tolist() if (min(x), max(x)) in rim])
    index, e = np.unique(e, return_inverse=True)
    lip, e = verts[index] - SHIFT, e.reshape(-1, 2)
    z = lip[:, 2]
    below = lip[:, 1] < mouth(z)
    sign, wide = np.where(below, -1, 1), smoothstep(LIP_CORNER, LIP_CORNER + .03, z)
    rows, uv, share = [lip], [np.stack([lip[:, 0] * 8 + .5, 0 * z], 1)], [below * jaw_share(z)]
    for across, up, along, part, shade in ((.86, .0095, .93, 0, .28), (.55, .0115, .72, 0, .5), (.30, .008, .30, .1, .78), (.12, 0, .10, .5, 1)):
        rows.append(np.stack([lip[:, 0] * across, mouth(z) + sign * up * wide, .488 + (z - .488) * along], 1))
        uv.append(np.stack([lip[:, 0] * 8 + .5, 0 * z + shade], 1))
        share.append(jaw_share(z) * np.where(below, 1 - part, part))
    n, (a, b) = len(lip), e.T
    t = np.concatenate([np.concatenate([np.stack([b, a, a + n], 1), np.stack([b, a + n, b + n], 1)]) + i * n for i in range(len(rows) - 1)])
    v = np.concatenate(rows) + SHIFT
    # Where the head is narrow, keep the pocket below the skin.
    for _ in range(3):
        slope = core.gradient(field, v[n:].astype(np.float32), .002)
        v[n:] -= slope * np.maximum(field(v[n:]) + .007, 0)[:, None]
    t = bio.drop_flat(t, v)
    return (v, t, patch("lining")(np.concatenate(uv))[t.ravel()], smooth_normals(v, t)), close_corners(v, np.concatenate(share))


def cut_mouth(verts, tri):
    """Split the surface along the lip line and part it by a hair, so the jaw can open."""
    q = verts - SHIFT
    lip = q[:, 1] - mouth(q[:, 2])
    near = (np.abs(lip) < .002) & (q[:, 2] > LIP_CORNER - .02)
    verts, lip = verts - np.outer(lip * near, [0, 1, 0]), np.where(near, 0, lip)
    e = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1), axis=0)
    e = e[(lip[e[:, 0]] * lip[e[:, 1]] < 0) & (q[e, 2].min(1) > LIP_CORNER - .02)]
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
    slit = np.nonzero((lip == 0) & (verts[:, 2] - SHIFT[2] > LIP_CORNER))[0]
    copy = np.arange(len(verts))
    copy[slit] = len(verts) + np.arange(len(slit))
    below = lip[tri].min(1) < 0
    tri[below] = copy[tri[below]]
    verts[slit, 1] = mouth(verts[slit, 2] - SHIFT[2])
    part = np.array([0, .0003, 0])
    verts = np.concatenate([verts, verts[slit] - part])
    verts[slit] += part
    return fold(verts), tri


def fold(verts):
    """The upper lip comes forward and the lower one draws back. Points keep their height above the line, which tells the two lips apart."""
    q = verts - SHIFT
    over = q[:, 1] - mouth(q[:, 2])
    out = (q - [0, 0, .53]) * [1, 0, 1]
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    much = np.where(over > 0, .55 * np.exp(-(over / .0110) ** 2), -.45 * np.exp(-(over / .0070) ** 2)) * overhang(q[:, 2])
    moved = q + out * much[:, None]
    moved[:, 1] = np.where(np.abs(much) > 1e-7, mouth(moved[:, 2]) + over, q[:, 1])
    return moved + SHIFT


# ---------------------------------------------------------------- paws

def toes(front):
    """Of each toe, in the frame of its paw: sideways offset at the knuckle and at the tip, and how far ahead the tip is."""
    reach, spread, bow = (.100, 1.12, 4.6) if front else (.140, 1.02, 4.4)
    # The medial digit is shorter; do not make five interchangeable fingers
    # or a symmetric semicircle. Keep the existing maximum reach and spread.
    offsets = (-.048, -.0255, 0, .0255, .050)
    setback = (.008, .002, 0, .001, .002)
    return [(o * spread * .80, o * spread * 1.03, reach - bow * (o * spread) ** 2 - d)
            for o, d in zip(offsets, setback)]


# Provisional digit-specific pad/claw proportions, ordered medial to lateral.
# The shared landmarks above also drive the skin field in bear.py.
DIGIT_SCALE = (.86, .96, 1.0, 1.0, .94)


def paw_place(p, front, m):
    """From the frame of a paw (z ahead, x outwards) to model space."""
    pivot, angle = (WRIST, FORE_OUT) if front else (ANKLE, HIND_OUT)
    c, s = np.cos(angle), np.sin(angle)
    x, z = p[..., 0], p[..., 2]
    return np.stack([m * (pivot[0] + c * x + s * z), p[..., 1], pivot[2] - s * x + c * z], -1)


def pad(x, z, outline, height, floor, rings=5, segments=14):
    """Cushion under a paw, bulging down to the floor."""
    a = np.linspace(0, 2 * np.pi, segments, endpoint=False)
    across, along = outline(a)
    v = [[[x, floor, z]]]
    for b in np.linspace(0, 1.95, rings + 1)[1:]:
        v.append(np.stack([x + across * np.sin(b), np.full(segments, floor + height * pad_profile(b)), z + along * np.sin(b)], 1))
    j = np.arange(segments)
    k = (j + 1) % segments
    t = [np.stack([0 * j, 1 + j, 1 + k], 1)]
    for i in range(rings - 1):
        p, q = 1 + i * segments + j, 1 + i * segments + k
        t += [np.stack([p, p + segments, q], 1), np.stack([q, p + segments, q + segments], 1)]
    return np.concatenate(v), np.concatenate(t)


def pads():
    """All pads of all paws: vertices and triangles in model space."""
    vs, ts, count = [], [], 0
    for front in (True, False):
        parts = [pad(x * 1.01, tip + .001,
                     lambda a: (.0098 * scale * np.cos(a), .0122 * scale * np.sin(a) * (1 - .12 * np.sin(a))),
                     .0058, .0012)
                 for (_, x, tip), scale in zip(toes(front), DIGIT_SCALE)]
        # Main pad: wide, bulging forwards, with a dent behind.
        wide, deep, z = (.0480, .0225, .040) if front else (.0450, .0225, .080)
        parts.append(pad(0, z, lambda a: (wide * np.cos(a), deep * np.sin(a) - .0085 * np.cos(a) ** 2 + .004 * np.cos(3 * a) * (np.sin(a) > 0)),
                         .0066, .0010, 6, 22))
        if not front:
            parts.append(pad(.004, .012, lambda a: (.0165 * np.cos(a), .0150 * np.sin(a)), .0056, .0012))
        for v, t in parts:
            for m in (1, -1):
                vs.append(paw_place(v, front, m)), ts.append((t if m > 0 else t[:, ::-1]) + count)
                count += len(v)
    return np.concatenate(vs), np.concatenate(ts)


def claws():
    """Curved claws from the top front of each toe as (part, joint)."""
    made = []
    for front, joint in ((True, "fingers."), (False, "toes.")):
        for (knuckle, x, tip), scale in zip(toes(front), DIGIT_SCALE):
            path = claw_path(knuckle, x, tip, scale, front)
            v, t, uv, n = tube(path, np.array([.0042, .0043, .0039, .0031, .0019, .0004]) * scale, lambda uv: uv * .98 + .01, 6, (0, 1, .3), 1.15)
            v = paw_place(v, front, 1)
            for side, m in (("L", 1), ("R", -1)):
                made.append((mirror((v, t, uv, smooth_normals(v, t)), m), joint + side))
    return made
