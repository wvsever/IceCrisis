"""Reusable parts of buildings. Each function draws with a Kit in the frame of its host, and takes its looks as arguments.

In the frame of a wall u runs to the right, y up and +z outwards. Nothing in here knows a particular building: dimensions,
colours and places come from the caller, which reads them from a definition.
"""
from typing import NamedTuple


class Finish(NamedTuple):
    """What a face is made of: a surface of surfaces.py, its colour and its wear. Goes into a Kit call as *finish."""
    surface: str
    tint: tuple
    wear: float = .2

    def worn(self, wear):
        return self._replace(wear=wear)

    def shaded(self, factor):
        return self._replace(tint=tuple(c * factor for c in self.tint))


def between(a, b, t):
    """The colour at `t` between two colours."""
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def reveal(k, u0, v0, u1, v1, z, finish):
    """The four inward faces of a rectangular opening, from the wall at 0 back to `z`."""
    for a, b, c in (((u0, v0, 0), (u0, v0, z), (u0, v1, 0)), ((u1, v0, z), (u1, v0, 0), (u1, v1, z)),
                    ((u0, v1, z), (u1, v1, z), (u0, v1, 0)), ((u0, v0, 0), (u1, v0, 0), (u0, v0, z))):
        k.panel(a, b, c, *finish)
