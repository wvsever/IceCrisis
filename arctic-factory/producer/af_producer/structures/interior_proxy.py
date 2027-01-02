"""Inexpensive fictional interior cues for opaque exterior glazing.

No room geometry, transmission or real-building reconstruction is implied.
Use the existing glass surface and vertex tint/emission contract in both
the CPU and runtime renderers. Coordinates are local to the outward wall.
"""
import numpy as np


def window_proxy(k, u0, v0, u1, v1, z, *, lit, key, palette=None, grid=7):
    """Replace one rectangular pane, without moving its plane or outline.

    A bounded grid gives a shadowed reveal, a lighter ceiling and a low
    furnishing silhouette; a seeded lateral shift avoids identical panes.
    The medium LOD retains just the average colour and emission. The optional
    palette is linear RGB; lit is a normalized illumination weight.
    """
    if not u0 < u1 or not v0 < v1:
        raise ValueError("window proxy needs positive width and height")
    if not 0 <= lit <= 1 or grid not in (5, 7):
        raise ValueError("invalid illumination or grid size")
    n = grid if k.detail == 0 else 2
    U, V = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n))
    shift = k.rand((key, "interior-centre"), .32, .68)
    edge = np.minimum.reduce((U, 1 - U, V, 1 - V))
    reveal = .72 + .28 * np.clip(edge * 8, 0, 1)
    ceiling = .14 * np.exp(-((V - .77) / .20) ** 2)
    furnishing = .22 * np.exp(-((V - .22) / .16) ** 2 - ((U - shift) / .25) ** 2)
    pool = np.exp(-((U - shift) / .40) ** 2 - ((V - .72) / .40) ** 2)
    if lit:
        base = np.array((.66, .55, .40) if palette is None else palette)
        tone = base * (reveal * (.84 + ceiling - furnishing + .12 * pool))[..., None]
        emission = lit * reveal * (.30 + .25 * pool - .10 * furnishing)
    else:
        base = np.array((.095, .115, .135) if palette is None else palette)
        tone = base * (reveal * (.85 + ceiling - furnishing))[..., None]
        emission = np.zeros_like(U)
    if k.detail:
        # Keep distant panes subdued rather than switching to a solid orange glow.
        tone[:] = base * (.85 if lit else .78)
        emission[:] = .36 * lit
    p = np.stack((u0 + (u1 - u0) * U, v0 + (v1 - v0) * V,
                  np.full_like(U, z)), axis=-1).reshape(-1, 3)
    i = np.arange(n * n).reshape(n, n)
    q = np.stack((i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]), axis=-1).reshape(-1, 4)
    tri = np.concatenate((q[:, [0, 1, 2]], q[:, [0, 2, 3]]))
    k.add(p, tri, np.broadcast_to((0., 0., 1.), p.shape),
          p[:, :2] * (1, -1), "glass", np.clip(tone.reshape(-1, 3), 0, 1), emission.ravel())
