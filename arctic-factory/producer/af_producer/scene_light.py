"""A lighting profile of a scene descriptor in numbers for an offline renderer. Standard library only, so it can be tested without Blender.

Follows runtime/src/lighting.js, whose recipes are repeated here; a test compares the two. All light is multiplied by the exposure:
1.2 * 2^EV100 cd/m2 becomes 1.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

RECIPES = {
    "clear": {"zenith": (460, 1580, 4320), "horizon": (8620, 10780, 10750), "sunward": (31740, 30420, 26140), "cloudCover": 0.22, "cloudLuminance": 9000},
    "overcast": {"zenith": (5900, 6200, 6500), "horizon": (3150, 3400, 3700), "sunward": (3700, 3900, 4100), "cloudCover": 1, "cloudLuminance": 5600},
    "golden": {"zenith": (40, 300, 1120), "horizon": (2620, 3310, 2690), "sunward": (13560, 11090, 6870), "cloudCover": 0.35, "cloudLuminance": 2400},
    "twilight": {"zenith": (0.65, 1.8, 5.5), "horizon": (2.4, 3.8, 6.0), "sunward": (8.0, 5.0, 4.0), "cloudCover": 0.18, "cloudLuminance": 2.8},
    "night": {"zenith": (0.0015, 0.003, 0.008), "horizon": (0.004, 0.006, 0.012), "sunward": (0.009, 0.011, 0.016), "cloudCover": 0.12, "cloudLuminance": 0.003},
}
HORIZON_DECAY = 3.2
HAZE_SUNWARD = 0.3                          # as in lighting.js
ABSORPTION_WATER = (0.33, 0.075, 0.055)     # per metre, red to blue: clear coastal water; an estimate


@dataclass(frozen=True)
class Light:
    model: str
    sun: tuple                  # unit vector towards the sun, runtime axes
    azimuth: float
    elevation: float
    sun_lux: float
    sun_strength: float         # exposed irradiance on a surface that faces the sun
    sun_colour: tuple
    sun_degrees: float          # apparent width; cloud spreads it
    exposure: float
    lamp_exposure: float         # optional separate photographic bracket for emissive glazing proxies
    zenith: tuple
    horizon: tuple
    sunward: tuple
    sky_illuminance: float      # exposed, green, on level ground
    cloud: tuple
    cloud_cover: float
    haze: tuple
    haze_sunward: tuple
    haze_per_metre: float
    haze_height: float


def sun_direction(azimuth, elevation):
    a, e = math.radians(azimuth), math.radians(elevation)
    return math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def describe(profile) -> Light:
    slug, given = profile["sky"]["recipe"], profile["sky"].get("parameters") or {}
    model = {"blue-hour": "twilight", "polar-night": "night"}.get(slug)
    if model is None:
        model = next((m for m, words in (("overcast", ("overcast",)), ("golden", ("golden",)), ("clear", ("clear", "daylight"))) if any(w in slug for w in words)), None)
    if model is None:
        raise ValueError(f"unknown sky recipe {slug!r}")
    recipe, exposure = RECIPES[model], 1 / (1.2 * 2 ** profile["exposureEv100"])
    lamp_ev = profile.get("lampExposureEv100", profile["exposureEv100"])
    if isinstance(lamp_ev, bool) or not isinstance(lamp_ev, (int, float)) or not math.isfinite(lamp_ev) or not -10 <= lamp_ev <= 24:
        raise ValueError("lampExposureEv100 is out of range")
    lamp_exposure = 1 / (1.2 * 2 ** lamp_ev)
    scaled = {k: tuple(v * given.get("luminanceScale", 1) * given.get(f"{k}Scale", 1) * exposure for v in recipe[k]) for k in ("zenith", "horizon", "sunward")}
    sun = sun_direction(profile["sunAzimuthDegrees"], profile["sunElevationDegrees"])
    flat = math.hypot(sun[0], sun[2]) or 1e-6
    rings, sectors, total = 24, 48, 0.0
    for r in range(rings):                  # cosine-weighted hemisphere, as skyIlluminance() in lighting.js
        sin2 = (r + 0.5) / rings
        fall = math.exp(-math.sqrt(1 - sin2) * HORIZON_DECAY)
        for k in range(sectors):
            a = (k + 0.5) / sectors * 2 * math.pi
            facing = max(0.0, (math.cos(a) * sun[0] + math.sin(a) * sun[2]) / flat) ** 3
            total += mix(scaled["zenith"], mix(scaled["horizon"], scaled["sunward"], facing), fall)[1] * math.pi / (rings * sectors)
    body = mix(scaled["horizon"], scaled["sunward"], 0.6)
    bright = given.get("cloudLuminance", recipe["cloudLuminance"]) * given.get("luminanceScale", 1) * exposure
    haze, tint = profile["haze"], profile["haze"]["colour"]
    tint = [v / max(tint) for v in tint] if max(tint) > 0 else [1, 1, 1]
    low = math.exp(-0.15 * HORIZON_DECAY)   # haze shows the sky a little above the horizon
    lux = profile["sunIlluminanceLux"] if profile["sunElevationDegrees"] > 0 else 0.0
    return Light(
        model=model, sun=sun, azimuth=profile["sunAzimuthDegrees"], elevation=profile["sunElevationDegrees"], sun_lux=lux, sun_strength=lux * exposure,
        sun_colour=tuple(profile["sunColour"]), sun_degrees=18.0 if model == "overcast" else 0.53, exposure=exposure, lamp_exposure=lamp_exposure, **scaled, sky_illuminance=total,
        cloud=tuple(v / body[1] * bright for v in body) if body[1] > 0 else (0.0, 0.0, 0.0), cloud_cover=given.get("cloudCover", recipe["cloudCover"]),
        haze=tuple(v * t for v, t in zip(mix(scaled["zenith"], scaled["horizon"], low), tint)),
        haze_sunward=tuple(v * t for v, t in zip(mix(scaled["zenith"], mix(scaled["horizon"], scaled["sunward"], HAZE_SUNWARD), low), tint)),
        haze_per_metre=haze["densityPerMetre"], haze_height=haze.get("heightFalloffMetres") or 1e7)


def stops(middle, bright):
    """Stops to brighten a picture by, from log2 of its average light and of its brightest parts. It goes part of the way to middle
    grey, so dusk stays darker than noon, and never so far that sunlit snow loses its drawing."""
    wanted = 0.65 * (math.log2(0.18) - middle)
    return round(max(-1.0, min(wanted, 2.0, max(0.0, 1.0 - bright))), 2)
