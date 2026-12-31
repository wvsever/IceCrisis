"""Exact bear-specific value noise using modular uint32 lattice arithmetic.

The reference in core.py remains unchanged for all other producers.
"""
import numpy as np

from core import noise as reference_noise


def noise(p, seed=0):
    """Match core.noise while reusing the three lattice products per point.

    The reference masks each hash stage to 32 bits; unsigned overflow is
    therefore exactly its modulo-2**32 arithmetic. Keep the eight-corner
    iteration, float32 interpolation and accumulation order unchanged.
    """
    p = np.asarray(p, np.float32)
    if p.ndim == 1:
        # Preserve the reference's scalar NumPy promotion behaviour.
        return reference_noise(p, seed)
    base = np.floor(p)
    f = p - base
    f = f * f * (3 - 2 * f)
    i = base.astype(np.int32).astype(np.uint32)
    h0 = (i[..., 0] * np.uint32(374761393)
          + i[..., 1] * np.uint32(668265263)
          + i[..., 2] * np.uint32(2147483647)
          + np.uint32((int(seed) * 1274126177) & 0xffffffff))
    out = 0
    for cx in (0, 1):
        wx = f[..., 0] if cx else 1 - f[..., 0]
        for cy in (0, 1):
            wy = f[..., 1] if cy else 1 - f[..., 1]
            for cz in (0, 1):
                wz = f[..., 2] if cz else 1 - f[..., 2]
                offset = np.uint32(cx * 374761393 + cy * 668265263 + cz * 2147483647)
                h = h0 + offset
                h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
                h = (h ^ (h >> np.uint32(16))) * np.uint32(1103515245)
                v = ((h ^ (h >> np.uint32(15))) & np.uint32(0xffff)).astype(np.float32) / 32767.5 - 1
                out = out + wx * wy * wz * v
    return out


def fbm(p, octaves=4, seed=0, gain=.5, lacunarity=2.03):
    """Same octave progression and accumulation as core.fbm."""
    p = np.asarray(p, np.float32)
    total, amp, norm = 0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * noise(p, seed + 17 * o)
        norm += amp
        amp *= gain
        p = p * lacunarity + 11.3
    return total / norm
