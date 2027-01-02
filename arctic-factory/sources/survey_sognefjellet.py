"""Makes measured/sognefjellet.json from the open height models of Kartverket: the top of Sognefjellsvegen (Fv55) from west of Prestesteinsvatnet to Sognefjellshytta, the land beside it, and the mountains around, with Smørstabbtindane in finer detail, and the lodge.

    python sources/survey_sognefjellet.py --tiles DIR

DIR keeps the downloaded tiles (about 150 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
Works as `survey_atlantic_road.py` does and uses its parts. Needs NumPy. One to one, turned so that the road runs towards -z.
"""
import argparse
import json
import time
import urllib.request
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, calm, model, read, right, sought, spaced, tiff

HERE = Path(__file__).resolve().parent
EAST, NORTH, TILE, SIZE = 440800, 6824000, (1300, 1300), (6500, 2600)          # metres, EPSG:25832, one point a metre
# Read by eye from the topographic map of Kartverket, points of a picture with 10/3 m to a point; the search finds the road from it.
GUESS = [(45, 650), (75, 649), (100, 645), (160, 641), (220, 634), (270, 629), (330, 625), (400, 622), (460, 619), (520, 616), (545, 614), (585, 606), (605, 594), (625, 578), (660, 571), (690, 558), (720, 549), (770, 555), (797, 554), (817, 549),
         (843, 537), (880, 505), (905, 478), (930, 450), (960, 421), (977, 410), (1027, 397), (1050, 380), (1080, 355), (1110, 332), (1150, 316), (1190, 303), (1212, 297), (1255, 303), (1310, 304), (1335, 298), (1390, 274), (1440, 264), (1510, 269),
         (1542, 254), (1625, 257), (1640, 250), (1660, 231), (1696, 199), (1715, 170), (1730, 150), (1745, 140), (1790, 133), (1850, 127), (1872, 125)]
TURN = -17                                        # degrees from east to south into which -z points
ZERO, LAKE = 1300, 1354.6                         # metres over the sea that the JSON calls 0; the lowest water of Prestesteinsvatnet, where the model has holes and steps
LAND, STEP = (-480, -3360, 960, 6720), 8          # the land of the stage in the turned frame: corner and size, and metres between its points
FAR, WIDE = 80, (-4000, -12800, 12800, 16800)     # the mountains: metres between their points, corner and size; the corner of the land is one of the points
# The two wings of Sognefjellshytta and the hall between them, read from the surface model less the ground model: middle in metres from the north-west corner, degrees from east to south, length, width, height of the ridge and of the ground.
LODGE = [(5940.2, 482.2, 143, 22.0, 8.8, 1421.9, 1413.4), (5983.5, 469.5, 176, 43.0, 10.0, 1422.6, 1413.4), (5958.5, 473.5, 160, 15.0, 19.0, 1421.5, 1413.4)]
NEAR, PEAKS = 25, (0, -11200, 4400, 4800)         # Smørstabbtindane once more, in finer steps, cut out of the mountains


def sheet(tiles, name, middle, every):
    """Ground around the middle, one point every so many metres: the picture and its corner from the middle."""
    half = 14400; path = tiles / f"{name}.tif"; e, n = EAST + middle[0], NORTH + SIZE[1] - middle[1]; rows, size = [], 2 * half // 3
    for r in range(3):
        row = []
        for c in range(3):
            part = path.with_name(f"{name}_{r}_{c}.tif")
            if not part.exists():
                x, y = e - half + c * size, n + half - (r + 1) * size
                with urllib.request.urlopen(URL.format(model="DTM", e=x, n=y, e1=x + size, n1=y + size, w=size // every, h=size // every), timeout=120) as answer:
                    part.write_bytes(answer.read())
                time.sleep(1)
            row.append(tiff(part))
        rows.append(np.concatenate(row, 1))
    return np.concatenate(rows), np.array([-half, -half])


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "sognefjellet.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True)
    ground = np.maximum(model("DTM", arguments.tiles, EAST, NORTH, TILE, SIZE, 2000), LAKE)
    p = np.array(GUESS, float) * 10 / 3
    for reach in (16, 8, 5):
        p = sought(ground, spaced(p, 5), reach)
    p = spaced(calm(spaced(p, 2), 40), 1); across = p[:, None] + right(p)[:, None] * np.arange(-1.5, 1.6, .5)[:, None]; over = np.median(read(ground, across), 1)
    pad = np.pad(over, 7, mode="edge"); level = calm(np.median(np.lib.stride_tricks.sliding_window_view(pad, 15), 1), 80)
    if np.abs(np.diff(level)).max() > .13:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%} at {np.abs(np.diff(level)).argmax()} m: the line has left the road")

    # The frame: turned, so that little land is stored; x is to the right of the way that -z goes.
    t = np.radians(TURN); way, side = np.array([np.cos(t), np.sin(t)]), np.array([-np.sin(t), np.cos(t)]); q = np.stack([p @ side, -(p @ way)], -1); mid = (q.min(0) + q.max(0)) / 2; middle = np.round(side * mid[0] - way * mid[1])
    turned = lambda q: np.stack([(q - middle) @ side, -(q - middle) @ way], -1); back = lambda x, z: middle + side * np.asarray(x)[..., None] - way * np.asarray(z)[..., None]
    grid = lambda corner, step: np.meshgrid(corner[0] + np.arange(corner[2] // step + 1) * step, corner[1] + np.arange(corner[3] // step + 1) * step); fine = (np.arange(4) - 1.5) * 2
    far, corner = sheet(arguments.tiles, "sheet", middle, 10)
    if not (100 < np.percentile(far, 1) and far.max() < 2470):
        raise ValueError(f"mountains from {far.min()} to {far.max()} m cannot be right")
    far = np.where(far < 1, LAKE, far)                                          # the hole in the lake
    mean = lambda box, step, many: np.mean([read(far, (back(gx + a, gz + b) - middle - corner) / 10) for gx, gz in (grid(box, step),) for a in (np.arange(many) - (many - 1) / 2) * step / many for b in (np.arange(many) - (many - 1) / 2) * step / many], 0)
    gx, gz = grid(LAND, STEP); inside = back(gx, gz); own = np.mean([read(ground, back(gx + a, gz + b)) for a in fine for b in fine], 0); there = (inside[..., 0] > 8) & (inside[..., 0] < SIZE[0] - 8) & (inside[..., 1] > 8) & (inside[..., 1] < SIZE[1] - 8)
    land = np.where(there, own, mean(LAND, STEP, 2))                            # beyond the tiles of 1 m, those of 10 m

    def steps(a, unit):                                                         # steps from one point to the next, and of those only how they change from row to row
        a = np.diff(np.rint((a - ZERO) / unit).astype(int), axis=1, prepend=0); return np.diff(a, axis=0, prepend=0).tolist()
    data = {"title": "Sognefjellsvegen, Fv55: road and ground from west of Prestesteinsvatnet to Sognefjellshytta, and the mountains around, from Kartverket's height models",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Changed: turned, reduced and smoothed.",
            "frame": {"crs": "EPSG:25832", "origin": [EAST + float(middle[0]), NORTH + SIZE[1] - float(middle[1])], "minusZ": [round(float(way[0]), 6), round(-float(way[1]), 6)], "zero": f"y = 0 is {ZERO} m over the zero of NN2000"}}
    short = lambda v: json.dumps(v, separators=(",", ":")); text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    text += ',\n "road": ' + short([[round(float(v), 2) for v in (*turned(p[k]), level[k] - ZERO)] for k in range(0, len(p), 5)])
    text += ',\n "lodge": ' + short([[*(round(float(v), 1) for v in turned(np.array([x, y]))), (a - TURN - 90) % 180, l, w, round(top - ZERO, 1), round(low - ZERO, 1)] for x, y, a, l, w, top, low in LODGE])
    for name, box, step, unit, a in (("ground", LAND, STEP, .1, land), ("mountains", WIDE, FAR, 2, mean(WIDE, FAR, 5)), ("peaks", PEAKS, NEAR, 2, mean(PEAKS, NEAR, 2))):
        text += f',\n "{name}": {{"x": {box[0]}, "z": {box[1]}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in steps(a, unit)) + "\n]}"
        print(name, a.shape, a.min(), a.max())
    arguments.out.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, steepest {np.abs(np.diff(level)).max():.1%}, x {turned(p)[:, 0].min():.0f} to {turned(p)[:, 0].max():.0f}, z {turned(p)[:, 1].min():.0f} to {turned(p)[:, 1].max():.0f}, {arguments.out.stat().st_size} bytes")
    return p, turned, ground


if __name__ == "__main__":
    main()
