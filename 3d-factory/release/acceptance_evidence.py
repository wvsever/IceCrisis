"""Portable operator-retained acceptance evidence; not an authority or promotion grant.

Capture invokes the live verifier and records its authenticated API observations.
Offline verification requires an independently retained archive digest. It does
not authenticate a detached GitHub signature or establish current acceptance.
"""
import hashlib
import os
import stat
import re
import tempfile
import zipfile
from pathlib import Path

from verify_acceptance import (
    GATES, HEX, ID, MAX, NAME, REPO, SHA, canonical, load_policy, need,
    numeric_id, receipt_payload, select_review, sha, strict_json, verify,
)

META_LIMIT = 4 * 1024 * 1024
POLICY_LIMIT = 65536
TOTAL_EVIDENCE = 250 * 1024 * 1024
ARCHIVE_LIMIT = TOTAL_EVIDENCE + META_LIMIT + POLICY_LIMIT + 65536


def read_bounded(path, limit):
    need(path.is_file() and not path.is_symlink(), "Nonregular archive input")
    with path.open("rb") as stream:
        data = stream.read(limit + 1)
    need(0 < len(data) <= limit, "Archive input size limit")
    return data


def file_digest(path):
    need(path.is_file() and not path.is_symlink(), "Nonregular archive")
    total = 0
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            need(total <= ARCHIVE_LIMIT, "Archive size limit")
            digest.update(chunk)
    need(total > 0, "Empty archive")
    return digest.hexdigest()


def review_observations(reviews, allowed):
    """Retain gate-relevant fields only; refuse possibly incomplete listing."""
    need(isinstance(reviews, list) and len(reviews) < 100,
         "Review listing may be incomplete")
    result = []
    for review in reviews:
        user = review.get("user") or {}
        if user.get("id") not in allowed:
            continue
        result.append({k: review.get(k) for k in
                       ("id", "state", "commit_id", "submitted_at", "body")} |
                      {"user": {k: user.get(k) for k in ("id", "type", "login")}})
    need(len(canonical(result)) <= META_LIMIT, "Review observation size limit")
    return result


def check_successor(publication, binding, policy, observations=None):
    """Cross-check retained successor evidence; no live identity authentication."""
    receipt = publication["authority"]
    projected = publication["gitProjection"]
    att = publication.get("successorRevalidation")
    need(policy["version"] == 2 and isinstance(att, dict)
         and set(att) == {"binding", "reviews"}, "Archive successor policy or attestation mismatch")
    successor = att["binding"]
    fields = {"version", "kind", "repository", "pr", "head", "asset", "revision",
              "producerId", "originalRequestId", "originalBase", "base",
              "originalAuthoritySHA256", "inventorySHA256", "policySHA256",
              "dependencyClosure"}
    root_files = dict(binding["assetFiles"], **{"candidate.json": binding["descriptorSHA256"]})
    need(isinstance(successor, dict) and set(successor) == fields
         and type(successor["version"]) is int and successor["version"] == 1
         and successor["kind"] == "arctic-leap-successor-revalidation"
         and successor["repository"] == REPO
         and numeric_id(successor["pr"]) and successor["pr"] == binding["pullRequest"]
         and successor["head"] == binding["head"]
         and successor["asset"] == binding["asset"]
         and successor["revision"] == binding["revision"]
         and numeric_id(successor["producerId"]) and successor["producerId"] == receipt["actorId"]
         and isinstance(receipt["requestId"], str)
         and re.fullmatch(r"[a-f0-9]{32}", receipt["requestId"])
         and successor["originalRequestId"] == receipt["requestId"] == projected["requestId"]
         and isinstance(receipt["base"], str) and SHA.fullmatch(receipt["base"])
         and successor["originalBase"] == receipt["base"] != binding["base"]
         and successor["base"] == binding["base"]
         and projected["git"]["base"] == receipt["base"]
         and projected["git"]["revision"] == binding["revision"]
         and receipt["files"] == root_files
         and successor["inventorySHA256"] == binding["inventorySHA256"]
         and successor["policySHA256"] == binding["policySHA256"]
         and successor["originalAuthoritySHA256"] == sha(canonical(
             {"authority": receipt, "gitProjection": projected})),
         "Archive successor binding mismatch")
    closure = successor["dependencyClosure"]
    need(isinstance(closure, dict) and 1 <= len(closure) <= 32
         and closure.get(binding["asset"]) == {"revision": binding["revision"],
                                              "files": root_files},
         "Archive successor root closure mismatch")
    for asset, entry in closure.items():
        need(isinstance(asset, str) and ID.fullmatch(asset)
             and isinstance(entry, dict) and set(entry) == {"revision", "files"}
             and isinstance(entry["revision"], str) and HEX.fullmatch(entry["revision"])
             and isinstance(entry["files"], dict) and 2 <= len(entry["files"]) <= 11
             and "candidate.json" in entry["files"]
             and all(isinstance(name, str) and NAME.fullmatch(name)
                     and isinstance(value, str) and HEX.fullmatch(value)
                     for name, value in entry["files"].items()),
             "Archive successor dependency closure mismatch")
    allowed = set(policy["revalidatorIds"])
    reviews = att["reviews"]
    need(isinstance(reviews, list) and 0 < len(reviews) < 100,
         "Archive successor reviews missing")
    ids, actors = set(), set()
    for review in reviews:
        need(isinstance(review, dict)
             and set(review) == {"reviewId", "reviewerId", "login", "submittedAt", "receiptSHA256"}
             and numeric_id(review["reviewId"]) and review["reviewId"] not in ids
             and numeric_id(review["reviewerId"]) and review["reviewerId"] in allowed
             and review["reviewerId"] not in actors
             and isinstance(review["login"], str) and bool(review["login"])
             and isinstance(review["submittedAt"], str) and bool(review["submittedAt"])
             and review["receiptSHA256"] == sha(canonical(dict(successor,
                                                               reviewerId=review["reviewerId"]))),
             "Archive successor review binding mismatch")
        ids.add(review["reviewId"])
        actors.add(review["reviewerId"])
    need(reviews == sorted(reviews, key=lambda review: review["reviewId"]),
         "Archive successor review ordering mismatch")
    if observations is not None:
        need(review_observations(observations, allowed) == observations,
             "Invalid retained successor observations")
        selected = select_review(observations, successor, allowed, set(policy["producerIds"]))
        need(canonical(selected) == canonical(reviews), "Archive successor review observation mismatch")


def check_record(record, policy_raw, evidence):
    """Cross-check retained bindings, never infer authority from an archive."""
    fields = {"version", "result", "reviewObservations"}
    need(isinstance(record, dict) and type(record.get("version")) is int
         and record["version"] in (1, 2)
         and set(record) == (fields | {"successorReviewObservations"}
                             if record["version"] == 2 else fields), "Invalid archive record")
    policy = load_policy(policy_raw)
    result = record["result"]
    need(result["status"] == "authenticated-review-receipt-verified"
         and result["promotionAuthorized"] is False
         and result["otherGatesVerified"] is False, "Not a single-gate verification record")
    binding = result["binding"]
    gate = binding["gate"]
    need(gate in GATES and numeric_id(binding["pullRequest"])
         and isinstance(binding["head"], str) and SHA.fullmatch(binding["head"])
         and isinstance(binding["asset"], str) and ID.fullmatch(binding["asset"])
         and isinstance(binding["revision"], str) and HEX.fullmatch(binding["revision"]),
         "Invalid historical receipt identity")
    rule = policy["gates"][gate]
    need(set(evidence) == set(rule["requiredEvidence"]), "Archive evidence inventory mismatch")
    hashes = {name: sha(data) for name, data in evidence.items()}
    files = binding["assetFiles"]
    need(isinstance(files, dict) and 2 <= len(files) <= 10
         and all(isinstance(value, str) and HEX.fullmatch(value) for value in files.values())
         and isinstance(binding["descriptorSHA256"], str)
         and HEX.fullmatch(binding["descriptorSHA256"]), "Invalid asset digest inventory")
    expected = receipt_payload(binding["pullRequest"], binding["head"], binding["asset"],
                               binding["revision"], gate, None, binding["descriptorSHA256"],
                               files, hashes, rule["criteriaSHA256"], sha(policy_raw),
                               base=binding["base"], inventory_hash=binding["inventorySHA256"])
    need(canonical(binding) == canonical(expected), "Archive receipt binding mismatch")
    observations = record["reviewObservations"]
    need(review_observations(observations, set(rule["reviewerIds"])) == observations,
         "Invalid retained review observations")
    reviews = select_review(observations, expected, set(rule["reviewerIds"]),
                            set(policy["producerIds"]))
    need(canonical(reviews) == canonical(result["reviews"]), "Archive review binding mismatch")
    publication = result["publicationAuthority"]
    receipt = publication["authority"]
    projected = publication["gitProjection"]
    need(numeric_id(receipt["actorId"]) and receipt["actorId"] in policy["producerIds"]
         and receipt["asset"] == binding["asset"] and receipt["revision"] == binding["revision"]
         and receipt["inventorySHA256"] == binding["inventorySHA256"]
         and projected["git"]["commit"] == binding["head"]
         and projected["authorityReceiptSHA256"] == sha(canonical(receipt)),
         "Archive publication binding mismatch")
    if receipt["base"] != binding["base"]:
        observations = record.get("successorReviewObservations")
        need(record["version"] == 1 or isinstance(observations, list),
             "Invalid retained successor observations")
        check_successor(publication, binding, policy, observations)
    else:
        need("successorRevalidation" not in publication and record["version"] == 1,
             "Unexpected archive successor attestation")
    return result


def write_archive(directory, record, policy_raw, evidence):
    """Content-addressed, no-overwrite publication on an operator-local FS."""
    need(directory.is_dir() and not directory.is_symlink(), "Invalid archive directory")
    need(0 < len(policy_raw) <= POLICY_LIMIT, "Policy size limit")
    need(all(0 < len(data) <= MAX for data in evidence.values())
         and sum(map(len, evidence.values())) <= TOTAL_EVIDENCE, "Evidence size limit")
    check_record(record, policy_raw, evidence)
    raw = canonical(record)
    need(len(raw) <= META_LIMIT, "Archive metadata size limit")
    with tempfile.TemporaryDirectory(prefix=".acceptance-", dir=directory) as tmp:
        staged = Path(tmp) / "bundle.zip"
        with zipfile.ZipFile(staged, "w", compression=zipfile.ZIP_STORED) as archive:
            entries = {"record.json": raw, "policy.json": policy_raw}
            entries.update({"evidence/" + name: data for name, data in evidence.items()})
            for name, data in sorted(entries.items()):
                entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                entry.external_attr = 0o100600 << 16
                archive.writestr(entry, data)
        with staged.open("rb") as stream:
            os.fsync(stream.fileno())
        digest = file_digest(staged)
        target = directory / (digest + ".zip")
        try:
            os.link(staged, target)
        except FileExistsError:
            need(file_digest(target) == digest, "Existing archive content mismatch")
        # A digest-named file is not an immutable ledger. Durability and
        # independent digest anchoring remain the operator's responsibility.
        return target, digest


def capture(api, pr, head, asset, revision, gate, policy_raw, evidence_dir,
            authority, archive_dir):
    """Archive actual verified bytes and observed review records, not input receipts."""
    need(0 < len(policy_raw) <= POLICY_LIMIT, "Policy size limit")
    policy = load_policy(policy_raw)
    rule = policy["gates"][gate]
    need(evidence_dir.is_dir() and not evidence_dir.is_symlink(), "Invalid evidence directory")
    evidence = {}
    total = 0
    with tempfile.TemporaryDirectory(prefix="acceptance-evidence-") as tmp:
        frozen = Path(tmp)
        for name in sorted(rule["requiredEvidence"]):
            data = read_bounded(evidence_dir / name, MAX)
            total += len(data)
            need(total <= TOTAL_EVIDENCE, "Evidence size limit")
            evidence[name] = data
            (frozen / name).write_bytes(data)
        result = verify(api, pr, head, asset, revision, gate, policy_raw, frozen, authority)
        path = "pulls/" + str(pr) + "/reviews?per_page=100"
        listing = api.get(path)
        observations = review_observations(listing, set(rule["reviewerIds"]))
        record = {"version": 1, "result": result, "reviewObservations": observations}
        if "successorRevalidation" in result["publicationAuthority"]:
            record["version"] = 2
            record["successorReviewObservations"] = review_observations(
                listing, set(policy.get("revalidatorIds", [])))
        check_record(record, policy_raw, evidence)
        refreshed = api.get(path)
        need(review_observations(refreshed, set(rule["reviewerIds"])) == observations,
             "Reviews changed during archival capture")
        if record["version"] == 2:
            need(review_observations(refreshed, set(policy["revalidatorIds"]))
                 == record["successorReviewObservations"],
                 "Successor reviews changed during archival capture")
        info = api.get("pulls/" + str(pr))
        need(info["state"] == "open" and info["head"]["sha"] == head
             and info["head"]["repo"]["full_name"].lower() == REPO.lower()
             and info["base"]["sha"] == result["binding"]["base"]
             and info["base"]["ref"] == "main"
             and info["base"]["repo"]["full_name"].lower() == REPO.lower()
             and info["user"]["id"] == result["publicationAuthority"]["authority"]["actorId"]
             and api.get("git/ref/heads/main")["object"]["sha"] == result["binding"]["base"],
             "PR changed during archival capture")
        return write_archive(archive_dir, record, policy_raw, evidence)


def verify_archive(path, expected_digest):
    """Verify bytes against an independently trusted digest, not a filename."""
    need(isinstance(expected_digest, str) and HEX.fullmatch(expected_digest),
         "Independent archive digest required")
    # Hash and parse the same private snapshot, not repeated opens of a
    # mutable pathname. An ABA replacement must not substitute a different ZIP
    # between digest verification and parsing.
    need(path.is_file() and not path.is_symlink(), "Nonregular archive")
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    with os.fdopen(os.open(path, flags), "rb") as source, tempfile.TemporaryFile() as snapshot:
        need(stat.S_ISREG(os.fstat(source.fileno()).st_mode), "Nonregular archive")
        digest = hashlib.sha256()
        total = 0
        while True:
            chunk = source.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            need(total <= ARCHIVE_LIMIT, "Archive size limit")
            digest.update(chunk)
            snapshot.write(chunk)
        need(total > 0, "Empty archive")
        need(digest.hexdigest() == expected_digest, "Archive digest mismatch")
        snapshot.seek(0)
        with zipfile.ZipFile(snapshot, "r") as archive:
            entries = archive.infolist()
            names = [entry.filename for entry in entries]
            need(2 < len(names) <= 34 and len(set(names)) == len(names)
                 and {"record.json", "policy.json"}.issubset(names)
                 and all(entry.compress_type == zipfile.ZIP_STORED and not entry.is_dir()
                         and not entry.flag_bits & 1 for entry in entries),
                 "Invalid archive entries")
            need(0 < archive.getinfo("record.json").file_size <= META_LIMIT
                 and 0 < archive.getinfo("policy.json").file_size <= POLICY_LIMIT,
                 "Archive metadata size limit")
            policy_raw = archive.read("policy.json")
            raw = archive.read("record.json")
            record = strict_json(raw)
            need(canonical(record) == raw, "Noncanonical archive metadata")
            policy = load_policy(policy_raw)
            required = policy["gates"][record["result"]["binding"]["gate"]]["requiredEvidence"]
            need(set(names) == {"record.json", "policy.json"} |
                 {"evidence/" + name for name in required}, "Archive evidence inventory mismatch")
            sizes = [archive.getinfo("evidence/" + name).file_size for name in required]
            need(all(0 < size <= MAX for size in sizes) and sum(sizes) <= TOTAL_EVIDENCE,
                 "Evidence size limit")
            evidence = {name: archive.read("evidence/" + name) for name in required}
            result = check_record(record, policy_raw, evidence)
    return {"status": "historical-evidence-integrity-verified",
            "archiveSHA256": expected_digest, "binding": result["binding"],
            "reviews": result["reviews"],
            "publicationBindingSHA256": sha(canonical({
                k: result["publicationAuthority"][k] for k in ("authority", "gitProjection")
            })),
            "successorRevalidation": result["publicationAuthority"].get("successorRevalidation"),
            "successorReviewObservationsVerified": record["version"] == 2,
            "currentAcceptanceVerified": False,
            "revocationStatusVerified": False, "promotionAuthorized": False}
