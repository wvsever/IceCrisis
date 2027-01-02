"""Verify one directory written by runtime/capture.mjs. Standard library only.

Usage: python check_captures.py DIR --commit SHA --cases camera:profile,... --size 1920x1080
                                [--allow-dirty] [--allow-dirty-package]
Exit status: 0 complete evidence, 1 at least one problem, 2 wrong usage.

A pass proves completeness and integrity. It is not visual acceptance.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import struct
import sys
import zlib
from pathlib import Path
from typing import Any

SIGNATURE = b"\x89PNG\r\n\x1a\n"
CHANNELS = {0: 1, 2: 3, 4: 2, 6: 4}
CASE_ID = re.compile(r"[a-z0-9]+(?:[-_][a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*")
MAX_PIXELS = 7680 * 4320


class EvidenceError(ValueError):
    pass


def png_size(data: bytes) -> tuple[int, int]:
    """Dimensions of a PNG whose chunks, checksums and pixel stream are complete."""
    if not data.startswith(SIGNATURE):
        raise EvidenceError("not a PNG signature")
    at, header, packed, ended = len(SIGNATURE), None, [], False
    while at < len(data):
        if ended:
            raise EvidenceError("bytes after the end of the PNG")
        if at + 12 > len(data):
            raise EvidenceError("truncated PNG")
        length = struct.unpack_from(">I", data, at)[0]
        kind, end = data[at + 4:at + 8], at + 8 + length
        if end + 4 > len(data):
            raise EvidenceError("truncated PNG")
        if struct.unpack_from(">I", data, end)[0] != zlib.crc32(data[at + 4:end]):
            raise EvidenceError(f"corrupt PNG chunk {kind!r}")
        if (header is None) != (kind == b"IHDR"):
            raise EvidenceError("PNG header is missing or repeated")
        if kind == b"IHDR":
            if length != 13:
                raise EvidenceError("malformed PNG header")
            header = struct.unpack(">IIBBBBB", data[at + 8:end])
        elif kind == b"IDAT":
            packed.append(data[at + 8:end])
        elif kind == b"IEND":
            ended = True
        at = end + 4
    if header is None or not ended:
        raise EvidenceError("truncated PNG")
    width, height, depth, colour, _, _, interlace = header
    if depth != 8 or colour not in CHANNELS or interlace or not 0 < width * height <= MAX_PIXELS:
        raise EvidenceError("unsupported PNG layout")
    expected = (width * CHANNELS[colour] + 1) * height
    try:
        stream = zlib.decompressobj()
        pixels = stream.decompress(b"".join(packed), expected + 1)
    except zlib.error as error:
        raise EvidenceError(f"corrupt PNG pixels: {error}") from None
    if len(pixels) != expected or not stream.eof:
        raise EvidenceError("PNG pixel data has the wrong length")
    return width, height


def read_json(data: bytes) -> dict[str, Any]:
    def unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        if len({key for key, _ in pairs}) != len(pairs):
            raise EvidenceError("duplicate JSON key")
        return dict(pairs)
    try:
        value = json.loads(data, object_pairs_hook=unique)
    except (ValueError, RecursionError) as error:
        raise EvidenceError(f"invalid JSON: {error}") from None
    if not isinstance(value, dict):
        raise EvidenceError("not a JSON object")
    return value


def get(value: Any, *keys: str) -> Any:
    """Nested lookup that gives None where the document has another shape."""
    for key in keys:
        value = value.get(key) if isinstance(value, dict) else None
    return value


def check_captures(directory: Path, *, commit: str, cases: list[str], size: tuple[int, int],
                   backend: str = "webgpu", allow_dirty: bool = False,
                   allow_dirty_package: bool = False) -> list[str]:
    """All problems found; an empty list means the evidence is complete."""
    if not cases or len(set(cases)) != len(cases):
        return ["the required case list is empty or repeats a case"]
    try:
        summary = read_json((directory / "captures.json").read_bytes())
    except (OSError, EvidenceError) as error:
        return [f"captures.json: {error}"]
    problems: list[str] = []

    def require(actual: Any, expected: Any, what: str) -> None:
        if type(actual) is not type(expected) or actual != expected:
            problems.append(f"{what} is {actual!r}, required {expected!r}")

    require(summary.get("schemaVersion"), 1, "captures.json: schemaVersion")
    require(summary.get("commit"), commit, "captures.json: commit")
    require(summary.get("backend"), backend, "captures.json: backend")
    require(summary.get("missing"), [], "captures.json: missing")
    require(summary.get("passed"), True, "captures.json: passed")
    if not allow_dirty:
        require(summary.get("workingTreeDirty"), False, "captures.json: workingTreeDirty")
    producer = summary.get("packageProducer")
    if not allow_dirty_package:
        require(get(producer, "commits"), [commit], "captures.json: packageProducer.commits")
        require(get(producer, "workingTreeDirty"), False, "captures.json: packageProducer.workingTreeDirty")
    elif not isinstance(get(producer, "commits"), list) or not isinstance(get(producer, "workingTreeDirty"), bool):
        problems.append("captures.json: packageProducer is missing or malformed")
    entries = summary["cases"] if isinstance(summary.get("cases"), list) else []
    listed = [get(entry, "caseId") for entry in entries]
    for label, ids in (("expected", summary.get("expected")), ("cases", listed)):
        ids = [str(i) for i in ids] if isinstance(ids, list) else []
        problems += [f"captures.json: {label} repeats {i}" for i in sorted({i for i in ids if ids.count(i) > 1})]
        problems += [f"captures.json: {label} lacks {i}" for i in cases if i not in ids]
        problems += [f"captures.json: {label} has unrequested {i}" for i in sorted(set(ids) - set(cases))]

    allowed = {"captures.json"} | {f"{i}{suffix}" for i in cases for suffix in (".png", ".json")}
    present = {p.name for p in directory.iterdir()}
    problems += [f"{name}: file is missing" for name in sorted(allowed - present)]
    problems += [f"{name}: file is not part of the evidence" for name in sorted(present - allowed)]
    problems += [f"{name}: not a regular file" for name in sorted(present)
                 if (directory / name).is_symlink() or not (directory / name).is_file()]

    images: dict[str, str] = {}
    seen = set()
    for entry in entries:
        case = get(entry, "caseId")
        if case not in cases or case in seen or not {f"{case}.png", f"{case}.json"} <= present:
            continue  # reported above
        seen.add(case)
        text, png = (directory / f"{case}.json").read_bytes(), (directory / f"{case}.png").read_bytes()
        digest = hashlib.sha256(png).hexdigest()
        require(entry.get("receiptSha256"), hashlib.sha256(text).hexdigest(), f"{case}: receiptSha256")
        require(entry.get("imageSha256"), digest, f"{case}: imageSha256")
        require(entry.get("backend"), backend, f"{case}: listed backend")
        require(entry.get("passed"), True, f"{case}: listed passed")
        require(entry.get("problems"), [], f"{case}: listed problems")
        if digest in images:
            problems.append(f"{case}: same image bytes as {images[digest]}")
        images[digest] = case
        try:
            require(png_size(png), size, f"{case}: image size")
        except EvidenceError as error:
            problems.append(f"{case}.png: {error}")
        try:
            record = read_json(text)
        except EvidenceError as error:
            problems.append(f"{case}.json: {error}")
            continue
        camera, profile = case.split("--")
        expected = {
            ("caseId",): case, ("passed",): True, ("problems",): [], ("commit",): commit,
            ("packageProducer",): producer,
            ("image", "path"): f"{case}.png", ("image", "bytes"): len(png), ("image", "sha256"): digest,
            ("image", "width"): size[0], ("image", "height"): size[1],
            ("receipt", "state"): "ready", ("receipt", "errors"): [], ("receipt", "commit"): commit,
            ("receipt", "backend", "actual"): backend,
            ("receipt", "camera", "id"): camera, ("receipt", "lighting", "id"): profile,
            ("receipt", "viewport", "width"): size[0], ("receipt", "viewport", "height"): size[1],
            ("receipt", "package", "scene", "revision"): summary.get("sceneRevision"),
        }
        if not allow_dirty:
            expected[("workingTreeDirty",)] = False
        for keys, value in expected.items():
            require(get(record, *keys), value, f"{case}: {'.'.join(keys)}")
    if not re.fullmatch(r"r-[0-9a-f]{32}", str(summary.get("sceneRevision"))):
        problems.append("captures.json: sceneRevision is not a revision")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("directory", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--cases", required=True, help="camera:profile,...")
    parser.add_argument("--size", required=True, help="WIDTHxHEIGHT")
    parser.add_argument("--backend", choices=("webgpu", "webgl2"), default="webgpu")
    parser.add_argument("--allow-dirty", action="store_true", help="accept a modified runtime/; local use only")
    parser.add_argument("--allow-dirty-package", action="store_true",
                        help="accept a package built from modified files or another commit; local use only")
    a = parser.parse_args(argv)
    cases = [c.replace(":", "--") for c in a.cases.split(",")]
    size = re.fullmatch(r"([1-9]\d*)x([1-9]\d*)", a.size)
    if not re.fullmatch(r"[0-9a-f]{40}", a.commit) or not size or not all(map(CASE_ID.fullmatch, cases)):
        parser.error("--commit needs a full hash, --size WIDTHxHEIGHT and --cases camera:profile,...")
    problems = check_captures(a.directory, commit=a.commit, cases=cases, size=(int(size[1]), int(size[2])),
                              backend=a.backend, allow_dirty=a.allow_dirty, allow_dirty_package=a.allow_dirty_package)
    print("\n".join(problems) or f"{len(cases)} captures verified: {a.backend}, {a.size}, commit {a.commit}")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
