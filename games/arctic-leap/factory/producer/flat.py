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


def cells(seed, count, size=SIZE, warp=0.0):
    """Tileable distances to the nearest and second-nearest of jittered grid points."""
    rng = np.random.default_rng(seed)
    jitter = rng.random((count, count, 2)) * .9 + .05
    y, x = np.meshgrid((np.arange(size) + .5) / size * count, (np.arange(size) + .5) / size * count, indexing="ij")
    if warp:
        y = (y + warp * spectrum(seed + 1000, 1.6, 2, 60, size=size)) % count
        x = (x + warp * spectrum(seed + 2000, 1.6, 2, 60, size=size)) % count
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


def pack(color, rough, height, texel, metallic=0.0):
    """Four maps at master and runtime size; normals are derived separately at each size."""
    flat = np.zeros(rough.shape, np.float32) + metallic
    out = {"base-color": (core.to8(np.clip(color, 0, 1)), core.to8(np.clip(core.halve(color), 0, 1))),
           "normal": (core.encode_normal(core.tile_normal(height, texel)),
                      core.encode_normal(core.tile_normal(core.halve(height), texel * 2))),
           "roughness": (core.to8(np.clip(rough, 0, 1)), core.to8(np.clip(core.halve(rough), 0, 1))),
           "metallic": (core.to8(flat), core.to8(core.halve(flat)))}
    return {k: tuple(core.png_bytes(v) for v in pair) for k, pair in out.items()}


def snow():
    """2 m tile: wind-packed drifts with sparkling grain."""
    drift = spectrum(1, 1.5, 3, 40, (1, 2.0))
    grain, fine = spectrum(2, .9, 40, 300), spectrum(3, .2, 200, 1000)
    color = mix((.86, .905, .95), (.955, .965, .975), np.clip(.55 + .28 * drift + .08 * grain, 0, 1))
    color = color * (1 + .010 * fine)[..., None]
    sparkle = smoothstep(3.1, 3.7, fine)
    return pack(color, .90 + .025 * grain - .45 * sparkle, .0050 * drift + .0007 * grain + .00012 * fine, 2 / SIZE)


def ice():
    """2 m tile: cloudy blue ice with fractures and bubble trails."""
    cloud, grain = spectrum(11, 1.8, 1, 40), spectrum(12, 1.0, 20, 260)
    warp = spectrum(13, 1.7, 2, 30)
    a, b = cells(14, 5, warp=.10)
    a2, b2 = cells(15, 13, warp=.16)
    fracture = smoothstep(.035, 0, b - a + .010 * warp) + .45 * smoothstep(.035, 0, b2 - a2 + .012 * warp) * (cloud > .1)
    fracture = np.clip(fracture, 0, 1)
    bubble_a, _ = cells(16, 74)
    bubbles = smoothstep(.17, .10, bubble_a) * (cloud > .55)
    color = mix((.30, .56, .69), (.70, .85, .91), np.clip(.45 + .26 * cloud + .05 * grain, 0, 1))
    color = mix(color, (.90, .965, .985), fracture * .55)
    color = mix(color, (.88, .95, .97), bubbles * .5)
    return pack(color, .20 + .05 * cloud + .02 * grain + .28 * fracture, .0032 * cloud + .00035 * grain - .0022 * fracture, 2 / SIZE)


def water():
    """4 m tile: wind-driven swell and capillary ripples on deep water."""
    swell = spectrum(21, 1.7, 3, 20, (1, 1.9))
    chop, ripple = spectrum(22, 1.7, 9, 60, (1, 1.6)), spectrum(23, 1.3, 50, 260)
    height = .030 * swell + .0105 * chop + .0011 * ripple
    crest = smoothstep(.6, 3.0, swell * .7 + chop * .7)
    color = mix((.012, .070, .105), (.035, .165, .205), np.clip(.45 + .22 * swell + .10 * chop, 0, 1))
    color = mix(color, (.16, .34, .38), crest * .35)
    return pack(color, .055 + .020 * np.clip(ripple, -1, 2) + .05 * crest, height, 4 / SIZE)


def fur():
    """0.4 m tile: dense creamy guard hair lying along -V."""
    strand = spectrum(31, .35, 90, 900, (1, 14))
    lock = spectrum(32, 1.1, 10, 90, (1, 5))
    broad = spectrum(33, 1.9, 1, 8)
    shade = np.clip(.55 + .17 * lock + .10 * strand, 0, 1)
    color = mix((.70, .635, .52), (.945, .925, .865), shade)
    color = mix(color, (.86, .79, .66), np.clip(.18 + .14 * broad, 0, .5))
    return pack(color, .80 + .05 * strand, .00075 * lock + .00022 * strand, .4 / SIZE)


def wet_surface():
    """2 m tile: meltwater film pooling on packed snow and ice."""
    base = spectrum(41, 1.9, 1, 30)
    grain = spectrum(42, 1.0, 40, 300)
    pool = smoothstep(.25, -.25, base + .03 * grain)
    drop_a, _ = cells(43, 58)
    drops = smoothstep(.22, .12, drop_a) * (1 - pool) * (spectrum(44, 1.5, 2, 20) > .5)
    color = mix((.70, .79, .84), (.33, .50, .59), pool)
    color = color * (1 + .035 * grain * (1 - pool))[..., None]
    rough = mix(.42 + .05 * grain, .045, np.maximum(pool, drops))
    height = (.0030 * base + .0006 * grain) * (1 - pool) + .00045 * pool * spectrum(45, 1.6, 4, 40) + .0011 * drops
    return pack(color, rough, height, 2 / SIZE)


# ---------------------------------------------------------------- effects

def splat(canvas, x, y, rx, ry, alpha, angle=0.0, soft=1.0):
    """Soft elliptical droplet, accumulated as coverage."""
    h, w = canvas.shape
    r = max(rx, ry) * 1.6 + 2
    x0, x1, y0, y1 = int(max(x - r, 0)), int(min(x + r + 1, w)), int(max(y - r, 0)), int(min(y + r + 1, h))
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1] + .5
    dx, dy = xx - x, yy - y
    c, s = np.cos(angle), np.sin(angle)
    d = np.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry)
    cover = np.clip((1 + .35 * soft - d) / (.7 * soft), 0, 1) ** 1.2 * alpha
    block = canvas[y0:y1, x0:x1]
    canvas[y0:y1, x0:x1] = 1 - (1 - block) * (1 - cover)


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
    premultiplied = core.halve(sheet[..., :3] * alpha) / np.maximum(small_alpha, 1e-4)
    small = np.concatenate([np.where(small_alpha > 1e-4, premultiplied, core.halve(sheet[..., :3])), small_alpha], -1)
    pair = tuple(core.png_bytes(core.to8(np.clip(x, 0, 1))) for x in (sheet, small))
    return {"sheet": pair}, dict(columns=columns, rows=rows, frames=len(frames), fps=fps)


def tint(alpha, shade, dark=(.55, .72, .80), light=(.97, .99, 1.0)):
    return np.concatenate([mix(np.asarray(dark), np.asarray(light), np.clip(shade, 0, 1)), alpha[..., None]], -1).astype(np.float32)


def splash(cell=512, count=16):
    """Crown splash: a rising ragged sheet, ballistic droplets and fading mist."""
    rng = np.random.default_rng(301)
    n = 640
    side = rng.uniform(-1, 1, n)
    speed = rng.uniform(.55, 1.0, n) ** .7
    vx, vy = side * rng.uniform(.35, 1.0, n) * .78, speed * rng.uniform(1.0, 1.55, n) * (1 - .22 * side ** 2)
    size, born = .0026 + .0095 * rng.random(n) ** 2.2, rng.uniform(0, .10, n)
    base = cell * .84
    x = (np.arange(cell) + .5) / cell * 2 - 1
    frames = []
    for i in range(count):
        t = (i + .6) / count
        a = np.zeros((cell, cell), np.float32)
        height = 1.65 * (1.05 * t * 1.9 - 2.3 * t * t)
        spread = .16 + .55 * t ** .6
        yy = (base - np.arange(cell) - .5)[:, None] / cell
        flare = x[None] / (1 + .9 * np.clip(yy, 0, None))  # the sheet leans outward as it rises
        wall = np.exp(-(np.abs(flare) / (spread + .06)) ** 5) * (.52 + .48 * smoothstep(0, spread, np.abs(flare)))
        rim = [.5 + .5 * noise(np.stack([flare * f, 0 * flare + t * d, 0 * flare], -1), k)
               for f, d, k in ((7, .8, 5), (22, 1.5, 6), (55, 2.5, 7))]
        top = np.maximum(height, 0) * .66 * wall * (.42 + .40 * rim[0] + .42 * rim[1] ** 2 + .22 * rim[2] ** 2)
        rise = np.clip(yy / np.maximum(top, 1e-3), 0, 2)
        grid = np.stack(np.broadcast_arrays(x[None] * 9, yy * 11 - t * 7, 0 * yy), -1)
        streak = np.stack(np.broadcast_arrays(flare * 34, yy * 5 - t * 6, 0 * yy), -1)
        # Thin, streaked water: densest at the foot, tearing open towards the rim.
        body = .92 - .50 * np.clip(rise, 0, 1) + .42 * noise(streak, 7) + .25 * noise(grid * 2.7, 8)
        a = (smoothstep(1.06, .80, rise) * smoothstep(-.020, .004, yy) * np.clip(body, 0, 1)
             * smoothstep(.004, .03, top) * smoothstep(1.0, .40, t)).astype(np.float32)
        for k in range(n):
            u = t - born[k]
            if u <= 0:
                continue
            px, py = side[k] * .10 + vx[k] * u, 1.62 * (vy[k] * u * .92 - 1.18 * u * u)
            if py < -.01:
                continue
            heading = np.arctan2(-(vy[k] * .92 - 2.36 * u), vx[k])
            r = size[k] * cell * (1 - .35 * t)
            splat(a, cell / 2 + px * cell * .74, base - py * cell, r * 1.55, r, .95 * smoothstep(1.05, .7, t), heading)
        mist = np.exp(-((x[None] / (.30 + .45 * t)) ** 2 + ((yy - .10 - .16 * t) / (.10 + .15 * t)) ** 2))
        a = 1 - (1 - np.clip(a, 0, 1)) * (1 - .34 * mist * (yy > -.02) * smoothstep(0, .2, t) * smoothstep(1.05, .4, t) * (.7 + .5 * noise(grid * .6, 9)).clip(0, 1))
        ring = np.exp(-((yy + .012) / .012) ** 2) * smoothstep(.40 + .50 * t, .12 + .40 * t, np.abs(x[None])) * .55 * (1 - .8 * t)
        a = np.clip(1 - (1 - a) * (1 - ring), 0, 1)
        shade = .50 + .35 * a + .28 * noise(grid * 1.6, 12)
        frames.append(tint(a.astype(np.float32), shade))
    return atlas(frames, 4, 20)


def foam(cell=512, count=16):
    """Seamlessly looping sea foam: bubble lace that opens, drifts and closes."""
    a, b = cells(311, 9, cell, .20)
    a2, b2 = cells(312, 21, cell, .26)
    big = [spectrum(313 + i, 1.7, 1, 9, size=cell) for i in range(4)]
    y, x = np.mgrid[0:cell, 0:cell] / cell * 2 - 1
    falloff = smoothstep(.98, .40, np.hypot(x, y) + .10 * big[0])
    frames = []
    for i in range(count):
        t = 2 * np.pi * i / count
        body = .5 + .30 * (np.cos(t) * big[1] + np.sin(t) * big[2])
        lace = smoothstep(.16 + .07 * body, .02, b - a) + .75 * smoothstep(.20, .03, b2 - a2) * (body > .35)
        alpha = np.clip(lace * (.55 + .5 * body) + .40 * smoothstep(.75, 1.25, body), 0, 1) * falloff
        frames.append(tint(alpha.astype(np.float32), .62 + .4 * alpha + .06 * big[3], (.70, .83, .88), (1, 1, 1)))
    return atlas(frames, 4, 12)


def snow_particles(cell=256, count=16):
    """Sixteen flakes and clumps, used as a random-start flipbook."""
    rng = np.random.default_rng(321)
    y, x = np.mgrid[0:cell, 0:cell] / cell * 2 - 1
    r, th = np.hypot(x, y), np.arctan2(y, x)
    frames = []
    for i in range(count):
        if i % 2 == 0:  # dendrite
            th2 = np.abs((th + rng.uniform(0, 1) + np.pi / 6) % (np.pi / 3) - np.pi / 6)
            px, py = r * np.cos(th2), r * np.sin(th2)
            reach = rng.uniform(.62, .78)
            a = smoothstep(.034, .012, py) * (px < reach)
            for k in range(rng.integers(3, 6)):
                at = reach * (.28 + .16 * k)
                along = (px - at) * .5 + py * .866
                across = np.abs(-(px - at) * .866 + py * .5)
                a = np.maximum(a, smoothstep(.028, .010, across) * (along > 0) * (along < rng.uniform(.10, .24) * (1.1 - at)))
            a = np.maximum(a, smoothstep(.13, .10, px)) * smoothstep(.82, .60, r)
        else:  # rimed clump
            a = np.zeros((cell, cell), np.float32)
            for _ in range(rng.integers(7, 15)):
                q = np.clip(rng.normal(0, .11, 2), -.2, .2)
                splat(a, cell * (.5 + q[0]), cell * (.5 + q[1]), *(cell * rng.uniform(.06, .13, 2)), .75, rng.uniform(0, 3), 1.6)
        frames.append(tint(np.clip(a, 0, 1).astype(np.float32), .72 + .3 * a, (.80, .88, .94), (1, 1, 1)))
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
        paint(v, np.maximum(d + 6, y - h * .5), SNOW, .055)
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
        paint(v, np.maximum(np.abs(r - 104) - 6, gap), color)
        paint(v, np.abs(r - 90) - 1.5, SNOW, .8)
        paint(v, r - 88, color, .13)
        for a in np.arange(4) * np.pi / 2 + np.pi / 4:
            c, s = np.cos(a), np.sin(a)
            paint(v, line(x, y, (w / 2 + 62 * c, h / 2 + 62 * s), (w / 2 + 80 * c, h / 2 + 80 * s), 2.5), SNOW, .9)
    v, x, y, w, h = region("aim-dot")
    r = np.hypot(x - 32, y - 32)
    paint(v, r - 9, INK, .85), paint(v, r - 6, SNOW), paint(v, np.abs(r - 20) - 1.6, SNOW, .9)
    v, x, y, w, h = region("arrow-offscreen")
    head = np.maximum(np.abs(y - 48) - np.clip((82 - x) * .68, 0, 40), np.maximum(26 - x, x - 82))
    notch = np.maximum(np.abs(y - 48) - np.clip((44 - x) * 1.1, 0, 40), x - 44)
    head = np.maximum(head, -notch)
    paint(v, head - 4, INK, .85), paint(v, head, AMBER)
    alpha = core.halve(sheet[..., 3:])
    small = np.concatenate([core.halve(sheet[..., :3] * sheet[..., 3:]) / np.maximum(alpha, 1e-6), alpha], -1)
    return {"hud": tuple(core.png_bytes(core.to8(np.clip(s, 0, 1))) for s in (sheet, small))}


MATERIALS = {"snow": snow, "ice": ice, "water": water, "fur": fur, "wet-surface": wet_surface}
EFFECTS = {"splash": splash, "foam": foam, "snow-particles": snow_particles}
