"""Decode the existing af-structure water-exposure contract at vertices.

The packed blue byte contains a 7-bit level and the low land bit. Upright
faces instead carry height and glass carries pane dimensions. No new mesh
contract or environmental simulation is introduced.
"""
import numpy as np
from .surfaces import INDEX


def water_exposure(mask, normals):
    """Float32 water exposure for Blender's derived POINT attribute."""
    code = mask[:, 2].astype(np.uint8)
    level = (code >> 1).astype(np.float32) / np.float32(127)
    surface = mask[:, 3]
    eligible = ((code & 1) == 0) & (normals[:, 1].astype(np.float32) >= np.float32(.45))
    for name in ("glass", "ice", "snow"):
        eligible &= surface != INDEX[name]
    return np.where(eligible, level, np.float32(0)).astype(np.float32)
