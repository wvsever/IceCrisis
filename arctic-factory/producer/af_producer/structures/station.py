"""Families for a research station or an outpost: modules, power, antennas and what joins them."""
import numpy as np
from .families import COLOUR, PALETTE, family
from .harbour import BLACK, GALV, _lod, _loft, _truss
from .houses_snow import cut, noise, pillow, smooth
from .interior_proxy import window_proxy
from .shapes import drift
from .weathering import WeatheringProfile

BASE = ("settlement", "exploration", "survival")
PALE, STEEL, CONC = (.82, .83, .82), "painted-steel", (.70, .69, .66)


def _shade(tint, f):
    return tuple(min(1, c * f) for c in tint)


@family("Station module", (*BASE, "adventure"), length=(4.0, 20.0), legs=(.0, 4.0), colour=COLOUR, windows=(0, 6), lit=bool)
def module(k, length=8.0, legs=1.6, colour="red", windows=3, lit=True):
    """Insulated cabin with rounded edges along Z on jacking legs, door and steps at the front."""
    L, d = length, k.detail; W, H = 3.2, 2.9; y0 = legs if legs > .3 else .05; c = y0 + H / 2; t = PALETTE[colour]; n = _lod(k, 40, 16, 8); e = .22; w, h = W / 2, H / 2
    st = [(-L / 2, 0, c, w - e, h - e), (-L / 2 + e * .35, 0, c, w - e * .35, h - e * .35), (-L / 2 + e, 0, c, w, h), (L / 2 - e, 0, c, w, h), (L / 2 - e * .35, 0, c, w - e * .35, h - e * .35), (L / 2, 0, c, w - e, h - e)] if d < 2 else [(-L / 2, 0, c, w, h), (L / 2, 0, c, w, h)]
    _loft(k, st, STEEL, t, .25, n, 9, 30)
    if d < 2:
        for z in np.linspace(-L / 2 + 1.2, L / 2 - 1.2, max(2, int(L / 2))) if d == 0 else ():   # seams of the panels
            _loft(k, [(z - .02, 0, c, w + .012, h + .012), (z + .02, 0, c, w + .012, h + .012)], STEEL, _shade(t, .55), .3, n, 9, 30)
        for s in (-1, 1):
            for i in range(windows):
                z = (i + .5) * (L - 1.2) / max(windows, 1) - (L - 1.2) / 2
                with k.at((s * (w + .012), c + .25, z), yaw=90 * s):
                    k.box((0, 0, 0), (1.0, .82, .06), "moulded", (.16, .17, .18), .3)
                    window_proxy(k, -.42, -.33, .42, .33, .034, lit=lit, key=("station", s, i))
                    if d == 0:                                    # a frame that stands out round the pane, a hood over it, and what has settled on its sill
                        for a, b, u, v in ((0, .37, 1.0, .08), (0, -.37, 1.0, .08), (-.46, 0, .08, .66), (.46, 0, .08, .66)):
                            k.box((a, b, .05), (u, v, .07), "moulded", (.20, .21, .22), .3, skip="-z")
                        k.box((0, .45, .08), (1.14, .035, .17), STEEL, _shade(t, .85), .35); k.box((0, -.43, .07), (1.06, .04, .14), "metal", GALV, .4); pillow(k, (0, -.41, .08), (.98, .11), k.rand((s, i, "sill"), .04, .10), f"sill{s}{i}"); pillow(k, (0, .467, .08), (1.1, .15), .05, f"hood{s}{i}")
                        k.icicles((-.52, .435, .16), (.52, .435, .16), .16, f"hood{s}{i}", .08, .5)
        with k.at((0, y0, -L / 2 - .01), yaw=180):
            k.box((0, 1.12, .03), (1.02, 2.05, .08), "moulded", (.16, .17, .18), .3); k.box((0, 1.12, .07), (.88, 1.9, .05), STEEL, PALE, .3); k.panel((-.16, 1.45, .10), (.16, 1.45, .10), (-.16, 1.80, .10), "glass", (.95, .70, .40) if lit else (.07, .10, .13), .75 if lit else 0); k.box((.34, 1.1, .12), (.05, .26, .04), "metal", GALV, .3)
            k.box((0, 2.42, .30), (1.3, .06, .62), STEEL, _shade(t, .8), .3); k.box((0, -.03, .62), (1.5, .06, 1.2), "metal", GALV, .4)
            if y0 > .3:
                m = max(1, int(y0 / .24))
                for i in range(m):
                    k.box((0, y0 - .03 - (i + 1) * y0 / (m + 1), 1.32 + i * .27), (1.1, .04, .26), "metal", GALV, .4)
                    if d == 0:
                        side = k.rand((i, "side"), .22, .32) * (1 if i % 2 else -1); pillow(k, (side, y0 - .01 - (i + 1) * y0 / (m + 1), 1.33 + i * .27), (.42, .22), k.rand((i, "step"), .03, .08), f"step{i}")
                for s in (-1, 1):
                    k.beam((s * .56, y0 - .05, 1.2), (s * .56, -.1, 1.35 + m * .27), .05, .16, "metal", GALV, .4); k.rail([(s * .7, 0, .1), (s * .7, 0, 1.15)], 1.05); k.pipe([(s * .58, y0 + 1.0, 1.2), (s * .58, .9, 1.35 + m * .27), (s * .58, -.1, 1.35 + m * .27)], .024, "metal", GALV, .4, _lod(k, 7, 3))
    if legs > .3:
        for z in np.linspace(-L / 2 + 1, L / 2 - 1, max(2, int(L / 4) + 1)):
            for s in (-1, 1):
                x = s * (w - .5); k.cylinder((x, -.9, z), (x, y0 + .1, z), .11, "metal", GALV, .4, _lod(k, 12, 6, 4)); k.box((x, -.02, z), (.8, .10, .8), "metal", GALV, .45)
                if d == 0:
                    k.cylinder((x, y0 * .35, z), (x, y0 * .55, z), .15, STEEL, (.80, .58, .12), .3, 12)
            if d < 2 and legs > .9:
                k.pipe([(-w + .5, .15, z), (w - .5, y0 - .1, z)], .03, "metal", GALV, .4, _lod(k, 6, 3))
    else:
        k.box((0, -.45, 0), (W - .5, 1.1, L - .5), "concrete", CONC, .5)
    if d < 2:
        k.cylinder((w - .7, y0 + H - .1, L * .28), (w - .7, y0 + H + .75, L * .28), .07, "metal", GALV, .5, _lod(k, 9, 5)); k.lathe([(.07, 0), (.14, .05), (0, .16)], "metal", GALV, .5, _lod(k, 9, 5), (w - .7, y0 + H + .76, L * .28)); k.box((-.5, y0 + H + .16, L * .1), (.9, .36, .7), STEEL, PALE, .3)
    if d == 0:
        _fittings(k, L, W, H, y0, t, legs)
    # The wind has thinned the snow on its own side of the roof, and piled up what it carried behind the cabin.
    if d < 2:
        X, Z = np.meshgrid(np.linspace(-w + .14, w - .14, (17, 5)[d]), np.linspace(L / 2 - .30, -L / 2 + .30, (int(L * 5), int(L))[d])); edge = np.minimum(w - .14 - np.abs(X), L / 2 - .30 - np.abs(Z)); lie = .02 + .14 * noise(k, "roof", X / 1.3 + 50, Z / 1.9 + 50) + .05 * noise(k, "roof2", X / .35 + 50, Z / .5 + 50) + .10 * X / w - .05
        lie = np.where(lie > 0, lie * smooth(-.02, .30, edge), lie); base = y0 + H - .012 - .20 * np.clip((np.abs(X) - w + .34) / .2, 0, 1) ** 2 * .5; cut(k, np.stack([X, base + lie + .012, Z], -1), np.stack([X, base - .01, Z], -1), lie + .001)
    k.icicles((-w + .05, y0 + .15, -L / 2 + .4), (-w + .05, y0 + .15, L / 2 - .4), .3, "eave", cover=.4); k.icicles((w - .05, y0 + .15, -L / 2 + .4), (w - .05, y0 + .15, L / 2 - .4), .4, "eave2", cover=.55)
    far = .9 + legs * .9; drift(k, [(w + far * .4, 0, -L / 2 + .5), (w + far * .6, 0, 0), (w + far * .4, 0, L / 2 - .2)], 1.5 + legs * .5, .30 + .12 * legs, "lee"); drift(k, [(-w - .2, 0, -L * .3), (-w - .1, 0, L * .35)], 1.1, .20, "wind")


def _fittings(k, L, W, H, y0, t, legs):
    """What makes a cabin work: bearers under it, a cable tray, vents, a rail and a hatch on the roof, lamps."""
    w, top = W / 2, y0 + H
    if legs > .3:
        for s in (-1, 1):
            k.box((s * (w - .5), y0 - .09, 0), (.14, .20, L - .5), STEEL, (.30, .32, .34), .45)
        for z in np.arange(-L / 2 + .6, L / 2 - .4, 1.1):
            k.box((0, y0 - .05, z), (W - .9, .12, .08), STEEL, (.30, .32, .34), .45)
    y = y0 + .34; k.box((w + .06, y, .2), (.10, .05, L - 1.3), "metal", GALV, .4)                       # the tray, with cables that leave it for the ground
    for i, c in enumerate((BLACK, (.50, .24, .08), BLACK)):
        k.pipe([(w + .04 + .03 * i, y + .04, -L / 2 + .9), (w + .04 + .03 * i, y + .045, L / 2 - .7 + .05 * i), (w + .07 + .03 * i, y - .1, L / 2 - .5), (w + .10 + .04 * i, .05, L / 2 - .35 + .1 * i), (w + .9, .0, L / 2 + .5 + .1 * i), (w + 2.0, -.06, L / 2 + .9)], .016, "moulded", c, .4, 6)
    for s in (-1, 1):                                                    # lifting eyes at the corners, and a low rail along both edges of the roof
        for z in (-L / 2 + .45, L / 2 - .45):
            k.pipe([(s * (w - .12), top - .14, z - .06), (s * (w - .08), top + .02, z - .06), (s * (w - .08), top + .02, z + .06), (s * (w - .12), top - .14, z + .06)], .016, "metal", GALV, .4, 6)
    k.rail([(-w + .32, top - .03, -L / 2 + .5), (-w + .32, top - .03, L / 2 - .5)], .55, 1.4, bars=1, radius=.018)
    k.box((.35, top + .07, -L * .22), (.75, .20, .75), STEEL, _shade(t, .9), .35); pillow(k, (.35, top + .17, -L * .22), (.72, .72), .12, "hatch")
    for i, z in enumerate((-L * .36, L * .40)):                        # cowls
        k.cylinder((-.5, top - .05, z), (-.5, top + .28, z), .085, "metal", GALV, .45, 12); k.lathe([(.15, .0), (.16, .05), (.10, .13), (0, .16)], "metal", GALV, .45, 14, (-.5, top + .26, z)); pillow(k, (-.5, top + .40, z), (.2, .2), .07, f"cowl{i}")
    k.pipe([(w - .3, top - .05, L / 2 - .5), (w - .3, top + 1.9, L / 2 - .5)], .014, "metal", GALV, .4, 5); k.box((w - .3, top + .35, L / 2 - .5), (.16, .22, .12), "moulded", (.78, .79, .78), .3)
    with k.at((0, y0, -L / 2 - .01), yaw=180):                          # a lamp by the door, hinges, a grip and a cabinet
        k.box((.74, 2.05, .07), (.14, .20, .12), "moulded", (.18, .19, .20), .3); k.panel((.69, 1.97, .131), (.79, 1.97, .131), (.69, 2.11, .131), "glass", (1, .86, .62), .9); k.pipe([(-.64, .75, .05), (-.64, .75, .13), (-.64, 1.55, .13), (-.64, 1.55, .05)], .016, "metal", GALV, .4, 6)
        for y in (.45, 1.1, 1.75):
            k.box((-.46, y, .11), (.05, .14, .04), "metal", GALV, .4)
        k.box((1.05, 1.15, .09), (.42, .62, .18), "moulded", (.72, .74, .74), .3); k.pipe([(1.05, .84, .09), (1.05, .05, .07)], .02, "metal", GALV, .4, 6); pillow(k, (1.05, 1.46, .09), (.40, .17), .07, "cabinet"); pillow(k, (0, 2.45, .30), (1.26, .58), .14, "porch"); k.icicles((-.64, 2.40, .60), (.64, 2.40, .60), .24, "porch", .08, .6)


@family("Radome", ("exploration", "settlement"), radius=(1.0, 8.0), stand=(.3, 6.0))
def radome(k, radius=2.4, stand=1.6):
    """White faceted ball over an antenna, on a round stand."""
    R, d = radius, k.detail; y = stand + R * .82; m = _lod(k, 11, 7, 4); n = _lod(k, 20, 11, 6); a = np.linspace(-.96, np.pi / 2, m); prof = [(R * np.cos(q) if i < m - 1 else 0, y + R * np.sin(q)) for i, q in enumerate(a)]
    k.lathe(prof, "moulded", (.88, .89, .89), .2, n, crease=8 if d == 0 else 40); base = R * np.cos(.96); k.lathe([(base * 1.14, -.9), (base * 1.14, stand - .08), (base * 1.2, stand - .08), (base * 1.2, stand + .04), (base * .9, stand + .04)], "concrete" if stand < 1 else STEEL, CONC if stand < 1 else (.62, .64, .65), .35, _lod(k, 24, 11, 6))
    if d == 0:
        for i in range(1, m - 1):                                     # joints between the panels
            r, h = prof[i]; k.pipe([(r * 1.002 * np.cos(q), h, r * 1.002 * np.sin(q)) for q in np.arange(n) * 2 * np.pi / n], .014, "moulded", (.66, .68, .69), .3, 4, closed=True)
        for j in range(n):
            q = j * 2 * np.pi / n; k.pipe([(r * 1.002 * np.cos(q), h, r * 1.002 * np.sin(q)) for r, h in prof[:-1]], .012, "moulded", (.66, .68, .69), .3, 4, caps=False)
    if stand >= 1 and d < 2:
        with k.at((0, 0, -base * 1.16), yaw=180):
            k.box((0, min(stand, 2.1) * .48, 0), (.85, min(stand, 2.1) * .9, .08), STEEL, (.35, .37, .39), .3)
    drift(k, [(base * 1.3 * np.cos(q), 0, base * 1.3 * np.sin(q)) for q in np.linspace(0, np.pi, 9)], .9, .3, "lee")


@family("Dish antenna", ("exploration", "settlement", "puzzle"), radius=(.5, 8.0), aim=(5.0, 85.0))
def dish(k, radius=1.8, aim=35.0):
    """Aimed towards -Z, `aim` degrees above the horizon."""
    R, d = radius, k.detail; y = R * 1.05 + .5; n, m = _lod(k, 36, 14, 7), _lod(k, 9, 4, 2); r = np.linspace(0, R, m); bowl = lambda q: q * q / (R * 1.7)
    k.cylinder((0, -.9, .0), (0, y - R * .18, .0), .07 + .07 * R, STEEL, PALE, .3, _lod(k, 16, 8, 5), top=.05 + .05 * R); k.lathe([(0, -.35), (.5 * R, -.35), (.5 * R, .06), (0, .06)], "concrete", CONC, .5, _lod(k, 16, 8, 4))
    with k.at((0, y, 0), yaw=180, pitch=-aim):
        k.lathe([(q, bowl(q)) for q in r], "moulded", (.86, .87, .87), .2, n, (0, 0, R * .14), (0, 0, 1)); back = [(q, bowl(q) - .025 * R) for q in r]
        g = lambda prof: np.array([[(q * np.cos(u), q * np.sin(u), R * .14 + h) for u in np.arange(n) * 2 * np.pi / n] for q, h in prof]); k.grid(g(back)[:, ::-1], "moulded", (.70, .72, .72), .25, close=True); k.grid(g([(R, bowl(R) - .025 * R), (R * 1.012, bowl(R)), (R, bowl(R))]), "moulded", (.60, .62, .62), .25, close=True)
        k.box((0, 0, R * .02), (.34 * R, .42 * R, .26 * R), STEEL, (.60, .62, .63), .3); focus = np.array([0, 0, R * .14 + R * .62])
        for i in range(3):
            u = i * 2 * np.pi / 3 + np.pi / 2; k.pipe([(R * .82 * np.cos(u), R * .82 * np.sin(u), R * .14 + bowl(R * .82)), focus], .012 * R, "metal", GALV, .3, _lod(k, 6, 3, 3), caps=False)
        k.cylinder(focus - (0, 0, .06 * R), focus + (0, 0, .10 * R), .07 * R, "moulded", (.30, .32, .34), .3, _lod(k, 14, 7, 4))
        if d == 0:
            for i in range(12):
                u = i * np.pi / 6; k.grid(np.array([[(q * np.cos(u), q * np.sin(u), R * .14 + bowl(q) - .025 * R - e * .10 * R * (1 - q / R)) for q in r[1:]] for e in (0, 1)]), "metal", GALV, .3, both=True)
    if d == 0:
        k.box((.16 * R, 1.0, .10 * R), (.3, .45, .22), STEEL, PALE, .3); k.pipe([(.16 * R, .8, .1 * R), (.2 * R, .1, .12 * R), (.5 * R, .02, .3 * R)], .018, "moulded", BLACK, .4, 6)
    drift(k, [(-.5 * R, 0, .4 * R), (.5 * R, 0, .4 * R)], .8, .25, "lee")


@family("Wind turbine", ("settlement", "exploration", "driving"), height=(3.0, 60.0), blades=(2, 5), turn=(.0, 120.0))
def wind_turbine(k, height=12.0, blades=3, turn=15.0):
    """Faces the wind from -Z. The blades stand still, `turn` degrees round."""
    H, d = height, k.detail; R = H * .36; r = .012 * H + .03; k.cylinder((0, -1.2, 0), (0, H, 0), r * 1.9, STEEL, PALE, .3, _lod(k, 20, 9, 5), top=r); k.lathe([(0, -1.0), (r * 4, -1.0), (r * 4, .1), (r * 2, .14)], "concrete", CONC, .5, _lod(k, 16, 8, 5))
    _loft(k, [(-r * 2.6, 0, H + r, r * .9, r * .9), (-r * 1.5, 0, H + r, r * 1.3, r * 1.3), (r * 2.5, 0, H + r, r * 1.25, r * 1.25), (r * 4, 0, H + r, r * .7, r * .8)], STEEL, PALE, .25, _lod(k, 18, 9, 5), 3); hub = np.array([0, H + r, -r * 3.4]); k.lathe([(r * 1.0, -r * .9), (r * .95, 0), (r * .55, r * .9), (0, r * 1.25)], "moulded", (.70, .18, .12), .2, _lod(k, 16, 8, 5), hub, (0, 0, -1))
    for i in range(blades):
        with k.at(hub, roll=turn + i * 360 / blades):
            s = np.linspace(.02, 1, _lod(k, 13, 5, 3)); chord = R * (.085 * np.sin(np.clip(s * 5, 0, 1) * np.pi / 2) * (1 - .78 * s) + .012); twist = np.radians(28 * (1 - s) ** 2 + 3); m = _lod(k, 12, 6, 4); u = np.arange(m) * 2 * np.pi / m
            g = np.array([[(c * (np.cos(q) * .5 + .18) * np.cos(t) - c * .11 * np.sin(q) * (1.3 + np.cos(q)) * np.sin(t), z * R, c * (np.cos(q) * .5 + .18) * np.sin(t) + c * .11 * np.sin(q) * (1.3 + np.cos(q)) * np.cos(t)) for q in u] for z, c, t in zip(s, chord, twist)])
            k.grid(g[:, ::-1], "moulded", (.86, .87, .87), .2, 60, close=True); k.poly(g[-1][::-1], "moulded", (.70, .18, .12), .2)
    if d == 0:
        with k.at((0, .1, -r * 1.95), yaw=180):
            k.box((0, .95, 0), (min(.7, r * 2), 1.7, .05), STEEL, (.55, .57, .58), .3)
    drift(k, [(-r * 4, 0, r * 4), (r * 4, 0, r * 4)], 1.2, .35, "lee")


@family("Solar array", ("settlement", "exploration", "survival"), panels=(1, 12), tilt=(15.0, 80.0))
def solar_array(k, panels=4, tilt=55.0):
    """Faces -Z, steep enough to shed the snow."""
    w, h, d = 1.05, 2.0, k.detail; W = panels * (w + .03); t = np.radians(tilt); low = .55
    with k.at((0, low + h / 2 * np.sin(t), 0), pitch=90 - tilt):
        for i in range(panels):
            x = -W / 2 + (i + .5) * (w + .03); k.box((x, 0, 0), (w, h, .04), "metal", (.50, .51, .52), .2, skip="-z", cell=9); k.panel((x + w / 2 - .02, -h / 2 + .02, -.021), (x - w / 2 + .02, -h / 2 + .02, -.021), (x + w / 2 - .02, h / 2 - .02, -.021), "solar", (1, 1, 1), .15)
            if d == 0:
                k.box((x, h * .32, .035), (.16, .12, .03), "moulded", BLACK, .2)
        for y in (-h * .28, h * .28):
            k.box((0, y, .05), (W, .06, .06), "metal", GALV, .3, cell=99)
    dz = h * .28 * np.cos(t); dy = h * .28 * np.sin(t); mid = low + h / 2 * np.sin(t)
    for x in np.linspace(-W / 2 + .3, W / 2 - .3, max(2, panels // 2 + 1)):
        k.pipe([(x, -.9, -dz + .06), (x, mid - dy, -dz + .06)], .035, "metal", GALV, .35, _lod(k, 8, 4, 3)); k.pipe([(x, -.9, dz + .08), (x, mid + dy, dz + .08)], .035, "metal", GALV, .35, _lod(k, 8, 4, 3))
        if d < 2:
            k.pipe([(x, .15, -dz + .06), (x, mid + dy - .1, dz + .08)], .02, "metal", GALV, .35, _lod(k, 6, 3))
    drift(k, [(-W / 2, 0, .2), (W / 2, 0, .2)], .9, .28, "lee")


@family("Weather mast", ("exploration", "survival"), height=(2.0, 20.0))
def weather_mast(k, height=6.0):
    """Lattice mast with cups, vane, screen and guys."""
    H, d = height, k.detail; _truss(k, (0, -.9, 0), (0, H, 0), .26, .26, max(8, int(H / .4)), GALV, chord=.016, lace=.008); k.box((0, H, 0), (1.7, .05, .05), "metal", GALV, .35)
    for i in range(3):                                                # cups
        a = i * 2 * np.pi / 3; c = np.array([.8 + .15 * np.cos(a), H + .32, .15 * np.sin(a)]); k.pipe([(.8, H + .32, 0), c], .006, "metal", GALV, .3, _lod(k, 5, 3, 3)); k.lathe([(.045, 0), (.04, .025), (.02, .042), (0, .046)], "moulded", BLACK, .2, _lod(k, 12, 6, 3), c, (np.sin(a), 0, -np.cos(a)))
    k.pipe([(.8, H, 0), (.8, H + .34, 0)], .014, "metal", GALV, .3, _lod(k, 7, 3, 3)); k.pipe([(-.8, H, 0), (-.8, H + .28, 0)], .014, "metal", GALV, .3, _lod(k, 7, 3, 3)); k.pipe([(-.8, H + .3, -.28), (-.8, H + .3, .22)], .010, "metal", GALV, .3, _lod(k, 6, 3, 3)); k.box((-.8, H + .30, .26), (.012, .16, .18), "moulded", (.75, .2, .1), .2)
    y = min(2.0, H * .5)
    for i in range(_lod(k, 7, 4, 1)):                                 # the white screen of plates round the thermometer
        m = _lod(k, 7, 4, 1); k.lathe([(.05, .0), (.13, -.01), (.12, .02), (.04, .035)] if m > 1 else [(0, 0), (.12, 0), (.12, .28), (0, .28)], "moulded", (.88, .88, .87), .2, _lod(k, 16, 8, 5), (0, y + i * .28 / m, -.42))
    k.pipe([(0, y + .14, -.13), (0, y + .14, -.40)], .014, "metal", GALV, .3, _lod(k, 6, 3, 3)); k.box((0, 1.1, .24), (.40, .5, .2), "moulded", (.80, .81, .80), .25)
    for i in range(3) if d < 2 else ():
        a = i * 2 * np.pi / 3 + .5; c, s = np.cos(a), np.sin(a); k.pipe([(c * .12, H * .88, s * .12), (c * H * .45, -.02, s * H * .45)], _lod(k, .005, .010), "metal", (.5, .5, .5), .4, _lod(k, 4, 3), caps=False); k.box((c * H * .45, -.1, s * H * .45), (.3, .3, .3), "concrete", CONC, .5)
    drift(k, [(-.4, 0, .3), (.4, 0, .3)], .7, .2, "foot")


@family("Pipeline", ("settlement", "platformer", "driving"), shape=("straight", "corner", "riser"), length=(2.0, 20.0), radius=(.08, 1.0), colour=COLOUR)
def pipeline(k, shape="straight", length=6.0, radius=.25, colour="grey"):
    """Starts at -Z, on sleepers. `corner` turns to +X, `riser` lifts to pass over a road; lay the next one where its flange ends."""
    L, R, d = length, radius, k.detail; y = R + .45; t = PALETTE[colour]; s = R * 2.6; a = np.linspace(0, np.pi / 2, _lod(k, 8, 4, 2))
    if shape == "straight":
        p = [(0, y, -L / 2), (0, y, L / 2)]
    elif shape == "corner":
        p = [(0, y, -L / 2)] + [(s * (1 - np.cos(q)), y, -s + s * np.sin(q)) for q in a] + [(L / 2, y, 0)]
    else:
        up = 4.6; p = [(0, y, -L / 2)]; z = L / 2 * .62
        p += [(0, y + s * (1 - np.cos(q)), -z - s + s * np.sin(q)) for q in a] + [(0, y + up - s + s * np.sin(q), -z + s * (1 - np.cos(q))) for q in a]; p += [(0, b, -c) for _, b, c in p[::-1]]
    n = _lod(k, 22, 10, 5); k.pipe(p, R, STEEL, t, .35, n)
    for q, f in ((p[0], np.subtract(p[1], p[0])), (p[-1], np.subtract(p[-1], p[-2]))) if d < 2 else ():
        q = np.array(q, float); f = f / np.linalg.norm(f); sign = 1 if np.allclose(q, p[0]) else -1
        k.cylinder(q, q + f * sign * .07, R * 1.38, "metal", GALV, .4, n)
        if d == 0:
            e1 = np.array([0, 1.0, 0]); e2 = np.cross(f, e1)
            for i in range(8):
                c = q + (e1 * np.cos(i * np.pi / 4) + e2 * np.sin(i * np.pi / 4)) * R * 1.2 + f * sign * .07; k.cylinder(c, c + f * sign * .035, .02 + .03 * R, "metal", (.45, .42, .40), .6, 6)
    spots = [(0, z, 0) for z in np.linspace(-L / 2 + .5, L / 2 - .5, max(2, int(L / 3) + 1))] if shape == "straight" else [(0, -L / 2 + .5, 0), (L / 2 - .5, 0, 90)] if shape == "corner" else [(0, -L / 2 + .45, 0), (0, L / 2 - .45, 0)]
    for x, z, yaw in spots:
        with k.at((x, 0, z), yaw=yaw):
            k.box((0, (.45 - .95) / 2, 0), (R * 3 + .3, 1.4, .30), "concrete", CONC, .5); k.box((0, .45 + R * .25, 0), (R * 2.3, R * .5, .12), "metal", GALV, .4)
            if d == 0:
                k.pipe([(R * 1.02 * np.cos(q), y + R * 1.02 * np.sin(q), 0) for q in np.linspace(-.3, np.pi + .3, 13)], .02, "metal", GALV, .4, 5)


@family("Walkway", ("platformer", "settlement", "adventure"), length=(1.5, 20.0), width=(.6, 3.0), height=(.3, 10.0), rail=("both", "left", "none"))
def walkway(k, length=5.0, width=1.2, height=1.4, rail="both"):
    """Steel grating along Z at `height`, on posts."""
    L, W, H, d = length, width, height, k.detail
    if d == 0:
        for z in np.arange(-L / 2 + .05, L / 2, .1):
            k.box((0, H - .02, z), (W - .1, .03, .012), "metal", GALV, .4, cell=9)
        for x in np.linspace(-W / 2 + .1, W / 2 - .1, int(W / .09)):
            k.box((x, H - .018, 0), (.006, .034, L), "metal", GALV, .4, cell=9, skip="-y")
    else:
        k.box((0, H - .02, 0), (W - .1, .035, L), "metal", _shade(GALV, .8), .45, cell=99)
    for s in (-1, 1):
        k.box((s * (W / 2 - .03), H - .07, 0), (.06, .18, L), "metal", GALV, .4, cell=_lod(k, 1.6, 9, 99))
        for z in np.linspace(-L / 2 + .2, L / 2 - .2, max(2, int(L / 2.5) + 1)):
            k.box((s * (W / 2 - .06), (H - .1 - .95) / 2, z), (.08, H + .85, .08), "metal", GALV, .4)
        if rail == "both" or (rail == "left" and s < 0):
            k.rail([(s * (W / 2 - .03), H, -L / 2), (s * (W / 2 - .03), H, L / 2)], 1.1, 1.5)
    if d < 2 and H > 1:
        for z in np.linspace(-L / 2 + .2, L / 2 - .2, max(2, int(L / 2.5) + 1)):
            k.pipe([(-W / 2 + .06, .1, z), (W / 2 - .06, H - .2, z)], .018, "metal", GALV, .4, _lod(k, 6, 3))


# Fictional outdoor equipment conditions, not measured service histories.
_GENERATOR_CONDITIONS = {
    "new": WeatheringProfile(0),
    "maintained": WeatheringProfile(12, exposure=.75, maintenance=.70, salt=.20, contact=.15),
    "aged": WeatheringProfile(35, exposure=.90, maintenance=.20, salt=.45, contact=.40),
}


@family("Generator", ("settlement", "survival", "puzzle"), colour=COLOUR, running=bool,
        condition=("legacy", "new", "maintained", "aged"))
def generator(k, colour="yellow", running=True, condition="legacy"):
    """Set in a hood on a skid, with its panel at the front; the lamps burn when `running`."""
    if condition == "legacy":
        _generator(k, colour, running)
        return
    if condition not in _GENERATOR_CONDITIONS:
        raise ValueError(f"unknown generator condition {condition!r}")
    with k.using(weathering=_GENERATOR_CONDITIONS[condition]):
        _generator(k, colour, running)


def _generator(k, colour, running):
    d = k.detail; t = PALETTE[colour]; k.box((0, .08, 0), (1.15, .2, 2.5), STEEL, (.12, .12, .13), .5); _loft(k, [(-1.2, 0, .86, .52, .66), (-1.14, 0, .86, .55, .69), (1.14, 0, .86, .55, .69), (1.2, 0, .86, .52, .66)] if d < 2 else [(-1.2, 0, .86, .55, .69), (1.2, 0, .86, .55, .69)], STEEL, t, .35, _lod(k, 36, 16, 8), 12, 30)
    if d < 2:
        for s in (-1, 1):
            for z in (-.55, .55):
                k.box((s * .552, .85, z), (.02, 1.0, .92), STEEL, _shade(t, .9), .35)
                for i in range(7 if d == 0 else 0):
                    k.box((s * .568, .55 + i * .07, z), (.018, .028, .6), "moulded", BLACK, .4)
        k.cylinder((.25, 1.5, .8), (.25, 1.95, .8), .055, "metal", (.35, .32, .30), .8, _lod(k, 12, 6)); k.box((0, 1.0, -1.21), (.6, .5, .04), "moulded", (.10, .11, .12), .2)
        for i, c in enumerate(((.2, 1, .3), (1, .6, .1), (1, .15, .1))):
            on = running and i == 0; k.cylinder((-.18 + i * .18, 1.12, -1.23), (-.18 + i * .18, 1.12, -1.245), .03, "glass" if on else "moulded", c if on else _shade(c, .3), .95 if on else .2, _lod(k, 10, 5))
        for x in (-.15, .15) if d == 0 else ():
            k.cylinder((x, .92, -1.23), (x, .92, -1.242), .065, "moulded", (.85, .85, .82), .2, 16)
        k.pipe([(.3, .4, -1.2), (.34, .05, -1.4), (.8, .02, -1.7)], .03, "moulded", BLACK, .4, _lod(k, 7, 3))
        k.pipe([(-.4, 1.54, 0), (-.4, 1.66, 0), (.4, 1.66, 0), (.4, 1.54, 0)], .022, "metal", GALV, .4, _lod(k, 7, 3))
    k.box((0, -.4, 0), (1.5, .85, 2.9), "concrete", CONC, .5); pillow(k, (0, 1.53, 0), (1.0, 2.2), .07, "top"); drift(k, [(.7, 0, -1), (.75, 0, 1.2)], .7, .25, "lee")


@family("Beacon", ("exploration", "boating", "adventure", "puzzle"), height=(.8, 15.0), colour=COLOUR, lit=bool)
def beacon(k, height=3.2, colour="red", lit=True):
    """Striped post with a lamp on top."""
    H, d = height, k.detail; r = .05 + .03 * H; n = _lod(k, 20, 9, 5); m = max(2, int(round(H / (r * 5)))) if d < 2 else 3; t = PALETTE[colour]; k.box((0, -.4, 0), (r * 5, .95, r * 5), "concrete", CONC, .5)
    for i in range(m):
        a, b = i / m * H, (i + 1) / m * H; q = lambda y: r * (1 - .3 * y / H); k.lathe([(q(a), a), (q(b), b)], STEEL, t if i % 2 == 0 else PALE, .35, n)
    k.lathe([(r * .7, H), (r * 1.5, H + .02), (r * 1.5, H + .06), (0, H + .06)], "metal", GALV, .4, n); lamp = r * 1.0; k.lathe([(lamp, H + .06), (lamp, H + .06 + lamp * 1.8), (lamp * .6, H + .06 + lamp * 2.2)], "glass", tuple(min(1, c * 1.6 + .1) for c in t) if lit else _shade(t, .5), .95 if lit else .05, n); k.lathe([(lamp * 1.15, 0), (lamp * 1.1, lamp * .25), (0, lamp * .6)], "metal", GALV, .4, n, (0, H + .06 + lamp * 2.1, 0))
    if d == 0:
        for i in range(6):
            a = i * np.pi / 3; k.pipe([(lamp * 1.25 * np.cos(a), H + .05, lamp * 1.25 * np.sin(a)), (lamp * 1.25 * np.cos(a), H + .06 + lamp * 2.15, lamp * 1.25 * np.sin(a))], .008 + .002 * H, "metal", GALV, .4, 5)
    drift(k, [(-r * 4, 0, r * 2.5), (r * 4, 0, r * 2.5)], .6, .18, "lee")


@family("Floodlight", ("settlement", "racing", "sports", "driving"), height=(2.0, 15.0), lamps=(1, 6), lit=bool)
def floodlight(k, height=6.0, lamps=3, lit=True):
    """Shines towards -Z and down. The light itself is the game's."""
    H, d = height, k.detail; r = .04 + .008 * H; k.cylinder((0, -.95, 0), (0, H, 0), r * 1.5, "metal", GALV, .4, _lod(k, 14, 7, 4), top=r); W = (lamps - 1) * .62; k.box((0, H, 0), (W + .3, .08, .08), "metal", GALV, .4, cell=9); k.box((0, -.05, 0), (r * 8, .3, r * 8), "concrete", CONC, .5)
    for i in range(lamps):
        with k.at((-W / 2 + i * .62, H + .22, -.05), yaw=k.rand(i, -9, 9), pitch=-28):
            k.box((0, 0, 0), (.50, .36, .10), "moulded", (.14, .15, .16), .3); k.panel((.22, -.15, -.052), (-.22, -.15, -.052), (.22, .15, -.052), "glass", (1, .95, .84) if lit else (.3, .32, .33), .98 if lit else 0)
            if d == 0:
                for j in range(7):
                    k.box((-.21 + j * .07, 0, .075), (.012, .32, .06), "moulded", (.14, .15, .16), .3)
                k.pipe([(-.27, 0, 0), (-.27, -.2, .02), (.27, -.2, .02), (.27, 0, 0)], .014, "metal", GALV, .4, 5)
    if d == 0:
        k.box((0, 1.3, -r * 1.6), (.2, .32, .12), "moulded", (.62, .63, .62), .3)
    drift(k, [(-.5, 0, .2), (.5, 0, .2)], .7, .2, "foot")


@family("Landing pad", ("exploration", "settlement", "adventure"), radius=(2.0, 15.0), colour=COLOUR)
def landing_pad(k, radius=6.0, colour="yellow"):
    """Level deck 0.35 m above the ground with a ring, an H and edge lamps."""
    R, d = radius, k.detail; n = _lod(k, 48, 20, 8); y = .35; k.lathe([(R, -.9), (R, y - .04), (R * .995, y), (0, y)] if d == 0 else [(R, -.9), (R, y), (0, y)], "concrete", (.52, .53, .54), .45, n); ring = lambda a, b, h, tint: k.grid(np.array([[(q * np.cos(u), y + h, -q * np.sin(u)) for u in np.arange(n) * 2 * np.pi / n] for q in (b, a)]), "moulded", tint, .45, close=True)
    ring(R * .78, R * .84, .004, PALETTE[colour])
    for x, z, w, h in ((-.2, 0, .09, .62), (.2, 0, .09, .62), (0, 0, .32, .09)):
        k.box((x * R, y, z), (w * R, .012, h * R), "moulded", (.86, .86, .84), .45, skip="-y", cell=99)
    for i in range(12) if d < 2 else ():
        a = i * np.pi / 6 + .26; c = (R * .95 * np.cos(a), y, R * .95 * np.sin(a)); k.cylinder(c, (c[0], y + .10, c[2]), .07, "moulded", BLACK, .3, _lod(k, 10, 5)); k.lathe([(.055, 0), (.05, .05), (0, .07)], "glass", (.25, 1, .45), .9, _lod(k, 10, 5), (c[0], y + .10, c[2]))
    drift(k, [(R * 1.05 * np.cos(u), 0, R * 1.05 * np.sin(u)) for u in np.linspace(.2, np.pi - .2, 13)], 1.3, .42, "lee")
