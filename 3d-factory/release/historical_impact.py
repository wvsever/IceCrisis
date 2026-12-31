"""Read-only post-merge impact analysis for independently anchored gate archives.

Never grants current acceptance or promotion, and never writes an authority
ledger. GitHub observations are not an atomic transaction.
"""
from functools import lru_cache

from acceptance_evidence import POLICY_LIMIT, verify_archive
from publish_candidate import (MANIFEST, PREFIX, MAX_FILES, MAX_FILE, MAX_TOTAL,
                               NAME, check_dependencies, describe, lookup, read_remote)
from successor_revalidation import MAX_ANCESTRY, ancestry, current_main, tree_at
from verify_acceptance import (HEX, REPO, SHA, canonical, load_policy, need,
                               select_review, sha, strict_json)


def directory_files(api, tree, path):
    entry = lookup(api, tree, path)
    need(entry and entry["type"] == "tree" and entry["mode"] == "040000",
         "Missing historical candidate directory")
    listing = api.get("git/trees/" + entry["sha"])
    need(not listing.get("truncated") and 1 < len(listing["tree"]) <= MAX_FILES,
         "Incomplete historical candidate directory")
    files = {}
    total = 0
    for item in listing["tree"]:
        name = item["path"]
        need(NAME.fullmatch(name) and name not in files, "Invalid historical candidate path")
        total += item.get("size", MAX_TOTAL + 1)
        need(total <= MAX_TOTAL, "Historical candidate byte limit")
        files[name] = read_remote(api, item, 65536 if name == "candidate.json" else MAX_FILE)
    return files


def revision_path(specs, asset, revision):
    return PREFIX + specs[asset]["category"] + "/" + asset + "/" + revision


def tree_identity(api, tree, path):
    entry = lookup(api, tree, path)
    if entry is None:
        return None
    need(entry["type"] == "tree" and entry["mode"] == "040000"
         and isinstance(entry["sha"], str) and SHA.fullmatch(entry["sha"]),
         "Invalid revision tree identity")
    return entry["sha"]


def historical_closure(api, binding, *, file_hashes=None):
    base_tree = tree_at(api, binding["base"])
    head_tree = tree_at(api, binding["head"])
    inventory = read_remote(api, lookup(api, base_tree, MANIFEST), 65536)
    need(sha(inventory) == binding["inventorySHA256"], "Historical inventory mismatch")
    assets = strict_json(inventory)["assets"]
    specs = {spec["id"]: spec for spec in assets}
    need(len(specs) == len(assets), "Duplicate historical asset IDs")
    root = revision_path(specs, binding["asset"], binding["revision"])
    files = directory_files(api, head_tree, root)
    desc, _, _ = describe(files, specs)
    need(desc["id"] == binding["asset"] and desc["revision"] == binding["revision"]
         and sha(files["candidate.json"]) == binding["descriptorSHA256"]
         and {name: sha(data) for name, data in files.items() if name != "candidate.json"}
             == binding["assetFiles"], "Historical candidate byte mismatch")
    closure = {}
    def observe(snapshot, descriptor, spec):
        asset = descriptor["id"]
        revision = descriptor["revision"]
        path = revision_path(specs, asset, revision)
        source = head_tree if asset == binding["asset"] else base_tree
        identity = tree_identity(api, source, path)
        need(identity is not None, "Historical revision tree missing")
        closure[asset] = {"revision": revision, "path": path, "tree": identity}
        if file_hashes is not None:
            file_hashes[asset] = {"revision": revision,
                                  "files": {name: sha(data) for name, data in sorted(snapshot.items())}}
    # The archive binds the exact accepted base and head. Reconstruct the
    # dependency graph and verify original bytes/identity, not newer revisions.
    # No claim of re-running structural or artistic acceptance is made here.
    check_dependencies(api, base_tree, files, specs, observe)
    return closure


def merged_pr(api, binding):
    info = api.get("pulls/" + str(binding["pullRequest"]))
    need(info["state"] == "closed" and info["merged"] is True
         and info["head"]["sha"] == binding["head"]
         and (info["head"].get("repo") or {}).get("full_name", "").lower() == REPO.lower()
         and info["base"]["ref"] == "main"
         and info["base"]["repo"]["full_name"].lower() == REPO.lower(),
         "Historical merge identity unverified")
    merge = info.get("merge_commit_sha")
    need(isinstance(merge, str) and SHA.fullmatch(merge), "Missing merge commit identity")
    return merge


# Bound the extra history scan independently of closure reconstruction. Cache
# only immutable Git objects; never cache live refs, PRs or review observations.
MAX_HISTORY_READS = 2048
MAX_HISTORY_TREE_ENTRIES = 4096


class HistoryObjects:
    def __init__(self, api):
        self.api = api
        self.reads = 0
        self.get = lru_cache(maxsize=64)(self._get)

    def _get(self, path):
        need(path.startswith(("git/trees/", "git/blobs/")),
             "Unexpected historical object path")
        need(self.reads < MAX_HISTORY_READS, "Historical object read budget exhausted")
        self.reads += 1
        obj = self.api.get(path)
        if path.startswith("git/trees/"):
            need(not obj.get("truncated")
                 and len(obj["tree"]) <= MAX_HISTORY_TREE_ENTRIES,
                 "Historical tree entry budget exceeded")
        return obj


def intermediate_trees(api, merge, main):
    """Prove bounded first-parent reachability and return interior snapshots."""
    cursor = main
    snapshots = []
    for _ in range(MAX_ANCESTRY):
        if cursor == merge:
            # Exclude both endpoints; return oldest first for stable witnesses.
            return list(reversed(snapshots[1:]))
        need(isinstance(cursor, str) and SHA.fullmatch(cursor),
             "SUCCESSOR_ANCESTRY_UNPROVEN")
        obj = api.get("git/commits/" + cursor)
        need(obj["sha"] == cursor and obj["parents"]
             and isinstance(obj["tree"]["sha"], str)
             and SHA.fullmatch(obj["tree"]["sha"]), "SUCCESSOR_ANCESTRY_UNPROVEN")
        snapshots.append((cursor, obj["tree"]["sha"]))
        cursor = obj["parents"][0]["sha"]
    raise ValueError("SUCCESSOR_ANCESTRY_UNPROVEN")


def intermediate_findings(api, snapshots, closure, binding):
    """Return first exact intermediate mismatch per revision/inventory."""
    objects = HistoryObjects(api)
    findings = []
    seen = set()
    for commit, tree in snapshots:
        for name, entry in sorted(closure.items()):
            if name in seen:
                continue
            observed = tree_identity(objects, tree, entry["path"])
            if observed != entry["tree"]:
                findings.append({"kind": "candidate-changed" if name == binding["asset"]
                                 else "dependency-changed", "stage": "intermediate",
                                 "commit": commit, "asset": name,
                                 "revision": entry["revision"],
                                 "expectedTree": entry["tree"], "observedTree": observed})
                seen.add(name)
        if None not in seen:
            item = lookup(objects, tree, MANIFEST)
            observed = sha(read_remote(objects, item, 65536)) if item is not None else None
            if observed != binding["inventorySHA256"]:
                findings.append({"kind": "inventory-changed", "stage": "intermediate",
                                 "commit": commit})
                seen.add(None)
    return findings, objects.reads


def _observe_history(api, binding, successor, merge, main):
    """Observe common immutable candidate history once at pinned endpoints."""
    # First-parent reachability deliberately refuses histories it cannot prove.
    ancestry(api, binding["base"], merge)
    snapshots = intermediate_trees(api, merge, main)
    accepted_hashes = {} if successor is not None else None
    closure = historical_closure(api, binding, file_hashes=accepted_hashes)
    if successor is not None:
        att = successor["binding"]
        old = att["originalBase"]
        ancestry(api, old, binding["base"])
        head = api.get("git/commits/" + binding["head"])
        need(head["sha"] == binding["head"]
             and [parent["sha"] for parent in head["parents"]] == [old],
             "Historical successor candidate parent mismatch")
        original_hashes = {}
        original_closure = historical_closure(api, dict(binding, base=old),
                                              file_hashes=original_hashes)
        need(original_hashes == accepted_hashes == att["dependencyClosure"]
             and original_closure == closure,
             "Historical successor dependency closure mismatch")
    merge_tree, main_tree = tree_at(api, merge), tree_at(api, main)
    findings = []
    for name, entry in sorted(closure.items()):
        for stage, tree in (("merge", merge_tree), ("current", main_tree)):
            observed = tree_identity(api, tree, entry["path"])
            if observed != entry["tree"]:
                findings.append({"kind": "candidate-changed" if name == binding["asset"]
                                 else "dependency-changed", "stage": stage,
                                 "asset": name, "revision": entry["revision"],
                                 "expectedTree": entry["tree"], "observedTree": observed})
    for stage, tree in (("merge", merge_tree), ("current", main_tree)):
        item = lookup(api, tree, MANIFEST)
        observed = sha(read_remote(api, item, 65536)) if item is not None else None
        if observed != binding["inventorySHA256"]:
            findings.append({"kind": "inventory-changed", "stage": stage})
    interior, history_reads = intermediate_findings(api, snapshots, closure, binding)
    findings.extend(interior)
    return {"dependencyClosure": closure, "findings": findings,
            "intermediateCommitsInspected": len(snapshots),
            "intermediateObjectReads": history_reads,
            "successorClosureVerified": True if successor is not None else None}


def _gate_review_findings(reviews, binding, archived_reviews, policy):
    findings = []
    rule = policy["gates"][binding["gate"]]
    # A missing/dismissed/superseded archived approval must not be silently
    # replaced by a newly observed approval of the same historical payload.
    try:
        selected = select_review(reviews, binding, set(rule["reviewerIds"]),
                                 set(policy["producerIds"]))
    except ValueError:
        findings.append({"kind": "current-gate-review-unverified"})
    else:
        observed = {canonical(review) for review in selected}
        if not {canonical(review) for review in archived_reviews} <= observed:
            findings.append({"kind": "archived-gate-review-changed"})
    return findings


def _successor_review_findings(reviews, successor, observations_verified, policy):
    findings = []
    successor_review_current = None
    if successor is not None:
        successor_review_current = False
        # The retained attestation was checked against its archived policy.
        # Current policy may remove the role or change its authorized identities.
        try:
            selected = select_review(reviews, successor["binding"],
                                     set(policy.get("revalidatorIds", [])),
                                     set(policy["producerIds"]))
        except ValueError:
            findings.append({"kind": "current-successor-review-unverified"})
        else:
            observed = {canonical(review) for review in selected}
            if not {canonical(review) for review in successor["reviews"]} <= observed:
                findings.append({"kind": "archived-successor-review-changed"})
            else:
                successor_review_current = True
        if not observations_verified:
            findings.append({"kind": "historical-successor-observations-missing"})
    return findings, successor_review_current


def assess(api, archive_path, expected_digest, current_policy_raw):
    """Report observed impact only; independent revocation status stays unknown."""
    need(0 < len(current_policy_raw) <= POLICY_LIMIT, "Policy size limit")
    policy = load_policy(current_policy_raw)
    historical = verify_archive(archive_path, expected_digest)
    binding = historical["binding"]
    successor = historical.get("successorRevalidation")
    merge = merged_pr(api, binding)
    main = current_main(api)
    history = _observe_history(api, binding, successor, merge, main)
    findings = list(history["findings"])
    if sha(current_policy_raw) != binding["policySHA256"]:
        findings.append({"kind": "policy-changed"})
    path = "pulls/" + str(binding["pullRequest"]) + "/reviews?per_page=100"
    reviews = api.get(path)
    snapshot = canonical(reviews)
    findings.extend(_gate_review_findings(reviews, binding, historical["reviews"], policy))
    successor_findings, successor_review_current = _successor_review_findings(
        reviews, successor, historical["successorReviewObservationsVerified"], policy)
    findings.extend(successor_findings)
    need(canonical(api.get(path)) == snapshot, "Reviews changed during impact analysis")
    need(merged_pr(api, binding) == merge and current_main(api) == main,
         "Main or merge identity changed during impact analysis")
    return {"status": "historical-impact-observed" if findings else "no-observed-historical-impact",
            "archiveSHA256": expected_digest, "acceptedBase": binding["base"],
            "acceptedHead": binding["head"], "mergeCommit": merge, "observedMain": main,
            "asset": binding["asset"], "gate": binding["gate"],
            **history, "findings": findings,
            "successorReviewObservedCurrent": successor_review_current,
            "currentAcceptanceVerified": False, "revocationStatusVerified": False,
            "promotionAuthorized": False}
