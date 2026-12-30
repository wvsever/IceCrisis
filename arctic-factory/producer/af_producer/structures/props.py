"""Stub."""
from .kit import Part


def test(k):
    """One of everything the kit draws."""
    k.box((0, 2, 0), (6, 4, 4), "painted-boards", (.62, .1, .08), skip="-z")
    k.panel((3, 0, -2), (-3, 0, -2), (3, 4, -2), "painted-boards", (.62, .1, .08), holes=[(1, 1, 2.2, 2.4), (4, 1, 5, 2.4)])
    k.prism([(-3, 4), (3, 4), (0, 6)], -2, 2, "roofing", (.2, .2, .22))
    k.cylinder((6, 0, 0), (6, 5, 0), 1.5, "painted-steel", (.9, .9, .88), sides=24)
    k.pipe([(8, 0, 0), (8, 3, 0), (10, 4, 0), (10, 4, 3)], .2, "metal")
    k.beam((-5, 0, 0), (-7, 4, 1), .3, .2, "timber")
    k.rail([(-4, 0, 3), (4, 0, 3)])
    with k.mirror("x"):
        k.lathe([(0, 0), (1, 0), (1.2, .5), (.6, 2), (0, 2.4)], "moulded", (.9, .4, .1), base=(10, 0, 0))
    k.poly([(-4, 0.1, 6), (0, 0.1, 6), (0, 0.1, 5), (2, 0.1, 5), (2, 0.1, 3.5), (-4, 0.1, 3.5)], "concrete")
    k.pipe([(12, 1, 0), (14, 1, 0), (14, 1, 2), (12, 1, 2)], .15, "moulded", (.1, .1, .1), closed=True)


PARTS = (Part("props_test", "Kit test", "land", test),)
