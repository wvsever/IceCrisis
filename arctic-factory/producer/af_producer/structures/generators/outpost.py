"""Outposts: a few separate structures on one site, joined by decks and heated tunnels. What stands there comes from other definitions."""
import numpy as np
from ..components import walls as w
from ..design import Flag, Finish, Number, component_type, component, generator, place
from ..harbour import _loft
from ..houses_snow import pillow
from ..design import Material


@component("deck", length=Number(1, 30, 6), width=Number(.8, 12, 2.4), height=Number(.3, 6, 1.6), railLeft=Flag(True), railRight=Flag(True), railFront=Flag(False), railBack=Flag(False), steps=Flag(False), finish=Material("deck"))
def deck(k, c, materials):
    """A platform along Z at `height`, on posts; `steps` go down from its front (-Z)."""
    L, W, H, d = c.length, c.width, c.height, k.detail
    n = int(W / .15) if d == 0 else 1
    for i in range(n):
        x = -W / 2 + (i + .5) * W / n; k.box((x, H - .03, 0), (W / n - (.012 if d == 0 else 0), .06, L), *c.finish, along="z")
    for s in (-1, 1):
        k.box((s * (W / 2 - .05), H - .17, 0), (.10, .22, L), *w.STEEL)
        for z in np.linspace(-L / 2 + .2, L / 2 - .2, max(2, int(round(L / 2.6)) + 1)):
            k.box((s * (W / 2 - .12), (H - 1.3) / 2, z), (.10, H + .9, .10), *w.STEEL, skip="+y")
    a, b = W / 2 - .05, L / 2 - .05
    for on, p, q in ((c.railLeft, (-a, H, -b), (-a, H, b)), (c.railRight, (a, H, -b), (a, H, b)), (c.railBack, (-a, H, b), (a, H, b)), (c.railFront, (-a, H, -b), (a, H, -b))):
        if on:
            k.rail([p, q], 1.05, 1.5)
    pillow(k, (-W * .1, H, L * .1), (W * .6, L * .7), .12, f"{c.id}snow")
    if c.steps:
        with k.at((0, 0, -L / 2), yaw=180):
            w.steps(k, 0, .02, H, min(W, 1.6), materials, steel=True)


@component("tunnel", length=Number(.5, 20, 3), width=Number(1.2, 4, 1.9), height=Number(1.9, 3.5, 2.2), level=Number(0, 6, 1.6), finish=Material("tunnel"))
def tunnel(k, c, materials):
    """A closed corridor along Z with its floor at `level`."""
    L, W, H, d = c.length, c.width / 2, c.height / 2, k.detail; n = (28, 12, 8)[d]; y = c.level + H
    _loft(k, [(-L / 2, 0, y, W, H), (L / 2, 0, y, W, H)], *c.finish, n, 7, 30)
    for z in np.linspace(-L / 2 + .12, L / 2 - .12, max(2, int(L / (.5, 1.5)[d]))) if d < 2 else ():
        _loft(k, [(z - .05, 0, y, W + .05, H + .05), (z + .05, 0, y, W + .05, H + .05)], *w.DARK, n, 7, 30)
    for z in np.linspace(-L / 2 + .4, L / 2 - .4, max(2, int(L / 3) + 1)):
        for s in (-1, 1):
            k.cylinder((s * W * .7, -1, z), (s * W * .7, c.level + .1, z), .07, *w.STEEL, (10, 6, 4)[d])
    pillow(k, (0, y + H - .03, 0), (W * 1.3, L - .2), .14, f"{c.id}snow")


@component("cable", length=Number(1, 40, 8), strands=Number(1, 4, 2, "strands"), sag=Number(0, 1, .05))
def cable(k, c, materials):
    """Cables that lie on the snow along Z."""
    for i in range(int(c.strands) if k.detail < 2 else 0):
        z = np.linspace(-c.length / 2, c.length / 2, (14, 5)[k.detail])
        k.pipe([(i * .09 + k.rand((c.id, i, j), -.16, .16), .03, q) for j, q in enumerate(z)], .018, "moulded", ((.06, .06, .065), (.62, .28, .07))[i % 2], .4, (6, 3)[k.detail])


@generator("outpost", parameters=dict(), materials=dict(deck=Finish("timber", (.72, .62, .50), .45), tunnel=Finish("painted-steel", (.78, .79, .78), .25), foundation=Finish("metal", (.7, .72, .73), .4)),
           components=("deck", "tunnel", "cable"), uses=("exploration", "survival", "settlement", "adventure"))
def outpost(k, parameters, components, materials):
    place(k, components, materials)
