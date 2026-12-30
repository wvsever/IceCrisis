"""Pose-specific, bounded LBS corrective offsets in export-rest (R) axes."""
import numpy as np


def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)


def pairs():
    for side in ("L","R"):
        for upstream,downstream in (("scapula","upperarm"),("upperarm","forearm"),
                                    ("thigh","shin"),("forearm","paw"),("shin","foot")):
            yield upstream+"."+side,downstream+"."+side


def skin_points(v,names,w,bones,pose):
    out=np.zeros_like(v,dtype=float)
    for i,n in enumerate(names):
        rows=w[:,i]>0
        out[rows]+=w[rows,i,None]*((v[rows]-bones[n][0])@pose.rot[n].T+pose.pos[n])
    return out


def correction(v,names,w,bones,pose,eligible):
    """Approximate local radial preservation at a shared joint pivot.

    Replace only the adjacent pair's radial linear blend with its nearest
    proper rotation, then solve the full LBS Jacobian for a rest-space
    offset. Use the strongest compact envelope, never stack corrections.
    Guard singular blends, disconnected pivots and excessive displacement.
    This is not a tissue simulation or a guarantee of preserved volume.
    """
    v,w=np.asarray(v,float),np.asarray(w,float)
    eligible=np.asarray(eligible,bool)
    if (v.ndim!=2 or v.shape[1]!=3 or w.shape!=(len(v),len(names))
            or eligible.shape!=(len(v),) or len(set(names))!=len(names)
            or not np.isfinite(v).all() or not np.isfinite(w).all()
            or (w<0).any() or not np.allclose(w.sum(1),1.,atol=1e-6,rtol=0)):
        raise ValueError("invalid corrective input")
    delta=np.zeros_like(v)
    best=np.zeros(len(v))
    report={}
    for upstream,downstream in pairs():
        i,j=names.index(upstream),names.index(downstream)
        a,pivot,_=bones[upstream]
        head,b,_=bones[downstream]
        if not np.allclose(head,pivot,atol=1e-8,rtol=0):
            raise ValueError("disconnected rest corrective pivot")
        size=min(np.linalg.norm(pivot-a),np.linalg.norm(b-head))
        if not np.isfinite(size) or size<=1e-8:
            raise ValueError("degenerate corrective joint")
        ru,rd=pose.rot[upstream],pose.rot[downstream]
        key=upstream+"/"+downstream
        gap=np.linalg.norm(pose.point(upstream,pivot)-pose.pos[downstream])
        if gap>1e-7:
            report[key]={"status":"skipped-disconnected-pose","gap_m":float(gap)}
            continue
        mass=w[:,i]+w[:,j]
        share=np.divide(w[:,j],mass,out=np.zeros_like(mass),where=mass>0)
        radial=v-pivot
        distance=np.linalg.norm(radial,axis=1)/size
        envelope=smooth(1.0,.45,distance)*smooth(.12,.50,mass)
        # Exclude sole/toe region and midline; no attachment detail morphs.
        side=1 if downstream.endswith(".L") else -1
        envelope*=smooth(.02,.07,side*v[:,0])
        envelope*=smooth(.035,.065,v[:,1])
        score=envelope*mass*4*share*(1-share)
        rows=np.flatnonzero(eligible & (score>best) & (score>1e-8))
        if not len(rows):
            report[key]={"status":"no-eligible-vertices"}
            continue
        s=share[rows,None,None]
        blend=(1-s)*ru+s*rd
        u,singular,vt=np.linalg.svd(blend)
        polar=u@vt
        good=(singular[:,-1]>.20)&(np.linalg.det(polar)>0)
        # Nearest proper rotation removes blend-induced radial contraction.
        target=mass[rows,None]*envelope[rows,None]*np.einsum(
            "nij,nj->ni",polar-blend,radial[rows])
        # Include every influence in the inverse, not just the corrected pair.
        jac=np.einsum("ni,ijk->njk",w[rows],np.stack([pose.rot[n] for n in names]))
        values=np.linalg.svd(jac,compute_uv=False)
        good &= values[:,-1]>.25
        active=rows[good]
        offsets=np.linalg.solve(jac[good],target[good,:,None])[:,:,0] if good.any() else np.empty((0,3))
        lengths=np.linalg.norm(offsets,axis=1)
        cap=.08*size
        offsets*=np.minimum(1.,cap/np.maximum(lengths,1e-12))[:,None]
        delta[active]=offsets
        best[active]=score[active]
        report[key]={"status":"computed","eligible":int(len(rows)),
                     "solved":int(good.sum()),"skipped_ill_conditioned":int((~good).sum()),
                     "capped":int((lengths>cap).sum())}
    return delta,report


def peak_frames(bones, motions):
    """Select maximum relative joint rotation per pair and clip."""
    selections={}
    for clip,frames in motions.items():
        chosen={}
        for upstream,downstream in pairs():
            # Relative rigid rotation is expressed in a shared author frame.
            angles=[np.arccos(np.clip((np.trace(p.rot[upstream].T@p.rot[downstream])-1)/2,-1.,1.))
                    for p in frames]
            index=int(np.argmax(angles))
            chosen[upstream+"/"+downstream]={"frame":index,"angle_rad":float(angles[index])}
        selections[clip]=chosen
    return selections
