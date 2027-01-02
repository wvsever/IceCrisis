"""Arrangements of rock, ice and plants out of the families of rocks.py, icework.py and plants.py. Definitions: arctic-factory/definitions/structures/props.

Four generators, because a part has one material: `rock-arrangement` is drawn in the rock of the landscape, `ice-arrangement` in glacial ice,
`plant-arrangement` in the material of structures, with dead wood and blown snow.
`mixed-arrangement` draws rocks in that material too, next to plants: there the stone has any colour and may carry lichen, but it does not
take the moss and snow of the landscape around it, so use it for foreign stones, gardens and close-ups. Each family is a component with the options that it has in
items.json. With `stock: true` a component is not drawn where it is; a `scatter` strews it about instead. An arrangement is rigid and lies on level ground, so keep it within some ten metres.
"""
import numpy as np
from ...glacier import noise3
from .. import items  # noqa: F401  it loads the modules that register families
from ..design import GENERATORS, Colour, Flag, Group, List, Number, Point, Text, Whole, at, component_type, from_family, generator
from ..families import FAMILIES
from ..shapes import dice
from ..surfaces import INDEX

ROCK = ("boulder", "rock_group", "scree", "rock_arch", "rock_ledge", "sea_stack", "cairn")
ICE = ("ice_block", "ice_spires", "ice_arch", "ice_wall", "ice_step", "pressure_ridge")
PLANT = ("conifer", "bare_tree", "shrub", "grass", "log", "stump", "driftwood", "snow_drift")
SMALL = .65                                                    # what is strewn smaller than this share of itself never needs its closest level of detail
SCATTER = component_type("scatter", stock=List(Text(), 1, 8), count=Whole(1, 150), area=Point(size=2, reach=40.0), size=Point((.7, 1.3), 2), small=Number(.3, 6, 1, "above 1 most are small"),
                         gap=Number(0, 20, 0, "metres between two of size 1"), hollow=Number(0, .95, 0, "share of the area that stays free in the middle"), turn=Number(0, 180, 180, "degrees to either side"),
                         lean=Number(0, 90, 0, "degrees"), sink=Number(-2, 3, 0, "metres at size 1"))


def component(name, **more):
    """A family as a component type, with the options of its generator."""
    f = FAMILIES[name]; full = f"family-{name.replace('_', '-')}"
    if full not in GENERATORS:
        from_family(f)
    return component_type(full[7:], stock=Flag(False), **more, **GENERATORS[full].fields)


def spots(k, c):
    """(x, z, size, yaw, which, pitch, roll) of everything strewn: the same at every level of detail, the largest first. One that finds no room is left out."""
    r = dice(k, c.id); made = []; lo, hi = c.size; sizes = np.sort(lo + (hi - lo) * r.rand(c.count) ** c.small)[::-1]; which = r.permutation(c.count) % len(c.stock)
    for i, size in enumerate(sizes):
        for _ in range(40):
            a, far = r.rand() * 2 * np.pi, np.sqrt(c.hollow ** 2 + (1 - c.hollow ** 2) * r.rand()); x, z = c.area[0] * far * np.cos(a), c.area[1] * far * np.sin(a)
            if all(np.hypot(x - o[0], z - o[1]) >= c.gap * (size + o[2]) / 2 for o in made):
                made.append((x, z, size, r.uniform(-c.turn, c.turn), which[i], *(r.uniform(-c.lean, c.lean, 2)))); break
    return made


def fits(p, components, materials):
    stock = {c.id for c in components if c.type != "scatter" and c.stock}; used = set()
    for c in components:
        if c.type == "scatter":
            used |= set(c.stock)
            if c.size[0] > c.size[1] or c.size[0] <= 0:
                yield f"{c.id}: size goes from the smallest to the largest, above 0"
            if min(c.area) <= 0:
                yield f"{c.id}: an area is half a width and half a depth above 0"
            for name in c.stock:
                if name not in stock:
                    yield f"{c.id}: {name} is no component with stock: true"
    for name in sorted(stock - used):
        yield f"{name}: it is stock, but nothing strews it"
    if all(c.type != "scatter" and c.stock for c in components):
        yield "nothing would be drawn"


def painted(k, first, stone, lichen, key):
    """Give the rock that was drawn since chunk `first` its colour, in patches of lighter and darker, with lichen on the sides that see the sky."""
    salt = int(k.rand((key, "stone")) * 1e6); turned = np.linalg.inv(k.m)
    for i in range(first, len(k.chunks)):
        q, n, uv, tint, surface, *rest = k.chunks[i]
        if surface[0] != INDEX["masonry"]:
            continue
        p = q @ turned[:3, :3].T + turned[:3, 3]; f = lambda cell, s: noise3(p, (cell,) * 3, salt + s).astype(float); tone = 1 + .16 * f(1.1, 0) + .10 * f(.28, 1); made = np.array(tint, float)
        made[:, :3] = np.clip(np.array(stone) * tone[:, None], 0, 1)
        if lichen:
            much = np.clip((f(.42, 2) + .6 * f(.13, 3) + .35 * n[:, 1] - 1.1 + 2.0 * lichen.share) * 4, 0, 1)[:, None] * .85; made[:, :3] = made[:, :3] * (1 - much) + np.array(lichen.colour) * much
        k.chunks[i] = (q, n, uv, made, np.full_like(surface, INDEX["concrete"]), *rest)


def draw(k, p, components, materials):
    kinds, whole = {c.id: c for c in components}, k.name
    def one(c):                                                 # with a name of its own, so that two boulders are two stones
        name = c.type.replace("-", "_"); k.name = f"{whole}/{c.id}"; first = len(k.chunks)
        try:
            FAMILIES[name].make(k, **{n: c[n] for n in FAMILIES[name].options})
            if "stone" in p and name in ROCK:
                painted(k, first, c.stone or p.stone, p.lichen, c.id)
        finally:
            k.name = whole
    with k.at(scale=p.scale):
        for c in components:
            if c.type != "scatter":
                if not c.stock:
                    with at(k, c):
                        one(c)
                continue
            made = spots(k, c); far = max(12, -(-len(made) * 3 // 5))  # from afar the largest stand for all
            detail = k.detail
            with at(k, c):
                for x, z, size, yaw, which, pitch, roll in made[:far] if detail == 2 else made:
                    k.detail = max(detail, int(size < SMALL))
                    try:
                        with k.at((x, -c.sink * size, z), yaw, pitch, roll, size):
                            one(kinds[c.stock[which]])
                    finally:
                        k.detail = detail


LAND = ("exploration", "adventure", "platformer", "survival", "racing")
for _name, _families, _uses in (("rock", ROCK, LAND), ("ice", ICE, LAND), ("plant", PLANT, LAND)):
    _like = FAMILIES[_families[0]]
    generator(f"{_name}-arrangement", parameters=dict(scale=Number(.3, 4, 1, "times")), components=(*map(component, _families), SCATTER), check=fits, uses=_uses,
              snow=_like.snow, material=_like.material)(draw)
generator("mixed-arrangement", parameters=dict(scale=Number(.3, 4, 1, "times"), stone=Colour((.50, .47, .44)),
                                               lichen=Group(optional=True, colour=Colour((.62, .45, .12)), share=Number(0, 1, .3, "share of the stone that it covers"))),
          components=(*(component(n, stone=Colour(None)) for n in ROCK), *map(component, PLANT), SCATTER), check=fits, uses=LAND, snow=1.0)(draw)
