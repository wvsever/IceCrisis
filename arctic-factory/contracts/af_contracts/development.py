"""Check of a game's development build, the only kind of build that may hold DEV content. See docs/lifecycle.md."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from . import canonical, paths
from .errors import ContractError
from .stages import check_registry

BUILD_FILE, CONTENT_FILE = "build.json", "content/content.json"
_ID, _REVISION, _SHA = re.compile(r"AF-[A-Z]+-[0-9]{3}"), re.compile(r"r-[0-9a-f]{32}"), re.compile(r"[0-9a-f]{64}")


def verify_development_build(directory: Path, registry: Any) -> list[dict[str, str]]:
    """Raise unless the build says that it is a development build and carries exactly the content it lists, none of it revoked.

    Returns the revisions it holds. The game's own code is not judged here.
    """
    check_registry(registry)
    names = paths.list_files(directory)
    build = _document(directory, names, BUILD_FILE)
    if build.get("kind") != "development":
        raise ContractError(f"{directory}: {BUILD_FILE} does not say that this is a development build")
    content = _document(directory, names, CONTENT_FILE)
    if build.get("contentSha256") != paths.file_identity(directory, CONTENT_FILE)[1]:
        raise ContractError(f"{directory}: {BUILD_FILE} names another content list")
    if content.get("contentVersion") != 1 or content.get("stage") != "DEV":
        raise ContractError(f"{directory}: content list has an unknown version or stage")
    listed = {item["path"]: item["sha256"] for item in _items(content, "files", {"path": None, "sha256": _SHA})}
    expected = {f"content/{path}": sha for path, sha in listed.items() if path.startswith("package/")}
    if not expected:
        raise ContractError(f"{directory}: content list is empty")
    present = {name for name in names if name.startswith("content/") and name != CONTENT_FILE}
    problems = [f"{name}: listed but missing" for name in sorted(set(expected) - present)]
    problems += [f"{name}: not in the content list" for name in sorted(present - set(expected))]
    known = set(expected.values())
    for name in names:
        sha = paths.file_identity(directory, name)[1]
        if name in expected and sha != expected[name]:
            problems.append(f"{name}: other bytes than listed")
        elif not name.startswith("content/") and sha in known:
            problems.append(f"{name}: content outside content/")
    revisions = _items(content, "revisions", {"assetId": _ID, "revision": _REVISION, "contentSha256": _SHA})
    folders = {tuple(name.split("/")[2:4]) for name in expected if name.count("/") >= 4}
    if folders != {(r["assetId"], r["revision"]) for r in revisions}:
        problems.append("the listed revisions are not the ones in the package")
    problems += [f"{r['assetId']} {r['revision']}: revoked" for r in revisions if _revoked(registry, r)]
    if problems:
        raise ContractError(f"{directory}: development build refused:\n  " + "\n  ".join(problems))
    return revisions


def _revoked(registry: Any, revision: dict[str, str]) -> bool:
    return any(item["type"] == "revision" and (item["assetId"], item["revision"]) == (revision["assetId"], revision["revision"])
               for item in registry["revocations"])


def _document(directory: Path, names: list[str], name: str) -> dict[str, Any]:
    if name not in names:
        raise ContractError(f"{directory}: no {name}, so this is not a development build")
    document = canonical.parse(paths.read_regular_file(directory, name))
    if not isinstance(document, dict):
        raise ContractError(f"{directory}: {name} is not an object")
    return document


def _items(document: dict[str, Any], field: str, shape: dict[str, re.Pattern[str] | None]) -> list[dict[str, str]]:
    items = document.get(field)
    if not isinstance(items, list) or not all(
        isinstance(i, dict) and all(isinstance(i.get(k), str) and (p is None or p.fullmatch(i[k])) for k, p in shape.items()) for i in items
    ):
        raise ContractError(f"content list: {field} is not valid")
    return items
