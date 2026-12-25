#!/usr/bin/env python3
"""Lossless GitHub binary blob transfer; Python 3.10+, standard library only."""
import argparse
import base64
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

DEFAULT_REPO = "wvsever/IceCrisis"

def git_blob_sha(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode("ascii") + data).hexdigest()

def metadata(data):
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "git_blob_sha": git_blob_sha(data)}

def payload(data):
    return {"content": base64.b64encode(data).decode("ascii"), "encoding": "base64"}

def verify(data, response):
    if not isinstance(response, dict):
        raise ValueError("Expected a JSON object containing the returned blob SHA")
    result = response.get("result", response)
    actual = result.get("sha") if isinstance(result, dict) else None
    expected = git_blob_sha(data)
    if actual != expected:
        raise ValueError(f"Git blob SHA mismatch: expected {expected}, returned {actual!r}")
    return {**metadata(data), "returned_sha": actual, "verified": True}

def upload_blob(data, repo, token):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        raise ValueError("Repository must have owner/name format")
    if not token:
        raise ValueError("Set GH_TOKEN or GITHUB_TOKEN for direct upload; otherwise use prepare and the GitHub connector")
    request = Request(
        f"https://api.github.com/repos/{repo}/git/blobs",
        data=json.dumps(payload(data)).encode("utf-8"),
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json", "X-GitHub-Api-Version": "2022-11-28"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=120) as response:
            result = json.load(response)
    except HTTPError as exc:
        raise ValueError(f"GitHub blob upload failed: HTTP {exc.code}") from None
    except URLError as exc:
        raise ValueError(f"GitHub unavailable: {exc.reason}") from None
    return verify(data, result)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("hash", "prepare", "verify", "upload"):
        command = commands.add_parser(name)
        command.add_argument("file", type=Path)
        if name == "prepare":
            command.add_argument("--out", type=Path, help="Write API payload JSON to a local temporary file instead of stdout")
        if name == "verify":
            inputs = command.add_mutually_exclusive_group(required=True)
            inputs.add_argument("--sha", help="Actual SHA returned by GitHub")
            inputs.add_argument("--response", type=Path, help="GitHub REST or connector response JSON")
        if name == "upload":
            command.add_argument("--repo", default=DEFAULT_REPO)
    args = parser.parse_args()
    try:
        data = args.file.read_bytes()
        if not data:
            raise ValueError("Refusing empty binary artifact")
        if args.command == "hash":
            result = metadata(data)
        elif args.command == "prepare":
            result = payload(data)
            if args.out:
                # Exclusive create prevents accidental overwrite of an existing file.
                with args.out.open("x", encoding="utf-8") as handle:
                    json.dump(result, handle, separators=(",", ":"))
                    handle.write("\n")
                print(json.dumps(metadata(data)), file=sys.stderr)
                return 0
        elif args.command == "verify":
            response = {"sha": args.sha} if args.sha is not None else json.loads(args.response.read_text(encoding="utf-8"))
            result = verify(data, response)
        else:
            result = upload_blob(data, args.repo, os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN"))
        print(json.dumps(result, separators=(",", ":")))
        return 0
    except (OSError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
