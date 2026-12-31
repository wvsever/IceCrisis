"""FR2-08 DEV: align one-sided guard-card winding with authored coat normals.

Only triangle corner order changes. UVs are per corner, not per vertex.
"""
import hashlib
import numpy as np


def digest(a):
    a = np.ascontiguousarray(a)
    return hashlib.sha256(a.tobytes()).hexdigest()


def alignment(vertices, triangles, normals):
    v, t, n = map(np.asarray, (vertices, triangles, normals))
    if (v.ndim != 2 or v.shape[1] != 3 or n.shape != v.shape
            or t.ndim != 2 or t.shape[1] != 3 or not len(t)
            or not np.issubdtype(t.dtype, np.integer)
            or t.min() < 0 or t.max() >= len(v)
            or not np.isfinite(v).all() or not np.isfinite(n).all()):
        raise ValueError("Invalid card arrays")
    cross = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    area = np.linalg.norm(cross, axis=1)
    reference = n[t].mean(axis=1)
    length = np.linalg.norm(reference, axis=1)
    if np.any(area <= 1e-14) or np.any(length <= 1e-8):
        raise ValueError("Degenerate card triangle or shading normal")
    dot = np.sum(cross * reference, axis=1) / (area * length)
    if not np.isfinite(dot).all() or np.any(np.abs(dot) <= 1e-4):
        raise ValueError("Ambiguous guard-card orientation")
    return dot


def orient(vertices, triangles, corner_uv, normals, enabled):
    t, uv = np.asarray(triangles), np.asarray(corner_uv)
    before = alignment(vertices, t, normals)
    if uv.shape != (3 * len(t), 2) or not np.isfinite(uv).all():
        raise ValueError("Invalid per-corner UVs")
    # This experiment is specifically the systematic v4 inversion. Mixed or
    # already-correct source is a different baseline and must be reconciled.
    if not np.all(before < 0):
        raise ValueError("Expected uniformly reversed v4 card winding")
    if enabled:
        out = t[:, [0, 2, 1]]
        out_uv = uv.reshape(-1, 3, 2)[:, [0, 2, 1], :].reshape(-1, 2)
    else:
        out, out_uv = t, uv
    after = alignment(vertices, out, normals)
    if enabled and not np.all(after > 0):
        raise ValueError("Correction did not orient every triangle")
    return out, out_uv, {
        "triangles": len(t), "reversedBefore": int(np.count_nonzero(before < 0)),
        "reversedAfter": int(np.count_nonzero(after < 0)),
        "minBefore": float(before.min()), "maxBefore": float(before.max()),
        "minAfter": float(after.min()), "maxAfter": float(after.max()),
        "positionsSha256": digest(vertices), "normalsSha256": digest(normals),
        "originalTrianglesSha256": digest(t), "originalCornerUVSha256": digest(uv),
        "outputTrianglesSha256": digest(out), "outputCornerUVSha256": digest(out_uv),
    }


def wrap(locks, enabled, records):
    def generate(*args, **kwargs):
        v, t, uv, n, w = locks(*args, **kwargs)
        corrected, mapped, witness = orient(v, t, uv, n, enabled)
        witness["weightsSha256"] = digest(w)
        records.append(witness)
        return v, corrected, mapped, n, w
    return generate
