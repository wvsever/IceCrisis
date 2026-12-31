"""Review-only lip seating: translate rings inward, preserving closure height."""
import numpy as np


def seat(vertices, triangles, path, center, depth):
    v=np.asarray(vertices,dtype=float)
    t=np.asarray(triangles)
    path=np.asarray(path,dtype=float)
    center=np.asarray(center,dtype=float)
    if (path.ndim!=2 or path.shape[1]!=3 or len(path)<3
            or center.shape!=(3,) or not np.isfinite(center).all()
            or not np.isfinite(path).all() or not np.isfinite(v).all()
            or v.shape!=(len(path)*9,3) or not np.isfinite(depth)
            or not 0<depth<=.00065):
        raise ValueError("Unexpected lip seating inputs")
    if (t.ndim!=2 or t.shape[1]!=3 or not len(t)
            or not np.issubdtype(t.dtype,np.integer)
            or t.min()<0 or t.max()>=len(v)):
        raise ValueError("Invalid lip triangles")
    rings=v.reshape(len(path),9,3)
    if not np.allclose(rings[:,0],rings[:,-1],atol=1e-10,rtol=0):
        raise ValueError("Open lip UV seam")
    inward=(center-path)*np.array([1.,0.,1.])
    length=np.linalg.norm(inward,axis=1)
    if np.any(length<=1e-8):
        raise ValueError("Undefined lip seating direction")
    inward/=length[:,None]
    s=np.linspace(-1,1,len(path))
    fade=np.clip((1-np.abs(s))/.35,0,1)
    fade=fade*fade*(3-2*fade)
    offset=inward*(depth*fade[:,None])
    out=(rings+offset[:,None,:]).reshape(-1,3)
    out[:,1]=v[:,1]
    out[:9]=v[:9]
    out[-9:]=v[-9:]
    before=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    after=np.cross(out[t[:,1]]-out[t[:,0]],out[t[:,2]]-out[t[:,0]])
    if (np.any(np.linalg.norm(after,axis=1)<=1e-12)
            or np.any(np.sum(before*after,axis=1)<=0)):
        raise ValueError("Lip seating would collapse or reverse triangles")
    return out


def wrap(original,normals,record,shift,jaw_share):
    center=np.array([0.,0.,.53])+shift
    def lips(path):
        parts=original(path)
        if len(parts)!=2:
            raise ValueError("Expected two lip rolls")
        result=[]
        for label,part,depth in zip(("upper","lower"),parts,(.00035,.00065)):
            v,t,uv,_=part
            out=seat(v,t,path,center,depth)
            delta=np.linalg.norm(out-v,axis=1)
            if not 0<delta.max()<=depth+1e-10:
                raise ValueError("Unexpected displacement")
            jaw_delta=0.0 if label=="upper" else float(np.max(np.abs(
                jaw_share(out[:,2]-shift[2])-jaw_share(v[:,2]-shift[2]))))
            if jaw_delta>.035 or not np.isfinite(jaw_delta):
                raise ValueError("Excessive lower lip jaw binding change")
            record[label]={"maxDisplacementMetres":float(delta.max()),
                           "maxAuthorJawShareDelta":jaw_delta,
                           "vertices":len(v),"triangles":len(t),
                           "verticalCoordinatesUnchanged":True,
                           "endRingsUnchanged":True}
            result.append((out,t,uv,normals(out,t)))
        return result
    return lips
