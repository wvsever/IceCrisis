"""Shared CPU Cycles quality settings, independent of Blender and maturity stage."""

import math

WATER_VOLUME_BOUNCES = 2
WATER_SCATTERING_ANISOTROPY = 0.8  # provisional forward-scattering phase parameter


def water_scattering_density(value):
    """Bound the experimental homogeneous coefficient in inverse metres."""
    value = float(value)
    if not math.isfinite(value) or not 0 <= value <= 1:
        raise ValueError("water scattering must be between 0 and 1 per metre")
    return value


# Samples are an upper limit: adaptive sampling stops where the noise is below the threshold.
QUALITY = {
    "preview": {"size": (960, 540), "samples": 48, "noise": 0.08, "bounces": 4},
    "inspection": {"size": (1280, 720), "samples": 160, "noise": 0.03, "bounces": 6},
    "full": {"size": (1920, 1080), "samples": 768, "noise": 0.01, "bounces": 10},
}

def review_settings(quality="preview", size=None, samples=None, seed=1, threads=0):
    """Preserve the historical small review defaults, but honor higher quality profiles."""
    profile = QUALITY[quality]
    if size is None:
        size = "640x360" if quality == "preview" else "x".join(map(str, profile["size"]))
    try:
        width, height = map(int, size.split("x"))
    except (ValueError, AttributeError):
        raise ValueError("size must be WIDTHxHEIGHT") from None
    if width <= 0 or height <= 0:
        raise ValueError("image dimensions must be positive")
    samples = (24 if quality == "preview" else profile["samples"]) if samples is None else samples
    if samples <= 0 or threads < 0 or not 0 <= seed <= 2147483647:
        raise ValueError("samples must be positive, threads nonnegative, and seed a nonnegative 31-bit integer")
    return {"quality": quality, "size": f"{width}x{height}", "samples": samples,
            "seed": seed, "threads": threads}
