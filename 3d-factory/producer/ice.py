"""Drifting floes and the distant iceberg."""
import numpy as np

import blender_io as bio
import core
from core import fbm, mix, noise, smax, smin, smoothstep

SNOW, FIRN = (.925, .945, .965), (.80, .87, .915)
ICE, DEEP = (.52, .72, .81), (.13, .36, .49)


def star(center, *arms):
    """Cracks that meet in one place, as rows for FLOES. Each arm has a plan direction from +X towards +Z, a length and a width."""
    x, z = center
    rows = []
    for heading, length, width in arms:
        c, s = float(np.cos(heading)), float(np.sin(heading))
        start = x * c + z * s
        rows.append((float(np.arctan2(c, -s)), z * c - x * s, start - .45, start + length, width))
    return tuple(rows)


FLOES = {
    # Half-plane outline (metres), waterline at y = 0, walkable top at about +0.3. The climb clip of the bear fits collision tops from 0.24 to 0.27 m only.
    "ice-floe-a": dict(seed=11, radius=(2.95, 2.55), sides=9, spin=.2,
                        # Heading, offset, start and end along the line, width: one lead crosses, the rest die out.
                        cracks=((.55, .62, -9, 9, 1.05), (2.05, -.75, .30, 9, .95), (1.25, 1.35, -9, -.45, 1.0))),
    "ice-floe-b": dict(seed=43, radius=(2.35, 2.90), sides=8, spin=1.1,
                        cracks=((2.35, -.35, -9, .75, 1.05), (.95, 1.25, -.4, 9, .95))),
    # A long slab that broke along a lead. Cracks cross it, and past one of them it lies a little lower.
    "ice-floe-c": dict(seed=71, radius=(1.75, 3.35), bevel=.14, budget=18000, quality=77,
                        planes=((.09, 1.58), (.98, 2.66), (1.88, 2.98), (3.20, 1.60), (4.02, 2.70), (4.96, 3.02), (5.62, 2.58)),
                        cracks=((1.36, 1.02, -9, 9, 1.05), (1.78, -1.18, -9, 9, 1.1), (.22, .30, -.95, 1.1, .85), (1.62, 2.25, -9, .25, .8)),
                        top=.26, step=(1.78, -1.18, .05)),
    # A small, thick floe that was pressed against others: a raised rim, with broken blocks frozen to it on one side.
    "ice-floe-d": dict(seed=97, radius=(2.50, 2.35), sides=7, spin=.5, bevel=.42, budget=19000, quality=77,
                        cracks=((1.05, .60, -9, 9, .95), (2.50, -.80, -.35, 9, .8)),
                        top=.275, keel=.94, rim=.075, rubble=(2.0, 1.25, 26)),
    # A wide plate with straight sides, sharp corners and cracks that meet three by three, as in ice that shrank.
    "ice-floe-e": dict(seed=59, radius=(3.20, 3.00), bevel=.05, budget=18000, quality=77, wander=.45, ragged=.55,
                        planes=((-.18, 2.74), (.98, 2.56), (1.62, 2.80), (2.42, 2.68), (3.62, 2.60), (4.78, 2.50)),
                        cracks=star((.62, -.42), (.38, 9, 1.0), (4.62, 9, 1.05), (2.62, 1.75, 1.0))
                        + star((-.86, .44), (1.62, 9, 1.05), (3.55, 9, .9)) + star((-.80, 1.62), (2.60, 9, .7))),
}


def outline(p, spec):
    """Rounded, broken polygon in plan view; negative inside."""
    rng = np.random.default_rng(spec["seed"])
    rx, rz = spec["radius"]
    d = None
    for a, reach in spec.get("planes", ()):
        plane = p[..., 0] * np.cos(a) + p[..., 2] * np.sin(a) - reach
        d = plane if d is None else smax(d, plane, spec["bevel"])
    for i in range(spec.get("sides", 0)):
        a = spec["spin"] + 2 * np.pi * (i + rng.uniform(-.25, .25)) / spec["sides"]
        n = np.array([np.cos(a), np.sin(a)])
        reach = np.hypot(rx * n[0], rz * n[1]) * rng.uniform(.90, 1.0)
        plane = p[..., 0] * n[0] + p[..., 2] * n[1] - reach
        d = plane if d is None else smax(d, plane, spec.get("bevel", .22))
    flat = p * np.array([1, 0, 1], np.float32)
    return d + .16 * spec.get("ragged", 1) * fbm(flat * 1.1, 3, spec["seed"]) + .05 * noise(flat * 4.2, spec["seed"] + 5)


def crack(p, spec, hairlines=False):
    """Distance to the nearest surface crack in plan view; larger where a crack narrows or ends."""
    best = np.full(p.shape[:-1], 9., np.float32)
    flat = p * np.array([1, 0, 1], np.float32)
    rng = np.random.default_rng(spec["seed"] + 900)
    lines = spec["cracks"]
    if hairlines:
        lines = [(rng.uniform(0, np.pi), rng.uniform(-1.9, 1.9), s := rng.uniform(-2.2, .6), s + rng.uniform(.9, 2.2), rng.choice([.22, .5])) for _ in range(10)]
    for i, (angle, offset, start, end, width) in enumerate(lines):
        n = np.array([np.cos(angle), 0, np.sin(angle)])
        along = p[..., 0] * n[2] - p[..., 2] * n[0]
        row = np.stack([along, np.full_like(along, 7.3 * i + 31 * hairlines), 0 * along], -1)
        wander = .30 * noise(row * [.9, 1, 1], 3) + .09 * noise(row * [3.1, 1, 1], 4) + .025 * noise(row * [11, 1, 1], 5)
        wander = wander * spec.get("wander", 1)
        ends = smoothstep(start + .5, start, along) + smoothstep(end - .5, end, along)
        gap = np.abs(flat @ n - offset - wander) / (width * (1 + .45 * noise(row * [1.7, 1, 1], 6)))
        best = np.minimum(best, gap + .09 * ends)
    return best


def rubble(spec):
    """Tilted blocks along one side of the rim: centre, size and axes of each. They stay outside the place where the bear walks."""
    middle, spread, count = spec["rubble"]
    rng = np.random.default_rng(spec["seed"] + 300)
    blocks = []
    for i in range(count):
        # Large slabs in the middle of the ridge, crumbs towards its ends.
        aside = rng.uniform(-1, 1)
        heading, large = middle + spread * aside, (1 - .65 * aside ** 2) * rng.uniform(.45, 1.15)
        way = np.array([np.cos(heading), 0, np.sin(heading)])
        reach = np.linspace(.5, 4, 351)
        edge = outline(way * reach[:, None], spec)
        at = way * reach[np.argmax(edge > -rng.uniform(.06, .18))]
        size = np.array([rng.uniform(.18, .33), rng.uniform(.04, .065), rng.uniform(.13, .25)]) * [large, large ** .5, large]
        turn, lean = rng.uniform(0, 2 * np.pi), rng.uniform(-.42, .42)
        flat = np.array([[np.cos(turn), 0, np.sin(turn)], [0, 1, 0], [-np.sin(turn), 0, np.cos(turn)]])
        tilt = np.array([[np.cos(lean), np.sin(lean), 0], [-np.sin(lean), np.cos(lean), 0], [0, 0, 1]])
        blocks.append((at + [0, spec["top"] + rng.uniform(-.01, .045) * large, 0], size, tilt @ flat))
    return blocks


def floe_field(spec):
    seed = spec["seed"]
    blocks = rubble(spec) if "rubble" in spec else ()

    def f(p):
        y = p[..., 1]
        flat = p * np.array([1, 0, 1], np.float32)
        edge = outline(p, spec)
        # Sides: snow lip, wave-cut notch at the waterline, tapering keel.
        wave = .13 * np.exp(-((y - .02) / .10) ** 2)
        keel = .75 * smoothstep(-.15, -1.15, y) ** 1.3
        rough = .075 * fbm(p * np.array([2.6, 3.4, 2.6], np.float32), 3, seed + 31)
        side = edge + wave + keel + rough * smoothstep(.30, .10, y)
        drift = .035 * fbm(flat * .75, 3, seed + 61) - .05 * smoothstep(-.55, -.05, edge)
        groove = .085 * smoothstep(.060, .012, crack(p, spec))
        if "rim" in spec:
            drift = drift + (.05 + spec["rim"] * (1 + .5 * noise(flat * 1.9, seed + 62))) * smoothstep(-.40, -.12, edge)
        if "step" in spec:
            angle, offset, drop = spec["step"]
            across = p[..., 0] * np.cos(angle) + p[..., 2] * np.sin(angle) - offset
            drift = drift + drop * (smoothstep(-.12, .12, across) - .5)
        top = y - (spec.get("top", .285) + drift - groove)
        # Melt-carved underside: a sagging keel with ridges and shallow cups instead of a flat plate.
        ridge = 1 - 2 * np.abs(fbm(flat * .8, 3, seed + 72))
        cups = np.abs(noise(flat * 2.6, seed + 73))
        bottom = -(y + spec.get("keel", .86) + .22 * smoothstep(-.3, -2.0, edge) + .17 * ridge + .10 * fbm(flat * 1.3, 3, seed + 71) - .10 * cups)
        body = smax(smax(side, top, .07), bottom, .25)
        for at, size, axes in blocks:
            q = np.abs((p - at) @ axes.T) - size
            block = np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - .012
            body = smin(body, block + .022 * noise(p * 5.3, seed + 63), .02)
        return body
    return f


def floe_shade(p, n, spec):
    y = p[:, 1]
    seed = spec["seed"]
    up = smoothstep(.45, .85, n[:, 1])
    snow = up * smoothstep(.10, .20, y)
    grain = fbm(p * 26, 2, seed + 81)
    fine = noise(p * 95, seed + 82)
    broad = fbm(p * 1.7, 3, seed + 83)
    gap, hair = crack(p, spec), crack(p, spec, True)
    layers = noise(np.stack([p[:, 0] * .5, y * 17 + .8 * broad, p[:, 2] * .5], 1), seed + 84)
    color = mix(ICE, FIRN, np.clip(.35 + .55 * smoothstep(-.05, .28, y) + .35 * grain + .22 * layers, 0, 1))
    color = mix(color, DEEP, np.clip(smoothstep(.0, -.75, y) * .85 + .18 * broad * (y < .1), 0, 1))
    color = mix(color, (.34, .60, .72), .55 * np.exp(-((y - .0) / .055) ** 2))
    drift = mix(FIRN, SNOW, np.clip(.75 + .55 * broad + .2 * grain, 0, 1))
    color = mix(color, drift, snow)
    color = mix(color, (.36, .63, .75), np.clip(smoothstep(.065, .015, gap) * .85, 0, 1) * smoothstep(.1, .2, y))
    color = mix(color, (.56, .76, .84), smoothstep(.045, .012, hair) * .55 * snow)
    # Trapped bubbles and hairline fractures inside bare ice.
    vein = smoothstep(.040, .0, np.abs(fbm(p * [2.3, 3.6, 2.3], 3, seed + 85))) * (1 - snow)
    vein = vein * smoothstep(-.1, .45, broad + .4 * grain + .35) * mix(1, .35, smoothstep(-.1, -.7, y))
    color = mix(color, (.86, .94, .97), vein * .45)
    color = color * (1 + .018 * fine)[:, None]
    wet = np.exp(-((y + .02) / .09) ** 2) + smoothstep(-.05, -.12, y)
    rough = mix(.36 + .16 * grain, .88 + .05 * fine, snow)
    rough = mix(rough, .14, np.clip(wet, 0, 1) * .8)
    occ = 1 - .45 * smoothstep(.07, .0, gap) * smoothstep(.1, .2, y) - .15 * np.clip(-layers, 0, 1) * (1 - snow)
    ripple = noise(np.stack([p[:, 0] * 2.2 + p[:, 2] * 1.1, 0 * y, p[:, 2] * 6.5 - p[:, 0] * 3.2 + 1.5 * broad], 1), seed + 86)
    relief = (snow * (.0030 * grain + .00022 * fine + .0045 * ripple - .004 * smoothstep(.05, .0, hair))
              + (1 - snow) * (.010 * grain + .006 * layers + .003 * vein))
    return color, rough, occ, relief


def berg_field():
    rng = np.random.default_rng(5)
    peaks = []
    for center, height, reach, count in (((-2.6, -.5), 13.6, 7.4, 11), ((5.2, .8), 8.8, 6.2, 9), ((-9.0, 1.2), 5.8, 4.2, 8)):
        planes = []
        for i in range(count):
            a = 2 * np.pi * (i + rng.uniform(-.32, .32)) / count
            lean = rng.uniform(.10, .62)
            n = np.array([np.cos(a), lean, np.sin(a)])
            size = np.linalg.norm(n)
            planes.append((n / size, reach * rng.uniform(.72, 1.05) * (1.0 if i % 2 else .9) / size))
        tilt = np.array([rng.uniform(-.32, .32), 1, rng.uniform(-.25, .25)])
        planes.append((tilt / np.linalg.norm(tilt), height / np.linalg.norm(tilt)))
        peaks.append((np.array([center[0], 0, center[1]]), planes))

    def f(p):
        warp = np.stack([fbm(p * .13, 3, 1), 0 * p[..., 0], fbm(p * .13, 3, 2)], -1) * 1.5
        q = p + warp
        d = None
        for center, planes in peaks:
            body = None
            for n, h in planes:
                plane = (q - center) @ n - h
                body = plane if body is None else smax(body, plane, .45)
            d = body if d is None else smin(d, body, 2.6)
        y = p[..., 1]
        ridge = 1 - np.abs(fbm(p * np.array([.34, .20, .34], np.float32), 4, 7)) * 2
        d = d + .75 * (1 - ridge) + .16 * fbm(p * 1.05, 3, 8)
        d = d + .10 * noise(np.stack([p[..., 0] * .1, y * 1.5 + 1.2 * fbm(p * .11, 2, 9), p[..., 2] * .1], -1), 10)
        # Waves undercut the wall; below the notch it drops straight into the water, without a shelf.
        d = d + (.30 + .20 * noise(p * [.5, 0, .5], 11)) * np.exp(-((y - .75) / .50) ** 2) + .25 * smoothstep(.5, .0, y)
        return smax(d, -y, .3)
    return f


def berg_shade(p, n):
    y = p[:, 1]
    broad, grain = fbm(p * .22, 3, 41), fbm(p * 1.9, 4, 42)
    fine = noise(p * 6, 43)
    layers = noise(np.stack([p[:, 0] * .1, y * 1.5 + 1.2 * fbm(p * .11, 2, 9), p[:, 2] * .1], 1), 10)
    snow = smoothstep(.38, .72, n[:, 1] + .22 * grain)
    color = mix((.62, .78, .86), (.83, .90, .94), np.clip(.55 + .7 * broad + .35 * grain + .3 * layers, 0, 1))
    crevice = smoothstep(.08, .0, np.abs(fbm(p * np.array([.42, .20, .42]), 4, 44)))
    color = mix(color, (.25, .53, .68), crevice * .6 * (1 - snow))
    color = mix(color, SNOW, snow)
    color = mix(color, (.22, .50, .62), smoothstep(1.5, .3, y + .5 * grain) * .8)
    rough = mix(.46 + .16 * grain, .90, snow)
    rough = mix(rough, .16, smoothstep(1.1, .4, y) * .8)
    occ = 1 - .40 * crevice * (1 - snow) - .15 * np.clip(-layers, 0, 1)
    relief = .055 * grain * (1 - .6 * snow) + .008 * fine + .030 * layers * (1 - snow) - .05 * crevice * (1 - snow)
    return color, rough, occ, relief


def assemble(name, field, shade, lo, hi, step, budget, texture, quality):
    bio.reset()
    verts, quads = core.largest_component(*core.surface_nets(field, lo, hi, step))
    verts, tri = bio.decimate(verts, bio.triangles(quads, verts), budget)

    def normal_of(v):
        n = core.gradient(field, v.astype(np.float32), step * .5).astype(np.float64)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    verts, tri, uv, normals = bio.surface(verts, tri, normal_of, 60)
    pos, nrm, mask = bio.bake(verts, tri, uv, normals, texture)
    color, rough, occ, relief = shade(pos[mask], nrm[mask])
    height = np.zeros(mask.shape, np.float32)
    height[mask] = relief
    normal = core.normal_from_height(height, mask, pos)
    maps = np.zeros((*mask.shape, 6), np.float32)
    maps[mask] = np.concatenate([color, occ[:, None], rough[:, None], np.zeros((len(occ), 1))], 1)
    maps = core.dilate(np.clip(maps, 0, 1), mask)
    obj = bio.mesh_object(name, verts, tri, uv, normals)
    obj.data.materials.append(bio.material(name, core.to8(maps[..., :3]), core.to8(maps[..., 3:]), core.encode_normal(normal), quality=quality))
    return verts.min(0), verts.max(0)


def floe(name, texture=2048):
    spec = FLOES[name]
    rx, rz = spec["radius"]
    lo, hi = assemble(name, floe_field(spec), lambda p, n: floe_shade(p, n, spec),
                      (-rx - .5, -1.75 if "keel" in spec else -1.45, -rz - .5), (rx + .5, .75 if "rubble" in spec else .55, rz + .5),
                      .046, spec.get("budget", 24000), texture, spec.get("quality", 84))
    center = (lo + hi) / 2
    # Blocks on the rim stand above the snow that carries the bear.
    walk = spec["top"] - .02 if "rubble" in spec else float(hi[1]) - .05
    return {"origin": "center", "dimensions": (hi - lo).round(3).tolist(),
            "collision": {"type": "box", "center": [round(float(center[0]), 3), round(walk - .5, 3), round(float(center[2]), 3)],
                          "size": [round(float(x), 3) for x in ((hi - lo)[0] * .88, 1.0, (hi - lo)[2] * .88)]}}


def iceberg(texture=1024):
    lo, hi = assemble("iceberg", berg_field(), berg_shade, (-19, -.6, -13), (17, 17, 13), .23, 31000, texture, 88)
    return {"origin": "ground-center", "dimensions": (hi - lo).round(3).tolist(), "collision": None}
