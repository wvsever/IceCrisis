#!/usr/bin/env python3
"""Read one completed Frost capture lane before the final REF receipt.

Use current trusted response, immutable request and authenticated Actions run,
attempt-job and complete artifact-list JSON. This is a local read-only client:
no dispatch, ledger mutation, gateway wake-up or comprehensive attestation.
"""
import argparse
import json
import re
from pathlib import Path
from time import perf_counter

import evidence as e


def inventory(document, key):
    rows = document[key]
    e.check(document["total_count"] == len(rows) and
            len({r["id"] for r in rows}) == len(rows),
            "INVENTORY_INCOMPLETE", f"incomplete or duplicate {key}")
    return rows


def plan(response, request_bytes, run, jobs, listing, backend, suite):
    e.check(response["operation"] == "visual.capture" and
            response["status"] in {"QUEUED", "RUNNING"},
            "EXECUTION_INCOMPLETE", "current active Frost response required")
    resolved = e.identity(response, request_bytes, allow_queued=True)
    e.check(len(response["runs"]) == 1, "RUN_MISMATCH", "ambiguous run/attempt")
    e.check_run(response, run, allow_in_progress=True)
    e.check((backend, suite) in e.LANES, "CAPTURE_INVALID", "unknown lane")
    case = "witness" if suite == "engine" else "slice"
    job_name = f"Build transfer / capture ({backend} / {suite} / {case})"
    name = f"vpt-{resolved['gameCommit']}-comprehensive-{backend}-{suite}-{case}-{run['run_attempt']}"
    job_rows = inventory(jobs, "jobs")
    artifact_rows = inventory(listing, "artifacts")
    matched = [j for j in job_rows if j["name"] == job_name]
    e.check(len(matched) <= 1, "INVENTORY_INVALID", "duplicate lane job")
    if not matched or matched[0]["status"] != "completed":
        return {"status": "NOT_READY", "executionComplete": False, "reason": "lane job not completed"}
    job = matched[0]
    e.check(job["run_id"] == run["id"] and job["run_attempt"] == run["run_attempt"] and
            job["head_sha"] == run["head_sha"], "RUN_MISMATCH", "wrong lane job identity")
    e.check(job["conclusion"] == "success", "CAPTURE_INVALID", "lane job did not succeed")
    matches = [a for a in artifact_rows if a["name"] == name]
    e.check(len(matches) <= 1, "INVENTORY_INVALID", "duplicate lane archive")
    if not matches:
        return {"status": "NOT_READY", "executionComplete": False, "reason": "archive not visible yet"}
    artifact = matches[0]
    e.check_artifact(artifact, run)
    e.check(re.fullmatch(r"sha256:[0-9a-f]{64}", artifact.get("digest") or ""),
            "ARTIFACT_CORRUPT", "missing authenticated archive digest")
    return dict(status="LANE_AVAILABLE", executionComplete=False,
                requestId=response["requestId"], requestSha256=response["requestSha256"],
                resolved=resolved, runId=run["id"], attempt=run["run_attempt"],
                workflowHead=run["head_sha"], jobId=job["id"], jobCompletedAt=job["completed_at"],
                backend=backend, suite=suite, artifact=artifact)


def verify(response, request_bytes, run, jobs, listing, backend, suite, archive, case, out):
    result = plan(response, request_bytes, run, jobs, listing, backend, suite)
    e.check(result["status"] == "LANE_AVAILABLE", "ARTIFACT_MISSING", "lane not ready")
    e.check(not out.exists() and not out.is_symlink(), "OUTPUT_EXISTS", "use a new output file")
    start = perf_counter()
    manifest, originals = e.read_lane(archive, result["artifact"], result["resolved"], backend, suite)
    matched = [row for row in manifest["cases"] if f'{row["session"]}/{row["caseId"]}' == case]
    e.check(len(matched) == 1, "CAPTURE_INVALID", "unknown or ambiguous case")
    row = matched[0]
    data = originals[row["original"]]
    e.check(e.sha(data) == row["sha256"] and len(data) == row["bytes"],
            "ARTIFACT_CORRUPT", "original digest or size mismatch")
    with out.open("xb") as target:
        target.write(data)
    e.check(e.sha(out.read_bytes()) == row["sha256"], "ARTIFACT_CORRUPT", "output readback")
    return dict(**{k: v for k, v in result.items() if k != "status"},
                status="PROVISIONAL_ORIGINAL_VERIFIED", picture=row,
                verifiedLaneCaseCount=len(manifest["cases"]),
                verificationSeconds=perf_counter()-start,
                visualInspection="NOT_ATTESTED", visualAcceptance="NOT_ASSESSED")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("response", "request", "run", "jobs", "listing"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--backend", choices=e.BACKENDS, required=True)
    parser.add_argument("--suite", choices=("engine", "anatomy"), required=True)
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--case")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    optional = (args.archive, args.case, args.out)
    if any(v is not None for v in optional) and not all(v is not None for v in optional):
        parser.error("--archive, --case and --out must be supplied together")
    try:
        values = (e.parse(args.response.read_bytes()), args.request.read_bytes(),
                  e.parse(args.run.read_bytes()), e.parse(args.jobs.read_bytes()),
                  e.parse(args.listing.read_bytes()), args.backend, args.suite)
        result = verify(*values, *optional) if args.archive is not None else plan(*values)
        print(json.dumps(result, indent=2))
        return 0
    except Exception as error:
        print(json.dumps(dict(status="FAILED", executionComplete=False,
                              code=getattr(error, "code", "EVIDENCE_INVALID"), message=str(error))))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
