"""Girder bridges over sound and river: one generator for beams on piers of any length, with an arch or truss over the longest span.

Along X; Y = 0 is the sea and the road lies `height` above it; "port" is -Z and "starboard" +Z. The definitions are in
arctic-factory/definitions/structures/bridges, the line and the beams in roads.py, and everything that a definition can
choose between in components/bridgework.py.
"""
import numpy as np
from ..components import bridgework as work
from ..design import Choice, Colour, Finish, Number, component_type, generator
from ..harbour import _lod
from ..roads import CONCRETE, _across, _low

SIDES = {"port": -1, "starboard": 1}
TYPES = (
    component_type("lamps", spacing=Number(8, 60, 22), height=Number(4, 12, 6)),              # a row along the host, or on both sides in turn
    component_type("service-pipe", drop=Number(.5, 2, .95), radius=Number(.05, .4, .14), paint=Colour((.62, .64, .65))),
    component_type("channel-light", paint=Colour()),                                          # at x of its position
)


def bays(length, span):
    return max(1, int(round(length / span)))


def fits(parameters, components, materials):
    """Problems that no single range can catch."""
    p = parameters; n = bays(p.length, p.span)
    for c in components:
        if c.type != "lamps" and c.host is None:
            yield f"{c.id}: give a host, port or starboard"
        if c.type == "channel-light" and abs(c.position[0]) > p.length / 2 - 1:
            yield f"{c.id}: lies past the end of the bridge"
        if any(c.rotation) or any(c.position if c.type != "channel-light" else c.position[1:]):
            yield f"{c.id}: follows the edge of the road, so only x of a channel-light can be set"
    if p.over != "none" and n % 2 == 0:
        yield f"{p.over} needs a middle span, but {p.length:g} m in spans of {p.span:g} m makes {n}; use an odd number"
    if p.over == "truss" and 3.2 < p.crown < 5.7:
        yield "a truss is either low enough to look over (3.2 m) or high enough to drive under (5.7 m)"
    if p.road == "two-lane" and p.width < 5:
        yield "two lanes need a width of 5 m"
    soffit = p.height - .3 - p.length / n * .067 * p.girder
    if soffit < .8:
        yield f"the beams reach down to {soffit:.1f} m above the sea; raise the road or shorten the spans"
    if p.foot > p.height - 2:
        yield "the end walls are less than 2 m high"


@generator("girder-bridge", kind="water", snow=.35, uses=("racing", "driving", "exploration", "boating"), hosts=tuple(SIDES), components=TYPES, check=fits,
           materials=dict(steel=Finish("painted-steel", (.44, .46, .48), .4)),
           parameters=dict(length=Number(8, 300, 66), height=Number(2, 40, 6.5), width=Number(2.5, 14, 7.6), span=Number(6, 80, 22), rise=Number(0, 8, 0), bend=Number(-30, 30, 0),
                           girder=Number(.2, 1.5, 1, "times the usual depth of the beams"), pier=Choice(*work.PIERS, default="columns"), railing=Choice(*work.RAILINGS, default="steel"),
                           road=Choice(*work.ROADS, default="two-lane"), foot=Number(-20, 35), concrete=Colour(CONCRETE), over=Choice("none", *work.OVER, default="none"), crown=Number(2, 20, 8)))
def girder_bridge(k, parameters, components, materials):
    """`rise` lifts the middle of the road and `bend` moves it to +Z. `over` stands on the middle span, `crown` metres high. `foot` is the level where the end walls end."""
    p = parameters; n, length, half = bays(p.length, p.span), p.length, p.width / 2
    x = np.linspace(-length / 2, length / 2, n * _lod(k, 8, 4, 2) + 1); hump = 1 - (2 * x / length) ** 2; line = np.stack([x, p.height + p.rise * hump, p.bend * hump], 1)
    _low(k, line, half, p.span, p.girder, work.PIERS[p.pier], p.foot, p.concrete, railing=work.RAILINGS[p.railing], road=work.ROADS[p.road])
    if p.over != "none":
        work.OVER[p.over](k, line, half, n // 2 / n, (n // 2 + 1) / n, p.crown, materials.steel)
    for c in components:
        s = SIDES.get(c.host, 0)
        if c.type == "lamps":
            work.lamps(k, line, half, c.id, s, c.spacing, c.height)
        elif c.type == "service-pipe":
            work.service_pipe(k, line, s * (half - .3), c.drop, c.radius, c.paint)
        elif c.type == "channel-light":
            e = _across(line)[np.argmin(np.abs(x - c.position[0]))] * s; at = np.array([np.interp(c.position[0], x, line[:, i]) for i in range(3)])
            with k.at(at + e * half, yaw=np.degrees(np.arctan2(e[0], e[2]))):
                work.channel_light(k, c.paint, c.id)
