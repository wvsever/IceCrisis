"""Read-only combined historical gate evidence at an independently pinned checkpoint.

This is not a live acceptance check, a revocation freshness witness, or promotion
authority. Each archive digest and both policies must be independently trusted.
"""
from acceptance_evidence import verify_archive
from acceptance_revocation import matching_revocations, verify_chain
from verify_acceptance import GATES, canonical, need, sha


def assess(archives, ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint):
    """Assess exactly one independently anchored archive per required gate.

    archives maps each gate to (archive_path, independently_trusted_sha256).
    No caller-supplied receipt or preverified result is accepted.
    """
    need(isinstance(archives, dict) and set(archives) == set(GATES),
         "Exactly three required gate archives must be provided")
    # Authenticate once, under a single independently retained checkpoint.
    records = verify_chain(ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint)
    policy_hash = sha(acceptance_raw)
    common = None
    publication = None
    successor = None
    actors, review_ids = set(), set()
    gate_reports = {}
    legacy = []
    revoked = []
    for gate in GATES:
        entry = archives[gate]
        need(isinstance(entry, (tuple, list)) and len(entry) == 2,
             "Archive path and independent digest required")
        path, digest = entry
        result = verify_archive(path, digest)
        binding = result["binding"]
        need(binding["gate"] == gate, "Archive gate mismatch")
        need(binding["policySHA256"] == policy_hash,
             "Archive acceptance policy differs from revocation epoch")
        # Only gate-specific fields may differ. The exact publication and
        # successor attestation must agree, not just asset/revision labels.
        identity = {k: v for k, v in binding.items()
                    if k not in {"gate", "criteriaSHA256", "evidence", "reviewerId"}}
        if common is None:
            common = identity
            publication = result["publicationBindingSHA256"]
            successor = result["successorRevalidation"]
            if successor is not None:
                for review in successor["reviews"]:
                    need(review["reviewerId"] not in actors and review["reviewId"] not in review_ids,
                         "Repeated reviewer or review identity")
                    actors.add(review["reviewerId"])
                    review_ids.add(review["reviewId"])
        else:
            need(canonical(identity) == canonical(common),
                 "Gate candidate binding mismatch")
            need(result["publicationBindingSHA256"] == publication,
                 "Gate publication binding mismatch")
            need(canonical(result["successorRevalidation"]) == canonical(successor),
                 "Gate successor attestation mismatch")
        for review in result["reviews"]:
            need(review["reviewerId"] not in actors and review["reviewId"] not in review_ids,
                 "Repeated reviewer or review identity")
            actors.add(review["reviewerId"])
            review_ids.add(review["reviewId"])
        matches = matching_revocations(binding, digest, records)
        if matches:
            revoked.append(gate)
        if successor is not None and not result["successorReviewObservationsVerified"]:
            legacy.append(gate)
        gate_reports[gate] = {"archiveSHA256": digest,
                              "acceptanceBindingSHA256": sha(canonical(binding)),
                              "reviews": result["reviews"],
                              "revocations": matches,
                              "successorReviewObservationsVerified":
                                  result["successorReviewObservationsVerified"]}
    status = ("revoked-at-trusted-checkpoint" if revoked else
              "historical-successor-observations-missing" if legacy else
              "consistent-historical-gates-at-trusted-checkpoint")
    return {"status": status, "binding": common,
            "publicationBindingSHA256": publication,
            "successorAttestationSHA256": sha(canonical(successor)) if successor else None,
            "gates": gate_reports, "revokedGates": revoked,
            "missingSuccessorObservationGates": legacy,
            "checkpoint": dict(expected_checkpoint),
            "revocationPolicySHA256": sha(revocation_raw),
            "historicalGateBindingsConsistent": True,
            "historicalSuccessorObservationsComplete": not legacy,
            "allGatesUnrevokedAtCheckpoint": not revoked,
            "latestCheckpointVerified": False,
            "currentAcceptanceVerified": False,
            "promotionAuthorized": False}
