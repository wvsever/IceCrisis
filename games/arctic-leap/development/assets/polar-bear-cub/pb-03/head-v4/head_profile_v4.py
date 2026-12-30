"""PB-03 v4: restrained head correction with broad attachment transitions.

Independent authored DEV geometry, in producer pre-reach metres.
"""
import numpy as np


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t**3*(10.+t*(-15.+6.*t))


def band(v, lo, rise, fall, hi):
    return smooth((v-lo)/(rise-lo))*smooth((hi-v)/(hi-fall))


def clearance(q, center, inner, outer):
    return smooth((np.linalg.norm(q-center,axis=-1)-inner)/(outer-inner))


def paired(q, center, inner, outer):
    c = np.asarray(center)
    return clearance(q,c,inner,outer)*clearance(q,c*[-1,1,1],inner,outer)


def sculpt(points, shift, eye, mouth_height):
    """Continuous local deformation; exact zero at shared interfaces."""
    p = np.asarray(points,dtype=np.float64)
    if p.ndim<1 or p.shape[-1]!=3 or not np.isfinite(p).all():
        raise ValueError("Expected finite XYZ points")
    q = p-shift
    x,y,z = np.moveaxis(q,-1,0)
    seam = smooth((z-.365)/.085)*smooth((y-.555)/.045)
    # Wide transition zones prevent an isolated unmodified orbital island
    # or lip strip from becoming a raised ridge in the surrounding skin.
    orbit = paired(q,np.asarray(eye)-shift,.026,.095)
    ear = paired(q,(.089,.726,.346),.034,.085)
    nose = clearance(q,(0.,.6695,.608),.034,.080)
    lip = smooth((np.abs(y-mouth_height(z))-.008)/.048)
    lip = 1.-smooth((z-.415)/.068)*(1.-lip)
    guard = seam*orbit*ear*nose*lip
    # Keep corrections behind and above/below the muzzle attachments.
    crown = band(z,.365,.440,.480,.570)*smooth((y-.695)/.050)
    crown *= 1.-smooth((np.abs(x)-.045)/.065)
    cheek = band(z,.365,.420,.455,.525)*band(y,.575,.630,.680,.755)
    throat = band(z,.365,.425,.450,.520)*band(y,.555,.585,.605,.650)
    throat *= 1.-smooth((np.abs(x)-.055)/.075)
    delta = np.stack([-.10*x*cheek,-.010*crown+.008*throat,
                      np.zeros_like(z)],axis=-1)*guard[...,None]
    return p+delta


def inverse_field(baseline, shift, eye, mouth_height, fraction):
    """Pull back the original implicit field through the v4 deformation.

    The canonical producer then regenerates the mouth cut, normals, coat,
    groom and skin weights in the new geometry, rather than transferring
    the raw review mesh's indices to a different triangulation.
    """
    if not np.isfinite(fraction) or not 0.<fraction<=1.:
        raise ValueError("Invalid sculpt fraction")
    shift = np.asarray(shift,dtype=float)

    def displacement(points):
        return fraction*(sculpt(points,shift,eye,mouth_height)-points)

    def evaluate(points):
        p = np.asarray(points)
        if p.ndim<1 or p.shape[-1]!=3 or not np.isfinite(p).all():
            raise ValueError("Expected finite XYZ points")
        flat = np.asarray(p,dtype=float).reshape(-1,3)
        q = flat-shift
        # The map preserves Z; Y support includes the maximum displacement
        # margin. Unaffected points go to the original field unchanged.
        active = (q[:,2]>.365)&(q[:,2]<.570)&(q[:,1]>.535)&(q[:,1]<.84)&(np.abs(q[:,0])<.28)
        if not active.any():
            return baseline(p)
        original = flat[active]
        x = original.copy()
        for _ in range(32):
            nxt = original-displacement(x)
            if np.max(np.abs(nxt-x))<=1e-8:
                x = nxt
                break
            x = nxt
        residual = np.max(np.abs(x+displacement(x)-original))
        if not np.isfinite(residual) or residual>1e-7:
            raise ValueError(f"PB03 inverse sculpt did not converge: {residual}")
        result = flat.copy()
        result[active] = x
        return baseline(result.reshape(p.shape))
    return evaluate
