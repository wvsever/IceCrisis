#!/usr/bin/env python3
"""Find and confirm reusable existing REF evidence before submitting a request.

Inputs must come from the trusted response branch, trusted immutable resolver
and authenticated Actions API. Reuse is opt-in: no new request, dispatch,
receipt, ledger mutation, storage allocation or execution attestation.
"""
import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

import evidence as e


def draft(raw):
    obj = e.parse(raw)
    return e.validate_request(raw, "remote-factory/requests/" + obj["sessionId"],
                              "factory-requests/" + obj["requestId"] + ".json")[0]


def inputs(request, resolved, workflow_head):
    """Conservative equality, including base, full resolution and workflow revision."""
    e.check(re.fullmatch(r"[0-9a-f]{40}", workflow_head or ""),
            "RUN_MISMATCH", "explicit workflow head required")
    op = request["operation"]
    fields = {
        "visual.capture": {"gameCommit", "selectionCommit", "revision", "glbSha256", "levelsSha256"},
        "landscape.capture": {"sceneCommit", "layoutSha256"},
        "games.capture": {"gameCommit", "viewsSha256"},
    }[op]
    e.check(isinstance(resolved, dict) and set(resolved) == fields,
            "REQUEST_MISMATCH", "complete trusted resolver output required")
    for key, value in resolved.items():
        size = 40 if key.endswith("Commit") else 64
        e.check(isinstance(value, str) and re.fullmatch(r"[0-9a-f]{%d}" % size, value),
                "REQUEST_MISMATCH", "invalid resolved identity")
    selection = request["parameters"].get("selection")
    if selection is not None:
        e.check(all(resolved.get(k) == v for k, v in selection.items()),
                "REQUEST_MISMATCH", "resolution does not match explicit selection")
    else:
        commit = resolved.get("gameCommit", resolved.get("sceneCommit"))
        e.check(commit == request["baseCommit"], "REQUEST_MISMATCH", "resolution does not match base")
    return dict(operation=op, baseCommit=request["baseCommit"], parameters=request["parameters"],
                resolved=resolved, workflowHead=workflow_head)


def validate_inventory(response, now):
    evidence = response["evidence"]
    pictures, artifacts = evidence["pictures"], response["artifacts"]
    expected = e.REGISTRY["operations"][response["operation"]].get("expectedCaseCount")
    e.check(len(response["runs"]) == 1 and len(pictures) == evidence["verifiedCaseCount"] and
            (expected is None or len(pictures) == expected),
            "INVENTORY_INCOMPLETE", "incomplete terminal evidence")
    e.check(len({(p["backend"], p["case"]) for p in pictures}) == len(pictures) and
            set(evidence["backends"]) == {p["backend"] for p in pictures},
            "INVENTORY_INVALID", "ambiguous evidence cases or backends")
    e.check(len({a["artifactId"] for a in artifacts}) == len(artifacts) and
            len({a["name"] for a in artifacts}) == len(artifacts) and
            {p["artifact"] for p in pictures} == {a["name"] for a in artifacts},
            "INVENTORY_INVALID", "unbound or ambiguous evidence archive")
    for artifact in artifacts:
        e.check(0 < artifact["sizeBytes"] <= e.MAX_BYTES and
                re.fullmatch(r"[0-9a-f]{64}", artifact.get("sha256") or ""),
                "ARTIFACT_CORRUPT", "invalid evidence archive metadata")
        expiry = datetime.fromisoformat(artifact["expiresAt"].replace("Z", "+00:00"))
        e.check(expiry > now, "ARTIFACT_EXPIRED", artifact["name"])


def candidates(ledger, desired_raw, resolved, workflow_head, now=None):
    """Return potential exact-input hits; source workflow head is checked at confirmation."""
    now = now or datetime.now(timezone.utc)
    wanted = inputs(draft(desired_raw), resolved, workflow_head)
    key = e.sha(e.canonical(wanted))
    hits = []
    for request_id, record in ledger["records"].items():
        response = record["response"]
        request = record["request"]
        if response["status"] != "SUCCEEDED" or response["requestId"] != request_id:
            continue
        if any(request.get(k) != wanted[k] for k in ("operation", "baseCommit", "parameters")):
            continue
        if response["resolved"] != resolved:
            continue
        try:
            e.identity(response, e.canonical(request))
            validate_inventory(response, now)
        except (ValueError, KeyError, TypeError):
            continue
        hits.append(dict(requestId=request_id, run=response["runs"][0],
                         manifestSha256=response["evidence"]["manifestSha256"],
                         artifactIds=[a["artifactId"] for a in response["artifacts"]],
                         evidenceBytes=sum(a["sizeBytes"] for a in response["artifacts"])))
    return dict(status="CANDIDATES" if hits else "MISS", inputKey=key,
                candidates=sorted(hits, key=lambda x: x["requestId"]), newExecution=False)


def confirm(ledger, desired_raw, resolved, workflow_head, source_id, run, listing):
    """Check current live inventory without downloading unrelated archives."""
    start = perf_counter()
    found = candidates(ledger, desired_raw, resolved, workflow_head)
    e.check(any(h["requestId"] == source_id for h in found["candidates"]),
            "REQUEST_MISMATCH", "no eligible exact-input source")
    response = ledger["records"][source_id]["response"]
    e.check_run(response, run)
    e.check(run["head_sha"] == workflow_head, "RUN_MISMATCH", "different workflow revision")
    rows = listing["artifacts"]
    e.check(listing["total_count"] == len(rows) and len({a["id"] for a in rows}) == len(rows),
            "INVENTORY_INCOMPLETE", "incomplete or duplicate live inventory")
    by_id = {a["id"]: a for a in rows}
    for original in response["artifacts"]:
        artifact = by_id.get(original["artifactId"])
        e.check(artifact is not None, "ARTIFACT_MISSING", original["name"])
        e.check_artifact(artifact, run)
        e.check(artifact.get("digest") == "sha256:" + original["sha256"] and
                e.artifact_row(artifact, original["sha256"]) == original,
                "ARTIFACT_CORRUPT", "live archive metadata differs from verified receipt")
    return dict(status="REUSABLE_EXISTING_EVIDENCE", inputKey=found["inputKey"],
                sourceRequestId=source_id, sourceRequestSha256=response["requestSha256"],
                sourceRun=response["runs"][0], workflowHead=workflow_head,
                resolved=response["resolved"], evidence=response["evidence"],
                artifacts=response["artifacts"], newExecution=False,
                originalBytesReverified=False, visualInspection="NOT_ATTESTED",
                lookupSeconds=perf_counter()-start)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("ledger", "request", "resolved"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--workflow-head", required=True)
    parser.add_argument("--source-id")
    parser.add_argument("--run", type=Path)
    parser.add_argument("--listing", type=Path)
    args = parser.parse_args()
    optional = (args.source_id, args.run, args.listing)
    if any(v is not None for v in optional) and not all(v is not None for v in optional):
        parser.error("--source-id, --run and --listing must be supplied together")
    try:
        values = (e.parse(args.ledger.read_bytes()), args.request.read_bytes(),
                  e.parse(args.resolved.read_bytes()), args.workflow_head)
        result = (confirm(*values, args.source_id, e.parse(args.run.read_bytes()),
                          e.parse(args.listing.read_bytes())) if args.source_id else candidates(*values))
        print(json.dumps(result, indent=2))
        return 0
    except Exception as error:
        print(json.dumps(dict(status="FAILED", newExecution=False,
                              code=getattr(error, "code", "EVIDENCE_INVALID"), message=str(error))))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
