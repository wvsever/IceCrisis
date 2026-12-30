"""DEV eye optics in an eye-local frame: +Z along gaze, +X outward, +Y up."""
import numpy as np

EYE_R = .013
CORNEAL_IOR = 1.376  # provisional visible-light dielectric parameter
IRIS_R = EYE_R - .0007
INNER_R = EYE_R - .00025
CAP_ANGLE = .70


def unit(v):
    v = np.asarray(v, dtype=float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    if not np.isfinite(n).all() or np.any(n < 1e-12):
        raise ValueError("invalid optical direction")
    return v / n


def outer_radius(theta):
    t = np.clip(1 - np.asarray(theta) / CAP_ANGLE, 0, 1)
    return EYE_R * (1 + .045 * t*t*(3-2*t))


def direction(theta, azimuth):
    return np.array([np.sin(theta)*np.cos(azimuth),
                     np.sin(theta)*np.sin(azimuth), np.cos(theta)])


def outer_point_normal(theta, azimuth):
    if not 0 <= theta <= CAP_ANGLE:
        raise ValueError("outside corneal cap")
    radial = direction(theta, azimuth)
    t = 1 - theta / CAP_ANGLE
    derivative = -EYE_R * .045 * 6*t*(1-t) / CAP_ANGLE
    meridian = np.array([np.cos(theta)*np.cos(azimuth),
                         np.cos(theta)*np.sin(azimuth), -np.sin(theta)])
    radius = outer_radius(theta)
    return radial * radius, unit(radial - derivative/radius * meridian)


def dielectric(incident, normal, n_in, n_out):
    """Snell refraction and unpolarized Fresnel reflectance.

    incident points toward the interface; normal points into the incident medium.
    Returns (None, 1) for total internal reflection.
    """
    if not np.isfinite([n_in,n_out]).all() or min(n_in,n_out) <= 0:
        raise ValueError("invalid refractive index")
    i, n = unit(incident), unit(normal)
    c = -float(np.dot(i,n))
    if c < -1e-10:
        raise ValueError("normal faces away from incident medium")
    c = np.clip(c, 0, 1)
    eta = n_in/n_out
    k = 1-eta*eta*(1-c*c)
    if k <= 0:
        return None, 1.
    d = np.sqrt(k)
    rs = (n_in*c-n_out*d)/(n_in*c+n_out*d)
    rp = (n_out*c-n_in*d)/(n_out*c+n_in*d)
    return unit(eta*i + (eta*c-d)*n), float((rs*rs+rp*rp)/2)


def sphere_hit(origin, ray, radius):
    origin, ray = np.asarray(origin, dtype=float), unit(ray)
    b = float(np.dot(origin,ray))
    discriminant = b*b - (np.dot(origin,origin)-radius*radius)
    if discriminant < 0:
        return None
    roots = [-b-np.sqrt(discriminant), -b+np.sqrt(discriminant)]
    forward = [t for t in roots if t > 1e-9]
    return origin + min(forward)*ray if forward else None


def iris_uv(point):
    d = unit(point)
    theta = np.arccos(np.clip(d[2],-1,1))
    azimuth = np.arctan2(d[1],d[0])
    return np.clip(.5 + theta/np.pi*np.array([np.cos(azimuth),np.sin(azimuth)]), .01,.99)


def trace_iris(theta, azimuth, incident, aqueous_ior=1.336):
    """Reference ray from air through front and rear corneal interfaces.

    Concentric inner sphere and curved iris are a simplified optical model;
    no claim of measured bear anatomy or a full ocular volume.
    """
    p, normal = outer_point_normal(theta,azimuth)
    ray, front_f = dielectric(incident,normal,1.,CORNEAL_IOR)
    rear = None if ray is None else sphere_hit(p,ray,INNER_R)
    if rear is None or rear[2] < INNER_R*np.cos(CAP_ANGLE):
        # A ray reaching the rim is outside the two-surface reference model.
        return None
    ray2, rear_f = dielectric(ray,unit(rear),CORNEAL_IOR,aqueous_ior)
    hit = None if ray2 is None else sphere_hit(rear,ray2,IRIS_R)
    if hit is None or hit[2] < IRIS_R*np.cos(np.radians(112)):
        return None
    return dict(uv=iris_uv(hit), iris_hit=hit, front_reflectance=front_f,
                rear_reflectance=rear_f, transmission=(1-front_f)*(1-rear_f))


def cap(radius, theta_max, rings=12, segments=32):
    """One pole plus periodic rings, no duplicate seam or degenerate pole."""
    if rings < 2 or segments < 3:
        raise ValueError("insufficient tessellation")
    v = [direction(0,0)*radius(0)]
    uv = [iris_uv(v[0])]
    tri = []
    for i in range(1,rings+1):
        theta = theta_max*i/rings
        for j in range(segments):
            d = direction(theta,2*np.pi*j/segments)
            v.append(d*radius(theta))
            uv.append(iris_uv(v[-1]))
    for j in range(segments):
        tri.append((0,1+j,1+(j+1)%segments))
    for i in range(rings-1):
        for j in range(segments):
            a = 1+i*segments+j
            b = 1+i*segments+(j+1)%segments
            tri.extend([(a,a+segments,b),(b,a+segments,b+segments)])
    return np.asarray(v), np.asarray(tri), np.asarray(uv)


def corneal_shell(rings=12, segments=32):
    """Closed review-only shell preserving the existing outward envelope."""
    outer, ot, _ = cap(outer_radius,CAP_ANGLE,rings,segments)
    inner, it, _ = cap(lambda _:INNER_R,CAP_ANGLE,rings,segments)
    n = len(outer)
    tris = [*ot, *(it[:,::-1]+n)]
    for j in range(segments):
        a = n-segments+j
        b = n-segments+(j+1)%segments
        tris.extend([(b,a,a+n),(b,a+n,b+n)])
    return np.concatenate([outer,inner]),np.asarray(tris)
