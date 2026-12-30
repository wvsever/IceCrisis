"""Relative POSIX paths and file reads that never follow symbolic links."""

from __future__ import annotations

import hashlib
import os
import re
import stat
import unicodedata
from pathlib import Path

from .errors import ContractError

_WINDOWS_DEVICE = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?", re.IGNORECASE)


def check_relative_path(path: object) -> str:
    """Return `path` if it is an unambiguous relative POSIX path, else raise.

    Colon (drives, URI schemes, NTFS streams) and the URL-significant characters
    % ? # are refused everywhere, because the runtime also uses these paths as URLs.
    """
    if not isinstance(path, str) or not path:
        raise ContractError("path must be a non-empty string")
    shown = ascii(path)
    if any(unicodedata.category(character) in ("Cc", "Cf", "Cs", "Zl", "Zp") for character in path):
        raise ContractError(f"path {shown} contains a control or invisible character")
    if not unicodedata.is_normalized("NFC", path):
        raise ContractError(f"path {shown} is not in Unicode NFC")
    for character in "\\:%?#":
        if character in path:
            raise ContractError(f"path {shown} contains the forbidden character {character!r}")
    if path.startswith("/"):
        raise ContractError(f"path {shown} is absolute")
    for segment in path.split("/"):
        if segment == "":
            raise ContractError(f"path {shown} has an empty segment")
        if segment in (".", ".."):
            raise ContractError(f"path {shown} has a {segment!r} segment")
        if segment != segment.strip() or segment.endswith("."):
            raise ContractError(f"path {shown} has a segment with ambiguous leading or trailing characters")
        if _WINDOWS_DEVICE.fullmatch(segment):
            raise ContractError(f"path {shown} uses a reserved device name")
    return path


def list_files(root: Path) -> list[str]:
    """Return every file below `root`, sorted by relative path. Refuses links and special files."""
    root = Path(root)
    if root.is_symlink():
        raise ContractError(f"{root}: is a symbolic link")
    if not root.is_dir():
        raise ContractError(f"{root}: is not a directory")
    found: list[str] = []
    pending = [root]
    try:
        while pending:
            with os.scandir(pending.pop()) as entries:
                for entry in entries:
                    if entry.is_symlink():
                        raise ContractError(f"{entry.path}: is a symbolic link")
                    if entry.is_dir(follow_symlinks=False):
                        pending.append(Path(entry.path))
                    elif entry.is_file(follow_symlinks=False):
                        found.append(Path(entry.path).relative_to(root).as_posix())
                    else:
                        raise ContractError(f"{entry.path}: is not a regular file")
    except OSError as error:
        raise ContractError(f"{error.filename}: cannot list: {error.strerror}") from None
    return sorted(found)


def read_regular_file(root: Path, relative: str) -> bytes:
    """Read `root`/`relative`, refusing a symbolic link in any component below `root`."""
    current = Path(root)
    for segment in check_relative_path(relative).split("/"):
        current = current / segment
        if current.is_symlink():
            raise ContractError(f"{current}: is a symbolic link")
    try:
        descriptor = os.open(current, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0))
        with os.fdopen(descriptor, "rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                raise ContractError(f"{current}: is not a regular file")
            return stream.read()
    except FileNotFoundError:
        raise ContractError(f"{current}: file is missing") from None
    except OSError as error:
        raise ContractError(f"{current}: cannot read: {error.strerror}") from None


def file_identity(root: Path, relative: str) -> tuple[int, str]:
    """Return (byte size, SHA-256) of the file."""
    data = read_regular_file(root, relative)
    return len(data), hashlib.sha256(data).hexdigest()
