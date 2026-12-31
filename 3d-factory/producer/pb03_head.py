"""PB-03 review-only adult-female head envelope experiment.

Not imported by the canonical producer. All offsets are authored hypotheses in
metres in the existing pre-reach coordinate system, not measurements of Frost.
"""
import numpy as np
from bear_rig import EYE, SHIFT


def _smooth(t):
    t = np.clip(t, 0., 1.)
    return t * t * (3. - 2. * t)


def _bump(q, center, radii):
    """Compact C1 radial influence, exactly zero beyond its ellipsoid."""
    r = np.linalg.norm((q - center) / radii, axis=-1)
    return 1. - _smooth(r)


def _clearance(q, center, inner, outer):
    r = np.linalg.norm(q - center, axis=-1)
    return _smooth((r - inner) / (outer - inner))


def author_field_offset(points, mouth_height):
    """Signed surface offset: positive contracts, negative expands.

    Keep the neck seam, orbital aperture, ear root/bowl, nose and lip slit
    invariant. This is a bounded change of the skin envelope, not retopology.
    """
    q = np.asarray(points, dtype=np.float64) - SHIFT
    q = q.copy()
    q[..., 0] = np.abs(q[..., 0])
    x, y, z = np.moveaxis(q, -1, 0)
    # Lower the domed forehead and draw in the cheek/temple rather than
    # scaling the entire head or moving the shared eye/jaw anchors.
    forehead = .009 * _bump(q, (0., .752, .427), (.087, .055, .090))
    cheek = .006 * _bump(q, (.083, .650, .431), (.052, .063, .065))
    # Add a restrained broad nasal bridge and upper muzzle pad behind the
    # nose; avoid a pointed, dog-like muzzle or moving the nostril geometry.
    bridge = -.0045 * _bump(q, (.017, .707, .548), (.045, .032, .052))
    muzzle = -.004 * _bump(q, (.044, .655, .557), (.032, .024, .044))
    # More continuous mandibular underside, without touching the lip slit.
    jaw = -.004 * _bump(q, (.032, .584, .538), (.044, .032, .052))
    boundary = _smooth((z - .365) / .045) * _smooth((y - .555) / .025)
    eye = _clearance(q, EYE - SHIFT, .026, .045)
    ear = _clearance(q, (.089, .726, .346), .034, .055)
    nose = _clearance(q, (0., .6695, .608), .034, .050)
    lip = _smooth((np.abs(y - mouth_height(z)) - .008) / .012)
    lip = np.where(z >= .483, lip, 1.)
    return (forehead + cheek + bridge + muzzle + jaw) * boundary * eye * ear * nose * lip


def review_field(baseline, mouth_height):
    """Return a separate field callable; do not mutate the producer."""
    def evaluate(points):
        return baseline(points) + author_field_offset(points, mouth_height)
    return evaluate
