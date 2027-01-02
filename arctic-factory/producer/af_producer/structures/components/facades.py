"""Walls, their joints and what the wind leaves against them."""
import numpy as np
from ..houses_snow import cut, noise
from . import shaded


def clad_wall(k, half, low, top, finish, holes=()):
    """A flat wall from -half to half. `holes` are (u, y, w, h) with u at the middle and y at the foot; the coarsest level leaves them out."""
    k.panel((-half, low, 0), (half, low, 0), (-half, top, 0), *finish,
            [(half + u - w / 2, y - low, half + u + w / 2, y + h - low) for u, y, w, h in holes] if k.detail < 2 else [])


def joints(k, offsets, low, top, finish, width=.012):
    """Upright joints between cladding panels."""
    for u in offsets:
        k.panel((u - width / 2, low, .003), (u + width / 2, low, .003), (u - width / 2, top, .003), *finish)


def gable_outline(run, low, eave, ridge):
    return [(-run, low, 0), (run, low, 0), (run, eave, 0), (0, ridge, 0), (-run, eave, 0)]


def staggered_joints(run, low, eave, ridge, upright, level, width):
    """The outlines of cladding joints on a gable, cut to its edge.

    The layout is in shares of the width and of the full height: `upright` has (u, from, to), or (u, from) for
    up to the roof, and `level` has (from, to, v).
    """
    def u(q):
        return (q - .5) * 2 * run

    def v(q):
        return low + q * (ridge - low)

    def roof(x):
        return ridge - (ridge - eave) * abs(x) / run

    def clip(poly, distance):
        result = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            da, db = distance(a), distance(b)
            if da >= 0:
                result.append(a)
            if (da < 0 < db) or (db < 0 < da):
                t = da / (da - db)
                result.append(tuple(a[j] + t * (b[j] - a[j]) for j in range(2)))
        return result
    half = width / 2
    lines = [(u(q), v(a), u(q), v(b[0]) if b else roof(u(q))) for q, a, *b in upright]
    lines += [(u(a), v(q), u(b), v(q)) for a, b, q in level]
    slope = (ridge - eave) / run
    edges = (lambda a: a[0] + run, lambda a: run - a[0], lambda a: a[1] - low,
             lambda a: ridge - slope * a[0] - a[1], lambda a: ridge + slope * a[0] - a[1])
    for x0, y0, x1, y1 in lines:
        if y1 < y0:                                             # it would start above the roof
            continue
        dx, dy = (half, 0) if x0 == x1 else (0, half)
        poly = [(x0 - dx, y0 - dy), (x1 + dx, y0 - dy), (x1 + dx, y1 + dy), (x0 - dx, y1 + dy)]
        for edge in edges:
            if len(poly) < 3:
                break
            poly = clip(poly, edge)
        if len(poly) >= 3:
            yield [(x, y, .004) for x, y in poly]


def masonry_wall(k, name, half, low, foot, top, brick, plaster, windows=(), squares=(), doors=(), plinth_snow_distance=None, exposed_brick=None):
    """Brick over a plastered foot: a ledge between them, courses that stand out, and blown snow that clings to the foot.

    Openings are (u, y, w, h). `windows` get bricks on end above them, `doors` keep their whole width free of snow, and
    `squares` are plain holes, as a round window needs. `name` is the key of the snow.
    """
    exposed_brick = brick if exposed_brick is None else exposed_brick
    d = k.detail
    hole = lambda u, y, w, h: (half + u - w / 2, y - low, half + u + w / 2, y + h - low)
    holes = [hole(*x) for x in (*windows, *squares, *doors)] if d < 2 else []
    rise = foot - low; k.panel((-half, low, 0), (half, low, 0), (-half, foot, 0), *plaster, [h for h in holes if h[3] < rise])
    k.panel((-half, foot, 0), (half, foot, 0), (-half, top, 0), *brick, [(a, b - rise, c, e - rise) for a, b, c, e in holes if e > rise])
    if d == 2:
        return
    k.box((0, foot, .02), (2 * half, .05, .045), *plaster, skip="-z")
    k.box((0, top - .28, .016), (2 * half, .11, .036), *exposed_brick, skip="-z")
    for u, y, w, h in (x for x in windows if x[1] > foot):
        k.box((u, y + h + .115, .010), (w + .24, .22, .024), *shaded(exposed_brick, .96), along="y", skip="-z")
    n = (int(half * 14), int(half * 4))[d]; U, Y = np.meshgrid(np.linspace(-half, half, n), np.linspace(-.15, 1.0, (20, 8)[d])); far = lambda a, b, e: noise(k, f"{name}{e}", U / a + 50, Y / b + 50)
    hold = .10 + .75 * far(1.9, 9, "tongue") ** 1.6 + .34 * (far(.34, .5, "tear") - .5) + .10 * (far(.10, .12, "crumb") - .5) - Y
    for u, y, w, h in (x for x in windows if x[1] < foot):
        hold = np.minimum(hold, 3 * np.maximum(np.abs(U - u) - w / 2 - .05, np.maximum(y - .04 - Y, Y - y - h - .04)))
    for u, _, w, _ in doors:                                    # with a margin for the sampling of the coarse level
        hold = np.minimum(hold, 3 * (np.abs(U - u) - w / 2 - .25))
    if plinth_snow_distance is not None:
        # Keep grade-level wall snow clear of the unsupported excavation,
        # with clearance for the coarsest wall grid and cut interpolation.
        clearance = .25 + half / (n - 1)
        hold = np.minimum(hold, 3 * (plinth_snow_distance(U) - clearance))
    cut(k, np.stack([U, Y, .010 + .05 * np.clip(hold, 0, .5) ** .7], -1), np.stack([U, Y, 0 * U - .004], -1), hold)
