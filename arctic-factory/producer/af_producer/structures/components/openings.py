"""Windows, doors and shutters."""
import numpy as np
from ..houses_snow import pillow
from . import between, reveal, shaded, worn


def vertical_blinds(k, u, y, w, h, panes, z, tints, pitch=.095):
    """Upright louvers behind the mullions. For LOD0; further away the glass carries their colour."""
    for pane in range(panes):
        width = w / panes
        left = u - w / 2 + pane * width + .065
        span = width - .13
        count = max(1, int(round(span / pitch)))
        step = span / count
        for i in range(count):
            x = left + (i + .5) * step
            k.box((x, y + h / 2, z + .009), (step * .82, h - .13, .012), "moulded", tints[(i + pane) % len(tints)], .15, skip="-z")


def band_frame(k, u, y, w, h, panes, z, finish, edge=.075, mullion=.115):
    """Broad aluminium profiles in front of the blinds of a window band. They stay at every level, flat at the coarser two."""
    left, right, top = u - w / 2, u + w / 2, y + h
    depth = .052 if k.detail == 0 else .009

    def profile(x0, y0, x1, y1):
        with k.using(snow=0.0):
            if k.detail == 0:
                k.box(((x0 + x1) / 2, (y0 + y1) / 2, z + depth / 2), (x1 - x0, y1 - y0, depth), *finish, skip="-z")
            else:
                k.panel((x0, y0, z + depth), (x1, y0, z + depth), (x0, y1, z + depth), *finish)
    profile(left, y, right, y + edge)
    profile(left, top - edge, right, top)
    profile(left, y + edge, left + edge, top - edge)
    profile(right - edge, y + edge, right, top - edge)
    for i in range(1, panes):
        x = left + i * w / panes
        profile(x - mullion / 2, y + edge, x + mullion / 2, top - edge)


def _sill(k, u, y, w, key, finish):
    k.box((u, y - .035, .05), (w + .16, .07, .24), *finish)
    pillow(k, (u, y, .07), (w + .05, .15), k.rand(key + "s", .04, .09), key)


def window(k, u, y, w, h, looks, panes=2, lit=0.0, closed=(), key="", deep=.14, sill=True):
    """Aluminium window over a hole of the same size, `y` at its foot. `closed`: the panes behind a shutter.

    `looks` has the finishes `frame`, `sill` and `shutter` and the colours `dark` and `lit` of what is behind the glass.
    """
    u0, u1, v0, v1 = u - w / 2, u + w / 2, y, y + h; z = -deep
    behind = between(looks["dark"], looks["lit"], lit)
    if k.detail == 2:
        k.panel((u0, v0, .004), (u1, v0, .004), (u0, v1, .004), "glass", behind, lit)
        return
    frame = looks["frame"]
    reveal(k, u0, v0, u1, v1, z, frame)
    k.panel((u0, v0, z), (u1, v0, z), (u0, v1, z), "glass", behind, lit)
    if k.detail:
        return
    f = .055; box = lambda a, b, c, d, out: k.box(((a + c) / 2, (b + d) / 2, z + out / 2), (c - a, d - b, out), *frame, skip="-z")
    box(u0, v0, u1, v0 + f, .05); box(u0, v1 - f, u1, v1, .05); box(u0, v0 + f, u0 + f, v1 - f, .05); box(u1 - f, v0 + f, u1, v1 - f, .05)
    for i in range(1, panes):
        c = u0 + w * i / panes; box(c - .035, v0 + f, c + .035, v1 - f, .045)
    for i in range(panes):
        if i in closed:
            a = u0 + w * i / panes; k.box((a + w / panes / 2, (v0 + v1) / 2, z + .035), (w / panes - .06, h - .1, .05), *looks["shutter"], skip="-z")
    if sill:
        _sill(k, u, v0, w, key, looks["sill"])


def continuous_window(k, u, y, w, h, looks, panes=2, lit=0.0, closed=(), key="", deep=.14, sill=True):
    """Rectangular window with the same pane divisions and shutter identity at every LOD.

    Preserve the original detailed fixture, including its snow and sill.
    At distance use flat profiles instead of extruded boxes, and a single
    flat shutter per closed pane. Keep the existing LOD1 reveal and LOD2
    facade-mounted glass; other window generators can opt in independently.
    """
    if k.detail == 0:
        window(k, u, y, w, h, looks, panes, lit, closed, key, deep, sill)
        return
    u0, u1, v0, v1 = u - w / 2, u + w / 2, y, y + h
    z = -deep if k.detail == 1 else .004
    frame = looks["frame"]
    if k.detail == 1:
        reveal(k, u0, v0, u1, v1, z, frame)
    k.panel((u0, v0, z), (u1, v0, z), (u0, v1, z),
            "glass", between(looks["dark"], looks["lit"], lit), lit)
    # Match the detailed 55 mm perimeter and 70 mm mullions; keep all
    # profiles and shutters within the opening even for narrow panes.
    span = w / panes
    edge = min(.055, span * .2, h * .2)
    mullion = min(.070, span * .3)
    with k.using(snow=0.0):
        for i in range(panes):
            if i in closed:
                a = u0 + i * span
                inset = min(.03, span * .2)
                vertical = min(.05, h * .2)
                k.panel((a + inset, v0 + vertical, z + .004),
                        (a + span - inset, v0 + vertical, z + .004),
                        (a + inset, v1 - vertical, z + .004), *looks["shutter"])
    band_frame(k, u, y, w, h, panes, z, frame, edge=edge, mullion=mullion)


def window_band(k, u, y, w, h, looks, panes=4, key="", deep=.14, sill=True, edge=.075, mullion=.115, pitch=.095):
    """A long window with upright blinds behind broad light profiles. `looks` has `reveal`, `frame` and `sill`, the colour `glass` and the colours `blinds`."""
    u0, u1, v0, v1 = u - w / 2, u + w / 2, y, y + h
    z = .004 if k.detail == 2 else -deep
    if k.detail < 2:
        reveal(k, u0, v0, u1, v1, z, looks["reveal"])
    k.panel((u0, v0, z), (u1, v0, z), (u0, v1, z), "glass", looks["glass"], 0.0)
    band_frame(k, u, y, w, h, panes, z, looks["frame"], edge, mullion)
    if k.detail == 0:
        vertical_blinds(k, u, y, w, h, panes, z, looks["blinds"], pitch)
        if sill:
            _sill(k, u, v0, w, key, looks["sill"])


def round_window(k, u, y, r, looks, trim=.11, deep=.22, lit=.08, bar=.09):
    """A full circle in masonry with a light ring and one level bar, `y` at its middle; nothing upright and no sill.

    The hole in the wall is the square round the circle and its `trim`; this fills the corners again. `looks` has the
    finishes `wall`, `frame` and `gap` and the colours `dark` and `lit`.
    """
    d = k.detail; n = (48, 24, 16)[d]; outer = r + trim
    theta = np.arange(n) * (2 * np.pi / n)
    cs, sn = np.cos(theta), np.sin(theta)

    def ring(radius, z):
        return np.stack([u + radius * cs, y + radius * sn, np.full(n, z)], axis=1)
    frame, glass_z = looks["frame"], -deep if d < 2 else .004
    if d < 2:
        square = ring(outer / np.maximum(np.abs(cs), np.abs(sn)), 0)          # takes in the four exact corners
        k.grid(np.stack([square, ring(outer, 0)]), *looks["wall"], close=True)
        k.grid(np.stack([ring(outer, 0), ring(outer, glass_z)]), *looks["wall"], close=True)
    # Keep the pane UV vertical so weather accumulates at the actual lower arc.
    k.poly(ring(r, glass_z).tolist(), "glass", between(looks["dark"], looks["lit"], lit), lit, along=(1, 0, 0))
    z = glass_z + (.035 if d < 2 else .009)
    if d < 2:
        k.grid(np.stack([ring(outer, glass_z), ring(r + .065, glass_z)]), *looks["gap"], close=True)
    with k.using(snow=0.0):
        if d == 0:
            k.grid(np.stack([ring(r + .065, z - .012), ring(r + .065, z), ring(r, z), ring(r, glass_z)]), *frame, close=True)
        else:
            k.grid(np.stack([ring(r + .065, z), ring(r, z)]), *frame, close=True)
        half_h = bar / 2
        half_w = np.sqrt(r * r - half_h * half_h)
        if d == 0:
            k.box((u, y, z), (2 * half_w, 2 * half_h, .045), *frame, skip="-z")
        else:
            k.panel((u - half_w, y - half_h, z + .004), (u + half_w, y - half_h, z + .004), (u - half_w, y + half_h, z + .004), *frame)


def sectional_door(k, u, y, w, h, looks, deep=.14):
    """A closed door of level sections, set back in masonry. `looks` has `reveal`, `door`, `joint` and `casing`."""
    d = k.detail; u0, u1, top = u - w / 2, u + w / 2, y + h
    z = -deep if d < 2 else .03
    with k.using(snow=0.0):
        if d < 2:
            reveal(k, u0, y, u1, top, z, looks["reveal"])
        k.panel((u0, y, z), (u1, y, z), (u0, top, z), *looks["door"])
        if d < 2:
            for i in range(1, (11, 4)[d]):
                k.box(((u0 + u1) / 2, y + (top - y) * i / (11, 4)[d], z + .005), (u1 - u0, .022, .02), *looks["joint"], skip="-z")
            k.box(((u0 + u1) / 2, top + .05, .05), (u1 - u0 + .2, .1, .1), *looks["casing"])


def roller_shutter(k, u, y, w, h, looks, deep=.075, slat=.065):
    """A closed outside blind between guide rails under a light casing, which stay at every level. `looks` has `curtain`, `guide` and `casing`."""
    left, right, top = u - w / 2, u + w / 2, y + h
    z = -deep if k.detail < 2 else .004
    if k.detail < 2:
        reveal(k, left, y, right, top, z, worn(looks["guide"], .06))
    with k.using(snow=0.0):
        k.panel((left, y, z), (right, y, z), (left, top, z), *looks["curtain"])
        for x in (left + .025, right - .025):
            k.box((x, y + h / 2, z + .018), (.05, h, .036), *looks["guide"], skip="-z")
        k.box((u, top + .045, .045), (w + .09, .09, .13), *looks["casing"], skip="-z")
        if k.detail == 0:
            count = int(h / slat)
            for i in range(1, count):
                v = y + h * i / count
                k.panel((left + .05, v - .003, z + .002), (right - .05, v - .003, z + .002), (left + .05, v + .003, z + .002),
                        *shaded(looks["curtain"], .86))
