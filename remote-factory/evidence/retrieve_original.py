#!/usr/bin/env python3
"""Retrieve one unchanged original from a trusted SUCCEEDED REF receipt.

The caller obtains the response from remote-factory/responses and the archive
from the authenticated GitHub Actions artifact API. No network credentials,
dispatch, archive-wide extraction or acceptance decisions are performed here.
"""
import argparse
import hashlib
import io
import json
import re
import stat
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from time import perf_counter

import original_cache

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contracts"))
from validate import validate_response

MAX_BYTES = 100 * 1024 * 1024
MAX_FILES = 200
HEX64 = re.compile(r"[0-9a-f]{64}\Z")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def safe_name(name):
    p = PurePosixPath(name)
    return (bool(p.parts) and not p.is_absolute() and p.as_posix() == name
            and ".." not in p.parts and "\\" not in name
            and all(32 <= ord(ch) <= 126 for ch in name))


def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result


def select(response, case, backend, now=None):
    """Plan a single download. Never select by mutable filename or by latest run."""
    validate_response(response)
    require(response["status"] == "SUCCEEDED", "terminal successful receipt required")
    require(len(response["runs"]) == 1, "ambiguous run/attempt")
    evidence = response["evidence"]
    pictures = evidence["pictures"]
    require(evidence["verifiedCaseCount"] == len(pictures), "incomplete receipt inventory")
    require(len({(p["backend"], p["case"]) for p in pictures}) == len(pictures),
            "duplicate picture identity")
    require(set(evidence["backends"]) == {p["backend"] for p in pictures},
            "backend inventory mismatch")
    artifacts = response["artifacts"]
    require(len({a["artifactId"] for a in artifacts}) == len(artifacts)
            and len({a["name"] for a in artifacts}) == len(artifacts),
            "ambiguous archive inventory")
    require({p["artifact"] for p in pictures} <= {a["name"] for a in artifacts},
            "unbound picture")
    matches = [p for p in pictures if p["case"] == case and p["backend"] == backend]
    require(len(matches) == 1, "unknown or ambiguous case/backend")
    picture = matches[0]
    artifact = next(a for a in artifacts if a["name"] == picture["artifact"])
    require(safe_name(picture["file"]) and picture["file"].endswith(".png"),
            "unsafe original path")
    require(0 < picture["bytes"] <= MAX_BYTES and 0 < artifact["sizeBytes"] <= MAX_BYTES,
            "byte budget exceeded")
    require(HEX64.fullmatch(artifact.get("sha256", "")), "missing archive digest")
    expiry = datetime.fromisoformat(artifact["expiresAt"].replace("Z", "+00:00"))
    require(expiry > (now if now is not None else datetime.now(timezone.utc)), "artifact expired")
    return dict(requestId=response["requestId"], requestSha256=response["requestSha256"],
                operation=response["operation"], resolved=response["resolved"],
                run=response["runs"][0], manifestSha256=evidence["manifestSha256"],
                artifact=artifact, picture=picture)


def extract(response, case, backend, archive, out, *, cache=None):
    """Verify whole archive digest; decompress just the selected PNG; write once."""
    plan = select(response, case, backend)
    artifact, picture = plan["artifact"], plan["picture"]
    require(archive.is_file() and not archive.is_symlink(), "archive unavailable")
    require(not out.exists() and not out.is_symlink(), "output already exists")
    start = perf_counter()
    # Read once so the bytes hashed and the bytes opened are identical.
    with archive.open("rb") as source:
        payload = source.read(artifact["sizeBytes"] + 1)
    require(len(payload) == artifact["sizeBytes"], "archive size mismatch")
    require(hashlib.sha256(payload).hexdigest() == artifact["sha256"], "archive digest mismatch")
    archive_seconds = perf_counter() - start
    start = perf_counter()
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        entries = z.infolist()
        require(len(entries) <= MAX_FILES and sum(i.file_size for i in entries) <= MAX_BYTES,
                "expanded archive budget exceeded")
        require(len({i.filename for i in entries}) == len(entries), "duplicate archive member")
        require(all(safe_name(i.filename) and not i.is_dir()
                    and not stat.S_ISLNK(i.external_attr >> 16) for i in entries),
                "unsafe archive member")
        entry = z.getinfo(picture["file"])
        require(entry.file_size == picture["bytes"], "original size mismatch")
        data = z.read(entry)  # CRC checked by zipfile; other members remain compressed.
    extract_seconds = perf_counter() - start
    start = perf_counter()
    original_cache.verify_png(data, picture)
    verify_seconds = perf_counter() - start
    start = perf_counter()
    original_cache.write_original(out, data, picture)
    write_seconds = perf_counter() - start
    start = perf_counter()
    if cache is not None:
        original_cache.store(cache, picture, data)
    return dict(**plan, status="ORIGINAL_VERIFIED", visualInspection="NOT_ATTESTED",
                archiveVerifiedThisTime=True, source="archive",
                timingsSeconds=dict(archiveVerification=archive_seconds, extraction=extract_seconds,
                                    pngVerification=verify_seconds, writeReadback=write_seconds,
                                    cachePublication=perf_counter()-start if cache is not None else None))


def extract_cached(response, case, backend, cache, out=None):
    """Reuse exact bytes only after selecting the current trusted case."""
    plan = select(response, case, backend)
    picture = plan["picture"]
    start = perf_counter()
    data = original_cache.load(cache, picture)
    read_seconds = perf_counter() - start
    if data is None:
        return dict(**plan, status="CACHE_MISS", archiveVerifiedThisTime=False,
                    source="none", visualInspection="NOT_ATTESTED",
                    timingsSeconds=dict(cacheVerification=read_seconds))
    start = perf_counter()
    if out is not None:
        original_cache.write_original(out, data, picture)
    return dict(**plan, status="CACHED_ORIGINAL_VERIFIED", archiveVerifiedThisTime=False,
                source="cache", visualInspection="NOT_ATTESTED",
                timingsSeconds=dict(cacheVerification=read_seconds,
                                    writeReadback=perf_counter()-start if out is not None else None))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("response", type=Path)
    parser.add_argument("--case", required=True)
    parser.add_argument("--backend", choices=("webgpu", "webgl2", "cycles"), required=True)
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--cache", type=Path, help="private disposable local PNG cache")
    args = parser.parse_args()
    if args.archive is not None and args.out is None:
        parser.error("--archive requires --out")
    if args.out is not None and args.archive is None and args.cache is None:
        parser.error("--out requires --archive or --cache")
    try:
        response = json.loads(args.response.read_bytes(), object_pairs_hook=unique_pairs)
        if args.archive is not None:
            result = extract(response, args.case, args.backend, args.archive, args.out, cache=args.cache)
        elif args.cache is not None:
            result = extract_cached(response, args.case, args.backend, args.cache, args.out)
        else:
            result = select(response, args.case, args.backend)
        print(json.dumps(result, indent=2))
        return 0
    except Exception as error:
        print(json.dumps(dict(status="FAILED", message=str(error))), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
