"""PB-03 v2: topology-preserving adult head sculpt displacement.

Original authored hypotheses in producer metres; no photo-derived geometry.
This module is isolated from the canonical build and preserves point order.
"""
import numpy as np


def smoother(t):
    t = np.clip(t, 0., 1.)
    return t**3 * (10. + t * (-15. + 6. * t))


def bump(q, center, radii):
    # Polynomial in squared radius: smooth at center and support boundary.
    r2 = np.sum(((q - center) / radii)**2, axis=-1)
    return np.maximum(1. - r2, 0.)**3


def clearance(q, center, inner, outer):
    r = np.linalg.norm(q - center, axis=-1)
    return smoother((r - inner) / (outer - inner))


def paired_clearance(q, center, inner, outer):
    c = np.asarray(center)
    return (clearance(q, c, inner, outer)
            * clearance(q, c * [-1, 1, 1], inner, outer))


def sculpt(points, shift, eye, mouth_height):
    """Return displaced vertices; unchanged indices, no global scaling.

    Input and output use producer pre-reach model space. Eye is in the same
    model space as points. All masks are smooth and symmetric in signed X.
    """
    p = np.asarray(points, dtype=np.float64)
    if p.shape[-1] != 3 or not np.isfinite(p).all():
        raise ValueError("Expected finite XYZ points")
    q = p - shift
    x, y, z = np.moveaxis(q, -1, 0)
    # Broad dorsal flattening rather than v1's localized radial contraction.
    forehead = bump(q, (0., .752, .438), (.116, .090, .145))
    bridge = bump(q, (0., .708, .548), (.065, .038, .064))
    # Smooth bilateral lateral compression, strongest at the rear cheeks;
    # X is signed, so no abs(x) cusp or movement across the midline.
    cheek = bump(q, (0., .651, .443), (.150, .105, .100))
    rear_jaw = bump(q, (0., .585, .421), (.115, .055, .074))
    front_jaw = bump(q, (0., .585, .548), (.077, .035, .055))
    # Protect the PB-02 boundary and all PB-04 attachment neighborhoods.
    seam = smoother((z - .365) / .070) * smoother((y - .555) / .030)
    orbital = paired_clearance(q, np.asarray(eye) - shift, .026, .045)
    ear = paired_clearance(q, (.089, .726, .346), .034, .055)
    nose = clearance(q, (0., .6695, .608), .034, .050)
    lip = smoother((np.abs(y - mouth_height(z)) - .008) / .012)
    # Unlike v1's hard switch at z=.483, smoothly introduce the lip mask
    # behind the protected slit. Its full exclusion still starts at .483.
    lip = 1. - smoother((z - .463) / .020) * (1. - lip)
    mask = seam * orbital * ear * nose * lip
    delta = np.stack([
        -.022 * np.tanh(x / .065) * cheek,
        -.012 * forehead + .0045 * bridge + .009 * rear_jaw - .003 * front_jaw,
        np.zeros_like(z),
    ], axis=-1) * mask[..., None]
    return p + delta
