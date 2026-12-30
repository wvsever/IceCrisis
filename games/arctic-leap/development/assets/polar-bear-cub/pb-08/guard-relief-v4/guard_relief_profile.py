"""PB-08 DEV: shorten projecting guard cards after the cumulative Frost groom.

Artistic controls motivated by matched #736 face/side images. This changes
only existing card row positions, not root allocation, UVs or shell vectors.
"""
import hashlib
import numpy as np


def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)


def masks(q,n):
    x,y,z=q.T
    # Lower jaw/throat and its lateral transition. Avoid eye/muzzle and
    # preserve the central lower chest/long ventral fringe.
    throat=(smooth(.18,.26,z)*(1-smooth(.40,.49,z))
            *smooth(.40,.48,y)*(1-smooth(.65,.71,y))
            *smooth(-.10,-.75,n[:,1]))
    # Exposed flank and upper outer limb; exclude head, paw and belly.
    flank=(smooth(-.42,-.34,z)*(1-smooth(.16,.27,z))
           *smooth(.16,.25,y)*smooth(.04,.11,np.abs(x))
           *smooth(.18,.70,np.abs(n[:,0]))*smooth(-.75,-.20,n[:,1]))
    return throat,flank


def sha_rows(rows):
    a=np.ascontiguousarray(np.asarray(rows,dtype="<f8"))
    return hashlib.sha256(a.tobytes()).hexdigest()


def refine(rows,p,n,shift,segments):
    p,n,shift=np.asarray(p),np.asarray(n),np.asarray(shift)
    source=np.asarray(rows,dtype=float)
    if (segments<1 or p.ndim!=2 or p.shape[1]!=3 or n.shape!=p.shape
            or shift.shape!=(3,) or not len(p)
            or source.shape!=(2*(segments+1),len(p),3)
            or not all(np.isfinite(a).all() for a in (p,n,shift,source))):
        raise ValueError("Unexpected card geometry")
    throat,flank=masks(p-shift,n)
    # Max not sum: bounded even in overlapping support. Keep exact root
    # edges; reduce projected centerline length and free-edge width.
    shortening=np.maximum(.38*throat,.18*flank)
    narrowing=np.maximum(.30*throat,.15*flank)
    root=(source[0]+source[1])*.5
    out=source.copy()
    for i in range(1,segments+1):
        a,b=source[2*i:2*i+2]
        center=(a+b)*.5
        new_center=root+(center-root)*(1-shortening[:,None])
        factor=1-narrowing[:,None]*smooth(0.,1.,i/segments)
        active=(shortening>0)|(narrowing>0)
        out[2*i,active]=(new_center+(a-center)*factor)[active]
        out[2*i+1,active]=(new_center+(b-center)*factor)[active]
    # Audit each actual producer triangle in the same topology/order.
    for i in range(segments):
        for a,b,c in ((0,1,3),(0,3,2)):
            u,v,w=source[2*i+np.array([a,b,c])]
            nu,nv,nw=out[2*i+np.array([a,b,c])]
            old=np.cross(v-u,w-u)
            new=np.cross(nv-nu,nw-nu)
            if (np.any(np.linalg.norm(new,axis=1)<=1e-14)
                    or np.any(np.sum(old*new,axis=1)<=0)):
                raise ValueError("Card relief would collapse or reverse a triangle")
    return out,{"throatRoots":int(np.count_nonzero(throat)),
                "flankRoots":int(np.count_nonzero(flank)),
                "maxShortening":float(shortening.max()),
                "maxNarrowing":float(narrowing.max())}


def wrap(existing,shift,enabled,record):
    def rows(p,n,f,side,length,rise,width,segments):
        original=np.asarray(existing(p,n,f,side,length,rise,width,segments))
        if enabled:
            result,stats=refine(original,p,n,shift,segments)
        else:
            result=original
            throat,flank=masks(p-shift,n)
            stats={"throatRoots":int(np.count_nonzero(throat)),
                   "flankRoots":int(np.count_nonzero(flank)),
                   "maxShortening":0.,"maxNarrowing":0.}
        if not np.array_equal(result[:2],original[:2]):
            raise ValueError("Card roots changed")
        record.append({"cards":len(p),"segments":segments,
                       "rootSha256":sha_rows(original[:2]),
                       "originalRowsSha256":sha_rows(original),
                       "outputRowsSha256":sha_rows(result),
                       "changedCards":int(np.count_nonzero(np.any(result!=original,axis=(0,2)))),
                       "maxDisplacementMetres":float(np.linalg.norm(result-original,axis=2).max()),
                       **stats})
        return list(result)
    return rows
