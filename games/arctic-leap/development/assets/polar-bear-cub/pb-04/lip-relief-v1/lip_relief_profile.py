"""PB-04 DEV: flatten protruding lip rolls while preserving vertical closure.

Original art controls derived from the matched #718 Frost inspection images.
This does not move the skin cut, lip path, teeth, tongue or jaw bones.
"""
import numpy as np


def flatten(vertices, triangles, rows, fraction):
    v = np.asarray(vertices, dtype=float)
    t = np.asarray(triangles)
    if (rows < 3 or v.shape != (rows*9, 3) or not np.isfinite(v).all()
            or not np.isfinite(fraction) or not 0 < fraction <= .3):
        raise ValueError("Unexpected lip tube topology or relief")
    if (t.ndim != 2 or t.shape[1] != 3 or not len(t)
            or not np.issubdtype(t.dtype, np.integer)
            or t.min() < 0 or t.max() >= len(v)):
        raise ValueError("Invalid lip triangles")
    rings = v.reshape(rows,9,3)
    if not np.allclose(rings[:,0],rings[:,-1],atol=1e-10,rtol=0):
        raise ValueError("Open lip tube seam")
    # Average the unique ring samples, not the duplicated UV seam.
    center = rings[:,:8].mean(axis=1,keepdims=True)
    s = np.linspace(-1,1,rows)
    # Smoothly restore the original end rings near the mouth corners.
    taper = np.clip((1-np.abs(s))/.25,0,1)
    taper = taper*taper*(3-2*taper)
    scale = fraction*taper[:,None,None]*np.array([1.,0.,1.])
    out = (rings - (rings-center)*scale).reshape(-1,3)
    # Exact vertical coordinates and end-ring locations preserve the
    # original vertical coverage and attachment witnesses.
    out[:,1] = v[:,1]
    out[:9] = v[:9]
    out[-9:] = v[-9:]
    before = np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    after = np.cross(out[t[:,1]]-out[t[:,0]],out[t[:,2]]-out[t[:,0]])
    if (np.any(np.linalg.norm(after,axis=1)<=1e-12)
            or np.any(np.sum(before*after,axis=1)<=0)):
        raise ValueError("Lip relief would collapse or reverse triangles")
    return out


def wrap(original, normals, record):
    def lips(path):
        original_parts = original(path)
        if len(original_parts)!=2:
            raise ValueError("Expected upper and lower lip")
        result = []
        for label, part, fraction in zip(("upper","lower"),original_parts,(.15,.25)):
            v,t,uv,_ = part
            out = flatten(v,t,len(path),fraction)
            delta = np.linalg.norm(out-v,axis=1)
            if not 0 < delta.max() <= .0005:
                raise ValueError("Unexpected lip displacement")
            record[label] = {"maxDisplacementMetres":float(delta.max()),
                             "horizontalRelief":fraction,"vertices":len(v),
                             "triangles":len(t),"verticalCoordinatesUnchanged":True,
                             "endRingsUnchanged":True}
            result.append((out,t,uv,normals(out,t)))
        return result
    return lips
