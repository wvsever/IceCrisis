"""DEV-only carpal/hock skin transition; preserves rig and gameplay."""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def segment_distance(p, a, b):
    axis = b-a
    t = np.clip((p-a) @ axis / (axis @ axis), 0., 1.)
    return np.linalg.norm(p-a-t[:, None]*axis, axis=1)


def regions(vertices, bones):
    """Return mutually exclusive, compact A1-space joint envelopes."""
    chains = {}
    for side in ("L", "R"):
        for end, names in (("F", ("forearm", "paw")), ("H", ("shin", "foot"))):
            lower, paw = (n+"."+side for n in names)
            a, joint, _ = bones[lower]
            _, b, _ = bones[paw]
            chains[end+side] = (lower, paw, a, joint, b)
    distances = np.stack([np.minimum(segment_distance(vertices, a, j),
                                     segment_distance(vertices, j, b))
                          for _, _, a, j, b in chains.values()], axis=1)
    for i, (key, (lower, paw, a, j, b)) in enumerate(chains.items()):
        incoming, outgoing = j-a, b-j
        size = min(np.linalg.norm(incoming), np.linalg.norm(outgoing))
        if not np.isfinite(size) or size <= 1e-8:
            raise ValueError("degenerate distal joint")
        side = 1 if key[-1] == "L" else -1
        radius = np.linalg.norm(vertices-j, axis=1)/size
        # Midline, contact sole and ambiguous chain boundaries are protected.
        local = smooth(.95, .40, radius)
        lateral = smooth(.15, .55, side*vertices[:, 0]/abs(j[0]))
        sole = smooth(b[1]+.08*size, b[1]+.32*size, vertices[:, 1])
        other = np.min(np.delete(distances, i, axis=1), axis=1)
        confidence = smooth(0., .20*size, other-distances[:, i])
        mask = local*lateral*sole*confidence
        # Bisector separates proximal and distal sides continuously even
        # when the existing wrist/hock is bent in rest space.
        axis = incoming/np.linalg.norm(incoming)+outgoing/np.linalg.norm(outgoing)
        norm = np.linalg.norm(axis)
        if norm <= 1e-8:
            raise ValueError("ambiguous distal bend")
        coordinate = (vertices-j) @ (axis/norm)/size
        share = smooth(-.40, .40, coordinate)
        yield key, lower, paw, mask, share


def correct(vertices, names, weights, bones, eligible):
    """Redistribute only existing adjacent-joint mass; no influence eviction.

    Skip a row if adding an adjacent joint would exceed four influences.
    Preserve all other weights, existing toe influences and protected rows.
    """
    v, w = np.asarray(vertices, float), np.asarray(weights, float)
    eligible = np.asarray(eligible, bool)
    if (v.ndim != 2 or v.shape[1] != 3 or w.shape != (len(v), len(names))
            or eligible.shape != (len(v),) or len(set(names)) != len(names)
            or not np.isfinite(v).all() or not np.isfinite(w).all()
            or (w < 0).any() or (np.count_nonzero(w, axis=1) > 4).any()
            or not np.allclose(w.sum(axis=1), 1., atol=1e-6, rtol=0)):
        raise ValueError("invalid distal skin input")
    out = w.copy()
    counts = np.count_nonzero(w, axis=1)
    report = {}
    for key, lower, paw, mask, share in regions(v, bones):
        i, j = names.index(lower), names.index(paw)
        pair = w[:, i]+w[:, j]
        proposed = (1-mask)*w[:, j]+mask*pair*share
        delta = proposed-w[:, j]
        # Never introduce export-pruned traces or evict an unrelated joint.
        valid = eligible & (mask > 0) & (np.abs(delta) > 1e-12)
        slots = counts-(w[:, i]>0).astype(int)-(w[:, j]>0).astype(int)
        a, b = pair-proposed, proposed
        safe = ((slots+(a>0).astype(int)+(b>0).astype(int) <= 4)
                & ((a == 0) | (a >= .004)) & ((b == 0) | (b >= .004)))
        rows = valid & safe
        out[rows, i], out[rows, j] = a[rows], b[rows]
        report[key] = {"changed_vertices": int(rows.sum()),
                       "skipped_export_or_slots": int((valid & ~safe).sum()),
                       "max_pair_transfer": float(np.max(np.abs(delta[rows]), initial=0.))}
    return out, report


def skin_points(vertices, names, weights, bones, pose):
    """CPU linear blend in R coordinates, matching rigid bone transforms."""
    result = np.zeros_like(vertices, dtype=float)
    for i, name in enumerate(names):
        rows = weights[:, i] > 0
        if rows.any():
            transformed = (vertices[rows]-bones[name][0]) @ pose.rot[name].T + pose.pos[name]
            result[rows] += weights[rows, i, None]*transformed
    return result


def area_metrics(rest, posed, tri):
    """Triangle area ratios; diagnostics, not calibrated anatomical limits."""
    def areas(v):
        a,b,c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]
        return np.linalg.norm(np.cross(b-a,c-a),axis=1)
    base = areas(rest)
    valid = base > 1e-12
    if not valid.any():
        return {"triangles": 0, "degenerate_rest": int(len(base))}
    ratio = areas(posed)[valid]/base[valid]
    return {"triangles": int(valid.sum()), "degenerate_rest": int((~valid).sum()),
            "min_area_ratio": float(ratio.min()),
            "p05_area_ratio": float(np.quantile(ratio,.05)),
            "p95_area_ratio": float(np.quantile(ratio,.95)),
            "max_area_ratio": float(ratio.max())}
