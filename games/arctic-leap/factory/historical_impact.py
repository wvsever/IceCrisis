"""Read-only post-merge impact analysis for independently anchored gate archives.

Never grants current acceptance or promotion, and never writes an authority
ledger. GitHub observations are not an atomic transaction.
"""
from acceptance_evidence import POLICY_LIMIT, verify_archive
from publish_candidate import (MANIFEST, PREFIX, MAX_FILES, MAX_FILE, MAX_TOTAL,
                               NAME, check_dependencies, describe, lookup, read_remote)
from successor_revalidation import ancestry, current_main, tree_at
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


def historical_closure(api, binding):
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


def assess(api, archive_path, expected_digest, current_policy_raw):
    """Report observed impact only; independent revocation status stays unknown."""
    need(0 < len(current_policy_raw) <= POLICY_LIMIT, "Policy size limit")
    policy = load_policy(current_policy_raw)
    historical = verify_archive(archive_path, expected_digest)
    binding = historical["binding"]
    merge = merged_pr(api, binding)
    main = current_main(api)
    # First-parent reachability deliberately refuses histories it cannot prove.
    ancestry(api, binding["base"], merge)
    ancestry(api, merge, main)
    closure = historical_closure(api, binding)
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
    if sha(current_policy_raw) != binding["policySHA256"]:
        findings.append({"kind": "policy-changed"})
    rule = policy["gates"][binding["gate"]]
    path = "pulls/" + str(binding["pullRequest"]) + "/reviews?per_page=100"
    reviews = api.get(path)
    snapshot = canonical(reviews)
    # A missing/dismissed/superseded archived approval must not be silently
    # replaced by a newly observed approval of the same historical payload.
    try:
        selected = select_review(reviews, binding, set(rule["reviewerIds"]),
                                 set(policy["producerIds"]))
    except ValueError:
        findings.append({"kind": "current-gate-review-unverified"})
    else:
        observed = {canonical(review) for review in selected}
        if not {canonical(review) for review in historical["reviews"]} <= observed:
            findings.append({"kind": "archived-gate-review-changed"})
    need(canonical(api.get(path)) == snapshot, "Reviews changed during impact analysis")
    need(merged_pr(api, binding) == merge and current_main(api) == main,
         "Main or merge identity changed during impact analysis")
    return {"status": "historical-impact-observed" if findings else "no-observed-historical-impact",
            "archiveSHA256": expected_digest, "acceptedBase": binding["base"],
            "acceptedHead": binding["head"], "mergeCommit": merge, "observedMain": main,
            "asset": binding["asset"], "gate": binding["gate"],
            "dependencyClosure": closure, "findings": findings,
            "currentAcceptanceVerified": False, "revocationStatusVerified": False,
            "promotionAuthorized": False}
