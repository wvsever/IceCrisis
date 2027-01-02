"""Solar roofs, their trim and rain pipes."""
import numpy as np
from ..houses_snow import cut, noise, smooth
from . import worn


def solar_modules(k, long, way, columns, rows, length, frame):
    """Framed modules in the plane of a slope: x along the ridge, z down the slope. The grid stays at LOD1, LOD2 has one sheet."""
    n = columns; w, h = (long - .5) / n, length
    x0, z0 = -long / 2 + .25, .12
    if k.detail == 2:
        with k.using(snow=.10):
            k.panel((x0, .075, z0 + rows * h), (x0 + n * w, .075, z0 + rows * h), (x0, .075, z0), "solar", (1, 1, 1), .1)
        return
    if k.detail == 1:                                           # one sheet behind the glass gives the dark grid
        k.panel((x0, .073, z0 + rows * h), (x0 + n * w, .073, z0 + rows * h), (x0, .073, z0), *frame)
    for r in range(rows):
        for i in range(n):
            x, z = x0 + w * i, z0 + h * r
            if k.detail == 0:
                k.box((x + w / 2, .095, z + h / 2), (w - .018, .035, h - .018), *frame, skip="-y")
            inset, y = (.027, .114) if k.detail == 0 else (.024, .079)
            tone = k.rand(f"cell{way}{r}{i}", .85, 1.15)
            with k.using(snow=.08):
                k.panel((x + inset, y, z + h - inset), (x + w - inset, y, z + h - inset), (x + inset, y, z + inset), "solar", (tone, tone, tone), .1)


def solar_roof(k, x0, x1, middle, run, eave, ridge, columns, rows, length, covering, trim, snow, ice=.55):
    """A gable roof under solar modules, with gutters and a ridge. Snow stays at the eaves and the ridge only, and icicles hang along the eaves."""
    slope = np.hypot(run, ridge - eave); pitch = np.degrees(np.arctan2(ridge - eave, run))
    for way in (1, -1):
        # A frame that lies in the slope: x along the ridge, z down the slope, y out of it.
        with k.at(((x0 + x1) / 2, ridge, middle), yaw=0 if way > 0 else 180), k.at(pitch=pitch):
            long = x1 - x0; lower = slope + .22
            k.box((0, -.02, lower / 2), (long, .16, lower), *covering)
            if k.detail < 2:
                k.box((0, .02, lower + .05), (long, .14, .12), *worn(trim, .1))       # gutter
            solar_modules(k, long, way, columns, rows, length, trim)
            m = ((84, 26), (26, 9), (9, 4))[k.detail]; X, Z = np.meshgrid(np.linspace(-long / 2, long / 2, m[0]), np.linspace(lower + .1, 0, m[1]))
            big, mid = noise(k, f"roof{way}", X / 3.3 + 50, Z / 2.6 + 50), noise(k, f"roofs{way}", X / .8 + 50, Z / .7 + 50)
            line = snow + .08 * (big - .5) * 2; much = np.maximum(smooth(line - .035, line + .07, Z / lower), smooth(.055 + .035 * mid, .015, Z / lower)) * (.06 + .10 * big + .045 * mid)
            edge = np.minimum(np.minimum(X + long / 2, long / 2 - X), np.minimum(Z + 9, lower + .1 - Z)); much = much * np.sqrt(np.clip(edge / .25, 0, 1)) - .03
            base = np.stack([X, 0 * X + .07, Z], -1); cut(k, base + np.stack([0 * X, much + .03, 0 * X], -1), base, much)
            k.icicles((-long / 2, .0, lower + .1), (long / 2, .0, lower + .1), ice, f"ice{way}", .12, .5)
    k.cylinder((x0, ridge + .03, middle), (x1, ridge + .03, middle), .09, *covering, (8, 5, 3)[k.detail])


def fascia_and_verge(k, x0, x1, gable, near, far, eave, ridge, finish):
    """Dark flashing: level under both eaves from x0 to x1, and along both slopes of the gable at `gable`."""
    for z, sign in ((near, -1), (far, 1)):
        k.box(((x0 + x1) / 2, eave - .035, z + sign * .035), (x1 - x0, .13, .11), *finish)
    for z in (near, far):
        k.beam((gable + .035, eave + .025, z), (gable + .035, ridge + .025, (near + far) / 2), .075, .12, *finish, up=(1, 0, 0))


def downpipe(k, path, radius, pipe, bracket, collars=(), sides=(10, 5)):
    """A bent rain pipe; `collars` are (x, y, z, wall) with the wall that carries each bracket. Nothing at LOD2, no collars at LOD1."""
    if k.detail == 2:
        return
    k.pipe(path, radius, *pipe, sides[k.detail])
    if k.detail == 0:
        for x, y, z, wall in collars:
            k.box((x, y, (z + wall) / 2), (.075, .055, z - wall + .018), *bracket)
            k.cylinder((x, y - .018, z), (x, y + .018, z), radius + .01, *bracket, 10)
