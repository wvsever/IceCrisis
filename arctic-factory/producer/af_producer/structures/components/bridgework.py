"""What bridges are put together from: piers, railings, road surfaces, and the steel over the longest span.

Piers draw in the frame of the road at their station: Y = 0 is the road, `top` the soffit of the beams, `sea` the level of
the water; X runs along the bridge. Railings and roads follow a line of points, as in roads.py.
"""
import numpy as np
from ..harbour import GALV, _lod, _street_lamp
from ..roads import CONCRETE, RAIL, _across, _carriageway, _columns, _offset, _railing, _resample, _sweep

BED = -9                                                                # metres under the sea at which piers end


# ---- piers ---------------------------------------------------------------------------------------------------------
def blade(k, top, sea, width, tint=CONCRETE):
    """Wall across the stream with rounded noses, on a broad footing that the ice has scoured."""
    w, r, a = width * .30, .55, _lod(k, 9, 5, 3)
    ring = [(r * np.cos(q), w + r * np.sin(q)) for q in np.linspace(0, np.pi, a)] + [(r * np.cos(q), -w + r * np.sin(q)) for q in np.linspace(np.pi, 2 * np.pi, a)]
    at = lambda y, f: [(x * f, y, z * (1 + (f - 1) * .3)) for x, z in ring]
    levels = [(sea + BED, 1.9), (sea - .9, 1.9), (sea - .55, 1.0), (top, 1.0)]
    k.grid(np.array([at(y, f) for y, f in levels])[:, ::-1], "concrete", tint, .6, 40, close=True)
    k.box((0, top - .3, 0), (1.5, .6, width * .70), "concrete", tint, .5)


def hammerhead(k, top, sea, width, tint=CONCRETE):
    """One round column whose head spreads under both beams."""
    half = width * .36; k.cylinder((0, sea + BED, 0), (0, top - .6, 0), .85, "concrete", tint, .6, _lod(k, 24, 12, 7))
    o = [(-.75, top - 1.7), (.75, top - 1.7), (half, top - .6), (half, top), (-half, top), (-half, top - .6)]
    with k.at(yaw=90):
        k.prism(o, -.6, .6, "concrete", tint, .5)


def piles(k, top, sea, width, tint=CONCRETE):
    """Steel piles, the outer ones raked, under a concrete cross beam."""
    k.box((0, top - .45, 0), (1.3, .9, width * .74), "concrete", tint, .5); w = width * .30; steel = (.30, .24, .20)
    for i, z in enumerate((-w, -w / 3, w / 3, w)):
        rake = .09 * (top - sea - BED) * np.sign(z) * (abs(z) > w / 2)
        for x in (-.34, .34) if k.detail < 2 else (0,):
            k.cylinder((x * 1.8, sea + BED, z + rake), (x, top - .4, z), _lod(k, .23, .23, .3), "painted-steel", steel, .7, _lod(k, 14, 7, 4))
    if k.detail < 2:                                                    # bracing above the tide
        for x in (-.37, .37):
            k.beam((x, sea + 1.1, -w - .2), (x, top - 1.0, w), .10, .16, "painted-steel", steel, .7); k.beam((x, top - 1.0, -w), (x, sea + 1.1, w + .2), .10, .16, "painted-steel", steel, .7)


PIERS = {"columns": _columns, "blade": blade, "hammerhead": hammerhead, "piles": piles}


# ---- railings and roads --------------------------------------------------------------------------------------------
def parapet(k, line, height=.85):
    """Solid concrete wall with a steel rail on top."""
    _sweep(k, line, [(-.17, height), (.17, height), (.20, -.02), (-.20, -.02)], "concrete", CONCRETE, .4)
    if k.detail < 2:
        up = np.asarray(line, float) + (0, height + .22, 0); k.pipe(up, .05, "metal", GALV, .35, _lod(k, 8, 4))
        for p in _resample(line, _lod(k, 2.5, 7.5)):
            k.beam(p + (0, height - .05, 0), p + (0, height + .22, 0), .05, .09, "metal", GALV, .4)


def timber_rail(k, line, height=1.1):
    """Squared timber posts with three boards, for a narrow bridge."""
    tint = (.60, .54, .46)
    for y, h in ((height, .14), (height * .66, .12), (height * .33, .12)) if k.detail < 2 else ((height * .7, .6),):
        _sweep(k, line, [(-.03, y), (.03, y), (.03, y - h), (-.03, y - h)], "timber", tint, .5)
    for p in _resample(line, _lod(k, 1.8, 5.4)) if k.detail < 2 else ():
        k.beam(p - (0, .1, 0), p + (0, height + .04, 0), .12, .12, "timber", tint, .5)


RAILINGS = {"steel": _railing, "parapet": parapet, "timber": timber_rail}


def planks(k, line, half):
    """Cross planks, each a little different, with two runs of worn wheel boards."""
    line = np.asarray(line, float); tint = (.66, .61, .54)
    if k.detail:
        _sweep(k, line, [(-half, .09), (half, .09), (half, -.01), (-half, -.01)], "timber", tint, .55); return
    fine = _resample(line, .22); side = _across(fine)
    for i, (p, e) in enumerate(zip((fine[1:] + fine[:-1]) / 2, side)):
        g = k.rand(f"pl{i}", .78, 1.08); k.beam(p - e * half + (0, .045, 0), p + e * (half + k.rand(f"pw{i}", -.03, .03)) + (0, .045 + k.rand(f"ph{i}", -.006, .006), 0), .205, .09, "timber", tuple(c * g for c in tint), .55)
    for s in (-1, 1):
        _sweep(k, line, np.array([(-.28, .135), (.28, .135), (.28, .08), (-.28, .08)]) + (s * min(.85, half * .6), 0), "timber", (.52, .47, .41), .65)


def one_lane(k, line, half):
    """Asphalt without the yellow line."""
    _carriageway(k, line, half, False)


ROADS = {"two-lane": _carriageway, "one-lane": one_lane, "planks": planks}


# ---- over the longest span -----------------------------------------------------------------------------------------
def _between(line, a, b, step):
    """The stretch of a line from share a to share b of its length."""
    line = np.asarray(line, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]); at = np.linspace(a, b, step + 1) * s[-1]
    return np.stack([np.interp(at, s, line[:, i]) for i in range(3)], 1)


def tied_arch(k, line, half, a, b, rise, paint):
    """Two steel arches over one span with hangers, tied by a girder along each edge of the road."""
    length = np.linalg.norm(_between(line, a, b, 1)[1] - _between(line, a, b, 1)[0]); n = max(4, int(round(length / 4.5))); fine = n * _lod(k, 3, 2, 1); r = .20 + length * .0035
    steel = "painted-steel"; road = _between(line, a, b, fine); t = np.linspace(0, 1, fine + 1); up = rise * 4 * t * (1 - t); crown = []
    for s in (-1, 1):
        edge = _offset(road, s * (half + r + .05)); rib = edge + np.stack([0 * t, up + .1, 0 * t], 1); crown.append(rib)
        k.pipe(rib, r, steel, paint, .35, _lod(k, 14, 8, 4)); _sweep(k, edge, [(-.24, .28), (.24, .28), (.24, -.62), (-.24, -.62)], steel, paint, .4)
        for q in rib[[0, -1]]:
            k.box(q - (0, .2, 0), (1.5, 1.0, 2 * r + .25), steel, paint, .45)
        for i in range(1, n) if k.detail < 2 else ():
            j = i * fine // n; k.pipe([edge[j] + (0, .2, 0), rib[j] - (0, r * .6, 0)], _lod(k, .045, .06), "metal", (.58, .60, .61), .35, _lod(k, 7, 3))
            if k.detail == 0:
                k.cylinder(edge[j] + (0, .25, 0), edge[j] + (0, .62, 0), .075, steel, paint, .4, 8)
    for i in range(1, n):                                               # ties between the arches, high enough for lorries
        j = i * fine // n
        if up[j] > 5.6 and (k.detail < 2 or i % 2):
            k.pipe([crown[0][j], crown[1][j]], r * .5, steel, paint, .4, _lod(k, 10, 5, 3))


def truss(k, line, half, a, b, rise, paint):
    """Warren truss of steel bars along both edges of one span; closed by portals where it is high enough to drive under."""
    length = np.linalg.norm(_between(line, a, b, 1)[1] - _between(line, a, b, 1)[0]); n = max(4, 2 * int(round(length / (2 * max(rise, 2.0))))); low = _between(line, a, b, n); steel = "painted-steel"
    bar = lambda p, q, w, h: k.beam(p, q, w, h, steel, paint, .45); tops = []
    for s in (-1, 1):
        bottom = _offset(low, s * (half + .22)); mid = (bottom[1:] + bottom[:-1]) / 2 + (0, rise, 0); tops.append(mid)
        for p, q in zip(bottom, bottom[1:]):
            bar(p - (0, .15, 0), q - (0, .15, 0), .30, .42)
        for p, q in zip(mid, mid[1:]):
            bar(p, q, .28, .32)
        for p, q, m in zip(bottom, bottom[1:], mid):
            bar(p, m, .20, .22); bar(m, q, .20, .22)
        for p, lift in [(p, .05) for p in bottom] + [(m, -.05) for m in mid] if k.detail == 0 else ():     # gusset plates with their bolts
            k.box(p + (0, lift, s * .15), (.85, .6, .03), steel, tuple(c * .92 for c in paint), .5)
            for u in (-.28, 0, .28):
                for v in (-.18, .18):
                    k.cylinder(p + (u, lift + v, s * .165), p + (u, lift + v, s * .195), .028, steel, paint, .6, 6)
    for i, (p, q) in enumerate(zip(*tops)) if rise > 5.6 else ():
        bar(p, q, .20, .26)
        if i and k.detail < 2:
            bar(tops[0][i - 1], q, .12, .12)


OVER = {"tied-arch": tied_arch, "truss": truss}


# ---- fittings ------------------------------------------------------------------------------------------------------
def lamps(k, line, half, key, side=0, spacing=22.0, height=6.0):
    """Row of lamps on the kerbs that reach over the road: on one side, or in turn on both for side 0."""
    at = _resample(line, spacing); at = (at[1:] + at[:-1]) / 2
    for i, p in enumerate(at):
        s = side or (-1) ** i; e = _across(line)[np.argmin(np.linalg.norm(line - p, axis=1))]
        with k.at(p + e * s * (half - .2) + (0, .2, 0), yaw=np.degrees(np.arctan2(-e[2] * -s, -e[0] * s))):
            _street_lamp(k, 0, 0, 0, 0, height, f"{key}{i}")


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
