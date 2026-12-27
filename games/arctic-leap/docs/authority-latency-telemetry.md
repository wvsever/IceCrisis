# Authority latency telemetry

This is a local authority measurement increment, not a production benchmark.

Successful non-replayed claim, renew, release, publication and first projection
operations record aggregate count, total and maximum elapsed milliseconds plus
one durable histogram bucket in the same transaction. A rolled-back decision
does not contribute a success sample. Timings use monotonic elapsed time;
publication includes preflight and dependency validation, and projection includes
remote verification. The lease-operation timings include local request checking
and database lock acquisition, but exclude ingress/authentication and scheduler
queue delay. Samples are emitted before the final SQLite commit and do not
measure final commit/fsync or response delivery.

Buckets have fixed millisecond upper bounds (0, 1, 2, 5, 10, 20, 50, 100,
200, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000) and one
overflow bucket, per operation type. No producer, asset, request or credential
labels. Storage remains bounded in cardinality. The existing schema-v2
counters table is reused; no automatic migration or reset is performed.

The P50/P95/P99 fields are nearest-rank **upper bounds**, not exact
quantiles; the observed maximum tightens the selected bound. If earlier
aggregate samples lack buckets, the quantiles are null, coverage is explicit,
and the existing count/mean/max remain available. No samples means null.
Failure counts and recovery intent observations retain their existing scope.
No rate, scheduler wait, external GitHub API pressure, database outage or
production throughput measurement is inferred from these local samples.

## Aggregate and histogram integrity (#179)

Before reporting any durable latency summary, the observer checks that the
recorded count, total and maximum can describe integer millisecond samples.
Every populated bucket must intersect [0, maximum]. The sum must be feasible
between the lower and upper bucket totals, allowing missing legacy samples
any value in that interval and requiring at least one sample equal to the
recorded maximum. Unknown or orphan latency bucket counters refuse telemetry.
This prevents a contradictory maximum from silently clamping percentile
bounds to a false low value. Feasible incomplete historical coverage still
reports null quantiles, not reconstructed samples. These arithmetic checks
are not authentication or proof against a coherent privileged rewrite. No
schema migration, deletion of historical observations, or production benchmark.
