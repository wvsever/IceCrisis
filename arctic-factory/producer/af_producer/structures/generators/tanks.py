"""Storage tanks: an upright tank with a stair round its shell, in a bund or on a ring beam, and a row of lying tanks on saddles."""
import numpy as np
from ..components.piping import flange, valve
from ..components.plant import BANDS, banded
from ..design import Choice, Colour, Finish, Flag, Group, List, Material, Number, Text, Whole, generator
from ..harbour import BLACK, CONC, GALV, GLYPHS, RUST, YELLOW, _bar, _ladder, _letters, _lod, _ribbon
from ..platforms import bars, ladder

SIGN = (.78, .60, .12)
LABEL = "^[" + "".join(GLYPHS).replace("!", "") + "]{0,8}$"      # the letters that _letters can paint
TREAD = (.62, .63, .63)


# ---- upright -------------------------------------------------------------------------------------------------------
def _sweep(p):
    """Degrees of the shell that the stair goes round."""
    return p.stair.sweep or float(np.degrees((p.height - .2) / np.tan(np.radians(p.stair.slope)) / (p.radius + .49)))


def _upright_fits(p, components, materials):
    if p.bund and p.bund.half < p.radius + 1.6:
        yield f"bund.half {p.bund.half} leaves no room for pipes round a tank of radius {p.radius}"
    if p.band and not .5 < p.band.low < p.band.high < p.height - 1.3:
        yield "band lies outside the shell"
    if p.stair:
        sweep = _sweep(p); slope = np.degrees(np.arctan((p.height - .2) / (np.radians(sweep) * (p.radius + .49))))
        if sweep > 330:
            yield f"the stair would go round the tank by {sweep:.0f} degrees; the limit is 330"
        if not 20 < slope < 50:
            yield f"the stair climbs at {slope:.0f} degrees; it takes 20 to 50"
    for pipe in p.pipes:
        if abs(pipe.x) > p.radius * .6:
            yield f"the pipe at x {pipe.x} misses the shell"
    if p.wordmark and (len(p.wordmark.text) * 2.9 - .9) * p.wordmark.size / 4 > 2.6 * p.radius:
        yield f"wordmark {p.wordmark.text} is too long for a shell of radius {p.radius}"


@generator("storage-tank", check=_upright_fits,
           parameters=dict(
               radius=Number(1.5, 16), height=Number(3, 18), roof=Group(form=Choice("cone", "dome", "flat", "floating", default="cone"), rise=Number(.2, 4, .62), finish=Material(None)),
               courses=Whole(2, 12, 6), bund=Group(optional=True, half=Number(3, 24, 6.9), wall=Number(.4, 2.2, .97)),
               stair=Group(optional=True, start=Number(0, 360, 96, "degrees"), slope=Number(22, 48, 35.5, "degrees"), sweep=Number(30, 330, None, "degrees; instead of slope")),
               band=Group(optional=True, low=Number(.5, 17), high=Number(.5, 17)),
               pipes=List(Group(x=Number(-8, 8), radius=Number(.03, .3, .11), finish=Material("pipe")), most=6, default=()),
               manholes=List(Number(0, 360, unit="degrees"), most=4, default=()), fittings=Flag(True), label=Text("", LABEL),
               bands=BANDS, rings=Whole(0, 12, 0), wordmark=Group(optional=True, text=Text(pattern="^[" + "".join(GLYPHS).replace("!", "") + "]{1,16}$"), size=Number(.4, 5, 1.6), at=Number(.1, .95, .6, "share of the height"), yaw=Number(0, 360, 180, "degrees"), paint=Colour((.16, .30, .42)))),
           materials=dict(shell=Finish("painted-steel", (.80, .81, .78), .24), band=Finish("painted-steel", (.16, .30, .42), .28),
                          concrete=Finish("concrete", CONC, .3), pipe=Finish("painted-steel", (.52, .54, .54), .35)))
def storage_tank(k, p, components, materials):
    """The front is -Z, where the pipes leave. Angles run from +Z towards +X."""
    d = k.detail; R, H, y0 = p.radius, p.height, .30; steel, tint, wear = materials.shell; conc = materials.concrete
    n = _lod(k, int(min(128, max(40, round(16 * R)))), int(min(40, max(24, round(5.34 * R)))), 14)
    B = p.bund.half if p.bund else R + 1.6; rise = p.roof.rise; worn = min(1, wear + .04)
    if p.bund:
        W = p.bund.wall
        k.box((0, -1.42, 0), (2 * B - .1, 3.0, 2 * B - .1), conc.surface, (.70, .69, .66), .35)
        for yaw in (0, 90, 180, 270):
            with k.at(yaw=yaw):
                k.box((0, (W - .07 - 3.0) / 2, B - .12), (2 * B, W - .07 + 3.0, .24), *conc, skip="-y+x" if d == 0 else "-y")
                if d == 0:                                     # coping
                    k.box((0, W - .04, B - .12), (2 * B + .06, .08, .32), conc.surface, (.84, .83, .80), .25)
    k.lathe([(R + .32, -.1 if p.bund else -3.0), (R + .30, y0), (0, y0)], *conc, n)
    rows = np.linspace(y0, H, _lod(k, p.courses + 1, 3, 2))
    k.lathe([(R + .05, y0), (R + .05, y0 + .03), (R, y0 + .03)] + [(R, y) for y in rows[1:]] if d == 0 else [(R, y) for y in rows], steel, tint, wear, n)
    top = p.roof.finish or (steel, tint, worn)
    if p.roof.form == "cone":
        k.lathe([(R + .02, H), (R * .55, H + rise * 16 / 31), (0, H + rise)], *top, n)
    elif p.roof.form == "flat":
        rise = .08; k.lathe([(R + .02, H), (0, H + rise)], *top, n)
    elif p.roof.form == "floating":                            # open above, with the roof afloat on what is in the tank
        rise = -min(H * .35, max(.6, p.roof.rise)); k.lathe([(R, H), (R - .06, H), (R - .06, H + rise - .1)], steel, tint, worn, n); k.lathe([(R - .06, H + rise), (R * .82, H + rise), (R * .82, H + rise - .18), (0, H + rise - .12)], *top, n)
        bars(k, [((0, H + rise, 0), (0, H + rise + .25, 0))], .8, (steel, tint, worn), 12, caps=True, to=1); stairs_to = [(-(R - .1) * .98, H, 0), (0, H + rise + .1, 0)]; bars(k, [stairs_to], .7, ("metal", GALV, .35), 4, .12, to=1)
    else:
        a = np.linspace(0, np.pi / 2, _lod(k, 7, 4, 3)); k.lathe([(R + .02, H)] + [(R * np.cos(x), H + rise * np.sin(x)) for x in a[1:-1]] + [(0, H + rise)], *top, n)
    up = (lambda r: H + rise - r / R * (rise - .07)) if p.roof.form in ("cone", "flat") else (lambda r: H + rise) if p.roof.form == "floating" else (lambda r: H + rise * np.sqrt(max(0, 1 - (r / R) ** 2)))
    if d < 2:
        for y, w in ((H - .06, .1), (H - 1.15, .09)):           # top angle and wind girder
            k.lathe([(R - .01, y - .05), (R + w, y - .05), (R + w, y + .05), (R - .01, y + .06)], steel, tint, .3, n)
    banded(k, p.bands, R, y0, H, n)
    if p.rings and d < 2:                                      # stiffeners round the shell
        for y in np.linspace(y0, H - 1.15, p.rings + 2)[1:-1]:
            if p.wordmark and abs(y - y0 - (H - y0) * p.wordmark.at) < p.wordmark.size * .5 + .15:
                continue                                       # not through the letters
            k.lathe([(R - .01, y - .05), (R + .1, y - .05), (R + .1, y + .05), (R - .01, y + .06)], steel, tint, .3, n)
    if p.wordmark and d < 2:
        w = p.wordmark; h = w.size; width = (len(w.text) * 2.9 - .9) * h / 4
        for i, ch in enumerate(w.text):                        # letter by letter round the shell
            with k.at((0, y0 + (H - y0) * w.at - h / 2, 0), w.yaw + np.degrees((-width / 2 + i * 2.9 * h / 4 + h / 4) / R)), k.at((0, 0, R + .02)):
                _letters(k, ch, -h / 4, 0, h, w.paint, z=(h / 4) ** 2 / (2 * R) * .2 + .02)
    if p.band:
        k.lathe([(R + .017, p.band.low), (R + .017, p.band.high)], *materials.band, n)
    on = lambda a, r, y: (r * np.sin(np.radians(a)), y, r * np.cos(np.radians(a)))
    if p.stair:
        _stair(k, R, H, p.stair.start, p.stair.start + _sweep(p), on, steel, tint)
    else:
        with k.at((0, 0, R), 0):
            ladder(k, H)
        if d < 2:
            k.rail([on(a, R - .1, H + .02) for a in np.linspace(14, 346, _lod(k, max(16, round(6.66 * R)), 14))], spacing=1.0 if d == 0 else 1.6)
    if d < 2 and p.fittings:                                   # roof fittings
        for a, r, s in ((250, 3.4 / 4.5 * R, .32), (30, 2.8 / 4.5 * R, .26), (140, 1.6 / 4.5 * R, .2)):
            k.lathe([(s, -.2), (s, .3), (s + .05, .3), (s + .05, .36), (0, .4)], steel, tint, .3, _lod(k, 16, 6), on(a, r, up(r)))
        k.lathe([(.1, 0), (.1, .5), (.28, .5), (.24, .68), (0, .74)], steel, tint, .3, _lod(k, 14, 6), (0, H + rise - .07, 0))
    if d == 0:
        for a in p.manholes:
            _manhole(k, a, R, steel, tint)
    for i, pipe in enumerate(p.pipes):                         # out of the shell, over the wall of the bund and into the ground
        x, r, m = pipe.x, pipe.radius, pipe.finish; z = -np.sqrt(R * R - x * x); over = p.bund.wall + .33 if p.bund else .75
        pts = [(x, .75, z + .1), (x, .75, -B + .75), (x, over, -B + .4), (x, over, -B - .45), (x, .55, -B - .45), (x, -1.0, -B - .45)]
        if not p.bund:
            pts = pts[:1] + pts[3:]
        k.pipe(pts if d < 2 or not p.bund else pts[2:5], r, *m, _lod(k, 12, 4, 3), caps=False)
        for zz in (z - .22, -B + .85):
            flange(k, (x, .75, zz), (0, 0, 1), r * 1.9, materials.pipe.tint)
        valve(k, (x, .75, z - .75), r=r)
        if d == 0:
            k.box((x, .42, -B + 1.05), (.14, .5, .1), "metal", GALV, .4)
            if p.bund:
                k.box((x, p.bund.wall + .12, -B - .0), (.2, .2, .16), *conc)
    if d == 0 and p.fittings:
        with k.at(yaw=300):                                    # level gauge
            k.pipe([(0, .6, R + .09), (0, H - .3, R + .09), (0, H + .35, R - .2)], .035, "metal", GALV, .3, 6)
            for y in np.arange(1.2, H - .5, 1.3):
                k.box((0, y, R + .04), (.12, .05, .1), steel, tint, .3)
        for a in (20, 70, 200, 285):                           # hold-down brackets
            with k.at(yaw=a):
                k.box((0, y0 + .12, R + .1), (.18, .24, .18), steel, tint, .4)
    if p.bund:
        _steps(k, B * 3.6 / 6.9, B, p.bund.wall)
    if d == 0 and p.label:
        long = .1885 * (len(p.label) - 1) + .13; z = -B - .035 if p.bund else -R - .1; y = .55 if p.bund else 2.1; x = -B * 4.4 / 6.9 if p.bund else 0
        k.box((x, y, z), (long + .2, .6, .03 if p.bund else .2), "painted-steel", SIGN, .2)
        with k.at((x, y - .55, z - (.015 if p.bund else .1)), yaw=180):
            _letters(k, p.label, -long / 2, .42, .26, BLACK)


def _stair(k, R, H, a0, a1, on, steel, tint):
    """Stair round the shell, landing at the rim and a rail round the roof."""
    d = k.detail; ri, ro = R + .12, R + .86; steps = max(6, round(H / .235)); m = _lod(k, steps, 8, 5); q = np.linspace(a0, a1, m + 1)
    ys = np.interp(q, [a0, a1], [.18, H - .02])
    if d < 2:
        for r in (ri, ro):
            _ribbon(k, [on(a, r, y) for a, y in zip(q, ys)], .03, .22, steel, tint, .3, side=[on(a, 1, 0) for a in q])
        for h in ((1.0, .52) if d == 0 else (1.0,)):
            k.pipe([on(a, ro, y + h) for a, y in zip(q, ys)], .022, "metal", GALV, .3, _lod(k, 6, 3), caps=d == 0)
    else:
        _ribbon(k, [on(a, (ri + ro) / 2, y) for a, y in zip(q, ys)], ro - ri, .12, steel, tint, .3, side=[on(a, 1, 0) for a in q])
    for i in range(_lod(k, steps, 0, 0)):
        a = a0 + (a1 - a0) * (i + .5) / steps; y = .18 + (H - .2) * (i + .5) / steps
        with k.at((0, y, 0), yaw=a):
            k.box((0, .02, (ri + ro) / 2), (.27, .035, ro - ri - .03), "metal", TREAD, .35, along="z")
        if i % 3 == 1:
            k.pipe([on(a, ro, y), on(a, ro, y + 1.0)], .02, "metal", GALV, .3, 5, caps=False)
        if i % 6 == 4:
            k.pipe([on(a, R - .02, y - .75), on(a, ro - .02, y - .1)], .03, steel, tint, .35, 5, caps=False)
            k.pipe([on(a, R - .02, y - .1), on(a, ro - .02, y - .1)], .03, steel, tint, .35, 5, caps=False)
    if d < 2:
        land = 14 * 4.5 / R; q = np.linspace(a1, a1 + land, 4)
        _ribbon(k, [on(a, R + .42, H + .01) for a in q], .94, .05, "metal", TREAD, .35, side=[on(a, 1, 0) for a in q])
        k.rail([on(a, R + .88, H + .03) for a in q] + [on(a1 + land, R, H + .03)])
        rim = np.arange(a1 + land + 1, a1 + 356, 360 / _lod(k, max(16, round(30 * R / 4.5)), 16))
        k.rail([on(a, R - .1, H + .02) for a in rim], spacing=1.0 if d == 0 else 1.6)


def _manhole(k, a, R, steel, tint):
    with k.at((0, 0, 0), yaw=a):
        k.cylinder((0, 1.15, R - .1), (0, 1.15, R + .22), .36, steel, tint, .3, 20)
        k.cylinder((0, 1.15, R + .22), (0, 1.15, R + .28), .46, steel, tint, .35, 20)
        for i in range(12):
            b = i * np.pi / 6
            k.cylinder((.41 * np.cos(b), 1.15 + .41 * np.sin(b), R + .28), (.41 * np.cos(b), 1.15 + .41 * np.sin(b), R + .31), .022, "metal", GALV, .5, 6)
        k.pipe([(-.12, 1.2, R + .28), (-.12, 1.2, R + .36), (.12, 1.2, R + .36), (.12, 1.2, R + .28)], .012, "metal", GALV, .4, 5)


def _steps(k, x, B, wall):
    """Step over the wall of the bund, dressed on both sides."""
    top = wall - .03; n = max(2, round(top / .31))
    if k.detail == 0:
        with k.at((x, 0, -B - .01), yaw=180):
            for s in (0, 1):
                with k.at((0, 0, -.24 * s), yaw=180 * s):
                    for i in range(n):
                        k.box((0, .16 + .27 * i, .16 + .25 * (n - 1 - i)), (.8, .035, .24), "metal", GALV, .35)
                    for u in (-.41, .41):
                        k.beam((u, -.15, .85 + .25 * (n - 3)), (u, top, .02), .03, .16, "metal", GALV, .35)
                        k.pipe([(u, .1, .72 + .25 * (n - 3)), (u, 1.05, .72 + .25 * (n - 3)), (u, top + 1.01, .0)], .02, "metal", GALV, .3, 5)
    elif k.detail == 1:
        for u in (-.41, .41):
            k.beam((x + u, 0, -B - .8), (x + u, top + .96, -B - .03), .04, .14, "metal", GALV, .35)


# ---- lying ---------------------------------------------------------------------------------------------------------
def _lying_fits(p, components, materials):
    if p.spacing < 2 * p.radius + .4 and len(p.tanks) > 1:
        yield f"tanks of radius {p.radius} touch at a spacing of {p.spacing}"
    if p.length < 1.6:
        yield "a tank this short has no room for two saddles"


@generator("lying-tanks", check=_lying_fits,
           parameters=dict(
               radius=Number(.5, 2, 1.05), length=Number(1.6, 7, 2.75, "metres; half of the straight shell"), spacing=Number(1.5, 6, 3.1),
               tanks=List(Group(finish=Material(), label=Text("", LABEL), band=Material(None), ends=Material(None)), 1, 6), ends=Choice("dished", "round", "flat", default="dished"), catwalk=Flag(True), dispenser=Flag(True), rail=Flag(True)),
           materials=dict(concrete=Finish("concrete", CONC, .3), pipe=Finish("painted-steel", (.55, .42, .12), .35), cabinet=Finish("painted-steel", (.62, .62, .58), .3)))
def lying_tanks(k, p, components, materials):
    d = k.detail; R, L = p.radius, p.length; y = R + .57; n = _lod(k, 32, 14, 8); count = len(p.tanks); wide = (count - 1) * p.spacing; conc = materials.concrete
    k.box((0, -1.42, 0), (wide + 2 * R + 1.4, 3.1, 2 * L + 1.4), *conc)
    for i, tank in enumerate(p.tanks):
        x = (i - (count - 1) / 2) * p.spacing; steel, tint, wear = tank.finish; out = {"dished": .42 * R / 1.05, "round": .9 * R, "flat": .1}[p.ends]
        dome = [(R * np.cos(a), out * np.sin(a)) for a in np.linspace(0, np.pi / 2, _lod(k, 6, 3, 2))]; dome[-1] = (0, out)
        body = [(r, -L - h) for r, h in dome[::-1]] + ([(R, z) for z in np.linspace(-L, L, 5)[1:-1]] if d == 0 else []) + [(r, L + h) for r, h in dome]
        k.lathe(body, steel, tint, wear, n, (x, y, 0), (0, 0, 1), crease=40)
        if tank.band:                                          # round the middle
            k.lathe([(R + .012, -.3 * L), (R + .012, .3 * L)], *tank.band, n, (x, y, 0), (0, 0, 1))
        if tank.ends:
            for s in (-1, 1):
                k.lathe([(r + .012, h + .012) for r, h in dome[:-1]] + [(0, out + .012)], *tank.ends, n, (x, y, s * L), (0, 0, s))
        half = R / 1.05
        for z in ((1.0 - L), (L - 1.0)) if L < 4 else (1.0 - L, 0.0, L - 1.0):
            arc = [(x + (R + .02) * np.sin(a), y - (R + .02) * np.cos(a)) for a in np.linspace(-1.0, 1.0, _lod(k, 9, 4, 2))]
            k.prism([(x - half, .05), (x + half, .05)] + arc[::-1], z - .17, z + .17, conc.surface, (.74, .73, .70), conc.wear)
            if d < 2:
                k.lathe([(R - .01, -.05), (R + .015, -.05), (R + .015, .05), (R - .01, .05)], steel, RUST, .5, n, (x, y, z), (0, 0, 1))
        if d < 2:
            k.lathe([(.36, 0), (.36, .3), (.44, .3), (.44, .38), (0, .38)], steel, tint, .3, _lod(k, 18, 7), (x, y + R - .06, .6))
            k.pipe([(x, y + R - .05, -1.3), (x, y + R + 1.08, -1.3), (x, y + R + 1.28, -1.38), (x, y + R + 1.25, -1.55), (x, y + R + 1.08, -1.6)], .035, "metal", GALV, .3, _lod(k, 8, 3))
        if d == 0:
            for j in range(10):
                a = j * np.pi / 5
                k.cylinder((x + .4 * np.cos(a), y + R + .32, .6 + .4 * np.sin(a)), (x + .4 * np.cos(a), y + R + .345, .6 + .4 * np.sin(a)), .02, "metal", GALV, .5, 6)
        z = -L - .3; low = y - .62 * R / 1.05; to = x * .2 if count > 1 else .5      # the lines of all tanks meet in the middle
        k.pipe([(x, low, z + .1), (x, low, z - .22), (x, .42, z - .22), (to, .42, z - .22)], .055, *materials.pipe, _lod(k, 10, 4, 3))
        valve(k, (x * .62 if count > 1 else .25, .42, z - .22), (1, 0, 0), .055)
        flange(k, (x, low, z - .06), (0, 0, 1), .11, (.5, .5, .48))
        if d == 0 and tank.label:
            k.box((x, y + .15, -L - out - .01), (.62, .3, .03), steel, SIGN, .2)
            with k.at((x, y, -L - out - .025), yaw=180):
                _letters(k, tank.label, -.065 * len(tank.label), .04, .2, BLACK)
    yc = y + R + .1
    if p.catwalk:                                              # with a ladder at the back
        if d < 2:
            k.box((0, yc, .6), (wide - .75, .05, .62) if count > 1 else (1.6, .05, .62), "metal", TREAD, .35, along="x")
            for i in range(max(1, count - 1)):
                mid = (i - (count - 2) / 2) * p.spacing
                for x in ((mid - p.spacing / 2 + .8, mid + p.spacing / 2 - .8) if count > 1 else ()):
                    for z in (.35, .85):
                        _bar(k, (x, .1, z), (x, yc, z), .035, "metal", GALV, .35, (6, 3))
            reach = (wide - .9) / 2 if count > 1 else .75
            k.rail([(-reach, yc + .02, .32), (reach, yc + .02, .32)])
            with k.at((0 if count % 2 == 0 else p.spacing / 2 if count > 1 else R + .2, 0, .98)):
                _ladder(k, .1, yc + 1.0)
        else:
            k.box((0, yc, .6), (max(1.6, wide - .8), .08, .6), "metal", GALV, .35)
    if p.dispenser:
        _dispenser(k, -L - .37, materials.cabinet)
    if p.rail:
        k.rail([(-wide / 2 - R - .6, .13, L + .6), (wide / 2 + R + .6, .13, L + .6)], 1.0)


def _dispenser(k, z, cabinet):
    """Cabinet with hose and crash posts on the front of the slab."""
    steel = cabinet.surface
    k.box((0, .85, z), (.75, 1.45, .34), *cabinet)
    if k.detail == 0:
        k.box((0, 1.62, z), (.85, .08, .46), steel, (.45, .12, .08), .3); k.box((0, 1.2, z - .18), (.5, .34, .03), "glass", (.05, .06, .07), .1)
        k.box((0, .6, z - .18), (.6, .6, .025), steel, (.52, .52, .49), .35)
        k.pipe([(.38, 1.0, z - .03), (.52, .95, z - .08), (.58, .5, z - .13), (.5, .25, z - .16), (.42, .5, z - .18), (.41, 1.1, z - .14), (.38, 1.2, z - .08)], .02, "moulded", BLACK, .2, 6)
        for s in (-1, 1):
            k.cylinder((s * .75, .1, z - .13), (s * .75, 1.0, z - .13), .055, steel, YELLOW, .35, 10)
