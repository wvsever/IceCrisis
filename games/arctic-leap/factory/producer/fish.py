"""Silver Arctic fish: lofted body, membranous fins, six-joint swimming rig."""
import numpy as np

import blender_io as bio
import core
from core import fbm, mix, noise, smoothstep
from rig import Pose, limit, rx, ry, rz

LENGTH = .46
# Station along the body (0 nose, 1 tail root), half height above / below the axis, half width, axis lift.
STATIONS = np.array([
    [0.000, .0060, .0060, .0050, -.0010], [0.020, .0150, .0145, .0112, -.0010], [0.060, .0225, .0215, .0162, -.0008],
    [0.120, .0300, .0290, .0205, .0000], [0.200, .0390, .0385, .0250, .0000], [0.300, .0450, .0460, .0275, .0000],
    [0.420, .0460, .0480, .0270, .0000], [0.540, .0420, .0430, .0240, .0004], [0.660, .0335, .0330, .0185, .0010],
    [0.780, .0225, .0215, .0120, .0015], [0.880, .0150, .0145, .0075, .0020], [0.960, .0135, .0135, .0050, .0020],
    [1.000, .0145, .0145, .0036, .0020]])
NOSE, ROOT = .205, -.175


def station(t):
    return [np.interp(t, STATIONS[:, 0], STATIONS[:, k]) for k in range(1, 5)]


def smooth_station(t):
    """Average nearby samples so the loft has no visible segment breaks."""
    offsets = np.linspace(-.035, .035, 9)
    scale = np.clip(np.minimum(t, 1 - t) / .035, 0, 1)
    return [np.mean([station(np.clip(t + o * scale, 0, 1))[k] for o in offsets], 0) for k in range(4)]


def loft(rings=76, segments=40):
    t = np.linspace(0, 1, rings) ** 1.12
    up, down, wide, lift = smooth_station(t)
    a = np.linspace(0, 2 * np.pi, segments + 1)  # start and end on the belly seam
    s, c = -np.sin(a), -np.cos(a)
    height = np.where(c > 0, up[:, None], down[:, None])
    # Slightly keeled back and belly rather than a plain ellipse.
    x = wide[:, None] * np.sign(s) * np.abs(s) ** 1.08
    y = height * c + lift[:, None]
    z = (NOSE + (ROOT - NOSE) * t)[:, None] + 0 * x
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    uv = np.stack(np.broadcast_arrays(a / (2 * np.pi), .994 - .988 * t[:, None]), -1).reshape(-1, 2)
    w = segments + 1
    i, j = np.meshgrid(np.arange(rings - 1), np.arange(segments), indexing="ij")
    q = np.stack([i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j], -1).reshape(-1, 4)
    return v, q, uv, t, a


def fin(root_a, root_b, tip_a, tip_b, bulge, rows=7, cols=9, thickness=.0007):
    """Two-sided ray fin between a root edge and a free edge."""
    root_a, root_b, tip_a, tip_b, bulge = (np.asarray(x, float) for x in (root_a, root_b, tip_a, tip_b, bulge))
    u, h = np.linspace(0, 1, cols), np.linspace(0, 1, rows)
    base = root_a + (root_b - root_a) * u[:, None]
    tip = tip_a + (tip_b - tip_a) * u[:, None] + bulge * np.sin(np.pi * u)[:, None]
    g = base[None] + (tip - base)[None] * h[:, None, None]
    normal = np.cross(root_b - root_a, (tip_a + tip_b) / 2 - (root_a + root_b) / 2)
    normal /= np.linalg.norm(normal)
    taper = thickness * (1 - .85 * h)[:, None, None]
    v = np.concatenate([(g + normal * taper).reshape(-1, 3), (g - normal * taper).reshape(-1, 3)])
    n = np.concatenate([np.repeat(normal[None], rows * cols, 0), np.repeat(-normal[None], rows * cols, 0)])
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing="ij")
    q = np.stack([i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j], -1).reshape(-1, 4)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    p = v[tri[0]]
    if np.cross(p[1] - p[0], p[2] - p[0]) @ normal < 0:
        tri = tri[:, ::-1]
    tri = np.concatenate([tri, tri[:, ::-1] + rows * cols])
    uv = np.stack(np.meshgrid(u, h), -1).reshape(-1, 2)
    return v, tri, np.concatenate([uv, uv]), n


def body_maps(size=1024):
    """Side in u (0 and 1 belly, .5 back), nose at the top of v."""
    y, x = np.meshgrid((np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing="ij")
    along = y  # 0 nose .. 1 tail root
    around = np.abs(x - .5) * 2  # 0 back .. 1 belly
    side = np.sign(x - .5)
    circ = np.interp(along, STATIONS[:, 0], np.pi * (STATIONS[:, 1] + STATIONS[:, 3]) * 1.02) / 2
    length = NOSE - ROOT
    # Overlapping scales in physical units.
    pitch = .0042
    row = along * length / (pitch * .62)
    r = np.floor(row)
    col = around * circ / pitch + (r % 2) * .5
    cx, cy = col - np.floor(col) - .5, row - r
    dome = np.sqrt(np.clip(1 - (cx * 1.9) ** 2 - ((1 - cy) * .78) ** 2, 0, 1))
    head = smoothstep(.235, .215, along + .020 * np.cos((around - .55) * 4))
    tail = smoothstep(.93, 1.0, along)
    scaly = (1 - head) * (1 - tail)
    p3 = np.stack([side * around * circ * 60, along * length * 60, 0 * x], -1)
    blotch = fbm(p3 * .55, 3, 5)
    fine = noise(p3 * 14, 6)
    back = mix((.115, .185, .205), (.17, .27, .28), np.clip(.5 + blotch, 0, 1))
    flank = mix((.56, .64, .67), (.72, .77, .78), np.clip(.5 + blotch, 0, 1))
    belly = np.array([.90, .91, .89])
    color = mix(back, flank, smoothstep(.22, .46, around + .04 * blotch))
    color = mix(color, belly, smoothstep(.62, .88, around))
    line = np.exp(-((around - .50 - .03 * np.sin(along * 3)) / .008) ** 2) * scaly
    color = mix(color, (.22, .29, .31), line * .55)
    cell = np.stack([np.floor(p3[..., 0] * .55), np.floor(p3[..., 1] * .5), 0 * x], -1)
    jitter = np.stack([noise(cell + .5, 21), noise(cell + .5, 22)], -1) * .28
    spot_d = np.hypot(p3[..., 0] * .55 - cell[..., 0] - .5 - jitter[..., 0], p3[..., 1] * .5 - cell[..., 1] - .5 - jitter[..., 1])
    spots = smoothstep(.22, .13, spot_d) * (noise(cell + .5, 23) > .05) * smoothstep(.62, .45, around) * scaly
    color = mix(color, (.80, .80, .70), spots * .38)
    color = color * (1 + scaly * (.16 * dome - .10) + .03 * fine)[..., None]
    # Gill cover, mouth and eye.
    gill = np.exp(-((along - .222 + .020 * np.cos((around - .55) * 4)) / .0032) ** 2) * smoothstep(.22, .32, around)
    color = mix(color, (.10, .11, .12), gill * .75)
    mouth_line = np.exp(-((around - .60 - 1.6 * along) / .035) ** 2) * smoothstep(.080, .066, along) * smoothstep(.010, .020, along)
    color = mix(color, (.10, .09, .09), mouth_line * .8)
    metal = np.clip(.62 * smoothstep(.25, .5, around) * smoothstep(.95, .7, around) * scaly + .25 * head * (around > .3), 0, 1)
    rough = np.clip(.30 - .06 * dome * scaly + .05 * fine + .10 * smoothstep(.4, .1, around), .15, 1)
    occ = np.clip(1 - .5 * gill - .5 * mouth_line - .12 * (1 - dome) * scaly, 0, 1)
    relief = scaly * dome * .00022 - gill * .0011 - mouth_line * .0009 + fine * .00002
    du = np.maximum(circ * 2 / size, 1e-6)
    sx = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)) / (2 * du)
    sy = np.gradient(relief, length / size, axis=0)
    n = np.stack([-np.clip(sx, -1, 1), np.clip(sy, -1, 1), np.ones_like(sx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return core.to8(np.clip(color, 0, 1)), core.to8(np.stack([occ, rough, metal], -1)), core.encode_normal(n)


def fin_map(size=512):
    v, u = np.meshgrid(1 - (np.arange(size) + .5) / size, (np.arange(size) + .5) / size, indexing="ij")
    ray = np.abs(np.sin(np.pi * u * 13)) ** .7
    color = mix((.27, .33, .34), (.52, .57, .57), np.clip(ray * .7 + v * .35, 0, 1))
    color = mix(color, (.80, .82, .80), smoothstep(.10, .02, u) * .7)
    split = smoothstep(.80, 1.0, v) * (1 - ray)
    fray = .985 - .05 * np.abs(noise(np.stack([u * 40, 0 * u, 0 * u], -1), 8))
    alpha = (split < .55) & (v < fray)
    return core.to8(np.concatenate([np.clip(color, 0, 1), alpha[..., None]], -1))


SPINE_Z = [.095, .040, -.015, -.070, -.120, -.170]


def skeleton():
    p = lambda z: np.array([0, 0, z])
    bones = {"root": (p(0), p(.03), None), "head": (p(.095), p(.205), "root")}
    up = "root"
    for i in range(len(SPINE_Z) - 1):
        bones["spine%d" % (i + 1)] = (p(SPINE_Z[i]), p(SPINE_Z[i + 1]), up)
        up = "spine%d" % (i + 1)
    bones["tail"] = (p(-.170), p(-.245), up)
    for side, m in (("L", 1), ("R", -1)):
        bones["pectoral." + side] = (np.array([m * .021, -.020, .112]), np.array([m * .060, -.040, .070]), "root")
    return bones


def body_weights(v, names):
    z = v[:, 2]
    w = np.zeros((len(v), len(names)))
    chain = ["head", "spine1", "spine2", "spine3", "spine4", "spine5", "tail"]
    centers = np.array([.120, .066, .012, -.043, -.095, -.145, -.195])
    for i, bone in enumerate(chain):
        d = np.interp(z, centers[::-1], np.eye(len(chain))[i][::-1])
        w[:, names.index(bone)] = d
    return limit(np.maximum(w, 0) + 1e-12)


def clips(bones):
    tau = 2 * np.pi

    def bend(phase, amplitude, wave, curl=0.0, pitch=0.0, flare=0.0, offset=(0, 0, 0), roll=0.0):
        p = Pose(bones)
        p.set("root", rot=rx(pitch) @ rz(roll), offset=np.array(offset, float))
        head = .18 * amplitude * np.sin(phase + .6)
        p.set("head", local=ry(head + curl * .35))
        for i in range(5):
            gain = amplitude * (.10 + .20 * i)
            p.set("spine%d" % (i + 1), local=ry(gain * np.sin(phase - wave * (i + 1)) - curl * .30))
        p.set("tail", local=ry(1.35 * amplitude * np.sin(phase - wave * 6.2) - curl * .35))
        for side, m in (("L", 1), ("R", -1)):
            p.set("pectoral." + side, local=rz(m * (flare + .16 * np.sin(phase + (0 if m > 0 else .5)))))
        return p.finish()

    swim = [bend(tau * t, .30, .80, offset=(.0035 * np.sin(tau * t + 2.6), 0, 0), flare=-.15) for t in np.linspace(0, 1, 25)]

    def leap(t):
        kick = np.exp(-((t - .10) / .10) ** 2)
        thrash = smoothstep(.12, .25, t) * smoothstep(1.0, .75, t)
        pitch = -.95 + 1.9 * float(smoothstep(.12, .95, t))
        return bend(tau * 2.5 * t, .16 + .20 * float(thrash) + .25 * float(kick), .62,
                    curl=.55 * float(np.sin(tau * 1.0 * t)) * float(thrash), pitch=pitch, flare=.55 * float(thrash), roll=.35 * np.sin(np.pi * t))
    return {"swim": swim, "leap": [leap(t) for t in np.linspace(0, 1, 30)]}


def build():
    bio.reset()
    verts, quads, uv, t, a = loft()
    tri = bio.triangles(quads, verts)
    # Close the snout and tail root with shallow fans.
    w, last = len(a), len(verts) - len(a)
    ends = np.array([[0, STATIONS[0, 4], NOSE + .0022], [0, STATIONS[-1, 4], ROOT - .0010]])
    j = np.arange(w - 1)
    tri = np.concatenate([tri, np.stack([j + 1, j, 0 * j + len(verts)], 1), np.stack([last + j, last + j + 1, 0 * j + len(verts) + 1], 1)])
    corner = np.concatenate([uv, [[0, 1], [0, 0]]])[tri]
    corner[-2 * len(j):, 2, 0] = np.tile((j + .5) / len(j), 2)
    verts = np.concatenate([verts, ends])
    edge = np.cross(verts[tri[:, 1]] - verts[tri[:, 0]], verts[tri[:, 2]] - verts[tri[:, 0]])
    outward = (edge * (verts[tri].mean(1) * [1, 1, 0])).sum(1).mean() > 0
    if not outward:
        tri, corner, edge = tri[:, ::-1], corner[:, ::-1], -edge
    normals = np.zeros_like(verts)
    for k in range(3):
        np.add.at(normals, tri[:, k], edge)
    first, final = np.arange(0, last + 1, w), np.arange(w - 1, last + w, w)
    normals[first] = normals[final] = normals[first] + normals[final]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    bones = skeleton()
    rig = bio.armature("Fish rig", bones)
    names = [n for n in bones if n != "root"]
    body = bio.mesh_object("Fish body", verts, tri, corner.reshape(-1, 2), normals)
    body.data.materials.append(bio.material("fish-skin", *body_maps()))
    bio.bind(body, rig, names, body_weights(verts, names))

    fins = [  # root edge, free edge, bulge, rigid bone
        (fin((0, .010, -.166), (0, .003, -.176), (0, .068, -.246), (0, .006, -.206), (0, .004, .000)), None),
        (fin((0, .003, -.176), (0, -.008, -.166), (0, .006, -.206), (0, -.066, -.246), (0, -.004, .000)), None),
        (fin((0, .042, .045), (0, .038, -.030), (0, .083, .006), (0, .056, -.050), (0, .006, 0)), None),
        (fin((0, .0235, -.098), (0, .0195, -.114), (0, .036, -.118), (0, .031, -.128), (0, 0, 0), 5, 5), None),
        (fin((0, -.032, -.060), (0, -.0205, -.105), (0, -.064, -.094), (0, -.036, -.122), (0, -.003, 0)), None)]
    for m, side in ((1, "L"), (-1, "R")):
        fins.append((fin((m * .019, -.018, .116), (m * .019, -.026, .104), (m * .066, -.050, .068), (m * .040, -.056, .056),
                         (m * .006, -.003, -.006)), "pectoral." + side))
        fins.append((fin((m * .009, -.040, .004), (m * .009, -.040, -.010), (m * .030, -.066, -.022), (m * .018, -.064, -.034),
                         (0, -.002, -.003), 5, 6), None))
    v, tr, tuv, n, wt, base = [], [], [], [], [], 0
    for (fv, ft, fuv, fn), bone in fins:
        v.append(fv), tr.append(ft + base), tuv.append(fuv[ft.ravel()]), n.append(fn)
        if bone:
            row = np.zeros((len(fv), len(names)))
            row[:, names.index(bone)] = 1
        else:
            row = body_weights(fv, names)
        wt.append(row)
        base += len(fv)
    obj = bio.mesh_object("Fish fins", np.concatenate(v), np.concatenate(tr), np.concatenate(tuv), np.concatenate(n))
    obj.data.materials.append(bio.material("fish-fin", fin_map(), roughness=.38, cutout=True))
    bio.bind(obj, rig, names, np.concatenate(wt))

    from bear import sphere
    v, tr, tuv, n, base = [], [], [], [], 0
    for m in (1, -1):
        for center, radius in (((m * .0119, .0088, .1735), .0062), ((m * .0141, .0089, .1738), .0043)):
            sv, st, suv, sn = sphere(np.array(center), radius, 8, 14)
            v.append(sv), tr.append(st + base), tuv.append(suv), n.append(sn)
            base += len(sv)
    tr = [tr[0], tr[2], tr[1], tr[3]]
    split = len(tr[0]) + len(tr[1])
    allt = np.concatenate(tr)
    alluv = np.concatenate([tuv[0], tuv[2], tuv[1], tuv[3]])
    eyes = bio.mesh_object("Fish eyes", np.concatenate(v), allt, alluv, np.concatenate(n), np.arange(len(allt)) >= split)
    eyes.data.materials.append(bio.material("fish-iris", (.62, .55, .34), roughness=.18))
    eyes.data.materials.append(bio.material("fish-pupil", (.004, .004, .005), roughness=.05))
    row = np.zeros((base, len(names)))
    row[:, names.index("head")] = 1
    bio.bind(eyes, rig, names, row)
    bio.animate(rig, clips(bones))
    return {"origin": "center", "collision": None}
