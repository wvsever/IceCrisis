"""The planned catalogue: which asset IDs exist and in which category."""

from __future__ import annotations

from typing import Any, Mapping

from .errors import ContractError
from .receipts import check_unique
from .schema import check_document


def check_catalogue(catalogue: Any) -> None:
    check_document(catalogue, "catalogue")
    check_unique([entry["id"] for entry in catalogue["entries"]], "$.entries", "id")


def check_catalogued(descriptor: Mapping[str, Any], catalogue: Mapping[str, Any]) -> None:
    """Require a validated descriptor's ID, and for assets its category, to be planned."""
    asset_id = descriptor["sceneId" if descriptor["kind"] == "scene" else "assetId"]
    category = "AF-13" if descriptor["kind"] == "scene" else descriptor["category"]
    planned = {entry["id"]: entry["category"] for entry in catalogue["entries"]}
    if asset_id not in planned:
        raise ContractError(f"{asset_id} is not in the catalogue")
    if planned[asset_id] != category:
        raise ContractError(f"{asset_id} is catalogued as {planned[asset_id]}, not {category}")
