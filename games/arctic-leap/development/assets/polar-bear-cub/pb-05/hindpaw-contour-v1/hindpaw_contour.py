"""FR2-06 isolated hind-paw dorsal contour experiment (author metres).

This signed-field delta is not a contact or anatomy measurement. It preserves
the existing producer's distal landmarks, sole and claw root neighborhood.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def local_delta(points, landmarks):
    """Negative adds mass; positive deepens existing shallow web valleys."""
    p = np.asarray(points, dtype=float)
    digits = np.asarray(landmarks, dtype=float)
    if digits.shape != (5, 3) or not np.isfinite(digits).all():
        raise ValueError("Expected five finite hind digit landmarks")
    if not np.all(np.diff(digits[:, 1]) > 0):
        raise ValueError("Expected ordered medial-to-lateral digit landmarks")
    x, y, z = np.moveaxis(p, -1, 0)
    # Zero below the dorsal contour: do not touch pads, underside or claw
    # roots. Fade out below the separate limb-v1 sculpt (Y >= .105).
    gate = smooth(.052, .061, y)*(1-smooth(.085, .103, y))
    lateral = smooth(.012, .023, np.abs(x))*(1-smooth(.061, .080, np.abs(x)))
    heel_gate = smooth(-.035, -.010, z)*(1-smooth(.045, .070, z))
    # A more distinct lateral heel shoulder, not an enlarged sole.
    heel = -.003 * lateral * heel_gate * np.exp(-((y-.068)/.016)**2)
    valleys = np.zeros_like(x)
    for left, right in zip(digits, digits[1:]):
        center = .45*(left[0]+right[0])/2 + .55*(left[1]+right[1])/2
        tip = min(left[2], right[2])
        # Do not extend the grooves to the claw roots / toe ends.
        along = smooth(tip-.052, tip-.038, z)*(1-smooth(tip-.026, tip-.018, z))
        v = along*np.exp(-((x-center)/.0065)**2)
        valleys = np.maximum(valleys, v)
    return gate * (heel + .0025*valleys)


def review_field(baseline, shift, ankle, angle, landmarks):
    """Compose after limb-v1, before the producer's common export transform.

    ankle is the shifted producer ANKLE; landmarks are bear_face.toes(False).
    """
    shift, ankle = np.asarray(shift), np.asarray(ankle)
    if (shift.shape != (3,) or ankle.shape != (3,) or
            not np.isfinite(shift).all() or not np.isfinite(ankle).all() or
            not np.isfinite(angle)):
        raise ValueError("Invalid producer paw frame")
    c, s = np.cos(angle), np.sin(angle)
    pivot = ankle-shift

    def field(points):
        p = np.asarray(points)
        original = np.asarray(baseline(p))
        q = p-shift
        x = np.abs(q[..., 0])-pivot[0]
        z = q[..., 2]-pivot[2]
        local = np.stack((c*x-s*z, q[..., 1], s*x+c*z), axis=-1)
        return (original+local_delta(local, landmarks)).astype(original.dtype, copy=False)
    return field
