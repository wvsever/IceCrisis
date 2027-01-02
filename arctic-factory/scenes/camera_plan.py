"""Data-only custom camera plans, shared by local DEV scene producers."""
from __future__ import annotations

import copy
import hashlib
import json
import math
import re
from pathlib import Path

from af_scenes.layout import check_layout
from camera_presets import vertical_fov

MAX_PLAN_BYTES = 65536
MAX_CAMERAS = 32


def read_plan(path: Path) -> list:
    """Read a bounded JSON array; duplicate keys and non-finite numbers are errors."""
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"duplicate JSON key {key}")
            result[key] = value
        return result

    def invalid(value):
        raise ValueError(f"non-finite number {value}")

    with path.open("rb") as stream:
        raw = stream.read(MAX_PLAN_BYTES + 1)
    if len(raw) > MAX_PLAN_BYTES:
        raise ValueError("camera plan exceeds 64 KiB")
    plan = json.loads(raw, object_pairs_hook=unique, parse_constant=invalid)
    if not isinstance(plan, list) or not 1 <= len(plan) <= MAX_CAMERAS:
        raise ValueError("camera plan must be an array of 1–32 cameras")
    return plan


def camera_record(spec: dict) -> dict:
    """Normalize an explicit world-space pose to the existing scene camera schema."""
    required = {"id", "purpose", "position", "target", "near", "far"}
    optical = {"verticalFovDegrees", "focalLengthMm"}
    if not isinstance(spec, dict) or not required <= spec.keys() or spec.keys() - required - optical:
        raise ValueError("camera requires id, purpose, position, target, near, far and one lens field")
    if len(spec.keys() & optical) != 1:
        raise ValueError("choose exactly one of verticalFovDegrees and focalLengthMm")
    if not isinstance(spec["id"], str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", spec["id"]):
        raise ValueError("camera id must be a lowercase hyphenated slug")
    if not isinstance(spec["purpose"], str) or not spec["purpose"].strip():
        raise ValueError("camera purpose must not be empty")

    def number(value):
        if type(value) not in (int, float) or not math.isfinite(value):
            raise ValueError("camera values must be finite numbers")
        return value

    for key in ("position", "target"):
        if not isinstance(spec[key], list) or len(spec[key]) != 3:
            raise ValueError(f"{key} must be a three-element array")
        for value in spec[key]:
            number(value)
    near, far = number(spec["near"]), number(spec["far"])
    if not 0 < near < far:
        raise ValueError("camera requires 0 < near < far")
    if math.dist(spec["position"], spec["target"]) < 1:
        raise ValueError("camera position and target must be at least one metre apart")
    if math.hypot(spec["position"][0] - spec["target"][0], spec["position"][2] - spec["target"][2]) < 1e-6:
        raise ValueError("exactly vertical camera directions are ambiguous; use near-nadir")
    fov = (vertical_fov(number(spec["focalLengthMm"])) if "focalLengthMm" in spec
           else number(spec["verticalFovDegrees"]))
    if not 5 <= fov <= 100:
        raise ValueError("vertical field of view must be 5–100 degrees")
    return {**{key: copy.deepcopy(spec[key]) for key in sorted(required)}, "verticalFovDegrees": fov}


def apply_plan(layout: dict, plan: list) -> dict:
    """Append views without altering canonical cameras, lighting, geometry or placement."""
    if not isinstance(plan, list) or not 1 <= len(plan) <= MAX_CAMERAS:
        raise ValueError("camera plan must contain 1–32 cameras")
    result = copy.deepcopy(layout)
    used = {camera["id"] for camera in result["cameras"]}
    for spec in plan:
        camera = camera_record(spec)
        if camera["id"] in used:
            raise ValueError(f"duplicate camera id {camera['id']}")
        used.add(camera["id"])
        result["cameras"].append(camera)
    check_layout(result)
    return result


def snapshot(layout: dict) -> tuple[bytes, str]:
    """Hash the exact normalized layout bytes consumed by compose and clearance."""
    data = (json.dumps(layout, sort_keys=True, indent=2, allow_nan=False, ensure_ascii=False) + "\n").encode("utf-8")
    return data, hashlib.sha256(data).hexdigest()
