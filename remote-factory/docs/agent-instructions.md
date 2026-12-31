# Remote agent client instructions

The development-first policy authorizes routine bounded DEV requests once the tested executor implementation is enabled. No individual owner approval, CLI, PAT or manual dispatch needed. Check actual active registry and gateway first; documentation alone does not activate disabled code.

1. Pin latest main and operation registry; choose unique session ID and branch remote-factory/requests/<sessionId>. Reconcile existing state if resuming; never force-push or rewrite requests.
2. Commit a new factory-requests/<requestId>.json per independent operation; use approved profiles and budget, no other changes. Preserve IDs across cancellations/retries.
3. Read responses/<requestId>.json on remote-factory/responses. Missing response is neither failure nor success; inspect actual runs on subsequent invocations, never duplicate or add wake-up commits. Scheduled recovery handles missed events.
4. Verify receipt, resolved inputs, run/attempt and artifacts. Download originals through connector, verify and view. Report exact run, limitations and missing evidence.
5. For correction, request a new matched DEV capture after the new exact revision is registered. Repeat autonomously within limits. Do not promote stages or claim release approval.

Prioritize useful screenshots over exhaustive capture matrices. A targeted witness is sufficient for initial visual iteration if supported; keep full evidence for claims of comprehensive acceptance.
