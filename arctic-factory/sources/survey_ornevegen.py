"""Makes measured/ornevegen.json from the open height models of Kartverket: the eleven hairpins of Ornevegen (Fv63) above the Geirangerfjord, the wall they come down, the shore, the mountains around, the streams that fall into the fjord, and the houses of Geiranger.

    python sources/survey_ornevegen.py --tiles DIR

DIR keeps the downloaded tiles (about 90 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
The road, the land and the mountains are measured by `survey_trollstigen.py`. Needs NumPy. Nothing is turned here: x is east and z is south, in metres, one to one; the sea is 0.
"""
import heapq
import urllib.request
from types import SimpleNamespace
import numpy as np
from survey_atlantic_road import URL, model, read, tiff
from survey_trollstigen import SHORE, main, mean

PLACE = SimpleNamespace(
    file="ornevegen.json", title="Ørnevegen, Fv63: road, ground and shore from above Ørnesvingen down to the Geirangerfjord, the mountains around, the waterfalls and the houses of Geiranger, from Kartverket's height models",
    east=404200, north=6887990, tile=(750, 1050), size=(1500, 2100),           # metres, EPSG:25832, one point a metre
    # The eleven bends by the names that Kartverket's register of place names has for them: Ørnesvingen, Bjørkhaugsvingen, Årsethaugsvingen, Brattebakksvingen, Kleivasvingen, Gjølsvingen,
    # Skredhagesvingen, Storåkersvingen, Svarthammarsvingen, Ekresvingen and Seljesvingen. Read by eye from a shaded picture, metres from the north-west corner.
    bends=[(212, 493), (870, 718), (420, 800), (1072, 678), (765, 1103), (1080, 1145), (758, 1215), (1093, 1360), (823, 1328), (1108, 1495), (848, 1412)],
    start=(895, 130), bridge=None, end=[(1130, 1645), (1415, 2025)], by={3: [(447, 850), (520, 897), (730, 920), (790, 950)], 9: [(843, 1347), (863, 1355), (913, 1380), (953, 1400)]}, gentle=(2,),
    over=[((1130, 1643), 14)],                 # Grandebrua, a short bridge over the Grandeelva: the ground model has no road there
    river=[(1123, 650), (1158, 880), (1175, 970), (1135, 1090), (1115, 1220), (1130, 1440), (1135, 1560), (1130, 1640), (1140, 1740), (1170, 1835)],
    land=(80, 100, 1395, 1980), step=5, far=45, fine=5, wide=(-5680, -1430, 12015, 11025), unit=2, planes=True, zero=0, sea=True)
# The ground from which water runs to the waterfalls in the fjord, one point every 5 m, and where each of them is looked for: name, and a place close to where it reaches the fjord.
RUNS = (398500, 6885500, 5500, 6500)
FALLS = [("Friaren", 401247, 6887053), ("", 402057, 6889378), ("", 403427, 6889463), ("Gjerdefossen", 403727, 6889323)]
SISTERS = ((400335, 6887395), (400640, 6887640), 7)  # Dei sju systrene: over the edge between these two places fall so many threads
VILLAGE = (405600, 6885700, 1700, 1700)


def fetched(path, name, e, n, w, h, every):
    if not path.exists():
        with urllib.request.urlopen(URL.format(model=name, e=e, n=n, e1=e + w, n1=n + h, w=w // every, h=h // every), timeout=120) as answer:
            path.write_bytes(answer.read())
    return tiff(path).astype(float)


def falls(tiles, middle):
    """Where water runs down into the fjord: from every point on to the next one over which it can leave, as if all hollows were full."""
    e, n, w, h = RUNS; a = fetched(tiles / "runs.tif", "DTM", e, n, w, h, 5); H, W = a.shape; z = a.ravel().tolist(); to = [-1] * (H * W); seen = bytearray(H * W); line = []
    for i in range(H * W):
        y, x = divmod(i, W)
        if z[i] < SHORE or y in (0, H - 1) or x in (0, W - 1):
            heapq.heappush(line, (z[i], i)); seen[i] = 1
    order = []
    while line:
        high, i = heapq.heappop(line); order.append(i); y, x = divmod(i, W)
        for j in (i + d * W + f for d in (-1, 0, 1) for f in (-1, 0, 1) if (d or f) and 0 <= y + d < H and 0 <= x + f < W):
            if not seen[j]:
                seen[j] = 1; to[j] = i; heapq.heappush(line, (max(high + 1e-4, z[j]), j))
    much = np.ones(H * W)
    for i in order[::-1]:
        if to[i] >= 0:
            much[to[i]] += much[i]
    place = lambda i: (e + (i % W + .5) * 5, n + h - (i // W + .5) * 5)
    near = lambda p, far: [i for i in range(H * W) if z[i] >= SHORE and abs(place(i)[0] - p[0]) < far and abs(place(i)[1] - p[1]) < far]
    from_ = {}
    for i, j in enumerate(to):
        if j >= 0 and (j not in from_ or much[i] > much[from_[j]]):
            from_[j] = i
    out = []

    def add(way, water):
        # Every twenty metres, from above to the fjord.
        p = np.array([place(i) for i in way]); p = np.stack([np.convolve(np.pad(p[:, k], 2, mode="edge"), np.ones(5) / 5, "valid") for k in (0, 1)], 1); y = np.minimum.accumulate([z[i] for i in way])
        far = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, far[-1], max(2, int(round(far[-1] / 20)) + 1)); q = np.stack([np.interp(t, far, v) for v in (p[:, 0], p[:, 1], y)], 1)
        corner = np.array([PLACE.east + middle[0], PLACE.north + PLACE.size[1] - middle[1]])
        out.append({"water": round(water, 2), "way": [[round(float(x - corner[0])), round(float(corner[1] - v)), round(float(u))] for x, v, u in q]})
    for name, x, y in FALLS:
        i = max(near((x, y), 60), key=lambda i: much[i] if to[i] >= 0 else 0); water = much[i] * 25 / 1e6; way = [i]
        while way[-1] in from_ and z[way[-1]] < 620 and len(way) < 260:
            way.append(from_[way[-1]])
        add(way[::-1], water)
    (x0, y0), (x1, y1), many = SISTERS
    for k in range(many):
        # From the edge of the cliff straight down. `inland` goes away from the fjord, at right angles to the line between the two places.
        u = (k + .5) / many; x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u; l = np.hypot(x1 - x0, y1 - y0); inland = (-(y1 - y0) / l, (x1 - x0) / l); way = []
        for far in range(-120, 260, 5):
            px, py = x + inland[0] * far, y + inland[1] * far; i = int((n + h - py) // 5) * W + int((px - e) // 5)
            if z[i] >= SHORE and (not way or i != way[-1]):
                way.append(i)
            if z[i] > 440:
                break
        add(way[::-1], 4.07 / many)
    return out


def houses(tiles, middle):
    """What stands smooth and steep-sided over the ground: middle, height of the ground, half the length and the width, height, and the way of its length in degrees."""
    e, n, w, h = VILLAGE; top, under = (fetched(tiles / f"village-{name}.tif", name, e, n, w, h, 1) for name in ("DOM", "DTM")); high = top - under
    bend = np.abs(top - mean(top, 1)); on = (high > 2.4) & (high < 20) & (under > SHORE) & (mean(bend, 1) < .28); on = mean(on.astype(float), 1) > .55; on = (mean(on.astype(float), 1) > .2) & (high > 1.8)
    trees = (high > 3) & (mean(bend, 1) > .5); woods = mean(trees.astype(float), 11); left = on.copy(); out = []; corner = np.array([PLACE.east + middle[0], PLACE.north + PLACE.size[1] - middle[1]])
    for j0, i0 in np.argwhere(on):
        if not left[j0, i0]:
            continue
        group, line = [], [(j0, i0)]; left[j0, i0] = False
        while line:
            j, i = line.pop(); group.append((j, i))
            for a, b in ((j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)):
                if 0 <= a < h and 0 <= b < w and left[a, b]:
                    left[a, b] = False; line.append((a, b))
        if not 45 <= len(group) < 5000:
            continue
        g = np.array(group, float); best = None
        for turn in range(0, 90, 3):
            c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn)); u, v = g[:, 1] * c + g[:, 0] * s, g[:, 0] * c - g[:, 1] * s; size = np.ptp(u) + 1, np.ptp(v) + 1
            if best is None or size[0] * size[1] < best[0]:
                best = size[0] * size[1], turn, size, ((u.max() + u.min()) / 2, (v.max() + v.min()) / 2)
        area, turn, (long, wide), (u, v) = best
        # A house fills its own rectangle, a large hotel at least half of it, and its roof is smooth; the top of a tree among others is none of it.
        rows = tuple(np.array(group).T)
        if len(group) / area < (.5 if len(group) > 600 else .66) or min(long, wide) < 5 or np.median(bend[rows]) > .13 or woods[rows].mean() > .42:
            continue
        c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn)); x, y = u * c - v * s, v * c + u * s
        if wide > long:
            long, wide, turn = wide, long, turn + 90
        out.append([round(float(e + x + .5 - corner[0]), 1), round(float(corner[1] - (n + h - y - .5)), 1), round(float(np.median(under[rows])), 1), round(long / 2, 1), round(wide / 2, 1), round(float(np.percentile(high[rows], 90)), 1), int(turn)])
    return out


if __name__ == "__main__":
    main(PLACE, __doc__, lambda tiles, middle: {"falls": falls(tiles, middle), "houses": houses(tiles, middle)})
