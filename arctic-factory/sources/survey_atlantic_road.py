"""Makes measured/atlantic-road.json from the open height models of Kartverket: the ground, the line of the road and its bridges.

    python sources/survey_atlantic_road.py --tiles DIR

DIR keeps the downloaded tiles (about 45 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
Needs NumPy. Tiles are fetched one after another, because the service refuses large and parallel requests.
"""
import argparse
import json
import struct
import time
import urllib.request
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
URL = ("https://hoydedata.no/arcgis/rest/services/NHM_{model}_25832/ImageServer/exportImage?bbox={e},{n},{e1},{n1}&bboxSR=25832&imageSR=25832"
       "&size={w},{h}&format=tiff&pixelType=F32&interpolation=RSP_NearestNeighbor&f=image")
EAST, NORTH, TILE, SIZE = 414500, 6987200, (1000, 1400), (4000, 2800)          # metres, EPSG:25832, one point a metre
# Read by eye from a shaded picture of the surface model, metres from the north-west corner; the search below finds the road from it.
GUESS = [(970, 1830), (1080, 1770), (1180, 1700), (1280, 1656), (1380, 1644), (1490, 1630), (1580, 1586), (1660, 1524), (1740, 1476), (1840, 1456), (1920, 1480),
         (2000, 1500), (2090, 1498), (2180, 1482), (2270, 1456), (2360, 1416), (2450, 1374), (2560, 1350), (2690, 1336), (2820, 1280), (2940, 1210), (3020, 1144),
         (3120, 1080), (3200, 1010), (3260, 940), (3330, 900), (3400, 894), (3470, 920), (3560, 984), (3660, 1080), (3760, 1170), (3840, 1240)]
STEP, WIDE, LONG = 4, 190, 880            # metres between the points of the ground, and their number along x and z
BEYOND = (7.0, 30.0)                      # the road begins and ends so many metres inside the line that was found


def tiff(path):
    """The one band of an uncompressed TIFF. Tiles that the service left out are sea: 0."""
    b = path.read_bytes(); at = struct.unpack_from("<I", b, 4)[0]; tags = {}
    sizes, kinds = {3: 2, 4: 4, 16: 8}, {3: "H", 4: "I", 16: "Q"}
    for i in range(struct.unpack_from("<H", b, at)[0]):
        tag, kind, count, value = struct.unpack_from("<HHII", b, at + 2 + 12 * i)
        if kind in kinds:
            tags[tag] = struct.unpack_from(f"<{count}{kinds[kind]}", b, at + 10 + 12 * i if sizes[kind] * count <= 4 else value)
    w, h, tw, th = (tags[t][0] for t in (256, 257, 322, 323))
    if tags[259][0] != 1:
        raise ValueError(f"{path}: compressed")
    out = np.zeros((h, w), np.float32)
    for i, (offset, count) in enumerate(zip(tags[324], tags[325])):
        if count:
            y, x = i // -(-w // tw) * th, i % -(-w // tw) * tw
            out[y:y + th, x:x + tw] = np.frombuffer(b, "<f4", tw * th, offset).reshape(th, tw)[:h - y, :w - x]
    return out


def model(name, folder, east=EAST, north=NORTH, tile=TILE, size=SIZE, most=200, url=URL):
    """The whole area, its first row in the north. `most`: no place there is higher. `url`: that of another zone."""
    out = np.zeros((size[1], size[0]), np.float32); w, h = tile
    for r in range(size[1] // h):
        for c in range(size[0] // w):
            e, n = east + c * w, north + size[1] - (r + 1) * h; path = folder / f"{name}_{e}_{n}.tif"
            if not path.exists():
                with urllib.request.urlopen(url.format(model=name, e=e, n=n, e1=e + w, n1=n + h, w=w, h=h), timeout=120) as answer:
                    path.write_bytes(answer.read())
                time.sleep(1)
            out[r * h:(r + 1) * h, c * w:(c + 1) * w] = tiff(path)
    if not (-5 < out.min() and out.max() < most):
        raise ValueError(f"{name}: heights from {out.min()} to {out.max()} m cannot be right")
    return out


def read(a, p):
    """Heights at places (metres from the north-west corner, to the east and to the south)."""
    u, v = np.clip(p[..., 0] - .5, 0, a.shape[1] - 1.01), np.clip(p[..., 1] - .5, 0, a.shape[0] - 1.01); i, j = u.astype(int), v.astype(int); f, g = u - i, v - j
    return (a[j, i] * (1 - f) + a[j, i + 1] * f) * (1 - g) + (a[j + 1, i] * (1 - f) + a[j + 1, i + 1] * f) * g


def spaced(p, step):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], int(round(s[-1] / step)) + 1)
    return np.stack([np.interp(t, s, p[:, k]) for k in (0, 1)], 1)


def right(p):
    g = np.gradient(p, axis=0); return np.stack([-g[:, 1], g[:, 0]], 1) / np.hypot(*g.T)[:, None]


def calm(a, times):
    for _ in range(times):
        a = np.concatenate([a[:1], .25 * a[:-2] + .5 * a[1:-1] + .25 * a[2:], a[-1:]])
    return a


def sought(surface, p, reach, held=None):
    """The line moved sideways by at most `reach` to where its cross-section is one flat plane six metres wide, well above the sea, without sharp turns."""
    n = right(p); move, w = np.arange(-reach, reach + .1, .5), np.arange(-7, 7.1, .5); wide = np.arange(-reach - 7, reach + 7.1, .5)
    profile = read(surface, p[:, None] + n[:, None] * wide[:, None]); cost = np.zeros((len(p), len(move)))
    for c in range(len(move)):
        q = profile[:, c:c + len(w)]; road = q[:, 8:21]; x = w[8:21]; tilt = ((road - road.mean(1, keepdims=True)) * x).sum(1) / (x * x).sum()
        off = np.abs(road - road.mean(1, keepdims=True) - tilt[:, None] * x).mean(1); beside = np.abs(np.concatenate([q[:, 1:5], q[:, -5:-1]], 1) - np.median(road, 1)[:, None]).mean(1)
        cost[:, c] = np.minimum(off, .5) * 6 + np.minimum(np.abs(tilt), .5) * 14 - np.minimum(beside, 1.2) * .9 + np.where(np.median(road, 1) < 1.5, 2, 0)
    if held is not None:
        cost[held] = np.abs(move) * 50
    apart = np.abs(move[:, None] - move[None]); dear = apart ** 2 * .35 + np.where(apart > 2, 50, 0); total, back = cost[0], []
    for row in cost[1:]:
        t = total[None] + dear; best = t.argmin(1); back.append(best); total = t[np.arange(len(move)), best] + row
    way = [int(total.argmin())]
    for best in back[::-1]:
        way.append(int(best[way[-1]]))
    return calm(p + n * move[way[::-1]][:, None], 3)


def centreline(surface, ground):
    p = np.array(GUESS, float)
    for reach in (16, 8, 5):
        p = sought(surface, spaced(p, 5), reach)
    # The high bridge is narrower between its railings than what is sought: there the middle of what stands high over the ground is the road.
    p = spaced(p, 5); n = right(p); w = np.arange(-20, 20.1, .5); at = p[:, None] + n[:, None] * w[:, None]; high = (read(surface, at) > 14) & (read(surface, at) - read(ground, at) > 2.5)
    many = high.sum(1); k = np.arange(len(p)); found = np.zeros(len(p), bool)
    found[max(np.split(near := np.flatnonzero((many > 8) & (many < 24)), np.flatnonzero(np.diff(near) > 3) + 1), key=len)] = True     # not a lorry farther on
    shift = np.where(found, (high * w).sum(1) / np.maximum(many, 1), 0); first, last = k[found][0], k[found][-1]
    shift = np.where((k >= first) & (k <= last), np.interp(k, k[found], shift[found]), np.interp(k, [first - 5, first, last, last + 5], [0, shift[first], shift[last], 0]))
    p = calm(p + n * shift[:, None], 2); return spaced(calm(sought(surface, p, 4, (k >= first) & (k <= last)), 4), 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "atlantic-road.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True)
    surface, ground = (model(name, arguments.tiles) for name in ("DOM", "DTM"))
    p = centreline(surface, ground); p = p[int(BEYOND[0]):len(p) - int(BEYOND[1])]; across = p[:, None] + right(p)[:, None] * np.arange(-2, 2.1, .5)[:, None]
    top, under = np.median(read(surface, across), 1), np.median(read(ground, across), 1); free = top - under > 1.2
    edge = np.flatnonzero(np.diff(np.r_[0, free, 0])); spans = [[int(a), int(b)] for a, b in zip(edge[::2], edge[1::2])]
    joined = [spans[0]]
    for a, b in spans[1:]:                                                     # the same bridge where a rock nearly reaches the deck
        joined[-1:] = [[joined[-1][0], b]] if a - joined[-1][1] < 12 else [joined[-1], [a, b]]
    bridges = [s for s in joined if s[1] - s[0] > 25]
    # Cars stand in the surface model only, so it is read on the bridges alone. The median over 11 m and some smoothing take out what a railing or a car there lifts.
    on = np.zeros(len(p), bool)
    for a, b in bridges:
        on[a:b] = True
    pad = np.pad(np.where(on, top, under), 5, mode="edge"); level = calm(np.median(np.lib.stride_tricks.sliding_window_view(pad, 11), 1), 60)

    if np.abs(np.diff(level)).max() > .12:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%} at {np.abs(np.diff(level)).argmax()} m: the line has left the road")

    # The frame: the origin halfway the chord of the road, which runs towards -z; x is to the right. Turned, so that little sea is stored.
    way = (p[-1] - p[0]) / np.hypot(*(p[-1] - p[0])); side = np.array([-way[1], way[0]]); middle = (p[0] + p[-1]) / 2
    x, z = (p - middle) @ side, -(p - middle) @ way; shift = round((x.min() + x.max()) / 2); x = x - shift; middle = middle + side * shift
    gx, gz = (np.arange(WIDE) - (WIDE - 1) / 2) * STEP, (np.arange(LONG) - (LONG - 1) / 2) * STEP; fine = np.arange(STEP) - (STEP - 1) / 2
    place = lambda a, b: middle + side * a[..., None] - way * b[..., None]
    mean = np.mean([read(ground, place(*np.meshgrid(gx + a, gz + b))) for a in fine for b in fine], 0); rows = []
    for row in np.rint(np.where(mean < .05, 0, mean) * 10).astype(int):
        line, empty = [], 0
        for v in row:
            if v == 0:
                empty += 1; continue
            if empty:
                line.append(-empty); empty = 0
            line.append(int(v))
        rows.append(line + ([-empty] if empty else []))
    data = {"title": "Ground, road and bridges of the Atlantic Ocean Road near Storseisundet, from Kartverket's height models",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Changed: turned, reduced and smoothed.",
            "frame": {"crs": "EPSG:25832", "origin": [round(EAST + float(middle[0]), 2), round(NORTH + SIZE[1] - float(middle[1]), 2)], "minusZ": [round(float(way[0]), 6), round(-float(way[1]), 6)], "sea": "y = 0 is the zero of NN2000"},
            "road": {"step": 10, "columns": ["x", "z", "height of the road"], "stations": [[round(float(v), 2) for v in (x[i], z[i], level[i])] for i in range(0, len(p), 10)]},
            "bridges": [{"from": a, "to": b} for a, b in bridges],
            "ground": {"x": float(gx[0]), "z": float(gz[0]), "step": STEP, "width": WIDE, "height": LONG, "unit": "decimetres; a negative number is so many points of sea", "rows": rows}}
    text = json.dumps({k: v for k, v in data.items() if k != "ground"}, ensure_ascii=False, indent=1)
    body = json.dumps({k: v for k, v in data["ground"].items() if k != "rows"})[:-1] + ', "rows": [\n' + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]}"
    arguments.out.write_text(text[:-2] + ',\n "ground": ' + body + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, bridges {bridges}, {arguments.out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
