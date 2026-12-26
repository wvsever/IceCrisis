# Production authority — transactional core, not deployed

Issue #60. Main at reconciliation: 400a8e8377c5cf4b52e6903f22dc97c34c0a8b91. The GitHub ruleset API returned an empty list and main reported unprotected. Direct Git publication and cooperative claim mutations are disabled in supported CLI paths; acceptance verification refuses until trusted receipt verification exists. This does not prevent direct Git operations by repository writers.

## Transaction model
The service-side Authority core uses an explicitly provisioned private SQLite database (single host, local durable filesystem; FULL synchronous transactions and BEGIN IMMEDIATE). No automatic creation on missing state. The policy and canonical inventory digests are bound to the database. Lease transitions and publication receipt plus exact validated candidate bytes commit in the same write transaction. Validation occurs outside the lock and the fence, actor, capability, authoritative clock and base are rechecked inside the transaction. The decision time is the final clock check under the write lock; a new owner cannot acquire until the transaction commits or rolls back. The clock must be operator monitored; rollback of observed time is rejected. This is not a multi-host database or a proof of wall clock accuracy.

An authenticated adapter must derive the numeric actor from verified credentials, never request JSON. It must own the policy, database, validator code, read-only GitHub credential and clock. Producers must have no access to the DB, service process or privileged Git credential. Never execute candidate code. The optional validator and clock dependencies are service-only test seams, not request parameters. The DB contains private capability digests, not secrets. Treat administrators and backup operators as trusted; restore from stale backups requires a separate fencing/recovery protocol.

## Interface (internal Python methods, no network endpoint yet)
- discover(actor): observational per-asset state; reconcile inventory and open PRs separately.
- change(actor, asset, request, capability, action, generation, ttl): claim/renew/release. Requests are random 32-hex identifiers; capabilities are random private 32-byte values; preserve across retry. Claim uses a fresh capability, renew/release use exact generation.
- check(actor, asset, generation, capability): current authority snapshot, not an authorization for a later Git write.
- submit(actor, asset, request, capability, generation, base, files): validate canonical bytes and dependencies, atomically store receipt and files. Returns authority-committed, NOT a Git publication or acceptance.
- status(actor, request): recover immutable original operation result; use check to learn current lease authority. Exact request retry returns the original receipt even after lease expiry; never interprets historical receipt as a new lease.
- publication_bytes(request): trusted worker only; verify durable bytes against receipt.

Errors: UNAUTHORIZED (obtain authorized identity); CLAIM_CONTENTION (discover again); LEASE_INACTIVE/STALE_FENCE (reconcile, never reuse stale fence); INVALID_CAPABILITY (use correct private capability); REQUEST_CONFLICT (do not reuse ID with different inputs); REVISION_ALREADY_PUBLISHED (reconcile original receipt); STALE_BASE/STALE_INVENTORY (revalidate on current main); STATE_UNAVAILABLE/STATE_BINDING_MISMATCH/CLOCK_UNAVAILABLE/STATE_CORRUPT (stop and contact operator, never initialize replacement automatically). Validation errors reject the submission.

## Outstanding before activation
1. Deploy authenticated service with private policy and durable authority storage, bounded input and isolated canonical validation; test actual identities and clock. No endpoint or infrastructure is provisioned here.
2. Build privileged idempotent Git projection/reconciliation worker, bind exact branch/commit/PR to authority receipt, support lost responses; protect candidate and lease namespaces and main with rulesets/required checks from a trusted source. Git refs are not the transaction boundary. Producer-controlled branches are untrusted; ordinary writers must not be able to create authoritative refs or merge candidates. Do not enable acceptance until verification binds the receipt to exact candidate bytes and PR head. Administrator bypass is a trust boundary.
3. Verify isolated live GitHub adversarial operations, authenticated producer/reviewer separation and projection recovery. Add authority telemetry and backup/restore fencing. Current readiness explicitly marks these observations unavailable.
4. Reconcile historical cooperative refs, incomplete candidate branches and existing PRs before migration. No synthetic data or receipts may enter the production inventory.

This PR is a containment and transaction-core increment, not operational readiness. No production leases or candidate bytes are created by its tests.
