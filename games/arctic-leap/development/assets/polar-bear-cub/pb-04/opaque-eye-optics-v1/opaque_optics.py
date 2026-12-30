"""DEV numerical prototype for one opaque eye surface, not a runtime shader."""
import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "corneal-optics-v1"))
from optics import (EYE_R, IRIS_R, CAP_ANGLE, CORNEAL_IOR, cap, dielectric,
                    iris_uv, outer_radius, outer_point_normal, sphere_hit, unit)

EFFECTIVE_IOR = 1.336
RINGS, SEGMENTS = 14, 28
DETAIL_START_PX, DETAIL_FULL_PX = 6., 20.
RIM_FADE_START = .50


def smoothstep(a, b, x):
    t = np.clip((x-a)/(b-a), 0., 1.)
    return float(t*t*(3-2*t))


def eye_mesh():
    """Single opaque surface; preserve the original radius and cap envelope."""
    return cap(outer_radius, np.radians(112), RINGS, SEGMENTS)


def approximate(theta, azimuth, incident, diameter_px, angular_footprint=0.):
    """Provisional shader-port contract in eye-local rest coordinates.

    Collapse the two interfaces to one effective refraction and one sphere
    intersection. No screen colour, background, or transparent pass is needed.
    Retain the front corneal Fresnel term independently of the collapsed ray.
    Return bounded UV and reflection even when the refracted ray misses.
    """
    if not np.isfinite([theta,azimuth,diameter_px,angular_footprint]).all():
        raise ValueError("nonfinite eye inputs")
    if theta < 0 or theta > np.radians(112) or min(diameter_px,angular_footprint)<0:
        raise ValueError("invalid eye inputs")
    incident = unit(incident)
    radial = np.array([np.sin(theta)*np.cos(azimuth),
                       np.sin(theta)*np.sin(azimuth),np.cos(theta)])
    base = iris_uv(radial)
    weight = smoothstep(DETAIL_START_PX,DETAIL_FULL_PX,diameter_px)
    rim = 1.-smoothstep(RIM_FADE_START,CAP_ANGLE,theta)
    roughness = float(np.sqrt(.10**2 + min(.24,angular_footprint)**2))
    if theta < CAP_ANGLE:
        p,n = outer_point_normal(theta,azimuth)
    else:
        p,n = radial * EYE_R,radial
    if np.dot(incident,n)>=0:
        raise ValueError("back-facing incident ray")
    _,front_f = dielectric(incident,n,1.,CORNEAL_IOR)
    if weight*rim == 0.:
        # Keep the wet dielectric reflection while omitting iris ray work
        # on tiny eyes or outside the corneal cap.
        return dict(uv=base,raw_uv=base,detail_weight=0.,reflection=front_f,
                    roughness=roughness,hit=False)
    ray,_ = dielectric(incident,n,1.,EFFECTIVE_IOR)
    hit = None if ray is None else sphere_hit(p,ray,IRIS_R)
    if hit is None or hit[2] < IRIS_R*np.cos(np.radians(112)):
        return dict(uv=base,raw_uv=base,detail_weight=0.,reflection=front_f,
                    roughness=roughness,hit=False)
    raw = iris_uv(hit)
    w = weight*rim
    return dict(uv=base+(raw-base)*w,raw_uv=raw,detail_weight=w,
                reflection=front_f,roughness=roughness,hit=True)
