"""Girder bridges over sound and river: one generator for beams on piers of any length, with an arch or truss over the longest span.

Along X; Y = 0 is the sea and the road lies `height` above it. The definitions are in arctic-factory/definitions/structures/bridges,
the line and the beams in roads.py, and everything that a definition can choose between in components/bridgework.py.
"""
import numpy as np
from .components import bridgework as work
from .harbour import _lod
from .roads import CONCRETE, _across, _low


def girder_bridge(k, components=(), length=66.0, height=6.5, width=7.6, span=22.0, rise=0.0, bend=0.0, girder=1.0, pier="columns", railing="steel", road="two-lane",
                  foot=None, tint=CONCRETE, over="none", crown=8.0, paint=(.44, .46, .48)):
    """`rise` lifts the middle of the road and `bend` moves it to +Z, both in metres. `over` stands on the longest span, `crown` metres high. `foot` is where the end walls end."""
    bays = max(1, int(round(length / span))); m = bays * _lod(k, 8, 4, 2) + 1; x = np.linspace(-length / 2, length / 2, m); hump = 1 - (2 * x / length) ** 2; half = width / 2
    line = np.stack([x, height + rise * hump, bend * hump], 1)
    _low(k, line, half, span, girder, work.PIERS[pier], foot, tint, railing=work.RAILINGS[railing], road=work.ROADS[road])
    if over != "none":
        i = bays // 2; work.OVER[over](k, line, half, i / bays, (i + 1) / bays, crown, paint)
    for c in components:
        if c.type == "lamps":
            work.lamps(k, line, half, c.key, **c.settings)
        elif c.type == "service-pipe":
            work.service_pipe(k, line, {"port": -1, "starboard": 1}[c.side] * (half - .3), **c.settings)
        elif c.type == "channel-light":
            j = np.argmin(np.abs(line[:, 0] - c.along)); s = {"port": -1, "starboard": 1}[c.side]; e = _across(line)[j] * s
            with k.at(np.array([c.along, np.interp(c.along, line[:, 0], line[:, 1]), np.interp(c.along, line[:, 0], line[:, 2])]) + e * half, yaw=np.degrees(np.arctan2(e[0], e[2]))):
                work.channel_light(k, c.settings["paint"], c.key)


def check_girder_bridge(components, length, width, height, span, over, crown, road, **_):
    """Problems that no single range can catch."""
    out = [f"{c.id}: lies past the end of the bridge" for c in components if c.type == "channel-light" and abs(c.along) > length / 2 - 1]
    bays = max(1, int(round(length / span)))
    if over != "none" and bays % 2 == 0:
        out.append(f"{over} needs a middle span, but {length:g} m in spans of {span:g} m makes {bays}; use an odd number")
    if over == "truss" and 3.2 < crown < 5.7:
        out.append("a truss is either low enough to look over (3.2 m) or high enough to drive under (5.7 m)")
    if road == "two-lane" and width < 6:
        out.append("two lanes need a width of 6 m")
    return out
