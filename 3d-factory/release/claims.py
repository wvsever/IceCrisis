#!/usr/bin/env python3
"""Exclusive cooperative production leases using append-only GitHub refs.

No promotion, candidate publication or credential extraction. Repository rules
must restrict direct writes/deletions/force pushes to the lease namespace.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
from email.utils import parsedate_to_datetime
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from factory_paths import FACTORY as HERE, FACTORY_PATH, ROOT
from publish_candidate import API, token, optional_ref, lookup, read_remote, MANIFEST, PREFIX
from transfer_binary import git_blob_sha
from verify_acceptance import strict_json, canonical, load_policy, numeric_id, need

REPO = "wvsever/IceCrisis"
REF_PREFIX = "arctic-leap/claims/"
HEX = re.compile(r"[0-9a-f]{64}")
SHA = re.compile(r"[0-9a-f]{40}")
REQUEST = re.compile(r"[0-9a-f]{32}")
MIN_TTL, MAX_TTL = 60, 86400
STATE_FIELDS = {"version", "asset", "action", "actorId", "capabilitySHA256",
                "requestId", "issuedAt", "expiresAt", "previous"}

def cap(secret):
    need(type(secret) is bytes and len(secret) == 32, "Invalid lease capability")
    return hashlib.sha256(secret).hexdigest()

def active(state, now):
    return state is not None and state["action"] != "release" and now < state["expiresAt"]

def verify_state(state, asset, commit):
    need(isinstance(state, dict) and set(state) == STATE_FIELDS, "Malformed lease record")
    need(type(state["version"]) is int and state["version"] == 1 and state["asset"] == asset,
         "Wrong lease identity")
    need(state["action"] in ("claim", "renew", "release") and numeric_id(state["actorId"]),
         "Invalid lease actor/action")
    need(isinstance(state["capabilitySHA256"], str) and HEX.fullmatch(state["capabilitySHA256"])
         and isinstance(state["requestId"], str) and REQUEST.fullmatch(state["requestId"]),
         "Invalid lease capability/request")
    issued, expiry = state["issuedAt"], state["expiresAt"]
    need(type(issued) is int and type(expiry) is int and issued > 0, "Invalid lease time")
    need(expiry == issued if state["action"] == "release" else MIN_TTL <= expiry-issued <= MAX_TTL,
         "Invalid lease duration")
    previous = state["previous"]
    need(previous is None or isinstance(previous, str) and SHA.fullmatch(previous), "Invalid previous fence")
    need([p["sha"] for p in commit["parents"]] == ([] if previous is None else [previous]),
         "Lease parent mismatch")
    need(previous is not None or state["action"] == "claim", "Invalid genesis action")
    return state

class GithubLeaseAPI(API):
    def trusted_identity(self):
        # /user requires an authenticated user credential, not an asserted login.
        # Installation tokens without a user identity fail closed.
        req = Request("https://api.github.com/user",
                      headers={"Authorization": "Bearer " + self.credential,
                               "Accept": "application/vnd.github+json",
                               "X-GitHub-Api-Version": "2022-11-28",
                               "Cache-Control": "no-cache"})
        with urlopen(req, timeout=30) as response:
            user = json.load(response)
            now = int(parsedate_to_datetime(response.headers["Date"]).timestamp())
        need(numeric_id(user.get("id")) and user.get("type") == "User" and now > 0,
             "Authenticated GitHub user and server time required")
        return user["id"], now

class LeaseStore:
    def __init__(self, api, specs, producers):
        self.api = api
        self.specs = specs
        self.producers = set(producers)

    def identity(self):
        actor, now = self.api.trusted_identity()
        need(actor in self.producers and numeric_id(actor), "Unauthorized production actor")
        need(type(now) is int and now > 0, "Invalid trusted time")
        return actor, now

    def branch(self, asset):
        need(asset in self.specs, "Unknown canonical asset ID")
        return REF_PREFIX + asset

    def read(self, asset):
        head = optional_ref(self.api, self.branch(asset))
        if head is None:
            return None, None
        need(isinstance(head, str) and SHA.fullmatch(head), "Invalid lease head")
        commit = self.api.get("git/commits/" + head)
        need(commit["sha"] == head, "Lease commit identity mismatch")
        tree = self.api.get("git/trees/" + commit["tree"]["sha"])
        entries = tree["tree"]
        need(not tree.get("truncated") and len(entries) == 1 and entries[0]["path"] == "claim.json",
             "Invalid lease tree")
        raw = read_remote(self.api, entries[0], 4096)
        state = verify_state(strict_json(raw), asset, commit)
        need(canonical(state) == raw, "Noncanonical lease record")
        return head, state

    def receipt(self, asset, head, state, now):
        status = "available" if state is None else (
            "active" if active(state, now) else "released" if state["action"] == "release" else "expired")
        return {"asset": asset, "fence": head, "status": status, "claim": state, "observedAt": now}

    def discover(self):
        _, now = self.identity()
        return [self.receipt(asset, *self.read(asset), now) for asset in sorted(self.specs)]

    def assert_fence(self, asset, expected_head, secret):
        actor, now = self.identity()
        head, state = self.read(asset)
        need(head == expected_head and active(state, now), "Stale or expired lease fence")
        need(state["actorId"] == actor and secrets.compare_digest(state["capabilitySHA256"], cap(secret)),
             "Lease capability or actor mismatch")
        return self.receipt(asset, head, state, now)

    def change(self, asset, action, secret, request_id, ttl=3600, expected_head=None):
        need(action in ("claim", "renew", "release") and isinstance(request_id, str)
             and REQUEST.fullmatch(request_id), "Invalid action/request ID")
        need(type(ttl) is int and MIN_TTL <= ttl <= MAX_TTL, "TTL outside allowed range")
        branch = self.branch(asset)
        actor, now = self.identity()
        capability = cap(secret)
        head, old = self.read(asset)
        # Exact latest request recovery; do not pretend a superseded request still owns the asset.
        if old is not None and old["requestId"] == request_id:
            need(old["action"] == action and old["actorId"] == actor and
                 secrets.compare_digest(old["capabilitySHA256"], capability)
                 and (action == "claim" or old["previous"] == expected_head),
                 "Request ID replay with different operation")
            need(action == "release" or active(old, now), "Recovered lease has expired")
            return self.receipt(asset, head, old, now)
        if action == "claim":
            need(not active(old, now), "Asset already has an active lease")
            need(old is None or old["capabilitySHA256"] != capability, "New lease requires a fresh capability")
        else:
            need(head == expected_head and active(old, now), "Stale or expired lease fence")
            need(old["actorId"] == actor and secrets.compare_digest(old["capabilitySHA256"], capability),
                 "Lease capability or actor mismatch")
        need(old is None or now >= old["issuedAt"], "Trusted time moved backwards")
        expiry = now if action == "release" else now + ttl
        if action == "renew":
            expiry = max(expiry, old["expiresAt"])
        state = {"version": 1, "asset": asset, "action": action, "actorId": actor,
                 "capabilitySHA256": capability, "requestId": request_id, "issuedAt": now,
                 "expiresAt": expiry, "previous": head}
        raw = canonical(state)
        sha = self.api.call("POST", "git/blobs", {"content": raw.decode("ascii"), "encoding": "utf-8"})["sha"]
        need(sha == git_blob_sha(raw), "Lease blob identity mismatch")
        tree = self.api.call("POST", "git/trees", {"tree": [
            {"path": "claim.json", "mode": "100644", "type": "blob", "sha": sha}]})["sha"]
        new = self.api.call("POST", "git/commits", {"message": "Arctic Leap lease " + action + " " + asset,
                                                   "tree": tree, "parents": [head] if head else []})["sha"]
        # Competing writers create sibling commits. GitHub non-force updates reject
        # siblings; initial ref creation fails if the name already exists.
        try:
            if head is None:
                self.api.call("POST", "git/refs", {"ref": "refs/heads/" + branch, "sha": new})
            else:
                self.api.call("PATCH", "git/refs/heads/" + branch, {"sha": new, "force": False})
        except ValueError:
            observed, record = self.read(asset)
            need(observed == new and record == state, "Lease contention or interrupted write; reconcile current fence")
        observed, record = self.read(asset)
        need(observed == new and record == state, "Lease changed before readback; reconcile current fence")
        _, fresh = self.identity()
        need(action == "release" or active(record, fresh), "Lease expired before readback")
        return self.receipt(asset, observed, record, fresh)

def capability_file(path, create):
    # A caller retains this 32-byte secret across retries. The ledger contains
    # only a SHA-256 digest; it never exposes or writes the capability itself.
    if create:
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "wb") as stream:
                stream.write(secrets.token_bytes(32))
                stream.flush()
                os.fsync(stream.fileno())
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as stream:
        mode = os.fstat(stream.fileno()).st_mode
        need(stat.S_ISREG(mode) and mode & 0o077 == 0, "Capability file must be private and regular")
        data = stream.read(33)
    cap(data)
    return data

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trusted-policy", required=True, type=Path)
    parser.add_argument("action", choices=["discover", "claim", "renew", "release", "check"])
    parser.add_argument("--asset")
    parser.add_argument("--request-id")
    parser.add_argument("--expected-fence")
    parser.add_argument("--secret-file", type=Path)
    parser.add_argument("--ttl", type=int, default=3600)
    args = parser.parse_args()
    need(args.action in ("discover", "check"), "AUTHORITY_UNAVAILABLE: cooperative lease mutations disabled")
    need(0 < args.trusted_policy.stat().st_size <= 65536, "Policy size limit")
    policy = load_policy(args.trusted_policy.read_bytes())
    api = GithubLeaseAPI(REPO, token())
    # Run only trusted, current main code. The policy and private capability
    # are external to the checkout; no untrusted candidate code is executed.
    main_sha = api.get("git/ref/heads/main")["object"]["sha"]
    need(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip() == main_sha,
         "Use latest main checkout")
    need(not subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=all", "--",
        FACTORY_PATH, "tools"], cwd=ROOT, text=True).strip(), "Modified factory checkout")
    tree = api.get("git/commits/" + main_sha)["tree"]["sha"]
    raw = read_remote(api, lookup(api, tree, MANIFEST), 65536)
    need(raw == (HERE / "manifest.json").read_bytes(), "Local inventory differs from main")
    specs = {s["id"]: s for s in strict_json(raw)["assets"]}
    store = LeaseStore(api, specs, policy["producerIds"])
    if args.action == "discover":
        rows = store.discover()
        for row in rows:
            spec = specs[row["asset"]]
            row["category"] = spec["category"]
            row["candidateOnMain"] = bool(lookup(api, tree, PREFIX + spec["category"] + "/" + spec["id"]))
            row["eligibleForNewProduction"] = row["status"] != "active" and not row["candidateOnMain"]
        result = {"version": 1, "base": main_sha, "assignments": rows,
                  "warning": "Reconcile open candidate PRs before claiming; no production promotion."}
    else:
        need(args.asset in specs and args.secret_file is not None, "Asset and private capability file required")
        # Reject untrusted actor before generating a capability.
        store.identity()
        secret = capability_file(args.secret_file, args.action == "claim")
        if args.action == "check":
            result = store.assert_fence(args.asset, args.expected_fence, secret)
        else:
            result = store.change(args.asset, args.action, secret, args.request_id, args.ttl, args.expected_fence)
    print(json.dumps(result, indent=2))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as exc:
        print("Lease operation refused: " + str(exc), file=sys.stderr)
        sys.exit(1)
