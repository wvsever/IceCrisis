"""Review-only rhinarium microrelief and spatial moisture, preserving geometry."""
import numpy as np


def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0.,1.)
    return u*u*(3-2*u)


def refine(p,kind,values,shift,nostril,noise,nose_kind):
    p=np.asarray(p,dtype=float)
    kind=np.asarray(kind)
    color,rough,occ,relief=map(np.asarray,values)
    if (p.ndim!=2 or p.shape[1]!=3 or kind.shape!=(len(p),)
            or color.shape!=p.shape
            or any(a.shape!=(len(p),) for a in (rough,occ,relief))
            or not all(np.isfinite(a).all() for a in (p,color,rough,occ,relief))):
        raise ValueError("Invalid nasal surface batch")
    q=p-shift
    # Operate solely on existing nose texels. Leave the cavity and every
    # non-nasal texel byte-identical at this interface.
    selected=np.flatnonzero(kind==nose_kind)
    c,r,h=color.copy(),rough.copy(),relief.copy()
    if not len(selected):
        return (c,r,occ,h),0
    d=nostril(q[selected])
    if d.shape!=(len(selected),) or not np.isfinite(d).all():
        raise ValueError("Invalid nostril distance")
    ix=selected[d>.0012]
    d=d[d>.0012]
    if not len(ix):
        return (c,r,occ,h),0
    a=q[ix]
    broad=np.clip(noise(a*115,83),-1,1)
    grain=np.clip(noise(a*360,84),-1,1)
    fine=np.clip(noise(a*720,85),-1,1)
    # Keep a narrow discontinuous moist band and a relatively matte
    # dorsal surface. Avoid uniform gloss or painted catchlights.
    wet=smooth(.0012,.0023,d)*(1-smooth(.003,.005,d))
    wet*=.55+.45*smooth(-.6,.6,broad)
    exterior=smooth(.0012,.003,d)
    target=.64+.09*broad-.20*wet+.035*grain
    r[ix]=np.clip(r[ix]*(1-exterior)+target*exterior,.38,.80)
    # Millimetre-scale irregular pebbling, not displacement of the mesh.
    detail=(.000075*grain+.000025*fine)*(1-.55*wet)
    h[ix]=h[ix]+exterior*detail
    # Subtle neutral modulation; never brighten the cavity.
    c[ix]=np.clip(c[ix]*(1+(.07*grain+.035*broad)[:,None]*exterior[:,None]),0,1)
    if not all(np.isfinite(a).all() for a in (c,r,h)):
        raise ValueError("Invalid nasal material result")
    return (c,r,occ,h),len(ix)


def wrap(original,shift,nostril,noise,nose_kind,record):
    def coat(p,n,kind):
        values=original(p,n,kind)
        result,count=refine(p,kind,values,shift,nostril,noise,nose_kind)
        record["batches"]=record.get("batches",0)+1
        record["eligibleTexels"]=record.get("eligibleTexels",0)+count
        changed=np.any(result[0]!=values[0],axis=1)|(result[1]!=values[1])|(result[3]!=values[3])
        record["changedTexels"]=record.get("changedTexels",0)+int(changed.sum())
        if np.any(changed & (kind!=nose_kind)):
            raise ValueError("Non-nasal material changed")
        record["nonNasalUnchanged"]=True
        record["occlusionUnchanged"]=True
        return result
    return coat
