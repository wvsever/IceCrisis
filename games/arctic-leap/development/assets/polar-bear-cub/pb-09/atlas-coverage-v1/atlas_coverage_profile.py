"""DEV-only rescue of isolated, subpixel throat UV triangles.

A center-sampled atlas can miss an entire narrow triangle. Populate only
previously unoccupied texels near isolated triangles, using the nearest
point on their actual UV edges. Never overwrite another island or covered
sample. No global repack, geometry change or atlas size increase.
"""
import hashlib
import numpy as np


def digest(a):
    return hashlib.sha256(np.ascontiguousarray(a).tobytes()).hexdigest()


def rescue(uv, uv_index, attributes, vertex_index, size, baked, mask,
           eligible, enabled):
    t = np.asarray(uv[uv_index], dtype=np.float64) * size
    t[..., 1] = size - t[..., 1]
    lo, hi = t.min(1), t.max(1)
    if (t.shape != (len(vertex_index), 3, 2)
            or mask.shape != (size,size)
            or baked.shape[:2] != mask.shape
            or eligible.shape != (len(t),)
            or not np.isfinite(t).all()):
        raise ValueError("Unexpected atlas inputs")
    original_mask_hash = digest(mask)
    witnesses = []
    skipped_conflicts = 0
    proposed = 0
    claimed = set()
    for i in np.flatnonzero(eligible & ((hi-lo).min(1) < 1.)):
        # Exactly the existing rasterizer's centre test (including tolerance).
        a,b,c = t[i]
        ab,ac = b-a,c-a
        det = ab[0]*ac[1]-ab[1]*ac[0]
        if abs(det) <= 1e-9:
            continue
        low = np.maximum(np.floor(lo[i]-1.25).astype(int),0)
        high = np.minimum(np.ceil(hi[i]+1.25).astype(int),size)
        xx,yy = np.meshgrid(np.arange(low[0],high[0]),np.arange(low[1],high[1]))
        pixels = np.stack([xx.ravel(),yy.ravel()],axis=1)
        if not len(pixels):
            continue
        centers = pixels+.5
        d = centers-a
        u = (d[:,0]*ac[1]-d[:,1]*ac[0])/det
        v = (ab[0]*d[:,1]-ab[1]*d[:,0])/det
        weights = np.stack([1-u-v,u,v],axis=1)
        if (weights>=-.001).all(1).any():
            continue
        # Require isolation from every other chart, not only other eligible
        # triangles. AABB rejection is intentionally conservative.
        overlap = ((hi>=low)&(lo<=high)).all(1)
        overlap[i] = False
        if overlap.any() or mask[pixels[:,1],pixels[:,0]].any():
            skipped_conflicts += 1
            continue
        distance2 = np.full(len(pixels),np.inf)
        bary = np.zeros((len(pixels),3))
        for j,k in ((0,1),(1,2),(2,0)):
            edge=t[i,k]-t[i,j]
            denom=np.dot(edge,edge)
            if denom<=1e-16:
                continue
            s=np.clip(((centers-t[i,j])@edge)/denom,0.,1.)
            closest=t[i,j]+s[:,None]*edge
            d2=((centers-closest)**2).sum(1)
            better=d2<distance2
            distance2[better]=d2[better]
            bary[better]=0.
            bary[better,j]=1-s[better]
            bary[better,k]=s[better]
        near=distance2<=1.25**2
        if not near.any():
            continue
        coords=pixels[near]
        if any(tuple(x) in claimed for x in coords):
            skipped_conflicts+=1
            continue
        values=(bary[near]@attributes[vertex_index[i]]).astype(baked.dtype)
        if not np.isfinite(values).all():
            raise ValueError("Nonfinite interpolated bake data")
        for xy in coords:
            claimed.add(tuple(xy))
        proposed+=len(coords)
        witnesses.append({"triangle":int(i),
                          "uvBoundsPixels":np.stack([lo[i],hi[i]]).tolist(),
                          "authorVertices":attributes[vertex_index[i],:3].tolist(),
                          "samples":int(len(coords)),
                          "sampleSha256":digest(coords)})
        if enabled:
            x,y=coords.T
            if mask[y,x].any():
                raise ValueError("Attempted to overwrite existing texel")
            baked[y,x]=values
            mask[y,x]=True
    return {"originalMaskSha256":original_mask_hash,
            "resultMaskSha256":digest(mask),
            "proposedTexels":proposed,
            "addedTexels":proposed if enabled else 0,
            "rescuedTriangles":len(witnesses),
            "skippedConflicts":skipped_conflicts,
            "witnesses":witnesses}


def wrap(original, reach, fur_kind, enabled, record):
    def rasterize(uv,uv_index,attributes,vertex_index,size):
        baked,mask=original(uv,uv_index,attributes,vertex_index,size)
        if attributes.ndim!=2 or attributes.shape[1]!=7:
            raise ValueError("Unexpected Frost coat atlas attributes")
        # Export-space region includes the two observed ventral throat
        # witnesses; exclude paws, nose, eyelids and mouth boundary.
        p=reach(attributes[:,:3])
        x,y,z=p.T
        throat=(np.abs(x)<.11)&(y>.48)&(y<.64)&(z>.23)&(z<.45)
        eligible=(throat & (attributes[:,6]==fur_kind))[vertex_index].all(1)
        record.append(rescue(uv,uv_index,attributes,vertex_index,size,
                             baked,mask,eligible,enabled))
        return baked,mask
    return rasterize
