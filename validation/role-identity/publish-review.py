#!/usr/bin/env python3
"""PR 17 only: upload exact generated review evidence, never candidate artwork."""
import base64
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import transfer_binary as transfer

REPO = "wvsever/IceCrisis"
BRANCH = "art/role-identity-reconciliation-16"
PREFIX = "validation/role-identity/generated/"
REF = "/git/refs/heads/" + BRANCH
EXPECTED = {
    "lead-a": "973a5f6e2cbdb0b6b6ef0a8ede9006e27a989925",
    "lead-b": "56732a2c2733d435b5631404464f4a9084385823",
    "project-manager-a": "c3987a0ecba52c6ea90f22dc54ddd992efa6e2c0",
    "project-manager-b": "bae184e0645a2ac8e6412ea5a13fed865b676199",
}

def api(path, method="GET", body=None):
    req = Request("https://api.github.com/repos/" + REPO + path,
                  data=json.dumps(body).encode() if body is not None else None,
                  method=method, headers={"Authorization": "Bearer " + os.environ["GH_TOKEN"],
                  "Accept": "application/vnd.github+json", "Content-Type": "application/json",
                  "X-GitHub-Api-Version": "2022-11-28"})
    with urlopen(req, timeout=90) as response:
        return json.load(response)

def read_blob(sha):
    obj = api("/git/blobs/" + sha)
    if obj["sha"] != sha or obj["encoding"] != "base64":
        raise RuntimeError("Blob identity or encoding mismatch")
    data = base64.b64decode(obj["content"])
    if transfer.git_blob_sha(data) != sha:
        raise RuntimeError("Blob hash mismatch")
    return data

def main():
    if os.environ.get("GITHUB_REPOSITORY") != REPO or os.environ.get("GITHUB_REF") != "refs/heads/" + BRANCH:
        raise RuntimeError("Wrong repository or branch")
    head = os.environ["GITHUB_SHA"]
    pr = api("/pulls/17")
    if pr["state"] != "open" or not pr["draft"] or pr["head"]["sha"] != head or pr["head"]["ref"] != BRANCH:
        raise RuntimeError("PR 17 head/draft mismatch")
    if api(REF)["object"]["sha"] != head:
        raise RuntimeError("Branch moved")
    main_sha = api("/git/refs/heads/main")["object"]["sha"]
    comparison = api("/compare/" + main_sha + "..." + head)
    if comparison["behind_by"] != 0:
        raise RuntimeError("Reconcile latest main before publication")
    tree = api("/git/commits/" + head)["tree"]["sha"]
    entries = api("/git/trees/" + tree + "?recursive=1")
    if entries.get("truncated"):
        raise RuntimeError("Truncated input tree")
    mapping = {e["path"]: e["sha"] for e in entries["tree"] if e["type"] == "blob"}
    for stem, sha in EXPECTED.items():
        rel = "candidates/characters/" + stem + ".png"
        local = (ROOT / rel).read_bytes()
        if mapping.get(rel) != sha or transfer.git_blob_sha(local) != sha or read_blob(sha) != local:
            raise RuntimeError("Candidate readback mismatch: " + rel)
    out = Path(sys.argv[1]).resolve()
    report = json.loads((out / "review.json").read_text())
    for stem, sha in EXPECTED.items():
        rec = report["records"]["characters/" + stem + ".png"]
        if rec["git_blob"] != sha or rec["canonical_errors"]:
            raise RuntimeError("Exact candidate validation failed: " + stem)
    files = sorted(p for p in out.iterdir() if p.is_file() and p.suffix in (".png", ".gif", ".json", ".log"))
    required = {f"{role}-{scale}-{kind}.gif" for role in ("lead", "project-manager") for scale in ("desktop", "mobile") for kind in ("complete", "walk", "swim", "water-transition")}
    required |= {f"cross-role-{scale}-{bg}.png" for scale in ("desktop", "mobile") for bg in ("light", "dark", "water")}
    required |= {"review.json", "canonical-structural.json", "canonical-structural.log"}
    if not required.issubset({p.name for p in files}):
        raise RuntimeError("Missing review outputs")
    objects = {}
    changes = []
    for path in files:
        data = path.read_bytes()
        if not data:
            raise RuntimeError("Empty output")
        verified = transfer.upload_blob(data, REPO, os.environ["GH_TOKEN"])
        sha = verified["returned_sha"]
        if read_blob(sha) != data:
            raise RuntimeError("Uploaded bytes differ: " + path.name)
        rel = PREFIX + path.name
        objects[rel] = verified
        changes.append({"path": rel, "mode": "100644", "type": "blob", "sha": sha})
    receipt = (json.dumps({"source_head":head,"source_main":main_sha,"objects":objects},indent=2)+"\n").encode()
    receipt_sha = transfer.upload_blob(receipt, REPO, os.environ["GH_TOKEN"])["returned_sha"]
    if read_blob(receipt_sha) != receipt:
        raise RuntimeError("Receipt mismatch")
    changes.append({"path":PREFIX+"binary-receipt.json","mode":"100644","type":"blob","sha":receipt_sha})
    new_tree = api("/git/trees", "POST", {"base_tree":tree,"tree":changes})["sha"]
    commit = api("/git/commits", "POST", {"message":"Publish exact-hash PR 17 review evidence (Refs #16)","tree":new_tree,"parents":[head]})["sha"]
    committed = api("/git/trees/" + new_tree + "?recursive=1")
    if committed.get("truncated"):
        raise RuntimeError("Truncated output tree")
    actual = {e["path"]:e["sha"] for e in committed["tree"] if e["type"]=="blob"}
    intended = dict(mapping)
    intended.update({e["path"]:e["sha"] for e in changes})
    if actual != intended:
        raise RuntimeError("Unexpected tree difference")
    if api(REF)["object"]["sha"] != head or api("/git/refs/heads/main")["object"]["sha"] != main_sha:
        raise RuntimeError("Main or PR head moved")
    api(REF,"PATCH",{"sha":commit,"force":False})
    # A successful PATCH may briefly be followed by a stale GET. Do not retry
    # the mutation or force-push; only re-read the ref, with a bounded delay.
    for attempt in range(6):
        observed = api(REF)["object"]["sha"]
        if observed == commit:
            break
        if observed != head:
            raise RuntimeError("Branch moved to another commit after publication")
        time.sleep(2 ** attempt)
    else:
        raise RuntimeError("Published ref not visible after bounded readback")
    if api("/git/commits/" + commit)["tree"]["sha"] != new_tree:
        raise RuntimeError("Committed tree differs from verified tree")
    for rel, rec in objects.items():
        data = read_blob(actual[rel])
        if hashlib.sha256(data).hexdigest() != rec["sha256"]:
            raise RuntimeError("Committed-byte readback mismatch: " + rel)
    print("Verified publication commit", commit)

if __name__ == "__main__":
    main()
