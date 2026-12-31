# Remote agent client instructions

Planned protocol; do not create live request branches until owner activation and REF-08 acceptance demonstrate the route. No CLI, shell, direct workflow dispatch or personal API key required for the qualified route.

1. Read latest main and operation registry; choose unique session ID and branch remote-factory/requests/<sessionId> from that main. Read existing state if resuming; never force-push or rewrite requests.
2. Commit one new factory-requests/<requestId>.json per independent operation; batch only independent requests in atomic commit when supported. No other changes. Preserve original IDs across cancellations and retries.
3. Read responses/<requestId>.json on remote-factory/responses. Missing response is not a failure or success; inspect actual runs and poll with increasing intervals when invoked. Never duplicate, add wake-up commits or invent status. Scheduled recovery handles missed events; agents do not run in background merely because a request was submitted.
4. Verify terminal receipt, resolved inputs, run/attempt and artifacts. Download originals through connector, verify and view. Report exact run, limitations and any missing evidence.
5. For correction, request a fresh matched capture only after an authorized new revision exists. No production mutations or acceptance claims.

Before implementation use the existing workflows, report missing dispatch capability explicitly and do not pretend REF is active.
