"""Original procedural paw-pad material, independent of global fur shading.

Inputs are existing model-space points in metres. Only PAD texels call this
function; no mesh displacement, contact physics or runtime shader dependency.
"""
import numpy as np

from bear_rig import ANKLE, FORE_OUT, HIND_OUT, WRIST
from core import fbm, noise, smoothstep


def paw_coordinates(p):
    """Return mirrored paw-local X/Z and fore/hind classification.

    Fore and hind sole islands are well separated in the current rest layout.
    Reconcile this mapping if the adult rig moves the attachment landmarks.
    """
    p = np.asarray(p, dtype=float)
    front = np.abs(p[:, 2] - WRIST[2]) < np.abs(p[:, 2] - ANKLE[2])
    pivot = np.where(front[:, None], WRIST, ANKLE)
    angle = np.where(front, FORE_OUT, HIND_OUT)
    x, z = np.abs(p[:, 0]) - pivot[:, 0], p[:, 2] - pivot[:, 2]
    c, s = np.cos(angle), np.sin(angle)
    return np.stack([c * x - s * z, s * x + c * z], axis=1), front


def papillae(uv, pitch=.0028):
    """Rounded, irregular low bumps with continuous intervening grooves.

    Jittered cell centres and radii avoid a perfect checkerboard. Evaluate
    neighbouring cells so changing cell boundaries cannot introduce seams.
    Pitch is an authored texture scale, not a zoological measurement.
    """
    uv = np.asarray(uv, dtype=float) / pitch
    base = np.floor(uv)
    bump = np.zeros(len(uv))
    for ix in (-1, 0, 1):
        for iz in (-1, 0, 1):
            cell = base + [ix, iz]
            key = np.column_stack([cell, np.zeros(len(cell))])
            jitter = np.stack([noise(key, 81), noise(key, 82)], axis=1)
            center = cell + .5 + .18 * jitter
            radius = .43 + .06 * noise(key, 83)
            distance = np.linalg.norm(uv - center, axis=1) / radius
            # Rounded tops, flat groove floor and zero slope at their seam.
            profile = smoothstep(1., 0., distance)
            bump = np.maximum(bump, profile)
    return bump


def pad_material(p):
    """Return dark matte sRGB, roughness and normal-bake height in metres."""
    uv, front = paw_coordinates(p)
    bumps = papillae(uv)
    local = np.column_stack([uv[:, 0], np.zeros(len(uv)), uv[:, 1]])
    mottling = fbm(local * 85, 2, 84)
    # The existing hind-only heel cushion has a separate subdued contact
    # variation. This is artistic differentiation, not measured wear.
    heel = (~front) * smoothstep(.039, .015, uv[:, 1])
    shade = .91 + .14 * bumps + .12 * mottling - .08 * heel
    color = np.array([.245, .218, .202]) * shade[:, None]
    rough = np.clip(.92 - .09 * bumps + .025 * mottling + .025 * heel, .80, .97)
    relief = .00034 * bumps + .000045 * mottling
    return np.clip(color, 0, 1), rough, relief
