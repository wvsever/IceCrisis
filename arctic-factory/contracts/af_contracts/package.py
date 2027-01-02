"""Release package scan. No PRD authority exists, so any Arctic Factory content is a leak."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Iterator

from . import canonical, paths
from .descriptor import DESCRIPTOR_FILE
from .errors import ContractError
from .schema import KINDS

_MARKERS = re.compile(rb"AF-[A-Z]+-[0-9]{3}(?![0-9])|(?<![0-9a-z])(?:r|sr)-[0-9a-f]{32}(?![0-9a-f])|_AFMASK")
# Every marker holds one of these. They start with fixed bytes, so looking for them is many times faster than for the markers themselves.
_HINTS = tuple(map(re.compile, (rb"AF-[A-Z]", rb"r-[0-9a-f]{32}", rb"_AFMASK")))
_ARCHIVE_SUFFIXES = (".zip", ".gz", ".tgz", ".br", ".zst", ".xz", ".bz2", ".7z", ".rar", ".tar", ".jar", ".apk", ".asar")
_ARCHIVE_MAGIC = (b"PK\x03\x04", b"\x1f\x8b", b"\x28\xb5\x2f\xfd", b"\xfd7zXZ\x00", b"BZh", b"7z\xbc\xaf\x27\x1c", b"Rar!\x1a\x07")


def _marker(data: bytes) -> re.Match[bytes] | None:
    return _MARKERS.search(data) if any(hint.search(data) for hint in _HINTS) else None


def find_marker(data: bytes) -> str | None:
    """The first Factory marker in `data`, also where text is stored as UTF-16 or UTF-32."""
    found = _marker(data)
    if found is None and b"\0" in data:
        # Markers are ASCII, so wide encodings of either byte order only put zero bytes between the characters.
        found = _marker(data.replace(b"\0", b""))
    return found.group().decode() if found else None


def verify_package(directory: Path, store: Path | None = None) -> int:
    """Raise if the release package holds DEV/TST content; return the number of files scanned.

    With `store`, files are also compared by SHA-256 with every file kept there, which
    finds renamed textures and other binaries that carry no identifying text.
    """
    names = paths.list_files(directory)
    if not names:
        raise ContractError(f"{directory}: package is empty, nothing was verified")
    known = store_hashes(store) if store is not None else {}
    leaks = [f"{name}: {reason}" for name in names for reason in _leaks(directory, name, known)]
    if leaks:
        raise ContractError(f"{directory}: release package fails the stage guard:\n  " + "\n  ".join(leaks))
    return len(names)


def _leaks(directory: Path, name: str, known: dict[str, str]) -> Iterator[str]:
    if found := find_marker(name.encode("utf-8", "surrogateescape")):
        yield f"path names Arctic Factory content {found}"
    try:
        paths.check_relative_path(name)
    except ContractError as error:
        yield str(error)
        return
    data = paths.read_regular_file(directory, name)
    if found := find_marker(data):
        yield f"contains Arctic Factory marker {found}"
    if name.lower().endswith(_ARCHIVE_SUFFIXES) or data.startswith(_ARCHIVE_MAGIC):
        yield "is an archive or compressed file, whose content cannot be inspected"
    origin = known.get(canonical.sha256_hex(data))
    if origin is not None:
        yield f"has the same bytes as development file {origin}"
    if name.lower().endswith(".json"):
        yield from _json_leaks(data)


def _json_leaks(data: bytes) -> Iterator[str]:
    try:
        document: Any = canonical.parse(data.decode(json.detect_encoding(data)).encode("utf-8"))
    except (ContractError, UnicodeError):
        return  # not strict JSON; the byte scan above still applies
    if isinstance(document, dict) and document.get("schemaVersion") is not None and document.get("kind") in KINDS:
        yield f"is an Arctic Factory {document['kind']} document"
    if found := find_marker(canonical.serialize(document)):  # undoes \\u escapes
        yield f"JSON text contains Arctic Factory marker {found}"


def store_hashes(store: Path) -> dict[str, str]:
    """SHA-256 to path of every file in a store or package, except descriptors."""
    names = [name for name in paths.list_files(store) if Path(name).name != DESCRIPTOR_FILE]
    if not names:
        raise ContractError(f"{store}: development store is empty, nothing to compare with")
    return {paths.file_identity(store, name)[1]: name for name in names}
