"""Reading and strict validation of scenes/<sceneId>.layout.json."""

from __future__ import annotations

import functools
import math
from pathlib import Path
from typing import Any

from af_contracts import canonical, schema
from af_contracts.descriptor import REFERENCE_CAMERAS
from af_contracts.errors import ContractError
from af_contracts.receipts import check_unique

SCHEMA_FILE = Path(__file__).resolve().parent.parent / "layout.schema.json"
REQUIRED_LIGHTING = frozenset({"neutral-overcast", "clear-daylight", "golden-hour"})


@functools.cache
def _schema() -> dict[str, Any]:
    return canonical.read_json(SCHEMA_FILE)


def read_layout(path: Path) -> dict[str, Any]:
    layout = canonical.read_json(path)
    try:
        check_layout(layout)
    except ContractError as error:
        raise ContractError(f"{path}: {error}") from None
    return layout


def check_layout(layout: Any) -> None:
    """Everything that can be decided without built assets. Unknown keys are refused by the schema."""
    schema.check(layout, _schema(), _schema(), "$")
    floes, structures, lighting = layout.get("floes"), layout.get("structures"), layout["lighting"]
    for items, where in (
        (layout["lodPolicies"], "$.lodPolicies"), (layout["cameras"], "$.cameras"),
        (layout["clearanceAnchors"], "$.clearanceAnchors"), (lighting["profiles"], "$.lighting.profiles"),
        *(((floes["keepOut"], "$.floes.keepOut"), (floes["explicit"], "$.floes.explicit")) if floes else ()),
        *(((structures["placements"], "$.structures.placements"),) if structures else ()),
    ):
        check_unique([item["id"] for item in items], where, "id")
    check_unique([item["assetId"] for item in layout["tileSets"]], "$.tileSets", "assetId")
    check_unique([item["idPrefix"] for item in layout["tileSets"]], "$.tileSets", "idPrefix")

    low, high = layout["extent"]["min"], layout["extent"]["max"]
    if any(a >= b for a, b in zip(low, high)):
        raise ContractError("$.extent: min must be less than max")

    policies = {policy["id"]: policy for policy in layout["lodPolicies"]}
    for policy in layout["lodPolicies"]:
        distances = policy["minSwitchDistancesMetres"]
        if any(a >= b for a, b in zip(distances, distances[1:])):
            raise ContractError(f"$.lodPolicies {policy['id']}: minSwitchDistancesMetres must increase strictly")
    for user in [*layout["tileSets"], *([floes] if floes else []), *([{"assetId": "structures", **structures}] if structures else []),
                 *(item for item in (structures["placements"] if structures else []) if "lodPolicy" in item)]:
        if user["lodPolicy"] not in policies:
            raise ContractError(f"$: {user['assetId']} uses the unknown LOD policy {user['lodPolicy']!a}")

    required, cameras = REFERENCE_CAMERAS.get(layout["sceneId"]), layout["cameras"]
    present = {camera["id"] for camera in cameras}
    if required is not None and present != required:
        raise ContractError(f"$.cameras: missing {sorted(required - present)}, unexpected {sorted(present - required)}")
    for camera in cameras:
        where = f"$.cameras {camera['id']}"
        if camera["near"] >= camera["far"]:
            raise ContractError(f"{where}: near must be less than far")
        if math.dist(camera["position"], camera["target"]) < 1:
            raise ContractError(f"{where}: position and target must be at least 1 m apart")
        if camera["position"][1] < 1:
            raise ContractError(f"{where}: must be at least 1 m above the water")
        if not all(a <= p <= b for a, p, b in zip(low, camera["position"], high)):
            raise ContractError(f"{where}: position is outside the extent")
    present = {profile["id"] for profile in lighting["profiles"]}
    if not REQUIRED_LIGHTING <= present:
        raise ContractError(f"$.lighting.profiles: missing {sorted(REQUIRED_LIGHTING - present)}")
