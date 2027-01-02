"""Bridges over sound and river: one generator for a road on piers of any length, with or without an arch, truss or cables.

Along X; Y = 0 is the sea and the road lies `height` above it; "port" is -Z and "starboard" +Z. The definitions are in
arctic-factory/definitions/structures/bridges, the line and the beams in roads.py, and everything that a definition can
choose between in components/bridgework.py.
"""
from types import SimpleNamespace
import numpy as np
from ..components import bridgework as work
from ..components.lighting import LAMPS
from ..design import Choice, Colour, Finish, Flag, Group, List, Number, component_type, generator
from ..harbour import _lod
from ..roads import CONCRETE, RAIL, TAR, YELLOW, _across, _low, _offset

SIDES = {"port": -1, "starboard": 1}
ROWS = ("lamps", "banners")                                             # along the host, or on both sides in turn
POINTS = ("channel-light", "lookout")                                   # at x of their position
TYPES = (
    component_type("lamps", spacing=Number(8, 60, 22), height=Number(3, 12, 6), style=Choice(*LAMPS, default="street"), paint=Colour(None)),
    component_type("service-pipe", drop=Number(.5, 2, .95), radius=Number(.05, .4, .14), paint=Colour((.62, .64, .65))),
    component_type("channel-light", paint=Colour()),
    component_type("banners", spacing=Number(5, 60, 16), height=Number(3, 12, 6), colours=List(Colour(), 1, 6, ((.56, .11, .08), (.84, .85, .84))), kind=Choice("flag", "banner", default="flag")),
    component_type("lookout", width=Number(2, 10, 4.5), depth=Number(1, 4, 1.8)),
)
BARE = Finish("concrete", CONCRETE, .5)                                  # a slot left like this takes the colour `concrete`
SLOTS = dict(steel=Finish("painted-steel", (.44, .46, .48), .4), girders=Finish("painted-steel", (.30, .34, .36), .4), railing=Finish("painted-steel", RAIL, .4), timber=Finish("timber", (.62, .57, .49), .5),
             piers=BARE, ends=BARE, kerbs=BARE, parapet=BARE, pylon=BARE, piles=Finish("painted-steel", (.30, .24, .20), .7), cables=Finish("metal", (.58, .60, .61), .35), path=Finish("asphalt", (.62, .22, .17), .3))


def bays(length, span):
    return max(1, int(round(length / span)))


def paths(p):
    return [SIDES[s] for s in SIDES if p.path.side in (s, "both")]


def fits(parameters, components, materials):
    """Problems that no single range can catch."""
    p = parameters; n = bays(p.length, p.span); stone = p.beams == "viaduct"
    for c in components:
        if c.type not in ROWS and c.host is None:
            yield f"{c.id}: give a host, port or starboard"
        if c.type in POINTS and abs(c.position[0]) > p.length / 2 - getattr(c, "width", 2) / 2:
            yield f"{c.id}: lies past the end of the bridge"
        if any(c.rotation) or any(c.position if c.type not in POINTS else c.position[1:]):
            yield f"{c.id}: follows the edge of the road, so only x of a {' or '.join(POINTS)} can be set"
    if p.over != "none" and n % 2 == 0 and not p.every_span:
        yield f"{p.over} needs a middle span, but {p.length:g} m in spans of {p.span:g} m makes {n}; use an odd number"
    if p.over == "truss" and 3.2 < p.crown < 5.7:
        yield "a truss is either low enough to look over (3.2 m) or high enough to drive under (5.7 m)"
    if p.over in ("cable-stayed", "suspension"):
        if p.every_span or n < 3:
            yield f"{p.over} hangs the middle one of at least three spans"
        if p.crown < 7:
            yield f"the pylons of {p.over} need a crown of 7 m, to drive under"
    if p.over == "deck-arch" and not 2.5 <= p.crown <= p.height - .8:
        yield f"a deck-arch springs `crown` metres below the road: from 2.5 to {p.height - .8:.1f} m here"
    if stone and p.over != "none":
        yield "a viaduct carries nothing over its arches"
    if stone and p.height < 3.5:
        yield "a viaduct needs a height of 3.5 m"
    clear = p.width - .84 - len(paths(p)) * p.path.width
    if p.road == "two-lane" and (p.width < 5 or paths(p) and clear < 4.6):
        yield "two lanes need a width of 5 m, and 4.6 m between the kerbs beside a path"
    if clear < 1.6:
        yield f"the paths leave only {clear:.1f} m of road"
    soffit = p.height - .3 - (0 if stone else p.length / n * .067 * p.girder)
    if soffit < .8:
        yield f"the beams reach down to {soffit:.1f} m above the sea; raise the road or shorten the spans"
    if p.foot > p.height - 2:
        yield "the end walls are less than 2 m high"


@generator("girder-bridge", kind="water", snow=.35, uses=("racing", "driving", "exploration", "boating"), hosts=tuple(SIDES), components=TYPES, check=fits, version=2, materials=SLOTS,
           parameters=dict(length=Number(8, 300, 66), height=Number(2, 40, 6.5), width=Number(2.5, 14, 7.6), span=Number(6, 80, 22), rise=Number(0, 8, 0), bend=Number(-30, 30, 0), line=Choice("arc", "s-bend", default="arc"),
                           girder=Number(.2, 1.5, 1, "times the usual depth of the beams"), beams=Choice(*work.BEAMS, "viaduct", default="twin"), pier=Choice(*work.PIERS, default="columns"), foot=Number(-20, 35),
                           railing=Choice(*work.RAILINGS, default="steel"), railing_height=Number(.6, 1.6, 1, "times the usual height"),
                           road=Choice(*work.ROADS, default="two-lane"), road_paint=Colour(TAR), lines=Choice("usual", "both", "edges", "none", default="usual"), middle_line=Colour(YELLOW),
                           path=Group(side=Choice("none", *SIDES, "both", default="none"), width=Number(.8, 3, 1.5)), concrete=Colour(CONCRETE),
                           over=Choice("none", *work.OVER, default="none"), every_span=Flag(False), crown=Number(2, 40, 8), hangers=Choice(*work.HANGERS, default="upright"),
                           lattice=Choice(*work.LATTICES, default="warren"), pylon=Choice(*work.PYLONS, default="portal"), lean=Number(0, 25, 0, "degrees")))
def girder_bridge(k, parameters, components, materials):
    """`rise` lifts the middle of the road and `bend` moves it to +Z, or one half to each side in an s-bend. `over` stands on the middle span or on every one, `crown` metres high;
    a deck-arch springs that far below the road. `foot` is the level where the end walls end. `beams: viaduct` is a stone bridge of round arches, in the finish of the piers."""
    p = parameters; n, length, half = bays(p.length, p.span), p.length, p.width / 2; plain = lambda slot: slot._replace(tint=p.concrete) if slot == BARE else slot
    coat = {name: work.coat(plain(materials[name]), SLOTS[name]) for name in SLOTS}; steel, wood = coat["railing"], coat["timber"]; stone = p.beams == "viaduct"
    x = np.linspace(-length / 2, length / 2, n * _lod(k, 8, 4, 2) * (2 if p.line == "s-bend" and n < 4 else 1) + 1); hump = 1 - (2 * x / length) ** 2
    line = np.stack([x, p.height + p.rise * hump, p.bend * (hump if p.line == "arc" else np.sin(2 * np.pi * x / length))], 1)
    usual_road, lines = work.ROADS[p.road]; lines = lines if p.lines == "usual" else p.lines; taken = paths(p)

    def road(k, line, inner):
        for s in taken:
            work.footway(k, line, s, inner, p.path.width, coat["path"](.3))
        shift = -sum(taken) * p.path.width / 2; usual_road(k, _offset(line, shift) if shift else line, inner - len(taken) * p.path.width / 2, p.road_paint, lines, p.middle_line, wood)

    deck = dict(railing=lambda k, line: work.RAILINGS[p.railing](k, line, p.railing_height, steel, wood, coat["parapet"]), road=road, kerb=coat["kerbs"](.35))
    beams = work.BEAMS.get(p.beams); nothing = lambda k, *_: None
    pier = nothing if stone else lambda k, top, sea, width, tint: work.PIERS[p.pier](k, top, sea, width, coat["piers"], coat["piles"], wood)
    hang = (lambda k, line, half, deep: beams(k, line, half, deep, coat["piers"] if p.beams != "plate" else work.coat(plain(BARE), BARE), coat["girders"])) if beams else nothing if stone else None
    _low(k, line, half, p.span, p.girder, pier, p.foot, p.concrete, beams=hang, ends=coat["piers" if stone else "ends"](.5 if stone else .55), **deck)
    if stone:
        work.viaduct(k, line, half, n, 99, min(p.foot, work.BED), coat["piers"])
    if p.over != "none":
        o = SimpleNamespace(steel=materials.steel, cable=materials.cables, tower=coat["pylon"], hangers=p.hangers, lattice=p.lattice, pylon=p.pylon, lean=p.lean)
        for i in range(n) if p.every_span else (n // 2,):
            work.OVER[p.over](k, line, half, i / n, (i + 1) / n, p.crown, o)
    for c in components:
        s = SIDES.get(c.host, 0)
        if c.type == "lamps":
            work.lamps(k, line, half, c.id, s, c.spacing, c.height, c.style, c.paint)
        elif c.type == "banners":
            work.banners(k, line, half, c.id, s, c.spacing, c.height, c.colours, c.kind)
        elif c.type == "service-pipe":
            work.service_pipe(k, line, s * (half - .3), c.drop, c.radius, c.paint)
        else:
            e = _across(line)[np.argmin(np.abs(x - c.position[0]))] * s; at = np.array([np.interp(c.position[0], x, line[:, i]) for i in range(3)]) + e * half
            if c.type == "lookout":
                work.lookout(k, at, e, c.width, c.depth, coat["kerbs"](.4), steel, wood)
            else:
                with k.at(at, yaw=np.degrees(np.arctan2(e[0], e[2]))):
                    work.channel_light(k, c.paint, c.id)
