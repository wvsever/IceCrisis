"""Rest-space anatomical locality for the existing bear skin influences.

No new joints, morph targets, animation channels or runtime shader features.
"""
import numpy as np

from core import smoothstep


def segment_distance(vertices, head, tail):
    axis = tail - head
    t = np.clip((vertices - head) @ axis / (axis @ axis), 0., 1.)
    return np.linalg.norm(vertices - head - t[:, None] * axis, axis=1)


def isolate_distal_weights(vertices, names, weights, bones):
    """Keep distinct distal limbs local, with a continuous fade into the trunk.

    Select the nearest fore/hind chain on the vertex's own side using the
    actual rest landmarks, rather than the surface's triangle ordering.
    The band dimensions are author-space weighting parameters, not measured
    polar bear joint ranges. Ambiguous central vertices retain their weights.
    """
    result = weights.copy()
    # Full correction below 14 cm; blend out by 26 cm to preserve the
    # shoulder/hip soft tissue and gradual attachment to the trunk.
    height = smoothstep(.26, .14, vertices[:, 1])
    lateral = smoothstep(.008, .035, np.abs(vertices[:, 0]))
    for side, sign in (("L", 1), ("R", -1)):
        rows = np.flatnonzero((sign * vertices[:, 0] > 0) & (height > 0) & (lateral > 0))
        if not len(rows):
            continue
        points = vertices[rows]
        chains = [tuple(n + "." + side for n in group) for group in
                  (("upperarm", "forearm", "paw", "fingers"),
                   ("thigh", "shin", "foot", "toes"))]
        distances = [np.stack([segment_distance(points, *bones[n][:2]) for n in group], axis=1)
                     for group in chains]
        closest = [d.min(axis=1) for d in distances]
        for i, group in enumerate(chains):
            # Leave ambiguous fore/hind boundaries untouched, and smoothly
            # strengthen the constraint as the nearest chain becomes clear.
            confidence = smoothstep(0., .045, closest[1-i] - closest[i])
            strength = height[rows] * lateral[rows] * confidence
            chosen = np.flatnonzero(strength > 0)
            if not len(chosen):
                continue
            idx = rows[chosen]
            allowed = np.array([names.index(n) for n in group])
            # Both chain strengths cannot be positive at the same vertex.
            local = result[idx].copy()
            mask = np.ones(len(names), dtype=bool)
            mask[allowed] = False
            local[:, mask] *= (1. - strength[chosen, None])
            total = local.sum(axis=1)
            missing = total <= 1e-12
            if missing.any():
                # Fully isolated vertex had no retained local weight. Attach
                # to its nearest existing segment, never an unrelated limb.
                local[missing] = 0.
                nearest = distances[i][chosen[missing]].argmin(axis=1)
                local[np.flatnonzero(missing), allowed[nearest]] = 1.
                total[missing] = 1.
            result[idx] = local / total[:, None]
    return result
