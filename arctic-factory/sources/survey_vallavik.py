"""Makes measured/vallavik.json: the shore road from the north-east (Fv572), the Vallavik tunnels with the roundabout inside the mountain, the Hardanger Bridge (Rv13), the land, the fjord and the mountains around.

    python sources/survey_vallavik.py --tiles DIR

DIR keeps the downloads (about 90 MB) and stays outside the repository. Only this script needs the network; builds read the JSON.
No height model sees into a mountain. The lines and heights of the roads, the kerbs, the islands and the walls of the cavern come from the road register NVDB of Statens vegvesen; land, fjord and
mountains from the open height models of Kartverket, as in `survey_trollstigen.py`. Needs NumPy. Nothing is turned here: x is east and z is south, in metres, one to one; the sea is 0.
"""
import argparse
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path
import numpy as np
from survey_atlantic_road import URL, calm, model, read, spaced, tiff

HERE = Path(__file__).resolve().parent
EAST, NORTH, TILE, SIZE = 379900, 6705700, (1000, 1300), (2000, 2600)         # metres, EPSG:25832, one point a metre
API = "https://nvdbapiles.atlas.vegvesen.no/"
SEGMENTS, OBJECTS = "vegnett/api/v4/veglenkesekvenser/segmentert", "vegobjekter/api/v4/vegobjekter/{}"
SHORE_ROAD, MAIN_ROAD, HALL = "FV572S2D1m3000-4620", "RV13S32D1m4370-6600", "RV13S32D1m6440-6560,RV13S32D1m6496KD1"
OLD, ROUGH = 4076, np.array([1, 1, np.nan])  # the piece of the old tunnel whose heights in the register jump by up to nine metres: here the road goes evenly from its one end to the other
START = 3130                              # metres along Fv572 in the register where the stage begins
WALKS, KERBS, ISLANDS, TUNNELS, BRIDGES = 503, 9, 49, 67, 60       # kinds of object in the register: what is paved behind the kerbs up to the wall, and so on
RING = 536625864                          # the road around the pillar, as a tunnel of its own
ROUND = 75                                # metres from the middle of the cavern up to which its walls and kerbs are kept
LAND, STEP = (52, 26, 1926, 2400), 6      # the land of the stage from the north-west corner: place and size, metres between its points
WIDE, FAR, FINE = (-5003, -4609, 12015, 11520), 45, 5                         # the same for the mountains, and metres between the points they are the mean of
SHORE = .5                                # metres over the sea under which the models mean water


def ask(tiles, name, path, **query):
    file = tiles / f"nvdb-{name}.json"
    if not file.exists():
        # The register wants to be told what kind of program asks.
        url = API + path + "?" + urllib.parse.urlencode({**query, "srid": "utm32", "antall": 1000}); request = urllib.request.Request(url, headers={"X-Client": "height-survey"})
        with urllib.request.urlopen(request, timeout=60) as answer:
            file.write_bytes(answer.read())
    return json.loads(file.read_text(encoding="utf-8"))["objekter"]


def line(wkt):
    """Places from the north-west corner, with their height where there is one."""
    p = [[float(v) for v in q.split()] for q in re.search(r"\(([^()]*)\)", wkt)[1].split(",")]
    return np.array([[q[0] - EAST, NORTH + SIZE[1] - q[1], q[2] if len(q) > 2 and q[2] > -1e5 else np.nan] for q in p])


def road(tiles, name, reference, kinds=("HOVED",)):
    """The pieces of a road in the register, by the metre at which they begin."""
    out = []
    for o in ask(tiles, name, SEGMENTS, vegsystemreferanse=reference, kommune="4618,4619,4620"):
        v = o["vegsystemreferanse"]; s = v.get("strekning", {})
        if o["type"] in kinds and not v.get("kryssystem") and not v.get("sideanlegg") and "fra_meter" in s:
            p = line(o["geometri"]["wkt"]); out.append((s["fra_meter"], s["til_meter"], p))
    return sorted(out, key=lambda o: o[:2])


def objects(tiles, kind, reference=HALL):
    for o in ask(tiles, str(kind), OBJECTS.format(kind), vegsystemreferanse=reference, kommune=4620, inkluder="egenskaper,geometri"):
        yield o["id"], {e["navn"]: e.get("verdi") for e in o["egenskaper"]}, line(o["geometri"]["wkt"])


def away(q, lines):
    """Metres from each place to the nearest of some lines."""
    best = np.full(len(q), np.inf)
    for p in lines:
        a, d = p[:-1, :2], np.diff(p[:, :2], axis=0); t = np.clip(((q[:, None] - a) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1); best = np.minimum(best, np.hypot(*(a + d * t[..., None] - q[:, None]).transpose(2, 0, 1)).min(1))
    return best


def fewer(p, much):
    """The same line with fewer points: none of those left out lay farther from it than `much`."""
    if len(p) < 3:
        return p
    d = away(p[1:-1], [p[[0, -1]]]); k = int(d.argmax()) + 1
    return p[[0, -1]] if d.max() < much else np.concatenate([fewer(p[:k + 1], much)[:-1], fewer(p[k:], much)])


def chains(p, on):
    """The longest pieces of a closed line on which something holds."""
    if on.all():
        return [p]
    k = int(np.flatnonzero(~on)[0]); p, on = np.roll(p, -k, 0), np.roll(on, -k); edge = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
    return [p[a:b] for a, b in edge.reshape(-1, 2)]


def hall(tiles):
    """The cavern: its middle, the height of the road, the kerbs and the walls, each in three pieces between the tunnels, and the small islands."""
    ring = next(p for n, _, p in objects(tiles, TUNNELS) if n == RING); middle = (ring[:, :2].min(0) + ring[:, :2].max(0)) / 2; near = lambda p, r=ROUND: np.hypot(*(p[:, :2] - middle).T) < r
    kerbs = [p for _, e, p in objects(tiles, KERBS) if e.get("Lengde", 0) > 200]; out, walls = [], []
    for p in kerbs:
        out += [c[:, :2] for c in chains(p, near(p)) if len(c) > 20]
    for _, _, p in objects(tiles, WALKS):
        p = p[:, :2]; on = near(p) & (away(p, kerbs) > .6)
        for c in chains(p, on):
            # The register has one of these areas twice, and has a path before one wall that is shorter than the wall.
            if np.hypot(*np.diff(c, axis=0).T).sum() > 60 and not any(len(w) == len(c) and np.allclose(w, c) for w in walls):
                walls.append(c)
    islands = [p[:-1, :2] for _, e, p in objects(tiles, ISLANDS) if e.get("Type", "").startswith("Trekant")]
    for o in ask(tiles, "ulvik-kerbs", OBJECTS.format(KERBS), vegsystemreferanse="FV572S2D1m4590-4616", kommune=4620, inkluder="egenskaper,geometri"):
        # The island in the third tunnel is there only as its kerbs: four of them around it.
        p = line(o["geometri"]["wkt"])
        if len(p) == 2 and .5 < np.hypot(*(p[1] - p[0])[:2]) < 12:
            islands.append(p[:, :2])
    whole = [p for p in islands if len(p) > 2]; parts = [p for p in islands if len(p) == 2]
    if parts:
        q = np.concatenate(parts); c = q.mean(0); q = q[np.argsort(np.arctan2(*(q - c).T[::-1]))]; whole.append(q)
    turn = lambda p: float(np.arctan2(*(p.mean(0) - middle)[::-1]))
    return middle, float(np.nanmedian(ring[:, 2])), sorted(out, key=turn), sorted(walls, key=turn), whole


def survey(tiles, file):
    ground = model("DTM", tiles, EAST, NORTH, TILE, SIZE, 2000)
    middle, floor, kerbs, walls, islands = hall(tiles)
    # In along the shore, then the right-hand lane past the small island, around the pillar against the clock, and out again by the right-hand lane.
    lanes = ("DETALJERT", "DETALJERT_KONNEKTERING"); shore = [p * ROUGH if int(a) == OLD else p for a, b, p in road(tiles, "fv572", SHORE_ROAD) if b < 4593]; main = [p for a, b, p in road(tiles, "rv13", MAIN_ROAD) if a > 4360 and b < 6473]
    lane_in = [p for a, b, p in road(tiles, "fv572", SHORE_ROAD, lanes) if p[:, 1].min() < middle[1] + 9]; lane_out = [p for a, b, p in road(tiles, "rv13", MAIN_ROAD, lanes) if b < 6497 and p[:, 0].max() < middle[0] - 14]
    way = np.concatenate(shore + lane_in); first = float(road(tiles, "fv572", SHORE_ROAD)[0][0]); way = way[1:]
    a = np.arctan2(*(lane_in[-1][-1, :2] - middle)[::-1]); exit_ = np.concatenate(lane_out); exit_ = exit_[np.argsort(np.hypot(*(exit_[:, :2] - middle).T))]; b = np.arctan2(*(exit_[0, :2] - middle)[::-1])
    t = np.arange(a - .12, b - 2 * np.pi * (b > a) + .12, -.06); arc = np.stack([middle[0] + 16 * np.cos(t), middle[1] + 16 * np.sin(t), np.full(len(t), floor)], 1)
    out = np.concatenate([p[::-1] for p in main[::-1]]); whole = np.concatenate([way, arc, exit_[1:], out]); whole = whole[np.r_[True, np.hypot(*np.diff(whole[:, :2], axis=0).T) > .2]]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(whole[:, :2], axis=0).T))]; high = np.isfinite(whole[:, 2]); p = spaced(whole[:, :2], 1); level = np.interp(np.linspace(0, s[-1], len(p)), s[high], whole[high, 2])
    far = np.hypot(*(p - middle).T); soft = p.copy()
    for _ in range(3):
        soft = calm(soft, 8)
    u = np.clip((far - 45) / 20, 0, 1)[:, None]; p = calm(soft * (1 - u) + calm(p, 6) * u, 2)
    # Cut to the stage and measured again, as the line has become a little shorter.
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; keep = d >= START - first; p, level = p[keep], level[keep]; d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; p = spaced(p, 1); level = calm(np.interp(np.linspace(0, d[-1], len(p)), d, level), 40)
    if np.abs(np.diff(level)).max() > .1:
        raise ValueError(f"a slope of {np.abs(np.diff(level)).max():.0%} at {np.abs(np.diff(level)).argmax()} m")
    at = lambda q: int(np.hypot(*(p - q[:2]).T).argmin())
    arm = next(q for _, e, q in ((o["id"], None, line(o["geometri"]["wkt"])) for o in ask(tiles, "ulvik", OBJECTS.format(TUNNELS), vegsystemreferanse="FV572S2D1m4070-4616", kommune=4620, inkluder="egenskaper,geometri")))
    bore = next(q for n, e, q in objects(tiles, TUNNELS) if e.get("Lengde") == 713); span = next(q for o in ask(tiles, "bridge", OBJECTS.format(BRIDGES), vegsystemreferanse="RV13S32D1m4300-5770", kommune="4618,4619,4620", inkluder="egenskaper,geometri") for q in [line(o["geometri"]["wkt"])] if next((e.get("verdi") for e in o["egenskaper"] if e["navn"] == "Navn"), "") == "Hardangerbrua")
    ends = lambda q: sorted((at(q[0]), at(q[-1])))
    tunnel, bridge = [ends(arm)[0], ends(bore)[1]], ends(span)

    x0, y0, w, h = LAND; centre = np.array([x0 + w / 2, y0 + h / 2]); gx, gy = x0 + np.arange(w // STEP + 1) * STEP, y0 + np.arange(h // STEP + 1) * STEP; fine = np.arange(STEP) - (STEP - 1) / 2
    land = np.mean([read(ground, np.stack(np.meshgrid(gx + a, gy + b), -1)) for a in fine for b in fine], 0)
    fx, fy, fw, fh = WIDE; path = tiles / "far.tif"; e, n = EAST + fx - FAR / 2, NORTH + SIZE[1] - fy + FAR / 2
    if not path.exists():
        with urllib.request.urlopen(URL.format(model="DTM", e=e, n=n - fh, e1=e + fw, n1=n, w=fw // FINE, h=fh // FINE), timeout=120) as answer:
            path.write_bytes(answer.read())
    mountains = tiff(path).reshape(fh // FAR, FAR // FINE, fw // FAR, FAR // FINE).mean((1, 3))
    if not (-5 < mountains.min() and mountains.max() < 2000):
        raise ValueError(f"mountains from {mountains.min()} to {mountains.max()} m cannot be right")
    land, mountains = (np.where(a < SHORE, 0, a) for a in (land, mountains))
    steps = lambda a, unit: np.diff(np.diff(np.rint(a / unit).astype(int), axis=1, prepend=0), axis=0, prepend=0).tolist(); places = lambda q, digits=2: [[round(float(v), digits) for v in r] for r in q - centre]
    # The lines in the middle of the three tunnels, from the tips of the small islands outwards.
    shut = [p for a, b, p in road(tiles, "rv13", MAIN_ROAD) if a > 6500]; far = lambda q: np.hypot(*(q[:, :2] - middle).T)
    middles = [q[(far(q) > 30.5) & (far(q) < ROUND + 5), :2] for q in (np.concatenate(shore)[::-1], main[-1][::-1], np.concatenate(shut))]
    data = {"title": "Vallavik: Fv572 along the fjord, the tunnels with the roundabout inside the mountain, and the Hardanger Bridge, with the land and the mountains around, from the road register and Kartverket's height models",
            "attribution": "Height data: © Kartverket, CC BY 4.0. Roads, tunnels and roundabout: Statens vegvesen (NVDB), NLOD. Changed: reduced and smoothed.",
            "frame": {"crs": "EPSG:25832", "origin": [EAST + float(centre[0]), NORTH + SIZE[1] - float(centre[1])], "axes": "x is east, z is south", "zero": "y = 0 is the zero of NN2000"},
            "tunnel": tunnel, "bridge": bridge}
    data["cavern"] = {"middle": places(middle[None])[0], "floor": round(floor, 2)}
    lists = {"road": [[*places(p[i][None])[0], round(float(level[i]), 2)] for i in range(0, len(p), 5)], "walls": [places(fewer(q, .12)) for q in walls], "kerbs": [places(fewer(q, .06)) for q in kerbs], "middles": [places(fewer(q, .03)) for q in middles], "islands": [places(fewer(np.r_[q, q[:1]], .05)[:-1]) for q in islands]}
    short = lambda v: json.dumps(v, separators=(",", ":")); text = json.dumps(data, ensure_ascii=False, indent=1)[:-2]
    for name, v in lists.items():
        text += f',\n "{name}": ' + short(v)
    for name, (x, z, step, unit, a) in {"ground": (gx[0] - centre[0], gy[0] - centre[1], STEP, .1, land), "mountains": (fx - centre[0], fy - centre[1], FAR, 2, mountains)}.items():
        text += f',\n "{name}": {{"x": {float(x)}, "z": {float(z)}, "step": {step}, "unit": {unit}, "width": {a.shape[1]}, "height": {a.shape[0]}, "rows": [\n' + ",\n".join(short(r) for r in steps(a, unit)) + "\n]}"
    file.write_text(text + "\n}\n", encoding="utf-8", newline="\n")
    print(f"road {len(p) - 1} m, height {level.min():.1f} to {level.max():.1f} m, steepest {np.abs(np.diff(level)).max():.1%}, tunnel {tunnel}, bridge {bridge}, {file.stat().st_size} bytes")
    return p, level, middle, walls, kerbs, islands, ground, tunnel, bridge


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0]); parser.add_argument("--tiles", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=HERE / "measured" / "vallavik.json"); arguments = parser.parse_args(); arguments.tiles.mkdir(parents=True, exist_ok=True); survey(arguments.tiles, arguments.out)
