#!/usr/bin/env python3
"""Publish verified candidate artwork with GitHub REST; never merge or promote."""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from artwork_scope import publication_scope, allowed_publication_path, allowed_existing_path


def digest(data):
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "sha": hashlib.sha1(f"blob {len(data)}\0".encode("ascii") + data).hexdigest()}


def token():
    value = os.getenv("GH_TOKEN") or os.getenv("GITHUB_TOKEN")
    if not value:
        try:
            proc = subprocess.run(["gh", "auth", "token", "--hostname", "github.com"],
                                  capture_output=True, text=True, timeout=15, check=True)
            value = proc.stdout.strip()
        except (OSError, subprocess.SubprocessError):
            pass
    if not value:
        raise ValueError("No authenticated Python transport: run in an authorized gh session or set GH_TOKEN/GITHUB_TOKEN securely. The chat connector is not a Python credential.")
    return value


class API:
    def __init__(self, repo, credential):
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError("Invalid repository")
        self.repo = repo
        self.credential = credential

    def call(self, method, path, body=None):
        request = Request(f"https://api.github.com/repos/{self.repo}/{path}",
                          data=None if body is None else json.dumps(body).encode(),
                          method=method, headers={"Authorization": f"Bearer {self.credential}",
                          "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
                          "Content-Type": "application/json"})
        try:
            with urlopen(request, timeout=120) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except HTTPError as exc:
            raise ValueError(f"GitHub {method} {path}: HTTP {exc.code}") from None
        except URLError as exc:
            raise ValueError(f"GitHub {method} {path}: network failure") from None

    def get(self, path):
        return self.call("GET", path)


def validate_bytes(dest, data, required, manifest):
    from validate import check
    from PIL import Image
    if not data or len(data) > 100 * 1024 * 1024:
        raise ValueError(f"Empty or oversized artifact: {dest}")
    if dest in required:
        relative = dest.removeprefix("candidates/")
        errors, _ = check(io.BytesIO(data), manifest["sheets"][relative], manifest)
        if errors:
            raise ValueError(f"{relative}: " + "; ".join(errors))
    elif Path(dest).suffix.lower() in {".png", ".gif", ".jpg", ".jpeg"}:
        formats = {".png": "PNG", ".gif": "GIF", ".jpg": "JPEG", ".jpeg": "JPEG"}
        with Image.open(io.BytesIO(data)) as im:
            if im.format != formats[Path(dest).suffix.lower()]:
                raise ValueError(f"Unexpected image format: {dest}")
            for frame in range(getattr(im, "n_frames", 1)):
                im.seek(frame)
                im.load()
    elif dest.endswith(".json"):
        json.loads(data)
    else:
        data.decode("utf-8")


def scoped_files(roles, specs, sheets=(), manifest=None):
    from validate import ROOT
    if manifest is None:
        manifest = json.loads((ROOT / "manifest.json").read_text())
    roles = [roles] if isinstance(roles, str) else roles
    required, prefixes, exact = publication_scope(manifest, roles, sheets)
    result = {}
    for spec in specs:
        dest, sep, source = spec.partition("=")
        if not sep or not allowed_publication_path(dest, required, prefixes, exact) or dest in result:
            raise ValueError(f"Invalid, duplicate or out-of-scope destination: {dest}")
        data = Path(source).read_bytes()
        validate_bytes(dest, data, required, manifest)
        result[dest] = data
    missing = required - set(result)
    if missing:
        raise ValueError("Missing required candidate sheets: " + ", ".join(sorted(missing)))
    return result


def verify_blob(api, sha, data):
    response = api.get(f"git/blobs/{sha}")
    actual = base64.b64decode("".join(response["content"].split()), validate=True)
    if response.get("encoding") != "base64" or response.get("sha") != sha or response.get("size") != len(data) or actual != data or digest(actual)["sha"] != sha:
        raise ValueError(f"Read-back mismatch: {sha}")


def tree_entry(api, tree, path):
    parts = path.split("/")
    for i, part in enumerate(parts):
        listing = api.get(f"git/trees/{tree}")
        if listing.get("truncated"):
            raise ValueError("Git tree listing truncated")
        item = next((e for e in listing["tree"] if e["path"] == part), None)
        if item is None or item["type"] != ("blob" if i == len(parts)-1 else "tree"):
            raise ValueError(f"Committed path missing: {path}")
        tree = item["sha"]
    return item


def optional_ref(api, branch):
    try:
        return api.get(f"git/ref/heads/{branch}")["object"]["sha"]
    except ValueError as exc:
        if not str(exc).endswith("HTTP 404"):
            raise
        return None


def verify_commit(api, commit, tree, records, files):
    obj = api.get(f"git/commits/{commit}")
    if obj["sha"] != commit or obj["tree"]["sha"] != tree:
        raise ValueError("Commit or tree identity mismatch")
    for path, meta in records.items():
        item = tree_entry(api, tree, path)
        if item.get("sha") != meta["sha"] or item.get("mode") != "100644" or item.get("size") != meta["bytes"]:
            raise ValueError(f"Committed path mismatch: {path}")
        verify_blob(api, item["sha"], files[path])


def publish(api, args, files):
    """Branch-only transaction. GitHub connector owns all PR writes.

    A retry may recover an existing branch only with the explicitly inspected
    current head. Never infer ownership from a name or force a ref update.
    """
    from validate import ROOT
    manifest_bytes = (ROOT / "manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    roles = [args.role] if isinstance(args.role, str) else args.role
    required, prefixes, exact = publication_scope(manifest, roles, args.sheet)
    if required - set(files) or any(not allowed_publication_path(p, required, prefixes, exact) for p in files):
        raise ValueError("Incomplete or out-of-scope publication")
    for path, data in files.items():
        validate_bytes(path, data, required, manifest)
    main = api.get("git/ref/heads/main")["object"]["sha"]
    if main != args.expected_main:
        raise ValueError("main changed; reconcile and pin the new revision")
    manifest_entry = tree_entry(api, api.get(f"git/commits/{main}")["tree"]["sha"], "manifest.json")
    if manifest_entry.get("mode") != "100644" or manifest_entry.get("sha") != digest(manifest_bytes)["sha"]:
        raise ValueError("Local manifest differs from pinned main; reconcile tooling first")
    if not re.fullmatch(r"(?:artwork|art)/[A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9][A-Za-z0-9_.-]*)*", args.branch) or ".." in args.branch or args.branch.endswith(".lock"):
        raise ValueError("Use a dedicated artwork/ or art/ branch")
    branch = quote(args.branch, safe="/")
    parent = optional_ref(api, branch)
    existing = parent is not None
    if existing:
        if not args.expected_head or parent != args.expected_head:
            raise ValueError("Existing branch head changed or not pinned; inspect before recovery")
        if args.pr:
            pr = api.get(f"pulls/{args.pr}")
            if (pr["state"] != "open" or not pr["draft"] or pr["base"]["ref"] != "main"
                    or pr["head"]["ref"] != args.branch or pr["head"]["repo"]["full_name"].lower() != api.repo.lower()
                    or pr["head"]["sha"] != parent):
                raise ValueError("Existing PR is not the expected pinned same-repository draft")
        else:
            owner = api.repo.split("/")[0]
            prs = api.get("pulls?" + urlencode({"state": "open", "head": f"{owner}:{args.branch}", "base": "main"}))
            if prs:
                raise ValueError("Open PR exists; use --pr with its pinned head")
        comparison = api.get(f"compare/{main}...{parent}")
        if comparison.get("merge_base_commit", {}).get("sha") != main:
            raise ValueError("Existing branch is not based on pinned main; reconcile first")
        if comparison.get("total_commits", 0) > 250 or len(comparison.get("files", [])) >= 300:
            raise ValueError("Existing branch comparison may be incomplete")
        if any(not allowed_existing_path(f["filename"], required, prefixes, exact)
               or f.get("status") in {"removed", "renamed"} for f in comparison["files"]):
            raise ValueError("Existing branch contains unrelated, removed or renamed files")
    else:
        if args.expected_head or args.pr:
            raise ValueError("Expected existing branch not found")
        parent = main
        owner = api.repo.split("/")[0]
        if api.get("pulls?" + urlencode({"state": "open", "head": f"{owner}:{args.branch}", "base": "main"})):
            raise ValueError("Open PR already exists")
    tree = api.get(f"git/commits/{parent}")["tree"]["sha"]
    records, entries = {}, []
    for path, data in sorted(files.items()):
        meta = digest(data)
        try:
            verify_blob(api, meta["sha"], data)
        except ValueError as exc:
            if not str(exc).endswith("HTTP 404"):
                raise
            response = api.call("POST", "git/blobs", {"content": base64.b64encode(data).decode("ascii"), "encoding": "base64"})
            if response.get("sha") != meta["sha"]:
                raise ValueError(f"Upload SHA mismatch: {path}")
            verify_blob(api, meta["sha"], data)
        records[path] = meta
        entries.append({"path": path, "mode": "100644", "type": "blob", "sha": meta["sha"]})
    new_tree = api.call("POST", "git/trees", {"base_tree": tree, "tree": entries})["sha"]
    unchanged = new_tree == tree
    if unchanged and not existing:
        raise ValueError("No candidate changes relative to main; refusing empty branch")
    commit = parent if unchanged else api.call("POST", "git/commits", {"message": args.title, "tree": new_tree, "parents": [parent]})["sha"]
    verify_commit(api, commit, new_tree, records, files)
    if not unchanged and [p["sha"] for p in api.get(f"git/commits/{commit}")["parents"]] != [parent]:
        raise ValueError("Commit parent mismatch")
    if api.get("git/ref/heads/main")["object"]["sha"] != main:
        raise ValueError("main changed before publication; reconcile")
    observed = optional_ref(api, branch)
    if observed != (parent if existing else None):
        raise ValueError("Branch changed before publication")
    if existing and not unchanged:
        api.call("PATCH", f"git/refs/heads/{branch}", {"sha": commit, "force": False})
    elif not existing:
        api.call("POST", "git/refs", {"ref": f"refs/heads/{args.branch}", "sha": commit})
    if optional_ref(api, branch) != commit:
        raise ValueError("Published branch verification failed")
    verify_commit(api, commit, new_tree, records, files)
    if optional_ref(api, branch) != commit:
        raise ValueError("Branch changed during readback")
    if args.pr:
        current = api.get(f"pulls/{args.pr}")
        if current["head"]["sha"] != commit or not current["draft"] or current["state"] != "open":
            raise ValueError("PR state or head changed; inspect through connector")
    return {"branch": args.branch, "base": main, "commit": commit, "tree": new_tree,
            "unchanged": unchanged, "existing_pr": args.pr, "verified": records,
            "next_action": "Verify receipt and create/update draft PR using the GitHub connector",
            "notes": args.notes, "issue": args.issue}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", default="wvsever/IceCrisis")
    p.add_argument("--role", action="append", default=[])
    p.add_argument("--sheet", action="append", default=[], help="Canonical environment/UI sheet")
    p.add_argument("--branch", required=True)
    p.add_argument("--expected-main", required=True)
    p.add_argument("--pr", type=int, help="Verify existing draft PR, never mutate it")
    p.add_argument("--expected-head", help="Required for updates and recovery of an existing branch")
    p.add_argument("--title", required=True)
    p.add_argument("--issue", type=int, default=16, help="Issue reference for connector PR description")
    p.add_argument("--notes", default="Visual QA outstanding.")
    p.add_argument("--file", action="append", required=True, metavar="DEST=SOURCE")
    p.add_argument("--branch-only", action="store_true", help="Compatibility flag; branch-only is always enforced")
    p.add_argument("--dry-run", action="store_true", help="Validate and hash local bytes without network or credentials")
    a = p.parse_args()
    try:
        for value in (a.expected_main, a.expected_head):
            if value is not None and not re.fullmatch(r"[0-9a-f]{40}", value):
                raise ValueError("Use full pinned commit SHA")
        if a.pr and not a.expected_head:
            raise ValueError("--pr requires --expected-head")
        files = scoped_files(a.role, a.file, a.sheet)
        result = {k: digest(v) for k, v in files.items()} if a.dry_run else publish(API(a.repo, token()), a, files)
        print(json.dumps(result, indent=2))
        return 0
    except (OSError, ValueError, KeyError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
