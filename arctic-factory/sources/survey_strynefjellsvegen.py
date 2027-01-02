"""Makes measured/strynefjellsvegen.json: the old gravel road over Strynefjellet (Fv258) along the lakes Vassvendtjonnin, its rows of guard stones, the lakes, the boulders beside the road, the land and the mountains around.

    python sources/survey_strynefjellsvegen.py --tiles DIR

DIR keeps the downloads (about 80 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
Heights come from the open models of Kartverket, as in `survey_trollstigen.py`, whose parts it uses. The line of the road, that it is gravel, and where rows of guard stones stand come from the road
register NVDB of Statens vegvesen. Needs NumPy. Nothing is turned here: x is east and z is south, in metres, one to one.
"""
import argparse
import json
import re
import urllib.request
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, calm, model, read, spaced, tiff
from survey_trollstigen import mean

HERE = Path(__file__).resolve().parent
EAST, NORTH, TILE, SIZE = 418400, 6872000, (1050, 900), (4200, 1800)          # metres, EPSG:25832, one point a metre
NVDB = "https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter/{kind}?vegsystemreferanse=FV258&srid=utm32&inkluder=egenskaper,geometri&antall=1000"
PAVING, GUARDS = 241, 5                   # kinds of object in the register
PART = (7900, 12720)                      # metres along the gravel of the register, from its eastern end: where the stage begins and ends
LAND, STEP, UNIT = (284, 130, 3792, 1344), 6, .14  # the land of the stage from the north-west corner: place and size, metres between its points, and metres of one step in its heights
WIDE, FAR, FINE, TALL = (-3556, -3470, 11520, 8640), 48, 8, 3                 # the same for the mountains, metres between the points they are the mean of, and metres of one step
ZERO = 800                                # metres over the sea that the JSON calls 0
STILL, LEAST, DEEP, FALLS = .018, 260, 4.5, .3                                # a lake: slope of its surface at most, its area at least; how deep it gets and how fast, which nobody measured
NEAR, BIG, MANY = 75, .75, 1100           # boulders: metres from the road up to which they are looked for, how far they stand out at least, and how many at most


def register(kind, tiles):
    path = tiles / f"nvdb-{kind}.json"
    if not path.exists():
        # The register wants to be told what kind of program asks.
        with urllib.request.urlopen(urllib.request.Request(NVDB.format(kind=kind), headers={"X-Client": "height-survey"}), timeout=60) as answer:
            path.write_bytes(answer.read())
    for o in json.loads(path.read_text(encoding="utf-8"))["objekter"]:
        numbers = [[float(v) for v in p.split()[:2]] for p in re.search(r"\(([^()]*)\)", o["geometri"]["wkt"])[1].split(",")]
        yield {e["navn"]: e.get("verdi") for e in o["egenskaper"]}, np.array(numbers)


def corner(p):
    return np.stack([p[:, 0] - EAST, NORTH + SIZE[1] - p[:, 1]], 1)


def groups(on):
    """Pieces of a picture that hang together, as lists of rows and columns."""
    left = on.copy()
    for y0, x0 in np.argwhere(on):
        if not left[y0, x0]:
            continue
        out, line = [], [(int(y0), int(x0))]; left[y0, x0] = False
        while line:
            y, x = line.pop(); out.append((y, x))
            for a, b in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= a < on.shape[0] and 0 <= b < on.shape[1] and left[a, b]:
                    left[a, b] = False; line.append((a, b))
        yield tuple(np.array(out).T)


def grown(on, times):
    for _ in range(times):
        p = np.pad(on, 1); on = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return on


def lakes(ground):
    """Where the ground model is level: the height of each lake and its places."""
    slope = np.hypot(*np.gradient(mean(ground, 1))); flat = mean(slope, 2) < STILL; out = []
    for where in groups(flat):
        level = float(np.median(ground[where]))
        # A level piece of a bog is never as flat as water over its whole width.
        if len(where[0]) < LEAST or np.percentile(np.abs(ground[where] - level), 92) > .05:
            continue
        on = np.zeros(ground.shape, bool); on[where] = True
        for _ in range(5):
            on = grown(on, 1) & (ground < level + .06) | on
        out.append((level, on))
    # Two parts of one lake with a narrow place between them are one, if they have the same height and touch.
    out.sort(key=lambda o: -o[1].sum()); whole = []
    for level, on in out:
        same = next((w for w in whole if abs(w[0] - level) < .12 and (grown(w[1], 2) & on).any()), None)
        if same:
            same[1][on] = True
        else:
            whole.append([level, on.copy()])
    return whole


def boulders(surface, ground, p, wet):
    """Stones that stand out of the land around them by themselves, and are about as wide as high."""
    x0, x1, y0, y1 = 0, SIZE[0], 0, SIZE[1]; least, most = surface.copy(), None
    for axis in (0, 1):
        least = np.min([np.roll(least, k, axis) for k in range(-3, 4)], 0)
    for axis in (0, 1):
        most = np.max([np.roll(least if most is None else most, k, axis) for k in range(-3, 4)], 0)
    out = surface - most; peak = out > BIG
    for a in (-2, -1, 0, 1, 2):
        for b in (-2, -1, 0, 1, 2):
            peak &= out >= np.roll(out, (a, b), (0, 1))
    at = np.argwhere(peak & ~wet); q = at[:, ::-1] + .5; far = np.array([np.hypot(*(p[::4] - v).T).min() for v in q]); keep = (far < NEAR) & (far > 4.5); at, q, far = at[keep], q[keep], far[keep]; found = []
    for (y, x), (u, v), d in zip(at, q, far):
        high = float(out[y, x]); wide = float(np.sqrt((out[max(0, y - 3):y + 4, max(0, x - 3):x + 4] > high * .4).sum() / np.pi))
        if wide < 2.6:
            found.append((high * wide * (1.6 if d < 30 else 1), [float(u), float(v), max(.55, wide), high]))
    return [b for _, b in sorted(found, key=lambda f: -f[0])[:MANY]]


def survey(tiles, file):
    surface, ground = (model(name, tiles, EAST, NORTH, TILE, SIZE, 2000) for name in ("DOM", "DTM"))
    gravel = max((corner(q) for e, q in register(PAVING, tiles) if e.get("Massetype") == "Grus"), key=len); gravel = spaced(gravel, 1)
    p = spaced(calm(spaced(gravel[PART[0]:PART[1]], 2), 3), 1); d = np.gradient(p, axis=0); side = np.stack([-d[:, 1], d[:, 0]], 1) / np.hypot(*d.T)[:, None]
    level = np.median(read(ground, p[:, None] + side[:, None] * np.arange(-1.5, 1.6, .5)[:, None]), 1); level = calm(np.median(np.lib.stride_tricks.sliding_window_view(np.pad(level, 4, mode="edge"), 9), 1), 30)
    if np.abs(np.diff(level)).max() > .16:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%}: the line has left the road")
    guards = []
    for e, q in register(GUARDS, tiles):
        if e.get("Rekkverkstype") != "Stabbesteiner":
            continue
        q = corner(q); far = np.hypot(*(q[:, None] - p[None]).transpose(2, 0, 1)); k = far.argmin(1)
        if far.min(1).max() < 12 and k.max() - k.min() > 8:
            guards.append([int(k.min()), int(k.max()), int(np.sign(np.median(((q - p[k]) * side[k]).sum(1))))])

    water = lakes(ground); wet = np.zeros(ground.shape, bool); floor = ground.copy()
    for height, on in water:
        wet |= on; deep = np.zeros(ground.shape); left = on.copy()
        for _ in range(int(DEEP / FALLS)):
            deep[left] += FALLS; left = ~grown(~left, 1)
        floor[on] = height - .15 - deep[on]
    stones = boulders(surface, ground, p, wet)

    x0, y0, w, h = LAND; middle = np.array([x0 + w / 2, y0 + h / 2]); gx, gy = x0 + np.arange(w // STEP + 1) * STEP, y0 + np.arange(h // STEP + 1) * STEP; fine = np.arange(STEP) - (STEP - 1) / 2
    land = np.mean([read(floor, np.stack(np.meshgrid(gx + a, gy + b), -1)) for a in fine for b in fine], 0)
    # The squares between the points over which each lake lies, and one more around, so that the shore is where the land comes out of it.
    sheets = []
    for height, on in water:
        cut = on[y0:y0 + h, x0:x0 + w].reshape(h // STEP, STEP, w // STEP, STEP).any((1, 3))
        if cut.sum() * STEP * STEP < LEAST:
            continue
        low = np.minimum(np.minimum(land[:-1, :-1], land[1:, 1:]), np.minimum(land[:-1, 1:], land[1:, :-1])); cut = cut | grown(cut, 1) & (low > height - .4); runs = []
        for j in np.flatnonzero(cut.any(1)):
            edge = np.flatnonzero(np.diff(np.r_[0, cut[j].astype(int), 0])); runs.append([int(j), *map(int, edge)])
        sheets.append({"level": round(height - ZERO, 2), "rows": runs})

    fx, fy, fw, fh = WIDE; path = tiles / "far.tif"; e, n = EAST + fx - FAR / 2, NORTH + SIZE[1] - fy + FAR / 2
    if not path.exists():
        with urllib.request.urlopen(URL.format(model="DTM", e=e, n=n - fh, e1=e + fw, n1=n, w=fw // FINE, h=fh // FINE), timeout=120) as answer:
            path.write_bytes(answer.read())
    far = tiff(path).reshape(fh // FAR, FAR // FINE, fw // FAR, FAR // FINE).mean((1, 3))
    if not (ZERO - 500 < far.min() and far.max() < 2100):
        raise ValueError(f"mountains from {far.min()} to {far.max()} m cannot be right")

    def steps(a, unit):
        return np.diff(np.diff(np.rint((a - ZERO) / unit).astype(int), axis=1, prepend=0), axis=0, prepend=0).tolist()
    data = {"title": "Gamle Strynefjellsvegen, Fv258: gravel road, rows of guard stones, lakes, boulders and ground along Vassvendtjønnin, and the mountains around",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Road line and guard stones: Statens vegvesen (NVDB), NLOD. Changed: reduced and smoothed.",
            "frame": {"crs": "EPSG:25832", "origin": [EAST + float(middle[0]), NORTH + SIZE[1] - float(middle[1])], "axes": "x is east, z is south", "zero": f"y = 0 is {ZERO} m over the zero of NN2000"}, "guards": sorted(guards)}
    short = lambda v: json.dumps(v, separators=(",", ":")); text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    lists = {"road": [[round(float(v), 2) for v in (*(p[i] - middle), level[i] - ZERO)] for i in range(0, len(p), 5)], "lakes": sheets, "boulders": [[round(float(v), 1) for v in (*(np.array(b[:2]) - middle), *b[2:])] for b in stones]}
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, (x, z, step, unit, a) in {"ground": (float(gx[0] - middle[0]), float(gy[0] - middle[1]), STEP, UNIT, land), "mountains": (float(fx - middle[0]), float(fy - middle[1]), FAR, TALL, far)}.items():
        text += f',\n "{name}": {{"x": {x}, "z": {z}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in steps(a, unit)) + "\n]}"
    file.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, steepest {np.abs(np.diff(level)).max():.1%}, {len(guards)} rows of guard stones over {sum(b - a for a, b, _ in guards)} m, lakes {[round(s['level'] + ZERO, 1) for s in sheets]}, {len(stones)} boulders, mountains {far.min():.0f} to {far.max():.0f} m, {file.stat().st_size} bytes")
    return p, water, stones, guards


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "strynefjellsvegen.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True); survey(arguments.tiles, arguments.out)
