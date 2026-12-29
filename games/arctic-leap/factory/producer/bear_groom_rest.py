"""Transport authored grooming through a shared author-to-export rest map."""
import numpy as np


def export_tips(p, tip, reach):
    """Map the actual root and endpoint, not just the root or a unit vector.

    Keep zero-length and untouched-region payloads exactly unchanged.
    Inputs and results are in metres, in the producer's common axis frame.
    """
    p, tip = np.asarray(p, dtype=float), np.asarray(tip, dtype=float)
    endpoint = p + tip
    return tip + ((reach(endpoint) - endpoint) - (reach(p) - p))


def export_normals(p, normal, reach, step=1e-5):
    """Transport surface normals by the inverse transpose of the local map.

    Differentiate displacement with centred differences (metres), so the
    identity region stays exact. Fail on a folded/degenerate map rather than
    baking a misleading normal. The caller supplies the shared rig map.
    """
    p, normal = np.asarray(p, dtype=float), np.asarray(normal, dtype=float)
    if p.ndim != 2 or p.shape[1] != 3 or normal.shape != p.shape:
        raise ValueError("groom positions and normals must be N x 3")
    if not np.isfinite(step) or step <= 0:
        raise ValueError("invalid rest-map differentiation step")
    axes = np.eye(3) * step
    columns = []
    for axis in axes:
        a, b = p + axis, p - axis
        columns.append(((reach(a) - a) - (reach(b) - b)) / (2 * step))
    jac = np.stack(columns, axis=-1) + np.eye(3)
    if not np.isfinite(jac).all() or np.any(np.linalg.det(jac) <= 1e-8):
        raise ValueError("groom rest map is folded or singular")
    mapped = np.linalg.solve(jac.swapaxes(-1, -2), normal[..., None])[..., 0]
    norm = np.linalg.norm(mapped, axis=1, keepdims=True)
    if not np.isfinite(norm).all() or np.any(norm <= 1e-8):
        raise ValueError("invalid transported groom normal")
    return mapped / norm
