"""Makes measured/trollstigen.json from the open height models of Kartverket: the eleven hairpins of Rv63, the wall they climb, the bridge, the river with the waterfall, and the mountains around; and from the road register which barrier stands where.

    python sources/survey_trollstigen.py --tiles DIR

DIR keeps the downloaded tiles (about 100 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
What stands at the edge of the road (guard stones, concrete walls, the railing of the bridge) comes from the road register NVDB of Statens vegvesen.
Works as `survey_atlantic_road.py` does and uses its parts. `survey` makes any such road from its PLACE; `survey_ornevegen.py` and `survey_bergsbotn.py` use it too. Needs NumPy. Nothing is turned here: x is east and z is south, in metres, one to one.
"""
import argparse
import heapq
import json
import re
import urllib.request
from pathlib import Path
from types import SimpleNamespace
import numpy as np
from survey_atlantic_road import sought, URL, calm, model, read, spaced, tiff

HERE = Path(__file__).resolve().parent
PLACE = SimpleNamespace(
    file="trollstigen.json", title="Trollstigen, Rv63: road, ground, bridge and river from the valley to above the eleventh bend, and the mountains around, from Kartverket's height models",
    east=430400, north=6924000, tile=(1000, 1200), size=(3000, 3600),          # metres, EPSG:25832, one point a metre
    # Read by eye from a picture of the slopes, metres from the north-west corner. The search finds the road between them: the eleven bends, and a place on each side of the bridge.
    bends=[(1140, 573), (1225, 322), (1293, 1614), (1428, 1380), (1238, 1750), (1470, 1688), (1127, 1660), (1110, 1822), (1016, 1463), (1005, 1888), (752, 1184)],
    start=(1085, 345), bridge=[(1188, 1821), (1146, 1807)], end=[(796, 1570)], before=6,         # the bridge comes before the bend with that number, counted from 0
    # Where the old road leaves the new one below the fourth bend, so the search cannot take it, and the cars stop above the bridge.
    by={3: [(1378, 1577), (1396, 1470)], 2: [(1270, 650), (1305, 1200)], 4: [(1467, 1612)], 6: [(1430, 1715), (1400, 1737), (1362, 1760), (1300, 1790)], 7: [(1120, 1675), (1121, 1710), (1117, 1750), (1114, 1795)], 8: [(1105, 1795), (1107, 1760)], 10: [(924, 1500)]}, gentle=(),     # bends so wide that the search goes around them as it should
    up=[(1131, 1730), (1133, 1695), (1135, 1675)],                             # the same from the bridge to the next bend
    # Where streams go under the road: the ground model has no road there, so the surface model is read instead. Three culverts, and the bridge.
    over=[((1332, 1570), 14), ((1378, 1577), 14), ((1467, 1616), 12), ((1167, 1815), 24)],
    fall=(815, 2013),                          # the lip of Stigfossen. From there to the first place of the river the water runs the lowest way
    river=[(1172, 1815), (1215, 1722), (1240, 1645), (1290, 1540), (1235, 1210), (1120, 940), (1150, 640)],
    land=(640, 290, 930, 1770), step=5,        # the land of the stage: corner and size, and metres between its points
    middle=(1105, 1145),                       # the place that the JSON calls 0, 0; left out, the middle of the land
    far=30, fine=10, wide=(-2570, -2500, 7200, 7500),  # the mountains: metres between their points and between those they are the mean of, corner and size; the corner of the land is one of the points
    unit=1, planes=False,                      # metres of one step in the heights of the mountains; whether the steps are those from one row to the next as well, which are shorter
    credit="Height data: © Kartverket, CC BY 4.0. Barriers: Statens vegvesen (NVDB), NLOD. Changed: reduced and smoothed.",
    zero=150, sea=False)                       # metres over the sea that the JSON calls 0; whether there is open water, which is then 0
NVDB = "https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter/5?vegsystemreferanse=FV63&kommune=1539&srid=utm32&inkluder=egenskaper,geometri&antall=1000"  # the barriers of the road
MADE = {"Stabbesteiner": 0, "Betong, prefabrikkert": 1, "Stålrør m/runde stålstolper": 2}  # guard stones, walls of concrete, railings of steel pipes
# What a place has to say only if it is otherwise. `zone`: that of UTM in which it lies. `turn`: degrees from east to south into which -z points, with the `middle` of the frame; then `land` and `wide` lie in that frame.
# `beyond`: coarser mountains around the mountains, as (metres between points, metres of their own raster, corner and size). `packed`: the rows of the grids are text, see `packed`.
ELSE = SimpleNamespace(zone=25832, turn=None, middle=None, beyond=None, packed=False, river=None, before=None, up=[], by={}, even=(), tight=())
SHORE = .5                                 # metres over the zero under which the models mean water
ROUND = 9.5                                # metres from the middle of a hairpin to the middle of the road

def mean(a, r):
    """The mean of the square of 2r + 1 points around each point."""
    for axis in (0, 1):
        p = np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)], mode="edge").cumsum(axis, dtype=np.float64); n = 2 * r + 1
        a = (np.take(p, range(n, p.shape[axis]), axis) - np.take(p, range(p.shape[axis] - n), axis)) / n
    return a


def cheapest(cost, a, b, room=90):
    """The cheapest way over the grid from one place to another."""
    x0, x1, y0, y1 = (int(v) for v in (min(a[0], b[0]) - room, max(a[0], b[0]) + room, min(a[1], b[1]) - room, max(a[1], b[1]) + room)); c = cost[y0:y1, x0:x1]; h, w = c.shape; c = c.ravel().tolist()
    start, goal = (a[1] - y0) * w + a[0] - x0, (b[1] - y0) * w + b[0] - x0; best = [1e18] * (w * h); back = [-1] * (w * h); best[start] = 0; line = [(0.0, start)]
    steps = [(d, e, (d * d + e * e) ** .5) for d in (-1, 0, 1) for e in (-1, 0, 1) if d or e]
    while line:
        d, n = heapq.heappop(line)
        if n == goal:
            break
        if d > best[n]:
            continue
        y, x = divmod(n, w)
        for i, j, far in steps:
            if 0 <= x + i < w and 0 <= y + j < h:
                m = n + j * w + i; t = d + far * (c[n] + c[m]) / 2
                if t < best[m]:
                    best[m] = t; back[m] = n; heapq.heappush(line, (t, m))
    way = [goal]
    while way[-1] != start:
        way.append(back[way[-1]])
    return [(n % w + x0 + .5, n // w + y0 + .5) for n in way[::-1]]


def downhill(ground, a, b, room=120):
    """The way that water takes from `a` to `b`: the one over which it has to climb least."""
    x0, x1, y0, y1 = min(a[0], b[0]) - room, max(a[0], b[0]) + room, min(a[1], b[1]) - room, max(a[1], b[1]) + room; c = ground[y0:y1, x0:x1]; h, w = c.shape
    top, end = (a[1] - y0, a[0] - x0), (b[1] - y0, b[0] - x0); back = {end: None}; line = [(float(c[end]), 0, end)]; count = 0
    while line:
        level, _, (y, x) = heapq.heappop(line)
        if (y, x) == top:
            break
        for k in ((y + i, x + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
            if 0 <= k[0] < h and 0 <= k[1] < w and k not in back:
                count += 1; back[k] = (y, x); heapq.heappush(line, (max(level, float(c[k])), count, k))
    way = []; p = top
    while p:
        way.append((p[1] + x0 + .5, p[0] + y0 + .5)); p = back[p]
    return np.array(way)


def packed(row):
    """A row of whole numbers as text: one letter for each from -43 to 43, `~` and two letters for one beyond that, `}` and a letter for so many zeros. `gridOf` in the game reads it."""
    letter = lambda n: chr(35 + n) if n != 57 else "{"; out, zeros = [], 0

    def rest():
        nonlocal zeros
        while zeros:
            n = min(zeros, 86); out.append(letter(43) * n if n < 3 else "}" + letter(n)); zeros -= n
    for v in row:
        if v == 0:
            zeros += 1; continue
        rest(); u = v + 3784
        if not (abs(v) <= 43 or 0 <= u < 87 * 87):
            raise ValueError(f"{v} is too large a step")
        out.append(letter(v + 43) if abs(v) <= 43 else "~" + letter(u // 87) + letter(u % 87))
    rest(); return "".join(out)


def through(cost, places):
    out = []
    for a, b in zip(places, places[1:]):
        out += cheapest(cost, a, b)[1 if out else 0:]
    return np.array(out)


def centreline(ground, place):
    # A road is a smooth even band in a rough steep wall. The mean over five metres is lowest in its middle.
    g = np.stack(np.gradient(ground)); slope = np.hypot(*g); rough = np.hypot(*(g - np.stack([mean(v, 2) for v in g]))); cost = .03 + np.minimum(mean(np.maximum(slope - .13, 0) + 2 * rough, 2), 1.5) ** 1.5
    if place.sea:
        cost[ground < SHORE] = 3                                               # no road goes over water, which is smooth and even as well
    stops = [place.start]
    for n, bend in enumerate(place.bends):
        stops += place.by.get(n, []) + ([] if not place.bridge or n != place.before else place.bridge + place.up) + [bend]
    k = stops.index(place.bridge[0]) + 1 if place.bridge else 0; stops += place.end; p = np.concatenate([through(cost, part) for part in (stops[:k], stops[k:]) if part])
    p = spaced(calm(spaced(p, 2), 10), 1)
    # In a bend the search cuts the corner. There the asphalt is a wide round place, and a car goes around in the middle of it.
    for n, bend in enumerate(place.bends):
        if n in place.gentle:
            continue
        k = int(np.hypot(*(p - bend).T).argmin()); near = slice(max(0, k - 26), k + 27); q = p[near]; middle = p[max(0, k - 7):k + 8].mean(0); way = middle - bend; middle = middle + way / np.hypot(*way) * 2.5
        for _ in range(60):
            out = q - middle; far = np.hypot(*out.T)[:, None]; q = np.where(far < ROUND, middle + out / far * ROUND, q); q = np.concatenate([p[near][:1], calm(q, 2)[1:-1], p[near][-1:]])
        p[near] = q
    # Where the land beside a fast road is as even as the road itself, the search wanders over it: there the middle of the flat band is sought again, but not close to the bends that are `tight`.
    for reach in place.even:
        p = spaced(calm(spaced(p, 1), 20), 5); p = sought(ground, p, reach, np.min([np.hypot(*(p - place.bends[n]).T) for n in place.tight], 0) < 90)
    return spaced(calm(spaced(p, 1), 6), 1)


def survey(place, tiles, file, more=None):
    """Writes the file of a road. `more`: what only this place has, as lists by name, from the tiles, the models, the line of the road and the frame."""
    place = SimpleNamespace(**{**vars(ELSE), **vars(place)}); url = URL.replace("25832", str(place.zone))
    surface, ground = (model(name, tiles, place.east, place.north, place.tile, place.size, 2000, url) for name in ("DOM", "DTM"))

    def fetched(name, e, n, w, h, every):
        path = tiles / name
        if not path.exists():
            with urllib.request.urlopen(url.format(model="DTM", e=e, n=n, e1=e + w, n1=n + h, w=w // every, h=h // every), timeout=120) as answer:
                path.write_bytes(answer.read())
        return tiff(path)
    y, x = np.ogrid[:place.size[1], :place.size[0]]; road = ground.copy()
    for (a, b), far in place.over:
        here = (x - a) ** 2 + (y - b) ** 2 < far * far; road[here] = surface[here]
    p = centreline(road, place); d = np.gradient(p, axis=0); side = np.stack([-d[:, 1], d[:, 0]], 1) / np.hypot(*d.T)[:, None]; across = p[:, None] + side[:, None] * np.arange(-1.5, 1.6, .5)[:, None]
    over = np.median(read(road, across), 1); bridge = None
    if place.bridge:
        top, under = np.median(read(surface, across), 1), np.median(read(ground, across), 1); free = np.flatnonzero((np.hypot(*(p - np.mean(place.bridge, 0)).T) < 24) & (top - under > 1.2)); bridge = [int(free[0]) - 2, int(free[-1]) + 3]
        # The deck is so narrow that the surface model has only bits of it: it goes straight from one end to the other.
        over[bridge[0]:bridge[1]] = np.linspace(over[bridge[0]], over[bridge[1]], bridge[1] - bridge[0])
    pad = np.pad(over, 7, mode="edge"); level = calm(np.median(np.lib.stride_tricks.sliding_window_view(pad, 15), 1), 80)
    if np.abs(np.diff(level)).max() > .16:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%} at {np.abs(np.diff(level)).argmax()} m: the line has left the road")
    if place.river:
        # The river runs where the ground is a hollow.
        hollow = ground - mean(ground, 12); route = through(np.exp(np.clip(hollow, -8, 8) * .6) + .02, place.river); fall = getattr(place, "fall", None)
        if fall:
            route = np.concatenate([downhill(mean(ground, 1), fall, place.river[0])[:-1], route])
        river = spaced(calm(spaced(route, 3), 3), 10); wet = read(mean(ground, 1), river); wet = np.minimum.accumulate(wet)
    else:
        river, wet = np.zeros((0, 2)), np.zeros(0)

    # The frame: x and z from its middle, and back to metres from the corner of the raster.
    x0, y0, w, h = place.land; STEP, FAR, FINE = place.step, place.far, place.fine
    if place.turn is None:
        middle = np.array(place.middle if place.middle is not None else (x0 + w / 2, y0 + h / 2)); x0, y0 = x0 - middle[0], y0 - middle[1]; way, side = np.array([0., -1.]), np.array([1., 0.]); to = lambda q: q - middle; back = lambda x, z: middle + np.stack([x, z], -1)
    else:
        middle = np.array(place.middle, float); t = np.radians(place.turn); way, side = np.array([np.cos(t), np.sin(t)]), np.array([-np.sin(t), np.cos(t)])
        to = lambda q: np.stack([(np.asarray(q) - middle) @ side, -(np.asarray(q) - middle) @ way], -1); back = lambda x, z: middle + side * np.asarray(x)[..., None] - way * np.asarray(z)[..., None]
    gx, gy = x0 + np.arange(w // STEP + 1) * STEP, y0 + np.arange(h // STEP + 1) * STEP; fine = np.arange(STEP) - (STEP - 1) / 2
    land = np.mean([read(ground, back(*np.meshgrid(gx + a, gy + b))) for a in fine for b in fine], 0)

    def turned(name, corner, size, step, raster):
        """Mountains in a turned frame, each point the mean of nine places around it, from a raster that holds the whole frame."""
        x, z = (corner[k] + np.arange(size[k] // step + 1) * step for k in (0, 1)); rim = back(np.array([x[0], x[0], x[-1], x[-1]]), np.array([z[0], z[-1], z[0], z[-1]])); low = np.floor(rim.min(0) / raster - 3) * raster; many = np.ceil((rim.max(0) - low) / raster + 3).astype(int) * raster
        a = fetched(name, place.east + low[0], place.north + place.size[1] - low[1] - many[1], int(many[0]), int(many[1]), raster); off = (np.arange(3) - 1) * step / 3
        return np.mean([read(a, (back(*np.meshgrid(x + i, z + j)) - low) / raster) for i in off for j in off], 0)
    fx, fy, fw, fh = place.wide
    if place.turn is None:
        e, n = place.east + fx - FAR / 2, place.north + place.size[1] - fy + FAR / 2
        fx, fy = fx - middle[0], fy - middle[1]; far = fetched("far.tif", e, n - fh, fw, fh, FINE).reshape(fh // FAR, FAR // FINE, fw // FAR, FAR // FINE).mean((1, 3))
    else:
        far = turned("far.tif", (fx, fy), (fw, fh), FAR, FINE)
    beyond = turned("beyond.tif", place.beyond[2:4], place.beyond[4:6], *place.beyond[:2]) if place.beyond else None
    for a in (far, beyond):
        if a is not None and not ((-1 if place.sea else 0) < a.min() and a.max() < 2000):
            raise ValueError(f"mountains from {a.min()} to {a.max()} m cannot be right")
    if place.sea:
        land, far, beyond = (a if a is None else np.where(a < SHORE, 0, a) for a in (land, far, beyond))
    # Each row as steps from one point to the next, which are short numbers.
    def steps(a, unit):
        a = np.diff(np.rint((a - place.zero) / unit).astype(int), axis=1, prepend=0); a = (np.diff(a, axis=0, prepend=0) if place.planes else a).tolist(); return [packed(r) for r in a] if place.packed else a
    data = {"title": place.title,
            "attribution": getattr(place, "credit", "Height data: © Kartverket, CC BY 4.0. Changed: reduced and smoothed."),
            "frame": {"crs": f"EPSG:{place.zone}", "origin": [place.east + float(middle[0]), place.north + place.size[1] - float(middle[1])], **({"axes": "x is east, z is south"} if place.turn is None else {"minusZ": [round(float(way[0]), 6), round(-float(way[1]), 6)]}), "zero": f"y = 0 is {place.zero} m over the zero of NN2000" if place.zero else "y = 0 is the zero of NN2000"},
            **({"bridge": bridge} if bridge else {}), "bends": [[float(v) if place.turn is None else round(float(v), 1) for v in to(np.array(b))] for b in place.bends]}
    lists = {"road": [[round(float(v), 2) for v in (*to(p[i]), level[i] - place.zero)] for i in range(0, len(p), 5)], **({"river": [[round(float(v), 1) for v in (*to(q), y - place.zero)] for q, y in zip(river, wet)]} if place.river else {})}
    lists |= more(SimpleNamespace(tiles=tiles, middle=middle, surface=surface, ground=ground, road=p, to=to, back=back)) if more else {}
    grids = {"ground": (float(gx[0]), float(gy[0]), STEP, .1, land), "mountains": (float(fx), float(fy), FAR, place.unit, far), **({"beyond": (*(float(v) for v in place.beyond[2:4]), place.beyond[0], place.beyond[6], beyond)} if place.beyond else {})}
    short = lambda v: json.dumps(v, separators=(",", ":")); text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, (x, z, step, unit, a) in grids.items():
        text += f',\n "{name}": {{"x": {x}, "z": {z}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in steps(a, unit)) + "\n]}"
    file.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, steepest {np.abs(np.diff(level)).max():.1%}, bridge {bridge}, river {len(river) * 10} m, {file.stat().st_size} bytes")
    return p, river, level, bridge


def barriers(context, place=PLACE):
    """What stands at the edge of the road in the register: from and to in metres along the road, the side (-1 left, 1 right), and the kind as in MADE."""
    path = context.tiles / "nvdb-5.json"
    if not path.exists():
        # The register wants to be told what kind of program asks.
        with urllib.request.urlopen(urllib.request.Request(NVDB, headers={"X-Client": "height-survey"}), timeout=60) as answer:
            path.write_bytes(answer.read())
    line = context.road; way = np.gradient(line, axis=0); out = []
    for o in json.loads(path.read_text(encoding="utf-8"))["objekter"]:
        made = MADE.get(next((e["verdi"] for e in o["egenskaper"] if e["navn"] == "Rekkverkstype"), None)); q = np.array([[float(v) for v in t.split()[:2]] for t in re.findall(r"[-\d.]+ [-\d.]+(?: [-\d.]+)?", o["geometri"]["wkt"])]); q = np.stack([q[:, 0] - place.east, place.north + place.size[1] - q[:, 1]], 1)
        far = np.hypot(*(q[:, None] - line[None]).transpose(2, 0, 1)); n, near = far.argmin(1), far.min(1); on = near < 12
        if made is None or on.sum() < 2:
            continue
        n, v = n[on], (q - line[far.argmin(1)])[on]; side = float(np.median(way[n, 0] * v[:, 1] - way[n, 1] * v[:, 0]))
        if n.max() > n.min():
            out.append([int(n.min()), int(n.max()), 1 if side > 0 else -1, made])
    return {"barriers": sorted(out)}


def main(place=PLACE, about=__doc__, more=None):
    parser = argparse.ArgumentParser(description=about.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / place.file); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True)
    return survey(place, arguments.tiles, arguments.out, more)


if __name__ == "__main__":
    main(more=barriers)
