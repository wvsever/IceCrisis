"""Experimental dorsal cranial contour in exported rest metres."""
import numpy as np

SHIFT = np.array([0., 0., -.10])
STRETCH = np.array([0., .014, .045])
NAPE = np.array([0., .645, .355])
SCALE = 1.09
EYE = np.array([.0452, .6899, .496])
EAR = np.array([.089, .726, .346])
STATIONS = np.array([.385, .405, .425, .445, .465, .485, .505, .525, .545])


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t**3*(10.+t*(-15.+6.*t))


def author(p):
    return (p-SHIFT-STRETCH+(SCALE-1.)*NAPE)/SCALE


def displacement(points, strength=1.):
    p = np.asarray(points, dtype=np.float64)
    if p.ndim != 2 or p.shape[1] != 3 or not np.isfinite(p).all():
        raise ValueError('Expected finite Nx3 rest positions')
    if not np.isfinite(strength) or not 0. <= strength <= 1.:
        raise ValueError('Invalid strength')
    q = author(p)
    x,y,z = q.T
    folded = q.copy()
    folded[:,0] = np.abs(x)
    def clearance(center, inner, outer):
        return smooth((np.linalg.norm(folded-center,axis=1)-inner)/(outer-inner))
    # Broad dorsal-only correction; fully reached author region. Never move
    # the muzzle, jaw, neck, eyes, ears or their attachment neighborhoods.
    longitudinal = smooth((z-.365)/.065)*smooth((.550-z)/.095)
    dorsal = smooth((y-.715)/.045)
    medial = 1.-smooth((np.abs(x)-.025)/.045)
    guard = clearance(EYE,.035,.075)*clearance(EAR,.032,.075)
    delta = np.zeros_like(p)
    delta[:,1] = -SCALE*.008*strength*longitudinal*dorsal*medial*guard
    return delta


def crown_sections(points):
    """Fixed medial vertex-bin maxima; not true plane sections or skull bone."""
    q = author(np.asarray(points,dtype=np.float64))
    result = []
    for z in STATIONS:
        chosen = q[(np.abs(q[:,2]-z)<=.010)&(np.abs(q[:,0])<=.025)&(q[:,1]>=.68)]
        if not len(chosen):
            raise ValueError('Missing medial crown station')
        result.append({'authorZMetres':float(z),'vertexSamples':len(chosen),
                       'authorYMaxMetres':float(chosen[:,1].max())})
    return result
