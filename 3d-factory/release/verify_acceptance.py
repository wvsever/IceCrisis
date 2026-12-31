#!/usr/bin/env python3
"""Read-only verification of authenticated GitHub approval receipts.

Policy and evidence must be supplied by a trusted reviewer/operator, not the
candidate branch. No promotion or acceptance state is written by this tool.
"""
import argparse
import base64
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from factory_paths import FACTORY_PATH, ROOT

sys.path.insert(0, str(ROOT / "tools"))
from publish_artwork import API, token, tree_entry
from transfer_binary import git_blob_sha

REPO = "wvsever/IceCrisis"
GATES = ("structural", "artistic", "runtime")
HEX = re.compile(r"[a-f0-9]{64}")
SHA = re.compile(r"[a-f0-9]{40}")
ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*")
MAX = 50 * 1024 * 1024


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("ascii")


def strict_json(data):
    def pairs(items):
        result = {}
        for k, v in items:
            need(k not in result, "Duplicate JSON property")
            result[k] = v
        return result
    return json.loads(data, object_pairs_hook=pairs, parse_constant=lambda x: (_ for _ in ()).throw(ValueError("Non-finite JSON")))


def numeric_id(x):
    return type(x) is int and x > 0


def load_policy(raw):
    p = strict_json(raw)
    need(isinstance(p, dict) and type(p.get("version")) is int and p["version"] in (1,2), "Invalid policy version")
    fields={"version","repository","producerIds","gates"}
    need(set(p)==(fields|{"revalidatorIds"} if p["version"]==2 else fields), "Invalid policy fields")
    need(p["repository"] == REPO, "Invalid policy version/repo")
    producers = p["producerIds"]
    need(isinstance(producers, list) and producers and all(map(numeric_id, producers)) and len(set(producers)) == len(producers), "Missing or invalid trusted producer IDs")
    need(isinstance(p["gates"], dict) and set(p["gates"]) == set(GATES), "Policy must define all three gates")
    all_reviewers = set()
    for gate, rule in p["gates"].items():
        need(isinstance(rule, dict) and set(rule) == {"reviewerIds", "criteriaSHA256", "requiredEvidence"}, "Invalid gate policy")
        ids = rule["reviewerIds"]
        need(isinstance(ids, list) and ids and all(map(numeric_id, ids)) and len(set(ids)) == len(ids), "Invalid authorized reviewers")
        need(not set(ids).intersection(producers), "Producer cannot be a reviewer")
        need(not all_reviewers.intersection(ids), "Reviewer accounts must be disjoint across gates")
        all_reviewers.update(ids)
        need(isinstance(rule["criteriaSHA256"], str) and HEX.fullmatch(rule["criteriaSHA256"]), "Invalid criteria digest")
        names = rule["requiredEvidence"]
        need(isinstance(names, list) and names and len(names) <= 32 and all(isinstance(n, str) and NAME.fullmatch(n) for n in names) and len(set(names)) == len(names), "Invalid required evidence")
    if p["version"]==2:
        ids=p["revalidatorIds"]
        need(isinstance(ids,list) and ids and all(map(numeric_id,ids)) and len(set(ids))==len(ids),
             "Invalid revalidator identities")
        need(not set(ids).intersection(set(producers)|all_reviewers),"Revalidators must be disjoint")
    return p


def local_hashes(directory, names):
    need(directory.is_dir() and not directory.is_symlink(), "Invalid evidence directory")
    result = {}
    total = 0
    for name in sorted(names):
        f = directory / name
        need(not f.is_symlink() and f.is_file() and 0 < f.stat().st_size <= MAX, "Missing or oversized evidence: " + name)
        with f.open("rb") as stream:
            data = stream.read(MAX + 1)
        total += len(data)
        need(0 < len(data) <= MAX and total <= 250 * 1024 * 1024, "Evidence size limit")
        result[name] = sha(data)
    return result


def blob(api, tree, path, limit=MAX):
    e = tree_entry(api, tree, path)
    need(e["mode"] == "100644" and 0 < e["size"] <= limit, "Nonregular or oversized committed file")
    response = api.get("git/blobs/" + e["sha"])
    need(response["encoding"] == "base64" and response["sha"] == e["sha"], "Invalid blob response")
    data = base64.b64decode("".join(response["content"].split()), validate=True)
    need(len(data) == response["size"] == e["size"] and git_blob_sha(data) == e["sha"], "Committed byte mismatch")
    return data


def asset_descriptors(descriptor, spec):
    if spec["kind"] == "model":
        items = [(descriptor["runtime"], ".glb"), (descriptor["source"], ".blend")]
    else:
        need(descriptor.get("kind") == spec["kind"] and isinstance(descriptor.get("files"), list), "Wrong category descriptor")
        need([f["role"] for f in descriptor["files"]] == spec["roles"], "Missing or unordered category roles")
        suffix = ".wav" if spec["kind"] == "audio" else ".png"
        items = [(f[k], suffix) for f in descriptor["files"] for k in ("runtime", "source")]
    need(2 <= len(items) <= 10, "Invalid asset file count")
    names = {"candidate.json"}
    for f, suffix in items:
        name = f["path"]
        need(isinstance(name, str) and NAME.fullmatch(name) and name.endswith(suffix) and name.lower() not in names, "Unsafe or duplicate asset filename")
        need(isinstance(f["sha256"], str) and HEX.fullmatch(f["sha256"]), "Invalid asset file hash")
        names.add(name.lower())
    return [f for f, _ in items]


def receipt_payload(pr, head, asset, revision, gate, reviewer, descriptor, files, evidence, criteria, policy_hash, *, base, inventory_hash):
    need(isinstance(base, str) and SHA.fullmatch(base), "Invalid receipt base")
    need(isinstance(inventory_hash, str) and HEX.fullmatch(inventory_hash), "Invalid receipt inventory digest")
    return {"version": 2, "repository": REPO, "pullRequest": pr, "head": head, "base": base,
            "inventorySHA256": inventory_hash, "asset": asset,
            "revision": revision, "gate": gate, "reviewerId": reviewer, "descriptorSHA256": descriptor,
            "assetFiles": files, "evidence": evidence, "criteriaSHA256": criteria,
            "policySHA256": policy_hash, "decision": "accept"}


def select_review(reviews, expected, allowed, forbidden):
    need(isinstance(reviews, list) and len(reviews) < 100, "Review listing may be incomplete")
    latest = {}
    for review in reviews:
        user = review.get("user") or {}
        uid = user.get("id")
        state = review.get("state")
        if uid not in allowed or uid in forbidden or state in ("COMMENTED", "PENDING"):
            continue
        need(numeric_id(uid) and user.get("type") == "User" and numeric_id(review.get("id")) and isinstance(review.get("submitted_at"), str), "Unverifiable review identity")
        order = (review["submitted_at"], review["id"])
        if uid not in latest or order > latest[uid][0]:
            latest[uid] = (order, review)
    need(not any(r["state"] == "CHANGES_REQUESTED" for _, r in latest.values()), "Authorized reviewer requests changes")
    accepted = []
    for uid, (_, review) in latest.items():
        if review["state"] != "APPROVED" or review.get("commit_id") != expected["head"]:
            continue
        try:
            body = strict_json(review.get("body") or "")
        except (ValueError, TypeError):
            continue
        target = dict(expected, reviewerId=uid)
        if canonical(body) == canonical(target):
            accepted.append({"reviewId": review["id"], "reviewerId": uid, "login": review["user"]["login"],
                             "submittedAt": review["submitted_at"], "receiptSHA256": sha(canonical(target))})
    need(accepted, "No current authenticated independent approval matches exact receipt")
    return sorted(accepted, key=lambda x: x["reviewId"])


def verify(api, pr, head, asset, revision, gate, policy_raw, evidence_dir, authority=None):
    need(numeric_id(pr) and SHA.fullmatch(head) and ID.fullmatch(asset) and HEX.fullmatch(revision) and gate in GATES, "Invalid receipt identity")
    policy = load_policy(policy_raw)
    rule = policy["gates"][gate]
    info = api.get("pulls/" + str(pr))
    def check_pr(info):
        need(info["state"] == "open" and info["head"]["sha"] == head and info["head"]["repo"]["full_name"].lower() == REPO.lower()
             and info["base"]["ref"] == "main" and info["base"]["repo"]["full_name"].lower() == REPO.lower(), "PR identity, scope or head changed")
        need(numeric_id(info["user"]["id"]), "Missing PR author identity")
        need(info["user"]["id"] in policy["producerIds"], "PR author is not an authorized producer")
    check_pr(info)
    need(authority is not None, "AUTHORITY_UNAVAILABLE: operator-trusted publication authority required")
    forbidden = set(policy["producerIds"]) | {info["user"]["id"]}
    need(not forbidden.intersection(rule["reviewerIds"]), "Gate reviewer overlaps producer or PR author")
    commit = api.get("git/commits/" + head)
    need(commit["sha"] == head, "Commit identity mismatch")
    tree = commit["tree"]["sha"]
    # Use the manifest from the PR's base, never a candidate-controlled policy.
    base = info["base"]["sha"]
    from successor_revalidation import current_main, verify_for_acceptance
    need(current_main(api) == base, "STALE_BASE: PR base is not current main")
    need(frozenset(policy["producerIds"]) == authority.producers, "Trusted policy producer set differs from authority")
    base_commit = api.get("git/commits/" + base)
    need(base_commit["sha"] == base, "Base commit identity mismatch")
    base_tree = base_commit["tree"]["sha"]
    inventory_raw = blob(api, base_tree, FACTORY_PATH + "/manifest.json", 65536)
    inventory = strict_json(inventory_raw)
    specs = [s for s in inventory["assets"] if s["id"] == asset and s["kind"] in {"model", "material", "effect", "audio", "ui"}]
    need(len(specs) == 1 and ID.fullmatch(specs[0]["category"]), "Unsupported asset contract")
    prefix = "games/arctic-leap/candidates/" + specs[0]["category"] + "/" + asset + "/" + revision + "/"
    raw = blob(api, tree, prefix + "candidate.json", 65536)
    descriptor = strict_json(raw)
    need(descriptor["id"] == asset and descriptor["revision"] == revision, "Descriptor identity mismatch")
    files = {}
    for f in asset_descriptors(descriptor, specs[0]):
        name = f["path"]
        data = blob(api, tree, prefix + name)
        need(sha(data) == f["sha256"], "Asset checksum mismatch")
        files[name] = sha(data)
    expected_paths = {prefix + "candidate.json"} | {prefix + name for name in files}
    changes = api.get("pulls/" + str(pr) + "/files?per_page=100")
    need(isinstance(changes, list) and len(changes) < 100 and {f["filename"] for f in changes} == expected_paths
         and all(f["status"] == "added" for f in changes), "PR is not a single complete new candidate revision")
    publication = verify_for_acceptance(authority,api,pr,asset,revision,base,head,info["user"]["id"],policy_raw)
    evidence = local_hashes(evidence_dir, rule["requiredEvidence"])
    expected = receipt_payload(pr, head, asset, revision, gate, None, sha(raw), files, evidence,
                               rule["criteriaSHA256"], sha(policy_raw), base=base, inventory_hash=sha(inventory_raw))
    reviews_path = "pulls/" + str(pr) + "/reviews?per_page=100"
    reviews = api.get(reviews_path)
    review_snapshot = canonical(reviews)
    accepted = select_review(reviews, expected, set(rule["reviewerIds"]), forbidden)
    # The second authoritative verification may perform expensive remote reads.
    # Check the gate review and evidence again AFTER it; an earlier observation
    # cannot authorize a receipt after a dismissal or changed evidence.
    need(verify_for_acceptance(authority,api,pr,asset,revision,base,head,info["user"]["id"],policy_raw) == publication,
         "Authoritative publication changed during verification")
    need(local_hashes(evidence_dir, rule["requiredEvidence"]) == evidence,
         "Evidence changed during verification")
    need(canonical(api.get(reviews_path)) == review_snapshot, "Reviews changed during verification")
    current = api.get("pulls/" + str(pr))
    check_pr(current)
    need(current["base"]["sha"] == base and current["user"]["id"] == info["user"]["id"], "PR base or author changed")
    need(current_main(api) == base, "STALE_BASE: PR base is not current main")
    return {"status": "authenticated-review-receipt-verified", "binding": expected, "reviews": accepted,
            "publicationAuthority": publication,
            "promotionAuthorized": False, "otherGatesVerified": False,
            "limitations": "Receipt verifies GitHub review identity and evidence binding, not evidence truth or runtime performance."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pr", type=int, required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--asset", required=True)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--gate", choices=GATES, required=True)
    parser.add_argument("--trusted-policy", type=Path, required=True)
    parser.add_argument("--evidence", type=Path, required=True)
    parser.add_argument("--authority-db", type=Path, required=True,
                        help="Operator-trusted local authority database; never from candidate checkout")
    args = parser.parse_args()
    need(0 < args.trusted_policy.stat().st_size <= 65536, "Policy size limit")
    policy = args.trusted_policy.read_bytes()
    from authority import Authority
    api = API(REPO, token())
    info = api.get("pulls/" + str(args.pr))
    base_tree = api.get("git/commits/" + info["base"]["sha"])["tree"]["sha"]
    manifest = blob(api, base_tree, FACTORY_PATH + "/manifest.json", 65536)
    authority = Authority(args.authority_db, manifest, load_policy(policy)["producerIds"], api)
    result = verify(api, args.pr, args.head, args.asset, args.revision, args.gate, policy, args.evidence, authority)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print("Receipt refused: " + str(exc), file=sys.stderr)
        sys.exit(1)
