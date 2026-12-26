# Operational readiness report

The read-only workflow Arctic Leap operational readiness produces JSON and Markdown artifacts keyed by exact Git head. It enumerates committed candidate revisions from actual Git trees, runs the canonical structural validator on the complete exact-head inventory, and reports open canonical candidate PRs and observed claim states where the claim module is installed. It preserves unknown states when remote evidence is unavailable; a candidate PR is not a committed candidate, and a committed revision is not a verified publication receipt.

    python3 games/arctic-leap/factory/readiness.py --head HEAD --out /output/readiness

Use an authorized read-only job token for GitHub observations; --no-remote produces an explicitly incomplete offline report. The canonical structural report, actual validator exit code, current-run latency, processed revision count and rate are retained. The report never grants artistic or runtime acceptance, treats global structural findings as blocking, and always sets releaseReady=false. No unverified visual findings or performance measurements are invented.

Limitations: no historical throughput/recovery telemetry; no authoritative claim mutation, independent receipt aggregation, optimized release distribution or real engine capture. GitHub PR and lease observations are current at retrieval time, not an atomic snapshot with the selected Git head. The existing structural PR workflow remains responsible for changed-path and immutability checks; the readiness run intentionally uses head=head to request full inventory validation.
