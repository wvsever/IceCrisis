# Production authority — transactional core, not deployed

> For production only, and not active. Development needs no lease, claim or receipt ([root policy](../../../AGENTS.md#development-first-policy--proportionate-controls)). This part is parked until a release is planned.

Issue #60. Main at reconciliation: 400a8e8377c5cf4b52e6903f22dc97c34c0a8b91. The GitHub ruleset API returned an empty list and main reported unprotected. Infrastructure activation is tracked separately in #70. Direct Git publication and cooperative claim mutations are disabled in supported CLI paths; acceptance verification refuses until trusted receipt verification exists. This does not prevent direct Git operations by repository writers.

## Development versus production

The [development asset lane](../AGENTS.md#development-asset-lane-owner-directed) permits ordinary review-only development PRs, editable source recovery, component assembly and evidence without production leases or receipts. Its isolated development namespace is not an authoritative candidate namespace. No development merge activates production, authorizes canonical publication or satisfies acceptance. The [polar bear DEV/TST/PRD lifecycle](polar-bear-lifecycle.md) also permits immutable non-authoritative TST nominations without production leases or receipts. TST evidence is not a trusted production receipt. PRD promotion requires all existing transactional authority, independent acceptance and owner release approval; no production activation is implied. All transactional authority requirements below remain unchanged.

## Transaction model
The service-side Authority core uses an explicitly provisioned private SQLite database (single host, local durable filesystem; FULL synchronous transactions and BEGIN IMMEDIATE). No automatic creation on missing state. The policy and canonical inventory digests are bound to the database. Lease transitions and publication receipt plus exact validated candidate bytes commit in the same write transaction. Validation occurs outside the lock and the fence, actor, capability, authoritative clock and base are rechecked inside the transaction. The decision time is the final clock check under the write lock; a new owner cannot acquire until the transaction commits or rolls back. The clock must be operator monitored; rollback of observed time is rejected. This is not a multi-host database or a proof of wall clock accuracy.

An authenticated adapter must derive the numeric actor from verified credentials, never request JSON. It must own the policy, database, validator code, read-only GitHub credential and clock. Producers must have no access to the DB, service process or privileged Git credential. Never execute candidate code. The optional validator and clock dependencies are service-only test seams, not request parameters. The DB contains private capability digests, not secrets. Treat administrators and backup operators as trusted; restore from stale backups requires a separate fencing/recovery protocol.

## Internal authority methods and isolated producer interface
- discover(actor): observational per-asset state; reconcile inventory and open PRs separately.
- change(actor, asset, request, capability, action, generation, ttl): claim/renew/release. Requests are random 32-hex identifiers; capabilities are random private 32-byte values; preserve across retry. Claim uses a fresh capability, renew/release use exact generation.
- check(actor, asset, generation, capability): current authority snapshot, not an authorization for a later Git write.
- submit(actor, asset, request, capability, generation, base, files): validate canonical bytes and dependencies, atomically store receipt and files. Returns authority-committed, NOT a Git publication or acceptance.
- status(actor, request): recover immutable original operation result; use check to learn current lease authority. Exact request retry returns the original receipt even after lease expiry; never interprets historical receipt as a new lease.
- publication_bytes(request): trusted worker only; verify durable bytes against receipt.
- project(request, write_api): trusted worker only; project an already committed receipt from the pinned base. Before creating the Git ref, persist an immutable projection intent binding the exact commit SHA, tree, base, branch and authority receipt. Never adopt an unrecorded ref even when its bytes match. Concurrent workers use the winning intent; lost ref responses and crashes before the final receipt recover from that intent. Record a separate immutable projection receipt. A recorded branch deletion or change is refused, not silently repaired. Later expiry/reassignment does not revoke a decision already committed; stale producers cannot submit a new decision.
- publication_status(actor, request): original receipt and recorded projection, if available.
- verify_publication(api, asset, revision, base, head, actor): read back exact bytes and require the bound authority record, projected branch, exact commit and parent. Acceptance verifier requires this trusted check in addition to independent reviews. An isolated producer HTTPS interface is implemented; none is deployed.
- pending_projections(limit): bounded deterministic operator recovery inventory; includes accepted decisions without a completed projection.
- telemetry(): read-only local database observation of active/expired leases, committed/projected/pending decisions, prepared/unprepared projections, durable contention, stale/authorization rejections, duplicate suppression, recovery intent reuse, conflicts and successful operation latency (count, mean and max). Counters cover observed local transactions only; storage outages, external authentication failures not delivered to the core, unobserved Git writes, global success rates and genuinely stranded states remain unverified. A zero is not proof no external attempts occurred. Trusted readiness invocations may provide --authority-db and --trusted-policy; never give these to untrusted PR CI.

Errors: UNAUTHORIZED (obtain authorized identity); CLAIM_CONTENTION (discover again); LEASE_INACTIVE/STALE_FENCE (reconcile, never reuse stale fence); INVALID_CAPABILITY (use correct private capability); REQUEST_CONFLICT (do not reuse ID with different inputs); REVISION_ALREADY_PUBLISHED (reconcile original receipt); STALE_BASE/STALE_INVENTORY (revalidate on current main); STATE_UNAVAILABLE/STATE_BINDING_MISMATCH/CLOCK_UNAVAILABLE/STATE_CORRUPT (stop and contact operator, never initialize replacement automatically). Validation errors reject the submission.

## Outstanding before activation
1. Deploy authenticated service with private policy and durable authority storage, bounded input and isolated canonical validation; test actual identities and clock. An isolated HTTPS server and client are implemented; no infrastructure is provisioned here.
2. Deploy the internal idempotent Git projection worker under a separate credential, protect candidate and lease namespaces and main with rulesets/required checks from a trusted source. Git refs are not the transaction boundary. Producer-controlled branches are untrusted; ordinary writers must not be able to create authoritative refs or merge candidates. Exact receipt verification is implemented locally but not deployed as a required check. If main advances after the decision, projection may recover the historical pinned-base branch; acceptance refuses a different PR base. A revalidation/successor receipt protocol is still required. Administrator bypass is a trust boundary.
3. Verify isolated live GitHub adversarial operations, authenticated producer/reviewer separation and projection recovery. Complete external telemetry coverage and backup/restore fencing. Current readiness explicitly marks unobserved metrics unavailable. Local DB observations are not proof of deployed authority or repository protection.
4. Reconcile historical cooperative refs, incomplete candidate branches and existing PRs before migration. No synthetic data or receipts may enter the production inventory.

This PR is a containment, transaction-core and internal projection increment, not operational readiness. No production leases or candidate bytes are created by its tests.

### Projection intent recovery boundary

A prepared intent without a completed projection may represent an operation before
or after ref creation. Recovery may create the intended ref if absent, or verify
the exact intended commit if present. A completed projection must never be
silently recreated after deletion. Until deletion and arbitrary ref writes are
prevented by repository protection, absence before completion cannot distinguish
an interrupted creation from a malicious deletion. The state database schema in
this draft is for new, isolated provisioning; no existing production database
migration or automatic reconstruction is authorized.

## Isolated authenticated producer transport

The operator-only authority_service.py exposes exactly eight POST operations
over TLS on loopback; a request cannot supply actorId or invoke Git projection.
Every request authenticates a GitHub **user** bearer against the fixed GitHub
/user endpoint (no inherited proxy, redirects or cached identity), then checks
the operator's producer allowlist. Installation/bot identities are refused.
The separate read credential is read-only at the service adapter. Do not use
a broad repository write token as a producer credential.

For a deliberately isolated test deployment only, an operator must provision
an external private SQLite database and policy, a trusted pinned checkout,
cert/key files and ARCTIC_LEAP_READ_TOKEN. Run:

    python3 authority_service.py --isolated-test-service --db /private/authority.db --policy /private/policy.json --cert /private/server.pem --key /private/server.key --expected-head VERIFIED_HEAD

The listener is 127.0.0.1:9443, with TLS verification mandatory for clients.
This reference transport does not deploy a reverse proxy or production TLS
certificates. Use a valid operator-trusted certificate and explicitly selected
endpoint. Do not expose it directly on the internet. Configure an operator
managed TLS gateway with authenticated routing, request deadlines, ingress
limits, rate limiting, resource isolation and no logging of authorization or
bodies before production. The bounded two-worker reference server limits body
size and rejects malformed/duplicate request fields; it is not a hardened public
gateway. Canonical parsing must run in a separate resource-constrained sandbox
before production. GitHub user token validation proves the GitHub identity, not
that the credential has an appropriately narrow scope.

Agents use ARCTIC_LEAP_PRODUCER_TOKEN from a private credential store (never
in command arguments). From factory/, for example:

    python3 authority_client.py --endpoint https://OPERATOR_ENDPOINT discover
    python3 authority_client.py --endpoint https://OPERATOR_ENDPOINT claim --asset iceberg --request-id REQUEST_ID --secret-file /private/iceberg.cap --ttl 3600
    python3 authority_client.py --endpoint https://OPERATOR_ENDPOINT check --asset iceberg --fence FENCE --secret-file /private/iceberg.cap
    python3 authority_client.py --endpoint https://OPERATOR_ENDPOINT submit --asset iceberg --request-id NEW_REQUEST_ID --fence FENCE --base PINNED_MAIN --secret-file /private/iceberg.cap --directory /private/candidate
    python3 authority_client.py --endpoint https://OPERATOR_ENDPOINT publication-status --request-id NEW_REQUEST_ID

Renew/release use the same capability, current fence and a new request ID.
Status and publication-status recover the authenticated actor's original
receipt; discovery is an observational lease inventory, not guaranteed eligibility.
For OPERATION_FAILED_RECONCILE, obtain status or retry the exact original
operation and request ID; never assume a failed response means no commit.
AUTHENTICATION_UNAVAILABLE means no authenticated identity was established.
No credential or capability is echoed in error messages or committed evidence.

The producer interface is tested over ephemeral loopback HTTP in CI with
injected synthetic identities, separately from TLS and real GitHub access.
Live TLS, real GitHub identities, isolated parser execution and protected
projection remain activation criteria under #70.

## State-integrity checks (schema version 2)

Every lease transition appends a canonical event linked to the preceding event
digest and to its immutable request receipt, in the same transaction that
updates the current lease cache. A capability digest cannot be reused for a new
claim for the same asset, including after intervening claims. Normal lease
operations compare the cache to its event head and associated request. The
operator-only audit_state() replays complete lease histories and checks
publication bytes, their originating lease events, request accounting and
projection records. The isolated service checks this audit before listening.
Canonical descriptor parsing rejects duplicate JSON properties; validator
subprocess output is not forwarded into authority service logs.

The new schema is intentionally not an automatic migration of earlier draft
databases. No production DB was created. Hash-linked records detect many
accidental inconsistencies, not a fully privileged database rewrite or a
coherent stale backup. The audit explicitly does not certify external backup
freshness or live Git ref integrity. Production still requires an independent
monotonic storage/restore witness and an operator-controlled migration protocol.

### Operator reconciliation (read-only)

From a verified trusted checkout, with external private DB and policy:

    python3 authority_audit.py --db /private/authority.db --policy /private/policy.json --expected-head VERIFIED_HEAD
    python3 authority_audit.py --db /private/authority.db --policy /private/policy.json --expected-head VERIFIED_HEAD --remote --limit 100

Remote mode requires only ARCTIC_LEAP_READ_TOKEN. It distinguishes unprepared
decisions with no ref, prepared intents with no ref, exact prepared refs
awaiting final receipt, exact completed refs, missing completed refs and
conflicts. It records whether the original base is still current, verifies
exact committed bytes for observed matching refs, and refuses a changed local
snapshot or main during reconciliation. It never writes or repairs Git refs.
Exit 2 indicates outstanding/incomplete remote reconciliation; an unavailable
audit is an error. Observations are bounded and non-atomic across Git refs; an
unrecorded ref with no corresponding local publication is not enumerated.
Use the returned nextCursor with --remote --after-request CURSOR to inspect the
next bounded page in immutable request-key order. A null cursor marks the end
of the observed traversal, not a proof of global atomicity: concurrent inserts
before the cursor or updates to earlier pages require a fresh audit. Each page
rechecks its snapshot and main. complete is true only for a single page covering
all observed publications; partial pages retain exit 2, including the last page.
Neither an exact ref nor a clean audit authorizes production or proves backup
freshness. Treat the output as operator evidence, not an acceptance receipt.
Readiness with a trusted authority DB now includes the local state audit.

#### Remote page-only observation

Use `--remote --page-only --limit N` (and `--after-request CURSOR` for continuation) to avoid repeating the global lease/publication byte audit and telemetry on every page. The result explicitly reports `auditScope=remote-page-only`, local audit not performed, no telemetry, and exit 2 even if the remote page appears complete. The default full audit is unchanged. Page records still verify historical request and local intent/projection binding; earlier observed refs, including absence, are re-read before returning. Persistent drift refuses the page. Neither repeated reads nor pagination establish a global atomic snapshot or detect every ABA change. Page-only now reads at most N+1 publication rows per keyset snapshot, using the extra request key to detect continuation and recheck the boundary. It does not execute full or remaining-population counts: totalPublications and remainingAfterPage are null, populationCounts is not-computed. Default reconciliation retains exact observed counts (populationCounts=exact-at-observation). Per-record validation and remote verification still have data/network-dependent costs; this is not a wall-clock deadline or replacement for the full local audit (#150).

Outbound identity observations in the isolated service now use a disposable read-only subprocess with a 20-second communication timeout and a bounded response (#161). The child is killed/reaped on timeout; no cached identity, credentials in argv, inherited credential/proxy environment, or redirects. Authentication failure cannot authorize dispatch. Exact-ref observation uses a separate five-second budget; see [writer contention](authority-read-snapshots.md). These are isolated reference transport safeguards, not an end-to-end hard real-time deadline or production deployment.

For isolated trusted projection work, explicitly use the separate
`authority_projection_api.ProjectionAPI` adapter (#225). It bounds exact-ref
observations and create-only candidate ref operations; ambiguous creation must
reconcile through the existing durable intent. Generic object transfer was still outstanding at #225 (see #235 below);
witness calls are bounded separately (#79, below). No production credential or deployment.

The isolated authority adapters also bound immutable Git object transfers
(#235). The read-only child cannot dispatch mutation; the trusted operator
child permits only validated immutable object creation. Exact ref and intent
checks remain unchanged. The per-call limits are not end-to-end deadlines or
production performance evidence. The authority also bounds its wait for each
witness call to five seconds and refuses on timeout (#79); see
[writer contention](authority-read-snapshots.md).
