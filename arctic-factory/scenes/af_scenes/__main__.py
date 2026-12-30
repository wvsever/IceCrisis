"""Command line: python -m af_scenes validate|compose|check.

Exit status: 0 success, 1 invalid input or failed check, 2 wrong usage.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from af_contracts import canonical
from af_contracts.errors import ContractError

from .compose import PROFILES, ROOT, compose, registry
from .layout import read_layout


def _validate(arguments: argparse.Namespace) -> None:
    for path in arguments.files:
        layout = read_layout(path)
        print(f"valid scene-layout: {path} ({layout['sceneId']}, {len(layout['cameras'])} cameras)")


def _compose(arguments: argparse.Namespace) -> None:
    store = arguments.store.resolve()
    if store.is_relative_to(ROOT.parent):
        raise ContractError(f"--store must be outside the repository: {store}")
    if not re.fullmatch(r"[0-9a-f]{40}", arguments.commit):
        raise ContractError("--commit must be a full 40-digit commit SHA")
    layout = read_layout(arguments.layout)
    store.mkdir(parents=True, exist_ok=True)
    descriptors = compose(layout, arguments.built, arguments.materials, arguments.commit, store, arguments.profile, arguments.dirty,
                          arguments.surfaces)
    if arguments.registry:
        arguments.registry.parent.mkdir(parents=True, exist_ok=True)
        arguments.registry.write_bytes(canonical.serialize(registry(descriptors)) + b"\n")
    scene = descriptors[layout["sceneId"]]
    print(json.dumps({"sceneId": layout["sceneId"], "revision": scene["revision"], "instances": len(scene["instances"]),
                      "revisions": {name: descriptor["revision"] for name, descriptor in descriptors.items()}}, indent=2))


def _check(arguments: argparse.Namespace) -> None:
    from .clearance import check_clearance  # needs NumPy, unlike the rest of the package
    result = check_clearance(canonical.read_json(arguments.scene), read_layout(arguments.layout), arguments.built)
    print(json.dumps(result, indent=2))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="af_scenes", description="Arctic Factory scene composer", allow_abbrev=False)
    commands = parser.add_subparsers(dest="command", required=True)

    command = commands.add_parser("validate", help="validate scene layouts", allow_abbrev=False)
    command.add_argument("files", nargs="+", type=Path)
    command.set_defaults(run=_validate)

    command = commands.add_parser("compose", help="write asset revisions and the scene descriptor to a store", allow_abbrev=False)
    command.add_argument("--layout", required=True, type=Path)
    command.add_argument("--built", required=True, type=Path, help="output of python -m af_producer build")
    command.add_argument("--materials", required=True, type=Path, help="output of python -m af_producer.materials")
    command.add_argument("--surfaces", type=Path, help="output of python -m af_producer.structures.textures; needed for structures")
    command.add_argument("--commit", required=True, help="commit the inputs were built from")
    command.add_argument("--store", required=True, type=Path)
    command.add_argument("--profile", choices=PROFILES, default="full")
    command.add_argument("--registry", type=Path, help="also write a registry of the revisions, for af_contracts resolve")
    command.add_argument("--dirty", action="store_true", help="record in every descriptor that the worktree had uncommitted changes")
    command.set_defaults(run=_compose)

    command = commands.add_parser("check", help="check cameras, floes and channel against the built geometry", allow_abbrev=False)
    command.add_argument("--scene", required=True, type=Path, help="scene descriptor.json")
    command.add_argument("--layout", required=True, type=Path)
    command.add_argument("--built", required=True, type=Path)
    command.set_defaults(run=_check)

    arguments = parser.parse_args(argv)
    try:
        arguments.run(arguments)
    except (ContractError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
