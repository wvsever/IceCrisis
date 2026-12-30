"""Transitive dependency closure of a revision in an immutable store.

Store layout: <store>/<assetId>/<revision>/descriptor.json plus the inventoried files.
"""

from __future__ import annotations

import dataclasses
from pathlib import Path
from typing import Any

from . import canonical, paths
from .descriptor import DESCRIPTOR_FILE, check_descriptor, descriptor_id
from .errors import ContractError


@dataclasses.dataclass(frozen=True)
class Member:
    asset_id: str
    revision: str
    content_sha256: str
    directory: Path
    descriptor: dict[str, Any]


def verify_files(directory: Path, descriptor: dict[str, Any]) -> None:
    """Compare the directory with the inventory: exact file set, sizes and SHA-256."""
    expected = {item["path"]: item for item in descriptor.get("files", [])}
    present = set(paths.list_files(directory)) - {DESCRIPTOR_FILE}
    if missing := sorted(expected.keys() - present):
        raise ContractError(f"{directory}: inventoried files are missing: {missing}")
    if undeclared := sorted(present - expected.keys()):
        raise ContractError(f"{directory}: files are not in the inventory: {undeclared}")
    for path, item in expected.items():
        size, digest = paths.file_identity(directory, path)
        if size != item["bytes"]:
            raise ContractError(f"{directory}/{path}: has {size} bytes, inventory says {item['bytes']}")
        if digest != item["sha256"]:
            raise ContractError(f"{directory}/{path}: SHA-256 is {digest}, inventory says {item['sha256']}")


def load_revision(store: Path, asset_id: str, revision: str) -> Member:
    """Load one exact revision and verify its descriptor and every file.

    Stored descriptors are immutable and therefore always DEV; TST is a receipt in the registry.
    """
    relative = f"{asset_id}/{revision}"
    directory = Path(store) / asset_id / revision
    try:
        descriptor = canonical.parse(paths.read_regular_file(store, f"{relative}/{DESCRIPTOR_FILE}"))
        check_descriptor(descriptor)
    except ContractError as error:
        raise ContractError(f"{asset_id} {revision}: {error}") from None
    if descriptor_id(descriptor) != asset_id or descriptor["revision"] != revision:
        raise ContractError(f"{directory}: holds {descriptor_id(descriptor)} {descriptor['revision']}")
    verify_files(directory, descriptor)
    return Member(asset_id, revision, canonical.content_sha256(descriptor), directory, descriptor)


def load_closure(store: Path, asset_id: str, revision: str) -> list[Member]:
    """Return the verified transitive closure, dependencies first and the root last."""
    members: dict[str, Member] = {}
    _visit(Path(store), asset_id, revision, [], members)
    return list(members.values())


def _visit(store: Path, asset_id: str, revision: str, trail: list[str], members: dict[str, Member]) -> Member:
    if asset_id in trail:
        raise ContractError(f"cyclic dependency: {' -> '.join([*trail, asset_id])}")
    if asset_id in members:
        if members[asset_id].revision != revision:
            raise ContractError(f"closure needs two revisions of {asset_id}: {members[asset_id].revision} and {revision}")
        return members[asset_id]
    member = load_revision(store, asset_id, revision)
    direct = {}
    for dependency in member.descriptor["dependencies"]:
        found = _visit(store, dependency["assetId"], dependency["revision"], [*trail, asset_id], members)
        if found.content_sha256 != dependency["contentSha256"]:
            raise ContractError(f"{asset_id}: contentSha256 of dependency {found.asset_id} does not match its content")
        direct[found.asset_id] = found
    if member.descriptor["kind"] == "scene":
        _check_instances(member.descriptor, direct)
    members[asset_id] = member
    return member


def _check_instances(scene: dict[str, Any], dependencies: dict[str, Member]) -> None:
    """Every instanced node and LOD level must exist in the referenced revision."""
    for instance in scene["instances"]:
        where = f"{scene['sceneId']} instance {instance['id']}"
        geometry = dependencies[instance["assetId"]].descriptor.get("geometry") or {"parts": []}
        lod_counts = {f"{instance['assetId']}/{part['part']}": len(part["lods"]) for part in geometry["parts"]}
        count = lod_counts.get(instance["node"])
        if count is None:
            raise ContractError(f"{where}: node {instance['node']!a} does not exist")
        policy = instance["lodPolicy"]
        if policy["type"] == "fixed" and policy["level"] >= count:
            raise ContractError(f"{where}: LOD level {policy['level']} does not exist ({count} levels)")
        if policy["type"] == "distance" and len(policy["switchDistancesMetres"]) != count - 1:
            raise ContractError(f"{where}: {count} LOD levels need {count - 1} switch distances")
