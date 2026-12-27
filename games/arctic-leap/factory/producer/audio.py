"""Synthesised ambience and gameplay sounds. 44.1 kHz, 16-bit PCM."""
import numpy as np

import core

RATE = 44100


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


def bubbles(rng, n, count, start, spread, low, high, loop=False):
    """Minnaert-style resonant drops: short sines that rise slightly as they collapse, thinning out with time."""
    out = np.zeros(n)
    for _ in range(count):
        late = rng.random() * n / RATE if loop else rng.exponential(spread)
        freq = low * (high / low) ** rng.random()
        tail = rng.uniform(9, 20) / freq
        i, u = int((start + late) * RATE), np.arange(int(tail * 7 * RATE)) / RATE
        if not loop and i + len(u) > n:
            continue
        level = rng.uniform(.2, 1) * (1 if loop else np.exp(-late / spread / 2))
        out[(i + np.arange(len(u))) % n] += level * decay(u, .0008, tail) * np.sin(2 * np.pi * freq * u * (1 + .04 * u / tail))
    return out


def high_pass(x, corner):
    """Causal second-order cut, circular over the array."""
    s = 1j * np.fft.rfftfreq(len(x), 1 / RATE)[:, None] / corner
    flat = np.fft.irfft(np.fft.rfft(x.reshape(len(x), -1), axis=0) * (s / (1 + s)) ** 2, len(x), axis=0)
    return flat.reshape(x.shape)


def loudness(x):
    """Highest 100 ms RMS above 150 Hz, in dBFS: a rough stand-in for perceived level."""
    y = high_pass(np.asarray(x, float), 150)
    power = np.convolve((y * y).reshape(len(y), -1).mean(1), np.ones(RATE // 10) / (RATE // 10), "same")
    return 10 * np.log10(power.max())


def finish(x, level, fade=0.0):
    """Remove rumble, set the loudness, round off peaks at -3 dBFS and taper the ends of one-shots."""
    n, m = len(x), int(fade * RATE)
    x = high_pass(np.concatenate([x, 0 * x]) if m else x, 35)[:n]
    if m:
        x[:32] *= np.linspace(0, 1, 32)
        x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    gain, y = 1.0, x
    for _ in range(4):  # the soft limit lowers the level a little, so settle on it
        gain *= 10 ** ((level - loudness(y)) / 20)
        y = .70 * np.tanh(x * gain / .70)
    return y


def ambience(seconds=14):
    """Polar wind over open water. Without single memorable events, so that a short loop does not give itself away."""
    rng = np.random.default_rng(401)
    n = seconds * RATE
    t = np.arange(n) / RATE
    gust, breath = .3 + .7 * slow(rng, n, 3.5), slow(rng, n, 1.3)
    pitch = 260 * 2 ** (1.3 * (.7 * gust + .3 * breath))  # the wind's resonance climbs with its strength
    laps = [(k + rng.uniform(.1, .9)) * seconds / 12 for k in range(12)]
    channels = []
    for c in range(2):
        r = np.random.default_rng(410 + c)
        x = .42 * band(r, n, 70, 420, .5) * (.45 + .55 * gust) + .16 * band(r, n, 350, 2400, .5) * (.25 + .75 * gust * breath)
        for f in 200 * 2 ** (np.arange(10) / 4):
            x += .27 * band(r, n, f * .93, f * 1.07) * np.exp(-(np.log2(pitch / f) / .22) ** 2) * (.2 + .8 * gust)
        for at in laps:  # wavelets against the floe, each a little left or right
            since = (t - at + .012 * r.uniform(-1, 1)) % seconds
            swell = decay(since, .16, r.uniform(.16, .30)) * r.uniform(.5, 1)
            x += .40 * swell * band(r, n, 260, 1900, .5) + .10 * swell * band(r, n, 1500, 6000, .3)
            x += .12 * np.roll(bubbles(r, n, 14, 0, .22, 420, 1500), int((at + .10) * RATE))
        channels.append(x)
    return finish(np.stack(channels, 1), -27)  # circular throughout, so the loop point is continuous


def catch():
    """Jaws snap on a wet fish, which slaps twice or three times."""
    rng = np.random.default_rng(421)
    n = int(.42 * RATE)
    t = np.arange(n) / RATE
    x = .9 * decay(t - .004, .0006, .010) * band(rng, n, 900, 6000)
    x += .8 * decay(t - .004, .0015, .032) * np.sin(2 * np.pi * (170 * t + 2.2 * (1 - np.exp(-t * 40))))
    for at, g in ((.072, .62), (.121, .44), (.183, .28)):
        x += g * (decay(t - at, .0012, .016) * band(rng, n, 450, 3600, .2) + .6 * decay(t - at, .002, .020) * band(rng, n, 160, 500))
    return finish(x + .20 * bubbles(rng, n, 14, .05, .06, 900, 3200), -16, .05)


def climb():
    """Three claw holds: bite, drag through ice, then water running off the coat."""
    rng = np.random.default_rng(431)
    n = int(1.25 * RATE)
    t = np.arange(n) / RATE
    x = np.zeros(n)
    for at, g in ((.01, .85), (.35, .72), (.70, 1.0)):
        for k in range(5):
            x += g * .5 * decay(t - at - k * rng.uniform(.004, .009), .0004, .005) * band(rng, n, 1600, 8000)
        rasp = np.clip(slow(rng, n, .012) * 1.7 - .4, .08, 1)
        x += g * .42 * decay(t - at - .03, .035, .075) * band(rng, n, 800, 4800, .2) * rasp
        x += g * .55 * decay(t - at, .004, .030) * band(rng, n, 70, 240)
    x += .22 * bubbles(rng, n, 70, .10, .40, 900, 3600) + .10 * decay(t - .72, .06, .16) * band(rng, n, 500, 4000, .3)
    return finish(x, -18, .10)


def jump():
    """Hind paws push off packed snow and the body rushes past."""
    rng = np.random.default_rng(441)
    n = int(.50 * RATE)
    t = np.arange(n) / RATE
    push = decay(t, .004, .035) * np.sin(2 * np.pi * (78 * t + 1.8 * (1 - np.exp(-t * 30))))
    crunch = decay(t, .003, .038) * band(rng, n, 600, 4600, .1) * np.clip(slow(rng, n, .004) * 1.8 - .5, .05, 1)
    rush = decay(t - .04, .06, .075)
    air = rush * band(rng, n, 250, 900, .3) + .6 * rush * t / .2 * band(rng, n, 800, 2600, .3)
    return finish(.8 * push + .8 * crunch + .40 * air, -18, .12)


def land():
    """Fore paws, then hind paws, into snow over solid ice."""
    rng = np.random.default_rng(451)
    n = int(.70 * RATE)
    t = np.arange(n) / RATE
    x = np.zeros(n)
    for at, g in ((0, 1.0), (.082, .72)):
        u = np.maximum(t - at, 0)
        x += g * .9 * decay(t - at, .002, .055) * np.sin(2 * np.pi * (58 * u + 2.4 * (1 - np.exp(-u * 32))))
        x += g * .8 * decay(t - at, .002, .040) * band(rng, n, 90, 420, .2)
        x += g * .55 * decay(t - at, .0015, .045) * band(rng, n, 500, 4200, .2) * np.clip(slow(rng, n, .004) * 1.8 - .5, .08, 1)
    x += .09 * decay(t - .10, .03, .13) * band(rng, n, 1500, 6500) * np.clip(slow(rng, n, .008) * 1.8 - .6, 0, 1)
    return finish(x, -15, .14)


def splash():
    """Slap of the surface, the cavity closing, then spray raining back."""
    rng = np.random.default_rng(461)
    n = int(1.8 * RATE)
    t = np.arange(n) / RATE
    slap = decay(t, .002, .030) * band(rng, n, 250, 6500, .2) + .7 * decay(t, .003, .055) * np.sin(2 * np.pi * (62 * t + 2.0 * (1 - np.exp(-t * 20))))
    rush = decay(t - .02, .05, .20) * band(rng, n, 220, 3200, .5)
    gulp = decay(t - .20, .03, .070) * (np.sin(2 * np.pi * (105 * t + 70 * t * t)) + .8 * band(rng, n, 120, 520))
    spray = decay(t - .10, .16, .30) * band(rng, n, 1400, 9000, .3) * (.45 + .55 * slow(rng, n, .03))
    return finish(.85 * slap + .75 * rush + .45 * gulp + .26 * spray + .20 * bubbles(rng, n, 240, .14, .36, 600, 3800), -14, .35)


GAMEPLAY = {"catch": catch, "climb": climb, "jump": jump, "land": land, "splash": splash}


def tracks(asset):
    source = {"ambience": ambience} if asset == "arctic-ambience" else GAMEPLAY
    return {role: core.wav_bytes(make(), RATE) for role, make in source.items()}
