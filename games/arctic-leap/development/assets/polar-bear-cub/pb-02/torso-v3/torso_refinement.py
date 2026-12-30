"""FR2-03 incremental torso correction over the existing torso-v2 field.

Coordinates are author-space metres, Y up, +Z forward. These are bounded
experimental field offsets, not measured animal dimensions. Apply once,
after torso-v2 and before the limb/head modifiers; never to baked vertices.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def displacement(q):
    x, y, z = np.moveaxis(np.asarray(q), -1, 0)
    x = np.abs(x)

    def mass(cx, cy, cz, wx, wy, wz):
        return np.exp(-((x-cx)/wx)**2-((y-cy)/wy)**2-((z-cz)/wz)**2)

    # Keep incremental lateral work wholly above the PB-05 limb domain,
    # away from the head envelope, tail attachment and outer limb surface.
    upper = (smooth(.33,.40,y)*(1-smooth(.70,.75,y))
             *smooth(-.33,-.27,z)*(1-smooth(.19,.24,z))
             *(1-smooth(.17,.23,x)))
    # Relieve the rounded rear dome, retain lateral pelvic muscle.
    rump = .012*mass(0,.655,-.22,.11,.08,.095)
    # Subtle rib fullness behind the shoulders, not a broad male neck.
    ribs = -.009*mass(.135,.49,-.035,.065,.09,.13)
    # Blend the dorsal neck root and preserve the head seam.
    nape = .007*mass(.035,.65,.16,.08,.07,.07)
    # Fill the lower central rib cage, while protecting lateral limb roots.
    midline = (smooth(.255,.285,y)*(1-smooth(.34,.40,y))
               *smooth(-.16,-.10,z)*(1-smooth(.11,.17,z))
               *(1-smooth(.025,.045,x)))
    belly = -.012*mass(0,.30,-.015,.065,.065,.125)*midline
    return upper*(rump+ribs+nape)+belly


def review_field(baseline, shift):
    """Wrap an already torso-v2-corrected field without changing its dtype."""
    shift = np.asarray(shift)
    if shift.shape != (3,) or not np.isfinite(shift).all():
        raise ValueError("Invalid producer coordinate shift")

    def field(points):
        p = np.asarray(points)
        original = np.asarray(baseline(p))
        return (original+displacement(p-shift)).astype(original.dtype, copy=False)
    return field
