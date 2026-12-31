"""Fixed, auditable scene image profiles; no geometry or schedule changes."""
import struct

PROFILES = {
    "synthetic": (320, 240, 4),
    "pr-regression": (640, 360, 12),
    "full-review": (960, 540, 12),
}


def profile(name, synthetic=False):
    if name not in PROFILES or (name == "synthetic") != synthetic:
        raise ValueError("Invalid scene render profile")
    width, height, samples = PROFILES[name]
    return {"name": name, "width": width, "height": height, "samples": samples,
            "device": "CPU", "artisticAcceptance": False}


def validate_profile(observed, expected):
    if observed != expected:
        raise ValueError("Scene render profile mismatch")


def validate_png_header(header, expected):
    if len(header) != 13 or struct.unpack_from(">II", header) != (expected["width"], expected["height"]):
        raise ValueError("Scene evidence image dimensions mismatch")
