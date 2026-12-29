"""Review-only PB-04 inner-ear relief in the existing author coordinate frame.

This component is not imported by the canonical producer. Offsets are artistic
hypotheses, in metres; they are not measurements of Frost or an adult bear.
"""
import numpy as np

SHIFT = np.array([0., 0., -.10])
EAR_CENTER = np.array([.089, .726, .346])
EAR_ROOT = np.array([.072, .710, .349])
PROTECTED_RADIUS = .034
MAX_OFFSET = .003


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t * t * (3. - 2. * t)


def bump(q, center, radii):
    return 1. - smooth(np.linalg.norm((q - center) / radii, axis=-1))


def ear_offset(points):
    """Signed surface offset, positive recesses and negative adds cartilage.

    Input is the producer's shifted, pre-reach rest space. Preserve the ear
    root, posterior wall, outer contour, PB-03 clearance and existing rig.
    """
    q = np.asarray(points, dtype=np.float64) - SHIFT
    if q.shape[-1:] != (3,) or not np.isfinite(q).all():
        raise ValueError("expected finite XYZ positions")
    side = np.sign(q[..., 0])
    q = q.copy()
    q[..., 0] = np.abs(q[..., 0])
    # Small asymmetry in the *interior* only. No individual likeness.
    # A shallow lower conchal recess and a rounded oblique cartilage fold.
    depth = .0024 * bump(q, (.092, .729, .352), (.009, .008, .010))
    fold = -.0018 * bump(q, (.096, .735, .354), (.0055, .009, .007))
    lower = -.0011 * bump(q, (.088, .725, .353), (.006, .0045, .007))
    clearance = smooth((np.linalg.norm(q - EAR_ROOT, axis=-1) - .010) / .008)
    envelope = 1. - smooth((np.linalg.norm(q - EAR_CENTER, axis=-1) - .026) / .008)
    anterior = smooth((q[..., 2] - .345) / .007)
    # This separate mask keeps the outer rim and posterior surface unchanged
    # wherever the original ellipsoid is outside the conchal opening.
    aperture = 1. - smooth((np.hypot((q[..., 0] - .092) / .0105,
                                   (q[..., 1] - .733) / .013) - .70) / .30)
    return np.clip((depth + fold + lower) * (1. + .06 * side)
                   * clearance * envelope * anterior * aperture,
                   -MAX_OFFSET, MAX_OFFSET)


def review_field(baseline):
    """Compose without mutating the shared canonical field."""
    def evaluate(points):
        return baseline(points) + ear_offset(points)
    return evaluate
