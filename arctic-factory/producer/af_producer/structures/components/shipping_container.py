"""ISO shipping container with folded sheet walls, corner castings and door gear: component `shipping-container`."""
from ..design import Choice, Flag, Material, Text, component
from ..harbour import BLACK, GALV, _corrugated, _letters, _lod, _recess

LENGTH = {10: 2.991, 20: 6.058, 40: 12.192}                     # feet: metres


def draw(k, tint, key, wear=.24, feet=20):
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
                    _container_leaf(k, s, 1.09, H - .285, tint, wear, key, feet)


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


@component("shipping-container", feet=Choice(10, 20, 40, default=20), finish=Material("paint"), worn=Flag(False), icicles=Flag(False), key=Text("", r"^[a-z0-9-]{0,40}$"))
def shipping_container(k, c, materials):
    """`worn`: its wear is left to chance, from .28 to .42. `key` of its chance, if it is not to follow from the ID."""
    key, L = c.key or c.id, LENGTH[c.feet]
    draw(k, c.finish.tint, key, .28 + .14 * k.rand(key + "w") if c.worn else c.finish.wear, c.feet)
    if c.icicles and k.detail == 0:
        for s in (-1, 1):
            k.icicles((s * 1.215, 2.50, .179 - L / 2), (s * 1.215, 2.50, L / 2 - .179), .26, f"{key}{s}", .13, .55)
