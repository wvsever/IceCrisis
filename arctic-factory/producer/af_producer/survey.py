"""The surveyed stretch of the Atlantic road: sources/measured/atlantic-road.json as numbers. Road and bridges of any scene or part come from here."""
import json
from functools import lru_cache
from pathlib import Path
import numpy as np

FILE = Path(__file__).resolve().parents[2] / "sources" / "measured" / "atlantic-road.json"
BRIDGES = ("hulvagen_west", "hulvagen_east", "storseisundet", "east")       # as they come along the road; the first two names are probable, not checked


@lru_cache(1)
def data():
    return json.loads(FILE.read_text(encoding="utf-8"))


@lru_cache(1)
def ground():
    """(heights in metres by row and column, x of the first column, z of the first row, metres between two points). The sea is 0."""
    g = data()["ground"]; out = np.zeros((g["height"], g["width"]))
    for j, row in enumerate(g["rows"]):
        i = 0
        for v in row:
            if v < 0:
                i -= v
            else:
                out[j, i] = v / 10; i += 1
        if i != g["width"]:
            raise ValueError(f"{FILE.name}: row {j} has {i} points")
    return out, g["x"], g["z"], g["step"]


def road(s):
    """x, height and z of the road so many metres from its start, smooth through the stations."""
    p = np.array(data()["road"]["stations"])[:, [0, 2, 1]]; p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    f = np.clip(np.asarray(s, float) / data()["road"]["step"], 0, len(p) - 3); i = np.minimum(f.astype(int), len(p) - 4); u = (f - i)[..., None]; a, b, c, d = (p[i + k] for k in range(4))
    return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))


def bridge(n):
    """Where bridge `n` begins and ends, in metres from the start of the road."""
    b = data()["bridges"][n]; return b["from"], b["to"]


@lru_cache(1)
def stretches():
    """The road between the bridges, in lengths of 160 m at most: from and to, in metres from its start."""
    d = data(); edges = [0, *(v for b in d["bridges"] for v in (b["from"], b["to"])), (len(d["road"]["stations"]) - 1) * d["road"]["step"]]; out = []
    for a, b in zip(edges[::2], edges[1::2]):
        m = np.linspace(a, b, int(np.ceil((b - a) / 160)) + 1).tolist(); out += zip(m, m[1:])
    return tuple(out)


def place(at):
    """Where the part of a piece of the road stands: x, z and yaw in degrees. Its X axis runs from its first end to its last, halfway between them."""
    a, b = road(np.array(at)); d = b - a
    return float(a[0] + b[0]) / 2, float(a[2] + b[2]) / 2, float(np.degrees(np.arctan2(-d[2], d[0]))) % 360


def height(x, z):
    """The surveyed ground at places, straight between its points; 0 at sea."""
    h, x0, z0, step = ground(); c, r = (np.clip((np.asarray(v, float) - o) / step, 0, n - 1.001) for v, o, n in ((x, x0, h.shape[1]), (z, z0, h.shape[0]))); i, j = c.astype(int), r.astype(int); u, v = c - i, r - j
    return (h[j, i] * (1 - u) + h[j, i + 1] * u) * (1 - v) + (h[j + 1, i] * (1 - u) + h[j + 1, i + 1] * u) * v


def banked(far, level, y, steep):
    """How surely the ground is a bank of broken stone under the road, 0 to 1: it falls away from the road at the angle at which such stone rests."""
    s = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    return s(.7, 1.8, level - y) * s(.32, .48, steep) * s(.35, .5, (level - y) / np.maximum(far - 4, 1)) * s(7, 8, far) * (1 - s(26, 29, far))


@lru_cache(None)
def stones(at, apart, seed=5):
    """Places on the banks beside a piece of the road, about `apart` metres from each other: x, height and z over the sea."""
    r = np.random.RandomState(seed); a, b = at; s, d = np.meshgrid(np.arange(a + apart / 2, b, apart), np.arange(7.6, 28, apart * .84)); s, d = s.ravel(), d.ravel(); out = []
    for side in (-1, 1):
        q = np.clip(s + r.uniform(-.4, .4, len(s)) * apart, a + .5, b - .5); f = d + r.uniform(-.35, .35, len(s)) * apart; p = road(q); t = road(q + .5) - road(q - .5); t /= np.hypot(t[:, 0], t[:, 2])[:, None]
        x, z = p[:, 0] - t[:, 2] * f * side, p[:, 2] + t[:, 0] * f * side; y = height(x, z); steep = np.hypot(height(x + 2, z) - height(x - 2, z), height(x, z + 2) - height(x, z - 2)) / 4
        under = np.min([height(x + i, z + j) for i in (-1.5, 0, 1.5) for j in (-1.5, 0, 1.5)], 0)      # at the water's edge nothing was surveyed
        k = (banked(f, p[:, 1], y, steep) > r.uniform(.3, .7, len(s))) & (under > .2); out.append(np.stack([x, (y + under) / 2, z], 1)[k])
    return np.concatenate(out)


def banks():
    """The pieces of the road with a bank worth drawing, as indices of `stretches`."""
    return tuple(i for i, at in enumerate(stretches()) if len(stones(at, 1.7)) > 60)


def lowest(at):
    """The lowest place of a piece of the road, in metres over the sea: the zero of its part."""
    return float(road(np.linspace(*at, 200))[:, 1].min())


def deck(at, step):
    """The line of a piece of the road in the space of its part: about every `step` metres, height over the sea."""
    a, b = at; p = road(np.linspace(a, b, max(2, int(round((b - a) / step)) + 1))); x, z, yaw = place(at); c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
    p[:, 0] -= x; p[:, 2] -= z; return np.stack([c * p[:, 0] - s * p[:, 2], p[:, 1], s * p[:, 0] + c * p[:, 2]], 1)
