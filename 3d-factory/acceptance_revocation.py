"""Authenticated revocation records under a separately trusted offline policy.

No key enrollment, signing service, ledger persistence, witness or production
authority is provisioned. The caller must independently retain the expected
checkpoint and both policy inputs; a supplied empty chain is not proof of
non-revocation. Revocation is monotonic within one explicitly pinned epoch.
"""
import base64
import subprocess
import tempfile
from pathlib import Path

from acceptance_evidence import POLICY_LIMIT, verify_archive
from verify_acceptance import GATES, HEX, ID, REPO, canonical, load_policy, need, numeric_id, sha, strict_json

MAX_RECORDS = 1024
MAX_LEDGER = 4 * 1024 * 1024
ED25519_SPKI = bytes.fromhex("302a300506032b6570032100")
REASONS = {"evidence-corrupt", "review-invalid", "dependency-invalid", "policy-invalid",
           "provenance-invalid", "other-confirmed-defect"}


def decode(value, length):
    need(isinstance(value, str) and len(value) == 4 * ((length + 2) // 3),
         "Invalid encoded key or signature")
    try:
        data = base64.b64decode(value, validate=True)
    except ValueError:
        raise ValueError("Invalid encoded key or signature") from None
    need(len(data) == length and base64.b64encode(data).decode("ascii") == value,
         "Invalid encoded key or signature")
    return data


def policy_keys(revocation_raw, acceptance_raw):
    need(0 < len(revocation_raw) <= POLICY_LIMIT and 0 < len(acceptance_raw) <= POLICY_LIMIT,
         "Policy size limit")
    acceptance = load_policy(acceptance_raw)
    policy = strict_json(revocation_raw)
    need(isinstance(policy, dict) and set(policy) ==
         {"version", "repository", "epoch", "acceptancePolicySHA256", "revokers"}
         and type(policy["version"]) is int and policy["version"] == 1
         and policy["repository"] == REPO
         and isinstance(policy["epoch"], str) and HEX.fullmatch(policy["epoch"])
         and policy["acceptancePolicySHA256"] == sha(acceptance_raw),
         "Invalid revocation policy binding")
    forbidden = set(acceptance["producerIds"]) | set(acceptance.get("revalidatorIds", []))
    for rule in acceptance["gates"].values():
        forbidden.update(rule["reviewerIds"])
    revokers = policy["revokers"]
    need(isinstance(revokers, list) and 0 < len(revokers) <= 32, "Invalid revoker set")
    keys = {}
    seen = set()
    for entry in revokers:
        need(isinstance(entry, dict) and set(entry) == {"actorId", "publicKey"}
             and numeric_id(entry["actorId"]) and entry["actorId"] not in forbidden
             and entry["actorId"] not in keys, "Revoker identity overlaps another role")
        key = decode(entry["publicKey"], 32)
        need(key not in seen, "Duplicate revoker key")
        seen.add(key)
        keys[entry["actorId"]] = key
    return policy, keys


def genesis(policy_raw):
    return sha(canonical({"kind": "arctic-leap-revocation-genesis",
                          "policySHA256": sha(policy_raw)}))


def checkpoint(sequence, digest):
    need(type(sequence) is int and 0 <= sequence <= MAX_RECORDS
         and isinstance(digest, str) and HEX.fullmatch(digest),
         "Invalid independently trusted checkpoint")
    return {"sequence": sequence, "digest": digest}


def verify_signature(key, data, signature):
    # Fixed algorithm, fixed DER SubjectPublicKeyInfo, bounded files and process.
    # No shell, user-controlled flags, remote URLs, private keys or signing path.
    with tempfile.TemporaryDirectory(prefix="arctic-revocation-") as tmp:
        root = Path(tmp)
        (root / "key.der").write_bytes(ED25519_SPKI + key)
        (root / "payload").write_bytes(data)
        (root / "signature").write_bytes(signature)
        try:
            result = subprocess.run(["openssl", "pkeyutl", "-verify", "-pubin",
                "-keyform", "DER", "-inkey", str(root / "key.der"), "-rawin",
                "-in", str(root / "payload"), "-sigfile", str(root / "signature")],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                timeout=5, check=False)
        except (OSError, subprocess.TimeoutExpired):
            raise ValueError("Revocation signature verification unavailable") from None
        need(result.returncode == 0, "Invalid revocation signature")


def validate_payload(payload, policy, keys, policy_hash, sequence, previous):
    fields = {"version", "kind", "repository", "epoch", "policySHA256",
              "sequence", "previousSHA256", "actorId", "archiveSHA256",
              "acceptanceBindingSHA256", "reason", "findingSHA256"}
    need(isinstance(payload, dict) and set(payload) == fields
         and type(payload["version"]) is int and payload["version"] == 1
         and payload["kind"] == "arctic-leap-acceptance-revocation"
         and payload["repository"] == REPO and payload["epoch"] == policy["epoch"]
         and payload["policySHA256"] == policy_hash
         and type(payload["sequence"]) is int and payload["sequence"] == sequence
         and payload["previousSHA256"] == previous,
         "Revocation chain or policy binding mismatch")
    need(numeric_id(payload["actorId"]) and payload["actorId"] in keys,
         "Unauthorized revoker")
    need(all(isinstance(payload[name], str) and HEX.fullmatch(payload[name])
             for name in ("archiveSHA256", "acceptanceBindingSHA256", "findingSHA256"))
         and isinstance(payload["reason"], str) and payload["reason"] in REASONS,
         "Invalid revocation target or finding")


def verify_chain(ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint, *, prior_checkpoint=None):
    """Authenticate every record and detect omission, rollback and substitution.

    Expected checkpoint MUST come from a trusted independent retention source,
    never the untrusted ledger itself. This verifier does not advance it.
    """
    need(isinstance(expected_checkpoint, dict)
         and set(expected_checkpoint) == {"sequence", "digest"},
         "Independent revocation checkpoint required")
    trusted = checkpoint(expected_checkpoint["sequence"], expected_checkpoint["digest"])
    policy, keys = policy_keys(revocation_raw, acceptance_raw)
    need(isinstance(ledger_raw, bytes) and 0 < len(ledger_raw) <= MAX_LEDGER,
         "Revocation ledger size limit")
    records = strict_json(ledger_raw)
    need(isinstance(records, list) and len(records) <= MAX_RECORDS
         and canonical(records) == ledger_raw, "Invalid canonical revocation ledger")
    need(len(records) == trusted["sequence"], "Revocation checkpoint length mismatch")
    previous = genesis(revocation_raw)
    if prior_checkpoint is not None:
        need(isinstance(prior_checkpoint, dict)
             and set(prior_checkpoint) == {"sequence", "digest"},
             "Invalid retained prior checkpoint")
        prior = checkpoint(prior_checkpoint["sequence"], prior_checkpoint["digest"])
        need(prior["sequence"] <= trusted["sequence"], "Revocation checkpoint rollback")
        if prior["sequence"] == 0:
            need(prior["digest"] == previous, "Revocation checkpoint prefix mismatch")
    else:
        prior = None
    policy_hash = sha(revocation_raw)
    seen_bindings = set()
    seen_archives = set()
    for sequence, record in enumerate(records, 1):
        need(isinstance(record, dict) and set(record) == {"payload", "signature"},
             "Invalid signed revocation record")
        payload = record["payload"]
        validate_payload(payload, policy, keys, policy_hash, sequence, previous)
        target = payload["acceptanceBindingSHA256"]
        archive = payload["archiveSHA256"]
        need(target not in seen_bindings and archive not in seen_archives,
             "Duplicate revocation target")
        seen_bindings.add(target)
        seen_archives.add(archive)
        verify_signature(keys[payload["actorId"]], canonical(payload),
                         decode(record["signature"], 64))
        previous = sha(canonical(record))
        if prior is not None and sequence == prior["sequence"]:
            need(previous == prior["digest"], "Revocation checkpoint prefix mismatch")
    need(previous == trusted["digest"], "Revocation checkpoint digest mismatch")
    return records


def matching_revocations(binding, archive_digest, verified_records):
    """Match an already verified binding against an already authenticated chain."""
    binding_hash = sha(canonical(binding))
    matches = []
    for record in verified_records:
        payload = record["payload"]
        if payload["archiveSHA256"] == archive_digest:
            need(payload["acceptanceBindingSHA256"] == binding_hash,
                 "Revocation target binding mismatch")
        # Re-archiving the same acceptance binding must not evade revocation.
        if payload["acceptanceBindingSHA256"] == binding_hash:
            matches.append(payload)
    return matches


def assess(archive_path, expected_archive_digest, ledger_raw, revocation_raw,
           acceptance_raw, expected_checkpoint):
    """Check a historical acceptance archive against an independently anchored chain."""
    historical = verify_archive(archive_path, expected_archive_digest)
    binding = historical["binding"]
    need(binding["policySHA256"] == sha(acceptance_raw),
         "Archive acceptance policy differs from revocation epoch")
    records = verify_chain(ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint)
    binding_hash = sha(canonical(binding))
    matches = matching_revocations(binding, expected_archive_digest, records)
    return {"status": "revoked-at-trusted-checkpoint" if matches else
                      "no-revocation-at-trusted-checkpoint",
            "archiveSHA256": expected_archive_digest,
            "acceptanceBindingSHA256": binding_hash,
            "checkpoint": expected_checkpoint, "revocations": matches,
            "currentAcceptanceVerified": False, "latestCheckpointVerified": False,
            "promotionAuthorized": False}
