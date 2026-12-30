"""PB-03 v3: broad adult craniofacial contour correction, in producer metres.

An original, isolated DEV sculpt; no reference pixels, no canonical mutation.
"""
import numpy as np


def smoother(t):
    t = np.clip(t, 0., 1.)
    return t**3 * (10. + t * (-15. + 6. * t))


def band(v, lo, rise, fall, hi):
    return smoother((v-lo)/(rise-lo)) * smoother((hi-v)/(hi-fall))


def clearance(q, center, inner, outer):
    r = np.linalg.norm(q - center, axis=-1)
    return smoother((r-inner)/(outer-inner))


def paired(q, center, inner, outer):
    c = np.asarray(center)
    return clearance(q,c,inner,outer) * clearance(q,c*[-1,1,1],inner,outer)


def sculpt(points, shift, eye, mouth_height):
    """Preserve vertex order, Z coordinates and protected interfaces.

    The broad longitudinal plateaux avoid isolated sculpt bumps; all
    dimensions and strengths are artistic hypotheses, not species data.
    """
    p = np.asarray(points, dtype=np.float64)
    if p.ndim < 1 or p.shape[-1] != 3 or not np.isfinite(p).all():
        raise ValueError("Expected finite XYZ points")
    q = p-shift
    x,y,z = np.moveaxis(q,-1,0)
    seam = smoother((z-.365)/.065)*smoother((y-.555)/.035)
    orbital = paired(q,np.asarray(eye)-shift,.026,.045)
    ear = paired(q,(.089,.726,.346),.034,.055)
    nose = clearance(q,(0.,.6695,.608),.034,.050)
    lip = smoother((np.abs(y-mouth_height(z))-.008)/.012)
    lip = 1.-smoother((z-.463)/.020)*(1.-lip)
    mask = seam*orbital*ear*nose*lip
    # Lower the continuous crown from the occiput into the forehead.
    crown = band(z,.365,.435,.485,.585)*smoother((y-.675)/.055)
    crown *= 1.-smoother((np.abs(x)-.045)/.065)
    # Smaller, less abrupt nasal transition than v2's local bridge bump.
    bridge = band(z,.485,.525,.548,.585)*band(y,.675,.695,.715,.745)
    bridge *= 1.-smoother((np.abs(x)-.020)/.045)
    # Broad rear-cheek contraction, vanishing gradually over the cheekbone
    # and towards the muzzle; do not shrink the entire head or eye sockets.
    cheek = band(z,.365,.430,.475,.555)*band(y,.565,.615,.680,.755)
    # Remove submandibular bulk without flattening the front jaw or neck.
    underjaw = band(z,.365,.425,.465,.545)*band(y,.555,.585,.605,.650)
    underjaw *= 1.-smoother((np.abs(x)-.060)/.070)
    front = band(z,.495,.530,.548,.585)*band(y,.555,.580,.595,.620)
    front *= 1.-smoother((np.abs(x)-.035)/.045)
    delta = np.stack([-.17*x*cheek, -.014*crown+.002*bridge+.014*underjaw-.0025*front,
                      np.zeros_like(z)],axis=-1)*mask[...,None]
    return p+delta


class MeshDeformationError(ValueError):
    """A valid matched mesh failed a candidate deformation gate."""


def mesh_audit(baseline, candidate, quads):
    """Report local distortion and reject newly collapsed/reversed faces.

    Relative triangle normal checks are local diagnostics, not collision,
    self-intersection, animation, or artistic acceptance.
    """
    a,b = np.asarray(baseline,dtype=float),np.asarray(candidate,dtype=float)
    q = np.asarray(quads)
    if (a.ndim!=2 or a.shape[1]!=3 or a.shape!=b.shape or not len(a)
            or not np.isfinite(a).all() or not np.isfinite(b).all()
            or q.ndim!=2 or q.shape[1]!=4 or not len(q)
            or not np.issubdtype(q.dtype,np.integer) or q.min()<0 or q.max()>=len(a)):
        raise ValueError("Invalid matched mesh")
    t = np.concatenate((q[:,[0,1,2]],q[:,[0,2,3]]))
    n0 = np.cross(a[t[:,1]]-a[t[:,0]],a[t[:,2]]-a[t[:,0]])
    n1 = np.cross(b[t[:,1]]-b[t[:,0]],b[t[:,2]]-b[t[:,0]])
    s0,s1 = np.linalg.norm(n0,axis=1),np.linalg.norm(n1,axis=1)
    valid = s0>1e-12
    if not valid.any():
        raise ValueError("Baseline has no measurable triangles")
    collapsed = valid & (s1<=1e-12)
    reversed_faces = valid & (np.sum(n0*n1,axis=1)<0)
    if collapsed.any() or reversed_faces.any():
        raise MeshDeformationError(f"Sculpt introduced collapsed={int(collapsed.sum())} or reversed={int(reversed_faces.sum())} triangles")
    edges = np.concatenate([q[:,[i,(i+1)%4]] for i in range(4)])
    edges = np.unique(np.sort(edges,axis=1),axis=0)
    e0 = np.linalg.norm(a[edges[:,1]]-a[edges[:,0]],axis=1)
    e1 = np.linalg.norm(b[edges[:,1]]-b[edges[:,0]],axis=1)
    good = e0>1e-9
    if not good.any():
        raise ValueError("Baseline has no measurable edges")
    if np.any(good & (e1<=1e-9)):
        raise MeshDeformationError("Sculpt introduced collapsed edges")
    ratio = e1[good]/e0[good]
    area = s1[valid]/s0[valid]
    return {"vertices":len(a),"quads":len(q),"triangles":len(t),
            "baseline_near_degenerate_triangles":int((~valid).sum()),
            "new_collapsed_triangles":0,"reversed_triangles":0,
            "edge_length_ratio_min":float(ratio.min()),
            "edge_length_ratio_max":float(ratio.max()),
            "area_ratio_min":float(area.min()),"area_ratio_max":float(area.max()),
            "max_displacement_m":float(np.linalg.norm(b-a,axis=1).max())}


def audited_sculpt(baseline, target, quads):
    """Find a bounded, nonzero displacement that passes the original audit.

    Keep the full sculpt whenever safe. Otherwise attenuate uniformly in
    final envelope space, preserving symmetry, protected vertices and indices.
    Never accept the unchanged baseline or relax the geometric gates.
    """
    a, b = np.asarray(baseline, dtype=float), np.asarray(target, dtype=float)
    first_failure = None
    for fraction in (1., .875, .75, .625, .5, .375, .25, .125, .0625, .03125, .015625):
        candidate = b if fraction == 1. else a + fraction * (b - a)
        try:
            audit = mesh_audit(a, candidate, quads)
        except MeshDeformationError as error:
            if first_failure is None:
                first_failure = str(error)
            continue
        if audit["max_displacement_m"] <= 0.:
            raise ValueError("Sculpt has no measurable displacement")
        audit["requested_displacement_m"] = float(np.linalg.norm(b-a, axis=1).max())
        audit["applied_sculpt_fraction"] = fraction
        audit["full_strength_rejection"] = first_failure
        return candidate, audit
    raise MeshDeformationError("No audited nonzero sculpt within the attenuation budget: " + first_failure)
