"""PB-05 adult limb contour DEV component; author-space metres, Y up.

Original provisional sculpt controls, not measured adult polar bear anatomy.
Negative field offsets add volume. No rig, collision or pad changes.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def displacement(q):
    """Bounded bilateral contribution strictly between paw and torso regions."""
    x, y, z = np.moveaxis(np.asarray(q), -1, 0)
    x = np.abs(x)
    gate = (smooth(.105, .155, y) * (1-smooth(.295, .33, y))
            * smooth(.045, .075, x) * (1-smooth(.19, .23, x)))
    fore = smooth(.018, .055, z) * (1-smooth(.22, .26, z))
    hind = smooth(-.37, -.33, z) * (1-smooth(-.10, -.065, z))

    def mass(cx, cy, cz, wx, wy, wz):
        return np.exp(-((x-cx)/wx)**2-((y-cy)/wy)**2-((z-cz)/wz)**2)

    # Distinct elbow prominence, broad proximal forearm and restrained
    # anterior/side carpal taper; do not extend into the existing paw.
    anterior = (-.010 * mass(.135,.285,.085,.044,.042,.044)
                -.008 * mass(.123,.235,.127,.046,.057,.042)
                +.006 * mass(.161,.177,.153,.032,.039,.037))
    # Define a forward stifle and posterior calf, then expose the hock
    # transition instead of extending a continuous cylindrical shin.
    posterior = (-.009 * mass(.133,.278,-.145,.044,.038,.045)
                 -.010 * mass(.127,.237,-.250,.046,.048,.048)
                 +.006 * mass(.139,.176,-.212,.040,.035,.038))
    return gate * (fore * anterior + hind * posterior)


def review_field(baseline, shift):
    shift = np.asarray(shift)
    if shift.shape != (3,) or not np.isfinite(shift).all():
        raise ValueError("Invalid producer coordinate shift")

    def field(points):
        p = np.asarray(points)
        original = np.asarray(baseline(p))
        return (original + displacement(p-shift)).astype(original.dtype, copy=False)
    return field
