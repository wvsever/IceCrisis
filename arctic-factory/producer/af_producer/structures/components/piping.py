"""Valves and flanges of pipework; shared by the tank generators."""
import numpy as np
from ..harbour import _torus

CAST = (.35, .37, .38)


def valve(k, centre, axis=(0, 0, 1), r=.1, wheel=(.55, .10, .08)):
    """Flanged gate valve with a hand wheel on top. Close views only."""
    if k.detail:
        return
    c, a = np.array(centre, float), np.array(axis, float)
    k.cylinder(c - a * r * 1.6, c + a * r * 1.6, r * 1.35, "painted-steel", CAST, .35, 12)
    for s in (-1, 1):
        k.cylinder(c + a * s * r * 1.6, c + a * s * r * 2.1, r * 1.9, "painted-steel", CAST, .35, 12)
    k.cylinder(c, c + (0, r * 4, 0), r * .55, "painted-steel", CAST, .35, 8)
    _torus(k, c + (0, r * 4, 0), (0, 1, 0), r * 1.7, r * .16, wheel, .35, sides=(14,), surface="painted-steel")
    for q in ((1, 0, 0), (0, 0, 1)):
        q = np.array(q) * r * 1.7; k.pipe([c + (0, r * 4, 0) - q, c + (0, r * 4, 0) + q], r * .13, "painted-steel", wheel, .35, 4, caps=False)


def flange(k, centre, axis, r, tint):
    if k.detail == 0:
        c, a = np.array(centre, float), np.array(axis, float) * .025; k.cylinder(c - a, c + a, r, "painted-steel", tint, .35, 14)
