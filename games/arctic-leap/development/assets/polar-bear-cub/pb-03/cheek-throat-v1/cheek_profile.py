"""Bounded review-only cheek/throat sculpt in exported rest metres."""
import numpy as np

SHIFT = np.array([0., 0., -.10])
STRETCH = np.array([0., .014, .045])
NAPE = np.array([0., .645, .355])
SCALE = 1.09
EYE = np.array([.0452, .6899, .496])
EAR = np.array([.089, .726, .346])


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t**3 * (10. + t * (-15. + 6. * t))


def band(v, lo, a, b, hi):
    return smooth((v-lo)/(a-lo)) * smooth((hi-v)/(hi-b))


def author(p):
    # Within our support, reach share is exactly one: .86*z+.5*(y-.55)>.325
    # and y>.50. Else the mask is zero. No approximate neck inversion.
    return (p - SHIFT - STRETCH + (SCALE-1.)*NAPE) / SCALE


def displacement(points, strength=1., component="combined"):
    """Retain the original combined profile; permit one-axis ablation."""
    if component not in ("combined", "cheek", "throat"):
        raise ValueError('Invalid component')
    p = np.asarray(points, dtype=np.float64)
    if p.ndim != 2 or p.shape[1] != 3 or not np.isfinite(p).all():
        raise ValueError('Expected finite Nx3 rest positions')
    if not np.isfinite(strength) or not 0. <= strength <= 1.:
        raise ValueError('Invalid strength')
    q = author(p)
    x, y, z = q.T
    folded = q.copy()
    folded[:, 0] = np.abs(x)
    def clearance(center, inner, outer):
        return smooth((np.linalg.norm(folded-center, axis=1)-inner)/(outer-inner))
    guard = clearance(EYE, .035, .075) * clearance(EAR, .032, .075)
    # No movement near the mouth corner or its posterior lining; protect
    # the forward muzzle, nose, all lip geometry, ear roots and eye sockets.
    guard *= 1.-smooth((z-.455)/.035)
    cheek = band(z,.380,.412,.448,.490) * band(y,.575,.620,.655,.705)
    cheek *= smooth((np.abs(x)-.025)/.040)
    throat = band(z,.380,.414,.448,.490) * band(y,.560,.585,.606,.635)
    throat *= 1.-smooth((np.abs(x)-.035)/.070)
    delta = np.stack([-.085*x*cheek, .006*throat, np.zeros_like(z)], axis=1)
    if component == "cheek":
        delta[:, 1] = 0.
    elif component == "throat":
        delta[:, 0] = 0.
    return SCALE*strength*delta*guard[:,None]


def audit(points, faces, delta):
    p, f, d = np.asarray(points), np.asarray(faces), np.asarray(delta)
    if p.shape != d.shape or f.ndim != 2 or f.shape[1] != 3 or not len(f) or not np.isfinite(d).all():
        raise ValueError('Invalid geometry')
    if f.min()<0 or f.max()>=len(p):
        raise ValueError('Invalid face index')
    old, new = p[f], (p+d)[f]
    a = np.cross(old[:,1]-old[:,0],old[:,2]-old[:,0])
    b = np.cross(new[:,1]-new[:,0],new[:,2]-new[:,0])
    aa, bb = np.linalg.norm(a,axis=1),np.linalg.norm(b,axis=1)
    good = aa>1e-12
    if not np.any(good):
        raise ValueError('No valid triangles')
    reversed_count = int(np.count_nonzero(good & ((a*b).sum(1)<=0)))
    collapsed_count = int(np.count_nonzero(good & (bb<=1e-12)))
    ratios = bb[good]/aa[good]
    e0 = np.linalg.norm(old-np.roll(old,1,axis=1),axis=2)
    e1 = np.linalg.norm(new-np.roll(new,1,axis=1),axis=2)
    edges = e1[e0>1e-8]/e0[e0>1e-8]
    maximum = float(np.linalg.norm(d,axis=1).max())
    if reversed_count or collapsed_count or ratios.min()<.5 or ratios.max()>2. or edges.min()<.5 or edges.max()>2. or maximum>.012:
        raise ValueError('Sculpt exceeds mesh safety bounds')
    return {'vertices':len(p),'triangles':len(f),'changedVertices':int(np.count_nonzero(np.any(d!=0,axis=1))),
            'maxDisplacementMetres':maximum,'newlyReversed':reversed_count,'newlyCollapsed':collapsed_count,
            'areaRatio':[float(ratios.min()),float(ratios.max())], 'edgeRatio':[float(edges.min()),float(edges.max())]}
