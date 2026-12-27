# Operational readiness report

The read-only workflow Arctic Leap operational readiness produces JSON and Markdown artifacts keyed by exact Git head. It enumerates committed candidate revisions from actual Git trees, runs the canonical structural validator on the complete exact-head inventory, and reports open canonical candidate PRs and observed claim states where the claim module is installed. It preserves unknown states when remote evidence is unavailable; a candidate PR is not a committed candidate, and a committed revision is not a verified publication receipt.

    python3 games/arctic-leap/factory/readiness.py --head HEAD --out /output/readiness

Use an authorized read-only job token for GitHub observations; --no-remote produces an explicitly incomplete offline report. The canonical structural report, actual validator exit code, current-run latency, processed revision count and rate are retained. The report never grants artistic or runtime acceptance, treats global structural findings as blocking, and always sets releaseReady=false. No unverified visual findings or performance measurements are invented.

Limitations: no historical throughput/recovery telemetry; no authoritative claim mutation, independent receipt aggregation, optimized release distribution or real engine capture. GitHub PR and lease observations are current at retrieval time, not an atomic snapshot with the selected Git head. The existing structural PR workflow remains responsible for changed-path and immutability checks; the readiness run intentionally uses head=head to request full inventory validation.

## Exact-head CI observations

Readiness additionally lists bounded GitHub Actions run metadata filtered by the selected exact head, including run IDs, attempt, event, state and conclusion. All observed runs are retained; pending or absent checks are not success. The report refuses stale-head entries, duplicate IDs and incomplete pagination. A report generated inside CI necessarily observes itself or parallel workflows before completion. It does not evaluate required checks, artifact contents, artistic/runtime acceptance or release authorization. Read-only actions permission is required; unavailable observations remain unknown.

## Operational timing and superseded PRs

Exact-head run observations derive creation-to-start seconds for first attempts and start-to-last-update seconds for completed runs only, using ordered valid UTC timestamps. These are workflow API timestamp differences, not job-level runner scheduling, billable CPU time, or historical latency distributions. Missing, invalid or reversed timestamps are unknown, not zero. Reruns do not infer creation-to-start time from the original run creation timestamp. The readiness workflow cancels superseded executions for the same PR; push and manually dispatched executions remain isolated so committed-main evidence is not discarded. No checks, evidence validation, or production safeguards are removed.
