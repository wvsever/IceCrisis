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
