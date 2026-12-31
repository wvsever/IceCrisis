#!/usr/bin/env python3
"""Read-only, bounded retention planning for explicitly selected VPT artifacts."""
import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = "wvsever/IceCrisis"
REPO_ID = 1511689361
DIGEST = re.compile(r"sha256:[0-9a-f]{64}\Z")
HEAD = re.compile(r"[0-9a-f]{40}\Z")
MAX_REFS = 100
MAX_SNAPSHOT_ROWS = 100
MAX_SNAPSHOT_AGE = timedelta(hours=1)
MAX_BUDGET = 512 * 1024 * 1024
PRIORITY = {"critical": 0, "major": 1, "minor": 2}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def timestamp(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(dt.tzinfo is not None, "timezone required")
    return dt


def positive(value):
    return type(value) is int and value > 0


def plan(refs, snapshots, byte_budget, artifact_budget, warning_hours=48, now=None):
    """Snapshot metadata is operator-supplied; this does not download, delete or retain."""
    now = now or datetime.now(timezone.utc)
    require(now.tzinfo is not None, "timezone required")
    require(positive(byte_budget) and byte_budget <= MAX_BUDGET and
            positive(artifact_budget) and artifact_budget <= MAX_REFS and
            type(warning_hours) is int and 1 <= warning_hours <= 168, "invalid retention budget")
    require(0 < len(refs) <= MAX_REFS and len(snapshots) <= MAX_REFS, "invalid input size")
    by_run = {}
    for snap in snapshots:
        run = snap["run"]
        require(snap["repository"] == REPO and positive(run) and run not in by_run,
                "invalid or duplicate run snapshot")
        rows = snap["artifacts"]
        total = snap["total_count"]
        require(type(total) is int and total >= len(rows) and len(rows) <= MAX_SNAPSHOT_ROWS,
                "invalid listing count")
        indexed = {}
        for row in rows:
            identity = row["workflow_run"]
            aid = row["id"]
            require(positive(aid) and aid not in indexed and identity["id"] == run and
                    identity["repository_id"] == REPO_ID, "invalid listing identity")
            indexed[aid] = row
        fetched = timestamp(snap["fetchedAt"])
        require(fetched <= now, "future snapshot")
        by_run[run] = (indexed, total == len(rows), fetched, now - fetched <= MAX_SNAPSHOT_AGE)
    result = []
    seen = set()
    for ref in refs:
        require(ref["repository"] == REPO and positive(ref["run"]) and
                positive(ref["artifactId"]) and HEAD.fullmatch(ref["checkout"]) and
                DIGEST.fullmatch(ref["artifactDigest"]) and ref["priority"] in PRIORITY,
                "invalid selected reference")
        # A manual dispatch can execute an immutable game checkout different from its
        # workflow head. Older records without workflowHead are same-head only.
        workflow_head = ref.get("workflowHead", ref["checkout"])
        require(isinstance(workflow_head, str) and HEAD.fullmatch(workflow_head),
                "invalid expected workflow head")
        run, aid = ref["run"], ref["artifactId"]
        require(aid not in seen, "duplicate selected artifact")
        seen.add(aid)
        expiry = timestamp(ref["expiresAt"])
        row = dict(ref, artifactUrl=f"https://github.com/{REPO}/actions/runs/{run}/artifacts/{aid}",
                   availability="NO_SNAPSHOT", archiveBytes=None, plan="NOT_ELIGIBLE")
        if run in by_run:
            indexed, complete, fetched, fresh = by_run[run]
            row["snapshotAt"] = fetched.isoformat()
            if not fresh:
                row["availability"] = "STALE_SNAPSHOT"
            elif aid not in indexed:
                row["availability"] = "MISSING_FROM_COMPLETE_LIST" if complete else "UNKNOWN_PARTIAL_LIST"
            else:
                live = indexed[aid]
                identity = live["workflow_run"]
                same = (identity["head_sha"] == workflow_head and
                        live.get("digest") == ref["artifactDigest"] and
                        timestamp(live["expires_at"]) == expiry and
                        isinstance(live["name"], str) and
                        re.fullmatch(r"vpt-" + ref["checkout"] +
                                     r"-(targeted|comprehensive)-(webgpu|webgl2)(?:-[a-z0-9-]+)?-[1-9][0-9]*",
                                     live["name"]) is not None and
                        positive(live["size_in_bytes"]) and type(live["expired"]) is bool)
                if not same:
                    row["availability"] = "IDENTITY_MISMATCH"
                elif live["expired"] or expiry <= now:
                    row["availability"] = "EXPIRED"
                else:
                    row["archiveBytes"] = live["size_in_bytes"]
                    row["availability"] = ("EXPIRING_METADATA_ONLY" if expiry - now <=
                                           timedelta(hours=warning_hours) else "AVAILABLE_METADATA_ONLY")
        if expiry <= now and row["availability"] not in {"IDENTITY_MISMATCH", "EXPIRED"}:
            row["recordedExpiryPassed"] = True
        result.append(row)
    result.sort(key=lambda r: (PRIORITY[r["priority"]], timestamp(r["expiresAt"]), r["artifactId"]))
    used = count = 0
    for row in result:
        if row["archiveBytes"] is None:
            continue
        if count < artifact_budget and used + row["archiveBytes"] <= byte_budget:
            row["plan"] = "WITHIN_BUDGET_REQUEST_AUTHORIZED_HANDOFF"
            used += row["archiveBytes"]
            count += 1
        else:
            row["plan"] = "OUTSIDE_BUDGET"
    return dict(schemaVersion=1, repository=REPO, evaluatedAt=now.isoformat(),
                byteBudget=byte_budget, artifactBudget=artifact_budget, warningHours=warning_hours,
                plannedArchives=count, plannedArchiveBytes=used, references=result,
                limitations=["Metadata listing is not successful download or visual inspection.",
                             "Archive byte budget is not an unpacked original-file budget.",
                             "No retention, deletion, publication or authorization was performed."])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--references", type=Path, required=True)
    parser.add_argument("--snapshots", type=Path, required=True)
    parser.add_argument("--byte-budget", type=int, required=True)
    parser.add_argument("--artifact-budget", type=int, required=True)
    parser.add_argument("--warning-hours", type=int, default=48)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    result = plan(json.loads(args.references.read_text()), json.loads(args.snapshots.read_text()),
                  args.byte_budget, args.artifact_budget, args.warning_hours)
    with args.out.open("x", encoding="utf-8") as out:
        json.dump(result, out, indent=2)
        out.write("\n")


if __name__ == "__main__":
    main()
