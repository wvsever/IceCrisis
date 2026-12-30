"""Helpers for producers: turn an output directory into a validated descriptor.

    descriptor = build_asset_descriptor(out, asset_id="AF-TERRAIN-001", ...)
    member = store_revision(out, store, descriptor)
    registry["entries"].append(registry_entry(descriptor))

Everything in a descriptor is part of the revision. Values that change from run to run,
such as build time and peak memory, therefore belong in an evidence report outside the
output directory; otherwise identical output gets a different revision on every build.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path, PurePosixPath
from typing import Any, Mapping, Sequence

from . import canonical, paths
from .closure import Member, load_revision, verify_files
from .descriptor import DESCRIPTOR_FILE, check_asset, check_scene, descriptor_id
from .errors import ContractError
from .receipts import check_source_receipt, check_stage_receipt, source_receipt_sha256, stage_receipt_id

Json = Mapping[str, Any]
MEDIA_TYPES = {
    ".blend": "application/x-blender",
    ".glb": "model/gltf-binary",
    ".json": "application/json",
    ".md": "text/markdown",
    ".npy": "application/x-npy",
    ".png": "image/png",
    ".txt": "text/plain",
}


def file_inventory(output_dir: Path, roles: Mapping[str, str]) -> list[dict[str, Any]]:
    """Hash every file in `output_dir`. `roles` maps each relative path to its role, exactly."""
    present = set(paths.list_files(output_dir)) - {DESCRIPTOR_FILE}
    if present != roles.keys():
        raise ContractError(
            f"{output_dir}: files without a role {sorted(present - roles.keys())}, "
            f"roles without a file {sorted(roles.keys() - present)}"
        )
    inventory = []
    for path in sorted(present):
        media_type = MEDIA_TYPES.get(PurePosixPath(path).suffix.lower())
        if media_type is None:
            raise ContractError(f"{path}: no media type is known for this suffix")
        size, digest = paths.file_identity(output_dir, path)
        inventory.append({"path": path, "role": roles[path], "bytes": size, "sha256": digest, "mediaType": media_type})
    return inventory


def source_reference(receipt: Json) -> dict[str, str]:
    """Reference to a source receipt, for `sources`."""
    check_source_receipt(receipt)
    return {"receiptId": receipt["receiptId"], "sha256": source_receipt_sha256(receipt)}


def dependency_reference(descriptor: Json, role: str) -> dict[str, str]:
    """Exact reference to another built descriptor, for `dependencies`."""
    return {**registry_entry(descriptor), "role": role}


def registry_entry(descriptor: Json) -> dict[str, str]:
    """The entry that makes a revision resolvable, for registry.entries."""
    return {
        "assetId": descriptor_id(descriptor),
        "revision": canonical.revision_of(dict(descriptor)),
        "contentSha256": canonical.content_sha256(dict(descriptor)),
    }


def build_asset_descriptor(
    output_dir: Path,
    *,
    asset_id: str,
    category: str,
    title: str,
    producer_commit: str,
    command: str,
    seed: int | None,
    configuration: Json,
    toolchain: Mapping[str, str],
    sources: Sequence[Json],
    licence: Json,
    file_roles: Mapping[str, str],
    bounds: Json | None,
    geometry: Json | None,
    dependencies: Sequence[Json] = (),
    anchors: Sequence[Json] = (),
    local_origin: Sequence[float] = (0, 0, 0),
    geographic_transform: Json | None = None,
    measurements: Sequence[Json] = (),
    defects: Sequence[Json] = (),
    limitations: Sequence[str] = (),
) -> dict[str, Any]:
    """Inventory `output_dir` and return a validated DEV asset descriptor with its revision.

    `toolchain` maps tool name to version. `sources` holds source_reference() results and
    `dependencies` dependency_reference() results; both are sorted here. `bounds` and
    `geometry` may be None only for materials (AF-11) and lighting (AF-12). The shapes of
    the remaining arguments are those in schemas/asset.schema.json. Nothing is written.
    """
    descriptor = _finish({
        "schemaVersion": 1,
        "kind": "asset",
        "assetId": asset_id,
        "category": category,
        "title": title,
        "producer": {"commit": producer_commit, "command": command},
        "build": {
            "seed": seed,
            "configuration": configuration,
            "toolchain": [{"name": name, "version": toolchain[name]} for name in sorted(toolchain)],
        },
        "sources": sorted(sources, key=lambda item: item["receiptId"]),
        "licence": licence,
        "geographicTransform": geographic_transform,
        "units": "metre",
        "upAxis": "+Y",
        "localOrigin": local_origin,
        "bounds": bounds,
        "anchors": anchors,
        "dependencies": sorted(dependencies, key=lambda item: item["assetId"]),
        "files": file_inventory(output_dir, file_roles),
        "geometry": geometry,
        "measurements": measurements,
        "defects": defects,
        "limitations": limitations,
    })
    check_asset(descriptor)
    return descriptor


def build_scene_descriptor(
    *,
    scene_id: str,
    title: str,
    producer_commit: str,
    command: str,
    sources: Sequence[Json],
    licence: Json,
    origin: str,
    extent: Json,
    dependencies: Sequence[Json],
    instances: Sequence[Json],
    cameras: Sequence[Json],
    lighting_profiles: Sequence[Json],
    adapters: Sequence[Json] = (),
    clearance_anchors: Sequence[Json] = (),
    visual_collision_hints: Sequence[Json] = (),
    limitations: Sequence[str] = (),
) -> dict[str, Any]:
    """Return a validated DEV scene descriptor. Shapes are those in schemas/scene.schema.json."""
    descriptor = _finish({
        "schemaVersion": 1,
        "kind": "scene",
        "sceneId": scene_id,
        "title": title,
        "producer": {"commit": producer_commit, "command": command},
        "sources": sorted(sources, key=lambda item: item["receiptId"]),
        "licence": licence,
        "units": "metre",
        "upAxis": "+Y",
        "origin": origin,
        "extent": extent,
        "dependencies": sorted(dependencies, key=lambda item: item["assetId"]),
        "instances": instances,
        "cameras": cameras,
        "lightingProfiles": lighting_profiles,
        "adapters": adapters,
        "clearanceAnchors": clearance_anchors,
        "visualCollisionHints": visual_collision_hints,
        "limitations": limitations,
    })
    check_scene(descriptor)
    return descriptor


def build_test_receipt(
    *,
    descriptor: Json,
    closure: Sequence[Json],
    qualification_reference: str,
    qualification_sha256: str,
    issued_by: str,
    issued_on: str,
    limitations: Sequence[str] = (),
) -> dict[str, Any]:
    """Return a TST nomination. `closure` lists every transitive dependency as
    registry_entry() plus a "stage" of DEV or TST. A nomination is not an acceptance."""
    receipt = {
        "schemaVersion": 1,
        "kind": "stage-receipt",
        "stage": "TST",
        "subject": registry_entry(descriptor),
        "closure": sorted((dict(item) for item in closure), key=lambda item: item["assetId"]),
        "technicalQualification": {"reference": qualification_reference, "sha256": qualification_sha256},
        "issuedBy": issued_by,
        "issuedOn": issued_on,
        "limitations": list(limitations),
    }
    receipt["receiptId"] = stage_receipt_id(receipt)
    check_stage_receipt(receipt)
    return receipt


def store_revision(output_dir: Path | None, store: Path, descriptor: dict[str, Any]) -> Member:
    """Copy a built revision to <store>/<assetId>/<revision>/ and verify the copy.

    `output_dir` is None for scenes, which have no files of their own. A revision that is
    already stored is verified and returned; it is never overwritten.
    """
    asset_id, revision = descriptor_id(descriptor), descriptor["revision"]
    target = Path(store) / asset_id / revision
    if not target.exists():
        if output_dir is not None:
            verify_files(output_dir, descriptor)
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".incoming-", dir=store) as scratch:
            incoming = Path(scratch) / revision
            incoming.mkdir()
            for item in descriptor.get("files", []):
                copy = incoming / item["path"]
                copy.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(Path(output_dir or incoming) / item["path"], copy)
            (incoming / DESCRIPTOR_FILE).write_bytes(canonical.serialize(descriptor))
            verify_files(incoming, descriptor)
            os.rename(incoming, target)
    return load_revision(store, asset_id, revision)


def _finish(content: dict[str, Any]) -> dict[str, Any]:
    """Add the revision and return plain, canonical JSON values."""
    content = canonical.parse(canonical.serialize(content))
    return {**content, "revision": canonical.revision_of(content), "stage": "DEV", "stageReceipt": None}
