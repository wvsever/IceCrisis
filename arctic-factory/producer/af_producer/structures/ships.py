"""AF-SHIP-001: a coastal fishing boat, a stern trawler, an offshore supply ship, a polar icebreaker and a rescue boat.

Bow towards -Z, midships at the origin, sea level at Y = 0. Ships are drawn in metres aft of the bow, converted by `Z`.
"""
from contextlib import contextmanager
import numpy as np
from ..mesh import unit
from .kit import Part
from .ships_details import (anchor_wash, bilge_keels, cable_tray, chafe, crust, draught_marks, drift, eaves_ice, fire_point, foot_ice, frosted_rail, glaze, hull_ice, hull_text,
                            lettering, load_line, lump, nav_light, noise, on_plate, pane_view, patch, propeller, rudder, scuppers, stain, streak, wiper)
from .ships_hull import (ALU, ANTIFOUL, BLACK, CREAM, DARK, DECK, GALV, GREY, ORANGE, PANE, RUBBER, STEEL, WHITE, WOOD, YELLOW, Hull, curve, pick, quads,
                         ring, smooth, spar)

# ---- drawing helpers -----------------------------------------------------------------------------------------------
def bar(k, points, r, surface=ALU, tint=GALV, wear=.3, sides=8, closed=False, caps=True):
    k.pipe(points, r, surface, tint, wear, max(3, pick(k, sides, sides // 2, 3)), caps=caps and k.detail == 0, closed=closed)


def round_(k, a, b, r, surface=STEEL, tint=GREY, wear=.2, sides=12, top=None):
    k.cylinder(a, b, r, surface, tint, wear, pick(k, sides, max(5, sides // 2), 4), top)


def wire(k, a, b, r=.011, tint=(.2, .2, .2)):
    """Rope or stay."""
    k.pipe([a, b], r * pick(k, 1, 1.5, 1.8), ALU, tint, .4, pick(k, 5, 3, 3), caps=False)


def offset(plan, d):
    """Move the edges of a (x, z) outline outward by d; the outline runs counter-clockwise from above."""
    p = np.array(plan, np.float64); e = np.roll(p, -1, 0) - p; e /= np.linalg.norm(e, axis=1, keepdims=True)
    n = np.stack([-e[:, 1], e[:, 0]], 1); m = np.roll(n, 1, 0); return p + (n + m) * (d / (1 + (n * m).sum(1)))[:, None]


def outline(half, z0, z1, nose=0, chamfer=0, tail=None):
    """Symmetrical outline: `chamfer` cuts the front corners sideways and `nose` lengthwise."""
    front = [(half - chamfer, z0), (-half + chamfer, z0)] + ([(-half, z0 + nose)] if nose else [])
    back = [(-(tail or half), z1), (tail or half, z1)] + ([(half, z0 + nose)] if nose else [])
    return front + back


def level_top(k, plan, y, surface, tint, wear=.25, along=(0, 0, 1)):
    """Horizontal face over a convex outline, divided so that shade falls on it."""
    p = np.array(plan, np.float64); lo, hi = p[:, 1].min(), p[:, 1].max(); c = pick(k, 1.5, 4, 1e9)
    zs = np.unique(np.round(np.concatenate([p[:, 1], np.linspace(lo, hi, max(1, int(np.ceil((hi - lo) / c))) + 1)]), 5)); rows = []
    for z in zs:
        x = [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for a, b in zip(p, np.roll(p, -1, 0))
             if abs(a[1] - b[1]) > 1e-4 and min(a[1], b[1]) - 1e-4 <= z <= max(a[1], b[1]) + 1e-4]
        x += [a[0] for a in p if abs(a[1] - z) < 1e-4]; rows.append((min(x), max(x)))
    r = np.array(rows); n = max(1, int(np.ceil((r[:, 1] - r[:, 0]).max() / c))); t = np.linspace(0, 1, n + 1)
    q = np.stack(np.broadcast_arrays(r[:, :1] + (r[:, 1:] - r[:, :1]) * t, y, zs[:, None]), -1)
    k.grid(q[::-1], surface, tint, wear, uv=q[::-1][..., [2, 0]] if along[2] else q[::-1][..., [0, 2]])


def slab(k, plan, y, thick=.14, over=.0, tint=DECK, edge=WHITE, surface=STEEL, wear=.25, under=True):
    """Deck or roof plate with a visible edge; y is its upper face."""
    p = offset(plan, over) if over else np.array(plan, np.float64)
    level_top(k, p, y, surface, tint, wear)
    a = np.stack([p[:, 0], np.full(len(p), y), p[:, 1]], 1); b = a - (0, thick, 0)
    quads(k, np.stack([b, np.roll(b, -1, 0), np.roll(a, -1, 0), a], 1), STEEL, edge, wear)
    if under and k.detail < 2:
        k.poly(b[::-1], STEEL, edge, wear)


@contextmanager
def on_wall(k, a, b, pitch=0.0):
    """Frame on a wall seen from outside: +X from a to b, +Y up, +Z out of the wall. Returns its length."""
    d = np.subtract(b, a)
    with k.at(a, yaw=np.degrees(np.arctan2(-d[2], d[0])), pitch=pitch):
        yield float(np.hypot(d[0], d[2]))


# ---- walls with openings --------------------------------------------------------------------------------------------
def row(n, w, h, v, lo=.5, hi=None):
    """n windows w by h metres with the sill at height v, spread over the wall from `lo` to `hi` metres off its ends."""
    return "row", n, w, h, v, lo, lo if hi is None else hi


def port(u, v, r=.16):
    return "port", u, v, r


def door(u, tint=None, w=.75, h=1.85, window=True):
    return "door", u, w, h, tint, window


def wall(k, length, height, items=(), tint=WHITE, wear=.09, skew=(0, 0), frame=None, surface=STEEL, key="", lamp=.12, gear=True, ice=0.0, helm=False):
    """Wall in the frame of on_wall, widening by `skew` at the top. Windows are real recesses at close range.

    `ice` above .25 or below 0 puts ice on the ledges of the windows; the bank at the foot of the walls is drawn by `house`. `helm` marks the windows as those of a steering position whatever their size.
    """
    X = lambda u, v: np.array((u + (skew[0] * (1 - u / length) + skew[1] * u / length) * v / height, v, 0.0))
    frame = frame or tint; panes = []
    for it in items:
        if it[0] != "row":
            continue
        _, n, w, h, v, lo, hi = it; space = length - lo - hi
        if k.detail == 2 and n > 1:
            # as dark as the row it replaces
            f = h * (n * w / space) ** .7 / 2; panes.append((lo, v + h / 2 - f, length - hi, v + h / 2 + f)); continue
        for i in range(n):
            u = lo + (space - w) * (i / (n - 1) if n > 1 else .5); panes.append((u, v, u + w, v + h))
    cut = panes if k.detail == 0 else []
    line = lambda total, c: np.unique(np.round(np.concatenate([np.linspace(0, total, max(1, int(np.ceil(total / k.cell))) + 1)] + [[p[c],
            p[c + 2]] for p in cut]), 4))
    def tidy(c, total):                                          # drop the regular lines that fall close to an opening
        fixed = {0.0, round(total, 4)} | {round(p[i], 4) for p in cut for i in ((0, 2) if c == 0 else (1, 3))}
        return np.array([x for x in line(total, c) if x in fixed or all(abs(x - f) > .35 for f in fixed)])
    cu, cv = tidy(0, length), tidy(1, height); gu, gv = np.meshgrid(cu, cv)
    p = np.stack([gu + (skew[0] * (1 - gu / length) + skew[1] * gu / length) * gv / height, gv, np.zeros_like(gu)], -1)
    mu, mv = np.meshgrid((cu[1:] + cu[:-1]) / 2, (cv[1:] + cv[:-1]) / 2); keep = np.ones(mu.shape, bool)
    for a in cut:
        keep &= ~((mu > a[0]) & (mu < a[2]) & (mv > a[1]) & (mv < a[3]))
    r, c = np.nonzero(keep); i = r * len(cu) + c; w = len(cu); shift = (k.rand(f"wall{key}") * 4, 0)
    k.add(p.reshape(-1, 3), np.concatenate([np.stack([i, i + 1, i + w + 1], 1), np.stack([i, i + w + 1, i + w], 1)]),
          np.broadcast_to((0, 0, 1.0), (p.size // 3, 3)), p.reshape(-1, 3)[:, :2] * (1, -1) + shift, surface, tint, wear)
    faces, seals, glass, views = [], [], ([], []), []
    for j, (u0, v0, u1, v1) in enumerate(panes):
        q = np.array([X(u0, v0), X(u1, v0), X(u1, v1), X(u0, v1)]); lit = 1 if k.rand(f"lit{key}{j}") < lamp and k.detail < 2 else 0
        if k.detail:
            glass[lit].append(q + (0, 0, .035)); continue
        big = helm or v1 - v0 > .95 and u1 - u0 > .5; e = .05 if big else .06; g = .035 if big else .025
        o = np.array([X(u0 - e, v0 - e), X(u1 + e, v0 - e), X(u1 + e, v1 + e), X(u0 - e, v1 + e)])
        i = np.array([X(u0 + g, v0 + g), X(u1 - g, v0 + g), X(u1 - g, v1 - g), X(u0 + g, v1 - g)])
        front = (0, 0, .04); deep = (0, 0, -.11)
        faces += [ring(q + front, o + front), ring(o + front, o), ring(q + deep, q + front)]     # raised frame and the reveal
        seals += [ring(i + deep + (0, 0, .025), q + deep + (0, 0, .025)), ring(i + deep, i + deep + (0, 0, .025))]
        views += list(pane_view(k, i + deep, (key, j), "bridge" if big else "cabin"))
        if big and gear and key[-1:] in "015":                          # ahead and on the front corners
            wiper(k, i + deep, (key, j))
        if not big and surface == STEEL and v0 > .2:                    # rust that weeps from the lower corners of the frame
            for u in (u0 - .03, u1 + .03):
                if k.rand((key, j, u > u0)) < .55:
                    stain(k, X(u, v0 - e), k.rand((key, j, "l", u > u0), .2, min(.9, v0 - .1)), .07, k.rand((key, j, "s", u > u0), .25, .7), tint, (key, j))
    if faces:
        quads(k, np.concatenate(faces), STEEL, frame, wear); quads(k, np.concatenate(seals), RUBBER, BLACK, .2)
    for q, look, light in views:
        quads(k, [q], "glass", look, light)
    for lit, g in enumerate(glass):
        if g:
            quads(k, g, "glass", PANE if not lit else (.09, .105, .115), .16 * lit)
    for it in items:
        if it[0] == "port" and k.detail < 2:
            porthole(k, X(it[1], it[2]), it[3])
        elif it[0] == "door":
            _, u, w, h, paint, window = it; paint = paint or tint
            if k.detail == 0:
                k.box((u, h / 2 + .22, .02), (w + .14, h + .14, .04), STEEL, tint, wear, skip="-z", cell=9)
                k.box((u, h / 2 + .22, .055), (w, h, .06), STEEL, paint, wear + .1, skip="-z", cell=9)
                for s in (-1, 1):
                    k.box((u + s * w * .43, .22 + h * .5, .095), (.03, h * .8, .03), ALU, GALV, .3, skip="-z", cell=9)
                if window:
                    porthole(k, (u, 1.72, .085), .13)
            else:
                k.box((u, h / 2 + .22, .02), (w, h, .06), STEEL, np.multiply(paint, .8), wear, skip="-z-y", cell=9)


    if k.detail == 0 and surface == STEEL and gear and length > 3:
        wall_gear(k, length, height, items, panes, X, tint, key)
    if (ice > .25 or ice < 0) and k.detail < 2:
        for j, a in enumerate(panes):                            # ledges on the window sills and heads
            glaze(k, [X(a[0] - .05, a[1] - .05) + (0, 0, .05), X(a[2] + .05, a[1] - .05) + (0, 0, .05)], .035, (key, "sill", j), .012, .12, .75); glaze(k, [X(a[0] - .05, a[3] + .06) + (0, 0, .03), X(a[2] + .05, a[3] + .06) + (0, 0, .03)], .026, (key, "head", j), .01, 0, .55)


def wall_gear(k, length, height, items, panes, X, tint, key):
    """Storm rail, lamps over the doors, pipes and louvres where the wall has room."""
    doors = [(it[1] - it[2] / 2 - .2, it[1] + it[2] / 2 + .2) for it in items if it[0] == "door"]
    ports_ = [(it[1] - .4, it[1] + .4) for it in items if it[0] == "port"]
    edges = [.25] + [e for d in sorted(doors) for e in d] + [length - .25]
    for a, b in zip(edges[::2], edges[1::2]):
        if b - a > .8:
            pts = [X(a, .98), X(a, .98) + (0, 0, .09), X(b, .98) + (0, 0, .09), X(b, .98)]; k.pipe(pts, .019, ALU, GALV, .3, 6, caps=False)
            for i in range(1, int((b - a) / 1.6)):
                q = X(a + 1.6 * i, .98); k.pipe([q, q + (0, 0, .09)], .012, ALU, GALV, .3, 4, caps=False)
    for it in items:
        if it[0] == "door" and it[3] + .5 < height:
            q = X(it[1], it[3] + .42); k.box(q + (0, 0, .07), (.2, .1, .14), STEEL, GREY, .25, skip="-z")
            k.box(q + (0, -.07, .08), (.15, .05, .1), "glass", (.72, .70, .62), .3)
    if panes and height > 2.2:                                     # gutter over the windows, drained at the ends
        a, b = min(p[0] for p in panes) - .15, max(p[2] for p in panes) + .15; v = max(p[3] for p in panes) + .15
        if v < height - .12:
            k.beam(X(a, v) + (0, 0, .03), X(b, v) + (0, 0, .03), .06, .03, STEEL, tint, .3)
    if length > 6 and height > 2.3:
        cable_tray(k, X(.3, height - .16), X(length - .3, height - .16), key, 3 + int(k.rand(f"tray{key}") * 3))
    busy = doors + ports_ + [(p[0] - .12, p[2] + .12) for p in panes]
    if length > 5:
        for i in range(12):
            u = k.rand(f"fire{key}{i}", .6, length - 1.1)
            if all(u + .75 < c or u - .45 > e for c, e in doors + ports_) and all(u + .75 < p[0] or u - .45 > p[2] or p[1] > 1.45 for p in panes):
                fire_point(k, X(u, .95)); doors = doors + [(u - .45, u + .75)]; busy.append(doors[-1]); break
    free = lambda a, b: a > .3 and b < length - .3 and all(b < c or a > d for c, d in busy)
    for i in range(int(length / 2.2)):
        u = k.rand(f"pipe{key}{i}", .3, length - .3); kind = k.rand(f"kind{key}{i}")
        if kind < .45 and free(u - .08, u + .08):
            r = .03 + .03 * k.rand(f"r{key}{i}")
            k.pipe([X(u, .05) + (0, 0, .11), X(u, height - .02) + (0, 0, .11)], r, STEEL, tint, .25, 8, caps=False); busy.append((u - .1, u + .1))
            for v in (.5, 1.5, height - .3):
                k.box(X(u, v) + (0, 0, .055), (r * 2.6, .04, .11), STEEL, tint, .3, skip="-z")
        elif all(u + .4 < c or u - .4 > d for c, d in doors + ports_) and .5 < u < length - .5:
            busy.append((u - .4, u + .4)); q = X(u, .5); k.box(q + (0, 0, .03), (.62, .46, .06), STEEL, tint, .25, skip="-z")
            for j in range(4):
                k.box(q + (0, -.15 + j * .1, .075), (.52, .035, .05), STEEL, GREY, .35, skip="-z")


def brackets(k, plan, y, plate, step=2.4, tint=WHITE):
    """Knees under a plate where it projects beyond the wall outline."""
    if k.detail:
        return
    p, q = np.array(plan, np.float64), np.array(plate, np.float64); along = np.roll(q, -1, 0) - q; normal = np.stack([-along[:, 1], along[:, 0]], 1)
    for a, b in zip(p, np.roll(p, -1, 0)):
        e = b - a; size = np.linalg.norm(e); e /= size; o = np.array((-e[1], e[0])); m = max(1, int(size / step))
        for j in range(m):
            c = a + e * size * (j + .5) / m; facing = normal @ o; ahead = facing > 1e-6
            reach = float((((q - c) * normal).sum(1)[ahead] / facing[ahead]).min()) - .06
            if reach < .2:
                continue
            f = c + o * reach
            for s in (-1, 1):
                w = e * .015 * s
                g = [(c[0] + w[0], y - .16 - reach * .3, c[1] + w[1]), (f[0] + w[0], y - .08, f[1] + w[1]), (f[0] + w[0], y, f[1] + w[1]),
                        (c[0] + w[0], y, c[1] + w[1])]
                k.poly(g if s < 0 else g[::-1], STEEL, tint, .15)


def fairleads(k, h, zs, line=None, tint=DARK):
    """Oval mooring openings with thick lips through the bulwark."""
    if k.detail == 0:
        for z in zs:
            y = h.level(z, line) + .62; n = 14; a = np.arange(n) * 2 * np.pi / n
            for s in (0, 1):
                with k.mirror() if s else k.at():
                    with h.frame(k, z, y):
                        k.pipe([(.34 * np.cos(x), .2 * np.sin(x), .0) for x in a], .075, STEEL, tint, .55, 8, closed=True)
                        k.poly([(.33 * np.cos(x), .19 * np.sin(x), .012) for x in a], STEEL, BLACK, .4)


def porthole(k, p, r, tint=GALV):
    """Round window with a proud ring, facing +Z."""
    n = pick(k, 14, 6, 4); base = np.asarray(p, np.float64)
    if k.detail == 0:
        k.lathe([(r * 1.35, 0), (r * 1.3, .035), (r * 1.02, .035), (r * .98, .008)], STEEL, tint, .35, n, base, (0, 0, 1))
        k.lathe([(r, .012), (0, .012)], "glass", PANE, 0, n, base, (0, 0, 1))
    else:
        k.lathe([(r * 1.1, .04), (0, .04)], "glass", PANE, 0, n, base, (0, 0, 1))


def house(k, plan, y, height, items=None, flare=0.0, tint=WHITE, wear=.09, frame=None, key="", lamp=.12, surface=STEEL, ice=(), helm=False, top=None):
    """Closed ring of walls on an outline. items: {edge number: openings}; edge 0 is the front, `flare` leans walls outward, `top` is any other
    outline at the head with edges parallel to those of the plan.
    ice: {edge number: share covered by frozen spray}."""
    base = np.array(plan, np.float64); items = items or {}; count = len(base)
    top = np.array(top, np.float64) if top is not None else offset(plan, flare) if flare else base
    for i in range(count):
        a, b = base[i], base[(i + 1) % count]; e = (b - a) / np.linalg.norm(b - a); lean = float((top[i] - a) @ (-e[1], e[0])); slope = float(np.hypot(height, lean))
        with on_wall(k, (a[0], y, a[1]), (b[0], y, b[1]), np.degrees(np.arcsin(lean / slope))) as length:
            wall(k, length, slope, items.get(i, ()), tint, wear, ((top[i] - a) @ e, (top[(i + 1) % count] - b) @ e), frame, surface, f"{key}{i}",
                    lamp, ice=dict(ice).get(i, 0.0), helm=helm)
    if ice and k.detail < 2:                                        # spray that froze on; windows, doors and scuttles keep clear
        holes = {}
        for i, its in items.items():
            size = float(np.linalg.norm(base[(i + 1) % count] - base[i])); q = holes[i] = []
            for it in its:
                if it[0] == "row":
                    q.append((it[5], it[4], size - it[6], it[4] + it[3]))
                elif it[0] == "door":
                    q.append((it[1] - it[2] / 2, 0, it[1] + it[2] / 2, it[3]))
                elif it[0] == "port":
                    q.append((it[1] - it[3], it[2] - it[3], it[1] + it[3], it[2] + it[3]))
        foot_ice(k, base, top, y, height, dict(ice), holes, f"foot{key}", tint)


def rails(k, plan, y, inset=.08, gaps=(), **kw):
    """Hand rail round an outline without the edges in `gaps`."""
    with k.using(snow=0.0):                                      # settled snow would break such thin bars into dots
        p = offset(plan, -inset); n = len(p); runs = []
        if k.detail == 2:                                            # only the top bar, to keep the outline of the decks
            for i in range(n):
                if i not in gaps:
                    a, b = p[i], p[(i + 1) % n]; k.pipe([(a[0], y + 1.0, a[1]), (b[0], y + 1.0, b[1])], .035, ALU, (.75, .76, .76), .3, 3, caps=False)
            return
        if not gaps:
            k.rail([(x, y, z) for x, z in p], closed=True, bars=kw.pop("bars", 3), **kw); return
        start = (max(gaps) + 1) % n; run = []
        for i in [(start + j) % n for j in range(n)]:
            if i in gaps:
                if len(run) > 1:
                    runs.append(run)
                run = []
            else:
                run = run or [p[i]]; run.append(p[(i + 1) % n])
        if len(run) > 1:
            runs.append(run)
        for r in runs:
            k.rail([(x, y, z) for x, z in r], bars=kw.get("bars", 3), **{a: b for a, b in kw.items() if a != "bars"})


# ---- deck fittings ---------------------------------------------------------------------------------------------------
def bollards(k, p, yaw=0, size=1.0, tint=DARK):
    if k.detail == 2:
        return
    with k.at(p, yaw, scale=size):
        if k.detail == 0:
            k.box((0, .04, 0), (.4, .08, 1.1), STEEL, tint, .35, skip="-y")
        for z in (-.33, .33):
            if k.detail == 0:
                k.lathe([(.13, .05), (.13, .5), (.18, .53), (.18, .58), (.12, .62), (0, .62)], STEEL, tint, .45, 12, (0, 0, z))
            else:
                k.lathe([(.14, 0), (.16, .6), (0, .62)], STEEL, tint, .4, 5, (0, 0, z))


def winch_winding(w, r):
    """Continuous outer rope layer on a drum along X, with clearance to both flanges.

    The nominal packed radius remains .72*r. The rope diameter is derived
    from the available width so the adjacent turns sit close together.
    Bounded tessellation is sufficient for close views; distant LODs use the
    original smooth packed cylinder.
    """
    span = w - .06  # space between the inner faces of the flanges
    if not np.isfinite([w, r]).all() or span <= 0 or r <= 0:
        raise ValueError("invalid winch dimensions")
    turns = max(1, min(40, int(span / (.11 * r))))
    cable = min(.075 * r, span / (2.12 * turns + 2.4))
    end = span / 2 - 1.2 * cable
    theta = np.linspace(0, 2 * np.pi * turns, 16 * turns + 1)
    radius = .72 * r - cable
    points = np.column_stack((np.linspace(-end, end, len(theta)),
                              1.5 * r + radius * np.cos(theta),
                              radius * np.sin(theta)))
    return points, cable


def winch(k, p, yaw=0, w=1.4, r=.35, tint=GREY, rope=(.25, .24, .2)):
    """Drum along local X between side frames, with a motor."""
    with k.at(p, yaw):
        if k.detail == 0:
            points, cable = winch_winding(w, r)
            # Embed the winding in a packed core; no floating or loose rope.
            round_(k, (-w / 2, r * 1.5, 0), (w / 2, r * 1.5, 0),
                   .72 * r - 1.4 * cable, RUBBER, rope, .35, 40)
            k.pipe(points, cable, RUBBER, rope, .3, 6)
        else:
            round_(k, (-w / 2, r * 1.5, 0), (w / 2, r * 1.5, 0), r * .72, RUBBER, rope, .3, 16)
        if k.detail == 2:
            return
        for s in (-1, 1):
            round_(k, (s * w / 2 - .03, r * 1.5, 0), (s * w / 2 + .03, r * 1.5, 0), r, STEEL, tint, .3, 18)
            if k.detail == 0:
                k.box((s * (w / 2 + .1), r * .85, 0), (.06, r * 1.7, r * .9), STEEL, tint, .3, skip="-y")
        if k.detail == 0:
            k.box((0, .05, 0), (w + .5, .1, r * 2.2), STEEL, tint, .35, skip="-y")
            round_(k, (w / 2 + .12, r * 1.5, 0), (w / 2 + .5, r * 1.5, 0), r * .5, STEEL, tint, .25, 12)
            round_(k, (-w / 2 - .12, r * 1.5, 0), (-w / 2 - .42, r * 1.5, 0), r * .34, STEEL, tint, .4, 12, r * .42)


def mushroom(k, p, h=.9, r=.18, tint=WHITE):
    if k.detail == 2:
        return
    n = pick(k, 16, 5, 4)
    k.lathe([(r, 0), (r, h)], STEEL, tint, .25, n, p); top = np.add(p, (0, h, 0))
    k.lathe([(r, -.06), (r * 1.75, -.06), (r * 1.7, .06), (r * 1.1, .15), (0, .18)], STEEL, tint, .15, n, top, crease=60)


def gooseneck(k, p, yaw=0, h=.7, r=.06, tint=WHITE):
    if k.detail == 1:
        k.pipe([p, np.add(p, (0, h + .1, 0))], r, STEEL, tint, .3, 3, caps=False)
    if k.detail == 0:
        with k.at(p, yaw):
            k.pipe([(0, 0, 0), (0, h, 0), (0, h + .12, .05), (0, h + .16, .16), (0, h + .1, .27), (0, h - .08, .3)], r, STEEL, tint, .3, 8)


def raft(k, p, yaw=0):
    """Life raft in its canister on a cradle, lying along local X."""
    with k.at(p, yaw):
        if k.detail == 2:
            k.box((0, .55, 0), (1.3, .6, .6), RUBBER, WHITE, .1, skip="-y"); return
        n = pick(k, 24, 6, 4)
        k.lathe([(0, 0), (.22, .02), (.31, .12), (.33, .3), (.33, 1.1), (.31, 1.28), (.22, 1.38), (0, 1.4)], RUBBER, WHITE, .1, n, (-.7, .62, 0),
                (1, 0, 0), 50)
        if k.detail == 0:
            k.lathe([(.33, 0), (.36, .01), (.36, .07), (.33, .08)], RUBBER, GREY, .2, n, (-.04, .62, 0), (1, 0, 0))
            for x in (-.42, .42):
                k.box((x, .17, 0), (.06, .34, .62), STEEL, GREY, .3, skip="-y")
                k.lathe([(.335, 0), (.345, .005), (.345, .045), (.335, .05)], RUBBER, DARK, .2, n, (x - .025, .62, 0), (1, 0, 0))


def lamp(k, p, yaw=0, tint=GALV):
    """Flood light facing local -Z, tilted down."""
    if k.detail == 0:
        with k.at(p, yaw, pitch=-28):
            k.box((0, 0, .06), (.34, .24, .14), STEEL, tint, .2)
            k.box((0, 0, -.025), (.28, .18, .03), "glass", (.72, .74, .7), .25)
            k.box((0, -.2, .08), (.05, .2, .05), ALU, tint, .3)


def scanner(k, p, w=1.8, yaw=20, tint=WHITE):
    """Radar: pedestal and rotating bar."""
    with k.at(p, yaw):
        k.box((0, .16, 0), (.34, .32, .42), RUBBER, tint, .1, skip="-y")
        if k.detail == 0:
            k.cylinder((0, .3, 0), (0, .42, 0), .09, RUBBER, GREY, .1, 10)
        k.box((0, .49, 0), (w, .16, .14), RUBBER, tint, .1)


def dome(k, p, r, tint=WHITE):
    a = np.radians(np.linspace(-55, 90, pick(k, 9, 5, 4)))
    k.lathe([(r * .55, -r * 1.25), (r * .57, -r * .8)] * (k.detail == 0) + [(float(r * np.cos(x)), float(r * np.sin(x))) for x in a[:-1]] + [(0, r)],
            RUBBER, tint, .08, pick(k, 18, 8, 6), p)


def whip(k, p, h=3.0, lean=0.0):
    if k.detail:
        k.pipe([p, np.add(p, (lean, h, 0))], .02, RUBBER, WHITE, .1, 3, caps=False)
    else:
        k.cylinder(p, np.add(p, (0, h * .15, 0)), .035, RUBBER, WHITE, .1, 6)
        k.cylinder(np.add(p, (0, h * .15, 0)), np.add(p, (lean, h, 0)), .016, RUBBER, WHITE, .1, 4, .006)


def ring_buoy(k, p, yaw=0):
    """Life ring on a wall, facing local +Z."""
    if k.detail == 0:
        with k.at(p, yaw):
            t = np.arange(14) * 2 * np.pi / 14
            k.pipe([(.3 * np.cos(a), .3 * np.sin(a), .07) for a in t], .065, RUBBER, ORANGE, .15, 6, closed=True)
            for q in range(4):                                         # white reflecting bands
                k.pipe([(.3 * np.cos(a), .3 * np.sin(a), .07) for a in q * np.pi / 2 + np.linspace(.6, .97, 3)], .072, RUBBER, WHITE, .1, 7, caps=False)


def ladder(k, p, h, yaw=0, width=.42, tint=GALV):
    """Vertical ladder; the climber faces local -Z."""
    if k.detail == 2:
        return
    with k.at(p, yaw):
        for s in (-1, 1):
            k.box((s * width / 2, h / 2, 0), (.05, h, .05), ALU, tint, .35, cell=9)
        if k.detail == 0:
            for i in range(1, int(h / .3) + 1):
                k.pipe([(-width / 2, i * .3 - .1, 0), (width / 2, i * .3 - .1, 0)], .016, ALU, tint, .35, 4, caps=False)


def stairs(k, foot, head, width=.7, tint=GREY):
    """Inclined ladder between two decks with hand rails."""
    a, b = np.array(foot, np.float64), np.array(head, np.float64); d = b - a; run = float(np.hypot(d[0], d[2]))
    if k.detail == 2:
        side = np.array((-d[2], 0, d[0])) / run * width / 2; q = [a - side, a + side, b + side, b - side]; quads(k, [q, q[::-1]], ALU, GREY, .4)
        return
    with k.at(a, yaw=np.degrees(np.arctan2(-d[0], -d[2]))):               # climbs towards local -Z
        rise = d[1]
        for s in (-1, 1):
            k.beam((s * width / 2, 0, 0), (s * width / 2, rise, -run), .05, .2, STEEL, tint, .3, caps=False)
            if k.detail == 0:
                k.pipe([(s * width / 2, .15, .1), (s * width / 2, .95, .02), (s * width / 2, rise + .95, -run),
                        (s * width / 2, rise + .9, -run - .3)],
                       .02, ALU, GALV, .3, 6)
                m = max(2, int(rise / 1.2))
                for i in range(1, m + 1):
                    f = i / (m + .5)
                    k.pipe([(s * width / 2, rise * f, -run * f), (s * width / 2, rise * f + .92, -run * f)], .016, ALU, GALV, .3, 4, caps=False)
        n = int(rise / .24)
        if k.detail == 0:
            for i in range(1, n):
                k.box((0, rise * i / n, -run * i / n), (width, .03, .2), ALU, GALV, .4, cell=9)
        else:
            quads(k, [[(-width / 2, 0, 0), (width / 2, 0, 0), (width / 2, rise, -run), (-width / 2, rise, -run)]], ALU, GREY, .4)


def container(k, p, yaw, tint, length=6.06, seed=""):
    """Freight container with framed corrugated walls; doors at local +Z."""
    w, h = 2.44, 2.59
    with k.at(p, yaw):
        if k.detail == 2:
            k.box((0, h / 2, 0), (w, h, length), "corrugated", tint, .25, skip="-y"); return
        i = pick(k, .05, .0, 0); wear = .22 + .2 * k.rand(f"rust{seed}")
        k.box((0, h / 2, 0), (w - 2 * i, h - 2 * i, length - 2 * i), "corrugated", tint, wear, skip="-y")
        if k.detail:
            return
        with k.using(cell=9):
            for x in (-1, 1):
                for z in (-1, 1):
                    k.box((x * (w / 2 - .07), h / 2, z * (length / 2 - .07)), (.16, h, .16), STEEL, tint, wear)
                for y in (.08, h - .05):
                    k.box((x * (w / 2 - .05), y, 0), (.1, .16 if y < 1 else .1, length - .3), STEEL, tint, wear)
            for z in (-1, 1):
                for y in (.08, h - .06):
                    k.box((0, y, z * (length / 2 - .05)), (w - .3, .16 if y < 1 else .12, .1), STEEL, tint, wear)
            for x in (-.85, -.35, .35, .85):
                k.pipe([(x, .15, length / 2 + .02), (x, h - .12, length / 2 + .02)], .022, ALU, GALV, .3, 5, caps=False)
                k.box((x + .1, 1.05, length / 2 + .035), (.3, .05, .03), ALU, GALV, .3)
            k.box((0, h / 2, length / 2 - .035), (.03, h - .3, .03), STEEL, BLACK, .2)


def tank(k, p, yaw, length=5.0, r=1.1, tint=WHITE):
    """Horizontal cylinder in a transport frame."""
    with k.at(p, yaw):
        n = pick(k, 22, 9, 5); y = r + .25
        k.lathe([(0, 0), (r * .55, .06), (r * .9, .22), (r, .5), (r, length - .5), (r * .9, length - .22), (r * .55, length - .06), (0, length)],
                STEEL, tint, .22, n, (0, y, -length / 2), (0, 0, 1))
        if k.detail == 2:
            return
        for x in (-1, 1):
            for h in (.1, 2 * r + .4):
                k.beam((x * r, h, -length / 2 - .15), (x * r, h, length / 2 + .15), .12, .14, STEEL, GREY, .35)
            for z in (-1, 1):
                k.beam((x * r, 0, z * (length / 2 + .15)), (x * r, 2 * r + .47, z * (length / 2 + .15)), .14, .14, STEEL, GREY, .35)
        for z in (-1, 1):
            for h in (.1, 2 * r + .4):
                k.beam((-r, h, z * (length / 2 + .15)), (r, h, z * (length / 2 + .15)), .12, .12, STEEL, GREY, .35)
        if k.detail == 0:
            k.cylinder((0, y + r - .02, 0), (0, y + r + .16, 0), .3, STEEL, tint, .25, 14)
            for z in (-.3, .3):
                k.lathe([(r, 0), (r + .03, .01), (r + .03, .11), (r, .12)], STEEL, GREY, .3, n, (0, y, z * length), (0, 0, 1))
                k.box((0, .3, z * length), (r * 1.5, .5, .1), STEEL, GREY, .3)


def crane(k, p, yaw=0, height=3.0, reach=11.0, up=12.0, tint=YELLOW, r=.55, stowed=None, rest=0.0):
    """Hydraulic deck crane. The boom points to local -Z; `up` is its angle in degrees."""
    with k.at(p, yaw):
        round_(k, (0, 0, 0), (0, height, 0), r, STEEL, tint, .25, 20)
        with k.at((0, height, 0), 90):                                  # slewing house, outline seen from the side
            k.prism([(-r * 1.5, 0), (r * 1.1, 0), (r * 1.35, .45), (r * 1.2, 1.05), (r * .5, 1.72), (-r * .5, 1.72), (-r * 1.5, .95)], -r * 1.15,
                    r * 1.15, STEEL, tint, .22)
        if k.detail < 2:
            round_(k, (0, height - .12, 0), (0, height + .05, 0), r * 1.35, STEEL, GREY, .3, 20)
            k.box((0, height + .42, r * 1.5 + .3), (r * 1.7, .72, .62), STEEL, GREY, .3)
            with k.at((r * 1.15 + .42, height + .1, -.25)):
                k.box((0, .8, 0), (.8, 1.6, 1.0), STEEL, tint, .2)
                if k.detail == 0:
                    for f, a, b in (((0, 1.05, -.51), (.66, .8), 0), ((.41, 1.05, 0), (.8, .8), 90)):
                        with k.at(f, 180 if not b else 90):
                            k.box((0, 0, .01), (a[0], a[1], .02), "glass", PANE, 0)
        a = np.radians(up); root = np.array((0, height + 1.2, -r * .6)); d = np.array((0, np.sin(a), -np.cos(a)))
        tip = root + d * reach; n = np.array((0, np.cos(a), np.sin(a))); w = r * .75
        knee = root + d * reach * .55
        g = []                                                         # tapered box boom with a slimmer extension
        for q, h, b in ((root, .28, w), (root + d * reach * .3, .42, w), (knee, .3, w * .9), (knee, .21, w * .62), (tip, .16, w * .5)):
            g.append([q + n * h * sy * r / .55 + (sx * b / 2, 0, 0) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        g = np.array(g); j = [1, 2, 3, 0]
        faces = [np.stack([g[i], g[i, j], g[i + 1, j], g[i + 1]], 1) for i in range(len(g) - 1)] + [[g[0][::-1]], [g[-1]]]
        for f in faces:
            f = np.array(f); quads(k, f, STEEL, tint, .24)
        bar(k, [(0, height + .35, -r * 1.2), root + d * reach * .32 - n * .4 * r / .55], .11 * r / .55, ALU, (.72, .73, .72), .15, 10)
        drop = tip + (0, -.25, 0); low = drop - (0, max(.8, drop[1] - rest) if rest else reach * .12, 0)
        for x in pick(k, (-.05, .05), (-.05, .05), (0,)):
            wire(k, drop + (x, 0, 0), low + (x, 0, 0), .014)
        k.box(low, (.26, .42, .2), STEEL, YELLOW, .3)
        if k.detail < 2:
            round_(k, tip + (-w * .3, -.1, 0), tip + (w * .3, -.1, 0), .22 * r / .55, STEEL, GREY, .3, 14)
            if k.detail == 0:
                k.pipe([low - (0, .2, 0), low - (0, .42, 0), low - (0, .52, .1), low - (0, .45, .2), low - (0, .36, .19)], .035, STEEL, DARK, .4, 6)
                ladder(k, (0, .1, r + .09), height - .3)
                for i in range(1, 6):                                  # stiffeners round the boom
                    q = root + d * reach * .09 * i
                    k.beam(q - n * (.29 + .025 * i) * r / .55, q + n * (.29 + .025 * i) * r / .55, w + .05, .07, STEEL, tint, .3,
                            up=d) if i < 4 else None
                for s in (-1, 1):
                    k.pipe([root + n * .3 + (s * .12, 0, 0), knee + n * .36 * r / .55 + (s * .12, 0, 0)], .022, RUBBER, BLACK, .1, 5)


def _stern(s):
    return 1.0 if s < .78 else max(.3, 1 - ((s - .78) / .24) ** 2.6)


def lifeboat(k, p, yaw=0, length=6.0, tint=ORANGE, closed=True):
    """Orange boat along local Z, bow to -Z; enclosed, or an open rescue boat with a tube collar."""
    w, h = length * .185, length * .15
    with k.at(p, yaw):
        t = np.linspace(0, 1, pick(k, 21, 9, 5)); m = pick(k, 20, 8, 6); rings = []
        for s in t:
            f = max(1e-3, (1 - (1 - min(s / .45, 1)) ** 2.2) ** .62) * _stern(s); a = np.arange(m) * 2 * np.pi / m
            x, y = np.cos(a), np.sin(a); up = h * (1.28 if closed else .55) * min(1, .35 + 1.1 * f)
            rings.append(np.stack([w * f * np.sign(x) * np.abs(x) ** .7,
                    np.where(y > 0, y * up, np.sign(y) * np.abs(y) ** .8 * h * (.45 + .55 * f)) + h,
                                   np.full(m, length * (s - .5))], 1))
        g = np.array(rings)
        k.grid(g, RUBBER, tint, .12, 50, close=True); k.poly(g[-1], RUBBER, tint, .12)
        if k.detail == 2:
            return
        lip = [(np.array((w * 1.02 * max(.02, (1 - (1 - min(s / .45, 1)) ** 2.2) ** .62) * _stern(s), h, length * (s - .5)))) for s in t]
        for sgn in (-1, 1):
            bar(k, [q * (sgn, 1, 1) for q in lip], .05 if closed else length * .035, RUBBER, DARK if closed else ORANGE, .15, 8)
        if closed:
            k.box((0, h * 2.42, length * .2), (w * .95, h * .75, length * .2), RUBBER, tint, .12, skip="-y")
            if k.detail == 0:
                for sgn, yw in ((1, 90), (-1, -90)):
                    for z in (-.12, .0, .2):
                        with k.at((sgn * (w * .9 if z < .1 else w * .48), h * (1.75 if z < .1 else 2.5), length * z), yw, pitch=-20 if z < .1 else 0):
                            k.box((0, 0, 0), (length * .075, h * .3, .06), "glass", PANE, 0)
                with k.at((0, h * 2.5, length * .1 - .02), 180):
                    k.box((0, 0, 0), (w * .7, h * .32, .05), "glass", PANE, 0)
                for sgn, yw in ((1, 90), (-1, -90)):
                    with k.at((sgn * w * .985, h * 1.32, 0), yw, pitch=-4):     # hatch, tape, lifting eyes
                        k.box((-sgn * length * .1, .02, 0), (length * .13, h * .62, .05), RUBBER, np.multiply(tint, .93), .15)
                        k.box((-sgn * length * .1 + .2, 0, .05), (.16, .04, .05), ALU, GALV, .2)
                        for u in (-.27, .06, .24):
                            k.box((-sgn * length * u, -h * .12, -.01), (.42, .07, .05), RUBBER, (.80, .82, .82), .1)
                    n = 7; zz = [length * (-.28 + .62 * i / (6 * n)) for i in range(6 * n + 1)]     # looped grab line
                    k.pipe([(sgn * (w * 1.02 + .05), h * (.96 - .16 * abs(np.sin(i * np.pi / 6))), z) for i, z in enumerate(zz)], .016, RUBBER,
                            (.75, .72, .62), .2, 4, caps=False)
                for z in (-.32, .32):
                    k.box((0, h * 2.28 if z < 0 else h * 2.25, length * z), (.1, h * .5, .22), STEEL, GALV, .3)
                k.lathe([(.0, 0), (.09, .02), (.1, .16), (.0, .24)], "glass", (.85, .8, .6), .4, 8, (0, h * 2.79, length * .24))
                whip(k, (w * .3, h * 2.78, length * .26), .7)
                bar(k, [(0, 0, -length * .3), (0, -.06, 0), (0, 0, length * .45)], .07, RUBBER, tint, .2, 6)
        else:
            k.box((0, h * 1.75, length * .12), (w * .7, h * .9, length * .16), RUBBER, DARK, .2)
            k.box((0, h * 1.4, length * .42), (w * .5, h * 1.2, length * .1), RUBBER, BLACK, .2)


def davit(k, p, yaw, reach, height, tint=WHITE, w=.22):
    """Curved arm standing at p, bending towards local +Z."""
    with k.at(p, yaw):
        bend = [(0, 0, 0), (0, height * .6, 0), (0, height * .85, reach * .18), (0, height, reach * .5), (0, height * .98, reach)]
        for a, b in zip(bend, bend[1:]) if k.detail == 0 else ((bend[0], bend[2]), (bend[2], bend[4])):
            k.beam(a, b, w, w * 1.3, STEEL, tint, .2, up=(0, 0, 1) if a[2] == b[2] else (0, 1, 0))


def net_drum(k, p, w=3.0, r=1.15, net=(.13, .30, .24), tint=GREY):
    """Trawl net rolled on a drum along X."""
    with k.at(p):
        n, seg = pick(k, 32, 9, 5), pick(k, 25, 5, 3); axis = r * 1.15; big, fold = 7, 9
        lump = np.array([[k.rand(f"net{i}.{j}{w}", -1, 1) for j in range(fold)] for i in range(big + 1)])
        swell = np.array([k.rand(f"roll{i}{w}", -1, 1) for i in range(big + 1)])
        def radius(x, a):                                              # uneven layers of netting, the same shape at every level
            u = np.clip((np.asarray(x) / w + .5) * big, 0, big - 1e-6); v = (np.asarray(a) / (2 * np.pi) * fold) % fold
            i, j = u.astype(int), v.astype(int) % fold
            e, f = smooth(0, 1, u - i), smooth(0, 1, v - np.floor(v)); m = lambda p, q: lump[p, q % fold]
            g = (m(i, j) * (1 - e) + m(i + 1, j) * e) * (1 - f) + (m(i, j + 1) * (1 - e) + m(i + 1, j + 1) * e) * f
            return r * (.78 + .05 * (swell[i] * (1 - e) + swell[i + 1] * e) + .045 * g)
        around = lambda x, a, out=0.0: np.stack(np.broadcast_arrays(x, axis + (radius(x, a) + out) * np.cos(a), (radius(x, a) + out) * np.sin(a)), -1)
        xs = np.linspace(-w / 2, w / 2, seg)
        k.grid(around(xs[None], np.arange(n)[:, None] * 2 * np.pi / n).transpose(1, 0, 2), "roofing", net, .5, 70, close=True)
        for s in (-1, 1):
            k.cylinder((s * w / 2 - .04, r * 1.15, 0), (s * w / 2 + .04, r * 1.15, 0), r, STEEL, tint, .2, pick(k, 28, 9, 5))
            if k.detail < 2:
                k.box((s * (w / 2 + .22), r * .62, 0), (.14, r * 1.24, .5), STEEL, tint, .3, skip="-y")
        if k.detail == 0:
            for i in range(26):                                        # meshes and cords laid over the roll
                a = k.rand(f"cord{i}{w}", 0, 6.28); x = k.rand(f"cx{i}{w}", -.46, .46) * w; run = k.rand(f"cr{i}{w}", -.5, .5) * w
                b = np.linspace(0, 2.4, 9); xx = np.clip(x + run * b / 2.4, -w * .47, w * .47)
                k.pipe(around(xx, a + b, .012), (.014, .02, .034)[i % 3], RUBBER, ((.2, .36, .28), (.10, .22, .18), (.55, .52, .42))[i % 3], .4, 5)
            for i in range(7):
                a = k.rand(f"fl{i}{w}") * 1.6 - .5; x = (i / 6 - .5) * w * .8
                k.lathe([(.1 * np.cos(q), .1 * np.sin(q)) for q in np.linspace(-1.57, 1.57, 7)], RUBBER, (.80, .42, .12), .2, 11,
                        around(np.float64(x), a, .05))
            round_(k, (w / 2 + .3, r * 1.15, 0), (w / 2 + .75, r * 1.15, 0), .26, STEEL, tint, .3, 14)


def coil(k, p, r=.32, turns=4, tint=(.62, .55, .38), thick=.028):
    if k.detail == 0:
        n = 12
        pts = [((r + .03 * (i // n % 2)) * np.cos(i * 2 * np.pi / n), thick + i / n * thick * 1.7,
                (r + .03 * (i // n % 2)) * np.sin(i * 2 * np.pi / n)) for i in range(turns * n)]
        with k.at(p):
            k.pipe(pts, thick, RUBBER, tint, .35, 5)


def fish_box(k, p, yaw, tint, ice=False):
    """Stackable plastic tub, open on top."""
    with k.at(p, yaw):
        if k.detail:
            k.box((0, .13, 0), (.8, .26, .46), RUBBER, tint, .2, skip="-y"); return
        lo, up = np.array([(-.36, 0, .2), (.36, 0, .2), (.36, 0, -.2), (-.36, 0, -.2)]), np.array([(-.4, .26, .23), (.4, .26, .23), (.4, .26, -.23),
                (-.4, .26, -.23)])
        rim, floor = up * (.93, 1, .9), lo * (.93, 0, .9) + (0, .19 if ice else .03, 0); f = lambda a, b: ring(b, a)
        quads(k, np.concatenate([f(lo, up), f(up, rim), f(rim, floor)]), RUBBER, tint, .2)
        quads(k, [floor], "snow" if ice else RUBBER, (.9, .93, .95) if ice else np.multiply(tint, .8), .2)


def fender(k, p, r=.17, h=.62, tint=(.80, .36, .12)):
    """Pear-shaped buoy fender hanging from p."""
    k.lathe([(0, 0), (r * .6, .03), (r, h * .3), (r, h * .55), (r * .55, h * .85), (r * .2, h), (0, h + .02)], RUBBER, tint, .2, pick(k, 14, 6, 4),
            np.subtract(p, (0, h, 0)))


def anchor(k, size=1.0, tint=DARK):
    """Stockless anchor drawn up into its pipe; local +Z is outward, the shank goes up into the hull."""
    with k.at((0, 0, 0), scale=size):
        if k.detail == 2:
            return
        if k.detail == 0:
            k.lathe([(.40, -.05), (.44, .06), (.38, .14), (.26, .12), (.22, -.02)], STEEL, tint, .55, 18, (0, .55, 0), (0, 0, 1))
            k.lathe([(.23, .03), (0, .03)], STEEL, BLACK, .3, 12, (0, .55, 0), (0, 0, 1))
        k.box((0, .12, .17), (.17, .95, .15), STEEL, tint, .6)
        k.box((0, -.42, .19), (.95, .24, .28), STEEL, tint, .6)
        for s in (-1, 1):
            q = [(s * .40 - .1, -.36), (s * .40 + .1, -.36), (s * .47 + .04, .28), (s * .47 - .04, .28)]
            k.prism(q, .17, .30, STEEL, tint, .6)


def funnel(k, p, height, long_=2.6, wide=1.5, tint=WHITE, band=(.5, .14, .1), pipes=2, rake=.12):
    """Oval funnel, long axis along Z, with a dark top and exhaust pipes."""
    n = pick(k, 28, 10, 6)
    with k.at(p):
        a = np.arange(n) * 2 * np.pi / n
        def loop(y, f):
            return np.stack([wide / 2 * f * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .85, np.full(n, y), -long_ / 2 * f * np.sin(a) + rake * y], 1)
        for y0, y1, f, t in ((0, .62, 1.0, tint), (.62, .82, 1.008, band), (.82, 1, 1.0, BLACK)):
            k.grid([loop(height * y0, f), loop(height * y1, f * .985)], STEEL, t, .22, 60, close=True)
        k.grid([loop(height, .985), loop(height + .05, 1.03), loop(height + .1, .98),
                loop(height - .15, .9)] if k.detail == 0 else [loop(height, .985), loop(height, .5)], STEEL, BLACK, .25, 40, close=True)
        k.poly(loop(height - .15 if k.detail == 0 else height, .9 if k.detail == 0 else .5), STEEL, BLACK, .3)
        for i in range(pipes):
            z = (i - (pipes - 1) / 2) * long_ * .32 + rake * height
            round_(k, (0, height - .15, z), (0, height + .75, z + .12), wide * .13, STEEL, DARK, .5, 12)
        if k.detail == 0:
            for s in (-1, 1):
                for j in range(5):                                     # air intake louvres
                    k.box((s * wide * .495, height * .2 + j * .16, rake * height * .3), (.09, .05, long_ * .34), STEEL, GREY, .3)


def mast_light(k, p, tint=DARK):
    if k.detail == 0:
        k.cylinder(p, np.add(p, (0, .22, 0)), .07, "moulded", tint, .1, 8)
        k.cylinder(np.add(p, (0, .06, 0)), np.add(p, (0, .16, 0)), .076, "glass", (.7, .7, .6), .2, 8)


# ---- vessels ---------------------------------------------------------------------------------------------------------
def fishing_boat(k):
    """Twelve-metre decked coastal boat: wheelhouse aft, hold and derrick amidships, hauler to starboard, net drum on the stern."""
    L = 12.4; Z = lambda m: m - L / 2; blue, rail = (.17, .33, .40), (.47, .20, .11)
    h = Hull(L, 4.3, stem=[(-1.45, 1.5), (-1.2, 1.12), (-.4, .82), (1.0, .42), (2.3, 0)],
            stern=[(-1.45, 11.0), (-.6, 11.35), (.0, 11.75), (.9, 12.2), (1.7, 12.4)],
             keel=[(0, -1.25), (6, -1.4), (12.4, -1.5)], deck=[(0, 1.62), (2, 1.28), (5, .86), (8, .74), (10.5, .86), (12.4, 1.06)],
             top=[(0, 2.45), (2, 2.05), (5, 1.58), (8, 1.42), (10.5, 1.5), (12.4, 1.68)], bow=(.5, 2.2, 1.65), entry=(.55, 1.9, 1.25),
             cruiser=(.3, 2.3, 2.0),
             waterline=.93, flare=1.5, bilge=(1.9, 1.7), forefoot=1.1, thickness=.07, bands=(.12, .26))
    dark = (.42, .19, .11); ports = [(Z(a), Z(a + .5)) for a in (4.4, 6.2, 8.0, 9.6)]
    spots = [(Z(a + .25), h.level(Z(a)) + .08, .4, .22, .35) for a in (4.4, 6.2, 8.0, 9.6)] + [(Z(1.15), 1.75, .5, .2, .5)]
    h.draw(k, (ANTIFOUL, WHITE, blue, CREAM), 64, (6, 6, 3), "painted-boards", .17, ports, spots)
    h.bulwark(k, CREAM, surface="painted-boards", wear=.3, cap=rail, cap_size=(.05, .06), stays=.62, depth=.14)
    h.deck_plate(k, (.62, .55, .46), WOOD, .45, camber=.05, across=.5)
    h.strake(k, h.deck, .055, rail, WOOD, .62); h.strake(k, lambda s: h.deck(s) + .005, .02, GALV, ALU, .7, z0=Z(.3), z1=Z(11.8), sink=2.6); h.strake(k, lambda s: h.deck(s) * .5 + .18, .035, CREAM, "painted-boards", .3, z0=Z(1.2), z1=Z(11.4))
    y = lambda m: h.level(Z(m))
    # keel, rudder
    k.box((0, -1.3, Z(6.2)), (.16, .4, 8.6), WOOD, ANTIFOUL, .3)
    propeller(k, (0, -1.02, Z(11.36)), .36, 3); rudder(k, (0, -.4, Z(11.68)), 1.05, .55, ANTIFOUL)
    # registration, a steel plate where the line comes in, tyres on ropes
    hull_text(k, h, "QN 47", .25, Z(2.45), 1.37, (.10, .13, .15), .4)
    def stern_place(u, v):
        s = np.linspace(.8, 1, 200); q = [(1.24 + b, np.interp(abs(a), h.breadth(s, 1.24 + b)[::-1], s[::-1])) for a, b in zip(u.ravel(), v.ravel())]
        p = np.array([h.point(s_, y_) + h.normal(s_, y_) * .012 for y_, s_ in q]); p[:, 0] *= np.sign(u.ravel()); return p.reshape(u.shape + (3,))
    if k.detail < 2:
        lettering(k, "QN 47", .24, stern_place, (.10, .13, .15), .4)
    mid_ = y(6.1); chafe(k, h, 1, Z(5.0), Z(7.3), .32, mid_ - .06, blue, .55, "haul"); chafe(k, h, 1, Z(5.0), Z(7.3), mid_ + .06, h.level(Z(6.1), h.top) - .04, CREAM, .6, "haul2")
    for side in (-1, 1):
        for m in (5.35, 7.75, 9.35) if side < 0 else (4.9, 7.55, 9.1):
            t = h.level(Z(m), h.top); p, n = on_plate(h, side, Z(m), t - .52, .09)
            if k.detail < 2:
                a = np.linspace(0, 2 * np.pi, pick(k, 16, 7)); prof = [(.2 + .085 * np.cos(e), .075 * np.sin(e)) for e in np.linspace(-2.6, 2.6, pick(k, 9, 4))]
                k.lathe(prof, RUBBER, (.075, .075, .08), .5, pick(k, 18, 7), p, n, 60)
                for d in (-.12, .12):
                    k.rope((p[0], t - .28, p[2] + d), (side * (h.at(Z(m), t) - .02), t + .07, Z(m) + d * .7), .0, .012)
    k.beam((0, -1.2, Z(1.36)), (0, 2.42, Z(-.02)), .12, .12, WOOD, rail, .35)
    # wheelhouse
    base = y(8.6) - .06; plan = outline(1.12, Z(7.35), Z(9.75), .34, .34); wheel = 1.25
    house(k, plan, base, wheel, tint=WHITE, wear=.2, surface="painted-boards", key="wl", ice={0: .62, 5: .5, 4: .2})
    house(k, plan, base + wheel, 1.02, {0: [row(3, .365, .60, .2, .1)], 1: [row(1, .28, .60, .2, .1)], 5: [row(1, .28, .60, .2, .1)],
            2: [row(2, .62, .60, .2, .25)],
                                        4: [row(2, .62, .60, .2, .25)], 3: [row(1, .5, .5, .28, .2, 1.54)]}, .05, WHITE, .16, dark, "wu", .0, "painted-boards", {0: -1, 5: -1}, True)
    if k.detail == 0:
        for x, z in offset(plan, .012):
            k.beam((x, base, z), (x, base + wheel + .02, z), .07, .07, "painted-boards", (.42, .19, .11), .2)
        for (x, z), (u, v) in zip(offset(plan, .012), offset(plan, .062)):
            k.beam((x, base + wheel, z), (u, base + wheel + 1.02, v), .07, .07, "painted-boards", (.42, .19, .11), .2)
    roof = base + wheel + 1.02; cover = offset(plan, .16)
    slab(k, cover, roof + .1, .1, 0, (.62, .64, .62), (.42, .19, .11), RUBBER)
    if k.detail < 2:
        slab(k, offset(plan, -.12), roof + .16, .07, 0, (.70, .72, .70), WHITE, RUBBER, under=False)
    if k.detail == 0:
        bar(k, [(x * .98, base + .82, z) for x, z in offset(plan, .06)[[2, 3]]], .02, ALU)
        bar(k, [(x * .98, base + .82, z) for x, z in offset(plan, .06)[[4, 5]]], .02, ALU)
        with k.at((.38, base + .08, Z(9.75))):                          # door aft, its upper half with a window, held open by a hook
            k.box((0, .94, .035), (.8, 1.98, .07), "painted-boards", dark, .3, skip="-z"); k.box((0, .93, .085), (.66, 1.82, .05), "painted-boards", WHITE, .28, along="y")
            quads(k, [[(-.2, 1.2, .115), (.2, 1.2, .115), (.2, 1.62, .115), (-.2, 1.62, .115)]], "glass", PANE, 0)
            for a, b in (((-.23, 1.17), (.23, 1.17)), ((-.23, 1.65), (.23, 1.65)), ((-.215, 1.17), (-.215, 1.65)), ((.215, 1.17), (.215, 1.65))):
                k.beam((*a, .12), (*b, .12), .05, .04, "painted-boards", dark, .3, up=(0, 0, 1))
            k.pipe([(.25, .8, .11), (.25, .8, .17), (.25, 1.02, .17), (.25, 1.02, .11)], .013, ALU, GALV, .4, 5); k.box((0, -.02, .2), (.8, .06, .3), WOOD, (.6, .5, .4), .6)
            for v in (.3, 1.05, 1.7):
                k.box((-.35, v, .1), (.12, .05, .05), STEEL, DARK, .5)
        k.rail([(x, roof + .1, z) for x, z in offset(plan, .04)[[5, 4, 3, 2]]], .32, 1.1, bars=1, radius=.018)
        with k.at((0, roof + .16, Z(7.62))):                            # searchlight and horn over the front windows
            k.cylinder((0, 0, 0), (0, .2, 0), .03, STEEL, GREY, .3, 8); k.cylinder((0, .3, .12), (0, .3, -.1), .1, STEEL, GREY, .25, 14, .13); k.cylinder((0, .3, -.1), (0, .3, -.115), .12, "glass", (.75, .77, .74), .1, 14)
            k.cylinder((.3, .08, .2), (.3, .08, -.14), .02, ALU, GALV, .3, 8, .065)
        k.box((-.62, base + .5, Z(7.3)), (.5, .5, .08), "painted-boards", dark, .35)
    for s in (-1, 1):
        nav_light(k, (s * 1.2, roof + .1, Z(8.0)), "starboard" if s > 0 else "port", size=.75)
    nav_light(k, (-.2, roof + .1, Z(9.82)), "stern", 180, .7)
    round_(k, (.72, roof + .05, Z(9.35)), (.72, roof + 1.25, Z(9.42)), .075, STEEL, (.20, .16, .14), .75, 12)
    if k.detail == 0:                                                   # lagged foot, clamp and stay of the exhaust
        k.lathe([(.12, 0), (.125, .05), (.125, .42), (.09, .46)], ALU, (.62, .62, .6), .5, 12, (.72, roof + .1, Z(9.35))); wire(k, (.72, roof + .9, Z(9.4)), (.2, roof + .12, Z(9.0)), .009)
        k.lathe([(.082, 0), (.095, .01), (.095, .06), (.082, .07)], STEEL, DARK, .5, 12, (.72, roof + .84, Z(9.4)))
    if k.detail < 2:
        with k.at((-.5, roof + .1, Z(8.95)), 90, scale=.72):
            raft(k, (0, 0, 0))
    lamp(k, (.55, roof + .42, Z(7.45))); lamp(k, (-.55, roof + .42, Z(7.45))); mushroom(k, (.1, roof + .1, Z(9.3)), .22, .09)
    ring_buoy(k, (1.21, base + .62, Z(8.2)), 90); ring_buoy(k, (-1.21, base + .62, Z(9.1)), -90)
    # small mast on the roof with radar and lights
    m = np.array((0, roof + .1, Z(8.35))); bar(k, [m, m + (0, 2.1, 0)], .045, STEEL, WHITE, .25, 8)
    bar(k, [m + (-.6, 1.45, 0), m + (.6, 1.45, 0)], .025, STEEL, WHITE, .25, 6)
    k.box(m + (0, .72, -.22), (.5, .05, .5), STEEL, WHITE, .2)
    k.lathe([(.27, 0), (.31, .06), (.31, .15), (.24, .23), (.12, .255), (0, .26)], RUBBER, WHITE, .1, pick(k, 26, 8, 5), m + (0, .75, -.26),
            crease=60)
    for x in (-.55, .55):
        whip(k, m + (x, 1.45, 0), 1.7, x * .15)
    nav_light(k, m + (0, 2.1, 0), "mast", size=.8); mast_light(k, m + (.25, 1.47, 0))
    # foredeck: raised cuddy hatch, windlass, mooring
    fy = y(2.0); k.box((0, fy + .2, Z(2.75)), (1.05, .5, .95), "painted-boards", WHITE, .3, skip="-y")
    slab(k, outline(.58, Z(2.22), Z(3.28)), fy + .51, .07, 0, (.42, .19, .11), (.42, .19, .11), "painted-boards")
    if k.detail < 2:
        winch(k, (0, y(1.5) + .02, Z(1.72)), 0, .5, .16, DARK); k.box((0, y(1.0) + .3, Z(1.15)), (.17, .7, .17), WOOD, rail, .4, skip="-y")
        for x in (-1, 1):
            q = h.at(Z(10.9), y(10.9)); k.box((x * (q - .35), y(10.9) + .25, Z(10.9)), (.13, .5, .13), WOOD, rail, .4, skip="-y")
    with h.frame(k, Z(1.15), 1.72):
        anchor(k, .36, (.24, .23, .22))
    # hold hatch with a tarpaulin cover
    hy = y(5.6); hz = Z(5.35); k.box((0, hy + .2, hz), (1.5, .52, 1.6), "painted-boards", (.40, .47, .48), .35, skip="-y")
    slab(k, outline(.8, hz - .86, hz + .86), hy + .52, .08, 0, (.55, .57, .52), (.42, .45, .43), RUBBER)
    if k.detail == 0:
        for x in (-.45, 0, .45):
            k.box((x, hy + .545, hz), (.07, .05, 1.66), WOOD, (.6, .52, .42), .5, skip="-y")
    # main mast with derrick and stays
    foot = np.array((0, y(4.1), Z(4.15))); head = foot + (0, 5.3, .12)
    spar(k, [foot, head], (.085, .055), WOOD, (.86, .66, .42), .2, pick(k, 14, 6, 4))
    boom = np.array((.75, foot[1] + 2.75, Z(7.0))); goose = foot + (0, 1.35, .12)
    spar(k, [goose, boom], (.055, .04), WOOD, (.86, .66, .42), .2, pick(k, 12, 5, 3))
    band = head - (0, .3, 0); stem = np.array((0, h.level(Z(.2), h.top) + .06, Z(.22)))
    def stay(a, b, r=.011):                                             # wire with a rigging screw and shackle at its foot
        a, b = np.asarray(a, np.float64), np.asarray(b, np.float64); d = (a - b) / np.linalg.norm(a - b); wire(k, a, b, r)
        if k.detail == 0:
            k.pipe([b + d * .04, b + d * .1, b + d * .34, b + d * .4], .02, ALU, GALV, .5, 6); k.lathe([(.0, -.02), (.035, -.01), (.035, .01), (0, .02)], ALU, GALV, .5, 8, b + d * .02, (1, 0, 0))
    stay(band + (0, .1, 0), stem); wire(k, band, boom); glaze(k, [stem + (band + (0, .1, 0) - stem) * f for f in (.09, .62)], .035, "stay", .011, .16, .85)
    for x in (-1, 1):
        for m_ in (5.1, 4.1, 3.4):
            t = h.level(Z(m_), h.top); p, n = on_plate(h, x, Z(m_), np.array([t - .2, t - .06, t + .12]), .02); p[2] = p[1] + (0, .18, 0)
            stay(band, p[2]); glaze(k, [p[2] + (band - p[2]) * f for f in (.09, .45 if x > 0 else .28)], .022, ("sh", x, m_), .011, 0, .75)
            if k.detail == 0:                                           # chainplate bolted through the bulwark
                for a, b in zip(p, p[1:]):
                    k.beam(a, b, .045, .015, STEEL, CREAM, .4, up=(x, 0, 0))
    if k.detail == 0:
        k.lathe([(.062, 0), (.085, .01), (.085, .09), (.062, .1)], STEEL, DARK, .5, 14, band - (0, .05, 0))
        def block(p, r=.07):                                            # wooden cheeks, iron strap, sheave
            k.cylinder(np.add(p, (-.035, 0, 0)), np.add(p, (.035, 0, 0)), r, WOOD, (.55, .40, .26), .45, 10); k.cylinder(np.add(p, (-.042, 0, 0)), np.add(p, (.042, 0, 0)), r * .35, STEEL, DARK, .5, 6)
            k.box(np.add(p, (0, r, 0)), (.03, .08, .03), STEEL, DARK, .5)
        lift = boom + (band - boom) * .12; block(lift); block(band + (0, -.14, .12)); block(boom - (0, .12, 0)); block(foot + (0, .5, .18))
        rope = (.62, .55, .38); k.pipe([boom - (0, .1, .05), goose + (0, .12, .2), foot + (.02, .55, .2)], .011, RUBBER, rope, .4, 5, caps=False)      # hoisting fall
        k.pipe([band + (.06, -.15, .1), foot + (.11, 1.2, .06)], .010, RUBBER, rope, .4, 5, caps=False); k.box(foot + (.12, 1.15, .04), (.05, .05, .24), WOOD, dark, .4)
        for i in range(5):                                              # its tail made up on the cleat
            k.rope(foot + (.13 + .012 * i, 1.17, -.06), foot + (.13 + .012 * i, 1.17, .14), .34 + .03 * i, .012, RUBBER, rope, .4, 9, 5)
        winch(k, foot + (0, .05, .36), 0, .42, .15, (.32, .42, .46))
    # frozen spray, heaviest at the bow and to starboard
    hull_ice(k, h, Z(.0), Z(8.2), .3, .055, "bow", .95, (1,), inside=.25, cap=(.05, .07), icicles=.26, under=CREAM, lid=rail)
    hull_ice(k, h, Z(.0), Z(6.0), .36, .05, "bowp", .75, (-1,), inside=.22, cap=(.05, .07), icicles=.22, under=CREAM, lid=rail)
    eaves_ice(k, cover, roof - .01, (0, 1, 5, 4), .2, "roof", .7)
    for x, m_, a, b, c in ((0, 1.55, 1.0, .3, .7), (.45, 2.3, .7, .16, .8), (-.5, 2.2, .8, .14, .7), (.0, .8, .4, .3, .5), (.9, 3.2, .9, .14, 1.0), (-1.0, 3.3, .8, .12, .8), (.0, 3.95, .7, .16, .5),
                           (1.35, 5.6, .5, .1, 1.2), (.9, 7.15, .6, .1, .35)):
        lump(k, (x, y(m_) + .02, Z(m_)), (a, b, c), ("ice", x, m_))
    drift(k, (.25, roof + .15, Z(8.6)), (1.5, .11, 2.0), "rs")
    wire(k, boom, boom - (0, 1.0, 0), .012)
    if k.detail < 2:
        k.box(boom - (0, 1.05, 0), (.09, .2, .07), STEEL, YELLOW, .4)
        k.pipe([foot + (0, 1.1, 0), foot + (0, 1.6, 0)], .11, STEEL, DARK, .4, pick(k, 12, 6, 3))
    nav_light(k, head, "round", size=.7)
    if k.detail == 0:
        k.pipe([boom - (0, 1.1, 0), boom - (0, 1.25, 0), boom - (0, 1.3, .05), boom - (0, 1.25, .1)], .014, STEEL, DARK, .4, 5)
        for i in range(3):
            lamp(k, head - (.12 * (i - 1), 1.3, -.1), 150 + 30 * i)
    # hauler on the starboard rail, roller and guide
    hz = Z(6.1); hx = h.at(hz, y(6.1)); top = h.level(hz, h.top)
    if k.detail < 2:
        k.box((hx - .28, y(6.1) + .55, hz), (.2, 1.1, .24), STEEL, (.32, .42, .46), .35, skip="-y")
        n = pick(k, 20, 8, 4)
        with k.at((hx - .1, top + .52, hz), 90, roll=-12):
            k.lathe([(0, -.15), (.07, -.14), (.08, -.06), (.2, -.05), (.25, -.1), (.27, -.08), (.15, 0), (.27, .08), (.25, .1), (.2, .05), (.08, .06),
                    (.07, .14), (0, .15)], STEEL, (.42, .45, .46), .3, n, (0, 0, 0), (0, 0, 1))
        k.pipe([(hx - .05, top + .1, hz - .75), (hx - .05, top + .1, hz + .2)], .05, ALU, GALV, .3, pick(k, 10, 4, 3))
    # working deck: boxes, rope, floats
    for i, (x, m_, c, n, w) in enumerate(((-1.25, 6.35, (.16, .33, .45), 3, 4), (-1.24, 5.7, (.72, .70, .62), 2, -6),
            (-1.18, 7.0, (.70, .36, .14), 2, 8), (1.2, 7.1, (.16, .33, .45), 2, 3))):
        for j in range(n):
            fish_box(k, (x, y(m_) + .05 + j * .265, Z(m_)), 90 + w + j * 2, c, j == n - 1 and i != 1)
    # longlining gear: tubs of baited line, marker buoys with flags, gaffs, a heap of netting
    tubs = ((-.32, hy + .57, 5.0, (.20, .36, .46)), (.36, hy + .57, 5.12, (.70, .38, .14)), (-.05, hy + .57, 5.72, (.62, .62, .56)), (1.32, y(7.75) + .04, 7.75, (.20, .36, .46)))
    for i, (x, u, m_, c) in enumerate(tubs):
        p = np.array((x, u, Z(m_))); n = pick(k, 18, 7, 4)
        k.lathe([(0, 0), (.24, 0), (.31, .32), (.33, .33), (.33, .36), (.295, .36), (.285, .26), (0, .26)] if k.detail == 0 else [(.24, 0), (.32, .34), (0, .3)], RUBBER, c, .35, n, p, crease=50)
        if k.detail == 0:
            for j in range(4):
                a = np.arange(26) * 2 * np.pi / 13; r = .06 + .055 * j + .012 * np.sin(a * 3.3 + j + i)
                k.pipe(np.stack([p[0] + r * np.cos(a), np.full(26, u + .275 + .02 * ((j + i) % 2)) + .012 * np.sin(a * 2.1 + j), p[2] + r * np.sin(a)], 1), .014, RUBBER, (.66, .64, .55), .4, 4)
            for j in range(14):                                         # hooks hung along the rim
                a = j * .45 + i; q = p + (.315 * np.cos(a), .365, .315 * np.sin(a)); k.pipe([q, q + (.03 * np.cos(a), -.05, .03 * np.sin(a)), q + (.05 * np.cos(a), -.03, .05 * np.sin(a))], .004, ALU, GALV, .4, 3, caps=False)
    if k.detail < 2:
        lump(k, (-1.18, y(4.6), Z(4.75)), (1.0, .5, 1.15), "net", .5, "roofing", (.12, .30, .27)); lump(k, (-1.42, y(8.3), Z(8.6)), (.5, .4, 1.4), "net2", .5, "roofing", (.16, .27, .36))
    for i in range(pick(k, 3, 2, 0)):
        foot_, top_ = np.array((-1.25 + .2 * i, y(3.75) + .05, Z(3.55 + .16 * i))), np.array((-1.34 + .13 * i, y(3.75) + 2.75 + .12 * i, Z(4.05 + .1 * i)))
        bar(k, [foot_, top_], .016, WOOD, (.72, .60, .38), .3, 6); c = ((.85, .32, .08), (.08, .08, .09), (.85, .32, .08))[i]
        fl = np.array([[top_ - (0, .34 * (1 - v), 0) + (.02 * np.sin(u * 7 + i), -.12 * u * u, .44 * u) for u in np.linspace(0, 1, pick(k, 6, 2))] for v in (0, 1)]); k.grid(fl, RUBBER, c, .4, both=True)
        if k.detail == 0:
            q = foot_ + (top_ - foot_) * .42; k.lathe([(.12 * np.cos(e), .15 * np.sin(e)) for e in np.linspace(-1.5, 1.5, 9)], RUBBER, (.82, .36, .12), .3, 12, q, top_ - foot_)
    if k.detail == 0:
        for i in range(2):
            p = np.array((.52 + .1 * i, hy + .60, Z(4.65 + .1 * i))); bar(k, [p, p + (.03, .01, 1.5)], .014, WOOD, (.72, .60, .42), .5, 6); k.pipe([p, p + (0, .02, -.08), p + (.05, .02, -.11), p + (.07, .02, -.06)], .006, ALU, GALV, .4, 4)
        k.lathe([(.0, 0), (.12, 0), (.15, .28), (.14, .28), (.115, .02), (0, .02)], RUBBER, (.10, .11, .12), .3, 14, (.62, y(6.45) + .04, Z(6.75))); k.pipe([(.62 + .15 * np.cos(a), y(6.45) + .31 + .1 * np.sin(a), Z(6.75)) for a in np.linspace(0, np.pi, 8)], .005, ALU, GALV, .3, 4)
        k.rope((1.5, y(5.0) + .07, Z(4.9)), (.95, y(4.4) + .09, Z(4.3)), -.02, .02, RUBBER, (.2, .4, .42)); coil(k, (.7, y(3.1) + .04, Z(3.2)), .3, 6, (.70, .42, .16), .03)
    coil(k, (.95, y(4.4) + .05, Z(4.55))); coil(k, (-.55, y(3.7) + .04, Z(3.75)), .25, 5, (.2, .4, .42)); coil(k, (0, y(10.2) + .04, Z(10.2)), .25, 3)
    if k.detail == 0:
        for i in range(6):
            a = i * 1.1
            k.lathe([(.13 * np.cos(q), .13 * np.sin(q)) for q in np.linspace(-1.57, 1.57, 8)], RUBBER,
                    k.choice(f"fl{i}", ((.80, .38, .12), (.78, .70, .3))), .25, 12,
                                 (-1.12 + .2 * np.cos(a), y(4.7) + .46 + .05 * (i % 2), Z(4.75) + .26 * np.sin(a)))
    # net drum on the stern, roller in the stern bulwark
    with k.at((0, y(11.0) + .02, Z(10.95))):
        net_drum(k, (0, 0, 0), 1.45, .46, (.12, .34, .36))
    if k.detail < 2:
        k.pipe([(-.62, h.level(Z(12.1), h.top) + .13, Z(12.1)), (.62, h.level(Z(12.1), h.top) + .13, Z(12.1))], .06, ALU, GALV, .3, pick(k, 10, 4, 3))
    # fenders
    for side in (-1, 1):
        for i, a in enumerate((4.15, 10.2) if side < 0 else (3.95, 10.1)):
            t = h.level(Z(a), h.top); x = h.at(Z(a), t - .5) + .15
            if k.detail < 2:
                fender(k, (side * x, t - .28, Z(a)), tint=(.80, .36, .12) if (i + side) % 2 else (.78, .78, .74))
                wire(k, (side * (x - .1), t + .05, Z(a)), (side * x, t - .3, Z(a)), .012)


def gantry(k, z, y, half, height, tint, w=.42, blocks=(), lean=0.0):
    """Portal over the working deck with hanging blocks."""
    for s in (-1, 1):
        k.beam((s * half, y - .1, z), (s * half * .94, y + height, z + lean), w, w * 1.2, STEEL, tint, .3, up=(0, 0, 1))
        if k.detail == 0:
            k.box((s * half, y + .06, z), (w * 1.9, .12, w * 2.2), STEEL, tint, .35, skip="-y")
            with k.at((s * (half + w * .55), y, z), pitch=float(np.degrees(np.arctan2(lean, height))), roll=s * float(np.degrees(np.arctan2(half * .06, height)))):
                ladder(k, (0, 0, 0), height - .3, 90)                  # leans with the leg
            k.poly([(s * half * .94, y + height - 1.3, z + lean - .02), (s * half * .94 - s * 1.2, y + height - .1, z + lean - .02),
                    (s * half * .94, y + height - .1, z + lean - .02)][::s], STEEL, tint, .3)
            k.poly([(s * half * .94, y + height - 1.3, z + lean + .02), (s * half * .94 - s * 1.2, y + height - .1, z + lean + .02),
                    (s * half * .94, y + height - .1, z + lean + .02)][::-s], STEEL, tint, .3)
    k.beam((-half - .25, y + height, z + lean), (half + .25, y + height, z + lean), w * 1.15, w * 1.15, STEEL, tint, .28)
    if blocks:
        for x, drop in blocks:
            q = np.array((x, y + height - w * .55, z + lean)); wire(k, q, q - (0, drop, 0), .016)
            with k.at(q - (0, drop + .2, 0)):
                k.lathe([(0, -.09), (.26, -.09), (.28, -.05), (.2, 0), (.28, .05), (.26, .09), (0, .09)], STEEL, YELLOW, .35, pick(k, 16, 6, 4),
                        axis=(1, 0, 0))
                k.box((0, .12, 0), (.26, .5, .12), STEEL, DARK, .4)


def pole_mast(k, foot, height, r=.2, tint=WHITE, yards=((.55, 1.6), (.8, 1.1)), legs=1.6, radars=((.42, 2.2, -1),), domes=(), stays=()):
    """Tapered mast with two raking legs, platforms with radars, yards with lights and whip antennas."""
    b = np.array(foot, np.float64); at = lambda f, x=0, z=0: b + (x, height * f, z); n = pick(k, 14, 6, 4)
    k.cylinder(b, at(1), r, STEEL, tint, .22, n, r * .4)
    for s in (-1, 1):
        k.pipe([b + (s * legs * .7, 0, legs), at(.62)], r * .5, STEEL, tint, .22, pick(k, 10, 4, 3), caps=False)
    for f, w, face in radars:                                        # face -1 puts the platform forward of the mast
        c = at(f, 0, face * .75); k.box(c, (1.3, .08, 1.5), STEEL, tint, .25); scanner(k, c + (0, .04, 0), w, 25 * face)
        if k.detail == 0:
            k.beam(c + (0, -.04, face * .5), at(f - 1.2 / height), .08, .1, STEEL, tint, .25)
        if k.detail < 2:
            k.rail([c + (x, .04, z * face) for x, z in ((-.6, -.6), (-.6, .7), (.6, .7), (.6, -.6))], .9, 1.2, bars=2)
    for f, x, rr in domes:
        k.box(at(f, x * .5), (abs(x), .1, .14), STEEL, tint, .2); round_(k, at(f, x), at(f, x) + (0, .35, 0), rr * .3, STEEL, tint, .2, 10)
        dome(k, at(f, x) + (0, .35 + rr * .85, 0), rr)
    for j, (f, w) in enumerate(yards):
        bar(k, [at(f, -w), at(f, w)], .055, STEEL, tint, .25, 8)
        for x in (-w, w):
            whip(k, at(f, x), 2.6 + 1.2 * k.rand(f"whip{j}{x}{foot[2]}"))
        for x in (-w * .55, w * .55):
            mast_light(k, at(f, x) + (0, .05, 0))
    for f in (.3, .5, .98):
        mast_light(k, at(f, 0, -r - .06))
    nav_light(k, at(.7, 0, -r - .12), "mast", size=1.3)
    ladder(k, b + (0, .1, r + .1), height * .8, 0, .36)
    for q in stays:
        wire(k, at(.93), q, .012)


def deck_house_kit(k, x, y, z, key):
    """Small things on a wall-side deck: ventilators and a locker."""
    if k.detail < 2:
        mushroom(k, (x, y, z), .8 + .3 * k.rand(key), .16)
        k.box((x, y + .45, z + 1.3), (.55, .9, 1.1), STEEL, k.choice(key + "c", (WHITE, GREY, (.62, .2, .12))), .25, skip="-y")


def windlass(k, h, z, line, spread, hawse):
    """Two chain lifters with chains leading to the hawse pipes."""
    y = h.level(z, line)
    winch(k, (0, y + .08, z), 0, spread * 1.1, .42, (.30, .38, .36))
    for s in (-1, 1):
        p = np.array((s * spread, y + .08, z))
        if k.detail < 2:
            round_(k, p + (-.12, .62, 0), p + (.12, .62, 0), .5, STEEL, DARK, .45, 18)
            k.box(p + (s * .3, .45, 0), (.25, .9, .7), STEEL, (.30, .38, .36), .3, skip="-y")
            q = np.array((s * spread, h.level(hawse, line) + .12, hawse))
            k.pipe([p + (0, 1.05, -.1), p + (0, .75, -.6), q], .075, STEEL, DARK, .6, pick(k, 6, 3, 3))
            if k.detail == 0:
                k.lathe([(.2, 0), (.3, .12), (.3, .2), (.2, .2)], STEEL, DARK, .5, 14, q - (0, .1, 0))


def bow_anchor(k, h, z, y, size):
    for s in (0, 1):
        with k.mirror() if s else k.at():
            with h.frame(k, z, y):
                k.lathe([(size * .95, -.05), (size * .92, .04), (0, .04)], STEEL, DARK, .55, pick(k, 22, 8, 5), (0, size * .3, 0),
                        (0, 0, 1)) if k.detail < 2 else None
                with k.at((0, 0, .03)):
                    anchor(k, size)


def side_ports(k, h, zs, y, r=.17):
    if k.detail < 2:
        for s in (0, 1):
            with k.mirror() if s else k.at():
                for z in zs:
                    with h.frame(k, z, y):
                        porthole(k, (0, 0, .004), r, h.port_tint)


def transom_fittings(k, h, lines, tint, ports=(), leads=(), pads=(), top=0.0, r=.15):
    """Strakes carried round the stern, scuttles, mooring openings and upright fender pads on a flat transom."""
    with k.at((0, 0, 0)):
        for y in lines:
            w = float(h.breadth(1.0, y)); z = h.z(1.0, y) + r * .35; bar(k, [(-w, y, z), (w, y, z)], r, STEEL, tint, .5, 8)
        if k.detail == 2:
            return
        for x, y, rr in ports:
            porthole(k, (x, y, h.z(1.0, y) + .004), rr, h.port_tint)
        for x, y0, y1 in pads:
            k.beam((x, y0, h.z(1.0, y0) + .06), (x, y1, h.z(1.0, y1) + .06), .32, .2, STEEL, tint, .5, up=(0, 0, 1))
        for x, y in leads if k.detail == 0 else ():
            n = 14; a = np.arange(n) * 2 * np.pi / n; z = h.z(1.0, y) + .01
            k.pipe([(x + .42 * np.cos(b), y + .24 * np.sin(b), z) for b in a], .085, STEEL, DARK, .55, 8, closed=True)
            k.poly([(x + .41 * np.cos(b), y + .23 * np.sin(b), z + .012) for b in a], STEEL, BLACK, .4)


def discharges(k, h, items, tint):
    """Overboard pipes through the plating."""
    if k.detail == 0:
        for z, y in items:
            with h.frame(k, z, y):
                k.lathe([(.13, 0), (.13, .1), (.09, .1), (.08, .02), (0, .02)], STEEL, tint, .7, 10, axis=(0, 0, 1))


def slipway(k, h, z0, z1, half, sill, bend, floor, side, surface, wear):
    """Ramp down through the stern with its side walls, in the opening left by Hull.deck_plate and Hull.transom."""
    t = np.linspace(0, 1, pick(k, 13, 6, 3)); zr = z0 + (z1 - z0) * t; top = h.deck(h.s_of(zr, h.level(z0))); fl = top + (sill - top) * t ** bend
    k.grid(np.stack([np.stack([np.full_like(zr, x), fl, zr], 1) for x in np.linspace(-half, half, pick(k, 5, 2, 2))]), surface, floor, wear)
    for s in (-1, 1):
        g = np.stack([np.stack([np.full_like(zr, s * half), yy, zr], 1) for yy in (fl, top + .02)])
        k.grid(g[::-1] if s < 0 else g, surface, side, wear * .85)


def trawler(k):
    """Stern trawler: house forward on a high forecastle, open net deck with drums, two gantries and a ramp aft."""
    L = 42.0; Z = lambda m: m - L / 2; green, trim, buff = (.09, .235, .215), (.80, .80, .75), (.80, .61, .27)
    h = Hull(L, 10.6, stem=[(-4.7, 8.2), (-4.2, 6.0), (-2.2, 4.6), (0, 3.9), (4, 2.3), (8.7, 0)], stern=[(-4.7, 35), (-1, 41), (0, 41.6), (5, 42)],
             keel=[(0, -4.2), (10, -4.5), (27, -4.7), (35, -3.5), (42, -.7)], deck=[(0, 5.0), (12, 3.8), (24, 3.35), (34, 3.4), (42, 3.65)],
             top=[(0, 8.7), (6, 7.85), (17, 7.1), (19.4, 7.0), (22.6, 4.75), (34, 4.7), (42, 4.9)], bow=(.42, 2.4, 1.9), entry=(.46, 1.8, 1.2),
             reference=[(0, 7.4), (12, 6.4), (24, 4.2), (42, 3.65)], stern_deck=(.75, .9, 2.6), stern_water=(.55, .8, 2.0), thickness=.12,
             bands=(.25, .8))
    h.port_tint = trim; fore = curve([(0, 7.55), (6 / L, 6.75), (17 / L, 6.1), (1, 6.05)])
    ports = [(Z(a), Z(a + 1.0)) for a in (23.6, 26.4, 29.2, 32.0, 34.8, 37.6)]
    spots = [(Z(a + .5), h.level(Z(a)) + .05, .5, .35, .9) for a in (23.6, 26.4, 29.2, 32.0, 34.8, 37.6)] + [(Z(3.7), 5.3, .75, .5, 1.6),
            (Z(14), 1.9, .45, .25, .8), (Z(25), 1.7, .5, .3, .9)]
    paint = (ANTIFOUL, trim, green, green)
    h.draw(k, paint, 92, (6, 8, 5), STEEL, .10, ports, spots, fine=[Z(m) for m in np.arange(17.6, 24, .4)], plates=(.6, 10, .045))
    h.bulwark(k, trim, fore, z1=Z(18.8), wear=.15, cap=trim, stays=1.5); h.bulwark(k, trim, z0=Z(18.8), wear=.17, cap=trim, stays=1.4)
    h.deck_plate(k, DECK, line=fore, z1=Z(18.8), camber=.1); h.deck_plate(k, DECK, z0=Z(18.8), camber=.0, hole=(1.7, Z(32)))
    h.transom(k, paint, wear=.13, ramp=(1.7, .45)); y = lambda m: h.level(Z(m)); fy = lambda m: h.level(Z(m), fore)
    h.strake(k, h.deck, .12, (.13, .15, .15), wear=.5)
    h.strake(k, lambda s: h.deck(s) * 0 + 1.75 + .5 * smooth(.4, 0, s), .09, (.13, .15, .15), wear=.5, z0=Z(9), z1=Z(41.5))
    w = float(h.breadth(1.0, 4.9))                                      # cap on the transom either side of the ramp
    for s in (-1, 1):
        k.box((s * (w + 1.7) / 2, 4.9 + .03, h.z(1.0, 4.9) - .06), (w - 1.7 + .1, .1, .26), STEEL, trim, .3)
    if k.detail == 0:
        for s in (-1, 1):
            k.beam((s * 3.3, .9, h.z(1.0, .9) + .05), (s * 3.3, 3.5, h.z(1.0, 3.5) + .05), .3, .18, STEEL, (.13, .15, .15), .5, up=(0, 0, 1))
    # marks, drains and what has run from them
    hull_text(k, h, "QN 318", .8, Z(7.7), 4.98, trim); anchor_wash(k, h, Z(3.7), 5.75, .85, green)
    draught_marks(k, h, (Z(9.7), Z(39.6)), 4.7, trim, 1.6); load_line(k, h, Z(21.5), 1.22, trim)
    scuppers(k, h, [(Z(m), h.level(Z(m), fore) - .12) for m in (7.4, 11.2, 14.4, 17.2)] + [(Z(m), y(m) - .3) for m in (21.5, 25.4, 28.3, 31.1, 36.7, 39.4)], green)
    for s in (-1, 1):
        for q in ports:
            for e in q:
                streak(k, h, s, e, h.level(e) + .02, k.rand(("fp", s, round(e, 1)), .8, 2.6), .2, k.rand(("fs", s, round(e, 1)), .3, .8), green, "fp")
        streak(k, h, s, Z(14), 1.86, 1.4, .3, .9, green, "d"); patch(k, h, s, Z(11.6), Z(13.6), .95, 1.55, .012, np.multiply(green, 1.12), .3)
        patch(k, h, s, Z(39.0), Z(41.0), 2.5, 4.4, .02, (.30, .24, .20), .72)      # scraped plate under the trawl door
    if k.detail == 0:
        with k.at((2.55, 2.55, h.z(1.0, 2.55) + .02), pitch=4.6):
            lettering(k, "QN 318", .34, lambda u, v: np.stack([u, v, 0 * u], -1), trim)
        for x, a in ((-3.9, .7), (-2.2, 1.0), (2.1, .8), (4.1, 1.0)):
            with k.at((x, 3.4, h.z(1.0, 3.4) + .02), pitch=4.6):
                stain(k, (0, 0, 0), 1.5 * a, .25, .7, green, ("tr", x))
    # under water: skeg, propeller in its nozzle, rudder, bilge keels
    k.box((0, -3.4, Z(32.5)), (.5, 1.4, 5.8), STEEL, ANTIFOUL, .4); round_(k, (0, -3.6, Z(35.2)), (0, -3.6, Z(36)), .19, STEEL, ANTIFOUL, .4, 12); k.box((0, -2.5, Z(36)), (.5, .5, .6), STEEL, ANTIFOUL, .4); propeller(k, (0, -3.6, Z(36.0)), .88, nozzle=True)
    rudder(k, (0, -1.7, Z(37.5)), 2.85, 1.5, ANTIFOUL); bilge_keels(k, h, Z(14), Z(27), -3.0, .32, ANTIFOUL)
    # ramp
    slipway(k, h, Z(32), Z(41.95), 1.7, .45, 1.45, (.36, .30, .26), (.33, .36, .35), STEEL, .6)
    for s in (-1, 1):
        k.beam((s * 1.78, y(32) + .45, Z(31.9)), (s * 1.78, y(41.9) + .45, Z(41.85)), .16, 1.0, STEEL, trim, .2)
        if k.detail == 0:
            k.pipe([(s * 1.78, y(32) + 1.0, Z(32)), (s * 1.78, y(41.9) + 1.0, Z(41.9))], .09, ALU, GALV, .4, 8)
    if k.detail < 2:
        round_(k, (-1.68, y(32) + .02, Z(32)), (1.68, y(32) + .02, Z(32)), .16, STEEL, GALV, .5, 14)
    # forecastle bulkhead and houses
    b = h.at(Z(18.8), 5.2) - .06
    with on_wall(k, (-b, y(18.8) - .05, Z(18.8)), (b, y(18.8) - .05, Z(18.8))) as n:
        wall(k, n, fy(18.8) - y(18.8) + .12, [door(2.0, (.45, .5, .5)), door(n - 2.0, (.45, .5, .5)), door(n / 2 - .3, (.45, .5, .5), 1.0)], trim,
                .16, key="bh")
    a1, a2 = outline(3.75, Z(7.6), Z(18.4), 2.2, 1.9), outline(3.4, Z(8.3), Z(16.6), 1.8, 1.4)
    d1 = fy(18) - .1; h1 = 8.5 - d1; v = 8.5 - d1 - 1.55
    house(k, a1, d1, h1, {0: [port(.75, v + .3), port(1.85, v + .3), port(2.95, v + .3)],
            2: [row(4, .62, .62, v, 2.8, 1.0), door(1.2, (.45, .5, .5))], 4: [row(4, .62, .62, v, 1.0, 2.8), door(7.4, (.45, .5, .5))],
                          3: [row(2, .55, .6, v, 2.6), door(1.2, (.45, .5, .5))]}, tint=CREAM, key="t1", ice={0: .78, 1: .5, 5: .66, 4: .3, 2: .12})
    deck2 = outline(4.55, Z(7.0), Z(18.6), 2.5, 2.6); slab(k, deck2, 8.62, .16, 0, DECK, CREAM); brackets(k, a1, 8.47, deck2, 1.6, CREAM)
    rails(k, deck2, 8.62)
    house(k, a2, 8.6, 2.55, {0: [row(4, .84, 1.0, 1.05, .12)], 1: [row(2, .84, 1.0, 1.05, .16)], 5: [row(2, .84, 1.0, 1.05, .16)],
            2: [row(4, .95, 1.0, 1.05, .3, 1.7), door(5.7, (.45, .5, .5))],
                              4: [row(4, .95, 1.0, 1.05, 1.7, .3), door(.8, (.45, .5, .5))], 3: [row(4, 1.05, 1.0, 1.05,
                                      .6)]}, .22, CREAM, frame=(.30, .32, .32), key="wh", ice={0: .5, 1: .34, 5: .45, 4: .15})
    roof = offset(a2, .5); ry = 11.27; slab(k, roof, ry, .18, 0, (.60, .62, .60), CREAM); rails(k, roof, ry, bars=2)
    if k.detail == 0:
        bar(k, [(x, 9.45, z) for x, z in offset(a2, .16)[[5, 0, 1, 2]]], .025, ALU)
    pole_mast(k, (0, ry, Z(13.2)), 6.8, .2, CREAM, ((.62, 1.7), (.82, 1.0)), 1.5, ((.27, 2.3, -1), (.47, 1.5, -1)), ((.36, -1.2, .33),),
            [(x, ry + 1, Z(16.4)) for x in (-3.4, 3.4)])
    dome(k, (2.3, ry + .95, Z(15.2)), .62); round_(k, (2.3, ry, Z(15.2)), (2.3, ry + .5, Z(15.2)), .2, STEEL, CREAM, .2, 10)
    for x in (-2.7, 2.7):
        lamp(k, (x, ry + .5, Z(8.7))); lamp(k, (x, ry + .5, Z(16.6)), 180)
        nav_light(k, (x / 2.7 * 3.98, ry + .02, Z(10.2)), "starboard" if x > 0 else "port", size=1.25); raft(k, (x * 1.45, 8.62, Z(16.6)), 90)
        ring_buoy(k, (x / 2.7 * 3.76, 7.55, Z(11.85)), 90 if x > 0 else -90)
    k.box((0, ry + .35, Z(9.6)), (.9, .7, .5), RUBBER, WHITE, .1, skip="-y") if k.detail < 2 else None
    # foredeck
    fairleads(k, h, [Z(m) for m in (2.6, 5.6)], fore); fairleads(k, h, [Z(m) for m in (25.3, 38.9)])
    windlass(k, h, Z(5.0), fore, 1.15, Z(3.4)); bow_anchor(k, h, Z(3.7), 5.75, .85)
    for s in (-1, 1):
        bollards(k, (s * 1.7, fy(3.4), Z(3.4)), s * 25, .8); bollards(k, (s * 4.6, y(36.8), Z(36.8)), 0, .8)
        bollards(k, (s * 4.75, y(23.5), Z(23.2)), 0, .8)
        stairs(k, (s * 4.4, y(21.6), Z(21.9)), (s * 4.4, fy(18.8) + .05, Z(18.85)), .75)
    round_(k, (0, fy(2) - .1, Z(2.0)), (0, fy(2) + 3.6, Z(2.05)), .09, STEEL, CREAM, .25, 10); nav_light(k, (0, fy(2) + 3.58, Z(2.05)), "mast")
    mushroom(k, (.9, fy(6.6), Z(6.6)), .7, .15); mushroom(k, (-.9, fy(6.6), Z(6.6)), .7, .15)
    k.rail([(-4.5, fy(18.8) + .02, Z(18.72)), (4.5, fy(18.8) + .02, Z(18.72))], bars=3)
    side_ports(k, h, [Z(m) for m in (11.4, 12.8, 14.2, 15.6, 17.0)], 4.85); discharges(k, h, ((Z(14), 1.95), (Z(25), 1.75), (Z(26), 1.75)), green)
    # frozen spray, heaviest at the bow and to starboard, the weather side
    hull_ice(k, h, Z(.05), Z(19.5), 1.35, .11, "bow", .95, (1,), icicles=.62, under=green, lid=trim); hull_ice(k, h, Z(.05), Z(16), 1.0, .10, "bowp", .75, (-1,), icicles=.5, under=green, lid=trim)
    hull_ice(k, h, Z(22.8), Z(41.8), .42, .06, "side", .5, (1,), fade=.8, icicles=.22, under=green, lid=trim)
    q = offset(deck2, -.08); front = [(x, 8.62, z) for x, z in q[[4, 5, 0, 1, 2]]]; front[0] = np.add(front[1], (0, 0, 5.5)); front[-1] = np.add(front[-2], (0, 0, 2.5))
    frosted_rail(k, front, 1.05, "d2"); eaves_ice(k, deck2, 8.47, (4, 5, 0, 1), .5, "e2", .75); eaves_ice(k, roof, 11.1, (4, 5, 0, 1), .38, "er", .6)
    p = offset(roof, -.08); frosted_rail(k, [(x, ry, z) for x, z in p[[5, 0, 1]]], 1.05, "roof", .032, (1.0,), .12, .6)
    glaze(k, [(0, fy(2) + .3, Z(2.0)), (0, fy(2) + 3.3, Z(2.04))], .05, "fm", .09, 0, .75)
    for x, m, a, b, c in ((0, 5.0, 2.0, .34, 1.1), (1.25, 4.9, 1.0, .5, .9), (-1.2, 5.1, .8, .4, .9), (0, 1.9, .9, .3, 1.1), (1.7, 3.4, .8, .22, 1.2), (-1.7, 3.4, .8, .2, 1.1),
                          (2.9, 6.9, 1.6, .25, .8), (3.6, 9.4, .8, .3, 2.0), (-3.4, 8.6, .9, .22, 1.5)):
        lump(k, (x, fy(m), Z(m)), (a, b, c), ("fd", x, m))
    for x, u, m, a, b in ((1.6, ry, 11.4, 3.4, 2.6), (-1.9, ry, 10.6, 2.6, 2.2), (-1.4, ry, 14.8, 3.0, 2.4), (3.9, 8.62, 9.6, .7, 2.6), (-3.95, 8.62, 12.6, .7, 3.4), (.4, 8.62, 7.6, 3.6, .7),
                          (-3.6, y(33), 32.6, 1.4, 3.6), (3.8, y(36), 36.0, 1.5, 3.2)):
        drift(k, (x, u, Z(m)), (a, .13, b), ("sn", x, m))
    # exhaust casings on the net deck
    for s in (-1, 1):
        c = [(s * 3.05 + x, z) for x, z in ((.62, Z(19.1)), (-.62, Z(19.1)), (-.62, Z(21.2)), (.62, Z(21.2)))]
        house(k, c, y(20) - .05, 4.8, {2: [door(.62, (.45, .5, .5), .7)]}, tint=CREAM, wear=.25, key=f"cas{s}")
        funnel(k, (s * 3.05, y(20) + 4.7, Z(20.15)), 1.9, 2.0, 1.15, CREAM, green, 2, .05)
    # net deck
    gantry(k, Z(29.6), y(29.6), 3.9, 6.2, buff, .4, ((-1.4, 1.0), (1.4, 1.0)))
    gantry(k, Z(39.6), y(39.6), 3.55, 6.9, buff, .5, ((-2.6, 1.1), (0, .8), (2.6, 1.1)), 1.1)
    for s in (-1, 1):
        k.beam((s * 3.7, y(39.6) + 5.2, Z(40.3)), (s * 3.75, y(34) + .1, Z(35.4)), .22, .26, STEEL, buff, .3)
    if k.detail < 2:
        for x in (-2.6, 2.6):
            bar(k, [(x * 1.25, y(29.6) + 6.2, Z(29.6)), (x * 1.2, y(39.6) + 6.9, Z(40.7))], .07, STEEL, buff, .3, 8)
        for x in (-2.4, 0, 2.4):
            lamp(k, (x, y(29.6) + 6.75, Z(29.8)), 180)
    net_drum(k, (0, y(25.2), Z(25.2)), 3.7, 1.25); net_drum(k, (0, y(28.3), Z(28.3)), 3.2, 1.0, (.16, .33, .42))
    for s in (-1, 1):
        winch(k, (s * 3.75, y(26.6), Z(26.6)), 0, 1.15, .55, (.30, .38, .36))
        wire(k, (s * 3.7, y(26.6) + 1.2, Z(26.6)), (s * 2.6, y(39.6) + 5.6, Z(40.7)), .013)
        q = h.at(Z(40.6), 4.8)                                          # trawl door hung on the quarter
        with k.at((s * (q + .2), 3.4, Z(40.0)), yaw=s * 90 - 90 * (s - 1) * 0):
            k.box((0, 0, 0), (1.9, 1.7, .12), STEEL, (.42, .24, .16), .65)
            if k.detail == 0:
                for x in (-.6, 0, .6):
                    k.box((x, 0, .1), (.12, 1.6, .1), STEEL, (.36, .22, .15), .65)
                k.box((0, -.82, 0), (1.95, .14, .26), STEEL, DARK, .6)
        wire(k, (s * (q + .2), 4.2, Z(40.0)), (s * 3.5, y(39.6) + 6.6, Z(40.7)), .016)
        for i in range(3):
            fish_box(k, (s * 4.7, y(31) + .03 + .265 * i, Z(31.2)), 90 + i * 4, (.16, .33, .45))
            fish_box(k, (s * 4.68, y(32) + .03 + .265 * i, Z(32.4)), 88 - i * 3, (.70, .36, .14))
        coil(k, (s * 2.7, y(34) + .03, Z(33.8)), .42, 5, (.2, .38, .40), .04); coil(k, (s * 4.4, y(38.5) + .03, Z(38.4)), .4, 5)
    nav_light(k, (0, y(39.6) + 6.95, Z(40.95)), "stern", 180); nav_light(k, (.7, y(39.6) + 6.95, Z(40.95)), "round")
    crane(k, (4.35, y(24.6), Z(24.6)), 180, 3.4, 6.5, 24, buff, .3)


def supply_ship(k):
    """Offshore supply ship: accommodation and bridge forward, long timber-sheathed cargo deck aft."""
    L = 70.0; Z = lambda m: m - L / 2; hull, trim, yel = (.085, .16, .25), (.78, .79, .77), (.80, .55, .12)
    h = Hull(L, 16.0, stem=[(-5.7, 11), (-5.2, 7.6), (-2.6, 5.0), (0, 4.4), (5, 2.9), (10.4, 0)],
            stern=[(-5.7, 58), (-1.8, 68), (0, 69.4), (4.6, 70)],
             keel=[(0, -5.2), (14, -5.6), (46, -5.6), (58, -4.0), (70, -1.0)], deck=[(0, 5.6), (14, 3.5), (28, 2.75), (58, 2.7), (70, 2.95)],
             top=[(0, 10.4), (8, 9.1), (18, 8.45), (21.5, 8.35), (26.5, 4.35), (64.5, 4.25), (67, 3.1), (70, 3.05)], bow=(.36, 2.6, 2.2),
             entry=(.42, 1.9, 1.35),
             reference=[(0, 9.4), (14, 7.6), (28, 4.0), (70, 2.95)], stern_deck=(.8, .93, 3), stern_water=(.6, .84, 2.2),
             bilge=(3.4, 4.2), thickness=.16, bands=(.3, 1.0))
    h.rusty, h.runs = np.array((.44, .21, .09)), 1.7; h.port_tint = trim; fore = curve([(0, 9.2), (8 / L, 7.9), (18 / L, 7.3), (1, 7.25)]); holes = [27.5 + 4.2 * i for i in range(9)]
    ports = [(Z(a), Z(a + 1.3)) for a in holes]
    spots = [(Z(a + .65), h.level(Z(a)) + .05, .35 + .3 * k.rand(f"port{a}"), .45, 1.0) for a in holes] + [(Z(6.3), 6.1, .8, .6, 2.0),
            (Z(17), 1.9, .5, .3, .8), (Z(31), 1.8, .5, .3, .8)]
    paint = (ANTIFOUL, (.11, .12, .13), hull, hull)
    h.draw(k, paint, 104, (6, 8, 6), STEEL, .08, ports, spots, fine=[Z(m) for m in [*np.arange(20, 28.5, .5), *np.arange(63.6, 68.5, .5)]], plates=(.65, 11, .045))
    h.bulwark(k, trim, fore, z1=Z(21.8), cap=hull, stays=1.8); h.bulwark(k, (.45, .22, .14), z0=Z(21.8), cap=hull, cap_size=(.05, .06), stays=1.4)
    h.deck_plate(k, DECK, line=fore, z1=Z(21.8), camber=.12); h.deck_plate(k, (.42, .22, .16), z0=Z(21.8), camber=.0); h.transom(k, paint, wear=.12)
    y = lambda m: h.level(Z(m)); fy = lambda m: h.level(Z(m), fore); grey = (.45, .5, .5)
    h.strake(k, lambda s: h.deck(s) - .12, .17, (.10, .11, .12), wear=.5, z0=Z(12))
    h.strake(k, lambda s: 0 * s + 1.45, .14, (.10, .11, .12), wear=.5, z0=Z(20), z1=Z(69.5))
    if k.detail == 0:                                                   # tyres and diagonal fender bars on the sides
        for s in (-1, 1):
            for i in range(9):
                m = 29 + i * 4.2; x = float(h.at(Z(m), 2)) + .06
                k.pipe([(s * x, y(m) - .2, Z(m)), (s * x, 1.5, Z(m + 1.2))], .12, STEEL, (.10, .11, .12), .5, 8)
    hull_text(k, h, "QS 706", 1.1, Z(12.2), 6.35, trim); anchor_wash(k, h, Z(6.3), 6.6, 1.15, hull)
    draught_marks(k, h, (Z(11.4), Z(66.5)), 5.6, trim, 2.4); load_line(k, h, Z(35), 2.05, trim, .2)
    drains = [(Z(m), h.level(Z(m), fore) - .15) for m in (9.4, 13.6, 17.3, 20.4)] + [(Z(m), 2.2) for m in (24.2, 33.5, 41.9, 46.3, 54.6, 58.7, 62.9)]; scuppers(k, h, drains, hull, r=.07)
    for s in (-1, 1):
        for a in holes:                                                 # rust from the lower corners of the freeing ports, scuffs from quays and other ships
            for e in (a, a + 1.3):
                if k.rand(("hole", s, a, e)) < .7:
                    streak(k, h, s, Z(e), y(e), k.rand(("hl", s, a, e), .6, 2.0), .22, k.rand(("hs", s, a, e), .5, .95), hull, "hp")
        for m in (16.98, 17.68, 30.98, 51.98):
            streak(k, h, s, Z(m), 1.8, 1.5, .34, .9, hull, "od")
        patch(k, h, s, Z(41.0), Z(44.6), 1.72, 2.4, .014, np.multiply(hull, 1.25), .4); patch(k, h, s, Z(14.5), Z(17.6), 2.5, 3.5, .014, np.multiply(hull, .85), .28)
    # under water: twin screws in nozzles on shaft struts, rudders, bilge keels
    for s in (-1, 1):
        q = np.array((s * 3.3, -3.95, Z(60.6))); propeller(k, q, 1.12, hand=s, nozzle=True); rudder(k, (s * 3.3, -2.3, Z(62.6)), 2.9, 1.7, ANTIFOUL)
        round_(k, q + (0, .5, -9), q, .2, STEEL, ANTIFOUL, .4, 10); k.beam(q + (0, 0, -1.2), q + (0, 1.9, -1.2), .12, .5, STEEL, ANTIFOUL, .4)
    bilge_keels(k, h, Z(24), Z(46), -3.9, .4, ANTIFOUL)
    if k.detail == 0:
        for x, a in ((-7.0, .8), (-3.9, 1.0), (4.0, 1.0), (6.4, .7)):
            with k.at((x, 2.0, h.z(1.0, 2.0) + .02), pitch=6):
                stain(k, (0, 0, 0), 1.4 * a, .3, .7, hull, ("tr", x))
        with k.at((0, 1.72, h.z(1.0, 1.72) + .02), pitch=7):
            lettering(k, "QS 706", .5, lambda u, v: np.stack([u, v - .1, 0 * u], -1), trim)
    transom_fittings(k, h, (1.45,), (.10, .11, .12), (), [(x, 2.35) for x in (-5.9, 5.9)], [(x, .5, 2.6) for x in (-6.8, -4.9, 4.9, 6.8)], r=.14)
    round_(k, (-3.6, 2.45, Z(69.55)), (3.6, 2.45, Z(69.55)), .72, STEEL, (.42, .40, .38), .5, 24)
    for s in (-1, 1):
        k.box((s * 3.95, 2.6, Z(69.4)), (.6, 1.7, 1.7), STEEL, hull, .35)
    # bulkhead below the forecastle deck, houses, bridge
    b = h.at(Z(21.8), 5) - .08; dz = (.48, .24, .14)
    with on_wall(k, (-b, y(21.8) - .05, Z(21.8)), (b, y(21.8) - .05, Z(21.8))) as n:
        wall(k, n, fy(21.8) - y(21.8) + .15, [door(1.6, dz), door(n - 1.6, dz), door(n / 2, dz, 1.4, 2.1, False), row(3, .5, .5, 3.1, 2.8, 9.2),
                row(3, .5, .5, 3.1, 9.2, 2.8)], trim, .13, key="bh")
    p1, p2, p3 = outline(6.5, Z(8.0), Z(21.0), 4.6, 3.2), outline(5.0, Z(9.2), Z(19.6), 3.0, 2.2), outline(5.0, Z(9.7), Z(18.6), 2.8, 2.2)
    d1 = fy(20) - .1; y2, y3, yb = 10.05, 12.75, 15.45; win = lambda n, lo=.8, hi=None, w=.62: row(n, w, .8, 1.15, lo, hi)
    house(k, p1, d1, y2 - d1, {0: [win(4, .9)], 1: [win(3, .9)], 5: [win(3, .9)], 2: [win(4, 1.0, 2.5), door(7.5, dz)],
            4: [win(4, 2.5, 1.0), door(.9, dz)], 3: [win(3, 3.5), door(1.6, dz), door(11.4, dz)]}, key="a", ice={0: .8, 1: .5, 5: .66, 4: .22})
    house(k, p2, y2, y3 - y2, {0: [win(4, .5)], 1: [win(3, .5)], 5: [win(3, .5)], 2: [win(4, .9, 2.0), door(6.6, dz)],
            4: [win(4, 2.0, .9), door(.9, dz)], 3: [win(4, 2.2), door(1.1, dz)]}, key="b", ice={0: .55, 1: .3, 5: .42})
    house(k, p3, y3, yb - y3, {0: [win(4, .5)], 1: [win(3, .5)], 5: [win(3, .5)], 2: [win(4, .6, 2.05), door(5.4, dz)],
            4: [win(4, 2.05, .6), door(.7, dz)], 3: [win(3, 2.5), door(1.1, dz)]}, key="c", ice={0: .4, 5: .3})
    d2, d3, d4 = outline(7.05, Z(7.6), Z(21.4), 5.2, 3.5), outline(5.9, Z(8.6), Z(20.4), 3.2, 2.5), outline(6.9, Z(9.0), Z(19.4), 3.0, 2.6)
    for q, yy, base in ((d2, y2, p1), (d3, y3, p2), (d4, yb, p3)):
        brackets(k, base, yy - .16, q); slab(k, q, yy + .02, .18, 0, DECK, WHITE); rails(k, q, yy + .02)
    pb = outline(6.0, Z(10.0), Z(18.0), 2.4, 2.2)
    def glazed(n, length, lo=.16, gap=.16):
        return ("row", n, (length - 2 * lo - gap * (n - 1)) / n, 1.35, 1.0, lo, lo)
    c = float(np.hypot(2.2, 2.4)); side = 8.0 - 2.4
    house(k, pb, yb, 2.85, {0: [glazed(6, 7.6)], 1: [glazed(3, c)], 5: [glazed(3, c)], 2: [glazed(3, side - 1.2) [:6] + (1.36,), door(side - .6, dz)],
            4: [("row",) + glazed(3, side - 1.2)[1:5] + (1.36, .16), door(.6, dz)],
                            3: [glazed(9, 12.0)]}, .42, WHITE, frame=(.22, .25, .27), key="bridge", lamp=.0, ice={0: .42, 5: .34})
    roof = offset(pb, .75); ry = yb + 3.02; slab(k, roof, ry, .22, 0, (.60, .62, .60), WHITE); rails(k, roof, ry, bars=2)
    if k.detail == 0:
        for s in (-1, 1):                                               # wipers' rail and sun visor lines
            k.box((s * 2.4, yb + 2.62, Z(9.5)), (4.0, .05, .12), STEEL, WHITE, .2)
        bar(k, [(x, yb + .78, z) for x, z in offset(pb, .24)[[5, 0, 1, 2]]], .025, ALU)
    pole_mast(k, (0, ry, Z(14.2)), 8.6, .27, WHITE, ((.6, 2.4), (.84, 1.4)), 2.0, ((.24, 2.9, -1), (.43, 2.0, -1), (.72, 1.2, -1)),
            ((.35, 1.5, .4), (.35, -1.5, .4)), [(x, ry + 1, Z(17.8)) for x in (-6, 6)])
    for x, r in ((-3.9, .85), (3.9, .62)):
        dome(k, (x, ry + .55 + r, Z(16.0)), r); round_(k, (x, ry, Z(16.0)), (x, ry + .7, Z(16.0)), r * .35, STEEL, WHITE, .2, 12)
    for x in (-4.8, -1.6, 1.6, 4.8):
        lamp(k, (x, ry + .5, Z(18.4)), 180); lamp(k, (x * .8, ry + .5, Z(9.6)))
    for s in (-1, 1):
        funnel(k, (s * 5.1, y2, Z(19.9) + 1.0), 6.6, 1.9, 1.35, WHITE, (.62, .30, .10), 2, .0)
        with k.at((s * 6.3, y2, Z(13.2))):
            raft(k, (0, .05, 0), 90); raft(k, (0, .05, 1.8), 90)
        stairs(k, (s * 5.55, y2 + .02, Z(18.0)), (s * 5.55, y3 + .02, Z(15.4)), .65)
        stairs(k, (s * 7.0, y(24.9), Z(25.2)), (s * 7.0, fy(21.8) + .1, Z(21.9)), .8)
        ring_buoy(k, (s * 6.51, d1 + 1.6, Z(19.1)), 90 * s); ring_buoy(k, (s * 5.01, y3 + 1.6, Z(16.95)), 90 * s)
        deck_house_kit(k, s * 5.7, y3 + .02, Z(13.2), f"dk{s}")
    k.rail([(-7.4, fy(21.8) + .1, Z(21.72)), (7.4, fy(21.8) + .1, Z(21.72))], bars=3)
    # rescue boat to port, enclosed boat to starboard
    for s, l, shut in ((-1, 5.4, False), (1, 6.2, True)):
        lifeboat(k, (s * 7.35, y2 + 1.1, Z(17.4)), 0, l, ORANGE, shut)
        for dzz in (-l * .32, l * .32):
            davit(k, (s * 6.05, y2, Z(17.4) + dzz), 90 * s, 1.35, 3.7, WHITE, .24)
            wire(k, (s * 7.35, y2 + 3.6, Z(17.4) + dzz), (s * 7.35, y2 + 1.9, Z(17.4) + dzz), .02)
    # foredeck
    fairleads(k, h, [Z(m) for m in (3.2, 7.2)], fore); fairleads(k, h, [Z(26.3), Z(60.9 + 2.0)])
    windlass(k, h, Z(5.6), fore, 1.5, Z(3.9)); bow_anchor(k, h, Z(6.3), 6.6, 1.15); mushroom(k, (1.6, fy(7), Z(7.2)), .8, .18)
    mushroom(k, (-1.6, fy(7), Z(7.2)), .8, .18)
    round_(k, (0, fy(2) - .1, Z(2.0)), (0, fy(2) + 4.6, Z(2.0)), .11, STEEL, WHITE, .25, 10); nav_light(k, (0, fy(2) + 4.58, Z(2)), "mast", size=1.3)
    for s in (-1, 1):
        bollards(k, (s * 2.6, fy(3.6), Z(3.7)), s * 30, 1); bollards(k, (s * 7.3, y(66), Z(65.5)), 0, 1)
        bollards(k, (s * 7.35, y(27), Z(27.6)), 0, 1)
    side_ports(k, h, [Z(m) for m in (16.6, 18.0, 19.4, 20.8)], 5.7, .2)
    discharges(k, h, ((Z(17), 1.95), (Z(17.7), 1.95), (Z(31), 1.85), (Z(52), 1.8)), hull)
    # frozen spray, heaviest at the bow and to starboard
    hull_ice(k, h, Z(.05), Z(22), 1.1, .14, "bow", .95, (1,), icicles=.7, under=hull, lid=hull); hull_ice(k, h, Z(.05), Z(18), 1.1, .12, "bowp", .75, (-1,), icicles=.55, under=hull, lid=hull)
    for i, (q, yy, tail) in enumerate(((d2, y2, 7.0), (d3, y3, 3.5), (d4, yb, 2.0), (roof, ry - .02, 1.5))):
        p = offset(q, -.08); run = [(x, yy + .02, z) for x, z in p[[5, 0, 1]]]
        frosted_rail(k, [np.add(run[0], (0, 0, tail)), *run, np.add(run[-1], (0, 0, tail * .4))], 1.05, ("r", i), .045 - .006 * i, (1.0, .66) if i < 2 else (1.0,), .2 - .03 * i, .8 - .12 * i)
        eaves_ice(k, q, yy - .16, (5, 0, 1, 4) if i < 2 else (5, 0), .5 - .08 * i, ("e", i), .75 - .1 * i)
    glaze(k, [(0, fy(2) + .3, Z(2)), (0, fy(2) + 4.4, Z(2))], .06, "fm", .11, 0, .8)
    for x, m, a, b, c in ((0, 5.6, 3.0, .4, 1.3), (1.6, 5.5, 1.2, .55, 1.1), (-1.55, 5.7, 1.0, .5, 1.1), (0, 1.9, 1.0, .35, 1.3), (2.6, 3.7, 1.0, .25, 1.5), (-2.6, 3.7, .9, .22, 1.4), (4.6, 7.6, 1.6, .3, 1.0),
                          (-4.4, 7.4, 1.4, .25, 1.0), (6.9, 14.0, .9, .3, 3.0), (6.9, 18.0, .8, .24, 2.0)):
        lump(k, (x, fy(m), Z(m)), (a, b, c), ("fd", x, m))
    for x, u, m, a, b in ((2.0, ry, 11.8, 5.0, 2.4), (-2.6, ry, 15.2, 4.0, 3.2), (6.6, y2 + .02, 12.0, .9, 5), (-6.5, y2 + .02, 15.0, .9, 4.0), (0, yb + .02, 9.5, 7.0, .7), (2.4, y(62) + .12, 62.6, 4.4, 2.8),
                          (-3.4, y(57) + .12, 57.0, 4.8, 2.4), (.4, y(34.5) + .12, 34.4, 9.0, .9)):
        drift(k, (x, u, Z(m)), (a, .15, b), ("sn", x, m))
    for s in (-1, 1):
        nav_light(k, (s * 6.86, ry - .02, Z(12.4)), "starboard" if s > 0 else "port", size=1.5)
    nav_light(k, (0, ry + .02, Z(18.55)), "stern", 180, 1.3)
    # cargo deck: planks between steel frames, crash rails
    zs = np.linspace(Z(26.6), Z(66.2), pick(k, 28, 8, 3)); xs = np.linspace(-6.1, 6.1, pick(k, 9, 3, 2)); dy = h.deck(h.s_of(zs, 2.8)) + .09
    g = np.stack([np.stack([np.full_like(xs, 0) + xs, np.full_like(xs, a), np.full_like(xs, b)], 1) for a, b in zip(dy[::-1], zs[::-1])])
    with k.using(snow=.6):
        k.grid(g, WOOD, (.60, .53, .45), .5, uv=g[..., [2, 0]])
    for s in (-1, 1):
        if k.detail == 0:
            for a, b in zip(range(0, 27, 3), range(3, 28, 3)):
                k.beam((s * 6.16, dy[a] - .03, zs[a]), (s * 6.16, dy[b] - .03, zs[b]), .13, .16, STEEL, (.42, .22, .16), .5, caps=False)
        rail = [(s * 6.75, y(m) + 1.75, Z(m)) for m in (26.4, 40, 55, 64)]; bar(k, rail, .17, STEEL, yel, .35, 12)
        for i in range(pick(k, 14, 7, 0)):
            m = 26.6 + i * 37.2 / pick(k, 13, 6, 1); k.box((s * 6.75, y(m) + .85, Z(m)), (.26, 1.75, .3), STEEL, yel, .35, skip="-y+y")
    if k.detail == 0:
        for m in np.arange(32.0, 66, 6.8):
            k.box((0, y(m) + .06, Z(m)), (12.2, .1, .22), STEEL, (.42, .22, .16), .5, skip="-y")
    dk = lambda m: y(m) + .1
    winch(k, (-2.2, y(24), Z(24.2)), 0, 2.6, .75, (.30, .38, .36)); winch(k, (2.2, y(24), Z(24.2)), 0, 2.6, .75, (.30, .38, .36))
    for i, (x, m, lv, t) in enumerate(((-4.3, 31, 0, (.45, .16, .12)), (-1.7, 31, 0, (.16, .30, .42)), (-1.7, 31, 1, (.58, .58, .54)),
            (-4.3, 31, 1, (.22, .36, .30)), (.9, 31.1, 0, (.66, .45, .16)),
                                       (-4.3, 37.6, 0, (.58, .58, .54)), (-1.7, 37.7, 0, (.47, .22, .13)))):
        container(k, (x, dk(m) + lv * 2.6, Z(m)), 180 * (i % 2) + k.rand(f"box{i}", -.6, .6), t, seed=str(i))
    for i, (x, m, t) in enumerate(((2.6, 37.9, WHITE), (5.0, 37.9, (.70, .72, .70)), (-4.4, 45.2, (.70, .50, .16)))):
        tank(k, (x, dk(m), Z(m)), 0, 5.0, 1.0, t)
    for i, x in enumerate((-1.6, .9)):                                  # upright tanks
        r = 1.15
        k.lathe([(r * .5, 0), (r * .5, .5), (r, .9), (r, 3.6), (r * .8, 4.0), (r * .3, 4.15), (0, 4.17)], STEEL, WHITE, .25, pick(k, 24, 9, 5),
                (x, dk(44), Z(44.6)))
        if k.detail == 0:
            for a in range(4):
                c, s_ = np.cos(a * np.pi / 2 + .785), np.sin(a * np.pi / 2 + .785)
                k.beam((x + c * r, dk(44), Z(44.6) + s_ * r), (x + c * r, dk(44) + 1.5, Z(44.6) + s_ * r), .14, .14, STEEL, GREY, .3)
            ladder(k, (x, dk(44) + .3, Z(44.6) + r + .12), 3.6)
    n = pick(k, 9, 5, 0)                                                # bundle of drill pipe on dunnage
    for lv in range(pick(k, 3, 1, 0)):
        for i in range(n - lv):
            w = 2.9 / n
            bar(k, [(4.0 + (i - (n - lv - 1) / 2) * w, dk(50) + .32 + lv * w * .87, Z(43.2)),
                    (4.0 + (i - (n - lv - 1) / 2) * w, dk(50) + .32 + lv * w * .87, Z(54.8))], w * .47, STEEL, (.42, .30, .24), .55, 9)
    if k.detail == 2:
        k.box((4.0, dk(50) + .45, Z(49)), (2.8, .8, 11.6), STEEL, (.36, .27, .22), .5, skip="-y")
        k.box((-3.2, dk(51) + .5, Z(51.4)), (4.6, 1.0, 3.8), STEEL, (.42, .33, .24), .5, skip="-y")
    if k.detail < 2:
        for m in (44.4, 49, 53.6):
            k.box((4.0, dk(m) + .07, Z(m)), (3.2, .16, .22), WOOD, (.6, .5, .4), .5, skip="-y")
        for x, m, t in ((-4.6, 51.2, (.72, .42, .12)), (-1.8, 51.6, (.22, .34, .42))):   # open cargo baskets
            with k.at((x, dk(m), Z(m)), k.rand(f"bas{x}", -3, 3)):
                for a, b in (((-1.0, -2), (1.0, -2)), ((1.0, -2), (1.0, 2)), ((1.0, 2), (-1.0, 2)), ((-1.0, 2), (-1.0, -2))):
                    k.beam((a[0], .15, a[1]), (b[0], .15, b[1]), .1, .16, STEEL, t, .4)
                    k.beam((a[0], 1.1, a[1]), (b[0], 1.1, b[1]), .08, .1, STEEL, t, .4)
                    if k.detail == 0:
                        for f in (0, .25, .5, .75):
                            q = np.array(a) + (np.array(b) - a) * f; k.beam((q[0], .1, q[1]), (q[0], 1.1, q[1]), .07, .07, STEEL, t, .4, caps=False)
                k.box((0, .13, 0), (1.9, .06, 3.9), STEEL, DARK, .5)
                k.box((.2, .55, -.8), (1.2, .8, 1.5), WOOD, (.66, .56, .44), .3); k.box((-.2, .45, 1.0), (1.0, .6, 1.2), STEEL, GREY, .3)
    crane(k, (5.85, y(27.5), Z(27.4)), 183, 6.4, 15.5, 4, yel, .62)
    coil(k, (-6.0, dk(60), Z(60)), .6, 5, thick=.05); coil(k, (5.6, dk(61.5), Z(61.5)), .6, 5, (.2, .38, .40), .05)


def helideck(k, z0, z1, half, y, below):
    """Eight-sided landing deck on columns with a safety net and plain markings."""
    c = half * .42
    plan = [(half - c, z0), (-half + c, z0), (-half, z0 + c), (-half, z1 - c), (-half + c, z1), (half - c, z1), (half, z1 - c), (half, z0 + c)]
    slab(k, plan, y, .35, 0, (.22, .30, .29), GREY); zc = (z0 + z1) / 2; n = pick(k, 40, 16, 10); a = -np.arange(n + 1) * 2 * np.pi / n
    white = lambda q: quads(k, q, STEEL, (.82, .83, .81), .35)
    for r, w in ((half * .55, .4),):
        inner, outer = (np.stack([rr * np.cos(a), np.full(n + 1, y + .025), zc + rr * np.sin(a)], 1) for rr in (r - w, r))
        white(np.stack([inner[:-1], outer[:-1], outer[1:], inner[1:]], 1))
    if k.detail < 2:
        flat = lambda x0, x1, za, zb: [(x0, y + .025, zc + zb), (x1, y + .025, zc + zb), (x1, y + .025, zc + za), (x0, y + .025, zc + za)]
        white([flat(-1.3, -.8, -2, 2), flat(.8, 1.3, -2, 2), flat(-.8, .8, -.25, .25)])
        e, f = offset(plan, -.45), offset(plan, -.7); up = lambda p: np.stack([p[:, 0], np.full(len(p), y + .025), p[:, 1]], 1); e, f = up(e), up(f)
        white(np.stack([e, np.roll(e, -1, 0), np.roll(f, -1, 0), f], 1))
    o = offset(plan, 1.35); b = np.array(plan)                          # safety net: tilted frames with cords
    with k.using(snow=0.0):
        for i in range(8):
            p, q, r_, s_ = b[i], b[(i + 1) % 8], o[(i + 1) % 8], o[i]; pt = lambda v, h: np.array((v[0], y - .25 + h, v[1]))
            P, Q, R, S = pt(p, 0), pt(q, 0), pt(r_, .22), pt(s_, .22)
            bar(k, [S, R], .045, STEEL, (.34, .38, .38), .15, 6)
            m = max(2, int(np.linalg.norm(Q - P) / pick(k, 1.4, 3, 7)))
            for j in range(m):
                bar(k, [P + (Q - P) * j / m, S + (R - S) * j / m], .03, STEEL, (.34, .38, .38), .15, 5, caps=False)
            if k.detail == 0:
                for f_ in (.25, .5, .75):
                    k.pipe([P + (S - P) * f_, Q + (R - Q) * f_], .014, RUBBER, (.20, .23, .23), .2, 3, caps=False)
                m2 = max(3, int(np.linalg.norm(Q - P) / .9))
                for j in range(m2):
                    k.pipe([P + (Q - P) * j / m2, S + (R - S) * j / m2], .014, RUBBER, (.20, .23, .23), .2, 3, caps=False)
    for z in np.linspace(z0 + 2.2, z1 - 2.5, pick(k, 5, 5, 3)):
        w = half - .7 - max(0, c - min(z - z0, z1 - z)); k.box((0, y - .6, z), (2 * w, .5, .3), STEEL, WHITE, .25, skip="+y")
        for x in (-w + .6, w - .6):
            round_(k, (x, below, z), (x, y - .6, z), .17, STEEL, WHITE, .25, 12)
            if k.detail == 0:
                k.beam((x, y - 1.9, z), (x * .82, y - .7, z), .12, .14, STEEL, WHITE, .25)
    for x in (-half * .55, 0, half * .55) if k.detail < 2 else ():
        k.beam((x, y - .55, z0 + .3), (x, y - .55, z1 - .3), .22, .4, STEEL, WHITE, .25)


def icebreaker(k):
    """Polar research icebreaker with a spoon bow, five house tiers, a wide bridge and a landing deck over the stern."""
    dull = dict(surface=STEEL, tint=(.40, .44, .44), wear=.12, bars=2, radius=.03)      # painted rails: bare metal glitters in dots at this distance
    L = 104.0; Z = lambda m: m - L / 2; red, trim, yel, drab = (.60, .145, .075), (.84, .85, .83), (.80, .60, .20), (.34, .40, .39)
    h = Hull(L, 21.0, stem=[(-7.7, 33), (-7.0, 25.5), (-4, 16.5), (0, 8.8), (4, 4.6), (8, 1.9), (13.2, 0)],
            stern=[(-7.7, 86), (-2, 100), (0, 102.4), (5, 103.6), (9, 104)],
             keel=[(0, -7.7), (76, -7.7), (92, -4.6), (104, -1.2)], deck=[(0, 11.2), (18, 9.0), (40, 7.6), (76, 7.2), (104, 7.4)],
             top=[(0, 13.0), (18, 10.5), (40, 8.95), (76, 8.5), (104, 8.65)], bow=(.33, 2.5, 2.0), entry=(.36, 2.2, 1.6),
             stern_deck=(.78, .86, 2.6), stern_water=(.66, .8, 2.2),
             flare=1.5, bilge=(3.0, 3.6), thickness=.18, bands=(.35, 1.3), waterline=.975)
    h.rusty, h.runs = np.array((.20, .085, .04)), 2.1; h.port_tint = trim; holes = [20.5 + 5.6 * i for i in range(14)]; ports = [(Z(a), Z(a + 1.2)) for a in holes]
    spots = [(Z(a + .6), h.level(Z(a)) + .05, .3 + .35 * k.rand(f"port{a}"), .45, 1.7) for a in holes] + [(Z(9.0), 7.6, .85, .8, 2.6)] + [(Z(m), 2.7,
            .55, .35, 1.0) for m in (36, 47, 63, 71)]
    paint = ((.30, .10, .085), (.10, .11, .12), red, red)
    h.draw(k, paint, 124, (5, 10, 3), STEEL, .13, ports, spots, plates=(.95, 9, .045))
    h.bulwark(k, trim, wear=.14, cap=trim, cap_size=(.08, .09), stays=1.8); h.deck_plate(k, DECK, camber=.12); h.transom(k, paint, wear=.15)
    w = float(h.breadth(1.0, 8.6)); k.box((0, 8.69, h.z(1.0, 8.6) - .09), (2 * w, .12, .36), STEEL, trim, .3)
    h.strake(k, lambda s: h.deck(s) - .55, .13, (.48, .11, .06), wear=.4)
    h.strake(k, lambda s: 0 * s + 2.15, .16, (.12, .12, .12), wear=.5, z0=Z(16), z1=Z(103))
    y = lambda m: h.level(Z(m)); dc = (.50, .16, .09)
    transom_fittings(k, h, (2.15, 6.87), (.12, .12, .12), [(x, 5.2, .21) for x in (-6.4, -4.8, 4.8, 6.4)],
            [(x, 7.75) for x in (-6.8, -2.2, 2.2, 6.8)], [(x, 1.0, 6.8) for x in (-3.4, 3.4)], r=.16)
    if k.detail < 2:                                                    # watertight stern door with frame and hinges
        zt = h.z(1.0, 4.4); k.box((0, 4.35, zt + .02), (4.6, 3.3, .3), STEEL, red, .25, skip="-z")
        k.box((0, 4.35, zt + .1), (4.0, 2.7, .3), STEEL, np.multiply(red, .92), .3, skip="-z")
        for x in (-1.2, 1.2) if k.detail == 0 else ():
            k.box((x, 4.35, zt + .27), (.2, 2.5, .1), STEEL, red, .3, skip="-z")
            k.box((x, 6.05, zt + .18), (.36, .3, .26), STEEL, DARK, .4, skip="-z")
    side_ports(k, h, [Z(24 + 2.6 * i) for i in range(26)], 5.2, .21); side_ports(k, h, [Z(29 + 5.2 * i) for i in range(8)], 3.4, .19)
    discharges(k, h, [(Z(m), 2.75) for m in (36, 47, 63, 71)], red); bow_anchor(k, h, Z(9.0), 8.2, 1.45)
    hull_text(k, h, "QX 104", 1.65, Z(17.2), 6.2, trim); anchor_wash(k, h, Z(9.0), 8.2, 1.45, red); draught_marks(k, h, (Z(14.4), Z(98.5)), 7.7, trim, 3.6, .24); load_line(k, h, Z(52), 3.05, trim, .24)
    belt = np.multiply(red, .72)                                        # thick ice belt, scoured by the floes
    for s in (-1, 1):
        patch(k, h, s, Z(14.8), Z(66), 1.32, 1.98, .03, belt, .58); patch(k, h, s, Z(12.0), Z(26), 2.45, 3.9, .02, np.multiply(red, .9), .36)
        for i in range(16):                                             # floats and floes leave long bright grazes
            m = k.rand(("gz", s, i), 16, 84); v = k.rand(("gv", s, i), 2.5, 4.6); patch(k, h, s, Z(m), Z(m + k.rand(("gl", s, i), .8, 4.5)), v, v + k.rand(("gw", s, i), .03, .08), .006, np.multiply(red, (.75, 1.25)[i % 2]), .5) if k.detail == 0 else None
        for a in holes:
            for e in (a, a + 1.2):
                if k.rand(("hole", s, a, e)) < .75:
                    streak(k, h, s, Z(e), y(e), k.rand(("hl", s, a, e), 1.0, 4.2), .3, k.rand(("hs", s, a, e), .5, .95), red, "hp")
        for m in (36, 47, 63, 71):
            streak(k, h, s, Z(m), 2.62, 1.9, .4, .9, red, "od")
    scuppers(k, h, [(Z(m), y(m) - .9) for m in (15.2, 23.4, 29.0, 35.2, 41.0, 49.8, 55.4, 61.1, 67.2, 72.6, 80.0, 88.8, 96.5)], red, r=.08)
    if k.detail == 0:
        with k.at((0, 7.55, h.z(1.0, 7.55) + .02), pitch=5):
            lettering(k, "QX 104", .62, lambda u, v: np.stack([u, v, 0 * u], -1), trim)
        for x, a, v in ((-6.8, 1.0, 7.4), (-2.2, .8, 7.4), (2.25, 1.1, 7.4), (6.75, .9, 7.4), (-1.9, 1.0, 2.7), (1.7, .8, 2.7)):
            with k.at((x, v, h.z(1.0, v) + .02), pitch=6):
                stain(k, (0, 0, 0), 2.4 * a if v > 5 else 1.0, .4, .75, red, ("tr", x))
    # under water: twin screws on shaft struts, one large rudder between them, bilge keels
    for s in (-1, 1):
        q = np.array((s * 4.3, -5.5, Z(92.4))); propeller(k, q, 1.95, hand=s); round_(k, q + (0, .6, -13), q, .38, STEEL, ANTIFOUL, .4, 12)
        k.beam(q + (0, 0, -1.7), q + (-s * .4, 2.6, -1.7), .2, 1.0, STEEL, ANTIFOUL, .4)
    rudder(k, (0, -2.4, Z(96.2)), 4.8, 3.2, ANTIFOUL, .14); bilge_keels(k, h, Z(36), Z(66), -5.6, .5, ANTIFOUL)
    # five tiers
    tiers = ((8.7, 30.0, 71.5, 4.2, 3.2, 14, 4), (8.3, 31.2, 67.5, 3.6, 2.8, 12, 4), (7.6, 32.4, 61.0, 3.0, 2.4, 9, 4),
            (7.0, 33.4, 50.0, 2.6, 2.2, 5, 4))
    ys = [y(50) - .1, 10.45, 13.25, 16.05, 18.85]
    for i, (half, a, b, nose, cham, n, nf) in enumerate(tiers):
        plan = outline(half, Z(a), Z(b), nose, cham); length = b - a - nose; high = ys[i + 1] - ys[i]; v = high - 1.55 if i == 0 else 1.2
        long_ = [row(n, .68, .82, v, 2.6, 2.6)] + [door(1.4, dc), door(length - 1.4, dc)]
        front = [row(nf + 2 if i == 0 else nf + 1, .68, .82, v, 1.0)]; cut = [row(2, .68, .82, v, .9)]
        back = [row(5, .68, .82, v, 3.0), door(1.6, dc), door(2 * half - 1.6, dc)]
        house(k, plan, ys[i], high, {0: front, 1: cut, 5: cut, 2: long_, 4: long_, 3: back}, tint=trim, wear=.1, frame=(.62, .65, .65), key=f"t{i}",
                lamp=.1, ice={0: (.7, .5, .36, .28)[i], 1: (.4, .3, .2, 0)[i], 5: (.6, .42, .3, .2)[i], 4: (.16, .1, 0, 0)[i]})
        out = (.95, 1.05, 1.2, 1.5)[i]; tail = (1.0, 1.4, 1.6, 3.2)[i]; plate = outline(half + out, Z(a - .7), Z(b + tail), nose + .3, cham + .4)
        slab(k, plate, ys[i + 1] + .02, .2, 0, DECK, trim); rails(k, plate, ys[i + 1] + .02, **dull); brackets(k, plan, ys[i + 1] - .18, plate)
        p = offset(plate, -.08); run = [(x, ys[i + 1] + .02, z) for x, z in p[[5, 0, 1]]]
        frosted_rail(k, [np.add(run[0], (0, 0, 4 - i)), *run, np.add(run[-1], (0, 0, 1.5))], 1.05, ("r", i), .046 - .006 * i, (1.0,), .2 - .03 * i, .8 - .1 * i, True)
        eaves_ice(k, plate, ys[i + 1] - .18, (5, 0, 1), .5 - .07 * i, ("e", i), .7 - .1 * i)
    # bridge with wings across the full breadth
    yb = ys[4]; pb = outline(10.3, Z(33.4), Z(43.6), 2.6, 5.6); c = float(np.hypot(5.6, 2.6)); s_ = 10.2 - 2.6
    def glazed(n, length, lo=.2, gap=.2, hi=None):
        hi = lo if hi is None else hi; return "row", n, (length - lo - hi - gap * (n - 1)) / n, 1.45, 1.05, lo, hi
    slab(k, offset(pb, .5), yb + .05, .3, 0, DECK, trim); brackets(k, outline(7.0, Z(35.5), Z(43.4)), ys[4] - .24, offset(pb, .5), 1.9, trim)
    house(k, pb, yb, 3.0, {0: [glazed(7, 9.4)], 1: [glazed(4, c)], 5: [glazed(4, c)], 2: [glazed(4, s_, hi=1.6), door(s_ - .75, dc)],
            4: [glazed(4, s_, 1.6, hi=.2), door(.75, dc)], 3: [glazed(12, 20.6)]},
          0.45, trim, frame=(.20, .23, .25), key="bridge", lamp=0, ice={0: .36, 5: .3})
    if k.detail == 0:
        bar(k, [(x, yb + .75, z) for x, z in offset(pb, .25)[[5, 0, 1, 2]]], .03, ALU)
        q = offset(pb, .44); k.pipe([(x, yb + 2.72, z) for x, z in q[[5, 0, 1, 2]]], .05, STEEL, trim, .2, 6)
    roof = offset(pb, .85); ry = yb + 3.2; slab(k, roof, ry, .25, 0, (.58, .61, .59), trim); rails(k, roof, ry, **dull)
    # mast block with lookout cabin, radars and domes
    block = outline(1.9, Z(38.2), Z(42.6), .8, .8); house(k, block, ry, 2.5, {2: [door(1.2, dc)], 0: [row(2, .5, .6, 1.2, .4)]}, tint=trim, key="mb")
    slab(k, block, ry + 2.62, .14, .5, DECK, trim); rails(k, offset(block, .5), ry + 2.62, **dull)
    pole_mast(k, (0, ry + 2.6, Z(40.6)), 11.5, .5, trim, ((.66, 3.0), (.80, 2.2), (.93, 1.2)), 2.2, ((.17, 3.6, -1), (.34, 2.8, -1), (.52, 2.0, 1)),
            ((.45, 2.1, .55), (.45, -2.1, .55), (.6, 1.5, .35), (.6, -1.5, .35)),
              [(x, ry + 1, Z(43.2)) for x in (-9.5, 9.5)])
    for x, z, r in ((-6.2, 40.6, 1.35), (6.2, 40.6, 1.1), (-8.6, 42, .5), (8.6, 42, .5)):
        round_(k, (x, ry, Z(z)), (x, ry + .9, Z(z)), r * .4, STEEL, trim, .2, 14); dome(k, (x, ry + .8 + r, Z(z)), r)
    for x in (-7.2, -4.2, 4.2, 7.2):
        lamp(k, (x, ry + .5, Z(35.2))); lamp(k, (x, ry + .5, Z(43.6)), 180)
    # funnels in a casing, intake house
    cas = outline(3.9, Z(52.8), Z(60.0))
    house(k, cas, ys[3], 3.2, {1: [door(1.2, dc)], 3: [door(5.8, dc)], 2: [door(3.9, dc)]}, tint=trim, wear=.12, key="cas")
    slab(k, cas, ys[3] + 3.3, .14, .15, DECK, trim)
    for s in (-1, 1):
        funnel(k, (s * 2.1, ys[3] + 3.3, Z(56.2)), 5.0, 4.4, 2.3, red, trim, 3, .10)
        if k.detail == 0:
            for j in range(9):
                k.box((s * 3.92, ys[3] + .8 + j * .2, Z(57.2)), (.1, .07, 2.6), STEEL, GREY, .3)
    aft = outline(6.0, Z(61.6), Z(66.0))
    house(k, aft, ys[2] - .02, 2.7, {2: [door(2, dc), row(4, .68, .82, 1.2, 3)], 1: [row(2, .68, .82, 1.2, .8)], 3: [row(2, .68, .82, 1.2, .8)]},
            tint=trim, key="aft")
    slab(k, aft, ys[2] + 2.8, .16, .4, DECK, trim); rails(k, offset(aft, .4), ys[2] + 2.8, **dull)
    # hangar facing the landing deck
    hy = ys[1] + .02; hang = outline(4.6, Z(68.8), Z(75.4))
    house(k, hang, y(72) - .1, 7.4, {1: [door(1.0, dc)], 3: [door(5.4, dc)]}, tint=trim, wear=.1, key="hang")
    slab(k, hang, y(72) + 7.4, .2, .3, DECK, trim); rails(k, offset(hang, .3), y(72) + 7.4, **dull)
    deck = 11.35; k.box((0, deck + 1.75, Z(75.4) + .06), (6.6, 3.3, .12), "corrugated", (.60, .63, .62), .25, skip="-z-y")
    if k.detail == 0:
        for s in (-1, 1):
            k.box((s * 3.42, deck + 1.75, Z(75.4) + .1), (.24, 3.5, .2), STEEL, yel, .3)
        k.box((0, deck + 3.5, Z(75.4) + .12), (7.1, .22, .24), STEEL, yel, .3)
    with k.using(snow=.45):
        helideck(k, Z(77.2), Z(104.6), 10.4, deck, y(90) - .1)
    if k.detail < 2:
        k.box((0, deck - .2, Z(76.3)), (8.6, .3, 2.0), STEEL, (.22, .30, .29), .3)
    # boats, rafts, stairs on the sides
    for s in (-1, 1):
        for m, l, shut in ((44.0, 8.6, True), (55.5, 6.4, s > 0)):
            lifeboat(k, (s * 9.75, ys[2] + 1.2, Z(m)), 0, l, ORANGE, shut)
            for d in (-l * .33, l * .33):
                davit(k, (s * 8.05, ys[2], Z(m) + d), 90 * s, 1.75, 4.4, trim, .3)
                wire(k, (s * 9.75, ys[2] + 4.3, Z(m) + d), (s * 9.75, ys[2] + 2.4, Z(m) + d), .025)
        for i in range(4):
            raft(k, (s * 8.5, ys[1] + .02, Z(61.5 + i * 1.7)), 90)
        stairs(k, (s * 9.0, y(70) + .05, Z(75.2)), (s * 9.0, ys[1] + .02, Z(72.4)), .8)
        stairs(k, (s * 7.0, ys[1] + .02, Z(70.9)), (s * 7.0, ys[2] + .02, Z(68.3)), .8)
        stairs(k, (s * 7.0, ys[2] + .02, Z(64.9)), (s * 7.0, ys[3] + .02, Z(62.3)), .8)
        stairs(k, (s * 6.4, ys[3] + .02, Z(55.4)), (s * 6.4, ys[4] + .05, Z(53.0)), .8)
        for i in range(4):
            ring_buoy(k, (s * (tiers[i][0] + .01), ys[i] + 1.6, Z(tiers[i][2] - 2.17)), 90 * s)
        for i, m in enumerate((34.5, 49.5, 63.5)):
            deck_house_kit(k, s * 8.95, ys[1] + .02, Z(m), f"v{s}{i}")
        bollards(k, (s * 3.4, y(6) + .05, Z(6.4)), s * 30, 1.2); bollards(k, (s * 9.3, y(26), Z(27)), 0, 1.2)
        bollards(k, (s * 8.4, y(99), Z(98.5)), 0, 1.2); bollards(k, (s * 9.4, y(78), Z(77.6)), 0, 1.2)
        winch(k, (s * 5.4, y(94), Z(95.5)), 0, 2.0, .55, (.30, .38, .36))
        crane(k, (s * 8.1, y(73.6), Z(74.0)), 180 if s > 0 else 0, 6.6 if s > 0 else 7.6, 13.0 if s > 0 else 9.0, 8, yel, .62)
    fairleads(k, h, [Z(m) for m in (4.5, 11.5, 27.9, 78.4, 100.2)])
    # frozen spray, heaviest at the bow and to starboard, and drifts in the lee
    hull_ice(k, h, Z(.05), Z(31), 1.7, .17, "bow", .95, (1,), cap=(.09, .1), icicles=.8, under=red, lid=trim); hull_ice(k, h, Z(.05), Z(24), 1.2, .14, "bowp", .75, (-1,), cap=(.09, .1), icicles=.6, under=red, lid=trim)
    p = offset(roof, -.08); run = [(x, ry, z) for x, z in p[[5, 0, 1]]]; frosted_rail(k, run, 1.05, "roof", .03, (1.0,), .12, .5, True); eaves_ice(k, roof, ry - .24, (5, 0, 1), .35, "er", .5)
    for x, m, a, b, c in ((0, 9.2, 4.2, .5, 1.7), (2.1, 9.0, 1.4, .7, 1.4), (-2.0, 9.4, 1.3, .6, 1.4), (0, 3.6, 1.6, .5, 1.8), (3.4, 6.4, 1.3, .3, 1.8), (-3.4, 6.4, 1.2, .26, 1.8), (2.6, 12.9, 4.0, .5, 1.4),
                          (-2.8, 13.1, 3.6, .4, 1.3), (6.4, 17.6, 2.0, .35, 4.5), (7.6, 24.6, 1.4, .3, 5.0)):
        lump(k, (x, y(m) + .08, Z(m)), (a, b, c), ("fd", x, m))
    for x, u, m, a, b in ((3.4, ry, 36.8, 7.0, 3.2), (-4.4, ry, 38.6, 5.0, 3.6), (8.9, ys[1] + .02, 37.6, 1.2, 8), (-8.9, ys[1] + .02, 41.0, 1.1, 6.0), (0, ys[1] + .02, 29.9, 9.0, .9), (0, ys[2] + .02, 31.2, 7.0, .9),
                          (2.5, ys[3] + .06, 61.4, 5.0, 1.0), (1.2, 11.36, 77.9, 5.0, 1.0)):
        drift(k, (x, u, Z(m)), (a, .17, b), ("sn", x, m))
    for s in (-1, 1):
        nav_light(k, (s * 11.0, ry + .02, Z(40.4)), "starboard" if s > 0 else "port", size=1.7)
    nav_light(k, (0, y(103) + 1.35, Z(103.7)), "stern", 180, 1.5)
    # foredeck: windlass, breakwater, hatch, stores, crane, foremast
    windlass(k, h, Z(9.2), h.deck, 2.0, Z(6.4)); by = y(13.4)
    for s in (-1, 1):
        g = [(0, by - .05, Z(12.6)), (s * 6.0, y(15) - .1, Z(15.4)), (s * 6.0, y(15) + .8, Z(15.4)), (0, by + 1.3, Z(12.6))]
        k.poly(g[::-s], STEEL, red, .3); k.poly([np.add(p, (0, 0, .1)) for p in g[::s]], STEEL, trim, .3)
        k.beam(np.add(g[3], (0, .02, .05)), np.add(g[2], (0, .02, .05)), .18, .06, STEEL, trim, .3)
        if k.detail == 0:
            for f in (.2, .5, .8):
                q = np.add(np.array(g[0]) * (1 - f), np.array(g[1]) * f); k.beam(q + (0, .05, .95), q + (0, .95, .15), .06, .14, STEEL, trim, .3)
        container(k, (s * 5.2, y(24.4) + .12, Z(24.4)), 0, ((.60, .60, .56), (.20, .33, .42))[s > 0], seed=f"i{s}")
        mushroom(k, (s * 2.7, y(10.8), Z(11.4)), 1.0, .22); gooseneck(k, (s * 7.6, y(21), Z(21.4)), 90 * s)
        gooseneck(k, (s * 7.6, y(21), Z(20.6)), 90 * s)
    k.box((0, y(24) + .45, Z(24.8)), (4.6, 1.2, 5.4), STEEL, drab, .3, skip="-y")
    slab(k, outline(2.5, Z(21.9), Z(27.7)), y(24) + 1.2, .16, 0, drab, drab)
    if k.detail == 0:
        for z in (23.3, 24.8, 26.3):
            k.box((0, y(24) + 1.24, Z(z)), (4.8, .08, .16), STEEL, drab, .35, skip="-y")
    crane(k, (0, y(18.6), Z(18.6)), 180, 4.6, 12.0, 9, yel, .75)
    f = np.array((0, y(3.6), Z(3.7))); k.cylinder(f, f + (0, 7.6, .25), .2, STEEL, trim, .25, pick(k, 14, 6, 4), .1)
    k.box(f + (0, 5.0, -.35), (1.0, .08, 1.1), STEEL, trim, .25); scanner(k, f + (0, 5.04, -.4), 1.6, 15); ladder(k, f + (0, .1, .34), 5.0)
    bar(k, [f + (-1.1, 6.4, .2), f + (1.1, 6.4, .2)], .05, STEEL, trim, .25, 8); nav_light(k, f + (0, 7.58, .25), "mast", size=1.5); lamp(k, f + (.6, 4.7, .3), 180)
    lamp(k, f + (-.6, 4.7, .3), 180)


def rib(k, p, pitch, length=4.7):
    """Rigid inflatable with a console, jockey seat and outboard; bow to local -Z, keel at the origin."""
    q = length / 2; tube, dark = (.90, .30, .07), (.10, .11, .13)
    with k.at(p, pitch=pitch):
        v = 1 - (1 - np.linspace(0, 1, pick(k, 17, 7, 4))) ** 1.7; bow = np.sqrt(np.clip(1 - np.clip((v - .5) / .5, 0, 1) ** 2.6, 0, 1)); x, y, z = .74 * bow, .46 + .34 * np.clip((v - .4) / .6, 0, 1) ** 2, q - length * v
        half = np.stack([x, y, z], 1); path = np.concatenate([half, (half * (-1, 1, 1))[::-1][1:]]); rad = np.full(len(path), .22); rad[[0, -1]] = .13
        spar(k, path, rad, RUBBER, tube, .3, pick(k, 14, 7, 4))
        for s in (1, -1):                                               # V bottom and floor
            keel = np.stack([0 * x, .02 + .5 * np.clip((v - .55) / .45, 0, 1) ** 2.2, z], 1); g = np.stack([keel, half * (s, 1, 1) - (0, .1, 0)]); k.grid(g[::-1] if s < 0 else g, RUBBER, (.20, .22, .24), .3, both=True)
        k.grid(np.stack([half[:-1] * (-1, 0, 1) + (0, .34, 0), half[:-1] * (1, 0, 1) + (0, .34, 0)]), RUBBER, (.30, .32, .33), .3, both=True)
        if k.detail == 2:
            return
        k.box((0, .52, q - .02), (1.1, .5, .06), RUBBER, dark, .3); k.box((0, .72, -.35), (.56, .78, .4), RUBBER, dark, .2); k.box((0, .62, .5), (.36, .5, 1.0), RUBBER, (.16, .17, .19), .3, skip="-y")
        k.box((0, .98, q + .2), (.36, .52, .5), RUBBER, (.13, .14, .15), .2); k.box((0, .4, q + .22), (.12, .8, .24), RUBBER, dark, .3)         # outboard
        if k.detail == 0:
            k.box((0, 1.0, q + .2), (.37, .1, .51), RUBBER, tube, .15); k.box((0, .02, q + .26), (.05, .28, .3), RUBBER, dark, .3); propeller(k, (0, .1, q + .46), .16, 3, (.35, .36, .37))
            with k.at((0, 1.12, -.5), pitch=24):
                k.box((0, .16, 0), (.5, .34, .02), "glass", (.16, .19, .21), 0)
            k.pipe([(.17 * np.cos(a), .98 + .17 * np.sin(a) * .8, -.1 - .1 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 13)[:-1]], .014, RUBBER, BLACK, .2, 5, closed=True)
            for w in (-.44, .44):                                       # frame over the engine well with light and aerial
                k.pipe([(w, .5, q - .35), (w, 1.55, q - .25), (0, 1.6, q - .25)], .02, ALU, GALV, .3, 6)
            nav_light(k, (0, 1.6, q - .25), "round", size=.6); whip(k, (.3, 1.55, q - .25), 1.1)
            for s in (-1, 1):
                line = np.stack([x * s + s * .235, y - .03 - .09 * np.abs(np.sin(np.arange(len(v)) * np.pi / 2)), z], 1)[:-2]; k.pipe(line, .011, RUBBER, (.80, .80, .74), .3, 5, caps=False)
                for j in range(0, len(v) - 3, 2):
                    k.box((s * (x[j] + .215), y[j] - .02, z[j]), (.05, .12, .14), RUBBER, dark, .3)


def first_aid(k, p, yaw):
    """Green first-aid chest with a white cross, on a wall facing local +Z."""
    if k.detail == 0:
        with k.at(p, yaw):
            k.box((0, 0, .1), (.5, .38, .2), RUBBER, (.05, .36, .20), .2, skip="-z"); k.box((0, 0, .205), (.22, .07, .012), RUBBER, WHITE, .15, skip="-z"); k.box((0, 0, .205), (.07, .22, .013), RUBBER, WHITE, .15, skip="-z")
            for x in (-.17, .17):
                k.box((x, .17, .205), (.05, .08, .03), ALU, GALV, .3)


def searchlight(k, p, yaw=0, r=.17):
    """Searchlight on a yoke, facing local -Z."""
    if k.detail < 2:
        with k.at(p, yaw):
            n = pick(k, 18, 7); k.cylinder((0, 0, 0), (0, .22, 0), .06, STEEL, DARK, .3, n); k.lathe([(0, 0), (r * .7, .03), (r, .16), (r, .36), (r * 1.08, .36), (r * 1.08, .41), (r * .94, .41)], STEEL, (.16, .17, .18), .25, n, (0, .45, .2), (0, 0, -1))
            k.lathe([(r * .95, .38), (0, .40)], "glass", (.82, .84, .80), .35, n, (0, .45, .2), (0, 0, -1))
            for s in (-1, 1):
                k.pipe([(0, .22, 0), (s * r * 1.2, .27, 0), (s * r * 1.2, .47, 0)], .018, ALU, GALV, .3, pick(k, 6, 3))


def rescue_boat(k):
    """Twenty-metre search and rescue boat: buoyant closed superstructure that rights it, foam collar, recovery platform to starboard, RIB on a stern ramp."""
    L = 20.4; Z = lambda m: m - L / 2; navy, high, grey, frame = (.055, .115, .22), (.88, .29, .06), (.33, .36, .38), (.09, .10, .11); GRP = RUBBER
    h = Hull(L, 5.9, stem=[(-1.5, 4.4), (-.7, 2.4), (0, 1.75), (1.6, .55), (3.1, 0)], stern=[(-1.5, 19.0), (0, 20.0), (1.7, 20.35)], keel=[(0, -1.2), (8, -1.55), (14, -1.45), (20.4, -.8)],
             deck=[(0, 2.8), (4, 2.3), (9, 1.85), (15, 1.62), (20.4, 1.55)], top=[(0, 3.12), (4, 2.56), (9, 2.05), (15, 1.8), (20.4, 1.73)], bow=(.46, 2.4, 1.9), entry=(.52, 1.8, 1.25), stern_deck=(.8, .93, 2.5),
             stern_water=(.6, .88, 2.0), flare=1.6, bilge=(2.2, 2.0), forefoot=1.15, thickness=.06, bands=(.12, .36))
    paint = ((.11, .12, .13), high, navy, high); y = lambda m: h.level(Z(m)); edge = lambda m, d=.0: h.at(Z(m), y(m)) - d
    h.draw(k, paint, 84, (6, 7, 2), GRP, .2); h.bulwark(k, high, surface=GRP, wear=.2, cap=frame, cap_size=(.02, .03)); h.deck_plate(k, grey, GRP, .3, camber=.03, across=.8, hole=(1.2, Z(14.7)))
    h.transom(k, paint, GRP, .25, ramp=(1.2, .38)); slipway(k, h, Z(14.7), Z(20.33), 1.2, .38, 1.12, (.25, .27, .28), navy, GRP, .35)
    # foam collar with its webbing, a lower rubbing strake, looped grab lines
    collar = lambda s: h.deck(s) + .02; h.strake(k, collar, .215, (.115, .12, .13), GRP, .45, sides=14, sink=.45); h.strake(k, lambda s: h.deck(s) * .42 + .1, .07, (.10, .11, .12), GRP, .45, z0=Z(2.6), z1=Z(20.0))
    if k.detail == 0:
        for s in (-1, 1):
            for m in np.arange(1.6, 20, 1.15):
                p, n = on_plate(h, s, Z(m), y(m) + .02, .097); e = np.radians(np.linspace(-100, 100, 9)); up = np.array((0, 1.0, 0)); k.grid(np.stack([p + (n * np.cos(a) + up * np.sin(a)) * .228 + (0, 0, dz) for a in e for dz in (-.045, .045)]).reshape(9, 2, 3)[:, ::s],
                       GRP, high, .35, 60)
            for a0, a1 in ((1.8, 4.2), (7.0, 9.9), (14.6, 19.4)):          # not across the lettering
                m = np.linspace(a0, a1, int((a1 - a0) / 1.2) * 8 + 1); g = np.stack([on_plate(h, s, Z(a), y(a) - .20 - .14 * abs(np.sin(i * np.pi / 8)), .06)[0] for i, a in enumerate(m)])
                k.pipe(g, .013, RUBBER, (.84, .83, .76), .35, 5, caps=False)
    hull_text(k, h, "RESCUE", .41, Z(11.5), .935, WHITE, .3, .012); hull_text(k, h, "QR 20", .4, Z(5.6), 1.28, WHITE, .3, .012)
    if k.detail < 2:
        for x in (-1.98, 1.98):
            with k.at((x, .86, h.z(1.0, .86) + .025), pitch=11):
                lettering(k, "QR 20" if x > 0 else "RESCUE", .22, lambda u, v: np.stack([u, v, 0 * u], -1), WHITE)
    # under water
    for s in (-1, 1):
        q = np.array((s * 1.15, -1.12, Z(17.7))); propeller(k, q, .4, 5, hand=s); rudder(k, q + (0, .42, .75), .85, .6, (.11, .12, .13)); round_(k, q + (0, .22, -2.6), q, .05, STEEL, GREY, .3, 8)
        k.beam(q + (0, 0, -.35), q + (0, .5, -.35), .05, .2, STEEL, GREY, .3)
    # buoyant deckhouse and the wheelhouse on it, all walls leaning inwards
    trunk, trunk_top = outline(2.12, Z(3.9), Z(13.9), 1.9, 1.45), outline(1.9, Z(4.75), Z(13.75), 1.7, 1.28); ty = 2.92; tb = 1.66
    house(k, trunk, tb, ty - tb, {2: [port(3.0, .8, .15), port(4.1, .8, .15), port(5.2, .8, .15)], 4: [port(3.0, .8, .15), port(4.1, .8, .15), port(5.2, .8, .15)]}, tint=high, wear=.16, key="tr", surface=GRP, top=trunk_top,
          ice={0: .85, 1: .6, 5: .72, 4: .22})
    if k.detail < 2:
        with k.at((0, y(13.9) + .28, Z(13.9) + .02 - .05), pitch=-6.8):
            lettering(k, "RESCUE", .46, lambda u, v: np.stack([u, v, 0 * u], -1), WHITE)
    slab(k, trunk_top, ty, .08, .03, grey, high, GRP); wb = outline(1.72, Z(6.5), Z(12.3), 1.1, .85); wt = outline(1.42, Z(7.55), Z(12.05), .95, .7); wy = ty + 2.02
    house(k, wb, ty, wy - ty, {0: [row(2, .72, .82, .88, .1)], 1: [row(1, 1.0, .82, .88, .16)], 5: [row(1, 1.0, .82, .88, .16)], 2: [row(3, 1.02, .76, .92, .5, .7)], 4: [row(3, 1.02, .76, .92, .7, .5)],
                               3: [row(1, .7, .6, 1.02, .35, 2.4), door(2.35, (.80, .82, .80), .72, 1.55)]}, tint=high, wear=.13, frame=frame, key="wh", lamp=0, surface=GRP, helm=True, top=wt, ice={0: .55, 1: .3, 5: .42, 4: .12})
    roof = offset(wt, .1); slab(k, roof, wy + .1, .12, 0, (.70, .72, .72), high, GRP); ry = wy + .1
    if k.detail < 2:
        for s in (-1, 1):                                               # reflecting tape along the house, louvres of the engine room
            with on_wall(k, *(((s * 2.12, tb, Z(5.8)), (s * 2.12, tb, Z(13.9))) if s < 0 else ((2.12, tb, Z(13.9)), (2.12, tb, Z(5.8)))), pitch=-9.9) as n:
                k.box((n / 2, 1.14, .008), (n - .5, .09, .012), GRP, (.86, .88, .87), .2, skip="-z")
                for i in range(6) if k.detail == 0 else ():
                    k.box((1.3 if s > 0 else n - 1.3, .45 + .085 * i, .025), (1.0, .03, .06), GRP, frame, .3, skip="-z")
    # hand rails: on the walls, round the deck, on the roofs
    k.pipe([(x * .985, ty + .74, z) for x, z in offset(wb, .02)[[3, 2, 1, 0, 5, 4]]], .02, ALU, GALV, .3, pick(k, 6, 3, 3), caps=False)
    for s in (-1, 1):
        run = lambda ms: [(s * edge(m, .13), y(m) + .02, Z(m)) for m in ms]
        k.rail(run((.75, 1.6, 2.8, 4.4, 6.4, 8.8, 11.2, 12.6)), 1.0, 1.3, bars=3, radius=.021)
        k.rail(run((15.4, 17.4, 19.6) if s > 0 else (12.6, 14.6, 17.2, 19.6)), .95, 1.1, bars=3, radius=.021)
        k.rail([(s * 1.78, ty, Z(m)) for m in (12.5, 13.6)], .9, 1.0, bars=2, radius=.02)
        for a, b in ((4.9, 8.4), (9.0, 13.2)):                          # storm rail along the house, on brackets
            if k.detail == 0:
                k.pipe([(s * 2.09, y(a) + .74, Z(a + .9)), (s * 2.09, y(a) + .74, Z(b))], .02, ALU, GALV, .3, 6)
                for f in np.linspace(.05, .95, 4):
                    m = a + .9 + (b - a - .9) * f; k.pipe([(s * 2.09, y(a) + .74, Z(m)), (s * 1.95, y(a) + .7, Z(m))], .013, ALU, GALV, .3, 4, caps=False)
    # non-skid deck panels with heating edges, bright lines at the working area
    if k.detail < 2:
        for s in (-1, 1):
            for a, b in ((4.6, 7.0), (7.1, 9.6), (9.7, 12.2), (15.0, 17.2), (17.3, 19.5)):
                w0, w1 = (2.2, 2.62) if a < 13 else (1.42, 2.55); w1 = min(w1, edge(a, .3), edge(b, .3)); c = (y(a) + y(b)) / 2 + .02
                k.beam((s * (w0 + w1) / 2, y(a) + .032, Z(a)), (s * (w0 + w1) / 2, y(b) + .032, Z(b)), w1 - w0, .014, GRP, (.19, .21, .22), .4)
            k.beam((s * 1.31, y(14.8) + .045, Z(14.7)), (s * 1.31, y(20.2) + .045, Z(20.2)), .1, .05, GRP, YELLOW, .4); k.beam((s * 1.24, y(14.7) + .22, Z(14.7)), (s * 1.24, y(20.2) + .2, Z(20.2)), .07, .36, GRP, high, .3)
    # recovery platform folded down to starboard: grating on arms, scramble net to the water, hoist above
    a0, a1 = Z(13.0), Z(15.0); hx, hy = edge(14.0) + .30, y(14.0) - .04; px = hx + .86; py = .62
    for z, m in ((a0, 13.0), (a1, 15.0)):                               # arms: from a foot on the deck over the collar, down the side against a pad
        x, u = edge(m) - .24, y(m); q = hx + .12
        bar(k, [(x, u, z), (x, u + .36, z), (x + .07, u + .43, z), (q - .07, u + .43, z), (q, u + .36, z), (q, py, z), (px, py, z)], .035, STEEL, YELLOW, .4, 8)
        if k.detail < 2:
            k.box((x, u + .035, z), (.2, .04, .2), STEEL, YELLOW, .4); g = on_plate(h, 1, z, .98, .0)[0]
            bar(k, [(q, .98, z), g], .028, STEEL, YELLOW, .4, 6); round_(k, g - (.02, 0, 0), g + (.06, 0, 0), .09, RUBBER, BLACK, .4, 10)
            round_(k, (q, u + .16, z - .06), (q, u + .16, z + .06), .06, STEEL, GALV, .4, 10)          # hinge
    for x in np.linspace(hx + .12, px, pick(k, 9, 3, 2)):
        k.beam((x, py, a0), (x, py, a1), .03 if k.detail == 0 else .09, .045, ALU, GALV, .4)
    if k.detail < 2:
        for z in np.linspace(a0, a1, pick(k, 7, 3))[1:-1]:
            k.beam((hx + .1, py - .01, z), (px, py - .01, z), .02, .035, ALU, GALV, .4)
        k.beam((px + .02, py, a0), (px + .02, py, a1), .05, .09, STEEL, high, .35)
        for i in range(pick(k, 9, 4)):                                  # net
            z = a0 + (a1 - a0) * i / pick(k, 8, 3); k.rope((px, py, z), (px + .03, -.9, z + .02 * (i % 3 - 1)), 0, .014, RUBBER, (.70, .46, .14), .5, 5, 5)
        for j in range(pick(k, 5, 2)):
            k.rope((px + .01, py - .3 - .3 * j, a0), (px + .01, py - .3 - .3 * j, a1), .04, .014, RUBBER, (.70, .46, .14), .5, 8, 5)
    davit(k, (1.62, ty, Z(13.45)), 90, 1.75, 2.5, high, .16); wire(k, (3.3, ty + 2.42, Z(13.45)), (3.3, ty + 1.2, Z(13.45)), .012)
    if k.detail < 2:
        k.box((3.3, ty + 1.12, Z(13.45)), (.1, .2, .08), STEEL, YELLOW, .3); wire(k, (3.3, ty + 1.05, Z(13.45)), (px - .1, py + .05, a0 + .1), .009); wire(k, (3.3, ty + 1.05, Z(13.45)), (px - .1, py + .05, a1 - .1), .009)
    # daughter boat on the ramp, on rollers, held by a winch and strops
    slope = np.degrees(np.arctan2(y(14.7) - .38, 5.63)); mid = Z(17.35); rib(k, (0, (y(14.7) + .38) / 2 + .13, mid), slope)
    if k.detail < 2:
        winch(k, (0, y(14.3), Z(14.35)), 0, .5, .16, frame)
        for f in (.2, .45, .7, .92):
            m = 14.7 + 5.6 * f; v = y(14.7) + (.38 - y(14.7)) * f ** 1.12; round_(k, (-1.0, v + .07, Z(m)), (1.0, v + .07, Z(m)), .06, RUBBER, (.14, .14, .15), .4, 10)
    # roof: upper steering position, searchlights, arch mast with radar, lights and aerials
    k.box((0, ry + .32, Z(8.75)), (1.1, .64, .5), GRP, high, .15, skip="-y")
    if k.detail < 2:
        with k.at((0, ry + .62, Z(8.58)), pitch=22):
            k.box((0, .22, 0), (1.14, .42, .025), "glass", (.17, .20, .22), 0); k.box((0, .44, 0), (1.18, .03, .04), ALU, GALV, .3)
        k.box((0, ry + .3, Z(9.55)), (.5, .6, .4), GRP, frame, .25, skip="-y")
    searchlight(k, (-1.02, ry, Z(8.15)), 8); searchlight(k, (1.02, ry, Z(8.15)), -14); searchlight(k, (0, ty, Z(5.9)), 0, .13)
    legs = [((s * 1.2, ry - .02, Z(11.5)), (s * .85, ry + 1.75, Z(11.75))) for s in (-1, 1)]
    for a, b in legs:
        k.beam(a, b, .14, .3, GRP, high, .15, up=(0, 0, 1))
    k.box((0, ry + 1.82, Z(11.75)), (2.5, .14, .5), GRP, high, .15); scanner(k, (0, ry + 1.88, Z(11.62)), 1.5, 24); dome(k, (.98, ry + 2.24, Z(11.78)), .26); dome(k, (-1.0, ry + 2.14, Z(11.78)), .17)
    m = np.array((0, ry + 1.88, Z(12.0))); bar(k, [m, m + (0, 1.9, .1)], .05, GRP, WHITE, .2, 8); bar(k, [m + (-.6, 1.25, .06), m + (.6, 1.25, .06)], .025, GRP, WHITE, .2, 6)
    nav_light(k, m + (0, 1.9, .1), "mast"); mast_light(k, m + (-.3, 1.26, .06)); mast_light(k, m + (.3, 1.26, .06))
    for x in (-.58, .58):
        whip(k, m + (x, 1.25, .06), 2.1, x * .1)
    for s in (-1, 1):
        nav_light(k, (s * 1.62, ry - .02, Z(9.3)), "starboard" if s > 0 else "port", size=.95); lamp(k, (s * 1.1, ry + 1.75, Z(12.1)), 180 - 25 * s); lamp(k, (s * .8, ry + 2.02, Z(11.5)), -20 * s)
        if k.detail == 0:                                               # amber working beacon and loudhailer
            k.lathe([(.08, 0), (.08, .05), (.07, .06), (.07, .19), (0, .22)], "glass", (.95, .50, .05), .35, 12, (s * .62, ry + 1.89, Z(11.9))); k.cylinder((s * .45, ry + .2, Z(8.1)), (s * .45, ry + .2, Z(7.8)), .03, GRP, WHITE, .2, 10, .1); k.box((s * .45, ry + .1, Z(8.05)), (.04, .2, .04), ALU, GALV, .3)
    nav_light(k, (0, ry + .02, Z(12.05)), "stern", 180, .9)
    k.rail([(x, ry, z) for x, z in offset(roof, -.08)[[5, 4]]], .5, 1.2, bars=1, radius=.018); k.rail([(x, ry, z) for x, z in offset(roof, -.08)[[2, 3]]], .5, 1.2, bars=1, radius=.018)
    # rafts, stretcher, first aid, life rings, lockers
    raft(k, (-1.1, ty, Z(12.95)), 90); first_aid(k, (-1.02, ty + .62, Z(12.27)), 0)
    for s in (-1, 1):
        first_aid(k, (s * 2.0, y(12.8) + .52, Z(12.9)), 90 * s); ring_buoy(k, (s * 1.62, ty + .5, Z(11.7)), 90 * s); bollards(k, (s * 2.2, y(18.7), Z(18.9)), 0, .5); bollards(k, (s * .95, y(1.9), Z(2.2)), s * 22, .5)
        k.box((s * 1.95, y(16.0) + .27, Z(15.9)), (.7, .5, 1.2), GRP, high if s < 0 else (.72, .74, .73), .25, skip="-y"); fender(k, (s * (edge(17.6) + .33), y(17.6) - .05, Z(17.4 + s)), .15, .58, (.80, .36, .10))
        wire(k, (s * (edge(17.6) + .33), y(17.6) - .06, Z(17.4 + s)), (s * edge(17.6, .1), y(17.6) + .2, Z(17.4 + s)), .01)
        if k.detail == 0:
            k.box((s * 1.95, y(16.0) + .53, Z(15.9)), (.76, .05, 1.26), GRP, high if s < 0 else WHITE, .25); coil(k, (s * 2.1, y(17.6) + .04, Z(17.5)), .26, 5, ((.2, .4, .42), (.62, .55, .38))[s > 0]); coil(k, (s * .4, y(3.1) + .03, Z(3.2)), .22, 5)
    if k.detail == 0:                                                   # basket stretcher lashed on the house, boathook, rescue slings
        o = np.array((.95, ty + .06, Z(12.9))); a = np.linspace(0, 2 * np.pi, 25)[:-1]; loop = lambda w, l, u: np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .5 * w, np.full(24, u), np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .5 * l], 1) + o * (0, 1, 1) + (.35, 0, 0)
        k.grid(np.stack([loop(.16, .62, 0), loop(.27, .80, .2)]), GRP, (.90, .44, .08), .25, close=True, both=True); k.poly(loop(.16, .62, .012)[::-1], GRP, (.80, .38, .08), .25); k.pipe(loop(.28, .81, .21), .018, ALU, GALV, .3, 5, closed=True)
        k.pipe([(-1.98, y(8) + .95, Z(7.4)), (-1.98, y(8) + .95, Z(10.2))], .017, ALU, (.8, .5, .12), .3, 6)
        k.rope((-1.71, ty + .72, Z(10.2)), (-1.71, ty + .72, Z(10.5)), .35, .035, RUBBER, (.92, .52, .10), .3, 9)
    # foredeck: anchor on the stem, windlass, hatch
    if k.detail < 2:
        winch(k, (0, y(1.7), Z(1.75)), 0, .4, .14, (.30, .33, .35)); k.box((0, y(3.1) + .1, Z(3.05)), (.72, .22, .72), GRP, high, .2, skip="-y"); k.box((0, y(.4) + .3, Z(.4)), (.2, .12, 1.1), STEEL, GALV, .4)
        with k.at((0, h.level(Z(.1), h.top) - .55, Z(-.02)), 180):
            anchor(k, .42, (.42, .43, .42))
    # frozen spray, heaviest at the bow and to starboard; the heated decks stay clear
    hull_ice(k, h, Z(.02), Z(10.5), .62, .075, "bow", .9, (1,), inside=.12, cap=(.03, .04), icicles=.32, under=high, lid=frame); hull_ice(k, h, Z(.02), Z(7.5), .45, .06, "bowp", .72, (-1,), inside=.12, cap=(.03, .04), icicles=.26, under=high, lid=frame)
    frosted_rail(k, [(edge(m, .13), y(m) + .02, Z(m)) for m in (.75, 1.6, 2.8, 4.4, 6.4, 8.8)], 1.0, "rs", .042, (1.0, .667, .333), .2, .85); frosted_rail(k, [(-edge(m, .13), y(m) + .02, Z(m)) for m in (.75, 1.6, 2.8, 4.4, 6.0)], 1.0, "rp", .036, (1.0, .667), .16, .72)
    eaves_ice(k, offset(trunk_top, .03), ty - .07, (5, 0, 1), .22, "tr", .8); eaves_ice(k, roof, ry - .11, (5, 0, 1, 4), .2, "rf", .6)
    for x, u, m, a, b, c in ((0, y(1.7), 1.7, .9, .26, .8), (.55, y(2.5), 2.5, .8, .16, .8), (-.6, y(2.7), 2.8, .7, .12, .7), (0, y(3.7), 3.7, 1.5, .22, .5), (.2, ty, 5.2, 1.5, .14, .5), (0, ty, 5.95, .5, .16, .4)):
        lump(k, (x, u, Z(m)), (a, b, c), ("ice", x, m))
    for x, u, m, a, b in ((.7, ry, 10.3, 1.0, 1.9), (-.7, ry, 11.0, 1.2, 1.4), (-1.45, ty, 5.9, .7, 1.2)):
        drift(k, (x, u, Z(m)), (a, .09, b), ("sn", x, m))


PARTS = (Part("fishing_boat", "Coastal fishing boat, 12 m", "water", fishing_boat, .5), Part("trawler", "Stern trawler, 42 m", "water", trawler, .5),
         Part("supply_ship", "Offshore supply ship, 70 m", "water", supply_ship, .5), Part("icebreaker", "Polar icebreaker, 104 m", "water",
                 icebreaker, .5), Part("rescue_boat", "Arctic rescue boat, 20 m", "water", rescue_boat, .35))
