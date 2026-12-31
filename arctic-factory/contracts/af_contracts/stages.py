"""Stage registry, resolver and release guard. Everything here fails closed."""

from __future__ import annotations

import dataclasses
from pathlib import Path
from typing import Any, Mapping

from .canonical import REPOSITORY_KINDS
from .catalogue import check_catalogue, check_catalogued
from .closure import Member, load_closure
from .errors import ContractError
from .receipts import check_identity, check_sources, check_stage_receipt, check_unique
from .repository import Repository
from .schema import check_document

STAGES = ("DEV", "TST", "PRD")
BUILD_KINDS = ("isolated", "release")


@dataclasses.dataclass(frozen=True)
class Resolution:
    asset_id: str
    revision: str
    stage: str
    members: tuple[Member, ...]  # dependencies first, the requested revision last


def check_registry(registry: Any) -> None:
    check_document(registry, "registry")
    entries = registry["entries"]
    for index, entry in enumerate(entries):
        check_identity(entry, f"$.entries[{index}]")
    check_unique([(entry["assetId"], entry["revision"]) for entry in entries], "$.entries", "revision")
    for index, receipt in enumerate(registry["stageReceipts"]):
        where = f"$.stageReceipts[{index}]"
        try:
            check_stage_receipt(receipt)
        except ContractError as error:
            raise ContractError(f"{where}: {error}") from None
        if receipt["subject"] not in entries:
            raise ContractError(f"{where}: subject is not a registered revision")
    check_unique([receipt["receiptId"] for receipt in registry["stageReceipts"]], "$.stageReceipts", "receiptId")
    # A revocation that names nothing is probably a typo, which would leave its target usable.
    revisions = {(entry["assetId"], entry["revision"]) for entry in entries}
    receipt_ids = {receipt["receiptId"] for receipt in registry["stageReceipts"]}
    for index, item in enumerate(registry["revocations"]):
        if item["type"] == "revision":
            known = (item["assetId"], item["revision"]) in revisions
        else:
            known = item["receiptId"] in receipt_ids
        if not known:
            raise ContractError(f"$.revocations[{index}]: names an unknown {item['type']}")


def merge_registries(committed: Any, generated: Any) -> dict[str, Any]:
    """The committed registry plus the revisions of one build, checked as a whole.

    Every revocation of either side applies. Nothing in `generated` can remove or replace a committed item.
    """
    for registry in (committed, generated):
        check_document(registry, "registry")
    merged = {"schemaVersion": 1, "kind": "registry"}
    for field in ("entries", "stageReceipts", "revocations"):
        merged[field] = [*committed[field], *(item for item in generated[field] if item not in committed[field])]
    check_registry(merged)
    return merged


def check_request(stage: str, build: str) -> None:
    """The release guard: which stages a build kind may ask for at all."""
    if build not in BUILD_KINDS:
        raise ContractError(f"unknown build kind {build!a}; expected one of {BUILD_KINDS}")
    if stage not in STAGES:
        raise ContractError(f"unknown stage {stage!a}; expected one of {STAGES}")
    if stage == "PRD":
        raise ContractError("PRD cannot be resolved: no production authority exists")
    if build == "release":
        raise ContractError(f"a release build accepts PRD only, not {stage}")


def resolve(
    *,
    registry: Any,
    catalogue: Any,
    source_receipts: Mapping[str, Mapping[str, Any]],
    store: Path | None,
    asset_id: str,
    revision: str,
    stage: str,
    build: str,
    repository: Repository | None = None,
) -> Resolution:
    """Resolve one explicit revision at one explicit stage and verify its whole closure.

    `source_receipts` comes from receipts.load_source_receipts().
    """
    check_request(stage, build)
    check_registry(registry)
    check_catalogue(catalogue)
    _registered_hash(registry, asset_id, revision)
    members = load_closure(store, asset_id, revision, repository)
    for member in members:
        if _registered_hash(registry, member.asset_id, member.revision) != member.content_sha256:
            raise ContractError(f"{member.asset_id} {member.revision}: content differs from the registry")
        if member.descriptor["kind"] in REPOSITORY_KINDS:
            continue  # the repository has looked up the ID, and its descriptor names origin and licence
        check_catalogued(member.descriptor, catalogue)
        try:
            check_sources(member.descriptor, source_receipts)
        except ContractError as error:
            raise ContractError(f"{member.asset_id} {member.revision}: {error}") from None
    if stage == "TST":
        _check_nomination(registry, members[-1], {member.asset_id: member for member in members}, set(), repository)
    return Resolution(asset_id, revision, stage, tuple(members))


def _registered_hash(registry: dict[str, Any], asset_id: str, revision: str) -> str:
    for item in registry["revocations"]:
        if item["type"] == "revision" and (item["assetId"], item["revision"]) == (asset_id, revision):
            raise ContractError(f"{asset_id} {revision}: revoked: {item['reason']}")
    for entry in registry["entries"]:
        if (entry["assetId"], entry["revision"]) == (asset_id, revision):
            return entry["contentSha256"]
    raise ContractError(f"{asset_id!a} {revision!a}: is not a registered revision")


def _active_receipt(registry: dict[str, Any], asset_id: str, revision: str) -> dict[str, Any]:
    revoked = {item["receiptId"] for item in registry["revocations"] if item["type"] == "stage-receipt"}
    found = [
        receipt for receipt in registry["stageReceipts"]
        if (receipt["subject"]["assetId"], receipt["subject"]["revision"]) == (asset_id, revision)
        and receipt["receiptId"] not in revoked
    ]
    if len(found) != 1:
        raise ContractError(f"{asset_id} {revision}: needs exactly one unrevoked TST receipt, found {len(found)}")
    return found[0]


def _dependencies(root: Member, members: Mapping[str, Member]) -> dict[str, Member]:
    """Every transitive dependency of one member of a verified closure."""
    found: dict[str, Member] = {}
    pending = [root]
    while pending:
        for dependency in pending.pop().descriptor["dependencies"]:
            if dependency["assetId"] not in found:
                found[dependency["assetId"]] = members[dependency["assetId"]]
                pending.append(members[dependency["assetId"]])
    return found


def _check_nomination(registry: dict[str, Any], root: Member, members: Mapping[str, Member], checked: set[str], repository: Repository | None) -> None:
    """The TST receipt must list exactly the closure that was loaded and verified.

    A dependency listed as TST is a nomination of its own, so its receipt must pass the same check.
    """
    if root.asset_id in checked:
        return
    checked.add(root.asset_id)
    receipt = _active_receipt(registry, root.asset_id, root.revision)
    nominated = {(item["assetId"], item["revision"], item["contentSha256"]) for item in receipt["closure"]}
    actual = {(member.asset_id, member.revision, member.content_sha256) for member in _dependencies(root, members).values()}
    if nominated != actual:
        missing = sorted(item[0] for item in actual - nominated)
        extra = sorted(item[0] for item in nominated - actual)
        raise ContractError(f"{root.asset_id} {receipt['receiptId']}: closure is not exact; missing {missing}, unexpected {extra}")
    if root.descriptor["kind"] in REPOSITORY_KINDS:
        assert repository is not None  # it loaded the member
        repository.check_qualification(root, receipt)
    for item in receipt["closure"]:
        if item["stage"] == "TST":
            _check_nomination(registry, members[item["assetId"]], members, checked, repository)
