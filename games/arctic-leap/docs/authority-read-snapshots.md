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
