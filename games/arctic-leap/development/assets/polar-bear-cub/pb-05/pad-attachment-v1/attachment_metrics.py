"""Source correspondence and per-rim clearance diagnostics, independent of Blender."""
import numpy as np


def pad_components(vertices, triangles):
    """Connected source pads and their open attachment rings."""
    v,t=np.asarray(vertices),np.asarray(triangles,dtype=int)
    if v.ndim!=2 or v.shape[1]!=3 or t.ndim!=2 or t.shape[1]!=3:
        raise ValueError("Invalid source pad mesh")
    parent=list(range(len(v)))
    def find(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    edges={}
    for a,b,c in t:
        for i,j in ((a,b),(b,c),(c,a)):
            parent[find(i)]=find(j)
            edge=tuple(sorted((int(i),int(j))))
            edges[edge]=edges.get(edge,0)+1
    if any(n>2 for n in edges.values()):
        raise ValueError("Nonmanifold pad topology")
    groups={}
    for i in range(len(v)):
        groups.setdefault(find(i),[]).append(i)
    rim={i for e,n in edges.items() if n==1 for i in e}
    return [(np.array(ids),np.array([i for i in ids if i in rim]))
            for ids in groups.values()]


def match_source(source, actual):
    """Exact float32 position correspondence; no nearest-neighbour guesses.

    Tangent repair may remove source vertices; missing samples are explicit.
    Reject ambiguous actual matches instead of selecting one silently.
    """
    lookup={}
    for i,p in enumerate(np.asarray(actual,dtype=np.float32)):
        lookup.setdefault(tuple(p),[]).append(i)
    result=[]
    for p in np.asarray(source,dtype=np.float32):
        ids=lookup.get(tuple(p),[])
        if len(ids)>1:
            raise ValueError("Ambiguous pad/source vertex correspondence")
        result.append(ids[0] if ids else -1)
    result=np.array(result,dtype=int)
    matched=result[result>=0]
    if len(set(matched))!=len(matched):
        raise ValueError("Repeated source vertex match")
    return result


def summarize(distance, signed):
    d,s=np.asarray(distance,float),np.asarray(signed,float)
    if d.shape!=s.shape or not len(d) or not np.isfinite(d).all() or not np.isfinite(s).all() or (d<0).any():
        raise ValueError("Invalid clearance observations")
    return {"samples":len(d),"maxDistanceMetres":float(d.max()),
            "p95DistanceMetres":float(np.percentile(d,95)),
            "maxOutwardNormalOffsetMetres":float(s.max()),
            "minOutwardNormalOffsetMetres":float(s.min()),
            "outwardSamples":int(np.count_nonzero(s>0))}
