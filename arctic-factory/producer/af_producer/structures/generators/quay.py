"""Concrete and sheet-pile quays: one generator for a solid quay of any size, with what hangs and stands on it.

The body (walls, deck, kerbs, and the snow as people and ploughs have left it) follows from parameters. Fittings are a list
of components, drawn by components/quayside.py. Z runs along the quay, its sea end at -Z; X across, "port" is -X and
"starboard" +X; Y = 0 is the sea. The definitions are in arctic-factory/definitions/structures/industrial.

Every position is in the frame of the quay. What hangs on a wall has the host port, starboard or sea, and of its position only
the place along that wall: z, or x at the sea end. The others stand on the deck at x and z, with y above it.
"""
from types import SimpleNamespace
import numpy as np
from ...fields import fbm, smoothstep
from ..components import quayside as fit
from ..design import Choice, Colour, Finish, Flag, Group, List, Number, Point, Text, Whole, component_type, generator
from ..harbour import (BED, QUAY, ROPE, _bump, _cleared, _clods, _collar, _cope, _lines, _lod, _lying, _puddle, _quay_kerb, _rod_plate, _settled,
                      _sheet, _snowfield, _stain_lines, _stained)
from ..surfaces import INDEX

SIDES = {"port": -1, "starboard": 1}
WALL = {"drain": fit.drain, "ladder": fit.wall_ladder, "panel-fender": fit.panel_fender, "tyre-fender": fit.tyre_fender}     # in the order of drawing
WALLS, PILES = Finish("concrete", (.72, .71, .68), .4), Finish("painted-steel", (.30, .225, .18), .7)
PILE = 1.25                                                             # width of one pair of sheet piles
ROOM = {"drain": .2, "ladder": .5, "panel-fender": .85, "tyre-fender": .66, "roller-fender": 1.15}     # half the wall that each needs
CLEAR = {"crane": 1.15, "cabinet": .55, "service-post": .75, "street-lamp": .45, "wheel-bin": .45, "life-ring": .4}              # snow dug away round them


def _wave(u, half):
    """Depth of the sheet piles behind the face at u."""
    return np.interp(np.mod(u + half, PILE), np.array([0, .34, .50, .84, 1.0]) * PILE, (0, 0, -.36, -.36, 0), period=PILE) - .14


def _piles(k, half, foot, head, niche, steel):
    """Steel sheet piles along a wall that faces +Z, with openings for the ladders."""
    n = int(np.ceil(2 * half / PILE)); corners = (-half + PILE * (np.arange(n)[:, None] + [0, .34, .50, .84])).ravel(); edges = [q + e for q in niche for e in (-.46, .46)]
    us = np.unique(np.round(np.concatenate([corners[corners < half], [half], edges]), 4)); ys = np.array([foot, *_lod(k, (-1.5, -.6, -.2, .1, .4, .7), (-.3, .5)), head])
    pts = np.stack(np.broadcast_arrays(us, ys[:, None], _wave(us, half)), -1); cuts = [-np.inf, *sorted(niche), np.inf]
    for a, b in zip(cuts, cuts[1:]):
        on = (us > a) & (us < b)
        if on.sum() > 1:
            k.grid(pts[:, on], *steel, 25)
    if k.detail == 0:
        ends = [-half, *(q + e for q in sorted(niche) for e in (-.46, .46)), half]
        for a, b in zip(ends[::2], ends[1::2]):                        # waling
            k.box(((a + b) / 2, head - .34, -.125), (b - a, .22, .06), steel.surface, tuple(v * .8 for v in steel.tint), min(1, steel.wear + .1), cell=1.6)


def _wall(k, s, X, Z, Y, bed, face, finish, joints, hung):
    """One long side with what hangs on it."""
    at = {t: [(c, -s * c.along) for c in hung if c.type == t] for t in WALL}; niche = [u for _, u in at["ladder"]]; drains = [(u, fit.below(Y, .88), 1.0) for _, u in at["drain"]]
    taken = [-s * u for t in ("ladder", "panel-fender", "drain") for _, u in at[t]]
    rods = [-Z + 1.4 + 1.7 * i for i in range(int(round((2 * Z - 2.8) / 1.7)) + 1)]; plates = [-s * z for z in rods if z < Z - .5 and min((abs(z - q) for q in taken), default=9) > .75]
    with k.at((s * X, 0, 0), yaw=90 * s):
        if face == "sheet-pile":
            _piles(k, Z, bed, fit.below(Y, .48), niche, finish); base = lambda u: _wave(u, Z); plates = []
        else:
            sites = drains + [(u, fit.below(Y, .98), .55) for u in plates]
            lines = [q + e for q in niche for e in (-fit.LADDER, fit.LADDER)] + [j + e for j in joints for e in (-.05, -.018, .018, .05)] + (_stain_lines(sites) if k.detail == 0 else [])
            us = _lines(-Z, Z, _lod(k, .45, 1.5), lines)
            vs = np.unique(np.round([bed, -1.9, -.7, -.3, 0, .3, .6, fit.below(Y, .98), fit.below(Y, .88), fit.below(Y, .65), fit.below(Y, .48)] if k.detail == 0 else [bed, -1.9, .2, fit.below(Y, .48)], 9))
            gap = lambda q: np.min([np.abs(q - j) for j in joints], axis=0) if joints else 9 + 0 * q; stained = _stained(sites, finish.tint, 40 + s, 99, fit.below(Y, .5)); base = None
        with k.at((0, 0, -.08 if base is None else 0)):
            if base is None:
                open_ = lambda q, v: ~((np.min([np.abs(q - n) for n in niche], axis=0) < fit.LADDER) & (v > -1.9)) if niche else np.ones(q.shape, bool)
                _sheet(k, (0, 0, 0), (1, 0, 0), (0, 1, 0), us, vs, finish.surface, lambda q, v: stained(q, v) * (1 - .5 * (gap(q) < .03))[..., None], finish.wear, lambda q, v: -.05 * (gap(q) < .03), None, open_)
            _collar(k, Z, f"jc{s}", base, [(n, .47) for n in niche])
            for q in plates if k.detail == 0 else ():
                _rod_plate(k, q, fit.below(Y, .98))
            for c, u in at["drain"]:
                fit.drain(k, u, Y, c.key)
        _cope(k, list(zip([-Z] + [n + .345 for n in sorted(niche)], [n - .345 for n in sorted(niche)] + [Z])), Y, .5, .42 if base is None else .55, f"jc{s}")
        for t in ("ladder", "panel-fender", "tyre-fender"):
            for c, u in at[t]:
                WALL[t](k, u, Y, c.key, **c.settings)


def _end(k, s, X, Z, Y, bed, face, finish, hung):
    with k.at((0, 0, s * Z), yaw=0 if s > 0 else 180):
        if face == "sheet-pile":
            _piles(k, X, bed, fit.below(Y, .48), [], finish); base = lambda u: _wave(u, X)
        else:
            us = _lines(-X, X, _lod(k, .45, 1.5)); vs = np.array([bed, -1.0, -.3, .3, fit.below(Y, 1.0), fit.below(Y, .48)] if k.detail == 0 else [bed, .3, fit.below(Y, .48)]); base = None
            _sheet(k, (0, 0, -.02), (1, 0, 0), (0, 1, 0), us, vs, finish.surface, _stained([], finish.tint, 50 + s, 99, fit.below(Y, .5)), finish.wear)
        _cope(k, ((-X, X),), Y, .5, .42 if base is None else .55, f"je{s}")
        with k.at((0, 0, -.02 if base is None else 0)):
            _collar(k, X, f"je{s}", base)
        for c in hung:
            fit.roller_fender(k, -c.along if s < 0 else c.along, Y, c.key, **c.settings)


def _depth(Y, X, Z, snow, heaps, digs):
    """Depth of the snow on the deck: a ploughed lane from the shore, wheel tracks, and banks along both kerbs."""
    lane = np.array(snow["lane"] or [(-Z, 0), (Z, 0)], float); fall = snow["depth"]

    def depth(x, z):
        n = lambda sx, sz, i: fbm(x / sx, z / sz, 700 + i, 4); q = x - np.interp(z, lane[:, 0], lane[:, 1]) - .22 * n(5, 4, 1); side = np.abs(q)
        way = smoothstep(1.85, 1.45, side) * smoothstep(-Z + .8, -Z + 2.4, z + .8 * n(2, 9, 2)); near = np.abs(x)
        h = .07 * fall + .075 * n(1.3, 1.9, 3) + .03 * n(.4, .5, 4) - .100 * way
        h = h + .30 * fall * _bump(near, X - .95, .55) * (1 + 1.1 * n(1.7, 1.6, 5)) * (1 - way) + .10 * _bump(side, 1.95, .22) * (1 + 1.2 * n(.8, .9, 6)) * smoothstep(-Z + 2, -Z + 3, z)
        for c, w in ((-.80, .19), (.80, .19), (-.42, .13), (1.12, .13)):                                            # lorry and forklift
            m = c + .16 * n(7, 9, 7 + int(c * 5)); h = h - .12 * _bump(q, m, w) + .030 * _bump(np.abs(q - m), w * 1.75, .07) * (1 + n(.4, .5, 9))
        for cx, cz, r in snow["turns"]:                                                                              # wheels that turned in and out of a store
            h = h - .11 * _bump(np.hypot(x - cx, z - cz), r, .15) * smoothstep(X - 1.1, X - 1.9, near)
        for cx, cz in heaps:                                                                                         # thrown out from the foot of a crane
            h = h + .16 * _bump(np.hypot(x - cx, z - cz), 1.55, .30) * (1 + n(.8, .8, 10)) * (1 - way)
        h = np.where(z > Z - .8, h * smoothstep(Z, Z - .8, z) - .03 * smoothstep(Z - .6, Z, z), h)
        if snow["slope_end"]:                                                                                        # no bank stands higher than the kerb at the sea end
            h = np.minimum(h, .16 + .75 * np.maximum(z + Z - .33, 0) * (1 + .5 * n(.7, .7, 11)))
        return _cleared(h, x, z, digs, .25 * max(1, fall))
    return depth


def _deck(k, X, Z, Y, slabs, depth, holes):
    """The concrete deck, wet where it was cleared, and the snow on it."""
    seams = [j + e for j in slabs for e in (-.05, -.012, .012, .05)] if k.detail == 0 else []
    xs = _lines(-X, X, _lod(k, .125, .45, 1.3), [q for h in holes for q in (h[0], h[2])]); zs = _lines(-Z, Z, _lod(k, .25, .95, 2.6), [q for h in holes for q in (h[1], h[3])] + seams)
    bay = 2 * Z / (len(slabs) + 1); seam = lambda v: (np.min([np.abs(v + j) for j in slabs], axis=0) < .02) & (k.detail == 0) if slabs else np.zeros(np.shape(v), bool)

    def paint(u, v):
        h = depth(u, -v); wet = smoothstep(-.02, -.075, h); t = .72 + .12 * fbm(u / 3, -v / 3, 720, 3) + .035 * np.sin(np.floor((v + Z) / bay) * 2.3)
        t = t * (1 - .42 * wet) * (1 - .22 * smoothstep(.1, .5, fbm(u / .9 + 9, -v / .9, 721, 3)) * wet) * (1 - .6 * seam(v))
        return t[..., None] * np.array([1, .985, .95])

    def open_(u, v):
        on = np.minimum.reduce([depth(u + a, -v + b) for a in (-.07, .07) for b in (-.14, .14)]) < .05 if k.detail < 2 else np.ones(u.shape, bool)
        for x0, z0, x1, z1 in holes:
            on &= ~((u > x0) & (u < x1) & (-v > z0) & (-v < z1))
        return on
    _sheet(k, (0, Y, 0), (1, 0, 0), (0, 0, -1), xs, np.sort(-zs), "concrete", paint, .4, lambda u, v: -.03 * seam(v), lambda u, v: _lying(depth(u, -v)), open_)
    _snowfield(k, xs, zs, Y, depth, holes); _clods(k, depth, Y, int(round(150 * X * Z / 67.5)), (-X + .4, -Z + .4, X - .4, Z - 1), "clod")


def _keep_on(k, first, X, Z):
    """Cut the drifts drawn since chunk `first` off at the kerbs, where the wind would take them."""
    inner = np.linalg.inv(k.m); kept = k.chunks[:first]
    for c in k.chunks[first:]:
        if c[4][0] == INDEX["snow"]:
            p = c[0] @ inner[:3, :3].T + inner[:3, 3]; tri = c[6][((np.abs(p[:, 0]) < X) & (np.abs(p[:, 2]) < Z))[c[6]].all(1)]
            if not len(tri):
                continue
            used, tri = np.unique(tri, return_inverse=True); c = (*(v[used] for v in c[:6]), tri.reshape(-1, 3))
        kept.append(c)
    k.chunks[:] = kept


def _goods(k, p, yaw, what="crates"):
    """A part of AF-PROP-001 that stands on the deck."""
    from .. import props                                                # late, because the quay is a part of the same asset
    with k.at(p, yaw):
        {"container-red": props.container_red, "container-blue": props.container_blue, "container-white": props.container_white, "container-stack": props.container_stack,
         "crates": props.crates_pile, "boat": props.boat_ashore, "drying-rack": props.drying_rack, "fuel-tanks": props.fuel_tanks_small, "flagpole": props.flagpole}[what](k)


GOODS = ("container-red", "container-blue", "container-white", "container-stack", "crates", "boat", "drying-rack", "fuel-tanks", "flagpole")
FLUSH = {"hatch": fit.hatch, "channel": fit.channel}
# type: (drawn with a key of its chance, drawing, levels of detail at which it is drawn, what is drawn last, close by only)
STANDING = {
    "crane": (False, fit.crane, 3, None), "street-lamp": (True, fit.street_lamp, 3, None), "cabinet": (False, fit.cabinet, 3, fit.cabinet_finish),
    "service-post": (True, fit.service_post, 2, None), "wheel-bin": (True, fit.wheel_bin, 2, None), "rope-coil": (True, fit.rope_coil, 2, None),
    "pallets": (True, fit.pallet_stack, 2, None), "wrapped-pallet": (True, fit.wrapped_pallet, 2, None), "fish-tubs": (True, fit.fish_tubs, 2, None),
    "forklift": (False, fit.forklift, 3, None), "barrel": (False, fit.barrel, 2, None), "life-ring": (False, None, 0, fit.life_ring_post),
    "cargo-block": (False, fit.cargo_block, 3, None), "goods": (False, _goods, 3, None),
}


KEY = dict(key=Text(""), levels=List(Whole(0, 2), 0, 3, ()))               # seed of its chance instead of the id; levels of detail that show it, or all
PAINT = lambda *rgb: Colour(tuple(rgb))
TYPES = (
    component_type("drain", **KEY), component_type("ladder", **KEY),
    component_type("panel-fender", height=Number(1, 4, 1.75), width=Number(.6, 2.4, 1.05), **KEY), component_type("tyre-fender", radius=Number(.35, 1, .64), **KEY),
    component_type("roller-fender", length=Number(1, 3, 1.7), **KEY),
    component_type("bollard", paint=PAINT(.13, .13, .14), turns=Whole(0, 4, 0), size=Number(.6, 2, 1.15), line=Number(-4, 4, 0), **KEY),
    component_type("hatch", **KEY), component_type("channel", length=Number(1, 200, 26), **KEY),
    component_type("crane", paint=PAINT(.74, .49, .10), slew=Number(-360, 360, 48, "degrees"), luff=Number(15, 65, 34, "degrees"), drop=Number(1, 6, 3.6), **KEY),
    component_type("street-lamp", height=Number(3, 12, 5.2), **KEY), component_type("cabinet", paint=PAINT(.24, .36, .34), **KEY), component_type("service-post", **KEY),
    component_type("wheel-bin", paint=PAINT(.12, .23, .17), **KEY),
    component_type("rope-coil", radius=Number(.2, .6, .4), turns=Whole(3, 14, 10), thick=Number(.01, .04, .026), paint=PAINT(*ROPE), **KEY),
    component_type("pallets", count=Whole(1, 12, 5), **KEY), component_type("wrapped-pallet", size=Point([1.16, .95, .78], reach=2), paint=PAINT(.66, .70, .73), **KEY),
    component_type("fish-tubs", count=Whole(1, 5, 3), paint=PAINT(.13, .30, .47), top=PAINT(.74, .56, .16), **KEY), component_type("forklift", **KEY),
    component_type("barrel", paint=PAINT(.10, .24, .44), steel=Flag(False), **KEY), component_type("life-ring", **KEY),
    component_type("cargo-block", size=Point([1.1, 1.2, 1.9], reach=12), paint=PAINT(.55, .58, .60), **KEY), component_type("goods", what=Choice(*GOODS, default="crates"), **KEY),
)


def _fittings(components):
    """The components with their places by name, and apart from them the settings that their drawings take."""
    made = []
    for c in components:
        x, y, z = c.position; own = {n: v for n, v in c.items() if n not in ("id", "type", "host", "position", "rotation", "key", "levels")}
        made.append(SimpleNamespace(type=c.type, id=c.id, key=c.key or c.id, side=c.host, along=x if c.host == "sea" else z, x=x, y=y, z=z, yaw=c.rotation[0], levels=c.levels, settings=own))
    return made


def fits(parameters, components, materials):
    """Problems that no single range can catch: things off the quay, or hung over each other."""
    out, X, Z = [], parameters.width / 2, parameters.length / 2; lane = [z for z, _ in parameters.snow.lane]
    if lane and (len(lane) < 2 or lane != sorted(lane)):
        out.append("snow.lane takes at least two points [z, x], from the sea end to the shore")
    for c in components:
        x, y, z = c.position; wall = c.type in WALL or c.type == "bollard"; end = c.type == "roller-fender"
        if c.host not in (tuple(SIDES) if wall else ("sea",) if end else (None,)):
            out.append(f"{c.id}: host must be {'port or starboard' if wall else 'sea' if end else 'left out, because it stands on the deck'}"); continue
        if wall or end:
            if y or (z if end else x):
                out.append(f"{c.id}: on a wall only {'x' if end else 'z'} of the position counts; leave the others 0")
            if abs(x if end else z) + ROOM.get(c.type, .3) > (X if end else Z) + 1e-6:
                out.append(f"{c.id}: lies past the end of the wall")
        elif abs(x) > X - .3 or abs(z) > Z - .2:
            out.append(f"{c.id}: stands off the deck of {2 * X:g} by {2 * Z:g} m")
        if c.rotation[1] or c.rotation[2]:
            out.append(f"{c.id}: turns about the vertical only")
    for side in SIDES:
        here = [c for c in components if c.host == side]; hung = sorted((c for c in here if c.type in WALL), key=lambda c: c.position[2])
        out += [f"{b.id}: overlaps {a.id} on the {side} side" for a, b in zip(hung, hung[1:]) if b.position[2] - a.position[2] < ROOM[a.type] + ROOM[b.type] - 1e-6]
        ladders = [c.position[2] for c in hung if c.type == "ladder"]
        out += [f"{c.id}: stands in the way of a ladder" for c in here if c.type == "bollard" and any(abs(c.position[2] - z) < .55 for z in ladders)]
        if any(b - a < 3.3 for a, b in zip(ladders, ladders[1:])) or any(abs(z) > Z - 1.7 for z in ladders):
            out.append(f"ladders on the {side} side need 3.3 m between them and 1.7 m to the ends")
    return out


@generator("quay", kind="water", uses=("boating", "settlement", "adventure"), hosts=("port", "starboard", "sea"), components=TYPES, check=fits,
           materials=dict(walls=WALLS, piles=PILES),
           parameters=dict(length=Number(8, 120, 30), width=Number(5, 30, 9), deck=Number(1.6, 5, QUAY), bed=Number(-15, -2, BED), slab=Number(3, 12, 6),
                           face=Choice("concrete", "sheet-pile", default="concrete"),
                           snow=Group(depth=Number(0, 2.5, 1, "times the usual banks"), lane=List(Point(size=2), default=()), turns=List(Point(), default=()),
                                      cleared=List(Point(), default=()), clear_fittings=Flag(True), slope_end=Flag(True), puddles=List(Point(size=4), default=()))))
def quay(k, parameters, components, materials):
    """Solid quay with its fittings. `snow.lane` has the middle of the ploughed lane as [z, x], `turns` and `cleared` circles as [x, z, radius],
    `slope_end` lets the banks fall to the kerb at the sea end, `puddles` [x, z, half width, half length]."""
    length, width, deck, bed, slab, face, snow = (parameters[n] for n in ("length", "width", "deck", "bed", "slab", "face", "snow")); components = _fittings(components)
    d = k.detail; X, Z, Y = width / 2, length / 2, deck; finish = materials.walls if face == "concrete" else materials.piles
    some = lambda *types: [c for c in components if c.type in types]
    bays = max(1, int(round(length / slab))); joints = [-Z + 2 * Z * i / bays for i in range(1, bays)]; ladders = {s: [c for c in some("ladder") if SIDES[c.side] == s] for s in (-1, 1)}
    if d < 2:
        for name, s in SIDES.items():
            _wall(k, s, X, Z, Y, bed, face, finish, joints, [c for c in some(*WALL) if c.side == name])
        for s in (-1, 1):                                              # sea end and shore end
            _end(k, s, X, Z, Y, bed, face, finish, [c for c in some("roller-fender") if s < 0])
        for sx in (-1, 1) if face == "sheet-pile" else ():              # corner piles close the gap between the walls
            for sz in (-1, 1):
                k.box((sx * (X - .22), (bed + fit.below(Y, .48)) / 2, sz * (Z - .22)), (.36, fit.below(Y, .48) - bed, .36), *finish)
    else:
        k.box((0, (Y + bed) / 2, 0), (2 * X, Y - bed, 2 * Z), finish.surface, tuple(t * f for t, f in zip(finish.tint, (.55 / .72, .54 / .71, .51 / .68))), .35, cell=11, skip="+y")

    bollards = [(SIDES[c.side], c) for c in some("bollard")]; digs = [(s * (X - .75), c.along, .36) for s, c in bollards] + [(s * (X - .55), c.along, .85) for s in (-1, 1) for c in ladders[s]]
    digs += [tuple(p) for p in snow["cleared"]] + ([(c.x, c.z, CLEAR[c.type]) for c in some(*CLEAR)] if snow["clear_fittings"] else [])
    depth = _depth(Y, X, Z, snow, [(c.x, c.z) for c in some("crane")], digs)
    holes = [(s * X - .36 * (s > 0), c.along - .36, s * X + .36 * (s < 0), c.along + .36) for s in (-1, 1) for c in ladders[s]] if d < 2 else []
    _deck(k, X, Z, Y, joints, depth, holes)
    if d < 2:
        with _settled(k, lambda x, z: _lying(depth(x, z))):
            for c in some(*FLUSH):
                FLUSH[c.type](k, (c.x, Y, c.z), c.yaw, **c.settings)
        for i, (x, z, rx, rz) in enumerate(snow["puddles"]):
            _puddle(k, x, z, Y, rx, rz, f"jpu{i}")

    for s in (-1, 1):                                                  # kerbs with gaps at the ladders, striped beside them
        x, a = s * (X - .17), -Z
        for z in sorted(c.along for c in ladders[s]) if d < 2 else ():
            _quay_kerb(k, (x, Y, a), (x, Y, z - 1.62)); _quay_kerb(k, (x, Y, z - 1.6), (x, Y, z - .6), True); _quay_kerb(k, (x, Y, z + .6), (x, Y, z + 1.6), True); a = z + 1.62
        _quay_kerb(k, (x, Y, a), (x, Y, Z))
    _quay_kerb(k, (-X + .33, Y, -Z + .17), (X - .33, Y, -Z + .17))
    for s, c in bollards:
        fit.bollard(k, (s * (X - .75), Y, c.along), c.key, **{n: v for n, v in c.settings.items() if n != "line"})
    for s, c in bollards:                                              # lines made fast on them
        if c.settings.get("line"):
            fit.mooring_line(k, s, s * (X - .75), c.along, Y, X, c.settings["line"])
    for last in (False, True):
        for c in some(*STANDING):
            keyed, draw, levels, finish = STANDING[c.type]
            if c.levels and d not in c.levels or last and (d or not finish) or not last and d >= levels:
                continue
            first = len(k.chunks); (finish if last else draw)(k, (c.x, Y + c.y, c.z), c.yaw, *((c.key,) if keyed else ()), **c.settings)
            if c.type == "goods":
                _keep_on(k, first, X - .3, Z - .3)

