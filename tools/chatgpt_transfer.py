#!/usr/bin/env python3
"""Lossless bounded ChatGPT sandbox-to-GitHub transfer package.

Prepare requires only Python. Reconstruct verifies chunks and whole files;
publish delegates all scope, structural, ref and byte checks to publish_artwork.
"""
import argparse
import base64
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

PART = 384 * 1024  # divisible by 3: independent Base64 chunks
LINE = 65536
MAX_FILE = 25 * 1024 * 1024
MAX_TOTAL = 100 * 1024 * 1024
MAX_FILES = 64
ROOT = Path(__file__).resolve().parents[1]


def digest(data):
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "sha": hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()}


def checked_meta(meta, data):
    if digest(data) != meta:
        raise ValueError("Binary digest or length mismatch")


def check_manifest(m):
    if not isinstance(m, dict) or m.get("schema") != 1:
        raise ValueError("Unsupported transfer manifest")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", m["id"]):
        raise ValueError("Invalid transfer id")
    if not re.fullmatch(r"(?:artwork|art)/[A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9][A-Za-z0-9_.-]*)*", m["branch"]) or ".." in m["branch"] or m["branch"].endswith(".lock"):
        raise ValueError("Invalid artwork branch")
    for value in (m["main"], m["head"]):
        if value is not None and not re.fullmatch(r"[0-9a-f]{40}", value):
            raise ValueError("Full commit SHA required")
    if m["main"] is None or (m["pr"] is not None and
        (type(m["pr"]) is not int or m["pr"] <= 0 or m["head"] is None)):
        raise ValueError("Missing pinned main or invalid draft PR")
    if not isinstance(m["title"], str) or not 1 <= len(m["title"]) <= 200:
        raise ValueError("Invalid title")
    if not all(isinstance(m[k], list) and all(isinstance(v, str) for v in m[k])
               for k in ("roles", "sheets")) or not (m["roles"] or m["sheets"]):
        raise ValueError("Missing scope")
    files = m["files"]
    if not isinstance(files, list) or not 1 <= len(files) <= MAX_FILES:
        raise ValueError("Invalid file count")
    destinations = set()
    total = 0
    for i, f in enumerate(files):
        path = f["path"]
        if (not isinstance(path, str) or not re.fullmatch(r"(?:candidates|validation)/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*", path)
            or any(p in (".", "..") for p in path.split("/")) or path in destinations):
            raise ValueError("Invalid or duplicate destination")
        destinations.add(path)
        size = f["meta"]["bytes"]
        if type(size) is not int or not 1 <= size <= MAX_FILE:
            raise ValueError("Invalid file size")
        total += size
        if total > MAX_TOTAL:
            raise ValueError("Transfer exceeds total limit")
        if f["payload"] != f"{i:03}.b64.txt":
            raise ValueError("Invalid payload name")
        if len(f["parts"]) != (size + PART - 1) // PART:
            raise ValueError("Invalid part count")
        for meta in [f["meta"], *f["parts"]]:
            if set(meta) != {"bytes", "sha256", "sha"} or not re.fullmatch(r"[0-9a-f]{64}", meta["sha256"]) or not re.fullmatch(r"[0-9a-f]{40}", meta["sha"]):
                raise ValueError("Invalid digest metadata")
        for j, part in enumerate(f["parts"]):
            if part["bytes"] != min(PART, size - j * PART):
                raise ValueError("Invalid part length")
    return m


def prepare(args):
    out = args.out
    out.mkdir(parents=True, exist_ok=False)
    m = {"schema": 1, "id": args.id, "main": args.main, "head": args.head,
         "pr": args.pr, "branch": args.branch, "roles": args.role,
         "sheets": args.sheet, "title": args.title, "files": []}
    for i, spec in enumerate(args.file):
        dest, sep, src = spec.partition("=")
        if not sep or not Path(src).is_file() or Path(src).is_symlink():
            raise ValueError("Expected DEST=regular-file")
        if Path(src).stat().st_size > MAX_FILE:
            raise ValueError("File exceeds 25 MiB limit")
        data = Path(src).read_bytes()
        chunks = [data[j:j+PART] for j in range(0, len(data), PART)]
        name = f"{i:03}.b64.txt"
        m["files"].append({"path": dest, "payload": name, "meta": digest(data),
                           "parts": [digest(c) for c in chunks]})
        with (out / name).open("x", encoding="ascii", newline="\n") as f:
            for chunk in chunks:
                s = base64.b64encode(chunk).decode("ascii")
                for j in range(0, len(s), LINE):
                    f.write(s[j:j+LINE] + "\n")
    check_manifest(m)
    (out / "manifest.json").write_text(json.dumps(m, separators=(",", ":")) + "\n", encoding="utf-8")
    return {"id": m["id"], "files": len(m["files"]),
            "parts": sum(len(f["parts"]) for f in m["files"]),
            "manifest": str(out / "manifest.json")}


def reconstruct(stage, out, expected_main=None):
    if stage.is_symlink() or not stage.is_dir():
        raise ValueError("Invalid staging directory")
    manifest = stage / "manifest.json"
    if manifest.is_symlink() or manifest.stat().st_size > 1024 * 1024:
        raise ValueError("Invalid staging manifest")
    m = check_manifest(json.loads(manifest.read_text(encoding="utf-8")))
    if expected_main is not None and m["main"] != expected_main:
        raise ValueError("Stale pinned main")
    expected = {"manifest.json"}
    for i, f in enumerate(m["files"]):
        expected.update(f"parts/{i:03}/{j:03}.bin" for j in range(len(f["parts"])))
    found = set()
    for p in stage.rglob("*"):
        if p.is_symlink() or not (p.is_dir() or p.is_file()):
            raise ValueError("Nonregular staging entry")
        if p.is_file():
            found.add(p.relative_to(stage).as_posix())
    if found != expected:
        raise ValueError("Missing or unexpected staging files")
    out.mkdir(parents=True, exist_ok=False)
    specs = []
    for i, f in enumerate(m["files"]):
        data = bytearray()
        for j, meta in enumerate(f["parts"]):
            p = stage / f"parts/{i:03}/{j:03}.bin"
            if p.stat().st_size != meta["bytes"]:
                raise ValueError("Part size mismatch")
            chunk = p.read_bytes()
            checked_meta(meta, chunk)
            data.extend(chunk)
        checked_meta(f["meta"], data)
        path = out / f"{i:03}.bin"
        path.write_bytes(data)
        specs.append(f["path"] + "=" + str(path.resolve()))
    return m, specs


def publish(stage, out, expected_main):
    m, specs = reconstruct(stage, out, expected_main)
    cmd = [sys.executable, str(ROOT / "tools/publish_artwork.py"),
           "--branch", m["branch"], "--expected-main", m["main"],
           "--title", m["title"], "--branch-only"]
    if m["head"]:
        cmd += ["--expected-head", m["head"]]
    if m["pr"]:
        cmd += ["--pr", str(m["pr"])]
    for key, values in (("--role", m["roles"]), ("--sheet", m["sheets"]), ("--file", specs)):
        for value in values:
            cmd += [key, value]
    subprocess.run(cmd, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("prepare")
    for name in ("id", "main", "branch", "title"):
        p.add_argument("--" + name, required=True)
    p.add_argument("--head")
    p.add_argument("--pr", type=int)
    p.add_argument("--role", action="append", default=[])
    p.add_argument("--sheet", action="append", default=[])
    p.add_argument("--file", action="append", required=True)
    p.add_argument("--out", type=Path, required=True)
    for name in ("verify", "publish"):
        p = sub.add_parser(name)
        p.add_argument("--stage", type=Path, required=True)
        p.add_argument("--out", type=Path, required=True)
        p.add_argument("--expected-main", required=True)
    args = parser.parse_args()
    try:
        if args.command == "prepare":
            print(json.dumps(prepare(args)))
        elif args.command == "verify":
            m, _ = reconstruct(args.stage, args.out, args.expected_main)
            print(json.dumps({"id": m["id"], "verified": [f["meta"] for f in m["files"]]}))
        else:
            publish(args.stage, args.out, args.expected_main)
        return 0
    except (OSError, ValueError, TypeError, KeyError, subprocess.CalledProcessError) as exc:
        print("Transfer failed: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
