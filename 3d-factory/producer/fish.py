"""Silver Arctic char: lofted body, thin curved ray fins, travelling-wave swimming rig."""
import numpy as np

import blender_io as bio
import core
from core import fbm, mix, noise, smoothstep
from rig import Pose, limit, rx, ry, rz

# Station along the body (0 nose, 1 tail root), half height above / below the axis, half width, axis lift.
STATIONS = np.array([
    [0.000, .0034, .0034, .0030, -.0030], [0.012, .0092, .0086, .0070, -.0026], [0.035, .0150, .0136, .0108, -.0020],
    [0.075, .0212, .0192, .0148, -.0012], [0.130, .0276, .0258, .0186, -.0005], [0.200, .0336, .0326, .0217, .0000],
    [0.300, .0396, .0396, .0240, .0000], [0.420, .0424, .0428, .0243, .0000], [0.540, .0398, .0396, .0222, .0004],
    [0.660, .0326, .0316, .0174, .0010], [0.780, .0232, .0220, .0116, .0015], [0.870, .0176, .0166, .0076, .0018],
    [0.940, .0156, .0150, .0042, .0020], [1.000, .0146, .0142, .0008, .0020]])
NOSE, ROOT, TIP = .205, -.175, -.240
EYE_T, EYE_AROUND, EYE_R = .083, .395, .0059


def stations(t):
    """Smooth (Hermite) profile through the stations."""
    x, y = STATIONS[:, 0], STATIONS[:, 1:]
    slope = np.gradient(y, x, axis=0)
    i = np.clip(np.searchsorted(x, t, "right") - 1, 0, len(x) - 2)
    h = (x[i + 1] - x[i])[..., None]
    f = ((t - x[i]) / h[..., 0])[..., None]
    out = ((1 + 2 * f) * (1 - f) ** 2 * y[i] + f * (1 - f) ** 2 * h * slope[i]
           + f * f * (3 - 2 * f) * y[i + 1] + f * f * (f - 1) * h * slope[i + 1])
    return np.moveaxis(out, -1, 0)


def gill_edge(around):
    """Station of the free rear edge of the gill cover: furthest back at mid flank."""
    return .243 - .150 * (around - .60) ** 2 - .16 * np.maximum(around - .74, 0)


def mouth(t, y):
    """Signed height above the mouth line, and how much of the line exists at this station."""
    return y + .0036 + .0085 * smoothstep(.0, .10, t) + .004 * smoothstep(.06, .115, t), smoothstep(.0, .007, t) * smoothstep(.118, .088, t)


def skin(t, around, side):
    """Body surface: around runs 0 (back) to 1 (belly); side is +-1. Includes the sculpted head."""
    t, around, side = np.broadcast_arrays(*(np.asarray(x, float) for x in (t, around, side)))
    up, down, wide, lift = stations(t)
    s, c = np.sin(np.pi * around), np.cos(np.pi * around)
    y = np.where(c > 0, up, down) * c + lift
    edge = gill_edge(around)
    cover = smoothstep(.13, .235, t) * smoothstep(edge + .013, edge, t) * smoothstep(.16, .34, around) * smoothstep(1, .90, around)
    above, exists = mouth(t, y)
    lip = exists * (.0007 * np.exp(-((above - .0022) / .0016) ** 2) - .0013 * np.exp(-(above / .0011) ** 2)
                    + .0004 * np.exp(-((above + .0024) / .0016) ** 2))
    far = np.hypot((t - EYE_T) * (NOSE - ROOT), (around - EYE_AROUND) * np.pi * (up + wide) / 2) / EYE_R
    socket = .0007 * np.exp(-((far - 1.12) / .20) ** 2)
    push = .0013 * cover + lip + socket
    return np.stack([side * (wide * np.abs(s) ** 1.06 + s * push), y + c * push, NOSE + (ROOT - NOSE) * t], -1)


def loft(rings=78, segments=60):
    # Rings are packed on the head, where the sculpting is.
    k = np.linspace(0, 1, rings)
    t = np.interp(k, *np.array([[0, .04, .43, 1], [0, .012, .262, 1]]))
    t = np.convolve(np.pad(t, 4, "reflect", reflect_type="odd"), np.ones(9) / 9, "valid")
    t = (t - t[0]) / (t[-1] - t[0])
    a = np.linspace(0, 1, segments + 1)  # start and end on the belly seam
    v = skin(t[:, None], np.abs(a - .5) * 2, np.where(a < .5, -1, 1)).reshape(-1, 3)
    uv = np.stack(np.broadcast_arrays(a, .994 - .988 * t[:, None]), -1).reshape(-1, 2)
    w = segments + 1
    i, j = np.meshgrid(np.arange(rings - 1), np.arange(segments), indexing="ij")
    q = np.stack([i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j], -1).reshape(-1, 4)
    return v, q, uv, w


# Atlas columns of the fin texture: paired and anal fins, dorsal and adipose, caudal.
TAIL_BASE = (.27, .34, .35)
PAIRED, DORSAL, CAUDAL = (.0, .32, 12), (.32, .60, 13), (.60, 1., 22)


def fin(root, lead, trail, lengths, sweep, camber, strip, thickness=.0011, rows=7, per_ray=2):
    """Thin two-sided fan of rays: curved outline, swept and cambered sheet, edges tapering to nothing."""
    root, lead, trail, sweep = (np.asarray(x, float) for x in (root, lead, trail, sweep))
    x0, x1, rays = strip
    u, h = np.linspace(0, 1, rays * per_ray + 1), np.linspace(0, 1, rows)[:, None, None]
    along = lambda table: np.stack([np.interp(u, np.linspace(0, 1, len(table)), c) for c in np.asarray(table, float).T], -1)
    soft = lambda x: np.stack([np.convolve(np.pad(c, 2, "reflect", reflect_type="odd"), [.1, .25, .3, .25, .1], "valid") for c in x.T], -1)
    base = soft(along(root))
    ray = lead + (trail - lead) * u[:, None]
    ray /= np.linalg.norm(ray, axis=1, keepdims=True)
    length = soft(along(np.asarray(lengths, float)[:, None])) * (1 - .014 * np.cos(np.pi * rays * u) ** 2)[:, None]
    g = base + ray * length * h + sweep * length * h ** 2
    across = np.cross(base[-1] - base[0], ray[len(u) // 2])
    across /= np.linalg.norm(across)
    g = g + across * camber * length * (np.sin(np.pi * u)[:, None] * h ** 1.5 - .5 * h ** 2)
    n = np.cross(np.gradient(g, axis=1), np.gradient(g, axis=0))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Rays stand slightly proud of the membrane; the leading edge is a stiff rounded spine.
    body = np.minimum(1, np.minimum(u / .05, (1 - u) / .12))[:, None]
    half = thickness * body * ((1 - h) ** 1.4 + .10 * (1 - h))
    count = rows * len(u)
    v = np.concatenate([(g + n * half).reshape(-1, 3), (g - n * half).reshape(-1, 3)])
    w = len(u)
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(w - 1), indexing="ij")
    q = np.stack([i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j], -1).reshape(-1, 4)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    p = g.reshape(-1, 3)[tri[0]]
    if np.cross(p[1] - p[0], p[2] - p[0]) @ n[0, 0] < 0:
        tri = tri[:, ::-1]
    uv = np.stack(np.broadcast_arrays(x0 + (x1 - x0) * (.04 + .92 * u), .02 + .96 * h[..., 0]), -1).reshape(-1, 2)
    return (v, np.concatenate([tri, tri[:, ::-1] + count]), np.concatenate([uv, uv]),
            np.concatenate([n.reshape(-1, 3), -n.reshape(-1, 3)]), np.tile(np.repeat(h.ravel(), w), 2))


def body_maps(size=1024):
    """Side in u (0 and 1 belly, .5 back), nose at the top of v."""
    y, x = np.meshgrid((np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing="ij")
    t = np.clip((y - .006) / .988, 0, 1)
    around, side = np.abs(x - .5) * 2, np.sign(x - .5)
    p = skin(t, around, side)
    blotch, fine = fbm(p * 34, 3, 5), noise(p * 900, 6)
    edge = gill_edge(around)
    head = smoothstep(.004, -.006, t - edge - .02 * smoothstep(.4, .0, around))
    scaly = (1 - head) * smoothstep(1.0, .95, t)
    # Tiny overlapping salmonid scales; they only catch the light, they do not draw a net.
    up, down, wide, _ = stations(t)
    circ = np.pi * (up + down + 2 * wide) / 4
    pitch = .0030
    row = t * (NOSE - ROOT) / (pitch * .62)
    r = np.floor(row)
    col = around * circ / pitch + (r % 2) * .5
    dome = np.sqrt(np.clip(1 - ((col - np.floor(col) - .5) * 1.8) ** 2 - ((1 - row + r) * .78) ** 2, 0, 1))
    back = mix((.075, .125, .135), (.125, .195, .200), .5 + blotch)
    flank = mix((.60, .66, .67), (.74, .78, .77), .5 + blotch)
    color = mix(back, flank, smoothstep(.17, .47, around + .05 * blotch))
    color = mix(color, (.80, .74, .69), smoothstep(.56, .74, around) * .8 * (1 - head))
    color = mix(color, (.90, .90, .87), smoothstep(.72, .92, around))
    # Cheek and gill cover are brighter plates with a dark crown.
    color = mix(color, (.74, .77, .75), head * smoothstep(.30, .46, around) * .6)
    # Pale spots of uneven size, denser towards the back.
    spots = np.zeros_like(t)
    for layer, cell in enumerate((.017, .012)):
        g = np.stack([side * around * circ / cell, t * (NOSE - ROOT) / cell], -1)
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                k = np.floor(g) + [ox, oy]
                key = np.stack([k[..., 0] + .5, k[..., 1] + .5, 0 * t + 9 * layer], -1)
                center = k + .5 + .42 * np.stack([noise(key, 21), noise(key, 22)], -1)
                radius = .13 + .07 * noise(key, 24)
                keep = noise(key, 23) > (-.15 if layer == 0 else .25)
                spots = np.maximum(spots, keep * smoothstep(radius + .05, radius - .05, np.linalg.norm(g - center, axis=-1)))
    spots = spots * scaly * smoothstep(.70, .50, around) * smoothstep(.02, .10, around)
    color = mix(color, (.80, .76, .66), spots * mix(.42, .60, smoothstep(.5, .2, around)))
    line = np.exp(-(((around - .47 - .04 * smoothstep(.5, .2, t)) * circ) / .0005) ** 2) * scaly
    behind = smoothstep(.003, .009, t - edge) * smoothstep(.034, .009, t - edge) * smoothstep(.20, .36, around) * smoothstep(.99, .88, around)
    cheek = np.exp(-((t - edge + .062 + .05 * (around - .6)) / .0028) ** 2) * smoothstep(.36, .46, around) * smoothstep(.86, .72, around)
    above, exists = mouth(t, p[..., 1])
    gape = np.exp(-(above / .0011) ** 2) * exists
    far = np.hypot((t - EYE_T) * (NOSE - ROOT), (around - EYE_AROUND) * np.pi * (up + wide) / 2) / EYE_R
    ring = np.exp(-((far - 1.02) / .10) ** 2)
    nostril = np.exp(-(np.hypot((t - .036) * .38, (around - .30) * .040) / .0010) ** 2)
    dark = np.clip(.34 * behind + .10 * cheek + .62 * gape + .55 * ring + .7 * nostril + .14 * line, 0, 1)
    color = mix(color, (.050, .058, .060), dark)
    # The skin runs out over the base of the tail rays in their own colour.
    color = mix(color, TAIL_BASE, smoothstep(.90, .99, t + .02 * np.cos(np.pi * around * 2)))
    color = color * (1 + scaly * (.10 * dome - .06) + .06 * fbm(p * 130, 2, 8))[..., None]
    silver = smoothstep(.24, .46, around) * smoothstep(.98, .72, around)
    metal = np.clip((.34 * silver * (1 - .5 * spots)) * mix(1, .7, head) * (1 - dark), 0, 1)
    rough = np.clip(.31 - .05 * dome * scaly + .04 * fbm(p * 130, 2, 8) + .10 * smoothstep(.35, .05, around) + .2 * dark, .15, 1)
    occ = np.clip(1 - .55 * behind - .6 * gape - .15 * cheek, 0, 1)
    relief = (scaly * dome * .00008 - cheek * .00022 - gape * .0005 - line * .00006
              - nostril * .0004 + fine * .000004)
    normal = core.normal_from_height(relief, np.ones(t.shape, bool), p)
    return core.to8(color), core.to8(core.halve(np.stack([occ, rough, metal], -1))), core.encode_normal(normal)


def fin_maps(size=1024):
    """Soft branching rays under a thin membrane; fleshy base blending into the skin colour."""
    y, x = np.meshgrid(1 - (np.arange(size // 2) + .5) / (size // 2), (np.arange(size) + .5) / size, indexing="ij")
    h = np.clip((y - .02) / .96, 0, 1)
    color, relief = np.zeros((*x.shape, 3), np.float32), np.zeros_like(x)
    palettes = ((PAIRED, (.70, .66, .61), (.60, .46, .39), (.72, .59, .51)),
                (DORSAL, (.11, .17, .18), (.20, .27, .275), (.34, .395, .38)),
                (CAUDAL, TAIL_BASE, (.27, .33, .335), (.42, .455, .44)))
    for (x0, x1, rays), base, web, ray in palettes:
        inside = (x >= x0) & (x < x1)
        u = np.clip(((x - x0) / (x1 - x0) - .04) / .92, 0, 1)
        wobble = u + .004 * noise(np.stack([u * 9, h * 5, 0 * u], -1), 7)
        whole = np.abs(np.sin(np.pi * rays * wobble)) ** 3
        fork = np.abs(np.sin(2 * np.pi * rays * wobble + .0)) ** 3
        bony = whole * smoothstep(.75, .35, h) + fork * smoothstep(.35, .75, h) * .75
        joints = .5 + .5 * np.cos(h * 2 * np.pi * 34)
        c = mix(web, ray, np.clip(bony * (.75 + .25 * joints) + .15 * noise(np.stack([u * 7, h * 6, 0 * u], -1), 9), 0, 1))
        c = mix(c, base, smoothstep(.34, .02, h))
        c = c * (1 - .12 * smoothstep(.55, 1, h))[..., None]
        if base == (.70, .66, .61):  # the white leading edge that marks char
            c = mix(c, (.93, .93, .90), smoothstep(.085, .045, u) * smoothstep(.0, .2, h))
        color[inside] = c[inside]
        relief[inside] = (bony * (.00016 + .00004 * joints) * smoothstep(.0, .25, h) * (1 - .4 * h))[inside]
    pos = np.stack([x * .16, y * .055, 0 * x], -1)
    return core.to8(np.clip(color, 0, 1)), core.encode_normal(core.normal_from_height(relief, np.ones(x.shape, bool), pos))


def eye(side, rings=6, segments=20):
    """Shallow cornea that follows the skin and meets it below the socket rim."""
    r = np.concatenate([[0], np.repeat(np.linspace(0, 1, rings + 1)[1:], segments)])
    a = np.concatenate([[0], np.tile(np.arange(segments) * 2 * np.pi / segments, rings)])
    up, _, wide, _ = stations(np.array(EYE_T))
    across = np.pi * (up + wide) / 2
    s, f = r * np.cos(a) * EYE_R, r * np.sin(a) * EYE_R
    p = skin(EYE_T - f / (NOSE - ROOT), EYE_AROUND - s / across, side)
    e = 1e-3
    out = np.cross(skin(EYE_T - e, EYE_AROUND, side) - skin(EYE_T + e, EYE_AROUND, side),
                   skin(EYE_T, EYE_AROUND - e, side) - skin(EYE_T, EYE_AROUND + e, side))
    out *= side * np.sign(out[0] or 1) / np.linalg.norm(out)
    v = p + out * (.0024 * (1 - r * r) - .0007 * r ** 4)[:, None]
    tri = [(0, 1 + j, 1 + (j + 1) % segments) for j in range(segments)]
    for i in range(rings - 1):
        for j in range(segments):
            b, c = 1 + i * segments + j, 1 + i * segments + (j + 1) % segments
            tri += [(b, b + segments, c + segments), (b, c + segments, c)]
    tri = np.array(tri)
    if np.cross(v[tri[0, 1]] - v[tri[0, 0]], v[tri[0, 2]] - v[tri[0, 0]]) @ out < 0:
        tri = tri[:, ::-1]
    uv = np.stack([.5 + .47 * f / EYE_R, .5 + .47 * s / EYE_R], 1)
    return v, tri, uv, vertex_normals(v, tri)


def eye_map(size=128):
    y, x = np.meshgrid(1 - (np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing="ij")
    f, s = (x - .5) / .47, (y - .5) / .47
    r, a = np.hypot(f, s), np.arctan2(s, f)
    fibre = fbm(np.stack([np.cos(a) * 5, np.sin(a) * 5, r * 3], -1), 3, 31)
    iris = mix((.40, .37, .28), (.66, .63, .52), np.clip(.5 + .6 * fibre, 0, 1))
    iris = mix(iris, (.20, .22, .20), smoothstep(.25, 1, s) * .75)
    iris = mix(iris, (.80, .72, .47), np.exp(-((r - .60) / .05) ** 2) * .6)
    iris = mix(iris, (.03, .035, .04), smoothstep(.82, .98, r))
    pupil = np.hypot(f - .05 * (f > 0) * (1 - np.abs(s)), s)
    return core.to8(mix(iris, (.004, .005, .007), smoothstep(.56, .50, pupil)))


def vertex_normals(v, tri):
    edge = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, tri[:, k], edge)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


SPINE_Z = [.095, .040, -.015, -.070, -.120, -.168, -.205]
CHAIN = ["spine1", "spine2", "spine3", "spine4", "spine5", "tail", "tail.tip"]
ENDS = SPINE_Z + [TIP]


def skeleton():
    p = lambda z: np.array([0, 0, z])
    bones = {"root": (p(0), p(.03), None), "head": (p(.095), p(NOSE), "root")}
    up = "root"
    for name, a, b in zip(CHAIN, ENDS, ENDS[1:]):
        bones[name] = (p(a), p(b), up)
        up = name
    for side, m in (("L", 1), ("R", -1)):
        bones["pectoral." + side] = (skin(.268, .76, m), skin(.268, .76, m) + [m * .030, -.020, -.030], "root")
    return bones


def body_weights(v, names):
    chain = ["head"] + CHAIN
    centers = np.array([.120] + [(a + b) / 2 for a, b in zip(ENDS, ENDS[1:])])
    w = np.zeros((len(v), len(names)))
    for i, bone in enumerate(chain):
        w[:, names.index(bone)] = np.interp(v[:, 2], centers[::-1], np.eye(len(chain))[i][::-1])
    return limit(np.maximum(w, 0) + 1e-12)


def clips(bones):
    tau, size = 2 * np.pi, NOSE - TIP

    def bend(phase, amplitude, curl=0.0, arch=0.0, pitch=0.0, flare=0.0, scull=0.0, roll=0.0):
        """Fit the spine to a travelling wave whose amplitude is least behind the head and greatest at the tail."""
        def midline(z):
            s = (NOSE - z) / size
            return amplitude * size * (.022 - .085 * s + .165 * s * s) * np.sin(phase - tau * s / .95)

        def yaw(front, rear):
            return np.arctan2(midline(front) - midline(rear), front - rear) + curl * ((NOSE - (front + rear) / 2) / size - .40)
        p = Pose(bones)
        body = rx(pitch) @ rz(roll)
        p.set("root", rot=body, offset=body @ np.array([midline(SPINE_Z[0]), 0, 0]))
        p.set("head", rot=body @ ry(yaw(NOSE, SPINE_Z[0])) @ rx(arch * .35))
        for i, name in enumerate(CHAIN):
            p.set(name, rot=body @ ry(yaw(ENDS[i], ENDS[i + 1])) @ rx(-arch * (i - .5) / 6))
        for side, m in (("L", 1), ("R", -1)):
            p.set("pectoral." + side, local=rz(m * flare) @ rx(scull) @ ry(-m * .25 * flare))
        return p.finish()

    # Two tail beats per loop; the pectorals trim once.
    swim = [bend(2 * tau * t, 1.0, flare=.10 + .10 * np.sin(tau * t), scull=.10 * np.sin(tau * t + 1.1), roll=.035 * np.sin(2 * tau * t + .6))
            for t in np.linspace(0, 1, 25)]
    swim[-1] = swim[0]

    def leap(t):
        burst = float(np.exp(-((t - .06) / .13) ** 2))
        air = float(smoothstep(.10, .30, t) * smoothstep(1.0, .74, t))
        thrash = air * float(np.sin(tau * 1.75 * (t - .16)))
        phase = tau * (4.2 * t - 1.1 * t * t)
        return bend(phase, .45 + 1.25 * burst + .25 * air, curl=.95 * thrash, arch=.55 * air,
                    pitch=-.95 + 1.9 * float(smoothstep(.10, .96, t)), flare=.75 * air, scull=-.25 * air, roll=.38 * float(np.sin(np.pi * t)) ** 2)
    return {"swim": swim, "leap": [leap(t) for t in np.linspace(0, 1, 30)]}


def fins():
    """(geometry, bone that carries the outer part) for every fin."""
    back = lambda t: skin(t, 0, 1) - [0, .0022, 0]
    belly = lambda t: skin(t, 1, 1) + [0, .0022, 0]
    rows = [
        (fin([(0, .0150, -.156), (0, .0125, -.166), (0, .002, -.171), (0, -.0085, -.166), (0, -.0110, -.156)],
             (0, .66, -.75), (0, -.66, -.75), [.078, .092, .076, .060, .052, .060, .076, .092, .078], (0, 0, -.05), .0, CAUDAL, .0012, 9), None),
        (fin([back(t) for t in np.linspace(.43, .585, 5)], (0, .86, -.51), (0, .50, -.86),
             [.026, .044, .045, .037, .029, .023, .019], (0, -.06, -.26), .05, DORSAL, .0011), None),
        (fin([back(t) for t in np.linspace(.835, .868, 3)], (0, .62, -.78), (0, .30, -.95),
             [.010, .019, .020, .013], (0, -.10, -.25), .0, (*DORSAL[:2], 4), .0011, 5), None),
        (fin([belly(t) for t in np.linspace(.715, .815, 4)], (0, -.80, -.60), (0, -.42, -.90),
             [.022, .036, .034, .026, .019, .015], (0, .06, -.24), .04, PAIRED, .0010), None)]
    for m, side in ((1, "L"), (-1, "R")):
        inside = lambda t, a: skin(t, a, m) * [.86, .95, 1]
        rows.append((fin([inside(.258, .70), inside(.264, .755), inside(.274, .81)], (m * .74, -.22, -.63), (m * .30, -.58, -.76),
                         [.036, .055, .056, .047, .036, .026], (m * -.10, -.06, -.16), m * .10, PAIRED, .0012, 8), "pectoral." + side))
        rows.append((fin([inside(.525, .84), inside(.542, .87), inside(.560, .90)], (m * .55, -.55, -.63), (m * .12, -.52, -.84),
                         [.022, .035, .035, .028, .019], (m * -.08, .02, -.18), m * .08, (*PAIRED[:2], 9), .0010, 6), None))
    return rows


def joined(parts):
    """Merge (vertices, triangles, per-vertex uv, normals) parts into mesh_object arguments."""
    base = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
    tri = np.concatenate([p[1] + b for p, b in zip(parts, base)])
    return np.concatenate([p[0] for p in parts]), tri, np.concatenate([p[2] for p in parts])[tri.ravel()], np.concatenate([p[3] for p in parts])


def build():
    bio.reset()
    verts, quads, uv, w = loft()
    tri = bio.triangles(quads, verts)
    # Close the snout and tail root with shallow fans.
    last, count = len(verts) - w, len(verts)
    ends = np.array([[0, STATIONS[0, 4], NOSE + .0012], [0, STATIONS[-1, 4], ROOT - .0006]])
    j = np.arange(w - 1)
    tri = np.concatenate([tri, np.stack([j + 1, j, 0 * j + count], 1), np.stack([last + j, last + j + 1, 0 * j + count + 1], 1)])
    corner = np.concatenate([uv, [[0, 1], [0, 0]]])[tri]
    corner[-2 * len(j):, 2, 0] = np.tile((j + .5) / len(j), 2)
    verts = np.concatenate([verts, ends])
    edge = np.cross(verts[tri[:, 1]] - verts[tri[:, 0]], verts[tri[:, 2]] - verts[tri[:, 0]])
    if (edge * (verts[tri].mean(1) * [1, 1, 0])).sum(1).mean() < 0:
        tri, corner = tri[:, ::-1], corner[:, ::-1]
    normals = vertex_normals(verts, tri)
    first, final = np.arange(0, last + 1, w), np.arange(w - 1, last + w, w)
    normals[first] = normals[final] = normals[first] + normals[final]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    bones = skeleton()
    rig = bio.armature("Fish rig", bones)
    names = [n for n in bones if n != "root"]
    body = bio.mesh_object("Fish body", verts, tri, corner.reshape(-1, 2), normals)
    body.data.materials.append(bio.material("fish-skin", *body_maps(), quality=85))
    bio.bind(body, rig, names, body_weights(verts, names))

    rows, weights = fins(), []
    for (v, _, _, _, height), bone in rows:
        weight = body_weights(v, names)
        if bone:
            lift = smoothstep(.0, .30, height)[:, None]
            weight = weight * (1 - lift) + lift * np.eye(len(names))[names.index(bone)]
        weights.append(limit(weight))
    obj = bio.mesh_object("Fish fins", *joined([g for g, _ in rows]))
    base, normal = fin_maps()
    obj.data.materials.append(bio.material("fish-fin", base, normal=normal, roughness=.40, quality=84))
    bio.bind(obj, rig, names, np.concatenate(weights))

    parts = joined([eye(1), eye(-1)])
    eyes = bio.mesh_object("Fish eyes", *parts)
    eyes.data.materials.append(bio.material("fish-eye", eye_map(), roughness=.07))
    bio.bind(eyes, rig, names, np.tile(np.eye(len(names))[names.index("head")], (len(parts[0]), 1)))
    bio.animate(rig, clips(bones))
    return {"origin": "center", "collision": None}
