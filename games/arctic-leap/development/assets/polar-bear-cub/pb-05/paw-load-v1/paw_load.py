"""Review-only paw load deformation in the current producer rest coordinates.

Normalized load is an explicit artistic control, not force, pressure or physics.
The continuous map preserves topology, joint locations and the rest sole floor.
"""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return t*t*(3.-2.*t)


def deform(points, pivot, angle, side, front, load):
    """Apply one paw's bounded deformation to Nx3 rest-space vertices.

    The same map may be sampled on skin, pad and groom roots. Claw rigidity
    requires a separate attachment policy before integration. Side is +1 L,
    -1 R. Angles/pivots come from the exact current rest rig.
    """
    p = np.asarray(points, dtype=float)
    pivot = np.asarray(pivot, dtype=float)
    if (p.ndim != 2 or p.shape[1] != 3 or pivot.shape != (3,)
            or not np.isfinite(p).all() or not np.isfinite(pivot).all()
            or not np.isfinite(angle) or side not in (-1, 1)
            or not np.isfinite(load) or not 0 <= load <= 1):
        raise ValueError("Invalid paw load deformation inputs")
    if load == 0:
        return p.copy()
    c, s = np.cos(angle), np.sin(angle)
    dx, dz = side*p[:,0]-pivot[0], p[:,2]-pivot[2]
    x, z = c*dx-s*dz, s*dx+c*dz
    y = p[:,1]
    reach = .100 if front else .140
    # Compact ownership; fade out before wrist/hock, midline, and rear edge.
    gate = (smooth(.025,.055,side*p[:,0]) *
            (1-smooth(.065,.105,np.abs(x))) *
            (1-smooth(.063,.105,y)) *
            smooth(-.050,-.023,z) *
            (1-smooth(reach+.038,reach+.060,z)) * (y >= 0))
    toes = smooth(reach-.060,reach-.018,z)
    # Splay the distal digits more than the palm/heel. Compress vertically
    # about the fixed Y=0 plane; no vertex is moved below that plane.
    lateral = x * (.025 + .075*toes) * gate * load
    vertical = -y * (.10 if front else .085) * gate * load
    out = p.copy()
    out[:,0] += side*c*lateral
    out[:,2] -= s*lateral
    out[:,1] += vertical
    return out


def rigid_attachment(points, anchor, pivot, angle, side, front, load):
    """Translate a rigid claw by the displacement at its root, without bending it.

    Call only on a known per-claw vertex group and its authored attachment.
    """
    anchor = np.asarray(anchor, dtype=float)
    if anchor.shape != (3,):
        raise ValueError("Invalid attachment anchor")
    delta = deform(anchor[None], pivot, angle, side, front, load)[0]-anchor
    return np.asarray(points, dtype=float)+delta
