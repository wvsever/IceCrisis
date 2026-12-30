"""PB-04 DEV: reduce the exposed raised orbital rim without changing the blink seam.

The conservative radial correction is an artistic hypothesis from PR #707
face renders, not a measured Frost-specific anatomical parameter.
"""
import numpy as np

# Existing eye_rim() is seven concentric rows, including the duplicate seam.
# Keep both innermost rows and the buried outer attachment exactly unchanged.
RELIEF_M = np.array([0., 0., .00020, .00050, .00075, .00055, 0.])


def refine(vertices, triangles, center, eye_radius, segments):
    v = np.asarray(vertices, dtype=float)
    t = np.asarray(triangles)
    center = np.asarray(center, dtype=float)
    if (segments < 8 or v.shape != (7 * (segments + 1), 3)
            or center.shape != (3,) or not np.isfinite(v).all()
            or not np.isfinite(center).all() or not np.isfinite(eye_radius)
            or eye_radius <= 0):
        raise ValueError("Unexpected orbital rim geometry")
    if (t.ndim != 2 or t.shape[1] != 3 or not len(t)
            or not np.issubdtype(t.dtype, np.integer)
            or t.min() < 0 or t.max() >= len(v)):
        raise ValueError("Invalid orbital rim triangles")
    d = (v - center).reshape(7, segments + 1, 3)
    r = np.linalg.norm(d, axis=-1)
    if np.any(r <= 0):
        raise ValueError("Invalid radial envelope")
    # Keep above the producer's maximum corneal bulge (4.5% of radius),
    # with a 0.115 mm clearance for the standard 13 mm eye. Never push
    # a vertex further outward just to satisfy the bound.
    floor = eye_radius * 1.045 + .000115
    relief = np.minimum(RELIEF_M[:, None], np.maximum(r - floor, 0.))
    out = v.copy()
    active = relief.ravel() > 0
    out[active] = (center + d * (1 - relief / r)[..., None]).reshape(-1, 3)[active]
    old = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    new = np.cross(out[t[:, 1]] - out[t[:, 0]], out[t[:, 2]] - out[t[:, 0]])
    if (np.any(np.linalg.norm(new, axis=1) <= 1e-12)
            or np.any(np.sum(old * new, axis=1) <= 0)):
        raise ValueError("Orbital rim correction would collapse or reverse a triangle")
    return out


def wrap(original, center, eye_radius, normals):
    """Preserve UVs, winding and topology; recompute smooth normals."""
    def eye_rim(segments=32):
        v, t, uv, _ = original(segments)
        out = refine(v, t, center, eye_radius, segments)
        return out, t, uv, normals(out, t)
    return eye_rim
