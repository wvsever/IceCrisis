"""Verify a separately authorized checkpoint witness; no signing service or enrollment.

Freshness is relative to the caller's trusted challenge and clock, not a proof
of global latest state. The independently retained prior checkpoint is required.
"""
from acceptance_evidence import POLICY_LIMIT
from acceptance_revocation import checkpoint, decode, policy_keys, verify_signature, verify_chain
from verify_acceptance import HEX, REPO, canonical, load_policy, need, numeric_id, sha, strict_json

MAX_CHALLENGE_MS = 60_000
MAX_RECEIPT_BYTES = 16_384


def valid_digest(value):
    return isinstance(value, str) and HEX.fullmatch(value) is not None


def checked_checkpoint(value):
    need(isinstance(value, dict) and set(value) == {"sequence", "digest"},
         "Invalid witnessed checkpoint")
    return checkpoint(value["sequence"], value["digest"])


def verify_receipt(receipt_raw, witness_raw, expected_witness_digest, revocation_raw,
                   acceptance_raw, prior_checkpoint, challenge, started_ms, observed_ms):
    """Authenticate an externally obtained receipt for one fresh caller challenge."""
    need(isinstance(witness_raw, bytes) and 0 < len(witness_raw) <= POLICY_LIMIT
         and valid_digest(expected_witness_digest)
         and sha(witness_raw) == expected_witness_digest, "Independent witness policy mismatch")
    rev_policy, rev_keys = policy_keys(revocation_raw, acceptance_raw)
    acceptance = load_policy(acceptance_raw)
    policy = strict_json(witness_raw)
    need(isinstance(policy, dict) and set(policy) == {
        "version", "repository", "epoch", "revocationPolicySHA256",
        "acceptancePolicySHA256", "actorId", "publicKey"}
        and type(policy["version"]) is int and policy["version"] == 1
        and policy["repository"] == REPO and policy["epoch"] == rev_policy["epoch"]
        and policy["revocationPolicySHA256"] == sha(revocation_raw)
        and policy["acceptancePolicySHA256"] == sha(acceptance_raw),
        "Witness policy binding mismatch")
    forbidden = set(acceptance["producerIds"]) | set(acceptance.get("revalidatorIds", []))
    for rule in acceptance["gates"].values():
        forbidden.update(rule["reviewerIds"])
    forbidden.update(rev_keys)
    need(numeric_id(policy["actorId"]) and policy["actorId"] not in forbidden,
         "Witness identity overlaps another role")
    key = decode(policy["publicKey"], 32)
    need(key not in rev_keys.values(), "Witness key overlaps revoker key")
    prior = checked_checkpoint(prior_checkpoint)
    need(valid_digest(challenge) and challenge != "0"*64
         and type(started_ms) is int and type(observed_ms) is int
         and 0 < started_ms <= observed_ms
         and observed_ms - started_ms <= MAX_CHALLENGE_MS,
         "Invalid or expired witness challenge")
    need(isinstance(receipt_raw, bytes) and 0 < len(receipt_raw) <= MAX_RECEIPT_BYTES,
         "Witness receipt size limit")
    receipt = strict_json(receipt_raw)
    need(isinstance(receipt, dict) and set(receipt) == {"payload", "signature"}
         and canonical(receipt) == receipt_raw, "Invalid canonical witness receipt")
    payload = receipt["payload"]
    fields = {"version", "kind", "repository", "epoch", "witnessPolicySHA256",
              "revocationPolicySHA256", "acceptancePolicySHA256", "actorId",
              "challenge", "challengeStartedAtMs", "issuedAtMs",
              "priorCheckpoint", "checkpoint"}
    need(isinstance(payload, dict) and set(payload) == fields
         and type(payload["version"]) is int and payload["version"] == 1
         and payload["kind"] == "arctic-leap-revocation-head-witness"
         and payload["repository"] == REPO and payload["epoch"] == policy["epoch"]
         and payload["witnessPolicySHA256"] == expected_witness_digest
         and payload["revocationPolicySHA256"] == policy["revocationPolicySHA256"]
         and payload["acceptancePolicySHA256"] == policy["acceptancePolicySHA256"]
         and numeric_id(payload["actorId"]) and payload["actorId"] == policy["actorId"]
         and payload["challenge"] == challenge
         and type(payload["challengeStartedAtMs"]) is int
         and payload["challengeStartedAtMs"] == started_ms
         and canonical(payload["priorCheckpoint"]) == canonical(prior),
         "Witness receipt binding mismatch")
    need(type(payload["issuedAtMs"]) is int
         and started_ms <= payload["issuedAtMs"] <= observed_ms,
         "Witness receipt timestamp outside challenge")
    head = checked_checkpoint(payload["checkpoint"])
    need(head["sequence"] >= prior["sequence"], "Revocation checkpoint rollback")
    if head["sequence"] == prior["sequence"]:
        need(head == prior, "Revocation checkpoint prefix mismatch")
    verify_signature(key, canonical(payload), decode(receipt["signature"], 64))
    return {"checkpoint": head, "priorCheckpoint": prior,
            "witnessReceiptSHA256": sha(receipt_raw),
            "witnessPolicySHA256": expected_witness_digest,
            "witnessActorId": policy["actorId"],
            "witnessIssuedAtMs": payload["issuedAtMs"],
            "witnessObservedAtMs": observed_ms,
            "witnessChallengeSHA256": sha(challenge.encode("ascii")),
            "witnessReceiptAuthenticated": True,
            "latestCheckpointVerified": False,
            "currentAcceptanceVerified": False,
            "promotionAuthorized": False}


def verify_witnessed_chain(ledger_raw, revocation_raw, acceptance_raw, *, receipt_raw,
                           witness_raw, expected_witness_digest, prior_checkpoint,
                           challenge, started_ms, observed_ms):
    report = verify_receipt(receipt_raw, witness_raw, expected_witness_digest, revocation_raw,
                            acceptance_raw, prior_checkpoint, challenge, started_ms, observed_ms)
    verify_chain(ledger_raw, revocation_raw, acceptance_raw, report["checkpoint"],
                 prior_checkpoint=report["priorCheckpoint"])
    return dict(report, retainedCheckpointContinuityVerified=True)
