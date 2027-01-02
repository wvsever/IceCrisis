"""Baseline-bound append-only decoration candidates for local DEV review."""
from __future__ import annotations

import copy
import math
import re
from pathlib import Path

from af_contracts import canonical
from .layout import check_layout

MAX_BYTES = 256 * 1024
MAX_PLACEMENTS = 512
FIELDS = {"sceneId", "profile", "layer", "seed", "baselineLayoutSha256",
          "requested", "proposed", "placements"}
PLACEMENT_FIELDS = {"id", "assetId", "part", "x", "y", "z", "yawDegrees"}


def layout_sha256(layout: dict) -> str:
    return canonical.sha256_hex(canonical.serialize(layout))


def read_plan(path: Path) -> dict:
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("decoration plan exceeds 256 KiB")
    plan = canonical.parse(raw)
    if not isinstance(plan, dict):
        raise ValueError("decoration plan must be an object")
    return plan


def apply_plan(layout: dict, plan: dict, profile: str) -> dict:
    """Append only explicitly proposed decoration records; never change authored placements.

    The canonical layout hash ties a candidate to its exact expanded baseline.
    This is not a trusted geometry receipt: compose, clearance and photographic
    review remain necessary and a human or agent must inspect gameplay corridors.
    """
    check_layout(layout)
    if not isinstance(plan, dict) or set(plan) != FIELDS:
        raise ValueError("unexpected decoration plan fields")
    if (plan["sceneId"] != layout["sceneId"] or plan["profile"] != profile
            or plan["baselineLayoutSha256"] != layout_sha256(layout)):
        raise ValueError("decoration plan does not match the baseline layout or profile")
    structures = layout.get("structures")
    if (not structures or structures.get("gameGround") or "collections" in structures
            or not any(tile["assetId"] == "AF-TERRAIN-001" for tile in layout["tileSets"])):
        raise ValueError("requires expanded AF-TERRAIN-001 land without gameGround")
    layer, items = plan["layer"], plan["placements"]
    if not isinstance(layer, str) or not re.fullmatch(r"decor-[a-z0-9]+(?:[-_]+[a-z0-9]+)*", layer):
        raise ValueError("invalid decoration layer")
    if (type(plan["seed"]) is not int or type(plan["requested"]) is not int
            or type(plan["proposed"]) is not int or not isinstance(items, list)
            or not 1 <= len(items) == plan["proposed"] <= plan["requested"] <= 4096
            or len(items) > MAX_PLACEMENTS):
        raise ValueError("invalid or empty decoration placement count")
    result = copy.deepcopy(layout)
    used = {item["id"] for item in structures["placements"]}
    used |= {item["id"] + "-fill" for item in structures["placements"] if "fill" in item}
    used |= {item["id"] for item in layout.get("floes", {}).get("explicit", [])}
    low, high = layout["extent"]["min"], layout["extent"]["max"]
    for item in items:
        if not isinstance(item, dict) or set(item) != PLACEMENT_FIELDS:
            raise ValueError("only ordinary ground placement fields are permitted")
        name = item["id"]
        if (not isinstance(name, str) or not re.fullmatch(re.escape(layer) + r"-[0-9]{4}", name)
                or name in used):
            raise ValueError("invalid or duplicate decorative placement ID")
        if item["assetId"] not in ("AF-ROCK-001", "AF-PLANT-001") or item["y"] != "ground":
            raise ValueError("only rock and plant ground decorations are permitted")
        if any(type(item[k]) not in (int, float) or not math.isfinite(item[k]) for k in ("x", "z", "yawDegrees")):
            raise ValueError("decoration coordinates must be finite numbers")
        if not (low[0] <= item["x"] <= high[0] and low[2] <= item["z"] <= high[2]):
            raise ValueError("decoration lies outside scene extent")
        used.add(name)
        result["structures"]["placements"].append(copy.deepcopy(item))
    result["limitations"].append("DEV decoration review candidate; external plan SHA-256 "
                                 + canonical.sha256_hex(canonical.serialize(plan)))
    check_layout(result)
    return result
