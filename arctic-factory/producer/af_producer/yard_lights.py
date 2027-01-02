"""Generic local photographic light plan, in step with runtime/src/yard-lights.js."""
import math

MAX_LIGHTS = 8


def within(v, low, high):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and low <= v <= high


def vec3(v):
    return isinstance(v, (tuple, list)) and len(v) == 3 and all(within(x, -math.inf, math.inf) for x in v)


def transform(m, point):
    x, y, z = point
    return [m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] for i in range(3)]


def plan_photographic_lights(instances, model, lamp_exposure):
    if model not in ("twilight", "night"):
        return []
    if not within(lamp_exposure, 0, math.inf):
        raise ValueError("invalid lamp exposure")
    lights, ids = [], set()
    for i in instances:
        for l in i.get("photographicLights", []):
            if len(lights) >= MAX_LIGHTS:
                raise ValueError("photographic light review exceeds eight fixtures")
            m = i["matrix"]
            if len(m) != 16 or not all(within(v, -math.inf, math.inf) for v in m):
                raise ValueError("invalid fixture matrix")
            if not isinstance(l["id"], str) or not l["id"] or l["id"] in ids:
                raise ValueError("invalid or duplicate photographic light id")
            if (not all(vec3(l[k]) for k in ("position", "target", "color"))
                    or not all(within(v, 0, 1) for v in l["color"])
                    or not within(l["intensityCandela"], 0, 20000)
                    or not within(l["halfAngleDegrees"], 1, 89)
                    or not within(l["penumbra"], 0, 1)
                    or not within(l["rangeMetres"], .1, 100)):
                raise ValueError("invalid photographic light parameters")
            position, target = transform(m, l["position"]), transform(m, l["target"])
            if not vec3(position) or not vec3(target) or math.dist(position, target) < 1e-6:
                raise ValueError("invalid photographic light direction")
            ids.add(l["id"])
            lights.append(dict(id=l["id"], position=position, target=target, color=list(l["color"]),
                               intensity=l["intensityCandela"] * lamp_exposure,
                               angle=math.pi * l["halfAngleDegrees"] / 180,
                               penumbra=l["penumbra"], range=l["rangeMetres"]))
    return sorted(lights, key=lambda l: l["id"])
