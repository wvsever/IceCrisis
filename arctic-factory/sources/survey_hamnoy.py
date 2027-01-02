"""Makes measured/hamnoy.json from the open height models of Kartverket: E10 over the islands at Hamnøy, Sakrisøya and Reine, their shores, bridges, houses, fish racks and trees, and the peaks around.

    python sources/survey_hamnoy.py --tiles DIR

DIR keeps the downloaded tiles (about 90 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
Works as `survey_atlantic_road.py` does and uses its parts. Needs NumPy. One to one, turned so that the road runs towards -z.
"""
import argparse
import json
import urllib.request
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, calm, model, read, right, sought, spaced, tiff

HERE = Path(__file__).resolve().parent
ZONE = URL.replace("25832", "25833")
EAST, NORTH, TILE, SIZE = 418500, 7535000, (1400, 1400), (4200, 4200)          # metres, EPSG:25833, one point a metre
# Read by eye from a shaded picture of the surface model, metres from the north-west corner; the search finds the road from it.
GUESS = [(3503, 530), (3478, 560), (3463, 600), (3465, 640), (3473, 700), (3475, 760), (3470, 850), (3457, 900), (3452, 950), (3458, 1000), (3465, 1060), (3468, 1110), (3462, 1140), (3440, 1170), (3400, 1215), (3350, 1245), (3300, 1255), (3262, 1254), (3230, 1250),
         (3200, 1246), (3140, 1241), (3100, 1241), (3060, 1243), (3018, 1246), (2960, 1247), (2900, 1260), (2850, 1290), (2810, 1330), (2775, 1390), (2745, 1470), (2725, 1530), (2710, 1580), (2690, 1640), (2660, 1670), (2600, 1682), (2560, 1680), (2540, 1675), (2510, 1662), (2475, 1648), (2400, 1632),
         (2330, 1620), (2295, 1610), (2272, 1607), (2230, 1603), (2180, 1596), (2130, 1586), (2090, 1576), (2060, 1565), (2035, 1555), (2020, 1549), (2000, 1541), (1982, 1525), (1968, 1514), (1950, 1508), (1925, 1507), (1900, 1513), (1885, 1523), (1872, 1538), (1862, 1556), (1848, 1585), (1815, 1630), (1760, 1660), (1690, 1690), (1650, 1740), (1600, 1810), (1550, 1850), (1480, 1885), (1400, 1895),
         (1330, 1870), (1260, 1845), (1220, 1870), (1180, 1895), (1120, 1895), (1060, 1875), (990, 1855), (950, 1820), (910, 1805), (880, 1808), (840, 1830), (815, 1855), (785, 1893), (750, 1949), (732, 1987), (714, 2025), (697, 2070), (696, 2110), (715, 2145),
         (750, 2190), (772, 2250), (770, 2310), (757, 2370), (775, 2430), (787, 2490), (780, 2550), (780, 2620), (806, 2690), (870, 2755), (960, 2805), (1040, 2860), (1070, 2910), (1083, 2960), (1105, 3020), (1128, 3080), (1138, 3130)]
OVER = [(3016, 3264), (2033, 2274)]               # the two long bridges: from and to, metres to the east
TURN = 140                                        # degrees from east to south into which -z points
LAND, STEP = (-490, -1690, 1400, 3700), 5         # the land of the stage in the turned frame: corner and size, and metres between its points
FAR, WIDE = 25, (-3240, -5240, 8500, 8500)       # the peaks: metres between their points, corner and size; the corner of the land is one of the points
REACH = 45                                        # metres from the road within which trees are kept
# Fields of racks on which cod dries, read from the same picture: about where their middle lies, and how far it is to their edge.
BRIDGES = [((817, 2249), (851, 2257)), ((1393, 1970), (1379, 2004)), ((742, 2041), (754, 2049)), ((831, 2400), (827, 2415)), ((2412, 1594), (2403, 1612))]  # narrow bridges and jetties for people on foot: where they begin and end
FLOATS = [((3419, 1147), (3394, 1091))]           # the floating quay in the harbour of Hamnøy, between two rows of boats
RACKS = [(2943, 1312, 40), (2700, 1718, 24), (2742, 1722, 20), (2607, 1700, 24), (2512, 1622, 27), (2290, 1705, 26), (3283, 1281, 20), (862, 2462, 18), (852, 1794, 26), (862, 2318, 32)]




def centreline(surface, ground):
    # The long bridges are narrower than what is sought: there the middle of what stands over the water is the road.
    p = np.array(GUESS, float); over = lambda p: np.any([(p[:, 0] > a) & (p[:, 0] < b) & (p[:, 1] < 1620) for a, b in OVER], 0)
    for reach in (12, 6, 4):
        p = spaced(p, 5); p = sought(surface, p, reach, over(p))
    p = spaced(p, 4); on = np.flatnonzero(over(p)); w = np.arange(-7, 7.1, .5); at = p[on, None] + right(p)[on, None] * w[:, None]; high = read(surface, at) - read(ground, at) > 2; many = high.sum(1)
    p[on] += right(p)[on] * calm(np.where((many > 6) & (many < 22), (high * w).sum(1) / np.maximum(many, 1), 0), 3)[:, None]
    return spaced(calm(spaced(p, 2), 24), 1)


def pieces(mask):
    """Places that hang together, as lists of rows and columns."""
    h, w = mask.shape; left = mask.copy(); out = []
    for s in np.flatnonzero(mask):
        y, x = divmod(int(s), w)
        if not left[y, x]:
            continue
        left[y, x] = False; line = [(y, x)]
        for b, a in line:
            for j, i in ((b + 1, a), (b - 1, a), (b, a + 1), (b, a - 1)):
                if 0 <= j < h and 0 <= i < w and left[j, i]:
                    left[j, i] = False; line.append((j, i))
        out.append(np.array(line))
    return out


def grown(mask, times=1):
    for _ in range(times):
        m = mask.copy(); m[1:] |= mask[:-1]; m[:-1] |= mask[1:]; m[:, 1:] |= mask[:, :-1]; m[:, :-1] |= mask[:, 1:]; mask = m
    return mask


def box(q):
    """The smallest rectangle around places: its middle, the angle of its first side, and its two sides."""
    best = None
    for a in np.radians(np.arange(0, 90, 2)):
        u, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)]); x, y = q @ u, q @ v
        x0, x1, y0, y1 = np.percentile(x, 1.5), np.percentile(x, 98.5), np.percentile(y, 1.5), np.percentile(y, 98.5); size = (x1 - x0 + 1) * (y1 - y0 + 1)
        if best is None or size < best[0]:
            best = size, u * (x0 + x1) / 2 + v * (y0 + y1) / 2, a, x1 - x0 + 1, y1 - y0 + 1
    return best[1:]


def roof(q, z):
    """The gable roof that fits a rectangle of heights best: the angle of its ridge, along and across it, its middle, how much it falls for each metre, and how far most heights lie from it."""
    middle, a, w, d = box(q); best = None
    for turned, along, over in ((a, w, d), (a + np.pi / 2, d, w)):
        y = (q - middle) @ [-np.sin(turned), np.cos(turned)]; m = np.stack([np.abs(y), np.ones(len(y))], 1); fit = np.linalg.lstsq(m, z, rcond=None)[0]; off = np.abs(z - m @ fit); fit = np.linalg.lstsq(m[off < np.percentile(off, 80) + .01], z[off < np.percentile(off, 80) + .01], rcond=None)[0]; off = np.median(np.abs(z - m @ fit))
        if best is None or off < best[-1]:
            best = turned, along, over, middle, max(0, -fit[0]), off
    return best


def spread(a):
    """How far the heights around each place lie apart."""
    p = np.pad(a, 1, mode="edge"); five = [p[1:-1, 1:-1], p[2:, 1:-1], p[:-2, 1:-1], p[1:-1, 2:], p[1:-1, :-2]]; return np.maximum.reduce(five) - np.minimum.reduce(five)


def outline(mask, tolerance=1.2):
    """The longest border of places that hang together, along their edges, with as few corners as lie within the tolerance of it. Holes are closed."""
    h, w = mask.shape; p = np.pad(mask, 1); nexts = {}
    for j, i in zip(*np.nonzero(p)):                                           # each edge with the place on its right
        for free, a, b in ((p[j - 1, i], (i, j), (i + 1, j)), (p[j, i + 1], (i + 1, j), (i + 1, j + 1)), (p[j + 1, i], (i + 1, j + 1), (i, j + 1)), (p[j, i - 1], (i, j + 1), (i, j))):
            if not free:
                nexts.setdefault(a, []).append(b)
    rings = []
    while nexts:
        at = start = next(iter(nexts)); ring = []
        while at in nexts:
            ring.append(at); to = nexts[at].pop(); nexts.pop(at) if not nexts[at] else None; at = to
            if at == start:
                break
        rings.append(ring)
    ring = np.array(max(rings, key=len), float) - 1

    def fewer(q):
        if len(q) < 3:
            return [q[0]]
        d = q[-1] - q[0]; l = np.hypot(*d); off = np.abs(d[0] * (q[:, 1] - q[0, 1]) - d[1] * (q[:, 0] - q[0, 0])) / l if l else np.hypot(*(q - q[0]).T); k = int(off.argmax())
        return [q[0]] if off[k] <= tolerance else fewer(q[:k + 1]) + fewer(q[k:])
    k = int(np.hypot(*(ring - ring[0]).T).argmax()); return np.array(fewer(ring[:k + 1]) + fewer(np.r_[ring[k:], ring[:1]]))


def quays(surface, ground, road):
    """What is level and stands 1.7 to 5 m over open water, or is the level edge of land that drops into it. First the ground with the one large fill that its model has not got yet; then for each quay its height and its outline."""
    sea = ground <= .05; on = np.zeros(sea.shape, bool)
    for x, y in spaced(road, 2):
        on[int(y) - 5:int(y) + 6, int(x) - 5:int(x) + 6] = True
    over = sea & (surface > 1.7) & (surface < 5) & (rough(surface) < .4) & ~on; filled = ground.copy()
    for c in pieces(over):
        if len(c) < 1000:
            continue
        (b, a), (b1, a1) = c.min(0) - 6, c.max(0) + 7; part = np.zeros((b1 - b, a1 - a), bool); part[c[:, 0] - b, c[:, 1] - a] = True
        part = ~grown(~grown(part, 5), 5); z = np.median(surface[c[:, 0], c[:, 1]]); filled[b:b1, a:a1] = np.where(part & sea[b:b1, a:a1], np.minimum(surface[b:b1, a:a1], z), filled[b:b1, a:a1]); over[c[:, 0], c[:, 1]] = False
    new = sea & (filled > .05); sea = filled <= .05; new = grown(new, 2); level = ~sea & (spread(filled) < .3) & (filled > 1.5) & (filled < 5); back = level & grown(~sea & grown(sea) & (filled > 1.5) & (filled < 5), 2)
    for _ in range(4):
        back |= level & grown(back)
    edge = grown(back, 2) & ~sea & (filled > 1.3) & (filled < 5); all_, out = (over & sea) | ((back | edge) & ~on & ~new), []
    high = np.where(sea, surface, filled)
    for c in pieces(all_):
        z = high[c[:, 0], c[:, 1]]; middle = np.median(z); c = c[np.abs(z - middle) < .6]
        if len(c) < 24 or middle < 2 or np.subtract(*np.percentile(z, [80, 20])) > .8:
            continue
        b, a = c.min(0) - 3; part = np.zeros(tuple(c.max(0) - c.min(0) + 7), bool); part[c[:, 0] - b, c[:, 1] - a] = True; part = ~grown(~grown(part, 2), 2); most = max(pieces(part), key=len)
        if len(most) < 24:
            continue
        part[:] = False; part[most[:, 0], most[:, 1]] = True; cut = np.s_[b:b + part.shape[0], a:a + part.shape[1]]; beside = grown(part, 3) & ~grown(part, 1) & sea[cut]; wet = (part & sea[cut]).sum() / part.sum()
        # What is level over the water was built. On land the quay ends at once, where rock and broken stone go on into the water; and level rock is small.
        if len(most) < (24 if wet > .3 else 60) or wet < .3 and (beside.sum() < 12 or (surface[cut][beside] < .7).mean() < .45):
            continue
        out.append((middle, outline(part) + [a, b]))
    return filled, out


def rough(surface):
    p = np.pad(surface, 1, mode="edge"); return np.maximum(np.abs(p[1:-1, 2:] + p[1:-1, :-2] - 2 * surface), np.abs(p[2:, 1:-1] + p[:-2, 1:-1] - 2 * surface))


def houses(surface, ground, inside):
    """Roofs: what stands over the ground, is a rectangle, and fits a gable. For each its middle, the angle of its ridge, along and across it, the heights of its ridge and its eaves, and of the ground under it."""
    high = surface - ground; left = (high > 2) & inside; p = np.pad(surface, 1, mode="edge"); bent = rough(surface); out = []
    step = np.max([np.abs(p[1:-1, 2:] - surface), np.abs(p[1:-1, :-2] - surface), np.abs(p[2:, 1:-1] - surface), np.abs(p[:-2, 1:-1] - surface)], 0) > 1.3
    # First what stands alone; then what is left when steps are cut out, thin parts taken off, and quays; at last large smooth things that are no clean rectangle.
    for cut, thin, over, fill, most in ((0, 0, 2, .72, .25), (1, 0, 2, .66, .25), (0, 1, 2, .72, .25), (0, 2, 2, .72, .25), (1, 1, 2, .7, .25), (1, 0, 4, .66, .3), (0, 1, 4, .66, .35), (1, 1, 4, .55, .8)):
        core = left & (high > over) & ~(step if cut else np.False_); core = ~grown(~core, thin) if thin else core; more = 2 * thin + 1.6 * cut
        for c in pieces(core):
            if len(c) < 9:
                continue
            j, i = c.T; q = c[:, ::-1] + .5; z = surface[j, i]; a, w, d, middle, fall, off = roof(q, z); solid = len(c) / (w * d); w, d = w + more, d + more; under = np.median(ground[j, i]); ridge = np.percentile(z, 95); long, wide = max(w, d), min(w, d)
            if solid < fill or wide < 3.6 or long > 90 or long / wide > 6 or off > most or w * d < (20 if most < .5 else 80) or ridge - under < 2.7 or (fall < .12 and ridge - under < 4.2) or left[j, i].mean() < .8 or np.median(bent[j, i]) > .3:
                continue
            out.append((*middle, a, w, d, ridge, ridge - min(fall * d / 2, .6 * (ridge - under)), under)); r = int(long) + 2; b, k = np.mgrid[max(0, int(middle[1]) - r):int(middle[1]) + r, max(0, int(middle[0]) - r):int(middle[0]) + r]; u, v = k + .5 - middle[0], b + .5 - middle[1]
            on = (np.abs(u * np.cos(a) + v * np.sin(a)) < w / 2 + .8) & (np.abs(v * np.cos(a) - u * np.sin(a)) < d / 2 + .8); left[b[on], k[on]] = False
    return out


def fields(surface, ground):
    """The racks: the rectangle around each field, its first side along the rows."""
    high = surface - ground; out = []
    for x, y, r in RACKS:
        j, i = np.mgrid[y - r:y + r, x - r:x + r]; h = high[j, i]; near = (i - x) ** 2 + (j - y) ** 2 < r * r; on = (h > 1.6) & (h < 6) & near; most = max(pieces(grown(on, 2) & near), key=len); q = np.stack([i[most[:, 0], most[:, 1]], j[most[:, 0], most[:, 1]]], 1) + .5
        middle, a, w, d = box(q); u, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)]); z = h[most[:, 0], most[:, 1]]; uneven = []
        for k in (u, v):                                                       # across the rows the mean goes up and down
            n = np.floor((q - middle) @ k).astype(int); n -= n.min(); mean = np.bincount(n, z) / np.maximum(np.bincount(n), 1); uneven.append(np.abs(np.diff(mean[2:-2])).mean())
        if uneven[0] > uneven[1]:
            a += np.pi / 2; w, d = d, w
        out.append((*middle, a, max(6, w - 3), max(3, d - 3)))
    return out


def trees(surface, ground, road, taken):
    """Tops of what is rough and stands 2.6 to 12 m over the ground, at least four metres apart, near the road but not on it."""
    p = np.pad(rough(surface) > .5, 1); many = sum(np.roll(p, (a, b), (0, 1)).astype(int) for a in (-1, 0, 1) for b in (-1, 0, 1))[1:-1, 1:-1]; high = np.where(taken | (many < 5), 0, surface - ground); j, i = np.nonzero((high > 2.6) & (high < 12) & (ground > .4)); q = np.stack([i, j], 1) + .5; far = np.full(len(q), 1e9)
    for k in range(0, len(road), 6):
        far = np.minimum(far, np.hypot(*(q - road[k]).T))
    keep = (far < REACH) & (far > 9.5); j, i, q = j[keep], i[keep], q[keep]; order = np.argsort(-high[j, i], kind="stable"); free = np.ones(high.shape, bool); out = []
    for n in order:
        if free[j[n], i[n]]:
            out.append((*q[n], high[j[n], i[n]])); free[max(0, j[n] - 4):j[n] + 5, max(0, i[n] - 4):i[n] + 5] = False
    return out


def runs(a, unit):
    """Each row as pieces of land: the column where one begins, its first height, and the steps from one point to the next. Between them lies the sea."""
    rows = []
    for row in np.rint(a / unit).astype(int):
        edge = np.flatnonzero(np.diff(np.r_[0, row > 0, 0])); rows.append([[int(i), int(row[i]), *np.diff(row[i:k]).tolist()] for i, k in zip(edge[::2], edge[1::2])])
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "hamnoy.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True)
    surface, ground = (model(name, arguments.tiles, EAST, NORTH, TILE, SIZE, 2000, ZONE) for name in ("DOM", "DTM")); p = centreline(surface, ground); across = p[:, None] + right(p)[:, None] * np.arange(-1.5, 1.6, .5)[:, None]
    top, under = np.median(read(surface, across), 1), np.median(read(ground, across), 1); free = top - under > 1.2; edge = np.flatnonzero(np.diff(np.r_[0, free, 0])); joined = []
    for a, b in zip(edge[::2], edge[1::2]):                                    # the same bridge where a pier or a car breaks it
        joined[-1:] = [[joined[-1][0], int(b)]] if joined and a - joined[-1][1] < 12 else [*joined[-1:], [int(a), int(b)]]
    bridges = [[a, b] for a, b in joined if b - a > 9]; on = np.zeros(len(p), bool)
    for a, b in bridges:
        on[a:b] = True
    pad = np.pad(np.where(on, top, under), 7, mode="edge"); level = calm(np.median(np.lib.stride_tricks.sliding_window_view(pad, 15), 1), 80)
    if np.abs(np.diff(level)).max() > .12:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%} at {np.abs(np.diff(level)).argmax()} m: the line has left the road")

    filled, decks = quays(surface, ground, p)

    # The frame: turned, so that little sea is stored; x is to the right of the way that -z goes.
    t = np.radians(TURN); way, side = np.array([np.cos(t), np.sin(t)]), np.array([-np.sin(t), np.cos(t)]); middle = np.round((p.min(0) + p.max(0)) / 2); turned = lambda q: np.stack([(q - middle) @ side, -(q - middle) @ way], -1); back = lambda x, z: middle + side * np.asarray(x)[..., None] - way * np.asarray(z)[..., None]
    grid = lambda corner, size, step: (corner[0] + np.arange(size[0] // step + 1) * step, corner[1] + np.arange(size[1] // step + 1) * step); fine = np.arange(STEP) - (STEP - 1) / 2
    gx, gz = grid(LAND[:2], LAND[2:], STEP); land = np.mean([read(filled, back(*np.meshgrid(gx + a, gz + b))) for a in fine for b in fine], 0); path = arguments.tiles / "far.tif"; many, half = 1100, 5500
    if not path.exists():
        e, n = EAST + middle[0], NORTH + SIZE[1] - middle[1]
        with urllib.request.urlopen(ZONE.format(model="DTM", e=e - half - 1200, n=n - half, e1=e + half - 1200, n1=n + half, w=many, h=many), timeout=120) as answer:
            path.write_bytes(answer.read())
    far, (fx, fz) = tiff(path), grid(WIDE[:2], WIDE[2:], FAR); corner = middle - [half + 1200, half]; coarse = (np.arange(3) - 1) * 8
    if not (-5 < far.min() and far.max() < 1200):
        raise ValueError(f"peaks from {far.min()} to {far.max()} m cannot be right")
    peaks = np.mean([read(far, (back(*np.meshgrid(fx + a, fz + b)) - corner) / 10) for a in coarse for b in coarse], 0)

    j, i = np.mgrid[:SIZE[1], :SIZE[0]]; q = turned(np.stack([i + .5, j + .5], -1)); inside = (q[..., 0] > LAND[0] + 45) & (q[..., 0] < LAND[0] + LAND[2] - 45) & (q[..., 1] > LAND[1] + 45) & (q[..., 1] < LAND[1] + LAND[3] - 45); taken = np.zeros(inside.shape, bool)
    for x, y in spaced(p, 2):                                                         # nothing on the road is a house
        taken[int(y) - 5:int(y) + 6, int(x) - 5:int(x) + 6] = True
    def cover(x, y, a, w, d, more):
        r = int(np.hypot(w, d) / 2 + more) + 1; j, i = np.mgrid[max(0, int(y) - r):min(SIZE[1], int(y) + r), max(0, int(x) - r):min(SIZE[0], int(x) + r)]; u, v = i + .5 - x, j + .5 - y
        on = (np.abs(u * np.cos(a) + v * np.sin(a)) < w / 2 + more) & (np.abs(v * np.cos(a) - u * np.sin(a)) < d / 2 + more); taken[j[on], i[on]] = True
    racks = fields(surface, filled)
    for field in racks:
        cover(*field, 3)
    homes = houses(surface, filled, inside & ~taken)
    for home in homes:
        cover(*home[:5], 2)
    grow = trees(surface, filled, p, taken)
    # An angle in the plan of the survey, from east to south, becomes one from x to z.
    turn = lambda a: float((np.degrees(a) - TURN - 90) % 180); place = lambda x, y: [round(float(v), 1) for v in turned(np.array([x, y]))]
    short = lambda v: json.dumps(v, separators=(",", ":")); origin = [EAST + float(middle[0]), NORTH + SIZE[1] - float(middle[1])]
    data = {"title": "E10 over the islands at Hamnøy, Sakrisøya and Reine in Lofoten: road, ground, bridges, houses, fish racks and trees, and the peaks around, from Kartverket's height models",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Changed: turned, reduced and smoothed; houses, racks and trees found in it.",
            "frame": {"crs": "EPSG:25833", "origin": origin, "minusZ": [round(float(way[0]), 6), round(-float(way[1]), 6)], "sea": "y = 0 is the zero of NN2000"}, "bridges": bridges,
            "columns": {"road": "x, z, height, every 5 m", "houses": "x, z, degrees from x to z of the ridge, metres along it and across, height of the ridge and of the eaves over the sea, height of the ground", "racks": "x, z, degrees of the rows, metres along and across them", "trees": "x, z, height", "quays": "height over the sea, then x and z of each corner", "footbridges": "x and z of both ends, height", "floats": "x and z of both ends", "rows": "pieces of land: first column, first height, steps; all else is sea"}}
    lists = {"road": [[round(float(v), 2) for v in (*turned(p[k]), level[k])] for k in range(0, len(p), 5)], "houses": [[*place(x, y), round(turn(a)), *(round(float(v), 1) for v in rest)] for x, y, a, *rest in homes],
             "racks": [[*place(x, y), round(turn(a)), round(float(w), 1), round(float(d), 1)] for x, y, a, w, d in racks], "trees": [[*place(x, y), round(float(h), 1)] for x, y, h in grow],
             "quays": [[round(float(z), 2), *(v for x, y in ring for v in place(x, y))] for z, ring in decks if inside[tuple(np.clip(ring.mean(0).astype(int)[::-1], 0, SIZE[1] - 1))]],
             "footbridges": [[*place(*a), *place(*b), round(float(np.median([max(read(surface, np.array([[x + i, y + j]]))[0] for i in (-1, 0, 1) for j in (-1, 0, 1)) for x, y in np.linspace(a, b, 12)])), 1)] for a, b in BRIDGES], "floats": [[*place(*a), *place(*b)] for a, b in FLOATS]}
    text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, corner2, step, unit, a in (("ground", LAND, STEP, .1, land), ("peaks", WIDE, FAR, 1, peaks)):
        text += f',\n "{name}": {{"x": {corner2[0]}, "z": {corner2[1]}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in runs(a, unit)) + "\n]}"
    arguments.out.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, steepest {np.abs(np.diff(level)).max():.1%}, bridges {bridges}, {len(homes)} houses, {len(grow)} trees, {len(lists["quays"])} quays, {arguments.out.stat().st_size} bytes")
    return p, homes, racks, grow, turned, decks


if __name__ == "__main__":
    main()
