"""ISO shipping container with folded sheet walls, corner castings and door gear: component `shipping-container`."""
import numpy as np
from ..design import Choice, Colour, Finish, Flag, Material, Text, component
from ..harbour import BLACK, GALV, GLYPHS, _corrugated, _letters, _lod, _recess
from ..platforms import bars, boxes

LABEL = "^[" + "".join(GLYPHS).replace("!", "") + "]{0,14}$"
LENGTH = {10: 2.991, 20: 6.058, 40: 12.192}                     # feet: metres


def draw(k, tint, key, wear=.24, feet=20, doors=None):
    """ISO container on the ground, long side along Z, doors at -Z."""
    L, W, H, d = LENGTH[feet], 2.438, 2.591, k.detail; dark = tuple(c * .85 for c in tint); steel = "painted-steel"; low = min(wear + .15, .7)
    if d == 2:
        k.box((0, H / 2, 0), (W - .05, H - .04, L - .06), steel, tint, wear, cell=9)
        for s in (-1, 1):
            k.box((s * (W / 2 - .05), .09, 0), (.1, .16, L), steel, dark, low, skip="-y", cell=9)
        for x in (-.75, -.3, .3, .75):
            k.pipe([(x, .15, -L / 2), (x, H - .12, -L / 2)], .025, "metal", GALV, .3, 3, caps=False)
        return
    with k.using(cell=2.2):
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.box((sx * (W / 2 - .06), H / 2, sz * (L / 2 - .07)), (.1, H - .23, .12), steel, tint, wear, along="y")
                for y in (.059, H - .059):
                    _casting(k, sx, y, sz, L, W, dark, low)
            with k.at((sx * (W / 2 - .01), 0, 0), yaw=90 * sx):       # long side: floor beam, sheet, roof rail
                with k.at((0, 0, -.02)):
                    _corrugated_side(k, L - .24, H, tint, wear, f"{key}{sx}")
                pockets = [(q - .18, .025, q + .18, .14) for q in (-1.03 + L / 2 - .12, 1.03 + L / 2 - .12)] if d == 0 else ()   # for the forks of a truck
                e = L / 2 - .12
                k.panel((-e, .03, 0), (e, .03, 0), (-e, .195, 0), steel, dark, low, holes=pockets)
                k.panel((-e, .195, 0), (e, .195, 0), (-e, .195, -.08), steel, dark, low)
                with k.at((-e, .03, 0)):
                    for h in pockets:
                        _recess(k, *h, .5, steel, tuple(c * .3 for c in tint), .5)
                k.box((0, H - .045, -.04), (L - .3, .075, .06), steel, tint, wear)
        k.panel((-W / 2 + .02, .02, -L / 2 + .02), (W / 2 - .02, .02, -L / 2 + .02), (-W / 2 + .02, .02, L / 2 - .02), steel, (.12, .11, .10), .5)
        with k.at((0, H - .025, 0), yaw=90, pitch=-90), k.at((0, -W / 2 + .05, 0)):
            _corrugated(k, L - .12, W - .1, .33, .022, tint, wear, 2)
        for z in (-1, 1):
            k.box((0, H - .05, z * (L / 2 - .05)), (W - .3, .1, .09), steel, tint, wear)
            k.box((0, .09, z * (L / 2 - .05)), (W - .3, .15, .09), steel, dark, low)
        with k.at((0, .165, L / 2 - .032)):
            _corrugated(k, W - .22, H - .265, .275, .04, tint, wear, 3)
        with k.at((0, 0, -L / 2), yaw=180):
            k.panel((-W / 2 + .06, .1, -.08), (W / 2 - .06, .1, -.08), (-W / 2 + .06, H - .05, -.08), "moulded", BLACK, .3)
            for s in (-1, 1):
                with k.at((s * .558, .175, -.045)), k.using(shift=(1.0, 1.49)):      # welds fall between the door fields
                    _container_leaf(k, s, 1.09, H - .285, doors or tint, wear, key, feet)


def _corrugated_side(k, length, H, tint, wear, key):
    """Long side with the knocks of a working life."""
    dents = [(k.rand(f"{key}x{i}", -.42, .42) * length, k.rand(f"{key}y{i}", .25, 1.9), k.rand(f"{key}r{i}", .22, .5), k.rand(f"{key}d{i}", .025, .07)) for i in range(4)]
    with k.at((0, .19, 0)):
        _corrugated(k, length, H - .27, .275, .036, tint, wear, 9, dents if k.detail == 0 else ())


def _casting(k, sx, y, sz, L, W, tint, wear):
    a, b, c = .162, .118, .178; surf = "painted-steel"
    k.box((sx * (W / 2 - a / 2), y, sz * (L / 2 - c / 2)), (a, b, c), surf, tint, wear, 
          skip=("+x" if sx > 0 else "-x") + ("+z" if sz > 0 else "-z") if k.detail == 0 else "")
    if k.detail:
        return
    for pos, yaw, w in (((sx * W / 2, y, sz * (L / 2 - c / 2)), 90 * sx, c), ((sx * (W / 2 - a / 2), y, sz * L / 2), 0 if sz > 0 else 180, a)):
        with k.at(pos, yaw=yaw):
            k.panel((-w / 2, -b / 2, 0), (w / 2, -b / 2, 0), (-w / 2, b / 2, 0), surf, tint, wear, holes=[(w / 2 - .04, .027, w / 2 + .04, b - .027)])
            _recess(k, -.04, -b / 2 + .027, .04, b / 2 - .027, .028, surf, (.05, .05, .05), .4)


def _container_leaf(k, s, w, h, tint, wear, key, feet):
    """Door leaf centred on x = 0 from y = 0; the hinges are on the side `s`."""
    surf, d = "painted-steel", k.detail
    rows = [(.1, .72), (.86, 1.42)] if s < 0 else [(.1, .72), (.86, 1.42), (1.56, 2.18)]     # one field stays plain for the number
    holes = [(.09, a, w - .09, b) for a, b in rows] if d == 0 else ()
    k.panel((-w / 2, 0, 0), (w / 2, 0, 0), (-w / 2, h, 0), surf, tint, wear, holes=holes)
    with k.at((-w / 2, 0, 0)):
        for f in holes:
            _recess(k, *f, .028, surf, tint, wear)
    for x in (-.24, .24):
        k.pipe([(x, -.1, .065), (x, h + .06, .065)], .019, "metal", GALV, .35, _lod(k, 7, 3), caps=d == 0)
        if d == 0:
            for y in (.35, 1.05, 1.75):
                k.box((x, y, .04), (.12, .06, .075), surf, tint, wear)
            for y in (-.07, h + .03):                                  # cam and keeper
                k.box((x, y, .06), (.075, .06, .06), "metal", GALV, .45)
            q = 1 if x > 0 else -1; hx = x - q * .30 if x * s < 0 else x + (-.3 if x > 0 else .3)
            k.beam((x, .86, .09), (hx, .82, .10), .018, .045, "metal", GALV, .4); k.box((hx, .82, .055), (.07, .11, .06), "metal", GALV, .4)
    if d:
        return
    e = s * w / 2
    for y in (.12, .75, 1.5, h - .12):
        k.box((e + s * .0, y, .02), (.15, .11, .03), surf, tint, wear)
        k.cylinder((e + s * .035, y - .09, .045), (e + s * .035, y + .09, .045), .018, surf, tint, .4, 7)
    k.box((e * -1 + s * .004, h / 2, .006), (.022, h, .03), "moulded", BLACK, .3)
    for y in (-.004, h + .004):
        k.box((0, y, .004), (w, .018, .02), "moulded", BLACK, .3)
    if s < 0:                                                          # invented number, no owner's mark
        number = f"{int(k.rand(key + 'no') * 4)}"; sign = (.86, .86, .83) if sum(tint) < 1.8 else (.12, .13, .15)
        _letters(k, "AFC " + ["204171", "417024", "720142", "102747"][int(number)], -w / 2 + .1, h - .33, .1, sign)
        _letters(k, {10: "10F1", 20: "20F1", 40: "40F1"}[feet], -w / 2 + .1, h - .53, .1, sign)
    else:
        k.box((.0, 1.23, -.013), (.2, .14, .012), "metal", (.8, .8, .78), .3)


def _reefer(k, L, finish):
    """Insulated box with its cooling machine in the end at +Z."""
    W, H, d = 2.438, 2.591, k.detail; white = ("painted-steel", (.86, .87, .86), .2)
    if d == 2:
        return
    with k.at((0, 0, L / 2)):
        k.box((0, 1.3, -.02), (W - .24, H - .32, .1), *white); k.box((0, 1.72, .05), (1.5, .95, .06), "metal", (.55, .57, .58), .35)
        for x in (-.37, .37):
            k.cylinder((x, 1.72, .07), (x, 1.72, .1), .31, "moulded", (.10, .11, .12), .3, _lod(k, 20, 8))
        k.box((0, .68, .05), (W - .5, .7, .07), "painted-steel", (.42, .44, .45), .35); k.box((.72, 1.05, .1), (.32, .42, .08), "painted-steel", (.20, .32, .44), .3)


def _tank(k, L, finish, band):
    """Tank in a frame of the size of a container."""
    W, H, d = 2.438, 2.591, k.detail; frame = ("painted-steel", tuple(.55 * q for q in finish.tint), .35); n = _lod(k, 32, 14, 8); R = 1.12; a = np.linspace(0, np.pi / 2, _lod(k, 6, 3, 2)); z = L / 2 - .62
    dome = [(R * np.cos(t), .42 * np.sin(t)) for t in a]; dome[-1] = (0, .42)
    k.lathe([(r, -z - h) for r, h in dome[::-1]] + [(r, z + h) for r, h in dome], *finish, n, (0, H / 2, 0), (0, 0, 1), crease=40)
    if band:
        k.lathe([(R + .012, -.28 * L), (R + .012, .28 * L)], *band, n, (0, H / 2, 0), (0, 0, 1))
    x = W / 2 - .07; y0, y1 = .07, H - .07; e = L / 2 - .07; corner = [(-x, y0), (x, y0), (x, y1), (-x, y1)]
    bars(k, [((a_, b_, s * e), (c_, d_, s * e)) for s in (-1, 1) for (a_, b_), (c_, d_) in zip(corner, corner[1:] + corner[:1])] + [((u, v, -e), (u, v, e)) for u, v in (corner if L > 5 else corner[:2])], .13, frame, 4)
    bars(k, [((u * .99, H / 2 + v, s * e), (u * .25, H / 2 + v * .1, s * (e - .25))) for s in (-1, 1) for u in (-x, x) for v in (-1.1, 1.1)], .09, frame, 4, to=1)
    boxes(k, [(0, H - .06, 0, .5, .03, L - .5)], ("metal", GALV, .35), to=1); bars(k, [((.3, H - .1, .3), (.3, H + .1, .3)), ((0, H - .15, -.6), (0, H + .05, -.6))], .42, ("metal", GALV, .35), 14, caps=True, to=0)


@component("shipping-container", feet=Choice(10, 20, 40, default=20), kind=Choice("dry", "reefer", "open-top", "tank", default="dry"), finish=Material("paint"), worn=Flag(False), icicles=Flag(False), doors=Material(None), band=Material(None),
           cover=Material(None), wordmark=Text("", LABEL), lettering=Colour((.88, .88, .86)), key=Text("", r"^[a-z0-9-]{0,40}$"))
def shipping_container(k, c, materials):
    """`worn`: its wear is left to chance, from .28 to .42. `key` of its chance, if it is not to follow from the ID. `wordmark` goes on both sides, `band` round the middle."""
    key, L = c.key or c.id, LENGTH[c.feet]; W, H = 2.438, 2.591; wear = .28 + .14 * k.rand(key + "w") if c.worn else c.finish.wear
    if c.kind == "tank":
        return _tank(k, L, c.finish._replace(wear=wear), c.band)
    draw(k, c.finish.tint, key, wear, c.feet, c.doors.tint if c.doors else None)
    if c.kind == "reefer":
        _reefer(k, L, c.finish)
    if c.band:                                                 # a painted field over the folds: a thin plate at their crests
        k.box((0, .2 + (H - .36) / 2, 0), (W - .004, H - .36, .26 * L), c.band.surface, c.band.tint, c.band.wear, skip="+y-y+z-z")
    if c.kind == "open-top":                                   # tarpaulin over bows
        t = c.cover or Finish("moulded", (.16, .28, .42), .45); q = np.linspace(-1, 1, _lod(k, 7, 5, 3)); z = np.linspace(L / 2 + .03, -L / 2 - .03, _lod(k, max(8, int(L * 2)), max(4, int(L / 1.5)), 2)); sag = .05 * np.cos(z * 2 * np.pi / 1.2) * (k.detail == 0)
        x = np.concatenate([[-W / 2 - .03], q * (W / 2 + .02), [W / 2 + .03]])[::-1]; y = np.concatenate([[H - .42], H + .14 * (1 - q ** 2) + .03, [H - .42]])
        k.grid(np.stack(np.broadcast_arrays(x, y + sag[:, None] * (np.abs(x) < W / 2), z[:, None]), -1)[::-1], *t, 50, both=True)
    if c.wordmark and k.detail < 2:
        h = min(1.15, (L - 1.4) * 4 / (len(c.wordmark) * 2.9 - .9)); wide = (len(c.wordmark) * 2.9 - .9) * h / 4
        for s in (-1, 1):
            with k.at((s * W / 2, 0, 0), 90 * s):
                _letters(k, c.wordmark, -wide / 2, 1.38 - h / 2, h, c.lettering, z=.012)
    if c.icicles and k.detail == 0:
        for s in (-1, 1):
            k.icicles((s * 1.215, 2.50, .179 - L / 2), (s * 1.215, 2.50, L / 2 - .179), .26, f"{key}{s}", .13, .55)
