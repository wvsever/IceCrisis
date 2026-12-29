"""Original DEV-only shoulder skin correction; no new joints or clip changes."""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def segment_distance(p, head, tail):
    axis = tail-head
    t = np.clip((p-head) @ axis / (axis @ axis), 0., 1.)
    return np.linalg.norm(p-head-t[:, None]*axis, axis=1)


def correction_strength(vertices, bones, side):
    """Compact A1-space shoulder envelope derived from actual rest landmarks."""
    m = 1 if side == "L" else -1
    head, joint, _ = bones["scapula."+side]
    _, elbow, _ = bones["upperarm."+side]
    scale = np.linalg.norm(head-joint)
    # Express mask dimensions relative to existing scapula length. These are
    # provisional artistic weights, not adult biological measurements.
    lateral = smooth(.25, .65, m*vertices[:, 0]/abs(joint[0]))
    height = (smooth(elbow[1], joint[1]-.35*scale, vertices[:, 1])
              * smooth(head[1]+.75*scale, head[1]+.20*scale, vertices[:, 1]))
    distance = np.minimum(segment_distance(vertices, head, joint),
                          segment_distance(vertices, joint, elbow))
    return lateral*height*smooth(1.05, .40, distance/scale)


def correct(vertices, names, weights, bones, limit):
    """Remove unrelated limb pull only on the lateral shoulder.

    Keep established same-side chest/scapula/arm ratios. Transfer removed
    influence to these existing joints, preserving other anatomical weights.
    The final four-weight reduction is applied only to changed rows.
    """
    v, w = np.asarray(vertices, float), np.asarray(weights, float)
    if (v.ndim != 2 or v.shape[1] != 3 or w.shape != (len(v), len(names))
            or len(set(names)) != len(names) or not np.isfinite(v).all()
            or not np.isfinite(w).all() or (w < 0).any()
            or not np.allclose(w.sum(axis=1), 1., atol=1e-6, rtol=0)):
        raise ValueError("invalid shoulder skin input")
    out = w.copy()
    witness = {}
    for side, other in (("L", "R"), ("R", "L")):
        receivers = [names.index(n) for n in
                     ("chest", "scapula."+side, "upperarm."+side)]
        donors = [names.index(n) for n in
                  [base+"."+other for base in ("scapula", "upperarm", "forearm", "paw", "fingers")]
                  + [base+"."+s for s in ("L", "R")
                     for base in ("ham", "thigh", "shin", "foot", "toes")]]
        strength = correction_strength(v, bones, side)
        removed = w[:, donors]*strength[:, None]
        total = removed.sum(axis=1)
        rows = np.flatnonzero(total > 1e-12)
        if len(rows):
            local = out[rows].copy()
            local[:, donors] -= removed[rows]
            shares = local[:, receivers].copy()
            sums = shares.sum(axis=1)
            absent = sums <= 1e-12
            shares[absent] = [1., 0., 0.]
            shares /= shares.sum(axis=1, keepdims=True)
            local[:, receivers] += total[rows, None]*shares
            out[rows] = limit(local)
        before = w[:, donors].sum(axis=1)
        after = out[:, donors].sum(axis=1)
        witness[side] = {"affected_vertices": int(len(rows)),
                         "removed_weight_before_limit_sum": float(total.sum()),
                         "foreign_weight_before_sum_on_affected": float(before[rows].sum()),
                         "foreign_weight_after_sum_on_affected": float(after[rows].sum())}
    return out, witness
