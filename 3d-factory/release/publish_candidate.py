#!/usr/bin/env python3
"""Immutable, single-revision candidate publisher. Never modifies refs or opens PRs."""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from factory_paths import FACTORY as HERE, FACTORY_PATH, ROOT

sys.path.insert(0, str(ROOT / "tools"))
from publish_artwork import API, token, optional_ref, verify_blob, verify_commit
from transfer_binary import metadata, payload

PREFIX = "games/arctic-leap/candidates/"
MANIFEST = FACTORY_PATH + "/manifest.json"
MAX_FILE = 50 * 1024 * 1024
MAX_TOTAL = 250 * 1024 * 1024
MAX_REVISIONS = 32
MAX_FILES = 11
SUPPORTED_KINDS = {"model", "material", "effect", "audio", "ui"}
HEX = re.compile(r"[0-9a-f]{64}")
SHA = re.compile(r"[0-9a-f]{40}")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    m = metadata(data)
    return {"sha": m["git_blob_sha"], "sha256": m["sha256"], "bytes": m["bytes"]}


def lookup(api, tree, path):
    parts = path.split("/")
    for i, part in enumerate(parts):
        listing = api.get("git/trees/" + tree)
        require(not listing.get("truncated"), "Truncated tree")
        hits = [e for e in listing["tree"] if e["path"] == part]
        if not hits:
            return None
        require(len(hits) == 1, "Ambiguous tree entry")
        item = hits[0]
        if i < len(parts) - 1:
            require(item["type"] == "tree" and item["mode"] == "040000", "Non-directory ancestor")
        tree = item["sha"]
    return item


def read_remote(api, item, limit=MAX_FILE):
    require(item and item["type"] == "blob" and item["mode"] == "100644", "Missing or nonregular blob")
    require(0 < item["size"] <= limit, "Remote blob size limit")
    response = api.get("git/blobs/" + item["sha"])
    require(response["encoding"] == "base64" and response["sha"] == item["sha"], "Blob identity mismatch")
    data = base64.b64decode("".join(response["content"].split()), validate=True)
    require(len(data) == item["size"] == response["size"] and digest(data)["sha"] == item["sha"], "Remote blob checksum mismatch")
    return data


def load_local(directory):
    require(directory.is_dir() and not directory.is_symlink(), "Invalid candidate directory")
    files = {}
    total = 0
    for p in directory.iterdir():
        require(len(files) < MAX_FILES and NAME.fullmatch(p.name) and not p.is_symlink() and p.is_file(), "Unexpected candidate entry")
        require(0 < p.stat().st_size <= MAX_FILE, "Candidate size limit")
        with p.open("rb") as f:
            data = f.read(MAX_FILE + 1)
        require(0 < len(data) <= MAX_FILE, "Candidate size limit")
        total += len(data)
        require(total <= MAX_TOTAL, "Candidate aggregate size limit")
        files[p.name] = data
    return files


def describe(files, specs):
    require("candidate.json" in files and len(files["candidate.json"]) <= 65536, "Missing or oversized descriptor")
    # Match the authority's strict parsing rules before handing bytes to Node.
    # Local import avoids a module initialization cycle.
    from verify_acceptance import strict_json
    m = strict_json(files["candidate.json"])
    require(isinstance(m, dict), "Invalid descriptor")
    asset = m.get("id")
    rev = m.get("revision")
    require(isinstance(asset, str) and asset in specs and specs[asset]["kind"] in SUPPORTED_KINDS, "Unsupported asset ID")
    require(isinstance(rev, str) and HEX.fullmatch(rev), "Invalid revision")
    spec = specs[asset]
    expected = {"candidate.json"}
    folded = {"candidate.json"}
    if spec["kind"] == "model":
        descriptors = [(m["runtime"], ".glb"), (m["source"], ".blend")]
    else:
        require(m.get("kind") == spec["kind"] and isinstance(m.get("files"), list), "Wrong category descriptor")
        require([f["role"] for f in m["files"]] == spec["roles"], "Missing or unordered category roles")
        suffix = ".wav" if spec["kind"] == "audio" else ".png"
        descriptors = [(f[k], suffix) for f in m["files"] for k in ("runtime", "source")]
    require(len(descriptors) + 1 <= MAX_FILES, "Candidate file-count limit")
    for f, suffix in descriptors:
        name = f["path"]
        require(isinstance(name, str) and NAME.fullmatch(name) and name.endswith(suffix) and name.lower() not in folded, "Invalid file name")
        expected.add(name)
        folded.add(name.lower())
        require(name in files and 0 < len(files[name]) <= MAX_FILE and digest(files[name])["sha256"] == f["sha256"], "File checksum mismatch")
    require(set(files) == expected, "Incomplete or unexpected candidate files")
    deps = m["dependencies"]
    require(isinstance(deps, list) and len(deps) <= MAX_REVISIONS, "Invalid dependencies")
    last = ""
    for d in deps:
        require(isinstance(d, dict) and set(d) == {"id", "revision"}, "Invalid dependency")
        require(isinstance(d["id"], str) and d["id"] in specs and d["id"] != asset and d["id"] > last, "Invalid dependency ID/order")
        require(isinstance(d["revision"], str) and HEX.fullmatch(d["revision"]), "Invalid dependency revision")
        last = d["id"]
    return m, spec, PREFIX + spec["category"] + "/" + asset + "/" + rev


def validate_snapshot(files, m, spec):
    # The canonical validator runs on the exact byte snapshot, not mutable input paths.
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp) / m["revision"]
        directory.mkdir()
        for name, data in files.items():
            (directory / name).write_bytes(data)
        env = {k: v for k, v in os.environ.items() if k in {"PATH", "SYSTEMROOT", "LANG", "LC_ALL"}}
        subprocess.run(["node", "--max-old-space-size=768", "-e",
            "require('./validate.cjs').validateCandidate(process.argv[1],JSON.parse(process.argv[2])).catch(e=>{console.error(e.message);process.exitCode=1;})",
            str(directory), json.dumps(spec)], cwd=HERE, env=env, check=True, timeout=120,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def check_dependencies(api, tree, files, specs, validate=validate_snapshot):
    seen, active = set(), set()
    chosen = {}
    total = 0

    def visit(snapshot, expected=None):
        nonlocal total
        m, spec, path = describe(snapshot, specs)
        key = (m["id"], m["revision"])
        require(expected is None or expected == key, "Dependency descriptor identity mismatch")
        require(key not in active, "Dependency cycle")
        require(chosen.setdefault(key[0], key[1]) == key[1], "Conflicting dependency revisions: " + key[0])
        if key in seen:
            return
        require(len(seen) + len(active) < MAX_REVISIONS, "Dependency count limit")
        total += sum(map(len, snapshot.values()))
        require(total <= MAX_TOTAL, "Dependency aggregate byte limit")
        active.add(key)
        validate(snapshot, m, spec)
        for d in m["dependencies"]:
            k = (d["id"], d["revision"])
            require(k not in active, "Dependency cycle")
            require(chosen.setdefault(k[0], k[1]) == k[1], "Conflicting dependency revisions: " + k[0])
            if k in seen:
                continue
            dep = PREFIX + specs[k[0]]["category"] + "/" + k[0] + "/" + k[1]
            entry = lookup(api, tree, dep)
            require(entry and entry["type"] == "tree", "Dependency absent from pinned main: " + dep)
            listing = api.get("git/trees/" + entry["sha"])
            require(not listing.get("truncated") and 1 < len(listing["tree"]) <= MAX_FILES, "Incomplete dependency tree")
            dep_files = {}
            for e in listing["tree"]:
                require(NAME.fullmatch(e["path"]) and e["path"] not in dep_files, "Invalid dependency path")
                require(total + sum(map(len, dep_files.values())) + e.get("size", MAX_TOTAL + 1) <= MAX_TOTAL, "Dependency aggregate byte limit")
                dep_files[e["path"]] = read_remote(api, e, 65536 if e["path"] == "candidate.json" else MAX_FILE)
            visit(dep_files, k)
        active.remove(key)
        seen.add(key)
        return path

    return visit(files)


def exact_directory(api, tree, path, files):
    entry = lookup(api, tree, path)
    require(entry and entry["type"] == "tree", "Missing committed directory")
    listing = api.get("git/trees/" + entry["sha"])
    require(not listing.get("truncated") and sorted(e["path"] for e in listing["tree"]) == sorted(files), "Incomplete or extra committed files")
    scoped = {path + "/" + name: data for name, data in files.items()}
    for name, data in files.items():
        e = next(e for e in listing["tree"] if e["path"] == name)
        require(e["mode"] == "100644" and e["sha"] == digest(data)["sha"] and e["size"] == len(data), "Committed metadata mismatch")
    return scoped


def publish(api, expected_main, files, manifest_bytes, validate=validate_snapshot):
    require(not isinstance(api, API), "AUTHORITY_UNAVAILABLE: direct production Git publication disabled")
    return _project_candidate(api, expected_main, files, manifest_bytes, validate=validate)


def _project_candidate(api, expected_main, files, manifest_bytes, validate=validate_snapshot, *, require_current=True, select_commit=None):
    """Trusted projection implementation; private name is not an authorization boundary."""
    require(SHA.fullmatch(expected_main), "Invalid pinned main")
    main = expected_main
    if require_current:
        require(api.get("git/ref/heads/main")["object"]["sha"] == main, "main changed; reconcile first")
    base_tree = api.get("git/commits/" + main)["tree"]["sha"]
    require(read_remote(api, lookup(api, base_tree, MANIFEST)) == manifest_bytes, "Manifest differs from pinned main")
    specs = {s["id"]: s for s in json.loads(manifest_bytes)["assets"]}
    m, spec, path = describe(files, specs)
    branch = "arctic-leap/candidate/" + m["id"] + "/" + m["revision"]
    check_dependencies(api, base_tree, files, specs, validate)
    prior = lookup(api, base_tree, path)
    if prior:
        scoped = exact_directory(api, base_tree, path, files)
        records = {p: digest(data) for p, data in scoped.items()}
        verify_commit(api, main, base_tree, records, scoped)
        return {"status": "already-on-main", "base": main, "commit": main, "revision": m["revision"], "verified": records}
    scoped = {path + "/" + name: data for name, data in files.items()}
    records = {p: digest(data) for p, data in scoped.items()}
    entries = []
    for p, data in sorted(scoped.items()):
        sha = records[p]["sha"]
        try:
            verify_blob(api, sha, data)
        except ValueError as exc:
            if not str(exc).endswith("HTTP 404"):
                raise
            require(api.call("POST", "git/blobs", payload(data))["sha"] == sha, "Upload Git blob SHA mismatch")
            verify_blob(api, sha, data)
        entries.append({"path": p, "mode": "100644", "type": "blob", "sha": sha})
    new_tree = api.call("POST", "git/trees", {"base_tree": base_tree, "tree": entries})["sha"]
    require(new_tree != base_tree, "Empty publication")
    existing = optional_ref(api, branch)
    def create_commit():
        return api.call("POST", "git/commits", {"message": "Submit Arctic Leap candidate " + m["id"] + " " + m["revision"], "tree": new_tree, "parents": [main]})["sha"]
    if select_commit is not None:
        commit = select_commit(branch, new_tree, main, existing, create_commit)
        require(existing is None or existing == commit, "PROJECTION_REF_CHANGED")
    else:
        commit = create_commit() if existing is None else existing
    def verify_candidate(commit):
        obj = api.get("git/commits/" + commit)
        require(obj["tree"]["sha"] == new_tree and [p["sha"] for p in obj["parents"]] == [main], "Conflicting or stale immutable branch; manual reconciliation required")
        exact_directory(api, new_tree, path, files)
        verify_commit(api, commit, new_tree, records, scoped)
    verify_candidate(commit)
    if require_current:
        require(api.get("git/ref/heads/main")["object"]["sha"] == main, "main changed before publication")
    if existing is None:
        try:
            api.call("POST", "git/refs", {"ref": "refs/heads/" + branch, "sha": commit})
        except ValueError:
            # Lost response or concurrent identical submission. Never PATCH a ref.
            observed = optional_ref(api, branch)
            if observed is None:
                raise
            require(select_commit is None or observed == commit, "PROJECTION_REF_CHANGED")
            verify_candidate(observed)
            commit = observed
    require(optional_ref(api, branch) == commit, "Branch changed during publication")
    verify_candidate(commit)
    require(optional_ref(api, branch) == commit, "Branch changed during readback")
    if require_current:
        require(api.get("git/ref/heads/main")["object"]["sha"] == main, "main advanced after publication; reconcile before PR")
    return {"status": "candidate-bytes-verified", "base": main, "branch": branch, "commit": commit,
            "tree": new_tree, "revision": m["revision"], "verified": records,
            "structuralAcceptance": False, "artisticAcceptance": False, "runtimeAcceptance": False,
            "nextAction": "Reconcile existing PR or open scoped draft PR through GitHub connector"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--expected-main", required=True)
    parser.add_argument("--publish", action="store_true", help="Explicitly authorize creation of immutable candidate branch")
    args = parser.parse_args()
    files = load_local(args.directory)
    manifest_bytes = (HERE / "manifest.json").read_bytes()
    if not args.publish:
        m, spec, path = describe(files, {s["id"]: s for s in json.loads(manifest_bytes)["assets"]})
        validate_snapshot(files, m, spec)
        print(json.dumps({"status": "local-preflight-only", "path": path, "verified": {k: digest(v) for k,v in files.items()}}, indent=2))
        return
    raise ValueError("AUTHORITY_UNAVAILABLE: production publication is disabled until a protected authority is deployed")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as exc:
        print("Publication refused: " + str(exc), file=sys.stderr)
        sys.exit(1)
