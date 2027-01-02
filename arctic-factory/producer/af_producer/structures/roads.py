"""Families for mountain and coast roads: bridges, causeways, guard walls, marker stones and the cutting a plough leaves in deep snow.

Shapes follow roads in Norway that were looked at in photographs; no photograph is read or copied. Measured are the
line of `high_bridge`, sources/measured/storseisundet-deck.json, and those of `surveyed_bridge`, sources/measured/atlantic-road.json. The road surface between two parts belongs to the game.
"""
import json
from functools import lru_cache
from pathlib import Path
import numpy as np
from .. import survey
from ..glacier import noise3
from .families import family
from .harbour import GALV, _lod
from .rocks import PLAIN, ROCK, broken_rock
from .ruins import _ashlar
from .shapes import block, dice, normals
from .surfaces import INDEX

ROAD = ("racing", "driving", "exploration")
DECK = Path(__file__).resolve().parents[3] / "sources" / "measured" / "storseisundet-deck.json"
CONCRETE, TAR, WHITE, YELLOW, RAIL = (.60, .625, .65), (.62, .62, .63), (.86, .86, .84), (.86, .60, .13), (.34, .37, .38)


@lru_cache(1)
def measured():
    """Stations along the deck: metres along the chord, height above the sea, metres to the left of the chord."""
    return np.array(json.loads(DECK.read_text(encoding="utf-8"))["stations"], float)


def _across(line):
    """Level unit vectors to the right of someone who follows the line, +Z for a line along +X."""
    d = np.gradient(np.asarray(line, float), axis=0); d[:, 1] = 0; d /= np.linalg.norm(d, axis=1, keepdims=True)
    return np.stack([-d[:, 2], 0 * d[:, 0], d[:, 0]], 1)


def _sweep(k, line, section, surface, tint, wear=.3, closed=True):
    """Draw a section along a line. Its points are (to the right, up), clockwise seen along the line; one section, or one for each station."""
    line = np.asarray(line, float); s = np.broadcast_to(np.asarray(section, float), (len(line), *np.shape(section)[-2:]))
    g = line[:, None] + _across(line)[:, None] * s[..., :1]; g[..., 1] += s[..., 1]
    k.grid(g, surface, tint, wear, 30, close=closed)
    if closed:
        k.poly(g[-1], surface, tint, wear); k.poly(g[0][::-1], surface, tint, wear)


def _offset(line, side, up=0.0):
    p = np.asarray(line, float) + _across(line) * side; p[:, 1] += up
    return p


def _resample(line, step):
    line = np.asarray(line, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    at = np.linspace(0, s[-1], max(2, int(round(s[-1] / step)) + 1)); return np.stack([np.interp(at, s, line[:, i]) for i in range(3)], 1)


def _carriageway(k, line, half, yellow=True, edges=True, tint=TAR, middle=YELLOW):
    """Asphalt between the kerbs with its lines: white at both edges, a broken yellow one in the middle."""
    with k.using(snow=0):                                           # it is always bare: no film of snow
        _asphalt(k, line, half, yellow, edges, tint, middle)


def _dash_lines(line):
    """Nine metres of paint per twelve, retaining every intervening road station.

    Interpolate only the endpoints; do not cut across the underlying road
    polyline on a curve or bridge approach. Distances are along the deck.
    """
    line = np.asarray(line, float)
    distance = np.concatenate([[0.], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    for start in np.arange(1., distance[-1] - 9. + 1e-8, 12.):
        end = start + 9.
        inside = distance[(distance > start) & (distance < end)]
        at = np.concatenate([[start], inside, [end]])
        yield np.stack([np.interp(at, distance, line[:, i]) for i in range(3)], 1)


def _asphalt(k, line, half, yellow, edges, tint, middle):
    x = np.linspace(-half, half, _lod(k, 7, 3, 2))
    crown = .05 + .02 * (1 - (x / half) ** 2)
    _sweep(k, line, np.stack([x, crown], 1), "asphalt", tint, .35, False)
    if k.detail == 2:
        return

    def strip(a, w):
        # Conform to the piecewise-linear mesh, not an ideal parabola.
        # Leave only a small rendering clearance to avoid coplanar depth fighting.
        edge = np.array([a - w / 2, a + w / 2])
        return np.stack([edge, np.interp(edge, x, crown) + .004], 1)

    for s in (-1, 1) if edges else ():
        _sweep(k, line, strip(s * (half - .28), .11), "road-paint", WHITE, .5, False)
    if yellow:
        for dash in _dash_lines(line):
            _sweep(k, dash, strip(0, .11), "road-paint", middle, .45, False)


def _resurfacing_factor(station):
    """Sparse, broad resurfacing tones along continuous road chainage (metres).

    Artistic maintenance variation, not a survey of actual repair locations.
    Feathered boundaries and a modest neutral darkening avoid tile repetition.
    Whole-width resurfacing bands remain resolvable on the coarse road mesh.
    """
    s = np.asarray(station, dtype=float)
    cell = np.floor(s / 64.).astype(np.int64)
    local = s - cell * 64.
    active = (cell * 73 + 19) % 97 < 42
    centre = 32. + ((cell * 29 + 11) % 17 - 8)
    radius = 10. + (cell * 13 + 5) % 7
    edge = np.clip((radius - np.abs(local - centre)) / 5., 0., 1.)
    coverage = active * edge * edge * (3. - 2. * edge)
    return 1. - coverage * (.10 + .06 * ((cell * 31 + 7) % 11) / 10.)


def _apply_resurfacing(k, first_chunk, line, station):
    """Modulate existing asphalt vertex tint only; never add a repair mesh.

    The carriageway grid vertices lie on transverse sections of the supplied
    line. Associate them with the nearest section in the local horizontal
    plane, then evaluate the continuous survey-chainage field. Its positions
    are independent of asset name, seed, texture UV and LOD.
    """
    line = np.asarray(line, float)
    station = np.asarray(station, float)
    if station.shape != (len(line),):
        raise ValueError("one chainage per road station required")
    inv = np.linalg.inv(k.m[:3, :3])
    for positions, _, _, tint, surface, _, _ in k.chunks[first_chunk:]:
        if not np.all(surface == INDEX["asphalt"]):
            continue
        local = (positions - k.m[:3, 3]) @ inv.T
        delta = local[:, None, [0, 2]] - line[None, :, [0, 2]]
        row = np.argmin(np.sum(delta * delta, axis=-1), axis=1)
        tint[:, :3] *= _resurfacing_factor(station[row])[:, None]


def _railing(k, line, height=1.15, coat=lambda wear: ("painted-steel", RAIL, wear)):
    """Steel posts with three rails, as on the bridges of the Atlantic road."""
    line = np.asarray(line, float); up = lambda y: line + (0, y, 0)
    if k.detail == 2:
        _sweep(k, line, [(-.05, height), (.05, height), (.05, height - .5), (-.05, height - .5)], *coat(.4)); return
    for y, r in ((height, .055), (height * .68, .038), (height * .38, .038)) if k.detail == 0 else ((height, .06), (height * .5, .05)):
        k.pipe(up(y), r, *coat(.4), _lod(k, 6, 3))
    for p in _resample(line, _lod(k, 2.0, 6.0)):
        k.beam(p - (0, .1, 0), p + (0, height, 0), .07, .11, *coat(.45))


def _deck(k, line, half, railing=_railing, road=None, tint=CONCRETE, kerb=None):
    """What the bridges carry: kerbs, railings and the road. `railing` and `road` draw other ones, `kerb` is another finish."""
    for s in (-1, 1):
        _sweep(k, line, np.array([(-.2, .2), (.2, .2), (.2, -.02), (-.2, -.02)]) + (s * (half - .2), 0), *(kerb or ("concrete", tint, .35)))
        railing(k, _offset(line, s * (half - .2), .2))
    (road or _carriageway)(k, line, half - .42)


def _high(k, line, half):
    """One box girder along a line over two piers, deepest above them."""
    width = 2 * half
    length = line[-1, 0] - line[0, 0]; pier = length / 4; near = np.abs(np.abs(line[:, 0]) - pier) / pier                        # 0 at a pier, 1 at mid-span and at the ends
    deep = length * (.0105 + .0165 * np.clip(1 - near, 0, 1) ** 2); w = half * .58
    one = np.ones_like(deep); col = lambda a, y: np.stack([a * one, y * one], -1)
    _sweep(k, line, np.stack([col(-half, 0), col(half, 0), col(half, -.25), col(w + .25, -.55), col(w, -.8), col(w * .94, -deep), col(-w * .94, -deep), col(-w, -.8), col(-w - .25, -.55), col(-half, -.25)], 1), "concrete", CONCRETE, .4)
    side = _across(line)
    for s in (-1, 1):
        here = lambda v: np.interp(s * pier, line[:, 0], v); p = [s * pier, here(line[:, 1]), here(line[:, 2])]; a = np.degrees(np.arctan2(-here(side[:, 0]), here(side[:, 2]))); foot = p[1] - here(deep)
        with k.at((p[0], 0, p[2]), yaw=-a):
            k.box((0, (foot + .6 - 14) / 2, 0), (length * .012, foot + .6 + 14, w * 1.88), "concrete", CONCRETE, .45); k.box((0, -6.4, 0), (length * .024, 15.2, w * 2.7), "concrete", CONCRETE, .6)
        e = line[0 if s < 0 else -1]; b = side[0 if s < 0 else -1]
        with k.at((e[0], e[1], e[2]), yaw=np.degrees(np.arctan2(b[0], b[2]))):
            k.box((-s * 1.2, -2.9, 0), (3.0, 5.7, width * .98), "concrete", CONCRETE, .5)
    _deck(k, line, half)


@family("Curved high bridge", (*ROAD, "boating"), kind="water", snow=.35, length=(160.0, 360.0), crest=(18.0, 45.0), width=(6.0, 12.0))
def high_bridge(k, length=258.2, crest=28.6, width=7.6):
    """One long span between two piers, over a crest and through a bend. Along X; its ends stand about 8 m below the crest."""
    m = measured(); f = length / (m[-1, 0] - m[0, 0]); half = width / 2
    x = np.linspace(m[0, 0], m[-1, 0], _lod(k, 87, 31, 13)); fit = lambda i, n: np.polynomial.Polynomial.fit(m[:, 0], m[:, i], n)(x)
    line = np.stack([x * f, crest - (m[:, 1].max() - fit(1, 6)) * f, -fit(2, 4) * f], 1)     # smooth through the stations; left of +X is -Z
    _high(k, line, half)


def _columns(k, top, sea, width, tint=CONCRETE, paint=None):
    """Pair of round columns under a cross beam. Y = 0 is the road, `top` the soffit of the beams and `sea` the level of the water."""
    paint = paint or (lambda wear: ("concrete", tint, wear)); k.box((0, top - .55, 0), (.9, 1.1, width * .62), *paint(.55))
    for z in (-1, 1):
        k.cylinder((0, sea - 9, z * width * .31), (0, top, z * width * .31), .55, *paint(.6), _lod(k, 20, 10, 6))


def _low(k, line, half, span=22, girder=1.0, pier=_columns, foot=None, tint=CONCRETE, beams=None, ends=None, **deck):
    """Concrete beams along a line on piers about `span` apart. `girder` scales the depth of the beams, and the end walls reach down to `foot`.

    `beams` draws others than the pair of concrete ones, from the line, half the width and the depth at each station; `ends` is another finish of the end walls."""
    width = 2 * half; s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); n = max(1, int(round(s[-1] / span))); bay = s[-1] / n
    near = np.abs(s / bay - np.round(s / bay)) * 2; deep = bay * (.045 + .022 * (1 - np.clip(near * 2, 0, 1))) * girder
    one = np.ones_like(deep); col = lambda a, y: np.stack([a * one, y * one], -1)
    _sweep(k, line, [(-half, 0), (half, 0), (half, -.3), (-half, -.3)], "concrete", tint, .45)
    if beams:
        beams(k, line, half, deep)
    for z in (-.55, .55) if not beams else ():
        b = half * .24; _sweep(k, line, np.stack([col(z * half * 1.1 - b, -.28), col(z * half * 1.1 + b, -.28), col(z * half * 1.1 + b * .85, -.28 - deep), col(z * half * 1.1 - b * .85, -.28 - deep)], 1), "concrete", tint, .5)
    side = _across(line)
    for i in range(n + 1):
        j = i * (len(line) - 1) // n; x, y, z0 = line[j]; top = -.28 - bay * .067 * girder + .02
        with k.at((x, y, z0), yaw=np.degrees(np.arctan2(side[j][0], side[j][2]))):
            if 0 < i < n:
                pier(k, top, -y, width, tint)
            else:
                low = -4.6 if foot is None else foot - y; k.box((.9 if i == 0 else -.9, round((low - .2) / 2, 9), 0), (1.9, round(-.2 - low, 9), width * .97), *(ends or ("concrete", tint, .55)))
    _deck(k, line, half, tint=tint, **deck)


@family("Bridge of the Atlantic road", (*ROAD, "boating"), kind="water", snow=.35, which=survey.BRIDGES, width=(6.0, 9.0))
def surveyed_bridge(k, which="storseisundet", width=7.6):
    """A bridge on its surveyed line, so that it fits the ground of AF-TERRAIN-003. `survey.place` says where it stands. X runs from its first end to its last."""
    n = survey.BRIDGES.index(which); high = which == "storseisundet"; a, b = survey.bridge(n); bays = max(1, int(round((b - a) / 22)))
    m = _lod(k, 87, 31, 13) if high else bays * _lod(k, 8, 4, 2) + 1; line = survey.deck((a, b), (b - a) / (m - 1)) - (0, .07, 0)      # asphalt lies 7 cm over the line
    (_high if high else _low)(k, line, width / 2)


@family("Atlantic road between its bridges", ROAD, which=tuple(f"{i + 1:02d}" for i in range(len(survey.stretches()))), rests=True, shoulder=(.3, 1.5))
def surveyed_road(k, which="01", shoulder=.8):
    """Bare asphalt on its surveyed line, with its edges going down into the ground of AF-TERRAIN-003. Its lines go on over the bridges. `survey.place` says where it stands, and `survey.lowest` how high."""
    a, b = survey.stretches()[int(which) - 1]; line = survey.deck((a, b), (b - a) / max(2, round((b - a) / _lod(k, 2.5, 5, 10)))) - (0, .07 + survey.lowest((a, b)), 0); half = 3.38
    first_chunk = len(k.chunks)
    _carriageway(k, line, half)
    _apply_resurfacing(k, first_chunk, line, np.linspace(a, b, len(line)))
    with k.using(snow=0):
        for o in ([(-half - shoulder - .1, -.45), (-half - shoulder, .03), (-half, .05)], [(half, .05), (half + shoulder, .03), (half + shoulder + .1, -.45)]):
            _sweep(k, line, o, "asphalt", TAR, .5, False)


@family("Stones on the banks of the Atlantic road", ROAD, **{**ROCK, "snow": .55}, which=tuple(f"{i + 1:02d}" for i in survey.banks()), rests=True, size=(.8, 1.8))
def surveyed_bank(k, which="07", size=1.25):
    """Broken stone on the surveyed banks beside a piece of the road, half sunk in the ground of AF-TERRAIN-003. Placed as `surveyed_road`, with the lowest stone at Y = 0."""
    at = survey.stretches()[int(which) - 1]; x, z, yaw = survey.place(at); c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw)); r = dice(k, "bank"); all_ = survey.stones(at, 1.7); low = all_[:, 1].min(); kept = []
    for i, p in enumerate(all_):                                  # the same stones at every level; far away one stands for those within 3 m
        m = size * r.uniform(.65, 1.45); full = (m * r.uniform(1, 1.5), m * r.uniform(.65, 1), m); turn = r.rand() * 360; q = p - (x, low, z)
        if k.detail == 2:
            if kept and min(np.sum((np.array(kept) - p) ** 2, 1)) < 9:
                continue
            kept.append(p); full = tuple(1.5 * v for v in full)
        block(k, (c * q[0] - s * q[2], max(q[1], 0) + .06 * m, s * q[0] + c * q[2]), full, f"b{i}", 9, 30, .03, fine=(2, 1, 1), yaw=turn)


@family("Rock causeway", (*ROAD, "boating"), **ROCK, kind="water", length=(8.0, 60.0), height=(1.5, 24.0), rise=(-6.0, 6.0), width=(5.0, 14.0), nose=bool)
def causeway(k, length=24.0, height=4.0, rise=0.0, width=9.0, nose=False):
    """Blasted rock under a road, along X; a bridge starts at +X if it has a nose there. `height` is the middle of its level top, `rise` how much higher +X is than -X."""
    L, half, deep, slope = length, width / 2, 4.0, 1.3; r = dice(k, "stones"); size = .95 + .07 * height
    top = lambda x: height + rise * np.clip(x / L, -.5, .5); turn = np.pi * half if nose else 0.0
    total = 2 * L + turn
    def at(t, q):
        """A point on the slope: `t` metres round the top edge from (-L/2, -half), `q` from the top 0 to the foot 1."""
        t, q = np.broadcast_arrays(np.asarray(t, float), np.asarray(q, float)); a = np.pi * np.clip((t - L) / max(turn, 1e-9), 0, 1) if nose else np.where(t > L, np.pi, 0.0)
        x = np.where(t <= L, t - L / 2, np.where(t >= L + turn, L / 2 - (t - L - turn), L / 2)); y = top(x); out = half + q * (y + deep) * slope
        return np.stack([x + np.sin(a) * out, y - q * (y + deep), -np.cos(a) * out], -1), a
    def sides():
        if nose:
            return [np.linspace(0, total, max(8, int(total / _lod(k, .9, 1.6, 2.4))) + 1)]
        n = max(3, int(L / _lod(k, .9, 2.2, 5.0))); return [np.linspace(0, L - 1e-6, n), np.linspace(L + 1e-6, 2 * L, n)]
    rows = np.linspace(1, 0, max(3, int((height + deep) * 1.64 / _lod(k, .9, 2.0, 5.0))) + 1)
    for t in sides():                                            # the bank under the stones; rows go up, columns to the left of the road
        p, _ = at(t[None, ::-1], rows[:, None]); p = p + (noise3(p.reshape(-1, 3), (1.7, 1.7, 1.7), 11).reshape(p.shape[:2]) * .35 * np.sin(rows * np.pi)[:, None])[..., None] * (0, 1, 0)
        flat = p.reshape(-1, 3); R, C = p.shape[:2]; c, q = np.meshgrid(np.arange(C - 1), np.arange(R - 1)); i = (q * C + c).ravel(); tri = np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)])
        k.add(flat, tri, normals(flat, tri), flat[:, [0, 2]] + flat[:, [1]] * .7, "masonry")
    for s in (-1,) if nose else (-1, 1):
        x = s * L / 2; y = top(x); foot = half + (y + deep) * slope; q = [(x, -deep, -foot), (x, -deep, foot), (x, y, half), (x, y, -half)]; k.poly(q if s < 0 else q[::-1], "masonry")
    xs = np.linspace(-L / 2, L / 2, _lod(k, 25, 7, 3)); zs = np.linspace(half, -half, _lod(k, 9, 4, 2)); g = np.stack(np.broadcast_arrays(xs[None], top(xs)[None], zs[:, None]), -1).copy()
    if k.detail == 0:
        g[1:-1, 1:-1, 1] += .03 * noise3(g[1:-1, 1:-1].reshape(-1, 3), (.8, .8, .8), 5).reshape(len(zs) - 2, -1)
    k.grid(g, "masonry", crease=60)
    if nose:
        a = np.linspace(0, np.pi, _lod(k, 17, 9, 5)); y = float(top(L / 2)); k.poly([(L / 2 + np.sin(q) * half, y, -np.cos(q) * half) for q in a][::-1], "masonry")
    if k.detail == 2:
        return
    s = size * (1, 1.9)[k.detail]; down = max(2, int((height + deep * .5) * 1.64 / (s * .78))); share = (height + deep * .5) / (height + deep)
    for j in range(down + 1):
        round_ = int(total * (1 + (.5 if nose else 0) * share * j / down) / (s * .95))
        for i in range(round_):
            t = (i + .5 * (j % 2) + r.uniform(-.25, .25)) / round_ * total; q = share * np.clip((j + r.uniform(-.55, .55)) / down, .02, 1); p, _ = at(np.clip(t, .3, total - .3), q)
            z = s * r.uniform(.6, 1.6); block(k, p + (0, -.1 * z, 0), (z * r.uniform(1.0, 1.5), z * r.uniform(.6, 1.0), z), f"s{j}/{i}", 9, 30, .03, fine=(3, 2, 1), yaw=r.rand() * 360)


@family("Row of marker stones", ROAD, **ROCK, length=(3.0, 24.0), height=(.5, 1.6), spacing=(1.0, 4.0), bank=(0.0, 4.0))
def marker_stones(k, length=10.0, height=.95, spacing=1.35, bank=0.0):
    """Uneven stones set on end along the edge of an old road, which lies towards +Z. `bank` is the height of the dry-stone slope below them, towards -Z."""
    r = dice(k, "row"); n = max(2, int(round(length / spacing)))
    for i in range(n):
        h = height * r.uniform(.8, 1.2); w = height * r.uniform(.55, .95); x = (i + .5 - n / 2) * length / n + r.uniform(-.12, .12); deep = 1.0
        with k.at((x, 0, r.uniform(-.06, .06)), r.uniform(-28, 28), r.uniform(-6, 6), r.uniform(-7, 7)):
            broken_rock(k, (0, (h - deep) / 2, 0), (w, h + deep, w * r.uniform(.42, .7)), f"m{i}", 12, 0, 0, PLAIN)
    if bank > 0:                                                 # pitched stones on a slope of about 50 degrees
        s = .42 * (1, 1.8, 3.6)[k.detail]; down = max(1, int(np.ceil((bank + .9) * 1.3 / (s * .8)))); m = max(2, int(length / (s * 1.15))); tilt = .8
        low = -bank - 1; _sweep(k, [(-length / 2, 0, 0), (length / 2, 0, 0)], [(-.2, -.1), (1.4, -.1), (1.4, low), (-.2 + low * tilt, low)], "masonry", (.62, .60, .57))
        for j in range(down + 1):
            y = -.12 - j * s * .8 / 1.3; z = -.3 + (y + .12) * tilt
            for i in range(m):
                q = s * r.uniform(.75, 1.3); x = (i + .5 + .5 * (j % 2) - m / 2) * length / m + r.uniform(-.06, .06)
                with k.at((np.clip(x, -length / 2, length / 2), y, z), r.uniform(-20, 20), -38):
                    block(k, (0, 0, .12), (q * 1.25, q * .75, q + .35), f"b{j}/{i}", 9, 30, .03, fine=(3, 2, 1))


@family("Crash barrier", ROAD, length=(4.0, 40.0), height=(.5, 1.1))
def guardrail(k, length=12.0, height=.75):
    """Galvanised rail of two waves on posts, along X; the road lies towards -Z. Set the next one a length further on."""
    L, H = length, height; n = max(2, int(round(L / 2)) + 1)
    for x in np.linspace(-L / 2 + .3, L / 2 - .3, n):
        k.box((x, (H - .95) / 2, .10), (.055, H + .9, .11), "metal", GALV, .45, along="y")
        if k.detail == 0:
            k.box((x, H - .17, .035), (.05, .2, .05), "metal", GALV, .4); k.cylinder((x, H - .155, -.02), (x, H - .155, -.045), .018, "metal", (.6, .6, .6), .4, 6)
    y = np.linspace(0, 1, _lod(k, 15, 7, 2)); z = -.042 * (np.cos(y * 4 * np.pi) * -.5 + .5) if k.detail < 2 else 0 * y
    front = np.stack([-z * -1, H - .31 * y], 1); line = np.stack([np.linspace(-L / 2, L / 2, _lod(k, max(2, int(L / 2) + 1), 2, 2)), *(np.zeros(_lod(k, max(2, int(L / 2) + 1), 2, 2)),) * 2], 1)
    back = front + (.006, 0); _sweep(k, line, np.concatenate([front[:1], back, front[:0:-1]]), "metal", GALV, .35)


@family("Concrete guard wall", ROAD, length=(3.0, 24.0), height=(.4, 1.3), thick=(.25, .8))
def parapet(k, length=12.0, height=.8, thick=.42):
    """The smooth wall along the edge of a mountain road, cast in lengths of six metres. Along X."""
    n = max(1, int(round(length / 6))); w = length / n; t, H = thick / 2, height; c = t * .35
    o = [(-t * .88, H - c * .4), (-t * .88 + c, H), (t * .88 - c, H), (t * .88, H - c * .4), (t, -.95), (-t, -.95)] if k.detail < 2 else [(-t * .88, H), (t * .88, H), (t, -.95), (-t, -.95)]
    for i in range(n):
        a = -length / 2 + i * w + (.008 if k.detail == 0 else 0); b = a + w - (.016 if k.detail == 0 else 0); m = _lod(k, max(2, int(w / .8) + 1), 3, 2)
        _sweep(k, np.stack([np.linspace(a, b, m), np.zeros(m), np.zeros(m)], 1), o, "concrete", tuple(v * k.rand(i, .94, 1.05) for v in (.64, .665, .69)), .45)


@family("Road cutting in deep snow", (*ROAD, "sports"), rests=True, length=(4.0, 40.0), height=(1.0, 7.0))
def snow_cut(k, length=14.0, height=3.6):
    """One side of the trench that a snow plough opens in spring, with the layers of the winter in its face. Along X, the road towards -Z; behind it the snow runs out over level ground."""
    L, H = length, height; n = max(3, int(L / _lod(k, .11, .45, 1.8)) + 1); m = _lod(k, int(H / .075) + 2, max(7, int(H / .3)), 4); seed = int(k.rand("snow") * 1e6)
    x = np.linspace(L / 2, -L / 2, n); end = np.clip((L / 2 - np.abs(x)) / 1.5, 0, 1); end = end * end * (3 - 2 * end)     # both ends keep the full section, so that pieces meet
    f = lambda p, cell, i: noise3(np.asarray(p, float).reshape(-1, 3), cell, seed + i).reshape(np.shape(p)[:-1]).astype(float)
    line = np.stack([x, 0 * x, 0 * x], -1); tall = H * (1 + end * (.13 * f(line, (4.5, 1, 1), 0) + .05 * f(line, (1.3, 1, 1), 1)))
    v = np.linspace(0, 1, m); y = -.3 + v[:, None] * (tall * .93 + .3)
    z = .10 * np.maximum(y, 0); p = np.stack(np.broadcast_arrays(x[None], y, z), -1).copy()
    layer = f(p * (0, 1, 0), (1, .21, 1), 2); layer2 = f(p * (.03, 1, 0), (1, .09, 1), 3); cut = f(p * (1, .06, 0), (.16, 1, 1), 4); scoop = f(p, (1.9, 1.1, 1.9), 5); grain = f(p, (.22, .16, .22), 6)
    soft = np.clip((1 - v[:, None]) * 5, .25, 1)
    p[..., 2] += soft * (.10 * layer + .035 * layer2 + .06 * cut * np.clip(.5 + 1.6 * f(p, (2.6, 1.6, 1), 7), 0, 1) + end * .30 * scoop + (.018 * grain if k.detail == 0 else 0)) - .22 * np.clip(1 - np.maximum(y, 0) / .45, 0, 1) ** 2     # what has crumbled lies at the foot
    a = np.linspace(0, 1, _lod(k, 9, 4, 2))[1:] * np.pi / 2; lip = .07 * tall * 1.6; rim = np.stack([np.stack([x, tall * .93 + np.sin(q) * tall * .07, p[-1, :, 2] + (1 - np.cos(q)) * lip], -1) for q in a])
    b = np.linspace(0, 1, _lod(k, 30, 9, 4))[1:]; back = []
    for q in b:                                                  # the field behind
        s = rim[-1].copy(); s[:, 2] += q * H * 2.6; fall = q * q * (3 - 2 * q); s[:, 1] = s[:, 1] * (1 - fall) - .3 * fall + end * .10 * f(s * (1, 0, 1), (1.7, 1, .8), 8) * np.sin(q * np.pi); back.append(s)
    g = np.concatenate([p, rim, np.array(back)]); R, C = g.shape[:2]; c, q = np.meshgrid(np.arange(C - 1), np.arange(R - 1)); i = (q * C + c).ravel()
    tri = np.concatenate([np.stack([i, i + 1, i + C + 1], 1), np.stack([i, i + C + 1, i + C], 1)]); flat = g.reshape(-1, 3); run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=2).mean(1))])
    tint = np.ones((R, C, 1)) * (.93, .95, .98); dirt = np.clip(1 - (g[:m, :, 1] - .05 - .10 * scoop) / .32, 0, 1)[..., None]; band = np.clip(layer * 1.5 - .25, 0, 1)[..., None]
    tint[:m] = tint[:m] * (1 - .17 * band * (1.3, .9, .5)) * (1 - dirt * (.34, .38, .44))
    k.add(flat, tri, normals(flat, tri), np.stack([np.broadcast_to(-x, (R, C)), np.broadcast_to(-run[:, None], (R, C))], -1).reshape(-1, 2), "snow", tint.reshape(-1, 3), .15)
    for s, e in ((1, 0), (-1, -1)):                              # the cut ends
        o = np.concatenate([g[:, e], [[g[0, e, 0], -.3, g[-1, e, 2]]]]); k.poly(o if s > 0 else o[::-1], "snow", (.90, .93, .97), .15)


@family("Stone arch bridge", (*ROAD, "adventure"), snow=.5, span=(4.0, 20.0), width=(4.0, 9.0), depth=(3.0, 18.0))
def stone_bridge(k, span=11.0, width=6.2, depth=9.0):
    """A round arch of rough masonry over a torrent, along X. Its feet stand on the ground and its level road is `depth` above them."""
    with k.at((0, depth, 0)):
        _arch(k, span, width, depth)


def _arch(k, span, width, depth):
    """The bridge with its road at Y = 0."""
    d = k.detail; R = span / 2; ring = .38 + .022 * span; crown = -.55 - ring; spring = crown - R; low = min(spring, -depth) - 1.0; L = span + 5.0; half = width / 2; stone = (.66, .66, .65)
    m = _lod(k, 41, 15, 7); a = np.linspace(np.pi, 0, m); x, y = R * np.cos(a), spring + R * np.sin(a); rows = _lod(k, 7, 4, 2)
    for s in (-1, 1):
        with k.at(yaw=180 if s > 0 else 0):                      # each face, seen from outside
            for xs, foot in ((np.linspace(L / 2, R, _lod(k, 4, 3, 2)), None), (x[::-1], y[::-1]), (np.linspace(-R, -L / 2, _lod(k, 4, 3, 2)), None)):
                bottom = np.full(len(xs), low) if foot is None else foot; v = np.linspace(0, 1, rows if foot is not None else rows * 2)[:, None]; h = bottom + v * (0 - bottom)
                g = np.stack([np.broadcast_to(xs, h.shape), h, np.full(h.shape, -half)], -1); k.grid(g, "masonry", stone, .5, uv=np.stack([-g[..., 0], -g[..., 1]], -1))
            n = _lod(k, int(np.pi * R / .46), int(np.pi * R / .9), 0)
            for i in range(n):                                   # the ring of wedge stones stands a little proud
                q = np.pi * (i + .5) / n; c = R + ring / 2 - .02
                with k.at((c * np.cos(q), spring + c * np.sin(q), -half + .15), roll=np.degrees(q)):
                    _ashlar(k, (0, 0, 0), (ring * k.rand(("r", s, i), .94, 1.06), np.pi * c / n + .01, .36), f"v{s}/{i}", (7, 2, 1))
            z = -half + .24; k.box((0, .40, z), (L, .84, .46), "masonry", stone, .5); w = L / _lod(k, max(3, int(L / 1.1)), 4, 1)
            for i in range(int(round(L / w))):                   # coping
                k.box((-L / 2 + (i + .5) * w, .87, z), (w - (.02 if d == 0 else 0), .13 * k.rand(("c", s, i), .85, 1.1), .56), "concrete", tuple(c * k.rand(("t", s, i), .88, 1.06) for c in (.63, .635, .63)), .55)
    bx = np.concatenate([[-R], x, [R]]); by = np.concatenate([[low], y, [low]]); z = np.linspace(-half, half, _lod(k, 6, 3, 2)); g = np.stack(np.broadcast_arrays(bx[None], by[None], z[:, None]), -1)
    k.grid(g, "masonry", tuple(c * .9 for c in stone), .6)
    for s in (-1, 1):
        k.panel((s * L / 2, low, s * half), (s * L / 2, low, -s * half), (s * L / 2, 0, s * half), "masonry", stone, .5)
    line = np.stack([np.linspace(-L / 2, L / 2, _lod(k, 9, 4, 2)), *(np.zeros(_lod(k, 9, 4, 2)),) * 2], 1); _carriageway(k, line, half - .46, False)
