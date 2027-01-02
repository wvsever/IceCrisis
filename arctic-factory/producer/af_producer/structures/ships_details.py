"""What a working ship picks up: frozen spray, rust runs, marks and lettering on the plating, lights, gear on the walls, propellers.

`side` is +1 for starboard and -1 for port. Places on a hull are given as z along the ship and y above the sea, and follow the plating.
"""
import numpy as np
from ..mesh import unit
from .ships_hull import (ALU, BLACK, DARK, GALV, GREY, PANE, RUBBER, RUST, STEEL, WHITE, YELLOW, loft_normals, pick, quads, sheet, smooth, spar)

FROST, MILK = (.86, .92, .96), .82                               # frozen spray is full of air: white rather than clear
RED, GREEN, LAMP = (.95, .05, .04), (.03, .80, .28), (.95, .93, .85)


# ---- frozen spray ----------------------------------------------------------------------------------------------------
def noise(k, key, u, v):
    """Smooth noise from 0 to 1 over a plane, one cell per unit; two octaves."""
    out = 0
    for f, a in ((1.0, .68), (2.3, .32)):
        x, y = np.broadcast_arrays(np.asarray(u, np.float64) * f, np.asarray(v, np.float64) * f); i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        i0, j0 = i.min(), j.min(); t = np.array([[k.rand((key, f, a_, b_)) for b_ in range(j0, j.max() + 2)] for a_ in range(i0, i.max() + 2)])
        p, q = smooth(0, 1, x - i), smooth(0, 1, y - j); i, j = i - i0, j - j0
        out = out + a * ((t[i, j] * (1 - p) + t[i + 1, j] * p) * (1 - q) + (t[i, j + 1] * (1 - p) + t[i + 1, j + 1] * p) * q)
    return np.clip((out - .5) * 1.5 + .5, 0, 1)


def spray_optics(depth, under=WHITE):
    """Encode thin glaze through thick, air-rich frozen spray for the shared ice material.

    depth is the signed coating thickness in metres, not normalized coverage.
    The existing ice material interprets wear as the milky-ice fraction cue.
    Near the edge retain the substrate tint and low wear; thick spray is
    frosted and milky. This is a bounded visual approximation, not an
    optical or icing simulation.
    """
    depth = np.maximum(np.asarray(depth, np.float64), 0)
    frost = smooth(.002, .045, depth)
    milk = smooth(.003, .055, depth)
    tint = np.asarray(under) * (1 - frost[..., None]) + np.asarray(FROST) * frost[..., None]
    return tint, .035 + (MILK - .035) * milk


def crust(k, base, n, cover, thick, uv, key, grain=(.5, .8), under=WHITE, surface="ice", e=None):
    """Ice frozen onto a surface given as a grid of points and normals. `cover` runs from 0 (bare) to 1 (thick all over); the
    ice dips under the surface where there is none, so its edge is as ragged as the noise. `uv` in metres, `thick` may vary by point.
    Only its thin rim shows the paint `under` it; the rest is milky. `e` gives the share of the thickness directly instead of `cover`."""
    base, n, uv = np.asarray(base, np.float64), np.asarray(n, np.float64), np.asarray(uv, np.float64)
    fine = noise(k, (key, "f"), uv[..., 0] / .27, uv[..., 1] / .36) if k.detail == 0 else .5
    if e is None:
        cover = np.asarray(cover); e = np.where(cover > .05, cover * 1.35 - noise(k, key, uv[..., 0] / grain[0], uv[..., 1] / grain[1]) + (fine - .5) * .3, -1)
    depth = thick * np.where(e > 0, np.clip(e, 0, 1.2) ** .8 * (.8 + .4 * np.asarray(fine)), np.clip(e * 3, -.4, 0))
    p = base + n * depth[..., None]
    if surface == "ice":
        tint, wear = spray_optics(depth, under)
    else:
        # Snow drifts retain their existing optical recipe.
        w = (.55 + .45 * smooth(.0, .14, e))[..., None]
        tint = np.asarray(under) * (1 - w) + np.asarray(FROST) * w
        wear = MILK + .13 * w[..., 0]
    on = e > 0; keep = on[:-1, :-1] | on[1:, :-1] | on[:-1, 1:] | on[1:, 1:]
    if keep.any():
        sheet(k, p, loft_normals(p, n), uv, surface, tint, wear, keep)


def hull_ice(k, h, z0, z1, drop, thick, key, strength=1.0, side=(1, -1), line=None, inside=.35, cap=(.06, .08), fade=.35, icicles=.4, under=WHITE, lid=WHITE):
    """Spray frozen over the plate edge: across the cap rail, a little way inside, and down the outside in tongues of uneven length
    that run out to nothing, with icicles from their tips. Fades out towards z1. under and lid: the paint of the shell and of the cap rail."""
    if k.detail == 2:
        return
    line = line or h.top; a, b = (float(h.s_of(z, h.level(z, line))) for z in (z0, z1)); size = pick(k, max(.10, abs(z1 - z0) / 170), float(np.clip(abs(z1 - z0) / 30, .25, .6)))
    s = np.linspace(a, b, max(6, int(abs(z1 - z0) / size))); yt = line(s); m = pick(k, 8, 3); o, up = cap; t = np.linspace(0, 1, len(s))
    out_n = h.normal(s, yt); flat = unit(out_n * (1, 0, 1)).astype(np.float64); inn = h.inner(s, yt); edge = h.point(s, yt) + flat * o
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(edge, axis=0), axis=1))]); g = max(1.0, drop / .5) ** .6
    heavy = noise(k, (key, "heavy"), along / 2.3, 0 * along); broken = noise(k, (key, "broken"), along / .9, 0 * along)      # great lumps, thin glaze and bare gaps in turn
    tongue = noise(k, (key, "tongue"), along / (.5 * g), 0 * along); ripple = noise(k, (key, "ripple"), along / (.21 * g), 0 * along)
    ends = strength * (1 - smooth(1 - fade, 1, t)) * (1 - .35 * t); lip = np.clip(ends * 1.5 * (.35 + .8 * smooth(.12, .5, .6 * heavy + .4 * broken)) - .28 - .3 * broken, -.4, 1)
    fall = drop * np.clip(ends, 0, 1) * smooth(0, .35, lip) * (.10 + .55 * heavy ** 1.4 + .75 * tongue ** 1.8 * (.35 + heavy) + .16 * ripple) + .012   # how far it has run down
    nose = np.sqrt(smooth(-.03, .45 * g, along)); fall = fall * nose; body = thick * (.3 + 1.5 * heavy ** 1.5) * nose + pick(k, 0, .02)      # rounded off at the stem
    rows, norm, e, down = [], [], [], []
    for v in np.linspace(1, 0, m) ** 1.25:
        q = np.minimum(fall * v, yt - .3); rows.append(h.point(s, yt - q) + h.normal(s, yt - q) * .004 + flat * (o * .85 * (1 - v) ** 2.5))
        norm.append(h.normal(s, yt - q)); e.append(np.where(lip > 0, lip * (1 - v ** 2.2), lip)); down.append(-q)
    for p, q, c, x in ((edge, flat, 1.0, .0), (edge + (0, up, 0), flat + (0, 1, 0), 1.0, .08), (inn - flat * o + (0, up, 0), (0, 1, 0) - flat, .9, .2),
                       (inn - flat * o, -flat, .7, .28), (h.inner(s, yt - inside * .5), -flat, .75 * tongue - .1, .28 + inside * .5), (h.inner(s, yt - inside), -flat, .5 * tongue - .45, .28 + inside)):
        rows.append(p); norm.append(unit(np.broadcast_to(q, p.shape)).astype(np.float64)); e.append(np.where(lip > 0, lip * c, lip)); down.append(0 * s + x)
    base, n = np.stack(rows), np.stack(norm); uv = np.stack(np.broadcast_arrays(along[None], np.stack(down)), -1)
    e = np.stack(e); e = np.where(lip > 0, e - .5 * noise(k, (key, "rim"), uv[..., 0] / .3, uv[..., 1] / .16) * (1 - smooth(.05, .45, lip)), e)      # ragged where it thins out
    paint = np.where((np.arange(len(base)) < m)[:, None, None], under, lid)
    for sg in side:
        with k.mirror() if sg < 0 else k.at():
            crust(k, base, n, None, body, uv, (key, sg), under=paint, e=e)
            if icicles and k.detail == 0:                           # from the tips of the tongues, or from the lip where nothing ran down
                q = np.where((fall > .05)[:, None], base[1] + n[1] * (body * .25)[:, None], edge - (0, .01, 0))
                for i in range(0, len(s) - 3, 3):
                    if lip[i:i + 4].min() > .06:
                        k.icicles(q[i], q[i + 3], icicles * (1 - .8 * t[i]), (key, sg, i), .09, min(.95, 1.5 * strength * float(heavy[i + 1])) * (1 - .6 * t[i]), FROST, .55)


def foot_ice(k, base, top, y, height, ice, holes, key, under=WHITE):
    """Spray frozen in one sheet round the foot of a deckhouse: a rounded, lumpy bank on the deck that wraps the corners and runs out upwards.
    ice: {edge: strength}; holes: {edge: [(u0, v0, u1, v1)]}, windows and doors that stay clear."""
    count = len(base); on = [ice.get(i, 0) > 0 for i in range(count)]
    if k.detail == 2 or not any(on):
        return
    first = next((i for i in range(count) if on[i] and not on[i - 1]), 0); run = []
    for i in range(count):
        if not on[(first + i) % count]:
            break
        run.append((first + i) % count)
    size = [float(np.linalg.norm(base[(i + 1) % count] - base[i])) for i in run]; total = sum(size); c = pick(k, float(np.clip(total / 110, .07, .17)), .7)
    lo, hi, n, far, clear, power, start = [], [], [], [], [], [], 0.0; tall = min(height, 1.6); nv = max(4, int(tall / min(c, .11 if k.detail == 0 else 9)) + 1)
    v = np.concatenate([[-.07], np.linspace(0, 1, nv) ** 1.15 * tall]); knots, level = [], []
    for j, i in enumerate(run):
        a, b, d, f = base[i], base[(i + 1) % count], top[i], top[(i + 1) % count]; m = max(2, int(size[j] / c)); t = np.linspace(0, 1, m + 1)[0 if j == 0 else 1:, None]
        g = (b - a) / size[j]; lo.append(a + (b - a) * t); hi.append(d + (f - d) * t); n.append(np.broadcast_to((-g[1], g[0]), (len(t), 2))); u = t[:, 0] * size[j]; far.append(start + u)
        keep = np.full((len(v), len(u)), 9.0)
        for q in holes.get(i, ()):
            keep = np.minimum(keep, np.hypot(np.maximum(np.maximum(q[0] - u, u - q[2]), 0)[None], np.maximum(np.maximum(q[1] - v, v - q[3]), 0)[:, None]))
        clear.append(keep); knots.append(start + size[j] / 2); level.append(ice[i]); start += size[j]
    lo, hi, n, far, clear = np.concatenate(lo), np.concatenate(hi), np.concatenate(n), np.concatenate(far), np.concatenate(clear, 1)
    raw = n.copy(); w = np.exp(-((far[:, None] - far[None]) / .16) ** 2); n = w @ n / w.sum(1)[:, None]; n = n / np.maximum(np.linalg.norm(n, axis=1), .2)[:, None]
    n = n / np.clip((n * raw).sum(1), .7, 1)[:, None]                 # keeps clear of the walls beside a corner
    power = np.interp(far, knots, level); taper = np.ones(len(far)); r = min(.9, total / 5)
    if not all(on):
        taper = smooth(0, r, far) * smooth(0, r, total - far)
    x = 0 * far; big, mid, small = noise(k, (key, "a"), far / 1.3, x), noise(k, (key, "b"), far / .45, x), noise(k, (key, "c"), far / .19, x)
    reach = np.minimum(tall, .16 + .95 * power) * (.30 + .75 * big + .35 * mid * big + .14 * small) * taper + .02     # height of the bank
    up = np.maximum(v, 0)[:, None] / reach[None]; lumps = noise(k, (key, "l"), np.broadcast_to(far, up.shape) / .42, np.broadcast_to(v[:, None], up.shape) / .33)
    e = np.where(up < 1, np.sqrt(np.clip(1 - up ** 1.7, 0, 1)) * (.55 + .6 * lumps), np.clip(1 - up, -.4, 0)); warm = smooth(.02, .2, clear)
    e = np.where(warm < .3, -.2, e * warm)
    thick = (.05 + .17 * np.clip(power, 0, .8) * (.45 + .9 * big)) * taper * (1 + .55 * np.clip(1 - up, 0, 1) ** 2)
    f = v[:, None, None] / height; p = lo[None] * (1 - f) + hi[None] * f; grid = np.stack([p[..., 0], np.broadcast_to(y + v[:, None], up.shape), p[..., 1]], -1)
    nn = np.broadcast_to(np.stack([n[:, 0], 0 * far, n[:, 1]], -1), grid.shape).copy(); nn[..., 1] = .35 * np.clip(up, 0, 1)
    crust(k, grid, nn, None, thick, np.stack(np.broadcast_arrays(far[None], -v[:, None]), -1), key, under=under, e=e)


def glaze(k, points, r, key, bar=.024, drops=.22, cover=.8, spacing=.16, whole=False):
    """Lumpy ice round a rail, wire or pipe, thicker below, with icicles; `whole` leaves no gaps but thins towards the ends.
    Nothing on the coarsest level."""
    if k.detail == 2:
        return
    p = np.array(points, np.float64); far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    m = max(3, int(far[-1] / pick(k, .14, .8)) + 1); s = np.linspace(0, far[-1], m); q = np.stack([np.interp(s, far, p[:, i]) for i in range(3)], 1)
    f = np.clip(noise(k, key, s / .5, 0 * s) * (.4 + cover) + .25 * (noise(k, (key, 2), s / .17, 0 * s) - .5), 0, 1)
    rad = bar + r * (.3 + .7 * f) * smooth(0, 1.5, np.minimum(s, far[-1] - s)) if whole else np.where(f > 1 - cover, bar + r * f, bar * .5); rad[[0, -1]] = bar * .5
    spar(k, q - np.outer(rad * .45, (0, 1, 0)), rad, "ice", FROST, MILK, pick(k, 7, 4), False)
    if k.detail == 0 and drops:
        for i in range(0, m - 7, 7):
            k.icicles(q[i] - (0, r * .6, 0), q[i + 7] - (0, r * .6, 0), drops, (key, i), spacing, cover * .9, FROST, .5)


def frosted_rail(k, points, height, key, r=.045, bars=(1.0, .66), drops=.2, cover=.8, whole=False):
    """Ice on a hand rail that was drawn along `points` at deck level."""
    for f in bars if k.detail == 0 else bars[:1]:
        glaze(k, [np.add(p, (0, height * f, 0)) for p in points], r, (key, f), drops=drops * (1 if f == bars[0] else .6), cover=cover, whole=whole)


def lump(k, p, size, key, wear=MILK, surface="ice", tint=FROST):
    """Heap of ice frozen to a deck or round the foot of a fitting, or of netting; size is (x, height, z)."""
    if k.detail == 2:
        return
    n, m = pick(k, (18, 6), (7, 3)); a = np.linspace(0, 2 * np.pi, n + 1); a[-1] = 0; e = np.linspace(0, np.pi / 2, m)
    w = .72 + .5 * noise(k, key, (np.cos(a) + 1) * 1.6 + e[:, None], (np.sin(a) + 1) * 1.6)
    g = np.stack([np.cos(e)[:, None] * np.cos(a) * w * size[0] / 2, np.sin(e)[:, None] * w * size[1] - .03, -np.cos(e)[:, None] * np.sin(a) * w * size[2] / 2], -1)
    g[-1] = g[-1].mean(0); g = g + _v3(p)
    sheet(k, g, loft_normals(g, g - _v3(p) + (0, .01, 0)), np.stack(np.broadcast_arrays(a, e[:, None]), -1), surface, tint, wear)


def drift(k, p, size, key):
    """Patch of trodden and blown snow left on a deck; size is (x, height, z). Broken towards its edge."""
    if k.detail == 2:
        return
    c = pick(k, max(.09, (size[0] * size[2]) ** .5 / 24), .9); x, z = (np.linspace(-.5, .5, max(4, int(q / c) + 1)) for q in (size[0], size[2]))
    gx, gz = np.meshgrid(x, z); far = np.hypot(gx, gz) * 2; uv = np.stack([gx * size[0], gz * size[2]], -1); p = _v3(p)
    base = np.stack([p[0] + uv[..., 0], np.full(gx.shape, p[1]), p[2] + uv[..., 1]], -1); g = max(.35, min(size[0], size[2]) * .3)
    crust(k, base, np.broadcast_to((0, 1.0, 0), base.shape), np.clip(1.15 - far ** 2 * 1.15, 0, .85), size[1], uv, (key, "drift"), (g, g * 1.5), (.93, .95, .98), "snow")


def _v3(p):
    return np.asarray(p, np.float64)


def eaves_ice(k, plan, y, edges, length, key, cover=.7):
    """Icicles and a frozen lip under the edges of a deck plate or roof."""
    p = np.array(plan, np.float64); n = len(p)
    for i in edges:
        a, b = p[i], p[(i + 1) % n]; a, b = np.array((a[0], y, a[1])), np.array((b[0], y, b[1]))
        glaze(k, [a, b], .05, (key, i), .012, 0, cover)
        k.icicles(a, b, length, (key, "i", i), .10, cover, FROST, .5)


def chafe(k, h, side, z0, z1, y0, y1, tint, strength, key, surface="painted-boards"):
    """Paint worn off the planking where gear is hauled over it: strongest in the middle, each plank in its own measure."""
    if k.detail:
        return
    z, y = np.meshgrid(np.linspace(z0, z1, 15), np.linspace(y0, y1, max(3, int((y1 - y0) / .06)))); u = np.linspace(-1, 1, 15)[None]; p, n = on_plate(h, side, z, y, .004)
    wear = .2 + strength * np.clip(1 - u ** 2, 0, 1) * (.35 + .9 * noise(k, key, z / .35, np.floor(y / .143))); sheet(k, p, n, np.stack([z * side, -y], -1), surface, tint, wear)


# ---- on the plating ----------------------------------------------------------------------------------------------------
def on_plate(h, side, z, y, out=0.0):
    """Points and outward normals on the shell of either side."""
    z, y = np.broadcast_arrays(np.asarray(z, np.float64), np.asarray(y, np.float64)); s = h.s_of(z, y); n = h.normal(s, y)
    p = h.point(s, y) + n * out; return p * (side, 1, 1), n * (side, 1, 1)


def patch(k, h, side, z0, z1, y0, y1, out, tint, wear=.3, surface=STEEL):
    """Doubler plate or panel that follows the shell, with its edge."""
    nz, ny = pick(k, (max(2, int(abs(z1 - z0) / .5)), max(2, int(abs(y1 - y0) / .5))), (3, 2), (1, 1)); y = np.linspace(y0, y1, ny + 1)[:, None]
    z = np.linspace(z0, z1, nz + 1)[None]
    p, n = on_plate(h, side, z, y, out); q, _ = on_plate(h, side, z, y, -.01); uv = np.stack(np.broadcast_arrays(z * side, -y), -1)
    sheet(k, p, n, uv, surface, tint, wear)
    if k.detail == 0:
        for a, b, o in ((p[0], q[0], (0, -1, 0)), (p[-1], q[-1], (0, 1, 0)), (p[:, 0], q[:, 0], (0, 0, -1)), (p[:, -1], q[:, -1], (0, 0, 1))):
            g = np.stack([a, b]); sheet(k, g, np.broadcast_to(np.array(o, np.float64), g.shape), g[..., [2, 1]], surface, tint, wear + .2)


def corrosion_runoff(k, key, length, width, strength):
    """Gravity-oriented rust wash with a narrow, darker core and diffuse fringe.

    The normalized longitudinal and transverse profiles meet unmarked paint at
    the sides and downstream tip. Keyed, slowly varying width and centreline
    keep the wash irregular without sharp zigzags. Width is the full maximum
    footprint in metres; the returned offsets remain inside that footprint.
    """
    if not np.isfinite((length, width, strength)).all() or length <= 0 or width <= 0:
        raise ValueError("invalid corrosion runoff dimensions")
    f = np.linspace(0, 1, 9)
    u = np.array((-1, -.65, -.32, 0, .32, .65, 1))
    knots = np.linspace(0, 1, 4)
    drift = np.interp(f, knots, [k.rand((key, "drift", i), -.10, .10) for i in range(4)]) * f
    breadth = np.interp(f, knots, [k.rand((key, "breadth", i), .78, 1.0) for i in range(4)])
    half = .44 * breadth * (1 - .58 * f)
    x = width * (drift[:, None] + half[:, None] * u)
    taper = (1 - smooth(.06, 1, f)) * (1 - .36 * f)
    wash = np.outer(taper * np.clip(strength, 0, 1), (0, .18, .38, .48, .38, .18, 0))
    core = np.outer(taper ** 1.5 * np.clip(strength, 0, 1), (0, 0, .28, .76, .28, 0, 0))
    return f * length, x, wash, core


def runoff_colours(paint, rust, wash, core):
    """Tint runoff from oxidized, diffuse deposits to a concentrated dark core."""
    paint, rust = np.asarray(paint, np.float64), np.asarray(rust, np.float64)
    fringe = np.clip(rust * (1.20, 1.10, .98), 0, 1)
    dark = rust * (.74, .69, .65)
    colour = paint * (1 - wash[..., None]) + fringe * wash[..., None]
    colour = colour * (1 - core[..., None]) + dark * core[..., None]
    return np.clip(colour, 0, 1), np.clip(wash + core * (1 - wash), 0, 1)


def streak(k, h, side, z, y, length, width, strength, base, key="", tint=None):
    """Rust runoff on curved shell plating, fading before reaching the water."""
    if k.detail:
        return
    z = float(z); key = (key, side, round(z, 2)); tint = h.rusty if tint is None else tint
    # Shorten the actual runoff instead of truncating an opaque stripe at
    # the waterline. The final row now always fades to unmarked paint.
    length = min(length * h.runs, y - .251)
    width = width * h.runs * 1.9
    if length <= .03 or width <= 0:
        return
    down, offset, wash, core = corrosion_runoff(k, key, length, width, strength)
    yy, zz = y - down[:, None], z + offset
    p, n = on_plate(h, side, zz, yy, h.lift)
    tone = h.shade(k, h.s_of(zz, yy), yy)[..., None]
    paint = np.clip(np.asarray(base) * tone, 0, 1)
    colour, amount = runoff_colours(paint, tint, wash, core)
    sheet(k, p, n, np.stack(np.broadcast_arrays(zz * side, -yy), -1), STEEL, colour, .1 + .6 * amount)


def scuppers(k, h, items, base, key="sc", r=.05):
    """Short drain pipes through the shell, each with the rust and dirt that ran from it. items: (z, y)."""
    if k.detail:
        return
    for side in (1, -1):
        for i, (z, y) in enumerate(items):
            c, out = on_plate(h, side, z, y)
            k.lathe([(r * 1.5, 0), (r * 1.4, .012), (r, .02), (r, .055), (r * .75, .055), (r * .7, .01), (0, .01)], STEEL, np.multiply(base, .85), .6, 10, c, out)
            streak(k, h, side, z + k.rand((key, side, i), -.03, .03), y - r * .8, k.rand((key, "l", side, i), .7, 2.4) * min(1, y / 3.5), k.rand((key, "b", side, i), .12, .3),
                   k.rand((key, "s", side, i), .35, .9), base, (key, side, i))


def stain(k, a, length, width, strength, base, key="", out=(0, 0, 1), tint=RUST):
    """Gravity-driven rust wash on a flat wall, in the frame of on_wall."""
    if k.detail or length <= .03 or width <= 0:
        return
    down, offset, wash, core = corrosion_runoff(k, (key, tuple(np.round(a, 3))), length, width, strength)
    x = a[0] + offset
    yy = np.broadcast_to(a[1] - down[:, None], x.shape)
    p = np.stack((x, yy, np.full_like(x, a[2] + .004)), -1)
    colour, amount = runoff_colours(base, tint, wash, core)
    sheet(k, p, np.broadcast_to(np.array(out, np.float64), p.shape), p[..., :2] * (1, -1), STEEL, colour, .09 + .55 * amount)


def anchor_wash(k, h, z, y, size, base):
    """Doubler plate behind the anchor, scraped bare, with rust below the hawse pipe."""
    for side in (1, -1):
        patch(k, h, side, z - size * 1.1, z + size * 1.1, y - size * 1.25, y + size * .95, .014, np.multiply(base, .92), .36)
        for i in range(5):
            streak(k, h, side, z + size * (-.7 + .35 * i), y - size * (1.1 + .15 * (i % 2)), size * k.rand(("aw", side, i), .9, 3.4), size * k.rand(("ab", side, i), .14, .5),
                   k.rand(("as", side, i), .3, .8), base, ("a", i))
        streak(k, h, side, z, y - size, size * 2.6, size * 1.3, .4, base, "wash")


# strokes of each character on a field 4 wide and 6 high
GLYPHS = {"0": "0141 4145 4536 3616 1605 0501 0110 1030 3041", "1": "2026 2614 1030", "2": "0516 1636 3645 4544 4400 0040", "3": "0646 4623 2333 3342 4241 4130 3010 1001",
          "4": "3036 3602 0242", "5": "4606 0603 0333 3342 4241 4130 3000", "6": "4636 3615 1503 0301 0110 1030 3041 4142 4233 3303", "7": "0646 4610",
          "8": "1030 3041 4142 4233 3313 1302 0201 0110 3344 4445 4536 3616 1605 0504 0413", "9": "0010 1031 3143 4345 4536 3616 1605 0504 0413 1343",
          "A": "0004 0426 2644 4440 0343", "B": "0006 0636 3645 4544 4433 3303 3342 4241 4130 3000", "C": "4536 3616 1605 0501 0110 1030 3041", "D": "0006 0626 2644 4442 4220 2000",
          "E": "4000 0006 0646 0333", "F": "0006 0646 0333", "G": "4536 3616 1605 0501 0110 1030 3041 4143 4323", "H": "0006 4046 0343", "I": "2026", "K": "0006 0246 1340",
          "L": "0600 0040", "M": "0006 0623 2346 4640", "N": "0006 0640 4046", "O": "0141 4145 4536 3616 1605 0501 0110 1030 3041", "P": "0006 0636 3645 4544 4433 3303",
          "Q": "4145 4536 3616 1605 0501 0110 1030 3041 2240", "R": "0006 0636 3645 4544 4433 3303 2340", "S": "4536 3616 1605 0504 0413 1333 3342 4241 4130 3010 1001",
          "T": "2026 0646", "U": "0601 0110 1030 3041 4146", "V": "0620 2046", "X": "0046 0640", "Y": "0623 2346 2320", "-": "0343"}
GLYPHS["0"] = GLYPHS["O"] = "0501 0110 1030 3041 4145 4536 3616 1605"


def lettering(k, text, size, place, tint, wear=.3, weight=.13, surface=STEEL):
    """Painted block letters. place(u, v) turns metres right of the centre and above the foot line into points on the surface."""
    step = size * .92; x0 = -(len(text) * step - step * .28) / 2; faces = []
    for i, c in enumerate(text):
        for stroke in GLYPHS.get(c, "").split():
            a, b = (np.array((int(stroke[j]) / 4 * .64, int(stroke[j + 1]) / 6)) * size + (x0 + i * step, 0) for j in (0, 2))
            d = b - a; length = np.linalg.norm(d); d /= length; w = np.array((-d[1], d[0])) * size * weight / 2; a, b = a - d * size * weight * .42, b + d * size * weight * .42
            m = max(1, int(np.ceil(length / .35))) if k.detail == 0 else 1; t = np.linspace(0, 1, m + 1)[:, None]; mid = a + (b - a) * t
            lo, up = mid - w, mid + w; faces += [(lo[j], lo[j + 1], up[j + 1], up[j]) for j in range(m)]
    q = np.array(faces); quads(k, place(q[..., 0], q[..., 1]), surface, tint, wear)


def hull_text(k, h, text, size, z, y, tint, wear=.32, out=.009, sides=(1, -1), weight=.13):
    """The same lettering on both bows, readable from outside on each."""
    if k.detail == 2:
        return
    for side in sides:
        _, n = on_plate(h, side, z, y); run = float(np.hypot(n[0], 1e-6) / np.hypot(n[0], n[2]))
        lettering(k, text, size, lambda u, v: on_plate(h, side, z - side * u * run, y + v, max(out, h.lift * 1.3) * pick(k, 1, 2.5))[0], tint, wear, weight)


def draught_marks(k, h, places, depth, tint=WHITE, top=3.0, size=.2):
    """Draught figures up the shell: even decimetres above the keel, a tick for each. places: z; depth: keel below the sea."""
    if k.detail:
        return
    for z in places:
        for i in range(int(np.ceil((depth + .35) * 5)), int((depth + top) * 5)):
            whole = i % 5 == 0; y = i / 5 - depth; text = f"{i // 5}M" if whole else str(i % 5 * 2)
            hull_text(k, h, text, size * .72, z, y, tint, .35, .006, weight=.17)


def load_line(k, h, z, y, tint=WHITE, r=.17):
    """Ring with a line through it amidships, and the ladder of seasonal marks forward of it."""
    if k.detail:
        return
    a = np.linspace(0, 2 * np.pi, 21)
    for side in (1, -1):
        at = lambda u, v: on_plate(h, side, z - side * np.asarray(u), y + np.asarray(v), h.lift * 1.3)[0]
        i, o = (np.stack([np.cos(a) * q, np.sin(a) * q], -1) for q in (r - .035, r)); g = np.stack([i[:-1], o[:-1], o[1:], i[1:]], 1)
        flat = lambda u0, u1, v0, v1: [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]; f = side * .6; b = [flat(-r * 1.5, r * 1.5, -.02, .02), flat(f - .015, f + .015, -.32, .22)]
        b += [flat(*sorted((f, f + side * .24)), v - .014, v + .014) for v in (-.32, -.2, -.08, .02, .12, .22)]
        for s in (np.array(b), g):
            quads(k, at(s[..., 0], s[..., 1]), STEEL, tint, .3)


# ---- under water -------------------------------------------------------------------------------------------------------
def propeller(k, p, r, blades=4, tint=(.60, .47, .22), hand=1, nozzle=False):
    """Skewed bronze blades on a hub, turning about Z, the shaft leading forward; `nozzle` puts a ring round it."""
    with k.at(p):
        k.lathe([(r * .15, -.5 * r), (r * .2, -.2 * r), (r * .2, .2 * r), (r * .12, .42 * r), (0, .5 * r)], STEEL, tint, .3, pick(k, 14, 6, 4), axis=(0, 0, 1))
        f = np.linspace(.15, 1, pick(k, 7, 3, 2)); c = np.linspace(-1, 1, pick(k, 5, 3, 2))
        for i in range(blades if k.detail < 2 else 2):
            chord = r * .36 * np.sin(np.clip(f * 1.12, 0, 1) * np.pi * .86 + .3) + .03 * r; pitch = np.arctan2(.62, f * 2.2); skew = .35 * f ** 2
            a = i * 2 * np.pi / blades + skew[:, None] + np.outer(chord * np.cos(pitch) / (f * r), c); rad = (f * r)[:, None]
            k.grid(np.stack([rad * np.cos(a) * hand, rad * np.sin(a), np.outer(chord * np.sin(pitch), c)], -1), STEEL, tint, .3, 80, both=True)
        if nozzle:
            prof = [(1.08, -.42), (1.22, -.36), (1.17, .42), (1.09, .42), (1.05, 0), (1.08, -.42)]
            k.lathe([(a * r, b * r) for a, b in prof], STEEL, (.30, .11, .09), .4, pick(k, 26, 10, 6), axis=(0, 0, 1))


def rudder(k, p, height, chord, tint, thick=.16):
    """Balanced rudder hanging from p, its stock at 30% of the chord."""
    x = np.array([0, .04, .15, .35, .7, 1.0]); t = np.array([0, .45, .85, 1, .6, .05]) * chord * thick
    foil = np.concatenate([np.stack([t / 2, x * chord], 1), np.stack([-t[::-1] / 2, x[::-1] * chord], 1)[1:-1]])
    rows = [np.stack([foil[:, 0], np.full(len(foil), y), (foil[:, 1] - .3 * chord) * w], 1) + _v3(p) for y, w in ((-height, .86), (0, 1.0))]
    k.grid(np.stack(rows)[:, ::-1], STEEL, tint, .4, 40, close=True); k.poly(rows[1][::-1], STEEL, tint, .4); k.poly(rows[0], STEEL, tint, .4)
    k.cylinder(_v3(p), np.add(p, (0, height * .4, 0)), chord * .09, STEEL, tint, .4, pick(k, 10, 5, 3))


def bilge_keels(k, h, z0, z1, y, depth, tint):
    """Long fins on the turn of the bilge."""
    z = np.linspace(z0, z1, pick(k, 16, 6, 3))
    for side in (1, -1):
        p, n = on_plate(h, side, z, y); q = p + n * depth * np.minimum(1, np.minimum(z - z0, z1 - z)[:, None] / 1.2 + .1); k.grid(np.stack([p - n * .02, q]), STEEL, tint, .4, both=True)


# ---- lights, windows and gear on walls ---------------------------------------------------------------------------------
def nav_light(k, p, kind, yaw=0, size=1.0):
    """Navigation light facing local -Z: "port", "starboard", "mast", "stern" or "round". Sidelights stand in a black screen."""
    if k.detail == 2:
        return
    tint = {"port": RED, "starboard": GREEN}.get(kind, LAMP); n = pick(k, 12, 5)
    with k.at(p, yaw, scale=size):
        if kind in ("port", "starboard"):                              # the lamp shows from ahead to 22.5 degrees abaft the beam; the screen stands inboard
            s = 1 if kind == "starboard" else -1; board = {"port": (.42, .06, .05), "starboard": (.04, .30, .14)}[kind]
            k.box((-s * .13, .17, .05), (.03, .4, .62), STEEL, board, .2); k.box((0, .0, .05), (.26, .03, .34), STEEL, DARK, .3)
            k.box((0, .17, .2), (.26, .36, .03), STEEL, BLACK, .2)
        if k.detail == 0:
            k.lathe([(.075, .015), (.085, .03), (.085, .07)], RUBBER, BLACK, .15, n); k.lathe([(.085, .25), (.095, .27), (.06, .32), (0, .33)], RUBBER, BLACK, .15, n)
        k.lathe([(.072, .07), (.082, .12), (.082, .2), (.072, .25)], "glass", tint, .6 if kind in ("port", "starboard") else .7, n)


def bridge_backing(k, key):
    """Normalized, nonoverlapping optical backing rectangles for a bridge pane.

    Adjacent panes on one wall share the main interior sightline and horizon,
    while individual far-window posts, blinds and console details vary.
    These are encoded backing colours, not physical transparent interiors.
    No daylight region emits light; occasional small console screens do.
    """
    wall = key[0] if isinstance(key, tuple) and len(key) == 2 else key
    base = k.rand((wall, "bridge-console"), .18, .24)
    top = k.rand((wall, "bridge-head"), .81, .87)
    horizon = k.rand((wall, "bridge-horizon"), .42, .53)
    m = k.rand((key, "bridge-post"), .25, .75)
    half = k.rand((key, "bridge-post-width"), .025, .04)
    far = k.rand((key, "bridge-far"), .90, 1.08)
    console = (.065, .075, .085)
    screen = k.rand((key, "bridge-screen")) < .35
    if screen:
        # Partition the console rather than layering a coplanar glowing quad.
        x = k.rand((key, "bridge-screen-x"), .16, .69)
        y = base * .29
        w, h = .14, base * .40
        yield (0, 0, 1, y), console, 0
        yield (0, y, x, y + h), console, 0
        yield (x, y, x + w, y + h), (.15, .29, .31), .065
        yield (x + w, y, 1, y + h), console, 0
        yield (0, y + h, 1, base), console, 0
    else:
        yield (0, 0, 1, base), console, 0
    for a, b in ((0, m - half), (m + half, 1)):
        yield (a, base, b, horizon), np.multiply((.24, .30, .34), far), 0
        yield (a, horizon, b, top), np.multiply((.35, .41, .46), far), 0
    yield (m - half, base, m + half, top), (.095, .105, .11), 0
    shade = (.29, .30, .27) if k.rand((key, "bridge-blind")) < .15 else (.11, .12, .13)
    yield (0, top, 1, 1), shade, 0


def pane_view(k, q, key, mode="cabin"):
    """Splits a window into what shows behind the glass: dark room, blind, curtain, the lit console or the far windows of a bridge.

    q: corners counter-clockwise from the lower left. Yields (corners, tint, light).
    """
    at = lambda u0, v0, u1, v1: np.array([(q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
    r = k.rand((key, "what"))
    if mode == "bridge":
        for bounds, tint, light in bridge_backing(k, key):
            yield at(*bounds), tint, light
    elif r < .22:
        b = k.rand((key, "b"), .35, .75); yield at(0, 0, 1, b), PANE, 0; yield at(0, b, 1, 1), (.52, .51, .45), 0
    elif r < .48:
        c = k.rand((key, "c"), .14, .3); cloth = ((.46, .22, .16), (.24, .33, .38), (.50, .46, .36))[int(k.rand((key, "h")) * 3)]
        yield at(0, 0, c, 1), cloth, 0; yield at(c, 0, 1 - c * .8, 1), PANE, 0; yield at(1 - c * .8, 0, 1, 1), cloth, 0
    elif r < .60:                                                       # a lamp is on
        yield at(0, 0, 1, .3), (.10, .09, .08), .10; yield at(0, .3, 1, 1), (.20, .17, .12), .34
    else:
        yield at(0, 0, 1, 1), np.multiply(PANE, k.rand((key, "d"), .8, 1.6)), 0


def _lift(q):
    n = np.cross(q[1] - q[0], q[3] - q[0]); return n / np.linalg.norm(n) * .006


def pantograph_layout(q, park):
    """Fixed marine pantograph linkage in a recessed planar window.

    q is the clear glass quadrilateral, lower-left first. Park is a normalized
    horizontal position, clamped to leave room for the blade and linkage.
    The two arms have equal offsets at both ends (a parallelogram), while
    the blade follows the pane's vertical direction even on tapered glazing.
    All dimensions are metres; depths are relative to the glass face.
    """
    q = np.asarray(q, dtype=np.float64)
    across = q[1] - q[0]
    width = min(np.linalg.norm(across), np.linalg.norm(q[2] - q[3]))
    height = min(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1]))
    normal = np.cross(across, q[3] - q[0])
    if not np.isfinite(q).all() or min(width, height, np.linalg.norm(normal)) <= 1e-8:
        raise ValueError("degenerate wiper pane")
    normal /= np.linalg.norm(normal)
    across /= np.linalg.norm(across)

    def at(u, v):
        return ((1 - u) * q[0] + u * q[1]) * (1 - v) + ((1 - u) * q[3] + u * q[2]) * v

    park = float(np.clip(park, .22, .78))
    top = at(.5, 1)
    up = top - at(.5, 0)
    up /= np.linalg.norm(up)
    separation = min(.075, .14 * width)
    offset = across * separation / 2
    # Fixed recessed wall offset, consistent with ships.wall's -.11 m pane.
    pivot = top + up * min(.06, .08 * height) + normal * .15
    blade = np.array([at(park, .16), at(park, .72)]) + normal * .014
    head = blade.mean(axis=0) + normal * .032
    return np.array([pivot - offset, pivot + offset]), np.array([head - offset, head + offset]), blade, normal, width, height


def wiper(k, q, key):
    """Parked top-mounted dual-arm marine wiper, with a vertical rubber blade."""
    if k.detail:
        return
    pivots, ends, blade, normal, width, height = pantograph_layout(q, k.rand((key, "park"), .24, .76))
    radius = min(.009, width * .025, height * .025)
    centre = pivots.mean(axis=0)
    # Mounts on the frame; two corrosion-resistant pivots and parallel arms.
    k.box(centre, (min(.15, .34 * width), min(.095, .16 * height), .055), STEEL, DARK, .25, skip="-z")
    for a, b in zip(pivots, ends):
        k.cylinder(a - normal * .027, a + normal * .012, radius * 2.2, ALU, GALV, .3, 8)
        k.pipe([a, b], radius, ALU, DARK, .25, 6, caps=False)
        k.cylinder(b - normal * .009, b + normal * .009, radius * 1.65, ALU, GALV, .3, 6)
    k.pipe(ends, radius * 1.4, ALU, DARK, .25, 6)
    k.pipe([ends.mean(axis=0), blade.mean(axis=0)], radius, ALU, DARK, .25, 6)
    k.beam(blade[0], blade[1], radius * 2.2, radius * 1.8, RUBBER, BLACK, .2, up=normal)
    # A thin metal spine follows the squeegee rather than crossing the frame.
    k.beam(blade[0] + normal * radius, blade[1] + normal * radius, radius * 1.2, radius, ALU, DARK, .25, up=normal)


def fire_point(k, p, tint=(.66, .07, .05)):
    """Hose cabinet with an extinguisher beside it, on a wall in the frame of on_wall."""
    if k.detail:
        return
    with k.at(p):
        k.box((0, 0, .11), (.6, .62, .22), STEEL, tint, .25, skip="-z"); k.box((0, 0, .225), (.52, .54, .02), STEEL, np.multiply(tint, 1.1), .2, skip="-z")
        k.box((0, .02, .238), (.3, .09, .008), STEEL, WHITE, .2, skip="-z"); k.box((.22, -.02, .245), (.03, .12, .03), ALU, GALV, .3)
        k.lathe([(0, 0), (.075, .01), (.08, .04), (.08, .42), (.05, .5), (.03, .52), (.03, .57), (0, .57)], STEEL, tint, .15, 10, (.5, -.3, .12))
        k.pipe([(.5, .24, .12), (.42, .2, .16), (.41, -.05, .17)], .014, RUBBER, BLACK, .2, 4); k.box((.5, 0, .03), (.2, .08, .06), ALU, GALV, .3, skip="-z")
        k.pipe([(-.12, .31, .1), (-.12, .8, .1), (-.12, .8, 0)], .028, STEEL, tint, .3, 6)


def cable_tray(k, a, b, key, n=4, out=.14):
    """Bundle of cables and thin pipes on brackets along a wall from a to b."""
    if k.detail:
        return
    a, b = _v3(a), _v3(b); d = b - a; length = np.linalg.norm(d); d /= length; up = np.cross((0, 0, 1), d)
    for i in range(n):
        r = (.024, .014, .018, .012, .016)[i % 5]; o = up * (i - (n - 1) / 2) * .058 + (0, 0, out - .01 + r)
        k.pipe([a + o, b + o], r, RUBBER, ((.10, .10, .11), (.62, .62, .58), (.16, .16, .17), (.42, .16, .10))[int(k.rand((key, i)) * 4)], .25, 5, caps=False)
    for i in range(max(2, int(length / 1.1)) + 1):
        c = a + d * (length - .1) * i / max(2, int(length / 1.1)) + d * .05
        k.beam(c - up * .15 + (0, 0, out - .02), c + up * .15 + (0, 0, out - .02), .04, .02, ALU, GALV, .4, up=(0, 0, 1), caps=False); k.box(c + (0, 0, out / 2 - .01), (.03, .03, out), ALU, GALV, .4, skip="-z")
