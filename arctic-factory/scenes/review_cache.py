"""Exact-byte cache identity and validation for review_landscape's original renders."""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import struct
import tempfile
from pathlib import Path


def sha(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package_identity(package: Path) -> dict:
    """Hash the actual package bytes, not just the appearance or descriptor names.

    A cache hit for a previously rendered package must name those same bytes.
    A first render still goes through the renderer's existing package validation.
    """
    digest = hashlib.sha256()
    for path in sorted(package.rglob("*")):
        if path.is_symlink() or not (path.is_dir() or path.is_file()):
            raise ValueError(f"non-regular package member: {path}")
        if path.is_file():
            name = path.relative_to(package).as_posix()
            digest.update(json.dumps([name, sha(path)], ensure_ascii=True).encode() + b"\n")
    return {"treeSha256": digest.hexdigest(), "manifestSha256": sha(package / "af-package.json")}


def picture_names(case: str) -> list[str]:
    if not re.fullmatch(r"[a-z0-9]+(?:[-_][a-z0-9]+)*:[a-z0-9]+(?:[-_][a-z0-9]+)*", case):
        raise ValueError(f"invalid capture case: {case}")
    return [case.replace(":", "--") + suffix for suffix in (".png", ".json")]


def inspect_picture(folder: Path, case: str, renderer: str, *, identity: dict,
                    revision: str, commit: str, size: str, settings: dict) -> dict:
    image_name, receipt_name = picture_names(case)
    image, receipt = folder / image_name, folder / receipt_name
    if any(p.is_symlink() or not p.is_file() for p in (image, receipt)):
        raise ValueError(f"{case}: missing regular PNG or receipt")
    record = json.loads(receipt.read_text(encoding="utf-8"))
    digest = sha(image)
    with image.open("rb") as stream:
        header = stream.read(24)
    width, height = (int(n) for n in size.split("x"))
    if (len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR"
            or struct.unpack(">II", header[16:24]) != (width, height)):
        raise ValueError(f"{case}: invalid PNG dimensions")
    if record.get("caseId") != case.replace(":", "--"):
        raise ValueError(f"{case}: wrong receipt case")
    if renderer == "webgpu":
        runtime = record["receipt"]
        camera, profile = case.split(":")
        valid = (
            record.get("passed") is True and record.get("problems") == []
            and record.get("commit") == commit and runtime.get("commit") == commit
            and runtime.get("state") == "ready" and runtime.get("errors") == []
            and runtime["backend"]["actual"] == "webgpu"
            and runtime["camera"]["id"] == camera and runtime["lighting"]["id"] == profile
            and runtime["package"]["scene"]["revision"] == revision
            and runtime["package"]["manifestSha256"] == identity["manifestSha256"]
            and record["image"]["sha256"] == digest and record["image"]["path"] == image_name
            and record["image"]["bytes"] == image.stat().st_size
            and (record["image"]["width"], record["image"]["height"]) == (width, height)
        )
    elif renderer == "cycles":
        recorded = record["settings"]
        valid = (
            record.get("sceneRevision") == revision
            and record.get("packageManifestSha256") == identity["manifestSha256"]
            and record.get("sha256") == digest and record.get("image") == image_name
            and record.get("renderer", "").endswith("Cycles CPU")
            and record.get("quality") == settings["quality"]
            and recorded.get("size") == [width, height]
            and recorded.get("samples") == settings["samples"]
            and recorded.get("seed") == settings["seed"]
            and recorded.get("threads") == (settings["threads"] or "all")
            and recorded.get("waterScattering", 0.0) == settings.get("waterScattering", 0.0)
            and recorded.get("clay") is False
        )
    else:
        raise ValueError(f"unsupported renderer {renderer}")
    if not valid:
        raise ValueError(f"{case}: cached or rendered receipt identity mismatch")
    return {"imageSha256": digest, "receiptSha256": sha(receipt)}


def restore_picture(cache, key: str, folder: Path, case: str, renderer: str, **expected) -> bool:
    """Restore into a private staging directory. A damaged entry is just a miss."""
    if not cache:
        return False
    wanted = picture_names(case)
    with tempfile.TemporaryDirectory(dir=folder, prefix=".restore-") as tmp:
        stage = Path(tmp)
        try:
            restored = cache.get(key, stage)
            if restored != sorted(wanted) or sorted(p.name for p in stage.iterdir()) != sorted(wanted):
                return False
            inspect_picture(stage, case, renderer, **expected)
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            return False
        for name in wanted:
            shutil.move(stage / name, folder / name)
        return True
