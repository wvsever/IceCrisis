"""Source receipts (provenance and rights) and the content of stage receipts."""

from __future__ import annotations

import datetime
from pathlib import Path
from typing import Any, Iterable, Mapping

from . import canonical, paths
from .errors import ContractError
from .schema import check_document


def source_receipt_sha256(receipt: Mapping[str, Any]) -> str:
    """The hash a descriptor records in sources[].sha256."""
    return canonical.sha256_hex(canonical.serialize(dict(receipt)))


def check_source_receipt(receipt: Any) -> None:
    check_document(receipt, "source-receipt")
    decision = receipt["decision"]
    check_date(decision["decidedOn"], "$.decision.decidedOn")
    if receipt["retrievedOn"] is not None:
        check_date(receipt["retrievedOn"], "$.retrievedOn")
    approved = decision["status"] == "approved"
    if approved == (decision["scope"] == "none"):
        raise ContractError("$.decision: scope must be 'none' exactly when the status is not 'approved'")

    acquired = ("itemId", "url", "retrievedOn", "spatial", "bytes", "sha256")
    if receipt["sourceType"] == "original-procedural":
        for field in acquired:
            if receipt[field] is not None:
                raise ContractError(f"$.{field}: must be null for an original procedural source")
        if receipt["geographicClaim"] or not receipt["artisticSource"]:
            raise ContractError("$.geographicClaim: an original procedural source is artistic and makes no geographic claim")
    elif approved:
        missing = [field for field in acquired if receipt[field] is None]
        missing += [f"licence.{field}" for field in ("version", "url") if receipt["licence"][field] is None]
        if missing:
            raise ContractError(f"$.decision: an external dataset cannot be approved without {missing}")
    if approved:
        if receipt["licence"]["modification"] != "permitted":
            raise ContractError("$.licence.modification: approval needs permitted modification")
        needs_redistribution = receipt["sourceType"] == "external-dataset" or decision["scope"] == "release"
        if needs_redistribution and receipt["licence"]["redistribution"] != "permitted":
            raise ContractError("$.licence.redistribution: approval needs permitted redistribution")


def load_source_receipts(directory: Path) -> dict[str, dict[str, Any]]:
    """Read and validate every receipt in `directory`; each file is named <receiptId>.json."""
    receipts = {}
    for name in paths.list_files(directory):
        where = Path(directory) / name
        try:
            receipt = canonical.parse(paths.read_regular_file(directory, name))
            check_source_receipt(receipt)
        except ContractError as error:
            raise ContractError(f"{where}: {error}") from None
        if name != f"{receipt['receiptId']}.json":
            raise ContractError(f"{where}: file name does not match receiptId {receipt['receiptId']}")
        receipts[receipt["receiptId"]] = receipt
    return receipts


def check_sources(descriptor: Mapping[str, Any], receipts: Mapping[str, Mapping[str, Any]]) -> None:
    """Require every source of a descriptor to name an approved receipt with the exact hash."""
    for index, source in enumerate(descriptor["sources"]):
        where = f"$.sources[{index}]"
        receipt = receipts.get(source["receiptId"])
        if receipt is None:
            raise ContractError(f"{where}: source receipt {source['receiptId']} does not exist")
        if source_receipt_sha256(receipt) != source["sha256"]:
            raise ContractError(f"{where}: hash does not match source receipt {source['receiptId']}")
        if receipt["decision"]["status"] != "approved":
            raise ContractError(f"{where}: source receipt {source['receiptId']} is {receipt['decision']['status']}, not approved")


def stage_receipt_id(receipt: Mapping[str, Any]) -> str:
    body = {key: value for key, value in receipt.items() if key != "receiptId"}
    return "sr-" + canonical.sha256_hex(canonical.serialize(body))[:32]


def check_stage_receipt(receipt: Any) -> None:
    """Validate a stage receipt by itself. PRD receipts never pass."""
    check_document(receipt, "stage-receipt")
    if receipt["stage"] == "PRD":
        raise ContractError("$.stage: PRD receipts are rejected: no production authority exists")
    if receipt["receiptId"] != stage_receipt_id(receipt):
        raise ContractError("$.receiptId: does not match the receipt content")
    check_date(receipt["issuedOn"], "$.issuedOn")
    check_identity(receipt["subject"], "$.subject")
    for index, member in enumerate(receipt["closure"]):
        check_identity(member, f"$.closure[{index}]")
    check_sorted([member["assetId"] for member in receipt["closure"]], "$.closure", "assetId")
    if receipt["subject"]["assetId"] in [member["assetId"] for member in receipt["closure"]]:
        raise ContractError("$.closure: contains the subject itself")


def check_identity(entry: Mapping[str, Any], where: str) -> None:
    content_hash = entry["contentSha256"]
    expected = canonical.revision_from_hash(content_hash) if entry["assetId"].startswith("AF-") else content_hash
    if entry["revision"] != expected:
        raise ContractError(f"{where}: revision and contentSha256 disagree")


def check_date(value: str, where: str) -> None:
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        raise ContractError(f"{where}: {value!a} is not a calendar date") from None


def check_unique(values: Iterable[Any], where: str, label: str) -> None:
    seen = set()
    for value in values:
        if value in seen:
            raise ContractError(f"{where}: duplicate {label} {value!a}")
        seen.add(value)


def check_sorted(values: list[Any], where: str, label: str) -> None:
    check_unique(values, where, label)
    if values != sorted(values):
        raise ContractError(f"{where}: must be sorted by {label}")
