"""What bridges are put together from: piers, railings, road surfaces, and the steel over the longest span.

Piers draw in the frame of the road at their station: Y = 0 is the road, `top` the soffit of the beams, `sea` the level of
the water; X runs along the bridge. Railings and roads follow a line of points, as in roads.py.
"""
import numpy as np
from ..harbour import GALV, _lod
from ..roads import TAR, _across, _carriageway, _columns, _offset, _railing, _resample, _sweep
from .lighting import banner, lamp

BED = -9                                                                # metres under the sea at which piers end


def coat(finish, usual):
    """Finish of one thing at the wear that its drawing asks for, shifted by as much as the definition departs from the usual wear."""
    return lambda wear: (finish.surface, finish.tint, min(1, max(0, wear + (finish.wear - usual.wear))))


# ---- piers ---------------------------------------------------------------------------------------------------------
# paint is the finish of their concrete or stone, steel of piles, wood of a trestle; each a function of the wear
def columns(k, top, sea, width, paint, steel, wood):
    _columns(k, top, sea, width, paint=paint)


def blade(k, top, sea, width, paint, steel, wood):
    """Wall across the stream with rounded noses, on a broad footing that the ice has scoured."""
    w, r, a = width * .30, .55, _lod(k, 9, 5, 3)
    ring = [(r * np.cos(q), w + r * np.sin(q)) for q in np.linspace(0, np.pi, a)] + [(r * np.cos(q), -w + r * np.sin(q)) for q in np.linspace(np.pi, 2 * np.pi, a)]
    at = lambda y, f: [(x * f, y, z * (1 + (f - 1) * .3)) for x, z in ring]
    levels = [(sea + BED, 1.9), (sea - .9, 1.9), (sea - .55, 1.0), (top, 1.0)]
    k.grid(np.array([at(y, f) for y, f in levels])[:, ::-1], *paint(.6), 40, close=True)
    k.box((0, top - .3, 0), (1.5, .6, width * .70), *paint(.5))


def hammerhead(k, top, sea, width, paint, steel, wood):
    """One round column whose head spreads under both beams."""
    half = width * .36; k.cylinder((0, sea + BED, 0), (0, top - .6, 0), .85, *paint(.6), _lod(k, 24, 12, 7))
    o = [(-.75, top - 1.7), (.75, top - 1.7), (half, top - .6), (half, top), (-half, top), (-half, top - .6)]
    with k.at(yaw=90):
        k.prism(o, -.6, .6, *paint(.5))


def piles(k, top, sea, width, paint, steel, wood):
    """Steel piles, the outer ones raked, under a concrete cross beam."""
    k.box((0, top - .45, 0), (1.3, .9, width * .74), *paint(.5)); w = width * .30
    for i, z in enumerate((-w, -w / 3, w / 3, w)):
        rake = .09 * (top - sea - BED) * np.sign(z) * (abs(z) > w / 2)
        for x in (-.34, .34) if k.detail < 2 else (0,):
            k.cylinder((x * 1.8, sea + BED, z + rake), (x, top - .4, z), _lod(k, .23, .23, .3), *steel(.7), _lod(k, 14, 7, 4))
    if k.detail < 2:                                                    # bracing above the tide
        for x in (-.37, .37):
            k.beam((x, sea + 1.1, -w - .2), (x, top - 1.0, w), .10, .16, *steel(.7)); k.beam((x, top - 1.0, -w), (x, sea + 1.1, w + .2), .10, .16, *steel(.7))


def vee(k, top, sea, width, paint, steel, wood):
    """Two slabs that lean apart along the bridge from one footing."""
    low = min(sea + 1.2, top - 1.5); reach = min(.55 * (top - low), 5.0); z = width * .33
    k.box((0, (low + sea + BED) / 2, 0), (2.2, low - sea - BED, 2 * z + .8), *paint(.6))
    for s in (-1, 1):
        o = [(s * .05, low - .05), (s * 1.0, low - .05), (s * (reach + .45), top), (s * (reach - .45), top)]; k.prism(o if s > 0 else o[::-1], -z, z, *paint(.5))


def stone(k, top, sea, width, paint, steel, wood):
    """Masonry pier that tapers upwards, with pointed cutwaters and a coping."""
    w = width * .36; ring = np.array([(1.0, w), (0, w + 1.1), (-1.0, w), (-1.0, -w), (0, -w - 1.1), (1.0, -w)]); at = lambda y, f: [(x * f, y, z + np.sign(z) * (f - 1) * .9) for x, z in ring]
    k.grid(np.array([at(y, f) for y, f in ((sea + BED, 1.55), (sea - .4, 1.4), (sea - .35, 1.25), (top - .45, 1.0))])[:, ::-1], *paint(.5), 20, close=True)
    k.box((0, top - .22, 0), (2.5, .46, 2 * w + 1.3), *paint(.35))


def trestle(k, top, sea, width, paint, steel, wood):
    """Timber bent: posts that spread downwards, caps and crossed braces."""
    w = width * .38; foot = sea + BED; lean = .12 * (top - foot); d = k.detail; posts = (-w, -w / 3, w / 3, w) if d < 2 else (-w, w)
    bents = (-.9, .9) if d < 2 else (0,); k.box((0, top - .17, 0), (2.5, .34, 2 * w + .6), *wood(.5))
    for x in bents:
        for z in posts:
            k.beam((x, foot, z + lean * z / w), (x, top - .3, z), _lod(k, .32, .32, .6), .32, *wood(.6))
        for y0, y1 in ((sea + .5, (sea + top) / 2), ((sea + top) / 2, top - .5)) if d < 2 and top - sea > 2.5 else ((sea + .5, top - .5),) if d < 2 else ():
            a, b = (w + lean * (top - y) / (top - foot) for y in (y0, y1))
            k.beam((x + .2, y0, -a), (x + .2, y1, b), .08, .24, *wood(.6)); k.beam((x - .2, y0, a), (x - .2, y1, -b), .08, .24, *wood(.6)); k.beam((x, y0, -a - .2), (x, y0, a + .2), .12, .26, *wood(.6))


PIERS = {"columns": columns, "blade": blade, "hammerhead": hammerhead, "piles": piles, "vee": vee, "stone": stone, "trestle": trestle}


# ---- beams ---------------------------------------------------------------------------------------------------------
# They hang under a slab of .3 m; `deep` is their depth at each station, `paint` and `steel` finishes by wear.
def _under(k, line, parts, finish):
    for z, b0, b1, y0, y1 in parts:
        one = np.ones(len(line)); col = lambda a, y: np.stack([a * one, y * one], -1)
        _sweep(k, line, np.stack([col(z - b0, y0), col(z + b0, y0), col(z + b1, y1), col(z - b1, y1)], 1), *finish)


def box(k, line, half, deep, paint, steel):
    """One hollow girder with sloping sides."""
    _under(k, line, [(0, half * .72, half * .50, -.28, -.28 - deep)], paint(.45))


def slab(k, line, half, deep, paint, steel):
    """Only a thicker deck."""
    _under(k, line, [(0, half * .88, half * .74, -.28, -.28 - deep * .45)], paint(.45))


def plate(k, line, half, deep, paint, steel):
    """Steel plate girders with flanges, stiffeners and cross frames."""
    at = (-.6, 0, .6) if half > 3.2 and k.detail < 2 else (-.6, .6)
    for z in at:
        q = z * half; _under(k, line, [(q, .05, .05, -.3, -.28 - deep)] if k.detail < 2 else [(q, .14, .14, -.3, -.28 - deep)], steel(.45))
        if k.detail < 2:
            _under(k, line, [(q, .24, .24, -.24 - deep, -.30 - deep)], steel(.5))
    if k.detail == 0:
        deepest = float(np.min(deep))
        for p, e in zip(_resample(line, 2.4), _across(_resample(line, 2.4))):
            for z in at:
                k.beam(p + e * z * half - (0, .3, 0), p + e * z * half - (0, .28 + deepest, 0), .34, .03, *steel(.45), up=e)
            k.beam(p - e * .6 * half - (0, .3 + deepest * .5, 0), p + e * .6 * half - (0, .3 + deepest * .5, 0), .10, .14, *steel(.5))


BEAMS = {"twin": None, "box": box, "slab": slab, "plate": plate}


def viaduct(k, line, half, n, rise, foot, paint):
    """Solid wall of masonry with a round arch in each of `n` spans, down to `foot` under the sea; it takes the place of beams, piers and end walls."""
    line = np.asarray(line, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); bay = s[-1] / n; wall = min(1.1, bay * .1); w = bay / 2 - wall; steps = _lod(k, 14, 8, 4)
    u = np.concatenate([[-bay / 2, -w - 2e-3], -w * np.cos(np.linspace(0, np.pi, steps + 1)), [w + 2e-3, bay / 2]]); at = np.concatenate([(i + .5) * bay + u for i in range(n)]); road = np.stack([np.interp(at, s, line[:, i]) for i in range(3)], 1)
    u = np.tile(u, n); inside = np.abs(u) <= w + 1e-6; crown = road[:, 1] - 1.1; spring = np.maximum(crown - min(rise, w), .4); low = np.where(inside, spring + (crown - spring) * np.sqrt(np.clip(1 - (u / w) ** 2, 0, 1)), foot) - road[:, 1]
    rows = _lod(k, 5, 3, 2); one = np.ones(len(road)); col = lambda a, y: np.stack([a * one, y * one], -1); side = [col(half * .93, -.28 + (low + .28) * f) for f in np.linspace(0, 1, rows)]
    _sweep(k, road, np.stack([*side, *[x * (-1, 1) for x in side[::-1]]], 1), *paint(.5))
    for e in (-1, 1) if k.detail < 2 else ():                           # string course under the kerb, and rings of cut stone round the arches
        _sweep(k, line, np.array([(-.14, -.22), (.14, -.22), (.14, -.5), (-.14, -.5)]) + (e * half * .95, 0), *paint(.3))
        for i in range(n):
            on = slice(i * (steps + 5) + 2, i * (steps + 5) + 3 + steps); ring = road[on].copy(); ring[:, 1] += low[on] + .16
            _sweep(k, ring, np.array([(-.07, .2), (.07, .2), (.07, -.2), (-.07, -.2)]) + (e * half * .945, 0), *paint(.25))


# ---- railings and roads --------------------------------------------------------------------------------------------
# A railing is drawn along its foot in its finish by wear; `size` is its height in times the usual one.
def steel_rail(k, line, size, steel, wood, paint):
    _railing(k, line, 1.15 * size, steel)


def parapet(k, line, size, steel, wood, paint):
    """Solid concrete wall with a steel rail on top."""
    height = .85 * size
    _sweep(k, line, [(-.17, height), (.17, height), (.20, -.02), (-.20, -.02)], *paint(.4))
    if k.detail < 2:
        up = np.asarray(line, float) + (0, height + .22, 0); k.pipe(up, .05, "metal", GALV, .35, _lod(k, 8, 4))
        for p in _resample(line, _lod(k, 2.5, 7.5)):
            k.beam(p + (0, height - .05, 0), p + (0, height + .22, 0), .05, .09, "metal", GALV, .4)


def timber_rail(k, line, size, steel, wood, paint):
    """Squared timber posts with three boards, for a narrow bridge."""
    height = 1.1 * size
    for y, h in ((height, .14), (height * .66, .12), (height * .33, .12)) if k.detail < 2 else ((height * .7, .6),):
        _sweep(k, line, [(-.03, y), (.03, y), (.03, y - h), (-.03, y - h)], *wood(.5))
    for p in _resample(line, _lod(k, 1.8, 5.4)) if k.detail < 2 else ():
        k.beam(p - (0, .1, 0), p + (0, height + .04, 0), .12, .12, *wood(.5))


def _posts(k, line, step, height, w, finish):
    for p in _resample(line, step):
        k.beam(p - (0, .1, 0), p + (0, height, 0), w, w, *finish)


def pickets(k, line, size, steel, wood, paint):
    """Close upright bars between two rails, as in a town."""
    h = 1.15 * size; d = k.detail; rail = lambda y, w, t: _sweep(k, line, [(-w, y), (w, y), (w, y - t), (-w, y - t)], *steel(.4)); rail(h, .05, .06)
    if d == 2:
        _sweep(k, line, [(-.02, h - .3), (.02, h - .3), (.02, .3), (-.02, .3)], *steel(.4)); return
    rail(.16, .03, .05); _posts(k, line, 2.0 if d == 0 else 6.0, h, .09, steel(.45))
    for p in _resample(line, _lod(k, .16, .8)):
        k.beam(p + (0, .12, 0), p + (0, h - .03, 0), _lod(k, .022, .07), .022, *steel(.4), caps=False)


def wires(k, line, size, steel, wood, paint):
    """Slim posts with a hand rail of wood and five wires."""
    h = 1.1 * size; _sweep(k, line, [(-.07, h), (.07, h), (.07, h - .05), (-.07, h - .05)], *wood(.35))
    if k.detail < 2:
        _posts(k, line, _lod(k, 1.8, 5.4), h - .04, .06, steel(.4))
        for i in range(1, 6) if k.detail == 0 else (3,):
            k.pipe(np.asarray(line, float) + (0, h * i / 6, 0), _lod(k, .009, .02), "metal", GALV, .2, 3, caps=False)


def panels(k, line, size, steel, wood, paint):
    """Painted plates between posts, closed like a screen against the wind."""
    h = 1.25 * size; _sweep(k, line, [(-.025, h - .08), (.025, h - .08), (.025, .12), (-.025, .12)], *steel(.35)); _sweep(k, line, [(-.06, h), (.06, h), (.06, h - .07), (-.06, h - .07)], "metal", GALV, .3)
    if k.detail < 2:
        _posts(k, line, _lod(k, 1.6, 4.8), h - .05, .08, ("metal", GALV, .35))


def barrier(k, line, size, steel, wood, paint):
    """Low crash barrier: a folded steel band on short posts."""
    h = .78 * size; band = [(-.03, h), (.05, h - .06), (-.01, h - .15), (.05, h - .25), (-.03, h - .31), (-.06, h - .31), (-.06, h)]
    _sweep(k, line, band if k.detail == 0 else [(-.05, h), (.05, h), (.05, h - .31), (-.05, h - .31)], *steel(.35))
    if k.detail < 2:
        _posts(k, line, _lod(k, 2.0, 6.0), h - .04, .11, ("metal", GALV, .45))


def stone_wall(k, line, size, steel, wood, paint):
    """Wall of masonry under a coping of cut stone."""
    h = .9 * size; _sweep(k, line, [(-.19, h - .12), (.19, h - .12), (.19, -.02), (-.19, -.02)], "masonry", (.86, .85, .83), .4); _sweep(k, line, [(-.25, h), (.25, h), (.25, h - .14), (-.25, h - .14)], *paint(.35))


RAILINGS = {"steel": steel_rail, "parapet": parapet, "timber": timber_rail, "pickets": pickets, "wires": wires, "panels": panels, "barrier": barrier, "stone": stone_wall}


def planks(k, line, half, tint, lines, middle, wood):
    """Cross planks, each a little different, with two runs of worn wheel boards."""
    line = np.asarray(line, float); surface, tint, worn = wood(.55)
    if k.detail:
        _sweep(k, line, [(-half, .09), (half, .09), (half, -.01), (-half, -.01)], surface, tint, worn); return
    fine = _resample(line, .22); side = _across(fine)
    for i, (p, e) in enumerate(zip((fine[1:] + fine[:-1]) / 2, side)):
        g = k.rand(f"pl{i}", .78, 1.08); k.beam(p - e * half + (0, .045, 0), p + e * (half + k.rand(f"pw{i}", -.03, .03)) + (0, .045 + k.rand(f"ph{i}", -.006, .006), 0), .205, .09, surface, tuple(c * g for c in tint), worn)
    for s in (-1, 1):
        _sweep(k, line, np.array([(-.28, .135), (.28, .135), (.28, .08), (-.28, .08)]) + (s * min(.85, half * .6), 0), surface, tuple(c * .78 for c in tint), min(1, worn + .1))


def asphalt(k, line, half, tint, lines, middle, wood):
    _carriageway(k, line, half, lines == "both", lines != "none", tint, middle)


def _paved(surface, usual, wear):
    def draw(k, line, half, tint, lines, middle, wood):
        own = usual if tint == TAR else tint; x = np.linspace(-half, half, _lod(k, 7, 3, 2)); _sweep(k, line, np.stack([x, .05 + .02 * (1 - (x / half) ** 2)], 1), surface, own, wear, False)
    return draw


# road: (drawing, its painted lines unless the definition says otherwise)
ROADS = {"two-lane": (asphalt, "both"), "one-lane": (asphalt, "edges"), "planks": (planks, "none"), "cobbles": (_paved("masonry", (.62, .62, .63), .45), "none"),
         "gravel": (_paved("asphalt", (.92, .86, .76), .8), "none"), "grating": (_paved("metal", (.50, .51, .52), .5), "none")}


def footway(k, line, side, half, width, finish):
    """Raised path along one kerb."""
    a, b = sorted((side * half, side * (half - width))); _sweep(k, line, [(a, .19), (b, .19), (b, .0), (a, .0)], *finish)


# ---- over the longest span -----------------------------------------------------------------------------------------
def _between(line, a, b, step):
    """The stretch of a line from share a to share b of its length."""
    line = np.asarray(line, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); at = np.linspace(a, b, step + 1) * s[-1]
    return np.stack([np.interp(at, s, line[:, i]) for i in range(3)], 1)


# They stand on the stretch from share a to share b of the line, `rise` metres high. `o` has the choices of the definition:
# hangers, lattice, pylon and lean; steel, cable and pylon are finishes.
HANGERS, LATTICES, PYLONS = ("upright", "crossed", "fan", "none"), ("warren", "pratt", "crossed", "k"), ("portal", "h-frame", "a-frame", "twin", "needle")


def _rope(k, a, b, r, cable):
    k.pipe([a, b], _lod(k, r, r * 1.3, r * 2), *cable, _lod(k, 7, 3, 3), caps=False)


def tied_arch(k, line, half, a, b, rise, o):
    """Two steel arches over one span with hangers, tied by a girder along each edge of the road. They lean towards each other by `o.lean` degrees."""
    steel = o.steel; length = np.linalg.norm(_between(line, a, b, 1)[1] - _between(line, a, b, 1)[0]); n = max(4, int(round(length / 4.5))); fine = n * _lod(k, 3, 2, 1); r = .20 + length * .0035
    road = _between(line, a, b, fine); t = np.linspace(0, 1, fine + 1); up = rise * 4 * t * (1 - t); crown = []; lean = min(np.tan(np.radians(o.lean)), (half - .2) / rise); side = _across(road)
    for s in (-1, 1):
        edge = _offset(road, s * (half + r + .05)); rib = edge + np.stack([0 * t, up + .1, 0 * t], 1) - side * (s * lean * up)[:, None]; crown.append(rib)
        k.pipe(rib, r, *steel, _lod(k, 14, 8, 4)); _sweep(k, edge, [(-.24, .28), (.24, .28), (.24, -.62), (-.24, -.62)], *steel)
        for q in rib[[0, -1]]:
            k.box(q - (0, .2, 0), (1.5, 1.0, 2 * r + .25), *steel)
        for i in range(1, n) if k.detail < 2 and o.hangers != "none" else ():
            j = i * fine // n
            feet = {"upright": (j,), "fan": (int(round(fine / 2 + (j - fine / 2) * .7)),)}.get(o.hangers, tuple(q for q in (j - 2 * fine // n, j + 2 * fine // n) if 0 < q < fine))
            for q in feet:
                k.pipe([edge[q] + (0, .2, 0), rib[j] - (0, r * .6, 0)], _lod(k, .045, .06), *o.cable, _lod(k, 7, 3))
                if k.detail == 0:
                    k.cylinder(edge[q] + (0, .25, 0), edge[q] + (0, .62, 0), .075, *steel, 8)
    for i in range(1, n):                                               # ties between the arches, high enough for lorries
        j = i * fine // n
        if up[j] > 5.6 and (k.detail < 2 or i % 2):
            k.pipe([crown[0][j], crown[1][j]], r * .5, *steel, _lod(k, 10, 5, 3))


def truss(k, line, half, a, b, rise, o):
    """Truss of steel bars along both edges of one span; closed by portals where it is high enough to drive under."""
    steel = o.steel; length = np.linalg.norm(_between(line, a, b, 1)[1] - _between(line, a, b, 1)[0]); n = max(4, 2 * int(round(length / (2 * max(rise, 2.0))))); low = _between(line, a, b, n)
    bar = lambda p, q, w, h: k.beam(p, q, w, h, *steel); tops = []; warren = o.lattice == "warren"
    for s in (-1, 1):
        bottom = _offset(low, s * (half + .22)); mid = ((bottom[1:] + bottom[:-1]) / 2 if warren else bottom[1:-1]) + (0, rise, 0); tops.append(mid)
        for p, q in zip(bottom, bottom[1:]):
            bar(p - (0, .15, 0), q - (0, .15, 0), .30, .42)
        for p, q in zip(mid, mid[1:]):
            bar(p, q, .28, .32)
        for p, q, m in zip(bottom, bottom[1:], mid) if warren else ():
            bar(p, m, .20, .22); bar(m, q, .20, .22)
        if not warren:
            bar(bottom[0], mid[0], .26, .30); bar(bottom[-1], mid[-1], .26, .30)
            for p, m in zip(bottom[1:-1], mid):
                bar(p, m, .20, .22)
            for i in range(1, n - 1):                                   # panel between two uprights
                p, q, u, v = bottom[i], bottom[i + 1], mid[i - 1], mid[i]
                if o.lattice == "crossed":
                    bar(p, v, .13, .16); bar(u + (0, 0, .02), q + (0, 0, .02), .13, .16)
                elif o.lattice == "k":
                    c = (q + v) / 2 if i < n / 2 else (p + u) / 2; e, g = (p, u) if i < n / 2 else (q, v); bar(e, c, .15, .18); bar(g, c, .15, .18)
                else:
                    bar(*((u, q) if i < n / 2 else (p, v)), .15, .18)
        for p, lift in [(p, .05) for p in bottom] + [(m, -.05) for m in mid] if k.detail == 0 else ():     # gusset plates with their bolts
            k.box(p + (0, lift, s * .15), (.85, .6, .03), steel.surface, tuple(c * .92 for c in steel.tint), steel.wear)
            for u in (-.28, 0, .28):
                for v in (-.18, .18):
                    k.cylinder(p + (u, lift + v, s * .165), p + (u, lift + v, s * .195), .028, *steel, 6)
    for i, (p, q) in enumerate(zip(*tops)) if rise > 5.6 else ():
        bar(p, q, .20, .26)
        if i and k.detail < 2:
            bar(tops[0][i - 1], q, .12, .12)


def _pylon(k, at, side, half, rise, o, tops):
    """One pylon that stands in the sea at a point of the road; returns where the cables of each side meet it, from the top down."""
    kind, paint = o.pylon, o.tower; y, H = at[1], rise; w = half + .75; yaw = np.degrees(np.arctan2(side[0], side[2])); thick = .9 + H * .025; found = {}
    with k.at((at[0], 0, at[2]), yaw=yaw):
        k.box((0, BED / 2, 0), (thick * 2.6, -BED + 1.2, 2 * w + 3), *paint(.6)); foot = .5
        def leg(z0, y0, z1, y1, f0=1.0, f1=.72):
            q = lambda y, z, f: [(x * thick * f / 2, y, z + e * thick * f * .42) for x, e in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
            k.grid(np.array([q(y0, z0, f0), q(y1, z1, f1)])[:, ::-1], *paint(.4), 30, close=True); k.poly(q(y1, z1, f1)[::-1], *paint(.4))
        beam = lambda h, z: k.box((0, h, 0), (thick * .7, thick * .8, 2 * z), *paint(.4)); top = y + H; under = y - 1.6
        if kind == "a-frame":                                          # legs that meet over the road, then one mast
            join = y + H * .62; leg(-w - .6, foot, -w, y); leg(w + .6, foot, w, y); leg(-w, y, 0, join); leg(w, y, 0, join); leg(0, join - thick, 0, top, .9, .6); beam(under, w)
            head = {s: lambda f: (0, join + .5 + (top - join - 1) * f, 0) for s in (-1, 1)}
        elif kind == "needle":                                         # one mast that leans out beside the road
            leg(-w, foot, -w - H * .10, top, 1.5, .5); beam(under, w); head = {s: lambda f: (0, y + H * (.45 + .5 * f), -w - H * .10 * (y + H * (.45 + .5 * f)) / top) for s in (-1, 1)}
        else:
            lean = {"portal": 0, "h-frame": .06, "twin": -.07}[kind]; z = lambda h: w - lean * H * (h - foot) / (top - foot) * (1 if kind != "twin" else 1)
            for s in (-1, 1):
                leg(s * z(foot), foot, s * z(top), top)
            beam(under, w)
            for h in {"portal": (top - thick * .6,), "h-frame": (y + max(6.2, H * .62),), "twin": ()}[kind]:
                beam(h, z(h))
            if k.detail < 2:
                for s in (-1, 1):
                    k.box((0, top + .1, s * z(top)), (thick * .9, .2, thick * .8), *paint(.3))
            head = {s: (lambda s: lambda f: (0, y + H * (.55 + .42 * f), s * z(y + H * (.55 + .42 * f))))(s) for s in (-1, 1)}
        for s in (-1, 1):
            found[s] = [np.array((k.m @ np.array([*head[s](f), 1.0]))[:3]) for f in tops]
    inverse = np.linalg.inv(k.m); return {s: [(inverse @ np.array([*p, 1.0]))[:3] for p in v] for s, v in found.items()}


def cable_stayed(k, line, half, a, b, rise, o):
    """Pylons at both ends of a span, with straight cables down to the edges of the road on both sides of each."""
    line = np.asarray(line, float); total = np.sum(np.linalg.norm(np.diff(line, axis=0), axis=1)); main = (b - a) / 2; n = max(3, int(round(main * total / _lod(k, 7.5, 7.5, 15)))); harp = o.hangers == "upright"
    for at, out in ((a, a), (b, 1 - b)):
        mid = _between(line, max(0, at - 1e-3), min(1, at + 1e-3), 2); top = _pylon(k, mid[1], _across(mid)[1], half, rise, o, [((i + 1) / n if harp else .55 + .45 * (i + 1) / n) for i in range(n)])
        for s in (-1, 1):
            for way, reach in ((-1, min(main, out) if at == a else main), (1, main if at == a else min(main, out))):
                for i in range(n) if reach > .01 else ():
                    q = at + way * reach * (i + 1) / n * .97; e = _between(line, max(0, q - 1e-3), min(1, q + 1e-3), 2); foot = e[1] + _across(e)[1] * s * (half + .05)
                    _rope(k, top[s][i], foot + (0, .1, 0), .07, o.cable)
                    if k.detail == 0:
                        v = (top[s][i] - foot) / np.linalg.norm(top[s][i] - foot); k.cylinder(foot - v * .3, foot + v * 1.3, .13, *o.steel, 8)
    for s in (-1, 1):
        _sweep(k, _offset(line, s * (half + .05)), [(-.12, .12), (.12, .12), (.12, -.45), (-.12, -.45)], *o.steel)


def suspension(k, line, half, a, b, rise, o):
    """Towers at both ends of a span, two cables that hang between them and run on to the ends of the bridge, and the road on hangers."""
    line = np.asarray(line, float); total = np.sum(np.linalg.norm(np.diff(line, axis=0), axis=1)); tops = []
    for at in (a, b):
        mid = _between(line, max(0, at - 1e-3), min(1, at + 1e-3), 2); tops.append(_pylon(k, mid[1], _across(mid)[1], half, rise, o, [1.0]))
    n = max(4, int(round((b - a) * total / _lod(k, 4, 4, 12)))); road = _between(line, a, b, n); t = np.linspace(0, 1, n + 1); r = .10 + total * .0004
    for s in (-1, 1):
        edge = _offset(road, s * (half + .1)); p, q = tops[0][s][0], tops[1][s][0]; lowest = edge[n // 2, 1] + 1.5; straight = p + (q - p) * t[:, None]; sag = straight[n // 2, 1] - lowest
        cable = straight.copy(); cable[:, 1] -= sag * 4 * t * (1 - t); near = 4 * t * (1 - t); cable[:, [0, 2]] += (edge - straight)[:, [0, 2]] * near[:, None]
        k.pipe(cable, r, *o.cable, _lod(k, 10, 5, 3))
        for top, end, inner in ((p, line[0], a), (q, line[-1], 1 - b)):
            if inner > .01:
                v = _across(line)[0 if end is line[0] else -1]; k.pipe([top, end + v * s * (half + .1) + (0, .1, 0)], r, *o.cable, _lod(k, 10, 5, 3))
        for c, e in zip(cable[1:-1], edge[1:-1]) if k.detail < 2 and o.hangers != "none" else ():
            k.pipe([c, e + (0, .1, 0)], _lod(k, .03, .05), *o.cable, _lod(k, 6, 3), caps=False)
            if k.detail == 0:
                k.box(c, (.28, 2 * r + .1, 2 * r + .1), *o.steel)
        _sweep(k, _offset(line, s * (half + .1)), [(-.14, .15), (.14, .15), (.14, -.6), (-.14, -.6)], *o.steel)


def deck_arch(k, line, half, a, b, rise, o):
    """Arched ribs under one span that carry the road on slender columns; they spring from the piers `rise` metres below the road."""
    length = np.linalg.norm(_between(line, a, b, 1)[1] - _between(line, a, b, 1)[0]); n = 2 * max(3, int(round(length / 9))); fine = n * _lod(k, 3, 2, 1); road = _between(line, a, b, fine); t = np.linspace(0, 1, fine + 1)
    drop = 1.0 + (rise - 1.0) * (2 * t - 1) ** 2; deep = .55 + length * .006; one = np.ones(fine + 1); col = lambda u, y: np.stack([u * one, y * one], -1); paint = o.tower
    for s in (-.55, .55):
        z = s * half; w = .35 + half * .06; lower = drop + deep * (1 + .5 * (2 * t - 1) ** 2); _sweep(k, road, np.stack([col(z - w, -drop), col(z + w, -drop), col(z + w, -lower), col(z - w, -lower)], 1), *paint(.45))
        rib = _offset(road, z)
        for i in range(1, n) if k.detail < 2 else range(2, n - 1, 2):
            j = i * fine // n
            if drop[j] > 1.5:
                k.beam(rib[j] - (0, drop[j] + .1, 0), rib[j] - (0, .3, 0), .38, .38, *paint(.5))
    for i in range(1, n) if k.detail < 2 else ():
        j = i * fine // n; e = _across(road)[j] * half * .55; p = road[j] - (0, drop[j] + deep * .5, 0); k.beam(p - e, p + e, .3, .4, *paint(.5))


OVER = {"tied-arch": tied_arch, "truss": truss, "cable-stayed": cable_stayed, "suspension": suspension, "deck-arch": deck_arch}


# ---- fittings ------------------------------------------------------------------------------------------------------
def _row(line, half, side, spacing):
    """Places `spacing` apart on the kerbs, and the yaw with which +X looks over the road: on one side, or in turn on both for side 0."""
    at = _resample(line, spacing); at = (at[1:] + at[:-1]) / 2
    for i, p in enumerate(at):
        s = side or (-1) ** i; e = _across(line)[np.argmin(np.linalg.norm(line - p, axis=1))]
        yield i, p + e * s * (half - .2) + (0, .2, 0), np.degrees(np.arctan2(-e[2] * -s, -e[0] * s))


def lamps(k, line, half, key, side=0, spacing=22.0, height=6.0, style="street", paint=None):
    """Row of lamps on the kerbs that reach over the road."""
    for i, p, yaw in _row(line, half, side, spacing):
        with k.at(p, yaw=yaw):
            lamp(k, style, height, f"{key}{i}", paint)


def banners(k, line, half, key, side, spacing, height, colours, kind):
    """Row of flags or banners on the kerbs, clear of the road."""
    for i, p, yaw in _row(line, half, side, spacing):
        with k.at(p, yaw=yaw + 180):
            banner(k, height, colours, kind, f"{key}{i}")


def lookout(k, at, outwards, width, depth, finish, steel, wood):
    """Balcony beside the road, with a bench. Its floor is level with the kerb."""
    with k.at(at + (0, .2, 0), yaw=np.degrees(np.arctan2(outwards[0], outwards[2]))):
        k.box((0, -.14, depth / 2), (width, .28, depth), *finish); w, e = width / 2 - .08, depth - .08
        for x in (-w * .7, w * .7):
            k.beam((x, -.2, depth * .9), (x, -1.1, 0), .16, .2, *steel(.4))
        rail = [(-w, 0, .1), (-w, 0, e), (w, 0, e), (w, 0, .1)]
        for y in (1.15, .6) if k.detail < 2 else (1.0,):
            k.pipe([np.add(p, (0, y, 0)) for p in rail], _lod(k, .04, .05, .09), *steel(.4), _lod(k, 8, 4, 3))
        for p in rail if k.detail < 2 else ():
            k.beam(p, np.add(p, (0, 1.15, 0)), .07, .07, *steel(.45))
        k.box((0, .45, depth * .55), (width * .6, .07, .42), *wood(.4))
        for x in (-width * .22, width * .22) if k.detail < 2 else ():
            k.box((x, .21, depth * .55), (.08, .42, .36), *steel(.4))


def channel_light(k, paint, key):
    """Lantern under the edge of the deck that shows ships the opening; drawn with the deck edge at the origin, +Z outwards."""
    if k.detail == 2:
        return
    k.box((0, -.15, .10), (.10, .5, .20), "metal", GALV, .4); k.cylinder((0, -.62, .22), (0, -.30, .22), .11, "glass", paint, .9, _lod(k, 14, 6)); k.cylinder((0, -.30, .22), (0, -.24, .22), .14, "metal", GALV, .4, _lod(k, 14, 6))


def service_pipe(k, line, side, drop=.95, radius=.14, paint=(.62, .64, .65)):
    """Insulated main on brackets under the edge of the deck."""
    low = np.asarray(line, float) + _across(line) * side; low[:, 1] -= drop; k.pipe(low, radius, "metal", paint, .4, _lod(k, 12, 6, 3))
    for p in _resample(low, _lod(k, 3.0, 9.0)) if k.detail < 2 else ():
        k.box(p + (0, .30, 0), (.07, .70, .07), "metal", GALV, .5); k.box(p, (.06, 2 * radius + .05, 2 * radius + .05), "metal", GALV, .5)
