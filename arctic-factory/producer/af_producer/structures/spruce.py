"""Spruces under snow, branch by branch, as plain geometry.

A spruce is no pile of cones: whorls of a few boughs a year, lighter boughs between them, each of its own length, height and droop,
with flat sprays of shoots to both sides and the snow lying on them in cushions with gaps. Every bough takes its numbers from its own
seed, so the three levels draw the same tree: with single shoots near by, with forked sprays from about 20 m, with whole boughs from about 110 m.
"""
import zlib
import numpy as np
from ..mesh import unit
from .houses_snow import FLOWN, SNOW

NEEDLE, BARK = (.35, .43, .295), (.40, .35, .31)                          # the texture of foliage takes two thirds of the light away
UP = np.array([0, 1.0, 0])
# Preserve the existing strict per-tree LOD0 regression ceiling.
LOD0_TRIANGLE_LIMIT = 110_000


def _unit(v):
    return unit(np.asarray(v, float)).astype(float)


def thin(p, normal):
    """The millimetre between the two sides of each leaf (m, corners, 3): in one plane a path tracer could not tell them apart."""
    n = _unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])); return n * np.where(np.einsum("ij,ij->i", n, normal) < 0, -.001, .001)[:, None]


def _shoot_planes(root, tip, width, normal, tone, extra, triangle_budget=None):
    """Stable orthogonal shoot frames and a bounded second plane for selected close shoots."""
    root, tip, width, normal, tone = map(np.asarray, (root, tip, width, normal, tone))
    valid = (np.linalg.norm(tip - root, axis=1) > 1e-6) & (width > 0)
    root, tip, width, normal, tone = (v[valid] for v in (root, tip, width, normal, tone))
    axis = _unit(tip - root)
    # Use a perpendicular shading normal, even for near-parallel input.
    normal = normal - axis * np.einsum("ij,ij->i", axis, normal)[:, None]
    fallback = np.eye(3)[np.argmin(np.abs(axis), axis=1)]
    fallback -= axis * np.einsum("ij,ij->i", axis, fallback)[:, None]
    normal = _unit(np.where(np.linalg.norm(normal, axis=1)[:, None] > 1e-5,
                            normal, fallback))
    if extra:
        # Keep at most one extra plane per four shoots. No coarse-LOD growth.
        select = (np.arange(len(root)) % 4 == 0) & (np.linalg.norm(tip - root, axis=1) > .08) & (width > .016)
        if triangle_budget is not None:
            # Both sides of each original or crossed triangular shoot cost two faces.
            # Keep all original shoots; spend only the remaining budget on crossed planes.
            eligible = np.flatnonzero(select)
            count = min(len(eligible), max(0, triangle_budget // 2 - len(root)))
            if count < len(eligible):
                select[:] = False
                if count:
                    select[eligible[np.arange(count) * len(eligible) // count]] = True
        if select.any():
            cross = _unit(np.cross(axis[select], normal[select]))
            root = np.concatenate([root, root[select]])
            tip = np.concatenate([tip, tip[select]])
            width = np.concatenate([width, width[select] * .55])
            normal = np.concatenate([normal, cross])
            tone = np.concatenate([tone, tone[select] * .92])
    return root, tip, width, normal, tone


def _leaves(k, root, tip, width, normal, tone, kite, tint=NEEDLE, snow=1.0, triangle_budget=None):
    """Shoots seen from both sides: a triangle each, or a kite that is widest at 0.4 of its length."""
    root, tip, width, normal, tone = _shoot_planes(root, tip, width, normal, tone, k.detail == 0 and not kite, triangle_budget)
    m = len(root)
    if not m:
        return
    way = tip - root; side = _unit(np.cross(way, normal)) * width[:, None] / 2
    if kite:
        mid = root + way * .4; p = np.stack([root, mid + side, tip, mid - side], 1); face = [[0, 1, 2], [0, 2, 3]]
    else:
        p = np.stack([root + side, tip, root - side], 1); face = [[0, 1, 2]]
    c = p.shape[1]; long = np.linalg.norm(way, axis=1); i = np.arange(m)[:, None] * c; tri = np.concatenate([i + f for f in face])
    turned = np.einsum("ij,ij->i", np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), normal) < 0; turned = np.tile(turned, len(face))
    tri[turned] = tri[turned][:, ::-1]
    flat = np.array([(0, 0), (.4, .5), (1, 0), (.4, -.5)] if kite else [(0, .5), (1, 0), (0, -.5)]); uv = flat[None] * np.stack([long, width], 1)[:, None] + (np.arange(m)[:, None] * (.37, .61) % 64)[:, None]
    n = np.repeat(normal, c, 0); back = p.reshape(-1, 3) - np.repeat(thin(p, normal), c, 0)
    for lo, hi in ((0, .7), (.7, .95), (.95, 1.25), (1.25, 9)):               # one colour a call, so shoots of like brightness go together
        pick = (tone >= lo) & (tone < hi)
        if pick.any():
            f = tri[np.tile(pick, len(face))]; t = np.clip(np.array(tint) * tone[pick].mean() * ((1.10, 1.04, .86) if lo > 1 else (1, 1, 1)), 0, 1)
            with k.using(snow=snow):
                k.add(p.reshape(-1, 3), f, n, uv.reshape(-1, 2), "foliage", tuple(t), .2)
            with k.using(snow=0.0):
                k.add(back, f[:, ::-1], -n, uv.reshape(-1, 2), "foliage", tuple(t * .72), .2)


def _cushion_relief(samples, m, w):
    """Low-frequency snow relief sampled over the whole seed field.

    Average adjacent samples before resampling the field to the existing mesh
    resolution. This removes isolated peaks without adding vertices or RNG draws.
    """
    raw = np.asarray(samples, float).reshape(9, 7)
    padded = np.pad(raw, 1, mode="edge")
    smooth = sum(padded[i:i + 9, j:j + 7] for i in range(3) for j in range(3)) / 9
    across = np.stack([np.interp(np.linspace(0, 1, w), np.linspace(0, 1, 7), row)
                       for row in smooth])
    sampled = np.stack([np.interp(np.linspace(0, 1, m), np.linspace(0, 1, 9), column)
                        for column in across.T], axis=1)
    return .85 + .30 * sampled


def _cushion_rim(samples, e):
    """A broad asymmetric lobe, rather than a sawtooth along each rim."""
    raw = np.asarray(samples, float)
    padded = np.pad(raw, 1, mode="edge")
    smooth = (.25 * padded[:-2] + .5 * padded[1:-1] + .25 * padded[2:])
    return .50 + .65 * np.interp(e, np.linspace(0, 1, len(raw)), smooth)


def _cushions(k, along, side, L, half, r, d, fine):
    """Snow on a bough, in one to three lumps with lobed rims that hang over the shoots."""
    z = r.rand(4, 84); count = 1 if L < .45 else 2 if L < 1.1 else 3 if L < 2.2 else 4; edge = np.linspace(.14, 1.0, count + 1) ** (.75 + .5 * z[0, 3])
    for i in range(count):
        if z[i, 0] < .14:
            continue
        m, w = ((9, 7) if fine else (7, 5), (5, 3), (2, 3))[d]; a = edge[i] + .05 * z[i, 1]; b = edge[i + 1] - .02 - .07 * z[i, 2]; s = np.linspace(a, b, m); e = np.linspace(0, 1, m)
        q = np.linspace(-1, 1, w); round_ = np.clip(1 - (2 * e - 1) ** 2, 0, 1) ** .42 if d < 2 else np.ones(m)
        # Both rims go in and out by themselves, along the shoots that carry them.
        rim = np.stack([_cushion_rim(z[i, 4 + 7 * j:11 + 7 * j], e) if d < 2 else
                        .30 + .95 * np.interp(e, np.linspace(0, 1, 7), z[i, 4 + 7 * j:11 + 7 * j])
                        for j in range(2)], 1) * (half(s) * round_)[:, None] * (.74, .90, 1.05)[d]
        across = np.where(q[None] < 0, rim[:, :1], rim[:, 1:]) * q[None]
        lump = _cushion_relief(z[i, 20:83], m, w) if d == 0 else 1.0
        profile = np.sqrt(np.clip(1 - q ** 2, 0, 1)) if d < 2 else 1 - np.abs(q) ** 2.4
        thickness = (.040 + .18 * np.minimum(half(s), .42)) if d < 2 else (.030 + .15 * np.minimum(half(s), .42))
        high = thickness[:, None] * np.broadcast_to(profile[None] * round_[:, None] * lump, (m, w)) * 1.25
        g = along(s)[:, None] + side * across[..., None]
        g[..., 1] += high + .012 - (.18 if d < 2 else .30) * np.abs(across) * np.abs(q)[None]
        k.grid(g.transpose(1, 0, 2)[::-1], SNOW, FLOWN, .1, crease=180)


def _needle_spraylets(go, e, v, tall, length):
    """Same-count LOD0 needle-cluster proxies distributed around a secondary shoot.

    The radial frame remains stable even for an upright shoot. Golden-angle
    spacing with small seeded jitter avoids two flat rows. Each blade is a
    cluster proxy, not a literal millimetre-scale individual needle.
    """
    go = _unit(np.asarray(go)[None])[0]
    e, v = np.asarray(e), np.asarray(v)
    # Choose the least parallel coordinate axis to avoid a singular frame.
    side = _unit(np.cross(go, np.eye(3)[np.argmin(np.abs(go))])[None])[0]
    dorsal = _unit(np.cross(go, side)[None])[0]
    angle = (np.arange(len(e)) * (np.pi * (3 - np.sqrt(5)))
             + 2 * np.pi * v[0, 4] + .55 * (v[:, 3] - .5))
    radial = np.cos(angle)[:, None] * side + np.sin(angle)[:, None] * dorsal
    aim = _unit(go * .85 + radial * (.95 - .35 * e)[:, None]
                - UP * (.05 + .25 * v[:, 1] ** 1.5)[:, None])
    size = (.050 + .0025 * tall + .22 * length * (1 - e) ** .8) * (.75 + .5 * v[:, 0])
    width = (.012 + .0020 * tall + .13 * size) * (.65 + .25 * v[:, 4])
    normal = _unit(np.cross(go, radial))
    return aim * size[:, None], width, normal


def _terminal_shoot(along, at, tall, length, detail):
    """Reuse the terminal spray to cover the inner upper crown without extra faces.

    Mature lower branches keep their original tip spray. Above 72% of the
    stem, progressively extend the spray inward and lift its tip, as on
    ascending spruce shoots. Shape is independent of LOD; only width differs.
    """
    u = float(np.clip((at / tall - .72) / .24, 0, 1))
    u = u * u * (3 - 2 * u)
    end = along(np.array((.72 - .62 * u, 1.03)))
    # Do not extend above the existing tip if it is already above the leader.
    end[1, 1] += min(.20 * length * u, max(0., tall - end[1, 1]))
    width = (.05 + .05 * length * detail) * (1 + .35 * u)
    return end, width


def spruce_tree(k, tall, reach, key="tree", load=1.0, reserved_triangles=0):
    """`reach`: its widest bough in metres. `load`: how much snow lies on it, from 0 to 1.
    `reserved_triangles`: triangles in the caller's companion geometry that count towards this tree's budget."""
    first_chunk = len(k.chunks)
    d = k.detail; r = np.random.RandomState(zlib.crc32(f"{k.seed}|{k.name}|{key}".encode())); z = r.rand(40)
    step = .22 + .0150 * tall; whorls = int(np.clip(tall * .93 / step, 7, 36)); bow = (z[:2] - .5) * tall * .035
    stem = lambda y: np.stack([bow[0] * np.sin(np.pi * y / tall), y, bow[1] * np.sin(np.pi * y / tall * .9)], -1)
    thick = lambda y: tall * .0135 * np.clip(1 - y / tall, 0, 1) ** .85 + .006
    y = np.linspace(0, tall, (13, 6, 3)[d]); sides = (9, 5, 3)[d]; t = np.arange(sides) * 2 * np.pi / sides
    y = np.concatenate([[-1.2], y]); w = thick(np.maximum(y, 0)) * np.where(y < tall * .04, 1.25, 1)
    ring = np.stack([np.cos(t), 0 * t, -np.sin(t)], 1); k.grid(stem(y)[:, None] + ring * w[:, None, None], "foliage", BARK, .2, crease=70, close=True)

    boughs = []
    for i in range(whorls):
        u = (i + .55) / (whorls + .3); base = tall * (.035 + .945 * u ** .94); arms = int(round(5.2 - 1.2 * u + r.rand())); first = r.rand()
        boughs += [(base + step * (r.rand() - .5) * .45, (first + (j + .55 * (r.rand() - .5)) / arms) * 2 * np.pi, 1.0) for j in range(arms)]
        boughs += [(base + step * (.25 + .5 * r.rand()), r.rand() * 2 * np.pi, .62) for _ in range(int(3.9 - 1.4 * u))]      # light ones between the whorls
    seeds = r.randint(1 << 30, size=len(boughs)); gaps = r.rand(3) * 2 * np.pi; high = r.rand(3)
    roots, tips, widths, normals, tones = [], [], [], [], []
    for (at, turn, share), seed in zip(boughs, seeds):
        r.seed(seed); z = r.rand(12); u = min(at / tall, .995)
        full = min(1.0, .72 + 2.4 * u) * (1 - u) ** .70 * 1.08 + .03                                     # the outline: widest at a tenth of its height
        full *= 1 - .30 * max(np.exp(-((u - .1 - .75 * h) / .07) ** 2) * max(0, np.cos(turn - g)) for h, g in zip(high, gaps))     # a few places that light or storms have thinned
        L = reach * full * share * (.74 + .50 * z[0] ** .8)
        if z[1] < .05 or (d == 2 and share < 1 and z[2] < .6):
            continue
        rise = np.interp(u, (0, .35, .75, 1), (-.16, .02, .38, 1.15)) + .16 * (z[3] - .5); sag = np.interp(u, (0, .5, 1), (.30, .28, .06)) * (.75 + .5 * z[4]) * (.6 + .4 * load)
        out = np.array([np.cos(turn), 0, np.sin(turn)]); bend = .22 * (z[5] - .5); across = np.array([-out[2], 0, out[0]]); start = stem(np.array(at))
        def along(s):                                                # out from the stem, down under its load, and up again at the tip
            s = np.asarray(s, float)[..., None]; return start + out * L * s * (1 - .06 * s) + across * bend * L * s ** 2 + UP * L * (rise * s - sag * (1.9 * s ** 2 - 1.15 * s ** 3.2))
        half = lambda s: L * .40 * np.clip(s / .22, .15, 1) ** .7 * np.clip(1.04 - s, 0, 1) ** .62 + .02                      # half the width of its spray
        side = _unit(across + UP * .25 * (z[6] - .5)); deep = .62 + .38 * z[7]
        if d < 2 and L > .25:
            k.pipe(along(np.array((0, .3, .62, .97)[::(1, 3)[d]])), .007 + .0075 * L, "foliage", BARK, .2, (4, 3)[d], caps=False)
        if r.rand() < .55 + .45 * load and load > 0 and L > .16:
            _cushions(k, along, side, L, lambda s: half(s) * (.55 + .45 * load), r, d, tall < 9)
        else:
            r.rand(4, 84)
        pairs = max(3, int(round(L / (.085 + .0042 * tall)))); pick = np.arange(pairs)
        for j in pick if d < 2 else ():
            for way in (-1, 1):
                r.seed((seed + j * 2 + (way > 0)) % (1 << 30)); q = r.rand(6); s = .10 + .88 * (j + .5 + .6 * (q[0] - .5)) / pairs
                a = along(s); f = _unit((along(s + .03) - a)[None])[0]; long = half(s) * (.78 + .5 * q[1]) * 1.12
                go = _unit((f * (.62 + .5 * s) + side * way * (1.0 - .35 * s) - UP * (.10 + .34 * q[2]))[None])[0]; fall = -.22 * long * (.4 + q[3])
                if d:
                    # The spray and one fork of it, to either side by turns.
                    fork = go * .8 + f * (.62 if j % 2 else -.5) - UP * .22; fork /= np.linalg.norm(fork); n = 1 + (long > .42); own = a + go * long * .22 + UP * fall * .1
                    roots.append(np.array([a, own])[:n]); tips.append(np.array([a + go * long * 1.05 + UP * fall, own + fork * long * .66])[:n]); widths.append(np.array([.045 + .15 * long, .045 + .13 * long])[:n])
                    normals.append(_unit(UP * .75 + out * .5 + (r.rand(2, 3) - .5) * 1.1)[:n]); tones.append(deep * (.88 + .46 * s) * (.85 + .3 * r.rand(2))[:n])
                    continue
                count = max(3, int(long / (.028 + .0052 * tall))); e = (np.arange(count) + .3 + .5 * r.rand(count)) / count; v = r.rand(count, 5)
                spot = a + go * (long * e)[:, None] + UP * (fall * e ** 2)[:, None]
                offsets, needle_widths, needle_normals = _needle_spraylets(go, e, v, tall, long)
                roots.append(spot); tips.append(spot + offsets); widths.append(needle_widths)
                tones.append(deep * (.62 + .42 * s + .30 * e) * (.85 + .3 * v[:, 2]))
                normals.append(needle_normals)
                roots.append(a[None]); tips.append((a + go * long * 1.06 + UP * fall)[None]); widths.append(np.full(1, .055)); normals.append(_unit((UP + out * .4)[None])); tones.append(np.full(1, deep * (.7 + .5 * s)))
        if d == 2:
            for way in (-.55, .55):
                roots.append(along(.02)[None]); tips.append((along(1.0) + side * way * L * .45 - UP * .05 * L)[None]); widths.append(np.full(1, L * .42 + .08)); normals.append(_unit((UP * .7 + out * .6)[None])); tones.append(np.full(1, .95 * deep + .2))
        end, terminal_width = _terminal_shoot(along, at, tall, L, d)
        roots.append(end[:1]); tips.append(end[1:]); widths.append(np.full(1, terminal_width)); normals.append(_unit((UP + out * .3)[None])); tones.append(np.full(1, 1.3))
    # Count this tree only: a Kit can contain several independently placed trees.
    remaining = LOD0_TRIANGLE_LIMIT - 1 - reserved_triangles - sum(len(c[6]) for c in k.chunks[first_chunk:]) if d == 0 else None
    _leaves(k, *(np.concatenate(x) for x in (roots, tips, widths, normals, tones)),
            kite=d > 0, snow=.9 * load, triangle_budget=remaining)
