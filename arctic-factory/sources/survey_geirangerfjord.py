"""Makes measured/geirangerfjord.json from the open height models of Kartverket: what one sees from Ørnevegen and `ornevegen.json` does not have. The mountains farther off, to 13 km; the cliff of the Seven Sisters in finer detail, with the way that water takes down it; and the houses and cabins at Grande.

    python sources/survey_geirangerfjord.py --tiles DIR

DIR keeps the downloaded tiles (about 14 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
In the frame of `ornevegen.json`: x is east and z is south of the same place, in metres, one to one; the sea is 0. Needs NumPy.
"""
import argparse
import json
import urllib.request
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, calm, read, spaced, tiff
from survey_hamnoy import houses
from survey_trollstigen import SHORE, mean

HERE = Path(__file__).resolve().parent
EAST, NORTH = 404977.5, 6889000.0                 # the origin of `ornevegen.json`, EPSG:25832
FAR, WIDE = 150, 13500                            # the mountains: metres between their points, and from the middle to each side
NEAR, CLIFF = 7.5, (-4972.5, 900.0, 945, 945)     # the cliff: metres between its points, corner and size; its corners are points of the mountains in `ornevegen.json`
# Over this edge the two streams of Knivsflåelvane fall, which drain 1.4 and 2.7 square kilometres: found as the way that water takes over the ground, every 5 m. Between and beside them the other threads begin.
EDGE, THREADS = [(-4652, 1452), (-4630, 1438), (-4600, 1412), (-4572, 1386), (-4550, 1352), (-4522, 1326), (-4492, 1296)], (.3, 1.4, .25, .3, 2.7, .3, .15)
GRANDE = (5000 - 4977.5, 100, 1000, 1100)         # where houses are looked for: corner and size
# Around what stands at Grande, metres from that corner: the farm between two bends, and the fan of the river with its cabins. Caravans along the shore are left out.
WHERE = [[(130, 35), (252, 35), (252, 82), (130, 82)], [(160, 405), (215, 405), (335, 462), (332, 560), (345, 640), (250, 640), (205, 590), (168, 520), (150, 440)]]


def fetched(path, name, x, z, w, h, points):
    """A picture of one model with its corner at (x, z)."""
    if not path.exists():
        with urllib.request.urlopen(URL.format(model=name, e=EAST + x, n=NORTH - z - h, e1=EAST + x + w, n1=NORTH - z, w=points[0], h=points[1]), timeout=120) as answer:
            path.write_bytes(answer.read())
    a = tiff(path).astype(float)
    if not -5 < a.min() <= a.max() < 2100:
        raise ValueError(f"{path}: heights from {a.min()} to {a.max()} m cannot be right")
    return a


def inside(corners, w, h):
    """The points of a picture within a line around them."""
    y, x = np.mgrid[:h, :w] + .5; on = np.zeros((h, w), bool)
    for (a, b), (c, d) in zip(corners, corners[1:] + corners[:1]):
        on ^= ((b > y) != (d > y)) & (x < (c - a) * (y - b) / ((d - b) or 1) + a)
    return on


def threads(ground, x0, z0):
    """From the edge of the cliff the way down to the fjord, as it falls in the large; water in the air does not follow every ledge. Each twenty metres: x, z and height."""
    smooth = mean(ground, 9); gz, gx = np.gradient(smooth, 2.0); out = []; at = lambda a, p: float(read(a, (np.array([p]) - [x0, z0]) / 2)[0])
    for start, water in zip(EDGE, THREADS):
        p = np.array(start, float); way = [p]
        while at(ground, p) > SHORE and len(way) < 400:
            g = np.array([at(gx, p), at(gz, p)]); p = p - g / max(np.hypot(*g), 1e-6) * 3; way.append(p)
        way = spaced(calm(spaced(np.array(way), 3), 30), 10); high = np.minimum.accumulate([max(0, at(ground, p)) for p in way])
        out.append({"water": water, "way": [[round(float(x)), round(float(z)), round(float(y))] for (x, z), y in zip(way, high)]})
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "geirangerfjord.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True)
    many = 2 * WIDE // FAR + 1; side = many * FAR; far = fetched(arguments.tiles / "far.tif", "DTM", -WIDE - FAR / 2, -WIDE - FAR / 2, side, side, (many * 3, many * 3)).reshape(many, 3, many, 3).mean((1, 3))
    x0, z0, w, h = CLIFF; rim = 30; fine = fetched(arguments.tiles / "cliff.tif", "DTM", x0 - rim, z0 - rim, w + 2 * rim, h + 2 * rim, ((w + 2 * rim) // 2 + 1 & ~1, (h + 2 * rim) // 2 + 1 & ~1)); pixel = (w + 2 * rim) / fine.shape[1]
    gx, gz = (np.arange(int(v / NEAR) + 1) * NEAR + rim for v in (w, h)); d = (np.arange(4) - 1.5) * NEAR / 4; cliff = np.mean([read(fine, np.stack(np.meshgrid(gx + a, gz + b), -1) / pixel) for a in d for b in d], 0)
    x1, z1, w1, h1 = GRANDE; top, under = (fetched(arguments.tiles / f"grande-{name}.tif", name, x1, z1, w1, h1, (w1, h1)) for name in ("DOM", "DTM"))
    homes = houses(top, under, np.any([inside(line, w1, h1) for line in WHERE], 0) & (under > SHORE)); homes = [q for q in homes if q[5] - q[6] >= .3 or q[3] * q[4] > 120]          # what is small and flat on top is the crown of a tree
    far, cliff = (np.where(a < SHORE, 0, a) for a in (far, cliff))

    def steps(a, unit):
        return np.diff(np.diff(np.rint(a / unit).astype(int), axis=1, prepend=0), axis=0, prepend=0).tolist()
    data = {"title": "The mountains around the Geirangerfjord to 13 km from Ørnevegen, the cliff of the Seven Sisters, and the houses at Grande, from Kartverket's height models",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Changed: reduced and smoothed; houses found in it.",
            "frame": {"crs": "EPSG:25832", "origin": [EAST, NORTH], "axes": "x is east, z is south", "zero": "y = 0 is the zero of NN2000"},
            "columns": {"houses": "x, z, degrees from x to z of the ridge, metres along it and across, height of the ridge and of the eaves over the sea"}}
    lists = {"sisters": threads(fine, x0 - rim, z0 - rim), "houses": [[round(float(x + x1), 1), round(float(z + z1), 1), round(float(np.degrees(a))) % 180, *(round(float(v), 1) for v in (w, d, ridge, eaves))] for x, z, a, w, d, ridge, eaves, _ in homes]}
    grids = {"mountains": (-WIDE, -WIDE, FAR, 4, far), "cliff": (x0, z0, NEAR, 1, cliff)}
    short = lambda v: json.dumps(v, separators=(",", ":")); text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, (x, z, step, unit, a) in grids.items():
        text += f',\n "{name}": {{"x": {x}, "z": {z}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in steps(a, unit)) + "\n]}"
    arguments.out.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"{many} x {many} points to {far.max():.0f} m, cliff to {cliff.max():.0f} m, {len(homes)} houses, {arguments.out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
