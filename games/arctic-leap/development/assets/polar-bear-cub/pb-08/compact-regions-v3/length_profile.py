"""PB-08 DEV: localized guard-length refinement in producer author space."""
import numpy as np


def smooth(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def length_factor(q, n, regions):
    """Continuous bounded length multiplier, not an adult morphometric target.

    q is pre-reach rest position after subtracting SHIFT; n is the original
    surface normal. Existing anatomical masks are supplied by the producer.
    Protect the ventral fringe, ear, head and weight-bearing distal paw.
    """
    x, y, _ = q.T
    r = regions(q)
    protected = (1-r["head"])*(1-r["ear"])*(1-r["paw"])
    exposed_neck = smooth(-.35, .20, n[:, 1])
    neck = np.maximum(r["neck"], .55*r["shoulder"])*exposed_neck
    lateral = smooth(.060, .105, np.abs(x))
    above_paw = smooth(.140, .200, y)
    exposed_limb = smooth(-.65, -.10, n[:, 1])
    limb = r["limb"]*lateral*above_paw*exposed_limb
    # Max, not addition: overlapping masks cannot compound shortening.
    return 1-protected*np.maximum(.16*neck, .18*limb)


def wrap(base_length, regions):
    def length(q, n):
        return base_length(q, n)*length_factor(q, n, regions)
    return length
