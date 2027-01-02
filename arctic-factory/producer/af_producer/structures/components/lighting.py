"""Lamps and flags that quays and bridges share. Each stands on Y = 0 at the origin; the arm of a lamp reaches along +X."""
import numpy as np
from ..harbour import GALV, _lod, _street_lamp

GLOW = (.92, .84, .66)


def lamp(k, style="street", height=5.2, key="", paint=None):
    """`paint` is the colour of the post; without it a post is galvanised."""
    if style == "street" and paint is None:
        return _street_lamp(k, 0, 0, 0, 0, height, key)
    d, H = k.detail, height; coat = ("painted-steel", paint, .3) if paint else ("metal", GALV, .35)
    k.lathe([(.11, 0), (.11, .12), (.075, .2), (.06, H), (0, H)] if d == 0 else [(.08, 0), (.06, H), (0, H)], *coat, _lod(k, 12, 6, 4))
    if style == "lantern":                                             # four panes under a small roof
        r = .17; k.box((0, H + .03, 0), (.30, .06, .30), *coat); k.box((0, H + .28, 0), (2 * r, .44, 2 * r), "glass", GLOW, .9)
        k.lathe([(.30, H + .50), (.30, H + .54), (.05, H + .74), (0, H + .76)], *coat, 4, turn=45)
        for x in (-r, r) if d == 0 else ():
            for z in (-r, r):
                k.box((x, H + .28, z), (.03, .46, .03), *coat)
    elif style == "globe":
        n = _lod(k, 8, 4, 3); q = np.linspace(-np.pi / 2, np.pi / 2, n + 1); k.lathe([(.22 * np.cos(a), H + .22 + .22 * np.sin(a)) for a in q], "glass", GLOW, .9, _lod(k, 16, 8, 5), crease=80)
        k.cylinder((0, H - .04, 0), (0, H + .05, 0), .11, *coat, _lod(k, 12, 6, 4))
    elif style == "floodlight":                                        # a high mast with a rack of lights
        k.box((.1, H + .05, 0), (.12, .12, 1.9), *coat)
        for z in (-.75, -.25, .25, .75) if d < 2 else (0,):
            with k.at((.24, H + .12, z), roll=-35):
                k.box((0, 0, 0), (.16, .34, .42 if d < 2 else 1.8), "moulded", (.12, .12, .13), .3); k.box((.085, 0, 0), (.012, .28, .36 if d < 2 else 1.7), "glass", GLOW, .9)
    else:                                                              # one or two straight arms
        for s in (-1, 1) if style == "twin" else (1,):
            k.pipe([(0, H - .5, 0), (s * .35, H, 0), (s * 1.3, H + .1, 0)], .035, *coat, _lod(k, 8, 4, 3)); k.box((s * 1.35, H + .1, 0), (.7, .09, .24), *coat)
            if d < 2:
                k.box((s * 1.38, H + .045, 0), (.5, .03, .18), "glass", GLOW, .9)


LAMPS = ("street", "straight", "twin", "lantern", "globe", "floodlight")


def banner(k, height, colours, kind="flag", key="", pole=(.86, .87, .87)):
    """Flag that flies towards +X, or a long banner that hangs beside its pole; its bands have the given colours."""
    d, H = k.detail, height; k.cylinder((0, 0, 0), (0, H, 0), .055, "painted-steel", pole, .2, _lod(k, 10, 6, 4), top=.035)
    flag = kind == "flag"; L, h = (H * .30, H * .19) if flag else (H * .13, H * .55); top = H - .12; n, m = _lod(k, 14, 6, 2), len(colours); turn = k.rand(key + "f", 0, 6)
    x = np.linspace(.05, .05 + L, n + 1); t = (x - .05) / L; z = (.14 if flag else .05) * L * t * np.sin(t * 6.5 + turn); drop = (.10 * h * t ** 2) if flag else 0 * t
    for i, c in enumerate(colours):
        a, b = top - h * i / m, top - h * (i + 1) / m; rows = np.stack([np.stack([x, y - drop, z], 1) for y in (b, a)])
        k.grid(rows, "moulded", c, .25, 60, both=True)
    if not flag:
        k.beam((0, top, 0), (L + .1, top, 0), .04, .04, "painted-steel", pole, .2)
