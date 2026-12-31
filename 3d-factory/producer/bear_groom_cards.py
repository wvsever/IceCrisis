"""PB-08 guard-hair card geometry, independent of Blender and the rig."""
import numpy as np


def card_rows(p, n, f, side, length, rise, width, segments):
    """Return paired left/right edges along each card in author rest space.

    Inputs use the producer's existing unit normal/tangent frame and metres;
    length, rise and width are N-by-1 arrays. The root is tapered and both
    edges are buried relative to the sampled tangent plane, even at high roll.
    This is a local-plane guarantee, not a curved-mesh intersection test.
    The upper half keeps the previous profile and tip position.
    """
    root_scale = .55
    old_depth = .06 * length
    edge_lift = .5 * width * root_scale * np.abs(np.sum(n * side, axis=1, keepdims=True))
    extra_depth = np.maximum(0, edge_lift + .015 * length - old_depth)
    rows = []
    for s in np.linspace(0, 1, segments + 1):
        # Fade the additional burial before mid-card; no tip displacement.
        fade = max(1 - 2 * s, 0) ** 2
        middle = p + length * (f * s * np.sqrt(1 - rise ** 2)
                               + n * (rise * (1.75 * s - .85 * s ** 2) - .06))
        middle = middle - [0, 1, 0] * length * .10 * s ** 2 - n * extra_depth * fade
        taper = (root_scale + (1 - root_scale) * min(s / .35, 1)) * (1 - .35 * s)
        for m in (-.5, .5):
            rows.append(middle + side * width * m * taper)
    return rows
