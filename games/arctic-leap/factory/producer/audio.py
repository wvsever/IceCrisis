"""Synthesised ambience and gameplay sounds. 48 kHz, 16-bit PCM."""
import numpy as np

import core

RATE = 48000


def band(rng, n, low, high, slope=0.0):
    """Circular band-limited noise, so any length loops without a click."""
    f = np.fft.rfftfreq(n, 1 / RATE)
    shape = 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** 6) / np.sqrt(1 + (f / high) ** 6)
    shape = shape * np.maximum(f, 20) ** -slope
    shape[0] = 0
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * shape, n)
    return x / np.sqrt(np.mean(x * x))


def slow(rng, n, period):
    """Looping 0..1 modulation with features of roughly the given period in seconds."""
    count = max(3, int(n / RATE / period))
    phase = np.arange(n) / n
    x = sum(rng.uniform(.4, 1) / np.sqrt(k) * np.sin(2 * np.pi * (k * phase + rng.random())) for k in range(1, count + 1))
    x = (x - x.min()) / (x.max() - x.min())
    return x


def decay(t, attack, tail):
    return np.where(t < 0, 0, (1 - np.exp(-np.maximum(t, 0) / attack)) * np.exp(-np.maximum(t, 0) / tail))


def bubbles(rng, n, count, start, spread, low, high, level=1.0):
    """Minnaert-style resonant drops: short sines whose pitch rises as they collapse."""
    out, t = np.zeros(n), np.arange(n) / RATE
    for _ in range(count):
        at, freq, tail = start + rng.exponential(spread), rng.uniform(low, high), rng.uniform(.012, .045)
        i = int(at * RATE)
        m = min(n - i, int(tail * 9 * RATE))
        if m <= 0:
            continue
        u = t[:m]
        out[i:i + m] += rng.uniform(.25, 1) * level * decay(u, .0012, tail) * np.sin(2 * np.pi * freq * (u + 2.2 * u * u))
    return out


def finish(x, peak_db, fade=.012):
    """Remove DC, taper both ends and set the sample peak."""
    x = np.asarray(x, float)
    x = x - x.mean(0)
    n, m = len(x), int(fade * RATE)
    if m:
        ramp = np.ones(n)
        ramp[:48] = np.linspace(0, 1, 48)
        ramp[-m:] = np.linspace(1, 0, m)
        x = x * (ramp if x.ndim == 1 else ramp[:, None])
    return x / np.abs(x).max() * 10 ** (peak_db / 20)


def ambience(seconds=32):
    rng = np.random.default_rng(401)
    n = seconds * RATE
    gust, breath = slow(rng, n, 5), slow(rng, n, 2.2)
    lap = np.clip(slow(rng, n, 1.4) * 1.6 - .6, 0, 1) ** 1.5
    whistle = np.clip(gust * 1.7 - .7, 0, 1) ** 2
    crack = np.zeros(n)
    for at, low in ((9.3, 90), (21.7, 62)):  # distant ice settling
        i, m = int(at * RATE), int(2.2 * RATE)
        u = np.arange(m) / RATE
        crack[i:i + m] += decay(u, .010, .45) * (np.sin(2 * np.pi * low * u - 9 * np.exp(-u * 7)) + .5 * band(rng, m, 60, 420))
    channels = []
    for c in range(2):
        r = np.random.default_rng(410 + c)
        x = .55 * band(r, n, 60, 380, .5) * (.35 + .65 * gust) + .20 * band(r, n, 350, 1500, .3) * (.15 + .85 * gust * breath)
        x += .055 * band(r, n, 760, 980) * whistle + .16 * band(r, n, 500, 3800, .4) * lap + .10 * band(r, n, 35, 130)
        x += .20 * np.roll(crack, c * 260)
        x += .06 * bubbles(r, n, 130, 0, seconds / 2.2, 380, 1100) * (.3 + lap)
        channels.append(x)
    # No fade: the loop point is continuous because every layer is circular or silent there.
    return finish(np.stack(channels, 1), -9, fade=0)


def catch():
    rng = np.random.default_rng(421)
    n = int(.42 * RATE)
    t = np.arange(n) / RATE
    snap = decay(t - .020, .0008, .012) * band(rng, n, 900, 5200)
    body = decay(t - .020, .0015, .050) * np.sin(2 * np.pi * (190 * t + 4 * np.exp(-t * 30)))
    slap = sum(decay(t - at, .001, .022) * g for at, g in ((.075, .8), (.118, .55), (.171, .4), (.235, .22))) * band(rng, n, 500, 3200, .2)
    return finish(.8 * snap + .9 * body + .55 * slap + .25 * bubbles(rng, n, 9, .05, .07, 600, 1500), -3)


def climb():
    rng = np.random.default_rng(431)
    n = int(1.25 * RATE)
    t = np.arange(n) / RATE
    x = np.zeros(n)
    for at, g in ((.03, .9), (.36, .75), (.70, 1.0)):  # claws bite, then drag
        for k in range(5):
            x += g * .5 * decay(t - at - k * .007, .0004, .006) * band(rng, n, 1800, 8000)
        rasp = np.clip(slow(rng, n, .02), .2, 1)
        x += g * .34 * decay(t - at - .035, .03, .085) * band(rng, n, 900, 4600, .2) * rasp
        x += g * .5 * decay(t - at, .004, .045) * np.sin(2 * np.pi * 105 * t)
    x += .35 * bubbles(rng, n, 46, .12, .33, 700, 2100) + .16 * decay(t - .72, .05, .2) * band(rng, n, 400, 3000, .3)
    return finish(x, -5, .06)


def jump():
    rng = np.random.default_rng(441)
    n = int(.55 * RATE)
    t = np.arange(n) / RATE
    push = decay(t, .003, .045) * np.sin(2 * np.pi * (80 * t + 2.2 * np.exp(-t * 26)))
    crunch = decay(t, .002, .040) * band(rng, n, 700, 4200) * np.clip(slow(rng, n, .008), .1, 1)
    air = decay(t - .05, .07, .11) * band(rng, n, 260, 1300, .3)
    return finish(.9 * push + .55 * crunch + .42 * air, -4, .08)


def land():
    rng = np.random.default_rng(451)
    n = int(.85 * RATE)
    t = np.arange(n) / RATE
    x = np.zeros(n)
    for at, g in ((0, 1.0), (.082, .75)):  # fore paws, then hind
        x += g * decay(t - at, .002, .085) * np.sin(2 * np.pi * (52 * t + 1.6 * np.exp(-np.maximum(t - at, 0) * 24)))
        x += g * .55 * decay(t - at, .0015, .050) * band(rng, n, 350, 3400, .2) * np.clip(slow(rng, n, .006), .15, 1)
    x += .10 * decay(t - .12, .02, .20) * band(rng, n, 1800, 6500) * np.clip(slow(rng, n, .012) * 1.6 - .5, 0, 1)
    return finish(x, -3, .10)


def splash():
    rng = np.random.default_rng(461)
    n = int(1.9 * RATE)
    t = np.arange(n) / RATE
    thump = decay(t, .003, .075) * np.sin(2 * np.pi * (66 * t + 2.0 * np.exp(-t * 18)))
    burst = decay(t, .006, .16) * band(rng, n, 300, 5200, .35)
    spray = decay(t - .10, .11, .34) * band(rng, n, 1500, 8500, .2) * (.5 + .5 * slow(rng, n, .04))
    cavity = decay(t - .13, .02, .12) * np.sin(2 * np.pi * (120 * t + 55 * t * t))
    return finish(.8 * thump + .9 * burst + .34 * spray + .35 * cavity + .30 * bubbles(rng, n, 85, .16, .36, 420, 1700), -3, .25)


GAMEPLAY = {"catch": catch, "climb": climb, "jump": jump, "land": land, "splash": splash}


def tracks(asset):
    source = {"ambience": ambience} if asset == "arctic-ambience" else GAMEPLAY
    return {role: core.wav_bytes(make(), RATE) for role, make in source.items()}
