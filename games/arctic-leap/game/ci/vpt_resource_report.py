#!/usr/bin/env python3
"""Read-only, post-completion VPT accounting. No additional Actions runner."""
import argparse
from datetime import datetime
import json
import re
import subprocess


def seconds(start, end):
    if not start or not end:
        return None
    try:
        delta = (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()
    except (TypeError, ValueError):
        return None
    return round(delta, 3) if delta >= 0 else None


def complete_pages(pages, key):
    if not isinstance(pages, list) or not pages:
        raise ValueError(f"missing {key} pages")
    rows = [row for page in pages for row in page[key]]
    ids = {row["id"] for row in rows}
    if any(page.get("total_count") != len(rows) for page in pages) or len(ids) != len(rows):
        raise ValueError(f"incomplete or inconsistent {key} pagination")
    return rows


def summarize(run, job_pages, artifact_pages):
    if run.get("status") != "completed":
        raise ValueError("run attempt is not complete")
    run_id, attempt = run["id"], run["run_attempt"]
    jobs = complete_pages(job_pages, "jobs")
    artifacts = complete_pages(artifact_pages, "artifacts")
    rows = []
    for job in jobs:
        if job.get("run_id") != run_id or job.get("run_attempt") != attempt:
            raise ValueError("unexpected job run or attempt")
        if job.get("status") != "completed":
            raise ValueError("incomplete job observation")
        skipped = job.get("conclusion") == "skipped"
        elapsed = None if skipped else seconds(job.get("started_at"), job.get("completed_at"))
        rows.append(dict(id=job["id"], name=job["name"], conclusion=job.get("conclusion"),
                         executionSeconds=elapsed,
                         queueSeconds=None if skipped else seconds(job.get("created_at"), job.get("started_at"))))
    executed = [row for row in rows if row["conclusion"] != "skipped"]
    durations = [row["executionSeconds"] for row in executed]
    selected = []
    for artifact in artifacts:
        if not artifact["name"].startswith("vpt-") or artifact.get("expired") is not False:
            continue
        size = artifact.get("size_in_bytes")
        if type(size) is not int or size < 0:
            raise ValueError("invalid artifact size")
        selected.append(dict(id=artifact["id"], name=artifact["name"], storedBytes=size,
                             expiresAt=artifact.get("expires_at")))
    return dict(schemaVersion=1, runId=run_id, attempt=attempt, head=run["head_sha"],
                conclusion=run.get("conclusion"),
                runCreationToUpdateSeconds=seconds(run.get("created_at"), run.get("updated_at")) if attempt == 1 else None,
                attemptStartToUpdateSeconds=seconds(run.get("run_started_at"), run.get("updated_at")),
                runnerExecutionSeconds=sum(durations) if all(value is not None for value in durations) else None,
                jobs=rows, currentUnexpiredVptArtifactBytes=sum(row["storedBytes"] for row in selected),
                artifacts=selected,
                limitations=["Execution sum includes overlapping jobs and is not billed minutes.",
                             "Exact attempt jobs only; partial reruns do not include prior attempt execution.",
                             "Run-level artifact inventory may span attempts and is observed at retrieval time.",
                             "Queue time is unavailable without job created_at; skipped jobs have no execution estimate.",
                             "Run update time is metadata, not a dependency-graph critical-path measurement.",
                             "No screenshot completeness, visual equivalence or physical GPU performance claim."])


def gh_api(endpoint, paginate=False):
    args = ["gh", "api"]
    if paginate:
        args += ["--paginate", "--slurp"]
    return json.loads(subprocess.check_output(args + [endpoint], text=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="wvsever/IceCrisis")
    parser.add_argument("--run", type=int, required=True)
    parser.add_argument("--attempt", type=int, help="Defaults to latest attempt")
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", args.repo) or args.run <= 0 or (args.attempt is not None and args.attempt <= 0):
        parser.error("invalid repository, run or attempt")
    root = f"repos/{args.repo}/actions/runs/{args.run}"
    latest = gh_api(root)
    attempt = latest["run_attempt"] if args.attempt is None else args.attempt
    run = gh_api(f"{root}/attempts/{attempt}")
    if run["id"] != args.run or run["run_attempt"] != attempt or run.get("status") != "completed":
        raise ValueError("wrong or unfinished run attempt")
    jobs = gh_api(f"{root}/attempts/{attempt}/jobs?per_page=100", paginate=True)
    artifacts = gh_api(f"{root}/artifacts?per_page=100", paginate=True)
    print(json.dumps(summarize(run, jobs, artifacts), indent=2))


if __name__ == "__main__":
    main()
