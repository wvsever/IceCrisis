"""Process and deck equipment drawn by the functions of platforms.py, as components of any generator.

Every component stands on the level of its place; lengths run along its local X. `key` is the key of its chance (colours, flanges,
small outfit), if that is not to follow from its ID. A `finish` that is left out is left to chance.
"""
import numpy as np
from .. import platforms as q
from ..design import Choice, Flag, List, Material, Number, Point, Text, Whole, component

KEY = Text("", r"^[a-z0-9-]{0,40}$")


def key(c):
    return c.key or c.id


@component("process-vessel", length=Number(1, 30), radius=Number(.2, 4), upright=Flag(False), finish=Material("steel"), key=KEY, detailed=Flag(False))
def process_vessel(k, c, materials):
    """Lying on saddles, or upright on a skirt with ladder and gallery."""
    q.vessel(k, (0, 0 if c.upright else c.radius * 1.4, 0), c.length, c.radius, c.finish, key(c), c.upright, detailed=c.detailed)


@component("process-pump", key=KEY, detailed=Flag(False))
def process_pump(k, c, materials):
    q.pump(k, 0, 0, key(c), detailed=c.detailed)


@component("cabinets", count=Whole(1, 12, 2), key=KEY)
def cabinets(k, c, materials):
    """Control cabinets in a row from its place along +X, doors towards +Z."""
    q.cabinets(k, 0, 0, c.count, key(c))


@component("process-module", size=Point(), clad=List(Choice("-x", "+x", "-z", "+z"), 0, 4, ("-z", "+z", "-x", "+x")), open=List(Choice("-x", "+x", "-z", "+z"), 0, 4, ()),
           finish=Material(None), key=KEY)
def process_module(k, c, materials):
    """Steel-framed module of `size` x, y, z on its place; sides that are neither clad nor open are not drawn."""
    w, h, l = c.size
    q.module(k, -w / 2, w / 2, 0, h, -l / 2, l / 2, key(c), {s: "open" if s in c.open else "clad" for s in (*c.clad, *c.open)}, c.finish)


@component("deck-container", length=Number(2, 13, 6.05), key=KEY)
def deck_container(k, c, materials):
    q.container(k, 0, 0, 0, 0, key(c), c.length)


@component("cargo-basket", length=Number(2, 12, 6), width=Number(.8, 3, 1.9), key=KEY)
def cargo_basket(k, c, materials):
    q.basket(k, 0, 0, 0, 0, key(c), c.length, c.width)


@component("pedestal-crane", height=Number(2, 40), slew=Number(-360, 360, 0, "degrees"), luff=Number(5, 80, 30, "degrees"), boom=Number(6, 80), radius=Number(.4, 3, 1.35),
           scale=Number(.3, 1.5, 1, "times; size of the house on top"), finish=Material("steel"), key=KEY)
def pedestal_crane(k, c, materials):
    q.crane(k, c.height, c.slew, c.luff, c.boom, c.finish, key(c), c.radius, c.scale)


@component("pipe-rack", length=Number(3, 120), tiers=Whole(1, 5, 2), width=Number(1, 10, 3.4), storey=Number(1.2, 6, 2.1), bay=Number(2, 12, 4.5), key=KEY, detailed=Flag(False))
def pipe_rack(k, c, materials):
    q.pipe_rack(k, c.length, key(c), c.tiers, c.width, c.storey, c.bay, detailed=c.detailed)


@component("pipe-run", points=List(Point(), 2, 60), radius=Number(.02, 1.5, .1), flanges=Number(0, 50, 8, "metres between flanges; 0 is none"), finish=Material(None), key=KEY, detailed=Flag(False))
def pipe_run(k, c, materials):
    """Process pipe with bends, flanges and valves through points measured from its place."""
    q.run(k, c.points, c.radius, c.finish or k.choice(key(c), q.PIPES), key(c), c.flanges, detailed=c.detailed)


@component("cable-tray", to=Point(), width=Number(.1, 2, .5), coarsest=1)
def cable_tray(k, c, materials):
    q.tray(k, (0, 0, 0), c.to, c.width)


@component("roof-outfit", size=Point(size=2), density=Number(.1, 4, 1, "times"), key=KEY)
def roof_outfit(k, c, materials):
    """Hatches, fans, goose necks, small pipes and lamp posts spread over `size` x, z round its place."""
    (w, l), (x, _, z) = c.size, c.position
    with k.at((-x, 0, -z)):
        q.roofkit(k, x - w / 2, x + w / 2, z - l / 2, z + l / 2, 0, key(c), c.density)


@component("exhaust-stack", height=Number(5, 60), radius=Number(.2, 3, .8), finish=Material("steel"), key=KEY)
def exhaust_stack(k, c, materials):
    """Exhaust of a turbine or engine on its transition box."""
    q.stack(k, 0, 0, 0, c.height, c.radius, key(c), c.finish)


@component("floodlights", points=List(Point(), 1, 40), facing=Choice("-z", "+z", "-x", "+x", default="-z"), coarsest=0)
def floodlights(k, c, materials):
    q.lamp(k, c.points, {"-z": (0, 0, -1), "+z": (0, 0, 1), "-x": (-1, 0, 0), "+x": (1, 0, 0)}[c.facing])


@component("hand-rail", points=List(Point(), 2, 60), closed=Flag(False), toe=Flag(True), finish=Material(None), coarsest=1)
def hand_rail(k, c, materials):
    q.rail(k, c.points, c.finish or q.SAFE, closed=c.closed, toe=c.toe)


@component("stair-tower", height=Number(2.5, 60), storey=Number(2.2, 5, 3.2), size=Point((5.2, 2.4), 2), finish=Material("steel"), key=KEY)
def stair_tower(k, c, materials):
    q.stair_tower(k, 0, 0, 0, c.height, c.storey, c.size, key(c), c.finish)


@component("stair-flight", to=Point(), width=Number(.5, 3, .9), sides=Choice("both", "left", "right", default="both"))
def stair_flight(k, c, materials):
    q.stairs(k, (0, 0, 0), c.to, c.width, sides=c.sides)


@component("caged-ladder", height=Number(1, 60), cage=Flag(True))
def caged_ladder(k, c, materials):
    """Against a wall behind it; the climber faces -Z."""
    q.ladder(k, c.height, c.cage)


@component("lattice-tower", height=Number(2, 120), foot=Number(.2, 20), head=Number(.1, 20), bays=Whole(2, 60), chord=Number(.02, 1, .06), brace=Number(.01, .6, .035),
           legs=Choice(3, 4, default=3), finish=Material("steel"), top=Number(0, 12, 0, "metres; of the pole on it"))
def lattice_tower(k, c, materials):
    q.lattice(k, (0, 0, 0), (0, c.height, 0), c.foot, c.head, c.bays, c.chord, c.brace, c.finish, n=c.legs, up=(0, 0, 1))
    if c.top:
        q.bars(k, [((0, c.height, 0), (0, c.height + c.top, 0))], (.05, .08, .12)[k.detail], q.GALV, 4)


@component("vent-boom", to=Point(), foot=Number(.3, 12, 1.6), head=Number(.2, 8, .6), bays=Whole(3, 60, 14), struts=Flag(True), finish=Material("steel"), key=KEY)
def vent_boom(k, c, materials):
    """Lattice boom with its pipes, walkway and burner tip, held from below by two struts."""
    _, _, f = q.boom(k, (0, 0, 0), c.to, c.foot, c.head, key(c), c.finish, c.bays); tip = np.array(c.to)
    if c.struts:
        q.bars(k, [((-.4, -4.8, z), (tip[0] * 6 / 17, tip[1] * 2.6 / 8.5, tip[2] / 3 + z * .4)) for z in (-1, 1)], .2, c.finish, 6)
    q.bars(k, [(tip - f, tip + (0, 2.2, 0))], .26, q.S(q.DARK, .6), 8, caps=True)


@component("living-quarters", size=Point(size=2), storeys=Whole(1, 8, 2), storey=Number(2.6, 4, 3.1), finish=Material(None), key=KEY)
def living_quarters(k, c, materials):
    w, l = c.size; q.quarters(k, -w / 2, w / 2, -l / 2, l / 2, 0, c.storeys, key(c), c.storey, m=c.finish or q.S(q.OFF, .12))


@component("helideck", radius=Number(5, 16, 9), key=KEY)
def helideck(k, c, materials):
    """Its place is the middle of the top; give it `steel-deck` or legs below."""
    q.helideck(k, c.radius, key(c))


@component("solar-panels", count=Whole(1, 30, 3), step=Number(1.7, 4, 1.75), coarsest=2)
def solar_panels(k, c, materials):
    """Row along +X on struts, tilted towards -Z; its place is the middle of the first panel's foot."""
    for i in range(c.count):
        with k.at((c.step * i, .6, 0), 0, -48):
            q.boxes(k, [(0, 0, 0, 1.6, .06, 2.6)], q.S(q.DARK)); q.boxes(k, [(0, .045, 0, 1.5, .02, 2.5)], ("glass", (.05, .08, .16), 0), to=1)
        q.bars(k, [((c.step * i + s, -.1, -.6), (c.step * i + s, 1.2, -.6)) for s in (-.5, .5)], .06, q.GALV, 4, to=1)


@component("marine-lantern", height=Number(1, 8, 2.6))
def marine_lantern(k, c, materials):
    q.bars(k, [((0, 0, 0), (0, c.height, 0))], (.09, .12, .2)[k.detail], q.S(q.LIGHT), 6)
    q.bars(k, [((0, c.height, 0), (0, c.height + .4, 0))], .3, ("glass", (.85, .8, .6), .9), 10, caps=True, to=1)
    q.boxes(k, [(0, c.height + .45, 0, .36, .08, .36)], q.S(q.DARK), to=0)


@component("drum-antenna", radius=Number(.2, 3, .55))
def drum_antenna(k, c, materials):
    """Small dish that looks along -Z."""
    r = c.radius / .55
    k.lathe([(0, 0), (.5 * r, .05 * r), (.55 * r, .5 * r), (0, .6 * r)], "moulded", (.8, .8, .78), .2, sides=(14, 8, 5)[k.detail], axis=(0, 0, -1))


EVERYTHING = ("process-vessel", "process-pump", "cabinets", "process-module", "deck-container", "cargo-basket", "pedestal-crane", "pipe-rack", "pipe-run", "cable-tray", "roof-outfit",
              "exhaust-stack", "floodlights", "hand-rail", "stair-tower", "stair-flight", "caged-ladder", "lattice-tower", "vent-boom", "living-quarters", "helideck", "solar-panels",
              "marine-lantern", "drum-antenna")
