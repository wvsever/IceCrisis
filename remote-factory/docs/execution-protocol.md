# Version 1 execution protocol

Proposed wire contract; REF-01 owns machine-readable schemas and fixtures. Closed schemas reject unknown keys and unsupported versions/operations.

Request example (illustrative, not a live request):

```json
{
  "schemaVersion": "1.0.0",
  "requestId": "rf-8e4c40ab-5703-4ba5-8a7b-8bc0f264a387",
  "sessionId": "example-session",
  "operation": "visual.capture",
  "baseCommit": "c8bdf2e26c285190f280a2d653c3a8221e1142d3",
  "createdAt": "2026-12-31T08:00:00Z",
  "parameters": {
    "game": "arctic-leap",
    "stage": "DEV",
    "model": "frost",
    "backend": "both",
    "profile": "adult-dev-initial"
  }
}
```

Request IDs are rf- plus lowercase UUID v4; session IDs are 4–64 ASCII alphanumeric, dash or underscore, beginning alphanumeric. Branch/session/path/request ID must agree. Base commit is full SHA of trusted main observed by the client, not permission to execute arbitrary code. Aliases resolve once at admission against authorized immutable records; persist full game SHA, exact model selection commit, revision and GLB/levels hashes. An explicit historical selection must be reachable and eligible under existing stage rules. If resolution fails or changes before admission, refuse rather than silently substitute.

Canonical response includes schema version, request ID, session, operation, canonical request SHA-256, authenticated actor, admitted parameters, resolved immutable identities, lifecycle status, timestamps, workflow/run/attempt correlation, artifacts, errors and limitations. Statuses: REQUESTED, ACCEPTED, QUEUED, RUNNING, SUCCEEDED, FAILED, REJECTED, CANCELLED, EXPIRED, UNKNOWN (ambiguous transport). Terminal outcomes immutable; publish progress through append-only events and CAS-protected projection; reconcile UNKNOWN before retry. Success requires operation-specific verified output, not merely a successful workflow. Duplicate same ID/content returns existing receipt; changed content with same ID is rejected and audited.

Define maximum request size, batch limits, operation timeouts and artifact limits in registry; refuse before execution if exceeding. Cancellation and status reference existing request IDs; cancellation is authorized and cannot rewrite terminal history. No arbitrary commands, workflow paths, URLs, credentials or expression strings.
