"""Plants: machinery, pipes, silos and buildings on one or more slabs, all of it components.

Halls and tanks that are definitions of their own go in with type `structure`; what belongs together goes in a group or an assembly.
"""
from ..components import enclosures, plant, process, winter  # noqa: F401  they register their components
from ..design import Group, Number, generator, place


def _stands(p, components, materials):
    if not components:
        yield "there is nothing on the site"
    for c in components:
        if abs(c.position[1]) > 60:
            yield f"{c.id} is {c.position[1]} m above the ground"


@generator("industrial-plant", check=_stands, parameters=dict(slab=Group(optional=True, width=Number(2, 150), depth=Number(2, 150), top=Number(0, 2, .15))),
           materials=plant.MATERIALS, components=(*process.EVERYTHING, *plant.EVERYTHING, "equipment-cabin", "mesh-fence", "snow-bank", "snow-sheet", "icicle-row"))
def industrial_plant(k, p, components, materials):
    if p.slab:
        with k.using(cell=max(3, k.cell)):
            k.box((0, (p.slab.top - 3) / 2, 0), (p.slab.width, 3 + p.slab.top, p.slab.depth), *materials.concrete)
    place(k, components, materials)
