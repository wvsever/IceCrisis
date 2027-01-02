"""Components that several generators draw. See design.component.

In the frame of a wall u runs to the right, y up and +z outwards. Nothing in here knows a particular building: dimensions,
colours and places come from the caller, which has them from a definition.
"""


def worn(finish, wear):
    return finish._replace(wear=wear)


def shaded(finish, factor):
    return finish._replace(tint=tuple(c * factor for c in finish.tint))


def between(a, b, t):
    """The colour at `t` between two colours."""
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def reveal(k, u0, v0, u1, v1, z, finish):
    """The four inward faces of a rectangular opening, from the wall at 0 back to `z`."""
    for a, b, c in (((u0, v0, 0), (u0, v0, z), (u0, v1, 0)), ((u1, v0, z), (u1, v0, 0), (u1, v1, z)),
                    ((u0, v1, z), (u1, v1, z), (u0, v1, 0)), ((u0, v0, 0), (u1, v0, 0), (u0, v0, z))):
        k.panel(a, b, c, *finish)
