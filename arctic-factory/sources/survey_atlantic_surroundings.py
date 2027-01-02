"""Makes measured/atlantic-surroundings.json: what lies around the road of measured/atlantic-road.json, in the same frame: the islands beyond it, the mountains, the houses and the trees.

    python sources/survey_atlantic_surroundings.py --tiles DIR

DIR keeps the downloads (about 210 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
Heights come from the open models of Kartverket, as in `survey_hamnoy.py`, whose parts it uses. That something is a building, and of which kind, comes from the register of buildings (Matrikkelen, Bygningspunkt),
which is open as points; the size, the way of the ridge and the height of each come from the surface model. Nothing else of the register is kept. Needs NumPy.
"""
import argparse
import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, model, read, tiff
from survey_hamnoy import box, grown, houses, pieces, rough, runs

HERE = Path(__file__).resolve().parent
EAST, NORTH, TILE, SIZE = 414200, 6986700, (1400, 1400), (5600, 4200)          # metres, EPSG:25832, one point a metre
REGISTER = ("https://wfs.geonorge.no/skwms1/wfs.matrikkelen-bygningspunkt?service=WFS&version=2.0.0&request=GetFeature&typeNames=app:Bygning&srsName=EPSG:25832"
            "&bbox={0},{1},{2},{3},urn:ogc:def:crs:EPSG::25832")
ISLANDS, STEP = (-1500, -2892, 2880, 5400), 12    # the land near by: corner and size in the turned frame, and metres between its points
WIDE, FAR = (-3000, -12000, 17040, 24000), 60     # the same for the mountains
COARSE, SPAN = 20, 34000                          # metres between the heights that the mountains are the mean of, and the side of the square that is fetched
SHEET = 2500                                      # metres of one tile of it
FREE, REACH = 7.5, 60                             # metres from the middle of the road: nothing nearer is a tree, nothing farther is kept


def frame():
    f = json.loads((HERE / "measured" / "atlantic-road.json").read_text(encoding="utf-8")); way = np.array(f["frame"]["minusZ"]); way = way / np.hypot(*way); side = np.array([way[1], -way[0]]); return np.array(f["frame"]["origin"]), way, side, f


def register(tiles):
    """Each building that stands: where, and its kind, as a number of the register."""
    path = tiles / "buildings.xml"
    if not path.exists():
        with urllib.request.urlopen(REGISTER.format(EAST, NORTH, EAST + SIZE[0], NORTH + SIZE[1]), timeout=100) as answer:
            path.write_bytes(answer.read())
    for part in path.read_text(encoding="utf-8").split("<app:Bygning ")[1:]:
        at = re.search(r"<gml:pos>([\d.]+) ([\d.]+)", part); yield float(at[1]) - EAST, NORTH + SIZE[1] - float(at[2]), int(re.search(r"bygningstype>(\d+)", part)[1])


def single(surface, ground, x, y):
    """A building of the register whose roof is no clean rectangle: the box around what stands over the ground there."""
    r = 16; i0, j0 = max(0, int(x) - r), max(0, int(y) - r); high = (surface - ground)[j0:j0 + 2 * r, i0:i0 + 2 * r]; smooth = rough(surface[j0:j0 + 2 * r, i0:i0 + 2 * r]) < 1.2; best = None
    for c in pieces((high > 1.8) & smooth):
        q = c[:, ::-1] + .5 + [i0, j0]; near = np.hypot(*(q - [x, y]).T).min()
        if len(c) >= 10 and near < 4 and (best is None or near < best[0]):
            best = near, q, c
    if best is None:
        return None
    _, q, c = best; middle, a, w, d = box(q); z = surface[j0 + c[:, 0], i0 + c[:, 1]]; under = np.median(ground[j0 + c[:, 0], i0 + c[:, 1]]); ridge = np.percentile(z, 92)
    if w < d:
        a, w, d = a + np.pi / 2, d, w
    if d < 2.5 or w > 30 or len(c) / (w * d) < .5:
        return None
    return *middle, a, w, d, ridge, ridge - min(d * .35, .45 * (ridge - under)), under


def trees(surface, ground, road, taken):
    """Tops of what is rough and stands 1.8 to 10 m over the ground, at least three metres apart."""
    high = np.where(taken | (rough(surface) < .35), 0, surface - ground); j, i = np.nonzero((high > 1.8) & (high < 10) & (ground > .8)); q = np.stack([i, j], 1) + .5
    far = np.min([np.hypot(*(q - p).T) for p in road[::4]], 0); keep = (far > FREE) & (far < REACH); j, i, q = j[keep], i[keep], q[keep]; order = np.argsort(-high[j, i], kind="stable"); free = np.ones(high.shape, bool); out = []
    for n in order:
        if free[j[n], i[n]]:
            # A pole or a sign stands alone; a tree or a bush has something beside it.
            if (high[j[n] - 1:j[n] + 2, i[n] - 1:i[n] + 2] > 1).sum() > 3:
                out.append((*q[n], high[j[n], i[n]]))
            free[max(0, j[n] - 3):j[n] + 4, max(0, i[n] - 3):i[n] + 4] = False
    return out


def wide(tiles, middle):
    """The ground 34 km around, one point every twenty metres, its first row in the north, and its corner."""
    many, step = SPAN // (SHEET * 2) + 1, SHEET * 2; e0, n0 = np.round(middle / 1000) * 1000 - many * step / 2; out = np.zeros((many * step // COARSE,) * 2, np.float32); size = step // COARSE
    def fetch(at):
        r, c = at; path = tiles / f"wide_{r}_{c}.tif"; e, n = e0 + c * step, n0 + (many - 1 - r) * step
        if not path.exists():
            with urllib.request.urlopen(URL.format(model="DTM", e=e, n=n, e1=e + step, n1=n + step, w=size, h=size), timeout=120) as answer:
                path.write_bytes(answer.read())
        return r, c, tiff(path)
    with ThreadPoolExecutor(2) as two:
        for r, c, a in two.map(fetch, [(r, c) for r in range(many) for c in range(many)]):
            out[r * size:(r + 1) * size, c * size:(c + 1) * size] = a
    out = np.where(np.abs(out) > 3000, 0, out)
    if not (600 < out.max() < 1900):
        raise ValueError(f"mountains up to {out.max()} m cannot be right")
    return out, np.array([e0, n0 + many * step])


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "atlantic-surroundings.json"); arguments = parser.parse_args(); tiles = arguments.tiles; tiles.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(2) as two:
        surface, ground = two.map(lambda name: model(name, tiles, EAST, NORTH, TILE, SIZE), ("DOM", "DTM"))
    origin, way, side, known = frame(); corner = np.array([EAST, NORTH + SIZE[1]])
    plan = lambda x, z: origin + side * np.asarray(x)[..., None] - way * np.asarray(z)[..., None]                     # of the frame: metres east and north
    inside = lambda q: np.stack([q[..., 0] - corner[0], corner[1] - q[..., 1]], -1)                                   # of the picture: from its north-west corner
    def turned(x, y):
        d = np.array([corner[0] + x, corner[1] - y]) - origin; return [round(float(d @ side), 1), round(float(-d @ way), 1)]
    road = inside(plan(*np.array(known["road"]["stations"])[:, :2].T))

    taken = np.zeros(surface.shape, bool); road1 = np.concatenate([np.linspace(a, b, 10) for a, b in zip(road[:-1], road[1:])])
    for x, y in road1:
        taken[int(y) - 5:int(y) + 6, int(x) - 5:int(x) + 6] = True
    listed = list(register(tiles)); near = np.zeros(surface.shape, bool)
    for x, y, _ in listed:
        if 30 < x < SIZE[0] - 30 and 30 < y < SIZE[1] - 30:
            near[int(y) - 26:int(y) + 27, int(x) - 26:int(x) + 27] = True
    # A roof counts only where the register has a building: cars, boats and boulders have a shape too.
    roofs = houses(surface, ground, near & ~taken); found, used = [], set()
    for x, y, kind in listed:
        if not (30 < x < SIZE[0] - 30 and 30 < y < SIZE[1] - 30):
            continue
        def off(h):
            u, v = x - h[0], y - h[1]; c, s = np.cos(h[2]), np.sin(h[2]); return max(abs(u * c + v * s) - h[3] / 2, abs(v * c - u * s) - h[4] / 2)
        n = min((k for k in range(len(roofs)) if k not in used), key=lambda k: off(roofs[k]), default=None); h = roofs[n] if n is not None and off(roofs[n]) < 3.5 else None
        if h is not None:
            used.add(n)
        else:
            h = single(surface, ground, x, y)
        if h is not None and all(np.hypot(h[0] - o[0], h[1] - o[1]) > 3 for o, _ in found):
            found.append((h, kind))
    for (x, y, a, w, d, *_), _ in found:
        r = int(np.hypot(w, d) / 2) + 3; taken[int(y) - r:int(y) + r, int(x) - r:int(x) + r] = True
    grow = trees(surface, ground, road1, taken)

    grid = lambda g, step: (g[0] + np.arange(g[2] // step + 1) * step, g[1] + np.arange(g[3] // step + 1) * step); fine = (np.arange(6) - 2.5) * 2
    gx, gz = grid(ISLANDS, STEP); far, top = wide(tiles, origin); distant = lambda q: read(far, np.stack([(q[..., 0] - top[0]) / COARSE, (top[1] - q[..., 1]) / COARSE], -1))
    def land(x, z):                                                             # from the fine model where it reaches
        q = plan(x, z); p = inside(q); on = (p[..., 0] > 1) & (p[..., 0] < SIZE[0] - 1) & (p[..., 1] > 1) & (p[..., 1] < SIZE[1] - 1); return np.where(on, read(ground, p), distant(q))
    islands = np.mean([land(*np.meshgrid(gx + a, gz + b)) for a in fine for b in fine], 0)
    fx, fz = grid(WIDE, FAR); coarse = (np.arange(3) - 1) * 20; mountains = np.mean([distant(plan(*np.meshgrid(fx + a, fz + b))) for a in coarse for b in coarse], 0)

    def turn(a):                                                                # an angle from east to south becomes one from x to z
        d = np.array([np.cos(a), -np.sin(a)]); return round(float(np.degrees(np.arctan2(-d @ way, d @ side)) % 180)) % 180
    short = lambda v: json.dumps(v, separators=(",", ":"))
    data = {"title": "Islands, mountains, houses and trees around the Atlantic Ocean Road near Storseisundet, from Kartverket's height models and its register of buildings",
            "attribution": "Height data and building points: © Kartverket, CC BY 4.0. Changed: turned, reduced and smoothed; houses and trees found in it.", "frame": known["frame"],
            "columns": {"houses": "x, z, degrees from x to z of the ridge, metres along it and across, height of the ridge, of the eaves and of the ground over the sea, kind in the register", "trees": "x, z, height", "rows": "pieces of land: first column, first height, steps; all else is sea"}}
    lists = {"houses": [[*turned(h[0], h[1]), turn(h[2]), *(round(float(v), 1) for v in h[3:]), kind] for h, kind in found], "trees": [[*turned(x, y), round(float(h), 1)] for x, y, h in grow]}
    text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, where, step, unit, a in (("islands", ISLANDS, STEP, .2, islands), ("mountains", WIDE, FAR, 1.5, mountains)):
        a = np.where(a < .15 if step == STEP else a < .8, 0, a); text += f',\n "{name}": {{"x": {where[0]}, "z": {where[1]}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in runs(a, unit)) + "\n]}"
    arguments.out.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"{len(listed)} buildings in the register, {len(roofs)} roofs, {len(found)} houses, {len(grow)} trees, mountains up to {mountains.max():.0f} m, {arguments.out.stat().st_size} bytes")
    return surface, ground, found, grow


if __name__ == "__main__":
    main()
