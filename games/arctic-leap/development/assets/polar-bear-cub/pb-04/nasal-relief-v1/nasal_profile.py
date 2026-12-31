"""Review-only dorsal nasal contour correction; preserve nostril cut and base."""
import numpy as np


def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0.,1.)
    return u*u*(3-2*u)


def refine(vertices,triangles,shift,nostril):
    v=np.asarray(vertices,dtype=float)
    t=np.asarray(triangles)
    shift=np.asarray(shift,dtype=float)
    if (v.ndim!=2 or v.shape[1]!=3 or not len(v)
            or shift.shape!=(3,) or not np.isfinite(shift).all()
            or not np.isfinite(v).all() or t.ndim!=2 or t.shape[1]!=3
            or not len(t) or not np.issubdtype(t.dtype,np.integer)
            or t.min()<0 or t.max()>=len(v)):
        raise ValueError("Invalid nasal mesh")
    q=v-shift
    x,y,z=q.T
    distance=np.asarray(nostril(q),dtype=float)
    if distance.shape!=y.shape or not np.isfinite(distance).all():
        raise ValueError("Invalid nostril clearance field")
    # Dorsal exterior only: taper away from the ventral attachment, the
    # rear edge, septum, and within 2.5 mm of the signed nostril field.
    mask=(smooth(.670,.678,y)*smooth(.601,.613,z)
          *smooth(.003,.010,np.abs(x))*smooth(.0025,.0045,distance))
    out=v.copy()
    active=mask>0
    out[active,2]-=.0009*mask[active]
    after_distance=np.asarray(nostril(out-shift),dtype=float)
    if (not np.isfinite(after_distance).all()
            or np.any(after_distance[active]<.0016)):
        raise ValueError("Nasal relief approaches nostril cut")
    old=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    new=np.cross(out[t[:,1]]-out[t[:,0]],out[t[:,2]]-out[t[:,0]])
    if (np.any(np.linalg.norm(new,axis=1)<=1e-12)
            or np.any(np.sum(old*new,axis=1)<=0)):
        raise ValueError("Nasal correction would collapse or reverse triangles")
    if not np.array_equal(out[~active],v[~active]):
        raise ValueError("Protected nasal vertices changed")
    return out,active


def wrap(original,shift,nostril,record):
    def nose(triangles=1500):
        v,t=original(triangles)
        out,active=refine(v,t,shift,nostril)
        delta=np.linalg.norm(out-v,axis=1)
        if not np.any(active) or not 0<delta.max()<=.000900001:
            raise ValueError("Unexpected nasal displacement")
        record.update({"vertices":len(v),"triangles":len(t),
                       "changedVertices":int(active.sum()),
                       "protectedVertices":int((~active).sum()),
                       "maxDisplacementMetres":float(delta.max()),
                       "minChangedNostrilDistanceMetres":float(
                           np.min(nostril(out[active]-shift))),
                       "protectedVerticesUnchanged":True})
        return out,t
    return nose
