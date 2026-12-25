#!/usr/bin/env python3
"""Retrieve exact committed binary bytes, never thumbnails or branch-relative guesses."""
import argparse
import base64
import json
import re
import subprocess
from pathlib import Path, PurePosixPath
from publish_artwork import API, token, tree_entry, digest


def retrieve(commit, path, api=None):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Pin a full 40-character commit SHA")
    p = PurePosixPath(path)
    if p.is_absolute() or p.as_posix() != path or ".." in p.parts or p.suffix.lower() not in {".png", ".gif", ".jpg", ".jpeg"}:
        raise ValueError("Expected a repository-relative binary path")
    if api is None:
        sha = subprocess.check_output(["git", "rev-parse", f"{commit}:{path}"], text=True).strip()
        data = subprocess.check_output(["git", "cat-file", "blob", sha])
    else:
        obj = api.get(f"git/commits/{commit}")
        if obj["sha"] != commit:
            raise ValueError("Commit identity mismatch")
        sha = tree_entry(api, obj["tree"]["sha"], path)["sha"]
        blob = api.get(f"git/blobs/{sha}")
        if blob["sha"] != sha or blob["encoding"] != "base64":
            raise ValueError("Unexpected blob response")
        data = base64.b64decode("".join(blob["content"].split()), validate=True)
        if blob.get("size") != len(data):
            raise ValueError("Blob length mismatch")
    meta = digest(data)
    if meta["sha"] != sha:
        raise ValueError("Git object checksum mismatch")
    return data, {"commit": commit, "path": path, **meta}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--path", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--repo", help="Use authenticated REST instead of local Git object database")
    a = parser.parse_args()
    data, meta = retrieve(a.commit, a.path, API(a.repo, token()) if a.repo else None)
    with a.out.open("xb") as f:
        f.write(data)
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
