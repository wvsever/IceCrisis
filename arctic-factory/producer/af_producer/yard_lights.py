"""Photographic local fixture plan, kept in step with runtime/src/yard-lights.js."""
import math

NODE = "AF-LANDMARK-001/yard_lamp"
MAX_LIGHTS = 8
APERTURE = (0, 4.35, -0.41)
GROUND = (0, 0, -0.41)


def transform(m, point):
    x, y, z = point
    return [m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] for i in range(3)]


def plan_yard_lights(instances, model, lamp_exposure):
    if model not in ("twilight", "night"):
        return []
    if not math.isfinite(lamp_exposure) or lamp_exposure < 0:
        raise ValueError("invalid lamp exposure")
    fixtures = sorted((i for i in instances if i["node"] == NODE), key=lambda i: i["id"])
    if len(fixtures) > MAX_LIGHTS:
        raise ValueError("yard light review exceeds eight fixtures")
    result = []
    for i in fixtures:
        m = i["matrix"]
        if len(m) != 16 or not all(math.isfinite(v) for v in m):
            raise ValueError("invalid fixture matrix")
        result.append(dict(id=i["id"], position=transform(m, APERTURE), target=transform(m, GROUND),
                           color=[1, .78, .56], intensity=300 * lamp_exposure, angle=math.pi * 48 / 180,
                           penumbra=.35, range=14))
    return result
