"""Inspect the actual master's UV payload without counting seam duplicates."""
import numpy as np


def decode_groom(vertex_count, loop_vertices, extra_a, extra_b):
    """ExtraA/ExtraB are Blender loop UVs; exporter flips the V coordinate."""
    loop_vertices = np.asarray(loop_vertices)
    a, b = np.asarray(extra_a, float), np.asarray(extra_b, float)
    if (vertex_count <= 0 or loop_vertices.ndim != 1
            or not np.issubdtype(loop_vertices.dtype, np.integer)
            or a.shape != (len(loop_vertices), 2) or b.shape != a.shape
            or not np.isfinite(a).all() or not np.isfinite(b).all()
            or np.any(loop_vertices < 0) or np.any(loop_vertices >= vertex_count)):
        raise ValueError("Invalid groom loop payload")
    payload = np.column_stack((a[:, 0], 1 - a[:, 1], b[:, 0], 1 - b[:, 1]))
    indices, first = np.unique(loop_vertices, return_index=True)
    if not np.array_equal(indices, np.arange(vertex_count)):
        raise ValueError("Missing groom vertex payload")
    values = payload[first]
    if not np.allclose(payload, values[loop_vertices], atol=1e-6, rtol=0):
        raise ValueError("Inconsistent groom payload at UV seam")
    if np.any(values[:, 3] < -1e-6) or np.any(values[:, 3] > 1 + 1e-6):
        raise ValueError("Dry clumping outside [0,1]")
    return values[:, :3], np.clip(values[:, 3], 0, 1)


def regional_stats(p, tip, clump):
    """Coarse fixed export-space bins, not anatomical landmark segmentation."""
    p, tip, clump = np.asarray(p), np.asarray(tip), np.asarray(clump)
    if (p.ndim != 2 or p.shape[1] != 3 or tip.shape != p.shape
            or clump.shape != (len(p),) or not np.isfinite(p).all()
            or not np.isfinite(tip).all() or not np.isfinite(clump).all()
            or np.any(clump < 0) or np.any(clump > 1)):
        raise ValueError("Invalid groom sample")
    _, y, z = p.T
    paws = y < .14
    face = ~paws & (z > .39)
    neck = ~(paws | face) & (y >= .42) & (z > .12)
    trunk = ~(paws | face | neck) & (y >= .32)
    upper = trunk & (y >= .53)
    masks = {"face": face, "neck": neck, "upper-trunk": upper,
             "lower-trunk": trunk & ~upper,
             "limbs": ~(paws | face | neck | trunk), "paws": paws}
    length = np.linalg.norm(tip, axis=1)
    result = {}
    for name, mask in masks.items():
        v = length[mask]
        if not len(v):
            raise ValueError("Empty regional sample: " + name)
        result[name] = {"vertices": int(len(v)), "zeroTips": int(np.count_nonzero(v <= 1e-6)),
                        "tipLengthP05P50P95Max": np.percentile(v, [5, 50, 95, 100]).tolist(),
                        "meanDryClumping": float(clump[mask].mean())}
    return result
