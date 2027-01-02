"""Asset and scene descriptor validation."""

from __future__ import annotations

import re
from typing import Any, Mapping

from . import canonical, paths
from .errors import ContractError
from .receipts import check_identity, check_sorted, check_stage_receipt, check_unique
from .schema import check_document

DESCRIPTOR_FILE = "descriptor.json"
REFERENCE_CAMERAS = {
    "AF-LANDSCAPE-001": frozenset({
        "fjord-overview", "fjord-waterline", "fjord-bear", "fjord-glacier",
        "fjord-crevasse", "fjord-coast", "fjord-ridge", "fjord-seam",
    }),
}
# Explicitly permitted review additions preserve validation of historical revisions.
OPTIONAL_REFERENCE_CAMERAS = {"AF-LANDSCAPE-001": frozenset({"fjord-overhead"})}


def check_reference_cameras(scene_id: str, cameras: list[dict[str, Any]]) -> None:
    required = REFERENCE_CAMERAS.get(scene_id)
    if required is None:
        return
    present = {camera["id"] for camera in cameras}
    missing = required - present
    unexpected = present - required - OPTIONAL_REFERENCE_CAMERAS.get(scene_id, frozenset())
    if missing or unexpected:
        raise ContractError(f"$.cameras: missing {sorted(missing)}, unexpected {sorted(unexpected)}")


_CATEGORIES_WITHOUT_GEOMETRY = ("AF-11", "AF-12")  # materials and lighting
_EXTERNAL_URI = re.compile(r"[a-z][a-z0-9+.-]*://|^\s*//|^\s*(?:data|blob|file|javascript):", re.IGNORECASE)


def descriptor_id(descriptor: Mapping[str, Any]) -> str:
    return descriptor["sceneId" if descriptor["kind"] == "scene" else "assetId"]


def check_descriptor(descriptor: Any, stage_receipt: Any = None) -> None:
    """Validate an asset or scene descriptor without touching the file system.

    `stage_receipt` is needed only when the descriptor claims a stage other than DEV.
    """
    kind = descriptor.get("kind") if isinstance(descriptor, dict) else None
    if kind == "asset":
        check_asset(descriptor, stage_receipt)
    elif kind == "scene":
        check_scene(descriptor, stage_receipt)
    elif kind in canonical.REPOSITORY_KINDS:
        check_document(descriptor, kind)
        _check_common(descriptor, stage_receipt)
    else:
        raise ContractError(f"$.kind: {kind!a} is not a descriptor kind (asset, scene, model, engine-module)")


def check_asset(descriptor: Any, stage_receipt: Any = None) -> None:
    check_document(descriptor, "asset")
    _check_common(descriptor, stage_receipt)
    files = _check_files(descriptor["files"])
    check_unique([anchor["id"] for anchor in descriptor["anchors"]], "$.anchors", "id")
    check_unique([defect["id"] for defect in descriptor["defects"]], "$.defects", "id")
    if descriptor["category"] not in _CATEGORIES_WITHOUT_GEOMETRY:
        for field in ("bounds", "geometry"):
            if descriptor[field] is None:
                raise ContractError(f"$.{field}: must not be null for category {descriptor['category']}")
    if descriptor["bounds"] is not None:
        _check_bounds(descriptor["bounds"], "$.bounds")
    if descriptor["geometry"] is not None:
        _check_geometry(descriptor["geometry"], descriptor["assetId"], files)


def check_photographic_lights(instances: Any) -> None:
    """Bound the photographic review budget across the scene, not per asset."""
    lights = [light for instance in instances for light in instance.get("photographicLights", [])]
    if len(lights) > 8:
        raise ContractError("photographicLights: allows at most eight lights per scene")
    check_unique([light["id"] for light in lights], "$.photographicLights", "id")
    for light in lights:
        if light["position"] == light["target"]:
            raise ContractError(f"photographicLights {light['id']}: position and target coincide")


def check_scene(descriptor: Any, stage_receipt: Any = None) -> None:
    check_document(descriptor, "scene")
    _check_common(descriptor, stage_receipt)
    _check_bounds(descriptor["extent"], "$.extent")
    dependencies = {item["assetId"]: item for item in descriptor["dependencies"]}
    for field in ("instances", "cameras", "lightingProfiles", "clearanceAnchors"):
        check_unique([item["id"] for item in descriptor[field]], f"$.{field}", "id")
    for index, instance in enumerate(descriptor["instances"]):
        _check_instance(instance, dependencies, f"$.instances[{index}]")
    for index, camera in enumerate(descriptor["cameras"]):
        if camera["near"] >= camera["far"]:
            raise ContractError(f"$.cameras[{index}]: near must be less than far")
        if camera["position"] == camera["target"]:
            raise ContractError(f"$.cameras[{index}]: position and target coincide")
    check_reference_cameras(descriptor["sceneId"], descriptor["cameras"])
    check_photographic_lights(descriptor["instances"])
    instances = {instance["id"] for instance in descriptor["instances"]}
    for index, hint in enumerate(descriptor["visualCollisionHints"]):
        if hint["instanceId"] not in instances:
            raise ContractError(f"$.visualCollisionHints[{index}]: unknown instance {hint['instanceId']!a}")


def _check_common(descriptor: dict[str, Any], stage_receipt: Any) -> None:
    content_hash = canonical.content_sha256(descriptor)
    if descriptor["revision"] != canonical.revision_of(descriptor):
        raise ContractError(f"$.revision: {descriptor['revision']} does not match the content ({canonical.revision_of(descriptor)})")
    _check_stage(descriptor, content_hash, stage_receipt)
    for key, value in descriptor.items():
        if key != "licence":  # attribution text may have to carry a licence URL
            _reject_external_uris(value, f"$.{key}")
    check_unique([source["receiptId"] for source in descriptor.get("sources", [])], "$.sources", "receiptId")
    for index, dependency in enumerate(descriptor["dependencies"]):
        check_identity(dependency, f"$.dependencies[{index}]")
        if dependency["assetId"] == descriptor_id(descriptor):
            raise ContractError(f"$.dependencies[{index}]: depends on itself")
    check_sorted([item["assetId"] for item in descriptor["dependencies"]], "$.dependencies", "assetId")


def _check_stage(descriptor: dict[str, Any], content_hash: str, receipt: Any) -> None:
    stage = descriptor["stage"]
    if stage == "PRD":
        raise ContractError("$.stage: PRD is rejected: no production authority exists")
    if stage == "DEV":
        if descriptor["stageReceipt"] is not None:
            raise ContractError("$.stageReceipt: must be null for DEV")
        return
    if receipt is None:
        raise ContractError(f"$.stage: {stage} claimed without a matching stage receipt")
    check_stage_receipt(receipt)
    subject = {"assetId": descriptor_id(descriptor), "revision": descriptor["revision"], "contentSha256": content_hash}
    if receipt["receiptId"] != descriptor["stageReceipt"] or receipt["stage"] != stage or receipt["subject"] != subject:
        raise ContractError(f"$.stageReceipt: receipt {receipt['receiptId']} does not cover this descriptor at {stage}")


def _check_files(files: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    for index, item in enumerate(files):
        try:
            paths.check_relative_path(item["path"])
        except ContractError as error:
            raise ContractError(f"$.files[{index}].path: {error}") from None
        if item["path"].casefold() == DESCRIPTOR_FILE:
            raise ContractError(f"$.files[{index}].path: {DESCRIPTOR_FILE} is reserved for the descriptor")
        if (item["role"] == "runtime-glb") != (item["mediaType"] == "model/gltf-binary"):
            raise ContractError(f"$.files[{index}]: role runtime-glb and media type model/gltf-binary belong together")
    check_sorted([item["path"] for item in files], "$.files", "path")
    check_unique([item["path"].casefold() for item in files], "$.files", "path (ignoring case)")
    return {item["path"]: item for item in files}


def _check_geometry(geometry: dict[str, Any], asset_id: str, files: dict[str, dict[str, Any]]) -> None:
    check_unique([part["part"] for part in geometry["parts"]], "$.geometry.parts", "part")
    for part_index, part in enumerate(geometry["parts"]):
        for level, lod in enumerate(part["lods"]):
            where = f"$.geometry.parts[{part_index}].lods[{level}]"
            if lod["level"] != level:
                raise ContractError(f"{where}.level: expected {level}, got {lod['level']}")
            node = f"{asset_id}/{part['part']}/lod{level}"
            if lod["node"] != node:
                raise ContractError(f"{where}.node: expected {node!r}, got {lod['node']!a}")
            if files.get(lod["file"], {}).get("role") != "runtime-glb":
                raise ContractError(f"{where}.file: {lod['file']!a} is not a runtime-glb in $.files")
            if level == 0 and lod["geometricErrorMetres"] != 0:
                raise ContractError(f"{where}.geometricErrorMetres: LOD0 is the reference and must be 0")
            if level and lod["triangleCount"] > part["lods"][level - 1]["triangleCount"]:
                raise ContractError(f"{where}.triangleCount: exceeds the finer level")
            _check_bounds(lod["bounds"], f"{where}.bounds")
            distance = lod["viewDistanceMetres"]
            if distance["max"] is not None and distance["min"] >= distance["max"]:
                raise ContractError(f"{where}.viewDistanceMetres: min must be less than max")


def _check_instance(instance: dict[str, Any], dependencies: dict[str, dict[str, Any]], where: str) -> None:
    dependency = dependencies.get(instance["assetId"])
    if dependency is None:
        raise ContractError(f"{where}: {instance['assetId']} is not in $.dependencies")
    for field in ("revision", "contentSha256"):
        if instance[field] != dependency[field]:
            raise ContractError(f"{where}.{field}: differs from the entry in $.dependencies")
    if instance["node"].split("/")[0] != instance["assetId"] or instance["node"].count("/") != 1:
        raise ContractError(f"{where}.node: expected '{instance['assetId']}/<part>', got {instance['node']!a}")
    policy = instance["lodPolicy"]
    if policy["type"] == "distance":
        distances = policy["switchDistancesMetres"]
        if any(near >= far for near, far in zip(distances, distances[1:])):
            raise ContractError(f"{where}.lodPolicy.switchDistancesMetres: must increase strictly")
    matrix = instance["matrix"]
    if [matrix[3], matrix[7], matrix[11], matrix[15]] != [0, 0, 0, 1]:
        raise ContractError(f"{where}.matrix: is not an affine column-major matrix")
    a, b, c, _, d, e, f, _, g, h, i = matrix[:11]
    if not a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) > 0:
        raise ContractError(f"{where}.matrix: is singular or mirrors the asset")


def _check_bounds(bounds: dict[str, Any], where: str) -> None:
    if any(low > high for low, high in zip(bounds["min"], bounds["max"])):
        raise ContractError(f"{where}: min exceeds max")


def _reject_external_uris(value: Any, where: str) -> None:
    if isinstance(value, str):
        if _EXTERNAL_URI.search(value):
            raise ContractError(f"{where}: external URI {value!a} is not allowed")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            _reject_external_uris(item, f"{where}[{index}]")
    elif isinstance(value, dict):
        for key, item in value.items():
            _reject_external_uris(key, f"{where} key")
            _reject_external_uris(item, f"{where}.{key}")
