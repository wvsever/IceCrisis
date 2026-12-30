# Read-only authority observations and writer contention

Refs #79, #78. Historical status, immutable publication byte/receipt reads,
projection and intent reads, pending inventory, reconciliation snapshots and
local audit now use SQLite mode=ro/query_only with an explicit read snapshot.
The earlier BEGIN IMMEDIATE reserved the single database writer even for
observations. Mutation, clock high-water, counters, fences, receipt writes and
projection decisions retain the original serialized writer transaction.

The witness binding is checked before and after a read snapshot; divergence
during observation refuses the result. Acceptance additionally rechecks the
exact local publication, projection and intent after remote readback.

The isolated CI regression holds an actual reserved writer transaction open
while another thread reads status, pending inventory and the full local audit.
It reports elapsed time and asserts the observations complete before release.
It demonstrates removal of writer-slot contention for these operations; it is
not a production benchmark. Read snapshots can still delay a SQLite commit
under rollback-journal locking. Long audits remain operator-controlled.

Remote GitHub I/O inside write decisions is intentionally unchanged. Removing
it naively would weaken current-base or ref checks. The remaining #79 work is
bounded remote scheduling and measurement of writer acquisition/hold time and
remote I/O; no production throughput improvement is claimed.

## Bounded writer admission

SQLite `BEGIN IMMEDIATE` uses a separate operator-configurable busy wait (default 2000 ms; 1–15000 ms). A SQLite busy refusal at admission returns `WRITER_BUSY` (HTTP 503), before binding, clock, lease, request or witness mutation. Reconcile or retry with the exact original request ID and inputs; this does not prove that earlier attempts did not commit. The admission wait does not shorten the existing 15-second SQLite busy timeout for an admitted transaction's commit, especially after witness CAS. Other database errors remain fail-closed. The producer's isolated service accepts `--writer-wait-ms`. This bounds SQLite lock admission, not remote calls, OS scheduling, full operation latency or guaranteed fairness. `writerDiagnostics` records failed admission attempts without inventing durable authority events. No production activation.

## Bounded outbound exact-ref observation (#161)

The isolated service and read-only operator adapter route exact main and canonical candidate reference GETs through a disposable standard-library child with a five-second communication timeout. A timeout kills and reaps the read-only child; the final main check still occurs inside the writer transaction and refuses rather than trusting a cached or pre-read ref. The child bounds the response, checks the exact ref name, commit type and SHA, refuses redirects/proxies and receives credentials only on stdin. A candidate 404 remains the explicit missing-ref case; a main 404 is unavailable. Generic tree/blob reads and separately supplied projection-write and witness adapters are unchanged. This bounds the child communication, not process creation, OS scheduling, commit/fsync, or an entire operation. No production benchmark or activation.

## Bounded projection ref transport (#225)

Trusted operator code may explicitly construct `ProjectionAPI(repository,
operator_credential)` from `authority_projection_api.py` and pass it to the
existing projection/recovery entry points. This separate adapter routes exact
ref GET through the existing read-only worker (five-second communication
budget) and canonical create-only candidate ref POST through a separate
trusted child (ten seconds). The creation child accepts only the fixed GitHub
endpoint, exact canonical ref and commit SHA; it bounds response bytes and
validates HTTP 201, ref identity, commit type and SHA. Credentials enter on
stdin, no proxy/redirect or update/delete. A timeout or invalid/error response
is ambiguous, never proof that the ref was not created. Existing immutable
intent and exact readback logic handles a lost response; a different or
missing head does not become an authorized publication. No automatic mutation
retry is performed by the adapter. The final candidate ref observation remains
inside the writer transaction. At this increment, generic immutable blob/tree/commit operations
retained the shared transport outside the writer; #235 below bounds them.
No full-operation deadline.
Custom trusted adapters are not automatically bounded. No production service,
credential, protection change or activation is supplied.

## Bounded immutable object transport (#235)

The isolated read-only and explicit trusted projection adapters now use a
fixed-route standard-library child for exact Git blob/tree/commit GET and
immutable object POST. Read-only entry point cannot dispatch POST; a separate
operator child permits only validated blob, single-candidate tree and commit
creation. No reference or PR operation is exposed by either object worker.
Per-call child communication budget is 60 seconds; metadata responses cap at
4 MiB, blob wire responses at 80 MiB (50 MiB decoded limit plus base64/JSON
framing). Requests and returned serialized data are bounded as well. Blob
identity and bytes are checked before returning, with the original authority
readback validation unchanged. Exact tree/commit SHA and metadata shapes are
checked; truncated trees refuse. The shared 2D transport is unchanged.
Credentials enter via stdin, no redirects/proxies, no automatic POST retry.
An unavailable POST may have created an unreachable object, not a reference
or committed projection. Object operations stay outside writer transactions.
The limits bound individual trusted-child messages and communication, not
aggregate memory across workers, total projection latency, OS scheduling,
all custom adapters or the independent witness. No production activation.

## Bounded witness calls under the writer lock (#79)

A configured witness is read and advanced while the writer transaction is
open. Each adapter call now has a five-second wall-clock wait, including the
wait for one of eight outstanding-call slots. A slow read refuses with
`WITNESS_UNAVAILABLE`. A slow advance refuses with `WITNESS_ADVANCE_UNCERTAIN`.
In both cases the local transaction rolls back and the writer slot is released
for other assets. The adapter call runs on a separate thread and cannot be
cancelled. If a late advance still takes effect, the exact checkpoint
comparison fences the local state as for any lost response; it is never
retried or adopted. No check moved outside the writer transaction, and this is
not a full-operation deadline or a production measurement.
