"""Command line: python -m af_contracts validate|hash|resolve|verify-registry|verify-package|verify-development.

Exit status: 0 success, 1 contract violation, 2 wrong usage.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from . import canonical
from .catalogue import check_catalogue
from .closure import verify_files
from .descriptor import check_descriptor, descriptor_id
from .development import verify_development_build
from .errors import ContractError
from .package import verify_package
from .receipts import check_source_receipt, check_stage_receipt, load_source_receipts, source_receipt_sha256
from .repository import Repository, check_qualification
from .stages import BUILD_KINDS, STAGES, check_registry, merge_registries, resolve

CONTRACTS = Path(__file__).resolve().parent.parent
REPOSITORY = CONTRACTS.parent.parent
DESCRIPTORS = ("asset", "scene", *canonical.REPOSITORY_KINDS)
PROJECT_FILES = "folder with the large files that are not in Git; without it they are reported as not checked"
CHECKS = {
    "source-receipt": check_source_receipt,
    "stage-receipt": check_stage_receipt,
    "registry": check_registry,
    "catalogue": check_catalogue,
    "qualification": check_qualification,
}


def _validate(arguments: argparse.Namespace) -> None:
    receipt = canonical.read_json(arguments.stage_receipt) if arguments.stage_receipt else None
    for path in arguments.files:
        document = canonical.read_json(path)
        kind = document.get("kind") if isinstance(document, dict) else None
        try:
            if kind in DESCRIPTORS:
                check_descriptor(document, receipt)
                if arguments.with_files:
                    if kind in canonical.REPOSITORY_KINDS:
                        raise ContractError(f"--with-files is for a store; files of {kind} are checked by resolve")
                    verify_files(path.parent, document)
            elif isinstance(kind, str) and kind in CHECKS:
                CHECKS[kind](document)
            else:
                raise ContractError(f"$.kind: unknown document kind {kind!a}")
        except ContractError as error:
            raise ContractError(f"{path}: {error}") from None
        print(f"valid {kind}: {path}")


def _hash(arguments: argparse.Namespace) -> None:
    document = canonical.read_json(arguments.file)
    kind = document.get("kind") if isinstance(document, dict) else None
    if kind == "source-receipt":
        result: dict[str, Any] = {"receiptId": document.get("receiptId"), "sha256": source_receipt_sha256(document)}
    elif kind in DESCRIPTORS:
        result = {"revision": canonical.revision_of(document), "contentSha256": canonical.content_sha256(document)}
    else:
        raise ContractError(f"{arguments.file}: $.kind: {kind!a} has no hash identity ({', '.join(DESCRIPTORS)}, source-receipt)")
    print(json.dumps(result, indent=2))


def _resolve(arguments: argparse.Namespace) -> None:
    # A registry written by a build knows no revocations, so the committed one always applies.
    registry = canonical.read_json(CONTRACTS / "registry.json")
    if arguments.registry:
        registry = merge_registries(registry, canonical.read_json(arguments.registry))
    resolution = resolve(
        registry=registry,
        catalogue=canonical.read_json(arguments.catalogue),
        source_receipts=load_source_receipts(arguments.source_receipts),
        store=arguments.store,
        asset_id=arguments.asset_id,
        revision=arguments.revision,
        stage=arguments.stage,
        build=arguments.build,
        repository=Repository(REPOSITORY, arguments.project_files),
    )
    print(json.dumps({
        "assetId": resolution.asset_id,
        "revision": resolution.revision,
        "stage": resolution.stage,
        "closure": [
            {
                "assetId": descriptor_id(member.descriptor),
                "revision": member.revision,
                "contentSha256": member.content_sha256,
                "directory": str(member.directory),
                **({"files": member.descriptor["files"], "notCheckedHere": list(member.unchecked)}
                   if member.descriptor["kind"] in canonical.REPOSITORY_KINDS else {}),
            }
            for member in resolution.members
        ],
    }, indent=2))


def _verify_registry(arguments: argparse.Namespace) -> None:
    """Resolve every model and engine module of the committed registry, at each stage that it has."""
    registry = canonical.read_json(CONTRACTS / "registry.json")
    check_registry(registry)
    revoked = {item.get("receiptId") or (item["assetId"], item["revision"]) for item in registry["revocations"]}
    nominated = {(receipt["subject"]["assetId"], receipt["subject"]["revision"])
                 for receipt in registry["stageReceipts"] if receipt["receiptId"] not in revoked}
    for entry in registry["entries"]:
        identity = entry["assetId"], entry["revision"]
        if identity in revoked or identity[0].startswith("AF-"):
            print(f"{' '.join(identity)}: {'revoked' if identity in revoked else 'kept in a store, not checked here'}")
            continue
        for stage in ("DEV", "TST") if identity in nominated else ("DEV",):
            members = resolve(
                registry=registry, catalogue=canonical.read_json(CONTRACTS / "catalogue.json"), source_receipts={}, store=None,
                asset_id=identity[0], revision=identity[1], stage=stage, build="isolated",
                repository=Repository(REPOSITORY, arguments.project_files),
            ).members
        unchecked = [name for member in members for name in member.unchecked]
        print(f"{' '.join(identity)}: {stage}" + "".join(f"\n  not checked here: {name}" for name in unchecked))


def _verify_package(arguments: argparse.Namespace) -> None:
    count = verify_package(arguments.directory, arguments.store)
    compared = f"compared with {arguments.store}" if arguments.store else "no --store given, so renamed binaries were not compared"
    print(f"no Arctic Factory DEV/TST content in {count} files ({compared})")


def _verify_development(arguments: argparse.Namespace) -> None:
    registry = canonical.read_json(CONTRACTS / "registry.json")
    if arguments.registry:
        registry = merge_registries(registry, canonical.read_json(arguments.registry))
    revisions = verify_development_build(arguments.directory, registry)
    print("development build, not for release, with " + ", ".join(f"{r['assetId']} {r['revision']}" for r in revisions))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="af_contracts", description="Arctic Factory contract checks", allow_abbrev=False)
    commands = parser.add_subparsers(dest="command", required=True)

    command = commands.add_parser("validate", help="validate documents by their kind", allow_abbrev=False)
    command.add_argument("files", nargs="+", type=Path)
    command.add_argument("--with-files", action="store_true", help="also verify the files beside a descriptor")
    command.add_argument("--stage-receipt", type=Path, help="receipt for descriptors that claim TST")
    command.set_defaults(run=_validate)

    command = commands.add_parser("hash", help="print the identity of a descriptor or source receipt", allow_abbrev=False)
    command.add_argument("file", type=Path)
    command.set_defaults(run=_hash)

    command = commands.add_parser("resolve", help="resolve one revision and verify its closure", allow_abbrev=False)
    command.add_argument("asset_id")
    command.add_argument("revision")
    command.add_argument("--stage", required=True, help="|".join(STAGES))
    command.add_argument("--build", required=True, help="|".join(BUILD_KINDS))
    command.add_argument("--store", type=Path, help="where the assets of the Arctic Factory are; not needed for models and engine modules")
    command.add_argument("--project-files", type=Path, help=PROJECT_FILES)
    command.add_argument("--registry", type=Path, help="registry of a build, added to the committed registry, whose revocations always apply")
    command.add_argument("--catalogue", type=Path, default=CONTRACTS / "catalogue.json")
    command.add_argument("--source-receipts", type=Path, default=CONTRACTS.parent / "sources" / "receipts")
    command.set_defaults(run=_resolve)

    command = commands.add_parser("verify-registry", help="resolve every registered model and engine module", allow_abbrev=False)
    command.add_argument("--project-files", type=Path, help=PROJECT_FILES)
    command.set_defaults(run=_verify_registry)

    command = commands.add_parser("verify-package", help="fail on DEV/TST content in a release package", allow_abbrev=False)
    command.add_argument("directory", type=Path)
    command.add_argument("--store", type=Path, help="development store whose file hashes must not appear")
    command.set_defaults(run=_verify_package)

    command = commands.add_parser("verify-development", help="check a development build of a game and the content it lists", allow_abbrev=False)
    command.add_argument("directory", type=Path)
    command.add_argument("--registry", type=Path, help="registry of a build, added to the committed registry, whose revocations always apply")
    command.set_defaults(run=_verify_development)

    arguments = parser.parse_args(argv)
    try:
        arguments.run(arguments)
    except ContractError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
