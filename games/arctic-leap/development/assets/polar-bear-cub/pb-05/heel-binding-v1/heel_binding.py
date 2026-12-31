"""Local triangle-weight interpolation for review-only heel pad binding."""
import numpy as np


def interpolate(point, triangle, weights):
    """Barycentric interpolation at a closest point on a nondegenerate face.

    Preserve normalized weights; deterministic four-influence limit.
    No joint additions, geometry movement or cross-paw searches.
    """
    p, t, w = (np.asarray(v, dtype=float) for v in (point, triangle, weights))
    if (p.shape != (3,) or t.shape != (3,3) or w.ndim != 2 or w.shape[0] != 3
            or not all(np.isfinite(v).all() for v in (p,t,w))
            or np.any(w < 0) or not np.allclose(w.sum(axis=1),1.,rtol=0,atol=1e-5)):
        raise ValueError("Invalid skin interpolation inputs")
    a,b=t[1]-t[0],t[2]-t[0]
    gram=np.array([[a@a,a@b],[a@b,b@b]])
    if np.linalg.det(gram)<=1e-20:
        raise ValueError("Degenerate support triangle")
    u,v=np.linalg.solve(gram,np.array([a@(p-t[0]),b@(p-t[0])]))
    bary=np.array([1-u-v,u,v])
    if bary.min() < -1e-4 or bary.max() > 1.0001:
        raise ValueError("Closest point outside support triangle")
    bary=np.clip(bary,0,1)
    bary/=bary.sum()
    result=bary@w
    order=np.argsort(-result,kind="stable")
    result[order[4:]]=0
    return result/result.sum()
