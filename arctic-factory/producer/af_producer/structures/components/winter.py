"""Snow and ice that lies against a structure, as components of any generator."""
from ..design import List, Number, Point, Text, component
from ..harbour import _drift
from ..platforms import drift

KEY = Text("", r"^[a-z0-9-]{0,40}$")                            # of its chance, if that is not to follow from the ID


@component("snow-bank", points=List(Point(), 2, 30), width=Number(.2, 6, .75), height=Number(.05, 2, .3), key=KEY)
def snow_bank(k, c, materials):
    """Wind-laid drift on the ground along a path."""
    _drift(k, c.points, c.width, c.height, c.key or c.id)


@component("snow-sheet", size=Point(size=2), height=Number(.05, 1.5, .3), lean=Number(-1, 1, 0, "share; snow piled towards +z or -z"), key=KEY, coarsest=1)
def snow_sheet(k, c, materials):
    """Low lumpy snow on a deck or roof, `size` along x and z round its place."""
    (w, l), (x, _, z) = c.size, c.position
    with k.at((-x, 0, -z)):                                     # its lumps follow from where it lies
        drift(k, x - w / 2, x + w / 2, z - l / 2, z + l / 2, 0, c.height, c.key or c.id, c.lean)


@component("icicle-row", to=Point(), length=Number(.05, 1.5, .3), spacing=Number(.03, 1, .13), cover=Number(0, 1, .55, "share"), key=KEY, coarsest=0)
def icicle_row(k, c, materials):
    """Icicles under an edge from its place to `to`, measured from there."""
    k.icicles((0, 0, 0), c.to, c.length, c.key or c.id, c.spacing, c.cover)
