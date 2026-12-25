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
                return json.load(response)
        except HTTPError as exc:
            raise ValueError(f"GitHub {method} {path}: HTTP {exc.code}") from None
        except URLError as exc:
            raise ValueError(f"GitHub {method} {path}: network failure") from None

    def get(self, path):
        return self.call("GET", path)


def scoped_files(role, specs):
    from validate import ROOT, check
    manifest = json.loads((ROOT / 'manifest.json').read_text())
    if f'characters/{role}-a.png' not in manifest['sheets']:
        raise ValueError('Unknown canonical character role')
    if not re.fullmatch(r"[a-z][a-z-]*", role):
        raise ValueError("Invalid character role")
    result = {}
    for spec in specs:
        dest, sep, source = spec.partition("=")
        allowed = dest in {f"candidates/characters/{role}-a.png", f"candidates/characters/{role}-b.png"}
        allowed |= bool(re.fullmatch(rf"validation/{re.escape(role)}/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:png|gif|json|md)", dest))
        if not sep or not allowed or dest in result:
            raise ValueError(f"Invalid, duplicate or out-of-scope destination: {dest}")
        data = Path(source).read_bytes()
        if not data or len(data) > 100 * 1024 * 1024:
            raise ValueError(f"Empty or oversized artifact: {dest}")
        if dest.endswith(".png") and not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError(f"Invalid PNG signature: {dest}")
        if dest.endswith(".gif") and data[:6] not in (b"GIF87a", b"GIF89a"):
            raise ValueError(f"Invalid GIF signature: {dest}")
        result[dest] = data
    if not all(f"candidates/characters/{role}-{s}.png" in result for s in "ab"):
        raise ValueError("Both candidate sheets are required")
    for sheet in 'ab':
        relative = f'characters/{role}-{sheet}.png'
        errors, _ = check(io.BytesIO(result[f'candidates/{relative}']), manifest['sheets'][relative], manifest)
        if errors:
            raise ValueError(f'{relative}: ' + '; '.join(errors))
    return result


def verify_blob(api, sha, data):
    response = api.get(f"git/blobs/{sha}")
    actual = base64.b64decode("".join(response["content"].split()), validate=True)
    if response.get("encoding") != "base64" or response.get("sha") != sha or actual != data:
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


def publish(api, args, files):
    main = api.get("git/ref/heads/main")["object"]["sha"]
    if main != args.expected_main:
        raise ValueError("main changed; reconcile and pin the new revision")
    branch = quote(args.branch, safe="/")
    if args.branch == "main" or not args.branch.startswith(("artwork/", "art/")):
        raise ValueError("Use a dedicated artwork/ or art/ branch")
    existing = api.get(f"pulls/{args.pr}") if args.pr else None
    if existing:
        if (existing["state"] != "open" or not existing["draft"] or existing["base"]["ref"] != "main"
                or existing["head"]["ref"] != args.branch or existing["head"]["repo"]["full_name"].lower() != api.repo.lower()):
            raise ValueError("Existing PR is not the expected open same-repository draft")
        parent = api.get(f"git/ref/heads/{branch}")["object"]["sha"]
        if parent != args.expected_head or existing["head"]["sha"] != parent:
            raise ValueError("Existing branch head changed; reconcile before retry")
        comparison = api.get(f"compare/{main}...{parent}")
        if comparison.get("merge_base_commit", {}).get("sha") != main:
            raise ValueError("Existing branch is not based on pinned main; reconcile first")
        if comparison.get("total_commits", 0) > 250 or len(comparison.get("files", [])) >= 300:
            raise ValueError("Existing branch comparison may be incomplete")
        prefix = f"validation/{args.role}/"
        allowed = {f"candidates/characters/{args.role}-{s}.png" for s in "ab"}
        if any(f["filename"] not in allowed and not f["filename"].startswith(prefix) for f in comparison["files"]):
            raise ValueError("Existing branch contains unrelated changes")
    else:
        parent = main
        # Check for an existing PR, including one created on a prior attempt.
        owner = api.repo.split("/")[0]
        if api.get("pulls?" + urlencode({"state": "open", "head": f"{owner}:{args.branch}", "base": "main"})):
            raise ValueError("Open PR already exists; use --pr and --expected-head")
    tree = api.get(f"git/commits/{parent}")["tree"]["sha"]
    records, entries = {}, []
    for path, data in files.items():
        meta = digest(data)
        # Reuse an existing verified content-addressed object when possible.
        try:
            verify_blob(api, meta["sha"], data)
        except ValueError as exc:
            if "HTTP 404" not in str(exc):
                raise
            response = api.call("POST", "git/blobs", {"content": base64.b64encode(data).decode("ascii"), "encoding": "base64"})
            if response.get("sha") != meta["sha"]:
                raise ValueError(f"Upload SHA mismatch: {path}")
            verify_blob(api, meta["sha"], data)
        records[path] = meta
        entries.append({"path": path, "mode": "100644", "type": "blob", "sha": meta["sha"]})
    new_tree = api.call("POST", "git/trees", {"base_tree": tree, "tree": entries})["sha"]
    unchanged = new_tree == tree
    commit = parent if unchanged else api.call("POST", "git/commits", {"message": args.title, "tree": new_tree, "parents": [parent]})["sha"]
    # Verify the committed path bindings before publishing the branch.
    committed = api.get(f"git/commits/{commit}")
    if committed["tree"]["sha"] != new_tree or (not unchanged and [p["sha"] for p in committed["parents"]] != [parent]):
        raise ValueError("Commit tree or parent mismatch")
    for path, meta in records.items():
        item = tree_entry(api, new_tree, path)
        if item.get("sha") != meta["sha"] or item.get("mode") != "100644" or item.get("size") != meta["bytes"]:
            raise ValueError(f"Committed path mismatch: {path}")
    if api.get("git/ref/heads/main")["object"]["sha"] != main:
        raise ValueError("main changed before publication; reconcile")
    if existing:
        if api.get(f"git/ref/heads/{branch}")["object"]["sha"] != parent:
            raise ValueError("Branch changed before publication")
        if not unchanged:
            api.call("PATCH", f"git/refs/heads/{branch}", {"sha": commit, "force": False})
    else:
        if unchanged:
            raise ValueError("No candidate changes relative to main; refusing empty PR")
        api.call("POST", "git/refs", {"ref": f"refs/heads/{args.branch}", "sha": commit})
    if api.get(f"git/ref/heads/{branch}")["object"]["sha"] != commit:
        raise ValueError("Published branch verification failed")
    evidence = (f"Refs #{args.issue}. Candidate artwork only; independent visual QA required.\n\n"
                f"Verified binary publication at `{commit}` (base `{main}`).\n\n" + args.notes + "\n\n"
                + "\n".join(f"- `{p}`: Git blob `{m['sha']}`, SHA-256 `{m['sha256']}`" for p, m in records.items()))
    if existing:
        current = api.get(f"pulls/{args.pr}")
        if current["head"]["sha"] != commit or not current["draft"]:
            raise ValueError("Existing PR changed; inspect before updating description")
        pr = current if unchanged and evidence in (current.get("body") or "") else api.call("PATCH", f"pulls/{args.pr}", {"body": evidence + "\n\n---\nEarlier PR notes (historical):\n\n" + (current.get("body") or "")})
    else:
        pr = api.call("POST", "pulls", {"title": args.title, "head": args.branch, "base": "main",
                      "draft": True, "body": evidence})
    if pr["head"]["sha"] != commit or not pr["draft"]:
        raise ValueError("PR head or draft state mismatch; inspect branch and PR")
    return {"pr": pr["html_url"], "base": main, "commit": commit, "verified": records}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", default="wvsever/IceCrisis")
    p.add_argument("--role", required=True)
    p.add_argument("--branch", required=True)
    p.add_argument("--expected-main", required=True)
    p.add_argument("--pr", type=int)
    p.add_argument("--expected-head")
    p.add_argument("--title", required=True)
    p.add_argument("--issue", type=int, default=16)
    p.add_argument("--notes", default="Visual QA outstanding.")
    p.add_argument("--file", action="append", required=True, metavar="DEST=SOURCE")
    p.add_argument("--dry-run", action="store_true", help="Hash local bytes without network or credentials")
    a = p.parse_args()
    try:
        files = scoped_files(a.role, a.file)
        if bool(a.pr) != bool(a.expected_head):
            raise ValueError("--pr and --expected-head must be supplied together")
        result = {k: digest(v) for k, v in files.items()} if a.dry_run else publish(API(a.repo, token()), a, files)
        print(json.dumps(result, indent=2))
        return 0
    except (OSError, ValueError, KeyError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
