"""Recipes for the surfaces of structures. Image right is +U, image down is +V; drips run down.

A recipe takes a Grid and returns linear albedo (H, W, 3), height in metres, roughness, cavity strength and `hold`: how long
paint stays, in any scale, or None for a surface that is never painted. Boards, plates, sheets and strips lie on the lattice
CELLS (columns, rows per tile), which the shader uses too, to vary the colour of whole pieces.
"""
import numpy as np
from ..materials_noise import blur, cellular, fbm, gradient, hash_grid, mix, per_cell, smoothstep, soften

CELLS = {"painted-boards": (1, 28), "timber": (1, 26), "painted-steel": (2, 3), "corrugated": (4, 2), "concrete": (2, 3),
         "roofing": (1, 4), "masonry": (0, 0), "metal": (0, 0), "moulded": (0, 0),
         "brick": (0, 0), "solar": (0, 0), "foliage": (0, 0), "asphalt": (0, 0), "facade-coating": (0, 0), "coated-aluminium": (0, 0), "brushed-stainless": (0, 0), "concrete-paving": (0, 0), "road-paint": (0, 0)}


class Grid:
    """Texel centres of one tile with noise bound to a seed."""

    def __init__(self, n, seed, tile):
        c = (np.arange(n, dtype=np.float64) + .5) / n
        self.u, self.v = np.meshgrid(c, c); self.n, self.seed, self.tile, self.texel = n, seed, tile, tile / n

    def fbm(self, nx, ny, salt, octaves=4, gain=.5, u=None, v=None):
        return fbm(self.u if u is None else u, self.v if v is None else v, nx, ny, self.seed, salt, octaves, gain)

    def grain(self, salt=900):
        """Noise at the scale of three texels."""
        k = self.n * 3 // 8
        return gradient(self.u, self.v, k, k, self.seed, salt)

    def line(self, distance, width):
        """1 within `width` metres of a line, never thinner than the texels can hold."""
        w = max(width, .75 * self.texel)
        return np.minimum(1, width / w) * (1 - smoothstep(w * .5, w * 1.5, distance))

    def hash(self, nx, ny, salt):
        return hash_grid(nx, ny, self.seed, salt)


def _rgb(*c):
    return np.array(c, np.float32)


def _fill(g, *c):
    return np.broadcast_to(_rgb(*c), g.u.shape + (3,)).copy()


def _blend(base, colour, t):
    return base + (colour - base) * np.asarray(t, np.float32)[..., None]


def _round(x):
    return np.abs(x - np.floor(x + .5))


def _runs(source, reach):
    """Smear a source down the image; strength falls to 1/e after `reach` rows. Twice round the tile makes it seamless."""
    out, keep, row = np.zeros_like(source), np.float32(1 - 1 / max(reach, 1.01)), np.zeros(source.shape[1], source.dtype)
    for _ in range(2):
        for i in range(source.shape[0]):
            row = np.maximum(source[i], row * keep); out[i] = row
    return out


def _boards(g, rows, salt):
    """Boards along U with two staggered butt joints per row: row, place across the board 0..1, metres to a joint, board id, noise u."""
    y = g.v * rows; row = np.floor(y).astype(np.int32) % rows; f = (y - np.floor(y)).astype(np.float32)
    a = g.hash(1, rows, salt)[:, 0]; b = a + .36 + .28 * g.hash(1, rows, salt + 1)[:, 0]
    du = [(g.u - s[row]) - np.floor(g.u - s[row]) for s in (a, b)]                  # distance past each joint
    joint = np.minimum(np.minimum(du[0], 1 - du[0]), np.minimum(du[1], 1 - du[1])) * g.tile
    board = row * 2 + (du[0] > du[1])
    return row, f, joint.astype(np.float32), board, g.u + g.hash(2, rows, salt + 2).ravel()[board]


def _each(g, board, rows, salt):
    return g.hash(2, rows, salt).ravel()[board]


def painted_boards(g):
    """Horizontal clapboards 14 cm wide, each lapping over the one below."""
    rows = CELLS["painted-boards"][1]; wide = g.tile / rows
    row, f, joint, board, u = _boards(g, rows, 10)
    fibre = g.fbm(5, 170, 20, 2, .7, u=u); fine = g.fbm(14, 380, 21, 1, u=u); broad = g.fbm(5, 7, 22, 4, .55)
    stud = _round(g.u * 8 + (g.hash(1, rows, 23)[:, 0][row] - .5) * .08) / 8 * g.tile
    nail = 1 - smoothstep(.0035, .0085, np.hypot(stud, (f - .85) * wide))
    gap = g.line(joint, .0022)
    lip, tuck = smoothstep(.86, 1, f), 1 - smoothstep(0, .13, f)
    sit = _each(g, board, rows, 24) - .5
    height = .0125 * f + .002 * sit + .0011 * fibre + .0005 * fine + .0012 * g.fbm(7, rows, 25, 1, u=u) - .007 * gap - .001 * nail
    albedo = _fill(g, .285, .268, .243)
    albedo = _blend(albedo, _rgb(.160, .143, .124), smoothstep(-.05, .55, fibre + .35 * fine))
    albedo = _blend(albedo, _rgb(.37, .355, .328), .6 * smoothstep(.1, .6, -fibre))
    albedo *= (1 + .30 * (_each(g, board, rows, 26) - .5) + .10 * broad)[..., None]
    iron = _runs(nail * (g.hash(8, rows, 27)[row, np.floor(g.u * 8 + .5).astype(int) % 8] > .55), .035 / g.texel)
    albedo = _blend(albedo, _rgb(.20, .105, .055), .55 * iron)
    albedo *= (1 - .62 * tuck * tuck - .5 * gap)[..., None]
    # Paint goes first along the open grain and on the lower lip of a board, where water hangs; joints only add to that.
    hold = (.35 * broad + .80 * fibre + .45 * fine + .15 * g.grain() + .7 * (_each(g, board, rows, 28) - .5) + .5 * g.fbm(9, rows, 29, 2, u=u)
            - .45 * lip - .10 * tuck - .16 * np.exp(-joint / .02) - .25 * nail - .20 * iron)
    return albedo, height, .82 + .06 * fibre, 1.3, hold


def timber(g):
    """Bare planks 15 cm wide, silvered by weather, with gaps, drying checks and knots."""
    rows = CELLS["timber"][1]; wide = g.tile / rows
    row, f, joint, board, u = _boards(g, rows, 110)
    across = (f - .5) * wide
    # Knots: at most one in each of six stretches of a plank. The grain swells round them.
    nk = 6; place = u * nk; stretch = np.floor(place).astype(np.int32) % nk
    pick = lambda salt: g.hash(nk, rows, salt)[row, stretch]
    size = .008 + .015 * pick(120) ** 2; here = pick(121) < .42
    kx = ((place - np.floor(place)) - .3 - .4 * pick(122)) * g.tile / nk; ky = across - (pick(123) - .5) * wide * .6
    knot_r = np.hypot(kx / 1.35, ky) / size
    swell = np.where(here, np.exp(-(kx / (size * 5)) ** 2) * np.sign(ky) * size * 1.1 * np.exp(-np.abs(ky) / (size * 3)), 0)
    v = g.v - swell / g.tile
    fibre = g.fbm(3, 140, 124, 2, .8, u=u, v=v); fine = g.fbm(6, 400, 125, 1, u=u, v=v); rings = g.fbm(2, 60, 126, 2, .6, u=u, v=v)
    knot = np.where(here, 1 - smoothstep(.75, 1.1, knot_r), 0); halo = np.where(here, np.exp(-(knot_r / 2) ** 2), 0)
    check = smoothstep(.30, .52, g.fbm(3, 300, 127, 1, u=u, v=v)) * smoothstep(.02, .3, g.fbm(4, 52, 128, 2, u=u)) * (1 - knot)
    edge = np.minimum(f, 1 - f) * wide
    gap = np.maximum(g.line(edge, .0035), g.line(joint, .0025))
    worn = 1 - smoothstep(0, .016, edge)
    sit = _each(g, board, rows, 129) - .5; tone = _each(g, board, rows, 130) - .5
    height = (.004 * sit + .2 * across * (_each(g, board, rows, 131) - .5) + .0018 * fibre + .0014 * fine - .004 * check
              - .004 * worn * worn - .018 * gap + .0015 * knot)
    albedo = _fill(g, .385, .368, .340)
    albedo = _blend(albedo, _rgb(.215, .190, .162), np.clip(smoothstep(-.15, .6, fibre + .55 * fine + .35 * rings) + .10 * g.grain(), 0, 1))
    albedo = _blend(albedo, _rgb(.52, .505, .478), .55 * smoothstep(.05, .5, -fibre - .3 * rings))
    albedo = _blend(albedo, _rgb(.33, .245, .170), .45 * smoothstep(-.1, .5, g.fbm(4, 9, 132, 3)) * _each(g, board, rows, 133))
    albedo = _blend(albedo, _rgb(.115, .085, .062), .75 * knot + .25 * halo * (1 - knot))
    albedo *= ((1 + .55 * tone) * (1 - .72 * check) * (1 - .80 * gap) * (1 - .18 * worn))[..., None]
    return 1.08 * albedo, height, .84 + .06 * fibre + .05 * check, 1.2, None


def _steel_contact_scratches(g):
    """Sparse, tapered contact scratches in metres, not whole-tile noise bands.

    Each scratch is contained inside a periodic lattice cell, with a margin
    larger than its antialias support. Work only on its small pixel patch.
    The same seed gives the same centres and dimensions at every resolution.
    """
    nx, ny = 8, 8
    cell = g.tile / nx
    out = np.zeros(g.u.shape, np.float32)
    active, x, y, lengths, widths, slopes = (g.hash(nx, ny, salt)
                                              for salt in range(223, 229))
    for j in range(ny):
        for i in range(nx):
            if active[j, i] > .55:
                continue
            cx = (i + .4 + .2 * x[j, i]) * cell
            cy = (j + .35 + .3 * y[j, i]) * cell
            half = cell * (.12 + .16 * lengths[j, i])
            width = .002 + .004 * widths[j, i]
            slope = .30 * (slopes[j, i] - .5)
            support = max(width, .75 * g.texel)
            # Work in the local patch; taper the ends instead of drawing
            # straight scratches all the way across a plate.
            rx, ry = half + g.texel, abs(slope) * half + 2 * support
            u0 = max(0, int(np.floor((cx - rx) / g.texel)))
            u1 = min(g.n, int(np.ceil((cx + rx) / g.texel)))
            v0 = max(0, int(np.floor((cy - ry) / g.texel)))
            v1 = min(g.n, int(np.ceil((cy + ry) / g.texel)))
            patch = np.s_[v0:v1, u0:u1]
            du = g.u[patch] * g.tile - cx
            dv = g.v[patch] * g.tile - cy - slope * du
            taper = 1 - smoothstep(.60, 1., np.abs(du) / half)
            line = (1 - smoothstep(.35 * support, 1.5 * support, np.abs(dv)))
            out[patch] = np.maximum(out[patch], taper * line * min(1., width / support))
    return out


def _steel_scratch_runoff(g, scratches, column):
    """Short gravity-directed tails, sourced only by actual scratch damage."""
    return _runs(np.float32(scratches * column), .14 / g.texel)


def painted_steel(g):
    """Welded plates of 2 by 1.33 m, dished between their frames, over mill scale and rust."""
    nx, ny = CELLS["painted-steel"]
    butt = _round(g.u * nx) / nx * g.tile; seam = _round(g.v * ny) / ny * g.tile
    wander = .0016 * g.fbm(40, 40, 210, 2)
    near = np.minimum(butt, seam)
    bead = np.exp(-((near + wander) / .0065) ** 2)
    ripple = np.where(butt < seam, np.sin(2 * np.pi * 330 * g.v), np.sin(2 * np.pi * 330 * g.u))
    # Frames every 0.67 m, two stiffened bays per plate height: thin plate sinks in between them when it is welded.
    bay = (np.sin(np.pi * 6 * g.u) ** 2) * (np.sin(np.pi * 6 * g.v) ** 2)
    i, j = np.floor(g.u * 6).astype(int) % 6, np.floor(g.v * 6).astype(int) % 6
    dish = bay * (.35 + .65 * g.hash(6, 6, 211)[j, i])
    blotch = g.fbm(6, 6, 212, 5, .6); mottle = g.fbm(34, 34, 213, 4, .7); fine = g.grain()
    # Rust starts at welds, chips and points, and runs down.
    f1, _, cell, _, _ = cellular(g.u, g.v, 26, 26, g.seed, 214, 1.0)
    chip = (1 - smoothstep(.6, 1.2, f1 / (.03 + .17 * per_cell(cell, 26, 26, g.seed, 215) ** 3) + .5 * mottle)) * (per_cell(cell, 26, 26, g.seed, 216) < .14)
    weak = bead * smoothstep(-.15, .45, g.fbm(17, 17, 217, 3, .6))
    column = smoothstep(.05, .55, g.fbm(150, 3, 218, 1)) * smoothstep(-.1, .4, g.fbm(23, 4, 219, 2))
    run = _runs(np.float32(np.maximum(.95 * weak, chip) * (.25 + .75 * column)), .42 / g.texel)
    # Scuffs of fenders and lines: long, shallow, nearly level.
    scuff = smoothstep(.46, .62, gradient(g.u, g.v + .02 * g.fbm(2, 2, 220, 1), 5, 260, g.seed, 221)) * smoothstep(.1, .45, g.fbm(3, 5, 222, 2))
    height = -.0055 * dish + .0019 * bead * (1 + .25 * ripple) - .0011 * np.exp(-((near - .011) / .006) ** 2) + .00025 * mottle - .0006 * chip + .00006 * fine
    albedo = _fill(g, .150, .062, .032)
    albedo = _blend(albedo, _rgb(.245, .103, .043), smoothstep(-.1, .5, mottle + .3 * blotch))
    albedo = _blend(albedo, _rgb(.090, .045, .032), smoothstep(.0, .55, -mottle - .4 * blotch))
    albedo = _blend(albedo, _rgb(.29, .135, .058), .55 * run)
    albedo *= (1 + .16 * fine)[..., None]
    # A finite scratch and its short runoff tail weaken paint locally.
    # This changes the ordering of paint loss, not the amount exposed at
    # a given ranked threshold. Keep the underlying rust/normal/ORM maps.
    scratches = _steel_contact_scratches(g)
    tails = _steel_scratch_runoff(g, scratches, column)
    hold = (.16 * blotch + .26 * mottle + .12 * fine - 1.1 * weak - .8 * chip
            - 1.0 * run - .24 * scuff - 1.6 * scratches - .55 * tails)
    return albedo, height, .84 + .08 * mottle, .9, hold


def corrugated(g):
    """Trapezoidal sheets one metre wide and two high, ridges every 7.7 cm."""
    ridges = 52; x = g.u * ridges; f = x - np.floor(x)
    wave = smoothstep(.10, .34, f) - smoothstep(.66, .90, f)
    lap = (g.v * 2) % 1.0                                      # 0 just below a sheet's end lap
    below, above = lap * g.tile / 2, (1 - lap) * g.tile / 2
    side = _round(g.u * 4) / 4 * g.tile
    screw = 1 - smoothstep(.0045, .0095, np.hypot(_round(x / 2 + .25) * 2 / ridges * g.tile, _round(g.v * 6 + .12) / 6 * g.tile))
    broad = g.fbm(5, 5, 310, 5, .6); mottle = g.fbm(40, 30, 311, 4, .7); fine = g.grain()
    dent = blur(smoothstep(.45, .8, g.fbm(9, 7, 312, 2)), 6 * g.n / 1024)
    end = np.exp(-above / .035) ; edge = np.exp(-side / .010)
    source = np.maximum(np.maximum(.9 * screw, .75 * end * smoothstep(-.2, .35, mottle)), .6 * edge * smoothstep(-.1, .4, broad + .4 * mottle))
    run = _runs(np.float32(source * smoothstep(-.35, .3, g.fbm(110, 3, 313, 1))), .22 / g.texel)
    height = .017 * wave * (1 - .25 * dent) + .0022 * (1 - lap) + .0016 * screw - .0025 * g.line(side, .002) + .0002 * mottle
    zinc = _fill(g, .40, .41, .42) * (1 + .10 * mottle + .05 * fine)[..., None]
    rust = _blend(_fill(g, .165, .076, .036), _rgb(.080, .052, .036), smoothstep(-.1, .5, mottle))
    rusty = smoothstep(.18, .62, run + .55 * broad + .45 * mottle - .05)
    albedo = zinc + (rust - zinc) * rusty[..., None]
    albedo *= (1 - .45 * np.exp(-below / .012) - .35 * g.line(side, .003))[..., None]
    hold = .55 * broad + .45 * mottle + .08 * fine - .85 * run - .7 * end - .45 * edge - .4 * screw + .12 * wave
    return albedo, height, mix(.50, .86, rusty) + .04 * mottle, .55, hold


def _concrete_joint_chips(g):
    """Sparse shallow spalls on cast panel joints, periodic in both axes.

    Use a seeded lattice along each seam, with tapered chips in metres.
    Width is antialiased at coarse resolutions rather than enlarged into
    full-strength holes. Return a susceptibility mask, not mesh damage.
    """
    nx, ny = CELLS["concrete"]

    def along_joint(across, along, count, salt):
        segments = 16
        joint = np.floor(across * count + .5).astype(np.int32) % count
        segment = np.floor(along * segments).astype(np.int32) % segments
        pick = lambda offset: g.hash(segments, count, salt + offset)[joint, segment]
        width = .009 + .016 * pick(1)
        half = .035 + .050 * pick(2)
        centre = .35 + .30 * pick(3)
        distance = np.abs((along * segments % 1) - centre) * g.tile / segments
        taper = 1 - smoothstep(.40, 1., distance / half)
        cross = _round(across * count) * g.tile / count
        support = np.maximum(width, .75 * g.texel)
        edge = (1 - smoothstep(.25 * support, 1.5 * support, cross)) * width / support
        return taper * edge * (pick(0) < .28)

    return np.maximum(along_joint(g.u, g.v, nx, 440),
                      along_joint(g.v, g.u, ny, 444)).astype(np.float32)


def _concrete_mineral_fringe(g, source, column):
    """Muted mineral residue along the edges of a short drainage path."""
    core = _runs(np.float32(source * column), .24 / g.texel)
    # A wrapping blur keeps the fringe connected to its source, including
    # at tile boundaries. The wet centre is less pale than the dry edge.
    outer = blur(core, max(.5, .012 / g.texel))
    return np.clip(outer - .65 * core, 0, 1)


def concrete(g):
    """Cast between boards and panels: faint fins, tie holes, pores, water stains, hairline cracks."""
    nx, ny = CELLS["concrete"]
    butt, seam = _round(g.u * nx) / nx * g.tile, _round(g.v * ny) / ny * g.tile
    plank = g.v * 27; pf = plank - np.floor(plank); k = np.floor(plank).astype(np.int32) % 27
    step = g.hash(1, 27, 410)[:, 0][k] - .5
    fin = g.line(np.minimum(pf, 1 - pf) * g.tile / 27, .002) * smoothstep(-.2, .3, g.fbm(9, 27, 411, 2))
    joint = g.line(np.minimum(butt, seam), .0035)
    broad = g.fbm(4, 4, 412, 5, .6); mottle = g.fbm(27, 27, 413, 5, .7); fine = g.grain()
    wood = g.fbm(4, 330, 414, 1, u=g.u + g.hash(1, 27, 415)[:, 0][k])
    pore = np.zeros(g.u.shape, np.float32)
    for salt, n, share in ((420, 100, .13), (425, 230, .16)):
        f1, _, cell, _, _ = cellular(g.u, g.v, n, n, g.seed, salt, 1.0)
        size = .06 + .20 * per_cell(cell, n, n, g.seed, salt + 1) ** 4
        pore = np.maximum(pore, (1 - smoothstep(.7, 1.25, f1 / size)) * (per_cell(cell, n, n, g.seed, salt + 2) < share))
    warp = .018
    _, gap, _, _, _ = cellular(g.u + warp * g.fbm(9, 9, 430, 6, .6), g.v + warp * g.fbm(9, 9, 431, 6, .6), 4, 4, g.seed, 432, 1.0)
    crack = g.line(gap / 4 * g.tile, .0016) * smoothstep(.02, .30, g.fbm(4, 4, 433, 3))
    tie = np.hypot((_round(g.u * 4 + .5)) / 4 * g.tile, (_round(g.v * 3 + .5)) / 3 * g.tile)
    hole = 1 - smoothstep(.010, .016, tie)
    chip = _concrete_joint_chips(g)
    source = np.maximum(np.maximum(crack, .8 * hole), np.exp(-seam / .02) * .7)
    column = smoothstep(-.2, .5, g.fbm(80, 3, 434, 2))
    run = _runs(np.float32(np.maximum(source, .65 * chip) * column), .55 / g.texel)
    mineral = _concrete_mineral_fringe(g, np.maximum(.7 * chip, .6 * crack), column)
    height = .0050 * step + .0028 * fin + .0010 * mottle + .0004 * wood - .0032 * pore - .004 * joint - .003 * crack - .012 * hole - .0018 * chip + .00025 * fine
    albedo = _fill(g, .425, .415, .392)
    albedo = _blend(albedo, _rgb(.30, .292, .275), .8 * smoothstep(-.1, .55, broad + .5 * mottle))
    albedo = _blend(albedo, _rgb(.56, .555, .535), .55 * smoothstep(.12, .6, -broad + .3 * mottle))
    albedo = _blend(albedo, _rgb(.185, .178, .160), .60 * run)
    iron = hole * (g.hash(4, 3, 435)[np.floor(g.v * 3).astype(int) % 3, np.floor(g.u * 4).astype(int) % 4] > .55)     # ties cut short rust
    weep = _runs(np.float32(np.maximum(iron, .5 * crack * smoothstep(.1, .4, -broad))), .16 / g.texel) * smoothstep(-.3, .3, g.fbm(120, 4, 436, 1))
    albedo = _blend(albedo, _rgb(.29, .150, .070), .55 * weep)
    albedo = _blend(albedo, _rgb(.62, .61, .59), .45 * smoothstep(.3, .7, _runs(np.float32(crack * (broad > .05)), .2 / g.texel)))
    # Freshly exposed aggregate is slightly darker; mineral residue is pale,
    # but never an opaque white stripe or uniformly rusty concrete.
    albedo = _blend(albedo, _rgb(.29, .285, .27), .30 * chip)
    albedo = _blend(albedo, _rgb(.66, .65, .61), .35 * mineral)
    albedo *= ((1 + .26 * step + .11 * wood + .07 * fine + .06 * mottle) * (1 - .38 * pore) * (1 - .6 * joint) * (1 - .22 * fin) * (1 - .55 * crack) * (1 - .6 * hole))[..., None]
    return 1.12 * albedo, height, .86 + .05 * mottle - .04 * run + .05 * chip + .04 * mineral, .9, None


def roofing(g):
    """Bitumen felt: four strips of one metre, grit, blisters and tarred laps."""
    strips = CELLS["roofing"][1]; y = g.v * strips; k = np.floor(y).astype(np.int32) % strips
    wander = .006 * g.fbm(7, 4, 510, 3); f = (y + wander) % 1.0
    up, down = f * g.tile / strips, (1 - f) * g.tile / strips                     # metres below the lap above, and above its own lower edge
    end = np.abs(((g.u - g.hash(1, strips, 511)[:, 0][k]) + .5) % 1.0 - .5) * g.tile
    broad = g.fbm(5, 6, 512, 5, .6); mottle = g.fbm(34, 34, 513, 4, .7); fine = g.grain()
    k2 = g.n * 3 // 7; grit = gradient(g.u + g.v, g.v - g.u, k2 // 2, k2 // 2, g.seed, 514)
    wrinkle = smoothstep(.15, .7, g.fbm(26, 5, 515, 2)) * smoothstep(-.1, .4, g.fbm(4, 5, 516, 2))
    bald = smoothstep(.10, .42, broad + .35 * mottle)
    tar = np.exp(-(down / .018) ** 2) * smoothstep(-.35, .15, g.fbm(24, 9, 517, 3)) + g.line(end, .012) * .8
    tar = np.clip(tar, 0, 1)
    height = .0045 * f + .0032 * wrinkle + .0012 * broad + (.0007 * grit + .0005 * fine) * (1 - .6 * bald) + .0012 * tar - .001 * bald
    albedo = _fill(g, .335, .335, .330)
    albedo = _blend(albedo, _rgb(.225, .222, .218), .85 * bald)
    albedo *= (1 + (.34 * grit + .22 * fine) * (1 - .55 * bald) + .12 * mottle + .18 * (g.hash(1, strips, 518)[:, 0][k] - .5))[..., None]
    albedo = _blend(albedo, _rgb(.105, .102, .100), .85 * tar)
    albedo = _blend(albedo, _rgb(.27, .285, .200), .35 * smoothstep(.2, .6, g.fbm(19, 21, 519, 4, .65)) * smoothstep(0, .4, -broad))   # lichen
    albedo *= (1 - .45 * np.exp(-up / .010))[..., None]
    return 1.35 * albedo, height, .92 - .16 * tar - .05 * bald + .03 * grit, 1.1, None


def masonry(g):
    """Rubble laid roughly in courses with worn lime mortar."""
    nx, ny = 11, 17
    wu, wv = g.u + .0085 * g.fbm(15, 19, 610, 4, .6), g.v + .0055 * g.fbm(15, 19, 611, 4, .6)
    f1, gap, cell, dx, dy = cellular(wu, wv, nx, ny, g.seed, 612, .74)
    joint = gap / np.sqrt(nx * ny) * g.tile                                        # metres between opposite faces, roughly
    face = smoothstep(.012, .046, joint + .012 * g.fbm(40, 48, 625, 3, .6))
    pick = lambda salt: per_cell(cell, nx, ny, g.seed, salt)
    rough = g.fbm(21, 24, 613, 5, .62); fine = g.grain(); chisel = g.fbm(60, 70, 614, 3, .7)
    dome = blur(np.sqrt(np.clip(joint / .34, 0, 1)), .02 / g.texel)           # the nearest joint changes abruptly inside a stone
    lean = (pick(615) - .5) * dx + (pick(616) - .5) * dy
    stone = .016 * (pick(617) - .3) + .030 * dome + .030 * lean + .017 * rough + .0065 * chisel + .0012 * fine
    mortar = .004 * g.fbm(50, 50, 618, 3, .7) + .004 * rough
    height = mix(mortar, .012 + stone, face)
    hue = pick(619); tone = pick(620)
    albedo = _fill(g, .335, .330, .320)
    albedo = _blend(albedo, _rgb(.365, .325, .280), smoothstep(.55, .95, hue))
    albedo = _blend(albedo, _rgb(.262, .268, .270), 1 - smoothstep(.05, .45, hue))
    albedo *= (.52 + .90 * tone)[..., None]
    vein = g.fbm(9, 60, 621, 3, .6, v=g.v + lean * .05)
    albedo *= (1 + .34 * rough + .32 * chisel + .14 * fine + .20 * vein * pick(622))[..., None]
    lichen = smoothstep(.12, .42, g.fbm(23, 25, 623, 5, .7)) * smoothstep(-.1, .3, g.fbm(4, 4, 624, 2)) * face
    albedo = _blend(albedo, _rgb(.40, .405, .345), .55 * lichen)
    lime = _fill(g, .47, .455, .42) * (1 + .18 * chisel + .16 * rough + .10 * fine)[..., None]
    albedo = lime + (albedo - lime) * face[..., None]
    albedo *= (1 - .22 * np.exp(-((joint - .016) / .012) ** 2))[..., None]
    return 1.20 * albedo, height, .87 + .05 * rough - .02 * face, .6, None


def metal(g):
    """Hot-dip galvanised steel gone dull: spangle under a grey bloom."""
    wu, wv = g.u + .003 * g.fbm(60, 60, 710, 2), g.v + .003 * g.fbm(60, 60, 711, 2)
    _, gap, cell, dx, dy = cellular(wu, wv, 170, 170, g.seed, 712, 1.0)
    tone = per_cell(cell, 170, 170, g.seed, 713); feather = np.sin(9 * (dx * (tone - .5) + dy * (per_cell(cell, 170, 170, g.seed, 714) - .5)))
    broad = g.fbm(6, 6, 715, 5, .6); mottle = g.fbm(38, 38, 716, 4, .7); fine = g.grain()
    bloom = smoothstep(-.35, .45, broad + .5 * mottle)
    source = smoothstep(.36, .60, g.fbm(24, 24, 717, 3, .6)); run = _runs(np.float32(source), .10 / g.texel)
    albedo = _fill(g, .60, .61, .62) * (1 + (.26 * (tone - .5) + .05 * feather) * (1 - .55 * bloom) + .05 * mottle + .03 * fine)[..., None]
    albedo = _blend(albedo, _rgb(.47, .48, .485), .6 * bloom)
    albedo = _blend(albedo, _rgb(.36, .30, .25), .30 * run)
    height = .00016 * mottle + .00008 * (tone - .5) + .00003 * fine
    return albedo, soften(height), .43 + .14 * bloom + .09 * (tone - .5) + .18 * run + .04 * mottle, .3, None


def moulded(g):
    """Gel coat, plastic, rubber or cloth: nearly even, with fine scratches and a film of dirt."""
    broad = g.fbm(4, 4, 810, 4, .55); mottle = g.fbm(26, 26, 811, 4, .65); fine = g.grain()
    scratch = np.zeros(g.u.shape, np.float32)
    for salt, a, b in ((820, 1, 0), (821, 2, 1), (822, 1, -1), (823, 1, 3)):
        n = gradient(a * g.u + b * g.v, a * g.v - b * g.u, 7, 230, g.seed, salt)
        scratch = np.maximum(scratch, smoothstep(.55, .68, n) * smoothstep(.15, .5, g.fbm(6, 6, salt + 10, 2)))
    film = smoothstep(-.2, .6, .7 * broad + .6 * mottle)
    albedo = _fill(g, .82, .82, .815) * (1 - .10 * film - .06 * scratch + .015 * fine)[..., None]
    height = .0009 * broad + .00018 * mottle - .00022 * scratch + .00003 * fine
    return albedo, height, .42 + .13 * film + .16 * scratch + .02 * mottle, .4, None


def _brick_edge_weathering(g, near, face, e, f, row, col):
    """Sparse frost-like chips along individual brick edges, not mortar holes."""
    pick = lambda salt: g.hash(18, 60, salt)[row, col]
    edge = 1 - smoothstep(.009, .019, near)
    side = np.floor(4 * pick(923)).astype(np.int32)
    along = np.where(side < 2, e, f)
    across = np.where(side == 0, f, np.where(side == 1, 1 - f,
                      np.where(side == 2, e, 1 - e)))
    metres = np.where(side < 2, g.tile / 60, g.tile / 18)
    band = 1 - smoothstep(.010, .020, across * metres)
    centre = .25 + .50 * pick(924)
    taper = 1 - smoothstep(.09, .24, np.abs(along - centre))
    # Fade sub-texel damage rather than widening it at fixture resolution.
    resolved = float(np.clip((.025 - g.texel) / .018, 0, 1))
    return (resolved * face * edge * band * taper * (pick(925) < .18)).astype(np.float32)


def _brick_drainage(g, mortar_source, column):
    """Source-gated damp patches and restrained drying residue along +V."""
    core = _runs(np.float32(mortar_source * column), .12 / g.texel)
    damp = np.clip(blur(core, max(.5, .012 / g.texel)), 0, 1)
    rim = np.clip(blur(damp, max(.5, .018 / g.texel)) - .8 * damp, 0, 1)
    return damp, rim


def brick(g):
    """Tintable facing brick, 21 by 5.5 cm, with shallow mineral mortar in stretcher bond."""
    nx, ny = 18, 60
    wu, wv = g.u + .0006 * g.fbm(60, 60, 910, 2), g.v + .0004 * g.fbm(60, 60, 911, 2)
    y = wv * ny; row = np.floor(y).astype(np.int32) % ny; f = y - np.floor(y)
    x = wu * nx + .5 * (row % 2) + .06 * (g.hash(1, ny, 912)[:, 0][row] - .5); col = np.floor(x).astype(np.int32) % nx; e = x - np.floor(x)
    near = np.minimum(np.minimum(e, 1 - e) * g.tile / nx, np.minimum(f, 1 - f) * g.tile / ny)
    pick = lambda salt: g.hash(nx, ny, salt)[row, col]
    face = smoothstep(.0035, max(.0075, .0035 + 1.5 * g.texel), near + .0012 * g.fbm(90, 90, 913, 2))
    rough, broad = g.fbm(70, 90, 914, 3, .65), g.fbm(5, 5, 915, 4, .6)
    # Keep microtexture in metre units, with the highest frequency limited by sampling.
    n = min(320, max(1, g.n // 3))
    fine = g.fbm(n, n, 921, 1)
    dent = smoothstep(.35, .6, g.fbm(80, 110, 916, 2)) * (pick(917) < .5)
    mortar_grain = g.fbm(n, n, 922, 1)
    # Mortar is a separate mineral surface, not black ambient occlusion baked into albedo.
    brick_height = .0042 + .0015 * (pick(918) - .5) + .0008 * rough - .0010 * dent + .00035 * fine
    mortar_height = .00055 * mortar_grain
    chip = _brick_edge_weathering(g, near, face, e, f, row, col)
    height = mix(mortar_height, brick_height, face) - .00065 * chip
    albedo = _fill(g, .60, .60, .60) * (1 + .34 * (pick(919) - .5) + .07 * broad + .14 * rough + .08 * fine - .12 * dent)[..., None]
    mortar = _fill(g, .51, .51, .505) * (1 + .06 * broad + .13 * mortar_grain)[..., None]
    albedo = _blend(mortar, albedo, face)
    lime = _runs(np.float32(smoothstep(.48, .65, g.fbm(30, 22, 920, 3)) * (1 - face)), .08 / g.texel)
    albedo = _blend(albedo, _rgb(.69, .69, .68), .12 * lime)
    # Moisture starts at selected mortar joints, not across the whole wall.
    source = (1 - face) * smoothstep(.18, .50, broad)
    column = smoothstep(-.15, .55, g.fbm(75, 4, 926, 1))
    damp, residue = _brick_drainage(g, source, column)
    albedo *= (1 - .13 * damp)[..., None]
    albedo = _blend(albedo, _rgb(.68, .68, .66), .23 * residue)
    albedo = _blend(albedo, _rgb(.49, .48, .46), .24 * chip)
    roughness = mix(.87 + .035 * mortar_grain, .76 + .07 * rough + .025 * fine, face)
    roughness = np.clip(roughness - .045 * damp + .035 * residue + .045 * chip, .60, .96)
    return albedo, height, roughness, .65, None


def solar(g):
    """Dark silicon cells below a smooth dielectric cover; conductor details are below the cover."""
    n = 24; cu, cv = g.u * n, g.v * n; i, j = np.floor(cu).astype(int) % n, np.floor(cv).astype(int) % n
    du, dv = _round(cu) / n * g.tile, _round(cv) / n * g.tile
    gap = np.maximum(g.line(du, .003), g.line(dv, .003))
    bus = g.line(_round(cu * 3 + .5) / (3 * n) * g.tile, .0008)
    tone = g.hash(n, n, 930)[j, i]
    film = smoothstep(.10, .65, g.fbm(7, 9, 931, 4, .6))
    fine = g.grain()
    # Restrained cell-to-cell variation and narrow conductors keep the roof dark at a distance.
    albedo = _fill(g, .025, .033, .047) * (1 + .20 * (tone - .5) + .035 * fine)[..., None]
    albedo = _blend(albedo, _rgb(.065, .069, .074), .65 * gap)
    albedo = _blend(albedo, _rgb(.20, .21, .22), .45 * bus)
    albedo = _blend(albedo, _rgb(.15, .15, .15), .035 * film)
    # The cell borders do not emboss the glass. Keep only tiny long-wave waviness.
    height = .00008 * g.fbm(20, 20, 932, 2) + .000008 * fine
    return albedo, height, .19 + .08 * film + .012 * fine, .05, None


def foliage(g):
    """Overlapping needles and leaf edges: light ribs over dark depth, drawn along U."""
    rib = np.zeros(g.u.shape, np.float32)
    for salt, a, b in ((940, 3, 1), (941, 3, -1), (942, 1, 0)):
        rib = np.maximum(rib, smoothstep(-.05, .5, gradient(a * g.u + b * g.v, 3 * g.v - b * g.u, 34, 210, g.seed, salt)))
    clump, fine = g.fbm(22, 26, 943, 4, .6), g.grain()
    albedo = _fill(g, .46, .46, .46) * (.42 + .75 * rib + .22 * clump + .07 * fine)[..., None]
    return albedo, .0045 * rib + .004 * clump, .74 + .08 * clump, 1.4, None


def asphalt(g):
    """Stones in tar. Tyres have worn the tar off the tops, so stones show pale; frost has cracked it."""
    broad, mottle, fine = g.fbm(5, 5, 960, 4, .6), g.fbm(31, 31, 961, 4, .7), g.grain()
    worn = smoothstep(-.35, .45, broad + .6 * mottle)
    stone = np.zeros(g.u.shape, np.float32); tone = np.zeros(g.u.shape, np.float32)
    for salt, n, size in ((970, 290, .36), (975, 430, .40)):
        _, _, cell, dx, dy = cellular(g.u + .003 * mottle, g.v, n, n, g.seed, salt, 1.0)
        big = size * (.55 + .75 * per_cell(cell, n, n, g.seed, salt + 1))
        # Crushed aggregate has differently oriented angular faces, not round dots.
        # Rotate a faceted distance per stone; retain the physical cell spacing.
        angle = per_cell(cell, n, n, g.seed, salt + 4) * np.float32(2 * np.pi)
        a, b = np.cos(angle) * dx + np.sin(angle) * dy, -np.sin(angle) * dx + np.cos(angle) * dy
        elongation = .8 + .4 * per_cell(cell, n, n, g.seed, salt + 5)
        a, b = np.abs(a * elongation), np.abs(b / elongation)
        faceted = np.maximum(np.maximum(a, b), .76 * (a + b))
        top = (1 - smoothstep(.65, 1.15, faceted / big)) * (per_cell(cell, n, n, g.seed, salt + 2) < .85)
        tone = np.where(top > stone, per_cell(cell, n, n, g.seed, salt + 3), tone); stone = np.maximum(stone, top)
    # Hairline cracks only: a wide or sealed one would be the same in every tile.
    wu, wv = g.u + .022 * g.fbm(6, 6, 980, 6, .6), g.v + .022 * g.fbm(6, 6, 981, 6, .6)
    _, gap, _, _, _ = cellular(wu, wv - wu, 7, 7, g.seed, 984, 1.0)
    hair = g.line(gap / 7 * g.tile / 2, .0025) * smoothstep(.12, .40, g.fbm(5, 5, 985, 4))
    pit = smoothstep(.40, .58, g.fbm(60, 60, 986, 3, .7))                       # where a stone has come out
    bare = stone * (.25 + .75 * worn) * (1 - pit)
    albedo = _fill(g, .070, .070, .072) * (1 + .30 * worn + .22 * fine + .20 * mottle)[..., None]
    pebble = _fill(g, .235, .230, .220) * (.45 + 1.15 * tone ** 2)[..., None]
    albedo = albedo + (pebble - albedo) * (.85 * bare)[..., None]
    albedo = _blend(albedo, _rgb(.24, .225, .20), .22 * smoothstep(.1, .6, g.fbm(8, 8, 987, 5, .7)))      # grit and salt
    albedo *= ((1 - .55 * pit) * (1 - .65 * hair))[..., None]
    # Polished exposed faces have less micro-relief and slightly lower roughness
    # than the recessed binder; keep dry asphalt matte, never simulate wetness here.
    height = (.0019 * stone * (1 - .30 * worn) + .0004 * fine) - .0028 * pit - .004 * hair + .0015 * broad
    return albedo, height, np.clip(.88 - .16 * worn * stone + .04 * fine, .55, .96), 1.0, None


def facade_coating(g):
    """Clean factory-applied architectural coating; tint sets the finish colour."""
    broad = g.fbm(5, 5, 1010, 3, .5)
    fine = g.fbm(min(240, max(1, g.n // 4)), min(240, max(1, g.n // 4)), 1011, 1)
    # No geometric seam, rust or chipped paint is baked into the finish.
    albedo = _fill(g, .91, .91, .91) * (1 + .025 * broad + .018 * fine)[..., None]
    height = .00008 * fine + .00004 * broad
    return albedo, height, .49 + .045 * fine + .025 * broad, .1, None


def coated_aluminium(g):
    """Satin dielectric powder coating on architectural extrusions, tintable."""
    n = min(240, max(1, g.n // 4))
    fine = g.fbm(n, n, 1030, 1)
    broad = g.fbm(7, 7, 1031, 2)
    albedo = _fill(g, .91, .91, .91) * (1 + .018 * fine + .012 * broad)[..., None]
    height = .000055 * fine + .000025 * broad
    return albedo, height, .36 + .045 * fine + .025 * broad, .08, None


def brushed_stainless(g):
    """Satin brushed stainless steel; broad reflections without darkening the conductor."""
    n = min(280, max(1, g.n // 3))
    brush = g.fbm(5, n, 1040, 1)
    broad = g.fbm(6, 6, 1041, 3)
    albedo = _fill(g, .56, .57, .58) * (1 + .045 * brush + .025 * broad)[..., None]
    height = .000035 * brush + .00002 * broad
    # Broad satin highlights instead of near-polished glints. Keep the conductor colour
    # and normal texture unchanged; directional brushing is not an anisotropic BRDF.
    return albedo, height, .46 + .045 * brush + .025 * broad, .05, None


def concrete_paving(g):
    """Fine aggregate in a dense cement matrix, without formwork marks or baked slab joints."""
    broad = g.fbm(7, 7, 1060, 3, .5)
    # Fade sub-texel mineral detail at lower resolutions instead of enlarging the grains.
    aggregate_weight = float(np.clip((.025 - g.texel) / .016, 0, 1))
    fine_weight = float(np.clip((.012 - g.texel) / .008, 0, 1))
    aggregate = aggregate_weight * g.fbm(min(160, max(1, g.n // 3)), min(160, max(1, g.n // 3)), 1061, 1)
    fine = fine_weight * g.fbm(min(320, max(1, g.n // 3)), min(320, max(1, g.n // 3)), 1062, 1)
    pits = smoothstep(.32, .62, -aggregate)
    dense = smoothstep(-.4, .45, broad)
    albedo = _fill(g, .51, .50, .48) * (1 + .055 * broad + .12 * aggregate + .055 * fine - .065 * pits)[..., None]
    height = .00045 * broad + .0011 * aggregate + .00028 * fine - .00055 * pits
    rough = .78 - .055 * dense + .045 * aggregate + .018 * fine
    return albedo, height, rough, .25, None


def road_paint(g):
    """Dry road-marking film with restrained abrasion and mineral micro-relief.

    Artistic estimates at the existing four-metre physical tile scale. Broad
    wear remains resolved in fixtures; mineral relief fades below texel scale.
    The neutral base is tinted by the marking geometry, not by a baked colour.
    """
    broad = g.fbm(9, 13, 1100, 3, .55)
    scuff = g.fbm(36, 15, 1101, 3, .55)
    worn = smoothstep(-.05, .48, .65 * broad + .65 * scuff)
    weight = float(np.clip((.026 - g.texel) / .018, 0, 1))
    cells = min(220, max(1, g.n // 3))
    mineral = weight * g.fbm(cells, cells, 1102, 1)
    exposed = smoothstep(.18, .54, -mineral) * worn
    albedo = _fill(g, .81, .81, .81) * (1 - .30 * worn - .24 * exposed + .10 * mineral)[..., None]
    height = .00018 * broad + .00055 * mineral * (1 - .35 * worn) - .0003 * exposed
    rough = np.clip(.64 + .19 * worn + .04 * mineral, .55, .93)
    return albedo, height, rough, .3, None


RECIPES = {"painted-boards": painted_boards, "timber": timber, "painted-steel": painted_steel, "corrugated": corrugated,
           "concrete": concrete, "roofing": roofing, "masonry": masonry, "metal": metal, "moulded": moulded,
           "brick": brick, "solar": solar, "foliage": foliage, "asphalt": asphalt, "facade-coating": facade_coating, "coated-aluminium": coated_aluminium, "brushed-stainless": brushed_stainless, "concrete-paving": concrete_paving, "road-paint": road_paint}
