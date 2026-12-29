"""PB-02 original adult female torso refinement in author-space metres.

An additive distance-field contribution, not a replacement mesh or rig.
Negative offsets expand the underlying skin envelope. All dimensions are
authored provisional model values, not measurements of Frost.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def displacement(q):
    """Bounded symmetric local field displacement, excluding head and distal limbs."""
    q = np.asarray(q)
    x, y, z = np.moveaxis(q, -1, 0)
    x = np.abs(x)
    # Strictly zero outside this owned interior; soft transitions preserve seams.
    gate = (smooth(.33, .43, y) * (1.-smooth(.68, .75, y))
            * smooth(-.36, -.29, z) * (1.-smooth(.23, .30, z))
            * (1.-smooth(.19, .25, x)))
    def mass(cx, cy, cz, wx, wy, wz):
        return np.exp(-((x-cx)/wx)**2-((y-cy)/wy)**2-((z-cz)/wz)**2)
    # Modest deep thorax, lateral scapular plate, a less pinched loin,
    # rounded pelvic mass, and reduced dorsal neck-root bulk.
    delta = (-.012 * mass(.07,.38,.07,.095,.07,.13)
             -.009 * mass(.13,.53,.12,.065,.09,.08)
             -.008 * mass(.12,.48,-.10,.075,.09,.10)
             -.012 * mass(.12,.51,-.24,.075,.11,.08)
             +.010 * mass(.045,.65,.19,.085,.07,.08))
    return gate * delta


def review_field(baseline, shift):
    """Wrap the pinned full producer field; preserve its original callable."""
    shift = np.asarray(shift)
    if shift.shape != (3,) or not np.isfinite(shift).all():
        raise ValueError("Invalid producer coordinate shift")
    def field(points):
        p = np.asarray(points)
        original = np.asarray(baseline(p))
        offset = displacement(p-shift)
        return (original + offset).astype(original.dtype, copy=False)
    return field
