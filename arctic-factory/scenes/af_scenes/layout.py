"""Reading and strict validation of scenes/<sceneId>.layout.json."""

from __future__ import annotations

import functools
import hashlib
import math
import sys
from pathlib import Path
from typing import Any

from af_contracts import canonical, schema
from af_contracts.descriptor import check_reference_cameras, check_photographic_lights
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
        schema.check(layout, _schema(), _schema(), "$")
        layout = expand_collections(layout)
        check_layout(layout)
    except ContractError as error:
        raise ContractError(f"{path}: {error}") from None
    return layout


def expand_collections(layout: dict[str, Any], library: Any = None) -> dict[str, Any]:
    """The layout with a placement for every site of a collection, so that whatever reads it sees placements only.

    Members are dealt out like cards, in an order that the seed decides: none comes back before all have been placed.
    """
    structures = layout.get("structures")
    if not structures or "collections" not in structures:
        return layout
    if library is None:
        producer = str(Path(__file__).resolve().parents[2] / "producer")
        if producer not in sys.path:
            sys.path.append(producer)
        from af_producer.structures.definitions import library as load      # needs NumPy
        library = load()
    placements = list(structures["placements"])
    for item in structures["collections"]:
        try:
            members = [library.resolve(name) for name in library.sets.get(item["collection"], [])]
        except ValueError as error:
            raise ContractError(f"collection {item['id']}: {error}") from None
        if not members:
            raise ContractError(f"collection {item['id']}: there is no collection {item['collection']!a}")
        deal: list[Any] = []
        for index, site in enumerate(item["sites"]):
            if not deal:
                order = lambda design: hashlib.sha256(f"{item['seed']}|{item['id']}|{index}|{design.id}".encode()).digest()
                deal = sorted(members, key=order)
                if len(deal) > 1 and index and placements[-1]["part"] == deal[0].part:
                    deal.append(deal.pop(0))
            design = deal.pop(0)
            placements.append({"id": f"{item['id']}-{index + 1:02d}", "assetId": design.asset, "part": design.part, **site,
                               **{key: item[key] for key in ("y", "lift", "lodPolicy", "fill") if key in item}})
    return {**layout, "structures": {**{key: value for key, value in structures.items() if key != "collections"}, "placements": placements}}


def placed_parts(structures: dict[str, Any]) -> dict[str, list[str]]:
    """{asset in onlyPlaced: sorted names of its parts that the scene places}, rock fill included. Needs expanded collections."""
    used: dict[str, set[str]] = {}
    for item in structures["placements"]:
        used.setdefault(item["assetId"], set()).add(item["part"])
        if "fill" in item:
            used.setdefault("AF-PROP-001", set()).add(item["fill"])
    unused = sorted(set(structures.get("onlyPlaced", [])) - set(used))
    if unused:
        raise ContractError(f"$.structures.onlyPlaced: the scene places nothing of {', '.join(unused)}")
    return {asset: sorted(used[asset]) for asset in sorted(structures.get("onlyPlaced", []))}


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

    if structures:
        placed_parts(structures)
        check_photographic_lights(structures['placements'])
    policies = {policy["id"]: policy for policy in layout["lodPolicies"]}
    for policy in layout["lodPolicies"]:
        distances = policy["minSwitchDistancesMetres"]
        if any(a >= b for a, b in zip(distances, distances[1:])):
            raise ContractError(f"$.lodPolicies {policy['id']}: minSwitchDistancesMetres must increase strictly")
    for user in [*layout["tileSets"], *([floes] if floes else []), *([{"assetId": "structures", **structures}] if structures else []),
                 *(item for item in (structures["placements"] if structures else []) if "lodPolicy" in item)]:
        if user["lodPolicy"] not in policies:
            raise ContractError(f"$: {user['assetId']} uses the unknown LOD policy {user['lodPolicy']!a}")

    cameras = layout["cameras"]
    check_reference_cameras(layout["sceneId"], cameras)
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
