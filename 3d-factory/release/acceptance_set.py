"""Read-only combined historical gate evidence at an independently pinned checkpoint.

This is not a live acceptance check, a revocation freshness witness, or promotion
authority. Each archive digest and both policies must be independently trusted.
"""
from acceptance_evidence import POLICY_LIMIT, verify_archive
from historical_impact import (merged_pr, current_main, _observe_history,
                               _gate_review_findings, _successor_review_findings)
from acceptance_revocation import matching_revocations, verify_chain
from verify_acceptance import GATES, canonical, load_policy, need, sha


def _verified_set(archives, ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint, *, prior_checkpoint=None):
    """Assess exactly one independently anchored archive per required gate.

    archives maps each gate to (archive_path, independently_trusted_sha256).
    No caller-supplied receipt or preverified result is accepted.
    """
    need(isinstance(archives, dict) and set(archives) == set(GATES),
         "Exactly three required gate archives must be provided")
    # Authenticate once, under a single independently retained checkpoint.
    records = verify_chain(ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint,
                           prior_checkpoint=prior_checkpoint)
    policy_hash = sha(acceptance_raw)
    common = None
    publication = None
    successor = None
    actors, review_ids = set(), set()
    gate_reports = {}
    bindings = {}
    legacy = []
    revoked = []
    for gate in GATES:
        entry = archives[gate]
        need(isinstance(entry, (tuple, list)) and len(entry) == 2,
             "Archive path and independent digest required")
        path, digest = entry
        result = verify_archive(path, digest)
        binding = result["binding"]
        bindings[gate] = binding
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
    report = {"status": status, "binding": common,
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

    return report, bindings, successor


def assess(archives, ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint):
    """Assess historical consistency at a separately trusted checkpoint."""
    report, _, _ = _verified_set(archives, ledger_raw, revocation_raw,
                                  acceptance_raw, expected_checkpoint)
    return report


def assess_postmerge(api, archives, ledger_raw, revocation_raw, acceptance_raw,
                     expected_checkpoint, current_policy_raw):
    """Combine historical consistency with a single bounded live observation.

    Does not prove latest checkpoint, atomic freshness, or current eligibility.
    """
    need(0 < len(current_policy_raw) <= POLICY_LIMIT, "Policy size limit")
    policy = load_policy(current_policy_raw)
    report, bindings, successor = _verified_set(
        archives, ledger_raw, revocation_raw, acceptance_raw, expected_checkpoint)
    binding = report["binding"]
    merge = merged_pr(api, binding)
    main = current_main(api)
    history = _observe_history(api, binding, successor, merge, main)
    findings = list(history["findings"])
    if sha(current_policy_raw) != binding["policySHA256"]:
        findings.append({"kind": "policy-changed"})
    path = "pulls/" + str(binding["pullRequest"]) + "/reviews?per_page=100"
    reviews = api.get(path)
    snapshot = canonical(reviews)
    # Refuse a possibly truncated snapshot rather than treating it as evidence
    # of missing approvals. All roles must use this very same observation.
    need(isinstance(reviews, list) and len(reviews) < 100,
         "Review listing may be incomplete")
    for gate in GATES:
        gate_findings = _gate_review_findings(
            reviews, bindings[gate], report["gates"][gate]["reviews"], policy)
        report["gates"][gate]["observedReviewFindings"] = gate_findings
        findings.extend(dict(finding, gate=gate) for finding in gate_findings)
    successor_findings, successor_current = _successor_review_findings(
        reviews, successor, report["historicalSuccessorObservationsComplete"], policy)
    findings.extend(successor_findings)
    need(canonical(api.get(path)) == snapshot, "Reviews changed during impact analysis")
    need(merged_pr(api, binding) == merge and current_main(api) == main,
         "Main or merge identity changed during impact analysis")
    status = ("revoked-at-trusted-checkpoint" if report["revokedGates"] else
              "combined-postmerge-impact-observed" if findings else
              "no-observed-combined-postmerge-impact-at-checkpoint")
    return dict(report, status=status, historicalStatus=report["status"],
                mergeCommit=merge, observedMain=main, **history,
                successorReviewObservedCurrent=successor_current) | {
                    "findings": findings, "reviewSnapshotSHA256": sha(snapshot),
                    "currentPolicySHA256": sha(current_policy_raw)}


def assess_witnessed(archives, ledger_raw, revocation_raw, acceptance_raw, *,
                     receipt_raw, witness_raw, expected_witness_digest, prior_checkpoint,
                     challenge, started_ms, observed_ms):
    """Assess historical gates at a fresh independently witnessed checkpoint.

    Freshness is relative to the trusted caller observation, not return time.
    No production authority or global latest-state guarantee is inferred.
    """
    from revocation_witness import verify_receipt
    witness = verify_receipt(receipt_raw, witness_raw, expected_witness_digest,
                             revocation_raw, acceptance_raw, prior_checkpoint,
                             challenge, started_ms, observed_ms)
    report, _, _ = _verified_set(archives, ledger_raw, revocation_raw, acceptance_raw,
                                 witness["checkpoint"], prior_checkpoint=witness["priorCheckpoint"])
    return dict(report, checkpointWitness=dict(witness, retainedCheckpointContinuityVerified=True))


def assess_durable_postmerge(api, store, archives, ledger_raw, current_policy_raw, *,
                             expected_anchor, prior_anchor, retained_challenge,
                             receipt_raw, observed_ms):
    """Observe post-merge impact at an independently retained committed checkpoint.

    Reauthenticate the retained transition and require stable local observations
    across the complete assessment. Never infer global freshness or promotion.
    """
    with store.observe_committed(
            expected_anchor, prior_anchor, retained_challenge=retained_challenge,
            receipt_raw=receipt_raw, ledger_raw=ledger_raw, observed_ms=observed_ms) as witness:
        report = assess_postmerge(api, archives, ledger_raw, store.revocation_raw,
                                  store.acceptance_raw, witness["checkpoint"], current_policy_raw)
        result = dict(report, checkpointWitness=witness)
    # Return only after the context manager's final durable-state readback.
    return dict(result, durableCheckpointObservationVerified=True,
                durableCheckpointObservationAtomic=False)
