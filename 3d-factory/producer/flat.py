"""Tileable PBR materials, effect atlases and HUD art. Masters are 2x the runtime size."""
import numpy as np

import core
from core import mix, noise, smoothstep

SIZE = 2048  # master edge


def spectrum(seed, exponent, low=1, high=400, stretch=(1, 1), size=SIZE):
    """Tileable filtered noise, zero mean and unit deviation."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size, 1 / size)[:, None] * stretch[1]
    fx = np.fft.rfftfreq(size, 1 / size)[None] * stretch[0]
    f = np.hypot(fx, fy)
    gain = np.where((f >= low) & (f <= high), np.maximum(f, 1) ** -exponent, 0)
    a = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((size, size))) * gain, s=(size, size))
    return ((a - a.mean()) / a.std()).astype(np.float32)


def cells(seed, count, size=SIZE, warp=0.0, detail=60, spread=.9):
    """Tileable distances to the nearest and second-nearest of jittered grid points."""
    rng = np.random.default_rng(seed)
    jitter = rng.random((count, count, 2)) * spread + (1 - spread) / 2
    y, x = np.meshgrid((np.arange(size) + .5) / size * count, (np.arange(size) + .5) / size * count, indexing="ij")
    if warp:
        y = (y + warp * spectrum(seed + 1000, 1.6, 2, detail, size=size)) % count
        x = (x + warp * spectrum(seed + 2000, 1.6, 2, detail, size=size)) % count
    iy, ix = np.floor(y).astype(int), np.floor(x).astype(int)
    a = np.full((size, size), 9., np.float32)
    b = a.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            j = jitter[(iy + dy) % count, (ix + dx) % count]
            d = np.hypot(iy + dy + j[..., 0] - y, ix + dx + j[..., 1] - x).astype(np.float32)
            b = np.minimum(b, np.maximum(a, d))
            a = np.minimum(a, d)
    return a, b


def warp(image, dx, dy):
    """Resample a tileable image at texel offsets, bilinear and wrapping."""
    n = len(image)
    y, x = np.arange(n)[:, None] + dy, np.arange(n)[None] + dx
    iy, ix = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = (y - iy).astype(np.float32), (x - ix).astype(np.float32)
    y0, y1, x0, x1 = iy % n, (iy + 1) % n, ix % n, (ix + 1) % n
    return ((image[y0, x0] * (1 - fx) + image[y0, x1] * fx) * (1 - fy)
            + (image[y1, x0] * (1 - fx) + image[y1, x1] * fx) * fy)


def coarse(a, step):
    """Round 8-bit values to multiples of step about 128: at most step / 2 off, and far smaller as PNG."""
    return np.clip(np.round((a.astype(np.int16) - 128) / step) * step + 128, 0, 255).astype(np.uint8)


def pack(color, rough, height, texel, metallic=0.0, step=3, halvings=1):
    """Four maps at master and runtime size; normals are derived separately at each size."""
    def small(a):
        for _ in range(halvings):
            a = core.halve(a)
        return a
    flat = np.zeros(rough.shape, np.float32) + metallic
    out = {"base-color": (core.to8(color), coarse(core.to8(small(color)), 3)),
           "normal": (core.encode_normal(core.tile_normal(height, texel)),
                      coarse(core.encode_normal(core.tile_normal(small(height), texel * 2 ** halvings)), step)),
           "roughness": (core.to8(rough), coarse(core.to8(small(rough)), 4)),
           "metallic": (core.to8(flat), core.to8(small(flat)))}
    return {k: tuple(core.png_bytes(v) for v in pair) for k, pair in out.items()}


def snow():
    """2 m tile: wind-packed snow with leaning drift lips, scoured patches and scattered crumbs."""
    drift, lump = spectrum(1, 2.0, 5, 60, (1, 1.8)), spectrum(2, 1.9, 16, 130)
    drift = 1.9 * np.tanh(drift / 1.7)  # no lone deep dent that would betray the repeat
    lean = 12 * drift  # wind along +V steepens one side of each drift
    drift, lump = warp(drift, .3 * lean, lean), warp(lump, .3 * lean, lean)
    packed = smoothstep(-.5, 1.0, spectrum(4, 1.8, 5, 16))
    a, _ = cells(5, 90, warp=.05)
    crumb = smoothstep(.34, .06, a) * smoothstep(1.0, 2.0, spectrum(6, 1.2, 9, 60))
    color = mix((.835, .885, .940), (.955, .965, .975), np.clip(.62 + .14 * drift + .09 * lump + .10 * crumb, 0, 1))
    height = .0046 * drift + .0013 * lump * (1.15 - .8 * packed) + .0022 * crumb + .00010 * spectrum(3, 1.0, 120, 420)
    return pack(color, .90 - .10 * packed + .02 * lump, height, 2 / SIZE, step=5)


def ice():
    """2 m tile: clear blue ice with healed fractures, buried fracture planes and bubble clusters."""
    cloud, grain = spectrum(11, 1.6, 4, 40), spectrum(12, 1.7, 12, 90)
    width, fade = spectrum(13, 1.4, 5, 60), spectrum(17, 1.5, 4, 20)
    color = mix((.27, .52, .65), (.60, .79, .87), np.clip(.45 + .13 * cloud + .05 * grain, 0, 1))
    fracture = np.zeros_like(cloud)
    for seed, count, bend, level in ((14, 5, .055, 1.0), (15, 9, .06, .55)):
        a, b = cells(seed, count, warp=bend, detail=20, spread=.6)
        gap, live = (b - a) / count, smoothstep(-.3, .9, fade * (1 if count == 5 else -1))
        fracture = np.maximum(fracture, level * live * smoothstep(.0040 + .0010 * width, .0006, gap))
        # Light caught on the plane below the surface: a broad pale band beside the crack.
        color = mix(color, (.80, .91, .95), .42 * level * live * smoothstep(.034 + .010 * width, 0, gap))
    a, _ = cells(16, 64, warp=.12)
    bubbles = smoothstep(.26, .12, a + .05 * width) * smoothstep(.8, 1.6, spectrum(18, 1.4, 6, 40))
    dust = smoothstep(.3, 2.3, spectrum(19, 1.6, 5, 60))
    color = mix(color, (.93, .975, .99), fracture * .62)
    color = mix(mix(color, (.86, .94, .965), bubbles * .5), (.86, .915, .95), .45 * dust)
    return pack(color, .16 + .03 * cloud + .34 * fracture + .36 * dust, .0028 * cloud + .0008 * grain - .0016 * fracture + .0006 * dust, 2 / SIZE)


def sea(seed, exponent, low, high, spread, choppy):
    """Tileable wind waves travelling mostly along V, with crests sharpened by horizontal displacement."""
    rng = np.random.default_rng(seed)
    fy, fx = np.fft.fftfreq(SIZE, 1 / SIZE)[:, None], np.fft.rfftfreq(SIZE, 1 / SIZE)[None]
    f = np.maximum(np.hypot(fx, fy), 1e-6)
    gain = f ** -exponent * np.exp(-(low / f) ** 4 - (f / high) ** 2) * (.06 + np.abs(fy / f) ** spread)
    wave = np.fft.rfft2(rng.standard_normal((SIZE, SIZE))) * gain
    h = np.fft.irfft2(wave, s=(SIZE, SIZE))
    dx, dy = (np.fft.irfft2(-1j * k / f * wave, s=(SIZE, SIZE)) for k in (fx, fy))
    k = choppy * SIZE / (2 * np.pi * low) / h.std()
    return warp((h / h.std()).astype(np.float32), k * dx, k * dy)


def water():
    """4 m tile: short wind sea with sharpened crests and patches of fine ripple on deep water."""
    swell, chop = sea(21, 2.4, 6, 50, 2, .26), sea(22, 2.3, 18, 110, 1, .16)
    gust = smoothstep(-1.2, 1.4, spectrum(24, 1.7, 4, 14))
    height = .017 * swell + .0042 * chop * (.55 + .75 * gust) + .00055 * sea(23, 2.0, 60, 200, 1, .10) * gust
    crest = smoothstep(.5, 3.2, swell + .35 * chop)
    color = mix((.012, .072, .105), (.030, .145, .180), np.clip(.42 + .13 * swell + .05 * chop, 0, 1))
    color = mix(color, (.10, .30, .33), crest * .45)
    return pack(color, .045 + .035 * gust + .03 * crest, height, 4 / SIZE)


def fur():
    """0.4 m tile: a white coat of overlapping tapered tufts that lie roughly along -V, tips over roots."""
    rng = np.random.default_rng(31)
    top, tone = np.zeros((SIZE, SIZE), np.float32), np.zeros((SIZE, SIZE), np.float32)
    flow = spectrum(33, 1.6, 3, 9)
    for across, down, length, width in ((30, 22, .125, .0165), (34, 26, .100, .0130), (44, 32, .078, .0085)):
        for j, i in np.ndindex(down, across):
            x, y = (i + rng.random()) / across * SIZE, (j + rng.random()) / down * SIZE
            angle = .24 * flow[int(y), int(x)] + rng.normal(0, .24)
            long, half = SIZE * length * rng.uniform(.65, 1.25), SIZE * width * rng.uniform(.7, 1.3)
            curl, lift, warm, mark = rng.normal(0, .16), rng.random(), rng.random(), rng.uniform(0, 900)
            reach = int(long * 1.1 + 2 * half)
            px, py = np.arange(int(x) - reach, int(x) + reach), np.arange(int(y) - int(2 * half), int(y) + reach)
            dx, dy = px[None] - x, py[:, None] - y
            along = (dx * np.sin(angle) + dy * np.cos(angle)) / long  # 0 at the root, 1 at the tip
            side = (dx * np.cos(angle) - dy * np.sin(angle) - curl * long * along ** 2)
            side = side / (half * smoothstep(-.15, .30, along) * np.clip(1.02 - along, 1e-3, 1) ** .65)
            rows, cols = np.nonzero((along > 0) & (along < 1) & (np.abs(side) < 1))
            s, a = side[rows, cols], along[rows, cols]
            hair = noise(np.stack([s * 4 + mark, a * 1.5, 0 * s], -1), 34) + .7 * noise(np.stack([s * 10 + mark, a * 2.5, 0 * s], -1), 35)
            h = (.25 + .65 * a + .30 * lift) * (1 - s * s) * smoothstep(1.0, .80, a + .16 * hair) + .13 * hair * (1 - s * s)
            at = py[rows] % SIZE, px[cols] % SIZE
            over = h > top[at]
            at = at[0][over], at[1][over]
            top[at], tone[at] = h[over], (.17 * hair + .25 * warm)[over]
    f = np.hypot(np.fft.fftfreq(SIZE, 1 / SIZE)[:, None], np.fft.rfftfreq(SIZE, 1 / SIZE)[None])
    around = np.fft.irfft2(np.fft.rfft2(top) * np.exp(-(f / 26) ** 2), s=(SIZE, SIZE))
    light = np.clip(.60 + .80 * (top - around) + tone, 0, 1)  # soft shadow where a clump lies below its surroundings
    color = mix((.775, .760, .725), (.965, .958, .935), light)
    return pack(color, .74 + .10 * (1 - light), .0012 * top, .4 / SIZE, step=4, halvings=2)


def wet_surface():
    """2 m tile: damp packed snow whose grain drowns gradually in a thin, glossy film of meltwater."""
    base, lump = spectrum(41, 1.5, 6, 30), spectrum(42, 1.7, 24, 130)
    film = np.clip(.52 - .19 * base + .03 * lump, .04, 1)  # deepest in the hollows, with no shoreline
    a, b = cells(43, 52, warp=.10)
    grain = lump + .9 * smoothstep(.02, .45, b - a)
    color = mix((.625, .720, .780), (.530, .640, .710), film)
    color = color * (1 + .014 * lump * (1 - film))[..., None]
    rough = mix(.44, .05, film) + .025 * lump * (1 - film)
    height = .0020 * base + .0011 * grain * (1 - film)
    return pack(color, rough, height, 2 / SIZE)


# ---------------------------------------------------------------- effects

def splat(canvas, x, y, rx, ry, weight, angle=0.0):
    """Add one smooth elliptical kernel; sums above a threshold merge like water."""
    h, w = canvas.shape
    r = max(rx, ry) + 1
    x0, x1, y0, y1 = int(max(x - r, 0)), int(min(x + r + 1, w)), int(max(y - r, 0)), int(min(y + r + 1, h))
    if x0 >= x1 or y0 >= y1:
        return
    dx, dy = np.arange(x0, x1)[None] + .5 - x, np.arange(y0, y1)[:, None] + .5 - y
    c, s = np.cos(angle), np.sin(angle)
    d = ((dx * c + dy * s) / rx) ** 2 + ((dy * c - dx * s) / ry) ** 2
    canvas[y0:y1, x0:x1] += weight * np.clip(1 - d, 0, 1) ** 2


def atlas(frames, columns, fps):
    """Straight-alpha sheet; every cell keeps a transparent gutter so mips cannot bleed."""
    rows = len(frames) // columns
    cell = frames[0].shape[0]
    ramp = smoothstep(0, cell * .05, np.minimum(np.arange(cell), np.arange(cell)[::-1]) - 3)
    window = np.minimum(ramp[:, None], ramp[None])
    for f in frames:
        f[..., 3] *= window
    sheet = np.concatenate([np.concatenate(frames[r * columns:(r + 1) * columns], 1) for r in range(rows)], 0)
    alpha = sheet[..., 3:]
    small_alpha = core.halve(alpha)
    small = np.concatenate([core.halve(sheet[..., :3] * alpha) / np.maximum(small_alpha, 1e-4), small_alpha], -1)

    def encode(a, runtime):
        a = core.to8(a)
        if runtime:
            a = coarse(a, 3)
            a[a[..., 3] < 6, 3] = 0
        # Hidden texels take the light edge colour, so filtering never pulls in a dark fringe.
        a[a[..., 3] == 0, :3] = 245
        return core.png_bytes(a)
    return {"sheet": (encode(sheet, False), encode(small, True))}, dict(columns=columns, rows=rows, frames=len(frames), fps=fps)


def tint(alpha, shade, dark=(.55, .72, .80), light=(.97, .99, 1.0)):
    return np.concatenate([mix(np.asarray(dark), np.asarray(light), np.clip(shade, 0, 1)), alpha[..., None]], -1).astype(np.float32)


def over(front, back):
    """Straight-alpha compositing."""
    a, b = front[..., 3:], back[..., 3:]
    out = a + b * (1 - a)
    return np.concatenate([(front[..., :3] * a + back[..., :3] * b * (1 - a)) / np.maximum(out, 1e-5), out], -1)


def splash(cell=512, count=16):
    """Crown splash: threads of water thrown from the impact ring stretch, bead and fall back.

    A thread is a string of points sharing a direction but not a speed. Neighbouring threads fuse
    into a sheet; as gravity and spread pull it apart it tears into ligaments, then drops.
    """
    rng = np.random.default_rng(301)
    points, threads = [], [(16, 0)] * 110 + [(26, 1)]  # the last one is the jet from the closing cavity
    for j, (n, jet) in enumerate(threads):
        around = 2 * np.pi * (j + rng.uniform(-.8, .8)) / 110
        cx, cz = np.cos(around), np.sin(around)
        power = 1.75 if jet else 2.15 * rng.uniform(.42, 1) ** .8 * (1 + .15 * np.sin(3 * around + 1.1) + .10 * np.sin(7 * around))
        out, hold = 0 if jet else rng.uniform(.34, .56), rng.uniform(.26, .60) + .2 * jet
        for k in range(n):
            s = (k + rng.uniform(.3, .7)) / n
            v, away, start = power * (.18 + .82 * s), out * (.25 + .75 * s ** 1.3), 0 if jet else .07
            radius = (.021 if jet else .0125) * (1.1 - .72 * s) * rng.uniform(.7, 1.3) * (1.7 if k == n - 1 else 1)
            wander = rng.normal(0, .012, 3)
            points.append((start * cx, start * cz, away * cx + wander[0], v + wander[1], away * cz + wander[2], radius,
                           .30 if jet else .012 * (j % 3), k < n - 1, hold * rng.uniform(.7, 1.2)))
    for _ in range(460):  # fine spray, too light to fuse
        around, wide = rng.uniform(0, 2 * np.pi), rng.uniform(.08, .46)
        points.append((.07 * np.cos(around), .07 * np.sin(around), wide * np.cos(around), 2.4 * rng.uniform(.5, 1) ** .7 * (1 - .3 * wide),
                       .4 * np.sin(around), rng.uniform(.0014, .0040), rng.uniform(0, .08), 0, 0))
    sx, sz, vx, vy, vz, size, born, linked, hold = np.array(points).T
    y, x = (np.mgrid[0:cell, 0:cell] + .5) / cell
    x, y = x - .5, y - .82
    q = np.hypot(x, y / .20)  # distance over the water plane
    frames = []
    for i in range(count):
        t = (i + .7) / (count + 1)
        layers = np.zeros((2, cell, cell), np.float32)
        u = t - born
        rise, depth = vy * u - 2.55 * u * u, sz + vz * u
        px, py = .5 + sx + vx * u, .82 + .20 * depth - rise
        dx, dy = np.append(np.diff(px), 0), np.append(np.diff(py), 0)
        tied = (linked > 0) & (u < hold)
        reach = np.where(tied, np.hypot(dx, dy), 0)
        heading = np.where(tied, np.arctan2(dy, dx), np.arctan2(5.1 * u - vy, vx))
        r = size * (1 - .35 * t) * smoothstep(1.12, .72, t) * 1.7
        for k in np.flatnonzero((u > 0) & (rise > -.004)):
            long = max(r[k] * (1.25 if linked[k] else 1.6), reach[k] * 1.1)
            splat(layers[int(depth[k] > 0)], (px[k] + tied[k] * dx[k] / 2) * cell, (py[k] + tied[k] * dy[k] / 2) * cell,
                  long * cell, r[k] * cell, .8, heading[k])
        speck = noise(np.stack([x * 30, y * 110, 0 * x + t], -1), 7) + .6 * noise(np.stack([x * 75, y * 250, 0 * x + t], -1), 8)
        image = np.zeros((cell, cell, 4), np.float32) + .9
        image[..., 3] = 0
        for edge, wide, level in ((.10 + .34 * t ** .6, .014 + .018 * t, .8), (.06 + .25 * t ** .8, .012 + .016 * t, .5)):
            ring = np.exp(-((q + .012 * speck - edge) / wide) ** 2) * np.clip(.55 + .6 * speck, 0, 1)
            image = over(tint(level * ring * smoothstep(1.02, .45, t), .55 + .4 * ring), image)
        edge = .10 + .30 * t ** .6
        patch = smoothstep(edge, edge * .5, q) * smoothstep(-.7 + 1.5 * t, .3 + 1.6 * t, speck + .25)
        image = over(tint(.85 * patch * smoothstep(1.02, .55, t), .62 + .3 * speck), image)
        haze = np.exp(-(x / (.09 + .17 * t)) ** 2 - ((y + .09 + .10 * t) / (.05 + .08 * t)) ** 2) * (1 + .5 * noise(np.stack([x * 9, y * 9, 0 * x + t], -1), 6))
        image = over(tint(.20 * haze * smoothstep(.8, .3, t), .7 + 0 * haze), image)
        for layer, dim in zip(layers, (.14, 0)):
            soft = np.minimum(layer, 1.5)
            soft = (soft + np.roll(soft, 1, 0) + np.roll(soft, -1, 0) + np.roll(soft, 1, 1) + np.roll(soft, -1, 1)) / 5
            gy, gx = np.gradient(soft)
            lit = np.tanh(4.5 * (.45 * gx + .9 * gy))  # light from above left
            body = np.clip(layer / 1.6, 0, 1)
            froth = noise(np.stack([x * 70, y * 34 + t * 6, 0 * x], -1), 9) + .5 * noise(np.stack([x * 150, y * 80 + t * 9, 0 * x], -1), 10)
            alpha = smoothstep(.08, .34, layer) * np.clip(.60 + .34 * body + .15 * froth, 0, 1)
            image = over(tint(alpha, .62 + .26 * lit + .24 * body + .22 * froth - dim, (.34, .56, .67)), image)
        frames.append(image)
    return atlas(frames, 4, 20)


def foam(cell=512, count=16):
    """Seamlessly looping sea foam: a white raft eaten away by rounded holes that swell and shrink."""
    y, x = (np.mgrid[0:cell, 0:cell] + .5) / cell
    big = [spectrum(313 + i, 1.7, 2, 12, size=cell) for i in range(3)]
    edge = np.hypot(x - .5, y - .5) * 2 + .10 * big[0]
    frames = []
    for i in range(count):
        t = 2 * np.pi * i / count
        open_ = smoothstep(.10, 1.12, edge + .10 * (np.cos(t) * big[1] + np.sin(t) * big[2]))  # 0 dense raft, 1 bare water
        a = smoothstep(1.04, .90, edge + .3 * open_ - .25)
        for seed, n, least, most, rim in ((330, 6, .05, .72, .08), (312, 11, .02, .70, .12), (318, 23, -.02, .60, .22), (319, 47, -.22, .50, .45)):
            jx, jy, phase, size = np.random.default_rng(seed).random((4, n, n))
            u, v = (x + .009 * big[1]) * n, (y + .009 * big[2]) * n
            iy, ix = np.floor(v).astype(int), np.floor(u).astype(int)
            wall = np.full((cell, cell), 9.)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    k = (iy + dy) % n, (ix + dx) % n
                    turn = t + 2 * np.pi * phase[k]
                    far = np.hypot(ix + dx + .15 + .7 * jx[k] + .07 * np.cos(turn) - u, iy + dy + .15 + .7 * jy[k] + .07 * np.sin(turn) - v)
                    wall = np.minimum(wall, far - (least + (most - least) * open_) * (.25 + 1.0 * size[k] ** 1.5 + .10 * np.sin(turn)))
            a = a * smoothstep(0, rim, wall)
        frames.append(tint(a * (.95 - .30 * open_), .40 + .6 * a - .10 * open_ + .06 * big[2], (.60, .76, .84), (1, 1, 1)))
    return atlas(frames, 4, 12)


def snow_particles(cell=256, count=16):
    """Sixteen flakes (every fourth a crystal, the rest rimed clumps), used as a random-start flipbook."""
    rng = np.random.default_rng(321)
    y, x = np.mgrid[0:cell, 0:cell] / cell * 2 - 1
    r, th = np.hypot(x, y), np.arctan2(y, x)
    frames = []
    for i in range(count):
        if i % 4 == 0:  # dendrite
            th2 = np.abs((th + rng.uniform(0, 1) + np.pi / 6) % (np.pi / 3) - np.pi / 6)
            px, py = 1.4 * r * np.cos(th2), 1.4 * r * np.sin(th2)  # drawn near the size of the clumps
            reach = rng.uniform(.66, .80)
            a = smoothstep(.050, .020, py + .022 * px) * smoothstep(reach + .02, reach - .02, px)
            for k in range(5):
                at, length = reach * (.26 + .14 * k), rng.uniform(.16, .30) * (1.05 - .8 * k / 5)
                along, across = (px - at) * .5 + py * .866, np.abs(-(px - at) * .866 + py * .5)
                a = np.maximum(a, smoothstep(.040, .016, across + .03 * along) * (along > 0) * smoothstep(length + .02, length - .02, along))
            a = np.maximum(a, smoothstep(.155, .125, px))
            shade = .78 + .22 * smoothstep(.06, .02, py) - .20 * smoothstep(.10, .06, px)
        else:  # rimed clump: many small grains around a few knots
            d = np.zeros((cell, cell), np.float32)
            knots, tight = rng.normal(0, .085, (rng.integers(2, 5), 2)), rng.uniform(.035, .06)
            for _ in range(150):
                q = np.clip(knots[rng.integers(len(knots))] + rng.normal(0, tight, 2), -.34, .34)
                g = cell * rng.uniform(.018, .050)
                splat(d, *(cell * (.5 + q)), g * rng.uniform(1, 1.7), g, .55, rng.uniform(0, 3.14))
            gy, gx = np.gradient(np.minimum(d, 2.2))
            a = smoothstep(.12, .75, d) * (.72 + .28 * smoothstep(.3, 1.6, d))
            shade = .74 + .16 * np.minimum(d, 1.6) + 1.6 * (.5 * gx + gy)
        frames.append(tint(np.clip(a, 0, 1), shade, (.68, .80, .89), (1, 1, 1)))
    return atlas(frames, 4, 8)


# ---------------------------------------------------------------- HUD

HUD_REGIONS = {  # x, y, width, height in the 1024 px runtime sheet
    "panel": (32, 32, 448, 160), "panel-compact": (512, 32, 224, 96), "button": (512, 152, 224, 72), "button-active": (768, 152, 224, 72),
    "meter-frame": (32, 224, 448, 64), "meter-charge": (32, 312, 448, 64), "meter-energy": (32, 400, 448, 64),
    "icon-fish": (512, 256, 128, 128), "icon-rare-fish": (672, 256, 128, 128), "icon-distance": (832, 256, 128, 128),
    "icon-paw": (512, 416, 128, 128), "icon-combo": (672, 416, 128, 128), "icon-wave": (832, 416, 128, 128),
    "landing-ring": (32, 512, 256, 256), "landing-ring-uncertain": (320, 576, 256, 256), "aim-dot": (624, 608, 64, 64), "arrow-offscreen": (736, 592, 96, 96)}
INK, SNOW, GLACIER, AMBER, CORAL = (.035, .105, .150), (.955, .980, .990), (.42, .80, .93), (.99, .74, .27), (.96, .42, .32)


def hud(size=2048):
    k = size / 1024
    sheet = np.zeros((size, size, 4), np.float32)

    def region(name):
        x, y, w, h = [int(v * k) for v in HUD_REGIONS[name]]
        yy, xx = np.mgrid[0:h, 0:w] + .5
        return sheet[y:y + h, x:x + w], xx / k, yy / k, w / k, h / k

    def paint(view, d, color, alpha=1.0):
        cover = np.clip(.5 - np.asarray(d) * k, 0, 1) * alpha
        old = view[..., 3]
        out = cover + old * (1 - cover)
        view[..., :3] = (np.asarray(color) * cover[..., None] + view[..., :3] * (old * (1 - cover))[..., None]) / np.maximum(out, 1e-6)[..., None]
        view[..., 3] = out

    def box(x, y, cx, cy, w, h, r):
        qx, qy = np.abs(x - cx) - w / 2 + r, np.abs(y - cy) - h / 2 + r
        return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

    def line(x, y, a, b, r):
        ax, ay, bx, by = *a, *b
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        return np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - r

    def oval(x, y, cx, cy, rx, ry):
        q = np.hypot((x - cx) / rx, (y - cy) / ry)
        return (q - 1) * min(rx, ry)
    for name, fill, edge in (("panel", INK, GLACIER), ("panel-compact", INK, GLACIER), ("button", INK, SNOW), ("button-active", GLACIER, SNOW)):
        v, x, y, w, h = region(name)
        d = box(x, y, w / 2, h / 2, w - 8, h - 8, 18)
        paint(v, d, fill, .80 if fill == INK else .95)
        paint(v, np.abs(d + 1.5) - 1.25, edge, .75)
        paint(v, d + 5, SNOW, .10 * smoothstep(h * .75, 0, y))
    for name, color in (("meter-frame", None), ("meter-charge", AMBER), ("meter-energy", GLACIER)):
        v, x, y, w, h = region(name)
        d = box(x, y, w / 2, h / 2, w - 8, h - 24, 20)
        if color is None:
            paint(v, d, INK, .82)
            paint(v, np.abs(d + 1.5) - 1.5, SNOW, .85)
            for i in range(1, 4):
                paint(v, np.maximum(np.abs(x - w * i / 4) - 1, d + 6), SNOW, .35)
        else:
            inner = box(x, y, w / 2, h / 2, w - 20, h - 36, 14)
            shade = .82 + .18 * smoothstep(h * .75, h * .25, y)
            paint(v, inner, np.asarray(color) * shade[..., None])
            paint(v, np.maximum(inner + 3, y - h * .46), SNOW, .28)

    def icon(name, color):
        v, x, y, w, h = region(name)
        paint(v, np.hypot(x - 64, y - 64) - 58, INK, .82)
        paint(v, np.abs(np.hypot(x - 64, y - 64) - 56) - 1.5, color, .9)
        return v, x, y
    for name, color in (("icon-fish", SNOW), ("icon-rare-fish", AMBER)):
        v, x, y = icon(name, color)
        body = np.maximum(np.hypot(x - 70, y - 90) - 40, np.hypot(x - 70, y - 38) - 40)
        tail = np.maximum(np.maximum(x - 46, 24 - x), np.abs(y - 64) - np.clip((48 - x) * .80 + 2, 0, 30))
        tail = np.maximum(tail, -(np.hypot(x - 18, y - 64) - 13))
        paint(v, np.minimum(body, tail), color)
        paint(v, np.hypot(x - 88, y - 60) - 3.4, INK)
        paint(v, np.maximum(np.abs(np.hypot(x - 62, y - 64) - 15) - 1.3, 70 - x), INK, .8)
    v, x, y = icon("icon-distance", GLACIER)
    paint(v, np.maximum(np.abs(np.hypot(x - 64, y - 54) - 0) - 21, -(np.hypot(x - 64, y - 54) - 8)), GLACIER)
    paint(v, np.maximum(np.abs(x - 64) - np.clip((98 - y) * .52, 0, 19), np.maximum(62 - y, y - 97)), GLACIER)
    paint(v, np.hypot(x - 64, y - 54) - 9, INK)
    v, x, y = icon("icon-paw", SNOW)
    paint(v, oval(x, y, 64, 80, 21, 16), SNOW)
    for cx, cy in ((36, 62), (49, 46), (64, 40), (79, 46), (92, 62)):
        paint(v, oval(x, y, cx, cy, 6.8, 8.6), SNOW)
    v, x, y = icon("icon-combo", CORAL)
    for i, alpha in enumerate((1, .75, .5)):
        cy = 46 + i * 18
        paint(v, np.minimum(line(x, y, (40, cy + 12), (64, cy - 6), 5), line(x, y, (64, cy - 6), (88, cy + 12), 5)), CORAL, alpha)
    v, x, y = icon("icon-wave", GLACIER)
    for i in range(3):
        wave = np.abs(y - (48 + 17 * i) - 5.5 * np.sin((x + 9 * i) * .165)) * .80 - 3.6
        paint(v, np.maximum(wave, np.abs(x - 64) - 36 + 3 * i), GLACIER, 1 - .2 * i)
    for name, color, dashes in (("landing-ring", GLACIER, 0), ("landing-ring-uncertain", CORAL, 12)):
        v, x, y, w, h = region(name)
        r, th = np.hypot(x - w / 2, y - h / 2), np.arctan2(y - h / 2, x - w / 2)
        gap = (np.abs((th * dashes / (2 * np.pi)) % 1 - .5) - .30) * 2 * np.pi * r / dashes if dashes else -9
        paint(v, np.maximum(np.abs(r - 104) - 8.5, gap - 2.5), INK, .6)  # dark keyline: these also lie on snow
        paint(v, np.maximum(np.abs(r - 104) - 6, gap), color)
        paint(v, np.abs(r - 90) - 3.5, INK, .45), paint(v, np.abs(r - 90) - 1.7, SNOW, .95)
        paint(v, r - 88, color, .13)
        for a in np.arange(4) * np.pi / 2 + np.pi / 4:
            c, s = np.cos(a), np.sin(a)
            tick = line(x, y, (w / 2 + 60 * c, h / 2 + 60 * s), (w / 2 + 78 * c, h / 2 + 78 * s), 2.8)
            paint(v, tick - 2, INK, .5), paint(v, tick, SNOW, .95)
    v, x, y, w, h = region("aim-dot")
    r = np.hypot(x - 32, y - 32)
    paint(v, r - 9, INK, .85), paint(v, r - 6, SNOW), paint(v, np.abs(r - 20) - 4, INK, .7), paint(v, np.abs(r - 20) - 2, SNOW)
    v, x, y, w, h = region("arrow-offscreen")
    lean = np.abs(y - 48)  # a chevron with rounded corners, mirrored about its axis
    head = line(x, lean, (30, 34), (72, 0), 8.5)
    paint(v, head - 4, INK, .85), paint(v, head, AMBER)
    alpha = core.halve(sheet[..., 3:])
    small = np.concatenate([core.halve(sheet[..., :3] * sheet[..., 3:]) / np.maximum(alpha, 1e-6), alpha], -1)

    def encode(a):  # hidden texels continue the edge colour, so filtering never pulls in a dark fringe
        a[..., :3] = core.dilate(a[..., :3], a[..., 3] >= .5 / 255, 3)
        return core.png_bytes(core.to8(a))
    return {"hud": (encode(sheet), encode(small))}


MATERIALS = {"snow": snow, "ice": ice, "water": water, "fur": fur, "wet-surface": wet_surface}
EFFECTS = {"splash": splash, "foam": foam, "snow-particles": snow_particles}
