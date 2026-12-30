"""PB-08 DEV: reduce broad, rolled silhouette tufts without changing roots or ABI."""
import numpy as np


def smooth(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def finer_rows(base_rows, p, n, f, side, length, rise, width, segments):
    """Wrap the existing anchored card geometry; all coordinates are author rest.

    Keep selection, topology, skin weights, UVs and authored shell vectors.
    Narrow exposed body cards more than the ventral fringe; reduce roll and
    taper tips. Preserve centreline length/rise to isolate width/roll effects.
    Coefficients are experimental art controls, not measured hair morphology.
    """
    exposed = smooth(-.65, .25, n[:, 1:2])
    width_factor = .72 - .14 * exposed
    # Compress only the normal component of roll; preserve its sign and the
    # tangential direction. This keeps both sides of the card well-defined.
    normal_part = np.sum(side*n, axis=1, keepdims=True)*n
    flattened = side - .45*normal_part
    flattened /= np.linalg.norm(flattened, axis=1, keepdims=True)
    rows = base_rows(p, n, f, flattened, length, rise, width*width_factor, segments)
    # Symmetric taper leaves the actual row centre untouched, including tip.
    out = []
    for i, s in enumerate(np.linspace(0, 1, segments+1)):
        a, b = rows[2*i:2*i+2]
        center = (a+b)*.5
        factor = 1 - .50*s*s
        out.extend((center+(a-center)*factor, center+(b-center)*factor))
    return out


def wrap(base_rows):
    def rows(*args):
        return finer_rows(base_rows, *args)
    return rows
